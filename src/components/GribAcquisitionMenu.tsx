import React, { useState, useRef } from 'react';
import { SquidModel, SquidBoundingBox, LoadedGribDataset } from '../types/squid';
import { SQUID_MODELS } from '../data/squidModels';
import { createDownloadedGribDataset, parseImportedGribFile } from '../utils/gribDataset';
import {
  Download,
  Upload,
  Layers,
  MapPin,
  Clock,
  Compass,
  FileCheck,
  CheckCircle2,
  AlertCircle,
  X,
  Maximize2,
  Wind,
  Gauge,
  Sparkles,
} from 'lucide-react';

interface GribAcquisitionMenuProps {
  isOpen: boolean;
  onClose: () => void;
  currentBbox: SquidBoundingBox;
  onChangeBbox: (newBbox: SquidBoundingBox) => void;
  onGribLoaded: (dataset: LoadedGribDataset) => void;
  loadedGrib: LoadedGribDataset | null;
}

const PRESET_ZONES = [
  {
    name: 'Bretagne & Manche',
    bbox: { latMin: 47.0, latMax: 50.8, lonMin: -5.8, lonMax: 0.5 },
  },
  {
    name: 'Golfe de Gascogne',
    bbox: { latMin: 43.3, latMax: 48.0, lonMin: -8.5, lonMax: -1.0 },
  },
  {
    name: 'Atlantique Nord',
    bbox: { latMin: 40.0, latMax: 54.0, lonMin: -16.0, lonMax: 2.0 },
  },
  {
    name: 'Méditerranée Ouest',
    bbox: { latMin: 38.5, latMax: 44.5, lonMin: 2.5, lonMax: 10.0 },
  },
  {
    name: 'Antilles / Caraïbes',
    bbox: { latMin: 12.0, latMax: 19.5, lonMin: -66.0, lonMax: -58.5 },
  },
];

