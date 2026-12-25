import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { GripVertical } from 'lucide-react';
import type { SatelliteLayerDef } from '../lib/satellite';

interface Props {
  primaryMapRef: React.MutableRefObject<maplibregl.Map | null>;
  leftLabel: string;
  compareLayer: SatelliteLayerDef;
  opacity: number;
}

export const SplitCompareOverlay: React.FC<Props> = ({ primaryMapRef, leftLabel, compareLayer, opacity }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const cmpMapRef = useRef<maplibregl.Map | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const draggingRef = useRef(false);

  // Build raster style for the right-hand comparison layer
  const buildStyle = (layer: SatelliteLayerDef): maplibregl.StyleSpecification => ({
    version: 8,
    sources: {
      cmp: {
        type: 'raster',
        tiles: [layer.tileUrl],
        tileSize: layer.tileSize || 256,
        attribution: layer.attribution,
        maxzoom: layer.maxZoom,
      },
    },
    layers: [
      {
        id: 'cmp-layer',
        type: 'raster',
        source: 'cmp',
        paint: { 'raster-opacity': opacity },
      },
    ],
  });

  useEffect(() => {
    const primary = primaryMapRef.current;
    if (!containerRef.current || !primary) return;

    const cmp = new maplibregl.Map({
      container: containerRef.current,
      style: buildStyle(compareLayer),
      center: primary.getCenter(),
      zoom: primary.getZoom(),
      bearing: primary.getBearing(),
      pitch: primary.getPitch(),
      interactive: false,
      attributionControl: false,
    });
    cmpMapRef.current = cmp;

    const sync = () => {
      if (!primaryMapRef.current || !cmpMapRef.current) return;
      cmpMapRef.current.jumpTo({
        center: primaryMapRef.current.getCenter(),
        zoom: primaryMapRef.current.getZoom(),
        bearing: primaryMapRef.current.getBearing(),
        pitch: primaryMapRef.current.getPitch(),
      });
    };
    primary.on('move', sync);

    return () => {
      primary.off('move', sync);
      cmp.remove();
      cmpMapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compareLayer.id, compareLayer.tileUrl]);

  useEffect(() => {
    const cmp = cmpMapRef.current;
    if (!cmp || !cmp.isStyleLoaded() || !cmp.getLayer('cmp-layer')) return;
    cmp.setPaintProperty('cmp-layer', 'raster-opacity', opacity);
  }, [opacity]);

  useEffect(() => {
    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!draggingRef.current) return;
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const pct = Math.max(8, Math.min(92, (clientX / window.innerWidth) * 100));
      setSplitPct(pct);
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchend', onUp);
    };
  }, []);

  return (
    <>
      <div
        ref={containerRef}
        className="absolute inset-0 z-[5] pointer-events-none"
        style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
      />

      {/* Draggable Swipe Divider */}
      <div
        className="absolute top-0 bottom-0 z-[15] w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.5)] cursor-ew-resize select-none"
        style={{ left: `${splitPct}%` }}
        onMouseDown={() => (draggingRef.current = true)}
        onTouchStart={() => (draggingRef.current = true)}
      >
        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-10 rounded-full bg-forest-800 border-2 border-white shadow-xl flex items-center justify-center text-white">
          <GripVertical className="w-4 h-4" />
        </div>
        <div className="absolute top-16 right-3 whitespace-nowrap px-2.5 py-1 rounded-full bg-forest-950/85 text-white text-[10px] font-semibold backdrop-blur-sm shadow">
          {leftLabel}
        </div>
        <div className="absolute top-16 left-3 whitespace-nowrap px-2.5 py-1 rounded-full bg-terracotta-600/90 text-white text-[10px] font-semibold backdrop-blur-sm shadow">
          {compareLayer.shortName}
          {(() => {
            const d = compareLayer.acquisitionDate || '';
            const iso = d.match(/^\d{4}-\d{2}-\d{2}/);
            if (iso) return ` · ${iso[0]}`;
            if (/^\d{4}\s+annual/i.test(d)) return '';
            if (d.toLowerCase().includes('latest')) return ' · NRT';
            return '';
          })()}
        </div>
      </div>
    </>
  );
};
