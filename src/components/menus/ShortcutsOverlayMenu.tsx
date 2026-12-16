import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { ArrowRight, Keyboard, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  buildShortcutMenuEntries,
  filterShortcutMenuEntries,
  findFallbackCategoryMatches,
  getShortcutCategoryCounts,
  groupShortcutMenuEntries,
  isShortcutKeycapMatched,
  resolveNextShortcutCategoryTab,
  SHORTCUT_FILTER_TABS,
  splitShortcutMatchSegments,
  type ShortcutCategoryFilter,
} from '../../lib/shortcutMenuLogic';
import { LAYOUT_SETTLE_EASE } from '../../lib/layoutTransitionLogic';
import { formatBindingLabel } from '../../lib/shortcuts';
import type { SchoolModeSettings, ShortcutMap } from '../../types/player';

interface ShortcutsOverlayMenuProps {
  shortcuts: ShortcutMap;
  schoolMode: SchoolModeSettings;
  onOpenShortcutSettings: () => void;
}

function getCategorySlug(cat: ShortcutCategoryFilter): string {
  return cat.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

/**
 * Dynamic searchable Keyboard Shortcuts overlay sourced live from `SHORTCUT_DEFINITIONS`
 * and the user's customized `prefs.shortcuts` map, featuring live text filtering with
 * match highlighting, instant animated category tabs, keyboard tab navigation, and
 * cross-category recovery suggestions.
 */
export const ShortcutsOverlayMenu: React.FC<ShortcutsOverlayMenuProps> = ({
  shortcuts,
  schoolMode,
  onOpenShortcutSettings,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ShortcutCategoryFilter>('All');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const tabRefs = useRef<Partial<Record<ShortcutCategoryFilter, HTMLButtonElement | null>>>({});

  // Auto-focus search input shortly after OverlayShell mounts so the user can type immediately
  useEffect(() => {
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    }, 55);
    return () => window.clearTimeout(timer);
  }, []);

  const allEntries = useMemo(
    () =>
      buildShortcutMenuEntries(shortcuts, {
        schoolModeEnabled: schoolMode.enabled,
        panicShortcutEnabled: schoolMode.enablePanicShortcut,
      }),
    [shortcuts, schoolMode.enabled, schoolMode.enablePanicShortcut]
  );

  const customizedCount = useMemo(
    () => allEntries.filter((e) => e.isCustomized).length,
    [allEntries]
  );

  const filteredEntries = useMemo(
    () => filterShortcutMenuEntries(allEntries, query, category),
    [allEntries, query, category]
  );

  const grouped = useMemo(
    () => groupShortcutMenuEntries(filteredEntries),
    [filteredEntries]
  );

  const categoryCounts = useMemo(
    () => getShortcutCategoryCounts(allEntries, query),
    [allEntries, query]
  );

  const fallbackCategories = useMemo(
    () => findFallbackCategoryMatches(allEntries, query, category),
    [allEntries, query, category]
  );

  const hasActiveQuery = query.trim().length > 0;
  const activeTabId = `shortcuts-tab-${getCategorySlug(category)}`;

  const toggleShortcutRaw =
    typeof shortcuts.openShortcutsOverlay === 'string'
      ? shortcuts.openShortcutsOverlay
      : 'Shift+Slash';
  const toggleShortcutLabel = toggleShortcutRaw ? formatBindingLabel(toggleShortcutRaw) : null;

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const nextTab = resolveNextShortcutCategoryTab(category, e.key);
    if (!nextTab) return;
    e.preventDefault();
    setCategory(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-3.5 text-sm" data-testid="shortcuts-overlay-menu">
        {/* Pinned Live Filter & Instant Category Tabs Header */}
        <div className="sticky -top-3.5 z-10 bg-[#0F172A]/95 backdrop-blur-sm -mx-4 px-4 pt-3.5 pb-2.5 -mt-3.5 border-b border-[rgba(186,230,253,0.08)] space-y-2.5">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query.length > 0) {
                  e.preventDefault();
                  e.stopPropagation();
                  setQuery('');
                }
              }}
              placeholder="Filter actions, synonyms, or keys (e.g. seek, screenshot, Shift, F)…"
              aria-label="Filter keyboard shortcuts"
              data-testid="shortcuts-search-input"
              className="w-full h-10 pl-9 pr-9 rounded-xl bg-[#030712]/75 border border-[rgba(186,230,253,0.16)] focus:border-[#38BDF8] focus:ring-2 focus:ring-[#38BDF8]/30 focus-visible:!outline-none text-xs text-[#F8FAFC] placeholder:text-[#64748B] outline-none transition-colors"
            />
            {query && (
              <button
                type="button"
                data-testid="shortcuts-search-clear-btn"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear shortcut filter"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B] flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Instant Category Tabs (WAI-ARIA tablist with animated indicator) */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Filter keyboard shortcuts by category"
            data-testid="shortcuts-category-tablist"
          >
            {SHORTCUT_FILTER_TABS.map((cat) => {
              const active = category === cat;
              const count = categoryCounts[cat];
              const slug = getCategorySlug(cat);
              const isEmptyMatch = hasActiveQuery && count === 0 && !active;
              return (
                <button
                  key={cat}
                  ref={(el) => {
                    tabRefs.current[cat] = el;
                  }}
                  id={`shortcuts-tab-${slug}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls="shortcuts-tabpanel"
                  tabIndex={active ? 0 : -1}
                  data-testid={`shortcuts-cat-${slug}`}
                  onClick={() => setCategory(cat)}
                  onKeyDown={handleTabKeyDown}
                  className={`relative min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors duration-150 border ${
                    active
                      ? 'bg-[#38BDF8]/18 border-[#38BDF8]/45 text-[#BAE6FD]'
                      : isEmptyMatch
                        ? 'bg-[#030712]/35 text-[#64748B] border-[rgba(186,230,253,0.06)] hover:text-[#CBD5E1] hover:bg-[#1E293B]/45'
                        : 'bg-[#030712]/45 text-[#94A3B8] border-[rgba(186,230,253,0.08)] hover:text-[#E2E8F0] hover:bg-[#1E293B]/60'
                  }`}
                >
                  <span>{cat}</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-[#7DD3FC]' : 'opacity-75'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live match summary line */}
          <div className="flex items-center justify-between text-[11px] text-[#94A3B8] px-0.5">
            <span data-testid="shortcuts-match-count" className="font-mono tabular-nums">
              Showing {filteredEntries.length} of {allEntries.length} shortcuts
              {category !== 'All' ? ` · ${category}` : ''}
            </span>
            {customizedCount > 0 && (
              <span className="text-[#38BDF8] font-mono tabular-nums">
                {customizedCount} customized
              </span>
            )}
          </div>
        </div>

        {/* Grouped Shortcut Directory (tabpanel synced with instant category tabs) */}
        <motion.div
          key={category}
          id="shortcuts-tabpanel"
          role="tabpanel"
          aria-labelledby={activeTabId}
          initial={{ opacity: 0.45, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14, ease: LAYOUT_SETTLE_EASE }}
        >
          {grouped.length === 0 ? (
            <div
              data-testid="shortcuts-empty-state"
              className="rounded-xl bg-[#030712]/45 border border-[rgba(186,230,253,0.10)] px-4 py-7 text-center space-y-3"
            >
              <Keyboard className="w-6 h-6 text-[#64748B] mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#E2E8F0]">
                  No shortcuts match &ldquo;{query.trim()}&rdquo;
                  {category !== 'All' ? ` in ${category}` : ''}
                </p>
                <p className="text-[11px] text-[#94A3B8]">
                  {fallbackCategories.length > 0
                    ? 'Matches exist in another category — jump right to them:'
                    : 'Try searching by action name (e.g. seek, subtitles, zoom), synonym, or key name.'}
                </p>
              </div>

              {fallbackCategories.length > 0 && (
                <div
                  data-testid="shortcuts-fallback-categories"
                  className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5"
                >
                  {fallbackCategories.map((fb) => (
                    <button
                      key={fb.category}
                      type="button"
                      data-testid={`shortcuts-jump-cat-${getCategorySlug(fb.category)}`}
                      onClick={() => setCategory(fb.category)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#38BDF8]/16 hover:bg-[#38BDF8]/25 border border-[#38BDF8]/35 text-xs font-medium text-[#BAE6FD] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <span>
                        Show {fb.count} {fb.count === 1 ? 'match' : 'matches'} in {fb.category}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ))}
                  {fallbackCategories.length > 1 && (
                    <button
                      type="button"
                      data-testid="shortcuts-jump-cat-all"
                      onClick={() => setCategory('All')}
                      className="min-h-[34px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] transition-colors whitespace-nowrap"
                    >
                      Show all ({categoryCounts.All})
                    </button>
                  )}
                </div>
              )}

              <div>
                <button
                  type="button"
                  data-testid="shortcuts-reset-filter-btn"
                  onClick={() => {
                    setQuery('');
                    setCategory('All');
                    searchInputRef.current?.focus();
                  }}
                  className="min-h-[34px] px-3.5 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#BAE6FD] transition-colors"
                >
                  Clear search &amp; filters
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4" data-testid="shortcuts-grouped-list">
              {grouped.map((group) => (
                <section
                  key={group.category}
                  aria-label={group.category}
                  data-testid={`shortcuts-group-${getCategorySlug(group.category)}`}
                  className="space-y-1.5"
                >
                  <div className="flex items-baseline justify-between px-1">
                    <h3 className="text-xs font-semibold text-[#BAE6FD] tracking-tight">
                      {group.category}
                    </h3>
                    <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                      {group.entries.length}
                    </span>
                  </div>

                  <div className="divide-y divide-[rgba(186,230,253,0.08)] rounded-xl border border-[rgba(186,230,253,0.12)] bg-[#030712]/45 overflow-hidden">
                    {group.entries.map((entry) => {
                      const labelSegments = hasActiveQuery
                        ? splitShortcutMatchSegments(entry.label, query)
                        : null;

                      return (
                        <div
                          key={entry.id}
                          data-testid={`shortcut-overlay-row-${entry.id}`}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-[#1E293B]/45 ${
                            entry.isGated ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-[#F8FAFC] truncate">
                              {labelSegments
                                ? labelSegments.map((seg, i) =>
                                    seg.matched ? (
                                      <mark
                                        key={`${entry.id}-seg-${i}`}
                                        data-testid="shortcuts-match-highlight"
                                        className="rounded bg-[#38BDF8]/28 text-[#F8FAFC] px-0.5"
                                      >
                                        {seg.text}
                                      </mark>
                                    ) : (
                                      <React.Fragment key={`${entry.id}-seg-${i}`}>
                                        {seg.text}
                                      </React.Fragment>
                                    )
                                  )
                                : entry.label}
                            </div>
                            {(entry.isCustomized || entry.isGated || entry.allowRepeat) && (
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#94A3B8]">
                                {entry.isCustomized && (
                                  <span className="text-[#38BDF8]">
                                    Custom (default {entry.defaultBindingLabel})
                                  </span>
                                )}
                                {entry.isCustomized && (entry.isGated || entry.allowRepeat) && (
                                  <span aria-hidden="true">·</span>
                                )}
                                {entry.isGated && <span>Requires School Mode</span>}
                                {entry.allowRepeat && !entry.isGated && <span>Hold to repeat</span>}
                              </div>
                            )}
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            data-testid={`shortcut-overlay-keys-${entry.id}`}
                          >
                            {entry.isUnbound ? (
                              <span className="text-[11px] italic text-[#64748B]">Unbound</span>
                            ) : (
                              entry.keycaps.map((cap, i) => {
                                const capMatched =
                                  hasActiveQuery && isShortcutKeycapMatched(cap, query);
                                return (
                                  <React.Fragment key={`${entry.id}-${cap}-${i}`}>
                                    {i > 0 && (
                                      <span
                                        className="text-[10px] text-[#64748B] font-mono"
                                        aria-hidden="true"
                                      >
                                        +
                                      </span>
                                    )}
                                    <kbd
                                      data-matched={capMatched ? 'true' : undefined}
                                      className={`min-w-[26px] px-2 py-1 rounded-md border border-b-2 text-center font-mono text-[11px] font-semibold leading-none transition-colors ${
                                        capMatched
                                          ? 'bg-[#38BDF8]/26 border-[#38BDF8] text-[#F8FAFC] ring-1 ring-[#38BDF8]/35'
                                          : entry.isCustomized
                                            ? 'bg-[#38BDF8]/16 border-[#38BDF8]/45 text-[#BAE6FD]'
                                            : 'bg-[#1E293B] border-[rgba(186,230,253,0.18)] text-[#E2E8F0]'
                                      }`}
                                    >
                                      {cap}
                                    </kbd>
                                  </React.Fragment>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </motion.div>

        {/* Pinned Footer: Toggle hint + direct jump to Customize in Settings */}
        <div className="sticky -bottom-3.5 z-10 bg-[#0F172A]/95 backdrop-blur-sm -mx-4 px-4 py-3 -mb-3.5 border-t border-[rgba(186,230,253,0.10)] flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#94A3B8]">
            {toggleShortcutLabel ? (
              <>
                Press <span className="font-mono text-[#BAE6FD]">{toggleShortcutLabel}</span> anytime to toggle
              </>
            ) : (
              'Toggle shortcut unbound — assign one in Settings'
            )}
          </span>
          <button
            type="button"
            data-testid="shortcuts-customize-btn"
            onClick={onOpenShortcutSettings}
            className="min-h-[34px] px-3 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            Customize bindings
          </button>
        </div>
      </div>
    </MotionConfig>
  );
};