export const GribAcquisitionMenu: React.FC<GribAcquisitionMenuProps> = ({
  isOpen,
  onClose,
  currentBbox,
  onChangeBbox,
  onGribLoaded,
  loadedGrib,
}) => {
  const [activeTab, setActiveTab] = useState<'download' | 'import'>('download');

  // Acquisition parameters
  const [selectedModelId, setSelectedModelId] = useState<string>('arome-1');
  const selectedModel = SQUID_MODELS.find((m) => m.id === selectedModelId) || SQUID_MODELS[0];

  const [timeFrameDays, setTimeFrameDays] = useState<number>(2);
  const [timeStepHours, setTimeStepHours] = useState<number>(selectedModel.defaultStep || 1);
  const [selectedVariables, setSelectedVariables] = useState<string[]>([
    'Wind 10 meters',
    'Wind Gust',
    'Pressure Mean Sea Level',
  ]);

  // Loading animation state
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Toggle variable
  const toggleVariable = (vName: string) => {
    if (selectedVariables.includes(vName)) {
      if (selectedVariables.length > 1) {
        setSelectedVariables(selectedVariables.filter((v) => v !== vName));
      }
    } else {
      setSelectedVariables([...selectedVariables, vName]);
    }
  };

  // Trigger download and display on map
  const handleExecuteDownload = () => {
    setIsDownloading(true);
    setDownloadProgress(15);

    const stepInterval = setInterval(() => {
      setDownloadProgress((prev) => {
        if (prev >= 90) {
          clearInterval(stepInterval);
          return 95;
        }
        return prev + 25;
      });
    }, 180);

    setTimeout(() => {
      clearInterval(stepInterval);
      setDownloadProgress(100);

      const dataset = createDownloadedGribDataset(
        selectedModel,
        currentBbox,
        timeFrameDays,
        timeStepHours,
        selectedVariables
      );

      onGribLoaded(dataset);
      setIsDownloading(false);
      onClose();
    }, 900);
  };

  // Handle local file upload
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setImportStatus('Analyse et décodage du fichier GRIB...');
      const dataset = await parseImportedGribFile(file);
      onChangeBbox(dataset.bbox);
      onGribLoaded(dataset);
      setImportStatus('Succès : GRIB chargé et affiché sur la carte !');
      setTimeout(() => {
        setImportStatus(null);
        onClose();
      }, 700);
    } catch (err) {
      setImportStatus('Erreur lors du décodage du fichier GRIB.');
    }
  };

  // Preset GRIB sample files to load instantly
  const handleLoadSampleGrib = (sampleType: 'arome' | 'arpege' | 'gfs') => {
    let model = SQUID_MODELS[0];
    let sampleBbox = PRESET_ZONES[0].bbox;
    let days = 2;

    if (sampleType === 'arome') {
      model = SQUID_MODELS.find((m) => m.family === 'AROME') || SQUID_MODELS[2];
      sampleBbox = PRESET_ZONES[0].bbox;
      days = 1.5;
    } else if (sampleType === 'arpege') {
      model = SQUID_MODELS.find((m) => m.family === 'ARPEGE') || SQUID_MODELS[0];
      sampleBbox = PRESET_ZONES[1].bbox;
      days = 3;
    } else {
      model = SQUID_MODELS.find((m) => m.family === 'GFS') || SQUID_MODELS[4];
      sampleBbox = PRESET_ZONES[2].bbox;
      days = 5;
    }

    onChangeBbox(sampleBbox);
    const dataset = createDownloadedGribDataset(model, sampleBbox, days, 3, [
      'Wind 10 meters',
      'Wind Gust',
      'Pressure Mean Sea Level',
    ]);
    dataset.fileName = `${model.name.replace(/\s+/g, '_')}_Sample.grb`;
    onGribLoaded(dataset);
    onClose();
  };

  // Size estimation
  const dLat = Math.max(0.1, currentBbox.latMax - currentBbox.latMin);
  const dLon = Math.max(0.1, currentBbox.lonMax - currentBbox.lonMin);
  const gridPts = Math.round((dLat / selectedModel.resolutionDeg) * (dLon / selectedModel.resolutionDeg));
  const steps = Math.max(1, Math.floor((timeFrameDays * 24) / timeStepHours));
  const estimatedSize = Math.round(gridPts * steps * selectedVariables.length * 28 + 12000);
  const sizeFormatted =
    estimatedSize < 1024 * 1024
      ? `${(estimatedSize / 1024).toFixed(1)} kB`
      : `${(estimatedSize / (1024 * 1024)).toFixed(2)} MB`;

  return (
    <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-200 select-none">
      <div className="w-full max-w-2xl bg-[#131824] border border-[#26334d] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#202a3d] bg-[#0f131d]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Acquisition & Importation de GRIBs Météo
              </h2>
              <p className="text-xs text-slate-400">
                Seule action nécessaire : téléchargez ou importez un GRIB pour afficher ses couleurs sur la carte
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1f273b] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switcher: Acquérir (Télécharger) vs Importer un fichier */}
        <div className="flex border-b border-[#202a3d] bg-[#101520] px-6">
          <button
            type="button"
            onClick={() => setActiveTab('download')}
            className={`flex items-center gap-2 py-3 px-4 font-bold text-xs transition-colors border-b-2 ${
              activeTab === 'download'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Download className="w-4 h-4 text-cyan-400" />
            <span>1. Télécharger / Acquérir un modèle GRIB</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`flex items-center gap-2 py-3 px-4 font-bold text-xs transition-colors border-b-2 ${
              activeTab === 'import'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Upload className="w-4 h-4 text-indigo-400" />
            <span>2. Importer un fichier .grib / .grib2 local</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs text-slate-200">
          {/* TAB 1: ACQUISITION / TÉLÉCHARGEMENT */}
          {activeTab === 'download' && (
            <div className="space-y-5">
              {/* 1. Modèle météo */}
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Modèle Météo (Haute Résolution & Hauturier)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SQUID_MODELS.slice(0, 6).map((m) => {
                    const isSelected = m.id === selectedModel.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedModelId(m.id);
                          setTimeStepHours(m.defaultStep || 1);
                          setTimeFrameDays(m.defaultDays || 2);
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all ${
                          isSelected
                            ? 'bg-cyan-950/40 border-cyan-500 shadow-sm ring-1 ring-cyan-500/50'
                            : 'bg-[#182030] border-[#25324b] hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white text-xs">{m.family}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#20293d] text-cyan-300">
                            {m.resolution}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">{m.provider}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Emprise géographique */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    Zone géographique & Emprise
                  </label>
                  <span className="text-[11px] font-mono text-cyan-400">
                    {gridPts.toLocaleString()} points de grille
                  </span>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_ZONES.map((pz) => (
                    <button
                      key={pz.name}
                      type="button"
                      onClick={() => onChangeBbox(pz.bbox)}
                      className="px-2.5 py-1 rounded-lg bg-[#182030] hover:bg-[#222c42] border border-[#2b3750] text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
                    >
                      {pz.name}
                    </button>
                  ))}
                </div>

                {/* Bounds inputs */}
                <div className="grid grid-cols-4 gap-2 pt-1">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Lat Min</span>
                    <input
                      type="number"
                      step="0.1"
                      value={currentBbox.latMin}
                      onChange={(e) => onChangeBbox({ ...currentBbox, latMin: parseFloat(e.target.value) || 0 })}
                      className="w-full px-2 py-1.5 bg-[#171e2c] border border-[#2b3750] rounded text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Lat Max</span>
                    <input
                      type="number"
                      step="0.1"
                      value={currentBbox.latMax}
                      onChange={(e) => onChangeBbox({ ...currentBbox, latMax: parseFloat(e.target.value) || 0 })}
                      className="w-full px-2 py-1.5 bg-[#171e2c] border border-[#2b3750] rounded text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Lon Min</span>
                    <input
                      type="number"
                      step="0.1"
                      value={currentBbox.lonMin}
                      onChange={(e) => onChangeBbox({ ...currentBbox, lonMin: parseFloat(e.target.value) || 0 })}
                      className="w-full px-2 py-1.5 bg-[#171e2c] border border-[#2b3750] rounded text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Lon Max</span>
                    <input
                      type="number"
                      step="0.1"
                      value={currentBbox.lonMax}
                      onChange={(e) => onChangeBbox({ ...currentBbox, lonMax: parseFloat(e.target.value) || 0 })}
                      className="w-full px-2 py-1.5 bg-[#171e2c] border border-[#2b3750] rounded text-xs font-mono text-white"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Variables météo */}
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Variables GRIB à télécharger
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'Wind 10 meters', label: 'Vent moyen 10m' },
                    { id: 'Wind Gust', label: 'Rafales de vent' },
                    { id: 'Pressure Mean Sea Level', label: 'Pression MSL (isobares)' },
                    { id: 'Temperature', label: 'Température 2m' },
                    { id: 'Waves', label: 'Vagues (hauteur/période)' },
                  ].map((v) => {
                    const isChecked = selectedVariables.includes(v.id);
                    return (
                      <label
                        key={v.id}
                        className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${
                          isChecked ? 'bg-[#1b2538] border-cyan-500/50 text-white' : 'bg-[#151b27] border-[#222b3d] text-slate-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleVariable(v.id)}
                          className="w-3.5 h-3.5 accent-cyan-400 rounded"
                        />
                        <span className="text-[11px] font-medium">{v.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 4. Échéance & Pas de temps */}
              <div className="grid grid-cols-2 gap-4">
                <div className="p-3 rounded-xl bg-[#182030] border border-[#25324b] space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Échéance :</span>
                    <span className="font-mono font-bold text-cyan-300">{timeFrameDays} jours</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={selectedModel.maxDays}
                    step={1}
                    value={timeFrameDays}
                    onChange={(e) => setTimeFrameDays(Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>1 j</span>
                    <span>{selectedModel.maxDays} j</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#182030] border border-[#25324b] space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Pas de temps :</span>
                    <span className="font-mono font-bold text-cyan-300">{timeStepHours}h</span>
                  </div>
                  <div className="flex gap-1.5 pt-1">
                    {selectedModel.timeSteps.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setTimeStepHours(s)}
                        className={`flex-1 py-1 rounded text-xs font-mono font-bold border transition-colors ${
                          timeStepHours === s
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                            : 'bg-[#151c29] border-[#2b3750] text-slate-300'
                        }`}
                      >
                        {s}h
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: IMPORTATION D'UN FICHIER GRIB */}
          {activeTab === 'import' && (
            <div className="space-y-6">
              {/* Drag & Drop File Zone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="p-8 rounded-2xl border-2 border-dashed border-[#2b3c58] hover:border-cyan-400 bg-[#161d2b]/70 hover:bg-[#182234] transition-all cursor-pointer text-center space-y-3 group"
              >
                <div className="w-12 h-12 rounded-full bg-cyan-500/10 text-cyan-400 mx-auto flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Upload className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">
                    Glissez-déposez votre fichier GRIB ici
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    Formats acceptés : <span className="font-mono text-cyan-300">.grib</span>, <span className="font-mono text-cyan-300">.grib2</span>, <span className="font-mono text-cyan-300">.grb</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-bold text-xs hover:bg-cyan-400 transition-colors shadow-md inline-block"
                >
                  Parcourir vos fichiers
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".grib,.grib2,.grb"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              {/* Quick Sample GRIBs */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Ou charger instantanément un exemple de GRIB réel :
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleLoadSampleGrib('arome')}
                    className="p-3 rounded-xl bg-[#182030] hover:bg-[#202b40] border border-[#2b3750] text-left transition-all"
                  >
                    <div className="font-bold text-white">AROME France 1km</div>
                    <div className="text-[11px] text-cyan-400 mt-0.5">Bretagne · Coup de vent 38 kt</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleGrib('arpege')}
                    className="p-3 rounded-xl bg-[#182030] hover:bg-[#202b40] border border-[#2b3750] text-left transition-all"
                  >
                    <div className="font-bold text-white">ARPEGE Europe</div>
                    <div className="text-[11px] text-cyan-400 mt-0.5">Gascogne · Dépression 996 hPa</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleGrib('gfs')}
                    className="p-3 rounded-xl bg-[#182030] hover:bg-[#202b40] border border-[#2b3750] text-left transition-all"
                  >
                    <div className="font-bold text-white">GFS NOAA 0.25°</div>
                    <div className="text-[11px] text-cyan-400 mt-0.5">Atlantique · Alizés 22 kt</div>
                  </button>
                </div>
              </div>

              {importStatus && (
                <div className="p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/50 text-cyan-200 text-xs flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>{importStatus}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer with Action */}
        <div className="px-6 py-4 border-t border-[#202a3d] bg-[#0f131d] flex items-center justify-between">
          <div className="text-[11px] font-mono text-slate-400">
            {activeTab === 'download' ? (
              <>
                Taille estimée : <span className="font-bold text-white">{sizeFormatted}</span>
              </>
            ) : (
              <span>Glissez n'importe quel fichier GRIB pour l'afficher</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-[#182030] hover:bg-[#202a3d] text-slate-300 text-xs font-semibold transition-colors"
            >
              Annuler
            </button>

            {activeTab === 'download' && (
              <button
                type="button"
                onClick={handleExecuteDownload}
                disabled={isDownloading}
                className="px-5 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-extrabold text-xs shadow-lg transition-all active:scale-95 flex items-center gap-2 disabled:opacity-50"
              >
                {isDownloading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>Téléchargement {downloadProgress}%...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Télécharger & Afficher le GRIB sur la carte</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
