from supabase import Client


class VoteRepo:
    def __init__(self, db: Client):
        self.db = db

    # TODO: Supabase queries for the vote tables
