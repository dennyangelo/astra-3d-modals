export type IconId =
  | 'achterbak-open'
  | 'motorkap-open'
  | 'deur-linksvoor'
  | 'deur-rechtsvoor'
  | 'deur-linksachter'
  | 'deur-rechtsachter';

export type IconCategory = 'deuren' | 'kleppen';

export interface CarIconItem {
  id: IconId;
  title: string;
  shortLabel: string;
  subtitle: string;
  fileName: string;
  src: string;
  angleLabel: string;
  category: IconCategory;
  dashboardAlertText: string;
}

export const CAR_ICONS: CarIconItem[] = [
  {
    id: 'achterbak-open',
    title: 'Achterbak open',
    shortLabel: 'Achterbak',
    subtitle: 'Achterklep volledig geopend op gasveren met warme kofferbakverlichting.',
    fileName: 'achterbak-open.png',
    src: '/icons/achterbak-open.png',
    angleLabel: '3/4 achterkant',
    category: 'kleppen',
    dashboardAlertText: 'Achterklep staat open',
  },
  {
    id: 'motorkap-open',
    title: 'Motorkap open',
    shortLabel: 'Motorkap',
    subtitle: 'Motorkap omhoog in 3D-perspectief met gestileerde motorruimte zichtbaar.',
    fileName: 'motorkap-open.png',
    src: '/icons/motorkap-open.png',
    angleLabel: '3/4 voorkant',
    category: 'kleppen',
    dashboardAlertText: 'Motorkap staat open',
  },
  {
    id: 'deur-linksvoor',
    title: 'Linksvoor deur open',
    shortLabel: 'Linksvoor',
    subtitle: 'Bestuurdersdeur (links voor) geopend met warme interieurgloed.',
    fileName: 'deur-linksvoor.png',
    src: '/icons/deur-linksvoor.png',
    angleLabel: '3/4 linkerkant',
    category: 'deuren',
    dashboardAlertText: 'Bestuurdersdeur open',
  },
  {
    id: 'deur-rechtsvoor',
    title: 'Rechtsvoor deur open',
    shortLabel: 'Rechtsvoor',
    subtitle: 'Passagiersdeur (rechts voor) geopend, gespiegeld in exact dezelfde 3D-stijl.',
    fileName: 'deur-rechtsvoor.png',
    src: '/icons/deur-rechtsvoor.png',
    angleLabel: '3/4 rechterkant',
    category: 'deuren',
    dashboardAlertText: 'Passagiersdeur open',
  },
  {
    id: 'deur-linksachter',
    title: 'Linksachter deur open',
    shortLabel: 'Linksachter',
    subtitle: 'Achterdeur links geopend met zicht op de achterbank; voordeur gesloten.',
    fileName: 'deur-linksachter.png',
    src: '/icons/deur-linksachter.png',
    angleLabel: '3/4 linkerkant',
    category: 'deuren',
    dashboardAlertText: 'Achterdeur links open',
  },
  {
    id: 'deur-rechtsachter',
    title: 'Rechtsachter deur open',
    shortLabel: 'Rechtsachter',
    subtitle: 'Achterdeur rechts geopend met zicht op de achterbank; voordeur gesloten.',
    fileName: 'deur-rechtsachter.png',
    src: '/icons/deur-rechtsachter.png',
    angleLabel: '3/4 rechterkant',
    category: 'deuren',
    dashboardAlertText: 'Achterdeur rechts open',
  },
];

export const EXPORT_SIZES = [128, 256, 512, 1024] as const;
export type ExportSize = (typeof EXPORT_SIZES)[number];

export type ExportEffect = 'none' | 'shadow' | 'rim-silver' | 'rim-amber';

export interface ExportOptions {
  size: ExportSize;
  paddingPct: number;
  effect: ExportEffect;
}

export const EFFECT_OPTIONS: Array<{
  id: ExportEffect;
  label: string;
  description: string;
}> = [
  {
    id: 'none',
    label: 'Puur transparant',
    description: 'Alleen de vrijstaande zwarte auto zonder extra schaduw of gloed.',
  },
  {
    id: 'shadow',
    label: 'Zachte 3D-schaduw',
    description: 'Subtiele zwevende schaduw onder de auto voor lichte interfaces.',
  },
  {
    id: 'rim-silver',
    label: 'Zilveren randgloed',
    description: 'Zorgt dat de zwarte lak extra helder afsteekt op donkere dashboards.',
  },
  {
    id: 'rim-amber',
    label: 'Warme amber gloed',
    description: 'Subtiele waarschuwingsgloed passend bij open deuren of kleppen.',
  },
];

export function getPreviewFilterCss(effect: ExportEffect): string {
  switch (effect) {
    case 'shadow':
      return 'drop-shadow(0 14px 18px rgba(0, 0, 0, 0.55))';
    case 'rim-silver':
      return 'drop-shadow(0 0 12px rgba(226, 232, 240, 0.42)) drop-shadow(0 8px 14px rgba(0, 0, 0, 0.5))';
    case 'rim-amber':
      return 'drop-shadow(0 0 14px rgba(245, 158, 11, 0.48)) drop-shadow(0 8px 14px rgba(0, 0, 0, 0.5))';
    case 'none':
    default:
      return 'none';
  }
}
