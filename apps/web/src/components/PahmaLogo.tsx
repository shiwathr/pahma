import React from 'react';

interface Props {
  compact?: boolean;
  dark?: boolean;
}

export const PahmaLogo: React.FC<Props> = ({ compact = false }) => {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="w-9 h-9 rounded-xl bg-forest-800 border border-forest-600/50 shadow-sm flex items-center justify-center shrink-0">
        <svg viewBox="0 0 64 64" className="w-6 h-6" fill="none" aria-hidden="true">
          <path d="M6 48C16 42 26 41 34 45C42 49 50 47 58 41" stroke="#64A98B" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M10 44L25 18L34 32L42 22L54 44H10Z" fill="#2C6A50" stroke="#E3F2EB" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M25 18L20 26L25 28L29 24L25 18Z" fill="#F4F1EA" />
          <path d="M42 22L38 28L42 30L46 27L42 22Z" fill="#F4F1EA" />
          <circle cx="46" cy="14" r="4" fill="#B85D3B" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight min-w-0">
          <div className="flex items-baseline gap-1.5">
            <span className="font-bold tracking-wider text-forest-900 dark:text-stonehill-50 text-sm">PAHMA</span>
            <span className="text-[11px] font-medium text-terracotta-600 dark:text-terracotta-400 truncate">पहाडी मानचित्र</span>
          </div>
          <p className="text-[10px] text-stonehill-600 dark:text-forest-300/80 truncate">Eastern Himalayan Open Atlas</p>
        </div>
      )}
    </div>
  );
};
