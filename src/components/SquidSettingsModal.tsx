import React, { useState, useEffect } from 'react';
import { CoordinateFormat } from '../types/squid';
import { Key, Sliders, X, ShieldCheck, Eye, EyeOff, Check } from 'lucide-react';

export interface AvelBrazSettings {
  weatherApiKey: string; // Météo-France token
  meteoFranceApiKey?: string;
  copernicusUser?: string;
  copernicusPass?: string;
  coordFormat: CoordinateFormat;
}

export const DEFAULT_SETTINGS: AvelBrazSettings = {
  weatherApiKey: '',
  meteoFranceApiKey: '',
  copernicusUser: '',
  copernicusPass: '',
  coordFormat: 'DM.3',
};

export function loadStoredSettings(): AvelBrazSettings {
  try {
    const raw = localStorage.getItem('avelbraz_settings');
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    }
  } catch (e) {
    // Ignore error
  }
  return DEFAULT_SETTINGS;
}

export function saveStoredSettings(settings: AvelBrazSettings): void {
  try {
    localStorage.setItem('avelbraz_settings', JSON.stringify(settings));
  } catch (e) {
    // Ignore error
  }
}

interface SquidSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AvelBrazSettings;
  onUpdateSettings: (newSettings: AvelBrazSettings) => void;
}

