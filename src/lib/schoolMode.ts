import type { SchoolModeSettings } from '../types/player';

export const DEFAULT_APP_TITLE = 'Heavenly Player';
export const DEFAULT_APP_FAVICON = './favicon.svg';

export const FAVICON_PRESETS: Record<
  Exclude<SchoolModeSettings['customFaviconPreset'], 'custom'>,
  { label: string; titleSuggestion: string; href: string }
> = {
  default: {
    label: 'Heavenly Player',
    titleSuggestion: DEFAULT_APP_TITLE,
    href: DEFAULT_APP_FAVICON,
  },
  docs: {
    label: 'Study Notes',
    titleSuggestion: 'Untitled document - Docs',
    href: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#2563eb"/><path d="M9 10h14M9 16h14M9 22h9" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>')}`,
  },
  sheets: {
    label: 'Spreadsheet',
    titleSuggestion: 'Lab Data Sheet - Grid',
    href: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#16a34a"/><path d="M8 12h16M8 18h16M14 8v16M20 8v16" stroke="#fff" stroke-width="2"/></svg>')}`,
  },
  canvas: {
    label: 'Course Portal',
    titleSuggestion: 'Dashboard - Courses',
    href: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#dc2626"/><circle cx="16" cy="16" r="7" fill="none" stroke="#fff" stroke-width="2.5"/></svg>')}`,
  },
  calendar: {
    label: 'Schedule',
    titleSuggestion: 'Calendar - Weekly View',
    href: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0284c7"/><rect x="8" y="10" width="16" height="14" rx="2" fill="none" stroke="#fff" stroke-width="2"/><path d="M12 7v4M20 7v4M8 15h16" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>')}`,
  },
};

export function createDefaultSchoolMode(): SchoolModeSettings {
  return {
    enabled: false,
    showTouchPanicButton: true,
    enablePanicShortcut: true,
    redirectUrl: 'https://en.wikipedia.org/wiki/Special:Random',
    customTabTitle: 'Untitled document - Docs',
    customFaviconPreset: 'docs',
    customFaviconUrl: '',
    cloakWhenInactive: false,
  };
}

/**
 * Validates that a School Mode panic redirect URL uses strictly http: or https:.
 * Rejects javascript:, data:, file:, blob:, or malformed URLs.
 */
export function validatePanicRedirectUrl(raw: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a valid http:// or https:// destination URL.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        error: `Blocked unsupported scheme "${parsed.protocol}". Only http:// and https:// are allowed.`,
      };
    }
    if (!parsed.hostname) {
      return { valid: false, error: 'Destination URL must include a host name.' };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, error: 'Enter a complete URL starting with https:// or http://.' };
  }
}

/**
 * Validates a custom favicon URL (only http:, https:, or safe raster/SVG data:image/* URLs).
 */
export function validateFaviconUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpeg|webp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Computes the effective browser tab title & favicon given School Mode settings and tab visibility.
 * Every tab appearance change is strictly gated behind `settings.enabled`.
 */
export function resolveEffectiveTabIdentity(
  settings: SchoolModeSettings,
  isTabHidden: boolean
): { title: string; faviconHref: string; isCloaked: boolean } {
  if (!settings.enabled) {
    return {
      title: DEFAULT_APP_TITLE,
      faviconHref: DEFAULT_APP_FAVICON,
      isCloaked: false,
    };
  }

  // If cloakWhenInactive is enabled, only apply cloak when tab is hidden
  if (settings.cloakWhenInactive && !isTabHidden) {
    return {
      title: DEFAULT_APP_TITLE,
      faviconHref: DEFAULT_APP_FAVICON,
      isCloaked: false,
    };
  }

  const title = settings.customTabTitle.trim() || DEFAULT_APP_TITLE;
  let faviconHref = DEFAULT_APP_FAVICON;
  if (settings.customFaviconPreset === 'custom') {
    faviconHref = validateFaviconUrl(settings.customFaviconUrl)
      ? settings.customFaviconUrl.trim()
      : DEFAULT_APP_FAVICON;
  } else {
    faviconHref = FAVICON_PRESETS[settings.customFaviconPreset]?.href ?? DEFAULT_APP_FAVICON;
  }

  return {
    title,
    faviconHref,
    isCloaked: title !== DEFAULT_APP_TITLE || faviconHref !== DEFAULT_APP_FAVICON,
  };
}

/**
 * Applies computed tab identity to `document.title` and `<link rel="icon">`.
 */
export function applyTabIdentityToDocument(identity: {
  title: string;
  faviconHref: string;
}): void {
  if (typeof document === 'undefined') return;
  if (document.title !== identity.title) {
    document.title = identity.title;
  }
  let link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  if (link.getAttribute('href') !== identity.faviconHref) {
    link.setAttribute('href', identity.faviconHref);
  }
}
