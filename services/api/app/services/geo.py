import io
import json
import math
import sqlite3
import struct
import tempfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

EARTH_RADIUS_M = 6371008.8


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def line_length_m(coords: List[List[float]]) -> float:
    total = 0.0
    for i in range(1, len(coords)):
        total += haversine_m(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0])
    return total


def ring_area_m2(ring: List[List[float]]) -> float:
    """Spherical excess polygon area approximation (accurate for regional GIS features)."""
    if len(ring) < 3:
        return 0.0
    pts = ring if ring[0] == ring[-1] else ring + [ring[0]]
    total = 0.0
    for i in range(len(pts) - 1):
        lon1, lat1 = math.radians(pts[i][0]), math.radians(pts[i][1])
        lon2, lat2 = math.radians(pts[i + 1][0]), math.radians(pts[i + 1][1])
        total += (lon2 - lon1) * (2 + math.sin(lat1) + math.sin(lat2))
    return abs(total * (EARTH_RADIUS_M ** 2) / 2.0)


def polygon_area_m2(coordinates: List[List[List[float]]]) -> float:
    if not coordinates:
        return 0.0
    outer = ring_area_m2(coordinates[0])
    holes = sum(ring_area_m2(h) for h in coordinates[1:])
    return max(0.0, outer - holes)


def compute_geometry_metrics(geom: Dict[str, Any]) -> Dict[str, Any]:
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Point":
        return {"type": gtype, "distance_m": 0.0, "area_m2": 0.0, "perimeter_m": 0.0, "vertex_count": 1}
    if gtype == "LineString":
        dist = line_length_m(coords)
        return {
            "type": gtype,
            "distance_m": round(dist, 2),
            "distance_km": round(dist / 1000.0, 4),
            "area_m2": 0.0,
            "perimeter_m": 0.0,
            "vertex_count": len(coords),
        }
    if gtype == "MultiLineString":
        dist = sum(line_length_m(line) for line in coords)
        return {
            "type": gtype,
            "distance_m": round(dist, 2),
            "distance_km": round(dist / 1000.0, 4),
            "area_m2": 0.0,
            "perimeter_m": 0.0,
            "vertex_count": sum(len(l) for l in coords),
        }
    if gtype == "Polygon":
        area = polygon_area_m2(coords)
        perim = line_length_m(coords[0] if coords and coords[0][0] == coords[0][-1] else (coords[0] + [coords[0][0]] if coords else []))
        return {
            "type": gtype,
            "distance_m": 0.0,
            "area_m2": round(area, 2),
            "area_hectares": round(area / 10000.0, 4),
            "area_acres": round(area / 4046.8564224, 4),
            "area_sq_km": round(area / 1_000_000.0, 6),
            "perimeter_m": round(perim, 2),
            "vertex_count": sum(len(r) for r in coords),
        }
    if gtype == "MultiPolygon":
        area = sum(polygon_area_m2(poly) for poly in coords)
        perim = sum(
            line_length_m(poly[0] if poly and poly[0][0] == poly[0][-1] else (poly[0] + [poly[0][0]] if poly else []))
            for poly in coords
        )
        return {
            "type": gtype,
            "distance_m": 0.0,
            "area_m2": round(area, 2),
            "area_hectares": round(area / 10000.0, 4),
            "area_acres": round(area / 4046.8564224, 4),
            "area_sq_km": round(area / 1_000_000.0, 6),
            "perimeter_m": round(perim, 2),
            "vertex_count": sum(len(r) for p in coords for r in p),
        }
    return {"type": gtype or "Unknown", "distance_m": 0.0, "area_m2": 0.0, "perimeter_m": 0.0, "vertex_count": 0}


def _iter_coords(geom: Dict[str, Any]):
    gtype = geom.get("type")
    coords = geom.get("coordinates")
    if not coords:
        return
    if gtype == "Point":
        yield coords
    elif gtype in ("MultiPoint", "LineString"):
        for c in coords:
            yield c
    elif gtype in ("MultiLineString", "Polygon"):
        for part in coords:
            for c in part:
                yield c
    elif gtype == "MultiPolygon":
        for poly in coords:
            for ring in poly:
                for c in ring:
                    yield c


