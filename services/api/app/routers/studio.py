import hashlib
import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.models import (
    AuditLog,
    DataSource,
    DatasetVersion,
    GeographicLayer,
    User,
    UserContribution,
)
from app.services.geo import compute_bbox, validate_geojson

router = APIRouter(tags=["Studio & Datasets"])


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "layer"


class LayerCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    description: Optional[str] = None
    category: str = "custom"
    style_color: str = "#1E4D3B"
    is_published: bool = True
    source: str = "PAHMA Studio"
    licence: str = "CC-BY 4.0"
    attribution: str = "PAHMA Contributors"
    collection_date: Optional[str] = None
    version: str = "1.0.0"
    geojson: Dict[str, Any]


class LayerUpdateRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    style_color: Optional[str] = None
    is_published: Optional[bool] = None
    version: Optional[str] = None
    geojson: Optional[Dict[str, Any]] = None


@router.get("/layers")
def list_layers(published_only: bool = False, db: Session = Depends(get_db)):
    q = db.query(GeographicLayer)
    if published_only:
        q = q.filter(GeographicLayer.is_published == True)
    rows = q.order_by(GeographicLayer.updated_at.desc()).all()
    out = []
    for l in rows:
        ds = l.data_source
        out.append({
            "id": l.id,
            "slug": l.slug,
            "title": l.title,
            "description": l.description,
            "category": l.category,
            "style_color": l.style_color,
            "geometry_types": l.geometry_types,
            "feature_count": l.feature_count,
            "is_published": l.is_published,
            "verification_status": l.verification_status,
            "version": l.version,
            "updated_at": l.updated_at.isoformat() if l.updated_at else None,
            "provenance": {
                "source": ds.source if ds else "PAHMA Studio",
                "licence": ds.licence if ds else "CC-BY 4.0",
                "attribution": ds.attribution if ds else "PAHMA Contributors",
                "collection_date": ds.collection_date if ds else None,
                "verification_status": ds.verification_status if ds else l.verification_status,
                "version": ds.version if ds else l.version,
            },
        })
    return {"count": len(out), "items": out}


@router.get("/layers/{layer_id}/geojson")
def get_layer_geojson(layer_id: int, db: Session = Depends(get_db)):
    layer = db.query(GeographicLayer).filter(GeographicLayer.id == layer_id).first()
    if not layer:
        raise HTTPException(status_code=404, detail="Layer not found")
    return layer.geojson_data


