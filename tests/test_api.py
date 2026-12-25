import io
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

API_DIR = Path(__file__).resolve().parents[1] / "services" / "api"
sys.path.insert(0, str(API_DIR))

from app.main import app  # noqa: E402
from app.services.geo import (  # noqa: E402
    compute_geometry_metrics,
    geojson_to_geopackage_bytes,
    geojson_to_gpx,
    geojson_to_kml,
    parse_gpx_to_geojson,
    parse_kml_to_geojson,
)


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health_and_database(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "ok"
    assert "database" in data
    assert "OpenStreetMap" in data["attribution"]


def test_tukvar_pilot_has_real_osm_data(client):
    r = client.get("/api/v1/pilot/tukvar")
    assert r.status_code == 200
    data = r.json()
    assert data["pilot"]["slug"] == "tukvar-valley"
    assert data["counts"]["roads"] > 100
    assert data["counts"]["tea_estates"] > 100
    assert data["counts"]["rivers"] > 10


def test_multilingual_places_and_search(client):
    r = client.get("/api/v1/places?limit=500")
    assert r.status_code == 200
    data = r.json()
    assert data["count"] > 100

    # Search in English
    s_en = client.get("/api/v1/search?q=Darjeeling&lang=en")
    assert s_en.status_code == 200
    assert s_en.json()["count"] >= 1

    # Search in Nepali (Devanagari)
    s_ne = client.get("/api/v1/search?q=दार्जिलिङ&lang=ne")
    assert s_ne.status_code == 200
    assert s_ne.json()["count"] >= 1


def test_boundaries_carry_non_official_disclaimer(client):
    r = client.get("/api/v1/boundaries")
    assert r.status_code == 200
    feats = r.json()["features"]
    assert len(feats) >= 1
    for f in feats:
        assert f["properties"]["is_official"] is False
        assert "not" in f["properties"]["disclaimer"].lower()


def test_gis_measurements_and_roundtrips(client):
    line = {"type": "LineString", "coordinates": [[88.2627, 27.0410], [88.2584, 27.0860]]}
    r = client.post("/api/v1/gis/measure", json={"geometry": line})
    assert r.status_code == 200
    dist_m = r.json()["metrics"]["distance_m"]
    assert 4800 < dist_m < 5300

    poly = {
        "type": "Polygon",
        "coordinates": [[[88.25, 27.05], [88.26, 27.05], [88.26, 27.06], [88.25, 27.06], [88.25, 27.05]]],
    }
    m = compute_geometry_metrics(poly)
    assert m["area_hectares"] > 100

    fc = {
        "type": "FeatureCollection",
        "features": [
            {"type": "Feature", "properties": {"name": "Tukvar Spring"}, "geometry": {"type": "Point", "coordinates": [88.258, 27.072]}},
            {"type": "Feature", "properties": {"name": "Ridge Trail"}, "geometry": line},
            {"type": "Feature", "properties": {"name": "Test Block"}, "geometry": poly},
        ],
    }

    # KML export & import roundtrip
    kml = geojson_to_kml(fc, "Test")
    parsed_kml = parse_kml_to_geojson(kml)
    assert len(parsed_kml["features"]) == 3

    # GPX export & import roundtrip
    gpx = geojson_to_gpx(fc, "Test")
    parsed_gpx = parse_gpx_to_geojson(gpx)
    assert len(parsed_gpx["features"]) == 3

    # Genuine OGC GeoPackage binary export (SQLite header + 'GPKG' magic application_id)
    gpkg_bytes = geojson_to_geopackage_bytes(fc, "tukvar_test")
    assert gpkg_bytes[:16] == b"SQLite format 3\x00"
    assert len(gpkg_bytes) > 8192

    exp = client.post("/api/v1/gis/export", json={"geojson": fc, "format": "gpkg", "layer_name": "tukvar_test"})
    assert exp.status_code == 200
    assert exp.headers["content-type"].startswith("application/geopackage")

    imp = client.post(
        "/api/v1/gis/import",
        files={"file": ("survey.geojson", io.BytesIO(json.dumps(fc).encode()), "application/geo+json")},
        data={"declared_source": "Unit test", "licence": "CC-BY 4.0"},
    )
    assert imp.status_code == 200
    assert imp.json()["feature_count"] == 3


def test_auth_rbac_saved_and_contribution_moderation(client):
    # Register a new contributor
    reg = client.post("/api/v1/auth/register", json={
        "email": "mapper_test@pahma.local",
        "password": "StrongPassword123!",
        "display_name": "Hill Mapper",
        "preferred_language": "ne",
    })
    assert reg.status_code in (201, 409)
    if reg.status_code == 201:
        user_token = reg.json()["access_token"]
    else:
        user_token = client.post("/api/v1/auth/login", json={
            "email": "mapper_test@pahma.local",
            "password": "StrongPassword123!",
        }).json()["access_token"]

    u_hdr = {"Authorization": f"Bearer {user_token}"}

    # Contributor cannot access admin overview
    assert client.get("/api/v1/admin/overview", headers=u_hdr).status_code == 403

    # Save a location
    sv = client.post("/api/v1/saved/locations", headers=u_hdr, json={
        "name": "Tukvar Viewpoint",
        "name_ne": "तुक्वर भ्यूपोइन्ट",
        "lat": 27.075,
        "lng": 88.259,
    })
    assert sv.status_code == 201
    loc_id = sv.json()["id"]
    assert client.delete(f"/api/v1/saved/locations/{loc_id}", headers=u_hdr).status_code == 200

    # Submit a community contribution
    contrib = client.post("/api/v1/contributions", headers=u_hdr, json={
        "title_en": "Test Community Water Spring",
        "title_ne": "परीक्षण धारा",
        "category": "water",
        "region": "Darjeeling",
        "pilot_area": "tukvar-valley",
        "source_note": "Unit test submission",
        "geom_geojson": {"type": "Point", "coordinates": [88.255, 27.069]},
    })
    assert contrib.status_code == 201
    cid = contrib.json()["id"]

    # Mint an ephemeral admin token for testing moderation (no hardcoded passwords in repo)
    from app.core.security import create_access_token
    from app.core.database import SessionLocal
    from app.models.models import User

    with SessionLocal() as db:
        admin_user = db.query(User).filter(User.email == "admin@pahma.local").first()
        assert admin_user is not None
        a_hdr = {"Authorization": f"Bearer {create_access_token(admin_user.id, admin_user.email, admin_user.role)}"}

    ov = client.get("/api/v1/admin/overview", headers=a_hdr)
    assert ov.status_code == 200
    rev = client.post(f"/api/v1/admin/contributions/{cid}/review", headers=a_hdr, json={
        "decision": "rejected",
        "review_note": "Automated test entry",
    })
    assert rev.status_code == 200
    assert rev.json()["status"] == "rejected"


def test_owner_role_and_reserved_email(client):
    # Public self-registration cannot hijack the reserved platform owner email
    hijack = client.post("/api/v1/auth/register", json={
        "email": "Shiwathr@gmail.com",
        "password": "AttemptPassword123!",
        "display_name": "Impostor",
        "preferred_language": "en",
    })
    assert hijack.status_code == 403

    # Regular admin cannot assign or modify the owner role
    from app.core.security import create_access_token
    from app.core.database import SessionLocal
    from app.models.models import User

    with SessionLocal() as db:
        admin_user = db.query(User).filter(User.email == "admin@pahma.local").first()
        assert admin_user is not None
        a_hdr = {"Authorization": f"Bearer {create_access_token(admin_user.id, admin_user.email, admin_user.role)}"}

    users = client.get("/api/v1/admin/users", headers=a_hdr).json()["items"]
    owner = next((u for u in users if u["email"] == "shiwathr@gmail.com"), None)
    assert owner is not None
    assert owner["role"] == "owner"

    demote = client.patch(f"/api/v1/admin/users/{owner['id']}/role", headers=a_hdr, json={"role": "user"})
    assert demote.status_code == 403

    elevate = client.patch(f"/api/v1/admin/users/{owner['id']}/role", headers=a_hdr, json={"role": "owner"})
    assert elevate.status_code == 403


def test_offline_packages_distinguish_viewing_from_routing(client):
    r = client.get("/api/v1/offline/packages")
    assert r.status_code == 200
    pkgs = r.json()["packages"]
    assert len(pkgs) >= 4
    tukvar = next(p for p in pkgs if p["id"] == "tukvar-valley")
    assert tukvar["supports_offline_viewing"] is True
    assert tukvar["supports_offline_routing"] is False

    bundle = client.get("/api/v1/offline/packages/tukvar-valley/bundle")
    assert bundle.status_code == 200
    assert len(bundle.json()["vector_layers"]["tea_estates"]) > 100


def test_live_terrain_and_routing(client):
    # Live elevation from AWS Terrarium DEM at Darjeeling
    el = client.get("/api/v1/terrain/elevation?lat=27.0410&lng=88.2627&z=12")
    assert el.status_code == 200
    assert 1700 < el.json()["elevation_m"] < 2350

    # Live contour lines around Tukvar Valley
    ct = client.get("/api/v1/terrain/contours?min_lng=88.23&min_lat=27.05&max_lng=88.28&max_lat=27.09&interval_m=100")
    assert ct.status_code == 200
    assert len(ct.json()["features"]) > 0

    # Live Valhalla/OSRM routing Darjeeling -> Tukvar Hospital
    rt = client.post("/api/v1/route", json={
        "waypoints": [
            {"lat": 27.0410, "lng": 88.2627, "label": "Darjeeling"},
            {"lat": 27.08597, "lng": 88.25836, "label": "Tukvar Hospital"},
        ],
        "profile": "auto",
        "alternatives": 1,
    })
    assert rt.status_code == 200
    routes = rt.json()["routes"]
    assert len(routes) >= 1
    assert routes[0]["distance_m"] > 2000
    assert len(routes[0]["elevation_profile"]["points"]) >= 2
