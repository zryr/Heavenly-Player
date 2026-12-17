import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { getBookmarkSaveBadgeMotionSpec } from '../../lib/layoutTransitionLogic';
import {
  Bold,
  Bookmark,
  BookmarkPlus,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Copy,
  Crosshair,
  Download,
  Film,
  Hash,
  Italic,
  List,
  Loader2,
  MoveHorizontal,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatTime } from '../../lib/format';
import {
  MAX_BOOKMARK_TAGS,
  THUMBNAIL_SCRUB_DRAG_THRESHOLD_PX,
  clampBookmarkScrubTime,
  collectBookmarkTags,
  computeInlineThumbnailScrubTime,
  filterBookmarks,
  findActiveBookmarkId,
  formatBookmarkTimeDelta,
  normalizeBookmarkTags,
  resolveBookmarkStepTarget,
} from '../../lib/bookmarkLogic';
import {
  MAX_BOOKMARK_NOTE_LENGTH,
  exportBookmarksToMarkdown,
} from '../../lib/bookmarkMarkdown';
import {
  buildBookmarkExportFilename,
  exportBookmarksToCsv,
  exportBookmarksToJson,
  parseBookmarksImportContent,
  type BookmarkExportFormat,
  type BookmarkImportCandidate,
} from '../../lib/bookmarkExportLogic';
import type { SeekThumbnailSampler } from '../../engine/seekThumbnailSampler';
import type { VideoBookmark } from '../../types/player';
import { BookmarkMarkdown } from '../BookmarkMarkdown';

export interface BookmarkUpdatePatch {
  timeSec: number;
  label: string;
  note?: string;
  tags?: string[];
  thumbnailDataUrl?: string;
}

export interface AddBookmarkOptions {
  note?: string;
  tags?: string[];
}

interface InlineScrubState {
  bookmarkId: string;
  originalTimeSec: number;
  timeSec: number;
  thumbDataUrl?: string;
  isDecoding: boolean;
}

export interface RecentlySavedBookmarkNotice {
  id: string;
  pulseKey: number;
  timeSec: number;
  updated: boolean;
}

interface BookmarksMenuProps {
  currentTime: number;
  duration: number;
  bookmarks: VideoBookmark[];
  recentlySavedBookmark?: RecentlySavedBookmarkNotice | null;
  fileName?: string;
  shortcutLabel: string;
  thumbnailSampler?: SeekThumbnailSampler | null;
  onCaptureCurrentFrame?: () => string | undefined;
  onAddBookmark: (label: string, options?: AddBookmarkOptions) => void;
  onJumpToBookmark: (timeSec: number) => void;
  onSeekBookmarkInMenu?: (timeSec: number) => void;
  onRenameBookmark: (bookmarkId: string, label: string) => void;
  onUpdateBookmark?: (bookmarkId: string, patch: BookmarkUpdatePatch) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onImportBookmarks?: (
    items: BookmarkImportCandidate[]
  ) => { addedCount: number; updatedCount: number };
}

const BOOKMARK_ITEM_TRANSITION = {
  layout: { type: 'spring' as const, stiffness: 460, damping: 34, mass: 0.8 },
  opacity: { duration: 0.18, ease: 'easeOut' as const },
  y: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
  scale: { duration: 0.18, ease: 'easeOut' as const },
};