@router.post("/layers", status_code=status.HTTP_201_CREATED)
def create_layer(payload: LayerCreateRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ok, errors, fc = validate_geojson(payload.geojson)
    if not ok or not fc.get("features"):
        raise HTTPException(status_code=400, detail={"message": "Invalid GeoJSON", "errors": errors})

    base_slug = _slugify(payload.title)
    slug = base_slug
    idx = 2
    while db.query(GeographicLayer).filter(GeographicLayer.slug == slug).first():
        slug = f"{base_slug}-{idx}"
        idx += 1

    geom_types = ",".join(sorted({f["geometry"]["type"] for f in fc["features"] if f.get("geometry")}))
    ds = DataSource(
        slug=f"layer-{slug}",
        name=payload.title,
        source=payload.source,
        licence=payload.licence,
        attribution=payload.attribution,
        collection_date=payload.collection_date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        verification_status="verified" if user.role in ("admin", "verifier", "owner") else "field_pending",
        version=payload.version,
    )
    db.add(ds)
    db.flush()

    checksum = hashlib.sha256(json.dumps(fc, sort_keys=True).encode("utf-8")).hexdigest()
    db.add(DatasetVersion(
        data_source_id=ds.id,
        version=payload.version,
        changelog="Initial layer upload via PAHMA Studio",
        feature_count=len(fc["features"]),
        checksum_sha256=checksum,
        bbox_geojson=compute_bbox(fc),
        status="published" if payload.is_published else "validated",
        published_at=datetime.now(timezone.utc) if payload.is_published else None,
        created_by_id=user.id,
    ))

    layer = GeographicLayer(
        slug=slug,
        title=payload.title.strip(),
        description=payload.description,
        category=payload.category,
        style_color=payload.style_color,
        geometry_types=geom_types,
        feature_count=len(fc["features"]),
        is_published=payload.is_published,
        data_source_id=ds.id,
        verification_status=ds.verification_status,
        version=payload.version,
        owner_id=user.id,
        geojson_data=fc,
    )
    db.add(layer)
    db.commit()
    db.refresh(layer)
    db.add(AuditLog(actor_id=user.id, actor_email=user.email, action="layer.create", entity_type="layer", entity_id=str(layer.id), details_json={"title": layer.title, "features": layer.feature_count}))
    db.commit()
    return {"id": layer.id, "slug": layer.slug, "title": layer.title, "feature_count": layer.feature_count, "verification_status": layer.verification_status}


@router.patch("/layers/{layer_id}")
def update_layer(layer_id: int, payload: LayerUpdateRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    layer = db.query(GeographicLayer).filter(GeographicLayer.id == layer_id).first()
    if not layer:
        raise HTTPException(status_code=404, detail="Layer not found")
    if layer.owner_id != user.id and user.role not in ("admin", "verifier", "owner"):
        raise HTTPException(status_code=403, detail="Not permitted to edit this layer")

    if payload.title is not None:
        layer.title = payload.title.strip()
    if payload.description is not None:
        layer.description = payload.description
    if payload.style_color is not None:
        layer.style_color = payload.style_color
    if payload.is_published is not None:
        layer.is_published = payload.is_published
    if payload.geojson is not None:
        ok, errors, fc = validate_geojson(payload.geojson)
        if not ok:
            raise HTTPException(status_code=400, detail={"message": "Invalid GeoJSON", "errors": errors})
        layer.geojson_data = fc
        layer.feature_count = len(fc["features"])
        layer.geometry_types = ",".join(sorted({f["geometry"]["type"] for f in fc["features"] if f.get("geometry")}))
        if payload.version:
            layer.version = payload.version
        if layer.data_source_id:
            checksum = hashlib.sha256(json.dumps(fc, sort_keys=True).encode("utf-8")).hexdigest()
            db.add(DatasetVersion(
                data_source_id=layer.data_source_id,
                version=layer.version,
                changelog="Updated geometry/features via Studio",
                feature_count=layer.feature_count,
                checksum_sha256=checksum,
                bbox_geojson=compute_bbox(fc),
                status="published" if layer.is_published else "validated",
                created_by_id=user.id,
            ))

    db.add(AuditLog(actor_id=user.id, actor_email=user.email, action="layer.update", entity_type="layer", entity_id=str(layer.id)))
    db.commit()
    return {"id": layer.id, "title": layer.title, "is_published": layer.is_published, "version": layer.version, "feature_count": layer.feature_count}


@router.delete("/layers/{layer_id}")
def delete_layer(layer_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    layer = db.query(GeographicLayer).filter(GeographicLayer.id == layer_id).first()
    if not layer:
        raise HTTPException(status_code=404, detail="Layer not found")
    if layer.owner_id != user.id and user.role not in ("admin", "owner"):
        raise HTTPException(status_code=403, detail="Not permitted to delete this layer")
    db.delete(layer)
    db.add(AuditLog(actor_id=user.id, actor_email=user.email, action="layer.delete", entity_type="layer", entity_id=str(layer_id)))
    db.commit()
    return {"deleted": True, "id": layer_id}


@router.get("/datasets")
def list_datasets(db: Session = Depends(get_db)):
    sources = db.query(DataSource).order_by(DataSource.updated_at.desc()).all()
    items = []
    for ds in sources:
        latest_ver = sorted(ds.versions, key=lambda v: v.id, reverse=True)
        items.append({
            "id": ds.id,
            "slug": ds.slug,
            "name": ds.name,
            "source": ds.source,
            "licence": ds.licence,
            "attribution": ds.attribution,
            "source_url": ds.source_url,
            "collection_date": ds.collection_date,
            "verification_status": ds.verification_status,
            "version": ds.version,
            "region": ds.region,
            "notes": ds.notes,
            "version_count": len(ds.versions),
            "feature_count": latest_ver[0].feature_count if latest_ver else 0,
        })
    return {"count": len(items), "items": items}


@router.get("/datasets/{dataset_id}/versions")
def dataset_versions(dataset_id: int, db: Session = Depends(get_db)):
    ds = db.query(DataSource).filter(DataSource.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    vers = db.query(DatasetVersion).filter(DatasetVersion.data_source_id == dataset_id).order_by(DatasetVersion.id.desc()).all()
    return {
        "dataset": {"id": ds.id, "name": ds.name, "slug": ds.slug},
        "versions": [
            {
                "id": v.id,
                "version": v.version,
                "changelog": v.changelog,
                "feature_count": v.feature_count,
                "checksum_sha256": v.checksum_sha256,
                "bbox": v.bbox_geojson,
                "status": v.status,
                "created_at": v.created_at.isoformat() if v.created_at else None,
            }
            for v in vers
        ],
    }


class ContributionCreateRequest(BaseModel):
    title_en: str = Field(min_length=2, max_length=255)
    title_ne: Optional[str] = None
    category: str = "landmark"
    region: str = "Darjeeling"
    pilot_area: Optional[str] = None
    description: Optional[str] = None
    source_note: Optional[str] = "Local field observation"
    geom_geojson: Dict[str, Any]


@router.get("/contributions")
def list_contributions(status_filter: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(UserContribution)
    if status_filter:
        q = q.filter(UserContribution.status == status_filter)
    rows = q.order_by(UserContribution.created_at.desc()).limit(100).all()
    return {
        "count": len(rows),
        "items": [
            {
                "id": c.id,
                "title_en": c.title_en,
                "title_ne": c.title_ne,
                "category": c.category,
                "region": c.region,
                "pilot_area": c.pilot_area,
                "description": c.description,
                "source_note": c.source_note,
                "geom_geojson": c.geom_geojson,
                "status": c.status,
                "review_note": c.review_note,
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in rows
        ],
    }


@router.post("/contributions", status_code=201)
def create_contribution(
    payload: ContributionCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    c = UserContribution(
        user_id=user.id,
        title_en=payload.title_en.strip(),
        title_ne=payload.title_ne.strip() if payload.title_ne else None,
        category=payload.category,
        region=payload.region,
        pilot_area=payload.pilot_area,
        description=payload.description,
        source_note=payload.source_note,
        geom_geojson=payload.geom_geojson,
        status="pending",
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    db.add(AuditLog(actor_id=user.id, actor_email=user.email, action="contribution.submit", entity_type="contribution", entity_id=str(c.id), details_json={"title_en": c.title_en}))
    db.commit()
    return {"id": c.id, "status": c.status, "title_en": c.title_en}
