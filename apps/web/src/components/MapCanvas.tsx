import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type {
  BasemapId,
  DrawnFeature,
  MapOverlayVisibility,
  PlaceItem,
  RouteResponse,
  TukvarPilotData,
  Waypoint,
} from '../types/pahma';
import { categoryColor } from '../lib/geo';

const OPENFREEMAP_BASE = import.meta.env.VITE_OPENFREEMAP_BASE_URL || 'https://tiles.openfreemap.org';
const OPENTOPOMAP_URL = import.meta.env.VITE_OPENTOPOMAP_URL || 'https://tile.opentopomap.org/{z}/{x}/{y}.png';
const S2_CLOUDLESS_URL =
  import.meta.env.VITE_S2_CLOUDLESS_URL ||
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg';
const TERRARIUM_URL =
  import.meta.env.VITE_TERRARIUM_URL || 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

function buildStyleForBasemap(basemap: BasemapId): string | maplibregl.StyleSpecification {
  if (basemap === 'liberty') return `${OPENFREEMAP_BASE}/styles/liberty`;
  if (basemap === 'positron') return `${OPENFREEMAP_BASE}/styles/positron`;
  if (basemap === 'topo') {
    return {
      version: 8,
      sources: {
        opentopomap: {
          type: 'raster',
          tiles: [OPENTOPOMAP_URL],
          tileSize: 256,
          attribution: 'Map data: © OpenStreetMap contributors, SRTM | Style: © OpenTopoMap (CC-BY-SA)',
          maxzoom: 17,
        },
      },
      layers: [{ id: 'opentopomap-layer', type: 'raster', source: 'opentopomap' }],
    };
  }
  return {
    version: 8,
    sources: {
      s2cloudless: {
        type: 'raster',
        tiles: [S2_CLOUDLESS_URL],
        tileSize: 256,
        attribution: 'Sentinel-2 cloudless (https://s2maps.eu) by EOX IT Services GmbH (CC-BY 4.0) | © OpenStreetMap',
        maxzoom: 14,
      },
    },
    layers: [{ id: 's2cloudless-layer', type: 'raster', source: 's2cloudless' }],
  };
}

import type { SatelliteLayerDef } from '../lib/satellite';

interface Props {
  basemap: BasemapId;
  overlays: MapOverlayVisibility;
  terrainExaggeration: number;
  satLayer?: SatelliteLayerDef | null;
  satOpacity?: number;
  placesGeojson: GeoJSON.FeatureCollection | null;
  permanentFeaturesGeojson?: GeoJSON.FeatureCollection | null;
  pilotData: TukvarPilotData | null;
  boundariesGeojson: GeoJSON.FeatureCollection | null;
  contoursGeojson: GeoJSON.FeatureCollection | null;
  watershedGeojson: GeoJSON.FeatureCollection | null;
  studioLayers: { id: number; color: string; geojson: GeoJSON.FeatureCollection }[];
  routeData: RouteResponse | null;
  activeRouteIndex: number;
  waypoints: Waypoint[];
  drawnFeatures: DrawnFeature[];
  drawMode: 'none' | 'point' | 'line' | 'polygon';
  draftCoords: number[][];
  pickMode: 'none' | 'waypoint' | 'terrain';
  flyToTarget: { lat: number; lng: number; zoom?: number; pitch?: number; ts: number } | null;
  onMapClick: (lat: number, lng: number) => void;
  onSelectPlace: (place: PlaceItem) => void;
  onSelectPermanentFeature?: (id: string) => void;
  onCoordsMove: (lat: number, lng: number, zoom: number) => void;
  onBoundsChange: (bbox: [number, number, number, number]) => void;
  mapRefOut: React.MutableRefObject<maplibregl.Map | null>;
}

