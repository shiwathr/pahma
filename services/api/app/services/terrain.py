import io
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
import numpy as np
from PIL import Image

from app.core.config import settings

# Simple in-memory tile cache to keep repeated terrain queries instant
_TILE_CACHE: Dict[Tuple[int, int, int], np.ndarray] = {}
_MAX_CACHE_TILES = 48


def _latlng_to_tile_xy(lat: float, lng: float, z: int) -> Tuple[int, int, float, float]:
    n = 2 ** z
    lat_rad = math.radians(max(-85.0511, min(85.0511, lat)))
    xf = (lng + 180.0) / 360.0 * n
    yf = (1.0 - math.log(math.tan(lat_rad) + 1.0 / math.cos(lat_rad)) / math.pi) / 2.0 * n
    tx = int(xf)
    ty = int(yf)
    px = (xf - tx) * 256.0
    py = (yf - ty) * 256.0
    return tx, ty, px, py


def _tile_xy_to_latlng(tx: int, ty: int, px: float, py: float, z: int) -> Tuple[float, float]:
    n = 2 ** z
    lng = (tx + px / 256.0) / n * 360.0 - 180.0
    lat_rad = math.atan(math.sinh(math.pi * (1.0 - 2.0 * (ty + py / 256.0) / n)))
    lat = math.degrees(lat_rad)
    return lat, lng


def _fetch_terrarium_tile(z: int, x: int, y: int) -> np.ndarray:
    key = (z, x, y)
    if key in _TILE_CACHE:
        return _TILE_CACHE[key]

    settings.ELEVATION_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file: Path = settings.ELEVATION_CACHE_DIR / f"terrarium_{z}_{x}_{y}.png"

    if cache_file.exists():
        img = Image.open(cache_file).convert("RGB")
    else:
        url = f"{settings.TERRARIUM_DEM_URL}/{z}/{x}/{y}.png"
        with httpx.Client(timeout=12.0, headers={"User-Agent": settings.USER_AGENT}) as client:
            resp = client.get(url)
            resp.raise_for_status()
            cache_file.write_bytes(resp.content)
            img = Image.open(io.BytesIO(resp.content)).convert("RGB")

    arr = np.asarray(img, dtype=np.float32)
    # Terrarium decoding: (R * 256 + G + B / 256) - 32768
    elev = (arr[:, :, 0] * 256.0 + arr[:, :, 1] + arr[:, :, 2] / 256.0) - 32768.0
    if len(_TILE_CACHE) >= _MAX_CACHE_TILES:
        oldest = next(iter(_TILE_CACHE))
        _TILE_CACHE.pop(oldest, None)
    _TILE_CACHE[key] = elev
    return elev


def sample_elevation(lat: float, lng: float, z: int = 12) -> float:
    tx, ty, px, py = _latlng_to_tile_xy(lat, lng, z)
    tile = _fetch_terrarium_tile(z, tx, ty)
    x0 = max(0, min(255, int(math.floor(px))))
    y0 = max(0, min(255, int(math.floor(py))))
    x1 = min(255, x0 + 1)
    y1 = min(255, y0 + 1)
    dx = px - x0
    dy = py - y0
    v = (
        tile[y0, x0] * (1 - dx) * (1 - dy)
        + tile[y0, x1] * dx * (1 - dy)
        + tile[y1, x0] * (1 - dx) * dy
        + tile[y1, x1] * dx * dy
    )
    return float(v)


