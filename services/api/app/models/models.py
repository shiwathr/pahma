from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.core.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class DataSource(Base):
    __tablename__ = "data_sources"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False)
    source = Column(String(255), nullable=False)
    licence = Column(String(150), nullable=False)
    attribution = Column(Text, nullable=False)
    source_url = Column(Text, nullable=True)
    collection_date = Column(String(32), nullable=True)
    verification_status = Column(String(40), nullable=False, default="osm_community")
    version = Column(String(50), nullable=False, default="1.0.0")
    region = Column(String(120), default="Eastern Himalayas")
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    versions = relationship("DatasetVersion", back_populates="data_source", cascade="all, delete-orphan")


class DatasetVersion(Base):
    __tablename__ = "dataset_versions"

    id = Column(Integer, primary_key=True, index=True)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(String(50), nullable=False)
    changelog = Column(Text, nullable=True)
    feature_count = Column(Integer, nullable=False, default=0)
    checksum_sha256 = Column(String(64), nullable=True)
    bbox_geojson = Column(JSON, nullable=True)
    status = Column(String(32), nullable=False, default="published")
    published_at = Column(DateTime(timezone=True), nullable=True)
    created_by_id = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    data_source = relationship("DataSource", back_populates="versions")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    display_name = Column(String(120), nullable=False)
    password_hash = Column(Text, nullable=False)
    role = Column(String(24), nullable=False, default="user")  # user, contributor, verifier, admin, owner
    preferred_language = Column(String(8), nullable=False, default="en")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Place(Base):
    __tablename__ = "places"
    __table_args__ = (
        Index("idx_places_lat_lng", "centroid_lat", "centroid_lng"),
    )

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(100), unique=True, nullable=True, index=True)
    name_en = Column(String(255), nullable=False, index=True)
    name_ne = Column(String(255), nullable=True, index=True)
    category = Column(String(64), nullable=False, index=True)
    subcategory = Column(String(64), nullable=True)
    region = Column(String(120), nullable=False, default="Darjeeling", index=True)
    pilot_area = Column(String(80), nullable=True, index=True)
    elevation_m = Column(Float, nullable=True)
    description = Column(Text, nullable=True)
    properties_json = Column(JSON, nullable=False, default=dict)
    geom_geojson = Column(JSON, nullable=False)
    centroid_lat = Column(Float, nullable=False)
    centroid_lng = Column(Float, nullable=False)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True)
    verification_status = Column(String(40), nullable=False, default="osm_community", index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    aliases = relationship("PlaceName", back_populates="place", cascade="all, delete-orphan")
    data_source = relationship("DataSource")


class PlaceName(Base):
    __tablename__ = "place_names"

    id = Column(Integer, primary_key=True, index=True)
    place_id = Column(Integer, ForeignKey("places.id", ondelete="CASCADE"), nullable=False, index=True)
    language_code = Column(String(16), nullable=False, index=True)
    name = Column(String(255), nullable=False, index=True)
    name_type = Column(String(32), nullable=False, default="alias")
    is_primary = Column(Boolean, nullable=False, default=False)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True)

    place = relationship("Place", back_populates="aliases")


class Road(Base):
    __tablename__ = "roads"

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(100), unique=True, nullable=True, index=True)
    name_en = Column(String(255), nullable=True)
    name_ne = Column(String(255), nullable=True)
    highway_class = Column(String(64), nullable=False, index=True)
    surface = Column(String(64), nullable=True)
    length_m = Column(Float, nullable=True)
    pilot_area = Column(String(80), nullable=True, index=True)
    geom_geojson = Column(JSON, nullable=False)
    properties_json = Column(JSON, nullable=False, default=dict)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True)
    verification_status = Column(String(40), nullable=False, default="osm_community")
    created_at = Column(DateTime(timezone=True), default=utcnow)


class Village(Base):
    __tablename__ = "villages"

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(100), unique=True, nullable=True)
    place_id = Column(Integer, ForeignKey("places.id", ondelete="SET NULL"), nullable=True)
    name_en = Column(String(255), nullable=False)
    name_ne = Column(String(255), nullable=True)
    division_name = Column(String(160), nullable=True)
    district = Column(String(120), nullable=True)
    pilot_area = Column(String(80), nullable=True, index=True)
    elevation_m = Column(Float, nullable=True)
    geom_geojson = Column(JSON, nullable=False)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True)
    verification_status = Column(String(40), nullable=False, default="osm_community")


