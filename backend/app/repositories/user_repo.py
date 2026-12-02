from supabase import Client


class UserRepo:
    def __init__(self, db: Client):
        self.db = db

    # TODO: Supabase queries for the user tables
