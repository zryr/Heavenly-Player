import React from 'react';
import {
  Battery,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  BatteryWarning,
} from 'lucide-react';

interface BatteryOverlayProps {
  visible: boolean;
  controlsVisible: boolean;
  levelPct: number | null;
  charging: boolean;
}

/**
 * Minimal battery charge indicator rendered in the top-right corner of the video stage
 * strictly when in full-screen or full-window mode, fed by App's Web Battery Status API state.
 * Gracefully hides when `navigator.getBattery()` is unsupported or unavailable.
 */
export const BatteryOverlay: React.FC<BatteryOverlayProps> = ({
  visible,
  controlsVisible,
  levelPct,
  charging,
}) => {
  if (!visible || levelPct === null) return null;

  const isCritical = !charging && levelPct <= 15;
  const isLow = !charging && levelPct <= 25;

  const renderIcon = () => {
    if (charging) return <BatteryCharging className="w-4 h-4 text-[#38BDF8]" />;
    if (isCritical) return <BatteryWarning className="w-4 h-4 text-rose-400" />;
    if (levelPct <= 30) return <BatteryLow className="w-4 h-4 text-amber-300" />;
    if (levelPct <= 70) return <BatteryMedium className="w-4 h-4 text-[#BAE6FD]" />;
    if (levelPct > 70) return <BatteryFull className="w-4 h-4 text-[#38BDF8]" />;
    return <Battery className="w-4 h-4 text-[#BAE6FD]" />;
  };

  return (
    <div
      data-testid="battery-overlay"
      data-battery-level={levelPct}
      data-battery-charging={charging ? 'true' : 'false'}
      aria-label={`Battery ${levelPct}%${charging ? ', charging' : ''}`}
      className={`pointer-events-none absolute right-4 z-25 pr-safe transition-all duration-200 ${
        controlsVisible ? 'top-14 opacity-95' : 'top-3.5 opacity-65'
      }`}
    >
      <div
        className={`inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A]/85 backdrop-blur-md border px-2.5 py-1 text-[11px] font-mono tabular-nums shadow-lg ${
          isCritical
            ? 'border-rose-400/40 text-rose-200'
            : isLow
              ? 'border-amber-300/35 text-amber-100'
              : 'border-[rgba(186,230,253,0.16)] text-[#E2E8F0]'
        }`}
      >
        {renderIcon()}
        <span>{levelPct}%</span>
      </div>
    </div>
  );
};
