import React from 'react';
import { FolderOpen, RefreshCw } from 'lucide-react';

export function RefreshPictureButton({ disabled, onRefresh, onReload }: {
  disabled?: boolean;
  onRefresh: () => void;
  onReload?: () => void;
}) {
  return (
    <div className="space-y-1.5">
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
            Rebuild the player at this position with effects off.
          </span>
        </span>
      </button>
      {onReload && (
        <button
          type="button"
          data-testid="reload-reimport-btn"
          className="w-full flex items-center gap-3 rounded-xl border border-sky-400/20 bg-sky-400/10 hover:bg-sky-400/20 px-3 py-2.5 text-left text-sm text-sky-100"
          onClick={onReload}
        >
          <FolderOpen className="w-4 h-4 shrink-0 text-sky-400" />
          <span>
            <span className="block font-medium">Reload &amp; reimport</span>
            <span className="block text-xs text-slate-300 mt-0.5">
              Still black? Save your place and reload the page. Choose the folder or file again.
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
