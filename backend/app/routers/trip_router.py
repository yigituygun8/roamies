from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, status

from ..core.deps import get_current_user_id, get_trip_service
from ..schemas.place_dto import PlaceOut
from ..schemas.trip_dto import ItineraryOut, TripCreateIn, TripOut, TripUpdateIn
from ..services.trip_service import TripService

router = APIRouter(prefix="/trips", tags=["trips"])


@router.get("", response_model=list[TripOut])
def list_trips(scope: Literal["all", "upcoming", "past"] = "all",
               uid: str = Depends(get_current_user_id),
               svc: TripService = Depends(get_trip_service)):
    """Home screen: every trip the user is in, with derived status + placesLeft."""
    return svc.list_for_user(uid, scope)


@router.post("", response_model=TripOut, status_code=status.HTTP_201_CREATED)
def create_trip(body: TripCreateIn, uid: str = Depends(get_current_user_id),
                svc: TripService = Depends(get_trip_service)):
    """Creates the trip and its group; caller becomes the organizer."""
    return svc.create(uid, body)


@router.get("/{trip_id}", response_model=TripOut)
def get_trip(trip_id: str, uid: str = Depends(get_current_user_id),
             svc: TripService = Depends(get_trip_service)):
    return svc.get(uid, trip_id)


@router.patch("/{trip_id}", response_model=TripOut)
def update_trip(trip_id: str, body: TripUpdateIn, uid: str = Depends(get_current_user_id),
                svc: TripService = Depends(get_trip_service)):
    return svc.update(uid, trip_id, body)


@router.delete("/{trip_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trip(trip_id: str, uid: str = Depends(get_current_user_id),
                svc: TripService = Depends(get_trip_service)):
    svc.delete(uid, trip_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{trip_id}/places", response_model=list[PlaceOut])
def trip_places(trip_id: str, unvoted: bool = Query(False, description="Only places the caller hasn't swiped"),
                uid: str = Depends(get_current_user_id),
                svc: TripService = Depends(get_trip_service)):
    """The swipe deck: places for the trip's city."""
    return svc.list_places(uid, trip_id, unvoted_only=unvoted)


@router.post("/{trip_id}/itinerary", response_model=TripOut, status_code=status.HTTP_202_ACCEPTED)
def generate_itinerary(trip_id: str, uid: str = Depends(get_current_user_id),
                       svc: TripService = Depends(get_trip_service)):
    """Organizer triggers generation (votes -> Maps routing -> LLM). Trip becomes `building`."""
    return svc.generate_itinerary(uid, trip_id)


@router.get("/{trip_id}/itinerary", response_model=ItineraryOut)
def get_itinerary(trip_id: str, uid: str = Depends(get_current_user_id),
                  svc: TripService = Depends(get_trip_service)):
    return svc.get_itinerary(uid, trip_id)