class AdministrativeBoundary(Base):
    __tablename__ = "administrative_boundaries"

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(100), unique=True, nullable=True)
    name_en = Column(String(255), nullable=False)
    name_ne = Column(String(255), nullable=True)
    admin_level = Column(Integer, nullable=False)
    boundary_type = Column(String(64), nullable=False, default="administrative")
    is_official = Column(Boolean, nullable=False, default=False)
    disclaimer = Column(
        Text,
        nullable=False,
        default="Community-mapped OpenStreetMap boundary; not an official government delimitation.",
    )
    geom_geojson = Column(JSON, nullable=False)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True)
    verification_status = Column(String(40), nullable=False, default="osm_community")


class TeaEstate(Base):
    __tablename__ = "tea_estates"

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(100), unique=True, nullable=True)
    name_en = Column(String(255), nullable=False)
    name_ne = Column(String(255), nullable=True)
    region = Column(String(120), default="Darjeeling")
    pilot_area = Column(String(80), nullable=True, index=True)
    area_hectares = Column(Float, nullable=True)
    geom_geojson = Column(JSON, nullable=False)
    properties_json = Column(JSON, nullable=False, default=dict)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True)
    verification_status = Column(String(40), nullable=False, default="osm_community")


class River(Base):
    __tablename__ = "rivers"

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(100), unique=True, nullable=True)
    name_en = Column(String(255), nullable=True)
    name_ne = Column(String(255), nullable=True)
    waterway_type = Column(String(40), nullable=False)
    pilot_area = Column(String(80), nullable=True, index=True)
    geom_geojson = Column(JSON, nullable=False)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True)
    verification_status = Column(String(40), nullable=False, default="osm_community")


class Lake(Base):
    __tablename__ = "lakes"

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(100), unique=True, nullable=True)
    name_en = Column(String(255), nullable=True)
    name_ne = Column(String(255), nullable=True)
    water_type = Column(String(40), nullable=False, default="lake")
    elevation_m = Column(Float, nullable=True)
    pilot_area = Column(String(80), nullable=True, index=True)
    geom_geojson = Column(JSON, nullable=False)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True)
    verification_status = Column(String(40), nullable=False, default="osm_community")


class GeographicLayer(Base):
    __tablename__ = "geographic_layers"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(120), unique=True, nullable=False, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    category = Column(String(64), nullable=False, default="custom")
    style_color = Column(String(32), nullable=False, default="#1E4D3B")
    geometry_types = Column(String(120), nullable=True)
    feature_count = Column(Integer, nullable=False, default=0)
    is_published = Column(Boolean, nullable=False, default=False)
    data_source_id = Column(Integer, ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True)
    verification_status = Column(String(40), nullable=False, default="unverified")
    version = Column(String(50), nullable=False, default="1.0.0")
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    geojson_data = Column(JSON, nullable=False, default=lambda: {"type": "FeatureCollection", "features": []})
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    data_source = relationship("DataSource")


class UserContribution(Base):
    __tablename__ = "user_contributions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    title_en = Column(String(255), nullable=False)
    title_ne = Column(String(255), nullable=True)
    category = Column(String(64), nullable=False)
    region = Column(String(120), default="Darjeeling")
    pilot_area = Column(String(80), nullable=True)
    description = Column(Text, nullable=True)
    source_note = Column(Text, nullable=True)
    geom_geojson = Column(JSON, nullable=False)
    status = Column(String(24), nullable=False, default="pending", index=True)
    reviewer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    review_note = Column(Text, nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class SavedLocation(Base):
    __tablename__ = "saved_locations"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    name_ne = Column(String(255), nullable=True)
    category = Column(String(64), default="bookmark")
    notes = Column(Text, nullable=True)
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    elevation_m = Column(Float, nullable=True)
    place_id = Column(Integer, ForeignKey("places.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class SavedRoute(Base):
    __tablename__ = "saved_routes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    profile = Column(String(32), nullable=False, default="auto")
    distance_m = Column(Float, nullable=False)
    duration_s = Column(Float, nullable=False)
    ascent_m = Column(Float, nullable=True)
    descent_m = Column(Float, nullable=True)
    waypoints_json = Column(JSON, nullable=False)
    route_geojson = Column(JSON, nullable=False)
    engine = Column(String(64), nullable=False, default="valhalla")
    created_at = Column(DateTime(timezone=True), default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_email = Column(String(255), nullable=True)
    action = Column(String(120), nullable=False, index=True)
    entity_type = Column(String(64), nullable=False)
    entity_id = Column(String(64), nullable=True)
    details_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)
