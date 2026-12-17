import React, { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Film,
  RefreshCw,
  Search,
  Unlink,
} from 'lucide-react';
import { sanitizeRemotePosterUrl } from '../lib/animeEpisodePosterLogic';
import { buildAniListAuthUrl, buildMalAuth } from '../lib/animeTracker';
import type {
  AnimeCandidate,
  AnimeProviderId,
  ConfirmedAnimeMatch,
  FileTrackingRecord,
  ParsedFilename,
  ProviderConnectionConfig,
} from '../types/player';

interface AnimeTrackerPanelProps {
  providers: Record<AnimeProviderId, ProviderConnectionConfig>;
  parsedFilename: ParsedFilename | null;
  currentRecord: FileTrackingRecord | null;
  sameShowFallback: {
    title: string;
    suggestedEpisode: number | null;
    baseMatch: ConfirmedAnimeMatch;
  } | null;
  searchResults: AnimeCandidate[];
  searching: boolean;
  searchError: string | null;
  isProxied: boolean;
  onUpdateProvider: (
    id: AnimeProviderId,
    updater: (prev: ProviderConnectionConfig) => ProviderConnectionConfig
  ) => void;
  onSearch: (query: string) => void;
  onConfirmMatch: (match: ConfirmedAnimeMatch) => void;
  onSkipTracking: () => void;
  onRetryProvider: (provider: AnimeProviderId) => void;
}

