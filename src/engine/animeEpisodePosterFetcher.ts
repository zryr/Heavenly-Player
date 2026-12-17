import {
  mergeSeriesEpisodeMetadata,
  parseAniListMediaEpisodeMetadata,
  parseAniZipEpisodeMetadata,
  parseJikanEpisodeVideosMetadata,
  pickBestAniListSearchCandidate,
  type AniListMediaCandidatePayload,
  type AniZipPayload,
  type GroupMetadataQuerySpec,
  type JikanEpisodeVideosPayload,
  type SeriesEpisodeMetadataResult,
} from '../lib/animeEpisodePosterLogic';

const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';
const ANIZIP_MAPPINGS_URL = 'https://api.ani.zip/mappings';
const JIKAN_BASE_URL = 'https://api.jikan.moe/v4';
const STORAGE_KEY = 'hp_anime_ep_posters_v1';

const POSITIVE_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CACHED_SERIES = 30;
const REQUEST_TIMEOUT_MS = 7000;
const JIKAN_TIMEOUT_MS = 3500;

interface CachedRecord {
  result: SeriesEpisodeMetadataResult | null;
  expiresAt: number;
}

const ANILIST_MEDIA_FIELDS = `
  id
  idMal
  format
  episodes
  seasonYear
  title {
    romaji
    english
    native
  }
  bannerImage
  coverImage {
    extraLarge
    large
    medium
  }
  streamingEpisodes {
    title
    thumbnail
    url
    site
  }
`;

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