def compute_centroid(geom: Dict[str, Any]) -> Tuple[float, float]:
    """Returns (lat, lng)."""
    pts = list(_iter_coords(geom))
    if not pts:
        return (27.0410, 88.2627)
    avg_lng = sum(p[0] for p in pts) / len(pts)
    avg_lat = sum(p[1] for p in pts) / len(pts)
    return (avg_lat, avg_lng)


def compute_bbox(geojson: Dict[str, Any]) -> Optional[List[float]]:
    """Returns [min_lng, min_lat, max_lng, max_lat]."""
    features = geojson.get("features", []) if geojson.get("type") == "FeatureCollection" else [geojson]
    min_lng, min_lat = 180.0, 90.0
    max_lng, max_lat = -180.0, -90.0
    found = False
    for f in features:
        geom = f.get("geometry") if f.get("type") == "Feature" else f
        if not geom:
            continue
        for c in _iter_coords(geom):
            lng, lat = float(c[0]), float(c[1])
            min_lng = min(min_lng, lng)
            min_lat = min(min_lat, lat)
            max_lng = max(max_lng, lng)
            max_lat = max(max_lat, lat)
            found = True
    return [round(min_lng, 6), round(min_lat, 6), round(max_lng, 6), round(max_lat, 6)] if found else None