def _aspect_label(deg: float) -> str:
    dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    return dirs[int((deg + 22.5) // 45) % 8]


def analyze_point(lat: float, lng: float, z: int = 12) -> Dict[str, Any]:
    """Returns real elevation, slope (degrees & %), and aspect from AWS Terrarium DEM."""
    delta = 0.0005  # ~50m step
    e_c = sample_elevation(lat, lng, z)
    e_n = sample_elevation(lat + delta, lng, z)
    e_s = sample_elevation(lat - delta, lng, z)
    e_e = sample_elevation(lat, lng + delta, z)
    e_w = sample_elevation(lat, lng - delta, z)

    dy_m = 2 * delta * 111320.0
    dx_m = 2 * delta * 111320.0 * math.cos(math.radians(lat))
    dz_dx = (e_e - e_w) / dx_m
    dz_dy = (e_n - e_s) / dy_m
    slope_rad = math.atan(math.sqrt(dz_dx ** 2 + dz_dy ** 2))
    slope_deg = math.degrees(slope_rad)
    slope_pct = math.sqrt(dz_dx ** 2 + dz_dy ** 2) * 100.0

    # Downslope aspect clockwise from North
    aspect_rad = math.atan2(-dz_dx, -dz_dy)
    aspect_deg = (math.degrees(aspect_rad) + 360.0) % 360.0

    return {
        "lat": round(lat, 6),
        "lng": round(lng, 6),
        "elevation_m": round(e_c, 1),
        "slope_deg": round(slope_deg, 1),
        "slope_pct": round(slope_pct, 1),
        "aspect_deg": round(aspect_deg, 1),
        "aspect_cardinal": _aspect_label(aspect_deg),
        "dem_zoom": z,
        "source": "AWS Open Data Terrarium DEM (Mapzen / SRTM / GMTED / Copernicus-derived)",
        "attribution": "Elevation tiles via AWS Open Data Terrarium (public domain / open sources)",
    }


def _build_grid_for_bbox(
    min_lng: float, min_lat: float, max_lng: float, max_lat: float, rows: int = 36, cols: int = 36, z: int = 12
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    lats = np.linspace(max_lat, min_lat, rows)
    lngs = np.linspace(min_lng, max_lng, cols)
    grid = np.zeros((rows, cols), dtype=np.float32)
    for r, lat in enumerate(lats):
        for c, lng in enumerate(lngs):
            grid[r, c] = sample_elevation(float(lat), float(lng), z)
    return grid, lats, lngs


def generate_contours_geojson(
    min_lng: float,
    min_lat: float,
    max_lng: float,
    max_lat: float,
    interval_m: float = 100.0,
    z: int = 12,
    grid_size: int = 34,
) -> Dict[str, Any]:
    """Generates genuine GeoJSON contour LineStrings from DEM grid via marching squares."""
    grid, lats, lngs = _build_grid_for_bbox(min_lng, min_lat, max_lng, max_lat, grid_size, grid_size, z)
    emin = float(np.min(grid))
    emax = float(np.max(grid))
    start_lvl = math.ceil(emin / interval_m) * interval_m
    levels = []
    lvl = start_lvl
    while lvl <= emax and len(levels) < 30:
        levels.append(lvl)
        lvl += interval_m

    features: List[Dict[str, Any]] = []
    rows, cols = grid.shape

    def interp(v1, v2, p1, p2, level):
        if abs(v2 - v1) < 1e-6:
            return (p1 + p2) * 0.5
        t = (level - v1) / (v2 - v1)
        return p1 + t * (p2 - p1)

    for level in levels:
        segments: List[List[List[float]]] = []
        for r in range(rows - 1):
            for c in range(cols - 1):
                tl = float(grid[r, c])
                tr = float(grid[r, c + 1])
                br = float(grid[r + 1, c + 1])
                bl = float(grid[r + 1, c])
                mask = (
                    (8 if tl >= level else 0)
                    | (4 if tr >= level else 0)
                    | (2 if br >= level else 0)
                    | (1 if bl >= level else 0)
                )
                if mask in (0, 15):
                    continue
                x0, x1 = float(lngs[c]), float(lngs[c + 1])
                y0, y1 = float(lats[r]), float(lats[r + 1])

                top = [interp(tl, tr, x0, x1, level), y0]
                right = [x1, interp(tr, br, y0, y1, level)]
                bottom = [interp(bl, br, x0, x1, level), y1]
                left = [x0, interp(tl, bl, y0, y1, level)]

                case_map = {
                    1: [(left, bottom)],
                    2: [(bottom, right)],
                    3: [(left, right)],
                    4: [(top, right)],
                    5: [(left, top), (bottom, right)],
                    6: [(top, bottom)],
                    7: [(left, top)],
                    8: [(left, top)],
                    9: [(top, bottom)],
                    10: [(left, bottom), (top, right)],
                    11: [(top, right)],
                    12: [(left, right)],
                    13: [(bottom, right)],
                    14: [(left, bottom)],
                }
                for p_a, p_b in case_map.get(mask, []):
                    segments.append([[round(p_a[0], 5), round(p_a[1], 5)], [round(p_b[0], 5), round(p_b[1], 5)]])
        if segments:
            is_major = (round(level) % int(interval_m * 2)) == 0
            features.append({
                "type": "Feature",
                "properties": {
                    "elevation_m": int(round(level)),
                    "is_major": is_major,
                    "label": f"{int(round(level))} m",
                },
                "geometry": {
                    "type": "MultiLineString",
                    "coordinates": segments,
                },
            })

    return {
        "type": "FeatureCollection",
        "metadata": {
            "min_elevation_m": round(emin, 1),
            "max_elevation_m": round(emax, 1),
            "interval_m": interval_m,
            "contour_levels": len(features),
            "source": "AWS Open Data Terrarium DEM (computed via marching squares)",
            "attribution": "Elevation tiles via AWS Open Data Terrarium",
        },
        "features": features,
    }


def compute_watershed_summary(
    min_lng: float, min_lat: float, max_lng: float, max_lat: float, z: int = 12, grid_size: int = 24
) -> Dict[str, Any]:
    """Computes D8 steepest-descent flow accumulation drainage channels from real DEM grid."""
    grid, lats, lngs = _build_grid_for_bbox(min_lng, min_lat, max_lng, max_lat, grid_size, grid_size, z)
    rows, cols = grid.shape
    dy_m = abs(float(lats[0] - lats[1])) * 111320.0
    dx_m = abs(float(lngs[1] - lngs[0])) * 111320.0 * math.cos(math.radians(float(np.mean(lats))))

    neighbors = [
        (-1, -1, math.hypot(dx_m, dy_m)), (-1, 0, dy_m), (-1, 1, math.hypot(dx_m, dy_m)),
        (0, -1, dx_m),                                    (0, 1, dx_m),
        (1, -1, math.hypot(dx_m, dy_m)),  (1, 0, dy_m),  (1, 1, math.hypot(dx_m, dy_m)),
    ]

    receiver: Dict[Tuple[int, int], Optional[Tuple[int, int]]] = {}
    for r in range(rows):
        for c in range(cols):
            best_drop = 0.0
            best_n = None
            curr = float(grid[r, c])
            for dr, dc, dist in neighbors:
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < cols:
                    slope = (curr - float(grid[nr, nc])) / dist
                    if slope > best_drop:
                        best_drop = slope
                        best_n = (nr, nc)
            receiver[(r, c)] = best_n

    order = sorted(
        [(float(grid[r, c]), r, c) for r in range(rows) for c in range(cols)],
        reverse=True,
    )
    accum = np.ones((rows, cols), dtype=np.int32)
    for _, r, c in order:
        nxt = receiver[(r, c)]
        if nxt is not None:
            accum[nxt[0], nxt[1]] += accum[r, c]

    # Slope stats across bbox
    gy, gx = np.gradient(grid, dy_m, dx_m)
    slope_deg = np.degrees(np.arctan(np.hypot(gx, gy)))
    threshold = max(4, int(np.percentile(accum, 88)))

    channels: List[Dict[str, Any]] = []
    for r in range(rows):
        for c in range(cols):
            if accum[r, c] >= threshold:
                nxt = receiver[(r, c)]
                if nxt is not None:
                    channels.append({
                        "type": "Feature",
                        "properties": {
                            "flow_accumulation": int(accum[r, c]),
                            "elevation_m": round(float(grid[r, c]), 1),
                            "type": "drainage_channel",
                        },
                        "geometry": {
                            "type": "LineString",
                            "coordinates": [
                                [round(float(lngs[c]), 5), round(float(lats[r]), 5)],
                                [round(float(lngs[nxt[1]]), 5), round(float(lats[nxt[0]]), 5)],
                            ],
                        },
                    })

    # Find highest ridge / peak & lowest outlet
    max_idx = np.unravel_index(np.argmax(grid), grid.shape)
    min_idx = np.unravel_index(np.argmin(grid), grid.shape)

    return {
        "type": "FeatureCollection",
        "metadata": {
            "source": "AWS Open Data Terrarium DEM (D8 Flow Accumulation)",
            "min_elevation_m": round(float(np.min(grid)), 1),
            "max_elevation_m": round(float(np.max(grid)), 1),
            "mean_elevation_m": round(float(np.mean(grid)), 1),
            "mean_slope_deg": round(float(np.mean(slope_deg)), 1),
            "max_slope_deg": round(float(np.max(slope_deg)), 1),
            "steep_area_pct": round(float(np.mean(slope_deg >= 25.0) * 100.0), 1),
            "highest_point": {
                "lat": round(float(lats[max_idx[0]]), 5),
                "lng": round(float(lngs[max_idx[1]]), 5),
                "elevation_m": round(float(grid[max_idx]), 1),
            },
            "outlet_point": {
                "lat": round(float(lats[min_idx[0]]), 5),
                "lng": round(float(lngs[min_idx[1]]), 5),
                "elevation_m": round(float(grid[min_idx]), 1),
            },
            "drainage_segments": len(channels),
        },
        "features": channels,
    }


def sample_profile(coords: List[List[float]], samples: int = 32, z: int = 12) -> Dict[str, Any]:
    """Samples elevation along a polyline [[lng, lat], ...]."""
    from app.services.geo import haversine_m

    if len(coords) < 2:
        return {"points": [], "ascent_m": 0.0, "descent_m": 0.0, "max_grade_pct": 0.0}

    step = max(1, len(coords) // samples)
    picked = coords[::step]
    if picked[-1] != coords[-1]:
        picked.append(coords[-1])

    points = []
    cum_dist = 0.0
    prev_e: Optional[float] = None
    ascent = 0.0
    descent = 0.0
    max_grade = 0.0
    steep_segments = 0
    seg_d_acc = 0.0

    for i, c in enumerate(picked):
        lng, lat = float(c[0]), float(c[1])
        if i > 0:
            seg_d = haversine_m(float(picked[i - 1][1]), float(picked[i - 1][0]), lat, lng)
            cum_dist += seg_d
        else:
            seg_d = 0.0
        elev = round(sample_elevation(lat, lng, z), 1)
        grade_pct = 0.0
        if prev_e is not None and seg_d >= 120.0:
            diff = elev - prev_e
            if diff > 0:
                ascent += diff
            else:
                descent += abs(diff)
            grade_pct = round(max(-35.0, min(35.0, (diff / seg_d) * 100.0)), 1)
            max_grade = max(max_grade, abs(grade_pct))
            if abs(grade_pct) >= 10.0:
                steep_segments += 1
            prev_e = elev
            seg_d_acc = 0.0
        elif prev_e is None:
            prev_e = elev
            seg_d_acc = 0.0
        else:
            seg_d_acc += seg_d
            if seg_d_acc >= 120.0:
                diff = elev - prev_e
                if diff > 0:
                    ascent += diff
                else:
                    descent += abs(diff)
                grade_pct = round(max(-35.0, min(35.0, (diff / seg_d_acc) * 100.0)), 1)
                max_grade = max(max_grade, abs(grade_pct))
                if abs(grade_pct) >= 10.0:
                    steep_segments += 1
                prev_e = elev
                seg_d_acc = 0.0
        points.append({
            "dist_km": round(cum_dist / 1000.0, 3),
            "elev_m": elev,
            "grade_pct": grade_pct,
            "lat": round(lat, 5),
            "lng": round(lng, 5),
        })

    return {
        "points": points,
        "min_elev_m": min(p["elev_m"] for p in points) if points else 0.0,
        "max_elev_m": max(p["elev_m"] for p in points) if points else 0.0,
        "ascent_m": round(ascent, 1),
        "descent_m": round(descent, 1),
        "max_grade_pct": round(max_grade, 1),
        "steep_segments": steep_segments,
    }
