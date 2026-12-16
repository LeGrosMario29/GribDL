import React, { useState, useMemo } from 'react';
import { SquidModel, SquidBoundingBox, ModelCategory } from '../types/squid';
import { SQUID_MODELS, getModelAuthRequirement } from '../data/squidModels';
import {
  fetchRealGrib2File,
  calculateDimensionsNM,
  AcquiredGribRecord,
} from '../utils/gribExporter';
import { loadStoredSettings, AvelBrazSettings } from './SquidSettingsModal';
import { GribInspectionModal } from './GribInspectionModal';
import {
  Download,
  MapPin,
  Compass,
  CheckCircle2,
  Maximize2,
  ShieldCheck,
  Search,
  Wind,
  Waves,
  Navigation,
  Check,
  Sparkles,
  AlertTriangle,
  KeyRound,
  FileCheck,
} from 'lucide-react';

interface GribAcquisitionPanelProps {
  bbox: SquidBoundingBox;
  onChangeBbox: (newBbox: SquidBoundingBox) => void;
  onFitToBbox: () => void;
  onFitToMap: () => void;
  selectedModel: SquidModel;
  onSelectModel: (model: SquidModel) => void;
  onOpenSettings?: () => void;
  settings?: AvelBrazSettings;
}

const PRESET_ZONES = [
  {
    name: 'Bretagne & Iroise',
    bbox: { latMin: 47.2, latMax: 49.2, lonMin: -5.6, lonMax: -1.5 },
  },
  {
    name: 'Manche & Solent',
    bbox: { latMin: 49.0, latMax: 50.9, lonMin: -4.5, lonMax: 1.5 },
  },
  {
    name: 'Golfe de Gascogne',
    bbox: { latMin: 43.3, latMax: 47.8, lonMin: -8.0, lonMax: -1.2 },
  },
  {
    name: 'Méditerranée Ouest',
    bbox: { latMin: 41.5, latMax: 44.5, lonMin: 3.0, lonMax: 9.8 },
  },
  {
    name: 'Atlantique Nord',
    bbox: { latMin: 42.0, latMax: 52.0, lonMin: -15.0, lonMax: 0.0 },
  },
  {
    name: 'Antilles / Caraïbes',
    bbox: { latMin: 13.5, latMax: 18.5, lonMin: -64.0, lonMax: -59.5 },
  },
];

