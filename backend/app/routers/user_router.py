from fastapi import APIRouter, Depends, Query

from ..core.deps import get_current_user_id, get_user_service
from ..schemas.user_dto import UpdateProfileIn, UserProfileOut, UsernameAvailabilityOut
from ..services.user_service import UserService

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserProfileOut)
def get_me(uid: str = Depends(get_current_user_id), svc: UserService = Depends(get_user_service)):
    return svc.get_profile(uid)


@router.put("/me", response_model=UserProfileOut)
def update_me(
    body: UpdateProfileIn,
    uid: str = Depends(get_current_user_id),
    svc: UserService = Depends(get_user_service),
):
    # avatarPath is uploaded by the client straight to Supabase Storage;
    # we only store the path and derive avatarUrl.
    return svc.update_profile(uid, body, avatar_provided="avatar_path" in body.model_fields_set)


@router.get("/username-available", response_model=UsernameAvailabilityOut)
def username_available(
    username: str = Query(min_length=3, max_length=30),
    uid: str = Depends(get_current_user_id),
    svc: UserService = Depends(get_user_service),
):
    return svc.check_username(uid, username)
