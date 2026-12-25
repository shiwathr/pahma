import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine, get_db_capabilities
from app.core.rate_limit import RateLimitMiddleware
from app.routers import admin, auth, gis, offline, places, routing, saved, studio, terrain
from app.seed import seed_database

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("pahma.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing PAHMA database schema...")
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    except Exception as exc:
        logger.exception("Seed step encountered an issue: %s", exc)
    finally:
        db.close()
    yield
    logger.info("PAHMA API shutting down.")


app = FastAPI(
    title=settings.APP_TITLE,
    version=settings.APP_VERSION,
    description=(
        "Independent open-source geospatial intelligence, navigation, GIS, and terrain API "
        "originating in the Eastern Himalayas (Darjeeling, Kalimpong, Sikkim, Siliguri, Dooars). "
        "Powered by OpenStreetMap, Valhalla, Photon/Nominatim, AWS Terrarium DEM, and PostGIS."
    ),
    lifespan=lifespan,
)

app.add_middleware(RateLimitMiddleware, max_per_minute=settings.RATE_LIMIT_PER_MINUTE)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s: %s", request.method, request.url.path, exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "path": str(request.url.path)},
    )


@app.get("/api/v1/health", tags=["System"])
def health():
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "environment": settings.ENV,
        "database": get_db_capabilities(),
        "open_services": {
            "nominatim": settings.NOMINATIM_URL,
            "photon": settings.PHOTON_URL,
            "valhalla": settings.VALHALLA_URL,
            "osrm_fallback": settings.OSRM_FALLBACK_URL,
            "terrarium_dem": settings.TERRARIUM_DEM_URL,
        },
        "attribution": "© OpenStreetMap contributors (ODbL 1.0) | AWS Open Data Terrarium DEM",
    }


PREFIX = "/api/v1"
app.include_router(auth.router, prefix=PREFIX)
app.include_router(places.router, prefix=PREFIX)
app.include_router(routing.router, prefix=PREFIX)
app.include_router(gis.router, prefix=PREFIX)
app.include_router(terrain.router, prefix=PREFIX)
app.include_router(studio.router, prefix=PREFIX)
app.include_router(saved.router, prefix=PREFIX)
app.include_router(offline.router, prefix=PREFIX)
app.include_router(admin.router, prefix=PREFIX)


@app.get("/", tags=["System"])
def root():
    return {
        "name": "PAHMA — Pahadi Manchitra (पहाडी मानचित्र)",
        "tagline": "A map of our mountains, built by us.",
        "docs": "/docs",
        "health": "/api/v1/health",
    }
