import json
from typing import Any, Dict, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel

from app.services.geo import (
    compute_bbox,
    compute_geometry_metrics,
    geojson_to_geopackage_bytes,
    geojson_to_gpx,
    geojson_to_kml,
    parse_gpx_to_geojson,
    parse_kml_to_geojson,
    validate_geojson,
)

router = APIRouter(prefix="/gis", tags=["GIS Tools & Import/Export"])


class MeasureRequest(BaseModel):
    geometry: Dict[str, Any]


class ExportRequest(BaseModel):
    geojson: Dict[str, Any]
    format: str = "geojson"  # geojson, kml, gpx, gpkg
    layer_name: str = "pahma_gis_export"


@router.post("/measure")
def measure(payload: MeasureRequest):
    metrics = compute_geometry_metrics(payload.geometry)
    return {"metrics": metrics}


@router.post("/import")
async def import_geodata(
    file: UploadFile = File(...),
    declared_source: str = Form(default="Field upload"),
    licence: str = Form(default="User contributed / CC-BY 4.0"),
):
    filename = (file.filename or "upload.geojson").lower()
    raw_bytes = await file.read()
    if len(raw_bytes) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds 15 MB limit")

    text_content = raw_bytes.decode("utf-8", errors="replace")
    try:
        if filename.endswith(".kml"):
            fc = parse_kml_to_geojson(text_content)
            detected_format = "kml"
        elif filename.endswith(".gpx"):
            fc = parse_gpx_to_geojson(text_content)
            detected_format = "gpx"
        elif filename.endswith(".geojson") or filename.endswith(".json"):
            data = json.loads(text_content)
            ok, errors, fc = validate_geojson(data)
            if not ok:
                raise HTTPException(status_code=400, detail={"message": "Invalid GeoJSON", "errors": errors})
            detected_format = "geojson"
        else:
            raise HTTPException(
                status_code=400,
                detail="Supported import formats: .geojson, .json, .kml, .gpx (GeoPackage import supported via QGIS->GeoJSON or Studio PostGIS loader)",
            )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse {filename}: {exc}") from exc

    ok, errors, normalized = validate_geojson(fc)
    if not normalized or not normalized.get("features"):
        raise HTTPException(status_code=400, detail={"message": "No valid geographic features found", "errors": errors})

    geom_types = sorted({f["geometry"]["type"] for f in normalized["features"] if f.get("geometry")})
    bbox = compute_bbox(normalized)
    return {
        "valid": ok,
        "warnings": errors,
        "detected_format": detected_format,
        "feature_count": len(normalized["features"]),
        "geometry_types": geom_types,
        "bbox": bbox,
        "provenance": {
            "source": declared_source,
            "licence": licence,
            "verification_status": "unverified",
        },
        "geojson": normalized,
    }


@router.post("/export")
def export_geodata(payload: ExportRequest):
    ok, errors, fc = validate_geojson(payload.geojson)
    if not ok or not fc.get("features"):
        raise HTTPException(status_code=400, detail={"message": "Invalid GeoJSON for export", "errors": errors})

    fmt = payload.format.lower().strip()
    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in payload.layer_name).strip("_") or "pahma_export"

    if fmt == "geojson":
        content = json.dumps(fc, ensure_ascii=False, indent=2).encode("utf-8")
        return Response(
            content=content,
            media_type="application/geo+json",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.geojson"'},
        )
    if fmt == "kml":
        content = geojson_to_kml(fc, name=payload.layer_name).encode("utf-8")
        return Response(
            content=content,
            media_type="application/vnd.google-earth.kml+xml",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.kml"'},
        )
    if fmt == "gpx":
        content = geojson_to_gpx(fc, name=payload.layer_name).encode("utf-8")
        return Response(
            content=content,
            media_type="application/gpx+xml",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.gpx"'},
        )
    if fmt in ("gpkg", "geopackage"):
        content = geojson_to_geopackage_bytes(fc, layer_name=safe_name)
        return Response(
            content=content,
            media_type="application/geopackage+sqlite3",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.gpkg"'},
        )

    raise HTTPException(status_code=400, detail="Unsupported export format. Choose geojson, kml, gpx, or gpkg.")
