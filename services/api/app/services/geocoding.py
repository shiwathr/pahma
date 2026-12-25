from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.models import Place, PlaceName


def search_local_places(db: Session, query: str, limit: int = 12) -> List[Dict[str, Any]]:
    q = f"%{query.strip()}%"
    alias_place_ids = (
        db.query(PlaceName.place_id)
        .filter(PlaceName.name.ilike(q))
        .distinct()
        .all()
    )
    ids = [r[0] for r in alias_place_ids]

    cond = or_(
        Place.name_en.ilike(q),
        Place.name_ne.ilike(q),
        Place.category.ilike(q),
        Place.region.ilike(q),
        Place.id.in_(ids) if ids else False,
    )
    rows = db.query(Place).filter(cond).limit(limit).all()
    results = []
    for p in rows:
        results.append({
            "id": p.id,
            "name_en": p.name_en,
            "name_ne": p.name_ne,
            "display_name": f"{p.name_en}" + (f" ({p.name_ne})" if p.name_ne else "") + f", {p.region}",
            "category": p.category,
            "region": p.region,
            "pilot_area": p.pilot_area,
            "lat": p.centroid_lat,
            "lng": p.centroid_lng,
            "elevation_m": p.elevation_m,
            "verification_status": p.verification_status,
            "source": "pahma_db",
        })
    return results


def search_photon(query: str, lang: str = "en", limit: int = 6) -> List[Dict[str, Any]]:
    """Queries open Photon geocoder biased toward Darjeeling / Eastern Himalayas."""
    params = {
        "q": query,
        "limit": limit,
        "lat": 27.0410,
        "lon": 88.2627,
        "lang": "en",
    }
    try:
        with httpx.Client(timeout=6.0, headers={"User-Agent": settings.USER_AGENT}) as client:
            resp = client.get(f"{settings.PHOTON_URL}/api/", params=params)
            resp.raise_for_status()
            data = resp.json()
    except Exception:
        return []

    out = []
    for f in data.get("features", []):
        props = f.get("properties", {})
        coords = f.get("geometry", {}).get("coordinates", [0, 0])
        name = props.get("name") or props.get("street") or props.get("city") or query
        parts = [name, props.get("city") or props.get("county"), props.get("state"), props.get("country")]
        display = ", ".join(dict.fromkeys([p for p in parts if p]))
        out.append({
            "id": None,
            "osm_id": f"{props.get('osm_type', '')}{props.get('osm_id', '')}",
            "name_en": name,
            "name_ne": props.get("name:ne"),
            "display_name": display,
            "category": props.get("osm_value") or props.get("type") or "place",
            "region": props.get("county") or props.get("state") or "Eastern Himalayas",
            "lat": coords[1],
            "lng": coords[0],
            "verification_status": "osm_community",
            "source": "photon_osm",
        })
    return out


def search_nominatim(query: str, lang: str = "en", limit: int = 6) -> List[Dict[str, Any]]:
    params = {
        "q": query,
        "format": "jsonv2",
        "limit": limit,
        "namedetails": 1,
        "accept-language": "ne,en" if lang == "ne" else "en,ne",
        "viewbox": "87.5,28.2,89.9,26.3",  # Eastern Himalayas bias box
    }
    try:
        with httpx.Client(timeout=6.0, headers={"User-Agent": settings.USER_AGENT}) as client:
            resp = client.get(f"{settings.NOMINATIM_URL}/search", params=params)
            resp.raise_for_status()
            rows = resp.json()
    except Exception:
        return []

    out = []
    for r in rows:
        nd = r.get("namedetails") or {}
        out.append({
            "id": None,
            "osm_id": f"{r.get('osm_type', '')}/{r.get('osm_id', '')}",
            "name_en": nd.get("name:en") or nd.get("name") or r.get("name") or query,
            "name_ne": nd.get("name:ne"),
            "display_name": r.get("display_name", ""),
            "category": r.get("type") or r.get("class") or "place",
            "region": "Eastern Himalayas",
            "lat": float(r["lat"]),
            "lng": float(r["lon"]),
            "verification_status": "osm_community",
            "source": "nominatim_osm",
        })
    return out


def hybrid_search(db: Session, query: str, lang: str = "en", limit: int = 12) -> Dict[str, Any]:
    local = search_local_places(db, query, limit=limit)
    remote = search_photon(query, lang=lang, limit=max(4, limit - len(local)))
    if not remote:
        remote = search_nominatim(query, lang=lang, limit=max(4, limit - len(local)))

    seen = set()
    merged: List[Dict[str, Any]] = []
    for item in local + remote:
        key = (round(item["lat"], 3), round(item["lng"], 3), item["name_en"].lower())
        if key in seen:
            continue
        seen.add(key)
        merged.append(item)

    return {
        "query": query,
        "lang": lang,
        "count": len(merged),
        "results": merged[:limit],
        "sources": list(dict.fromkeys(r["source"] for r in merged)),
        "attribution": "Search powered by PAHMA PostGIS/DB + OpenStreetMap Photon/Nominatim (ODbL)",
    }


def reverse_geocode(lat: float, lng: float, lang: str = "en") -> Dict[str, Any]:
    params = {
        "lat": lat,
        "lon": lng,
        "format": "jsonv2",
        "namedetails": 1,
        "accept-language": "ne,en" if lang == "ne" else "en,ne",
        "zoom": 16,
    }
    try:
        with httpx.Client(timeout=6.0, headers={"User-Agent": settings.USER_AGENT}) as client:
            resp = client.get(f"{settings.NOMINATIM_URL}/reverse", params=params)
            resp.raise_for_status()
            data = resp.json()
            nd = data.get("namedetails") or {}
            return {
                "lat": lat,
                "lng": lng,
                "name_en": nd.get("name:en") or nd.get("name") or data.get("name") or "Unnamed Location",
                "name_ne": nd.get("name:ne"),
                "display_name": data.get("display_name", f"{lat:.5f}, {lng:.5f}"),
                "address": data.get("address", {}),
                "source": "nominatim_osm",
                "attribution": "© OpenStreetMap contributors (ODbL)",
            }
    except Exception:
        return {
            "lat": lat,
            "lng": lng,
            "name_en": f"{lat:.5f}, {lng:.5f}",
            "name_ne": None,
            "display_name": f"Coordinates {lat:.5f}, {lng:.5f} (reverse geocoder unavailable)",
            "address": {},
            "source": "coordinates_only",
            "attribution": "",
        }
