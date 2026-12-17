import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Film,
  FolderOpen,
  Layers,
  LayoutGrid,
  List,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  sharedAnimeEpisodePosterFetcher,
  type AnimeEpisodePosterFetcher,
} from '../../engine/animeEpisodePosterFetcher';
import {
  sharedEpisodePosterSampler,
  type EpisodePosterSampler,
} from '../../engine/episodePosterSampler';
import {
  resolveGroupMetadataQuerySpec,
  resolveMetadataPosterForEpisode,
  type ResolvedEpisodeMetadataPoster,
  type SeriesEpisodeMetadataResult,
} from '../../lib/animeEpisodePosterLogic';
import {
  filterEpisodeGroupsByQuery,
  formatEpisodeBadgeMeta,
  formatEpisodeCardDisplay,
  getEpisodePosterCacheKey,
  resolveEpisodePosterUrl,
  shouldSampleEpisodePosters,
  splitEpisodeMatchSegments,
} from '../../lib/episodePosterLogic';
import {
  formatSeasonQueueSummary,
  groupEpisodesBySeason,
  type SeasonEpisodeEntry,
} from '../../lib/folderLogic';
import { formatFileSize } from '../../lib/format';
import {
  DRAWER_CONTENT_SPRING,
  LAYOUT_SETTLE_EASE,
  getEpisodeItemMotionSpec,
  resolveTablistNavigationIndex,
} from '../../lib/layoutTransitionLogic';
import type {
  EpisodeQueueItem,
  EpisodesViewMode,
  FileTrackingRecord,
  ResumeRecord,
} from '../../types/player';

interface EpisodesMenuProps {
  folderLabel: string;
  isTemporaryPlaylist?: boolean;
  episodes: EpisodeQueueItem[];
  currentIndex: number;
  resumeMap: Record<string, ResumeRecord>;
  trackingByFile?: Record<string, FileTrackingRecord>;
  viewMode?: EpisodesViewMode;
  onViewModeChange?: (mode: EpisodesViewMode) => void;
  posterSampler?: EpisodePosterSampler;
  posterFetcher?: AnimeEpisodePosterFetcher;
  onSelectEpisode: (index: number) => void;
  onToggleEpisodeWatched?: (episode: EpisodeQueueItem) => void;
  onOpenAnotherFolder: () => void;
  onAddMoreFiles?: () => void;
  onRemoveEpisode?: (index: number) => void;
  onClearQueue?: () => void;
}

/**
 * Local folder & dropped Temporary Playlist episode browser with automatic regex
 * season grouping, collapsible season sections, season quick-filter bar,
 * List / Thumbnail Poster Grid view modes, progressive-disclosure search (6+ episodes),
 * per-file resume progress bars, and deliberate Previous / Next navigation.
 */
