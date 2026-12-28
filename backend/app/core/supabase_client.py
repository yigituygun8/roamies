from supabase import Client, create_client

from app.core.config import settings

def get_supabase_client() -> Client:
    return create_client(
        settings.supabase_url,
        settings.supabase_publishable_key
    )

def get_supabase_admin_client() -> Client:
    """Bypasses RLS: every route using it must check membership itself."""
    return create_client(
        settings.supabase_url,
        settings.supabase_service_role_key
    )