def validate_geojson(data: Any) -> Tuple[bool, List[str], Dict[str, Any]]:
    errors: List[str] = []
    if not isinstance(data, dict):
        return False, ["GeoJSON must be a JSON object"], {}
    dtype = data.get("type")
    if dtype == "FeatureCollection":
        features = data.get("features")
        if not isinstance(features, list):
            return False, ["FeatureCollection must have a 'features' array"], {}
        normalized = []
        for idx, feat in enumerate(features):
            if not isinstance(feat, dict) or feat.get("type") != "Feature":
                errors.append(f"Feature #{idx} is not a valid GeoJSON Feature")
                continue
            geom = feat.get("geometry")
            if not geom or not isinstance(geom, dict) or geom.get("type") not in (
                "Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon"
            ):
                errors.append(f"Feature #{idx} has unsupported or missing geometry")
                continue
            valid_coord = True
            for c in _iter_coords(geom):
                if not isinstance(c, (list, tuple)) or len(c) < 2:
                    valid_coord = False
                    break
                if not (-180 <= float(c[0]) <= 180 and -90 <= float(c[1]) <= 90):
                    valid_coord = False
                    break
            if not valid_coord:
                errors.append(f"Feature #{idx} contains out-of-range WGS84 coordinates")
                continue
            normalized.append({
                "type": "Feature",
                "properties": feat.get("properties") or {},
                "geometry": geom,
            })
        fc = {"type": "FeatureCollection", "features": normalized}
        return len(errors) == 0 or len(normalized) > 0, errors, fc
    if dtype == "Feature":
        return validate_geojson({"type": "FeatureCollection", "features": [data]})
    if dtype in ("Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon"):
        return validate_geojson({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": data}]})
    return False, [f"Unsupported GeoJSON type: {dtype}"], {}


def _strip_ns(tag: str) -> str:
    return tag.split("}", 1)[-1] if "}" in tag else tag


def parse_kml_to_geojson(xml_text: str) -> Dict[str, Any]:
    root = ET.fromstring(xml_text)
    features: List[Dict[str, Any]] = []
    for elem in root.iter():
        if _strip_ns(elem.tag) != "Placemark":
            continue
        props: Dict[str, Any] = {}
        geom: Optional[Dict[str, Any]] = None
        for child in elem.iter():
            tag = _strip_ns(child.tag)
            if tag == "name" and child.text and "name" not in props:
                props["name"] = child.text.strip()
            elif tag == "description" and child.text and "description" not in props:
                props["description"] = child.text.strip()
            elif tag == "SimpleData" and child.attrib.get("name"):
                props[child.attrib["name"]] = (child.text or "").strip()
            elif tag == "Point":
                coord_el = next((c for c in child.iter() if _strip_ns(c.tag) == "coordinates"), None)
                if coord_el is not None and coord_el.text:
                    parts = [float(x) for x in coord_el.text.strip().split(",")]
                    geom = {"type": "Point", "coordinates": parts[:2]}
            elif tag == "LineString":
                coord_el = next((c for c in child.iter() if _strip_ns(c.tag) == "coordinates"), None)
                if coord_el is not None and coord_el.text:
                    pts = [[float(x) for x in tok.split(",")[:2]] for tok in coord_el.text.strip().split() if "," in tok]
                    if len(pts) >= 2:
                        geom = {"type": "LineString", "coordinates": pts}
            elif tag == "Polygon":
                coord_el = next((c for c in child.iter() if _strip_ns(c.tag) == "coordinates"), None)
                if coord_el is not None and coord_el.text:
                    pts = [[float(x) for x in tok.split(",")[:2]] for tok in coord_el.text.strip().split() if "," in tok]
                    if len(pts) >= 3:
                        if pts[0] != pts[-1]:
                            pts.append(pts[0])
                        geom = {"type": "Polygon", "coordinates": [pts]}
        if geom:
            features.append({"type": "Feature", "properties": props, "geometry": geom})
    return {"type": "FeatureCollection", "features": features}


def parse_gpx_to_geojson(xml_text: str) -> Dict[str, Any]:
    root = ET.fromstring(xml_text)
    features: List[Dict[str, Any]] = []
    for elem in root.iter():
        tag = _strip_ns(elem.tag)
        if tag == "wpt":
            lat = float(elem.attrib["lat"])
            lon = float(elem.attrib["lon"])
            props: Dict[str, Any] = {}
            for child in elem:
                ct = _strip_ns(child.tag)
                if ct in ("name", "desc", "sym", "type") and child.text:
                    props[ct] = child.text.strip()
                elif ct == "ele" and child.text:
                    props["elevation_m"] = float(child.text.strip())
            features.append({
                "type": "Feature",
                "properties": props,
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
            })
        elif tag in ("trk", "rte"):
            props = {}
            pts = []
            for child in elem.iter():
                ct = _strip_ns(child.tag)
                if ct == "name" and child.text and "name" not in props:
                    props["name"] = child.text.strip()
                elif ct in ("trkpt", "rtept"):
                    pts.append([float(child.attrib["lon"]), float(child.attrib["lat"])])
            if len(pts) >= 2:
                features.append({
                    "type": "Feature",
                    "properties": props,
                    "geometry": {"type": "LineString", "coordinates": pts},
                })
    return {"type": "FeatureCollection", "features": features}


def geojson_to_kml(fc: Dict[str, Any], name: str = "PAHMA Export") -> str:
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<kml xmlns="http://www.opengis.net/kml/2.2">',
        "  <Document>",
        f"    <name>{_xml_esc(name)}</name>",
        "    <description>Exported from PAHMA — Pahadi Manchitra (पहाडी मानचित्र)</description>",
    ]
    for feat in fc.get("features", []):
        props = feat.get("properties") or {}
        geom = feat.get("geometry") or {}
        fname = _xml_esc(str(props.get("name") or props.get("name_en") or "Feature"))
        fdesc = _xml_esc(str(props.get("description") or props.get("category") or ""))
        lines.append("    <Placemark>")
        lines.append(f"      <name>{fname}</name>")
        if fdesc:
            lines.append(f"      <description>{fdesc}</description>")
        gtype = geom.get("type")
        coords = geom.get("coordinates", [])
        if gtype == "Point":
            lines.append(f"      <Point><coordinates>{coords[0]},{coords[1]},0</coordinates></Point>")
        elif gtype == "LineString":
            cstr = " ".join(f"{c[0]},{c[1]},0" for c in coords)
            lines.append(f"      <LineString><coordinates>{cstr}</coordinates></LineString>")
        elif gtype == "Polygon" and coords:
            ring = coords[0]
            if ring and ring[0] != ring[-1]:
                ring = ring + [ring[0]]
            cstr = " ".join(f"{c[0]},{c[1]},0" for c in ring)
            lines.append(f"      <Polygon><outerBoundaryIs><LinearRing><coordinates>{cstr}</coordinates></LinearRing></outerBoundaryIs></Polygon>")
        lines.append("    </Placemark>")
    lines.extend(["  </Document>", "</kml>"])
    return "\n".join(lines)


def geojson_to_gpx(fc: Dict[str, Any], name: str = "PAHMA Export") -> str:
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gpx version="1.1" creator="PAHMA-PahadiManchitra" xmlns="http://www.topografix.com/GPX/1/1">',
        f"  <metadata><name>{_xml_esc(name)}</name></metadata>",
    ]
    for feat in fc.get("features", []):
        props = feat.get("properties") or {}
        geom = feat.get("geometry") or {}
        fname = _xml_esc(str(props.get("name") or props.get("name_en") or "Feature"))
        gtype = geom.get("type")
        coords = geom.get("coordinates", [])
        if gtype == "Point":
            ele = f"<ele>{props['elevation_m']}</ele>" if props.get("elevation_m") is not None else ""
            lines.append(f'  <wpt lat="{coords[1]}" lon="{coords[0]}"><name>{fname}</name>{ele}</wpt>')
        elif gtype == "LineString":
            lines.append(f"  <trk><name>{fname}</name><trkseg>")
            for c in coords:
                lines.append(f'    <trkpt lat="{c[1]}" lon="{c[0]}" />')
            lines.append("  </trkseg></trk>")
        elif gtype == "Polygon" and coords:
            lines.append(f"  <trk><name>{fname} (boundary)</name><trkseg>")
            for c in coords[0]:
                lines.append(f'    <trkpt lat="{c[1]}" lon="{c[0]}" />')
            lines.append("  </trkseg></trk>")
    lines.append("</gpx>")
    return "\n".join(lines)


