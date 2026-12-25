#!/usr/bin/env python3
"""
PAHMA — Fetch genuine OpenStreetMap data via Overpass API.
Saves raw OSM JSON in geodata/raw/ and processed provenance-tagged GeoJSON in geodata/processed/ & geodata/boundaries/.

License: © OpenStreetMap contributors (ODbL 1.0)
"""
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import httpx

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "geodata" / "raw"
PROC_DIR = ROOT / "geodata" / "processed"
BOUND_DIR = ROOT / "geodata" / "boundaries"
OVERPASS_URLS = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass-api.de/api/interpreter",
]
HEADERS = {"User-Agent": "PAHMA-PahadiManchitra/1.0 (Eastern Himalayan Open Mapping Pilot)"}

COLLECTION_DATE = datetime.now(timezone.utc).strftime("%Y-%m-%d")

PROVENANCE = {
    "source": "OpenStreetMap (Overpass API)",
    "licence": "ODbL 1.0 (Open Database License)",
    "attribution": "© OpenStreetMap contributors",
    "collection_date": COLLECTION_DATE,
    "verification_status": "osm_community",
    "version": "1.0.0",
}


def query_overpass(ql: str, label: str, retries: int = 2) -> Dict[str, Any]:
    for url in OVERPASS_URLS:
        for attempt in range(1, retries + 1):
            try:
                print(f"[{label}] Querying {url} (attempt {attempt})...")
                with httpx.Client(timeout=60.0, headers=HEADERS) as client:
                    r = client.post(url, data={"data": ql})
                    r.raise_for_status()
                    data = r.json()
                    print(f"[{label}] Received {len(data.get('elements', []))} elements.")
                    return data
            except Exception as e:
                print(f"[{label}] Error on {url}: {e}")
                if attempt < retries:
                    time.sleep(2 * attempt)
    raise RuntimeError(f"Failed Overpass query for {label} across all mirrors")


def osm_geom_to_geojson(el: Dict[str, Any]):
    etype = el.get("type")
    if etype == "node" and "lat" in el and "lon" in el:
        return {"type": "Point", "coordinates": [el["lon"], el["lat"]]}
    if etype == "way" and "geometry" in el:
        pts = [[p["lon"], p["lat"]] for p in el["geometry"]]
        if len(pts) < 2:
            return None
        tags = el.get("tags", {})
        is_area = (
            pts[0] == pts[-1]
            and len(pts) >= 4
            and any(k in tags for k in ("landuse", "natural", "leisure", "building", "amenity", "tourism"))
            and tags.get("highway") is None
            and tags.get("waterway") is None
        )
        if is_area:
            return {"type": "Polygon", "coordinates": [pts]}
        return {"type": "LineString", "coordinates": pts}
    if "center" in el:
        return {"type": "Point", "coordinates": [el["center"]["lon"], el["center"]["lat"]]}
    return None


def classify_place(tags: Dict[str, Any]) -> str:
    if tags.get("crop") == "tea" or "tea" in (tags.get("name", "").lower()):
        if tags.get("landuse") in ("farmland", "orchard", "plant_nursery", "industrial") or "tea estate" in tags.get("name", "").lower() or "tea garden" in tags.get("name", "").lower():
            return "tea_estate"
    if tags.get("amenity") in ("school", "college", "university", "kindergarten"):
        return "school"
    if tags.get("amenity") in ("hospital", "clinic", "doctors", "pharmacy"):
        return "hospital"
    if tags.get("tourism") in ("viewpoint", "attraction", "museum", "hotel", "guest_house", "hostel", "camp_site", "information"):
        return "tourism"
    if tags.get("amenity") == "place_of_worship" or tags.get("historic"):
        return "landmark"
    if tags.get("natural") in ("peak", "spring", "water", "lake", "waterfall"):
        return "water" if tags.get("natural") in ("spring", "water", "lake", "waterfall") else "landmark"
    if tags.get("place") in ("village", "hamlet", "suburb", "neighbourhood", "locality"):
        return "village"
    if tags.get("place") in ("city", "town"):
        return "town"
    if tags.get("amenity") in ("marketplace", "townhall", "post_office", "bank", "bus_station"):
        return "landmark"
    if tags.get("landuse") == "farmland":
        return "agriculture"
    return "landmark"


