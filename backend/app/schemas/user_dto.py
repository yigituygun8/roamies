from typing import Literal

from .base_dto import CamelModel

TravelStyle = Literal["foodie", "culture", "relaxed", "active", "budget"]
DietaryPreference = Literal["none", "vegetarian", "vegan", "halal", "gluten_free"]


class UserProfileOut(CamelModel):
    id: str
    full_name: str
    username: str
    email: str
    avatar_path: str | None = None
    avatar_url: str | None = None  # signed/public URL derived from avatar_path
    bio: str = ""
    home_city: str = ""
    travel_style: TravelStyle | None = None
    dietary_preferences: list[DietaryPreference] = []
    created_at: str | None = None
    updated_at: str | None = None


class UpdateProfileIn(CamelModel):
    full_name: str
    username: str
    bio: str
    home_city: str
    travel_style: TravelStyle | None
    dietary_preferences: list[DietaryPreference]
    # Omitted = keep current avatar, null = remove it (check model_fields_set).
    avatar_path: str | None = None


class UsernameAvailabilityOut(CamelModel):
    username: str
    available: bool
