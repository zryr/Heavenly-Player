import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  FileCode2,
  Files,
  Film,
  FolderClosed,
  FolderOpen,
  Globe,
  Keyboard,
  Link2,
  ListVideo,
  Magnet,
  Play,
  RefreshCw,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { RawFolderFileEntry } from '../lib/folderLogic';
import { collectEntriesFromDataTransfer } from '../lib/folderStore';
import { formatFileSize, formatTime } from '../lib/format';
import { resolveTablistNavigationIndex } from '../lib/layoutTransitionLogic';
import type { ParsedTorrentMetadata } from '../lib/mediaLinkLogic';
import {
  formatRelativeWatchedTime,
  type RecentlyWatchedItem,
} from '../lib/recentlyWatchedLogic';
import type { RecentFolderRecord } from '../types/player';
import { HeavenlyLogo } from './HeavenlyLogo';

export interface ActiveMagnetInspectState {
  displayName: string;
  infoHash: string;
  rawUri: string;
  trackers: string[];
  webSeeds: string[];
  files?: ParsedTorrentMetadata['files'];
  totalSizeBytes?: number;
}

interface IdleStageProps {
  isDragOver: boolean;
  dragFileCount?: number;
  isMiniPlayer?: boolean;
  recentlyWatched: RecentlyWatchedItem[];
  recentFolders: RecentFolderRecord[];
  folderNotice?: string | null;
  linkError?: string | null;
  torrentBridgeUrl: string;
  inspectedMagnet: ActiveMagnetInspectState | null;
  onOpenFileClick: () => void;
  onOpenFolderClick: () => void;
  onImportMultipleClick: () => void;
  onDropFiles: (files: File[]) => void;
  onDropFolderEntries?: (
    entries: RawFolderFileEntry[],
    rootFolderName?: string,
    subtitleEntries?: RawFolderFileEntry[]
  ) => void;
  onOpenMediaLink: (rawLink: string, fileIndex?: number) => void;
  onOpenTorrentFile: (file: File) => void;
  onPlayResolvedTorrentStream: (streamUrl: string, displayName: string, magnetUri: string) => void;
  onSaveTorrentBridgeUrl: (bridgeTemplate: string) => void;
  onSaveMagnetToContinueWatching: (info: ActiveMagnetInspectState) => void;
  onDismissInspectedMagnet: () => void;
  onOpenRecentlyWatched: (item: RecentlyWatchedItem) => void;
  onOpenContinueCarousel: (initialFileId?: string) => void;
  onRemoveRecentlyWatched: (fileId: string) => void;
  onOpenRecentFolder: (folder: RecentFolderRecord) => void;
  onRemoveRecentFolder: (folderId: string) => void;
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
  proxyHint: string | null;
}

type HomeSourceTab = 'local' | 'link';

/**
 * MoviPlayer-inspired Heavenly Node Home Screen:
 * - Clean 2-zone header (Heavenly Player wordmark + Settings).
 * - Unified Source Hub with a dedicated multi-file drag-and-drop Temporary Playlist zone
 *   plus direct Stream URL / Magnet / .torrent tabs.
 * - Continue Watching showcase displaying exact captured pause/scrub screenshots and
 *   opening the 5-video Continue Watching carousel modal.
 * - Recent Folders reconnection strip when episode folders have been opened.
 */
