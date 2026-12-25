import hashlib
import json
import logging
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.models.models import (
    AdministrativeBoundary,
    AuditLog,
    DataSource,
    DatasetVersion,
    GeographicLayer,
    Lake,
    Place,
    PlaceName,
    River,
    Road,
    TeaEstate,
    User,
    Village,
)
from app.services.geo import compute_bbox, compute_centroid, line_length_m, polygon_area_m2

logger = logging.getLogger("pahma.seed")


def _get_or_create_source(db: Session, slug: str, name: str, source: str, licence: str, attribution: str, collection_date: str, region: str, notes: str = "") -> DataSource:
    ds = db.query(DataSource).filter(DataSource.slug == slug).first()
    if ds:
        return ds
    ds = DataSource(
        slug=slug,
        name=name,
        source=source,
        licence=licence,
        attribution=attribution,
        collection_date=collection_date,
        verification_status="osm_community",
        version="1.0.0",
        region=region,
        notes=notes,
    )
    db.add(ds)
    db.flush()
    return ds


def _record_version(db: Session, ds: DataSource, fc: dict, changelog: str):
    if db.query(DatasetVersion).filter(DatasetVersion.data_source_id == ds.id).first():
        return
    checksum = hashlib.sha256(json.dumps(fc, sort_keys=True).encode("utf-8")).hexdigest()
    db.add(DatasetVersion(
        data_source_id=ds.id,
        version="1.0.0",
        changelog=changelog,
        feature_count=len(fc.get("features", [])),
        checksum_sha256=checksum,
        bbox_geojson=compute_bbox(fc),
        status="published",
        published_at=datetime.now(timezone.utc),
    ))


