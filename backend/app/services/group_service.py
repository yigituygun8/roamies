from ..schemas.group_dto import GroupCreateIn, GroupOut, InviteCodeOut


class GroupService:
    def __init__(self, repo, user_repo):
        self.repo, self.user_repo = repo, user_repo

    def create(self, uid: str, body: GroupCreateIn) -> GroupOut: raise NotImplementedError
    def join_by_code(self, uid: str, code: str) -> GroupOut: raise NotImplementedError
    def get(self, uid: str, group_id: str) -> GroupOut: raise NotImplementedError
    def get_invite_code(self, uid: str, group_id: str) -> InviteCodeOut: raise NotImplementedError
    def remove_member(self, uid: str, group_id: str, user_id: str) -> None: raise NotImplementedError
