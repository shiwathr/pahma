from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.models import Place, River, Road, TeaEstate, Village

router = APIRouter(prefix="/offline", tags=["Offline Regional Packages"])

PACKAGES = [
    {
        "id": "tukvar-valley",
        "name_en": "Tukvar Valley Pilot",
        "name_ne": "तुक्वर उपत्यका पाइलट",
        "region": "Darjeeling",
        "bbox": [88.220, 27.038, 88.295, 27.098],
        "recommended_zoom": [11, 14],
        "supports_offline_viewing": True,
        "supports_offline_routing": False,
        "routing_note": "Offline map viewing & local vector POIs are bundled. Offline turn-by-turn routing requires a local Valhalla tile package (see docs/OFFLINE.md).",
    },
    {
        "id": "darjeeling",
        "name_en": "Darjeeling Hills",
        "name_ne": "दार्जीलिङ पहाड",
        "region": "Darjeeling",
        "bbox": [88.08, 26.85, 88.45, 27.13],
        "recommended_zoom": [10, 13],
        "supports_offline_viewing": True,
        "supports_offline_routing": False,
        "routing_note": "Includes OpenStreetMap regional POIs + cached raster map tiles for viewing offline.",
    },
    {
        "id": "kalimpong",
        "name_en": "Kalimpong District",
        "name_ne": "कालिम्पोङ",
        "region": "Kalimpong",
        "bbox": [88.38, 26.92, 88.78, 27.20],
        "recommended_zoom": [10, 13],
        "supports_offline_viewing": True,
        "supports_offline_routing": False,
        "routing_note": "Includes regional POIs + offline tile caching for map viewing.",
    },
    {
        "id": "sikkim",
        "name_en": "Sikkim Himalaya",
        "name_ne": "सिक्किम",
        "region": "Sikkim",
        "bbox": [88.00, 27.10, 88.92, 27.95],
        "recommended_zoom": [9, 12],
        "supports_offline_viewing": True,
        "supports_offline_routing": False,
        "routing_note": "Includes regional POIs + offline tile caching for map viewing.",
    },
    {
        "id": "siliguri-dooars",
        "name_en": "Siliguri & Dooars",
        "name_ne": "सिलीगुडी र डुवर्स",
        "region": "Siliguri",
        "bbox": [88.25, 26.55, 89.10, 26.95],
        "recommended_zoom": [10, 12],
        "supports_offline_viewing": True,
        "supports_offline_routing": False,
        "routing_note": "Includes foothill corridor POIs + offline tile caching.",
    },
]


@router.get("/packages")
def list_packages(db: Session = Depends(get_db)):
    items = []
    for pkg in PACKAGES:
        min_lng, min_lat, max_lng, max_lat = pkg["bbox"]
        count = (
            db.query(Place)
            .filter(
                Place.centroid_lng >= min_lng,
                Place.centroid_lng <= max_lng,
                Place.centroid_lat >= min_lat,
                Place.centroid_lat <= max_lat,
            )
            .count()
        )
        items.append({**pkg, "place_count": count})
    return {
        "packages": items,
        "capabilities_notice": {
            "offline_map_viewing": "Supported via PWA Service Worker cache + IndexedDB vector bundles.",
            "offline_routing": "Not active in browser-only PWA mode. Requires self-hosted Valhalla tiles or PMTiles + graph engine.",
        },
    }


@router.get("/packages/{package_id}/bundle")
def download_bundle(package_id: str, db: Session = Depends(get_db)):
    pkg = next((p for p in PACKAGES if p["id"] == package_id), None)
    if not pkg:
        raise HTTPException(status_code=404, detail="Offline package not found")

    min_lng, min_lat, max_lng, max_lat = pkg["bbox"]
    places = (
        db.query(Place)
        .filter(
            Place.centroid_lng >= min_lng,
            Place.centroid_lng <= max_lng,
            Place.centroid_lat >= min_lat,
            Place.centroid_lat <= max_lat,
        )
        .all()
    )

    bundle_layers = {}
    if package_id == "tukvar-valley":
        roads = db.query(Road).filter(Road.pilot_area == "tukvar-valley").all()
        rivers = db.query(River).filter(River.pilot_area == "tukvar-valley").all()
        teas = db.query(TeaEstate).filter(TeaEstate.pilot_area == "tukvar-valley").all()
        villages = db.query(Village).filter(Village.pilot_area == "tukvar-valley").all()
        bundle_layers["roads"] = [{"name_en": r.name_en, "highway_class": r.highway_class, "geometry": r.geom_geojson} for r in roads]
        bundle_layers["rivers"] = [{"name_en": rv.name_en, "waterway_type": rv.waterway_type, "geometry": rv.geom_geojson} for rv in rivers]
        bundle_layers["tea_estates"] = [{"name_en": t.name_en, "geometry": t.geom_geojson} for t in teas]
        bundle_layers["villages"] = [{"name_en": v.name_en, "name_ne": v.name_ne, "geometry": v.geom_geojson} for v in villages]

    return {
        "package": pkg,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "attribution": "© OpenStreetMap contributors (ODbL 1.0) & PAHMA",
        "places": [
            {
                "id": p.id,
                "name_en": p.name_en,
                "name_ne": p.name_ne,
                "category": p.category,
                "region": p.region,
                "lat": p.centroid_lat,
                "lng": p.centroid_lng,
                "elevation_m": p.elevation_m,
                "verification_status": p.verification_status,
                "geometry": p.geom_geojson,
            }
            for p in places
        ],
        "vector_layers": bundle_layers,
    }
