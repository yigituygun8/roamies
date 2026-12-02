from fastapi import APIRouter, Depends, Response, status

from ..core.deps import get_current_user_id, get_group_service
from ..schemas.group_dto import GroupCreateIn, GroupOut, InviteCodeOut, JoinGroupIn
from ..services.group_service import GroupService

router = APIRouter(prefix="/groups", tags=["groups"])


@router.post("", response_model=GroupOut, status_code=status.HTTP_201_CREATED)
def create_group(body: GroupCreateIn, uid: str = Depends(get_current_user_id),
                 svc: GroupService = Depends(get_group_service)):
    return svc.create(uid, body)


@router.post("/join", response_model=GroupOut)
def join_group(body: JoinGroupIn, uid: str = Depends(get_current_user_id),
               svc: GroupService = Depends(get_group_service)):
    return svc.join_by_code(uid, body.invite_code)


@router.get("/{group_id}", response_model=GroupOut)
def get_group(group_id: str, uid: str = Depends(get_current_user_id),
              svc: GroupService = Depends(get_group_service)):
    return svc.get(uid, group_id)


@router.get("/{group_id}/invite-code", response_model=InviteCodeOut)
def get_invite_code(group_id: str, uid: str = Depends(get_current_user_id),
                    svc: GroupService = Depends(get_group_service)):
    return svc.get_invite_code(uid, group_id)


@router.delete("/{group_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(group_id: str, user_id: str, uid: str = Depends(get_current_user_id),
                  svc: GroupService = Depends(get_group_service)):
    """Organizer removes a member, or a member removes themselves (leave)."""
    svc.remove_member(uid, group_id, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