export const GribAcquisitionPanel: React.FC<GribAcquisitionPanelProps> = ({
  bbox,
  onChangeBbox,
  onFitToBbox,
  selectedModel,
  onSelectModel,
  onOpenSettings,
  settings,
}) => {
  const currentSettings = settings || loadStoredSettings();
  const authReq = useMemo(() => getModelAuthRequirement(selectedModel), [selectedModel]);
  const mfKey = (currentSettings.weatherApiKey || currentSettings.meteoFranceApiKey || '').trim();
  const copUser = (currentSettings.copernicusUser || '').trim();
  const copPass = (currentSettings.copernicusPass || '').trim();

  const isMissingAuth =
    (authReq.type === 'meteofrance' && !mfKey) ||
    (authReq.type === 'copernicus' && (!copUser || !copPass));
  // Category filter: 'Tous' | 'Atmosphérique' | 'Vagues' | 'Courant'
  const [activeCategory, setActiveCategory] = useState<'Tous' | ModelCategory>('Tous');
  // Type sub-filter: 'Tous' | 'Mondial' | 'Régional' | 'IA' | 'Probabiliste'
  const [activeModelType, setActiveModelType] = useState<'Tous' | 'Mondial' | 'Régional' | 'IA' | 'Probabiliste'>('Tous');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Filtered models
  const filteredModels = useMemo(() => {
    return SQUID_MODELS.filter((m) => {
      const matchCat =
        activeCategory === 'Tous' || m.category === activeCategory;
      const matchType =
        activeModelType === 'Tous' || m.modelType === activeModelType;
      const query = searchQuery.trim().toLowerCase();
      const matchQuery =
        !query ||
        m.name.toLowerCase().includes(query) ||
        m.provider.toLowerCase().includes(query) ||
        m.family.toLowerCase().includes(query) ||
        m.resolution.toLowerCase().includes(query) ||
        m.description.toLowerCase().includes(query);
      return matchCat && matchType && matchQuery;
    });
  }, [activeCategory, activeModelType, searchQuery]);

  // Variables selection tailored to category
  const [selectedVariables, setSelectedVariables] = useState<string[]>([
    'Vent 10m (u, v)',
    'Rafales (Gust)',
    'Pression MSL (Isobares)',
  ]);

  // Temporal parameters
  const [timeFrameDays, setTimeFrameDays] = useState<number>(selectedModel.defaultDays || 2);
  const [timeStepHours, setTimeStepHours] = useState<number>(selectedModel.defaultStep || 1);

  // Download state, progress bar, error state, and session history
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadStepText, setDownloadStepText] = useState('Initialisation...');
  const [lastDownloaded, setLastDownloaded] = useState<AcquiredGribRecord | null>(null);
  const [downloadError, setDownloadError] = useState<{ message: string; requiresKey?: boolean | string } | null>(null);

  // Inspection modal state
  const [showInspectionModal, setShowInspectionModal] = useState(false);
  const [autoShowInspection, setAutoShowInspection] = useState(true);

  // When model changes, adapt default days and step
  const handleSelectModel = (model: SquidModel) => {
    onSelectModel(model);
    setDownloadError(null);
    setTimeStepHours(model.defaultStep || 1);
    setTimeFrameDays(model.defaultDays || 2);

    if (model.category === 'Vagues') {
      setSelectedVariables(['Hauteur significative (Hs)', 'Période et direction de houle']);
    } else if (model.category === 'Courant') {
      setSelectedVariables(['Vitesse du courant (kt)', 'Direction du courant']);
    } else {
      setSelectedVariables(['Vent 10m (u, v)', 'Rafales (Gust)', 'Pression MSL (Isobares)']);
    }
  };

  const toggleVariable = (vName: string) => {
    if (selectedVariables.includes(vName)) {
      if (selectedVariables.length > 1) {
        setSelectedVariables(selectedVariables.filter((v) => v !== vName));
      }
    } else {
      setSelectedVariables([...selectedVariables, vName]);
    }
  };

  // Dimensions & Grid math (Refined accurate GRIB2 size estimation)
  const dims = calculateDimensionsNM(bbox);
  const dLat = Math.max(0.01, Math.abs(bbox.latMax - bbox.latMin));
  const dLon = Math.max(0.01, Math.abs(bbox.lonMax - bbox.lonMin));
  const nx = Math.max(2, Math.round(dLon / selectedModel.resolutionDeg) + 1);
  const ny = Math.max(2, Math.round(dLat / selectedModel.resolutionDeg) + 1);
  const gridPts = nx * ny;
  const dateCount = Math.floor((timeFrameDays * 24) / Math.max(1, timeStepHours)) + 1;

  // Layer count calculation: Vector fields (u, v) = 2 layers, scalar fields = 1 layer
  let layerCount = 0;
  for (const v of selectedVariables) {
    if (v.includes('u, v') || v.includes('houle') || v.includes('courant (kt)')) {
      layerCount += 2;
    } else {
      layerCount += 1;
    }
  }
  if (layerCount === 0) layerCount = 2;

  // GRIB2 template overhead (~750 bytes per msg + ~0.85 bytes compressed value per grid point)
  const estimatedBytes = Math.round(dateCount * layerCount * (750 + gridPts * 0.85) + 3800);
  const formattedSize =
    estimatedBytes < 1024 * 1024
      ? `${(estimatedBytes / 1024).toFixed(1)} kB`
      : `${(estimatedBytes / (1024 * 1024)).toFixed(2)} MB`;

  // Trigger real GRIB acquisition from server with visual progress bar animation
  const handleAcquireGrib = async () => {
    const liveSettings = loadStoredSettings();
    const liveMfKey = (liveSettings.weatherApiKey || liveSettings.meteoFranceApiKey || '').trim();
    const liveCopUser = (liveSettings.copernicusUser || '').trim();
    const liveCopPass = (liveSettings.copernicusPass || '').trim();
    const currentAuth = getModelAuthRequirement(selectedModel);

    const missing =
      (currentAuth.type === 'meteofrance' && !liveMfKey) ||
      (currentAuth.type === 'copernicus' && (!liveCopUser || !liveCopPass));

    if (missing) {
      setDownloadError({
        message: `${currentAuth.keyName} requise pour le modèle [${selectedModel.name}]. Aucun jeton ni compte n'est configuré dans les Réglages AvelBraz. Par sécurité maritime, aucun téléchargement de substitution n'est effectué afin de ne pas vous induire en erreur en mer. ${currentAuth.setupInstructions}`,
        requiresKey: true,
      });
      if (onOpenSettings) {
        onOpenSettings();
      }
      return;
    }

    setIsDownloading(true);
    setDownloadError(null);
    setDownloadProgress(8);
    setDownloadStepText(`Connexion aux serveurs officiels (${currentAuth.provider})...`);

    // Progress interval simulation during fetch
    const stepsList = [
      { p: 25, txt: 'Extraction des grilles de vent, pression & rafales...' },
      { p: 55, txt: 'Découpage géographique de la zone sélectionnée...' },
      { p: 80, txt: 'Encodage & Assemblage du fichier GRIB Edition 2 (.grb)...' },
      { p: 92, txt: 'Vérification de la somme de contrôle & Inspection binaire...' },
    ];
    let stepIndex = 0;

    const timer = setInterval(() => {
      if (stepIndex < stepsList.length) {
        setDownloadProgress(stepsList[stepIndex].p);
        setDownloadStepText(stepsList[stepIndex].txt);
        stepIndex++;
      }
    }, 450);

    try {
      const record = await fetchRealGrib2File(
        selectedModel,
        bbox,
        timeFrameDays,
        timeStepHours,
        selectedVariables,
        {
          meteoFranceApiKey: liveMfKey,
          copernicusUser: liveCopUser,
          copernicusPass: liveCopPass,
        }
      );

      clearInterval(timer);
      setDownloadProgress(100);
      setDownloadStepText('Fichier .grb généré et téléchargé avec succès !');
      setLastDownloaded(record);

      if (autoShowInspection && record.inspection) {
        setShowInspectionModal(true);
      }
    } catch (err: any) {
      clearInterval(timer);
      console.warn('Real GRIB fetch result:', err.message);
      setDownloadError({
        message: err.message || 'Impossible de contacter le serveur d\'acquisition GRIB.',
        requiresKey: err.requiresKey,
      });
    } finally {
      clearInterval(timer);
      setTimeout(() => {
        setIsDownloading(false);
      }, 600);
    }
  };

  // Counts by category
  const countAtm = SQUID_MODELS.filter((m) => m.category === 'Atmosphérique').length;
  const countWav = SQUID_MODELS.filter((m) => m.category === 'Vagues').length;
  const countCur = SQUID_MODELS.filter((m) => m.category === 'Courant').length;

  return (
    <aside className="w-full lg:w-[440px] bg-[#0f141f] border-l border-[#222b3d] flex flex-col h-full shadow-2xl text-slate-200 select-none overflow-hidden z-20">
      {/* 1. Header */}
      <div className="px-5 py-3 border-b border-[#1e2638] bg-[#0c1018] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-white tracking-tight">
                AvelBraz · Acquisition GRIB
              </h1>
            </div>
            <p className="text-[11px] text-slate-400">
              {SQUID_MODELS.length} fichiers météo et océaniques disponibles
            </p>
          </div>
        </div>

      </div>

      {/* 2. Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* --- SECTION A: CATALOGUE DE MODÈLES METEO & IA --- */}
        <section className="space-y-2.5 p-3.5 rounded-xl bg-[#141b27] border border-[#232e44]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span className="font-bold text-white text-xs">
                Catalogue Modèles Météo (Open Data & IA)
              </span>
            </div>
            <span className="text-[11px] font-mono text-cyan-300">
              {filteredModels.length} modèle{filteredModels.length > 1 ? 's' : ''}
            </span>
          </div>

          {/* Primary Category Tabs: Atmosphérique, Vagues, Courant */}
          <div className="grid grid-cols-4 gap-1 p-0.5 bg-[#0b0f17] rounded-lg border border-[#1e2638]">
            <button
              type="button"
              onClick={() => setActiveCategory('Tous')}
              className={`py-1 text-[11px] font-semibold rounded transition-colors ${
                activeCategory === 'Tous'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Tous ({SQUID_MODELS.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveCategory('Atmosphérique')}
              className={`flex items-center justify-center gap-1 py-1 text-[11px] font-semibold rounded transition-colors ${
                activeCategory === 'Atmosphérique'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Wind className="w-3 h-3" />
              <span>Vent ({countAtm})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveCategory('Vagues')}
              className={`flex items-center justify-center gap-1 py-1 text-[11px] font-semibold rounded transition-colors ${
                activeCategory === 'Vagues'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Waves className="w-3 h-3" />
              <span>Vagues ({countWav})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveCategory('Courant')}
              className={`flex items-center justify-center gap-1 py-1 text-[11px] font-semibold rounded transition-colors ${
                activeCategory === 'Courant'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Navigation className="w-3 h-3" />
              <span>Courant ({countCur})</span>
            </button>
          </div>

          {/* Secondary Type Sub-filter Tabs: Tous, Mondial, Régional, IA, Probabiliste */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 pt-0.5 scrollbar-none">
            {[
              { id: 'Tous', label: 'Tous types' },
              { id: 'Mondial', label: '🌐 Mondial' },
              { id: 'Régional', label: '📍 Régional' },
              { id: 'IA', label: '🤖 IA / Deep Learning' },
              { id: 'Probabiliste', label: '📊 Probabiliste' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveModelType(t.id as any)}
                className={`px-2.5 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap transition-all border ${
                  activeModelType === t.id
                    ? 'bg-cyan-950 text-cyan-300 border-cyan-500/60 font-bold'
                    : 'bg-[#0b0f17] text-slate-400 hover:text-slate-200 border-[#1e2638]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Search bar */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher par modèle, zone, IA (ex: GraphCast, Arome, GFS...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 bg-[#0b0f17] border border-[#232e44] rounded-lg text-slate-200 placeholder-slate-500 text-[11px] focus:outline-none focus:border-cyan-400"
            />
          </div>

          {/* Scrollable Model Grid */}
          <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
            {filteredModels.map((m) => {
              const isSelected = m.id === selectedModel.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectModel(m)}
                  className={`w-full text-left p-2 rounded-lg border transition-all flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-cyan-950/60 border-cyan-400 shadow-sm ring-1 ring-cyan-400/40 text-white'
                      : 'bg-[#0f1420] border-[#1e2638] hover:bg-[#182133] text-slate-300'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-xs truncate text-white">{m.name}</span>
                      <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-[#090d14] text-cyan-300 border border-[#20293d] shrink-0">
                        {m.resolution}
                      </span>
                      {m.requiresApiKey && m.apiKeyType === 'meteofrance' && (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-950/80 text-amber-300 border border-amber-700/60 shrink-0 flex items-center gap-1">
                          <KeyRound className="w-2.5 h-2.5" /> Clé MF
                        </span>
                      )}
                      {m.requiresApiKey && m.apiKeyType === 'copernicus' && (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-sky-950/80 text-sky-300 border border-sky-700/60 shrink-0 flex items-center gap-1">
                          <KeyRound className="w-2.5 h-2.5" /> Compte Cop.
                        </span>
                      )}
                      {!m.requiresApiKey && (
                        <span className="text-[9px] font-semibold px-1 py-0.2 rounded bg-slate-800/80 text-slate-300 border border-slate-700/60 shrink-0">
                          Open Data
                        </span>
                      )}
                      {m.modelType === 'IA' && (
                        <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-purple-950 text-purple-300 border border-purple-800/60 shrink-0">
                          🤖 IA
                        </span>
                      )}
                      {m.modelType === 'Probabiliste' && (
                        <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-indigo-950 text-indigo-300 border border-indigo-800/60 shrink-0">
                          📊 ENS
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5 truncate">
                      <span>{m.provider}</span>
                      <span>&bull;</span>
                      <span className="text-cyan-300">{m.modelType || 'Mondial'}</span>
                    </div>
                  </div>

                  {isSelected && (
                    <div className="w-4 h-4 rounded-full bg-cyan-500 text-slate-950 flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Model Summary Card */}
          <div className="p-2.5 rounded-lg bg-[#0c1018] border border-[#1e273a] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-300 text-xs flex items-center gap-1.5">
                <span>{selectedModel.name}</span>
                <span className="text-[10px] font-normal text-slate-400">({selectedModel.provider})</span>
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              {selectedModel.description}
            </p>

            {/* Authentication status card */}
            {authReq.requiresKey ? (
              isMissingAuth ? (
                <div className="p-2.5 rounded-lg bg-amber-950/70 border border-amber-500/60 space-y-1.5 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between text-amber-300 font-bold text-[11px]">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{authReq.keyName} requise</span>
                    </span>
                    <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                      Non configurée
                    </span>
                  </div>
                  <p className="text-[10px] text-amber-200/90 leading-tight">
                    {authReq.setupInstructions}
                  </p>
                  <div className="text-[10px] text-amber-400/90 font-mono italic">
                    🔒 Téléchargement bloqué : aucun substitut ne sera téléchargé pour éviter toute erreur.
                  </div>
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="w-full mt-1 px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>Renseigner ma clé dans les Réglages</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="p-2 rounded-lg bg-emerald-950/40 border border-emerald-500/40 flex items-center justify-between text-emerald-300 text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{authReq.keyName} configurée</span>
                  </span>
                  <span className="text-[10px] font-mono text-emerald-400/80">Accès officiel actif</span>
                </div>
              )
            ) : (
              <div className="p-2 rounded-lg bg-cyan-950/30 border border-cyan-500/30 flex items-center justify-between text-cyan-300 text-[11px]">
                <span className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>Modèle Open Data en libre accès</span>
                </span>
                <span className="text-[10px] font-mono text-cyan-400/80">Sans clé requise</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1 pt-1 text-[10px] text-slate-400 font-mono border-t border-[#1a2333]">
              <div>Échéance : <strong className="text-white">{selectedModel.maxDays}j</strong></div>
              <div>Pas : <strong className="text-white">{selectedModel.defaultStep}h</strong></div>
              <div>Maille : <strong className="text-cyan-300">{selectedModel.resolution}</strong></div>
            </div>
          </div>
        </section>

        {/* --- SECTION B: ZONE GÉOGRAPHIQUE SÉLECTIONNÉE --- */}
        <section className="p-3.5 rounded-xl bg-[#141b27] border border-[#232e44] space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white text-xs flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-cyan-400" />
              <span>Zone Géographique Sélectionnée</span>
            </span>
            <span className="font-mono text-[11px] font-semibold text-cyan-300">
              {dims.widthNM} NM × {dims.heightNM} NM
            </span>
          </div>

          {/* Quick Presets */}
          <div className="space-y-1">
            <span className="text-[10px] text-slate-400 block font-semibold uppercase tracking-wider">
              Présélections rapides :
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {PRESET_ZONES.map((pz) => (
                <button
                  key={pz.name}
                  type="button"
                  onClick={() => onChangeBbox(pz.bbox)}
                  className="px-2 py-1.5 rounded-lg bg-[#0b0f17] hover:bg-[#1a2436] border border-[#1e2638] text-[11px] font-medium text-slate-300 hover:text-white transition-colors text-center truncate"
                  title={pz.name}
                >
                  {pz.name}
                </button>
              ))}
            </div>
          </div>

          {/* Numeric Lat/Lon Inputs clamped to model coverage */}
          <div className="grid grid-cols-2 gap-2 pt-0.5 font-mono text-[11px]">
            <div className="space-y-0.5">
              <span className="text-[10px] text-slate-400">
                Lat Min (Sud) {selectedModel.bounds ? `[${selectedModel.bounds.latMin}°]` : ''}
              </span>
              <input
                type="number"
                step="0.05"
                min={selectedModel.bounds?.latMin ?? -85}
                max={selectedModel.bounds?.latMax ?? 85}
                value={bbox.latMin}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  const latMinLimit = selectedModel.bounds?.latMin ?? -85;
                  const latMaxLimit = selectedModel.bounds?.latMax ?? 85;
                  const clamped = Math.max(latMinLimit, Math.min(latMaxLimit, val));
                  onChangeBbox({ ...bbox, latMin: clamped });
                }}
                className="w-full px-2.5 py-1.5 bg-[#0b0f17] border border-[#232e44] rounded-lg text-white font-bold focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div className="space-y-0.5">
              <span className="text-[10px] text-slate-400">
                Lat Max (Nord) {selectedModel.bounds ? `[${selectedModel.bounds.latMax}°]` : ''}
              </span>
              <input
                type="number"
                step="0.05"
                min={selectedModel.bounds?.latMin ?? -85}
                max={selectedModel.bounds?.latMax ?? 85}
                value={bbox.latMax}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  const latMinLimit = selectedModel.bounds?.latMin ?? -85;
                  const latMaxLimit = selectedModel.bounds?.latMax ?? 85;
                  const clamped = Math.max(latMinLimit, Math.min(latMaxLimit, val));
                  onChangeBbox({ ...bbox, latMax: clamped });
                }}
                className="w-full px-2.5 py-1.5 bg-[#0b0f17] border border-[#232e44] rounded-lg text-white font-bold focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div className="space-y-0.5">
              <span className="text-[10px] text-slate-400">
                Lon Min (Ouest) {selectedModel.bounds ? `[${selectedModel.bounds.lonMin}°]` : ''}
              </span>
              <input
                type="number"
                step="0.05"
                min={selectedModel.bounds?.lonMin ?? -180}
                max={selectedModel.bounds?.lonMax ?? 180}
                value={bbox.lonMin}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  const lonMinLimit = selectedModel.bounds?.lonMin ?? -180;
                  const lonMaxLimit = selectedModel.bounds?.lonMax ?? 180;
                  const clamped = Math.max(lonMinLimit, Math.min(lonMaxLimit, val));
                  onChangeBbox({ ...bbox, lonMin: clamped });
                }}
                className="w-full px-2.5 py-1.5 bg-[#0b0f17] border border-[#232e44] rounded-lg text-white font-bold focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div className="space-y-0.5">
              <span className="text-[10px] text-slate-400">
                Lon Max (Est) {selectedModel.bounds ? `[${selectedModel.bounds.lonMax}°]` : ''}
              </span>
              <input
                type="number"
                step="0.05"
                min={selectedModel.bounds?.lonMin ?? -180}
                max={selectedModel.bounds?.lonMax ?? 180}
                value={bbox.lonMax}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  const lonMinLimit = selectedModel.bounds?.lonMin ?? -180;
                  const lonMaxLimit = selectedModel.bounds?.lonMax ?? 180;
                  const clamped = Math.max(lonMinLimit, Math.min(lonMaxLimit, val));
                  onChangeBbox({ ...bbox, lonMax: clamped });
                }}
                className="w-full px-2.5 py-1.5 bg-[#0b0f17] border border-[#232e44] rounded-lg text-white font-bold focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          {selectedModel.bounds ? (
            <div className="flex items-center justify-between p-2 rounded-lg bg-cyan-950/40 border border-cyan-800/40 text-[10px] text-cyan-300">
              <span>
                🔒 Limité au domaine <strong>{selectedModel.name}</strong>
              </span>
              <button
                type="button"
                onClick={() => onChangeBbox(selectedModel.bounds!)}
                className="underline hover:text-white font-semibold"
              >
                Plein domaine
              </button>
            </div>
          ) : (
            <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
              <span>🌐 Modèle mondial sans restriction géographique.</span>
            </div>
          )}
        </section>

        {/* --- SECTION C: VARIABLES INCLUSES --- */}
        <section className="space-y-2 p-3.5 rounded-xl bg-[#141b27] border border-[#232e44]">
          <div className="flex items-center justify-between">
            <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider">
              Variables à extraire ({selectedModel.category})
            </label>
            <span className="text-[10px] text-slate-400">
              {selectedVariables.length} sélectionnée{selectedVariables.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="space-y-1.5">
            {selectedModel.category === 'Atmosphérique' && (
              <>
                {[
                  'Vent 10m (u, v)',
                  'Rafales (Gust)',
                  'Pression MSL (Isobares)',
                  'Température à 2 mètres',
                  'Humidité relative',
                  'Précipitations accumulées',
                ].map((v) => {
                  const isChecked = selectedVariables.includes(v);
                  return (
                    <label
                      key={v}
                      className="flex items-center gap-2.5 p-1 rounded hover:bg-[#1a2333] cursor-pointer transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleVariable(v)}
                        className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-0"
                      />
                      <span className={`text-xs ${isChecked ? 'text-white font-medium' : 'text-slate-400'}`}>
                        {v}
                      </span>
                    </label>
                  );
                })}
              </>
            )}

            {selectedModel.category === 'Vagues' && (
              <>
                {[
                  'Hauteur significative (Hs)',
                  'Période et direction de houle',
                  'Mer du vent (Wind Sea)',
                  'Période pic (Tp)',
                ].map((v) => {
                  const isChecked = selectedVariables.includes(v);
                  return (
                    <label
                      key={v}
                      className="flex items-center gap-2.5 p-1 rounded hover:bg-[#1a2333] cursor-pointer transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleVariable(v)}
                        className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-0"
                      />
                      <span className={`text-xs ${isChecked ? 'text-white font-medium' : 'text-slate-400'}`}>
                        {v}
                      </span>
                    </label>
                  );
                })}
              </>
            )}

            {selectedModel.category === 'Courant' && (
              <>
                {[
                  'Vitesse du courant (kt)',
                  'Direction du courant',
                  'Température de l\'eau de mer',
                ].map((v) => {
                  const isChecked = selectedVariables.includes(v);
                  return (
                    <label
                      key={v}
                      className="flex items-center gap-2.5 p-1 rounded hover:bg-[#1a2333] cursor-pointer transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleVariable(v)}
                        className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-0"
                      />
                      <span className={`text-xs ${isChecked ? 'text-white font-medium' : 'text-slate-400'}`}>
                        {v}
                      </span>
                    </label>
                  );
                })}
              </>
            )}
          </div>
        </section>

        {/* --- SECTION D: ÉCHÉANCE & PAS DE TEMPS --- */}
        <section className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-[#141b27] border border-[#232e44] space-y-1.5">
            <div className="flex justify-between text-xs">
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

          <div className="p-3 rounded-xl bg-[#141b27] border border-[#232e44] space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">Pas de temps :</span>
              <span className="font-mono font-bold text-cyan-300">{timeStepHours}h</span>
            </div>
            <div className="flex gap-1 pt-1 flex-wrap">
              {selectedModel.timeSteps.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTimeStepHours(s)}
                  className={`flex-1 min-w-[28px] py-1 rounded text-xs font-mono font-bold border transition-colors ${
                    timeStepHours === s
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-[#0b0f17] border-[#232e44] text-slate-300 hover:text-white'
                  }`}
                >
                  {s}h
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* --- SECTION E: ERREURS & NOTIFICATIONS DE TÉLÉCHARGEMENT --- */}
        {downloadError && (
          <div className="p-3 rounded-xl bg-amber-950/80 border border-amber-500/60 text-amber-200 text-xs space-y-2 animate-in fade-in duration-200">
            <div className="flex items-start gap-2 font-bold text-amber-300">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{downloadError.requiresKey ? 'Clé ou identifiant requis' : 'Notice d\'acquisition GRIB'}</span>
            </div>
            <p className="text-[11px] text-amber-200/90 leading-relaxed font-mono">
              {downloadError.message}
            </p>
            {downloadError.requiresKey && onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="w-full mt-1 px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Ouvrir les Réglages AvelBraz pour ajouter votre clé</span>
              </button>
            )}
          </div>
        )}

        {lastDownloaded && !downloadError && (
          <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/50 text-emerald-200 text-xs space-y-2 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>GRIB {lastDownloaded.model.name} téléchargé avec succès !</span>
              </div>
              {lastDownloaded.inspection && (
                <button
                  type="button"
                  onClick={() => setShowInspectionModal(true)}
                  className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <FileCheck className="w-3 h-3" />
                  <span>Inspecter le GRIB</span>
                </button>
              )}
            </div>

            <p className="text-[11px] text-emerald-200/90 font-mono truncate">
              {lastDownloaded.fileName}
            </p>

            <div className="flex items-center justify-between text-[10px] text-emerald-300/80 pt-0.5 border-t border-emerald-800/40">
              <span>Taille réelle : {(lastDownloaded.fileSizeBytes / 1024).toFixed(1)} kB</span>
              <span>Format WMO GRIB Edition 2 (.grb)</span>
            </div>
          </div>
        )}
      </div>

      {/* 3. Action Footer with Live Progress Bar */}
      <div className="p-4 border-t border-[#1e2638] bg-[#0c1018] space-y-3 shrink-0">
        {/* Progress Bar Container when downloading */}
        {isDownloading && (
          <div className="p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/50 space-y-2 animate-in fade-in duration-200">
            <div className="flex items-center justify-between text-xs">
              <span className="text-cyan-300 font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping inline-block" />
                {downloadStepText}
              </span>
              <span className="font-mono font-bold text-cyan-300 tabular-nums">
                {downloadProgress}%
              </span>
            </div>

            <div className="w-full h-2.5 bg-[#0b0f17] rounded-full overflow-hidden border border-cyan-900/50">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-blue-400 transition-all duration-300 rounded-full shadow-[0_0_12px_rgba(6,182,212,0.6)]"
                style={{ width: `${downloadProgress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Points de grille : <strong className="text-white font-mono">{gridPts.toLocaleString()}</strong></span>
          <span>Taille estimée : <strong className="text-cyan-300 font-mono">{formattedSize}</strong></span>
        </div>

        <button
          type="button"
          onClick={handleAcquireGrib}
          disabled={isDownloading}
          className={`w-full py-3 px-4 rounded-xl font-extrabold text-xs shadow-lg transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
            isMissingAuth
              ? 'bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 border border-amber-400/80'
              : 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950'
          }`}
        >
          {isDownloading ? (
            <>
              <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
              <span>Génération & Téléchargement ({downloadProgress}%)...</span>
            </>
          ) : isMissingAuth ? (
            <>
              <KeyRound className="w-4 h-4" />
              <span>Clé {authReq.provider} requise &bull; Configurer</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Acquérir & Télécharger {selectedModel.name} (.grb)</span>
            </>
          )}
        </button>

        <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-400 text-center">
          <ShieldCheck className="w-3 h-3 text-cyan-400" />
          <span>AvelBraz Acquisition GRIB Edition 2 (.grb) &bull; Format standard WMO</span>
        </div>
      </div>

      {/* Render Grib Inspection Modal */}
      {showInspectionModal && lastDownloaded?.inspection && (
        <GribInspectionModal
          inspection={lastDownloaded.inspection}
          onClose={() => setShowInspectionModal(false)}
          showAutoInspect={autoShowInspection}
          onToggleAutoInspect={setAutoShowInspection}
        />
      )}
    </aside>
  );
};
