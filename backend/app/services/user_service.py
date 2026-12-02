from ..schemas.user_dto import UpdateProfileIn, UserProfileOut, UsernameAvailabilityOut


class UserService:
    def __init__(self, repo):
        self.repo = repo

    def get_profile(self, uid: str) -> UserProfileOut: raise NotImplementedError
    def update_profile(self, uid: str, body: UpdateProfileIn, avatar_provided: bool) -> UserProfileOut: raise NotImplementedError
    def check_username(self, uid: str, username: str) -> UsernameAvailabilityOut: raise NotImplementedError