def fetch_tukvar_pilot():
    # Genuine bounding box covering Tukvar Valley & North Darjeeling slopes (Tukvar TG, Patlebas, Lebong, Badamtam edge)
    bbox = "27.038,88.220,27.098,88.295"
    ql = f"""
    [out:json][timeout:45];
    (
      node["place"]({bbox});
      way["landuse"~"farmland|orchard|forest|meadow"]({bbox});
      relation["landuse"~"farmland|orchard"]({bbox});
      nwr["amenity"~"school|college|hospital|clinic|pharmacy|place_of_worship|marketplace|post_office|bus_station"]({bbox});
      nwr["tourism"~"viewpoint|attraction|museum|guest_house|homestay|camp_site|hotel"]({bbox});
      nwr["historic"]({bbox});
      node["natural"~"peak|spring|waterfall"]({bbox});
      way["waterway"~"river|stream"]({bbox});
      way["natural"="water"]({bbox});
      way["highway"~"primary|secondary|tertiary|unclassified|residential|track|path|footway|steps"]({bbox});
    );
    out geom;
    """
    raw = query_overpass(ql, "tukvar_pilot")
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    PROC_DIR.mkdir(parents=True, exist_ok=True)
    (RAW_DIR / "tukvar_pilot_osm.json").write_text(json.dumps(raw, ensure_ascii=False))

    places, roads, rivers, tea_estates, villages, lakes = [], [], [], [], [], []
    seen = set()

    for el in raw.get("elements", []):
        tags = el.get("tags") or {}
        if not tags:
            continue
        eid = f"osm:{el['type']}/{el['id']}"
        if eid in seen:
            continue
        geom = osm_geom_to_geojson(el)
        if not geom:
            continue
        seen.add(eid)
        name_en = tags.get("name:en") or tags.get("name") or ""
        name_ne = tags.get("name:ne")
        props = {
            "external_id": eid,
            "name_en": name_en,
            "name_ne": name_ne,
            "osm_tags": {k: v for k, v in tags.items() if k in ("amenity", "tourism", "highway", "surface", "waterway", "natural", "landuse", "crop", "place", "ele", "historic", "religion", "denomination", "width", "tracktype")},
            "pilot_area": "tukvar-valley",
            "region": "Darjeeling",
            "source": PROVENANCE["source"],
            "licence": PROVENANCE["licence"],
            "verification_status": "osm_community",
        }
        ele = None
        if "ele" in tags:
            try:
                ele = float(str(tags["ele"]).replace("m", "").strip().split(";")[0])
            except ValueError:
                pass
        props["elevation_m"] = ele

        # Categorize into domain layers
        if "highway" in tags and geom["type"] == "LineString":
            roads.append({"type": "Feature", "properties": props, "geometry": geom})
            continue
        if "waterway" in tags and geom["type"] == "LineString":
            rivers.append({"type": "Feature", "properties": props, "geometry": geom})
            continue
        if tags.get("natural") == "water" and geom["type"] == "Polygon":
            lakes.append({"type": "Feature", "properties": props, "geometry": geom})
            continue

        is_tea = (
            tags.get("crop") == "tea"
            or "tea garden" in name_en.lower()
            or "tea estate" in name_en.lower()
            or "tukvar" in name_en.lower() and tags.get("landuse") in ("farmland", "orchard")
        )
        if is_tea and geom["type"] == "Polygon":
            props["category"] = "tea_estate"
            if not name_en:
                props["name_en"] = "Tea Cultivation Block (OSM)"
            tea_estates.append({"type": "Feature", "properties": props, "geometry": geom})
            if name_en:
                places.append({"type": "Feature", "properties": props, "geometry": geom})
            continue

        if tags.get("place") in ("village", "hamlet", "suburb", "neighbourhood", "locality") and name_en:
            props["category"] = "village"
            villages.append({"type": "Feature", "properties": props, "geometry": geom})
            places.append({"type": "Feature", "properties": props, "geometry": geom})
            continue

        if name_en:
            props["category"] = classify_place(tags)
            places.append({"type": "Feature", "properties": props, "geometry": geom})

    def write_fc(filename: str, features: List[Dict[str, Any]], title: str):
        fc = {
            "type": "FeatureCollection",
            "metadata": {**PROVENANCE, "title": title, "pilot_area": "tukvar-valley", "feature_count": len(features)},
            "features": features,
        }
        (PROC_DIR / filename).write_text(json.dumps(fc, ensure_ascii=False, indent=2))
        print(f"  -> Wrote {filename}: {len(features)} features")

    write_fc("tukvar_places.geojson", places, "Tukvar Valley Pilot — Places & POIs")
    write_fc("tukvar_roads.geojson", roads, "Tukvar Valley Pilot — Roads & Footpaths")
    write_fc("tukvar_rivers.geojson", rivers, "Tukvar Valley Pilot — Rivers & Streams")
    write_fc("tukvar_tea_estates.geojson", tea_estates, "Tukvar Valley Pilot — Tea Gardens & Agricultural Land")
    write_fc("tukvar_villages.geojson", villages, "Tukvar Valley Pilot — Villages & Divisions")
    write_fc("tukvar_lakes.geojson", lakes, "Tukvar Valley Pilot — Lakes & Ponds")


