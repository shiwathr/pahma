#!/usr/bin/env python3
"""
Fetch genuine OpenStreetMap homestays and guest houses across the PAHMA region
(Darjeeling, Kalimpong, Sikkim, Siliguri, Dooars).

Uses fast tiled Overpass indexed-tag queries + Photon/Nominatim homestay queries
so mirrors never hit regex timeouts.

Source: OpenStreetMap (ODbL 1.0). Never fabricates entries.
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROCESSED_OUT = ROOT / "geodata" / "processed" / "homestays_region.geojson"
WEB_OUT = ROOT / "apps" / "web" / "public" / "geodata" / "homestays.geojson"

UA = "PAHMA-PahadiManchitra/1.0 (https://github.com/shiwathr/pahma; open regional mapping)"

# Sub-region tiles (south, west, north, east) — small fast indexed queries
TILES = [
    ("Darjeeling", "26.80,87.95,27.14,88.39"),
    ("Kalimpong", "26.85,88.39,27.20,88.85"),
    ("Sikkim", "27.10,88.00,28.13,88.95"),
    ("Siliguri", "26.55,88.20,26.82,88.58"),
    ("Dooars", "26.50,88.58,27.05,89.45"),
]

MIRRORS = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]


def overpass_query(bbox: str, label: str) -> list:
    ql = f"""
