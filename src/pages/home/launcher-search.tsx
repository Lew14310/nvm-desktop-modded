import type { LucideIcon } from 'lucide-react';
import { Search } from 'lucide-react';
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react';
import { useTranslation } from 'react-i18next';

import { formatCombo } from '@/lib/launcher-hotkey';
import { cn } from '@/lib/utils';
import { launcherSearch } from '@/services/cmds';
import { AppTile } from './app-tile';

/** 与旧启动器一致的防抖：后端每次搜索都要过索引并按路径抽图标 */
const SEARCH_DEBOUNCE = 320;

function sameHits(a: Nvmd.LauncherHit[], b: Nvmd.LauncherHit[]) {
  return a.length === b.length && a.every((hit, i) => hit.path === b[i].path);
}

export type PalettePage = {
  key: string;
  label: string;
  path: string;
  icon: LucideIcon;
};

type SearchRow =
  | { id: string; kind: 'hit'; hit: Nvmd.LauncherHit }
  | { id: string; kind: 'page'; page: PalettePage };

type SearchGroup = {
  id: string;
  label: string;
  rows: SearchRow[];
};

export type LauncherSearchHandle = {
  focus: (selectAll?: boolean) => void;
  focusWithSeed: (value: string) => void;
};

type LauncherSearchProps = {
  ref?: Ref<LauncherSearchHandle>;
  favorites: Nvmd.LauncherHit[];
  pages: PalettePage[];
  shortcutText: string;
  onOpenHit: (hit: Nvmd.LauncherHit) => void;
  onOpenPage: (path: string) => void;
};

/**
 * 常驻启动栏里的搜索输入：
 * 默认聚焦、输入即在搜索框正下方展开结果下拉（不弹遮罩/弹窗），
 * 合并常用软件本地匹配 + 真实 launcherSearch + 页面导航，支持键盘选择。
 */
