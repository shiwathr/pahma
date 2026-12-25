#!/usr/bin/env python3
"""
PAHMA — Fetch genuine Eastern Himalayan regional places (with English + Nepali name:ne tags)
and community administrative boundaries from OpenStreetMap Nominatim API.
License: © OpenStreetMap contributors (ODbL 1.0)
"""
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import httpx

ROOT = Path(__file__).resolve().parents[1]
PROC_DIR = ROOT / "geodata" / "processed"
BOUND_DIR = ROOT / "geodata" / "boundaries"
NOMINATIM = "https://nominatim.openstreetmap.org"
HEADERS = {"User-Agent": "PAHMA-PahadiManchitra/1.0 (https://github.com/pahma-gis; open mapping pilot)"}
COLLECTION_DATE = datetime.now(timezone.utc).strftime("%Y-%m-%d")

PROVENANCE = {
    "source": "OpenStreetMap (Nominatim API)",
    "licence": "ODbL 1.0 (Open Database License)",
    "attribution": "© OpenStreetMap contributors",
    "collection_date": COLLECTION_DATE,
    "verification_status": "osm_community",
    "version": "1.0.0",
}

REGIONAL_QUERIES = [
    # Darjeeling & Tukvar pilot towns/villages/landmarks
    ("Tukvar Tea Garden, Darjeeling", "tea_estate", "Darjeeling", "tukvar-valley"),
    ("Darjeeling, West Bengal", "town", "Darjeeling", None),
    ("Lebong, Darjeeling", "village", "Darjeeling", "tukvar-valley"),
    ("Kurseong, West Bengal", "town", "Darjeeling", None),
    ("Mirik, West Bengal", "town", "Darjeeling", None),
    ("Ghum, Darjeeling", "village", "Darjeeling", None),
    ("Sonada, Darjeeling", "village", "Darjeeling", None),
    ("Bijanbari, Darjeeling", "village", "Darjeeling", None),
    ("Sandakphu, Darjeeling", "landmark", "Darjeeling", None),
    ("Tiger Hill, Darjeeling", "tourism", "Darjeeling", None),
    ("Batasia Loop, Darjeeling", "tourism", "Darjeeling", None),
    ("Happy Valley Tea Estate, Darjeeling", "tea_estate", "Darjeeling", None),
    ("Badamtam Tea Estate, Darjeeling", "tea_estate", "Darjeeling", None),
    # Kalimpong
    ("Kalimpong, West Bengal", "town", "Kalimpong", None),
    ("Lava, Kalimpong", "village", "Kalimpong", None),
    ("Lolegaon, Kalimpong", "village", "Kalimpong", None),
    ("Pedong, Kalimpong", "village", "Kalimpong", None),
    ("Rishyap, Kalimpong", "tourism", "Kalimpong", None),
    ("Deolo Hill, Kalimpong", "tourism", "Kalimpong", None),
    ("Zang Dhok Palri Monastery, Kalimpong", "landmark", "Kalimpong", None),
    # Sikkim
    ("Gangtok, Sikkim", "town", "Sikkim", None),
    ("Namchi, Sikkim", "town", "Sikkim", None),
    ("Pelling, Sikkim", "tourism", "Sikkim", None),
    ("Ravangla, Sikkim", "town", "Sikkim", None),
    ("Lachung, Sikkim", "village", "Sikkim", None),
    ("Lachen, Sikkim", "village", "Sikkim", None),
    ("Rumtek Monastery, Sikkim", "landmark", "Sikkim", None),
    ("Tsomgo Lake, Sikkim", "water", "Sikkim", None),
    ("Yuksom, Sikkim", "village", "Sikkim", None),
    ("Singtam, Sikkim", "town", "Sikkim", None),
    ("Rangpo, Sikkim", "town", "Sikkim", None),
    # Siliguri & Dooars
    ("Siliguri, West Bengal", "town", "Siliguri", None),
    ("New Jalpaiguri railway station", "landmark", "Siliguri", None),
    ("Bagdogra, Siliguri", "town", "Siliguri", None),
    ("Malbazar, Jalpaiguri", "town", "Dooars", None),
    ("Lataguri, Jalpaiguri", "tourism", "Dooars", None),
    ("Gorumara National Park", "tourism", "Dooars", None),
    ("Alipurduar, West Bengal", "town", "Dooars", None),
    ("Jaldapara National Park", "tourism", "Dooars", None),
    ("Teesta River, Sikkim", "water", "Sikkim", None),
]

BOUNDARY_QUERIES = [
    ("Darjeeling district, West Bengal, India", "Darjeeling District", "दार्जीलिङ जिल्ला", 5),
    ("Kalimpong district, West Bengal, India", "Kalimpong District", "कालिम्पोङ जिल्ला", 5),
    ("Sikkim, India", "Sikkim", "सिक्किम", 4),
]


