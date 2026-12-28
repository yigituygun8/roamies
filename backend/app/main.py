from fastapi import FastAPI

from .routers.group_router import router as group_router
from .routers.user_router import router as user_router
from .routers.health import router as health_router
from .routers.itinerary import router as itinerary_router

app = FastAPI(title="Roamies API")

@app.get("/")
def root():
    return {"message": "Roamies API is running \n localhost:8000/docs"}

app.include_router(group_router)
app.include_router(user_router)
app.include_router(health_router)
app.include_router(itinerary_router)