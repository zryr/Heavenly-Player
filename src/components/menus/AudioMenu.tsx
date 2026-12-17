import React from 'react';
import { Check, Moon, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import {
  EQ_LABELS,
  EQ_PRESETS,
  formatEffectiveVolumeLabel,
  LOUDNESS_MODE_PRESETS,
  VOLUME_BOOST_MAX_PCT,
  VOLUME_BOOST_MIN_PCT,
  VOLUME_BOOST_PRESETS,
} from '../../lib/audioLogic';
import { audioRoleLabel, formatSignedMs } from '../../lib/format';
import type {
  AudioEqSettings,
  AudioLoudnessMode,
  SpeechBoost,
  EngineKind,
  EqPresetId,
  MediaAudioTrack,
} from '../../types/player';

interface AudioMenuProps {
  engine: EngineKind;
  tracks: MediaAudioTrack[];
  preferredLanguage: string | null;
  volume: number;
  muted: boolean;
  volumeBoostPct: number;
  loudnessMode: AudioLoudnessMode;
  speechBoost: SpeechBoost;
  onSpeechBoostChange: (value: SpeechBoost) => void;
  audioDelayMs: number;
  eq: AudioEqSettings;
  audioGraphStatus: 'connected' | 'direct' | 'unavailable';
  onSelectTrack: (trackId: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onVolumeBoostChange: (boostPct: number) => void;
  onLoudnessModeChange: (mode: AudioLoudnessMode) => void;
  onAudioDelayChange: (ms: number) => void;
  onEqChange: (eq: AudioEqSettings) => void;
  onSwitchToMoviEngine: () => void;
}

export const AudioMenu: React.FC<AudioMenuProps> = ({
  engine,
  tracks,
  preferredLanguage,
  volume,
  muted,
  volumeBoostPct,
  loudnessMode,
  speechBoost,
  onSpeechBoostChange,
  audioDelayMs,
  eq,
  audioGraphStatus,
  onSelectTrack,
  onVolumeChange,
  onToggleMute,
  onVolumeBoostChange,
  onLoudnessModeChange,
  onAudioDelayChange,
  onEqChange,
  onSwitchToMoviEngine,
}) => {
  const applyPreset = (preset: Exclude<EqPresetId, 'custom'>) => {
    onEqChange({
      bypass: false,
      preset,
      bands: [...EQ_PRESETS[preset].bands] as [number, number, number, number, number],
    });
  };

  const updateBand = (index: number, db: number) => {
    const next = [...eq.bands] as [number, number, number, number, number];
    next[index] = db;
    onEqChange({
      bypass: false,
      preset: 'custom',
      bands: next,
    });
  };

  const activeLoudnessPreset = LOUDNESS_MODE_PRESETS[loudnessMode];
  const hasActiveDynamics = speechBoost !== 'off' || volumeBoostPct > 100 || loudnessMode !== 'off';

  return (
    <div className="space-y-5 text-sm">
      {/* Compact volume control for touch/narrow screens */}
      <section className="md:hidden">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-medium text-[#CBD5E1]">Volume</span>
          <span className="text-xs font-mono tabular-nums text-[#BAE6FD]">
            {formatEffectiveVolumeLabel(volume, volumeBoostPct, muted)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#1E293B] hover:bg-[#283548] text-[#F8FAFC]"
          >
            {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Volume level"
            className="hp-slider flex-1"
          />
        </div>
      </section>

      {/* Audio Tracks */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-medium text-[#CBD5E1]">Audio tracks</h3>
          {preferredLanguage && (
            <span className="text-xs text-[#94A3B8]">
              Preferred: {preferredLanguage.toUpperCase()}
            </span>
          )}
        </div>

        {tracks.length === 0 ? (
          <p className="text-xs text-[#94A3B8] py-2">
            No selectable audio tracks exposed for this file.
          </p>
        ) : (
          <div className="space-y-1">
            {tracks.map((track) => {
              const roleText = audioRoleLabel(track.role);
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onSelectTrack(track.id)}
                  aria-pressed={track.active}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left transition-colors ${
                    track.active
                      ? 'bg-[#38BDF8]/16 text-[#F8FAFC] ring-1 ring-inset ring-[#38BDF8]/30'
                      : 'hover:bg-[#1E293B] text-[#CBD5E1]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{track.label}</div>
                    <div className="text-xs text-[#94A3B8] flex items-center gap-1.5 mt-0.5">
                      <span>{track.codec}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{Math.round(track.sampleRate / 1000)} kHz</span>
                      {roleText && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{roleText}</span>
                        </>
                      )}
                    </div>
                  </div>
                  {track.active && <Check className="w-4 h-4 text-[#38BDF8] shrink-0" />}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <hr className="border-[rgba(186,230,253,0.10)]" />

      {/* Volume Boost (100%–200%) & Dynamic Range Compressor (Dialogue / Night Mode) */}
      <section data-testid="audio-dynamics-section" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-medium text-[#CBD5E1]">Volume boost &amp; night mode</h3>
            <p className="text-[11px] text-[#94A3B8]">
              Amplify quiet mixes up to 200% with automatic peak protection.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              data-testid="volume-boost-value"
              className={`text-xs font-mono tabular-nums font-semibold ${
                volumeBoostPct > 100 ? 'text-[#38BDF8]' : 'text-[#BAE6FD]'
              }`}
            >
              {volumeBoostPct}%
            </span>
            {hasActiveDynamics && (
              <button
                type="button"
                data-testid="audio-dynamics-reset-btn"
                onClick={() => {
                  onVolumeBoostChange(100);
                  onLoudnessModeChange('off');
                  onSpeechBoostChange('off');
                }}
                aria-label="Reset boost, speech and dynamic range"
                className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-md bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1] transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Quick Boost Presets */}
        <div className="grid grid-cols-4 gap-1.5">
          {VOLUME_BOOST_PRESETS.map((pct) => {
            const active = volumeBoostPct === pct;
            return (
              <button
                key={pct}
                type="button"
                data-testid={`volume-boost-preset-${pct}`}
                aria-pressed={active}
                onClick={() => onVolumeBoostChange(pct)}
                className={`min-h-[34px] rounded-lg text-xs font-mono tabular-nums transition-colors ${
                  active
                    ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                    : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                }`}
              >
                {pct}%
              </button>
            );
          })}
        </div>

        <input
          type="range"
          min={VOLUME_BOOST_MIN_PCT}
          max={VOLUME_BOOST_MAX_PCT}
          step={5}
          value={volumeBoostPct}
          onChange={(e) => onVolumeBoostChange(Number(e.target.value))}
          data-testid="volume-boost-slider"
          aria-label="Volume boost percentage"
          className="hp-slider w-full"
        />

        <section className="space-y-1.5 pt-2">
          <h3 className="text-xs font-medium text-[#CBD5E1]">Speech clarity</h3>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#030712]/60 p-1">
            {(['off', 'light', 'clear', 'strong'] as const).map(level => (
              <button key={level} type="button" aria-pressed={speechBoost === level}
                data-testid={`speech-${level}`} onClick={() => onSpeechBoostChange(level)}
                className={`min-h-9 rounded-lg text-xs capitalize ${speechBoost === level ? 'bg-[#7DD3FC] text-[#030712] font-semibold' : 'text-[#CBD5E1] hover:bg-[#1E293B]'}`}>
                {level}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#94A3B8]">Reduces rumble and emphasizes voices without changing your saved EQ.</p>
        </section>
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#CBD5E1] inline-flex items-center gap-1.5">
              <Moon className="w-3 h-3 text-[#38BDF8]" />
              Dynamics & volume normalization
            </span>
            <span
              data-testid="loudness-mode-status"
              className="text-[11px] font-mono text-[#BAE6FD]"
            >
              {activeLoudnessPreset.shortLabel}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Dynamic range compressor mode"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#030712]/60 border border-[rgba(186,230,253,0.08)]"
          >
            {(['off', 'leveler', 'night', 'drc', 'strong', 'voice', 'dialogue'] as AudioLoudnessMode[]).map((modeId) => {
              const preset = LOUDNESS_MODE_PRESETS[modeId];
              const active = loudnessMode === modeId;
              return (
                <button
                  key={modeId}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`loudness-mode-${modeId}`}
                  onClick={() => onLoudnessModeChange(modeId)}
                  className={`min-h-[36px] px-2 rounded-lg text-xs font-medium transition-colors ${modeId === 'dialogue' ? 'col-span-3' : ''} ${
                    active
                      ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                      : 'text-[#CBD5E1] hover:text-[#BAE6FD] hover:bg-[#1E293B]'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-[#94A3B8] leading-relaxed">
            {loudnessMode === 'off' && volumeBoostPct > 100
              ? 'Anti-clipping safety limiter engaged automatically above 100% boost.'
              : activeLoudnessPreset.description}
          </p>
        </div>
      </section>

      <hr className="border-[rgba(186,230,253,0.10)]" />

      {/* Signed Audio Delay */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <div>
            <h3 className="text-xs font-medium text-[#CBD5E1]">Audio delay</h3>
            <p className="text-[11px] text-[#94A3B8]">
              Positive delays sound; negative advances sound ahead of video.
            </p>
          </div>
          <span
            data-testid="audio-delay-value"
            className="text-xs font-mono tabular-nums font-medium text-[#BAE6FD] whitespace-nowrap"
          >
            {formatSignedMs(audioDelayMs)}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5 mt-2">
          {[-100, -25, 0, 25, 100].map((step) => {
            const minDelay = engine === 'native' ? 0 : -1500;
            const maxDelay = 1500;
            const isDisabled =
              step === 0
                ? audioDelayMs === 0
                : step < 0
                  ? audioDelayMs <= minDelay
                  : audioDelayMs >= maxDelay;
            return (
              <button
                key={step}
                type="button"
                onClick={() =>
                  onAudioDelayChange(
                    step === 0
                      ? 0
                      : Math.max(minDelay, Math.min(maxDelay, audioDelayMs + step))
                  )
                }
                disabled={isDisabled}
                className="min-h-[38px] rounded-lg bg-[#1E293B] hover:bg-[#283548] disabled:opacity-35 text-xs font-mono tabular-nums text-[#E2E8F0] transition-colors"
              >
                {step === 0 ? 'Reset' : step > 0 ? `+${step}` : `${step}`}
              </button>
            );
          })}
        </div>

        <input
          type="range"
          min={engine === 'native' ? 0 : -1500}
          max={1500}
          step={10}
          value={engine === 'native' ? Math.max(0, audioDelayMs) : audioDelayMs}
          onChange={(e) => onAudioDelayChange(Number(e.target.value))}
          aria-label="Audio delay in milliseconds"
          className="hp-slider w-full mt-2"
        />

        {engine === 'native' && (
          <div className="mt-2 rounded-lg bg-[#1E293B]/60 border border-[rgba(186,230,253,0.12)] p-2.5 text-xs text-[#CBD5E1] space-y-2">
            <p>
              Native HTML5 playback supports positive delay via Web Audio DelayNode, but cannot advance audio earlier than video.
            </p>
            <button
              type="button"
              onClick={onSwitchToMoviEngine}
              className="min-h-[34px] px-3 rounded-md bg-[#38BDF8]/16 hover:bg-[#38BDF8]/26 text-[#BAE6FD] font-medium transition-colors"
            >
              Switch to WebAudio-clock engine for signed ± delay
            </button>
          </div>
        )}
      </section>

      <hr className="border-[rgba(186,230,253,0.10)]" />

      {/* 5-Band Equalizer */}
      <section>
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div>
            <h3 className="text-xs font-medium text-[#CBD5E1]">Equalizer</h3>
            <p className="text-[11px] text-[#94A3B8]">
              {audioGraphStatus === 'connected'
                ? 'Active on live Web Audio graph with clip headroom'
                : audioGraphStatus === 'unavailable'
                  ? 'Web Audio graph unavailable in this browser'
                  : 'Connects automatically when playback begins'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEqChange({ ...eq, bypass: !eq.bypass })}
              aria-pressed={!eq.bypass}
              className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors ${
                eq.bypass
                  ? 'bg-[#1E293B] text-[#94A3B8]'
                  : 'bg-[#38BDF8]/18 text-[#BAE6FD] ring-1 ring-inset ring-[#38BDF8]/30'
              }`}
            >
              {eq.bypass ? 'Bypassed' : 'Active'}
            </button>
            <button
              type="button"
              onClick={() => applyPreset('flat')}
              aria-label="Reset equalizer to flat"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap gap-1.5 mb-3">
          {(Object.keys(EQ_PRESETS) as Array<Exclude<EqPresetId, 'custom'>>).map((presetKey) => {
            const active = !eq.bypass && eq.preset === presetKey;
            return (
              <button
                key={presetKey}
                type="button"
                onClick={() => applyPreset(presetKey)}
                aria-pressed={active}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                    : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                }`}
              >
                {EQ_PRESETS[presetKey].label}
              </button>
            );
          })}
        </div>

        {/* 5 Band Sliders */}
        <div className={`space-y-2 ${eq.bypass ? 'opacity-45' : ''}`}>
          {EQ_LABELS.map((label, idx) => (
            <div key={label} className="grid grid-cols-[54px_1fr_46px] items-center gap-2">
              <span className="text-[11px] font-mono text-[#94A3B8]">{label}</span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={eq.bands[idx]}
                onChange={(e) => updateBand(idx, Number(e.target.value))}
                aria-label={`${label} equalizer gain`}
                className="hp-slider w-full"
              />
              <span className="text-[11px] font-mono tabular-nums text-right text-[#E2E8F0]">
                {eq.bands[idx] > 0 ? `+${eq.bands[idx].toFixed(1)}` : eq.bands[idx].toFixed(1)} dB
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