[out:json][timeout:45];
(
  nwr["tourism"="guest_house"]({bbox});
  nwr["tourism"="homestay"]({bbox});
  nwr["guest_house"="homestay"]({bbox});
  nwr["tourism"="chalet"]({bbox});
);
out center tags;
"""
    body = urllib.parse.urlencode({"data": ql}).encode("utf-8")
    for url in MIRRORS:
        req = urllib.request.Request(
            url,
            data=body,
            headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=55) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                els = data.get("elements", [])
                print(f"  [Overpass {label}] {len(els)} elements via {url}")
                return els
        except Exception as exc:
            print(f"  [Overpass {label}] mirror failed ({url}): {exc}", file=sys.stderr)
    return []


def photon_homestays(region_label: str, bbox: str) -> list:
    """Supplemental Photon search for named homestays inside the tile bbox (south,west,north,east)."""
    s, w, n, e = bbox.split(",")
    # Photon expects bbox=minLon,minLat,maxLon,maxLat
    params = urllib.parse.urlencode({
        "q": "homestay",
        "limit": "50",
        "bbox": f"{w},{s},{e},{n}",
    })
    url = f"https://photon.komoot.io/api/?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            feats = data.get("features", [])
            print(f"  [Photon {region_label}] {len(feats)} hits")
            return feats
    except Exception as exc:
        print(f"  [Photon {region_label}] failed: {exc}", file=sys.stderr)
        return []


def classify_region(lat: float, lng: float, tags: dict, fallback: str) -> str:
    state = (tags.get("addr:state") or tags.get("state") or "").lower()
    district = (tags.get("addr:district") or tags.get("county") or "").lower()
    city = (tags.get("addr:city") or tags.get("addr:town") or tags.get("city") or "").lower()

    if "sikkim" in state or any(k in district for k in ("gangtok", "namchi", "gyalshing", "mangan", "pakyong", "soreng")):
        return "Sikkim"
    if "kalimpong" in district or any(k in city for k in ("kalimpong", "lava", "lolegaon", "rishop", "pedong", "sillery")):
        return "Kalimpong"
    if any(k in city for k in ("siliguri", "matigara", "bagdogra", "shivmandir")):
        return "Siliguri"
    if any(k in district for k in ("jalpaiguri", "alipurduar")) or any(k in city for k in ("dooars", "lataguri", "malbazar", "jaldapara", "buxa")):
        return "Dooars"
    if any(k in district for k in ("darjeeling",)) or any(k in city for k in ("darjeeling", "kurseong", "mirik", "tukvar", "sonada")):
        return "Darjeeling"

    if lat >= 27.14:
        return "Sikkim"
    if lat < 26.80 and lng < 88.55:
        return "Siliguri"
    if lng >= 88.62 and lat < 27.08:
        return "Dooars"
    if lng >= 88.39 and lat >= 26.88:
        return "Kalimpong"
    return fallback


def format_address(tags: dict) -> str:
    parts = []
    for k in ("addr:housename", "addr:street", "addr:suburb", "addr:village", "addr:city", "addr:town", "addr:district", "addr:postcode"):
        val = (tags.get(k) or "").strip()
        if val and val not in parts:
            parts.append(val)
    return ", ".join(parts)


def main():
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    features = []
    seen_osm = set()
    seen_name_loc = set()

    def add_item(osm_key, name_en, name_ne, kind, region, lat, lng, address=None, phone=None, website=None, rooms=None, desc=None, operator=None, osm_url=None):
        if not name_en:
            return
        lat = round(float(lat), 5)
        lng = round(float(lng), 5)
        if osm_key and osm_key in seen_osm:
            return
        # Deduplicate same normalized name within ~150m
        nkey = (name_en.lower().strip(), round(lat, 3), round(lng, 3))
        if nkey in seen_name_loc:
            return
        if osm_key:
            seen_osm.add(osm_key)
        seen_name_loc.add(nkey)

        props = {
            "id": osm_key or f"osm-{len(features)+1}",
            "name_en": name_en.strip(),
            "name_ne": name_ne.strip() if name_ne else None,
            "kind": kind,
            "region": region,
            "address": address or None,
            "phone": phone or None,
            "website": website or None,
            "rooms": rooms or None,
            "description": desc[:320] if desc else None,
            "operator": operator or None,
            "verification_status": "osm_community",
            "osm_url": osm_url or None,
        }
        props = {k: v for k, v in props.items() if v is not None}
        features.append({
            "type": "Feature",
            "properties": props,
            "geometry": {"type": "Point", "coordinates": [lng, lat]},
        })

    # 1. Tiled fast Overpass tag queries
    for label, bbox in TILES:
        els = overpass_query(bbox, label)
        for el in els:
            tags = el.get("tags") or {}
            name_en = (tags.get("name:en") or tags.get("name") or "").strip()
            if not name_en:
                continue
            if el.get("type") == "node":
                lat, lng = el.get("lat"), el.get("lon")
            else:
                c = el.get("center") or {}
                lat, lng = c.get("lat"), c.get("lon")
            if lat is None or lng is None:
                continue

            t_val = (tags.get("tourism") or "").lower()
            gh_val = (tags.get("guest_house") or "").lower()
            n_lc = name_en.lower()
            if t_val == "homestay" or gh_val == "homestay" or "homestay" in n_lc or "home stay" in n_lc:
                kind = "homestay"
            elif t_val == "chalet":
                kind = "chalet"
            else:
                kind = "guest_house"

            website = (tags.get("website") or tags.get("contact:website") or "").strip()
            if website and not website.startswith(("https://", "http://")):
                website = f"https://{website}"

            add_item(
                osm_key=f"osm-{el['type']}-{el['id']}",
                name_en=name_en,
                name_ne=tags.get("name:ne"),
                kind=kind,
                region=classify_region(lat, lng, tags, label),
                lat=lat,
                lng=lng,
                address=format_address(tags),
                phone=(tags.get("phone") or tags.get("contact:phone") or "").strip(),
                website=website,
                rooms=(tags.get("rooms") or tags.get("beds") or "").strip(),
                desc=(tags.get("description") or "").strip(),
                operator=(tags.get("operator") or "").strip(),
                osm_url=f"https://www.openstreetmap.org/{el['type']}/{el['id']}",
            )
        time.sleep(0.5)

    # 2. Supplemental Photon search for named homestays
    for label, bbox in TILES:
        hits = photon_homestays(label, bbox)
        for h in hits:
            p = h.get("properties") or {}
            geom = h.get("geometry") or {}
            coords = geom.get("coordinates") or []
            if len(coords) < 2:
                continue
            lng, lat = coords[0], coords[1]
            name_en = (p.get("name") or "").strip()
            if not name_en:
                continue
            n_lc = name_en.lower()
            if "homestay" not in n_lc and "home stay" not in n_lc:
                continue
            osm_t = {"N": "node", "W": "way", "R": "relation"}.get(p.get("osm_type"), "")
            osm_id = p.get("osm_id")
            osm_key = f"osm-{osm_t}-{osm_id}" if osm_t and osm_id else None
            osm_url = f"https://www.openstreetmap.org/{osm_t}/{osm_id}" if osm_t and osm_id else None
            addr_parts = [p.get(k) for k in ("street", "locality", "district", "city", "state", "postcode") if p.get(k)]
            add_item(
                osm_key=osm_key,
                name_en=name_en,
                name_ne=None,
                kind="homestay",
                region=classify_region(lat, lng, p, label),
                lat=lat,
                lng=lng,
                address=", ".join(addr_parts),
                osm_url=osm_url,
            )
        time.sleep(0.4)

    # Sort homestays first, then alphabetically
    features.sort(key=lambda f: (0 if f["properties"].get("kind") == "homestay" else 1, f["properties"]["name_en"].lower()))

    counts_region = Counter(f["properties"]["region"] for f in features)
    counts_kind = Counter(f["properties"]["kind"] for f in features)

    fc = {
        "type": "FeatureCollection",
        "metadata": {
            "title": "PAHMA Regional Homestays & Guest Houses",
            "source": "OpenStreetMap (Overpass API + Photon)",
            "licence": "ODbL 1.0",
            "attribution": "© OpenStreetMap contributors",
            "collection_date": today,
            "bbox": [87.95, 26.50, 89.45, 28.13],
            "verification_note": "Community-mapped on OpenStreetMap; owner field verification pending per listing.",
            "total": len(features),
            "by_region": dict(counts_region),
            "by_kind": dict(counts_kind),
        },
        "features": features,
    }

    PROCESSED_OUT.parent.mkdir(parents=True, exist_ok=True)
    WEB_OUT.parent.mkdir(parents=True, exist_ok=True)
    PROCESSED_OUT.write_text(json.dumps(fc, ensure_ascii=False, indent=2), encoding="utf-8")
    WEB_OUT.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"\nSaved {len(features)} genuine homestays/guest houses.")
    print("By kind:", dict(counts_kind))
    print("By region:", dict(counts_region))
    print(f"Web bundle size: {WEB_OUT.stat().st_size / 1024:.1f} KB")
    print("Sample entries:")
    for f in features[:10]:
        p = f["properties"]
        c = f["geometry"]["coordinates"]
        print(f"  - [{p['region']}] {p['name_en']} ({p['kind']}) @ {c[1]}, {c[0]}")


if __name__ == "__main__":
    main()
