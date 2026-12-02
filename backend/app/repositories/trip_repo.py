from supabase import Client


class TripRepo:
    def __init__(self, db: Client):
        self.db = db

    # TODO: Supabase queries for the trip tables
