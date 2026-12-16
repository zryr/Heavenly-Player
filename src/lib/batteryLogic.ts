export interface BatteryManagerLike extends EventTarget {
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
  level: number; // 0.0 to 1.0
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

export interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<BatteryManagerLike>;
}

export interface BatteryStatusReading {
  levelPct: number;
  charging: boolean;
}

/**
 * Normalizes a raw Web Battery Status API reading into a clamped 0-100 percentage
 * and boolean charging state. Returns null if the reported level is non-finite.
 */
export function normalizeBatteryReading(
  level: number,
  charging: boolean
): BatteryStatusReading | null {
  if (typeof level !== 'number' || !Number.isFinite(level)) {
    return null;
  }
  const clamped = Math.max(0, Math.min(1, level));
  return {
    levelPct: Math.round(clamped * 100),
    charging: Boolean(charging),
  };
}
