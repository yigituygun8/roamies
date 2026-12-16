from datetime import datetime, timezone

from supabase import Client


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class UserRepo:
    def __init__(self, db: Client):
        self.db = db

    def get_profile(self, uid: str) -> dict | None:
        res = (
            self.db.table("profiles")
            .select("*")
            .eq("id", uid)
            .limit(1)
            .execute()
        )
        return res.data[0] if res.data else None

    def update_profile(self, uid: str, fields: dict) -> dict | None:
        payload = {**fields, "updated_at": datetime.now(timezone.utc).isoformat()}
        res = (
            self.db.table("profiles")
            .update(payload)
            .eq("id", uid)
            .execute()
        )
        return res.data[0] if res.data else None

    def is_username_taken(self, uid: str, username: str) -> bool:
        res = (
            self.db.table("profiles")
            .select("id")
            .ilike("username", _escape_like(username))
            .neq("id", uid)
            .limit(1)
            .execute()
        )
        return len(res.data) > 0

    # def get_email(self, uid: str) -> str | None:
    #     res = self.db.auth.admin.get_user_by_id(uid)
    #     return res.user.email if res and res.user else None