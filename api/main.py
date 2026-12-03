
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.catalog import router as catalog_router
from api.planner import calendar_router, timetable_router
from api.supabase import lifespan

app = FastAPI(
    title="PKNU Planner API",
    version="1.0.0",
    lifespan=lifespan
)

# UniPlan 프론트엔드의 요청 허용
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://uniplan-torv.onrender.com",
        "http://localhost:5173",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(catalog_router, prefix="/api/v1")
app.include_router(timetable_router, prefix="/api/v1")
app.include_router(calendar_router, prefix="/api/v1")


@app.get("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.catalog import router as catalog_router
from api.planner import calendar_router, timetable_router
from api.supabase import lifespan

app = FastAPI(
    title="PKNU Planner API",
    version="1.0.0",
    lifespan=lifespan
)

# UniPlan 프론트엔드의 요청 허용
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://uniplan-torv.onrender.com",
        "http://localhost:5173",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(catalog_router, prefix="/api/v1")
app.include_router(timetable_router, prefix="/api/v1")
app.include_router(calendar_router, prefix="/api/v1")


@app.get("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}