export const IdleStage: React.FC<IdleStageProps> = ({
  isDragOver,
  dragFileCount = 0,
  isMiniPlayer = false,
  recentlyWatched,
  recentFolders,
  folderNotice,
  linkError,
  torrentBridgeUrl,
  inspectedMagnet,
  onOpenFileClick,
  onOpenFolderClick,
  onImportMultipleClick,
  onDropFiles,
  onDropFolderEntries,
  onOpenMediaLink,
  onOpenTorrentFile,
  onPlayResolvedTorrentStream,
  onSaveTorrentBridgeUrl,
  onSaveMagnetToContinueWatching,
  onDismissInspectedMagnet,
  onOpenRecentlyWatched,
  onOpenContinueCarousel,
  onRemoveRecentlyWatched,
  onOpenRecentFolder,
  onRemoveRecentFolder,
  onOpenShortcuts,
  onOpenSettings,
  proxyHint,
}) => {
  const [sourceTab, setSourceTab] = useState<HomeSourceTab>('local');
  const [linkValue, setLinkValue] = useState('');
  const [bridgeInput, setBridgeInput] = useState(torrentBridgeUrl);
  const [resolvedStreamInput, setResolvedStreamInput] = useState('');
  const [selectedTorrentFileIndex, setSelectedTorrentFileIndex] = useState(0);
  const [isZoneDragOver, setIsZoneDragOver] = useState(false);
  const [zoneDragCount, setZoneDragCount] = useState(0);
  const zoneDragDepthRef = useRef(0);
  const torrentInputRef = useRef<HTMLInputElement | null>(null);
  const sourceTabRefs = useRef<Record<HomeSourceTab, HTMLButtonElement | null>>({
    local: null,
    link: null,
  });

  // Keep bridge input synced if preferences are updated externally
  useEffect(() => {
    setBridgeInput(torrentBridgeUrl);
  }, [torrentBridgeUrl]);

  // Reset selected file index when inspecting a new torrent
  useEffect(() => {
    if (!inspectedMagnet) return;
    const firstVideo = inspectedMagnet.files?.find((f) => f.isVideo);
    setSelectedTorrentFileIndex(firstVideo ? firstVideo.index : 0);
  }, [inspectedMagnet?.infoHash]);

  // Auto-switch to link tab when a torrent/magnet is inspected (e.g. dropped .torrent)
  useEffect(() => {
    if (inspectedMagnet) {
      setSourceTab('link');
    }
  }, [inspectedMagnet]);

  const handleLinkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onOpenMediaLink(linkValue);
  };

  const handleResolvedStreamSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedMagnet || !resolvedStreamInput.trim()) return;
    onPlayResolvedTorrentStream(
      resolvedStreamInput.trim(),
      inspectedMagnet.displayName,
      inspectedMagnet.rawUri
    );
  };

  const activeDropCount = zoneDragCount || dragFileCount;
  const dropHighlighted = isDragOver || isZoneDragOver;

  return (
    <div
      data-testid="home-screen"
      className="relative flex flex-col h-full w-full bg-[#030712] overflow-y-auto hp-scroll"
    >
      {/* Hidden .torrent file picker */}
      <input
        ref={torrentInputRef}
        type="file"
        data-testid="torrent-file-input"
        accept=".torrent,application/x-bittorrent"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            setSourceTab('link');
            onOpenTorrentFile(file);
          }
          e.target.value = '';
        }}
      />

      {/* Minimal top header */}
      <header className="w-full max-w-6xl mx-auto flex items-center justify-between gap-6 px-4 sm:px-6 md:px-8 py-4 pt-safe shrink-0">
        <HeavenlyLogo />
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="home-shortcuts-btn"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="min-h-[44px] min-w-[44px] md:min-h-[38px] md:px-3.5 inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium text-[#CBD5E1] hover:text-[#BAE6FD] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
          >
            <Keyboard className="w-4 h-4" />
            <span className="hidden sm:inline">Shortcuts</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="min-h-[44px] min-w-[44px] md:min-h-[38px] md:px-3.5 inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium text-[#CBD5E1] hover:text-[#BAE6FD] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </header>

      {/* Main theater home container */}
      <main
        className={`w-full max-w-5xl mx-auto flex-1 flex flex-col justify-start sm:justify-center px-3.5 sm:px-6 md:px-8 pt-1 sm:pt-2 gap-4 sm:gap-8 ${
          isMiniPlayer ? 'pb-48 sm:pb-44' : 'pb-12 sm:pb-14'
        }`}
      >
        {/* Hero Source Hub */}
        <section
          aria-label="Open media source"
          className={`w-full rounded-2xl border transition-all duration-200 px-4 sm:px-8 md:px-9 py-4 sm:py-8 ${
            dropHighlighted
              ? 'border-[#38BDF8] bg-[#38BDF8]/10 shadow-[0_0_0_1px_rgba(56,189,248,0.3)]'
              : 'border-[rgba(186,230,253,0.12)] bg-[#0F172A]/90'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-5 pb-3.5 sm:pb-6 border-b border-[rgba(186,230,253,0.10)]">
            <div className="space-y-1.5 sm:space-y-2 max-w-2xl">
              <h1 className="font-display text-xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC] [text-wrap:balance]">
                Play local videos, streams, and magnet links
              </h1>
              <p className="text-xs sm:text-sm text-[#94A3B8] leading-snug sm:leading-relaxed">
                Hardware-accelerated MKV, MP4, WebM, HLS, and DASH playback with styled ASS subtitles, WebGL2 Anime4K shaders, and exact-frame resume memory.
              </p>
            </div>

            {/* Interactive Source Mode Switcher */}
            <div
              role="tablist"
              aria-label="Media input source"
              onKeyDown={(e) => {
                const order: HomeSourceTab[] = ['local', 'link'];
                const nextIdx = resolveTablistNavigationIndex(
                  order.indexOf(sourceTab),
                  order.length,
                  e.key
                );
                if (nextIdx === null) return;
                e.preventDefault();
                const nextTab = order[nextIdx];
                setSourceTab(nextTab);
                sourceTabRefs.current[nextTab]?.focus();
              }}
              className="inline-flex items-center p-1 rounded-xl bg-[#030712]/80 border border-[rgba(186,230,253,0.12)] self-start md:self-auto shrink-0"
            >
              <button
                ref={(el) => {
                  sourceTabRefs.current.local = el;
                }}
                type="button"
                role="tab"
                tabIndex={sourceTab === 'local' ? 0 : -1}
                data-testid="home-tab-local"
                aria-selected={sourceTab === 'local'}
                onClick={() => setSourceTab('local')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  sourceTab === 'local'
                    ? 'bg-[#38BDF8]/18 text-[#BAE6FD] ring-1 ring-inset ring-[#38BDF8]/35'
                    : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#38BDF8]" />
                Local Media
              </button>
              <button
                ref={(el) => {
                  sourceTabRefs.current.link = el;
                }}
                type="button"
                role="tab"
                tabIndex={sourceTab === 'link' ? 0 : -1}
                data-testid="home-tab-link"
                aria-selected={sourceTab === 'link'}
                onClick={() => setSourceTab('link')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  sourceTab === 'link'
                    ? 'bg-[#38BDF8]/18 text-[#BAE6FD] ring-1 ring-inset ring-[#38BDF8]/35'
                    : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
              >
                <Link2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                URL &amp; Magnet
              </button>
            </div>
          </div>

          {/* Local Media Panel with dedicated Multi-File Drag-and-Drop Temporary Playlist Zone */}
          {sourceTab === 'local' && (
            <div
              data-testid="home-local-panel"
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                zoneDragDepthRef.current += 1;
                setIsZoneDragOver(true);
                const count = e.dataTransfer?.items?.length || e.dataTransfer?.files?.length || 0;
                if (count > 0) setZoneDragCount(count);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'copy';
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                zoneDragDepthRef.current = Math.max(0, zoneDragDepthRef.current - 1);
                if (zoneDragDepthRef.current === 0) {
                  setIsZoneDragOver(false);
                  setZoneDragCount(0);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                zoneDragDepthRef.current = 0;
                setIsZoneDragOver(false);
                setZoneDragCount(0);
                const dt = e.dataTransfer;
                collectEntriesFromDataTransfer(dt)
                  .then((res) => {
                    if (res.hasDirectory && onDropFolderEntries) {
                      onDropFolderEntries(
                        res.directoryEntries,
                        res.rootDirectoryName ?? undefined,
                        res.directorySubtitleEntries
                      );
                    } else if (res.looseFiles.length > 0) {
                      onDropFiles(res.looseFiles);
                    }
                  })
                  .catch(() => {
                    const files = Array.from(dt?.files ?? []);
                    if (files.length > 0) onDropFiles(files);
                  });
              }}
              className={`mt-3.5 sm:mt-6 flex flex-col items-center text-center rounded-xl border-2 border-dashed px-3.5 sm:px-5 py-4 sm:py-7 gap-3 sm:gap-4 transition-all duration-200 ${
                dropHighlighted
                  ? 'border-[#38BDF8] bg-[#38BDF8]/12 scale-[1.005]'
                  : 'border-[rgba(186,230,253,0.18)] hover:border-[rgba(56,189,248,0.4)] bg-[#030712]/50'
              }`}
            >
              <div
                data-testid="home-drop-zone"
                className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl border flex items-center justify-center transition-all duration-200 ${
                  dropHighlighted
                    ? 'bg-[#38BDF8]/22 border-[#38BDF8]/50 text-[#BAE6FD] scale-105'
                    : 'bg-[#38BDF8]/12 border-[#38BDF8]/25 text-[#38BDF8]'
                }`}
              >
                {activeDropCount > 1 ? (
                  <ListVideo className="w-5 h-5" />
                ) : (
                  <Upload className="w-5 h-5" />
                )}
              </div>

              <div className="space-y-1 sm:space-y-1.5 max-w-xl">
                <p
                  data-testid="home-drop-zone-heading"
                  className="text-xs sm:text-sm font-semibold text-[#F8FAFC]"
                >
                  {dropHighlighted
                    ? activeDropCount > 1
                      ? `Drop ${activeDropCount} files to create a Temporary Playlist`
                      : 'Drop video files or a .torrent to play immediately'
                    : 'Drop one or multiple video files to start playing or build a Temporary Playlist'}
                </p>
                <p className="text-[11px] sm:text-xs text-[#94A3B8] leading-snug sm:leading-relaxed [text-wrap:balance]">
                  Dropping multiple videos creates a temporary playlist, or open/drop a show folder to scan subfolders and group seasons automatically. Supports MKV · MP4 · WebM · MOV · AVI · TS · .torrent privately on-device.
                </p>
              </div>

              <div className="mt-0.5 sm:mt-1 w-full sm:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2 sm:gap-2.5">
                <button
                  type="button"
                  data-testid="home-open-file-btn"
                  onClick={onOpenFileClick}
                  className="min-h-[44px] sm:min-h-[46px] px-7 py-2.5 rounded-xl bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] active:scale-[0.985] text-[#030712] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-all duration-150 shadow-lg shadow-black/40 whitespace-nowrap"
                >
                  <FolderOpen className="w-4 h-4" />
                  Open File
                </button>

                <div className="grid grid-cols-2 sm:contents gap-2">
                  <button
                    type="button"
                    data-testid="import-multi-files-btn"
                    onClick={onImportMultipleClick}
                    className="col-span-2 sm:col-span-1 min-h-[44px] px-4 rounded-xl bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.14)] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Files className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Queue Multiple Files
                  </button>

                  <button
                    type="button"
                    data-testid="open-folder-btn"
                    onClick={onOpenFolderClick}
                    className="min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.14)] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <FolderClosed className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Open Folder
                  </button>

                  <button
                    type="button"
                    data-testid="open-torrent-btn"
                    onClick={() => torrentInputRef.current?.click()}
                    className="min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.14)] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Magnet className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Open .torrent
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Stream URL & Magnet Panel */}
          {sourceTab === 'link' && (
            <div data-testid="home-link-panel" className="mt-6 space-y-4">
              <form onSubmit={handleLinkSubmit} className="space-y-3">
                <label
                  htmlFor="home-media-link-input"
                  className="block text-xs font-medium text-[#CBD5E1]"
                >
                  Paste a video URL (.mp4, .mkv, .webm, .m3u8, .mpd) or a magnet:? link
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="relative flex-1 min-w-0">
                    <Globe className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="home-media-link-input"
                      data-testid="home-link-input"
                      type="text"
                      value={linkValue}
                      onChange={(e) => setLinkValue(e.target.value)}
                      placeholder="https://example.com/video.mp4 or magnet:?xt=urn:btih:…"
                      className="w-full h-12 pl-10 pr-3.5 rounded-xl bg-[#030712] border border-[rgba(186,230,253,0.16)] focus:border-[#38BDF8] text-sm text-[#F8FAFC] placeholder:text-[#64748B] outline-none transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="home-link-submit-btn"
                    className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Load Stream
                  </button>
                  <button
                    type="button"
                    data-testid="home-link-torrent-btn"
                    onClick={() => torrentInputRef.current?.click()}
                    className="min-h-[48px] px-4 rounded-xl bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.14)] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <FileCode2 className="w-4 h-4 text-[#38BDF8]" />
                    .torrent File
                  </button>
                </div>

                <p className="text-xs text-[#94A3B8]">
                  Direct HTTPS media and HLS/DASH manifests stream natively via MoviPlayer. Magnet links and .torrent files support HTTP WebSeeds or an optional local stream bridge (e.g. TorrServer).
                </p>
              </form>

              {linkError && (
                <p
                  role="alert"
                  data-testid="home-link-error"
                  className="text-xs text-rose-200 bg-rose-500/12 border border-rose-400/30 rounded-xl px-3.5 py-2.5"
                >
                  {linkError}
                </p>
              )}

              {/* Parsed Magnet / .torrent Inspector Card */}
              {inspectedMagnet && (
                <div
                  data-testid="magnet-inspector-card"
                  className="rounded-xl bg-[#030712]/75 border border-[#38BDF8]/30 p-4 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <Magnet className="w-4 h-4 text-[#38BDF8] shrink-0" />
                        <h3
                          data-testid="magnet-inspector-title"
                          className="text-sm font-semibold text-[#F8FAFC] truncate"
                        >
                          {inspectedMagnet.displayName}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                        <span className="font-mono text-[#BAE6FD]">
                          BTIH {inspectedMagnet.infoHash.slice(0, 14)}…
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {inspectedMagnet.trackers.length}{' '}
                          {inspectedMagnet.trackers.length === 1 ? 'tracker' : 'trackers'}
                        </span>
                        {inspectedMagnet.totalSizeBytes ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatFileSize(inspectedMagnet.totalSizeBytes)}</span>
                          </>
                        ) : null}
                        {inspectedMagnet.webSeeds.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#38BDF8]">
                              {inspectedMagnet.webSeeds.length} HTTP WebSeed available
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onDismissInspectedMagnet}
                      aria-label="Dismiss torrent inspector"
                      className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Video files listed inside a parsed .torrent */}
                  {inspectedMagnet.files && inspectedMagnet.files.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-[#CBD5E1]">
                        Files in torrent ({inspectedMagnet.files.length})
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1 pr-1 hp-scroll">
                        {inspectedMagnet.files.slice(0, 12).map((f) => (
                          <button
                            key={f.index}
                            type="button"
                            onClick={() => setSelectedTorrentFileIndex(f.index)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors ${
                              selectedTorrentFileIndex === f.index
                                ? 'bg-[#38BDF8]/15 text-[#BAE6FD] border border-[#38BDF8]/35'
                                : 'bg-[#0F172A]/80 text-[#CBD5E1] border border-transparent hover:border-[rgba(186,230,253,0.14)]'
                            }`}
                          >
                            <span className="truncate">{f.path}</span>
                            <span className="font-mono text-[11px] text-[#94A3B8] shrink-0">
                              {formatFileSize(f.sizeBytes)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Direct HTTP WebSeed quick play if present */}
                  {inspectedMagnet.webSeeds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="magnet-play-webseed-btn"
                        onClick={() =>
                          onPlayResolvedTorrentStream(
                            inspectedMagnet.webSeeds[0],
                            inspectedMagnet.displayName,
                            inspectedMagnet.rawUri
                          )
                        }
                        className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Stream via HTTP WebSeed
                      </button>
                    </div>
                  )}

                  {/* Honest browser P2P explanation + Stream Bridge / Resolved URL form */}
                  <div className="space-y-3 pt-2 border-t border-[rgba(186,230,253,0.10)]">
                    <p className="text-xs text-[#94A3B8] leading-relaxed">
                      Web browsers cannot open raw TCP/UDP BitTorrent sockets directly. To play this torrent inside Heavenly Player, connect a local or remote HTTP stream bridge (such as TorrServer or WebTorrent HTTP) or paste a resolved stream URL below.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {/* Optional saved HTTP Stream Bridge */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="torrent-bridge-input"
                          className="block text-[11px] font-medium text-[#CBD5E1]"
                        >
                          Torrent HTTP Bridge template (saved locally)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            id="torrent-bridge-input"
                            data-testid="torrent-bridge-input"
                            type="text"
                            value={bridgeInput}
                            onChange={(e) => setBridgeInput(e.target.value)}
                            placeholder="http://127.0.0.1:8090/stream?link={magnet}&index={index}"
                            className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
                          />
                          <button
                            type="button"
                            data-testid="save-torrent-bridge-btn"
                            onClick={() => {
                              onSaveTorrentBridgeUrl(bridgeInput);
                              if (bridgeInput.trim()) {
                                onOpenMediaLink(inspectedMagnet.rawUri, selectedTorrentFileIndex);
                              }
                            }}
                            className="min-h-[36px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#38BDF8]/20 text-xs font-medium text-[#BAE6FD] whitespace-nowrap shrink-0 transition-colors"
                          >
                            Save &amp; Play
                          </button>
                        </div>
                      </div>

                      {/* Direct resolved HTTP/HLS stream link */}
                      <form onSubmit={handleResolvedStreamSubmit} className="space-y-1.5">
                        <label
                          htmlFor="resolved-stream-input"
                          className="block text-[11px] font-medium text-[#CBD5E1]"
                        >
                          Or paste a resolved HTTP/HLS stream link
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            id="resolved-stream-input"
                            data-testid="resolved-stream-input"
                            type="text"
                            value={resolvedStreamInput}
                            onChange={(e) => setResolvedStreamInput(e.target.value)}
                            placeholder="https://…/stream.mkv or .m3u8"
                            className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
                          />
                          <button
                            type="submit"
                            className="min-h-[36px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#38BDF8]/20 text-xs font-medium text-[#BAE6FD] whitespace-nowrap shrink-0 transition-colors"
                          >
                            Play
                          </button>
                        </div>
                      </form>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="save-magnet-continue-btn"
                        onClick={() => onSaveMagnetToContinueWatching(inspectedMagnet)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Clock className="w-3.5 h-3.5 text-[#38BDF8]" />
                        Save to Continue Watching
                      </button>
                      <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                        Selected file index: #{selectedTorrentFileIndex}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {folderNotice && (
            <p
              role="status"
              data-testid="home-folder-notice"
              className="mt-5 text-xs text-[#BAE6FD] bg-[#38BDF8]/10 border border-[#38BDF8]/25 rounded-xl px-3.5 py-2.5 leading-relaxed"
            >
              {folderNotice}
            </p>
          )}

          {proxyHint && (
            <p className="mt-5 text-xs text-[#BAE6FD]/85 border-t border-[rgba(186,230,253,0.10)] pt-4 leading-relaxed">
              {proxyHint}
            </p>
          )}
        </section>

        {/* Continue Watching Showcase (exact captured pause/scrub screenshots + 5-video Carousel trigger) */}
        <section
          data-testid="recently-watched-section"
          aria-label="Continue Watching"
          className="w-full space-y-3.5"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#38BDF8]" />
              <h2 className="font-display text-base font-semibold text-[#F8FAFC] tracking-tight">
                Continue Watching
              </h2>
            </div>

            <div className="flex items-center gap-3">
              {recentlyWatched.length > 0 && (
                <button
                  type="button"
                  data-testid="open-continue-carousel-btn"
                  onClick={() => onOpenContinueCarousel(recentlyWatched[0]?.record.fileId)}
                  className="min-h-[32px] px-3 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] border border-[rgba(186,230,253,0.14)] hover:border-[#38BDF8]/40 text-xs font-medium text-[#BAE6FD] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Play className="w-3 h-3 text-[#38BDF8] fill-current" />
                  Quick Resume ({recentlyWatched.length})
                </button>
              )}
              {recentlyWatched.length === 0 && (
                <span className="text-xs text-[#94A3B8] font-mono tabular-nums">
                  No saved sessions yet
                </span>
              )}
            </div>
          </div>

          {recentlyWatched.length === 0 ? (
            <div
              data-testid="continue-watching-empty"
              className="rounded-2xl border border-[rgba(186,230,253,0.10)] bg-[#0F172A]/60 px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <p className="text-sm font-medium text-[#E2E8F0]">
                  Your exact playback spot and scene frame will appear here
                </p>
                <p className="text-xs text-[#94A3B8]">
                  Pause or leave any video and Heavenly Player automatically captures the frame you were watching so you can pick up right where you left off.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
              {recentlyWatched.map((item) => {
                const { record, title, subtitle, progressPct } = item;
                const sourceLabel =
                  record.sourceKind === 'url'
                    ? 'Stream URL'
                    : record.sourceKind === 'magnet'
                      ? 'Magnet'
                      : 'Local file';

                return (
                  <div
                    key={record.fileId}
                    data-testid={`recently-watched-card-${record.fileId}`}
                    className="group relative flex flex-col rounded-xl overflow-hidden bg-[#0F172A]/90 border border-[rgba(186,230,253,0.12)] hover:border-[#38BDF8]/55 transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-[0_12px_28px_rgba(3,7,18,0.55)]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenRecentlyWatched(item)}
                      aria-label={`Continue ${title} from ${formatTime(record.positionSec)}`}
                      className="text-left flex-1 flex flex-col rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8]/85"
                    >
                      {/* Captured exact-spot 16:9 frame */}
                      <div className="relative w-full aspect-video bg-[#030712] overflow-hidden flex items-center justify-center">
                        {record.thumbnailDataUrl ? (
                          <img
                            src={record.thumbnailDataUrl}
                            alt={`Saved scene from ${title}`}
                            data-testid="recently-watched-thumb"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-1 text-[#475569]">
                            {record.sourceKind === 'magnet' ? (
                              <Magnet className="w-6 h-6 text-[#38BDF8]/65" />
                            ) : record.sourceKind === 'url' ? (
                              <Globe className="w-6 h-6 text-[#38BDF8]/65" />
                            ) : (
                              <Film className="w-6 h-6 text-[#38BDF8]/65" />
                            )}
                            <span className="text-[11px] text-[#64748B]">{sourceLabel}</span>
                          </div>
                        )}

                        {/* Hover play scrim */}
                        <div className="absolute inset-0 bg-[#030712]/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <div className="w-10 h-10 rounded-full bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] flex items-center justify-center shadow-lg">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </div>
                        </div>

                        {/* Time readout over bottom scrim */}
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#030712]/90 font-mono text-[10px] tabular-nums text-[#BAE6FD]">
                          {record.completed
                            ? 'Watched'
                            : record.durationSec > 0
                              ? `${formatTime(record.positionSec)} / ${formatTime(record.durationSec)}`
                              : formatTime(record.positionSec)}
                        </span>

                        {/* Sky blue progress hairline */}
                        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-[#1E293B]/90">
                          <div
                            style={{ width: `${record.completed ? 100 : progressPct}%` }}
                            className="h-full bg-[#38BDF8]"
                          />
                        </div>
                      </div>

                      {/* Clean unboxed metadata */}
                      <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                        <div>
                          <div
                            title={record.fileName}
                            className="text-xs font-semibold text-[#F8FAFC] truncate group-hover:text-[#BAE6FD] transition-colors"
                          >
                            {title}
                          </div>
                          {subtitle && (
                            <div className="text-[11px] text-[#38BDF8] truncate mt-0.5">
                              {subtitle}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#94A3B8] pt-1">
                          <span className="truncate">
                            {sourceLabel} · {formatRelativeWatchedTime(record.updatedAt)}
                          </span>
                          {record.durationSec > 0 && (
                            <span className="font-mono tabular-nums shrink-0 ml-1">
                              {progressPct}%
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {/* Subtle remove button (accessible touch hit target on mobile) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveRecentlyWatched(record.fileId);
                      }}
                      aria-label={`Remove ${title} from Continue Watching`}
                      className="absolute top-1.5 right-1.5 min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px] rounded-lg sm:rounded-md bg-[#030712]/80 hover:bg-rose-500/80 text-[#CBD5E1] hover:text-white flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity"
                    >
                      <X className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Compact Recent Folders section */}
        {recentFolders.length > 0 && (
          <section
            data-testid="recent-folders-section"
            aria-label="Recent folders"
            className="w-full rounded-2xl border border-[rgba(186,230,253,0.10)] bg-[#0F172A]/85 p-4 sm:p-5 text-left space-y-3"
          >
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-sm font-semibold text-[#F8FAFC]">
                Recent Folders
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                {recentFolders.length} saved
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {recentFolders.map((folder) => (
                <div
                  key={folder.id}
                  data-testid={`recent-folder-row-${folder.id}`}
                  className="flex items-center justify-between gap-2.5 rounded-xl bg-[#030712]/55 border border-[rgba(186,230,253,0.08)] px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-[#F8FAFC] truncate">
                      {folder.label}
                    </div>
                    <div className="text-[11px] text-[#94A3B8] truncate mt-0.5">
                      {folder.fileCount} {folder.fileCount === 1 ? 'episode' : 'episodes'}
                      {folder.lastPlayedFileName ? ` · Last: ${folder.lastPlayedFileName}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenRecentFolder(folder)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#38BDF8]/20 text-xs font-medium text-[#BAE6FD] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3 h-3" />
                      {folder.hasPersistentHandle ? 'Reconnect' : 'Reimport'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveRecentFolder(folder.id)}
                      aria-label={`Remove ${folder.label} from recent folders`}
                      className="min-h-[34px] min-w-[34px] rounded-lg bg-[#1E293B] hover:bg-rose-500/20 text-[#94A3B8] hover:text-rose-200 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
