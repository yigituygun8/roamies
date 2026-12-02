from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .routers.group_router import router as group_router
from .routers.trip_router import router as trip_router
from .routers.user_router import router as user_router
from .routers.vote_router import router as vote_router

app = FastAPI(title="Roamies API")

# Needed only for Expo web; native apps ignore CORS.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def root():
    return {"message": "Roamies API is running \n localhost:8000/docs"}


app.include_router(user_router)
app.include_router(group_router)
app.include_router(trip_router)
app.include_router(vote_router)
