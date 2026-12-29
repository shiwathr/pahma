#!/usr/bin/env python3
"""
Convert tukvar_samasty-xs9y0l.kml into clean GeoJSON for PAHMA.
Privacy rule: explicitly excludes the personal 'My house' polygon.
Never invents coordinates or official boundary claims.
"""
import json
import math
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC_KML = Path("/home/antigravity/upload/c0ee4a65-cf27-46de-a07a-4c0310c6aaf7/tukvar_samasty-xs9y0l.kml")
PROC_OUT = ROOT / "geodata" / "processed" / "tukvar_samasty.geojson"
WEB_OUT = ROOT / "apps" / "web" / "public" / "geodata" / "tukvar_samasty.geojson"

NS = {"k": "http://www.opengis.net/kml/2.2"}

# Strictly excluded personal/private entries (case-insensitive substring match)
EXCLUDE_NAMES = {"my house"}

# Bilingual EN/NE mapping for the community/division names confirmed by owner
BILINGUAL_MAP = {
    "लेप्चा busty": ("Lepcha Busty", "लेप्चा बस्ती"),
    "लिम्बु busty": ("Limbu Busty", "लिम्बु बस्ती"),
    "tukvar valley": ("Tukvar Valley", "तुक्वर उपत्यका"),
    "tukvar valley area": ("Tukvar Valley Area", "तुक्वर उपत्यका क्षेत्र"),
}


def strip_ns(tag: str) -> str:
    return tag.split("}")[-1]


def kml_color_to_hex(kml_col: str | None) -> str:
    if not kml_col:
        return "#1E5B45"
    c = kml_col.strip()
    if len(c) == 8:
        # KML is AABBGGRR
        return f"#{c[6:8]}{c[4:6]}{c[2:4]}".lower()
    return "#1E5B45"


def parse_coords(text: str | None) -> list[list[float]]:
    pts = []
    for tok in (text or "").replace("\n", " ").split():
        parts = tok.split(",")
        if len(parts) >= 2:
            lng = round(float(parts[0]), 6)
            lat = round(float(parts[1]), 6)
            pts.append([lng, lat])
    return pts


