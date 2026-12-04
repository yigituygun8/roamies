"""Shared FastAPI dependencies: auth + service wiring."""
import os

from fastapi import Depends, Header, HTTPException, status
from supabase import Client

from ..repositories.group_repo import GroupRepo
from ..repositories.trip_repo import TripRepo
from ..repositories.user_repo import UserRepo
from ..repositories.vote_repo import VoteRepo
from ..services.group_service import GroupService
from ..services.trip_service import TripService
from ..services.user_service import UserService
from ..services.vote_service import VoteService
from .supabase_client import get_supabase_client

# Dev only: start the server with DEV_AUTH_BYPASS=1 to skip auth.
DEV_BYPASS = os.getenv("DEV_AUTH_BYPASS") == "1"
DEV_USER_ID = "00000000-0000-0000-0000-000000000001"  # replace with a real test user's UUID


def get_token(authorization: str | None = Header(None)) -> str:
    if DEV_BYPASS:
        return "dev-token"
    if not authorization:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
    return token


def get_current_user_id(token: str = Depends(get_token)) -> str:
    """Validate the Supabase access token sent by the app and return the user id."""
    if DEV_BYPASS:
        return DEV_USER_ID
    try:
        res = get_supabase_client().auth.get_user(token)
    except Exception:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    if not res or not res.user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    return res.user.id


def get_db(token: str = Depends(get_token)) -> Client:
    """Per-request client acting as the signed-in user, so Supabase RLS applies."""
    client = get_supabase_client()
    if not DEV_BYPASS:
        client.postgrest.auth(token)
    return client


def get_user_service(db: Client = Depends(get_db)) -> UserService:
    return UserService(UserRepo(db))


def get_group_service(db: Client = Depends(get_db)) -> GroupService:
    return GroupService(GroupRepo(db), UserRepo(db))


def get_vote_service(db: Client = Depends(get_db)) -> VoteService:
    return VoteService(VoteRepo(db), TripRepo(db), GroupRepo(db))


def get_trip_service(db: Client = Depends(get_db)) -> TripService:
    return TripService(TripRepo(db), GroupRepo(db), VoteRepo(db))