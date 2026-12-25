from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.models import SavedLocation, SavedRoute, User

router = APIRouter(prefix="/saved", tags=["Saved Locations & Routes"])


class SaveLocationRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    name_ne: Optional[str] = None
    category: str = "bookmark"
    notes: Optional[str] = None
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    elevation_m: Optional[float] = None
    place_id: Optional[int] = None


class SaveRouteRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    profile: str = "auto"
    distance_m: float
    duration_s: float
    ascent_m: Optional[float] = None
    descent_m: Optional[float] = None
    waypoints: List[Dict[str, Any]]
    route_geojson: Dict[str, Any]
    engine: str = "Valhalla"


@router.get("/locations")
def list_saved_locations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(SavedLocation).filter(SavedLocation.user_id == user.id).order_by(SavedLocation.created_at.desc()).all()
    return {
        "count": len(rows),
        "items": [
            {
                "id": r.id,
                "name": r.name,
                "name_ne": r.name_ne,
                "category": r.category,
                "notes": r.notes,
                "lat": r.lat,
                "lng": r.lng,
                "elevation_m": r.elevation_m,
                "place_id": r.place_id,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@router.post("/locations", status_code=status.HTTP_201_CREATED)
def save_location(payload: SaveLocationRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    loc = SavedLocation(
        user_id=user.id,
        name=payload.name.strip(),
        name_ne=payload.name_ne,
        category=payload.category,
        notes=payload.notes,
        lat=payload.lat,
        lng=payload.lng,
        elevation_m=payload.elevation_m,
        place_id=payload.place_id,
    )
    db.add(loc)
    db.commit()
    db.refresh(loc)
    return {"id": loc.id, "name": loc.name, "lat": loc.lat, "lng": loc.lng}


@router.delete("/locations/{loc_id}")
def delete_saved_location(loc_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    loc = db.query(SavedLocation).filter(SavedLocation.id == loc_id, SavedLocation.user_id == user.id).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Saved location not found")
    db.delete(loc)
    db.commit()
    return {"deleted": True, "id": loc_id}


@router.get("/routes")
def list_saved_routes(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(SavedRoute).filter(SavedRoute.user_id == user.id).order_by(SavedRoute.created_at.desc()).all()
    return {
        "count": len(rows),
        "items": [
            {
                "id": r.id,
                "name": r.name,
                "profile": r.profile,
                "distance_m": r.distance_m,
                "duration_s": r.duration_s,
                "ascent_m": r.ascent_m,
                "descent_m": r.descent_m,
                "waypoints": r.waypoints_json,
                "route_geojson": r.route_geojson,
                "engine": r.engine,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@router.post("/routes", status_code=status.HTTP_201_CREATED)
def save_route(payload: SaveRouteRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rt = SavedRoute(
        user_id=user.id,
        name=payload.name.strip(),
        profile=payload.profile,
        distance_m=payload.distance_m,
        duration_s=payload.duration_s,
        ascent_m=payload.ascent_m,
        descent_m=payload.descent_m,
        waypoints_json=payload.waypoints,
        route_geojson=payload.route_geojson,
        engine=payload.engine,
    )
    db.add(rt)
    db.commit()
    db.refresh(rt)
    return {"id": rt.id, "name": rt.name, "distance_m": rt.distance_m}


@router.delete("/routes/{route_id}")
def delete_saved_route(route_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rt = db.query(SavedRoute).filter(SavedRoute.id == route_id, SavedRoute.user_id == user.id).first()
    if not rt:
        raise HTTPException(status_code=404, detail="Saved route not found")
    db.delete(rt)
    db.commit()
    return {"deleted": True, "id": route_id}