async function fetchJsonWithTimeout<T>(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<T | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller !== null
      ? setTimeout(() => {
          try {
            controller.abort();
          } catch {
            // Ignore abort failures
          }
        }, timeoutMs)
      : null;

  try {
    const resp = await fetchFn(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

/**
 * Fetches and caches episode preview thumbnail posters and official episode titles
 * from AniList GraphQL (`streamingEpisodes`, `bannerImage`, `coverImage`), AniZip
 * (`api.ani.zip/mappings` mapped by AniList/MAL ID with TVDB episode screencaps),
 * and an optional silent MAL/Jikan fallback when needed.
 */
export class AnimeEpisodePosterFetcher {
  private memoryCache = new Map<string, CachedRecord>();
  private inFlight = new Map<string, Promise<SeriesEpisodeMetadataResult | null>>();
  private storageLoaded = false;
  private fetchFn: FetchLike;
  private useStorage: boolean;

  constructor(options?: { fetchFn?: FetchLike; useStorage?: boolean }) {
    this.fetchFn =
      options?.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.useStorage = options?.useStorage ?? typeof window !== 'undefined';
  }

  private ensureStorageLoaded(): void {
    if (this.storageLoaded || !this.useStorage) return;
    this.storageLoaded = true;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, CachedRecord>;
      if (!parsed || typeof parsed !== 'object') return;
      const now = Date.now();
      for (const [k, rec] of Object.entries(parsed)) {
        if (rec && typeof rec.expiresAt === 'number' && rec.expiresAt > now) {
          this.memoryCache.set(k, rec);
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  private persistCache(): void {
    if (!this.useStorage) return;
    try {
      const now = Date.now();
      const serializable: Record<string, CachedRecord> = {};
      for (const [k, rec] of this.memoryCache.entries()) {
        if (rec.expiresAt > now) {
          serializable[k] = rec;
        }
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // Ignore quota / storage errors
    }
  }

  getCached(cacheKey: string): SeriesEpisodeMetadataResult | null | undefined {
    this.ensureStorageLoaded();
    const entry = this.memoryCache.get(cacheKey);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.memoryCache.delete(cacheKey);
      return undefined;
    }
    // Refresh LRU position
    this.memoryCache.delete(cacheKey);
    this.memoryCache.set(cacheKey, entry);
    return entry.result;
  }

  getReadySnapshot(specs: GroupMetadataQuerySpec[]): Record<string, SeriesEpisodeMetadataResult> {
    const snapshot: Record<string, SeriesEpisodeMetadataResult> = {};
    for (const spec of specs) {
      const cached = this.getCached(spec.cacheKey);
      if (cached) {
        snapshot[spec.cacheKey] = cached;
      }
    }
    return snapshot;
  }

  private setCached(cacheKey: string, result: SeriesEpisodeMetadataResult | null): void {
    this.ensureStorageLoaded();
    if (this.memoryCache.has(cacheKey)) {
      this.memoryCache.delete(cacheKey);
    }
    const ttl = result ? POSITIVE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
    this.memoryCache.set(cacheKey, {
      result,
      expiresAt: Date.now() + ttl,
    });
    while (this.memoryCache.size > MAX_CACHED_SERIES) {
      const oldestKey = this.memoryCache.keys().next().value;
      if (oldestKey === undefined) break;
      this.memoryCache.delete(oldestKey);
    }
    this.persistCache();
  }

  clearCache(): void {
    this.memoryCache.clear();
    this.inFlight.clear();
    if (this.useStorage) {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }

  async fetchSeriesMetadata(
    spec: GroupMetadataQuerySpec,
    options?: { forceRefresh?: boolean }
  ): Promise<SeriesEpisodeMetadataResult | null> {
    if (!options?.forceRefresh) {
      const cached = this.getCached(spec.cacheKey);
      if (cached !== undefined) {
        return cached;
      }
    }

    const active = this.inFlight.get(spec.cacheKey);
    if (active) return active;

    const task = this.executeFetch(spec)
      .then((result) => {
        this.setCached(spec.cacheKey, result);
        return result;
      })
      .finally(() => {
        if (this.inFlight.get(spec.cacheKey) === task) {
          this.inFlight.delete(spec.cacheKey);
        }
      });

    this.inFlight.set(spec.cacheKey, task);
    return task;
  }

  private async fetchFromAniList(spec: GroupMetadataQuerySpec): Promise<SeriesEpisodeMetadataResult | null> {
    let media: AniListMediaCandidatePayload | null = null;

    if (spec.anilistId) {
      const gql = `query ($id: Int) { Media(id: $id, type: ANIME) { ${ANILIST_MEDIA_FIELDS} } }`;
      const json = await fetchJsonWithTimeout<{ data?: { Media?: AniListMediaCandidatePayload | null } }>(
        this.fetchFn,
        ANILIST_GRAPHQL_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: gql, variables: { id: spec.anilistId } }),
        },
        REQUEST_TIMEOUT_MS
      );
      media = json?.data?.Media ?? null;
    } else if (spec.malId) {
      const gql = `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${ANILIST_MEDIA_FIELDS} } }`;
      const json = await fetchJsonWithTimeout<{ data?: { Media?: AniListMediaCandidatePayload | null } }>(
        this.fetchFn,
        ANILIST_GRAPHQL_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: gql, variables: { idMal: spec.malId } }),
        },
        REQUEST_TIMEOUT_MS
      );
      media = json?.data?.Media ?? null;
    } else if (spec.searchTitle) {
      const gql = `
        query ($search: String) {
          Page(page: 1, perPage: 5) {
            media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
              ${ANILIST_MEDIA_FIELDS}
            }
          }
        }
      `;
      const json = await fetchJsonWithTimeout<{
        data?: { Page?: { media?: AniListMediaCandidatePayload[] | null } | null };
      }>(
        this.fetchFn,
        ANILIST_GRAPHQL_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: gql, variables: { search: spec.searchTitle } }),
        },
        REQUEST_TIMEOUT_MS
      );
      const list = json?.data?.Page?.media ?? [];
      media = pickBestAniListSearchCandidate(list, spec.seasonNumber, spec.searchTitle);
    }

    return parseAniListMediaEpisodeMetadata(media, spec.cacheKey);
  }

  private async fetchFromAniZip(
    queryKey: string,
    anilistId?: number,
    malId?: number
  ): Promise<SeriesEpisodeMetadataResult | null> {
    if (!anilistId && !malId) return null;
    const param = anilistId ? `anilist_id=${anilistId}` : `mal_id=${malId}`;
    const payload = await fetchJsonWithTimeout<AniZipPayload>(
      this.fetchFn,
      `${ANIZIP_MAPPINGS_URL}?${param}`,
      { headers: { Accept: 'application/json' } },
      REQUEST_TIMEOUT_MS
    );
    return parseAniZipEpisodeMetadata(payload, queryKey);
  }

  private async fetchFromJikan(
    queryKey: string,
    malId?: number
  ): Promise<SeriesEpisodeMetadataResult | null> {
    if (!malId) return null;
    const payload = await fetchJsonWithTimeout<JikanEpisodeVideosPayload>(
      this.fetchFn,
      `${JIKAN_BASE_URL}/anime/${malId}/videos/episodes`,
      { headers: { Accept: 'application/json' } },
      JIKAN_TIMEOUT_MS
    );
    return parseJikanEpisodeVideosMetadata(payload, queryKey, malId);
  }

  private async executeFetch(
    spec: GroupMetadataQuerySpec
  ): Promise<SeriesEpisodeMetadataResult | null> {
    // 1. Primary lookup via AniList GraphQL (resolves streamingEpisodes, bannerImage, id & idMal)
    let merged = await this.fetchFromAniList(spec);

    const anilistId = merged?.anilistId ?? spec.anilistId;
    const malId = merged?.malId ?? spec.malId;
    const episodePosterCount = merged ? Object.keys(merged.episodesByNumber).length : 0;
    const hasMissingEpisodeTitles =
      merged !== null &&
      episodePosterCount > 0 &&
      Object.values(merged.episodesByNumber).some((ep) => !ep.title);

    // 2. Enrich from AniZip whenever AniList lacked per-episode thumbnails, lacked episode titles,
    //    or when AniList failed/skipped while we have an ID
    if ((anilistId || malId) && (episodePosterCount === 0 || hasMissingEpisodeTitles || !merged)) {
      const anizip = await this.fetchFromAniZip(spec.cacheKey, anilistId, malId);
      merged = mergeSeriesEpisodeMetadata(merged, anizip);
    }

    // 3. Silent MAL/Jikan fallback ONLY if both AniList streamingEpisodes & AniZip produced 0 episode posters
    const resolvedEpisodeCount = merged ? Object.keys(merged.episodesByNumber).length : 0;
    const finalMalId = merged?.malId ?? malId;
    if (resolvedEpisodeCount === 0 && finalMalId) {
      const jikan = await this.fetchFromJikan(spec.cacheKey, finalMalId);
      merged = mergeSeriesEpisodeMetadata(merged, jikan);
    }

    return merged;
  }
}

export const sharedAnimeEpisodePosterFetcher = new AnimeEpisodePosterFetcher();
