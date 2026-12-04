import React from 'react';
import type { TzProviderKey } from '../lib/tanzaniaProviders';

interface ProviderBadgeProps {
  provider: TzProviderKey;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export function ProviderBadge({ provider, size = 'md', className = '' }: ProviderBadgeProps) {
  const sizeClasses = {
    sm: 'w-7 h-7 rounded-lg text-xs',
    md: 'w-10 h-10 rounded-xl text-sm',
    lg: 'w-12 h-12 rounded-xl text-base',
    xl: 'w-14 h-14 rounded-2xl text-lg',
  }[size];

  if (provider === 'airtel') {
    return (
      <div
        className={`flex shrink-0 items-center justify-center bg-[#E40000] text-white shadow-xs ${sizeClasses} ${className}`}
        title="Airtel Money"
      >
        <svg viewBox="0 0 40 40" className="w-3/5 h-3/5 fill-current" aria-hidden="true">
          {/* Authentic Airtel Wave Emblem */}
          <path d="M20 4C11.163 4 4 11.163 4 20c0 4.148 1.579 7.928 4.184 10.772.355.388.96.42 1.353.072l2.365-2.096c.404-.358.423-.978.043-1.36-1.843-1.854-2.945-4.382-2.945-7.388 0-5.523 4.477-10 10-10 5.523 0 10 4.477 10 10 0 3.006-1.102 5.534-2.945 7.388-.38.382-.361 1.002.043 1.36l2.365 2.096c.393.348.998.316 1.353-.072C34.421 27.928 36 24.148 36 20 36 11.163 28.837 4 20 4z" />
          <circle cx="20" cy="20" r="5" />
        </svg>
      </div>
    );
  }

  if (provider === 'vodacom') {
    return (
      <div
        className={`flex shrink-0 items-center justify-center bg-[#E60000] text-white shadow-xs ${sizeClasses} ${className}`}
        title="Vodacom M-Pesa"
      >
        <svg viewBox="0 0 40 40" className="w-3/5 h-3/5 fill-current" aria-hidden="true">
          {/* Vodacom / M-Pesa Emblem */}
          <circle cx="20" cy="20" r="14" fill="none" stroke="currentColor" strokeWidth="4" />
          <path d="M14 26V14l6 8 6-8v12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }

  if (provider === 'tigo') {
    return (
      <div
        className={`flex shrink-0 items-center justify-center bg-[#00377B] text-white shadow-xs ${sizeClasses} ${className}`}
        title="Tigo Pesa"
      >
        <svg viewBox="0 0 40 40" className="w-3/5 h-3/5 fill-current" aria-hidden="true">
          {/* Tigo Emblem */}
          <path d="M11 13h18v4.5H22.5V27h-5V17.5H11V13z" />
          <circle cx="29" cy="25" r="2.5" fill="#FFE600" />
        </svg>
      </div>
    );
  }

  if (provider === 'halotel') {
    return (
      <div
        className={`flex shrink-0 items-center justify-center bg-[#FF6600] text-white shadow-xs ${sizeClasses} ${className}`}
        title="Halopesa (Halotel)"
      >
        <svg viewBox="0 0 40 40" className="w-3/5 h-3/5 fill-current" aria-hidden="true">
          {/* Halotel Emblem */}
          <path d="M12 14v12h4v-4.5h8V26h4V14h-4v4.5h-8V14h-4z" />
        </svg>
      </div>
    );
  }

  // Malipo PayWay / Generic
  return (
    <div
      className={`flex shrink-0 items-center justify-center bg-[#1B2023] border border-[#9CE800]/40 text-[#9CE800] font-black ${sizeClasses} ${className}`}
      title="Malipo PayWay"
    >
      <span className="font-mono text-xs tracking-tighter">MP</span>
    </div>
  );
}
