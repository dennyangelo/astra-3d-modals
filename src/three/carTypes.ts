export type DoorPartId =
  | 'achterbak'
  | 'motorkap'
  | 'linksvoor'
  | 'rechtsvoor'
  | 'linksachter'
  | 'rechtsachter';

export type DoorStateMap = Record<DoorPartId, boolean>;

export interface DoorPreset {
  id: DoorPartId;
  label: string;
  shortLabel: string;
  fileSlug: string;
  description: string;
}

export const DOOR_PRESETS: DoorPreset[] = [
  {
    id: 'achterbak',
    label: 'Achterbak open',
    shortLabel: 'Achterbak',
    fileSlug: 'achterbak-open',
    description: 'Stationwagen achterklep open met gasveren en pulserende rode glow',
  },
  {
    id: 'motorkap',
    label: 'Motorkap open',
    shortLabel: 'Motorkap',
    fileSlug: 'motorkap-open',
    description: 'Motorkap omhoog met zichtbare motorruimte en pulserende rode glow',
  },
  {
    id: 'linksvoor',
    label: 'Linksvoor deur',
    shortLabel: 'Linksvoor',
    fileSlug: 'deur-linksvoor',
    description: 'Bestuurdersdeur open met pulserende lopende rode glow',
  },
  {
    id: 'rechtsvoor',
    label: 'Rechtsvoor deur',
    shortLabel: 'Rechtsvoor',
    fileSlug: 'deur-rechtsvoor',
    description: 'Passagiersdeur rechtsvoor open met pulserende lopende rode glow',
  },
  {
    id: 'linksachter',
    label: 'Linksachter deur',
    shortLabel: 'Linksachter',
    fileSlug: 'deur-linksachter',
    description: 'Achterdeur links open met pulserende lopende rode glow',
  },
  {
    id: 'rechtsachter',
    label: 'Rechtsachter deur',
    shortLabel: 'Rechtsachter',
    fileSlug: 'deur-rechtsachter',
    description: 'Achterdeur rechts open met pulserende lopende rode glow',
  },
];

export type GlowColorId = 'red' | 'amber' | 'cyan' | 'white' | 'emerald';

export interface GlowColorOption {
  id: GlowColorId;
  label: string;
  primaryHex: string;
  secondaryHex: string;
  swatch: string;
}

export const GLOW_COLORS: GlowColorOption[] = [
  {
    id: 'red',
    label: 'Rood',
    primaryHex: '#FF1428',
    secondaryHex: '#FF8A94',
    swatch: '#EF4444',
  },
  {
    id: 'amber',
    label: 'Amber',
    primaryHex: '#FF9D00',
    secondaryHex: '#FFF1B8',
    swatch: '#F59E0B',
  },
  {
    id: 'cyan',
    label: 'Cyaan',
    primaryHex: '#00D9FF',
    secondaryHex: '#D6FAFF',
    swatch: '#06B6D4',
  },
  {
    id: 'white',
    label: 'Wit',
    primaryHex: '#DCEBFF',
    secondaryHex: '#FFFFFF',
    swatch: '#E2E8F0',
  },
  {
    id: 'emerald',
    label: 'Groen',
    primaryHex: '#10E88A',
    secondaryHex: '#D1FFE9',
    swatch: '#10B981',
  },
];

export type VideoResolutionId = '4k' | '1080p' | 'square1080';

export interface VideoResolutionOption {
  id: VideoResolutionId;
  label: string;
  width: number;
  height: number;
  bitrate: number;
}

export const VIDEO_RESOLUTIONS: VideoResolutionOption[] = [
  {
    id: '4k',
    label: '4K UHD (3840×2160)',
    width: 3840,
    height: 2160,
    bitrate: 32_000_000,
  },
  {
    id: '1080p',
    label: '1080p HD (1920×1080)',
    width: 1920,
    height: 1080,
    bitrate: 14_000_000,
  },
  {
    id: 'square1080',
    label: 'Vierkant (1080×1080)',
    width: 1080,
    height: 1080,
    bitrate: 12_000_000,
  },
];

export interface ColorPreset {
  id: string;
  label: string;
  hex: string;
}

export const DEFAULT_PLATE_TEXT = 'MAXIMUS';
export const DEFAULT_CAR_COLOR = '#0d1016';
export const DEFAULT_GLOW_COLOR = '#FF1428';
export const DEFAULT_FLOOR_COLOR = '#0d1118';
export const DEFAULT_BG_COLOR = '#0b0e14';

export const CAR_PAINT_PRESETS: ColorPreset[] = [
  { id: 'black', label: 'Saffierzwart', hex: '#0d1016' },
  { id: 'silver', label: 'Zilver', hex: '#9aa4b2' },
  { id: 'white', label: 'Wit', hex: '#e5e9f0' },
  { id: 'graphite', label: 'Antraciet', hex: '#373e4a' },
  { id: 'red', label: 'Rood', hex: '#8f111c' },
  { id: 'blue', label: 'Blauw', hex: '#143366' },
];

export const FLOOR_COLOR_PRESETS: ColorPreset[] = [
  { id: 'showroom-dark', label: 'Donker Studio', hex: '#0d1118' },
  { id: 'asphalt', label: 'Asfalt', hex: '#262b33' },
  { id: 'concrete', label: 'Beton', hex: '#555d69' },
  { id: 'pure-black', label: 'Zwart', hex: '#050608' },
  { id: 'white-studio', label: 'Wit Studio', hex: '#d8dee8' },
];

export type SceneBackdropId =
  | 'transparent'
  | 'studio-dark'
  | 'pure-black'
  | 'chroma-green'
  | 'custom-color';

export const SCENE_BACKDROPS: Array<{
  id: SceneBackdropId;
  label: string;
  hint: string;
}> = [
  {
    id: 'studio-dark',
    label: 'Donker Studio',
    hint: 'Showroom met vloer & subtiele schaduw',
  },
  {
    id: 'transparent',
    label: 'Transparant',
    hint: 'WebM VP9 met echt alfakanaal',
  },
  {
    id: 'pure-black',
    label: 'Puur Zwart',
    hint: 'Diepzwart (#000000) achtergrond',
  },
  {
    id: 'chroma-green',
    label: 'Chroma Green',
    hint: 'Felgroen (#00FF00) voor elke video-editor',
  },
  {
    id: 'custom-color',
    label: 'Eigen kleur',
    hint: 'Vrije achtergrondkleur naar keuze',
  },
];

export const LOOP_DURATIONS = [8, 12, 16, 24] as const;
export type LoopDurationSec = (typeof LOOP_DURATIONS)[number];

export interface VideoExportConfig {
  resolution: VideoResolutionId;
  durationSec: LoopDurationSec;
  fps: 30 | 60;
  backdrop: SceneBackdropId;
}

export interface ExportProgressState {
  active: boolean;
  progress: number;
  label: string;
  batchIndex?: number;
  batchTotal?: number;
}

export function createSingleDoorState(activePart: DoorPartId | null): DoorStateMap {
  return {
    achterbak: activePart === 'achterbak',
    motorkap: activePart === 'motorkap',
    linksvoor: activePart === 'linksvoor',
    rechtsvoor: activePart === 'rechtsvoor',
    linksachter: activePart === 'linksachter',
    rechtsachter: activePart === 'rechtsachter',
  };
}
