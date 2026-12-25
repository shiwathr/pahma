from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.models import (
    AdministrativeBoundary,
    AuditLog,
    DataSource,
    Lake,
    Place,
    PlaceName,
    River,
    Road,
    TeaEstate,
    User,
    Village,
)
from app.services.geo import compute_centroid
from app.services.geocoding import hybrid_search, reverse_geocode

router = APIRouter(tags=["Places & Search"])


def _place_to_dict(p: Place) -> dict:
    ds = p.data_source
    return {
        "id": p.id,
        "external_id": p.external_id,
        "name_en": p.name_en,
        "name_ne": p.name_ne,
        "category": p.category,
        "subcategory": p.subcategory,
        "region": p.region,
        "pilot_area": p.pilot_area,
        "elevation_m": p.elevation_m,
        "description": p.description,
        "lat": p.centroid_lat,
        "lng": p.centroid_lng,
        "geometry": p.geom_geojson,
        "properties": p.properties_json or {},
        "verification_status": p.verification_status,
        "provenance": {
            "source": ds.source if ds else "PAHMA Community",
            "licence": ds.licence if ds else "ODbL 1.0",
            "attribution": ds.attribution if ds else "© OpenStreetMap contributors",
            "collection_date": ds.collection_date if ds else None,
            "version": ds.version if ds else "1.0.0",
        },
    }


