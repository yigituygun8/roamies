from .base_dto import CamelModel


class VoteIn(CamelModel):
    liked: bool


class VoteOut(CamelModel):
    place_id: str
    liked: bool


class VoteProgressOut(CamelModel):
    """What the swipe screen needs after each swipe."""

    places_left: int
    finished_voting: bool


class PlaceScoreOut(CamelModel):
    place_id: str
    likes: int
    dislikes: int
    score: float  # likes / member_count, used by the optimizer


class VoteResultsOut(CamelModel):
    trip_id: str
    member_count: int
    places: list[PlaceScoreOut]
