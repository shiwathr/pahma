import httpx
import pytest

BBOX_DARJEELING = [88.15, 26.95, 88.45, 27.15]


def test_nasa_gibs_wmts_tiles():
    for path in [
        "VIIRS_SNPP_CorrectedReflectance_TrueColor/default/GoogleMapsCompatible_Level9/7/53/95.jpg",
        "MODIS_Terra_CorrectedReflectance_TrueColor/default/GoogleMapsCompatible_Level9/7/53/95.jpg",
        "MODIS_Terra_CorrectedReflectance_Bands721/default/GoogleMapsCompatible_Level9/7/53/95.jpg",
        "MODIS_Terra_NDVI_8Day/default/GoogleMapsCompatible_Level9/7/53/95.png",
    ]:
        r = httpx.get(f"https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{path}", timeout=15.0)
        assert r.status_code == 200, f"NASA GIBS failed for {path}"
        assert len(r.content) > 500


def test_eox_sentinel2_cloudless_archive():
    for yr in (2018, 2021, 2024):
        url = f"https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-{yr}_3857/default/g/10/431/763.jpg"
        r = httpx.get(url, timeout=15.0)
        assert r.status_code == 200, f"EOX {yr} failed"
        assert r.headers.get("content-type", "").startswith("image/")


def test_stac_sentinel2_sentinel1_landsat_and_ndvi():
    with httpx.Client(timeout=20.0) as client:
        # Sentinel-2 L2A + live NDVI tile
        s2 = client.post(
            "https://planetarycomputer.microsoft.com/api/stac/v1/search",
            json={"collections": ["sentinel-2-l2a"], "bbox": BBOX_DARJEELING, "limit": 1, "query": {"eo:cloud_cover": {"lte": 30}}},
        )
        assert s2.status_code == 200
        f2 = s2.json()["features"][0]
        assert f2["properties"].get("datetime")
        assert f2["properties"].get("eo:cloud_cover") is not None
        ndvi_tile = client.get(
            f"https://planetarycomputer.microsoft.com/api/data/v1/collections/sentinel-2-l2a/items/{f2['id']}/tiles/WebMercatorQuad/10/763/431@1x",
            params={"expression": "(B08-B04)/(B08+B04)", "asset_as_band": "true", "rescale": "-0.2,0.8", "colormap_name": "rdylgn"},
        )
        assert ndvi_tile.status_code == 200

        # Sentinel-1 RTC Radar
        s1 = client.post(
            "https://planetarycomputer.microsoft.com/api/stac/v1/search",
            json={"collections": ["sentinel-1-rtc"], "bbox": BBOX_DARJEELING, "limit": 1},
        )
        assert s1.status_code == 200
        f1 = s1.json()["features"][0]
        assert "vv" in f1["assets"]

        # Landsat Collection 2 L2
        ls = client.post(
            "https://planetarycomputer.microsoft.com/api/stac/v1/search",
            json={"collections": ["landsat-c2-l2"], "bbox": BBOX_DARJEELING, "limit": 1},
        )
        assert ls.status_code == 200
        fl = ls.json()["features"][0]
        assert fl["properties"].get("datetime")

        # Earth Search fallback STAC
        es = client.post(
            "https://earth-search.aws.element84.com/v1/search",
            json={"collections": ["sentinel-2-l2a"], "bbox": BBOX_DARJEELING, "limit": 1},
        )
        assert es.status_code == 200
        assert len(es.json()["features"]) >= 1
