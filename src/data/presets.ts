import { MaritimePreset } from '../types/grib';

export const MARITIME_PRESETS: MaritimePreset[] = [
  {
    id: 'bretagne-sud',
    name: 'Bretagne Sud (Glénan - Belle-Île)',
    region: 'France Atlantique',
    recommendedModelId: 'arome-france-0.01',
    bbox: {
      latMin: 47.0,
      latMax: 48.0,
      lonMin: -4.2,
      lonMax: -2.8,
    },
  },
  {
    id: 'manche-solent',
    name: 'Manche Centrale (Solent - Cherbourg)',
    region: 'Manche',
    recommendedModelId: 'arome-france-0.01',
    bbox: {
      latMin: 49.3,
      latMax: 50.8,
      lonMin: -2.5,
      lonMax: -0.5,
    },
  },
  {
    id: 'golfe-lion',
    name: 'Golfe du Lion & Côte Vermeille',
    region: 'Méditerranée',
    recommendedModelId: 'arome-france-0.01',
    bbox: {
      latMin: 42.4,
      latMax: 43.6,
      lonMin: 3.0,
      lonMax: 5.5,
    },
  },
  {
    id: 'corse-bonifacio',
    name: 'Corse & Bouches de Bonifacio',
    region: 'Méditerranée',
    recommendedModelId: 'arome-france-0.01',
    bbox: {
      latMin: 41.2,
      latMax: 43.1,
      lonMin: 8.4,
      lonMax: 9.7,
    },
  },
  {
    id: 'antilles-arc',
    name: 'Petites Antilles (Guadeloupe - Martinique)',
    region: 'Caraïbes',
    recommendedModelId: 'arome-om-antilles',
    bbox: {
      latMin: 14.2,
      latMax: 16.5,
      lonMin: -61.8,
      lonMax: -60.7,
    },
  },
  {
    id: 'transat-alizes',
    name: 'Transat Atlantique (Canaries - Antilles)',
    region: 'Océan Atlantique',
    recommendedModelId: 'gfs-0.50',
    bbox: {
      latMin: 13.0,
      latMax: 29.0,
      lonMin: -62.0,
      lonMax: -16.0,
    },
  },
  {
    id: 'med-ouest',
    name: 'Bassin Baléares - Corse - Sardaigne',
    region: 'Méditerranée Ouest',
    recommendedModelId: 'arpege-0.25',
    bbox: {
      latMin: 38.5,
      latMax: 43.5,
      lonMin: 1.5,
      lonMax: 10.0,
    },
  },
  {
    id: 'reunion-maurice',
    name: 'La Réunion & Maurice',
    region: 'Océan Indien',
    recommendedModelId: 'arome-om-indien',
    bbox: {
      latMin: -21.6,
      latMax: -19.7,
      lonMin: 55.0,
      lonMax: 57.9,
    },
  },
  {
    id: 'polynesie-tahiti',
    name: 'Polynésie (Tahiti - Moorea - Sous-le-Vent)',
    region: 'Pacifique',
    recommendedModelId: 'arome-om-polynesie',
    bbox: {
      latMin: -18.2,
      latMax: -16.2,
      lonMin: -152.0,
      lonMax: -149.2,
    },
  },
  {
    id: 'caledonie-noumea',
    name: 'Nouvelle-Calédonie (Lagon Sud - Loyauté)',
    region: 'Pacifique',
    recommendedModelId: 'arome-om-caledonie',
    bbox: {
      latMin: -22.8,
      latMax: -20.5,
      lonMin: 165.5,
      lonMax: 168.2,
    },
  },
];
