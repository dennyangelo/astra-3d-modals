import { useState } from 'react';
import { Car } from 'lucide-react';
import { CarIconItem, ExportEffect, getPreviewFilterCss } from '../data/icons';

interface IconImageProps {
  icon: CarIconItem;
  effect?: ExportEffect;
  paddingPct?: number;
  animate?: boolean;
  className?: string;
}

export function IconImage({
  icon,
  effect = 'none',
  paddingPct = 0,
  animate = false,
  className = '',
}: IconImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 text-slate-400 ${className}`}
      >
        <Car className="w-10 h-10 text-slate-500" aria-hidden="true" />
        <span className="text-xs font-medium">{icon.title}</span>
      </div>
    );
  }

  const scaleFactor = Math.max(0.6, 1 - (paddingPct * 2) / 100);

  return (
    <div
      className={`relative flex items-center justify-center w-full h-full select-none ${className}`}
    >
      <img
        src={icon.src}
        alt={`Zwarte Opel Astra J — ${icon.title} (3D transparant PNG-icoon)`}
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setFailed(true)}
        style={{
          filter: getPreviewFilterCss(effect),
          transform: `scale(${scaleFactor})`,
        }}
        className={`w-full h-full object-contain transition-[transform,filter] duration-200 ease-out ${
          animate ? 'animate-float-car' : ''
        }`}
      />
    </div>
  );
}
