import { open } from '@tauri-apps/plugin-shell';
import {
  Check,
  ChevronDown,
  Clock,
  Download,
  Folder,
  LayoutGrid,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui';
import { attachHorizontalWheel } from '@/lib/horizontal-wheel';
import { cn } from '@/lib/utils';
import {
  bookmarkDelete,
  bookmarkDeleteMany,
  bookmarkList,
  bookmarkReorder,
  bookmarkUpsert,
} from '@/services/cmds';

import { BookmarkEditor } from './editor-dialog';
import { EngineDialog } from './engine-dialog';
import {
  loadEngineId,
  loadEngines,
  looksLikeUrl,
  saveEngineId,
  saveEngines,
  searchUrl,
  withScheme,
  type SearchEngine,
} from './engines';
import { FolderView } from './folder-view';
import {
  HISTORY_CHANGE_EVENT,
  loadHistory,
  rememberHistory,
  saveHistory,
} from './history';
import { ImportDialog } from './import-dialog';
import { StartAlmanacCard, StartClockCard } from './start-cards';
import { StartStatusBar } from './status-bar';
import { BookmarkGlyph, BookmarkTile, FolderCard, hostOf } from './tile';
import { BookmarkTranslator } from './translator';
import { StartWeatherCard, useWeather } from './weather-panel';
import { StartAiBar } from './ai-panel';

/** 收藏区的两种浏览方式；默认文件夹，用户可以切回平铺 */
type BookmarkView = 'folder' | 'flat';
const VIEW_KEY = 'nvmd-bookmark-layout';

const loadView = (): BookmarkView => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'flat' ? 'flat' : 'folder';
  } catch {
    return 'folder';
  }
};

