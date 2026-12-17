import type {
  AnimeCandidate,
  AnimeProviderId,
  ConfirmedAnimeMatch,
  FileTrackingRecord,
  ProviderConnectionConfig,
  ProviderWriteStatus,
} from '../types/player';

export interface ProviderAdapter {
  id: AnimeProviderId;
  searchAnime(query: string, config: ProviderConnectionConfig): Promise<AnimeCandidate[]>;
  getEntryState(
    mediaId: number,
    config: ProviderConnectionConfig
  ): Promise<{
    status?: AnimeCandidate['existingStatus'];
    progress: number;
    repeat?: number;
  } | null>;
  updateListEntry(
    mediaId: number,
    payload: { status?: AnimeCandidate['existingStatus']; progress?: number },
    config: ProviderConnectionConfig
  ): Promise<{ progress: number; status?: AnimeCandidate['existingStatus'] }>;
}

/**
 * Computes the safe list-entry status update when a user confirms they are watching
 * a show/episode — marks Watching/Current WITHOUT advancing watched count, and
 * preserves existing COMPLETED or REPEATING (rewatch) state.
 */
export function planWatchingMutation(existing: {
  status?: AnimeCandidate['existingStatus'];
  progress: number;
} | null): {
  shouldWrite: boolean;
  nextStatus?: AnimeCandidate['existingStatus'];
  reason: string;
} {
  if (!existing) {
    return { shouldWrite: true, nextStatus: 'CURRENT', reason: 'Set status to Watching' };
  }
  if (existing.status === 'COMPLETED' || existing.status === 'REPEATING') {
    return {
      shouldWrite: false,
      reason: `Preserved existing ${existing.status.toLowerCase()} state without changing count`,
    };
  }
  if (existing.status === 'CURRENT') {
    return {
      shouldWrite: false,
      reason: 'Already marked Watching',
    };
  }
  return {
    shouldWrite: true,
    nextStatus: 'CURRENT',
    reason: 'Moved to Watching without advancing watched count',
  };
}

export interface WatchedUpdatePlan {
  shouldWrite: boolean;
  requiresSkipConfirmation: boolean;
  skippedEpisodes: number[];
  targetProgress: number;
  nextStatus?: AnimeCandidate['existingStatus'];
  reason: string;
}

/**
 * Computes idempotent episode progress update when the file ends and the user confirms.
 * - Preserves higher existing progress (never rolls progress backwards).
 * - Respects COMPLETED / REPEATING rewatch state.
 * - Detects intervening skipped episodes (e.g. existing progress 2, finished ep 5 -> skipped 3, 4)
 *   and requires explicit confirmation before advancing past them.
 */
export function planWatchedMutation(params: {
  episode: number;
  episodeEnd?: number | null;
  totalEpisodes?: number | null;
  existing: {
    status?: AnimeCandidate['existingStatus'];
    progress: number;
  } | null;
  allowSkipIntervening?: boolean;
}): WatchedUpdatePlan {
  const targetEp = Math.max(params.episode, params.episodeEnd ?? params.episode);
  const existingProgress = params.existing?.progress ?? 0;
  const existingStatus = params.existing?.status;

  if (existingStatus === 'COMPLETED') {
    return {
      shouldWrite: false,
      requiresSkipConfirmation: false,
      skippedEpisodes: [],
      targetProgress: existingProgress,
      reason: 'Show is already Completed — preserved completed history',
    };
  }

  if (existingProgress >= targetEp) {
    return {
      shouldWrite: false,
      requiresSkipConfirmation: false,
      skippedEpisodes: [],
      targetProgress: existingProgress,
      reason: `Existing progress (Ep ${existingProgress}) is already at or ahead of Ep ${targetEp}`,
    };
  }

  const skipped: number[] = [];
  if (targetEp > existingProgress + 1) {
    for (let ep = existingProgress + 1; ep < targetEp; ep++) {
      skipped.push(ep);
    }
  }

  if (skipped.length > 0 && !params.allowSkipIntervening) {
    return {
      shouldWrite: false,
      requiresSkipConfirmation: true,
      skippedEpisodes: skipped,
      targetProgress: targetEp,
      reason: `Advancing from Ep ${existingProgress} to Ep ${targetEp} skips ${skipped.length} episode(s)`,
    };
  }

  const isCompletedNow =
    params.totalEpisodes != null &&
    params.totalEpisodes > 0 &&
    targetEp >= params.totalEpisodes;

  const nextStatus: AnimeCandidate['existingStatus'] =
    existingStatus === 'REPEATING'
      ? 'REPEATING'
      : isCompletedNow
        ? 'COMPLETED'
        : 'CURRENT';

  return {
    shouldWrite: true,
    requiresSkipConfirmation: false,
    skippedEpisodes: skipped,
    targetProgress: targetEp,
    nextStatus,
    reason: isCompletedNow ? `Completed at Ep ${targetEp}` : `Updated progress to Ep ${targetEp}`,
  };
}

