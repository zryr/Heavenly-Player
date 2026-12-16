import React from 'react';

interface HeavenlyLogoProps {
  compact?: boolean;
}

export const HeavenlyLogo: React.FC<HeavenlyLogoProps> = ({ compact = false }) => {
  const gradId = compact ? 'hn-logo-compact' : 'hn-logo-full';
  return (
    <div className="inline-flex items-center gap-2.5 select-none shrink-0">
      <svg
        width={compact ? 22 : 28}
        height={compact ? 22 : 28}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={gradId} x1="25" y1="17" x2="48" y2="45" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#60A5FA" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="#0F172A" />
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="14"
          stroke="#38BDF8"
          strokeOpacity="0.45"
          strokeWidth="2.5"
        />
        <path
          d="M25 19.5C25 17.8 26.9 16.8 28.3 17.7L46.3 29.2C47.6 30.0 47.6 32.0 46.3 32.8L28.3 44.3C26.9 45.2 25 44.2 25 42.5V19.5Z"
          fill={`url(#${gradId})`}
        />
        <path
          d="M16 20V44"
          stroke="#BAE6FD"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />
      </svg>
      <span
        className={`font-display font-semibold tracking-tight text-[#F8FAFC] whitespace-nowrap ${
          compact ? 'text-sm' : 'text-lg'
        }`}
      >
        Heavenly <span className="text-[#BAE6FD]">Player</span>
      </span>
    </div>
  );
};
