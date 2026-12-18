/**
 * Web IDE 功能手册弹窗：左侧目录 + 右侧分组说明，支持关键字实时搜索。
 * 入口在右上角书本按钮与命令面板「打开功能手册」。
 */
import {
  BookOpen,
  Code2,
  Columns2,
  GitBranch,
  Keyboard,
  Paintbrush,
  Play,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  countIdeManualItems,
  filterIdeManualSections,
  getIdeManualSections,
  type IdeManualSectionId,
} from '@/lib/ide-manual';
import { cn } from '@/lib/utils';

const SECTION_ICONS: Record<IdeManualSectionId, LucideIcon> = {
  start: BookOpen,
  editing: Code2,
  navigation: Search,
  layout: Columns2,
  git: GitBranch,
  run: Play,
  appearance: Paintbrush,
  shortcuts: Keyboard,
};

function countSectionItems(
  section: ReturnType<typeof getIdeManualSections>[number],
): number {
  return section.groups.reduce((sum, group) => sum + group.items.length, 0);
}

export function IdeManualDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const sections = useMemo(
    () => getIdeManualSections(i18n.language),
    [i18n.language],
  );
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<IdeManualSectionId>(
    sections[0]?.id ?? 'start',
  );
  const searchInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const trimmedQuery = query.trim();
  const filtered = useMemo(
    () => filterIdeManualSections(sections, query),
    [sections, query],
  );
  const matchedCount = useMemo(() => countIdeManualItems(filtered), [filtered]);
  const visibleSections = useMemo(
    () =>
      trimmedQuery
        ? filtered
        : sections.filter((section) => section.id === activeId),
    [activeId, filtered, sections, trimmedQuery],
  );

  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [activeId, trimmedQuery]);

  return (
    <div
      className='nvmd-ide-modal nvmd-ide-modal--manual'
      role='presentation'
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className='nvmd-ide-dialog nvmd-ide-dialog--manual'
        role='dialog'
        aria-modal='true'
        aria-label={t('WebIde-Manual-Title')}
      >
        <header className='nvmd-ide-manual-head'>
          <div className='nvmd-ide-manual-heading'>
            <span className='nvmd-ide-manual-badge' aria-hidden='true'>
              <BookOpen />
            </span>
            <div>
              <p className='nvmd-ide-dialog-title'>
                {t('WebIde-Manual-Title')}
              </p>
              <p className='nvmd-ide-dialog-hint'>
                {t('WebIde-Manual-Subtitle')}
              </p>
            </div>
          </div>
          <button
            type='button'
            className='nvmd-ide-icon-btn'
            title={t('WebIde-Close')}
            aria-label={t('WebIde-Close')}
            onClick={onClose}
          >
            <X aria-hidden='true' />
          </button>
        </header>

        <div className='nvmd-ide-manual-search'>
          <Search aria-hidden='true' />
          <input
            ref={searchInputRef}
            className='nvmd-ide-manual-search-input'
            value={query}
            placeholder={t('WebIde-Manual-Search')}
            aria-label={t('WebIde-Manual-Search')}
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button
              type='button'
              className='nvmd-ide-manual-clear'
              title={t('WebIde-Close')}
              aria-label={t('WebIde-Close')}
              onClick={() => {
                setQuery('');
                searchInputRef.current?.focus();
              }}
            >
              <X aria-hidden='true' />
            </button>
          )}
        </div>

        <div className='nvmd-ide-manual-body'>
          <nav
            className='nvmd-ide-manual-nav'
            aria-label={t('WebIde-Manual-Nav')}
          >
            {sections.map((section) => {
              const Icon = SECTION_ICONS[section.id];
              const matched = filtered.find((item) => item.id === section.id);
              const count = trimmedQuery
                ? (matched?.groups.reduce(
                    (sum, group) => sum + group.items.length,
                    0,
                  ) ?? 0)
                : countSectionItems(section);
              return (
                <button
                  key={section.id}
                  type='button'
                  className={cn(
                    'nvmd-ide-manual-nav-item',
                    !trimmedQuery && activeId === section.id && 'is-active',
                    trimmedQuery && !matched && 'is-dim',
                  )}
                  onClick={() => {
                    setQuery('');
                    setActiveId(section.id);
                  }}
                >
                  <Icon aria-hidden='true' />
                  <span className='nvmd-ide-manual-nav-label'>
                    {section.title}
                  </span>
                  {count > 0 && (
                    <span className='nvmd-ide-manual-nav-count'>{count}</span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className='nvmd-ide-manual-content' ref={contentRef}>
            {visibleSections.length === 0 ? (
              <p className='nvmd-ide-manual-empty'>
                {t('WebIde-Manual-Empty')}
              </p>
            ) : (
              visibleSections.map((section) => {
                const Icon = SECTION_ICONS[section.id];
                return (
                  <section
                    key={section.id}
                    className='nvmd-ide-manual-section'
                    aria-labelledby={`nvmd-ide-manual-section-${section.id}`}
                  >
                    <div className='nvmd-ide-manual-section-head'>
                      <span className='nvmd-ide-manual-section-icon'>
                        <Icon aria-hidden='true' />
                      </span>
                      <div>
                        <h3 id={`nvmd-ide-manual-section-${section.id}`}>
                          {section.title}
                        </h3>
                        <p>{section.summary}</p>
                      </div>
                    </div>
                    {section.groups.map((group) => (
                      <div
                        key={`${section.id}:${group.title}`}
                        className='nvmd-ide-manual-group'
                      >
                        <h4>{group.title}</h4>
                        <ul className='nvmd-ide-manual-list'>
                          {group.items.map((item) => (
                            <li
                              key={`${section.id}:${group.title}:${item.title}`}
                              className='nvmd-ide-manual-item'
                            >
                              <div className='nvmd-ide-manual-item-head'>
                                <strong>{item.title}</strong>
                                {item.keys && (
                                  <kbd className='nvmd-ide-manual-keys'>
                                    {item.keys}
                                  </kbd>
                                )}
                              </div>
                              {item.desc && (
                                <p className='nvmd-ide-manual-desc'>
                                  {item.desc}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </section>
                );
              })
            )}
            <footer className='nvmd-ide-manual-foot'>
              <kbd>Esc</kbd>
              <span>{t('WebIde-Manual-Foot')}</span>
              {trimmedQuery && matchedCount > 0 && (
                <span className='nvmd-ide-manual-result'>{matchedCount}</span>
              )}
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