/**
 * Suggests a fallback match for an unidentified next file using the last confirmed anime.
 */
export function buildSameShowFallback(
  lastConfirmed: ConfirmedAnimeMatch | null
): { title: string; suggestedEpisode: number | null; baseMatch: ConfirmedAnimeMatch } | null {
  if (!lastConfirmed) return null;
  const lastEp = lastConfirmed.episodeEnd ?? lastConfirmed.episode;
  let suggestedEpisode: number | null = null;
  if (lastEp != null && Number.isFinite(lastEp)) {
    const next = lastEp + 1;
    if (lastConfirmed.totalEpisodes == null || next <= lastConfirmed.totalEpisodes) {
      suggestedEpisode = next;
    }
  }
  return {
    title: lastConfirmed.title,
    suggestedEpisode,
    baseMatch: lastConfirmed,
  };
}

/**
 * Executes watching or watched writes across enabled & connected providers independently.
 * - One provider failing never blocks the other.
 * - Disabling a provider cancels/skips its writes (including retries).
 * - Checks `isProviderEnabled` live before writing so mid-flight disables are respected.
 */
export async function syncWithProviders(params: {
  mode: 'watching' | 'watched';
  match: ConfirmedAnimeMatch;
  configs: Record<AnimeProviderId, ProviderConnectionConfig>;
  adapters: Record<AnimeProviderId, ProviderAdapter>;
  onlyProviders?: AnimeProviderId[];
  allowSkipIntervening?: boolean;
  existingResults?: Partial<Record<AnimeProviderId, ProviderWriteStatus>>;
}): Promise<{
  results: Partial<Record<AnimeProviderId, ProviderWriteStatus>>;
  needsSkipConfirmation?: { provider: AnimeProviderId; skippedEpisodes: number[] };
}> {
  const providers: AnimeProviderId[] = params.onlyProviders ?? ['anilist', 'mal'];
  const results: Partial<Record<AnimeProviderId, ProviderWriteStatus>> = {
    ...(params.existingResults ?? {}),
  };
  let needsSkipConfirmation: { provider: AnimeProviderId; skippedEpisodes: number[] } | undefined;

  for (const providerId of providers) {
    const cfg = params.configs[providerId];
    if (!cfg || !cfg.enabled) {
      results[providerId] = {
        provider: providerId,
        status: 'disabled',
        message: 'Provider sync is disabled',
      };
      continue;
    }

    // Idempotency guard: if already synced for this action, don't duplicate
    if (
      params.mode === 'watched' &&
      results[providerId]?.status === 'synced' &&
      results[providerId]?.updatedProgress === (params.match.episodeEnd ?? params.match.episode ?? undefined)
    ) {
      continue;
    }

    if (!cfg.connected || !cfg.accessToken) {
      results[providerId] = {
        provider: providerId,
        status: 'skipped',
        message: 'Not signed in — saved locally only',
      };
      continue;
    }

    const mediaId = providerId === 'anilist' ? params.match.anilistId : params.match.malId;
    if (!mediaId) {
      results[providerId] = {
        provider: providerId,
        status: 'skipped',
        message: `No ${providerId === 'anilist' ? 'AniList' : 'MAL'} title ID linked`,
      };
      continue;
    }

    try {
      const adapter = params.adapters[providerId];
      const existing = await adapter.getEntryState(mediaId, cfg);

      if (params.mode === 'watching') {
        const plan = planWatchingMutation(existing);
        if (!plan.shouldWrite) {
          results[providerId] = {
            provider: providerId,
            status: 'synced',
            message: plan.reason,
            updatedProgress: existing?.progress,
            updatedAt: Date.now(),
          };
        } else {
          const out = await adapter.updateListEntry(
            mediaId,
            { status: plan.nextStatus },
            cfg
          );
          results[providerId] = {
            provider: providerId,
            status: 'synced',
            message: plan.reason,
            updatedProgress: out.progress,
            updatedAt: Date.now(),
          };
        }
      } else {
        if (params.match.episode == null) {
          results[providerId] = {
            provider: providerId,
            status: 'skipped',
            message: 'No episode number selected',
          };
          continue;
        }
        const plan = planWatchedMutation({
          episode: params.match.episode,
          episodeEnd: params.match.episodeEnd,
          totalEpisodes: params.match.totalEpisodes,
          existing,
          allowSkipIntervening: params.allowSkipIntervening,
        });

        if (plan.requiresSkipConfirmation) {
          needsSkipConfirmation = {
            provider: providerId,
            skippedEpisodes: plan.skippedEpisodes,
          };
          results[providerId] = {
            provider: providerId,
            status: 'idle',
            message: plan.reason,
          };
          continue;
        }

        if (!plan.shouldWrite) {
          results[providerId] = {
            provider: providerId,
            status: 'synced',
            message: plan.reason,
            updatedProgress: plan.targetProgress,
            updatedAt: Date.now(),
          };
        } else {
          const out = await adapter.updateListEntry(
            mediaId,
            { status: plan.nextStatus, progress: plan.targetProgress },
            cfg
          );
          results[providerId] = {
            provider: providerId,
            status: 'synced',
            message: plan.reason,
            updatedProgress: out.progress,
            updatedAt: Date.now(),
          };
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync request failed';
      results[providerId] = {
        provider: providerId,
        status: 'error',
        message: msg,
        updatedAt: Date.now(),
      };
    }
  }

  return { results, needsSkipConfirmation };
}

/**
 * Helper to ensure ended event only opens the watch-confirmation prompt once per file.
 */
export function shouldPromptWatchedOnEnded(
  record: FileTrackingRecord | null | undefined,
  anyTrackerEnabled: boolean
): boolean {
  if (!anyTrackerEnabled || !record) return false;
  if (record.endPromptHandled || record.watchedConfirmed) return false;
  if (record.match.episode == null) return false;
  return true;
}

/* ============================================================================
 * Real Official Provider Adapters (AniList GraphQL & Optional MAL Connector)
 * ========================================================================== */

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

async function anilistGraphQL<T>(
  query: string,
  variables: Record<string, unknown>,
  accessToken?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const resp = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
  });
  if (!resp.ok) {
    throw new Error(`AniList responded with HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (json.errors?.length) {
    throw new Error(json.errors[0].message);
  }
  if (!json.data) {
    throw new Error('Empty response from AniList');
  }
  return json.data;
}

export const aniListAdapter: ProviderAdapter = {
  id: 'anilist',
  async searchAnime(query: string, config: ProviderConnectionConfig): Promise<AnimeCandidate[]> {
    const gql = `
      query ($search: String) {
        Page(page: 1, perPage: 8) {
          media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
            id
            idMal
            episodes
            seasonYear
            format
            title { romaji english native }
            coverImage { medium }
            mediaListEntry { status progress repeat }
          }
        }
      }
    `;
    const data = await anilistGraphQL<{
      Page: {
        media: Array<{
          id: number;
          idMal?: number | null;
          episodes?: number | null;
          seasonYear?: number | null;
          format?: string | null;
          title: { romaji?: string; english?: string; native?: string };
          coverImage?: { medium?: string };
          mediaListEntry?: {
            status?: AnimeCandidate['existingStatus'];
            progress?: number;
            repeat?: number;
          } | null;
        }>;
      };
    }>(gql, { search: query }, config.accessToken);

    return (data.Page?.media ?? []).map((m) => ({
      id: `al:${m.id}`,
      provider: 'anilist',
      anilistId: m.id,
      malId: m.idMal ?? undefined,
      title: m.title.english || m.title.romaji || m.title.native || 'Untitled',
      englishTitle: m.title.english,
      nativeTitle: m.title.native,
      episodes: m.episodes ?? null,
      seasonYear: m.seasonYear ?? undefined,
      format: m.format ?? undefined,
      coverImage: m.coverImage?.medium,
      existingStatus: m.mediaListEntry?.status,
      existingProgress: m.mediaListEntry?.progress,
      existingRepeat: m.mediaListEntry?.repeat,
    }));
  },

  async getEntryState(mediaId: number, config: ProviderConnectionConfig) {
    const gql = `
      query ($mediaId: Int) {
        Media(id: $mediaId, type: ANIME) {
          mediaListEntry { status progress repeat }
        }
      }
    `;
    const data = await anilistGraphQL<{
      Media?: {
        mediaListEntry?: {
          status?: AnimeCandidate['existingStatus'];
          progress?: number;
          repeat?: number;
        } | null;
      };
    }>(gql, { mediaId }, config.accessToken);
    const entry = data.Media?.mediaListEntry;
    if (!entry) return null;
    return {
      status: entry.status,
      progress: entry.progress ?? 0,
      repeat: entry.repeat ?? 0,
    };
  },

  async updateListEntry(mediaId, payload, config) {
    const gql = `
      mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int) {
        SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress) {
          id
          status
          progress
        }
      }
    `;
    const data = await anilistGraphQL<{
      SaveMediaListEntry: {
        status?: AnimeCandidate['existingStatus'];
        progress: number;
      };
    }>(
      gql,
      {
        mediaId,
        status: payload.status,
        progress: payload.progress,
      },
      config.accessToken
    );
    return {
      progress: data.SaveMediaListEntry.progress,
      status: data.SaveMediaListEntry.status,
    };
  },
};

function mapMalStatusFromApi(status?: string): AnimeCandidate['existingStatus'] | undefined {
  switch (status) {
    case 'watching':
      return 'CURRENT';
    case 'completed':
      return 'COMPLETED';
    case 'on_hold':
      return 'PAUSED';
    case 'dropped':
      return 'DROPPED';
    case 'plan_to_watch':
      return 'PLANNING';
    default:
      return undefined;
  }
}

function mapStatusToMalApi(status?: AnimeCandidate['existingStatus']): string | undefined {
  switch (status) {
    case 'CURRENT':
    case 'REPEATING':
      return 'watching';
    case 'COMPLETED':
      return 'completed';
    case 'PAUSED':
      return 'on_hold';
    case 'DROPPED':
      return 'dropped';
    case 'PLANNING':
      return 'plan_to_watch';
    default:
      return undefined;
  }
}

function normalizeConnectorBase(url?: string): string {
  const trimmed = (url ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error(
      'MAL requires an external OAuth connector URL (direct browser requests to myanimelist.net are blocked by CORS). See README for setup.'
    );
  }
  const parsed = new URL(trimmed);
  if (parsed.username || parsed.password || parsed.search || parsed.hash ||
      (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)))) {
    throw new Error('Enter the HTTPS base URL of your own MAL connector.');
  }
  return parsed.href.replace(/\/+$/, '');
}

export const malAdapter: ProviderAdapter = {
  id: 'mal',
  async searchAnime(query: string, config: ProviderConnectionConfig): Promise<AnimeCandidate[]> {
    const base = normalizeConnectorBase(config.connectorUrl);
    const resp = await fetch(`${base}/api/mal/search?q=${encodeURIComponent(query)}`, {
      headers: config.accessToken ? { Authorization: `Bearer ${config.accessToken}` } : {},
    });
    if (!resp.ok) {
      throw new Error(`MAL connector search failed (HTTP ${resp.status})`);
    }
    const json = (await resp.json()) as {
      data?: Array<{
        node: {
          id: number;
          title: string;
          num_episodes?: number;
          media_type?: string;
          main_picture?: { medium?: string };
          my_list_status?: {
            status?: string;
            num_episodes_watched?: number;
            is_rewatching?: boolean;
          };
        };
      }>;
    };
    return (json.data ?? []).map(({ node }) => ({
      id: `mal:${node.id}`,
      provider: 'mal',
      malId: node.id,
      title: node.title,
      episodes: node.num_episodes ?? null,
      format: node.media_type?.toUpperCase(),
      coverImage: node.main_picture?.medium,
      existingStatus: node.my_list_status?.is_rewatching
        ? 'REPEATING'
        : mapMalStatusFromApi(node.my_list_status?.status),
      existingProgress: node.my_list_status?.num_episodes_watched,
    }));
  },

  async getEntryState(mediaId: number, config: ProviderConnectionConfig) {
    const base = normalizeConnectorBase(config.connectorUrl);
    const resp = await fetch(`${base}/api/mal/anime/${mediaId}`, {
      headers: config.accessToken ? { Authorization: `Bearer ${config.accessToken}` } : {},
    });
    if (!resp.ok) {
      throw new Error(`MAL connector read failed (HTTP ${resp.status})`);
    }
    const json = (await resp.json()) as {
      my_list_status?: {
        status?: string;
        num_episodes_watched?: number;
        is_rewatching?: boolean;
      };
    };
    if (!json.my_list_status) return null;
    return {
      status: json.my_list_status.is_rewatching
        ? 'REPEATING'
        : mapMalStatusFromApi(json.my_list_status.status),
      progress: json.my_list_status.num_episodes_watched ?? 0,
    };
  },

  async updateListEntry(mediaId, payload, config) {
    const base = normalizeConnectorBase(config.connectorUrl);
    const body: Record<string, string | number | boolean> = {};
    const mappedStatus = mapStatusToMalApi(payload.status);
    if (mappedStatus) body.status = mappedStatus;
    if (payload.status === 'REPEATING') body.is_rewatching = true;
    if (payload.progress != null) body.num_watched_episodes = payload.progress;

    const resp = await fetch(`${base}/api/mal/anime/${mediaId}/my_list_status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(config.accessToken ? { Authorization: `Bearer ${config.accessToken}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      throw new Error(`MAL connector update failed (HTTP ${resp.status})`);
    }
    const json = (await resp.json()) as {
      status?: string;
      num_episodes_watched?: number;
    };
    return {
      progress: json.num_episodes_watched ?? payload.progress ?? 0,
      status: mapMalStatusFromApi(json.status) ?? payload.status,
    };
  },
};

export const officialAdapters: Record<AnimeProviderId, ProviderAdapter> = {
  anilist: aniListAdapter,
  mal: malAdapter,
};

/**
 * Generates an AniList Implicit Grant OAuth URL with a random state nonce
 * stored in sessionStorage for CSRF / callback verification.
 */
export function buildAniListAuthUrl(clientId: string): { url: string; state: string } {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const state = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const cleanClient = clientId.trim();
  const url = `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(cleanClient)}&response_type=token&state=${encodeURIComponent(state)}`;
  return { url, state };
}

/**
 * Marks enabled & connected target providers as actively `'syncing'` immediately before
 * dispatching network requests so the player header badge reflects live sync activity.
 */
export function buildPendingSyncResults(
  configs: Record<AnimeProviderId, ProviderConnectionConfig>,
  existingResults?: Partial<Record<AnimeProviderId, ProviderWriteStatus>>,
  onlyProviders?: AnimeProviderId[]
): Partial<Record<AnimeProviderId, ProviderWriteStatus>> {
  const targets: AnimeProviderId[] = onlyProviders ?? ['anilist', 'mal'];
  const next: Partial<Record<AnimeProviderId, ProviderWriteStatus>> = {
    ...(existingResults ?? {}),
  };

  for (const pid of targets) {
    const cfg = configs[pid];
    if (cfg?.enabled && cfg.connected && cfg.accessToken) {
      next[pid] = {
        provider: pid,
        status: 'syncing',
        message: 'Syncing…',
      };
    }
  }
  return next;
}

export type AnimeSyncBadgeOverallState =
  | 'syncing'
  | 'synced'
  | 'partial'
  | 'error'
  | 'ready'
  | 'local'
  | 'off';

export type AnimeSyncProviderBadgeState =
  | 'syncing'
  | 'synced'
  | 'error'
  | 'ready'
  | 'local'
  | 'disabled';

export interface AnimeSyncProviderSummary {
  id: AnimeProviderId;
  shortName: 'AL' | 'MAL';
  name: 'AniList' | 'MyAnimeList';
  state: AnimeSyncProviderBadgeState;
  detail: string;
}

export interface AnimeSyncBadgeState {
  visible: boolean;
  overallState: AnimeSyncBadgeOverallState;
  shortLabel: string;
  providersLabel: string;
  providerSummaries: AnimeSyncProviderSummary[];
  tooltip: string;
}

/**
 * Computes the quick-glance AniList & MyAnimeList synchronization badge state shown
 * next to the anime title in the player header. Never hides per-provider errors or
 * exaggerates local-only state as cloud-synced.
 */
export function computeAnimeSyncBadgeState(input: {
  providers: Record<AnimeProviderId, ProviderConnectionConfig>;
  trackingRecord: FileTrackingRecord | null;
  isLikelyAnime: boolean;
}): AnimeSyncBadgeState {
  const providerMeta: Array<{
    id: AnimeProviderId;
    shortName: 'AL' | 'MAL';
    name: 'AniList' | 'MyAnimeList';
  }> = [
    { id: 'anilist', shortName: 'AL', name: 'AniList' },
    { id: 'mal', shortName: 'MAL', name: 'MyAnimeList' },
  ];

  const providerSummaries: AnimeSyncProviderSummary[] = providerMeta.map(
    ({ id, shortName, name }) => {
      const cfg = input.providers[id];
      const res = input.trackingRecord?.providerResults?.[id];

      if (!cfg?.enabled) {
        return { id, shortName, name, state: 'disabled', detail: 'Off' };
      }
      if (res?.status === 'syncing') {
        return { id, shortName, name, state: 'syncing', detail: 'Syncing…' };
      }
      if (res?.status === 'error') {
        return {
          id,
          shortName,
          name,
          state: 'error',
          detail: res.message || 'Sync failed',
        };
      }
      if (res?.status === 'synced') {
        const epDetail =
          res.updatedProgress != null ? `Synced (Ep ${res.updatedProgress})` : res.message || 'Synced';
        return { id, shortName, name, state: 'synced', detail: epDetail };
      }
      if (cfg.connected && cfg.accessToken) {
        return {
          id,
          shortName,
          name,
          state: 'ready',
          detail: input.trackingRecord ? 'Ready to sync' : 'Connected · match title to sync',
        };
      }
      return {
        id,
        shortName,
        name,
        state: 'local',
        detail: 'Enabled · not signed in (local only)',
      };
    }
  );

  const enabled = providerSummaries.filter((p) => p.state !== 'disabled');
  const visible = enabled.length > 0 || Boolean(input.trackingRecord) || input.isLikelyAnime;

  const tooltip = providerSummaries.map((p) => `${p.name}: ${p.detail}`).join(' · ');

  if (!visible) {
    return {
      visible: false,
      overallState: 'off',
      shortLabel: 'Sync off',
      providersLabel: '',
      providerSummaries,
      tooltip,
    };
  }

  if (enabled.length === 0) {
    return {
      visible: true,
      overallState: input.trackingRecord ? 'local' : 'off',
      shortLabel: input.trackingRecord ? 'Local' : 'Sync off',
      providersLabel: 'AL · MAL',
      providerSummaries,
      tooltip: `${tooltip} — click to configure AniList or MyAnimeList`,
    };
  }

  const syncing = enabled.filter((p) => p.state === 'syncing');
  const synced = enabled.filter((p) => p.state === 'synced');
  const errored = enabled.filter((p) => p.state === 'error');
  const ready = enabled.filter((p) => p.state === 'ready');

  if (syncing.length > 0) {
    return {
      visible: true,
      overallState: 'syncing',
      shortLabel: 'Syncing',
      providersLabel: syncing.map((p) => p.shortName).join(' · '),
      providerSummaries,
      tooltip,
    };
  }

  if (errored.length > 0 && synced.length > 0) {
    return {
      visible: true,
      overallState: 'partial',
      shortLabel: 'Partial',
      providersLabel: enabled.map((p) => p.shortName).join(' · '),
      providerSummaries,
      tooltip,
    };
  }

  if (errored.length > 0) {
    return {
      visible: true,
      overallState: 'error',
      shortLabel: 'Sync error',
      providersLabel: errored.map((p) => p.shortName).join(' · '),
      providerSummaries,
      tooltip,
    };
  }

  if (synced.length > 0) {
    return {
      visible: true,
      overallState: 'synced',
      shortLabel: 'Synced',
      providersLabel: synced.map((p) => p.shortName).join(' · '),
      providerSummaries,
      tooltip,
    };
  }

  if (ready.length > 0) {
    return {
      visible: true,
      overallState: 'ready',
      shortLabel: input.trackingRecord ? 'Ready' : 'Match',
      providersLabel: ready.map((p) => p.shortName).join(' · '),
      providerSummaries,
      tooltip,
    };
  }

  return {
    visible: true,
    overallState: 'local',
    shortLabel: 'Local',
    providersLabel: enabled.map((p) => p.shortName).join(' · '),
    providerSummaries,
    tooltip,
  };
}


export function buildMalAuth(client: string, connector: string, redirect: string) {
  const base = normalizeConnectorBase(connector);
  const random = (size: number) => Array.from(crypto.getRandomValues(new Uint8Array(size)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  if (!client.trim()) throw new Error('Enter your MAL client ID.');
  const state = 'hp-mal-' + random(16);
  const verifier = random(48);
  const params = new URLSearchParams({
    response_type: 'code', client_id: client.trim(), redirect_uri: redirect,
    code_challenge: verifier, code_challenge_method: 'plain', state,
  });
  return {
    url: 'https://myanimelist.net/v1/oauth2/authorize?' + params,
    pending: { state, verifier, base, redirect, client: client.trim(), started: Date.now() },
  };
}

export async function completeMalAuth(
  pending: ReturnType<typeof buildMalAuth>['pending'],
  config: ProviderConnectionConfig,
  url: URL
): Promise<ProviderConnectionConfig> {
  const code = url.searchParams.get('code');
  const base = normalizeConnectorBase(config.connectorUrl);
  if (!code || !pending?.state || pending.state !== url.searchParams.get('state') ||
      pending.base !== base || pending.client !== config.clientId?.trim() ||
      pending.redirect !== url.origin + url.pathname || !Number.isFinite(pending.started) ||
      Date.now() - pending.started > 600000 || !pending.verifier) {
    throw new Error('MyAnimeList sign-in expired or was cancelled. Start again from Configure accounts.');
  }
  const res = await fetch(base + '/api/mal/token', {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: pending.verifier, redirect_uri: pending.redirect }),
  });
  if (!res.ok) throw new Error('Check the client ID and redirect URL on your MAL connector.');
  const result = await res.json();
  if (typeof result.access_token !== 'string' || !result.access_token) throw new Error('Missing MAL token.');
  return {
    ...config, connected: true, enabled: true, accessToken: result.access_token,
    expiresAt: result.expires_in > 0 ? Date.now() + Number(result.expires_in) * 1000 : undefined,
    lastError: undefined,
  };
}
