from supabase import Client


class GroupRepo:
    def __init__(self, db: Client):
        self.db = db

    # TODO: Supabase queries for the group tables