def _xml_esc(s: str) -> str:
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def _encode_wkb_point(lng: float, lat: float) -> bytes:
    return struct.pack("<BIdd", 1, 1, float(lng), float(lat))


def _encode_wkb_linestring(coords: List[List[float]]) -> bytes:
    buf = bytearray(struct.pack("<BII", 1, 2, len(coords)))
    for c in coords:
        buf.extend(struct.pack("<dd", float(c[0]), float(c[1])))
    return bytes(buf)


def _encode_wkb_polygon(rings: List[List[List[float]]]) -> bytes:
    buf = bytearray(struct.pack("<BII", 1, 3, len(rings)))
    for ring in rings:
        r = ring if ring and ring[0] == ring[-1] else (ring + [ring[0]] if ring else [])
        buf.extend(struct.pack("<I", len(r)))
        for c in r:
            buf.extend(struct.pack("<dd", float(c[0]), float(c[1])))
    return bytes(buf)


def _encode_gpkg_geom(geom: Dict[str, Any], srs_id: int = 4326) -> Optional[bytes]:
    """Encodes GeoJSON geometry as OGC GeoPackage Standard Binary (GPKG header + WKB)."""
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Point":
        wkb = _encode_wkb_point(coords[0], coords[1])
    elif gtype == "LineString":
        wkb = _encode_wkb_linestring(coords)
    elif gtype == "Polygon":
        wkb = _encode_wkb_polygon(coords)
    else:
        return None
    # Header: magic 'GP', version 0, flags 0x01 (little-endian, no envelope), srs_id
    header = b"GP" + struct.pack("<BBi", 0, 0x01, srs_id)
    return header + wkb