def fetch_eastern_himalayas_regional():
    """Fetch major towns, tea estates, tourism viewpoints, hospitals, peaks, and rivers across Darjeeling/Kalimpong/Sikkim/Siliguri/Dooars."""
    bbox = "26.60,87.95,27.60,89.10"
    ql = f"""
    [out:json][timeout:45];
    (
      node["place"~"city|town"]({bbox});
      node["place"="village"]["name:ne"]({bbox});
      node["natural"="peak"]["name"]({bbox});
      node["tourism"~"viewpoint|attraction"]["name"]({bbox});
      node["amenity"~"hospital"]["name"]({bbox});
      node["name"~"Tea Estate|Tea Garden",i]({bbox});
      node["amenity"="university"]["name"]({bbox});
      node["historic"~"monastery|memorial|monument"]["name"]({bbox});
      node["railway"="station"]["name"](26.65,88.15,27.10,88.65);
    );
    out center;
    """
    raw = query_overpass(ql, "eastern_himalayas_regional")
    (RAW_DIR / "eastern_himalayas_pois_osm.json").write_text(json.dumps(raw, ensure_ascii=False))

    features = []
    seen = set()
    for el in raw.get("elements", []):
        tags = el.get("tags") or {}
        name_en = tags.get("name:en") or tags.get("name")
        if not name_en:
            continue
        eid = f"osm:{el['type']}/{el['id']}"
        if eid in seen:
            continue
        geom = osm_geom_to_geojson(el)
        if not geom:
            continue
        seen.add(eid)
        lat = geom["coordinates"][1] if geom["type"] == "Point" else 27.04
        lng = geom["coordinates"][0] if geom["type"] == "Point" else 88.26
        # Assign coarse regional label strictly by known geography
        if lat >= 27.11 and lng <= 88.90 and lng >= 88.0:
            region = "Sikkim"
        elif lng >= 88.42 and lat >= 26.95 and lat < 27.15:
            region = "Kalimpong"
        elif lng >= 88.55 and lat < 26.95:
            region = "Dooars"
        elif lat < 26.82 and lng < 88.55:
            region = "Siliguri"
        else:
            region = "Darjeeling"

        ele = None
        if "ele" in tags:
            try:
                ele = float(str(tags["ele"]).replace("m", "").strip().split(";")[0])
            except ValueError:
                pass
        cat = classify_place(tags)
        if tags.get("railway") == "station":
            cat = "landmark"
        features.append({
            "type": "Feature",
            "properties": {
                "external_id": eid,
                "name_en": name_en,
                "name_ne": tags.get("name:ne"),
                "category": cat,
                "region": region,
                "elevation_m": ele,
                "osm_tags": {k: v for k, v in tags.items() if k in ("place", "natural", "tourism", "amenity", "historic", "railway", "ele", "crop", "wikidata", "wikipedia")},
                "source": PROVENANCE["source"],
                "licence": PROVENANCE["licence"],
                "verification_status": "osm_community",
            },
            "geometry": geom,
        })

    fc = {
        "type": "FeatureCollection",
        "metadata": {**PROVENANCE, "title": "Eastern Himalayas Regional Places & POIs", "feature_count": len(features)},
        "features": features,
    }
    (PROC_DIR / "eastern_himalayas_places.geojson").write_text(json.dumps(fc, ensure_ascii=False, indent=2))
    print(f"  -> Wrote eastern_himalayas_places.geojson: {len(features)} features")


