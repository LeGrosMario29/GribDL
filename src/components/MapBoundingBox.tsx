import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { BoundingBox, WeatherModel } from '../types/grib';
import { Crosshair, ZoomIn, ZoomOut, Compass, Navigation } from 'lucide-react';

interface MapBoundingBoxProps {
  bbox: BoundingBox;
  onChangeBbox: (newBbox: BoundingBox) => void;
  selectedModel: WeatherModel;
}

export const MapBoundingBox: React.FC<MapBoundingBoxProps> = ({
  bbox,
  onChangeBbox,
  selectedModel,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const rectangleLayerRef = useRef<L.Rectangle | null>(null);
  const modelBoundaryLayerRef = useRef<L.Rectangle | null>(null);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Initialize Leaflet Map with OpenSeaMap ONLY
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    // Center on initial bbox
    const centerLat = (bbox.latMin + bbox.latMax) / 2;
    const centerLon = (bbox.lonMin + bbox.lonMax) / 2;

    const map = L.map(mapContainerRef.current, {
      center: [centerLat, centerLon],
      zoom: 6,
      zoomControl: false,
      attributionControl: true,
      minZoom: 2,
      maxZoom: 18,
    });

    // 1. OpenStreetMap standard base layer
    const osmBase = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    // 2. OpenSeaMap nautical seamarks overlay (buoys, lights, beacons, fairways)
    const openSeaMapOverlay = L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: 'Map data &copy; <a href="https://www.openseamap.org">OpenSeaMap</a> contributors',
    }).addTo(map);

    // Click on map to recenter selection box
    map.on('click', (e: L.LeafletMouseEvent) => {
      const clickedLat = e.latlng.lat;
      const clickedLon = e.latlng.lng;

      // Keep current delta
      const dLat = Math.abs(bbox.latMax - bbox.latMin);
      const dLon = Math.abs(bbox.lonMax - bbox.lonMin);

      const halfDLat = dLat / 2;
      const halfDLon = dLon / 2;

      let newLatMin = Math.round((clickedLat - halfDLat) * 100) / 100;
      let newLatMax = Math.round((clickedLat + halfDLat) * 100) / 100;
      let newLonMin = Math.round((clickedLon - halfDLon) * 100) / 100;
      let newLonMax = Math.round((clickedLon + halfDLon) * 100) / 100;

      // Clamp to valid range
      if (newLatMin < -85) {
        newLatMin = -85;
        newLatMax = newLatMin + dLat;
      }
      if (newLatMax > 85) {
        newLatMax = 85;
        newLatMin = newLatMax - dLat;
      }

      onChangeBbox({
        latMin: newLatMin,
        latMax: newLatMax,
        lonMin: newLonMin,
        lonMax: newLonMax,
      });
    });

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords({
        lat: Math.round(e.latlng.lat * 1000) / 1000,
        lng: Math.round(e.latlng.lng * 1000) / 1000,
      });
    });

    map.on('mouseout', () => {
      setCursorCoords(null);
    });

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Update Selection Bounding Box Rectangle (cadre rouge d'emprise géographique)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const bounds: L.LatLngBoundsExpression = [
      [bbox.latMin, bbox.lonMin],
      [bbox.latMax, bbox.lonMax],
    ];

    if (!rectangleLayerRef.current) {
      rectangleLayerRef.current = L.rectangle(bounds, {
        color: '#dc2626', // Cadre rouge
        weight: 2.5,
        fillColor: '#ef4444',
        fillOpacity: 0.2,
        dashArray: '5, 5',
      }).addTo(map);
    } else {
      rectangleLayerRef.current.setBounds(bounds);
    }
  }, [bbox]);

  // Update Model Coverage Boundary (if local model has limits)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (modelBoundaryLayerRef.current) {
      map.removeLayer(modelBoundaryLayerRef.current);
      modelBoundaryLayerRef.current = null;
    }

    if (selectedModel.bounds) {
      const modelBounds: L.LatLngBoundsExpression = [
        [selectedModel.bounds.latMin, selectedModel.bounds.lonMin],
        [selectedModel.bounds.latMax, selectedModel.bounds.lonMax],
      ];

      modelBoundaryLayerRef.current = L.rectangle(modelBounds, {
        color: '#0891b2',
        weight: 1.5,
        fillColor: '#06b6d4',
        fillOpacity: 0.05,
        dashArray: '6, 6',
      }).addTo(map);
    }
  }, [selectedModel]);

  // Recenter map on bounding box
  const handleRecenter = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const centerLat = (bbox.latMin + bbox.latMax) / 2;
    const centerLon = (bbox.lonMin + bbox.lonMax) / 2;
    map.flyTo([centerLat, centerLon], map.getZoom(), { duration: 0.6 });
  };

  const handleFitBounds = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.fitBounds(
      [
        [bbox.latMin, bbox.lonMin],
        [bbox.latMax, bbox.lonMax],
      ],
      { padding: [50, 50], duration: 0.6 }
    );
  };

  const handleZoomIn = () => mapInstanceRef.current?.zoomIn();
  const handleZoomOut = () => mapInstanceRef.current?.zoomOut();

  return (
    <div className="relative w-full h-[450px] rounded-xl overflow-hidden border border-slate-700/60 shadow-lg bg-slate-900 group">
      {/* Map DOM Container */}
      <div ref={mapContainerRef} className="w-full h-full z-0 cursor-crosshair" />

      {/* Top Left: OpenSeaMap Identification Badge */}
      <div className="absolute top-3 left-3 z-[1000] flex items-center gap-2 px-3 py-1.5 bg-slate-950/90 backdrop-blur-md border border-slate-700/80 rounded-lg shadow-md text-xs">
        <Navigation className="w-4 h-4 text-cyan-400" />
        <span className="font-semibold text-slate-100">Carte OpenSeaMap</span>
        <span className="text-[10px] text-slate-400 font-mono">(Balisage nautique mondial)</span>
      </div>

      {/* Top Right: Map Tools (Recenter, Fit, Zoom) */}
      <div className="absolute top-3 right-3 z-[1000] flex items-center gap-1 p-1 bg-slate-950/90 backdrop-blur-md border border-slate-700/80 rounded-lg shadow-md">
        <button
          type="button"
          onClick={handleRecenter}
          title="Centrer la vue sur la zone"
          className="p-1.5 text-slate-300 hover:text-cyan-400 hover:bg-slate-800 rounded transition-colors"
        >
          <Crosshair className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleFitBounds}
          title="Ajuster le zoom à l'emprise exacte"
          className="p-1.5 text-slate-300 hover:text-cyan-400 hover:bg-slate-800 rounded transition-colors"
        >
          <Compass className="w-4 h-4" />
        </button>
        <div className="w-[1px] h-4 bg-slate-700 mx-0.5" />
        <button
          type="button"
          onClick={handleZoomIn}
          title="Zoom avant"
          className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          title="Zoom arrière"
          className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Center Hint: Interactive Click Instructions */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[1000] pointer-events-none">
        <div className="px-3 py-1 bg-slate-950/90 backdrop-blur-md border border-slate-700/70 rounded-full text-[11px] text-slate-300 shadow-md flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
          <span>Cliquez sur la carte pour centrer la zone de sélection</span>
        </div>
      </div>

      {/* Bottom Left: Live Cursor Coordinates */}
      {cursorCoords && (
        <div className="absolute bottom-3 left-3 z-[1000] px-2.5 py-1 bg-slate-950/90 backdrop-blur-md border border-slate-700/70 rounded-md text-[11px] font-mono text-cyan-300 shadow">
          {cursorCoords.lat >= 0 ? `${cursorCoords.lat.toFixed(3)}°N` : `${Math.abs(cursorCoords.lat).toFixed(3)}°S`},{' '}
          {cursorCoords.lng >= 0 ? `${cursorCoords.lng.toFixed(3)}°E` : `${Math.abs(cursorCoords.lng).toFixed(3)}°W`}
        </div>
      )}
    </div>
  );
};