export const Component: React.FC = () => {
  const { t } = useTranslation();

  const [items, setItems] = useState<Nvmd.Bookmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState<string[]>(loadHistory);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const searchRef = useRef<HTMLDivElement>(null);

  // 外部浏览器预览 / 其他窗口改了历史后即时刷新，不用重开页面
  useEffect(() => {
    const reload = () => setHistory(loadHistory());
    window.addEventListener(HISTORY_CHANGE_EVENT, reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener(HISTORY_CHANGE_EVENT, reload);
      window.removeEventListener('storage', reload);
    };
  }, []);

  // 点击搜索栏外部才收起历史；不再依赖 blur，避免聚焦态下再点输入框不重新展开
  useEffect(() => {
    if (!historyOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (searchRef.current?.contains(event.target as Node)) return;
      setHistoryOpen(false);
      setHistoryIndex(-1);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () =>
      document.removeEventListener('pointerdown', onPointerDown, true);
  }, [historyOpen]);

  const weatherState = useWeather();

  // 起始页：翻译常驻展开；本地 AI 默认只留一行状态（挂载后点「对话」展开面板）
  const [aiOpen, setAiOpen] = useState(false);

  const [engines, setEngines] = useState<SearchEngine[]>(loadEngines);
  const [engineId, setEngineId] = useState(() => {
    const list = loadEngines();
    const fallback =
      list.find((engine) => engine.id === 'baidu')?.id ?? list[0]?.id ?? '';
    return loadEngineId(fallback);
  });

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Nvmd.Bookmark | null>(null);
  const [engineOpen, setEngineOpen] = useState(false);
  const [engineEditing, setEngineEditing] = useState<SearchEngine | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<Nvmd.Bookmark | null>(
    null,
  );
  // 收藏夹弹窗：原来的书签网格整体挪进底部「收藏夹」弹窗里，页面主区让给本地 AI
  const [favOpen, setFavOpen] = useState(false);
  const [favFilter, setFavFilter] = useState('');

  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchConfirm, setBatchConfirm] = useState(false);

  // 文件夹 / 平铺两种浏览方式，默认文件夹，选过就记住
  const [view, setView] = useState<BookmarkView>(loadView);
  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      // 本地存储不可用时只影响下次启动的默认值
    }
  }, [view]);

  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [dockHover, setDockHover] = useState(false);
  const dragRef = useRef<{ id: string; fromDock: boolean } | null>(null);
  const dockDroppedRef = useRef(false);

  const activeEngine =
    engines.find((engine) => engine.id === engineId) ?? engines[0];

  useEffect(() => {
    let alive = true;
    bookmarkList()
      .then((next) => {
        if (alive) setItems(next);
      })
      .catch((error: unknown) => {
        if (alive) toast.error(String(error));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => saveEngines(engines), [engines]);
  useEffect(() => saveEngineId(engineId), [engineId]);

  const shown = useMemo(() => {
    const keyword = favFilter.trim().toLowerCase();
    if (!keyword) return items;
    return items.filter((item) =>
      `${item.title} ${item.url}`.toLowerCase().includes(keyword),
    );
  }, [items, favFilter]);

  const pinned = useMemo(() => items.filter((item) => item.pinned), [items]);

  /**
   * 导入时记下的文件夹路径直接变成一张卡片，点开才展开里面的书签。
   * 筛选时平铺结果——这时候用户要的是「哪条匹配」，不是再点一层目录。
   */
  const searching = Boolean(favFilter.trim());

  const folders = useMemo(() => {
    const map = new Map<string, Nvmd.Bookmark[]>();
    for (const item of shown) {
      const key = item.folder?.trim();
      if (!key) continue;
      const list = map.get(key);
      if (list) list.push(item);
      else map.set(key, [item]);
    }
    return [...map.entries()];
  }, [shown]);

  const loose = useMemo(
    () => shown.filter((item) => !item.folder?.trim()),
    [shown],
  );

  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const openItems = useMemo(
    () =>
      openFolder ? shown.filter((item) => item.folder === openFolder) : [],
    [shown, openFolder],
  );
  // 文件夹里的最后一条被删掉后别再显示空面板：直接按「还有没有内容」推导
  const activeFolder = openFolder && openItems.length ? openFolder : null;

  /**
   * 拖拽重排后磁贴会整块瞬移，看着像「没接住」。这里用 FLIP：
   * 上一次渲染的位置记在 ref 里，这次渲染完量新位置，先反向平移回去，
   * 再用 Web Animations 播回 0 —— 位移由合成层走，不触发重排。
   */
  const gridRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const gridRects = useRef(new Map<string, DOMRect>());
  const dockRects = useRef(new Map<string, DOMRect>());

  const playFlip = (
    host: HTMLElement | null,
    previous: Map<string, DOMRect>,
    selector: string,
    attr: string,
  ) => {
    if (!host) return new Map<string, DOMRect>();
    const current = new Map<string, DOMRect>();
    host.querySelectorAll<HTMLElement>(selector).forEach((node) => {
      const id = node.dataset[attr];
      if (!id) return;
      const rect = node.getBoundingClientRect();
      current.set(id, rect);
      const before = previous.get(id);
      if (!before) return;
      const dx = before.left - rect.left;
      const dy = before.top - rect.top;
      if (!dx && !dy) return;
      node.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: 260, easing: 'cubic-bezier(0.22,1,0.36,1)' },
      );
    });
    return current;
  };

  useLayoutEffect(() => {
    gridRects.current = playFlip(
      gridRef.current,
      gridRects.current,
      '[data-bookmark-id]',
      'bookmarkId',
    );
  }, [shown]);

  // 收藏夹弹窗关闭后清掉位置记录，下次打开不播放跨弹窗的 FLIP 位移
  useEffect(() => {
    if (!favOpen) gridRects.current.clear();
  }, [favOpen]);

  useLayoutEffect(() => {
    dockRects.current = playFlip(
      dockRef.current,
      dockRects.current,
      '[data-pin-id]',
      'pinId',
    );
  }, [pinned]);

  const launch = async (url: string) => {
    try {
      await open(url);
      return true;
    } catch {
      toast.error(t('Bookmark-Open-Failed'));
      return false;
    }
  };

  const rememberSearch = (keyword: string) => {
    setHistory((prev) => {
      const next = rememberHistory(prev, keyword);
      saveHistory(next);
      return next;
    });
  };

  const runSearch = async (keywordOverride?: string) => {
    const keyword = (keywordOverride ?? query).trim();
    if (!keyword) return;
    const ok = await launch(
      looksLikeUrl(keyword)
        ? withScheme(keyword)
        : searchUrl(activeEngine, keyword),
    );
    if (!ok) return;
    rememberSearch(keyword);
    // 搜索已经交给浏览器，输入框回到空白，方便接着搜下一个
    setQuery('');
    setHistoryOpen(false);
    setHistoryIndex(-1);
  };

  /* ---------- grid drag & drop ---------- */

  const startDrag = (event: React.DragEvent, id: string, fromDock = false) => {
    dragRef.current = { id, fromDock };
    dockDroppedRef.current = false;
    setDragId(id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', id);
  };

  const dropOnTile = async (targetId: string) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragId(null);
    setOverId(null);
    if (!drag || drag.id === targetId) return;
    const ids = items.map((item) => item.id);
    const from = ids.indexOf(drag.id);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, drag.id);
    try {
      setItems(await bookmarkReorder(ids));
    } catch (error) {
      toast.error(String(error));
    }
  };

  /* ---------- bottom dock ---------- */

  const dropOnDock = async (event: React.DragEvent) => {
    event.preventDefault();
    setDockHover(false);
    dockDroppedRef.current = true;
    const drag = dragRef.current;
    if (!drag || drag.fromDock) return;
    const item = items.find((entry) => entry.id === drag.id);
    if (!item || item.pinned) return;
    try {
      setItems(await bookmarkUpsert({ ...item, pinned: true }));
    } catch (error) {
      toast.error(String(error));
    }
  };

  const dropOnDockItem = async (targetId: string) => {
    const drag = dragRef.current;
    if (!drag || !drag.fromDock || drag.id === targetId) return;
    const order = pinned.map((item) => item.id);
    const from = order.indexOf(drag.id);
    const to = order.indexOf(targetId);
    if (from < 0 || to < 0) return;
    order.splice(from, 1);
    order.splice(to, 0, drag.id);
    // 只交换固定项之间的位置，其它书签保持原位
    let cursor = 0;
    const ids = items.map((item) => (item.pinned ? order[cursor++] : item.id));
    try {
      setItems(await bookmarkReorder(ids));
    } catch (error) {
      toast.error(String(error));
    }
  };

  const endDockDrag = async () => {
    const drag = dragRef.current;
    const dropped = dockDroppedRef.current;
    dragRef.current = null;
    dockDroppedRef.current = false;
    setDragId(null);
    // 拖出底部栏就是取消固定
    if (!drag || !drag.fromDock || dropped) return;
    const item = items.find((entry) => entry.id === drag.id);
    if (!item?.pinned) return;
    try {
      setItems(await bookmarkUpsert({ ...item, pinned: false }));
    } catch (error) {
      toast.error(String(error));
    }
  };

  const togglePin = async (item: Nvmd.Bookmark) => {
    try {
      setItems(await bookmarkUpsert({ ...item, pinned: !item.pinned }));
    } catch (error) {
      toast.error(String(error));
    }
  };

  const confirmRemove = async () => {
    if (!pendingRemove) return;
    try {
      setItems(await bookmarkDelete(pendingRemove.id));
      toast.success(t('Bookmark-Deleted'));
    } catch (error) {
      toast.error(String(error));
    } finally {
      setPendingRemove(null);
    }
  };

  /* ---------- batch select ---------- */

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const leaveSelectMode = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  const deleteSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    try {
      setItems(await bookmarkDeleteMany(ids));
      toast.success(t('Bookmark-Batch-Deleted', { count: ids.length }));
      leaveSelectMode();
    } catch (error) {
      toast.error(String(error));
    } finally {
      setBatchConfirm(false);
    }
  };

  /* ---------- engines ---------- */

  const saveEngine = (engine: SearchEngine) => {
    setEngines((prev) => {
      const exists = prev.some((entry) => entry.id === engine.id);
      return exists
        ? prev.map((entry) => (entry.id === engine.id ? engine : entry))
        : [...prev, engine];
    });
    setEngineId(engine.id);
  };

  const removeEngine = (id: string) => {
    setEngines((prev) => {
      const next = prev.filter((engine) => engine.id !== id);
      if (!next.length) return prev;
      if (engineId === id) setEngineId(next[0].id);
      return next;
    });
  };

  // 收藏夹弹窗里点开编辑 / 导入 / 删除确认 / 文件夹抽屉时，弹窗外点击不收起弹窗，
  // 等内层弹窗关掉后继续在收藏夹里操作
  const handleFavOpenChange = (next: boolean) => {
    if (next) {
      setFavOpen(true);
      return;
    }
    if (
      editorOpen ||
      importOpen ||
      engineOpen ||
      pendingRemove ||
      batchConfirm ||
      activeFolder
    ) {
      return;
    }
    setFavOpen(false);
    setFavFilter('');
  };

  // 文件夹卡片里点开的那一层也用同一套磁贴，行为完全一致
  const renderTile = (item: Nvmd.Bookmark) => (
    <BookmarkTile
      key={item.id}
      item={item}
      dragging={dragId === item.id}
      hovered={overId === item.id}
      selectMode={selectMode}
      selected={selected.has(item.id)}
      onOpen={() => void launch(item.url)}
      onEdit={() => {
        setEditing(item);
        setEditorOpen(true);
      }}
      onDelete={() => setPendingRemove(item)}
      onTogglePin={() => void togglePin(item)}
      onToggleSelect={() => toggleSelect(item.id)}
      onDragStart={(event) => startDrag(event, item.id)}
      onDragEnd={() => {
        dragRef.current = null;
        setDragId(null);
        setOverId(null);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (dragId !== item.id) setOverId(item.id);
      }}
      onDrop={(event) => {
        event.preventDefault();
        void dropOnTile(item.id);
      }}
    />
  );

  const addTile = (
    <button
      type='button'
      onClick={() => {
        setEditing(null);
        setEditorOpen(true);
      }}
      className='group flex min-w-0 cursor-pointer flex-col items-center gap-2'
      title={t('Bookmark-Add')}
    >
      <span className='grid size-[72px] place-items-center rounded-2xl border border-dashed border-border/70 bg-card/40 text-muted-foreground transition-colors group-hover:border-border group-hover:bg-card group-hover:text-foreground'>
        <Plus className='size-5' aria-hidden='true' />
      </span>
      <span className='w-full truncate text-center text-[11px] leading-4 text-muted-foreground'>
        {t('Bookmark-Add')}
      </span>
    </button>
  );

  return (
    <div className='nvmd-bookmarks-page flex h-full min-h-0 flex-col'>
      <div className='nvmd-desk-scroll'>
        <div className='nvmd-bench'>
          <div className='nvmd-bench-hero'>
            <section className='nvmd-hero-l'>
              {/* 左：大钟直接落在台面上（点开日历）+ 天气 */}
              <StartClockCard weather={weatherState} />
              <StartWeatherCard state={weatherState} />
            </section>
            <section className='nvmd-hero-r'>
              {/* 右：搜索命令条 + 翻译 + 黄历 */}
              <header className='nvmd-bookmarks-header nvmd-cmd shrink-0'>
                <form
                  className='flex w-full items-center'
                  onSubmit={(event) => {
                    event.preventDefault();
                    void runSearch(
                      historyOpen && historyIndex >= 0
                        ? history[historyIndex]
                        : undefined,
                    );
                  }}
                >
                  <div
                    ref={searchRef}
                    className='nvmd-bookmark-search relative w-full'
                  >
                    {/* 引擎切换浮在输入框左侧内部，点一下下拉切换 */}
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <button
                            type='button'
                            title={t('Bookmark-Engine-Title')}
                            className='nvmd-bookmark-engine'
                            onMouseDown={() => {
                              setHistoryOpen(false);
                              setHistoryIndex(-1);
                            }}
                          >
                            <span className='nvmd-bookmark-engine-name'>
                              {activeEngine?.name}
                            </span>
                            <ChevronDown
                              className='size-3 text-muted-foreground'
                              aria-hidden='true'
                            />
                          </button>
                        }
                      />
                      <DropdownMenuContent align='start' className='w-44'>
                        {engines.map((engine) => (
                          <DropdownMenuItem
                            key={engine.id}
                            onClick={() => setEngineId(engine.id)}
                          >
                            <span
                              className='grid size-4 shrink-0 place-items-center overflow-hidden rounded-full text-[8px] font-bold text-white'
                              style={{ backgroundColor: engine.color }}
                            >
                              {(engine.name || '?').slice(0, 1).toUpperCase()}
                            </span>
                            <span className='flex-1 truncate'>
                              {engine.name}
                            </span>
                            {engine.id === activeEngine?.id && (
                              <Check className='size-3.5' aria-hidden='true' />
                            )}
                          </DropdownMenuItem>
                        ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => {
                            setEngineEditing(activeEngine);
                            setEngineOpen(true);
                          }}
                        >
                          <Pencil className='size-3.5' aria-hidden='true' />
                          {t('Bookmark-Edit')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => {
                            setEngineEditing(null);
                            setEngineOpen(true);
                          }}
                        >
                          <Plus className='size-3.5' aria-hidden='true' />
                          {t('Bookmark-Engine-Add')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    <Input
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setHistoryIndex(-1);
                      }}
                      onPointerDown={() => setHistoryOpen(true)}
                      onFocus={() => setHistoryOpen(true)}
                      onClick={() => setHistoryOpen(true)}
                      onKeyDown={(event) => {
                        if (!historyOpen || !history.length) return;
                        if (event.key === 'ArrowDown') {
                          event.preventDefault();
                          setHistoryIndex((prev) =>
                            Math.min(prev + 1, history.length - 1),
                          );
                        } else if (event.key === 'ArrowUp') {
                          event.preventDefault();
                          setHistoryIndex((prev) => Math.max(prev - 1, -1));
                        } else if (event.key === 'Escape') {
                          setHistoryOpen(false);
                          setHistoryIndex(-1);
                        }
                      }}
                      placeholder={t('Bookmark-Search-Placeholder')}
                      aria-label={t('Bookmark-Search-Placeholder')}
                      className='nvmd-bookmark-search-input'
                    />
                    <div className='nvmd-start-tools'>
                      {query ? (
                        <button
                          type='button'
                          aria-label={t('Cancel')}
                          title={t('Cancel')}
                          onClick={() => setQuery('')}
                          className='nvmd-start-tool'
                        >
                          <X className='size-4' aria-hidden='true' />
                        </button>
                      ) : null}
                      <button
                        type='submit'
                        aria-label={t('Bookmark-Search-Placeholder')}
                        title={t('Bookmark-Search-Placeholder')}
                        className='nvmd-start-go'
                      >
                        <Search className='size-4' aria-hidden='true' />
                      </button>
                    </div>

                    {historyOpen && history.length > 0 && (
                      <div
                        role='listbox'
                        aria-label={t('Bookmark-History')}
                        className='nvmd-bookmark-history'
                        onMouseDown={(event) => event.preventDefault()}
                      >
                        <div className='nvmd-bookmark-history-list scrollbar-hidden'>
                          {history.map((item, index) => (
                            <button
                              key={item}
                              type='button'
                              role='option'
                              aria-selected={historyIndex === index}
                              onClick={() => void runSearch(item)}
                              className={cn(
                                'nvmd-bookmark-history-item',
                                historyIndex === index && 'is-active',
                              )}
                            >
                              <Clock
                                className='size-3.5 shrink-0'
                                aria-hidden='true'
                              />
                              <span className='truncate'>{item}</span>
                            </button>
                          ))}
                        </div>
                        <div className='nvmd-bookmark-history-foot'>
                          <button
                            type='button'
                            className='nvmd-bookmark-history-clear'
                            onClick={() => {
                              setHistoryOpen(false);
                              setHistoryIndex(-1);
                            }}
                          >
                            {t('Bookmark-History-Clear')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </form>
              </header>

              <div className='nvmd-tr'>
                <div className='nvmd-seclab'>
                  <span>{t('Translation')}</span>
                  <i className='rule' />
                </div>
                <BookmarkTranslator />
                <StartAlmanacCard />
              </div>
            </section>
          </div>

          {/* 02 系统仪表带 */}
          <StartStatusBar />

          {/* 03 本地 AI：默认只留一行状态，挂载后点「对话」展开面板 */}
          <StartAiBar
            expanded={aiOpen}
            onToggle={() => setAiOpen((open) => !open)}
          />
        </div>
      </div>

      {/* fixed dock: drag a tile here to pin, drag a pinned tile out to unpin */}
      <footer
        onDragOver={(event) => {
          event.preventDefault();
          setDockHover(true);
        }}
        onDragLeave={(event) => {
          if (
            !event.currentTarget.contains(event.relatedTarget as Node | null)
          ) {
            setDockHover(false);
          }
        }}
        onDrop={(event) => void dropOnDock(event)}
        className={cn(
          'nvmd-bookmarks-dock shrink-0 transition-colors',
          'motion-reduce:transition-none',
          dockHover && 'is-over',
        )}
      >
        <div className='nvmd-dock-row flex h-full items-center'>
          <div className='flex shrink-0 items-center gap-1'>
            {/* 收藏夹入口：浮层里管理全部书签（日期与天气已挪到起始页卡片） */}
            <Popover open={favOpen} onOpenChange={handleFavOpenChange}>
              <PopoverTrigger
                className='nvmd-fav-trigger'
                title={t('Bookmark-Favorites')}
                aria-label={t('Bookmark-Favorites')}
              >
                <Star className='nvmd-fav-trigger-icon' aria-hidden='true' />
                <span className='nvmd-fav-trigger-text'>
                  <strong>{t('Bookmark-Favorites')}</strong>
                  <small>
                    {t('Bookmark-Favorites-Count', { count: items.length })}
                  </small>
                </span>
              </PopoverTrigger>
              <PopoverContent
                side='top'
                align='start'
                sideOffset={12}
                collisionPadding={12}
                className='nvmd-fav-popover w-[760px] max-w-[calc(100vw_-_24px)] gap-0 rounded-2xl p-4'
              >
                <div className='flex min-h-0 flex-col'>
                  {loading ? (
                    <div className='flex h-32 items-center justify-center gap-2 text-xs text-muted-foreground'>
                      <LoaderCircle
                        className='size-3.5 animate-spin motion-reduce:animate-none'
                        aria-hidden='true'
                      />
                      {t('Bookmark-Loading')}
                    </div>
                  ) : !items.length ? (
                    <div className='mx-auto my-2 flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 bg-card/40 px-6 py-7 text-center'>
                      <span className='grid size-10 place-items-center rounded-2xl bg-muted/70 text-muted-foreground'>
                        <Star className='size-4' aria-hidden='true' />
                      </span>
                      <div className='space-y-1'>
                        <p className='text-sm font-medium text-foreground'>
                          {t('Bookmark-Empty')}
                        </p>
                        <p className='text-xs leading-5 text-muted-foreground'>
                          {t('Bookmark-Empty-Hint')}
                        </p>
                      </div>
                      <div className='flex items-center gap-2'>
                        <Button
                          size='sm'
                          className='h-8 px-3 text-xs'
                          onClick={() => {
                            setEditing(null);
                            setEditorOpen(true);
                          }}
                        >
                          <Plus className='size-3.5' aria-hidden='true' />
                          {t('Bookmark-Add')}
                        </Button>
                        <Button
                          variant='outline'
                          size='sm'
                          className='h-8 px-3 text-xs'
                          onClick={() => setImportOpen(true)}
                        >
                          <Download className='size-3.5' aria-hidden='true' />
                          {t('Bookmark-Import')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className='nvmd-bookmarks-toolbar'>
                        <div className='flex min-w-0 flex-1 items-center gap-1.5'>
                          <span className='shrink-0 text-xs font-semibold text-foreground'>
                            {t('Bookmark-All')}
                          </span>
                          <span className='shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] leading-4 text-muted-foreground'>
                            {items.length}
                          </span>
                          <div className='relative ml-1 min-w-0 max-w-44 flex-1'>
                            <span className='pointer-events-none absolute inset-y-0 left-2 flex items-center text-muted-foreground'>
                              <Search className='size-3' aria-hidden='true' />
                            </span>
                            <Input
                              value={favFilter}
                              onChange={(event) =>
                                setFavFilter(event.target.value)
                              }
                              placeholder={t('Bookmark-Filter-Placeholder')}
                              aria-label={t('Bookmark-Filter-Placeholder')}
                              className='h-7 pl-6 text-[11px]'
                            />
                          </div>
                        </div>
                        <div className='flex shrink-0 items-center gap-0.5'>
                          {/* 文件夹 / 平铺切换 */}
                          <div className='mr-0.5 flex items-center gap-0.5 rounded-md bg-muted/50 p-0.5'>
                            {(
                              [
                                ['folder', Folder, 'Bookmark-View-Folder'],
                                ['flat', LayoutGrid, 'Bookmark-View-Flat'],
                              ] as const
                            ).map(([mode, Icon, label]) => (
                              <button
                                key={mode}
                                type='button'
                                title={t(label)}
                                aria-label={t(label)}
                                aria-pressed={view === mode}
                                onClick={() => setView(mode)}
                                className={cn(
                                  'grid size-5 cursor-pointer place-items-center rounded transition-colors',
                                  view === mode
                                    ? 'bg-background text-foreground shadow-xs'
                                    : 'text-muted-foreground hover:text-foreground',
                                )}
                              >
                                <Icon className='size-3' aria-hidden='true' />
                              </button>
                            ))}
                          </div>
                          {/* 导入浏览器收藏：紧挨批量删除左边；选择模式下不出现 */}
                          {!selectMode && (
                            <Button
                              variant='ghost'
                              size='xs'
                              title={t('Bookmark-Import')}
                              aria-label={t('Bookmark-Import')}
                              onClick={() => setImportOpen(true)}
                            >
                              <Download
                                className='size-3.5'
                                aria-hidden='true'
                              />
                              {t('Bookmark-Import')}
                            </Button>
                          )}
                          {selectMode ? (
                            <>
                              <Button
                                variant='ghost'
                                size='xs'
                                onClick={() =>
                                  setSelected(
                                    new Set(shown.map((item) => item.id)),
                                  )
                                }
                              >
                                <Check
                                  className='size-3.5'
                                  aria-hidden='true'
                                />
                                {t('Bookmark-Select-All')}
                              </Button>
                              <Button
                                variant='destructive'
                                size='xs'
                                disabled={!selected.size}
                                onClick={() => setBatchConfirm(true)}
                              >
                                <Trash2
                                  className='size-3.5'
                                  aria-hidden='true'
                                />
                                {t('Bookmark-Delete')}
                                {selected.size ? ` (${selected.size})` : ''}
                              </Button>
                              <Button
                                variant='ghost'
                                size='xs'
                                onClick={leaveSelectMode}
                              >
                                {t('Cancel')}
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant='ghost'
                              size='xs'
                              onClick={() => {
                                setSelected(new Set());
                                setSelectMode(true);
                              }}
                            >
                              <Trash2 className='size-3.5' aria-hidden='true' />
                              {t('Bookmark-Batch-Delete')}
                            </Button>
                          )}
                        </div>
                      </div>

                      <div
                        ref={gridRef}
                        className='nvmd-bookmarks-grid nvmd-fav-grid scrollbar-hidden -mx-1 overflow-y-auto overscroll-contain px-1'
                      >
                        {shown.length ? (
                          <div className='grid grid-cols-[repeat(auto-fill,4.5rem)] gap-x-2.5 gap-y-4 pt-2'>
                            {searching || view === 'flat' ? (
                              <>
                                {shown.map(renderTile)}
                                {!searching && !selectMode && addTile}
                              </>
                            ) : (
                              <>
                                {folders.map(([folder, list]) => (
                                  <FolderCard
                                    key={folder}
                                    folder={folder}
                                    items={list}
                                    onOpen={() => {
                                      setFavOpen(false);
                                      setFavFilter('');
                                      setOpenFolder(folder);
                                    }}
                                  />
                                ))}
                                {loose.map(renderTile)}
                                {!selectMode && addTile}
                              </>
                            )}
                          </div>
                        ) : (
                          <div className='flex flex-col items-center gap-2 py-10 text-center'>
                            <Search
                              className='size-5 text-muted-foreground/60'
                              aria-hidden='true'
                            />
                            <span className='text-xs text-muted-foreground'>
                              {t('Bookmark-No-Match')}
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>
          <div
            ref={(element) => {
              dockRef.current = element;
              return attachHorizontalWheel(element);
            }}
            className='nvmd-bookmarks-dock-inner nvmd-marks scrollbar-hidden flex h-full min-w-0 flex-1 items-center overflow-x-auto'
          >
            <div className='m-auto flex items-center gap-1'>
              {pinned.length ? (
                pinned.map((item) => (
                  <button
                    key={item.id}
                    type='button'
                    draggable
                    data-pin-id={item.id}
                    title={item.title || item.url}
                    onClick={() => void launch(item.url)}
                    onDragStart={(event) => startDrag(event, item.id, true)}
                    onDragEnd={() => void endDockDrag()}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      dockDroppedRef.current = true;
                      void dropOnDockItem(item.id);
                    }}
                    className={cn(
                      'nvmd-mark',
                      dragId === item.id && 'opacity-40',
                    )}
                  >
                    <span className='nvmd-mark-glyph grid size-4 shrink-0 place-items-center overflow-hidden rounded'>
                      <BookmarkGlyph item={item} />
                    </span>
                    <span className='nvmd-mark-name'>
                      {item.title || hostOf(item.url)}
                    </span>
                  </button>
                ))
              ) : (
                <span className='px-1 text-[11px] text-muted-foreground'>
                  {t('Bookmark-Dock-Empty')}
                </span>
              )}
            </div>
          </div>
        </div>
      </footer>

      {/* 点开文件夹后的放大视图：内容复用磁贴，编辑/删除/固定与网格里完全一致 */}
      {activeFolder && (
        <FolderView
          key={activeFolder}
          folder={activeFolder}
          count={openItems.length}
          onClose={() => setOpenFolder(null)}
        >
          {openItems.map((item) => (
            <BookmarkTile
              key={item.id}
              item={item}
              dragging={false}
              hovered={false}
              selectMode={selectMode}
              selected={selected.has(item.id)}
              onOpen={() => void launch(item.url)}
              onEdit={() => {
                setEditing(item);
                setEditorOpen(true);
              }}
              onDelete={() => setPendingRemove(item)}
              onTogglePin={() => void togglePin(item)}
              onToggleSelect={() => toggleSelect(item.id)}
              onDragStart={() => {}}
              onDragEnd={() => {}}
              onDragOver={() => {}}
              onDrop={() => {}}
              dragEnabled={false}
            />
          ))}
        </FolderView>
      )}

      {editorOpen && (
        <BookmarkEditor
          item={editing}
          onClose={() => setEditorOpen(false)}
          onSaved={setItems}
        />
      )}
      {engineOpen && (
        <EngineDialog
          engine={engineEditing}
          onClose={() => setEngineOpen(false)}
          onSave={saveEngine}
          onDelete={removeEngine}
        />
      )}
      {importOpen && (
        <ImportDialog
          onClose={() => setImportOpen(false)}
          onImported={setItems}
        />
      )}

      <AlertDialog
        open={Boolean(pendingRemove)}
        onOpenChange={(openState) => {
          if (!openState) setPendingRemove(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{t('Bookmark-Delete-Title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('Bookmark-Delete-Desc', { name: pendingRemove?.title ?? '' })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <Button variant='destructive' onClick={() => void confirmRemove()}>
              {t('Bookmark-Delete')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={batchConfirm}
        onOpenChange={(openState) => {
          if (!openState) setBatchConfirm(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>
            {t('Bookmark-Batch-Delete-Title')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('Bookmark-Batch-Delete-Desc', { count: selected.size })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <Button variant='destructive' onClick={() => void deleteSelected()}>
              {t('Bookmark-Delete')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