const CandidateCoverThumb: React.FC<{ src?: string; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  const safeUrl = sanitizeRemotePosterUrl(src);
  if (!safeUrl || failed) {
    return (
      <div className="w-8 h-11 rounded-md bg-[#030712] border border-[rgba(186,230,253,0.14)] flex items-center justify-center shrink-0">
        <Film className="w-3.5 h-3.5 text-[#38BDF8]/55" aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={safeUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-8 h-11 rounded-md object-cover bg-[#030712] border border-[rgba(186,230,253,0.14)] shrink-0"
    />
  );
};

export const AnimeTrackerPanel: React.FC<AnimeTrackerPanelProps> = ({
  providers,
  parsedFilename,
  currentRecord,
  sameShowFallback,
  searchResults,
  searching,
  searchError,
  isProxied,
  onUpdateProvider,
  onSearch,
  onConfirmMatch,
  onSkipTracking,
  onRetryProvider,
}) => {
  const [query, setQuery] = useState(
    parsedFilename?.cleanedTitle || sameShowFallback?.title || ''
  );
  const [manualEpisode, setManualEpisode] = useState<string>(
    String(
      currentRecord?.match.episode ??
        parsedFilename?.episode ??
        sameShowFallback?.suggestedEpisode ??
        ''
    )
  );
  const [showPicker, setShowPicker] = useState(!currentRecord);
  const [showAuthConfig, setShowAuthConfig] = useState(false);

  // Sync draft search/episode inputs when switching files while the panel remains open
  useEffect(() => {
    setQuery(parsedFilename?.cleanedTitle || sameShowFallback?.title || '');
    setManualEpisode(
      String(
        currentRecord?.match.episode ??
          parsedFilename?.episode ??
          sameShowFallback?.suggestedEpisode ??
          ''
      )
    );
    setShowPicker(!currentRecord);
  }, [
    parsedFilename?.cleanedTitle,
    parsedFilename?.episode,
    currentRecord?.fileId,
    currentRecord?.match.episode,
    sameShowFallback?.title,
    sameShowFallback?.suggestedEpisode,
  ]);

  const anyEnabled = providers.anilist.enabled || providers.mal.enabled;

  const parsedEpNum = () => {
    const n = Number(manualEpisode);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
  };

  const handleConfirmCandidate = (cand: AnimeCandidate) => {
    const ep = parsedEpNum() ?? parsedFilename?.episode ?? null;
    onConfirmMatch({
      title: cand.title,
      anilistId: cand.anilistId,
      malId: cand.malId,
      episode: ep,
      episodeEnd: parsedFilename?.episodeEnd ?? null,
      totalEpisodes: cand.episodes,
      season: parsedFilename?.season ?? null,
      confirmedAt: Date.now(),
      source: 'manual',
      existingStatus: cand.existingStatus,
      existingProgress: cand.existingProgress,
    });
    setShowPicker(false);
  };

  const handleConfirmLocalOnly = () => {
    const title = query.trim() || parsedFilename?.cleanedTitle || parsedFilename?.title;
    if (!title) return;
    onConfirmMatch({
      title,
      episode: parsedEpNum() ?? parsedFilename?.episode ?? null,
      episodeEnd: parsedFilename?.episodeEnd ?? null,
      season: parsedFilename?.season ?? null,
      confirmedAt: Date.now(),
      source: 'detected',
    });
    setShowPicker(false);
  };

  const [authError, setAuthError] = useState('');
  const redirect = window.location.origin + window.location.pathname;
  const startMal = () => {
    try {
      const auth = buildMalAuth(providers.mal.clientId ?? '', providers.mal.connectorUrl ?? '', redirect);
      window.sessionStorage.setItem('hp_mal_auth', JSON.stringify(auth.pending));
      window.location.assign(auth.url);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Check browser storage and connector settings.');
    }
  };

  const handleStartAniListOAuth = () => {
    const cid = providers.anilist.clientId?.trim();
    if (!cid) return;
    const { url, state } = buildAniListAuthUrl(cid);
    try {
      window.sessionStorage.setItem('hp_anilist_oauth_state', state);
      window.sessionStorage.setItem('hp_anilist_oauth_origin', window.location.origin);
    } catch {
      setAuthError('Allow session storage before signing in.');
      return;
    }
    window.location.assign(url);
  };

  return (
    <div className="space-y-4 text-sm">
      {/* Independent provider toggles */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-medium text-[#CBD5E1]">Tracking providers</h3>
          <button
            type="button"
            onClick={() => setShowAuthConfig((v) => !v)}
            className="text-xs text-[#BAE6FD] hover:underline"
          >
            {showAuthConfig ? 'Hide connections' : 'Configure accounts'}
          </button>
        </div>

        {(['anilist', 'mal'] as AnimeProviderId[]).map((pid) => {
          const cfg = providers[pid];
          const label = pid === 'anilist' ? 'AniList' : 'MyAnimeList';
          return (
            <div
              key={pid}
              className="flex items-center justify-between gap-3 rounded-lg bg-[#1E293B]/60 border border-[rgba(186,230,253,0.10)] px-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="font-medium text-[#F8FAFC]">{label}</div>
                <div className="text-xs text-[#94A3B8]">
                  {!cfg.enabled
                    ? 'Off'
                    : cfg.connected
                      ? `Connected${cfg.username ? ` · ${cfg.username}` : ''}`
                      : 'Enabled · Local tracking only (not signed in)'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cfg.enabled}
                aria-label={`Toggle ${label} sync`}
                onClick={() =>
                  onUpdateProvider(pid, (prev) => ({ ...prev, enabled: !prev.enabled }))
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  cfg.enabled ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    cfg.enabled ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </section>

      {/* Optional OAuth Connection Config */}
      {showAuthConfig && (
        <section className="rounded-lg bg-[#0B1120] border border-[rgba(186,230,253,0.12)] p-3 space-y-3 text-xs">
          <details className="rounded-xl bg-[#1E293B]/60 p-3 text-[#CBD5E1] leading-relaxed" open={!providers.anilist.connected && !providers.mal.connected}>
            <summary className="cursor-pointer text-[#BAE6FD] font-medium">How to connect and sync</summary>
            <p className="mt-2">Use this exact redirect URL for either service.</p>
            <code className="select-all break-all block rounded bg-[#030712]/65 p-2 my-1">{redirect}</code>
            <ol className="list-decimal pl-4 space-y-2 mt-2">
              <li><a className="text-[#7DD3FC] underline" target="_blank" rel="noopener noreferrer" href="https://anilist.co/settings/developer">AniList developer settings</a> — create a client with this URL, paste its numeric client ID below, then sign in.</li>
              <li><a className="text-[#7DD3FC] underline" target="_blank" rel="noopener noreferrer" href="https://myanimelist.net/apiconfig">MyAnimeList app settings</a> — register a web app and set the same redirect. Follow the <a href="https://github.com/zryr/Heavenly-Player#optional-oauth-configuration-anilist--myanimelist" target="_blank" rel="noopener noreferrer" className="text-[#7DD3FC] underline">connector guide</a>. Enter its HTTPS URL and the client ID below. Keep secrets on your server.</li>
              <li>Approve access, then reopen your video. Check for Connected, search for the show and confirm the correct season and episode. Choose the AniList result when linking both services.</li>
              <li>Confirm Watched at the end to update progress. Check each provider’s status and use Retry if needed.</li>
            </ol>
            <p className="mt-2">Sign-in leaves this page. Tokens stay in this browser between visits. Disconnect on shared devices.</p>
          </details>
          {authError && <p role="alert" className="text-amber-200">{authError}</p>}
          {isProxied && (
            <p className="text-amber-200 bg-amber-500/12 border border-amber-400/25 rounded-md p-2">
              Open Heavenly Player on its directly hosted HTTPS origin before signing into AniList or MAL.
            </p>
          )}

          {/* AniList OAuth */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#F8FAFC]">AniList OAuth (Browser)</span>
              {providers.anilist.connected && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProvider('anilist', (p) => ({
                      ...p,
                      connected: false,
                      accessToken: undefined,
                      username: undefined,
                    }))
                  }
                  className="text-rose-300 hover:underline inline-flex items-center gap-1"
                >
                  <Unlink className="w-3 h-3" /> Disconnect
                </button>
              )}
            </div>
            <input
              type="text"
              value={providers.anilist.clientId ?? ''}
              onChange={(e) =>
                onUpdateProvider('anilist', (p) => ({ ...p, clientId: e.target.value }))
              }
              placeholder="AniList OAuth Client ID"
              aria-label="AniList OAuth Client ID"
              className="w-full h-9 px-2.5 rounded-md bg-[#030712]/70 border border-[rgba(186,230,253,0.14)] text-[#F8FAFC] placeholder:text-[#64748B]"
            />
            <button
              type="button"
              disabled={!/^\d+$/.test(providers.anilist.clientId?.trim() ?? '') || isProxied}
              onClick={handleStartAniListOAuth}
              className="min-h-[34px] px-3 rounded-md bg-[#38BDF8]/18 hover:bg-[#38BDF8]/28 disabled:opacity-40 text-[#BAE6FD] font-medium inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Sign in with AniList
            </button>
          </div>

          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* MAL Connector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#F8FAFC]">MyAnimeList Connector</span>
              {providers.mal.connected && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProvider('mal', (p) => ({
                      ...p,
                      connected: false,
                      accessToken: undefined,
                      username: undefined,
                    }))
                  }
                  className="text-rose-300 hover:underline inline-flex items-center gap-1"
                >
                  <Unlink className="w-3 h-3" /> Disconnect
                </button>
              )}
            </div>
            <p className="text-[#94A3B8]">
              MAL blocks direct browser CORS requests. Point this at the optional standalone connector in{' '}
              <code className="font-mono text-[#BAE6FD]">connectors/mal-oauth-proxy</code>.
            </p>
            <input
              type="text"
              aria-label="MyAnimeList client ID"
              placeholder="MyAnimeList client ID"
              value={providers.mal.clientId ?? ''}
              onChange={e => onUpdateProvider('mal', p => ({ ...p, clientId: e.target.value, connected: false, accessToken: undefined, expiresAt: undefined }))}
              className="w-full h-9 px-2.5 rounded-md bg-[#030712]/70 border border-white/15 text-[#F8FAFC]"
            />
            <input
              type="url"
              value={providers.mal.connectorUrl ?? ''}
              onChange={(e) =>
                onUpdateProvider('mal', (p) => ({ ...p, connectorUrl: e.target.value, connected: false, accessToken: undefined, expiresAt: undefined }))
              }
              placeholder="https://your-mal-connector.example.com"
              aria-label="MyAnimeList connector URL"
              className="w-full h-9 px-2.5 rounded-md bg-[#030712]/70 border border-[rgba(186,230,253,0.14)] text-[#F8FAFC] placeholder:text-[#64748B]"
            />
            <p className="text-amber-200">Use only a connector you trust. It receives your account token.</p>
            <button type="button" onClick={startMal} disabled={isProxied || !providers.mal.clientId?.trim() || !providers.mal.connectorUrl?.trim()}
              className="min-h-9 rounded-md px-3 text-[#BAE6FD] bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 disabled:opacity-40">
              Sign in with MyAnimeList
            </button>
          </div>
        </section>
      )}

      {!anyEnabled ? (
        <p className="text-xs text-[#94A3B8] leading-relaxed">
          Both AniList and MyAnimeList are off. Filenames stay completely on-device and no metadata lookups run until you enable a provider above.
        </p>
      ) : (
        <>
          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* Same-show fallback when file is unidentified */}
          {!currentRecord && sameShowFallback && parsedFilename?.needsReview && (
            <section className="rounded-lg bg-[#38BDF8]/12 border border-[#38BDF8]/30 p-3 space-y-2.5">
              <div className="text-xs text-[#BAE6FD]">
                Unrecognized file. Continue watching{' '}
                <strong className="text-[#F8FAFC]">{sameShowFallback.title}</strong>
                {sameShowFallback.suggestedEpisode !== null
                  ? ` (Episode ${sameShowFallback.suggestedEpisode})`
                  : ''}
                ?
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onConfirmMatch({
                      ...sameShowFallback.baseMatch,
                      episode: sameShowFallback.suggestedEpisode ?? parsedEpNum(),
                      confirmedAt: Date.now(),
                      source: 'same-show',
                    });
                    setShowPicker(false);
                  }}
                  className="min-h-[34px] px-3 rounded-md bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-xs font-semibold"
                >
                  Same show
                </button>
                <button
                  type="button"
                  onClick={() => setShowPicker(true)}
                  className="min-h-[34px] px-3 rounded-md bg-[#1E293B] hover:bg-[#283548] text-xs text-[#F8FAFC]"
                >
                  Choose another
                </button>
                <button
                  type="button"
                  onClick={onSkipTracking}
                  className="min-h-[34px] px-3 rounded-md bg-[#0F172A] hover:bg-[#1E293B] text-xs text-[#CBD5E1]"
                >
                  Skip tracking
                </button>
              </div>
            </section>
          )}

          {/* Confirmed current match & provider sync statuses */}
          {currentRecord && !showPicker && (
            <section className="rounded-lg bg-[#1E293B]/60 border border-[rgba(186,230,253,0.12)] p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-[#F8FAFC] truncate">
                    {currentRecord.match.title}
                  </div>
                  <div className="text-xs text-[#CBD5E1] mt-0.5 tabular-nums">
                    {currentRecord.match.episode !== null
                      ? currentRecord.match.episodeEnd
                        ? `Episodes ${currentRecord.match.episode}–${currentRecord.match.episodeEnd}`
                        : `Episode ${currentRecord.match.episode}`
                      : 'Episode unset'}
                    {currentRecord.match.totalEpisodes
                      ? ` / ${currentRecord.match.totalEpisodes}`
                      : ''}
                    {' · '}
                    {currentRecord.watchedConfirmed
                      ? 'Marked watched'
                      : currentRecord.markedWatching
                        ? 'Watching'
                        : 'Linked'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPicker(true)}
                  className="min-h-[32px] px-2.5 rounded-md bg-[#1E293B] hover:bg-[#283548] text-xs text-[#BAE6FD]"
                >
                  Change
                </button>
              </div>

              {/* Per-provider sync results */}
              <div className="space-y-1.5 pt-1 border-t border-[rgba(186,230,253,0.10)]">
                {(['anilist', 'mal'] as AnimeProviderId[]).map((pid) => {
                  const res = currentRecord.providerResults[pid];
                  if (!providers[pid].enabled && !res) return null;
                  return (
                    <div
                      key={pid}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-[#94A3B8]">
                        {pid === 'anilist' ? 'AniList' : 'MAL'}:{' '}
                        <span
                          className={
                            res?.status === 'error'
                              ? 'text-rose-300'
                              : res?.status === 'synced'
                                ? 'text-emerald-300'
                                : 'text-[#CBD5E1]'
                          }
                        >
                          {res?.message || (providers[pid].connected ? 'Ready' : 'Local only')}
                        </span>
                      </span>
                      {res?.status === 'error' && providers[pid].enabled && (
                        <button
                          type="button"
                          onClick={() => onRetryProvider(pid)}
                          className="min-h-[28px] px-2 rounded bg-[#1E293B] hover:bg-[#283548] text-[#BAE6FD] inline-flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" /> Retry
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filename detection + manual search & episode confirmation */}
          {(showPicker || !currentRecord) && (
            <section className="space-y-3">
              {parsedFilename && (
                <div className="text-xs text-[#94A3B8] space-y-1">
                  <div>
                    Detected:{' '}
                    <span className="text-[#E2E8F0] font-medium">
                      {parsedFilename.cleanedTitle || 'Unknown title'}
                    </span>
                    {parsedFilename.episode !== null && (
                      <span className="font-mono tabular-nums text-[#BAE6FD]">
                        {' '}
                        · Ep {parsedFilename.episode}
                        {parsedFilename.episodeEnd ? `-${parsedFilename.episodeEnd}` : ''}
                      </span>
                    )}
                    {parsedFilename.releaseVersion && (
                      <span> · v{parsedFilename.releaseVersion}</span>
                    )}
                  </div>
                  {parsedFilename.reviewReasons.length > 0 && (
                    <p className="text-amber-200/90">
                      {parsedFilename.reviewReasons[0]}
                    </p>
                  )}
                </div>
              )}

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onSearch(query);
                  }}
                  placeholder="Search anime title…"
                  aria-label="Search anime title"
                  className="flex-1 h-10 px-3 rounded-lg bg-[#030712]/60 border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
                />
                <input
                  type="number"
                  min={1}
                  value={manualEpisode}
                  onChange={(e) => setManualEpisode(e.target.value)}
                  placeholder="Ep"
                  aria-label="Episode number"
                  className="w-16 h-10 px-2 rounded-lg bg-[#030712]/60 border border-[rgba(186,230,253,0.14)] text-xs font-mono tabular-nums text-[#F8FAFC] text-center"
                />
                <button
                  type="button"
                  onClick={() => onSearch(query)}
                  disabled={searching || !query.trim()}
                  aria-label="Search enabled providers"
                  className="min-h-[40px] px-3 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] disabled:opacity-40 text-[#030712] text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Search className="w-3.5 h-3.5" />
                  Search
                </button>
              </div>

              {searchError && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/20 rounded-lg px-2.5 py-2">
                  {searchError}
                </p>
              )}

              {searchResults.length > 0 && (
                <div className="space-y-1 max-h-56 overflow-y-auto hp-scroll">
                  {searchResults.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => handleConfirmCandidate(cand)}
                      className="w-full px-2.5 py-2 rounded-lg bg-[#1E293B]/60 hover:bg-[#38BDF8]/16 text-left flex items-center justify-between gap-2.5 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CandidateCoverThumb src={cand.coverImage} alt={`${cand.title} cover`} />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#F8FAFC] truncate">
                            {cand.title}
                          </div>
                          <div className="text-[11px] text-[#94A3B8] tabular-nums">
                            {cand.format || 'ANIME'}
                            {cand.seasonYear ? ` · ${cand.seasonYear}` : ''}
                            {cand.episodes ? ` · ${cand.episodes} eps` : ''}
                            {cand.existingProgress != null
                              ? ` · Watched ${cand.existingProgress}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <Check className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmLocalOnly}
                  disabled={!query.trim()}
                  className="min-h-[36px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] disabled:opacity-40 text-xs font-medium text-[#F8FAFC]"
                >
                  Confirm & mark watching
                </button>
                <button
                  type="button"
                  onClick={onSkipTracking}
                  className="min-h-[36px] px-3 rounded-lg text-xs text-[#94A3B8] hover:text-[#BAE6FD]"
                >
                  Skip tracking
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
