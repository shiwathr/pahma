import math
from typing import Any, Dict, List

import httpx

from app.core.config import settings
from app.services.terrain import sample_profile


def decode_polyline(encoded: str, precision: int = 6) -> List[List[float]]:
    """Decodes Valhalla polyline6 (or OSRM polyline5) into [[lng, lat], ...]."""
    factor = 10 ** precision
    index = 0
    lat = 0
    lng = 0
    coords: List[List[float]] = []
    length = len(encoded)
    while index < length:
        for is_lng in (False, True):
            shift = 0
            result = 0
            while True:
                b = ord(encoded[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if is_lng:
                lng += delta
            else:
                lat += delta
        coords.append([round(lng / factor, 6), round(lat / factor, 6)])
    return coords


def _valhalla_costing(profile: str) -> str:
    return {
        "auto": "auto",
        "driving": "auto",
        "bicycle": "bicycle",
        "cycling": "bicycle",
        "pedestrian": "pedestrian",
        "walking": "pedestrian",
    }.get(profile.lower(), "auto")


def _mountain_advisories(elev_profile: Dict[str, Any], profile: str) -> List[str]:
    notes: List[str] = []
    max_grade = elev_profile.get("max_grade_pct", 0.0)
    max_elev = elev_profile.get("max_elev_m", 0.0)
    ascent = elev_profile.get("ascent_m", 0.0)
    steep = elev_profile.get("steep_segments", 0)

    if max_grade >= 14.0:
        notes.append(f"Extreme mountain gradient detected ({max_grade:.1f}%). Use low gear / caution in wet monsoon conditions.")
    elif max_grade >= 9.0:
        notes.append(f"Steep Himalayan gradient ({max_grade:.1f}%, {steep} steep segments). Allow extra travel time.")

    if ascent >= 500:
        notes.append(f"Significant cumulative climb: +{ascent:.0f} m ascent.")
    if max_elev >= 2500:
        notes.append(f"High-altitude section reaching {max_elev:.0f} m. Weather and fog can change rapidly.")
    if profile in ("bicycle", "cycling") and max_grade >= 8.0:
        notes.append("Sustained hill climb — consider lower gearing and extra hydration.")
    if not notes:
        notes.append("Moderate terrain gradient based on open elevation sampling.")
    return notes


def _route_with_valhalla(waypoints: List[Dict[str, float]], profile: str, alternatives: int) -> Dict[str, Any]:
    costing = _valhalla_costing(profile)
    payload: Dict[str, Any] = {
        "locations": [{"lat": wp["lat"], "lon": wp["lng"]} for wp in waypoints],
        "costing": costing,
        "directions_options": {"units": "kilometers", "language": "en-US"},
        "alternates": min(2, max(0, alternatives)),
    }
    if costing == "auto":
        payload["costing_options"] = {"auto": {"use_tolls": 0.5, "use_highways": 0.8}}
    elif costing == "bicycle":
        payload["costing_options"] = {"bicycle": {"use_hills": 0.4, "bicycle_type": "Mountain"}}
    elif costing == "pedestrian":
        payload["costing_options"] = {"pedestrian": {"use_hills": 0.6, "walking_speed": 4.2}}

    with httpx.Client(timeout=20.0, headers={"User-Agent": settings.USER_AGENT}) as client:
        resp = client.post(f"{settings.VALHALLA_URL}/route", json=payload)
        resp.raise_for_status()
        data = resp.json()

    trips = [data["trip"]]
    for alt in data.get("alternates", []):
        if "trip" in alt:
            trips.append(alt["trip"])

    routes_out = []
    for idx, trip in enumerate(trips):
        full_coords: List[List[float]] = []
        maneuvers = []
        for leg in trip.get("legs", []):
            pts = decode_polyline(leg["shape"], precision=6)
            if full_coords and pts:
                full_coords.extend(pts[1:])
            else:
                full_coords.extend(pts)
            for m in leg.get("maneuvers", []):
                maneuvers.append({
                    "instruction": m.get("instruction", ""),
                    "length_km": round(float(m.get("length", 0.0)), 3),
                    "time_s": round(float(m.get("time", 0.0)), 1),
                    "type": m.get("type", 0),
                })

        elev_profile: Dict[str, Any] = {"points": [], "ascent_m": 0.0, "descent_m": 0.0, "max_grade_pct": 0.0}
        if idx == 0 and len(full_coords) >= 2:
            try:
                elev_profile = sample_profile(full_coords, samples=28, z=11)
            except Exception:
                pass

        summary = trip.get("summary", {})
        dist_m = float(summary.get("length", 0.0)) * 1000.0
        dur_s = float(summary.get("time", 0.0))

        routes_out.append({
            "index": idx,
            "label": "Recommended Route" if idx == 0 else f"Alternative {idx}",
            "distance_m": round(dist_m, 1),
            "distance_km": round(dist_m / 1000.0, 2),
            "duration_s": round(dur_s, 1),
            "duration_min": round(dur_s / 60.0, 1),
            "geojson": {
                "type": "Feature",
                "properties": {"profile": profile, "index": idx, "engine": "valhalla"},
                "geometry": {"type": "LineString", "coordinates": full_coords},
            },
            "maneuvers": maneuvers,
            "elevation_profile": elev_profile,
            "mountain_advisories": _mountain_advisories(elev_profile, profile) if idx == 0 else [],
        })

    return {
        "engine": "Valhalla (OpenStreetMap)",
        "engine_url": settings.VALHALLA_URL,
        "profile": profile,
        "costing": costing,
        "routes": routes_out,
        "attribution": "Routing powered by Valhalla using © OpenStreetMap contributors (ODbL)",
    }


def _route_with_osrm(waypoints: List[Dict[str, float]], profile: str, alternatives: int) -> Dict[str, Any]:
    osrm_profile = {
        "auto": "driving", "driving": "driving",
        "bicycle": "bike", "cycling": "bike",
        "pedestrian": "foot", "walking": "foot",
    }.get(profile.lower(), "driving")
    coord_str = ";".join(f"{wp['lng']},{wp['lat']}" for wp in waypoints)
    url = f"{settings.OSRM_FALLBACK_URL}/route/v1/{osrm_profile}/{coord_str}"
    params = {
        "overview": "full",
        "geometries": "geojson",
        "steps": "true",
        "alternatives": "true" if alternatives > 0 else "false",
    }
    with httpx.Client(timeout=15.0, headers={"User-Agent": settings.USER_AGENT}) as client:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        data = resp.json()

    routes_out = []
    for idx, r in enumerate(data.get("routes", [])[: 1 + alternatives]):
        coords = r["geometry"]["coordinates"]
        maneuvers = []
        for leg in r.get("legs", []):
            for s in leg.get("steps", []):
                maneuvers.append({
                    "instruction": s.get("name") or s.get("maneuver", {}).get("type", "Continue"),
                    "length_km": round(float(s.get("distance", 0.0)) / 1000.0, 3),
                    "time_s": round(float(s.get("duration", 0.0)), 1),
                    "type": 0,
                })
        elev_profile: Dict[str, Any] = {"points": [], "ascent_m": 0.0, "descent_m": 0.0, "max_grade_pct": 0.0}
        if idx == 0 and len(coords) >= 2:
            try:
                elev_profile = sample_profile(coords, samples=28, z=11)
            except Exception:
                pass
        routes_out.append({
            "index": idx,
            "label": "Recommended Route" if idx == 0 else f"Alternative {idx}",
            "distance_m": round(float(r["distance"]), 1),
            "distance_km": round(float(r["distance"]) / 1000.0, 2),
            "duration_s": round(float(r["duration"]), 1),
            "duration_min": round(float(r["duration"]) / 60.0, 1),
            "geojson": {
                "type": "Feature",
                "properties": {"profile": profile, "index": idx, "engine": "osrm"},
                "geometry": r["geometry"],
            },
            "maneuvers": maneuvers,
            "elevation_profile": elev_profile,
            "mountain_advisories": _mountain_advisories(elev_profile, profile) if idx == 0 else [],
        })
    return {
        "engine": "OSRM fallback (OpenStreetMap)",
        "engine_url": settings.OSRM_FALLBACK_URL,
        "profile": profile,
        "costing": osrm_profile,
        "routes": routes_out,
        "attribution": "Routing powered by OSRM using © OpenStreetMap contributors (ODbL)",
    }


def calculate_route(waypoints: List[Dict[str, float]], profile: str = "auto", alternatives: int = 1) -> Dict[str, Any]:
    if len(waypoints) < 2:
        raise ValueError("At least 2 waypoints are required to compute a route")
    try:
        return _route_with_valhalla(waypoints, profile, alternatives)
    except Exception as valhalla_err:
        res = _route_with_osrm(waypoints, profile, alternatives)
        res["fallback_reason"] = f"Valhalla unavailable: {type(valhalla_err).__name__}"
        return res
