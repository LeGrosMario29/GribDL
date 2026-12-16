import React, { useEffect, useState, useRef } from 'react';
import { WeatherModel, BoundingBox, GribVariableId, GribCalculation, LogMessage } from '../types/grib';
import { formatFileSize } from '../utils/calculator';
import { X, CheckCircle2, Download, Terminal, Copy, Check, RotateCcw, AlertTriangle, Key } from 'lucide-react';

interface ExecutionModalProps {
  isOpen: boolean;
  onClose: () => void;
  model: WeatherModel;
  bbox: BoundingBox;
  timeStep: number;
  forecastDays: number;
  variables: GribVariableId[];
  calculation: GribCalculation;
  destinationDirName: string;
  meteoFranceToken: string;
}

export const ExecutionModal: React.FC<ExecutionModalProps> = ({
  isOpen,
  onClose,
  model,
  bbox,
  timeStep,
  forecastDays,
  variables,
  calculation,
  destinationDirName,
  meteoFranceToken,
}) => {
  const [progress, setProgress] = useState(0);
  const [currentStage, setCurrentStage] = useState('Lancement d\'AvelBraz CLI...');
  const [isCompleted, setIsCompleted] = useState(false);
  const [isError, setIsError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [logs, setLogs] = useState<LogMessage[]>([]);
  const [generatedFilename, setGeneratedFilename] = useState<string>('');
  const [downloadUrl, setDownloadUrl] = useState<string>('');
  const [logsCopied, setLogsCopied] = useState(false);
  const logTerminalRef = useRef<HTMLDivElement>(null);

  const minLat = Math.min(bbox.latMin, bbox.latMax).toFixed(2);
  const maxLat = Math.max(bbox.latMin, bbox.latMax).toFixed(2);
  const minLon = Math.min(bbox.lonMin, bbox.lonMax).toFixed(2);
  const maxLon = Math.max(bbox.lonMin, bbox.lonMax).toFixed(2);
  const outDir = destinationDirName.trim() || '.';
  const componentsStr = variables.join(',');

  const exactCommandLine = `avelbraz-cli --model ${model.id} --lat ${minLat}:${maxLat} --lon ${minLon}:${maxLon} --step ${timeStep}h --days ${forecastDays} --components ${componentsStr} --outdir "${outDir}"`;

  const addLog = (level: LogMessage['level'], text: string) => {
    const now = new Date();
    const timeStr =
      now.toTimeString().split(' ')[0] +
      '.' +
      String(now.getMilliseconds()).padStart(3, '0');
    setLogs((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).substring(2, 9),
        timestamp: timeStr,
        level,
        text,
      },
    ]);
  };

  useEffect(() => {
    if (logTerminalRef.current) {
      logTerminalRef.current.scrollTop = logTerminalRef.current.scrollHeight;
    }
  }, [logs]);

  // Execute AvelBraz CLI via Backend API
  const executeCli = async () => {
    setProgress(15);
    setCurrentStage('Initialisation d\'AvelBraz CLI...');
    setIsCompleted(false);
    setIsError(false);
    setErrorMessage('');
    setLogs([]);

    addLog('info', `Commande : ${exactCommandLine}`);
    addLog('info', `Modèle sélectionné : ${model.name} (id: ${model.id})`);
    addLog('info', `Emprise géographique : Lat [${minLat}:${maxLat}], Lon [${minLon}:${maxLon}]`);

    try {
      setProgress(35);
      setCurrentStage(`Extraction météo pour le modèle ${model.id}...`);

      const response = await fetch('/api/run-avelbraz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model.id,
          latMin: parseFloat(minLat),
          latMax: parseFloat(maxLat),
          lonMin: parseFloat(minLon),
          lonMax: parseFloat(maxLon),
          step: timeStep,
          days: forecastDays,
          components: variables,
          outdir: outDir,
          token: meteoFranceToken,
        }),
      });

      let rawText = '';
      let data: any = null;
      try {
        rawText = await response.text();
        data = JSON.parse(rawText);
      } catch (_e) {
        throw new Error(
          !response.ok
            ? `Erreur serveur HTTP ${response.status} (${response.statusText})`
            : `Réponse serveur non reconnue : ${rawText.slice(0, 100)}...`
        );
      }

      if (data && data.logs && Array.isArray(data.logs)) {
        data.logs.forEach((l: any) => {
          addLog(l.level || 'meteo', l.text);
        });
      }

      if (response.ok && data.success) {
        setProgress(100);
        setCurrentStage('Fichier .grb téléchargé avec succès !');
        setIsCompleted(true);
        if (data.filename) {
          setGeneratedFilename(data.filename);
        }
        if (data.downloadUrl) {
          setDownloadUrl(data.downloadUrl);
          const fileResp = await fetch(data.downloadUrl);
          if (fileResp.ok) {
            const blob = await fileResp.blob();
            const blobUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = data.filename || 'forecast.grb';
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
              if (document.body.contains(link)) document.body.removeChild(link);
              URL.revokeObjectURL(blobUrl);
            }, 2000);
          }
        }
      } else {
        throw new Error(data.error || 'Erreur lors de l\'acquisition');
      }
    } catch (err: any) {
      console.warn('Backend execution notice', err);
      setIsError(true);
      const msg = model.provider === 'Météo-France' && !meteoFranceToken
        ? 'Ce modèle Météo-France requiert un token gratuit (portail-api.meteofrance.fr).'
        : err.message || 'Erreur lors du téléchargement à la source officielle';
      setErrorMessage(msg);
      addLog('error', `Échec d'acquisition : ${msg}`);
      setProgress(0);
    }
  };

  useEffect(() => {
    if (isOpen) {
      executeCli();
    }
  }, [isOpen]);

  const handleCopyLogs = async () => {
    const raw = logs.map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] ${l.text}`).join('\n');
    try {
      await navigator.clipboard.writeText(raw);
      setLogsCopied(true);
      setTimeout(() => setLogsCopied(false), 2000);
    } catch (e) {
      console.warn('Log copy failed', e);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                Exécution directe AvelBraz CLI
                {isCompleted && (
                  <span className="text-xs font-normal text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Succès
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-slate-400 font-mono">
                {model.id} · {formatFileSize(calculation.estimatedSizeKo)} · pas {timeStep}h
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

        {/* Progress Bar & Stage Status */}
        <div className="px-5 py-3.5 bg-slate-950/50 border-b border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200 flex items-center gap-2">
              {!isCompleted && !isError && (
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping inline-block" />
              )}
              {currentStage}
            </span>
            <span className="font-mono text-cyan-300 font-bold tabular-nums">
              {progress}%
            </span>
          </div>

          <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 rounded-full ${
                isCompleted
                  ? 'bg-emerald-400'
                  : isError
                  ? 'bg-amber-400'
                  : 'bg-cyan-400'
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* Success notice */}
          {isCompleted && generatedFilename && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between gap-2 mt-2">
              <span className="truncate font-mono">Fichier : {generatedFilename}</span>
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={generatedFilename}
                  className="px-2.5 py-1 rounded bg-emerald-500 text-slate-950 font-bold text-[11px] hover:bg-emerald-400 transition-colors shrink-0 flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> Télécharger à nouveau
                </a>
              )}
            </div>
          )}

          {/* Error / Notice box */}
          {isError && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-start justify-between gap-2 mt-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={generatedFilename}
                  className="px-2.5 py-1 rounded bg-cyan-500 text-slate-950 font-bold text-[11px] hover:bg-cyan-400 transition-colors shrink-0 flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> GRIB de secours (.grb)
                </a>
              )}
            </div>
          )}
        </div>

        {/* Live Terminal Log Stream */}
        <div className="flex-1 p-4 bg-slate-950 overflow-hidden flex flex-col">
          <div className="flex items-center justify-between text-[11px] text-slate-400 pb-2 border-b border-slate-800/80 mb-2">
            <span className="font-mono flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Sortie console du processus AvelBraz CLI
            </span>
            <button
              type="button"
              onClick={handleCopyLogs}
              className="hover:text-slate-200 transition-colors flex items-center gap-1"
            >
              {logsCopied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-400">Copié</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copier les logs</span>
                </>
              )}
            </button>
          </div>

          <div
            ref={logTerminalRef}
            className="flex-1 overflow-y-auto font-mono text-[11px] space-y-1.5 leading-relaxed pr-1"
          >
            {logs.map((log) => {
              let badgeColor = 'text-slate-400';
              if (log.level === 'meteo') badgeColor = 'text-cyan-400';
              if (log.level === 'net') badgeColor = 'text-indigo-400';
              if (log.level === 'success') badgeColor = 'text-emerald-400 font-bold';
              if (log.level === 'warn') badgeColor = 'text-amber-400';
              if (log.level === 'error') badgeColor = 'text-rose-400';

              return (
                <div key={log.id} className="flex items-start gap-2 select-text">
                  <span className="text-slate-500 shrink-0 tabular-nums">[{log.timestamp}]</span>
                  <span className={`shrink-0 font-semibold uppercase ${badgeColor}`}>
                    [{log.level}]
                  </span>
                  <span className={log.level === 'success' ? 'text-emerald-200' : 'text-slate-300'}>
                    {log.text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-900 border-t border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <a
              href="/api/download-exe"
              download="avelbraz-cli.exe"
              className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Télécharger avelbraz-cli.exe</span>
            </a>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={executeCli}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 transition-colors flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Ré-exécuter
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