export const BookmarksMenu: React.FC<BookmarksMenuProps> = ({
  currentTime,
  duration,
  bookmarks,
  recentlySavedBookmark = null,
  fileName,
  shortcutLabel,
  thumbnailSampler,
  onCaptureCurrentFrame,
  onAddBookmark,
  onJumpToBookmark,
  onSeekBookmarkInMenu,
  onRenameBookmark,
  onUpdateBookmark,
  onDeleteBookmark,
  onImportBookmarks,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const savedBadgeMotion = getBookmarkSaveBadgeMotionSpec(prefersReducedMotion);
  // Quick-save composer state
  const [labelInput, setLabelInput] = useState('');
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [newNoteInput, setNewNoteInput] = useState('');
  const [newTagsInput, setNewTagsInput] = useState('');

  // List search & tag filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [exportedFormat, setExportedFormat] = useState<BookmarkExportFormat | null>(null);
  const [importFeedback, setImportFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  // Auto-generated thumbnails via SeekThumbnailSampler for bookmarks missing a saved thumbnail
  const [sampledThumbs, setSampledThumbs] = useState<Record<string, string>>({});

  // Inline list-item thumbnail scrub state (active while dragging a row thumbnail)
  const [inlineScrub, setInlineScrub] = useState<InlineScrubState | null>(null);
  const inlineScrubRef = useRef<InlineScrubState | null>(null);
  const inlineDragRef = useRef<{
    bookmark: VideoBookmark;
    pointerId: number;
    startX: number;
    thumbWidth: number;
    hasDragged: boolean;
  } | null>(null);
  const suppressNextClickIdRef = useRef<string | null>(null);
  const inlineTokenRef = useRef(0);

  // Expanded visual + markdown note + tags editor state for the currently selected bookmark
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [draftTagInput, setDraftTagInput] = useState('');
  const [noteEditorTab, setNoteEditorTab] = useState<'write' | 'preview'>('write');
  const [draftTimeSec, setDraftTimeSec] = useState(0);
  const [draftThumb, setDraftThumb] = useState<string | undefined>(undefined);
  const [isSamplingFrame, setIsSamplingFrame] = useState(false);
  const [recaptureNotice, setRecaptureNotice] = useState<string | null>(null);
  const [samplerSupported, setSamplerSupported] = useState<boolean>(
    () => thumbnailSampler?.isSupported() ?? false
  );

  const requestTokenRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const exportTimerRef = useRef<number | null>(null);
  const importTimerRef = useRef<number | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const editorCardRef = useRef<HTMLDivElement | null>(null);
  const editorNoteTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const setInlineScrubSynced = useCallback((next: InlineScrubState | null) => {
    inlineScrubRef.current = next;
    setInlineScrub(next);
  }, []);

  const clearNoticeTimer = useCallback(() => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
  }, []);

  const flashRecaptureNotice = useCallback(
    (msg: string) => {
      clearNoticeTimer();
      setRecaptureNotice(msg);
      noticeTimerRef.current = window.setTimeout(() => {
        setRecaptureNotice(null);
        noticeTimerRef.current = null;
      }, 1800);
    },
    [clearNoticeTimer]
  );

  // Derived tag catalog and filtered bookmark list
  const allTagCounts = useMemo(() => collectBookmarkTags(bookmarks), [bookmarks]);

  // Clear stale activeTagFilter if the last bookmark carrying that tag was deleted or edited
  useEffect(() => {
    if (activeTagFilter && !allTagCounts.some((t) => t.tag === activeTagFilter)) {
      setActiveTagFilter(null);
    }
  }, [activeTagFilter, allTagCounts]);

  const filteredBookmarks = useMemo(
    () => filterBookmarks(bookmarks, searchQuery, activeTagFilter),
    [bookmarks, searchQuery, activeTagFilter]
  );

  const hasActiveFilters = Boolean(searchQuery.trim() || activeTagFilter);
  const showSearchControl = bookmarks.length >= 2 || allTagCounts.length > 0 || hasActiveFilters;

  const steppingPool = hasActiveFilters ? filteredBookmarks : bookmarks;
  const prevBookmarkTarget = useMemo(
    () => resolveBookmarkStepTarget(steppingPool, currentTime, 'prev'),
    [steppingPool, currentTime]
  );
  const nextBookmarkTarget = useMemo(
    () => resolveBookmarkStepTarget(steppingPool, currentTime, 'next'),
    [steppingPool, currentTime]
  );
  const activeBookmarkId = useMemo(
    () => findActiveBookmarkId(bookmarks, currentTime),
    [bookmarks, currentTime]
  );

  // Track sampler readiness/support changes while menu is mounted
  useEffect(() => {
    if (!thumbnailSampler) {
      setSamplerSupported(false);
      return;
    }
    setSamplerSupported(thumbnailSampler.isSupported());
    return thumbnailSampler.subscribeState(() => {
      setSamplerSupported(thumbnailSampler.isSupported());
    });
  }, [thumbnailSampler]);

  // Lazily generate small thumbnails via SeekThumbnailSampler for every bookmark lacking one
  const bookmarkThumbSignature = useMemo(
    () =>
      bookmarks
        .map((b) => `${b.id}@${b.timeSec.toFixed(2)}:${b.thumbnailDataUrl ? '1' : '0'}`)
        .join('|'),
    [bookmarks]
  );

  useEffect(() => {
    if (!thumbnailSampler || !samplerSupported || duration <= 0 || bookmarks.length === 0) {
      return;
    }

    let cancelled = false;
    const sampleMissing = async () => {
      for (const bm of bookmarks) {
        if (cancelled) return;
        const cacheKey = `${bm.id}@${bm.timeSec.toFixed(2)}`;
        if (bm.thumbnailDataUrl) continue;

        const dataUrl = await thumbnailSampler.sampleChapterThumbnail(bm.timeSec, duration);
        if (cancelled) return;
        if (dataUrl) {
          setSampledThumbs((prev) =>
            prev[cacheKey] === dataUrl ? prev : { ...prev, [cacheKey]: dataUrl }
          );
        }
      }
    };

    sampleMissing().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [thumbnailSampler, samplerSupported, duration, bookmarkThumbSignature, bookmarks]);

  // Cleanup any pending scrub or timers on unmount
  useEffect(() => {
    return () => {
      thumbnailSampler?.cancelActiveScrub();
      clearNoticeTimer();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
      }
      if (importTimerRef.current !== null) {
        window.clearTimeout(importTimerRef.current);
      }
    };
  }, [thumbnailSampler, clearNoticeTimer]);

  // If the edited or scrubbed bookmark is removed externally, close cleanly
  useEffect(() => {
    if (editingId && !bookmarks.some((b) => b.id === editingId)) {
      thumbnailSampler?.cancelActiveScrub();
      setEditingId(null);
      setIsSamplingFrame(false);
    }
    if (
      inlineScrubRef.current &&
      !bookmarks.some((b) => b.id === inlineScrubRef.current?.bookmarkId)
    ) {
      inlineDragRef.current = null;
      setInlineScrubSynced(null);
    }
  }, [bookmarks, editingId, thumbnailSampler, setInlineScrubSynced]);

  // Ensure the expanded visual editor header and live preview stay visible at top of list
  useEffect(() => {
    if (!editingId) return;
    editorCardRef.current?.scrollIntoView({ block: 'start' });
  }, [editingId]);

  // Allow Escape to cancel an active inline thumbnail scrub without closing the menu
  useEffect(() => {
    if (!inlineScrub) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        inlineTokenRef.current += 1;
        inlineDragRef.current = null;
        thumbnailSampler?.cancelActiveScrub();
        setInlineScrubSynced(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [inlineScrub, thumbnailSampler, setInlineScrubSynced]);

  const requestPreviewAtTime = useCallback(
    (targetTimeSec: number, forceRefresh = false) => {
      const safeDuration =
        Number.isFinite(duration) && duration > 0
          ? duration
          : Math.max(targetTimeSec, currentTime, 0);
      if (!thumbnailSampler || !thumbnailSampler.isSupported() || safeDuration <= 0) {
        setIsSamplingFrame(false);
        return;
      }

      const token = ++requestTokenRef.current;
      setIsSamplingFrame(true);

      let receivedExact = false;
      thumbnailSampler.requestExactFrame(
        targetTimeSec,
        safeDuration,
        (res) => {
          if (requestTokenRef.current !== token) return;
          setDraftThumb(res.dataUrl);
          if (res.exact) {
            receivedExact = true;
            setIsSamplingFrame(false);
          }
        },
        forceRefresh
      );

      if (!receivedExact) {
        window.setTimeout(() => {
          if (requestTokenRef.current === token) {
            setIsSamplingFrame(false);
          }
        }, 1600);
      }
    },
    [thumbnailSampler, duration, currentTime]
  );

  const openEditor = useCallback(
    (bm: VideoBookmark) => {
      const cacheKey = `${bm.id}@${bm.timeSec.toFixed(2)}`;
      const initialThumb = bm.thumbnailDataUrl ?? sampledThumbs[cacheKey];
      clearNoticeTimer();
      setRecaptureNotice(null);
      setEditingId(bm.id);
      setDraftLabel(bm.label);
      setDraftNote(bm.note ?? '');
      setDraftTags(bm.tags ? [...bm.tags] : []);
      setDraftTagInput('');
      setNoteEditorTab('write');
      setDraftTimeSec(bm.timeSec);
      setDraftThumb(initialThumb);
      setIsSamplingFrame(false);

      if (!initialThumb) {
        requestPreviewAtTime(bm.timeSec, false);
      }
    },
    [clearNoticeTimer, requestPreviewAtTime, sampledThumbs]
  );

  const closeEditor = useCallback(() => {
    requestTokenRef.current += 1;
    thumbnailSampler?.cancelActiveScrub();
    clearNoticeTimer();
    setRecaptureNotice(null);
    setEditingId(null);
    setIsSamplingFrame(false);
  }, [thumbnailSampler, clearNoticeTimer]);

  const handleScrubTimeChange = useCallback(
    (rawTime: number) => {
      const safeMax = duration > 0 ? duration : Math.max(rawTime, currentTime, 0);
      const next = clampBookmarkScrubTime(rawTime, safeMax);
      setDraftTimeSec(next);
      requestPreviewAtTime(next, false);
    },
    [duration, currentTime, requestPreviewAtTime]
  );

  const handleUseCurrentPlayhead = useCallback(() => {
    const safeMax = duration > 0 ? duration : Math.max(currentTime, 0);
    const nextTime = clampBookmarkScrubTime(currentTime, safeMax);
    setDraftTimeSec(nextTime);

    const liveThumb = onCaptureCurrentFrame?.();
    if (liveThumb) {
      requestTokenRef.current += 1;
      thumbnailSampler?.cancelActiveScrub();
      setIsSamplingFrame(false);
      setDraftThumb(liveThumb);
      flashRecaptureNotice(`Captured ${formatTime(nextTime)}`);
      return;
    }

    requestPreviewAtTime(nextTime, true);
    flashRecaptureNotice(`Snapped to ${formatTime(nextTime)}`);
  }, [
    duration,
    currentTime,
    onCaptureCurrentFrame,
    thumbnailSampler,
    requestPreviewAtTime,
    flashRecaptureNotice,
  ]);

  const handleRecaptureFrame = useCallback(() => {
    if (Math.abs(draftTimeSec - currentTime) < 0.35 && onCaptureCurrentFrame) {
      const liveThumb = onCaptureCurrentFrame();
      if (liveThumb) {
        requestTokenRef.current += 1;
        thumbnailSampler?.cancelActiveScrub();
        setIsSamplingFrame(false);
        setDraftThumb(liveThumb);
        flashRecaptureNotice('Frame re-captured');
        return;
      }
    }

    if (thumbnailSampler && thumbnailSampler.isSupported() && duration > 0) {
      requestPreviewAtTime(draftTimeSec, true);
      flashRecaptureNotice('Frame re-captured');
      return;
    }

    const liveThumb = onCaptureCurrentFrame?.();
    if (liveThumb) {
      setDraftThumb(liveThumb);
      flashRecaptureNotice('Captured active frame');
    } else {
      flashRecaptureNotice('Live capture unavailable');
    }
  }, [
    draftTimeSec,
    currentTime,
    onCaptureCurrentFrame,
    thumbnailSampler,
    duration,
    requestPreviewAtTime,
    flashRecaptureNotice,
  ]);

  const commitDraftTagInput = useCallback((rawValue?: string) => {
    const source = rawValue ?? draftTagInput;
    const parsed = normalizeBookmarkTags(source);
    if (parsed.length === 0) {
      setDraftTagInput('');
      return;
    }
    setDraftTags((prev) => normalizeBookmarkTags([...prev, ...parsed]));
    setDraftTagInput('');
  }, [draftTagInput]);

  const insertMarkdownSnippet = useCallback(
    (kind: 'bold' | 'italic' | 'code' | 'list') => {
      setNoteEditorTab('write');
      const el = editorNoteTextareaRef.current;
      const start = el ? el.selectionStart : draftNote.length;
      const end = el ? el.selectionEnd : draftNote.length;
      const selected = draftNote.slice(start, end);

      let insertion = '';
      let nextCursorOffset = 0;
      if (kind === 'bold') {
        const inner = selected || 'bold text';
        insertion = `**${inner}**`;
        nextCursorOffset = selected ? insertion.length : 2;
      } else if (kind === 'italic') {
        const inner = selected || 'italic text';
        insertion = `*${inner}*`;
        nextCursorOffset = selected ? insertion.length : 1;
      } else if (kind === 'code') {
        const inner = selected || 'code';
        insertion = `\`${inner}\``;
        nextCursorOffset = selected ? insertion.length : 1;
      } else {
        const prefix = start > 0 && draftNote[start - 1] !== '\n' ? '\n- ' : '- ';
        const inner = selected || 'List item';
        insertion = `${prefix}${inner}`;
        nextCursorOffset = insertion.length;
      }

      const nextValue = (draftNote.slice(0, start) + insertion + draftNote.slice(end)).slice(
        0,
        MAX_BOOKMARK_NOTE_LENGTH
      );
      setDraftNote(nextValue);

      window.requestAnimationFrame(() => {
        const ta = editorNoteTextareaRef.current;
        if (!ta) return;
        ta.focus();
        const pos = Math.min(nextValue.length, start + nextCursorOffset);
        ta.setSelectionRange(pos, pos);
      });
    },
    [draftNote]
  );

  const handleCommitEdit = useCallback(
    (bm: VideoBookmark) => {
      const safeMax = duration > 0 ? duration : Math.max(draftTimeSec, bm.timeSec);
      const clampedTime = clampBookmarkScrubTime(draftTimeSec, safeMax);
      const finalTags = normalizeBookmarkTags([
        ...draftTags,
        ...normalizeBookmarkTags(draftTagInput),
      ]);

      if (onUpdateBookmark) {
        onUpdateBookmark(bm.id, {
          timeSec: clampedTime,
          label: draftLabel,
          note: draftNote,
          tags: finalTags,
          thumbnailDataUrl: draftThumb,
        });
      } else {
        onRenameBookmark(bm.id, draftLabel);
      }
      closeEditor();
    },
    [
      duration,
      draftTimeSec,
      draftLabel,
      draftNote,
      draftTags,
      draftTagInput,
      draftThumb,
      onUpdateBookmark,
      onRenameBookmark,
      closeEditor,
    ]
  );

  // Inline list-item thumbnail drag-scrub handlers
  const canInlineScrub = Boolean(onUpdateBookmark) && duration > 0;

  const handleThumbPointerDown = useCallback(
    (bm: VideoBookmark, e: React.PointerEvent<HTMLButtonElement>) => {
      if (!canInlineScrub || e.button !== 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      inlineDragRef.current = {
        bookmark: bm,
        pointerId: e.pointerId,
        startX: e.clientX,
        thumbWidth: Math.max(48, rect.width),
        hasDragged: false,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic pointer events
      }
    },
    [canInlineScrub]
  );

  const handleThumbPointerMove = useCallback(
    (bm: VideoBookmark, e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = inlineDragRef.current;
      if (!drag || drag.bookmark.id !== bm.id || drag.pointerId !== e.pointerId) return;

      const deltaPx = e.clientX - drag.startX;
      if (!drag.hasDragged && Math.abs(deltaPx) < THUMBNAIL_SCRUB_DRAG_THRESHOLD_PX) {
        return;
      }
      drag.hasDragged = true;

      const nextTime = computeInlineThumbnailScrubTime(
        bm.timeSec,
        deltaPx,
        drag.thumbWidth,
        duration
      );
      const cacheKey = `${bm.id}@${bm.timeSec.toFixed(2)}`;
      const currentThumb =
        inlineScrubRef.current?.bookmarkId === bm.id
          ? inlineScrubRef.current.thumbDataUrl
          : bm.thumbnailDataUrl ?? sampledThumbs[cacheKey];

      const canSample = Boolean(thumbnailSampler && thumbnailSampler.isSupported() && duration > 0);
      setInlineScrubSynced({
        bookmarkId: bm.id,
        originalTimeSec: bm.timeSec,
        timeSec: nextTime,
        thumbDataUrl: currentThumb,
        isDecoding: canSample,
      });

      if (canSample && thumbnailSampler) {
        const token = ++inlineTokenRef.current;
        thumbnailSampler.requestExactFrame(nextTime, duration, (res) => {
          if (inlineTokenRef.current !== token) return;
          const active = inlineScrubRef.current;
          if (!active || active.bookmarkId !== bm.id) return;
          setInlineScrubSynced({
            ...active,
            thumbDataUrl: res.dataUrl,
            isDecoding: !res.exact,
          });
        });
      }
    },
    [duration, sampledThumbs, thumbnailSampler, setInlineScrubSynced]
  );

  const finishInlineThumbScrub = useCallback(
    (bm: VideoBookmark, e: React.PointerEvent<HTMLButtonElement>, commit: boolean) => {
      const drag = inlineDragRef.current;
      if (!drag || drag.bookmark.id !== bm.id || drag.pointerId !== e.pointerId) return;

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors on detached pointers
      }

      const wasDragged = drag.hasDragged;
      inlineDragRef.current = null;
      inlineTokenRef.current += 1;
      thumbnailSampler?.cancelActiveScrub();

      const active = inlineScrubRef.current;
      setInlineScrubSynced(null);

      if (!wasDragged) return;

      // Prevent the subsequent native click event from triggering onJumpToBookmark
      suppressNextClickIdRef.current = bm.id;
      window.setTimeout(() => {
        if (suppressNextClickIdRef.current === bm.id) {
          suppressNextClickIdRef.current = null;
        }
      }, 250);

      if (commit && active && active.bookmarkId === bm.id && onUpdateBookmark) {
        const moved = Math.abs(active.timeSec - bm.timeSec) >= 0.05;
        if (moved) {
          onUpdateBookmark(bm.id, {
            timeSec: active.timeSec,
            label: bm.label,
            thumbnailDataUrl: active.thumbDataUrl,
          });
        }
      }
    },
    [thumbnailSampler, setInlineScrubSynced, onUpdateBookmark]
  );

  // Keyboard fine-scrubbing when focused on a bookmark thumbnail (Left/Right ±1s, Shift ±5s)
  const handleThumbKeyDown = useCallback(
    (bm: VideoBookmark, e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (!canInlineScrub || !onUpdateBookmark) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();

      const step = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 5 : 1);
      const nextTime = clampBookmarkScrubTime(bm.timeSec + step, duration);
      if (Math.abs(nextTime - bm.timeSec) < 0.05) return;

      if (thumbnailSampler && thumbnailSampler.isSupported()) {
        let updated = false;
        thumbnailSampler.requestExactFrame(nextTime, duration, (res) => {
          if (updated || !res.exact) return;
          updated = true;
          onUpdateBookmark(bm.id, {
            timeSec: nextTime,
            label: bm.label,
            thumbnailDataUrl: res.dataUrl,
          });
        });
        window.setTimeout(() => {
          if (!updated) {
            updated = true;
            onUpdateBookmark(bm.id, { timeSec: nextTime, label: bm.label });
          }
        }, 450);
      } else {
        onUpdateBookmark(bm.id, { timeSec: nextTime, label: bm.label });
      }
    },
    [canInlineScrub, onUpdateBookmark, duration, thumbnailSampler]
  );

  const handleSaveNew = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTags = normalizeBookmarkTags(newTagsInput);
    const trimmedNote = newNoteInput.trim();
    onAddBookmark(labelInput, {
      ...(trimmedNote ? { note: trimmedNote } : {}),
      ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
    });
    setLabelInput('');
    setNewNoteInput('');
    setNewTagsInput('');
    setComposerExpanded(false);
  };

  const handleCopyMarkdown = useCallback(() => {
    const targetList = filteredBookmarks.length > 0 ? filteredBookmarks : bookmarks;
    if (targetList.length === 0) return;
    const md = exportBookmarksToMarkdown(
      fileName || targetList[0]?.fileName || 'Video',
      targetList
    );
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(md).catch(() => {});
    }
    setCopiedMarkdown(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedMarkdown(false);
      copyTimerRef.current = null;
    }, 1800);
  }, [filteredBookmarks, bookmarks, fileName]);

  const handleExportFile = useCallback(
    (format: BookmarkExportFormat) => {
      const targetList = filteredBookmarks.length > 0 ? filteredBookmarks : bookmarks;
      if (targetList.length === 0) return;

      const resolvedName = fileName || targetList[0]?.fileName || 'Video';
      const content =
        format === 'json'
          ? exportBookmarksToJson(resolvedName, targetList)
          : exportBookmarksToCsv(resolvedName, targetList);
      const mimeType =
        format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
      const downloadName = buildBookmarkExportFilename(resolvedName, format);

      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = downloadName;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setExportedFormat(format);
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
      }
      exportTimerRef.current = window.setTimeout(() => {
        setExportedFormat(null);
        exportTimerRef.current = null;
      }, 1800);
    },
    [filteredBookmarks, bookmarks, fileName]
  );

  const showImportFeedback = useCallback((kind: 'success' | 'error', message: string) => {
    setImportFeedback({ kind, message });
    if (importTimerRef.current !== null) {
      window.clearTimeout(importTimerRef.current);
    }
    importTimerRef.current = window.setTimeout(() => {
      setImportFeedback(null);
      importTimerRef.current = null;
    }, kind === 'error' ? 4500 : 3200);
  }, []);

  const handleImportFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !onImportBookmarks) return;

      if (file.size > 2 * 1024 * 1024) {
        showImportFeedback('error', 'Bookmark file is too large (max 2 MB).');
        return;
      }

      try {
        const text = await file.text();
        const parsed = parseBookmarksImportContent(text, file.name);
        if (parsed.error || parsed.items.length === 0) {
          showImportFeedback('error', parsed.error || 'No valid bookmarks found in this file.');
          return;
        }
        const { addedCount, updatedCount } = onImportBookmarks(parsed.items);
        const parts: string[] = [];
        if (addedCount > 0) {
          parts.push(`Imported ${addedCount} ${addedCount === 1 ? 'bookmark' : 'bookmarks'}`);
        }
        if (updatedCount > 0) {
          parts.push(`updated ${updatedCount}`);
        }
        const fmtLabel = parsed.format.toUpperCase();
        const summary =
          parts.length > 0
            ? `${parts.join(', ')} from ${fmtLabel}.`
            : `No changes imported from ${fmtLabel}.`;
        showImportFeedback('success', summary);
      } catch {
        showImportFeedback('error', 'Could not read the selected bookmark file.');
      }
    },
    [onImportBookmarks, showImportFeedback]
  );

  const parsedNewTagsPreview = useMemo(
    () => normalizeBookmarkTags(newTagsInput),
    [newTagsInput]
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-4 text-sm" data-testid="bookmarks-menu">
        {/* Add bookmark at current playhead (hidden while focused on editing an existing bookmark) */}
        {!editingId && (
          <form
            onSubmit={handleSaveNew}
            className="rounded-xl bg-[#030712]/55 border border-[rgba(186,230,253,0.12)] p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#F8FAFC] inline-flex items-center gap-1.5 min-w-0">
                <BookmarkPlus className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <span className="truncate">Save current moment</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <AnimatePresence mode="wait">
                  {recentlySavedBookmark && (
                    <motion.span
                      key={recentlySavedBookmark.pulseKey}
                      data-testid="bookmark-saved-badge"
                      data-badge-motion={prefersReducedMotion ? 'reduced' : 'spring'}
                      initial={savedBadgeMotion.initial}
                      animate={savedBadgeMotion.animate}
                      exit={savedBadgeMotion.exit}
                      transition={savedBadgeMotion.transition}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-400/15 border border-emerald-300/40 text-[10px] font-mono font-semibold tabular-nums text-emerald-200 will-change-transform"
                    >
                      <motion.span
                        initial={{ scale: savedBadgeMotion.iconInitialScale }}
                        animate={{ scale: savedBadgeMotion.iconAnimateScale }}
                        transition={savedBadgeMotion.transition.scale}
                        className="inline-flex items-center"
                      >
                        <Check className="w-3 h-3 text-emerald-300" />
                      </motion.span>
                      {recentlySavedBookmark.updated ? 'Updated' : 'Saved'}{' '}
                      {formatTime(recentlySavedBookmark.timeSec)}
                    </motion.span>
                  )}
                </AnimatePresence>
                <span className="font-mono tabular-nums text-[#BAE6FD]">
                  {formatTime(currentTime)}
                  {duration > 0 ? ` / ${formatTime(duration)}` : ''}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="Title (e.g. Opening fight)…"
                aria-label="Bookmark title"
                data-testid="bookmark-label-input"
                maxLength={64}
                className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.14)] focus:border-[#38BDF8]/60 text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
              />
              <button
                type="submit"
                data-testid="add-bookmark-btn"
                className="min-h-[36px] px-3.5 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                Save
              </button>
            </div>

            {/* Optional markdown note & tags disclosure */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setComposerExpanded((v) => !v)}
                aria-expanded={composerExpanded}
                data-testid="bookmark-composer-details-toggle"
                className="min-h-[28px] text-[11px] font-medium text-[#BAE6FD] hover:text-[#F8FAFC] inline-flex items-center gap-1 transition-colors"
              >
                {composerExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[#38BDF8]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#38BDF8]" />
                )}
                <span>{composerExpanded ? 'Hide note & tags' : 'Add markdown note & tags'}</span>
                {!composerExpanded && (newNoteInput.trim() || parsedNewTagsPreview.length > 0) && (
                  <span className="font-mono text-[10px] text-[#38BDF8]">· ready</span>
                )}
              </button>

              {shortcutLabel && shortcutLabel !== 'Unbound' && !composerExpanded && (
                <span className="text-[11px] text-[#94A3B8] truncate">
                  Shortcut <span className="font-mono text-[#BAE6FD]">{shortcutLabel}</span>
                </span>
              )}
            </div>

            {composerExpanded && (
              <div
                data-testid="bookmark-composer-details"
                className="space-y-2 pt-1 border-t border-[rgba(186,230,253,0.08)]"
              >
                <textarea
                  value={newNoteInput}
                  onChange={(e) => setNewNoteInput(e.target.value)}
                  rows={2}
                  maxLength={MAX_BOOKMARK_NOTE_LENGTH}
                  placeholder="Markdown note… **bold**, *italic*, `code`, [link](https://…), or - bullet"
                  aria-label="Bookmark markdown note"
                  data-testid="bookmark-new-note-input"
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.14)] focus:border-[#38BDF8]/60 text-xs text-[#F8FAFC] placeholder:text-[#64748B] resize-y min-h-[58px]"
                />
                <div className="space-y-1">
                  <div className="relative flex items-center">
                    <Hash className="pointer-events-none absolute left-2.5 w-3.5 h-3.5 text-[#64748B]" />
                    <input
                      type="text"
                      value={newTagsInput}
                      onChange={(e) => setNewTagsInput(e.target.value)}
                      placeholder="Tags (comma separated, e.g. sakuga, ost, favorite)"
                      aria-label="Bookmark tags"
                      data-testid="bookmark-new-tags-input"
                      className="w-full h-9 pl-7 pr-3 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.14)] focus:border-[#38BDF8]/60 text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
                    />
                  </div>
                  {parsedNewTagsPreview.length > 0 && (
                    <div className="text-[11px] text-[#94A3B8] px-0.5 truncate">
                      Will tag:{' '}
                      <span className="text-[#BAE6FD]">
                        {parsedNewTagsPreview.map((t) => `#${t}`).join(' · ')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </form>
        )}

        {/* Saved timestamps section */}
        <div className="space-y-2.5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                  Saved timestamps
                </h3>
                <span
                  data-testid="bookmarks-count-label"
                  className="text-[11px] font-mono tabular-nums text-[#94A3B8]"
                >
                  {hasActiveFilters
                    ? `${filteredBookmarks.length}/${bookmarks.length}`
                    : `${bookmarks.length} ${bookmarks.length === 1 ? 'bookmark' : 'bookmarks'}`}
                </span>
              </div>

              {!editingId && bookmarks.length > 0 && (
                <div
                  data-testid="bookmarks-step-controls"
                  className="inline-flex items-center rounded-md bg-[#030712]/70 border border-[rgba(186,230,253,0.12)] p-0.5 shrink-0"
                >
                  <button
                    type="button"
                    disabled={!prevBookmarkTarget}
                    onClick={() => {
                      if (!prevBookmarkTarget) return;
                      if (onSeekBookmarkInMenu) {
                        onSeekBookmarkInMenu(prevBookmarkTarget.bookmark.timeSec);
                      } else {
                        onJumpToBookmark(prevBookmarkTarget.bookmark.timeSec);
                      }
                    }}
                    data-testid="bookmarks-prev-btn"
                    title={
                      prevBookmarkTarget
                        ? `Previous bookmark: ${prevBookmarkTarget.bookmark.label} (${formatTime(prevBookmarkTarget.bookmark.timeSec)})`
                        : 'No earlier bookmark'
                    }
                    aria-label={
                      prevBookmarkTarget
                        ? `Previous bookmark: ${prevBookmarkTarget.bookmark.label}`
                        : 'No earlier bookmark'
                    }
                    className="min-h-[26px] max-md:min-h-[34px] px-2 rounded text-[11px] font-medium text-[#CBD5E1] hover:text-[#F8FAFC] hover:bg-[#1E293B] disabled:opacity-35 disabled:pointer-events-none inline-flex items-center gap-0.5 transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>Prev</span>
                  </button>
                  <span aria-hidden="true" className="w-px h-3.5 bg-[rgba(186,230,253,0.12)]" />
                  <button
                    type="button"
                    disabled={!nextBookmarkTarget}
                    onClick={() => {
                      if (!nextBookmarkTarget) return;
                      if (onSeekBookmarkInMenu) {
                        onSeekBookmarkInMenu(nextBookmarkTarget.bookmark.timeSec);
                      } else {
                        onJumpToBookmark(nextBookmarkTarget.bookmark.timeSec);
                      }
                    }}
                    data-testid="bookmarks-next-btn"
                    title={
                      nextBookmarkTarget
                        ? `Next bookmark: ${nextBookmarkTarget.bookmark.label} (${formatTime(nextBookmarkTarget.bookmark.timeSec)})`
                        : 'No later bookmark'
                    }
                    aria-label={
                      nextBookmarkTarget
                        ? `Next bookmark: ${nextBookmarkTarget.bookmark.label}`
                        : 'No later bookmark'
                    }
                    className="min-h-[26px] max-md:min-h-[34px] px-2 rounded text-[11px] font-medium text-[#CBD5E1] hover:text-[#F8FAFC] hover:bg-[#1E293B] disabled:opacity-35 disabled:pointer-events-none inline-flex items-center gap-0.5 transition-colors"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#38BDF8]" />
                  </button>
                </div>
              )}
            </div>

            {(bookmarks.length > 0 || onImportBookmarks) && (
              <div
                data-testid="bookmarks-export-actions"
                className="flex flex-wrap items-center gap-1.5"
              >
                {onImportBookmarks && (
                  <>
                    <input
                      ref={importFileInputRef}
                      type="file"
                      accept=".json,.csv,application/json,text/csv"
                      data-testid="bookmarks-import-file-input"
                      onChange={handleImportFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => importFileInputRef.current?.click()}
                      data-testid="bookmarks-import-btn"
                      aria-label="Import bookmarks from JSON or CSV file"
                      title="Import bookmarks from JSON or CSV"
                      className="min-h-[28px] px-2.5 rounded-md bg-[#1E293B]/80 hover:bg-[#283548] border border-[rgba(186,230,253,0.12)] text-[11px] font-medium text-[#CBD5E1] hover:text-[#BAE6FD] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Upload className="w-3 h-3 text-[#38BDF8]" />
                      <span>Import</span>
                    </button>
                  </>
                )}
                {bookmarks.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleExportFile('json')}
                      data-testid="bookmarks-export-json-btn"
                      aria-label="Export bookmarks as JSON file"
                      title="Download bookmarks as JSON"
                      className="min-h-[28px] px-2.5 rounded-md bg-[#1E293B]/80 hover:bg-[#283548] border border-[rgba(186,230,253,0.12)] text-[11px] font-medium text-[#CBD5E1] hover:text-[#BAE6FD] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {exportedFormat === 'json' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-300" />
                          <span className="text-emerald-200">Saved JSON</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3 h-3 text-[#38BDF8]" />
                          <span>Export JSON</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportFile('csv')}
                      data-testid="bookmarks-export-csv-btn"
                      aria-label="Export bookmarks as CSV file"
                      title="Download bookmarks as CSV spreadsheet"
                      className="min-h-[28px] px-2.5 rounded-md bg-[#1E293B]/80 hover:bg-[#283548] border border-[rgba(186,230,253,0.12)] text-[11px] font-medium text-[#CBD5E1] hover:text-[#BAE6FD] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {exportedFormat === 'csv' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-300" />
                          <span className="text-emerald-200">Saved CSV</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3 h-3 text-[#38BDF8]" />
                          <span>Export CSV</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyMarkdown}
                      data-testid="bookmarks-copy-md-btn"
                      title="Copy bookmarks and notes as Markdown"
                      className="min-h-[28px] px-2.5 rounded-md bg-[#1E293B]/80 hover:bg-[#283548] border border-[rgba(186,230,253,0.12)] text-[11px] font-medium text-[#CBD5E1] hover:text-[#BAE6FD] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {copiedMarkdown ? (
                        <>
                          <Check className="w-3 h-3 text-[#38BDF8]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-[#94A3B8]" />
                          <span>Copy .md</span>
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            )}

            {importFeedback && (
              <div
                role={importFeedback.kind === 'error' ? 'alert' : 'status'}
                data-testid="bookmarks-import-feedback"
                data-import-status={importFeedback.kind}
                className={`rounded-lg px-2.5 py-2 text-[11px] flex items-center justify-between gap-2 border ${
                  importFeedback.kind === 'error'
                    ? 'bg-rose-500/12 border-rose-400/30 text-rose-200'
                    : 'bg-emerald-400/12 border-emerald-300/30 text-emerald-200'
                }`}
              >
                <span className="leading-snug">{importFeedback.message}</span>
                <button
                  type="button"
                  onClick={() => setImportFeedback(null)}
                  aria-label="Dismiss import message"
                  className="shrink-0 opacity-75 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Search & interactive tag filter bar */}
          {!editingId && showSearchControl && (
            <div className="space-y-2">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 w-3.5 h-3.5 text-[#64748B]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && searchQuery.length > 0) {
                      e.preventDefault();
                      e.stopPropagation();
                      setSearchQuery('');
                    } else if (e.key === 'Enter' && hasActiveFilters && filteredBookmarks.length > 0) {
                      e.preventDefault();
                      onJumpToBookmark(filteredBookmarks[0].timeSec);
                    }
                  }}
                  placeholder="Search title, notes, or #tag…"
                  aria-label="Filter bookmarks"
                  data-testid="bookmarks-search-input"
                  className="w-full h-9 pl-8 pr-8 rounded-lg bg-[#030712]/65 border border-[rgba(186,230,253,0.14)] focus:border-[#38BDF8]/60 text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear bookmark search"
                    data-testid="bookmarks-search-clear-btn"
                    className="absolute right-1.5 min-h-[28px] min-w-[28px] rounded-md text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {allTagCounts.length > 0 && (
                <div
                  data-testid="bookmarks-tag-filters"
                  role="group"
                  aria-label="Filter bookmarks by tag"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => setActiveTagFilter(null)}
                    data-testid="bookmark-filter-tag-all"
                    aria-pressed={activeTagFilter === null}
                    className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                      activeTagFilter === null
                        ? 'bg-[#38BDF8] text-[#030712] font-semibold'
                        : 'bg-[#1E293B]/80 hover:bg-[#283548] text-[#CBD5E1]'
                    }`}
                  >
                    All
                  </button>
                  {allTagCounts.map(({ tag, count }) => {
                    const isSelected = activeTagFilter === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setActiveTagFilter(isSelected ? null : tag)}
                        data-testid={`bookmark-filter-tag-${tag}`}
                        aria-pressed={isSelected}
                        className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap inline-flex items-center gap-1 transition-colors ${
                          isSelected
                            ? 'bg-[#38BDF8] text-[#030712] font-semibold'
                            : 'bg-[#1E293B]/80 hover:bg-[#283548] text-[#BAE6FD]'
                        }`}
                      >
                        <span>#{tag}</span>
                        <span
                          className={`font-mono text-[10px] tabular-nums ${
                            isSelected ? 'text-[#030712]/75' : 'text-[#94A3B8]'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {bookmarks.length === 0 ? (
            <div className="rounded-xl bg-[#030712]/35 border border-[rgba(186,230,253,0.08)] px-4 py-6 text-center space-y-1.5">
              <Bookmark className="w-5 h-5 text-[#64748B] mx-auto" />
              <p className="text-xs text-[#CBD5E1]">No bookmarks saved for this video yet.</p>
              <p className="text-[11px] text-[#94A3B8]">
                Save scenes above with optional markdown notes &amp; tags, or drag any thumbnail to adjust its timestamp.
              </p>
            </div>
          ) : filteredBookmarks.length === 0 ? (
            <div
              data-testid="bookmarks-no-matches"
              className="rounded-xl bg-[#030712]/40 border border-[rgba(186,230,253,0.10)] px-4 py-5 text-center space-y-2"
            >
              <p className="text-xs text-[#CBD5E1]">No bookmarks match the current filter.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveTagFilter(null);
                }}
                data-testid="bookmarks-clear-filters-btn"
                className="min-h-[34px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#BAE6FD] transition-colors"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="relative space-y-2" data-testid="bookmarks-list">
              <AnimatePresence initial={false} mode="popLayout">
                {filteredBookmarks.map((bm) => {
                  const isEditing = editingId === bm.id;

                  if (isEditing) {
                    const sliderMax =
                      duration > 0 ? duration : Math.max(bm.timeSec, currentTime, 1);
                    const originalPct =
                      sliderMax > 0 ? Math.max(0, Math.min(100, (bm.timeSec / sliderMax) * 100)) : 0;
                    const deltaLabel = formatBookmarkTimeDelta(draftTimeSec, bm.timeSec);
                    const hasModifiedFrameOrTime =
                      Math.abs(draftTimeSec - bm.timeSec) >= 0.05 ||
                      draftThumb !== bm.thumbnailDataUrl;

                    const suggestedTags = allTagCounts
                      .map((t) => t.tag)
                      .filter((t) => !draftTags.includes(t))
                      .slice(0, 4);

                    return (
                      <motion.div
                        key={bm.id}
                        layout="position"
                        initial={{ opacity: 0, y: -8, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{
                          opacity: 0,
                          x: 24,
                          scale: 0.96,
                          transition: { duration: 0.16, ease: 'easeIn' },
                        }}
                        transition={BOOKMARK_ITEM_TRANSITION}
                        ref={editorCardRef}
                        data-testid="bookmark-visual-editor"
                        className="rounded-xl bg-[#0B1220] border border-[#38BDF8]/40 p-3 space-y-2.5 shadow-[0_8px_24px_rgba(3,7,18,0.45)]"
                      >
                        {/* Editor Header */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Camera className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                            <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                              Edit bookmark
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
                              · from {formatTime(bm.timeSec)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={closeEditor}
                            aria-label="Close bookmark editor"
                            className="min-h-[32px] min-w-[32px] rounded-md bg-[#1E293B] hover:bg-[#283548] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center transition-colors shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* 16:9 Live Scrub Preview Viewport */}
                        <div
                          data-testid="bookmark-editor-preview"
                          className="relative w-full aspect-video max-h-[176px] rounded-lg overflow-hidden bg-[#030712] border border-[rgba(186,230,253,0.14)] flex items-center justify-center"
                        >
                          {draftThumb ? (
                            <img
                              src={draftThumb}
                              alt={`Frame preview at ${formatTime(draftTimeSec)}`}
                              data-testid="bookmark-editor-preview-img"
                              className="w-full h-full object-contain bg-[#030712]"
                            />
                          ) : (
                            <div className="flex flex-col items-center gap-1 text-[#64748B]">
                              <Film className="w-6 h-6" />
                              <span className="text-[11px]">No preview frame yet</span>
                            </div>
                          )}

                          {/* Bottom readout scrim */}
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#030712]/90 via-[#030712]/55 to-transparent px-2.5 pt-5 pb-1.5 flex items-end justify-between gap-2">
                            <div className="flex items-baseline gap-2 min-w-0">
                              <span
                                data-testid="bookmark-editor-timestamp"
                                className="font-mono text-xs font-semibold tabular-nums text-[#F8FAFC]"
                              >
                                {formatTime(draftTimeSec)}
                              </span>
                              {deltaLabel && (
                                <span
                                  data-testid="bookmark-editor-delta"
                                  className="font-mono text-[11px] tabular-nums text-[#38BDF8]"
                                >
                                  {deltaLabel}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 text-[11px] shrink-0">
                              {isSamplingFrame ? (
                                <span className="inline-flex items-center gap-1 text-[#BAE6FD]">
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Sampling
                                </span>
                              ) : recaptureNotice ? (
                                <span
                                  data-testid="bookmark-recapture-notice"
                                  className="text-[#7DD3FC] font-medium"
                                >
                                  {recaptureNotice}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        {/* Interactive Scrub Slider with original position tick */}
                        <div className="space-y-1">
                          <div className="relative flex items-center">
                            <span
                              aria-hidden="true"
                              title={`Original bookmark at ${formatTime(bm.timeSec)}`}
                              style={{ left: `${originalPct}%` }}
                              className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-0.5 h-3.5 rounded-full bg-[#BAE6FD]/55"
                            />
                            <input
                              type="range"
                              min={0}
                              max={sliderMax}
                              step={0.1}
                              value={Math.min(draftTimeSec, sliderMax)}
                              onChange={(e) => handleScrubTimeChange(Number(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  closeEditor();
                                }
                              }}
                              aria-label="Scrub bookmark timestamp"
                              data-testid="bookmark-scrub-slider"
                              className="w-full h-2 accent-[#38BDF8] cursor-pointer"
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#64748B]">
                            <span>0:00</span>
                            <span>{formatTime(sliderMax)}</span>
                          </div>
                        </div>

                        {/* Fine-tune nudge + capture controls */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1">
                            {([-5, -1, 1, 5] as const).map((step) => (
                              <button
                                key={step}
                                type="button"
                                onClick={() => handleScrubTimeChange(draftTimeSec + step)}
                                data-testid={`bookmark-nudge-${step > 0 ? `plus-${step}` : `minus-${Math.abs(step)}`}`}
                                aria-label={`${step > 0 ? 'Forward' : 'Back'} ${Math.abs(step)} ${Math.abs(step) === 1 ? 'second' : 'seconds'}`}
                                className="min-h-[32px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.10)] font-mono text-[11px] tabular-nums text-[#CBD5E1] hover:text-[#F8FAFC] transition-colors"
                              >
                                {step > 0 ? `+${step}s` : `${step}s`}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={handleUseCurrentPlayhead}
                              data-testid="bookmark-use-current-btn"
                              title={`Snap to current playhead (${formatTime(currentTime)}) and capture frame`}
                              className="min-h-[32px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.12)] text-[11px] font-medium text-[#BAE6FD] hover:text-[#F8FAFC] inline-flex items-center gap-1 transition-colors"
                            >
                              <Crosshair className="w-3.5 h-3.5 text-[#38BDF8]" />
                              Playhead
                            </button>
                            <button
                              type="button"
                              onClick={handleRecaptureFrame}
                              data-testid="bookmark-recapture-btn"
                              title="Re-capture thumbnail at selected timestamp"
                              className="min-h-[32px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.12)] text-[11px] font-medium text-[#CBD5E1] hover:text-[#F8FAFC] inline-flex items-center gap-1 transition-colors"
                            >
                              <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
                              Re-capture
                            </button>
                          </div>
                        </div>

                        {!samplerSupported && (
                          <p className="text-[11px] text-[#94A3B8] leading-snug">
                            Offscreen scrub preview isn&apos;t available for this stream. Use{' '}
                            <span className="text-[#BAE6FD]">Playhead</span> to capture the active frame.
                          </p>
                        )}

                        {/* Bookmark Title input */}
                        <div className="space-y-1">
                          <label
                            htmlFor={`bookmark-label-${bm.id}`}
                            className="block text-[11px] font-medium text-[#94A3B8]"
                          >
                            Title
                          </label>
                          <input
                            id={`bookmark-label-${bm.id}`}
                            type="text"
                            value={draftLabel}
                            onChange={(e) => setDraftLabel(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleCommitEdit(bm);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                closeEditor();
                              }
                            }}
                            maxLength={64}
                            placeholder="Bookmark title…"
                            data-testid="bookmark-editor-label-input"
                            className="w-full h-9 px-2.5 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.16)] focus:border-[#38BDF8]/60 text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
                          />
                        </div>

                        {/* Custom Markdown Note Editor (Write / Preview + quick formatting helpers) */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`bookmark-note-${bm.id}`}
                              className="text-[11px] font-medium text-[#94A3B8]"
                            >
                              Markdown note
                            </label>
                            <div className="flex items-center gap-1">
                              {noteEditorTab === 'write' && (
                                <div className="flex items-center gap-0.5 mr-1">
                                  <button
                                    type="button"
                                    onClick={() => insertMarkdownSnippet('bold')}
                                    aria-label="Insert bold text"
                                    title="Bold (**text**)"
                                    className="w-6 h-6 rounded bg-[#1E293B]/80 hover:bg-[#283548] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center justify-center transition-colors"
                                  >
                                    <Bold className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => insertMarkdownSnippet('italic')}
                                    aria-label="Insert italic text"
                                    title="Italic (*text*)"
                                    className="w-6 h-6 rounded bg-[#1E293B]/80 hover:bg-[#283548] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center justify-center transition-colors"
                                  >
                                    <Italic className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => insertMarkdownSnippet('code')}
                                    aria-label="Insert inline code"
                                    title="Inline code (`code`)"
                                    className="w-6 h-6 rounded bg-[#1E293B]/80 hover:bg-[#283548] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center justify-center transition-colors"
                                  >
                                    <Code2 className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => insertMarkdownSnippet('list')}
                                    aria-label="Insert bullet list item"
                                    title="Bullet item (- item)"
                                    className="w-6 h-6 rounded bg-[#1E293B]/80 hover:bg-[#283548] text-[#CBD5E1] hover:text-[#F8FAFC] flex items-center justify-center transition-colors"
                                  >
                                    <List className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                              <div className="inline-flex items-center rounded-md bg-[#030712]/70 p-0.5 border border-[rgba(186,230,253,0.12)]">
                                <button
                                  type="button"
                                  onClick={() => setNoteEditorTab('write')}
                                  data-testid="bookmark-note-mode-write"
                                  className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                                    noteEditorTab === 'write'
                                      ? 'bg-[#38BDF8] text-[#030712] font-semibold'
                                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                                  }`}
                                >
                                  Write
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setNoteEditorTab('preview')}
                                  data-testid="bookmark-note-mode-preview"
                                  className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                                    noteEditorTab === 'preview'
                                      ? 'bg-[#38BDF8] text-[#030712] font-semibold'
                                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                                  }`}
                                >
                                  Preview
                                </button>
                              </div>
                            </div>
                          </div>

                          {noteEditorTab === 'write' ? (
                            <textarea
                              ref={editorNoteTextareaRef}
                              id={`bookmark-note-${bm.id}`}
                              value={draftNote}
                              onChange={(e) => setDraftNote(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  closeEditor();
                                } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                  e.preventDefault();
                                  handleCommitEdit(bm);
                                }
                              }}
                              rows={3}
                              maxLength={MAX_BOOKMARK_NOTE_LENGTH}
                              placeholder="Write custom notes with **bold**, *italic*, `code`, [links](https://…), or - bullets…"
                              data-testid="bookmark-editor-note-input"
                              className="w-full px-2.5 py-2 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.16)] focus:border-[#38BDF8]/60 text-xs text-[#F8FAFC] placeholder:text-[#64748B] resize-y min-h-[72px]"
                            />
                          ) : (
                            <div
                              data-testid="bookmark-editor-note-preview"
                              className="min-h-[72px] rounded-lg bg-[#030712]/55 border border-[rgba(186,230,253,0.12)] px-2.5 py-2"
                            >
                              {draftNote.trim() ? (
                                <BookmarkMarkdown note={draftNote} />
                              ) : (
                                <p className="text-[11px] text-[#64748B] italic">
                                  Nothing to preview yet. Switch to Write to add markdown notes.
                                </p>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Interactive Tags Editor */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor={`bookmark-tags-${bm.id}`}
                              className="text-[11px] font-medium text-[#94A3B8]"
                            >
                              Tags
                            </label>
                            <span className="text-[10px] font-mono tabular-nums text-[#64748B]">
                              {draftTags.length}/{MAX_BOOKMARK_TAGS}
                            </span>
                          </div>

                          {draftTags.length > 0 && (
                            <div
                              data-testid="bookmark-editor-tags-list"
                              className="flex flex-wrap items-center gap-1.5"
                            >
                              {draftTags.map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() =>
                                    setDraftTags((prev) => prev.filter((t) => t !== tag))
                                  }
                                  data-testid={`bookmark-editor-tag-remove-${tag}`}
                                  aria-label={`Remove tag ${tag}`}
                                  title={`Remove #${tag}`}
                                  className="min-h-[26px] pl-2 pr-1.5 rounded-md bg-[#1E293B] hover:bg-rose-500/20 border border-[rgba(186,230,253,0.14)] text-[11px] font-medium text-[#BAE6FD] hover:text-rose-200 inline-flex items-center gap-1 transition-colors"
                                >
                                  <span>#{tag}</span>
                                  <X className="w-3 h-3" />
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center gap-1.5">
                            <div className="relative flex-1 min-w-0 flex items-center">
                              <Hash className="pointer-events-none absolute left-2.5 w-3.5 h-3.5 text-[#64748B]" />
                              <input
                                id={`bookmark-tags-${bm.id}`}
                                type="text"
                                value={draftTagInput}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val.includes(',')) {
                                    commitDraftTagInput(val);
                                  } else {
                                    setDraftTagInput(val);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitDraftTagInput();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    closeEditor();
                                  }
                                }}
                                disabled={draftTags.length >= MAX_BOOKMARK_TAGS}
                                placeholder="Add tag (press Enter or comma)…"
                                data-testid="bookmark-editor-tag-input"
                                className="w-full h-9 pl-7 pr-2.5 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.16)] focus:border-[#38BDF8]/60 text-xs text-[#F8FAFC] placeholder:text-[#64748B] disabled:opacity-50"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => commitDraftTagInput()}
                              disabled={!draftTagInput.trim() || draftTags.length >= MAX_BOOKMARK_TAGS}
                              data-testid="bookmark-editor-tag-add-btn"
                              aria-label="Add tag"
                              className="min-h-[36px] px-2.5 rounded-lg bg-[#1E293B] hover:bg-[#283548] disabled:opacity-40 text-xs font-medium text-[#BAE6FD] inline-flex items-center gap-1 shrink-0 transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add
                            </button>
                          </div>

                          {suggestedTags.length > 0 && draftTags.length < MAX_BOOKMARK_TAGS && (
                            <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#94A3B8]">
                              <span className="text-[10px]">Quick add:</span>
                              {suggestedTags.map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() =>
                                    setDraftTags((prev) => normalizeBookmarkTags([...prev, tag]))
                                  }
                                  className="px-1.5 py-0.5 rounded bg-[#030712]/70 hover:bg-[#1E293B] text-[#BAE6FD] transition-colors"
                                >
                                  +#{tag}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Footer actions */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div>
                            {hasModifiedFrameOrTime && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDraftTimeSec(bm.timeSec);
                                  setDraftThumb(bm.thumbnailDataUrl);
                                  setRecaptureNotice(null);
                                  requestTokenRef.current += 1;
                                  thumbnailSampler?.cancelActiveScrub();
                                  setIsSamplingFrame(false);
                                }}
                                data-testid="bookmark-editor-reset-btn"
                                className="min-h-[32px] px-2 rounded-lg text-[11px] text-[#94A3B8] hover:text-[#BAE6FD] inline-flex items-center gap-1 transition-colors"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Reset frame
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={closeEditor}
                              data-testid="bookmark-editor-cancel-btn"
                              className="min-h-[34px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#CBD5E1] transition-colors"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCommitEdit(bm)}
                              data-testid="bookmark-editor-save-btn"
                              className="min-h-[34px] px-3 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Save changes
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  }

                  const isScrubbingThis = inlineScrub?.bookmarkId === bm.id;
                  const cacheKey = `${bm.id}@${bm.timeSec.toFixed(2)}`;
                  const displayTimeSec = isScrubbingThis ? inlineScrub.timeSec : bm.timeSec;
                  const displayThumb = isScrubbingThis
                    ? inlineScrub.thumbDataUrl ?? bm.thumbnailDataUrl ?? sampledThumbs[cacheKey]
                    : bm.thumbnailDataUrl ?? sampledThumbs[cacheKey];
                  const scrubDelta = isScrubbingThis
                    ? formatBookmarkTimeDelta(inlineScrub.timeSec, inlineScrub.originalTimeSec)
                    : null;
                  const scrubPct =
                    duration > 0 ? Math.max(0, Math.min(100, (displayTimeSec / duration) * 100)) : 0;
                  const hasNoteOrTags = Boolean(
                    (bm.note && bm.note.trim()) || (bm.tags && bm.tags.length > 0)
                  );

                  const isActiveRow = activeBookmarkId === bm.id;

                  return (
                    <motion.div
                      key={bm.id}
                      layout="position"
                      initial={{ opacity: 0, y: -8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{
                        opacity: 0,
                        x: 24,
                        scale: 0.96,
                        transition: { duration: 0.16, ease: 'easeIn' },
                      }}
                      transition={BOOKMARK_ITEM_TRANSITION}
                      data-testid={`bookmark-row-${bm.id}`}
                      data-active={isActiveRow ? 'true' : 'false'}
                      className={`group rounded-xl border p-2 transition-colors ${
                        isScrubbingThis
                          ? 'border-[#38BDF8]/70 bg-[#0B1220]/90'
                          : isActiveRow
                            ? 'bg-[#38BDF8]/10 border-[#38BDF8]/45'
                            : 'bg-[#030712]/50 border-[rgba(186,230,253,0.10)] hover:border-[#38BDF8]/35'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {/* Scrub-enabled thumbnail preview (click to jump, drag horizontally to scrub timestamp) */}
                        <button
                          type="button"
                          data-testid={`bookmark-scrub-thumb-${bm.id}`}
                          onClick={() => {
                            if (suppressNextClickIdRef.current === bm.id) {
                              suppressNextClickIdRef.current = null;
                              return;
                            }
                            onJumpToBookmark(bm.timeSec);
                          }}
                          onPointerDown={(e) => handleThumbPointerDown(bm, e)}
                          onPointerMove={(e) => handleThumbPointerMove(bm, e)}
                          onPointerUp={(e) => finishInlineThumbScrub(bm, e, true)}
                          onPointerCancel={(e) => finishInlineThumbScrub(bm, e, false)}
                          onKeyDown={(e) => handleThumbKeyDown(bm, e)}
                          title={
                            canInlineScrub
                              ? `Click to jump to ${formatTime(bm.timeSec)} · Drag horizontally or use Left/Right keys to scrub timestamp`
                              : `Jump to ${bm.label} at ${formatTime(bm.timeSec)}`
                          }
                          aria-label={
                            canInlineScrub
                              ? `${bm.label} at ${formatTime(displayTimeSec)}. Press Enter to jump, or drag horizontally or use arrow keys to adjust timestamp.`
                              : `Jump to ${bm.label} at ${formatTime(bm.timeSec)}`
                          }
                          className={`relative w-24 aspect-video rounded-lg overflow-hidden bg-[#1E293B] border shrink-0 flex items-center justify-center select-none touch-none group/thumb transition-colors ${
                            isScrubbingThis
                              ? 'border-[#38BDF8] ring-2 ring-[#38BDF8]/30 cursor-ew-resize'
                              : canInlineScrub
                                ? 'border-[rgba(186,230,253,0.14)] hover:border-[#38BDF8]/65 cursor-ew-resize'
                                : 'border-[rgba(186,230,253,0.10)]'
                          }`}
                        >
                          {displayThumb ? (
                            <img
                              src={displayThumb}
                              alt=""
                              draggable={false}
                              data-testid={`bookmark-thumb-img-${bm.id}`}
                              className="w-full h-full object-cover pointer-events-none"
                            />
                          ) : (
                            <Play className="w-4 h-4 text-[#38BDF8] pointer-events-none" />
                          )}

                          {/* Subtle scrub affordance icon on hover or active drag */}
                          {canInlineScrub && (
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute top-1 left-1 w-4 h-4 rounded bg-[#030712]/75 text-[#BAE6FD] flex items-center justify-center transition-opacity ${
                                isScrubbingThis ? 'opacity-100' : 'opacity-0 group-hover/thumb:opacity-90'
                              }`}
                            >
                              {isScrubbingThis && inlineScrub?.isDecoding ? (
                                <Loader2 className="w-2.5 h-2.5 animate-spin text-[#38BDF8]" />
                              ) : (
                                <MoveHorizontal className="w-2.5 h-2.5 text-[#38BDF8]" />
                              )}
                            </span>
                          )}

                          {/* Live timestamp overlay */}
                          <span
                            data-testid={`bookmark-thumb-time-${bm.id}`}
                            className={`pointer-events-none absolute bottom-1 right-1 px-1 rounded font-mono text-[10px] tabular-nums transition-colors ${
                              isScrubbingThis
                                ? 'bg-[#38BDF8] text-[#030712] font-semibold'
                                : 'bg-[#030712]/85 text-[#BAE6FD]'
                            }`}
                          >
                            {formatTime(displayTimeSec)}
                          </span>

                          {/* Bottom hairline scrub progress indicator */}
                          {canInlineScrub && (
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#030712]/60 transition-opacity ${
                                isScrubbingThis ? 'opacity-100' : 'opacity-0 group-hover/thumb:opacity-100'
                              }`}
                            >
                              <span
                                style={{ width: `${scrubPct}%` }}
                                className="block h-full bg-[#38BDF8]"
                              />
                            </span>
                          )}
                        </button>

                        {/* Label + live timestamp / scrub hint */}
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onJumpToBookmark(bm.timeSec)}
                            className="w-full text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/85"
                          >
                            <div
                              className={`text-xs font-medium truncate transition-colors ${
                                isActiveRow
                                  ? 'text-[#BAE6FD]'
                                  : 'text-[#F8FAFC] hover:text-[#BAE6FD]'
                              }`}
                            >
                              {bm.label}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums mt-0.5">
                              <span
                                className={
                                  isScrubbingThis || isActiveRow
                                    ? 'text-[#38BDF8] font-medium'
                                    : 'text-[#94A3B8]'
                                }
                              >
                                {formatTime(displayTimeSec)}
                              </span>
                              {isActiveRow && !scrubDelta && (
                                <span className="font-sans text-[10px] font-medium text-[#38BDF8]">
                                  · Now
                                </span>
                              )}
                              {scrubDelta ? (
                                <span
                                  data-testid={`bookmark-inline-delta-${bm.id}`}
                                  className="text-[#7DD3FC]"
                                >
                                  {scrubDelta}
                                </span>
                              ) : canInlineScrub && !isActiveRow ? (
                                <span className="font-sans text-[10px] text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity truncate">
                                  Drag thumb to scrub
                                </span>
                              ) : null}
                            </div>
                          </button>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditor(bm)}
                            data-testid={`bookmark-edit-btn-${bm.id}`}
                            aria-label={`Edit bookmark ${bm.label}`}
                            title="Edit thumbnail, timestamp, markdown note & tags"
                            className="min-h-[34px] min-w-[34px] max-md:min-h-[40px] max-md:min-w-[40px] rounded-lg bg-[#1E293B] hover:bg-[#283548] text-[#94A3B8] hover:text-[#BAE6FD] flex items-center justify-center transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBookmark(bm.id)}
                            data-testid={`bookmark-delete-btn-${bm.id}`}
                            aria-label={`Delete bookmark ${bm.label}`}
                            title="Delete bookmark"
                            className="min-h-[34px] min-w-[34px] max-md:min-h-[40px] max-md:min-w-[40px] rounded-lg bg-[#1E293B] hover:bg-rose-500/20 text-[#94A3B8] hover:text-rose-200 flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Rendered Markdown Note & Interactive Tag Filter Buttons */}
                      {hasNoteOrTags && (
                        <div className="mt-2 pt-2 border-t border-[rgba(186,230,253,0.08)] space-y-1.5">
                          {bm.note && bm.note.trim() && (
                            <BookmarkMarkdown
                              note={bm.note}
                              testId={`bookmark-note-rendered-${bm.id}`}
                            />
                          )}
                          {bm.tags && bm.tags.length > 0 && (
                            <div
                              data-testid={`bookmark-tags-${bm.id}`}
                              className="flex flex-wrap items-center gap-1"
                            >
                              {bm.tags.map((tag) => {
                                const isActiveTag = activeTagFilter === tag;
                                return (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={() =>
                                      setActiveTagFilter(isActiveTag ? null : tag)
                                    }
                                    data-testid={`bookmark-tag-btn-${bm.id}-${tag}`}
                                    aria-label={`Filter bookmarks by tag ${tag}`}
                                    aria-pressed={isActiveTag}
                                    className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium whitespace-nowrap transition-colors ${
                                      isActiveTag
                                        ? 'bg-[#38BDF8] text-[#030712] font-semibold'
                                        : 'bg-[#1E293B]/75 hover:bg-[#38BDF8]/18 text-[#BAE6FD]'
                                    }`}
                                  >
                                    #{tag}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </MotionConfig>
  );
};
