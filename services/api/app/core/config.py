import os
import secrets
from pathlib import Path
from typing import List


BASE_DIR = Path(__file__).resolve().parents[4]  # pahma/
API_DIR = Path(__file__).resolve().parents[2]   # pahma/services/api/


def _load_secret_key() -> str:
    env_val = os.getenv("PAHMA_SECRET_KEY", "").strip()
    if env_val:
        return env_val
    if os.getenv("PAHMA_ENV", "development").strip().lower() == "production":
        raise RuntimeError(
            "PAHMA_SECRET_KEY must be set in production. Generate one with: python -c \"import secrets; print(secrets.token_urlsafe(48))\""
        )
    # Ephemeral runtime secret for local development — never hardcoded in source control.
    return secrets.token_urlsafe(48)


class Settings:
    APP_NAME: str = "PAHMA API"
    APP_TITLE: str = "PAHMA — Pahadi Manchitra (पहाडी मानचित्र) Geospatial API"
    APP_VERSION: str = "1.0.0"
    ENV: str = os.getenv("PAHMA_ENV", "development")

    SECRET_KEY: str = _load_secret_key()
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(
        os.getenv("PAHMA_ACCESS_TOKEN_EXPIRE_MINUTES", "720")
    )
    RATE_LIMIT_PER_MINUTE: int = int(
        os.getenv("PAHMA_RATE_LIMIT_PER_MINUTE", "240")
    )

    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        f"sqlite:///{API_DIR / 'pahma.db'}",
    )

    ALLOWED_ORIGINS: List[str] = [
        o.strip()
        for o in os.getenv(
            "PAHMA_ALLOWED_ORIGINS",
            "http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174,http://localhost:8080,http://localhost:8081",
        ).split(",")
        if o.strip()
    ]

    BOOTSTRAP_ADMIN_EMAIL: str = os.getenv(
        "PAHMA_BOOTSTRAP_ADMIN_EMAIL", "admin@pahma.local"
    )
    # Leave empty by default; seed.py locks the bootstrap account with a random token unless explicitly configured via env.
    BOOTSTRAP_ADMIN_PASSWORD: str = os.getenv("PAHMA_BOOTSTRAP_ADMIN_PASSWORD", "")
    OWNER_EMAIL: str = os.getenv(
        "PAHMA_OWNER_EMAIL", "shiwathr@gmail.com"
    ).strip().lower()
    OWNER_PASSWORD: str = os.getenv("PAHMA_OWNER_PASSWORD", "")

    NOMINATIM_URL: str = os.getenv(
        "NOMINATIM_URL", "https://nominatim.openstreetmap.org"
    ).rstrip("/")
    PHOTON_URL: str = os.getenv(
        "PHOTON_URL", "https://photon.komoot.io"
    ).rstrip("/")
    VALHALLA_URL: str = os.getenv(
        "VALHALLA_URL", "https://valhalla1.openstreetmap.de"
    ).rstrip("/")
    OSRM_FALLBACK_URL: str = os.getenv(
        "OSRM_FALLBACK_URL", "https://router.project-osrm.org"
    ).rstrip("/")
    OVERPASS_URL: str = os.getenv(
        "OVERPASS_URL", "https://overpass-api.de/api/interpreter"
    )
    TERRARIUM_DEM_URL: str = os.getenv(
        "TERRARIUM_DEM_URL",
        "https://s3.amazonaws.com/elevation-tiles-prod/terrarium",
    ).rstrip("/")

    USER_AGENT: str = os.getenv(
        "USER_AGENT",
        "PAHMA-PahadiManchitra/1.0 (https://github.com/pahma-gis; open Eastern Himalayan mapping)",
    )

    GEODATA_DIR: Path = BASE_DIR / "geodata"
    PROCESSED_DIR: Path = GEODATA_DIR / "processed"
    BOUNDARIES_DIR: Path = GEODATA_DIR / "boundaries"
    ELEVATION_CACHE_DIR: Path = GEODATA_DIR / "elevation" / "tile_cache"


settings = Settings()
