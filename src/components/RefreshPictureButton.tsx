import React from 'react';
import { RefreshCw } from 'lucide-react';

export function RefreshPictureButton({ disabled, onRefresh }: { disabled?: boolean; onRefresh: () => void }) {
  return (
    <button
      type="button"
      data-testid="refresh-picture-btn"
      disabled={disabled}
      className="w-full flex items-center gap-3 rounded-xl border border-slate-400/20 bg-slate-950/50 px-3 py-2.5 text-left text-sm text-slate-50 hover:bg-slate-800 disabled:opacity-40"
      onClick={onRefresh}
    >
      <RefreshCw className="w-4 h-4 shrink-0 text-sky-400" />
      <span>
        <span className="block font-medium">Refresh picture</span>
        <span className="block text-xs text-slate-400 mt-0.5">
          Black screen? Reopen here with shaders and the visualizer off. Colors switch to Original.
        </span>
      </span>
    </button>
  );
}
