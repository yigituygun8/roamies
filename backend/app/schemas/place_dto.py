from typing import Literal

from .base_dto import CamelModel

PlaceCategory = Literal["museum", "landmark", "food", "park", "viewpoint", "activity"]


class PlaceOut(CamelModel):
    id: str
    city: str
    name: str
    category: PlaceCategory | None = None
    lat: float
    lng: float
    opening_hours: str | None = None
    description: str | None = None
    image_url: str | None = None
    image_credit: str | None = None
