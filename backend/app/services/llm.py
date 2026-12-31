"""Explain a finished trip plan in plain language with an LLM (Gemini or Groq).

The LLM never chooses places: fairness.py and routing.py already made the plan.
The LLM only explains it, using facts we give it from our own place data.

The file has five small parts (read top to bottom):
1. Facts        - what we tell the LLM about the plan (StopFacts, MemberFacts).
2. LLM client   - how we talk to Gemini or Groq (both use the same OpenAI-style API).
3. Prompt       - the instructions and the facts, as text.
4. Checking     - the answer must be valid JSON and only mention places in the plan.
5. Explaining   - ask the LLM; if anything goes wrong, use a simple template instead.
"""
from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass
from typing import Protocol

import httpx

log = logging.getLogger("roamies.llm")

MAX_SUMMARY_CHARS = 2500
MAX_NOTE_CHARS = 240


# ---------------------------------------------------------------------------- 1. facts

@dataclass(frozen=True)
class StopFacts:
    """One place in the plan, with facts from our dataset and the fairness reason."""
    place_id: str
    day: int
    order: int
    name: str
    category: str
    description: str | None
    opening_hours: str | None
    reason: str                  # e.g. "Added so Cem also gets one of their picks"
    liked_by: tuple[str, ...]    # display names, e.g. ("Ana", "Ben")
    walk_m: int | None = None    # walking metres from the previous stop of the same day (from routing)


@dataclass(frozen=True)
class MemberFacts:
    name: str
    liked: int       # places this member liked
    included: int    # of those, places in the plan


@dataclass(frozen=True)
class Explanation:
    summary: str
    notes: dict[str, str]   # place id -> one short note
    source: str             # "llm" or "template"


# ---------------------------------------------------------------------------- 2. LLM client

class LLMClient(Protocol):
    """Anything with a complete() method. Tests use a fake client with the same method."""
    def complete(self, system: str, user: str) -> str: ...


# provider -> (OpenAI-compatible base URL, default model, extra request settings)
# Gemini 3 models always "think" before answering; "low" keeps that short so the answer is fast.
PROVIDERS = {
    "gemini": ("https://generativelanguage.googleapis.com/v1beta/openai", "gemini-3.8-flash",
               {"reasoning_effort": "low"}),
    "groq": ("https://api.groq.com/openai/v1", "llama-3.3-70b-versatile", {}),
}
TIMEOUT_SECONDS = 60.0


class OpenAICompatibleClient:
    """Sends one chat request to Gemini or Groq and returns the text of the answer."""

    def __init__(self, base_url: str, api_key: str, model: str, timeout: float = TIMEOUT_SECONDS,
                 extra: dict | None = None):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.timeout = timeout
        self.extra = dict(extra or {})   # provider-specific settings, e.g. reasoning_effort

    def complete(self, system: str, user: str) -> str:
        response = httpx.post(
            f"{self.base_url}/chat/completions",
            headers={"Authorization": f"Bearer {self.api_key}"},
            json={
                "model": self.model,
                "temperature": 0.3,  # low = calmer, more factual answers
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
                **self.extra,
            },
            timeout=self.timeout,
        )
        response.raise_for_status()  # turns 401 / 429 / 500 into an error
        return response.json()["choices"][0]["message"]["content"] or ""


def client_from_env() -> LLMClient | None:
    """Client from LLM_PROVIDER, LLM_API_KEY and (optional) LLM_MODEL. None = use the template."""
    return make_client(
        os.environ.get("LLM_PROVIDER", "gemini").strip().lower(),
        os.environ.get("LLM_API_KEY", "").strip(),
        os.environ.get("LLM_MODEL", "").strip(),
    )


def make_client(provider: str, api_key: str, model: str = "") -> LLMClient | None:
    """Build a client from settings. Returns None (= use the template) when there is no key."""
    if provider not in PROVIDERS or not api_key:
        return None
    base_url, default_model, extra = PROVIDERS[provider]
    return OpenAICompatibleClient(base_url, api_key, model or default_model, extra=extra)


# ---------------------------------------------------------------------------- 3. prompt

SYSTEM_PROMPT = (
    "You explain a group trip plan for the app Roamies. The plan was already chosen by a fairness "
    "algorithm; do not add, remove or reorder places. Do NOT list places day-by-day (no 'Day 1: X, "
    "then Y' recaps), because the timeline already shows every stop. Use ONLY the facts given. Do "
    "not invent opening hours, prices or places. Write 2 to 3 concise sentences (40 to 80 words) "
    "focused on how the group's interests were balanced and how nearby stops are grouped for "
    "compact walking. Reply with JSON only, no markdown, in exactly this shape:\n"
    '{"summary": "<40-80 words, plain text>", "stops": [{"placeId": "<id from the plan>", '
    '"note": "<one short sentence>"}]}'
)


