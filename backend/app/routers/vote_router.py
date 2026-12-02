from fastapi import APIRouter, Depends

from ..core.deps import get_current_user_id, get_vote_service
from ..schemas.vote_dto import VoteIn, VoteOut, VoteProgressOut, VoteResultsOut
from ..services.vote_service import VoteService

router = APIRouter(prefix="/trips/{trip_id}/votes", tags=["votes"])


@router.get("", response_model=list[VoteOut])
def my_votes(trip_id: str, uid: str = Depends(get_current_user_id),
             svc: VoteService = Depends(get_vote_service)):
    return svc.list_mine(uid, trip_id)


@router.put("/{place_id}", response_model=VoteProgressOut)
def cast_vote(trip_id: str, place_id: str, body: VoteIn,
              uid: str = Depends(get_current_user_id),
              svc: VoteService = Depends(get_vote_service)):
    """One swipe. Idempotent upsert, so the app can retry or change its mind."""
    return svc.cast(uid, trip_id, place_id, body.liked)


@router.get("/progress", response_model=VoteProgressOut)
def my_progress(trip_id: str, uid: str = Depends(get_current_user_id),
                svc: VoteService = Depends(get_vote_service)):
    return svc.progress(uid, trip_id)


@router.get("/results", response_model=VoteResultsOut)
def results(trip_id: str, uid: str = Depends(get_current_user_id),
            svc: VoteService = Depends(get_vote_service)):
    return svc.results(uid, trip_id)
