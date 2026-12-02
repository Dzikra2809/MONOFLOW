import React from 'react';

export const Logo: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`flex items-center gap-2 select-none ${className}`}>
    <img
      src="/monoflow-icon.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className="h-8 w-8 shrink-0 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
    />
    <img
      src="/monoflow-logo.png"
      alt="MONOFLOW"
      draggable={false}
      className="h-7 w-auto max-w-[136px] object-contain drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
    />
  </div>
);