def fetch_admin_boundaries():
    """Fetch OSM administrative boundary polygons (simplified via out geom) for Darjeeling, Kalimpong, Sikkim."""
    BOUND_DIR.mkdir(parents=True, exist_ok=True)
    ql = """
    [out:json][timeout:60];
    (
      relation["boundary"="administrative"]["name"~"^(Darjeeling|Kalimpong|Sikkim)$"]["admin_level"~"^(4|5|6)$"](26.5,87.8,28.2,89.2);
    );
    out geom;
    """
    raw = query_overpass(ql, "admin_boundaries")
    (RAW_DIR / "admin_boundaries_osm.json").write_text(json.dumps(raw, ensure_ascii=False))

    features = []
    for el in raw.get("elements", []):
        tags = el.get("tags") or {}
        name_en = tags.get("name:en") or tags.get("name")
        if not name_en:
            continue
        # Stitch outer way rings into simple GeoJSON MultiLineString (reliable without shapely topology repair)
        lines = []
        for m in el.get("members", []):
            if m.get("role") == "outer" and m.get("type") == "way" and m.get("geometry"):
                pts = [[round(p["lon"], 5), round(p["lat"], 5)] for p in m["geometry"]]
                # Downsample long boundaries for fast web rendering
                if len(pts) > 40:
                    step = max(1, len(pts) // 40)
                    pts = pts[::step] + ([pts[-1]] if pts[-1] != pts[::step][-1] else [])
                if len(pts) >= 2:
                    lines.append(pts)
        if not lines:
            continue
        features.append({
            "type": "Feature",
            "properties": {
                "external_id": f"osm:relation/{el['id']}",
                "name_en": name_en,
                "name_ne": tags.get("name:ne"),
                "admin_level": int(tags.get("admin_level", 5)),
                "is_official": False,
                "disclaimer": "Community-mapped OpenStreetMap boundary (ODbL). Not an official government delimitation.",
                "source": PROVENANCE["source"],
                "licence": PROVENANCE["licence"],
                "verification_status": "osm_community",
            },
            "geometry": {
                "type": "MultiLineString",
                "coordinates": lines,
            },
        })

    fc = {
        "type": "FeatureCollection",
        "metadata": {
            **PROVENANCE,
            "title": "Eastern Himalayas Administrative Boundaries (OSM Community)",
            "disclaimer": "Derived from OpenStreetMap community data. Not an official government boundary dataset.",
            "feature_count": len(features),
        },
        "features": features,
    }
    (BOUND_DIR / "eastern_himalayas_boundaries.geojson").write_text(json.dumps(fc, ensure_ascii=False))
    print(f"  -> Wrote eastern_himalayas_boundaries.geojson: {len(features)} boundaries")


def main():
    fetch_tukvar_pilot()
    time.sleep(1.5)
    fetch_eastern_himalayas_regional()
    time.sleep(1.5)
    fetch_admin_boundaries()
    print("\nAll genuine OpenStreetMap datasets fetched successfully!")


if __name__ == "__main__":
    main()
