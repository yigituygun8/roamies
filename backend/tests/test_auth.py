import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from supabase import AuthError

from app.core import auth
from app.core.supabase_client import get_supabase_client


class FakeAuth:
    def get_user(self, token):
        if token != "good":
            raise AuthError("bad token", None)
        return type("R", (), {"user": type("U", (), {"id": "u_1"})()})()


@pytest.fixture(autouse=True)
def fake_supabase(monkeypatch):
    client = type("C", (), {"auth": FakeAuth()})()
    monkeypatch.setattr(auth, "get_supabase_client", lambda: client)


def creds(token):
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)


def test_good_token_returns_user_id():
    assert auth.get_current_user_id(creds("good")) == "u_1"


@pytest.mark.parametrize("credentials", [None, creds("bad")])
def test_missing_or_bad_token_is_401(credentials):
    with pytest.raises(HTTPException) as error:
        auth.get_current_user_id(credentials)
    assert error.value.status_code == 401