export function LauncherSearch({
  ref,
  favorites,
  pages,
  shortcutText,
  onOpenHit,
  onOpenPage,
}: LauncherSearchProps) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const seqRef = useRef(0);
  const composingRef = useRef(false);

  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Nvmd.LauncherHit[]>([]);
  const [active, setActive] = useState(0);
  const [tick, setTick] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  // 首次进入自动聚焦；若有引导弹窗抢走焦点则不硬抢
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      const activeEl = document.activeElement;
      if (
        activeEl &&
        activeEl !== document.body &&
        activeEl !== input &&
        activeEl !== document.documentElement
      ) {
        return;
      }
      input.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      focus(selectAll = false) {
        const input = inputRef.current;
        if (!input) return;
        input.focus();
        if (selectAll) input.select();
      },
      focusWithSeed(value: string) {
        setQuery(value);
        setHits([]);
        setActive(0);
        setDismissed(false);
        const input = inputRef.current;
        if (!input) return;
        input.focus();
        try {
          input.setSelectionRange(value.length, value.length);
        } catch {
          // 某些环境不支持 setSelectionRange，忽略
        }
      },
    }),
    [],
  );

  // 搜索真实后端（防抖 + 乱序保护 + 输入法组合保护）
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    if (composingRef.current) return;
    const seq = ++seqRef.current;
    const timer = window.setTimeout(() => {
      launcherSearch(q)
        .then((result) => {
          if (seq !== seqRef.current) return;
          setHits((prev) => (sameHits(prev, result) ? prev : result));
          setActive(0);
        })
        .catch(() => {
          if (seq === seqRef.current) setHits([]);
        });
    }, SEARCH_DEBOUNCE);
    return () => window.clearTimeout(timer);
  }, [query, tick]);

  // 点击下拉外部收起（不打断输入框现有文字）
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setDismissed(true);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () =>
      document.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  const normalizedQuery = query.trim().toLowerCase();
  const showDrop = !dismissed && normalizedQuery.length > 0;

  const groups = useMemo<SearchGroup[]>(() => {
    const list: SearchGroup[] = [];
    if (!normalizedQuery) return list;

    // 常用软件本地即时匹配（不等后端防抖）：再与后端结果按路径去重合并
    const localApps = favorites.filter(
      (hit) =>
        hit.name.toLowerCase().includes(normalizedQuery) ||
        hit.path.toLowerCase().includes(normalizedQuery),
    );
    const localPaths = new Set(localApps.map((hit) => hit.path));
    const appHits = [
      ...localApps,
      ...hits.filter((hit) => hit.kind === 'app' && !localPaths.has(hit.path)),
    ];
    const docHits = hits.filter((hit) => hit.kind !== 'app');
    if (appHits.length) {
      list.push({
        id: 'apps',
        label: t('Launcher-Apps'),
        rows: appHits.map((hit) => ({
          id: `hit:${hit.path}`,
          kind: 'hit',
          hit,
        })),
      });
    }
    if (docHits.length) {
      list.push({
        id: 'docs',
        label: t('Launcher-Docs'),
        rows: docHits.map((hit) => ({
          id: `hit:${hit.path}`,
          kind: 'hit',
          hit,
        })),
      });
    }

    const matchedPages = pages.filter(
      (page) =>
        page.label.toLowerCase().includes(normalizedQuery) ||
        page.path.toLowerCase().includes(normalizedQuery) ||
        page.key.toLowerCase().includes(normalizedQuery),
    );
    if (matchedPages.length) {
      list.push({
        id: 'pages',
        label: t('Palette-Pages'),
        rows: matchedPages.map((page) => ({
          id: `page:${page.path}`,
          kind: 'page',
          page,
        })),
      });
    }

    return list;
  }, [normalizedQuery, favorites, hits, pages, t]);

  const flatRows = useMemo(
    () => groups.flatMap((group) => group.rows),
    [groups],
  );

  // 列表变短时把选中项夹回范围内（渲染期派生，不再另起一次 effect 同步）
  const activeIndex =
    flatRows.length === 0 ? 0 : Math.min(active, flatRows.length - 1);

  // 选中项滚动到可见区域
  useEffect(() => {
    if (!showDrop) return;
    const node = listRef.current?.querySelector<HTMLElement>(
      `[data-idx="${activeIndex}"]`,
    );
    node?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, showDrop]);

  const resetSearch = () => {
    seqRef.current += 1;
    setQuery('');
    setHits([]);
    setActive(0);
    setDismissed(true);
  };

  const select = (row?: SearchRow) => {
    if (!row) return;
    resetSearch();
    if (row.kind === 'hit') onOpenHit(row.hit);
    else onOpenPage(row.page.path);
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!showDrop) {
        setDismissed(false);
        return;
      }
      setActive(flatRows.length ? (activeIndex + 1) % flatRows.length : 0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!showDrop) {
        setDismissed(false);
        return;
      }
      setActive(
        flatRows.length
          ? (activeIndex - 1 + flatRows.length) % flatRows.length
          : 0,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (showDrop) select(flatRows[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (query || showDrop) resetSearch();
      else inputRef.current?.blur();
    }
  };

  const renderRow = (row: SearchRow) => {
    const index = flatRows.indexOf(row);
    const selected = index === activeIndex;
    if (row.kind === 'hit') {
      const { hit } = row;
      return (
        <button
          key={row.id}
          type='button'
          role='option'
          aria-selected={selected}
          data-idx={index}
          className={cn('nvmd-p-row', selected && 'on')}
          onMouseEnter={() => setActive(index)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => select(row)}
        >
          <AppTile hit={hit} className='nvmd-p-tile' />
          <span className='nvmd-p-text'>
            <strong>{hit.name}</strong>
            <span>{hit.path}</span>
          </span>
          {hit.shortcut && <kbd>{formatCombo(hit.shortcut)}</kbd>}
        </button>
      );
    }

    const Icon = row.page.icon;
    return (
      <button
        key={row.id}
        type='button'
        role='option'
        aria-selected={selected}
        data-idx={index}
        className={cn('nvmd-p-row', selected && 'on')}
        onMouseEnter={() => setActive(index)}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => select(row)}
      >
        <span className='nvmd-p-tile plain'>
          <Icon size={14} strokeWidth={1.7} aria-hidden='true' />
        </span>
        <span className='nvmd-p-text'>
          <strong>{row.page.label}</strong>
          <span>{row.page.path}</span>
        </span>
      </button>
    );
  };

  return (
    <div ref={rootRef} className='nvmd-search-box'>
      <Search aria-hidden='true' />
      <input
        ref={inputRef}
        type='text'
        autoFocus
        className='nvmd-search-input'
        value={query}
        placeholder={t('Launcher-Placeholder')}
        aria-label={t('Launcher-Placeholder')}
        aria-expanded={showDrop}
        role='combobox'
        aria-autocomplete='list'
        onChange={(event) => {
          const value = event.target.value;
          setQuery(value);
          setDismissed(false);
          if (!value.trim()) {
            seqRef.current += 1;
            setHits([]);
            setActive(0);
          }
        }}
        onFocus={() => setDismissed(false)}
        onKeyDown={onInputKeyDown}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          setQuery(event.currentTarget.value);
          setDismissed(false);
          setTick((n) => n + 1);
        }}
      />
      <kbd className='nvmd-search-kbd'>{shortcutText}</kbd>

      {showDrop && (
        <div className='nvmd-search-drop'>
          <div
            ref={listRef}
            className='nvmd-p-body'
            role='listbox'
            aria-label={t('Palette-Placeholder')}
          >
            {groups.map((group) => (
              <div key={group.id} className='nvmd-p-group'>
                <div className='nvmd-p-label'>{group.label}</div>
                {group.rows.map(renderRow)}
              </div>
            ))}
            {flatRows.length === 0 && (
              <div className='nvmd-p-empty'>{t('Palette-No-Result')}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
