import type { VideoBookmark } from '../types/player';
import { formatTime } from './format';

export type MarkdownInlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'strike'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type MarkdownBlock =
  | { type: 'paragraph'; tokens: MarkdownInlineToken[] }
  | { type: 'list'; items: MarkdownInlineToken[][] };

export const MAX_BOOKMARK_NOTE_LENGTH = 600;

/**
 * Validates that a markdown link URL strictly uses an http(s) protocol.
 * Rejects `javascript:`, `data:`, `vbscript:`, relative/protocol-less exploits, etc.
 */
export function sanitizeMarkdownHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Parses a single line of inline markdown into XSS-safe tokens.
 * Supports: `inline code`, [label](https://url), **bold**, ~~strike~~, and *italic*.
 */
export function parseInlineMarkdown(text: string): MarkdownInlineToken[] {
  if (!text) return [];
  const tokens: MarkdownInlineToken[] = [];
  // Order matters: inline code first, then links (supporting one level of balanced parens), bold, strikethrough, italic
  const pattern =
    /(`[^`\n]+`)|(\[([^\]\n]+)\]\(((?:[^()\s]+|\([^()\s]*\))+)\))|(\*\*([^*\n]+)\*\*)|(~~([^~\n]+)~~)|(\*([^*\n]+)\*)|(_([^_\n]+)_)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }

    if (match[1]) {
      tokens.push({ type: 'code', value: match[1].slice(1, -1) });
    } else if (match[2]) {
      const label = match[3];
      const rawUrl = match[4];
      const safeHref = sanitizeMarkdownHref(rawUrl);
      if (safeHref) {
        tokens.push({ type: 'link', label, href: safeHref });
      } else {
        // Render unsafe or invalid URLs harmlessly as plain text
        tokens.push({ type: 'text', value: label });
      }
    } else if (match[5]) {
      tokens.push({ type: 'bold', value: match[6] });
    } else if (match[7]) {
      tokens.push({ type: 'strike', value: match[8] });
    } else if (match[9]) {
      tokens.push({ type: 'italic', value: match[10] });
    } else if (match[11]) {
      tokens.push({ type: 'italic', value: match[12] });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

/**
 * Parses lightweight custom bookmark notes into structured paragraph & bullet-list blocks.
 * Never produces raw HTML strings; rendered strictly via React elements.
 */
export function parseBookmarkMarkdown(markdown: string): MarkdownBlock[] {
  const normalized = markdown.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let currentList: MarkdownInlineToken[][] | null = null;

  const flushList = () => {
    if (currentList && currentList.length > 0) {
      blocks.push({ type: 'list', items: currentList });
    }
    currentList = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    const bulletMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      if (!currentList) currentList = [];
      currentList.push(parseInlineMarkdown(bulletMatch[1]));
      continue;
    }

    flushList();
    blocks.push({ type: 'paragraph', tokens: parseInlineMarkdown(trimmed) });
  }

  flushList();
  return blocks;
}

/**
 * Strips lightweight markdown syntax to a single-line plain text snippet for
 * compact hover previews, search indexing, and secondary lists.
 */
export function stripBookmarkMarkdown(markdown: string): string {
  if (!markdown) return '';
  return markdown
    .replace(/\r\n?/g, '\n')
    .replace(/\[([^\]\n]+)\]\(((?:[^()\s]+|\([^()\s]*\))+)\)/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/~~([^~\n]+)~~/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/^[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sanitizes and clamps a custom bookmark markdown note.
 */
export function sanitizeBookmarkNote(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\r\n?/g, '\n').trim().slice(0, MAX_BOOKMARK_NOTE_LENGTH);
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Formats a file's bookmarks (with timestamps, tags, and markdown notes) as clean Markdown
 * for one-click copy/export.
 */
export function exportBookmarksToMarkdown(
  fileName: string,
  bookmarks: VideoBookmark[]
): string {
  const safeTitle = (fileName || 'Video').trim();
  const lines: string[] = [`# Bookmarks — ${safeTitle}`, ''];

  for (const bm of bookmarks) {
    const tagSuffix =
      bm.tags && bm.tags.length > 0 ? ` (${bm.tags.map((t) => `#${t}`).join(' ')})` : '';
    lines.push(`- **${formatTime(bm.timeSec)}** — ${bm.label}${tagSuffix}`);
    if (bm.note && bm.note.trim()) {
      for (const noteLine of bm.note.trim().split('\n')) {
        lines.push(`  ${noteLine}`);
      }
    }
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * Formats a cross-file bookmark collection grouped by video filename as clean Markdown.
 */
export function exportAllBookmarksToMarkdown(bookmarks: VideoBookmark[]): string {
  if (bookmarks.length === 0) return '# Saved Bookmarks\n';

  const groups = new Map<string, { fileName: string; items: VideoBookmark[] }>();
  for (const bm of bookmarks) {
    const key = bm.fileId || bm.fileName || 'video';
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(bm);
    } else {
      groups.set(key, {
        fileName: (bm.fileName || 'Video').trim(),
        items: [bm],
      });
    }
  }

  const lines: string[] = ['# Saved Bookmarks', ''];
  for (const group of groups.values()) {
    lines.push(`## ${group.fileName}`, '');
    const sorted = [...group.items].sort(
      (a, b) => a.timeSec - b.timeSec || a.createdAt - b.createdAt
    );
    for (const bm of sorted) {
      const tagSuffix =
        bm.tags && bm.tags.length > 0 ? ` (${bm.tags.map((t) => `#${t}`).join(' ')})` : '';
      lines.push(`- **${formatTime(bm.timeSec)}** — ${bm.label}${tagSuffix}`);
      if (bm.note && bm.note.trim()) {
        for (const noteLine of bm.note.trim().split('\n')) {
          lines.push(`  ${noteLine}`);
        }
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