def haversine_m(p1: list[float], p2: list[float]) -> float:
    r = 6371000.0
    lat1, lat2 = math.radians(p1[1]), math.radians(p2[1])
    dlat = lat2 - lat1
    dlng = math.radians(p2[0] - p1[0])
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def line_distance_m(pts: list[list[float]]) -> float:
    return sum(haversine_m(pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def polygon_area_m2(ring: list[list[float]]) -> float:
    if len(ring) < 3:
        return 0.0
    # Local equirectangular projection for high accuracy on small valley polygons
    lat0 = math.radians(sum(p[1] for p in ring) / len(ring))
    lng0 = sum(p[0] for p in ring) / len(ring)
    r = 6371000.0
    xy = [
        (math.radians(p[0] - lng0) * math.cos(lat0) * r, math.radians(p[1]) * r)
        for p in ring
    ]
    area = 0.0
    for i in range(len(xy) - 1):
        area += xy[i][0] * xy[i + 1][1] - xy[i + 1][0] * xy[i][1]
    return abs(area) / 2.0


def main():
    if not SRC_KML.exists():
        raise FileNotFoundError(f"Source KML not found: {SRC_KML}")

    tree = ET.parse(SRC_KML)
    root = tree.getroot()

    styles: dict[str, str] = {}
    for st in root.findall(".//k:Style", NS):
        sid = st.attrib.get("id", "")
        ce = st.find(".//k:PolyStyle/k:color", NS)
        if ce is None:
            ce = st.find(".//k:LineStyle/k:color", NS)
        if ce is None:
            ce = st.find(".//k:IconStyle/k:color", NS)
        styles[f"#{sid}"] = kml_color_to_hex(ce.text if ce is not None else None)

    features = []
    skipped = []

    def classify_group(folder_path: str, gtype: str, name_en: str) -> str:
        fp = folder_path.lower()
        if "gaw - basti" in fp:
            return "settlement"
        if "connectivity" in fp or gtype == "LineString":
            return "road"
        if name_en.lower() == "tukvar valley":
            return "valley_boundary"
        if "tukvar project" in fp and gtype == "Polygon":
            return "area"
        return "marker"

    def walk(node, folder_path="Root"):
        for child in node:
            tag = strip_ns(child.tag)
            if tag == "Folder":
                fn = child.find("k:name", NS)
                fname = fn.text.strip() if (fn is not None and fn.text) else "Group"
                walk(child, fname if folder_path == "Root" else f"{folder_path} / {fname}")
            elif tag == "Placemark":
                nm_el = child.find("k:name", NS)
                raw_name = nm_el.text.strip() if (nm_el is not None and nm_el.text) else "Unnamed"
                norm = " ".join(raw_name.lower().split())

                if norm in EXCLUDE_NAMES:
                    skipped.append(raw_name)
                    continue

                # Bilingual EN/NE resolution
                if norm in BILINGUAL_MAP:
                    name_en, name_ne = BILINGUAL_MAP[norm]
                else:
                    name_en = " ".join(raw_name.split())
                    name_ne = None

                # Keep readable label for unnamed village road segments
                is_outer = name_en.lower() == "tukvar valley"

                surl_el = child.find("k:styleUrl", NS)
                color = styles.get(surl_el.text.strip(), "#1E5B45") if (surl_el is not None and surl_el.text) else "#1E5B45"

                ts_el = child.find(".//k:TimeStamp/k:when", NS)
                mapped_date = ts_el.text.strip()[:10] if (ts_el is not None and ts_el.text) else None

                geom = None
                gtype = None
                distance_m = 0.0
                area_m2 = 0.0
                centroid = None

                if child.find(".//k:Polygon", NS) is not None:
                    ce = child.find(".//k:Polygon//k:outerBoundaryIs//k:coordinates", NS)
                    ring = parse_coords(ce.text if ce is not None else "")
                    if len(ring) >= 3:
                        if ring[0] != ring[-1]:
                            ring.append(ring[0])
                        geom = {"type": "Polygon", "coordinates": [ring]}
                        gtype = "Polygon"
                        area_m2 = round(polygon_area_m2(ring), 1)
                        distance_m = round(line_distance_m(ring), 1)
                        pts = ring[:-1]
                        centroid = [
                            round(sum(p[0] for p in pts) / len(pts), 6),
                            round(sum(p[1] for p in pts) / len(pts), 6),
                        ]
                elif child.find(".//k:LineString", NS) is not None:
                    ce = child.find(".//k:LineString/k:coordinates", NS)
                    pts = parse_coords(ce.text if ce is not None else "")
                    if len(pts) >= 2:
                        geom = {"type": "LineString", "coordinates": pts}
                        gtype = "LineString"
                        distance_m = round(line_distance_m(pts), 1)
                        mid = pts[len(pts) // 2]
                        centroid = [mid[0], mid[1]]
                elif child.find(".//k:Point", NS) is not None:
                    ce = child.find(".//k:Point/k:coordinates", NS)
                    pts = parse_coords(ce.text if ce is not None else "")
                    if pts:
                        geom = {"type": "Point", "coordinates": pts[0]}
                        gtype = "Point"
                        centroid = pts[0]

                if not geom or not gtype:
                    continue

                folder_clean = folder_path if folder_path != "Root" else "General Markers"
                group = classify_group(folder_path, gtype, name_en)

                # Darker accessible border color for bright yellow polygons on light basemaps
                display_color = "#155E43" if is_outer else ("#CA8A04" if color == "#ffeb3b" else color)

                props = {
                    "id": f"samasty-{len(features)+1}",
                    "name_en": name_en,
                    "name_ne": name_ne,
                    "original_name": raw_name,
                    "folder": folder_clean,
                    "group": group,
                    "is_outer": is_outer,
                    "color": display_color,
                    "area_m2": area_m2,
                    "distance_m": distance_m,
                    "centroid_lng": centroid[0],
                    "centroid_lat": centroid[1],
                    "mapped_date": mapped_date,
                    "region": "Darjeeling",
                    "pilot_area": "tukvar-valley",
                    "is_official": False,
                    "verification_status": "owner_mapped",
                    "source": "Owner Field Mapping (Tukvar Samasty KML)",
                }
                props = {k: v for k, v in props.items() if v is not None}
                features.append({"type": "Feature", "properties": props, "geometry": geom})

    doc = root.find("k:Document", NS)
    walk(doc if doc is not None else root)

    # Order: outer valley polygon first, then other polygons, lines, points
    order_rank = {"valley_boundary": 0, "area": 1, "settlement": 2, "road": 3, "marker": 4}
    features.sort(key=lambda f: (order_rank.get(f["properties"]["group"], 9), f["properties"]["name_en"].lower()))

    counts_group = Counter(f["properties"]["group"] for f in features)
    fc = {
        "type": "FeatureCollection",
        "metadata": {
            "title": "Tukvar Samasty — Local Community Mapping",
            "source": "Owner Field Mapping (tukvar_samasty KML)",
            "licence": "Owner-contributed community layer",
            "collection_date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "is_official": False,
            "disclaimer": "Locally mapped community/owner boundaries and tracks; not official government delimitations.",
            "excluded_for_privacy": len(skipped),
            "total": len(features),
            "by_group": dict(counts_group),
        },
        "features": features,
    }

    PROC_OUT.parent.mkdir(parents=True, exist_ok=True)
    WEB_OUT.parent.mkdir(parents=True, exist_ok=True)
    PROC_OUT.write_text(json.dumps(fc, ensure_ascii=False, indent=2), encoding="utf-8")
    WEB_OUT.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"Converted {len(features)} features (excluded {len(skipped)} private entry: {skipped}).")
    print("By group:", dict(counts_group))
    print(f"Web JSON size: {WEB_OUT.stat().st_size / 1024:.1f} KB")
    for f in features:
        p = f["properties"]
        metric = f"{p['area_m2']/10000:.1f} ha" if p["area_m2"] > 0 else (f"{p['distance_m']/1000:.2f} km" if p["distance_m"] > 0 else "point")
        ne = f" / {p['name_ne']}" if p.get("name_ne") else ""
        print(f"  - [{p['group']}] {p['name_en']}{ne} ({p['color']}) — {metric}")


if __name__ == "__main__":
    main()
