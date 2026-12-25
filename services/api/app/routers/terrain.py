from typing import List

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.services.terrain import (
    analyze_point,
    compute_watershed_summary,
    generate_contours_geojson,
    sample_profile,
)

router = APIRouter(prefix="/terrain", tags=["Terrain & DEM Analysis"])


@router.get("/elevation")
def elevation_at_point(
    lat: float = Query(..., ge=-85, le=85),
    lng: float = Query(..., ge=-180, le=180),
    z: int = Query(default=12, ge=8, le=14),
):
    try:
        return analyze_point(lat, lng, z=z)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Unable to sample DEM elevation: {exc}") from exc


@router.get("/contours")
def contours(
    min_lng: float = Query(..., ge=-180, le=180),
    min_lat: float = Query(..., ge=-85, le=85),
    max_lng: float = Query(..., ge=-180, le=180),
    max_lat: float = Query(..., ge=-85, le=85),
    interval_m: float = Query(default=100.0, ge=20.0, le=500.0),
    z: int = Query(default=12, ge=9, le=13),
):
    if max_lng <= min_lng or max_lat <= min_lat:
        raise HTTPException(status_code=400, detail="Invalid bounding box")
    if (max_lng - min_lng) > 0.6 or (max_lat - min_lat) > 0.6:
        raise HTTPException(status_code=400, detail="Please zoom in (bbox span <= 0.6°) to generate DEM contours")
    try:
        return generate_contours_geojson(min_lng, min_lat, max_lng, max_lat, interval_m=interval_m, z=z)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Contour computation failed: {exc}") from exc


@router.get("/watershed")
def watershed(
    min_lng: float = Query(..., ge=-180, le=180),
    min_lat: float = Query(..., ge=-85, le=85),
    max_lng: float = Query(..., ge=-180, le=180),
    max_lat: float = Query(..., ge=-85, le=85),
    z: int = Query(default=12, ge=9, le=13),
):
    if max_lng <= min_lng or max_lat <= min_lat:
        raise HTTPException(status_code=400, detail="Invalid bounding box")
    if (max_lng - min_lng) > 0.6 or (max_lat - min_lat) > 0.6:
        raise HTTPException(status_code=400, detail="Please zoom in (bbox span <= 0.6°) to run watershed analysis")
    try:
        return compute_watershed_summary(min_lng, min_lat, max_lng, max_lat, z=z)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Watershed analysis failed: {exc}") from exc


class ProfileRequest(BaseModel):
    coordinates: List[List[float]] = Field(..., min_length=2, max_length=500)


@router.post("/profile")
def elevation_profile(payload: ProfileRequest):
    try:
        return sample_profile(payload.coordinates, samples=32, z=11)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Elevation profile sampling failed: {exc}") from exc