export const EpisodesMenu: React.FC<EpisodesMenuProps> = ({
  folderLabel,
  isTemporaryPlaylist = false,
  episodes,
  currentIndex,
  resumeMap,
  trackingByFile,
  viewMode,
  onViewModeChange,
  posterSampler = sharedEpisodePosterSampler,
  posterFetcher = sharedAnimeEpisodePosterFetcher,
  onSelectEpisode,
  onToggleEpisodeWatched,
  onOpenAnotherFolder,
  onAddMoreFiles,
  onRemoveEpisode,
  onClearQueue,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const seasonTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [internalViewMode, setInternalViewMode] = useState<EpisodesViewMode>(viewMode ?? 'list');
  const effectiveViewMode: EpisodesViewMode = viewMode ?? internalViewMode;

  const handleSetViewMode = (nextMode: EpisodesViewMode) => {
    setInternalViewMode(nextMode);
    onViewModeChange?.(nextMode);
  };

  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < episodes.length - 1;

  const grouped = useMemo(() => groupEpisodesBySeason(episodes), [episodes]);

  const activeSeasonKey = useMemo(() => {
    if (!grouped.hasSeasonGroups) return null;
    const found = grouped.groups.find((g) =>
      g.items.some((entry) => entry.queueIndex === currentIndex)
    );
    return found?.key ?? grouped.groups[0]?.key ?? null;
  }, [grouped, currentIndex]);

  const [selectedSeasonFilter, setSelectedSeasonFilter] = useState<string>('all');
  const [collapsedSeasons, setCollapsedSeasons] = useState<Record<string, boolean>>({});
  const [userToggledSeasons, setUserToggledSeasons] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sampledPosters, setSampledPosters] = useState<Record<string, string>>(() =>
    posterSampler.getReadySnapshot()
  );
  const [loadingKeys, setLoadingKeys] = useState<Record<string, boolean>>({});
  const [useMetadataPosters, setUseMetadataPosters] = useState<boolean>(true);
  const [metadataByGroupKey, setMetadataByGroupKey] = useState<
    Record<string, SeriesEpisodeMetadataResult | null>
  >({});
  const [metadataFetching, setMetadataFetching] = useState<boolean>(false);
  const [failedRemoteUrls, setFailedRemoteUrls] = useState<Record<string, true>>({});

  // Reset filter when episode list changes significantly and always ensure the active season stays expanded
  useEffect(() => {
    if (
      selectedSeasonFilter !== 'all' &&
      !grouped.groups.some((g) => g.key === selectedSeasonFilter)
    ) {
      setSelectedSeasonFilter('all');
    }
  }, [grouped.groups, selectedSeasonFilter]);

  useEffect(() => {
    if (episodes.length === 0 && searchQuery) {
      setSearchQuery('');
    }
  }, [episodes.length, searchQuery]);

  useEffect(() => {
    if (!activeSeasonKey) return;
    setCollapsedSeasons((prev) => {
      if (!prev[activeSeasonKey]) return prev;
      return { ...prev, [activeSeasonKey]: false };
    });
  }, [activeSeasonKey]);

  const cleanLabel = isTemporaryPlaylist
    ? folderLabel.replace(/\s*·\s*Temporary Playlist$/i, '').trim() || 'Queued Videos'
    : folderLabel || 'Episode Queue';

  const groupQuerySpecs = useMemo(() => {
    return grouped.groups
      .map((group) => resolveGroupMetadataQuerySpec(group, cleanLabel, trackingByFile))
      .filter((spec): spec is NonNullable<typeof spec> => spec !== null);
  }, [grouped.groups, cleanLabel, trackingByFile]);

  const groupSpecsSignature = useMemo(
    () => groupQuerySpecs.map((s) => `${s.groupKey}:${s.cacheKey}`).join('|'),
    [groupQuerySpecs]
  );

  // Fetch AniList/MAL episode preview posters & metadata cleanly per season group
  useEffect(() => {
    if (!useMetadataPosters || groupQuerySpecs.length === 0) {
      setMetadataFetching(false);
      return;
    }

    let cancelled = false;
    const readyByCacheKey = posterFetcher.getReadySnapshot(groupQuerySpecs);
    const initialByGroup: Record<string, SeriesEpisodeMetadataResult | null> = {};
    const pendingSpecs: typeof groupQuerySpecs = [];

    for (const spec of groupQuerySpecs) {
      const ready = readyByCacheKey[spec.cacheKey];
      if (ready) {
        initialByGroup[spec.groupKey] = ready;
      } else {
        const cached = posterFetcher.getCached(spec.cacheKey);
        if (cached === undefined) {
          pendingSpecs.push(spec);
        } else {
          initialByGroup[spec.groupKey] = cached;
        }
      }
    }

    if (Object.keys(initialByGroup).length > 0) {
      setMetadataByGroupKey((prev) => ({ ...prev, ...initialByGroup }));
    }

    if (pendingSpecs.length === 0) {
      setMetadataFetching(false);
      return;
    }

    setMetadataFetching(true);

    Promise.all(
      pendingSpecs.map(async (spec) => {
        const result = await posterFetcher.fetchSeriesMetadata(spec);
        if (cancelled) return;
        setMetadataByGroupKey((prev) => ({
          ...prev,
          [spec.groupKey]: result,
        }));
      })
    )
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setMetadataFetching(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [useMetadataPosters, groupSpecsSignature, posterFetcher, groupQuerySpecs]);

  const failedUrlSet = useMemo(() => new Set(Object.keys(failedRemoteUrls)), [failedRemoteUrls]);

  const { metadataPosterByEpisodeId, metadataTitlesByEpisodeId, matchedSeriesLabel } = useMemo(() => {
    const posterMap: Record<string, ResolvedEpisodeMetadataPoster> = {};
    const titleMap: Record<string, string> = {};
    let seriesName: string | null = null;

    if (!useMetadataPosters) {
      return {
        metadataPosterByEpisodeId: posterMap,
        metadataTitlesByEpisodeId: titleMap,
        matchedSeriesLabel: null as string | null,
      };
    }

    for (const group of grouped.groups) {
      const seriesMeta = metadataByGroupKey[group.key];
      if (!seriesMeta) continue;
      if (!seriesName && seriesMeta.seriesTitle) {
        seriesName = seriesMeta.seriesTitle;
      }
      for (const { item: ep } of group.items) {
        const resolved = resolveMetadataPosterForEpisode(ep, seriesMeta, failedUrlSet);
        if (resolved) {
          posterMap[ep.id] = resolved;
          if (resolved.title) {
            titleMap[ep.id] = resolved.title;
          }
        } else if (!ep.isSpecial && ep.episode !== null && ep.episode >= 1) {
          const epMeta = seriesMeta.episodesByNumber[ep.episode];
          if (epMeta?.title) {
            titleMap[ep.id] = epMeta.title;
          }
        }
      }
    }

    return {
      metadataPosterByEpisodeId: posterMap,
      metadataTitlesByEpisodeId: titleMap,
      matchedSeriesLabel: seriesName,
    };
  }, [useMetadataPosters, grouped.groups, metadataByGroupKey, failedUrlSet]);

  const handleRemotePosterError = (url: string) => {
    if (!url.startsWith('https://')) return;
    setFailedRemoteUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const seasonFilteredGroups = useMemo(() => {
    if (!grouped.hasSeasonGroups || selectedSeasonFilter === 'all') {
      return grouped.groups;
    }
    return grouped.groups.filter((g) => g.key === selectedSeasonFilter);
  }, [grouped, selectedSeasonFilter]);

  const trimmedQuery = searchQuery.trim();

  const visibleGroups = useMemo(
    () =>
      filterEpisodeGroupsByQuery(seasonFilteredGroups, searchQuery, {
        resumeMap,
        currentIndex,
        metadataTitlesByEpisodeId,
      }),
    [seasonFilteredGroups, searchQuery, resumeMap, currentIndex, metadataTitlesByEpisodeId]
  );

  const visibleMatchCount = useMemo(
    () => visibleGroups.reduce((sum, g) => sum + g.items.length, 0),
    [visibleGroups]
  );

  const firstVisibleMatch = visibleGroups[0]?.items[0] ?? null;

  const allSeasonsMatchCount = useMemo(() => {
    if (!trimmedQuery || selectedSeasonFilter === 'all' || !grouped.hasSeasonGroups) {
      return visibleMatchCount;
    }
    return filterEpisodeGroupsByQuery(grouped.groups, searchQuery, {
      resumeMap,
      currentIndex,
      metadataTitlesByEpisodeId,
    }).reduce((sum, g) => sum + g.items.length, 0);
  }, [
    trimmedQuery,
    selectedSeasonFilter,
    grouped,
    searchQuery,
    resumeMap,
    currentIndex,
    visibleMatchCount,
    metadataTitlesByEpisodeId,
  ]);

  const selectedSeasonLabel = useMemo(() => {
    if (selectedSeasonFilter === 'all') return null;
    return grouped.groups.find((g) => g.key === selectedSeasonFilter)?.label ?? null;
  }, [grouped.groups, selectedSeasonFilter]);

  const renderHighlightedText = (text: string) => {
    if (!trimmedQuery) return text;
    const segments = splitEpisodeMatchSegments(text, trimmedQuery);
    return segments.map((seg, i) =>
      seg.matched ? (
        <mark
          key={i}
          className="rounded-[3px] bg-[#38BDF8]/25 text-[#BAE6FD] px-[1px] font-semibold"
        >
          {seg.text}
        </mark>
      ) : (
        <React.Fragment key={i}>{seg.text}</React.Fragment>
      )
    );
  };

  // Auto-scroll active episode into view on initial open or layout switch
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const root = containerRef.current;
      if (!root) return;
      const activeEl = root.querySelector<HTMLElement>('[aria-current="true"]');
      if (activeEl && typeof activeEl.scrollIntoView === 'function') {
        activeEl.scrollIntoView({ block: 'nearest', behavior: 'auto' });
      }
    }, 45);
    return () => window.clearTimeout(timer);
  }, [effectiveViewMode, currentIndex]);

  // Lazily decode local episode poster frames sequentially for BOTH List and Grid views
  const shouldSamplePosters = shouldSampleEpisodePosters(effectiveViewMode);

  const visibleEpisodeKeysSignature = useMemo(() => {
    const keys: string[] = [];
    for (const group of visibleGroups) {
      if (grouped.hasSeasonGroups && collapsedSeasons[group.key]) continue;
      for (const entry of group.items) {
        keys.push(getEpisodePosterCacheKey(entry.item));
      }
    }
    return keys.join('|');
  }, [visibleGroups, grouped.hasSeasonGroups, collapsedSeasons]);

  useEffect(() => {
    if (!shouldSamplePosters) {
      posterSampler.cancelPending();
      setLoadingKeys({});
      return;
    }

    let cancelled = false;
    const targets: EpisodeQueueItem[] = [];

    for (const group of visibleGroups) {
      if (grouped.hasSeasonGroups && collapsedSeasons[group.key]) continue;
      for (const entry of group.items) {
        const ep = entry.item;
        const alreadyResolved = resolveEpisodePosterUrl(
          ep,
          resumeMap,
          sampledPosters,
          metadataPosterByEpisodeId[ep.id] ?? null
        );
        if (alreadyResolved) continue;
        const key = getEpisodePosterCacheKey(ep);
        const cached = posterSampler.getCached(key);
        if (cached?.status === 'ready') {
          setSampledPosters((prev) => (prev[key] ? prev : { ...prev, [key]: cached.dataUrl }));
          continue;
        }
        if (cached?.status === 'unsupported') continue;
        targets.push(ep);
      }
    }

    // Prioritize active episode first so it illuminates immediately
    targets.sort((a, b) => {
      const aActive = episodes[currentIndex]?.id === a.id ? -1 : 0;
      const bActive = episodes[currentIndex]?.id === b.id ? -1 : 0;
      return aActive - bActive;
    });

    if (targets.length === 0) {
      setLoadingKeys({});
      return;
    }

    const initialLoading: Record<string, boolean> = {};
    for (const ep of targets) {
      initialLoading[getEpisodePosterCacheKey(ep)] = true;
    }
    setLoadingKeys(initialLoading);

    const run = async () => {
      for (const ep of targets) {
        if (cancelled) return;
        const key = getEpisodePosterCacheKey(ep);
        const dataUrl = await posterSampler.requestPoster(ep);
        if (cancelled) return;
        if (dataUrl) {
          setSampledPosters((prev) => (prev[key] === dataUrl ? prev : { ...prev, [key]: dataUrl }));
        }
        setLoadingKeys((prev) => {
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
    };

    run().catch(() => {});

    return () => {
      cancelled = true;
      posterSampler.cancelPending();
    };
  }, [
    shouldSamplePosters,
    visibleEpisodeKeysSignature,
    posterSampler,
    currentIndex,
    episodes,
    resumeMap,
    visibleGroups,
    grouped.hasSeasonGroups,
    collapsedSeasons,
    metadataPosterByEpisodeId,
  ]);

  const toggleSeasonCollapse = (key: string) => {
    setUserToggledSeasons((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
    setCollapsedSeasons((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const renderEpisodeRow = (
    entry: SeasonEpisodeEntry,
    indexInGroup: number,
    inSeasonGroup: boolean,
    staggerIndex: number
  ) => {
    const { item: ep, queueIndex: idx } = entry;
    const isCurrent = idx === currentIndex;
    const resumeRec = ep.fileId ? resumeMap[ep.fileId] : undefined;
    const isWatched = Boolean(resumeRec?.completed);

    const metaPoster = metadataPosterByEpisodeId[ep.id] ?? null;
    const { title: rowTitle } = formatEpisodeCardDisplay(
      entry,
      indexInGroup,
      inSeasonGroup,
      metadataTitlesByEpisodeId[ep.id] ?? null
    );
    const badge = formatEpisodeBadgeMeta(entry, indexInGroup, inSeasonGroup, resumeRec, isCurrent);
    const posterKey = getEpisodePosterCacheKey(ep);
    const posterUrl = resolveEpisodePosterUrl(ep, resumeMap, sampledPosters, metaPoster);
    const posterSourceTag =
      metaPoster && posterUrl === metaPoster.url ? metaPoster.source : posterUrl ? 'local' : 'none';
    const isPosterLoading = Boolean(!posterUrl && (loadingKeys[posterKey] || metadataFetching));
    const hasRemoveBtn = Boolean(isTemporaryPlaylist && onRemoveEpisode && episodes.length > 1);
    const hasWatchedBtn = Boolean(onToggleEpisodeWatched && ep.fileId);
    const itemMotion = getEpisodeItemMotionSpec('list', staggerIndex, prefersReducedMotion);

    const rightPadClass =
      hasWatchedBtn && hasRemoveBtn
        ? 'pr-[68px]'
        : hasWatchedBtn || hasRemoveBtn
          ? 'pr-10'
          : '';

    return (
      <motion.div
        key={ep.id}
        data-testid={`episode-row-${idx}`}
        data-season={ep.season !== null ? String(ep.season) : 'none'}
        data-poster-source={posterSourceTag}
        data-item-motion={prefersReducedMotion ? 'reduced' : 'spring'}
        data-stagger-delay={String(itemMotion.delaySec)}
        initial={itemMotion.initial}
        animate={itemMotion.animate}
        whileHover={itemMotion.whileHover}
        whileTap={itemMotion.whileTap}
        transition={itemMotion.transition}
        className={`group relative rounded-xl transition-[background-color,border-color,box-shadow] duration-200 ease-out border will-change-transform ${
          isCurrent
            ? 'bg-[#38BDF8]/14 border-[#38BDF8]/45 text-[#F8FAFC] shadow-[0_6px_18px_rgba(3,7,18,0.42)] hover:border-[#38BDF8]/65 hover:shadow-[0_8px_22px_rgba(3,7,18,0.52),0_0_0_1px_rgba(56,189,248,0.22)]'
            : 'bg-[#030712]/45 border-[rgba(186,230,253,0.10)] hover:bg-[#1E293B]/78 hover:border-[rgba(186,230,253,0.26)] hover:shadow-[0_8px_22px_rgba(3,7,18,0.48)] text-[#CBD5E1]'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectEpisode(idx)}
          aria-current={isCurrent ? 'true' : undefined}
          aria-label={`Play ${badge.codeBadge} ${rowTitle}${
            badge.statusLabel ? ` (${badge.statusLabel})` : ''
          }`}
          className={`w-full min-h-[72px] p-2 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8]/80 ${rightPadClass}`}
        >
          <div className="flex items-center gap-3">
            {/* 16:9 Visual Poster Thumbnail with Episode Badge Indicator */}
            <div
              data-testid={`episode-list-poster-${idx}`}
              className={`relative w-[104px] sm:w-[116px] aspect-video rounded-lg overflow-hidden bg-[#030712] shrink-0 border transition-colors duration-200 ${
                isCurrent
                  ? 'border-[#38BDF8]/55'
                  : 'border-[rgba(186,230,253,0.14)] group-hover:border-[#38BDF8]/40'
              }`}
            >
              {posterUrl ? (
                <img
                  src={posterUrl}
                  alt={`Poster thumbnail for ${rowTitle}`}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  onError={() => handleRemotePosterError(posterUrl)}
                  data-testid={`episode-list-poster-img-${idx}`}
                  data-poster-source={posterSourceTag}
                  className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.06]"
                />
              ) : (
                <div
                  data-testid={`episode-list-poster-fallback-${idx}`}
                  className={`w-full h-full bg-[radial-gradient(ellipse_at_top,#1E293B_0%,#0B1120_65%,#030712_100%)] flex items-center justify-center ${
                    isPosterLoading ? 'animate-pulse' : ''
                  }`}
                >
                  <Film className="w-4 h-4 text-[#38BDF8]/60" aria-hidden="true" />
                </div>
              )}

              {/* Subtle bottom contrast scrim */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#030712]/90 via-[#030712]/40 to-transparent"
              />

              {/* Top-left Episode Code Badge Indicator */}
              <span
                data-testid={`episode-list-badge-${idx}`}
                className={`pointer-events-none absolute top-1 left-1 rounded-[5px] px-1.5 py-[2px] font-mono text-[10px] font-semibold tabular-nums leading-none tracking-tight ${
                  isCurrent
                    ? 'bg-[#38BDF8] text-[#030712] shadow-xs'
                    : badge.isSpecial
                      ? 'bg-[#030712]/88 border border-[#7DD3FC]/45 text-[#BAE6FD]'
                      : 'bg-[#030712]/85 border border-[rgba(186,230,253,0.22)] text-[#E2E8F0]'
                }`}
              >
                {badge.codeBadge}
              </span>

              {/* Centered subtle Play affordance on active/hover */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-all duration-200 ease-out ${
                  isCurrent
                    ? 'opacity-95 scale-100'
                    : 'opacity-0 scale-85 group-hover:opacity-100 group-hover:scale-100 group-focus-within:opacity-100 group-focus-within:scale-100'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center shadow transition-transform duration-200 group-hover:scale-105 ${
                    isCurrent
                      ? 'bg-[#38BDF8]/92 text-[#030712]'
                      : 'bg-[#030712]/82 border border-[#BAE6FD]/35 text-[#BAE6FD]'
                  }`}
                >
                  <Play className="w-3 h-3 fill-current ml-0.5" />
                </span>
              </div>

              {/* Bottom-right resume/watched indicator on thumbnail */}
              {badge.statusKind === 'in-progress' && badge.statusLabel && (
                <span className="pointer-events-none absolute bottom-1.5 right-1 rounded px-1 py-[1px] bg-[#030712]/85 font-mono text-[9.5px] font-medium tabular-nums leading-none text-[#BAE6FD]">
                  {badge.statusLabel}
                </span>
              )}
              {badge.statusKind === 'watched' && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-1.5 right-1 w-4 h-4 rounded bg-[#030712]/85 border border-[#38BDF8]/40 text-[#38BDF8] flex items-center justify-center"
                >
                  <Check className="w-2.5 h-2.5" />
                </span>
              )}

              {/* Sky-blue resume hairline along thumbnail bottom edge */}
              {badge.progressPct > 0 && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-[#1E293B]/90">
                  <div
                    style={{ width: `${badge.progressPct}%` }}
                    className="h-full bg-gradient-to-r from-[#38BDF8] to-[#60A5FA]"
                  />
                </div>
              )}
            </div>

            {/* Episode Title, Badge Indicators & Clean Unboxed Metadata */}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-semibold truncate text-[#F8FAFC]">
                  {renderHighlightedText(rowTitle)}
                </span>
                {badge.kindBadge && (
                  <span
                    data-testid={`episode-list-kind-badge-${idx}`}
                    className="shrink-0 rounded px-1.5 py-[1px] bg-[#1E293B] border border-[rgba(186,230,253,0.20)] font-mono text-[9.5px] font-semibold leading-tight text-[#BAE6FD]"
                  >
                    {badge.kindBadge}
                  </span>
                )}
              </div>

              <div className="text-[11px] text-[#94A3B8] truncate">
                {renderHighlightedText(ep.fileName)}
              </div>

              <div className="flex items-center gap-1.5 text-[10.5px] text-[#94A3B8] min-w-0">
                {badge.statusKind === 'playing' && (
                  <span
                    data-testid={`episode-list-status-${idx}`}
                    className="inline-flex items-center gap-1 text-[#38BDF8] font-medium shrink-0"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                    Playing
                  </span>
                )}
                {badge.statusKind === 'watched' && (
                  <span
                    data-testid={`episode-list-status-${idx}`}
                    className="inline-flex items-center gap-1 text-[#BAE6FD] font-medium shrink-0"
                  >
                    <Check className="w-3 h-3 text-[#38BDF8]" aria-hidden="true" />
                    Watched
                  </span>
                )}
                {badge.statusKind === 'in-progress' && badge.statusLabel && (
                  <span
                    data-testid={`episode-list-status-${idx}`}
                    className="text-[#BAE6FD] font-mono tabular-nums shrink-0"
                  >
                    Resume {badge.statusLabel}
                  </span>
                )}
                {badge.statusLabel && <span aria-hidden="true">·</span>}
                <span className="font-mono tabular-nums shrink-0">
                  {formatFileSize(ep.fileSize)}
                </span>
              </div>
            </div>
          </div>
        </button>

        {(hasWatchedBtn || hasRemoveBtn) && (
          <div className="absolute top-2 right-2 flex items-center gap-1">
            {hasWatchedBtn && (
              <button
                type="button"
                data-testid={`toggle-watched-btn-${idx}`}
                aria-pressed={isWatched}
                aria-label={
                  isWatched ? `Mark ${rowTitle} as unwatched` : `Mark ${rowTitle} as watched`
                }
                title={isWatched ? 'Mark as unwatched' : 'Mark as watched'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleEpisodeWatched!(ep);
                }}
                className={`w-7 h-7 rounded-md flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/80 ${
                  isWatched
                    ? 'bg-[#38BDF8]/18 text-[#38BDF8] hover:bg-[#38BDF8]/28 opacity-100'
                    : 'hover:bg-[#38BDF8]/16 text-[#64748B] hover:text-[#BAE6FD] opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
              </button>
            )}
            {hasRemoveBtn && (
              <button
                type="button"
                data-testid={`remove-episode-btn-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveEpisode!(idx);
                }}
                aria-label={`Remove ${ep.displayLabel} from temporary playlist`}
                className="w-7 h-7 rounded-md hover:bg-rose-500/20 text-[#64748B] hover:text-rose-200 flex items-center justify-center opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/80 transition-all"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </motion.div>
    );
  };

  const renderEpisodePosterCard = (
    entry: SeasonEpisodeEntry,
    indexInGroup: number,
    inSeasonGroup: boolean,
    staggerIndex: number
  ) => {
    const { item: ep, queueIndex: idx } = entry;
    const isCurrent = idx === currentIndex;
    const resumeRec = ep.fileId ? resumeMap[ep.fileId] : undefined;
    const isWatched = Boolean(resumeRec?.completed);

    const metaPoster = metadataPosterByEpisodeId[ep.id] ?? null;
    const { title } = formatEpisodeCardDisplay(
      entry,
      indexInGroup,
      inSeasonGroup,
      metadataTitlesByEpisodeId[ep.id] ?? null
    );
    const badge = formatEpisodeBadgeMeta(entry, indexInGroup, inSeasonGroup, resumeRec, isCurrent);
    const posterKey = getEpisodePosterCacheKey(ep);
    const posterUrl = resolveEpisodePosterUrl(ep, resumeMap, sampledPosters, metaPoster);
    const posterSourceTag =
      metaPoster && posterUrl === metaPoster.url ? metaPoster.source : posterUrl ? 'local' : 'none';
    const isPosterLoading = Boolean(!posterUrl && (loadingKeys[posterKey] || metadataFetching));
    const hasRemoveBtn = Boolean(isTemporaryPlaylist && onRemoveEpisode && episodes.length > 1);
    const hasWatchedBtn = Boolean(onToggleEpisodeWatched && ep.fileId);
    const itemMotion = getEpisodeItemMotionSpec('grid', staggerIndex, prefersReducedMotion);

    return (
      <motion.div
        key={ep.id}
        data-testid={`episode-card-${idx}`}
        data-season={ep.season !== null ? String(ep.season) : 'none'}
        data-poster-source={posterSourceTag}
        data-item-motion={prefersReducedMotion ? 'reduced' : 'spring'}
        data-stagger-delay={String(itemMotion.delaySec)}
        initial={itemMotion.initial}
        animate={itemMotion.animate}
        whileHover={itemMotion.whileHover}
        whileTap={itemMotion.whileTap}
        transition={itemMotion.transition}
        className={`group/card relative rounded-xl overflow-hidden border transition-[background-color,border-color,box-shadow] duration-200 ease-out flex flex-col will-change-transform ${
          isCurrent
            ? 'border-[#38BDF8] bg-[#38BDF8]/12 ring-1 ring-[#38BDF8]/35 shadow-[0_8px_24px_rgba(3,7,18,0.52)] hover:shadow-[0_12px_30px_rgba(3,7,18,0.62),0_0_0_1px_rgba(56,189,248,0.35)]'
            : 'border-[rgba(186,230,253,0.10)] bg-[#030712]/55 hover:border-[rgba(186,230,253,0.32)] hover:bg-[#1E293B]/70 hover:shadow-[0_12px_28px_rgba(3,7,18,0.58),0_0_0_1px_rgba(56,189,248,0.16)]'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectEpisode(idx)}
          aria-current={isCurrent ? 'true' : undefined}
          aria-label={`Play ${badge.codeBadge} ${title}${
            badge.statusLabel ? ` (${badge.statusLabel})` : ''
          }`}
          className="w-full h-full flex flex-col text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8]/80"
        >
          {/* 16:9 Scene Poster Frame */}
          <div className="relative w-full aspect-video bg-[#030712] overflow-hidden shrink-0">
            {posterUrl ? (
              <img
                src={posterUrl}
                alt={`Poster frame for ${title}`}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                onError={() => handleRemotePosterError(posterUrl)}
                data-testid={`episode-poster-img-${idx}`}
                data-poster-source={posterSourceTag}
                className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover/card:scale-[1.05]"
              />
            ) : (
              <div
                data-testid={`episode-poster-fallback-${idx}`}
                className={`w-full h-full bg-[radial-gradient(ellipse_at_top,#1E293B_0%,#0B1120_65%,#030712_100%)] flex flex-col items-center justify-center gap-1.5 px-3 ${
                  isPosterLoading ? 'animate-pulse' : ''
                }`}
              >
                <Film className="w-5 h-5 text-[#38BDF8]/65" aria-hidden="true" />
              </div>
            )}

            {/* Measured contrast scrim for crisp bottom overlay text across bright scenes */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#030712]/96 via-[#030712]/65 to-transparent"
            />

            {/* Top-left Episode Badge Indicator Cluster */}
            <div className="pointer-events-none absolute top-1.5 left-1.5 flex items-center gap-1 max-w-[calc(100%-40px)]">
              <span
                data-testid={`episode-grid-badge-${idx}`}
                className={`rounded-[5px] px-1.5 py-[3px] font-mono text-[10px] font-semibold tabular-nums leading-none tracking-tight whitespace-nowrap ${
                  isCurrent
                    ? 'bg-[#38BDF8] text-[#030712] shadow-xs'
                    : badge.isSpecial
                      ? 'bg-[#030712]/88 backdrop-blur-xs border border-[#7DD3FC]/45 text-[#BAE6FD]'
                      : 'bg-[#030712]/84 backdrop-blur-xs border border-[rgba(186,230,253,0.22)] text-[#E2E8F0]'
                }`}
              >
                {badge.codeBadge}
              </span>
              {badge.kindBadge && (
                <span
                  data-testid={`episode-grid-kind-badge-${idx}`}
                  className="rounded-[5px] px-1.5 py-[3px] bg-[#030712]/84 backdrop-blur-xs border border-[rgba(186,230,253,0.22)] font-mono text-[9.5px] font-semibold leading-none text-[#BAE6FD] whitespace-nowrap"
                >
                  {badge.kindBadge}
                </span>
              )}
            </div>

            {/* Unobtrusive centered Play affordance on hover/focus (or subtle active indicator) */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-all duration-200 ease-out ${
                isCurrent
                  ? 'opacity-95 scale-100'
                  : 'opacity-0 scale-85 group-hover/card:opacity-100 group-hover/card:scale-100 group-focus-within/card:opacity-100 group-focus-within/card:scale-100'
              }`}
            >
              <span
                className={`w-9 h-9 rounded-full flex items-center justify-center shadow-[0_6px_20px_rgba(3,7,18,0.72)] transition-transform duration-200 group-hover/card:scale-105 ${
                  isCurrent
                    ? 'bg-[#38BDF8]/92 text-[#030712]'
                    : 'bg-[#030712]/82 border border-[#BAE6FD]/35 text-[#BAE6FD]'
                }`}
              >
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </span>
            </div>

            {/* Bottom status badge & file size strip (never collides with top-right remove button) */}
            <div
              className={`pointer-events-none absolute inset-x-2 flex items-center justify-between gap-2 text-[10.5px] leading-none ${
                badge.progressPct > 0 ? 'bottom-2' : 'bottom-1.5'
              }`}
            >
              <div className="min-w-0 truncate">
                {badge.statusKind === 'playing' && (
                  <span
                    data-testid={`episode-grid-status-${idx}`}
                    className="inline-flex items-center gap-1 font-medium text-[#38BDF8] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                    Playing
                  </span>
                )}
                {badge.statusKind === 'watched' && (
                  <span
                    data-testid={`episode-grid-status-${idx}`}
                    className="inline-flex items-center gap-1 font-medium text-[#BAE6FD] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                  >
                    <Check className="w-3 h-3 text-[#38BDF8]" aria-hidden="true" />
                    Watched
                  </span>
                )}
                {badge.statusKind === 'in-progress' && badge.statusLabel && (
                  <span
                    data-testid={`episode-grid-status-${idx}`}
                    className="font-mono font-medium tabular-nums text-[#BAE6FD] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                  >
                    {badge.statusLabel}
                  </span>
                )}
              </div>
              <span className="font-mono tabular-nums text-[#E2E8F0] shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                {formatFileSize(ep.fileSize)}
              </span>
            </div>

            {/* Sky-blue resume hairline along poster bottom edge */}
            {badge.progressPct > 0 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-[#1E293B]/90">
                <div
                  style={{ width: `${badge.progressPct}%` }}
                  className="h-full bg-gradient-to-r from-[#38BDF8] to-[#60A5FA]"
                />
              </div>
            )}
          </div>

          {/* Card Title & Quiet Unboxed Meta */}
          <div className="px-2.5 py-2 flex-1 flex flex-col justify-between gap-1">
            <span
              className={`text-xs font-medium leading-snug line-clamp-2 ${
                isCurrent ? 'text-[#F8FAFC]' : 'text-[#E2E8F0] group-hover/card:text-[#F8FAFC]'
              }`}
            >
              {renderHighlightedText(title)}
            </span>
            <div className="flex items-center gap-1.5 text-[10.5px] text-[#94A3B8] min-w-0">
              <span className="truncate">{renderHighlightedText(ep.fileName)}</span>
            </div>
          </div>
        </button>

        {(hasWatchedBtn || hasRemoveBtn) && (
          <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
            {hasWatchedBtn && (
              <button
                type="button"
                data-testid={`toggle-watched-btn-${idx}`}
                aria-pressed={isWatched}
                aria-label={
                  isWatched ? `Mark ${title} as unwatched` : `Mark ${title} as watched`
                }
                title={isWatched ? 'Mark as unwatched' : 'Mark as watched'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleEpisodeWatched!(ep);
                }}
                className={`min-w-[30px] min-h-[30px] sm:min-w-[26px] sm:min-h-[26px] rounded-lg backdrop-blur-xs flex items-center justify-center transition-all shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/80 ${
                  isWatched
                    ? 'bg-[#38BDF8]/90 text-[#030712] hover:bg-[#7DD3FC] opacity-100'
                    : 'bg-[#030712]/76 hover:bg-[#38BDF8]/85 text-[#CBD5E1] hover:text-[#030712] opacity-85 sm:opacity-0 sm:group-hover/card:opacity-100 focus-visible:opacity-100'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
              </button>
            )}
            {hasRemoveBtn && (
              <button
                type="button"
                data-testid={`remove-episode-btn-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveEpisode!(idx);
                }}
                aria-label={`Remove ${ep.displayLabel} from temporary playlist`}
                className="min-w-[30px] min-h-[30px] sm:min-w-[26px] sm:min-h-[26px] rounded-lg bg-[#030712]/76 backdrop-blur-xs hover:bg-rose-500/85 text-[#CBD5E1] hover:text-white flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover/card:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/80 transition-all shadow"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </motion.div>
    );
  };

  const renderEpisodeCollection = (
    items: SeasonEpisodeEntry[],
    inSeasonGroup: boolean,
    staggerOffset = 0
  ) => {
    if (effectiveViewMode === 'grid') {
      return (
        <div
          data-testid="episodes-grid"
          className={`grid grid-cols-2 gap-2.5 sm:gap-3 px-1.5 py-1.5 ${inSeasonGroup ? 'pt-2' : ''}`}
        >
          {items.map((entry, idxInGroup) =>
            renderEpisodePosterCard(entry, idxInGroup, inSeasonGroup, staggerOffset + idxInGroup)
          )}
        </div>
      );
    }
    return (
      <div className={`space-y-1.5 px-1 py-1.5 ${inSeasonGroup ? 'pl-1.5 pt-2' : ''}`}>
        {items.map((entry, idxInGroup) =>
          renderEpisodeRow(entry, idxInGroup, inSeasonGroup, staggerOffset + idxInGroup)
        )}
      </div>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={containerRef}
        className="space-y-3.5 text-sm"
        data-testid="episodes-menu"
        data-view-mode={effectiveViewMode}
        onKeyDown={(e) => {
          if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
            const target = e.target as HTMLElement | null;
            if (
              target &&
              (target.tagName === 'INPUT' ||
                target.tagName === 'TEXTAREA' ||
                target.isContentEditable)
            ) {
              return;
            }
            if (searchInputRef.current) {
              e.preventDefault();
              searchInputRef.current.focus();
              searchInputRef.current.select();
            }
          }
        }}
      >
        {/* Sticky Quick Search & Filter Bar pinned at the top of the episode queue drawer */}
        {episodes.length > 0 && (
          <div
            data-testid="episodes-search-bar"
            className="sticky -top-3.5 z-30 -mx-4 -mt-3.5 px-4 pt-3 pb-2.5 bg-[#0B1324]/95 backdrop-blur-md border-b border-[rgba(186,230,253,0.08)]"
          >
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#7DD3FC]/70"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                data-testid="episodes-search-input"
                aria-label="Search episodes by title or number"
                placeholder="Search title or number (e.g. E02, S2E1)..."
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && searchQuery) {
                    e.preventDefault();
                    e.stopPropagation();
                    setSearchQuery('');
                  } else if (e.key === 'Enter' && trimmedQuery && firstVisibleMatch) {
                    e.preventDefault();
                    onSelectEpisode(firstVisibleMatch.queueIndex);
                  }
                }}
                className={`w-full min-h-[38px] pl-9 rounded-lg bg-[#030712]/75 border border-[rgba(186,230,253,0.14)] focus:border-[#38BDF8]/70 focus:ring-1 focus:ring-[#38BDF8]/30 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none transition-colors [&::-webkit-search-cancel-button]:hidden ${
                  trimmedQuery ? 'pr-20' : 'pr-3'
                }`}
              />
              {trimmedQuery && (
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  <span
                    data-testid="episodes-search-count"
                    aria-live="polite"
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] tabular-nums ${
                      visibleMatchCount > 0
                        ? 'bg-[#38BDF8]/15 text-[#BAE6FD]'
                        : 'bg-rose-500/15 text-rose-200'
                    }`}
                  >
                    {visibleMatchCount}/{episodes.length}
                  </span>
                  <button
                    type="button"
                    data-testid="episodes-search-clear"
                    aria-label="Clear episode search"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className="w-6 h-6 rounded-md text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B] inline-flex items-center justify-center transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Top Summary + View Mode Switcher + Queue Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            {isTemporaryPlaylist && (
              <div
                data-testid="episodes-queue-label"
                className="text-xs font-semibold text-[#F8FAFC] truncate mb-0.5"
              >
                {cleanLabel}
              </div>
            )}
            <div
              data-testid="episodes-queue-meta"
              className="text-[11px] text-[#94A3B8] font-mono tabular-nums whitespace-nowrap"
            >
              {formatSeasonQueueSummary(grouped, episodes.length)}
            </div>
            {(matchedSeriesLabel || metadataFetching || !useMetadataPosters) &&
              groupQuerySpecs.length > 0 && (
                <div
                  data-testid="episodes-metadata-status"
                  className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#94A3B8] min-w-0"
                >
                  <span className="truncate">
                    {!useMetadataPosters
                      ? 'Local frame posters'
                      : metadataFetching && !matchedSeriesLabel
                        ? 'Fetching AniList/MAL posters…'
                        : `${matchedSeriesLabel || 'AniList/MAL'} posters`}
                  </span>
                  <span aria-hidden="true" className="text-[#475569]">
                    ·
                  </span>
                  <button
                    type="button"
                    data-testid="episodes-metadata-toggle"
                    onClick={() => setUseMetadataPosters((prev) => !prev)}
                    className="text-[#7DD3FC] hover:text-[#BAE6FD] hover:underline shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#38BDF8]/80 rounded"
                  >
                    {useMetadataPosters ? 'Use local' : 'Enable'}
                  </button>
                </div>
              )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* List / Poster Grid Segmented Control with spring-sliding active indicator */}
            <div
              role="group"
              aria-label="Episode view mode"
              data-testid="episodes-view-toggle"
              className="relative isolate inline-flex items-center p-0.5 rounded-lg bg-[#030712]/70 border border-[rgba(186,230,253,0.12)]"
            >
              {(
                [
                  { id: 'list' as const, label: 'List', title: 'List view', Icon: List },
                  {
                    id: 'grid' as const,
                    label: 'Grid',
                    title: 'Thumbnail poster grid',
                    Icon: LayoutGrid,
                  },
                ] as const
              ).map(({ id, label, title, Icon }) => {
                const isActive = effectiveViewMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`episodes-view-${id}`}
                    aria-label={`${label} view`}
                    aria-pressed={isActive}
                    title={title}
                    onClick={() => handleSetViewMode(id)}
                    className={`relative min-h-[32px] min-w-[32px] px-2 rounded-md inline-flex items-center justify-center gap-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive ? 'text-[#030712] font-semibold' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="episodes-view-active-pill"
                        aria-hidden="true"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0.08, ease: LAYOUT_SETTLE_EASE }
                            : DRAWER_CONTENT_SPRING
                        }
                        className="absolute inset-0 rounded-md bg-[#38BDF8]"
                      />
                    )}
                    <Icon className="relative z-[1] w-3.5 h-3.5" aria-hidden="true" />
                    <span className="relative z-[1] hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            {isTemporaryPlaylist && onAddMoreFiles ? (
              <button
                type="button"
                data-testid="episodes-add-files-btn"
                onClick={onAddMoreFiles}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#BAE6FD] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 text-[#38BDF8]" />
                Add
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAnotherFolder}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#38BDF8]" />
                Change
              </button>
            )}
            {isTemporaryPlaylist && onClearQueue && (
              <button
                type="button"
                data-testid="episodes-clear-playlist-btn"
                onClick={onClearQueue}
                aria-label="Clear temporary playlist"
                title="Clear temporary playlist"
                className="min-h-[34px] min-w-[34px] rounded-lg bg-[#1E293B] hover:bg-rose-500/20 text-[#94A3B8] hover:text-rose-200 flex items-center justify-center transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Deliberate Previous / Next actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => hasPrev && onSelectEpisode(currentIndex - 1)}
            className="min-h-[38px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] disabled:opacity-35 text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="w-4 h-4" />
            Previous
          </button>
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => hasNext && onSelectEpisode(currentIndex + 1)}
            className="min-h-[38px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] disabled:opacity-35 text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Season Filter Bar when 2+ seasons/groups exist */}
        {grouped.hasSeasonGroups && grouped.groups.length > 1 && (() => {
          const tabKeys = ['all', ...grouped.groups.map((g) => g.key)];
          const activeTabIdx = Math.max(0, tabKeys.indexOf(selectedSeasonFilter));
          const handleSeasonTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
            const nextIdx = resolveTablistNavigationIndex(idx, tabKeys.length, e.key);
            if (nextIdx === null) return;
            e.preventDefault();
            const nextKey = tabKeys[nextIdx];
            setSelectedSeasonFilter(nextKey);
            if (nextKey !== 'all') {
              setCollapsedSeasons((prev) => ({ ...prev, [nextKey]: false }));
            }
            seasonTabRefs.current[nextIdx]?.focus();
          };

          return (
            <div
              role="tablist"
              aria-label="Filter episodes by season"
              data-testid="episodes-season-tabs"
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5 hp-scroll"
            >
              <button
                ref={(el) => {
                  seasonTabRefs.current[0] = el;
                }}
                type="button"
                role="tab"
                tabIndex={activeTabIdx === 0 ? 0 : -1}
                aria-selected={selectedSeasonFilter === 'all'}
                data-testid="season-tab-all"
                onClick={() => setSelectedSeasonFilter('all')}
                onKeyDown={(e) => handleSeasonTabKeyDown(e, 0)}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  selectedSeasonFilter === 'all'
                    ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                    : 'bg-[#030712]/55 border border-[rgba(186,230,253,0.10)] text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#1E293B]'
                }`}
              >
                All ({episodes.length})
              </button>
              {grouped.groups.map((group, groupIdx) => {
                const tabIndexInList = groupIdx + 1;
                const active = selectedSeasonFilter === group.key;
                const containsCurrent = group.key === activeSeasonKey;
                return (
                  <button
                    key={group.key}
                    ref={(el) => {
                      seasonTabRefs.current[tabIndexInList] = el;
                    }}
                    type="button"
                    role="tab"
                    tabIndex={activeTabIdx === tabIndexInList ? 0 : -1}
                    aria-selected={active}
                    data-testid={`season-tab-${group.key}`}
                    onClick={() => {
                      setSelectedSeasonFilter(group.key);
                      setCollapsedSeasons((prev) => ({ ...prev, [group.key]: false }));
                    }}
                    onKeyDown={(e) => handleSeasonTabKeyDown(e, tabIndexInList)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                      active
                        ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                        : containsCurrent
                          ? 'bg-[#38BDF8]/14 border border-[#38BDF8]/35 text-[#BAE6FD] hover:bg-[#38BDF8]/20'
                          : 'bg-[#030712]/55 border border-[rgba(186,230,253,0.10)] text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#1E293B]'
                    }`}
                  >
                    <span>{group.shortLabel}</span>
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        active ? 'text-[#030712]/80' : 'text-[#64748B]'
                      }`}
                    >
                      {group.items.length}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })()}

        {/* Episode List or Poster Grid with spring-calibrated view switch & staggered items */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`${effectiveViewMode}:${selectedSeasonFilter}`}
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.992 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.995 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.08, ease: LAYOUT_SETTLE_EASE }
                : {
                    y: DRAWER_CONTENT_SPRING,
                    scale: DRAWER_CONTENT_SPRING,
                    opacity: { duration: 0.13, ease: LAYOUT_SETTLE_EASE },
                  }
            }
          >
            {trimmedQuery && visibleMatchCount === 0 ? (
              <div
                data-testid="episodes-search-empty"
                className="rounded-xl border border-[rgba(186,230,253,0.10)] bg-[#030712]/45 px-4 py-6 text-center space-y-2.5"
              >
                <p className="text-xs text-[#CBD5E1]">
                  {selectedSeasonLabel && allSeasonsMatchCount > 0
                    ? `No matches for "${trimmedQuery}" in ${selectedSeasonLabel} (${allSeasonsMatchCount} ${
                        allSeasonsMatchCount === 1 ? 'match' : 'matches'
                      } in other seasons).`
                    : `No episodes match "${trimmedQuery}".`}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {selectedSeasonFilter !== 'all' && allSeasonsMatchCount > 0 && (
                    <button
                      type="button"
                      data-testid="episodes-search-all-seasons"
                      onClick={() => setSelectedSeasonFilter('all')}
                      className="min-h-[34px] px-3 rounded-lg bg-[#38BDF8]/20 hover:bg-[#38BDF8]/30 border border-[#38BDF8]/40 text-xs font-medium text-[#BAE6FD] transition-colors"
                    >
                      Search all seasons ({allSeasonsMatchCount})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#BAE6FD] transition-colors"
                  >
                    Clear filter
                  </button>
                </div>
              </div>
            ) : grouped.hasSeasonGroups ? (
              <div className="space-y-3" data-testid="episodes-season-groups">
                {(() => {
                  let runningStaggerOffset = 0;
                  return visibleGroups.map((group) => {
                    const isCollapsed = Boolean(collapsedSeasons[group.key]) && !searchQuery.trim();
                    const containsCurrent = group.key === activeSeasonKey;
                    const watchedCount = group.items.filter(({ item }) =>
                      Boolean(item.fileId && resumeMap[item.fileId]?.completed)
                    ).length;
                    const groupStaggerOffset = runningStaggerOffset;
                    if (!isCollapsed) {
                      runningStaggerOffset += group.items.length;
                    }

                    return (
                      <section
                        key={group.key}
                        data-testid={`season-group-${group.key}`}
                        aria-label={group.label}
                        className="space-y-1.5"
                      >
                        <button
                          type="button"
                          aria-expanded={!isCollapsed}
                          data-testid={`season-toggle-${group.key}`}
                          onClick={() => toggleSeasonCollapse(group.key)}
                          className={`w-full min-h-[38px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors border ${
                            containsCurrent
                              ? 'bg-[#38BDF8]/10 border-[#38BDF8]/30 text-[#F8FAFC]'
                              : 'bg-[#030712]/60 border-[rgba(186,230,253,0.10)] hover:bg-[#1E293B]/70 text-[#E2E8F0]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <motion.span
                              aria-hidden="true"
                              animate={{ rotate: isCollapsed ? 0 : 90 }}
                              transition={
                                prefersReducedMotion
                                  ? { duration: 0.08, ease: LAYOUT_SETTLE_EASE }
                                  : DRAWER_CONTENT_SPRING
                              }
                              className="inline-flex items-center justify-center shrink-0"
                            >
                              <ChevronRight className="w-3.5 h-3.5 text-[#38BDF8]" />
                            </motion.span>
                            <Layers className="w-3.5 h-3.5 text-[#38BDF8]/80 shrink-0" />
                            <span className="text-xs font-semibold truncate">{group.label}</span>
                          </div>

                          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#94A3B8] shrink-0">
                            {containsCurrent && (
                              <span className="text-[#38BDF8] font-sans font-medium">Playing</span>
                            )}
                            {watchedCount > 0 && (
                              <span
                                data-testid={`season-watched-count-${group.key}`}
                                className="text-[#BAE6FD]"
                              >
                                {watchedCount}/{group.items.length} watched
                              </span>
                            )}
                            <span>
                              {group.items.length} {group.items.length === 1 ? 'ep' : 'eps'}
                            </span>
                          </div>
                        </button>

                        <AnimatePresence>
                          {!isCollapsed && (
                            <motion.div
                              key="season-items"
                              initial={
                                userToggledSeasons[group.key]
                                  ? prefersReducedMotion
                                    ? { opacity: 0 }
                                    : { height: 0, opacity: 0, y: -4 }
                                  : false
                              }
                              animate={{ height: 'auto', opacity: 1, y: 0 }}
                              exit={
                                prefersReducedMotion
                                  ? { opacity: 0 }
                                  : { height: 0, opacity: 0, y: -4 }
                              }
                              transition={
                                prefersReducedMotion
                                  ? { duration: 0.08, ease: LAYOUT_SETTLE_EASE }
                                  : {
                                      height: DRAWER_CONTENT_SPRING,
                                      y: DRAWER_CONTENT_SPRING,
                                      opacity: { duration: 0.16, ease: LAYOUT_SETTLE_EASE },
                                    }
                              }
                              className="overflow-hidden"
                            >
                              {renderEpisodeCollection(group.items, true, groupStaggerOffset)}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </section>
                    );
                  });
                })()}
              </div>
            ) : (
              renderEpisodeCollection(visibleGroups[0]?.items ?? [], false, 0)
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};
