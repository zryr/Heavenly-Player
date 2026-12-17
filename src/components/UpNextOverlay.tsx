import React, { useEffect, useState } from 'react';
import { Play, X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { sharedAnimeEpisodePosterFetcher } from '../engine/animeEpisodePosterFetcher';
import { sharedEpisodePosterSampler } from '../engine/episodePosterSampler';
import {
  resolveGroupMetadataQuerySpec,
  resolveMetadataPosterForEpisode,
} from '../lib/animeEpisodePosterLogic';
import { getEpisodePosterCacheKey, resolveEpisodePosterUrl } from '../lib/episodePosterLogic';
import { LAYOUT_SETTLE_EASE } from '../lib/layoutTransitionLogic';
import type { EpisodeQueueItem, FileTrackingRecord, ResumeRecord } from '../types/player';

interface UpNextOverlayProps {
  item: EpisodeQueueItem | null;
  resumeRecord?: ResumeRecord;
  trackingRecord?: FileTrackingRecord | null;
  folderLabel?: string;
  secondsRemaining: number;
  totalSeconds: number;
  controlsVisible: boolean;
  suppressed?: boolean;
  onPlayNow: () => void;
  onCancel: () => void;
}

/**
 * Non-intrusive Up Next episode auto-advance overlay anchored bottom-right above the TransportBar.
 * Displays the upcoming episode poster preview (reusing AniList/MAL episode metadata or local video frames),
 * title, live tabular countdown with linear progress hairline, and immediate Play Now / Cancel controls.
 */
export const UpNextOverlay: React.FC<UpNextOverlayProps> = ({
  item,
  resumeRecord,
  trackingRecord,
  folderLabel,
  secondsRemaining,
  totalSeconds,
  controlsVisible,
  suppressed = false,
  onPlayNow,
  onCancel,
}) => {
  const [sampledPoster, setSampledPoster] = useState<string | null>(null);
  const [remotePoster, setRemotePoster] = useState<{ url: string; kind: 'episode' | 'series' } | null>(
    null
  );
  const [failedRemoteUrl, setFailedRemoteUrl] = useState<string | null>(null);

  const savedPoster =
    resumeRecord?.thumbnailDataUrl && resumeRecord.thumbnailDataUrl.startsWith('data:image/')
      ? resumeRecord.thumbnailDataUrl
      : null;

  useEffect(() => {
    setFailedRemoteUrl(null);
    if (!item) {
      setRemotePoster(null);
      return;
    }

    const trackingMap =
      trackingRecord && item.fileId ? { [item.fileId]: trackingRecord } : undefined;
    const spec = resolveGroupMetadataQuerySpec(
      {
        key: item.season ? `season:${item.season}` : 'ungrouped',
        seasonNumber: item.season,
        isSpecials: Boolean(item.isSpecial),
        items: [{ item, queueIndex: 0 }],
      },
      folderLabel,
      trackingMap
    );

    if (!spec) {
      setRemotePoster(null);
      return;
    }

    const cachedSeries = sharedAnimeEpisodePosterFetcher.getCached(spec.cacheKey);
    if (cachedSeries !== undefined) {
      const resolved = resolveMetadataPosterForEpisode(item, cachedSeries);
      setRemotePoster(resolved ? { url: resolved.url, kind: resolved.kind } : null);
      return;
    }

    let cancelled = false;
    setRemotePoster(null);
    sharedAnimeEpisodePosterFetcher
      .fetchSeriesMetadata(spec)
      .then((seriesMeta) => {
        if (cancelled) return;
        const resolved = resolveMetadataPosterForEpisode(item, seriesMeta);
        setRemotePoster(resolved ? { url: resolved.url, kind: resolved.kind } : null);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [item, trackingRecord, folderLabel]);

  useEffect(() => {
    if (!item || savedPoster || remotePoster?.kind === 'episode') {
      setSampledPoster(null);
      return;
    }

    const key = getEpisodePosterCacheKey(item);
    const cached = sharedEpisodePosterSampler.getCached(key);
    if (cached) {
      setSampledPoster(cached.status === 'ready' ? cached.dataUrl : null);
      return;
    }

    let cancelled = false;
    setSampledPoster(null);
    sharedEpisodePosterSampler
      .requestPoster(item)
      .then((url) => {
        if (!cancelled) setSampledPoster(url);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [item, savedPoster, remotePoster?.kind]);

  const effectiveRemote =
    remotePoster && remotePoster.url !== failedRemoteUrl ? remotePoster : null;
  const posterUrl = item
    ? resolveEpisodePosterUrl(
        item,
        resumeRecord && item.fileId ? { [item.fileId]: resumeRecord } : {},
        sampledPoster ? { [getEpisodePosterCacheKey(item)]: sampledPoster } : {},
        effectiveRemote
      )
    : null;

  const safeTotal = Math.max(1, totalSeconds);
  const progressRatio = Math.max(0, Math.min(1, secondsRemaining / safeTotal));

  const episodeMeta =
    item && (item.season !== null || item.episode !== null)
      ? [
          item.season !== null ? `Season ${item.season}` : null,
          item.episode !== null ? `Episode ${item.episode}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : null;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {item && !suppressed && (
          <motion.aside
            key={item.id}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.18, ease: LAYOUT_SETTLE_EASE }}
            role="region"
            aria-label="Up next episode"
            data-testid="up-next-overlay"
            data-no-gesture="true"
            className={`pointer-events-auto absolute right-3 sm:right-5 z-30 w-[min(350px,calc(100vw-24px))] rounded-xl bg-[#0F172A]/96 backdrop-blur-md border border-[#38BDF8]/40 shadow-[0_18px_46px_rgba(3,7,18,0.84)] overflow-hidden transition-[bottom] duration-200 ${
              controlsVisible ? 'bottom-24 sm:bottom-28' : 'bottom-6'
            }`}
          >
            <div className="p-3.5 sm:p-4">
              <div className="flex items-start justify-between gap-3">
                {posterUrl && (
                  <div className="relative w-22 aspect-video rounded-lg overflow-hidden bg-[#030712] border border-[rgba(186,230,253,0.14)] shrink-0 mt-0.5">
                    <img
                      src={posterUrl}
                      alt={`Preview frame for ${item.displayLabel}`}
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (posterUrl.startsWith('https://')) {
                          setFailedRemoteUrl(posterUrl);
                        }
                      }}
                      data-testid="up-next-poster-img"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#BAE6FD]">
                    <span>Up next</span>
                    <span aria-hidden="true" className="text-[#64748B]">
                      ·
                    </span>
                    <span
                      data-testid="up-next-countdown"
                      className="font-mono tabular-nums text-[#38BDF8]"
                    >
                      Playing in {secondsRemaining}s
                    </span>
                  </div>
                  <p
                    data-testid="up-next-title"
                    className="mt-1 text-sm font-semibold text-[#F8FAFC] leading-snug line-clamp-2"
                  >
                    {item.displayLabel}
                  </p>
                  {episodeMeta && (
                    <p className="mt-0.5 text-xs text-[#94A3B8] font-mono tabular-nums">
                      {episodeMeta}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Cancel auto-play next episode"
                  className="min-h-[34px] min-w-[34px] -mt-1 -mr-1 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B] inline-flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-3.5 flex items-center gap-2">
                <button
                  type="button"
                  data-testid="up-next-play-now"
                  onClick={onPlayNow}
                  className="flex-1 min-h-[38px] px-3.5 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Play Now
                </button>
                <button
                  type="button"
                  data-testid="up-next-cancel"
                  onClick={onCancel}
                  className="min-h-[38px] px-3.5 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-[#E2E8F0] text-xs font-medium transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            </div>

            {/* Linear countdown hairline */}
            <div className="h-[2.5px] w-full bg-[#1E293B]" aria-hidden="true">
              <div
                style={{
                  transform: `scaleX(${progressRatio})`,
                  transformOrigin: 'left center',
                }}
                className="h-full w-full bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] transition-transform duration-1000 ease-linear"
              />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
};
