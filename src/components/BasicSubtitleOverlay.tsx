import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  completeBasicSubtitleFadeOut,
  computeSubtitleBottomClass,
  computeSubtitleOverlayStyle,
  EMPTY_SUBTITLE_FADE_SNAPSHOT,
  SUBTITLE_FADE_OUT_MS,
  transitionBasicSubtitleFadeState,
  type BasicSubtitleFadeSnapshot,
} from '../lib/subtitleStyleLogic';
import type { SubtitleAppearanceSettings, TranscriptCue } from '../types/player';

interface BasicSubtitleOverlayProps {
  enabled: boolean;
  contextKey: string;
  activeCues: TranscriptCue[];
  appearance: SubtitleAppearanceSettings;
  controlsVisible: boolean;
}

/**
 * Basic readable text subtitle overlay (SRT / VTT / plain-text fallback) with
 * subtle GPU-composited CSS fade-in and fade-out transitions.
 * Retains the outgoing caption strictly for the short fade-out window so lines
 * dissolve gently instead of vanishing harshly, while clearing immediately if
 * subtitles are disabled or the active track/file changes.
 */
export const BasicSubtitleOverlay: React.FC<BasicSubtitleOverlayProps> = ({
  enabled,
  contextKey,
  activeCues,
  appearance,
  controlsVisible,
}) => {
  const [fadeState, setFadeState] = useState<BasicSubtitleFadeSnapshot>(() =>
    transitionBasicSubtitleFadeState(EMPTY_SUBTITLE_FADE_SNAPSHOT, {
      enabled,
      contextKey,
      activeCues,
    })
  );
  // Tracks whether the mounted layer has painted at least once so the initial
  // mount genuinely runs the CSS fade-in transition from opacity 0 -> 1.
  const [entered, setEntered] = useState(false);
  const exitTimerRef = useRef<number | null>(null);
  const enterRafRef = useRef<number | null>(null);

  useEffect(() => {
    setFadeState((prev) =>
      transitionBasicSubtitleFadeState(prev, {
        enabled,
        contextKey,
        activeCues,
      })
    );
  }, [enabled, contextKey, activeCues]);

  const hasMountedContent = fadeState.renderedCues.length > 0 && fadeState.phase !== 'hidden';

  // Drive smooth initial fade-in on mount and clean unmount after CSS fade-out
  useEffect(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (enterRafRef.current !== null) {
      window.cancelAnimationFrame(enterRafRef.current);
      enterRafRef.current = null;
    }

    if (!hasMountedContent) {
      setEntered(false);
      return;
    }

    if (fadeState.phase === 'visible') {
      if (!entered) {
        enterRafRef.current = window.requestAnimationFrame(() => {
          enterRafRef.current = window.requestAnimationFrame(() => {
            enterRafRef.current = null;
            setEntered(true);
          });
        });
      }
    } else if (fadeState.phase === 'exiting') {
      setEntered(false);
      // Safety fallback in case transitionend doesn't fire (e.g. reduced motion or background tab)
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        setFadeState((prev) => completeBasicSubtitleFadeOut(prev));
      }, SUBTITLE_FADE_OUT_MS + 45);
    }

    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (enterRafRef.current !== null) {
        window.cancelAnimationFrame(enterRafRef.current);
        enterRafRef.current = null;
      }
    };
  }, [hasMountedContent, fadeState.phase, entered]);

  const subtitleOverlayStyle = useMemo(
    () => computeSubtitleOverlayStyle(appearance),
    [appearance]
  );

  if (!hasMountedContent) return null;

  const isVisuallyShown = fadeState.phase === 'visible' && entered;

  return (
    <div
      data-testid="basic-subtitle-overlay"
      data-subtitle-bg={appearance.backgroundStyle}
      data-subtitle-pos={appearance.position}
      data-subtitle-scale={appearance.fontScalePct}
      data-subtitle-phase={fadeState.phase}
      data-subtitle-visible={isVisuallyShown ? 'true' : 'false'}
      aria-live="off"
      className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-14 max-w-[88%] text-center transition-[bottom] duration-200 ${computeSubtitleBottomClass(
        appearance.position,
        controlsVisible
      )}`}
    >
      <div
        data-testid="basic-subtitle-surface"
        data-subtitle-visible={isVisuallyShown ? 'true' : 'false'}
        onTransitionEnd={(e) => {
          if (e.target !== e.currentTarget || e.propertyName !== 'opacity') return;
          if (fadeState.phase === 'exiting') {
            setFadeState((prev) => completeBasicSubtitleFadeOut(prev));
          }
        }}
        className={`hp-basic-subtitle-layer ${subtitleOverlayStyle.boxClassName}`}
      >
        <div className="space-y-1">
          {fadeState.renderedCues.map((cue) => (
            <p
              key={cue.id}
              style={subtitleOverlayStyle.textStyle}
              className="hp-basic-subtitle hp-basic-subtitle-cue font-medium leading-snug text-white whitespace-pre-line"
            >
              {cue.text}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
};