const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export const MapCanvas: React.FC<Props> = ({
  basemap,
  overlays,
  terrainExaggeration,
  satLayer,
  satOpacity = 0.85,
  placesGeojson,
  permanentFeaturesGeojson,
  pilotData,
  boundariesGeojson,
  contoursGeojson,
  watershedGeojson,
  studioLayers,
  routeData,
  activeRouteIndex,
  waypoints,
  drawnFeatures,
  drawMode,
  draftCoords,
  pickMode,
  flyToTarget,
  onMapClick,
  onSelectPlace,
  onSelectPermanentFeature,
  onCoordsMove,
  onBoundsChange,
  mapRefOut,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [styleTick, setStyleTick] = useState(0);
  const waypointMarkersRef = useRef<maplibregl.Marker[]>([]);

  // Store latest callbacks in refs to avoid stale closures in MapLibre events
  const cbRef = useRef({
    onMapClick,
    onSelectPlace,
    onSelectPermanentFeature,
    onCoordsMove,
    onBoundsChange,
    drawMode,
    pickMode,
  });
  cbRef.current = {
    onMapClick,
    onSelectPlace,
    onSelectPermanentFeature,
    onCoordsMove,
    onBoundsChange,
    drawMode,
    pickMode,
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const initLat = parseFloat(params.get('lat') || '27.058');
    const initLng = parseFloat(params.get('lng') || '88.2627');
    const initZoom = parseFloat(params.get('z') || '11.5');

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildStyleForBasemap(basemap),
      center: [isNaN(initLng) ? 88.2627 : initLng, isNaN(initLat) ? 27.058 : initLat],
      zoom: isNaN(initZoom) ? 11.5 : initZoom,
      maxPitch: 75,
      preserveDrawingBuffer: true,
      attributionControl: { compact: true, customAttribution: '© OpenStreetMap contributors (ODbL) | PAHMA' },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');
    map.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }),
      'bottom-right'
    );

    const emitBounds = () => {
      const b = map.getBounds();
      cbRef.current.onBoundsChange([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
    };

    map.on('mousemove', (e) => {
      cbRef.current.onCoordsMove(e.lngLat.lat, e.lngLat.lng, map.getZoom());
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      cbRef.current.onCoordsMove(c.lat, c.lng, map.getZoom());
      emitBounds();
    });

    map.on('click', (e) => {
      if (cbRef.current.drawMode === 'none' && cbRef.current.pickMode === 'none') {
        const permLayers = ['pahma-permanent-pt', 'pahma-permanent-line', 'pahma-permanent-fill'].filter((id) =>
          map.getLayer(id)
        );
        if (permLayers.length > 0 && cbRef.current.onSelectPermanentFeature) {
          const permHits = map.queryRenderedFeatures(e.point, { layers: permLayers });
          if (permHits.length > 0) {
            const pid = permHits[0].properties?.id;
            if (pid) {
              cbRef.current.onSelectPermanentFeature(String(pid));
              return;
            }
          }
        }

        const features = map.queryRenderedFeatures(e.point, {
          layers: map.getLayer('pahma-places-circle') ? ['pahma-places-circle'] : [],
        });
        if (features.length > 0) {
          const props = features[0].properties || {};
          cbRef.current.onSelectPlace({
            id: props.id ? Number(props.id) : null,
            name_en: String(props.name_en || 'Place'),
            name_ne: props.name_ne ? String(props.name_ne) : null,
            category: String(props.category || 'landmark'),
            region: String(props.region || 'Darjeeling'),
            pilot_area: props.pilot_area ? String(props.pilot_area) : null,
            elevation_m: props.elevation_m ? Number(props.elevation_m) : null,
            lat: Number(props.lat || e.lngLat.lat),
            lng: Number(props.lng || e.lngLat.lng),
            verification_status: String(props.verification_status || 'osm_community'),
          });
          return;
        }
      }
      cbRef.current.onMapClick(e.lngLat.lat, e.lngLat.lng);
    });

    map.on('style.load', () => {
      setStyleTick((t) => t + 1);
      emitBounds();
    });

    mapRef.current = map;
    mapRefOut.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      mapRefOut.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap style cleanly
  const initialBasemapRef = useRef(basemap);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (initialBasemapRef.current === basemap) {
      initialBasemapRef.current = basemap;
      return;
    }
    initialBasemapRef.current = basemap;
    map.setStyle(buildStyleForBasemap(basemap));
  }, [basemap]);

  // Cursor feedback for drawing / picking modes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const canvas = map.getCanvas();
    if (drawMode !== 'none' || pickMode !== 'none') {
      canvas.style.cursor = 'crosshair';
    } else {
      canvas.style.cursor = '';
    }
  }, [drawMode, pickMode]);

  // Fly-to camera commands
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    map.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? map.getZoom(),
      pitch: flyToTarget.pitch ?? map.getPitch(),
      duration: 950,
    });
  }, [flyToTarget]);

  // Dedicated Satellite Intelligence raster layer & footprint sync (graceful URL updates)
  const mountedSatUrlRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const beforeId = map.getLayer('pahma-boundaries-fill') ? 'pahma-boundaries-fill' : undefined;
    if (!satLayer) {
      if (map.getLayer('pahma-sat-primary')) map.removeLayer('pahma-sat-primary');
      if (map.getSource('pahma-sat-primary')) map.removeSource('pahma-sat-primary');
      if (map.getLayer('pahma-sat-footprint-line')) map.removeLayer('pahma-sat-footprint-line');
      if (map.getSource('pahma-sat-footprint')) map.removeSource('pahma-sat-footprint');
      mountedSatUrlRef.current = null;
      return;
    }

    if (mountedSatUrlRef.current !== satLayer.tileUrl || !map.getSource('pahma-sat-primary')) {
      if (map.getLayer('pahma-sat-primary')) map.removeLayer('pahma-sat-primary');
      if (map.getSource('pahma-sat-primary')) map.removeSource('pahma-sat-primary');
      map.addSource('pahma-sat-primary', {
        type: 'raster',
        tiles: [satLayer.tileUrl],
        tileSize: satLayer.tileSize || 256,
        maxzoom: satLayer.maxZoom,
        attribution: satLayer.attribution,
      });
      map.addLayer(
        {
          id: 'pahma-sat-primary',
          type: 'raster',
          source: 'pahma-sat-primary',
          paint: { 'raster-opacity': satOpacity },
        },
        beforeId
      );
      mountedSatUrlRef.current = satLayer.tileUrl;
    } else if (map.getLayer('pahma-sat-primary')) {
      map.setPaintProperty('pahma-sat-primary', 'raster-opacity', satOpacity);
    }

    const fpData: GeoJSON.FeatureCollection = satLayer.footprint
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: satLayer.footprint }] }
      : EMPTY_FC;
    const fpSrc = map.getSource('pahma-sat-footprint') as maplibregl.GeoJSONSource | undefined;
    if (fpSrc) fpSrc.setData(fpData);
    else {
      map.addSource('pahma-sat-footprint', { type: 'geojson', data: fpData });
      map.addLayer(
        {
          id: 'pahma-sat-footprint-line',
          type: 'line',
          source: 'pahma-sat-footprint',
          paint: { 'line-color': '#F59E0B', 'line-width': 2.2, 'line-dasharray': [4, 2] },
        },
        beforeId
      );
    }
  }, [styleTick, satLayer, satOpacity]);

  // Ensure overlays, DEM terrain, hillshade, GIS, and routes are mounted on every style load or data change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const upsertSource = (id: string, data: GeoJSON.FeatureCollection) => {
      const existing = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (existing) existing.setData(data);
      else map.addSource(id, { type: 'geojson', data });
    };

    // 1. AWS Terrarium DEM source for 3D terrain & hillshade
    if (!map.getSource('pahma-dem')) {
      map.addSource('pahma-dem', {
        type: 'raster-dem',
        tiles: [TERRARIUM_URL],
        tileSize: 256,
        encoding: 'terrarium',
        maxzoom: 14,
      });
    }
    if (!map.getLayer('pahma-hillshade')) {
      map.addLayer({
        id: 'pahma-hillshade',
        type: 'hillshade',
        source: 'pahma-dem',
        layout: { visibility: overlays.hillshade ? 'visible' : 'none' },
        paint: {
          'hillshade-exaggeration': 0.5,
          'hillshade-shadow-color': '#122A22',
          'hillshade-highlight-color': '#FAF8F0',
          'hillshade-accent-color': '#3A5E50',
        },
      });
    } else {
      map.setLayoutProperty('pahma-hillshade', 'visibility', overlays.hillshade ? 'visible' : 'none');
    }

    if (overlays.terrain3d) {
      map.setTerrain({ source: 'pahma-dem', exaggeration: terrainExaggeration });
      if (map.getPitch() < 35) map.easeTo({ pitch: 52, duration: 700 });
    } else {
      map.setTerrain(null as any);
    }

    // 2. Administrative boundaries (OSM community, non-official)
    upsertSource('pahma-boundaries', boundariesGeojson || EMPTY_FC);
    if (!map.getLayer('pahma-boundaries-fill')) {
      map.addLayer({
        id: 'pahma-boundaries-fill',
        type: 'fill',
        source: 'pahma-boundaries',
        layout: { visibility: overlays.boundaries ? 'visible' : 'none' },
        paint: { 'fill-color': '#1E4D3B', 'fill-opacity': 0.06 },
      });
      map.addLayer({
        id: 'pahma-boundaries-line',
        type: 'line',
        source: 'pahma-boundaries',
        layout: { visibility: overlays.boundaries ? 'visible' : 'none' },
        paint: { 'line-color': '#B85D3B', 'line-width': 2.2, 'line-dasharray': [4, 3] },
      });
    } else {
      map.setLayoutProperty('pahma-boundaries-fill', 'visibility', overlays.boundaries ? 'visible' : 'none');
      map.setLayoutProperty('pahma-boundaries-line', 'visibility', overlays.boundaries ? 'visible' : 'none');
    }

    // 3. Tukvar Tea Estates
    upsertSource('pahma-tea', pilotData?.layers.tea_estates || EMPTY_FC);
    if (!map.getLayer('pahma-tea-fill')) {
      map.addLayer({
        id: 'pahma-tea-fill',
        type: 'fill',
        source: 'pahma-tea',
        layout: { visibility: overlays.teaEstates ? 'visible' : 'none' },
        paint: { 'fill-color': '#2C6A50', 'fill-opacity': 0.28 },
      });
      map.addLayer({
        id: 'pahma-tea-line',
        type: 'line',
        source: 'pahma-tea',
        layout: { visibility: overlays.teaEstates ? 'visible' : 'none' },
        paint: { 'line-color': '#153A2E', 'line-width': 0.7, 'line-opacity': 0.55 },
      });
    } else {
      map.setLayoutProperty('pahma-tea-fill', 'visibility', overlays.teaEstates ? 'visible' : 'none');
      map.setLayoutProperty('pahma-tea-line', 'visibility', overlays.teaEstates ? 'visible' : 'none');
    }

    // 4. Tukvar Rivers & Streams
    upsertSource('pahma-rivers', pilotData?.layers.rivers || EMPTY_FC);
    if (!map.getLayer('pahma-rivers-line')) {
      map.addLayer({
        id: 'pahma-rivers-line',
        type: 'line',
        source: 'pahma-rivers',
        layout: { visibility: overlays.rivers ? 'visible' : 'none' },
        paint: { 'line-color': '#2F7D9E', 'line-width': 2.0, 'line-opacity': 0.85 },
      });
    } else {
      map.setLayoutProperty('pahma-rivers-line', 'visibility', overlays.rivers ? 'visible' : 'none');
    }

    // 5. Tukvar Roads & Footpaths
    upsertSource('pahma-roads', pilotData?.layers.roads || EMPTY_FC);
    if (!map.getLayer('pahma-roads-line')) {
      map.addLayer({
        id: 'pahma-roads-line',
        type: 'line',
        source: 'pahma-roads',
        layout: { visibility: overlays.roads ? 'visible' : 'none' },
        paint: {
          'line-color': [
            'match',
            ['get', 'highway_class'],
            'path', '#B85D3B',
            'footway', '#B85D3B',
            'steps', '#8F4327',
            'track', '#7D7263',
            '#3A352E',
          ],
          'line-width': [
            'match',
            ['get', 'highway_class'],
            'primary', 2.8,
            'secondary', 2.3,
            'tertiary', 1.8,
            1.2,
          ],
          'line-opacity': 0.78,
        },
      });
    } else {
      map.setLayoutProperty('pahma-roads-line', 'visibility', overlays.roads ? 'visible' : 'none');
    }

    // 6. DEM Contours
    upsertSource('pahma-contours', contoursGeojson || EMPTY_FC);
    if (!map.getLayer('pahma-contours-line')) {
      map.addLayer({
        id: 'pahma-contours-line',
        type: 'line',
        source: 'pahma-contours',
        layout: { visibility: overlays.contours ? 'visible' : 'none' },
        paint: {
          'line-color': ['case', ['boolean', ['get', 'is_major'], false], '#7A3E24', '#A66341'],
          'line-width': ['case', ['boolean', ['get', 'is_major'], false], 1.5, 0.8],
          'line-opacity': 0.75,
        },
      });
    } else {
      map.setLayoutProperty('pahma-contours-line', 'visibility', overlays.contours ? 'visible' : 'none');
    }

    // 7. Watershed D8 Drainage Channels
    upsertSource('pahma-watershed', watershedGeojson || EMPTY_FC);
    if (!map.getLayer('pahma-watershed-line')) {
      map.addLayer({
        id: 'pahma-watershed-line',
        type: 'line',
        source: 'pahma-watershed',
        layout: { visibility: overlays.watershed ? 'visible' : 'none' },
        paint: { 'line-color': '#0EA5E9', 'line-width': 2.6, 'line-opacity': 0.85 },
      });
    } else {
      map.setLayoutProperty('pahma-watershed-line', 'visibility', overlays.watershed ? 'visible' : 'none');
    }

    // 8. Studio Custom Layers
    const studioFeatures: GeoJSON.Feature[] = [];
    for (const sl of studioLayers) {
      for (const f of sl.geojson.features || []) {
        studioFeatures.push({
          ...f,
          properties: { ...(f.properties || {}), _color: sl.color },
        });
      }
    }
    upsertSource('pahma-studio', { type: 'FeatureCollection', features: studioFeatures });
    if (!map.getLayer('pahma-studio-fill')) {
      map.addLayer({
        id: 'pahma-studio-fill',
        type: 'fill',
        source: 'pahma-studio',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': ['coalesce', ['get', '_color'], '#1E4D3B'], 'fill-opacity': 0.25 },
      });
      map.addLayer({
        id: 'pahma-studio-line',
        type: 'line',
        source: 'pahma-studio',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        paint: { 'line-color': ['coalesce', ['get', '_color'], '#1E4D3B'], 'line-width': 2.4 },
      });
      map.addLayer({
        id: 'pahma-studio-pt',
        type: 'circle',
        source: 'pahma-studio',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 6,
          'circle-color': ['coalesce', ['get', '_color'], '#1E4D3B'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    // 9. Routing Lines (Alternatives + Active Route)
    const routeFeats: GeoJSON.Feature[] = [];
    if (routeData?.routes) {
      routeData.routes.forEach((rt, idx) => {
        if (idx !== activeRouteIndex) {
          routeFeats.push({ ...rt.geojson, properties: { ...rt.geojson.properties, active: false } });
        }
      });
      const active = routeData.routes[activeRouteIndex];
      if (active) {
        routeFeats.push({ ...active.geojson, properties: { ...active.geojson.properties, active: true } });
      }
    }
    upsertSource('pahma-routes', { type: 'FeatureCollection', features: routeFeats });
    if (!map.getLayer('pahma-routes-alt')) {
      map.addLayer({
        id: 'pahma-routes-alt',
        type: 'line',
        source: 'pahma-routes',
        filter: ['==', ['get', 'active'], false],
        paint: { 'line-color': '#64748B', 'line-width': 4, 'line-opacity': 0.7, 'line-dasharray': [2, 2] },
      });
      map.addLayer({
        id: 'pahma-routes-active-casing',
        type: 'line',
        source: 'pahma-routes',
        filter: ['==', ['get', 'active'], true],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 8, 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: 'pahma-routes-active',
        type: 'line',
        source: 'pahma-routes',
        filter: ['==', ['get', 'active'], true],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#1E4D3B', 'line-width': 5, 'line-opacity': 0.98 },
      });
    }

    // 10. GIS Drawn Features + Live Sketch
    const drawnFc: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: drawnFeatures.map((df) => ({
        type: 'Feature',
        properties: { id: df.id, name: df.name, category: df.category },
        geometry: df.geometry,
      })),
    };
    upsertSource('pahma-drawn', drawnFc);
    if (!map.getLayer('pahma-drawn-fill')) {
      map.addLayer({
        id: 'pahma-drawn-fill',
        type: 'fill',
        source: 'pahma-drawn',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#B85D3B', 'fill-opacity': 0.25 },
      });
      map.addLayer({
        id: 'pahma-drawn-line',
        type: 'line',
        source: 'pahma-drawn',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        paint: { 'line-color': '#B85D3B', 'line-width': 3 },
      });
      map.addLayer({
        id: 'pahma-drawn-pt',
        type: 'circle',
        source: 'pahma-drawn',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 7, 'circle-color': '#B85D3B', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#ffffff' },
      });
    }

    // Live drawing sketch
    const draftFeats: GeoJSON.Feature[] = [];
    if (draftCoords.length > 0) {
      draftCoords.forEach((c) => {
        draftFeats.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } });
      });
      if (draftCoords.length >= 2) {
        draftFeats.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: draftCoords } });
      }
      if (drawMode === 'polygon' && draftCoords.length >= 3) {
        draftFeats.push({
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [[...draftCoords, draftCoords[0]]] },
        });
      }
    }
    upsertSource('pahma-draft', { type: 'FeatureCollection', features: draftFeats });
    if (!map.getLayer('pahma-draft-fill')) {
      map.addLayer({
        id: 'pahma-draft-fill',
        type: 'fill',
        source: 'pahma-draft',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#D97706', 'fill-opacity': 0.2 },
      });
      map.addLayer({
        id: 'pahma-draft-line',
        type: 'line',
        source: 'pahma-draft',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': '#D97706', 'line-width': 2.5, 'line-dasharray': [2, 2] },
      });
      map.addLayer({
        id: 'pahma-draft-pt',
        type: 'circle',
        source: 'pahma-draft',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 5, 'circle-color': '#F59E0B', 'circle-stroke-width': 2, 'circle-stroke-color': '#FFFFFF' },
      });
    }

    // 11. PAHMA Places & POIs (on top for crisp readability & clickability)
    const enrichedPlaces: GeoJSON.FeatureCollection = placesGeojson
      ? {
          type: 'FeatureCollection',
          features: placesGeojson.features.map((f) => {
            const p = f.properties || {};
            const geom =
              f.geometry.type === 'Point'
                ? f.geometry
                : { type: 'Point' as const, coordinates: [Number(p.lng || 88.26), Number(p.lat || 27.05)] };
            return {
              ...f,
              geometry: geom,
              properties: { ...p, _color: categoryColor(String(p.category || 'landmark')) },
            };
          }),
        }
      : EMPTY_FC;
    upsertSource('pahma-places', enrichedPlaces);
    if (!map.getLayer('pahma-places-circle')) {
      map.addLayer({
        id: 'pahma-places-circle',
        type: 'circle',
        source: 'pahma-places',
        layout: { visibility: overlays.places ? 'visible' : 'none' },
        paint: {
          'circle-radius': ['match', ['get', 'category'], 'town', 7, 'tea_estate', 6.5, 'hospital', 6, 'school', 5.5, 5],
          'circle-color': ['coalesce', ['get', '_color'], '#1E4D3B'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FAF9F5',
        },
      });
      map.addLayer({
        id: 'pahma-places-label',
        type: 'symbol',
        source: 'pahma-places',
        minzoom: 10.5,
        layout: {
          visibility: overlays.places ? 'visible' : 'none',
          'text-font': ['Noto Sans Regular'],
          'text-field': ['coalesce', ['get', 'name_en'], ''],
          'text-size': 11,
          'text-offset': [0, 1.15],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: {
          'text-color': '#153A2E',
          'text-halo-color': '#FAF9F5',
          'text-halo-width': 1.5,
        },
      });
    } else {
      map.setLayoutProperty('pahma-places-circle', 'visibility', overlays.places ? 'visible' : 'none');
      map.setLayoutProperty('pahma-places-label', 'visibility', overlays.places ? 'visible' : 'none');
    }

    // 12. Permanent Owner-Published Map Features (Pins, Lines, Polygons from Firestore pahma-db)
    const permFc = permanentFeaturesGeojson || EMPTY_FC;
    upsertSource('pahma-permanent', permFc);

    const permLabelFeats: GeoJSON.Feature[] = (permFc.features || []).map((f) => {
      let coords: [number, number] = [88.2627, 27.058];
      const g = f.geometry;
      if (g.type === 'Point') {
        coords = [g.coordinates[0], g.coordinates[1]];
      } else if (g.type === 'LineString' && g.coordinates.length > 0) {
        const mid = g.coordinates[Math.floor(g.coordinates.length / 2)];
        coords = [mid[0], mid[1]];
      } else if (g.type === 'Polygon' && g.coordinates[0]?.length > 0) {
        const ring = g.coordinates[0];
        const pts = ring.length > 1 ? ring.slice(0, -1) : ring;
        coords = [
          pts.reduce((s, c) => s + c[0], 0) / pts.length,
          pts.reduce((s, c) => s + c[1], 0) / pts.length,
        ];
      }
      const p = f.properties || {};
      const label = p.name_ne ? `${p.name_en}\n${p.name_ne}` : String(p.name_en || p.name || '');
      return {
        type: 'Feature',
        properties: { id: p.id, label, color: p.color || '#153A2E', feature_type: p.feature_type },
        geometry: { type: 'Point', coordinates: coords },
      };
    });
    upsertSource('pahma-permanent-labels', { type: 'FeatureCollection', features: permLabelFeats });

    if (!map.getLayer('pahma-permanent-fill')) {
      map.addLayer({
        id: 'pahma-permanent-fill',
        type: 'fill',
        source: 'pahma-permanent',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: {
          'fill-color': ['coalesce', ['get', 'color'], '#2C6A50'],
          'fill-opacity': 0.28,
        },
      });
      map.addLayer({
        id: 'pahma-permanent-line-casing',
        type: 'line',
        source: 'pahma-permanent',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#FFFFFF',
          'line-width': 5.6,
          'line-opacity': 0.85,
        },
      });
      map.addLayer({
        id: 'pahma-permanent-line',
        type: 'line',
        source: 'pahma-permanent',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#153A2E'],
          'line-width': 3.2,
          'line-opacity': 0.98,
        },
      });
      map.addLayer({
        id: 'pahma-permanent-pt-ring',
        type: 'circle',
        source: 'pahma-permanent',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 12.5,
          'circle-color': ['coalesce', ['get', 'color'], '#153A2E'],
          'circle-opacity': 0.22,
        },
      });
      map.addLayer({
        id: 'pahma-permanent-pt',
        type: 'circle',
        source: 'pahma-permanent',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 8,
          'circle-color': ['coalesce', ['get', 'color'], '#153A2E'],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#FFFFFF',
        },
      });
      map.addLayer({
        id: 'pahma-permanent-label',
        type: 'symbol',
        source: 'pahma-permanent-labels',
        layout: {
          'text-font': ['Noto Sans Regular'],
          'text-field': ['coalesce', ['get', 'label'], ''],
          'text-size': 11.5,
          'text-offset': [0, 1.35],
          'text-anchor': 'top',
          'text-optional': true,
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#0F2A20',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 2,
        },
      });
    }
  }, [
    styleTick,
    overlays,
    terrainExaggeration,
    placesGeojson,
    permanentFeaturesGeojson,
    pilotData,
    boundariesGeojson,
    contoursGeojson,
    watershedGeojson,
    studioLayers,
    routeData,
    activeRouteIndex,
    drawnFeatures,
    draftCoords,
    drawMode,
  ]);

  // Waypoint DOM markers
  useEffect(() => {
    const map = mapRef.current;
    waypointMarkersRef.current.forEach((m) => m.remove());
    waypointMarkersRef.current = [];
    if (!map) return;

    waypoints.forEach((wp, i) => {
      const el = document.createElement('div');
      el.className =
        'w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-lg border-2 border-white';
      el.style.backgroundColor = i === 0 ? '#153A2E' : i === waypoints.length - 1 ? '#B85D3B' : '#3B6E8C';
      el.textContent = String.fromCharCode(65 + i);
      const marker = new maplibregl.Marker({ element: el }).setLngLat([wp.lng, wp.lat]).addTo(map);
      waypointMarkersRef.current.push(marker);
    });
  }, [waypoints]);

  return <div ref={containerRef} className="w-full h-full" />;
};