def _walk_text(stop: StopFacts, first_of_day: bool) -> str:
    if first_of_day:
        return "first stop of the day"
    if stop.walk_m is None:
        return "walk from previous stop: unknown"
    return f"walk from previous stop: {stop.walk_m} m"


def build_prompt(city: str, days: int, stops: list[StopFacts], members: list[MemberFacts]) -> str:
    """The facts as plain text lines, one line per member and per place."""
    lines = [f"City: {city}. Trip days: {days}.", "", "Members (liked places / of those in the plan):"]
    for m in members:
        lines.append(f"- {m.name}: liked {m.liked}, included {m.included}")

    lines += ["", "Plan in order (verified facts from our dataset):"]
    seen_days: set[int] = set()
    for s in stops:
        first_of_day = s.day not in seen_days
        seen_days.add(s.day)
        lines.append(
            f"- placeId={s.place_id} | day {s.day}, stop {s.order} | {s.name} ({s.category}) | "
            f"opening hours: {s.opening_hours or 'unknown'} | why chosen: {s.reason} | "
            f"liked by: {', '.join(s.liked_by) or 'nobody'} | {_walk_text(s, first_of_day)} | "
            f"about: {s.description or 'no description'}"
        )
    return "\n".join(lines)


# ---------------------------------------------------------------------------- 4. checking

def parse_and_validate(raw: str, allowed_ids: set[str]) -> Explanation | None:
    """Accept the answer only if it is well-formed JSON and every place id is in the plan.
    Returns None when the answer can't be trusted."""
    data = _read_json(raw)
    if not isinstance(data, dict):
        return None

    summary = data.get("summary")
    if not isinstance(summary, str) or not summary.strip() or len(summary) > MAX_SUMMARY_CHARS:
        return None

    stops = data.get("stops", [])
    if not isinstance(stops, list):
        return None

    notes: dict[str, str] = {}
    for item in stops:
        if not isinstance(item, dict):
            return None
        place_id, note = item.get("placeId"), item.get("note")
        if place_id not in allowed_ids:
            log.warning("LLM mentioned a place that is not in the plan: %r", place_id)
            return None  # one invented place = we don't trust the whole answer
        if isinstance(note, str) and note.strip():
            notes[place_id] = note.strip()[:MAX_NOTE_CHARS]

    return Explanation(summary=summary.strip(), notes=notes, source="llm")


def _read_json(raw: str):
    """LLMs sometimes wrap JSON in ```json ... ``` or add a sentence around it. Find the JSON part."""
    text = raw.strip()
    fenced = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if fenced:
        text = fenced.group(1).strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        return None
    try:
        return json.loads(text[start:end + 1])
    except json.JSONDecodeError:
        return None


# ---------------------------------------------------------------------------- 5. explaining

def template_explanation(days: int, stops: list[StopFacts], members: list[MemberFacts]) -> Explanation:
    """A concise explanation without the LLM. Always works, never repeats the day timeline."""
    active_days = len({s.day for s in stops}) or min(days, 1)
    stop_word = "stop" if len(stops) == 1 else "stops"
    day_word = "day" if active_days == 1 else "days"
    parts = [f"Grouped {len(stops)} {stop_word} across {active_days} {day_word} to keep walking compact."]

    boosted = [
        f"{s.name} ({s.reason[0].lower()}{s.reason[1:].rstrip('.')})"
        for s in stops
        if s.reason.startswith("Added so")
    ]
    if boosted:
        parts.append(f"Fairness picks: {'; '.join(boosted)}.")

    voted = [m for m in members if m.liked]
    if voted:
        shares = ", ".join(f"{m.name} ({m.included}/{m.liked})" for m in voted)
        parts.append(f"Balance: {shares}.")

    return Explanation(summary=" ".join(parts), notes={}, source="template")


def explain_plan(client: LLMClient | None, city: str, days: int,
                 stops: list[StopFacts], members: list[MemberFacts]) -> Explanation:
    """Ask the LLM to explain the plan. Falls back to the template if there is no client,
    the call fails (no internet, quota, wrong key), or the answer fails the checks."""
    if client is not None and stops:
        try:
            raw = client.complete(SYSTEM_PROMPT, build_prompt(city, days, stops, members))
            checked = parse_and_validate(raw, {s.place_id for s in stops})
            if checked:
                return checked
            log.warning("LLM answer failed the checks; using the template")
        except Exception as error:  # network, quota, provider errors
            log.warning("LLM call failed (%s); using the template", error)
    return template_explanation(days, stops, members)