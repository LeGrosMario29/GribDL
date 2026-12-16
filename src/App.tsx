import React, { useState } from 'react';
import { SquidTitleBar } from './components/SquidTitleBar';
import { SquidMap } from './components/SquidMap';
import { GribAcquisitionPanel } from './components/GribAcquisitionPanel';
import {
  SquidSettingsModal,
  loadStoredSettings,
  AvelBrazSettings,
} from './components/SquidSettingsModal';
import { AboutLegalModal } from './components/AboutLegalModal';
import { SQUID_MODELS, getModelEffectiveBounds, clampBboxToBounds } from './data/squidModels';
import {
  SquidBoundingBox,
  CoordinateFormat,
  SquidModel,
} from './types/squid';

export default function App() {
  // Stored Settings (APIs, Units, Coords, Theme)
  const [settings, setSettings] = useState<AvelBrazSettings>(loadStoredSettings);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isAboutOpen, setIsAboutOpen] = useState<boolean>(false);

  // Selected weather model (Default: Arome 1km)
  const [selectedModelId, setSelectedModelId] = useState<string>('arome-1km');
  const selectedModel =
    SQUID_MODELS.find((m) => m.id === selectedModelId) || SQUID_MODELS[0];

  // Navigation & Coordinate Preferences synced with settings
  const coordinateFormat = settings.coordFormat;

  const setCoordinateFormat = (fmt: CoordinateFormat) => {
    const updated = { ...settings, coordFormat: fmt };
    setSettings(updated);
  };

  // Live cursor coordinates from map
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Geographic Bounding Box for GRIB Acquisition (Default: Bretagne & Iroise)
  const [bbox, setBbox] = useState<SquidBoundingBox>({
    latMin: 47.2,
    latMax: 49.2,
    lonMin: -5.6,
    lonMax: -1.5,
  });

  // Re-fit map counter
  const [fitCount, setFitCount] = useState<number>(0);

  // When model changes, clamp current bbox into the new model's bounds
  const handleSelectModel = (model: SquidModel) => {
    setSelectedModelId(model.id);
    const limits = getModelEffectiveBounds(model);
    const clamped = clampBboxToBounds(bbox, limits);
    setBbox(clamped);
    setFitCount((c) => c + 1);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#161c28] text-slate-100 flex flex-col font-sans select-none">
      {/* 1. Header Bar with Settings & About/Legal Buttons */}
      <SquidTitleBar
        cursorCoords={cursorCoords}
        coordFormat={coordinateFormat}
        onChangeCoordFormat={setCoordinateFormat}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenAbout={() => setIsAboutOpen(true)}
      />

      {/* 2. Main Workspace: OpenStreetMap with Direct Click-and-Drag Zone Selection + Acquisition Panel */}
      <div className="relative flex-1 w-full h-full flex flex-col lg:flex-row overflow-hidden min-h-0">
        {/* OpenStreetMap viewport */}
        <main className="relative flex-1 w-full h-full min-h-[350px] overflow-hidden">
          <SquidMap
            bbox={bbox}
            onChangeBbox={setBbox}
            onHoverCoords={setCursorCoords}
            fitCount={fitCount}
            selectedModel={selectedModel}
            settings={settings}
          />
        </main>

        {/* Dedicated GRIB Acquisition & Download Panel */}
        <GribAcquisitionPanel
          bbox={bbox}
          onChangeBbox={setBbox}
          onFitToBbox={() => setFitCount((c) => c + 1)}
          onFitToMap={() => {}}
          selectedModel={selectedModel}
          onSelectModel={handleSelectModel}
          onOpenSettings={() => setIsSettingsOpen(true)}
          settings={settings}
        />
      </div>

      {/* 3. Settings Modal */}
      <SquidSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={setSettings}
      />

      {/* 4. About, Legal Notices & Maritime Security Modal */}
      <AboutLegalModal
        isOpen={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
      />
    </div>
  );
}
