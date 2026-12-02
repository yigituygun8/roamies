from typing import Literal

from .base_dto import CamelModel


class GroupCreateIn(CamelModel):
    name: str
    description: str | None = None


class JoinGroupIn(CamelModel):
    invite_code: str


class GroupMemberOut(CamelModel):
    id: str
    name: str
    initials: str
    role: Literal["organizer", "member"]


class GroupOut(CamelModel):
    id: str
    name: str
    description: str | None = None
    trip_id: str | None = None
    members: list[GroupMemberOut]


class InviteCodeOut(CamelModel):
    invite_code: str
