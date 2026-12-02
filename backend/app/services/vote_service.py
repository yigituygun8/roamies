from ..schemas.vote_dto import VoteOut, VoteProgressOut, VoteResultsOut


class VoteService:
    def __init__(self, repo, trip_repo, group_repo):
        self.repo, self.trip_repo, self.group_repo = repo, trip_repo, group_repo

    def list_mine(self, uid: str, trip_id: str) -> list[VoteOut]: raise NotImplementedError
    def cast(self, uid: str, trip_id: str, place_id: str, liked: bool) -> VoteProgressOut: raise NotImplementedError
    def progress(self, uid: str, trip_id: str) -> VoteProgressOut: raise NotImplementedError
    def results(self, uid: str, trip_id: str) -> VoteResultsOut: raise NotImplementedError