def simplify_coords(coords: list, max_pts: int = 80) -> list:
    if len(coords) <= max_pts:
        return [[round(c[0], 5), round(c[1], 5)] for c in coords]
    step = max(1, len(coords) // max_pts)
    out = [[round(c[0], 5), round(c[1], 5)] for c in coords[::step]]
    last = [round(coords[-1][0], 5), round(coords[-1][1], 5)]
    if out[-1] != last:
        out.append(last)
    return out


def fetch_regional_places():
    features: List[Dict[str, Any]] = []
    seen = set()
    with httpx.Client(timeout=15.0, headers=HEADERS) as client:
        for q, cat, region, pilot in REGIONAL_QUERIES:
            try:
                r = client.get(
                    f"{NOMINATIM}/search",
                    params={
                        "q": q,
                        "format": "jsonv2",
                        "limit": 1,
                        "namedetails": 1,
                        "extratags": 1,
                        "accept-language": "en,ne",
                    },
                )
                r.raise_for_status()
                rows = r.json()
                if rows:
                    row = rows[0]
                    eid = f"osm:{row.get('osm_type')}/{row.get('osm_id')}"
                    if eid not in seen:
                        seen.add(eid)
                        nd = row.get("namedetails") or {}
                        et = row.get("extratags") or {}
                        ele = None
                        if "ele" in et:
                            try:
                                ele = float(str(et["ele"]).replace("m", "").strip().split(";")[0])
                            except ValueError:
                                pass
                        features.append({
                            "type": "Feature",
                            "properties": {
                                "external_id": eid,
                                "name_en": nd.get("name:en") or nd.get("name") or row.get("name") or q.split(",")[0],
                                "name_ne": nd.get("name:ne") or nd.get("name:hi"),
                                "category": cat,
                                "region": region,
                                "pilot_area": pilot,
                                "elevation_m": ele,
                                "osm_tags": {"display_name": row.get("display_name", ""), "type": row.get("type", ""), "class": row.get("class", ""), **({} if not ele else {"ele": str(ele)})},
                                **PROVENANCE,
                            },
                            "geometry": {
                                "type": "Point",
                                "coordinates": [float(row["lon"]), float(row["lat"])],
                            },
                        })
                        print(f"  + {q} -> {nd.get('name:en') or row.get('name')} | ne={nd.get('name:ne')}")
            except Exception as e:
                print(f"  ! {q}: {e}")
            time.sleep(0.95)

    PROC_DIR.mkdir(parents=True, exist_ok=True)
    fc = {
        "type": "FeatureCollection",
        "metadata": {**PROVENANCE, "title": "Eastern Himalayas Regional Places & Landmarks (OSM)", "feature_count": len(features)},
        "features": features,
    }
    out_path = PROC_DIR / "eastern_himalayas_places.geojson"
    out_path.write_text(json.dumps(fc, ensure_ascii=False, indent=2))
    print(f"-> Saved {len(features)} regional places to {out_path.name}")


def fetch_boundaries():
    features: List[Dict[str, Any]] = []
    with httpx.Client(timeout=20.0, headers=HEADERS) as client:
        for q, name_en, name_ne, admin_level in BOUNDARY_QUERIES:
            try:
                r = client.get(
                    f"{NOMINATIM}/search",
                    params={
                        "q": q,
                        "format": "jsonv2",
                        "limit": 1,
                        "polygon_geojson": 1,
                        "polygon_threshold": 0.008,
                    },
                )
                r.raise_for_status()
                rows = r.json()
                if rows and rows[0].get("geojson"):
                    row = rows[0]
                    gj = row["geojson"]
                    # Simplify for snappy web rendering while preserving real OSM shape
                    if gj["type"] == "Polygon":
                        gj = {"type": "Polygon", "coordinates": [simplify_coords(ring, 120) for ring in gj["coordinates"][:1]]}
                    elif gj["type"] == "MultiPolygon":
                        gj = {"type": "MultiPolygon", "coordinates": [[simplify_coords(ring, 90)] for poly in gj["coordinates"][:4] for ring in poly[:1]]}
                    features.append({
                        "type": "Feature",
                        "properties": {
                            "external_id": f"osm:{row.get('osm_type')}/{row.get('osm_id')}",
                            "name_en": name_en,
                            "name_ne": name_ne,
                            "admin_level": admin_level,
                            "is_official": False,
                            "disclaimer": "Community-mapped OpenStreetMap boundary (ODbL). Not an official government delimitation.",
                            **PROVENANCE,
                        },
                        "geometry": gj,
                    })
                    print(f"  + Boundary: {name_en} ({gj['type']})")
            except Exception as e:
                print(f"  ! Boundary {q}: {e}")
            time.sleep(1.1)

    BOUND_DIR.mkdir(parents=True, exist_ok=True)
    fc = {
        "type": "FeatureCollection",
        "metadata": {
            **PROVENANCE,
            "title": "Eastern Himalayas Administrative Boundaries (OSM Community)",
            "disclaimer": "Community-mapped OpenStreetMap boundaries; not official government delimitations.",
            "feature_count": len(features),
        },
        "features": features,
    }
    out_path = BOUND_DIR / "eastern_himalayas_boundaries.geojson"
    out_path.write_text(json.dumps(fc, ensure_ascii=False))
    print(f"-> Saved {len(features)} boundaries to {out_path.name}")


if __name__ == "__main__":
    fetch_regional_places()
    fetch_boundaries()