def geojson_to_geopackage_bytes(fc: Dict[str, Any], layer_name: str = "pahma_features") -> bytes:
    """Produces a real, QGIS-compatible OGC GeoPackage (.gpkg) SQLite binary."""
    safe_table = "".join(ch if ch.isalnum() or ch == "_" else "_" for ch in layer_name.lower()).strip("_") or "pahma_features"
    bbox = compute_bbox(fc) or [88.2, 27.0, 88.35, 27.1]
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")

    with tempfile.NamedTemporaryFile(suffix=".gpkg", delete=False) as tmp:
        tmp_path = Path(tmp.name)

    try:
        conn = sqlite3.connect(str(tmp_path))
        cur = conn.cursor()
        # OGC GeoPackage application_id = 0x47504B47 ("GPKG"), user_version = 10300 (1.3.0)
        cur.execute("PRAGMA application_id = 1196444487;")
        cur.execute("PRAGMA user_version = 10300;")

        cur.execute("""
            CREATE TABLE gpkg_spatial_ref_sys (
                srs_name TEXT NOT NULL,
                srs_id INTEGER NOT NULL PRIMARY KEY,
                organization TEXT NOT NULL,
                organization_coordsys_id INTEGER NOT NULL,
                definition TEXT NOT NULL,
                description TEXT
            );
        """)
        cur.execute(
            "INSERT INTO gpkg_spatial_ref_sys VALUES (?, ?, ?, ?, ?, ?)",
            ("WGS 84 geodetic", 4326, "EPSG", 4326,
             'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
             "longitude/latitude coordinates in decimal degrees on the WGS 84 spheroid"),
        )
        cur.execute("INSERT INTO gpkg_spatial_ref_sys VALUES ('Undefined cartesian SRS', -1, 'NONE', -1, 'undefined', 'undefined')")
        cur.execute("INSERT INTO gpkg_spatial_ref_sys VALUES ('Undefined geographic SRS', 0, 'NONE', 0, 'undefined', 'undefined')")

        cur.execute("""
            CREATE TABLE gpkg_contents (
                table_name TEXT NOT NULL PRIMARY KEY,
                data_type TEXT NOT NULL,
                identifier TEXT UNIQUE,
                description TEXT DEFAULT '',
                last_change DATETIME NOT NULL,
                min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE,
                srs_id INTEGER,
                CONSTRAINT fk_gc_r_srs_id FOREIGN KEY (srs_id) REFERENCES gpkg_spatial_ref_sys(srs_id)
            );
        """)
        cur.execute("""
            CREATE TABLE gpkg_geometry_columns (
                table_name TEXT NOT NULL,
                column_name TEXT NOT NULL,
                geometry_type_name TEXT NOT NULL,
                srs_id INTEGER NOT NULL,
                z TINYINT NOT NULL,
                m TINYINT NOT NULL,
                CONSTRAINT pk_geom_cols PRIMARY KEY (table_name, column_name)
            );
        """)
        cur.execute(f"""
            CREATE TABLE "{safe_table}" (
                fid INTEGER PRIMARY KEY AUTOINCREMENT,
                geom BLOB,
                name TEXT,
                category TEXT,
                properties_json TEXT
            );
        """)
        cur.execute(
            "INSERT INTO gpkg_contents VALUES (?, 'features', ?, ?, ?, ?, ?, ?, ?, 4326)",
            (safe_table, layer_name, "Exported from PAHMA — Pahadi Manchitra", now, bbox[0], bbox[1], bbox[2], bbox[3]),
        )
        cur.execute(
            "INSERT INTO gpkg_geometry_columns VALUES (?, 'geom', 'GEOMETRY', 4326, 0, 0)",
            (safe_table,),
        )
        for feat in fc.get("features", []):
            geom = feat.get("geometry") or {}
            blob = _encode_gpkg_geom(geom, 4326)
            if blob is None:
                continue
            props = feat.get("properties") or {}
            cur.execute(
                f'INSERT INTO "{safe_table}" (geom, name, category, properties_json) VALUES (?, ?, ?, ?)',
                (
                    blob,
                    str(props.get("name") or props.get("name_en") or "Feature"),
                    str(props.get("category") or "custom"),
                    json.dumps(props, ensure_ascii=False),
                ),
            )
        conn.commit()
        conn.close()
        return tmp_path.read_bytes()
    finally:
        if tmp_path.exists():
            tmp_path.unlink()