def _load_geojson(path: Path):
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def seed_database(db: Session):
    """Idempotently bootstrap admin account and load genuine OSM geodata from geodata/processed/."""
    # 1. Bootstrap default admin account if no users exist yet
    if db.query(User).count() == 0:
        import secrets as _secrets
        bootstrap_pw = settings.BOOTSTRAP_ADMIN_PASSWORD or _secrets.token_urlsafe(32)
        admin = User(
            email=settings.BOOTSTRAP_ADMIN_EMAIL.lower(),
            display_name="PAHMA Administrator",
            password_hash=hash_password(bootstrap_pw),
            role="admin",
            preferred_language="en",
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        db.add(AuditLog(
            actor_id=admin.id,
            actor_email=admin.email,
            action="system.bootstrap_admin",
            entity_type="user",
            entity_id=str(admin.id),
            details_json={"note": "Initial admin created on startup; set PAHMA_BOOTSTRAP_ADMIN_PASSWORD via env before production."},
        ))
        db.commit()
        if not settings.BOOTSTRAP_ADMIN_PASSWORD:
            logger.warning(
                "Bootstrapped admin %s with a locked random password because PAHMA_BOOTSTRAP_ADMIN_PASSWORD is unset.",
                admin.email,
            )
        else:
            logger.info("Bootstrapped admin account: %s", admin.email)

    # 1b. Idempotently ensure platform owner account (shiwathr@gmail.com by default)
    if settings.OWNER_EMAIL:
        owner_user = db.query(User).filter(User.email == settings.OWNER_EMAIL).first()
        if owner_user:
            if owner_user.role != "owner":
                owner_user.role = "owner"
                db.add(AuditLog(
                    actor_id=owner_user.id,
                    actor_email=owner_user.email,
                    action="system.promote_owner",
                    entity_type="user",
                    entity_id=str(owner_user.id),
                    details_json={"note": "Ensured configured platform owner role on startup."},
                ))
                db.commit()
        elif settings.OWNER_PASSWORD:
            owner_user = User(
                email=settings.OWNER_EMAIL,
                display_name="PAHMA Owner",
                password_hash=hash_password(settings.OWNER_PASSWORD),
                role="owner",
                preferred_language="en",
            )
            db.add(owner_user)
            db.commit()
            db.refresh(owner_user)
            db.add(AuditLog(
                actor_id=owner_user.id,
                actor_email=owner_user.email,
                action="system.bootstrap_owner",
                entity_type="user",
                entity_id=str(owner_user.id),
                details_json={"note": "Created configured platform owner account on startup."},
            ))
            db.commit()
            logger.info("Bootstrapped owner account: %s", owner_user.email)

    # 2. Load Tukvar Valley Pilot & Eastern Himalayas GeoJSON datasets if places table is empty
    if db.query(Place).count() > 0:
        return

    proc = settings.PROCESSED_DIR
    bound = settings.BOUNDARIES_DIR

    # Tukvar places
    fc_tp = _load_geojson(proc / "tukvar_places.geojson")
    if fc_tp:
        meta = fc_tp.get("metadata", {})
        ds_tukvar = _get_or_create_source(
            db,
            slug="osm-tukvar-pilot",
            name="Tukvar Valley Pilot — OpenStreetMap Extract",
            source=meta.get("source", "OpenStreetMap (Overpass API)"),
            licence=meta.get("licence", "ODbL 1.0"),
            attribution=meta.get("attribution", "© OpenStreetMap contributors"),
            collection_date=meta.get("collection_date", datetime.now(timezone.utc).strftime("%Y-%m-%d")),
            region="Darjeeling",
            notes="Initial local mapping pilot covering Tukvar Valley, Darjeeling (tea estates, roads, rivers, schools, villages, landmarks).",
        )
        for feat in fc_tp.get("features", []):
            p = feat.get("properties", {})
            geom = feat.get("geometry")
            if not geom or not p.get("name_en"):
                continue
            eid = p.get("external_id")
            if eid and db.query(Place).filter(Place.external_id == eid).first():
                continue
            lat, lng = compute_centroid(geom)
            place = Place(
                external_id=eid,
                name_en=p["name_en"],
                name_ne=p.get("name_ne"),
                category=p.get("category", "landmark"),
                region=p.get("region", "Darjeeling"),
                pilot_area="tukvar-valley",
                elevation_m=p.get("elevation_m"),
                properties_json=p.get("osm_tags", {}),
                geom_geojson=geom,
                centroid_lat=lat,
                centroid_lng=lng,
                data_source_id=ds_tukvar.id,
                verification_status="osm_community",
            )
            db.add(place)
            db.flush()
            if place.name_ne:
                db.add(PlaceName(place_id=place.id, language_code="ne", name=place.name_ne, name_type="local", is_primary=True, data_source_id=ds_tukvar.id))
        _record_version(db, ds_tukvar, fc_tp, "Initial Overpass API import for Tukvar Valley pilot")

        # Also expose Tukvar Tea Gardens as a Studio layer if available
        fc_tea = _load_geojson(proc / "tukvar_tea_estates.geojson")
        if fc_tea and fc_tea.get("features"):
            if not db.query(GeographicLayer).filter(GeographicLayer.slug == "tukvar-tea-estates").first():
                db.add(GeographicLayer(
                    slug="tukvar-tea-estates",
                    title="Tukvar Valley Tea Gardens & Cultivation",
                    description="Genuine OpenStreetMap agricultural and tea cultivation polygons in the Tukvar Valley pilot area.",
                    category="tea_estate",
                    style_color="#2C6A50",
                    geometry_types="Polygon",
                    feature_count=len(fc_tea["features"]),
                    is_published=True,
                    data_source_id=ds_tukvar.id,
                    verification_status="osm_community",
                    version="1.0.0",
                    geojson_data=fc_tea,
                ))

        # Tukvar roads
        fc_roads = _load_geojson(proc / "tukvar_roads.geojson")
        if fc_roads:
            for feat in fc_roads.get("features", []):
                p = feat.get("properties", {})
                geom = feat.get("geometry")
                if not geom:
                    continue
                eid = p.get("external_id")
                if eid and db.query(Road).filter(Road.external_id == eid).first():
                    continue
                tags = p.get("osm_tags", {})
                length = line_length_m(geom.get("coordinates", [])) if geom.get("type") == "LineString" else None
                db.add(Road(
                    external_id=eid,
                    name_en=p.get("name_en") or None,
                    name_ne=p.get("name_ne"),
                    highway_class=tags.get("highway", "unclassified"),
                    surface=tags.get("surface"),
                    length_m=round(length, 1) if length else None,
                    pilot_area="tukvar-valley",
                    geom_geojson=geom,
                    properties_json=tags,
                    data_source_id=ds_tukvar.id,
                    verification_status="osm_community",
                ))

        # Tukvar rivers
        fc_rivers = _load_geojson(proc / "tukvar_rivers.geojson")
        if fc_rivers:
            for feat in fc_rivers.get("features", []):
                p = feat.get("properties", {})
                geom = feat.get("geometry")
                if not geom:
                    continue
                eid = p.get("external_id")
                if eid and db.query(River).filter(River.external_id == eid).first():
                    continue
                tags = p.get("osm_tags", {})
                db.add(River(
                    external_id=eid,
                    name_en=p.get("name_en") or None,
                    name_ne=p.get("name_ne"),
                    waterway_type=tags.get("waterway", "stream"),
                    pilot_area="tukvar-valley",
                    geom_geojson=geom,
                    data_source_id=ds_tukvar.id,
                    verification_status="osm_community",
                ))

        # Tukvar tea estates
        if fc_tea:
            for feat in fc_tea.get("features", []):
                p = feat.get("properties", {})
                geom = feat.get("geometry")
                if not geom:
                    continue
                eid = p.get("external_id")
                if eid and db.query(TeaEstate).filter(TeaEstate.external_id == eid).first():
                    continue
                area_ha = polygon_area_m2(geom.get("coordinates", [])) / 10000.0 if geom.get("type") == "Polygon" else None
                db.add(TeaEstate(
                    external_id=eid,
                    name_en=p.get("name_en") or "Tea Cultivation Block",
                    name_ne=p.get("name_ne"),
                    region="Darjeeling",
                    pilot_area="tukvar-valley",
                    area_hectares=round(area_ha, 2) if area_ha else None,
                    geom_geojson=geom,
                    properties_json=p.get("osm_tags", {}),
                    data_source_id=ds_tukvar.id,
                    verification_status="osm_community",
                ))

        # Tukvar villages
        fc_vill = _load_geojson(proc / "tukvar_villages.geojson")
        if fc_vill:
            for feat in fc_vill.get("features", []):
                p = feat.get("properties", {})
                geom = feat.get("geometry")
                if not geom or not p.get("name_en"):
                    continue
                eid = p.get("external_id")
                if eid and db.query(Village).filter(Village.external_id == eid).first():
                    continue
                db.add(Village(
                    external_id=eid,
                    name_en=p["name_en"],
                    name_ne=p.get("name_ne"),
                    district="Darjeeling",
                    pilot_area="tukvar-valley",
                    elevation_m=p.get("elevation_m"),
                    geom_geojson=geom,
                    data_source_id=ds_tukvar.id,
                    verification_status="osm_community",
                ))

        # Tukvar lakes
        fc_lakes = _load_geojson(proc / "tukvar_lakes.geojson")
        if fc_lakes:
            for feat in fc_lakes.get("features", []):
                p = feat.get("properties", {})
                geom = feat.get("geometry")
                if not geom:
                    continue
                eid = p.get("external_id")
                if eid and db.query(Lake).filter(Lake.external_id == eid).first():
                    continue
                db.add(Lake(
                    external_id=eid,
                    name_en=p.get("name_en") or "Water Body",
                    name_ne=p.get("name_ne"),
                    water_type="pond",
                    pilot_area="tukvar-valley",
                    geom_geojson=geom,
                    data_source_id=ds_tukvar.id,
                    verification_status="osm_community",
                ))

    # 3. Eastern Himalayas Regional Places
    fc_reg = _load_geojson(proc / "eastern_himalayas_places.geojson")
    if fc_reg:
        meta = fc_reg.get("metadata", {})
        ds_reg = _get_or_create_source(
            db,
            slug="osm-eastern-himalayas-pois",
            name="Eastern Himalayas Regional POIs & Towns (OSM)",
            source=meta.get("source", "OpenStreetMap (Overpass API)"),
            licence=meta.get("licence", "ODbL 1.0"),
            attribution=meta.get("attribution", "© OpenStreetMap contributors"),
            collection_date=meta.get("collection_date", datetime.now(timezone.utc).strftime("%Y-%m-%d")),
            region="Eastern Himalayas",
            notes="Darjeeling, Kalimpong, Sikkim, Siliguri, and Dooars towns, peaks, hospitals, viewpoints, tea estates, and landmarks.",
        )
        for feat in fc_reg.get("features", []):
            p = feat.get("properties", {})
            geom = feat.get("geometry")
            if not geom or not p.get("name_en"):
                continue
            eid = p.get("external_id")
            if eid and db.query(Place).filter(Place.external_id == eid).first():
                continue
            lat, lng = compute_centroid(geom)
            place = Place(
                external_id=eid,
                name_en=p["name_en"],
                name_ne=p.get("name_ne"),
                category=p.get("category", "landmark"),
                region=p.get("region", "Eastern Himalayas"),
                elevation_m=p.get("elevation_m"),
                properties_json=p.get("osm_tags", {}),
                geom_geojson=geom,
                centroid_lat=lat,
                centroid_lng=lng,
                data_source_id=ds_reg.id,
                verification_status="osm_community",
            )
            db.add(place)
            db.flush()
            if place.name_ne:
                db.add(PlaceName(place_id=place.id, language_code="ne", name=place.name_ne, name_type="local", is_primary=True, data_source_id=ds_reg.id))
        _record_version(db, ds_reg, fc_reg, "Initial Overpass API import for Eastern Himalayas regional POIs")

    # 4. Administrative Boundaries (OSM community, explicitly non-official)
    fc_bnd = _load_geojson(bound / "eastern_himalayas_boundaries.geojson")
    if fc_bnd:
        meta = fc_bnd.get("metadata", {})
        ds_bnd = _get_or_create_source(
            db,
            slug="osm-admin-boundaries",
            name="Eastern Himalayas Administrative Boundaries (OSM Community)",
            source=meta.get("source", "OpenStreetMap (Overpass API)"),
            licence=meta.get("licence", "ODbL 1.0"),
            attribution=meta.get("attribution", "© OpenStreetMap contributors"),
            collection_date=meta.get("collection_date", datetime.now(timezone.utc).strftime("%Y-%m-%d")),
            region="Eastern Himalayas",
            notes="Community-mapped OSM boundaries for visual reference only. Not official government delimitations.",
        )
        for feat in fc_bnd.get("features", []):
            p = feat.get("properties", {})
            geom = feat.get("geometry")
            if not geom or not p.get("name_en"):
                continue
            eid = p.get("external_id")
            if eid and db.query(AdministrativeBoundary).filter(AdministrativeBoundary.external_id == eid).first():
                continue
            db.add(AdministrativeBoundary(
                external_id=eid,
                name_en=p["name_en"],
                name_ne=p.get("name_ne"),
                admin_level=int(p.get("admin_level", 5)),
                is_official=False,
                disclaimer=p.get("disclaimer", "Community-mapped OpenStreetMap boundary; not an official government delimitation."),
                geom_geojson=geom,
                data_source_id=ds_bnd.id,
                verification_status="osm_community",
            ))
        _record_version(db, ds_bnd, fc_bnd, "Initial OSM community boundary import")

    db.commit()
    logger.info("PAHMA database seeded with %d places.", db.query(Place).count())
