import React from 'react';
import { X, Navigation, Compass, Terminal, HardDrive, CheckCircle } from 'lucide-react';

interface GuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GuideModal: React.FC<GuideModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400">
              <Navigation className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Guide de Routage Maritime & Compatibilité GRIB2
              </h3>
              <p className="text-[11px] text-slate-400">
                Comment intégrer vos fichiers météo dans vos logiciels de navigation de bord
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
        <div className="p-5 space-y-4 overflow-y-auto text-xs text-slate-300 leading-relaxed">
          {/* Section 1 */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
            <h4 className="font-semibold text-slate-100 flex items-center gap-2">
              <Compass className="w-4 h-4 text-cyan-400" />
              1. Dans OpenCPN (PC / Mac / Raspberry Pi)
            </h4>
            <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-1">
              <li>Activez le plugin officiel <strong className="text-slate-200">GRIB Weather Plugin</strong> (icône girouette).</li>
              <li>Cliquez sur le dossier jaune <strong className="text-slate-200">« Ouvrir un fichier GRIB »</strong>.</li>
              <li>Sélectionnez le fichier <code className="text-cyan-300">.grb</code> téléchargé depuis AvelBraz.</li>
              <li>Utilisez le curseur temporel pour faire défiler les barbes de vent, isobares et nuages sur votre carte marine.</li>
            </ol>
          </div>

          {/* Section 2 */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
            <h4 className="font-semibold text-slate-100 flex items-center gap-2">
              <Navigation className="w-4 h-4 text-cyan-400" />
              2. Dans SailGrib WR & Weather4D (Tablette / Smartphone)
            </h4>
            <p className="text-slate-400">
              Partagez le fichier <code className="text-cyan-300">.grb</code> téléchargé vers SailGrib ou Weather4D via AirDrop, câble USB ou dossier partagé à bord (SMB/NFS).
              Le module de routage isochrone prendra immédiatement en compte les vitesses de vent et rafales selon votre polaire de vitesse.
            </p>
          </div>

          {/* Section 3 */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
            <h4 className="font-semibold text-slate-100 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-cyan-400" />
              3. Utilisation de l'outil autonome AvelBraz CLI
            </h4>
            <p className="text-slate-400">
              Sur votre terminal local :
            </p>
            <pre className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono text-cyan-300 overflow-x-auto select-all">
              avelbraz-cli --model gfs025 --lat 47:49 --lon -5.5:-1.5 --step 3h --days 3 --outdir ~/Downloads
            </pre>
          </div>

          {/* Section 4 */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
            <h4 className="font-semibold text-slate-100 flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-cyan-400" />
              4. Bonnes pratiques de routage météo en mer
            </h4>
            <ul className="space-y-1.5 text-slate-400">
              <li className="flex items-start gap-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span><strong className="text-slate-200">AROME</strong> : Prioritaire à moins de 30 milles de la côte, dans les estuaires et passages à forts effets orographiques ou thermiques.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span><strong className="text-slate-200">ECMWF / IFS & GFS</strong> : Indispensables pour anticiper la trajectoire des dépressions synoptiques et les bascules de vent au large (3 à 7 jours).</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span><strong className="text-slate-200">Surveillance des rafales</strong> : Toujours télécharger la variable « Rafales » pour anticiper la force réelle sous les grains, souvent 30 à 50% supérieure au vent moyen.</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-900 border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors"
          >
            Compris
          </button>
        </div>
      </div>
    </div>
  );
};
