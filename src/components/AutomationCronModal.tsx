import React, { useState } from 'react';
import { WeatherModel, BoundingBox, GribVariableId } from '../types/grib';
import { X, Clock, Terminal, Copy, Check, ShieldAlert, Cpu } from 'lucide-react';

interface AutomationCronModalProps {
  isOpen: boolean;
  onClose: () => void;
  model: WeatherModel;
  bbox: BoundingBox;
  timeStep: number;
  forecastDays: number;
  variables: GribVariableId[];
  destinationDir: string;
}

export const AutomationCronModal: React.FC<AutomationCronModalProps> = ({
  isOpen,
  onClose,
  model,
  bbox,
  timeStep,
  forecastDays,
  variables,
  destinationDir,
}) => {
  const [scheduleType, setScheduleType] = useState<'run' | '6h' | '12h' | 'daily'>('run');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const outDir = destinationDir || '/home/pi/gribs';
  const varsArg = variables.join(',');

  // Compute cron expression based on schedule type
  let cronExpr = '30 4,16 * * *';
  let scheduleDesc = 'Chaque jour à 04:30 et 16:30 UTC (sortie des runs AROME)';
  if (scheduleType === '6h') {
    cronExpr = '15 0,6,12,18 * * *';
    scheduleDesc = 'Toutes les 6 heures (00:15, 06:15, 12:15, 18:15 UTC)';
  } else if (scheduleType === '12h') {
    cronExpr = '0 6,18 * * *';
    scheduleDesc = 'Deux fois par jour à 06:00 et 18:00 UTC';
  } else if (scheduleType === 'daily') {
    cronExpr = '0 6 * * *';
    scheduleDesc = 'Tous les matins à 06:00 UTC avant le briefing météo';
  }

  const fullBashScript = `#!/usr/bin/env bash
# ==============================================================================
# Script d'automatisation AvelBraz - Routage Météo Nautique
# Modèle : ${model.name} (${model.provider})
# Destination : ${outDir}
# ==============================================================================
set -euo pipefail

DEST_DIR="${outDir}"
mkdir -p "$DEST_DIR"

DATE_TAG=$(date -u +"%Y%m%d_%H%MZ")
LOG_FILE="$DEST_DIR/avelbraz_download.log"

echo "[$DATE_TAG] [AUTO-CRON] Démarrage téléchargement GRIB ${model.id}..." >> "$LOG_FILE"

# Exécution de la commande avelbraz-cli
avelbraz-cli \\
  --model "${model.id}" \\
  --lat ${Math.min(bbox.latMin, bbox.latMax).toFixed(2)}:${Math.max(bbox.latMin, bbox.latMax).toFixed(2)} \\
  --lon ${Math.min(bbox.lonMin, bbox.lonMax).toFixed(2)}:${Math.max(bbox.lonMin, bbox.lonMax).toFixed(2)} \\
  --step ${timeStep}h \\
  --days ${forecastDays} \\
  --components "${varsArg}" \\
  --outdir "$DEST_DIR" >> "$LOG_FILE" 2>&1

echo "[$DATE_TAG] [AUTO-CRON] Téléchargement terminé avec succès." >> "$LOG_FILE"
`;

  const crontabLine = `${cronExpr} /usr/local/bin/fetch_grib_auto.sh >> ${outDir}/cron.log 2>&1`;

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.warn('Copy failed', e);
    }
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Automatisation du téléchargement à bord (Cron / Raspberry Pi)
              </h3>
              <p className="text-[11px] text-slate-400">
                Planifiez le rafraîchissement sans intervention humaine pour votre OpenPlotter / PC de table à cartes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Cadence choice */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">
              Fréquence de mise à jour automatique :
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setScheduleType('run')}
                className={`p-2 text-xs rounded-lg border font-medium text-left transition-colors ${
                  scheduleType === 'run'
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                    : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:bg-slate-800'
                }`}
              >
                Sortie de runs
              </button>
              <button
                type="button"
                onClick={() => setScheduleType('6h')}
                className={`p-2 text-xs rounded-lg border font-medium text-left transition-colors ${
                  scheduleType === '6h'
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                    : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:bg-slate-800'
                }`}
              >
                Toutes les 6h
              </button>
              <button
                type="button"
                onClick={() => setScheduleType('12h')}
                className={`p-2 text-xs rounded-lg border font-medium text-left transition-colors ${
                  scheduleType === '12h'
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                    : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:bg-slate-800'
                }`}
              >
                Toutes les 12h
              </button>
              <button
                type="button"
                onClick={() => setScheduleType('daily')}
                className={`p-2 text-xs rounded-lg border font-medium text-left transition-colors ${
                  scheduleType === 'daily'
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                    : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:bg-slate-800'
                }`}
              >
                1 fois par jour
              </button>
            </div>
            <p className="text-[11px] text-slate-400">{scheduleDesc}</p>
          </div>

          {/* Crontab Line */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span className="flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                Ligne Crontab (<code className="text-cyan-300">crontab -e</code>) :
              </span>
              <button
                type="button"
                onClick={() => handleCopy(crontabLine)}
                className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
              >
                <Copy className="w-3 h-3" /> Copier la ligne
              </button>
            </div>
            <pre className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-cyan-300 select-all overflow-x-auto">
              {crontabLine}
            </pre>
          </div>

          {/* Shell Script */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                Script Bash complet (<code className="text-cyan-300">/usr/local/bin/fetch_grib_auto.sh</code>) :
              </span>
              <button
                type="button"
                onClick={() => handleCopy(fullBashScript)}
                className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>Copier le script</span>
              </button>
            </div>
            <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-slate-300 select-all overflow-x-auto max-h-52 leading-relaxed">
              {fullBashScript}
            </pre>
          </div>

          <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl text-xs text-slate-400 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-200">Conseil pour les téléchargements au large :</span>
              <p className="mt-0.5 leading-relaxed">
                Préférez un pas de temps de 3h ou 6h et sélectionnez les variables indispensables (Vent et Pression) pour obtenir un fichier GRIB2 compact et rapide à importer dans OpenCPN.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-900 border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
