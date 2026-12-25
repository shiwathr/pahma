from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db, get_db_capabilities
from app.core.security import require_roles
from app.models.models import (
    AdministrativeBoundary,
    AuditLog,
    DataSource,
    GeographicLayer,
    Place,
    PlaceName,
    River,
    Road,
    TeaEstate,
    User,
    UserContribution,
)
from app.services.geo import compute_centroid

router = APIRouter(prefix="/admin", tags=["Administration & Verification"])


@router.get("/overview")
def admin_overview(user: User = Depends(require_roles("admin", "verifier")), db: Session = Depends(get_db)):
    return {
        "database": get_db_capabilities(),
        "counts": {
            "places": db.query(Place).count(),
            "roads": db.query(Road).count(),
            "rivers": db.query(River).count(),
            "tea_estates": db.query(TeaEstate).count(),
            "boundaries": db.query(AdministrativeBoundary).count(),
            "datasets": db.query(DataSource).count(),
            "layers": db.query(GeographicLayer).count(),
            "users": db.query(User).count(),
            "pending_contributions": db.query(UserContribution).filter(UserContribution.status == "pending").count(),
            "audit_events": db.query(AuditLog).count(),
        },
        "verified_places": db.query(Place).filter(Place.verification_status == "verified").count(),
    }


@router.get("/contributions")
def admin_contributions(
    status_filter: Optional[str] = None,
    user: User = Depends(require_roles("admin", "verifier")),
    db: Session = Depends(get_db),
):
    q = db.query(UserContribution)
    if status_filter and status_filter != "all":
        q = q.filter(UserContribution.status == status_filter)
    rows = q.order_by(UserContribution.created_at.desc()).limit(200).all()
    return {
        "items": [
            {
                "id": c.id,
                "user_id": c.user_id,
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
        ]
    }


class ReviewRequest(BaseModel):
    decision: str  # approved, rejected, needs_info
    review_note: Optional[str] = ""


@router.post("/contributions/{contrib_id}/review")
def review_contribution(
    contrib_id: int,
    payload: ReviewRequest,
    user: User = Depends(require_roles("admin", "verifier")),
    db: Session = Depends(get_db),
):
    if payload.decision not in ("approved", "rejected", "needs_info"):
        raise HTTPException(status_code=400, detail="Decision must be approved, rejected, or needs_info")
    c = db.query(UserContribution).filter(UserContribution.id == contrib_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Contribution not found")

    c.status = payload.decision
    c.review_note = payload.review_note
    c.reviewer_id = user.id
    c.reviewed_at = datetime.now(timezone.utc)

    created_place_id = None
    if payload.decision == "approved":
        lat, lng = compute_centroid(c.geom_geojson)
        place = Place(
            name_en=c.title_en,
            name_ne=c.title_ne,
            category=c.category,
            region=c.region or "Darjeeling",
            pilot_area=c.pilot_area,
            description=c.description,
            geom_geojson=c.geom_geojson,
            centroid_lat=lat,
            centroid_lng=lng,
            verification_status="verified",
        )
        db.add(place)
        db.flush()
        created_place_id = place.id
        if c.title_ne:
            db.add(PlaceName(place_id=place.id, language_code="ne", name=c.title_ne, name_type="local", is_primary=True))

    db.add(AuditLog(
        actor_id=user.id,
        actor_email=user.email,
        action=f"contribution.{payload.decision}",
        entity_type="contribution",
        entity_id=str(c.id),
        details_json={"title_en": c.title_en, "created_place_id": created_place_id, "note": payload.review_note},
    ))
    db.commit()
    return {"id": c.id, "status": c.status, "created_place_id": created_place_id}


class VerifyDatasetRequest(BaseModel):
    verification_status: str  # verified, osm_community, field_pending, disputed, rejected
    notes: Optional[str] = None


@router.post("/datasets/{dataset_id}/verify")
def verify_dataset(
    dataset_id: int,
    payload: VerifyDatasetRequest,
    user: User = Depends(require_roles("admin", "verifier")),
    db: Session = Depends(get_db),
):
    allowed = ("verified", "osm_community", "field_pending", "disputed", "rejected", "unverified")
    if payload.verification_status not in allowed:
        raise HTTPException(status_code=400, detail=f"Invalid verification status. Allowed: {allowed}")
    ds = db.query(DataSource).filter(DataSource.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    ds.verification_status = payload.verification_status
    if payload.notes:
        ds.notes = payload.notes
    # Mirror status onto any linked layer
    for layer in db.query(GeographicLayer).filter(GeographicLayer.data_source_id == ds.id).all():
        layer.verification_status = payload.verification_status
    db.add(AuditLog(
        actor_id=user.id,
        actor_email=user.email,
        action="dataset.verify",
        entity_type="data_source",
        entity_id=str(ds.id),
        details_json={"status": payload.verification_status, "notes": payload.notes},
    ))
    db.commit()
    return {"id": ds.id, "name": ds.name, "verification_status": ds.verification_status}


@router.get("/audit-logs")
def audit_logs(
    limit: int = 100,
    user: User = Depends(require_roles("admin", "verifier")),
    db: Session = Depends(get_db),
):
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(limit, 300)).all()
    return {
        "items": [
            {
                "id": a.id,
                "actor_email": a.actor_email,
                "action": a.action,
                "entity_type": a.entity_type,
                "entity_id": a.entity_id,
                "details": a.details_json,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ]
    }


@router.get("/users")
def list_users(user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    rows = db.query(User).order_by(User.created_at.desc()).all()
    return {
        "items": [
            {
                "id": u.id,
                "email": u.email,
                "display_name": u.display_name,
                "role": u.role,
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
            for u in rows
        ]
    }


class RoleUpdateRequest(BaseModel):
    role: str


@router.patch("/users/{target_id}/role")
def update_user_role(
    target_id: int,
    payload: RoleUpdateRequest,
    user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    if payload.role not in ("user", "contributor", "verifier", "admin", "owner"):
        raise HTTPException(status_code=400, detail="Invalid role")
    target = db.query(User).filter(User.id == target_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if (target.role == "owner" or payload.role == "owner") and user.role != "owner":
        raise HTTPException(status_code=403, detail="Only an owner can assign or modify the owner role")
    target.role = payload.role
    db.add(AuditLog(
        actor_id=user.id,
        actor_email=user.email,
        action="user.role_change",
        entity_type="user",
        entity_id=str(target.id),
        details_json={"new_role": payload.role, "target_email": target.email},
    ))
    db.commit()
    return {"id": target.id, "email": target.email, "role": target.role}