@router.get("/places")
def list_places(
    category: Optional[str] = None,
    region: Optional[str] = None,
    pilot_area: Optional[str] = None,
    q: Optional[str] = None,
    verified_only: bool = False,
    bbox: Optional[str] = Query(None, description="minLng,minLat,maxLng,maxLat"),
    limit: int = Query(default=250, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    query = db.query(Place)
    if category and category != "all":
        query = query.filter(Place.category == category)
    if region and region != "all":
        query = query.filter(Place.region.ilike(region))
    if pilot_area:
        query = query.filter(Place.pilot_area == pilot_area)
    if verified_only:
        query = query.filter(Place.verification_status == "verified")
    if q:
        pat = f"%{q.strip()}%"
        query = query.filter(or_(Place.name_en.ilike(pat), Place.name_ne.ilike(pat)))
    if bbox:
        try:
            min_lng, min_lat, max_lng, max_lat = [float(x) for x in bbox.split(",")]
            query = query.filter(
                Place.centroid_lng >= min_lng,
                Place.centroid_lng <= max_lng,
                Place.centroid_lat >= min_lat,
                Place.centroid_lat <= max_lat,
            )
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid bbox format; expected minLng,minLat,maxLng,maxLat") from exc

    rows = query.order_by(Place.name_en.asc()).limit(limit).all()
    features = [
        {
            "type": "Feature",
            "id": p.id,
            "properties": {
                "id": p.id,
                "name_en": p.name_en,
                "name_ne": p.name_ne,
                "category": p.category,
                "region": p.region,
                "pilot_area": p.pilot_area,
                "elevation_m": p.elevation_m,
                "verification_status": p.verification_status,
                "lat": p.centroid_lat,
                "lng": p.centroid_lng,
            },
            "geometry": p.geom_geojson,
        }
        for p in rows
    ]
    return {
        "count": len(rows),
        "items": [_place_to_dict(p) for p in rows],
        "geojson": {"type": "FeatureCollection", "features": features},
        "attribution": "© OpenStreetMap contributors (ODbL 1.0) & PAHMA community datasets",
    }


@router.get("/places/{place_id}")
def get_place(place_id: int, db: Session = Depends(get_db)):
    place = db.query(Place).filter(Place.id == place_id).first()
    if not place:
        raise HTTPException(status_code=404, detail="Place not found")
    data = _place_to_dict(place)
    data["aliases"] = [
        {"language_code": a.language_code, "name": a.name, "name_type": a.name_type}
        for a in place.aliases
    ]
    return data


class CreatePlaceRequest(BaseModel):
    name_en: str = Field(min_length=2, max_length=255)
    name_ne: Optional[str] = None
    category: str = Field(default="landmark")
    region: str = Field(default="Darjeeling")
    pilot_area: Optional[str] = None
    elevation_m: Optional[float] = None
    description: Optional[str] = None
    geometry: dict


@router.post("/places", status_code=201)
def create_place(payload: CreatePlaceRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role not in ("contributor", "verifier", "admin", "owner"):
        raise HTTPException(status_code=403, detail="Contributor role required")
    lat, lng = compute_centroid(payload.geometry)
    status = "verified" if user.role in ("verifier", "admin", "owner") else "field_pending"
    place = Place(
        name_en=payload.name_en.strip(),
        name_ne=payload.name_ne.strip() if payload.name_ne else None,
        category=payload.category,
        region=payload.region,
        pilot_area=payload.pilot_area,
        elevation_m=payload.elevation_m,
        description=payload.description,
        geom_geojson=payload.geometry,
        centroid_lat=lat,
        centroid_lng=lng,
        verification_status=status,
    )
    db.add(place)
    db.commit()
    db.refresh(place)
    if place.name_ne:
        db.add(PlaceName(place_id=place.id, language_code="ne", name=place.name_ne, name_type="local", is_primary=True))
    db.add(AuditLog(actor_id=user.id, actor_email=user.email, action="place.create", entity_type="place", entity_id=str(place.id), details_json={"name_en": place.name_en}))
    db.commit()
    return _place_to_dict(place)


@router.get("/search")
def search(
    q: str = Query(..., min_length=1, max_length=200),
    lang: str = Query(default="en", pattern="^(en|ne)$"),
    limit: int = Query(default=12, ge=1, le=30),
    db: Session = Depends(get_db),
):
    return hybrid_search(db, q, lang=lang, limit=limit)


@router.get("/reverse")
def reverse(
    lat: float = Query(..., ge=-90, le=90),
    lng: float = Query(..., ge=-180, le=180),
    lang: str = Query(default="en", pattern="^(en|ne)$"),
):
    return reverse_geocode(lat, lng, lang=lang)


@router.get("/pilot/tukvar")
def get_tukvar_pilot(db: Session = Depends(get_db)):
    """Returns genuine Tukvar Valley, Darjeeling pilot datasets as GeoJSON FeatureCollections."""
    pilot = "tukvar-valley"
    roads = db.query(Road).filter(Road.pilot_area == pilot).all()
    rivers = db.query(River).filter(River.pilot_area == pilot).all()
    teas = db.query(TeaEstate).filter(TeaEstate.pilot_area == pilot).all()
    villages = db.query(Village).filter(Village.pilot_area == pilot).all()
    lakes = db.query(Lake).filter(Lake.pilot_area == pilot).all()
    places = db.query(Place).filter(Place.pilot_area == pilot).all()

    return {
        "pilot": {
            "slug": pilot,
            "name_en": "Tukvar Valley, Darjeeling",
            "name_ne": "तुक्वर उपत्यका, दार्जीलिङ",
            "center": [88.257, 27.067],
            "bbox": [88.220, 27.038, 88.295, 27.098],
            "zoom": 13.5,
            "description": "Initial PAHMA local mapping pilot built from genuine OpenStreetMap community data.",
            "attribution": "© OpenStreetMap contributors (ODbL 1.0)",
        },
        "counts": {
            "places": len(places),
            "roads": len(roads),
            "rivers": len(rivers),
            "tea_estates": len(teas),
            "villages": len(villages),
            "lakes": len(lakes),
        },
        "layers": {
            "tea_estates": {
                "type": "FeatureCollection",
                "features": [
                    {"type": "Feature", "properties": {"id": t.id, "name_en": t.name_en, "name_ne": t.name_ne, "verification_status": t.verification_status}, "geometry": t.geom_geojson}
                    for t in teas
                ],
            },
            "roads": {
                "type": "FeatureCollection",
                "features": [
                    {"type": "Feature", "properties": {"id": r.id, "name_en": r.name_en, "highway_class": r.highway_class, "surface": r.surface}, "geometry": r.geom_geojson}
                    for r in roads
                ],
            },
            "rivers": {
                "type": "FeatureCollection",
                "features": [
                    {"type": "Feature", "properties": {"id": rv.id, "name_en": rv.name_en, "waterway_type": rv.waterway_type}, "geometry": rv.geom_geojson}
                    for rv in rivers
                ],
            },
            "lakes": {
                "type": "FeatureCollection",
                "features": [
                    {"type": "Feature", "properties": {"id": lk.id, "name_en": lk.name_en, "water_type": lk.water_type}, "geometry": lk.geom_geojson}
                    for lk in lakes
                ],
            },
            "villages": {
                "type": "FeatureCollection",
                "features": [
                    {"type": "Feature", "properties": {"id": v.id, "name_en": v.name_en, "name_ne": v.name_ne}, "geometry": v.geom_geojson}
                    for v in villages
                ],
            },
        },
    }


@router.get("/boundaries")
def get_boundaries(db: Session = Depends(get_db)):
    rows = db.query(AdministrativeBoundary).all()
    return {
        "type": "FeatureCollection",
        "metadata": {
            "source": "OpenStreetMap (ODbL 1.0)",
            "disclaimer": "Community-mapped boundaries; not official government delimitations.",
        },
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "id": b.id,
                    "name_en": b.name_en,
                    "name_ne": b.name_ne,
                    "admin_level": b.admin_level,
                    "is_official": b.is_official,
                    "disclaimer": b.disclaimer,
                    "verification_status": b.verification_status,
                },
                "geometry": b.geom_geojson,
            }
            for b in rows
        ],
    }
