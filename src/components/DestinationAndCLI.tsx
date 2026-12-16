import React, { useState, useRef } from 'react';
import { WeatherModel, BoundingBox, GribVariableId } from '../types/grib';
import { Folder, Terminal, Copy, Check, Info, HardDrive, Download, Key, Play } from 'lucide-react';

interface DestinationAndCLIProps {
  selectedModel: WeatherModel;
  bbox: BoundingBox;
  timeStep: number;
  forecastDays: number;
  selectedVariables: GribVariableId[];
  destinationDirName: string;
  onChangeDestinationDirName: (dir: string) => void;
  meteoFranceToken: string;
  onChangeMeteoFranceToken: (token: string) => void;
  onExecuteNow: () => void;
}

export const DestinationAndCLI: React.FC<DestinationAndCLIProps> = ({
  selectedModel,
  bbox,
  timeStep,
  forecastDays,
  selectedVariables,
  destinationDirName,
  onChangeDestinationDirName,
  meteoFranceToken,
  onChangeMeteoFranceToken,
  onExecuteNow,
}) => {
  const [copied, setCopied] = useState(false);
  const [cliFormat, setCliFormat] = useState<'cli' | 'windows' | 'docker' | 'powershell'>('cli');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const outDir = destinationDirName.trim() || '.';
  const minLat = Math.min(bbox.latMin, bbox.latMax).toFixed(2);
  const maxLat = Math.max(bbox.latMin, bbox.latMax).toFixed(2);
  const minLon = Math.min(bbox.lonMin, bbox.lonMax).toFixed(2);
  const maxLon = Math.max(bbox.lonMin, bbox.lonMax).toFixed(2);
  const componentsArg = selectedVariables.join(',');

  // Exact command matching AvelBraz CLI specification
  const standardCli = `avelbraz-cli --model ${selectedModel.id} --lat ${minLat}:${maxLat} --lon ${minLon}:${maxLon} --step ${timeStep}h --days ${forecastDays} --components ${componentsArg} --outdir "${outDir}"`;

  const windowsCmd = `avelbraz-cli.exe --model ${selectedModel.id} --lat ${minLat}:${maxLat} --lon ${minLon}:${maxLon} --step ${timeStep}h --days ${forecastDays} --components ${componentsArg} --outdir "${outDir}"`;

  const powershellCmd = `.\\avelbraz-cli.exe --model ${selectedModel.id} --lat "${minLat}:${maxLat}" --lon "${minLon}:${maxLon}" --step "${timeStep}h" --days ${forecastDays} --components "${componentsArg}" --outdir "${outDir}"`;

  const dockerCommand = `docker run --rm -v "${outDir}:/data" avelbraz/cli:latest --model ${selectedModel.id} --lat ${minLat}:${maxLat} --lon ${minLon}:${maxLon} --step ${timeStep}h --days ${forecastDays} --components ${componentsArg} --outdir /data`;

  const activeCommand =
    cliFormat === 'cli'
      ? standardCli
      : cliFormat === 'windows'
      ? windowsCmd
      : cliFormat === 'powershell'
      ? powershellCmd
      : dockerCommand;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCommand);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch (err) {
      console.warn('Clipboard copy failed', err);
    }
  };

  const handleFolderBrowse = async () => {
    if (typeof window !== 'undefined' && 'showDirectoryPicker' in window) {
      try {
        const handle = await (window as any).showDirectoryPicker();
        if (handle && handle.name) {
          onChangeDestinationDirName(handle.name);
          return;
        }
      } catch (err: any) {
        console.info('showDirectoryPicker unavailable in iframe, using folder input fallback');
      }
    }

    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const firstFile = e.target.files[0];
      const relativePath = (firstFile as any).webkitRelativePath;
      if (relativePath) {
        const folderName = relativePath.split('/')[0];
        onChangeDestinationDirName(folderName);
      }
    }
  };

  const isMeteoFrance = selectedModel.provider === 'Météo-France';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* 1. Sélection & Saisie du dossier de destination */}
      <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-3 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Folder className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">Dossier de Destination</h3>
          </div>
          <span className="text-[11px] font-mono text-cyan-400">
            --outdir
          </span>
        </div>

        <div className="space-y-2">
          <label className="text-xs text-slate-300 block">
            Chemin du dossier de sortie (modifiable directement) :
          </label>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={destinationDirName}
                onChange={(e) => onChangeDestinationDirName(e.target.value)}
                placeholder=". (Dossier courant)"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700/80 rounded-lg text-cyan-300 focus:outline-none focus:border-cyan-400 placeholder:text-slate-600"
              />
            </div>

            <button
              type="button"
              onClick={handleFolderBrowse}
              className="px-3 py-2 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors shrink-0"
              title="Parcourir un dossier"
            >
              Parcourir...
            </button>

            <input
              ref={fileInputRef}
              type="file"
              // @ts-ignore
              webkitdirectory=""
              // @ts-ignore
              directory=""
              className="hidden"
              onChange={handleFileInputChange}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[10px] text-slate-400">Raccourcis :</span>
            {[
              { label: '.', val: '.' },
              { label: '~/Downloads', val: '~/Downloads' },
              { label: 'C:\\Gribs', val: 'C:\\Gribs' },
              { label: '/home/pi/gribs', val: '/home/pi/gribs' },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                onClick={() => onChangeDestinationDirName(p.val)}
                className={`px-2 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                  destinationDirName === p.val
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {isMeteoFrance && (
          <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
            <label className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-amber-400" />
              Token Météo-France (portail-api.meteofrance.fr) :
            </label>
            <input
              type="password"
              value={meteoFranceToken}
              onChange={(e) => onChangeMeteoFranceToken(e.target.value)}
              placeholder="Ex: ABCDEF1234abcdef (optionnel pour GFS)"
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700/80 rounded-lg text-slate-200 focus:outline-none focus:border-amber-400 placeholder:text-slate-600"
            />
            <p className="text-[10px] text-slate-400">
              Pour Arome/Arpege, compte gratuit requis sur portail-api.meteofrance.fr. Les modèles NOAA GFS ne nécessitent aucun compte.
            </p>
          </div>
        )}

        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
          <div className="text-[11px] text-slate-300">
            <span>Exécutable Windows :</span>
            <span className="block text-[10px] text-slate-400 font-mono">avelbraz-cli.exe</span>
          </div>
          <a
            href="/api/download-exe"
            download="avelbraz-cli.exe"
            className="px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Télécharger le .exe</span>
          </a>
        </div>
      </div>

      {/* 2. Générateur de commande exacte AvelBraz CLI */}
      <div className="lg:col-span-2 p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-3 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">Commande CLI générée pour AvelBraz</h3>
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-slate-950 rounded-lg border border-slate-800 text-[11px]">
            <button
              type="button"
              onClick={() => setCliFormat('cli')}
              className={`px-2 py-1 rounded font-medium transition-colors ${
                cliFormat === 'cli'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Linux / macOS
            </button>
            <button
              type="button"
              onClick={() => setCliFormat('windows')}
              className={`px-2 py-1 rounded font-medium transition-colors ${
                cliFormat === 'windows'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Windows .exe
            </button>
            <button
              type="button"
              onClick={() => setCliFormat('powershell')}
              className={`px-2 py-1 rounded font-medium transition-colors ${
                cliFormat === 'powershell'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              PowerShell
            </button>
            <button
              type="button"
              onClick={() => setCliFormat('docker')}
              className={`px-2 py-1 rounded font-medium transition-colors ${
                cliFormat === 'docker'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Docker
            </button>
          </div>
        </div>

        <div className="relative group">
          <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-cyan-300 overflow-x-auto leading-relaxed select-all">
            {activeCommand}
          </pre>

          <button
            type="button"
            onClick={handleCopy}
            className={`absolute top-2.5 right-2.5 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold shadow-md transition-all ${
              copied
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Copié !</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>📋 Copier</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Format standard compatible WMO GRIB Edition 2 (.grb).
            </span>
          </div>

          <button
            type="button"
            onClick={onExecuteNow}
            className="px-3.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-xs font-bold transition-all flex items-center justify-center gap-1.5 shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Exécuter directement cette requête</span>
          </button>
        </div>
      </div>
    </div>
  );
};
