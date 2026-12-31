from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import AuthError

from app.core.supabase_client import get_supabase_client

bearer = HTTPBearer(auto_error=False)


def get_current_user_id(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> str:
    """Return the id of the signed-in user, or 401."""
    unauthorized = HTTPException(status_code=401, detail="Invalid or missing token")
    if credentials is None:
        raise unauthorized
    try:
        response = get_supabase_client().auth.get_user(credentials.credentials)
    except AuthError:
        raise unauthorized
    if response is None or response.user is None:
        raise unauthorized
    return response.user.id