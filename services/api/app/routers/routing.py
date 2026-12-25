from typing import List

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.routing import calculate_route

router = APIRouter(prefix="/route", tags=["Navigation & Routing"])


class Waypoint(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    label: str = ""


class RouteRequest(BaseModel):
    waypoints: List[Waypoint] = Field(..., min_length=2, max_length=12)
    profile: str = Field(default="auto", pattern="^(auto|driving|bicycle|cycling|pedestrian|walking)$")
    alternatives: int = Field(default=1, ge=0, le=2)


@router.post("")
def compute_route(payload: RouteRequest):
    try:
        wps = [{"lat": w.lat, "lng": w.lng, "label": w.label} for w in payload.waypoints]
        return calculate_route(wps, profile=payload.profile, alternatives=payload.alternatives)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Routing engines (Valhalla & OSRM) could not compute a route: {exc}",
        ) from exc
