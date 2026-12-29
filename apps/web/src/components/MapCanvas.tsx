import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type { PlaceItem, RouteResponse, TukvarPilotData, Waypoint } from '../types/pahma';
import { categoryColor } from '../lib/geo';

export type SimpleBasemap = 'street' | 'topo' | 'satellite';

export interface SimpleLayerVisibility {
  places: boolean;
  homestays: boolean;
  samasty: boolean;
  teaEstates: boolean;
  roads: boolean;
  rivers: boolean;
  permanent: boolean;
}

function makeHomePinSvg(bgColor: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="64" viewBox="0 0 56 64">
    <defs>
      <filter id="s" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#0F2A20" flood-opacity="0.38"/>
      </filter>
    </defs>
    <g filter="url(#s)">
      <path d="M28 4C15.85 4 6 13.85 6 26c0 14.5 18.2 31.3 20.6 33.4a2.1 2.1 0 0 0 2.8 0C31.8 57.3 50 40.5 50 26 50 13.85 40.15 4 28 4z" fill="${bgColor}" stroke="#FFFFFF" stroke-width="3.2"/>
      <path d="M28 15.2L15.8 25.4h3.4V36h6.4v-6.8h4.8V36h6.4V25.4h3.4L28 15.2z" fill="#FFFFFF"/>
    </g>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const OPENFREEMAP_BASE = import.meta.env.VITE_OPENFREEMAP_BASE_URL || 'https://tiles.openfreemap.org';
const OPENTOPOMAP_URL = import.meta.env.VITE_OPENTOPOMAP_URL || 'https://tile.opentopomap.org/{z}/{x}/{y}.png';
const S2_CLOUDLESS_URL =
  import.meta.env.VITE_S2_CLOUDLESS_URL ||
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg';

const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function buildStyle(basemap: SimpleBasemap): string | maplibregl.StyleSpecification {
  if (basemap === 'street') return `${OPENFREEMAP_BASE}/styles/liberty`;
  if (basemap === 'topo') {
    return {
      version: 8,
      sources: {
        opentopomap: {
          type: 'raster',
          tiles: [OPENTOPOMAP_URL],
          tileSize: 256,
          attribution: '© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)',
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

interface Props {
  basemap: SimpleBasemap;
  layers: SimpleLayerVisibility;
  placesGeojson: GeoJSON.FeatureCollection | null;
  homestaysGeojson: GeoJSON.FeatureCollection | null;
  samastyGeojson: GeoJSON.FeatureCollection | null;
  permanentFeaturesGeojson: GeoJSON.FeatureCollection | null;
  pilotData: TukvarPilotData | null;
  routeData: RouteResponse | null;
  waypoints: Waypoint[];
  drawMode: 'none' | 'pin' | 'line' | 'polygon';
  draftCoords: number[][];
  pickMode: boolean;
  flyToTarget: { lat: number; lng: number; zoom?: number; ts: number } | null;
  onMapClick: (lat: number, lng: number) => void;
  onSelectPlace: (place: PlaceItem) => void;
  onSelectHomestay: (id: string) => void;
  onSelectSamasty: (id: string) => void;
  onSelectPermanentFeature: (id: string) => void;
  onCoordsMove: (lat: number, lng: number, zoom: number) => void;
  mapRefOut: React.MutableRefObject<maplibregl.Map | null>;
}

export const MapCanvas: React.FC<Props> = ({
  basemap,
  layers,
  placesGeojson,
  homestaysGeojson,
  samastyGeojson,
  permanentFeaturesGeojson,
  pilotData,
  routeData,
  waypoints,
  drawMode,
  draftCoords,
  pickMode,
  flyToTarget,
  onMapClick,
  onSelectPlace,
  onSelectHomestay,
  onSelectSamasty,
  onSelectPermanentFeature,
  onCoordsMove,
  mapRefOut,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [styleTick, setStyleTick] = useState(0);
  const waypointMarkersRef = useRef<maplibregl.Marker[]>([]);

  const cbRef = useRef({
    onMapClick,
    onSelectPlace,
    onSelectHomestay,
    onSelectSamasty,
    onSelectPermanentFeature,
    onCoordsMove,
    drawMode,
    pickMode,
  });
  cbRef.current = {
    onMapClick,
    onSelectPlace,
    onSelectHomestay,
    onSelectSamasty,
    onSelectPermanentFeature,
    onCoordsMove,
    drawMode,
    pickMode,
  };

  // Initialize flat 2D north-up map
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const initLat = parseFloat(params.get('lat') || '27.058');
    const initLng = parseFloat(params.get('lng') || '88.2627');
    const initZoom = parseFloat(params.get('z') || '12');

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildStyle(basemap),
      center: [isNaN(initLng) ? 88.2627 : initLng, isNaN(initLat) ? 27.058 : initLat],
      zoom: isNaN(initZoom) ? 12 : initZoom,
      minZoom: 4,
      maxZoom: 19,
      maxPitch: 0,
      pitchWithRotate: false,
      dragRotate: false,
      touchPitch: false,
      attributionControl: { compact: true, customAttribution: '© OpenStreetMap contributors (ODbL) | PAHMA' },
    });

    // Lock touch rotation off for simple 2D navigation
    map.touchZoomRotate.disableRotation();

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }),
      'bottom-right'
    );
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 100, unit: 'metric' }), 'bottom-left');

    map.on('mousemove', (e) => {
      cbRef.current.onCoordsMove(e.lngLat.lat, e.lngLat.lng, map.getZoom());
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      cbRef.current.onCoordsMove(c.lat, c.lng, map.getZoom());
    });

    map.on('click', (e) => {
      if (cbRef.current.drawMode === 'none' && !cbRef.current.pickMode) {
        const permLayers = ['pahma-permanent-pt', 'pahma-permanent-line', 'pahma-permanent-fill'].filter((id) =>
          map.getLayer(id)
        );
        if (permLayers.length > 0) {
          const permHits = map.queryRenderedFeatures(e.point, { layers: permLayers });
          const pid = permHits[0]?.properties?.id;
          if (pid) {
            cbRef.current.onSelectPermanentFeature(String(pid));
            return;
          }
        }

        if (map.getLayer('pahma-homestays-icon')) {
          const hsHits = map.queryRenderedFeatures(e.point, { layers: ['pahma-homestays-icon'] });
          const hid = hsHits[0]?.properties?.id;
          if (hid) {
            cbRef.current.onSelectHomestay(String(hid));
            return;
          }
        }

        if (map.getLayer('pahma-places-circle')) {
          const hits = map.queryRenderedFeatures(e.point, { layers: ['pahma-places-circle'] });
          if (hits.length > 0) {
            const props = hits[0].properties || {};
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

        const samLayers = ['pahma-samasty-pt', 'pahma-samasty-line', 'pahma-samasty-fill-inner'].filter((id) =>
          map.getLayer(id)
        );
        if (samLayers.length > 0) {
          const samHits = map.queryRenderedFeatures(e.point, { layers: samLayers });
          const sid = samHits[0]?.properties?.id;
          if (sid) {
            cbRef.current.onSelectSamasty(String(sid));
            return;
          }
        }
      }
      cbRef.current.onMapClick(e.lngLat.lat, e.lngLat.lng);
    });

    map.on('style.load', () => {
      setStyleTick((t) => t + 1);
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

  // Switch basemap
  const prevBasemapRef = useRef<SimpleBasemap>(basemap);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || prevBasemapRef.current === basemap) return;
    prevBasemapRef.current = basemap;
    map.setStyle(buildStyle(basemap));
  }, [basemap]);

  // Cursor feedback
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = drawMode !== 'none' || pickMode ? 'crosshair' : '';
  }, [drawMode, pickMode]);

  // Fly to target smoothly (flat 2D)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    map.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? map.getZoom(),
      duration: 750,
    });
  }, [flyToTarget]);

  // Mount & update 2D overlays
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const upsert = (id: string, data: GeoJSON.FeatureCollection) => {
      const existing = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (existing) existing.setData(data);
      else map.addSource(id, { type: 'geojson', data });
    };

    // 0. Tukvar Samasty Community Mapping (divisions, estates, roads, markers)
    const samVis = layers.samasty ? 'visible' : 'none';
    const samFc = samastyGeojson || EMPTY_FC;
    upsert('pahma-samasty', samFc);

    const samLabelFeats: GeoJSON.Feature[] = (samFc.features || [])
      .filter((f) => {
        const p = f.properties || {};
        // Keep labels clean: label named polygons, roads, and Tukvar Valley Area
        return p.group !== 'marker' || p.name_en === 'Tukvar Valley Area';
      })
      .map((f) => {
        const p = f.properties || {};
        const label = p.name_ne ? `${p.name_en}\n${p.name_ne}` : String(p.name_en || '');
        return {
          type: 'Feature',
          properties: {
            id: p.id,
            label,
            color: p.color || '#155E43',
            group: p.group,
          },
          geometry: {
            type: 'Point',
            coordinates: [Number(p.centroid_lng), Number(p.centroid_lat)],
          },
        };
      });
    upsert('pahma-samasty-labels', { type: 'FeatureCollection', features: samLabelFeats });

    if (!map.getLayer('pahma-samasty-fill-outer')) {
      map.addLayer({
        id: 'pahma-samasty-fill-outer',
        type: 'fill',
        source: 'pahma-samasty',
        filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['==', ['get', 'is_outer'], true]],
        layout: { visibility: samVis },
        paint: { 'fill-color': '#155E43', 'fill-opacity': 0.05 },
      });
      map.addLayer({
        id: 'pahma-samasty-fill-inner',
        type: 'fill',
        source: 'pahma-samasty',
        filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['!=', ['get', 'is_outer'], true]],
        layout: { visibility: samVis },
        paint: { 'fill-color': ['coalesce', ['get', 'color'], '#2C6A50'], 'fill-opacity': 0.16 },
      });
      map.addLayer({
        id: 'pahma-samasty-outline-outer',
        type: 'line',
        source: 'pahma-samasty',
        filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['==', ['get', 'is_outer'], true]],
        layout: { visibility: samVis, 'line-join': 'round' },
        paint: { 'line-color': '#155E43', 'line-width': 2.6, 'line-dasharray': [4, 2.5], 'line-opacity': 0.85 },
      });
      map.addLayer({
        id: 'pahma-samasty-outline-inner',
        type: 'line',
        source: 'pahma-samasty',
        filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['!=', ['get', 'is_outer'], true]],
        layout: { visibility: samVis, 'line-join': 'round' },
        paint: { 'line-color': ['coalesce', ['get', 'color'], '#2C6A50'], 'line-width': 2.2, 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: 'pahma-samasty-line-casing',
        type: 'line',
        source: 'pahma-samasty',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { visibility: samVis, 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 5.2, 'line-opacity': 0.82 },
      });
      map.addLayer({
        id: 'pahma-samasty-line',
        type: 'line',
        source: 'pahma-samasty',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { visibility: samVis, 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['coalesce', ['get', 'color'], '#795548'], 'line-width': 3.0, 'line-opacity': 0.95 },
      });
      map.addLayer({
        id: 'pahma-samasty-pt',
        type: 'circle',
        source: 'pahma-samasty',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: { visibility: samVis },
        paint: {
          'circle-radius': 6,
          'circle-color': ['coalesce', ['get', 'color'], '#71b300'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FFFFFF',
        },
      });
      map.addLayer({
        id: 'pahma-samasty-label',
        type: 'symbol',
        source: 'pahma-samasty-labels',
        minzoom: 11.4,
        layout: {
          visibility: samVis,
          'text-font': ['Noto Sans Regular'],
          'text-field': ['coalesce', ['get', 'label'], ''],
          'text-size': 11,
          'text-anchor': 'center',
          'text-optional': true,
        },
        paint: {
          'text-color': '#102A20',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 1.9,
        },
      });
    } else {
      [
        'pahma-samasty-fill-outer',
        'pahma-samasty-fill-inner',
        'pahma-samasty-outline-outer',
        'pahma-samasty-outline-inner',
        'pahma-samasty-line-casing',
        'pahma-samasty-line',
        'pahma-samasty-pt',
        'pahma-samasty-label',
      ].forEach((id) => map.setLayoutProperty(id, 'visibility', samVis));
    }

    // 1. Tukvar Tea Plots
    upsert('pahma-tea', pilotData?.layers.tea_estates || EMPTY_FC);
    if (!map.getLayer('pahma-tea-fill')) {
      map.addLayer({
        id: 'pahma-tea-fill',
        type: 'fill',
        source: 'pahma-tea',
        layout: { visibility: layers.teaEstates ? 'visible' : 'none' },
        paint: { 'fill-color': '#2C6A50', 'fill-opacity': 0.24 },
      });
      map.addLayer({
        id: 'pahma-tea-line',
        type: 'line',
        source: 'pahma-tea',
        layout: { visibility: layers.teaEstates ? 'visible' : 'none' },
        paint: { 'line-color': '#153A2E', 'line-width': 0.7, 'line-opacity': 0.45 },
      });
    } else {
      map.setLayoutProperty('pahma-tea-fill', 'visibility', layers.teaEstates ? 'visible' : 'none');
      map.setLayoutProperty('pahma-tea-line', 'visibility', layers.teaEstates ? 'visible' : 'none');
    }

    // 2. Rivers & Streams
    upsert('pahma-rivers', pilotData?.layers.rivers || EMPTY_FC);
    if (!map.getLayer('pahma-rivers-line')) {
      map.addLayer({
        id: 'pahma-rivers-line',
        type: 'line',
        source: 'pahma-rivers',
        layout: { visibility: layers.rivers ? 'visible' : 'none' },
        paint: { 'line-color': '#2F7D9E', 'line-width': 2.0, 'line-opacity': 0.85 },
      });
    } else {
      map.setLayoutProperty('pahma-rivers-line', 'visibility', layers.rivers ? 'visible' : 'none');
    }

    // 3. Roads & Footpaths
    upsert('pahma-roads', pilotData?.layers.roads || EMPTY_FC);
    if (!map.getLayer('pahma-roads-line')) {
      map.addLayer({
        id: 'pahma-roads-line',
        type: 'line',
        source: 'pahma-roads',
        layout: { visibility: layers.roads ? 'visible' : 'none' },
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
            'secondary', 2.2,
            'tertiary', 1.7,
            1.2,
          ],
          'line-opacity': 0.78,
        },
      });
    } else {
      map.setLayoutProperty('pahma-roads-line', 'visibility', layers.roads ? 'visible' : 'none');
    }

    // 4. Active Route Line
    const activeRoute = routeData?.routes?.[0];
    upsert('pahma-route', activeRoute ? { type: 'FeatureCollection', features: [activeRoute.geojson] } : EMPTY_FC);
    if (!map.getLayer('pahma-route-casing')) {
      map.addLayer({
        id: 'pahma-route-casing',
        type: 'line',
        source: 'pahma-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 9, 'line-opacity': 0.92 },
      });
      map.addLayer({
        id: 'pahma-route-line',
        type: 'line',
        source: 'pahma-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#155E43', 'line-width': 5.5, 'line-opacity': 0.98 },
      });
    }

    // 5. Places & POIs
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
    upsert('pahma-places', enrichedPlaces);
    if (!map.getLayer('pahma-places-circle')) {
      map.addLayer({
        id: 'pahma-places-circle',
        type: 'circle',
        source: 'pahma-places',
        layout: { visibility: layers.places ? 'visible' : 'none' },
        paint: {
          'circle-radius': ['match', ['get', 'category'], 'town', 7, 'tea_estate', 6, 'hospital', 6, 'school', 5.5, 5],
          'circle-color': ['coalesce', ['get', '_color'], '#1E4D3B'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FFFFFF',
        },
      });
      map.addLayer({
        id: 'pahma-places-label',
        type: 'symbol',
        source: 'pahma-places',
        minzoom: 10.5,
        layout: {
          visibility: layers.places ? 'visible' : 'none',
          'text-font': ['Noto Sans Regular'],
          'text-field': ['coalesce', ['get', 'name_en'], ''],
          'text-size': 11.5,
          'text-offset': [0, 1.15],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: {
          'text-color': '#153A2E',
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 1.8,
        },
      });
    } else {
      map.setLayoutProperty('pahma-places-circle', 'visibility', layers.places ? 'visible' : 'none');
      map.setLayoutProperty('pahma-places-label', 'visibility', layers.places ? 'visible' : 'none');
    }

    // 5b. Regional Homestays & Guest Houses (crisp Home logo pin icons)
    const hsVis = layers.homestays ? 'visible' : 'none';
    upsert('pahma-homestays', homestaysGeojson || EMPTY_FC);

    const mountHomestayLayers = () => {
      if (!map.getSource('pahma-homestays')) return;
      if (!map.getLayer('pahma-homestays-icon')) {
        map.addLayer({
          id: 'pahma-homestays-icon',
          type: 'symbol',
          source: 'pahma-homestays',
          layout: {
            visibility: layers.homestays ? 'visible' : 'none',
            'icon-image': [
              'match',
              ['get', 'kind'],
              'homestay',
              'pahma-home-icon',
              'pahma-guesthouse-icon',
            ],
            'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.56, 12, 0.78, 15, 0.96],
            'icon-anchor': 'bottom',
            'icon-allow-overlap': true,
            'icon-ignore-placement': false,
          },
        });
        map.addLayer({
          id: 'pahma-homestays-label',
          type: 'symbol',
          source: 'pahma-homestays',
          minzoom: 12,
          layout: {
            visibility: layers.homestays ? 'visible' : 'none',
            'text-font': ['Noto Sans Regular'],
            'text-field': ['coalesce', ['get', 'name_en'], ''],
            'text-size': 10.5,
            'text-offset': [0, 0.25],
            'text-anchor': 'top',
            'text-optional': true,
          },
          paint: {
            'text-color': '#7C2D12',
            'text-halo-color': '#FFFFFF',
            'text-halo-width': 1.8,
          },
        });
      } else {
        map.setLayoutProperty('pahma-homestays-icon', 'visibility', hsVis);
        map.setLayoutProperty('pahma-homestays-label', 'visibility', hsVis);
      }
    };

    if (map.hasImage('pahma-home-icon') && map.hasImage('pahma-guesthouse-icon')) {
      mountHomestayLayers();
    } else {
      const homeSvg = makeHomePinSvg('#B85D3B');
      const ghSvg = makeHomePinSvg('#1E5B45');
      let loaded = 0;
      const onReady = () => {
        loaded++;
        if (loaded === 2 && map.isStyleLoaded()) {
          mountHomestayLayers();
        }
      };
      if (map.hasImage('pahma-home-icon')) {
        onReady();
      } else {
        const img1 = new Image(56, 64);
        img1.onload = () => {
          if (!map.hasImage('pahma-home-icon')) map.addImage('pahma-home-icon', img1, { pixelRatio: 2 });
          onReady();
        };
        img1.src = homeSvg;
      }
      if (map.hasImage('pahma-guesthouse-icon')) {
        onReady();
      } else {
        const img2 = new Image(56, 64);
        img2.onload = () => {
          if (!map.hasImage('pahma-guesthouse-icon')) map.addImage('pahma-guesthouse-icon', img2, { pixelRatio: 2 });
          onReady();
        };
        img2.src = ghSvg;
      }
    }

    // 6. Live sketch preview while Owner draws Line / Polygon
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
    upsert('pahma-draft', { type: 'FeatureCollection', features: draftFeats });
    if (!map.getLayer('pahma-draft-fill')) {
      map.addLayer({
        id: 'pahma-draft-fill',
        type: 'fill',
        source: 'pahma-draft',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#D97706', 'fill-opacity': 0.22 },
      });
      map.addLayer({
        id: 'pahma-draft-line',
        type: 'line',
        source: 'pahma-draft',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': '#D97706', 'line-width': 2.8, 'line-dasharray': [2, 2] },
      });
      map.addLayer({
        id: 'pahma-draft-pt',
        type: 'circle',
        source: 'pahma-draft',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 5.5, 'circle-color': '#F59E0B', 'circle-stroke-width': 2, 'circle-stroke-color': '#FFFFFF' },
      });
    }

    // 7. Permanent Owner Markers (Pins, Lines, Polygons)
    const permFc = permanentFeaturesGeojson || EMPTY_FC;
    upsert('pahma-permanent', permFc);

    const permLabels: GeoJSON.Feature[] = (permFc.features || []).map((f) => {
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
        properties: { id: p.id, label },
        geometry: { type: 'Point', coordinates: coords },
      };
    });
    upsert('pahma-permanent-labels', { type: 'FeatureCollection', features: permLabels });

    const permVis = layers.permanent ? 'visible' : 'none';
    if (!map.getLayer('pahma-permanent-fill')) {
      map.addLayer({
        id: 'pahma-permanent-fill',
        type: 'fill',
        source: 'pahma-permanent',
        filter: ['==', ['geometry-type'], 'Polygon'],
        layout: { visibility: permVis },
        paint: { 'fill-color': ['coalesce', ['get', 'color'], '#2C6A50'], 'fill-opacity': 0.28 },
      });
      map.addLayer({
        id: 'pahma-permanent-line-casing',
        type: 'line',
        source: 'pahma-permanent',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        layout: { visibility: permVis, 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 5.6, 'line-opacity': 0.88 },
      });
      map.addLayer({
        id: 'pahma-permanent-line',
        type: 'line',
        source: 'pahma-permanent',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        layout: { visibility: permVis, 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['coalesce', ['get', 'color'], '#153A2E'], 'line-width': 3.2, 'line-opacity': 0.98 },
      });
      map.addLayer({
        id: 'pahma-permanent-pt-ring',
        type: 'circle',
        source: 'pahma-permanent',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: { visibility: permVis },
        paint: { 'circle-radius': 13, 'circle-color': ['coalesce', ['get', 'color'], '#153A2E'], 'circle-opacity': 0.2 },
      });
      map.addLayer({
        id: 'pahma-permanent-pt',
        type: 'circle',
        source: 'pahma-permanent',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: { visibility: permVis },
        paint: {
          'circle-radius': 8.5,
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
          visibility: permVis,
          'text-font': ['Noto Sans Regular'],
          'text-field': ['coalesce', ['get', 'label'], ''],
          'text-size': 11.5,
          'text-offset': [0, 1.4],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: { 'text-color': '#0F2A20', 'text-halo-color': '#FFFFFF', 'text-halo-width': 2 },
      });
    } else {
      [
        'pahma-permanent-fill',
        'pahma-permanent-line-casing',
        'pahma-permanent-line',
        'pahma-permanent-pt-ring',
        'pahma-permanent-pt',
        'pahma-permanent-label',
      ].forEach((id) => map.setLayoutProperty(id, 'visibility', permVis));
    }
  }, [styleTick, layers, placesGeojson, homestaysGeojson, samastyGeojson, permanentFeaturesGeojson, pilotData, routeData, draftCoords, drawMode]);

  // Waypoint markers (A / B)
  useEffect(() => {
    const map = mapRef.current;
    waypointMarkersRef.current.forEach((m) => m.remove());
    waypointMarkersRef.current = [];
    if (!map) return;

    waypoints.forEach((wp, i) => {
      const el = document.createElement('div');
      el.className =
        'w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-lg border-2 border-white';
      el.style.backgroundColor = i === 0 ? '#155E43' : '#B85D3B';
      el.textContent = String.fromCharCode(65 + i);
      waypointMarkersRef.current.push(new maplibregl.Marker({ element: el }).setLngLat([wp.lng, wp.lat]).addTo(map));
    });
  }, [waypoints]);

  return <div ref={containerRef} className="w-full h-full" />;
};
