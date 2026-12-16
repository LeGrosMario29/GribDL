import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { SquidBoundingBox, SquidModel } from '../types/squid';
import { getModelEffectiveBounds, clampBboxToBounds } from '../data/squidModels';
import { AvelBrazSettings } from './SquidSettingsModal';
import { Maximize2, Layers, Plus, Minus, ShieldCheck } from 'lucide-react';

interface SquidMapProps {
  bbox: SquidBoundingBox;
  onChangeBbox: (newBbox: SquidBoundingBox) => void;
  onHoverCoords: (coords: { lat: number; lng: number } | null) => void;
  fitCount?: number;
  selectedModel: SquidModel;
  settings?: AvelBrazSettings;
}

export const SquidMap: React.FC<SquidMapProps> = ({
  bbox,
  onChangeBbox,
  onHoverCoords,
  fitCount,
  selectedModel,
  settings,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const bboxLayerRef = useRef<L.Rectangle | null>(null);
  const cornerMarkersRef = useRef<L.Marker[]>([]);
  const modelDomainLayerRef = useRef<L.Rectangle | null>(null);

  // Keep latest refs for callbacks to avoid re-binding events
  const bboxRef = useRef<SquidBoundingBox>(bbox);
  bboxRef.current = bbox;
  const onChangeBboxRef = useRef(onChangeBbox);
  onChangeBboxRef.current = onChangeBbox;
  const onHoverCoordsRef = useRef(onHoverCoords);
  onHoverCoordsRef.current = onHoverCoords;
  const selectedModelRef = useRef<SquidModel>(selectedModel);
  selectedModelRef.current = selectedModel;

  // Active interaction states
  const isDrawingBoxRef = useRef<boolean>(false);
  const drawStartLatLngRef = useRef<L.LatLng | null>(null);
  const tempDrawRectRef = useRef<L.Rectangle | null>(null);

  const isMovingBoxRef = useRef<boolean>(false);
  const boxMoveStartLatLngRef = useRef<L.LatLng | null>(null);
  const initialMoveBboxRef = useRef<SquidBoundingBox | null>(null);
  const currentLiveBboxRef = useRef<SquidBoundingBox>(bbox);

  // Shift key monitor for cursor style
  const [isShiftPressed, setIsShiftPressed] = useState<boolean>(false);

  // Base map style locked to dark-free (Sombre Marin)
  const [mapStyle] = useState<'dark-free' | 'osm' | 'esri-sat'>('dark-free');
  const baseTileLayerRef = useRef<L.TileLayer | null>(null);

  // Track shift key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setIsShiftPressed(true);
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setIsShiftPressed(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Helper to attach base tile layer according to active mapStyle
  const setTileLayerForStyle = (style: 'dark-free' | 'osm' | 'esri-sat', map: L.Map) => {
    if (baseTileLayerRef.current) {
      map.removeLayer(baseTileLayerRef.current);
    }

    if (style === 'dark-free') {
      // 100% Keyless Free Dark Canvas (Esri World Dark Gray + OpenStreetMap fallback)
      baseTileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 16,
          attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
        }
      ).addTo(map);
    } else if (style === 'esri-sat') {
      // Esri Satellite Imageries
      baseTileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 18,
          attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
        }
      ).addTo(map);
    } else {
      // Crisp Standard OpenStreetMap
      baseTileLayerRef.current = L.tileLayer(
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }
      ).addTo(map);
    }
  };

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const centerLat = (bbox.latMin + bbox.latMax) / 2;
    const centerLon = (bbox.lonMin + bbox.lonMax) / 2;

    const map = L.map(mapContainerRef.current, {
      center: [centerLat, centerLon],
      zoom: 6,
      zoomControl: false,
      attributionControl: true,
      minZoom: 3,
      maxZoom: 18,
    });

    // 1. Initial tile layer
    setTileLayerForStyle(mapStyle, map);

    // 2. OpenSeaMap Seamarks layer (marine buoys, beacons, fairways)
    L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: 'Map data &copy; <a href="http://www.openseamap.org">OpenSeaMap</a> contributors',
    }).addTo(map);

    // Map dragging enabled by default for smooth navigation
    map.dragging.enable();
    map.boxZoom.disable();

    // Prevent default context menu on right click to allow right-click drag box selection
    const container = mapContainerRef.current;
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    container.addEventListener('contextmenu', handleContextMenu);

    // MOUSE DOWN on map
    map.on('mousedown', (e: L.LeafletMouseEvent) => {
      const isShift = e.originalEvent.shiftKey;
      const isRightClick = e.originalEvent.button === 2;

      if (isShift || isRightClick) {
        map.dragging.disable();
        isDrawingBoxRef.current = true;

        const limits = getModelEffectiveBounds(selectedModelRef.current);
        const clampedLat = Math.max(limits.latMin, Math.min(limits.latMax, e.latlng.lat));
        const clampedLon = Math.max(limits.lonMin, Math.min(limits.lonMax, e.latlng.lng));
        drawStartLatLngRef.current = L.latLng(clampedLat, clampedLon);
      }
    });

    // MOUSE MOVE on map
    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      onHoverCoordsRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });

      const limits = getModelEffectiveBounds(selectedModelRef.current);

      if (isDrawingBoxRef.current && drawStartLatLngRef.current) {
        const start = drawStartLatLngRef.current;
        const clampedLat = Math.max(limits.latMin, Math.min(limits.latMax, e.latlng.lat));
        const clampedLng = Math.max(limits.lonMin, Math.min(limits.lonMax, e.latlng.lng));

        const latMin = Math.min(start.lat, clampedLat);
        const latMax = Math.max(start.lat, clampedLat);
        const lonMin = Math.min(start.lng, clampedLng);
        const lonMax = Math.max(start.lng, clampedLng);

        const bounds: L.LatLngBoundsExpression = [
          [latMin, lonMin],
          [latMax, lonMax],
        ];

        if (!tempDrawRectRef.current) {
          tempDrawRectRef.current = L.rectangle(bounds, {
            color: '#0284c7',
            weight: 2,
            dashArray: '5, 5',
            fillColor: '#0284c7',
            fillOpacity: 0.2,
            interactive: false,
          }).addTo(map);
        } else {
          tempDrawRectRef.current.setBounds(bounds);
        }
      }

      if (isMovingBoxRef.current && boxMoveStartLatLngRef.current && initialMoveBboxRef.current) {
        const dLat = e.latlng.lat - boxMoveStartLatLngRef.current.lat;
        const dLon = e.latlng.lng - boxMoveStartLatLngRef.current.lng;

        const spanLat = initialMoveBboxRef.current.latMax - initialMoveBboxRef.current.latMin;
        const spanLon = initialMoveBboxRef.current.lonMax - initialMoveBboxRef.current.lonMin;

        let newLatMin = initialMoveBboxRef.current.latMin + dLat;
        let newLatMax = initialMoveBboxRef.current.latMax + dLat;
        let newLonMin = initialMoveBboxRef.current.lonMin + dLon;
        let newLonMax = initialMoveBboxRef.current.lonMax + dLon;

        if (newLatMin < limits.latMin) {
          newLatMin = limits.latMin;
          newLatMax = limits.latMin + spanLat;
        }
        if (newLatMax > limits.latMax) {
          newLatMax = limits.latMax;
          newLatMin = limits.latMax - spanLat;
        }
        if (newLonMin < limits.lonMin) {
          newLonMin = limits.lonMin;
          newLonMax = limits.lonMin + spanLon;
        }
        if (newLonMax > limits.lonMax) {
          newLonMax = limits.lonMax;
          newLonMin = limits.lonMax - spanLon;
        }

        const clampedLiveBbox = {
          latMin: Math.round(newLatMin * 100) / 100,
          latMax: Math.round(newLatMax * 100) / 100,
          lonMin: Math.round(newLonMin * 100) / 100,
          lonMax: Math.round(newLonMax * 100) / 100,
        };

        currentLiveBboxRef.current = clampedLiveBbox;

        if (bboxLayerRef.current) {
          bboxLayerRef.current.setBounds([
            [clampedLiveBbox.latMin, clampedLiveBbox.lonMin],
            [clampedLiveBbox.latMax, clampedLiveBbox.lonMax],
          ]);
        }

        if (cornerMarkersRef.current.length === 4) {
          cornerMarkersRef.current[0].setLatLng([clampedLiveBbox.latMax, clampedLiveBbox.lonMin]);
          cornerMarkersRef.current[1].setLatLng([clampedLiveBbox.latMax, clampedLiveBbox.lonMax]);
          cornerMarkersRef.current[2].setLatLng([clampedLiveBbox.latMin, clampedLiveBbox.lonMin]);
          cornerMarkersRef.current[3].setLatLng([clampedLiveBbox.latMin, clampedLiveBbox.lonMax]);
        }
      }
    });

    map.on('mouseout', () => {
      onHoverCoordsRef.current(null);
    });

    // MOUSE UP
    map.on('mouseup', (e: L.LeafletMouseEvent) => {
      const limits = getModelEffectiveBounds(selectedModelRef.current);

      if (isDrawingBoxRef.current && drawStartLatLngRef.current) {
        const start = drawStartLatLngRef.current;
        const clampedLat = Math.max(limits.latMin, Math.min(limits.latMax, e.latlng.lat));
        const clampedLng = Math.max(limits.lonMin, Math.min(limits.lonMax, e.latlng.lng));

        isDrawingBoxRef.current = false;
        drawStartLatLngRef.current = null;
        map.dragging.enable();

        if (tempDrawRectRef.current) {
          map.removeLayer(tempDrawRectRef.current);
          tempDrawRectRef.current = null;
        }

        const dLat = Math.abs(clampedLat - start.lat);
        const dLon = Math.abs(clampedLng - start.lng);

        if (dLat > 0.05 && dLon > 0.05) {
          const rawBbox: SquidBoundingBox = {
            latMin: Math.round(Math.min(start.lat, clampedLat) * 100) / 100,
            latMax: Math.round(Math.max(start.lat, clampedLat) * 100) / 100,
            lonMin: Math.round(Math.min(start.lng, clampedLng) * 100) / 100,
            lonMax: Math.round(Math.max(start.lng, clampedLng) * 100) / 100,
          };
          const clamped = clampBboxToBounds(rawBbox, limits);
          currentLiveBboxRef.current = clamped;
          onChangeBboxRef.current(clamped);
        }
      }

      if (isMovingBoxRef.current) {
        isMovingBoxRef.current = false;
        boxMoveStartLatLngRef.current = null;
        map.dragging.enable();
        const clamped = clampBboxToBounds(currentLiveBboxRef.current, limits);
        onChangeBboxRef.current(clamped);
      }
    });

    // Create Bounding Box Rectangle
    const bounds: L.LatLngBoundsExpression = [
      [bbox.latMin, bbox.lonMin],
      [bbox.latMax, bbox.lonMax],
    ];

    const bboxLayer = L.rectangle(bounds, {
      color: '#0284c7',
      weight: 2.5,
      fillColor: '#0284c7',
      fillOpacity: 0.16,
      interactive: true,
      className: 'squid-selection-rect',
    }).addTo(map);

    bboxLayer.on('mousedown', (e: L.LeafletMouseEvent) => {
      const isShift = e.originalEvent.shiftKey;
      const isRightClick = e.originalEvent.button === 2;

      if (isShift || isRightClick) {
        map.dragging.disable();
        isDrawingBoxRef.current = true;
        const limits = getModelEffectiveBounds(selectedModelRef.current);
        const clampedLat = Math.max(limits.latMin, Math.min(limits.latMax, e.latlng.lat));
        const clampedLon = Math.max(limits.lonMin, Math.min(limits.lonMax, e.latlng.lng));
        drawStartLatLngRef.current = L.latLng(clampedLat, clampedLon);
      } else if (e.originalEvent.button === 0) {
        map.dragging.disable();
        isMovingBoxRef.current = true;
        boxMoveStartLatLngRef.current = e.latlng;
        initialMoveBboxRef.current = { ...currentLiveBboxRef.current };
      }
    });

    bboxLayerRef.current = bboxLayer;

    // Corner Markers
    const cornerIcon = L.divIcon({
      html: `<div style="width: 14px; height: 14px; background: #38bdf8; border: 2px solid #0f172a; border-radius: 50%; box-shadow: 0 1px 4px rgba(0,0,0,0.6); cursor: crosshair;"></div>`,
      className: 'squid-corner-handle',
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    });

    const corners = [
      { id: 'nw', lat: bbox.latMax, lon: bbox.lonMin },
      { id: 'ne', lat: bbox.latMax, lon: bbox.lonMax },
      { id: 'sw', lat: bbox.latMin, lon: bbox.lonMin },
      { id: 'se', lat: bbox.latMin, lon: bbox.lonMax },
    ];

    cornerMarkersRef.current = corners.map((c) => {
      const marker = L.marker([c.lat, c.lon], {
        icon: cornerIcon,
        draggable: true,
      }).addTo(map);

      marker.on('drag', (e: any) => {
        const newPos = e.target.getLatLng();
        const limits = getModelEffectiveBounds(selectedModelRef.current);

        const clampedLat = Math.max(limits.latMin, Math.min(limits.latMax, newPos.lat));
        const clampedLng = Math.max(limits.lonMin, Math.min(limits.lonMax, newPos.lng));

        const cur = currentLiveBboxRef.current;
        let newLatMin = cur.latMin;
        let newLatMax = cur.latMax;
        let newLonMin = cur.lonMin;
        let newLonMax = cur.lonMax;

        if (c.id === 'nw') {
          newLatMax = Math.round(clampedLat * 100) / 100;
          newLonMin = Math.round(clampedLng * 100) / 100;
        } else if (c.id === 'ne') {
          newLatMax = Math.round(clampedLat * 100) / 100;
          newLonMax = Math.round(clampedLng * 100) / 100;
        } else if (c.id === 'sw') {
          newLatMin = Math.round(clampedLat * 100) / 100;
          newLonMin = Math.round(clampedLng * 100) / 100;
        } else if (c.id === 'se') {
          newLatMin = Math.round(clampedLat * 100) / 100;
          newLonMax = Math.round(clampedLng * 100) / 100;
        }

        if (newLatMax > newLatMin && newLonMax > newLonMin) {
          currentLiveBboxRef.current = {
            latMin: newLatMin,
            latMax: newLatMax,
            lonMin: newLonMin,
            lonMax: newLonMax,
          };

          if (bboxLayerRef.current) {
            bboxLayerRef.current.setBounds([
              [newLatMin, newLonMin],
              [newLatMax, newLonMax],
            ]);
          }

          if (cornerMarkersRef.current.length === 4) {
            if (c.id === 'nw') {
              cornerMarkersRef.current[1].setLatLng([newLatMax, newLonMax]);
              cornerMarkersRef.current[2].setLatLng([newLatMin, newLonMin]);
            } else if (c.id === 'ne') {
              cornerMarkersRef.current[0].setLatLng([newLatMax, newLonMin]);
              cornerMarkersRef.current[3].setLatLng([newLatMin, newLonMax]);
            } else if (c.id === 'sw') {
              cornerMarkersRef.current[0].setLatLng([newLatMax, newLonMin]);
              cornerMarkersRef.current[3].setLatLng([newLatMin, newLonMax]);
            } else if (c.id === 'se') {
              cornerMarkersRef.current[1].setLatLng([newLatMax, newLonMax]);
              cornerMarkersRef.current[2].setLatLng([newLatMin, newLonMin]);
            }
          }
        }
      });

      marker.on('dragend', () => {
        const limits = getModelEffectiveBounds(selectedModelRef.current);
        const clamped = clampBboxToBounds(currentLiveBboxRef.current, limits);
        onChangeBboxRef.current(clamped);
      });

      return marker;
    });

    map.invalidateSize();
    const t1 = setTimeout(() => map.invalidateSize(), 80);
    const t2 = setTimeout(() => map.invalidateSize(), 300);

    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);

    mapInstanceRef.current = map;

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', onResize);
      container.removeEventListener('contextmenu', handleContextMenu);
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);



  // Update Model Coverage Boundary Overlay
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (selectedModel.bounds) {
      const domainBounds: L.LatLngBoundsExpression = [
        [selectedModel.bounds.latMin, selectedModel.bounds.lonMin],
        [selectedModel.bounds.latMax, selectedModel.bounds.lonMax],
      ];

      if (!modelDomainLayerRef.current) {
        modelDomainLayerRef.current = L.rectangle(domainBounds, {
          color: '#3b82f6',
          weight: 2,
          dashArray: '6, 6',
          fillColor: '#3b82f6',
          fillOpacity: 0.05,
          interactive: false,
        }).addTo(map);
      } else {
        modelDomainLayerRef.current.setBounds(domainBounds);
      }
    } else {
      if (modelDomainLayerRef.current) {
        map.removeLayer(modelDomainLayerRef.current);
        modelDomainLayerRef.current = null;
      }
    }
  }, [selectedModel]);

  // Update Bounding Box & Handles when bbox prop changes externally
  useEffect(() => {
    currentLiveBboxRef.current = bbox;

    if (bboxLayerRef.current) {
      bboxLayerRef.current.setBounds([
        [bbox.latMin, bbox.lonMin],
        [bbox.latMax, bbox.lonMax],
      ]);
    }

    if (cornerMarkersRef.current.length === 4) {
      cornerMarkersRef.current[0].setLatLng([bbox.latMax, bbox.lonMin]);
      cornerMarkersRef.current[1].setLatLng([bbox.latMax, bbox.lonMax]);
      cornerMarkersRef.current[2].setLatLng([bbox.latMin, bbox.lonMin]);
      cornerMarkersRef.current[3].setLatLng([bbox.latMin, bbox.lonMax]);
    }
  }, [bbox]);

  // Fit to bounding box
  const handleFitToBbox = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.fitBounds(
      [
        [bbox.latMin, bbox.lonMin],
        [bbox.latMax, bbox.lonMax],
      ],
      { padding: [60, 60], duration: 0.8 }
    );
  };

  useEffect(() => {
    if (fitCount && fitCount > 0) {
      handleFitToBbox();
    }
  }, [fitCount]);

  const modelBounds = selectedModel.bounds;

  return (
    <div className="relative w-full h-full flex-1 min-h-0 overflow-hidden bg-[#111622]">
      {/* Leaflet Map DOM */}
      <div
        ref={mapContainerRef}
        className={`absolute inset-0 w-full h-full z-0 ${
          isShiftPressed ? 'cursor-crosshair' : 'cursor-grab'
        }`}
      />

      {/* Model Domain Boundary Badge (Top-Left) */}
      <div className="absolute top-3 left-3 z-[1000] flex items-center gap-2">
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0d121c]/95 border border-[#2b3750] shadow-xl backdrop-blur-md text-xs text-slate-200">
          <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
          <span>Modèle : <strong className="text-white">{selectedModel.name}</strong></span>
          {modelBounds ? (
            <span className="text-[10px] font-mono text-cyan-300 bg-cyan-950/80 px-1.5 py-0.5 rounded border border-cyan-800/60">
              Couverture limitée ({modelBounds.latMin}°-{modelBounds.latMax}°N)
            </span>
          ) : (
            <span className="text-[10px] font-mono text-slate-400 bg-slate-900/80 px-1.5 py-0.5 rounded border border-slate-700">
              Couverture mondiale
            </span>
          )}
        </div>
      </div>

      {/* Floating Fit to View Button (Top-Right) */}
      <div className="absolute top-3 right-3 z-[1000]">
        <button
          type="button"
          onClick={handleFitToBbox}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111622]/90 hover:bg-[#1e2638] text-slate-200 hover:text-white border border-[#2b3750] shadow-md text-xs font-semibold backdrop-blur-md transition-all active:scale-95"
          title="Centrer la carte sur la zone sélectionnée"
        >
          <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
          <span>Centrer zone</span>
        </button>
      </div>

      {/* Floating Bottom Quick Guide */}
      <div className="absolute bottom-3 left-4 z-[900] hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#111622]/90 backdrop-blur-md border border-[#2b3750] text-[11px] text-slate-200 shadow-md">
        <span className="font-bold text-cyan-400">Navigation & Sélection :</span>
        <span className="text-slate-300">
          <strong className="text-white">Clic gauche glissé</strong> : déplacer &bull;{' '}
          <strong className="text-cyan-300">Clic droit</strong> ou <strong className="text-cyan-300">Maj + glisser</strong> : tracer dans la zone du modèle &bull;{' '}
          <strong className="text-white">Poignées</strong> : ajuster
        </span>
      </div>

      {/* Right-hand Tools (Zoom +/-) */}
      <div className="absolute right-3 bottom-6 z-[1000] flex flex-col items-center gap-1.5 p-1 bg-[#111622]/90 backdrop-blur-md border border-[#2b3750] rounded-xl shadow-lg">
        <button
          type="button"
          onClick={() => mapInstanceRef.current?.zoomIn()}
          title="Zoom avant"
          className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-[#1e2638] transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => mapInstanceRef.current?.zoomOut()}
          title="Zoom arrière"
          className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-[#1e2638] transition-colors"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
