-- =============================================================================
-- PAHMA — Pahadi Manchitra (पहाडी मानचित्र)
-- Migration 001: Core PostGIS Geospatial Schema
-- Compatible with PostgreSQL 16 + PostGIS 3.4
-- Licensing: OpenStreetMap data © OpenStreetMap contributors (ODbL 1.0)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Provenance & Data Sources (every dataset must declare provenance)
CREATE TABLE IF NOT EXISTS data_sources (
    id                  SERIAL PRIMARY KEY,
    slug                VARCHAR(100) UNIQUE NOT NULL,
    name                VARCHAR(255) NOT NULL,
    source              VARCHAR(255) NOT NULL,
    licence             VARCHAR(150) NOT NULL,
    attribution         TEXT NOT NULL,
    source_url          TEXT,
    collection_date     DATE,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'unverified'
                        CHECK (verification_status IN ('unverified', 'osm_community', 'field_pending', 'verified', 'rejected', 'disputed')),
    version             VARCHAR(50) NOT NULL DEFAULT '1.0.0',
    region              VARCHAR(120) DEFAULT 'Eastern Himalayas',
    notes               TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Dataset Versions
CREATE TABLE IF NOT EXISTS dataset_versions (
    id                  SERIAL PRIMARY KEY,
    data_source_id      INTEGER NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
    version             VARCHAR(50) NOT NULL,
    changelog           TEXT,
    feature_count       INTEGER NOT NULL DEFAULT 0,
    checksum_sha256     VARCHAR(64),
    bbox_geojson        JSONB,
    status              VARCHAR(32) NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft', 'validated', 'published', 'archived', 'rejected')),
    published_at        TIMESTAMPTZ,
    created_by_id       INTEGER,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Users & Roles
CREATE TABLE IF NOT EXISTS users (
    id                  SERIAL PRIMARY KEY,
    email               VARCHAR(255) UNIQUE NOT NULL,
    display_name        VARCHAR(120) NOT NULL,
    password_hash       TEXT NOT NULL,
    role                VARCHAR(24) NOT NULL DEFAULT 'user'
                        CHECK (role IN ('user', 'contributor', 'verifier', 'admin', 'owner')),
    preferred_language  VARCHAR(8) NOT NULL DEFAULT 'en'
                        CHECK (preferred_language IN ('en', 'ne')),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- 4. Master Places Registry
CREATE TABLE IF NOT EXISTS places (
    id                  SERIAL PRIMARY KEY,
    external_id         VARCHAR(100), -- e.g. osm:node/3411073296
    name_en             VARCHAR(255) NOT NULL,
    name_ne             VARCHAR(255),
    category            VARCHAR(64) NOT NULL, -- town, village, tea_estate, school, hospital, tourism, landmark, water, heritage, agriculture, viewpoint, monastery, market
    subcategory         VARCHAR(64),
    region              VARCHAR(120) NOT NULL DEFAULT 'Darjeeling',
    pilot_area          VARCHAR(80), -- e.g. 'tukvar-valley'
    elevation_m         DOUBLE PRECISION,
    description         TEXT,
    properties_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
    geom                geometry(Geometry, 4326) NOT NULL,
    centroid            geometry(Point, 4326),
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community'
                        CHECK (verification_status IN ('unverified', 'osm_community', 'field_pending', 'verified', 'rejected', 'disputed')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_places_geom ON places USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_places_centroid ON places USING GIST(centroid);
CREATE INDEX IF NOT EXISTS idx_places_category ON places(category);
CREATE INDEX IF NOT EXISTS idx_places_region ON places(region);
CREATE INDEX IF NOT EXISTS idx_places_pilot ON places(pilot_area);
CREATE INDEX IF NOT EXISTS idx_places_name_en_trgm ON places USING GIN(name_en gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_places_name_ne_trgm ON places USING GIN(name_ne gin_trgm_ops);
CREATE UNIQUE INDEX IF NOT EXISTS uq_places_external_id ON places(external_id) WHERE external_id IS NOT NULL;

-- 5. Multilingual Place Names & Aliases
CREATE TABLE IF NOT EXISTS place_names (
    id                  SERIAL PRIMARY KEY,
    place_id            INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    language_code       VARCHAR(16) NOT NULL, -- 'en', 'ne', 'bn', 'lep', 'hi', 'bo'
    name                VARCHAR(255) NOT NULL,
    name_type           VARCHAR(32) NOT NULL DEFAULT 'alias'
                        CHECK (name_type IN ('official', 'local', 'historical', 'alias', 'transliteration')),
    is_primary          BOOLEAN NOT NULL DEFAULT FALSE,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_place_names_place ON place_names(place_id);
CREATE INDEX IF NOT EXISTS idx_place_names_trgm ON place_names USING GIN(name gin_trgm_ops);

-- 6. Roads & Mountain Footpaths
CREATE TABLE IF NOT EXISTS roads (
    id                  SERIAL PRIMARY KEY,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255),
    name_ne             VARCHAR(255),
    highway_class       VARCHAR(64) NOT NULL, -- primary, secondary, tertiary, unclassified, residential, track, path, footway
    surface             VARCHAR(64),
    width_m             DOUBLE PRECISION,
    max_grade_pct       DOUBLE PRECISION,
    seasonal_closure    BOOLEAN DEFAULT FALSE,
    pilot_area          VARCHAR(80),
    geom                geometry(Geometry, 4326) NOT NULL,
    length_m            DOUBLE PRECISION,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    properties_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_roads_geom ON roads USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_roads_class ON roads(highway_class);

-- 7. Villages & Divisions
CREATE TABLE IF NOT EXISTS villages (
    id                  SERIAL PRIMARY KEY,
    place_id            INTEGER REFERENCES places(id) ON DELETE SET NULL,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255) NOT NULL,
    name_ne             VARCHAR(255),
    division_name       VARCHAR(160),
    block_name          VARCHAR(160),
    district            VARCHAR(120),
    pilot_area          VARCHAR(80),
    elevation_m         DOUBLE PRECISION,
    geom                geometry(Geometry, 4326) NOT NULL,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_villages_geom ON villages USING GIST(geom);

-- 8. Administrative Boundaries (strictly marked with source & verification status)
CREATE TABLE IF NOT EXISTS administrative_boundaries (
    id                  SERIAL PRIMARY KEY,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255) NOT NULL,
    name_ne             VARCHAR(255),
    admin_level         INTEGER NOT NULL, -- OSM admin_level (4=state, 5=district/region, 6=subdivision, 8=municipality)
    boundary_type       VARCHAR(64) NOT NULL DEFAULT 'administrative',
    is_official         BOOLEAN NOT NULL DEFAULT FALSE,
    disclaimer          TEXT NOT NULL DEFAULT 'Community-mapped OpenStreetMap boundary; not an official government delimitation.',
    geom                geometry(Geometry, 4326) NOT NULL,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_boundaries_geom ON administrative_boundaries USING GIST(geom);

-- 9. Tea Estates & Gardens
CREATE TABLE IF NOT EXISTS tea_estates (
    id                  SERIAL PRIMARY KEY,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255) NOT NULL,
    name_ne             VARCHAR(255),
    region              VARCHAR(120) DEFAULT 'Darjeeling',
    pilot_area          VARCHAR(80),
    area_hectares       DOUBLE PRECISION,
    elevation_range_m   VARCHAR(64),
    geom                geometry(Geometry, 4326) NOT NULL,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    properties_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tea_estates_geom ON tea_estates USING GIST(geom);

-- 10. Rivers & Streams
CREATE TABLE IF NOT EXISTS rivers (
    id                  SERIAL PRIMARY KEY,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255),
    name_ne             VARCHAR(255),
    waterway_type       VARCHAR(40) NOT NULL, -- river, stream, canal, drain, waterfall
    pilot_area          VARCHAR(80),
    geom                geometry(Geometry, 4326) NOT NULL,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rivers_geom ON rivers USING GIST(geom);

-- 11. Lakes & Water Bodies
CREATE TABLE IF NOT EXISTS lakes (
    id                  SERIAL PRIMARY KEY,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255),
    name_ne             VARCHAR(255),
    water_type          VARCHAR(40) NOT NULL DEFAULT 'lake',
    elevation_m         DOUBLE PRECISION,
    pilot_area          VARCHAR(80),
    geom                geometry(Geometry, 4326) NOT NULL,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lakes_geom ON lakes USING GIST(geom);

-- 12. Schools, Hospitals, Tourism Destinations, Landmarks (domain tables)
CREATE TABLE IF NOT EXISTS schools (
    id                  SERIAL PRIMARY KEY,
    place_id            INTEGER REFERENCES places(id) ON DELETE CASCADE,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255) NOT NULL,
    name_ne             VARCHAR(255),
    school_type         VARCHAR(64),
    pilot_area          VARCHAR(80),
    geom                geometry(Geometry, 4326) NOT NULL,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_schools_geom ON schools USING GIST(geom);

CREATE TABLE IF NOT EXISTS hospitals (
    id                  SERIAL PRIMARY KEY,
    place_id            INTEGER REFERENCES places(id) ON DELETE CASCADE,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255) NOT NULL,
    name_ne             VARCHAR(255),
    facility_type       VARCHAR(64), -- hospital, clinic, primary_health_centre, pharmacy
    emergency           BOOLEAN,
    pilot_area          VARCHAR(80),
    geom                geometry(Geometry, 4326) NOT NULL,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hospitals_geom ON hospitals USING GIST(geom);

CREATE TABLE IF NOT EXISTS tourism_destinations (
    id                  SERIAL PRIMARY KEY,
    place_id            INTEGER REFERENCES places(id) ON DELETE CASCADE,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255) NOT NULL,
    name_ne             VARCHAR(255),
    tourism_type        VARCHAR(64), -- viewpoint, attraction, monastery, museum, trek_trailhead, homestay
    elevation_m         DOUBLE PRECISION,
    pilot_area          VARCHAR(80),
    geom                geometry(Geometry, 4326) NOT NULL,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tourism_geom ON tourism_destinations USING GIST(geom);

CREATE TABLE IF NOT EXISTS landmarks (
    id                  SERIAL PRIMARY KEY,
    place_id            INTEGER REFERENCES places(id) ON DELETE CASCADE,
    external_id         VARCHAR(100) UNIQUE,
    name_en             VARCHAR(255) NOT NULL,
    name_ne             VARCHAR(255),
    landmark_type       VARCHAR(64), -- peak, bridge, heritage, monument, market, temple, monastery
    elevation_m         DOUBLE PRECISION,
    pilot_area          VARCHAR(80),
    geom                geometry(Geometry, 4326) NOT NULL,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'osm_community',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_landmarks_geom ON landmarks USING GIST(geom);

-- 13. Studio Custom Geographic Layers
CREATE TABLE IF NOT EXISTS geographic_layers (
    id                  SERIAL PRIMARY KEY,
    slug                VARCHAR(120) UNIQUE NOT NULL,
    title               VARCHAR(255) NOT NULL,
    description         TEXT,
    category            VARCHAR(64) NOT NULL DEFAULT 'custom',
    style_color         VARCHAR(32) NOT NULL DEFAULT '#1E4D3B',
    geometry_types      VARCHAR(120),
    feature_count       INTEGER NOT NULL DEFAULT 0,
    is_published        BOOLEAN NOT NULL DEFAULT FALSE,
    data_source_id      INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'unverified',
    version             VARCHAR(50) NOT NULL DEFAULT '1.0.0',
    owner_id            INTEGER REFERENCES users(id) ON DELETE SET NULL,
    geojson_data        JSONB NOT NULL DEFAULT '{"type":"FeatureCollection","features":[]}'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Community User Contributions & Moderation Queue
CREATE TABLE IF NOT EXISTS user_contributions (
    id                  SERIAL PRIMARY KEY,
    user_id             INTEGER REFERENCES users(id) ON DELETE SET NULL,
    title_en            VARCHAR(255) NOT NULL,
    title_ne            VARCHAR(255),
    category            VARCHAR(64) NOT NULL,
    region              VARCHAR(120) DEFAULT 'Darjeeling',
    pilot_area          VARCHAR(80),
    description         TEXT,
    source_note         TEXT,
    geom_geojson        JSONB NOT NULL,
    status              VARCHAR(24) NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'approved', 'rejected', 'needs_info')),
    reviewer_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
    review_note         TEXT,
    reviewed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_contributions_status ON user_contributions(status);

-- 15. Saved Locations & Saved Routes
CREATE TABLE IF NOT EXISTS saved_locations (
    id                  SERIAL PRIMARY KEY,
    user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name                VARCHAR(255) NOT NULL,
    name_ne             VARCHAR(255),
    category            VARCHAR(64) DEFAULT 'bookmark',
    notes               TEXT,
    lat                 DOUBLE PRECISION NOT NULL,
    lng                 DOUBLE PRECISION NOT NULL,
    elevation_m         DOUBLE PRECISION,
    place_id            INTEGER REFERENCES places(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saved_locations_user ON saved_locations(user_id);

CREATE TABLE IF NOT EXISTS saved_routes (
    id                  SERIAL PRIMARY KEY,
    user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name                VARCHAR(255) NOT NULL,
    profile             VARCHAR(32) NOT NULL DEFAULT 'auto',
    distance_m          DOUBLE PRECISION NOT NULL,
    duration_s          DOUBLE PRECISION NOT NULL,
    ascent_m            DOUBLE PRECISION,
    descent_m           DOUBLE PRECISION,
    waypoints_json      JSONB NOT NULL,
    route_geojson       JSONB NOT NULL,
    engine              VARCHAR(64) NOT NULL DEFAULT 'valhalla',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saved_routes_user ON saved_routes(user_id);

-- 16. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id                  SERIAL PRIMARY KEY,
    actor_id            INTEGER REFERENCES users(id) ON DELETE SET NULL,
    actor_email         VARCHAR(255),
    action              VARCHAR(120) NOT NULL,
    entity_type         VARCHAR(64) NOT NULL,
    entity_id           VARCHAR(64),
    details_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
