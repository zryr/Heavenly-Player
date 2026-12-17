import React from 'react';
import { warmthGain } from '../lib/colorPresetLogic';
import type { VideoColorSettings } from '../types/player';

export function VideoColorTransfer({ id, color }: {
  id: string;
  color: Pick<VideoColorSettings, 'gamma' | 'warmth'>;
}) {
  const exponent = 1 / Math.max(0.25, color.gamma);
  const gain = warmthGain(color.warmth);
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute w-0 h-0 overflow-hidden" focusable="false">
      <defs>
        <filter id={id} colorInterpolationFilters="sRGB" x="0%" y="0%" width="100%" height="100%">
          <feComponentTransfer>
            <feFuncR type="gamma" amplitude={1 + gain} exponent={exponent} />
            <feFuncG type="gamma" amplitude="1" exponent={exponent} />
            <feFuncB type="gamma" amplitude={1 - gain} exponent={exponent} />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}
