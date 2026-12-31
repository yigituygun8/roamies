import json

from app.services.llm import (
    MemberFacts, OpenAICompatibleClient, StopFacts, build_prompt, client_from_env, explain_plan, make_client,
    parse_and_validate,
)

STOPS = [
    StopFacts("vie-albertina", 1, 1, "Albertina", "museum", "Art museum.", "Mo-Su 10:00-18:00",
              "Liked by 2 of 2 members", ("Ana", "Ben")),
    StopFacts("vie-naschmarkt", 1, 2, "Naschmarkt", "food", "Market.", None,
              "Added so Ben also gets one of their picks", ("Ben",), walk_m=1200),
]
MEMBERS = [MemberFacts("Ana", 1, 1), MemberFacts("Ben", 2, 2)]
PLAN_IDS = {"vie-albertina", "vie-naschmarkt"}


class FakeClient:
    """Pretends to be Gemini: returns a fixed answer (or raises an error) without internet."""
    def __init__(self, answer):
        self.answer = answer

    def complete(self, system, user):
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


# ---------------------------------------------------------------- checking the answer

def test_valid_json_is_accepted_even_inside_code_fences():
    raw = "```json\n" + json.dumps({"summary": "A lovely day.", "stops": [{"placeId": "vie-albertina", "note": "Art first."}]}) + "\n```"
    e = parse_and_validate(raw, PLAN_IDS)
    assert e and e.source == "llm" and e.notes == {"vie-albertina": "Art first."}


def test_invented_place_is_rejected():
    raw = json.dumps({"summary": "x", "stops": [{"placeId": "vie-made-up", "note": "?"}]})
    assert parse_and_validate(raw, PLAN_IDS) is None


def test_text_that_is_not_json_is_rejected():
    assert parse_and_validate("Sure! Here is your plan.", PLAN_IDS) is None


def test_missing_or_empty_summary_is_rejected():
    assert parse_and_validate(json.dumps({"stops": []}), PLAN_IDS) is None
    assert parse_and_validate(json.dumps({"summary": "  ", "stops": []}), PLAN_IDS) is None


# ---------------------------------------------------------------- explaining

def test_llm_answer_is_used_when_valid():
    answer = json.dumps({"summary": "Start with art, then eat.", "stops": [{"placeId": "vie-naschmarkt", "note": "For Ben."}]})
    e = explain_plan(FakeClient(answer), "Vienna", 1, STOPS, MEMBERS)
    assert e.source == "llm" and e.notes["vie-naschmarkt"] == "For Ben."


def test_template_is_used_on_bad_answer_error_or_no_client():
    for client in (FakeClient("not json"), FakeClient(RuntimeError("quota")), None):
        e = explain_plan(client, "Vienna", 1, STOPS, MEMBERS)
        assert e.source == "template"
        assert "Day 1:" not in e.summary
        assert "Naschmarkt" in e.summary
        assert "Ben also gets one of their picks" in e.summary
        assert "Ana" in e.summary and "Ben" in e.summary


# ---------------------------------------------------------------- prompt and client

def test_prompt_contains_the_facts_and_ids():
    prompt = build_prompt("Vienna", 1, STOPS, MEMBERS)
    assert "placeId=vie-albertina" in prompt and "Mo-Su 10:00-18:00" in prompt
    assert "opening hours: unknown" in prompt  # missing data is said, not invented
    assert "Ana: liked 1, included 1" in prompt


def test_make_client_needs_a_known_provider_and_a_key():
    assert make_client("gemini", "") is None
    assert make_client("openai-unknown", "key") is None
    client = make_client("groq", "key")
    assert isinstance(client, OpenAICompatibleClient) and client.model == "llama-3.3-70b-versatile"
    assert make_client("gemini", "key", "my-model").model == "my-model"


def test_prompt_says_walking_distance_and_first_stop_of_each_day():
    prompt = build_prompt("Vienna", 1, STOPS, MEMBERS)
    albertina, naschmarkt = [line for line in prompt.splitlines() if "placeId=" in line]
    assert "first stop of the day" in albertina
    assert "walk from previous stop: 1200 m" in naschmarkt


def test_unknown_walk_is_said_not_invented():
    stops = [STOPS[0], StopFacts("vie-belvedere", 1, 2, "Belvedere", "museum", None, None, "Liked by 1 of 2 members", ("Ana",))]
    prompt = build_prompt("Vienna", 1, stops, MEMBERS)
    assert "walk from previous stop: unknown" in prompt


def test_client_from_env_reads_provider_key_and_model(monkeypatch):
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    assert client_from_env() is None                       # no key -> template
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("LLM_API_KEY", "k")
    monkeypatch.delenv("LLM_MODEL", raising=False)
    assert client_from_env().model == "llama-3.3-70b-versatile"
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    monkeypatch.setenv("LLM_MODEL", "my-model")
    assert client_from_env().model == "my-model"


def test_request_body_has_low_reasoning_for_gemini_only_and_a_longer_timeout():
    import httpx as real_httpx
    sent = []

    def fake_post(url, headers, json, timeout):
        sent.append((url, json, timeout))
        return real_httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]},
                                   request=real_httpx.Request("POST", url))

    original = real_httpx.post
    real_httpx.post = fake_post
    try:
        make_client("gemini", "k").complete("s", "u")
        make_client("groq", "k").complete("s", "u")
    finally:
        real_httpx.post = original
    (gemini_url, gemini_body, gemini_timeout), (_, groq_body, _) = sent
    assert gemini_url.endswith("/chat/completions")
    assert gemini_body["reasoning_effort"] == "low" and gemini_timeout == 60.0
    assert "reasoning_effort" not in groq_body      # Groq's Llama model doesn't take this setting