export const SquidSettingsModal: React.FC<SquidSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  const [activeTab, setActiveTab] = useState<'api' | 'coords'>('api');
  const [localSettings, setLocalSettings] = useState<AvelBrazSettings>(settings);
  const [showMeteoKey, setShowMeteoKey] = useState(false);
  const [showCopernicusPass, setShowCopernicusPass] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings, isOpen]);

  if (!isOpen) return null;

  const handleSave = () => {
    const updated = {
      ...localSettings,
      meteoFranceApiKey: localSettings.weatherApiKey || localSettings.meteoFranceApiKey || '',
    };
    saveStoredSettings(updated);
    onUpdateSettings(updated);
    setSavedToast(true);
    setTimeout(() => {
      setSavedToast(false);
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 select-none">
      <div className="w-full max-w-xl bg-[#111622] border border-[#2b3750] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[#1e2638] bg-[#0c1018] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Réglages · AvelBraz
              </h2>
              <p className="text-xs text-slate-400">
                Accès aux API éditeurs et format des coordonnées GPS
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1e2638] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 px-6 pt-3 bg-[#0d121c] border-b border-[#1e2638]">
          <button
            type="button"
            onClick={() => setActiveTab('api')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 ${
              activeTab === 'api'
                ? 'bg-[#111622] text-cyan-400 border-cyan-400'
                : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            <Key className="w-4 h-4" />
            <span>Accès API Éditeurs</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('coords')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 ${
              activeTab === 'coords'
                ? 'bg-[#111622] text-cyan-400 border-cyan-400'
                : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Format GPS</span>
          </button>
        </div>

        {/* Tab Contents */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1 text-xs">
          {/* TAB 1: API KEYS */}
          {activeTab === 'api' && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-slate-300 space-y-1">
                <div className="flex items-center gap-2 font-bold text-cyan-300">
                  <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Modèles NOAA & ECMWF libres sans clé</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  Les modèles NOAA GFS, HRRR, WW3, GEFS, ICON et ECMWF Open Data s'acquièrent directement sans identifiant. Seuls AROME/ARPEGE (Météo-France) et Mercator/MARC (Copernicus) nécessitent vos identifiants gratuits ci-dessous.
                </p>
              </div>

              {/* Météo-France API Token */}
              <div className="space-y-1.5 p-3.5 rounded-xl bg-[#161c28] border border-[#26334d]">
                <label className="block text-xs font-bold text-white">
                  Jeton API Météo-France (AROME / ARPEGE / MFWAM)
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showMeteoKey ? 'text' : 'password'}
                    placeholder="Ex: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    value={localSettings.weatherApiKey}
                    onChange={(e) =>
                      setLocalSettings({ ...localSettings, weatherApiKey: e.target.value })
                    }
                    className="w-full pl-3 pr-10 py-2 bg-[#0b0f17] border border-[#2b3750] rounded-lg text-white font-mono text-[11px] focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMeteoKey(!showMeteoKey)}
                    className="absolute right-3 text-slate-400 hover:text-white"
                  >
                    {showMeteoKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">
                  Obtenez votre jeton d'accès gratuit sur{' '}
                  <a
                    href="https://portail-api.meteofrance.fr"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-400 underline hover:text-cyan-300"
                  >
                    portail-api.meteofrance.fr
                  </a>
                </p>
              </div>

              {/* Copernicus Marine Login */}
              <div className="space-y-2 p-3.5 rounded-xl bg-[#161c28] border border-[#26334d]">
                <label className="block text-xs font-bold text-white">
                  Compte Copernicus Marine (Courants Mercator & MyOcean)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Nom d'utilisateur Copernicus"
                    value={localSettings.copernicusUser || ''}
                    onChange={(e) =>
                      setLocalSettings({ ...localSettings, copernicusUser: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#0b0f17] border border-[#2b3750] rounded-lg text-white font-mono text-[11px] focus:border-cyan-400 focus:outline-none"
                  />
                  <div className="relative flex items-center">
                    <input
                      type={showCopernicusPass ? 'text' : 'password'}
                      placeholder="Mot de passe Copernicus"
                      value={localSettings.copernicusPass || ''}
                      onChange={(e) =>
                        setLocalSettings({ ...localSettings, copernicusPass: e.target.value })
                      }
                      className="w-full pl-3 pr-10 py-2 bg-[#0b0f17] border border-[#2b3750] rounded-lg text-white font-mono text-[11px] focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCopernicusPass(!showCopernicusPass)}
                      className="absolute right-3 text-slate-400 hover:text-white"
                    >
                      {showCopernicusPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <p className="text-[10px] text-slate-400">
                  Création de compte gratuite sur{' '}
                  <a
                    href="https://marine.copernicus.eu"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-400 underline hover:text-cyan-300"
                  >
                    marine.copernicus.eu
                  </a>
                </p>
              </div>
            </div>
          )}

          {/* TAB 2: COORDONNÉES GPS */}
          {activeTab === 'coords' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#161c28] border border-[#26334d] space-y-2">
                <label className="block font-bold text-white">Format d'affichage des coordonnées</label>
                <div className="space-y-2">
                  {[
                    {
                      id: 'DM.3',
                      title: 'Degrés, Minutes Décimales (47°30.500\' N)',
                      desc: 'Format standard maritime universel (navigation marine & cartes papier).',
                    },
                    {
                      id: 'DM.2',
                      title: 'Degrés, Minutes .2 (47°30.50\' N)',
                      desc: 'Format minutes décimales à 2 chiffres.',
                    },
                    {
                      id: 'DMS',
                      title: 'Degrés, Minutes, Secondes (47°30\'30" N)',
                      desc: 'Format traditionnel géographique.',
                    },
                    {
                      id: 'DD',
                      title: 'Degrés Décimaux (47.50833°)',
                      desc: 'Format scientifique et SIG (Google Maps).',
                    },
                  ].map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() =>
                        setLocalSettings({ ...localSettings, coordFormat: fmt.id as CoordinateFormat })
                      }
                      className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between ${
                        localSettings.coordFormat === fmt.id
                          ? 'bg-cyan-950/60 border-cyan-400 ring-1 ring-cyan-400/40 text-white'
                          : 'bg-[#0b0f17] border-[#2b3750] hover:bg-[#182133] text-slate-300'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-xs">{fmt.title}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{fmt.desc}</div>
                      </div>
                      {localSettings.coordFormat === fmt.id && (
                        <div className="w-5 h-5 rounded-full bg-cyan-500 text-slate-950 flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-[#1e2638] bg-[#0c1018] flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            {savedToast ? (
              <span className="text-emerald-400 font-bold flex items-center gap-1.5">
                <Check className="w-4 h-4" /> Réglages enregistrés !
              </span>
            ) : (
              'Modifications enregistrées localement dans votre navigateur.'
            )}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-300 hover:text-white bg-[#182030] hover:bg-[#222c42] border border-[#2b3750] text-xs font-semibold transition-colors"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold shadow-lg transition-all active:scale-95"
            >
              Enregistrer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
