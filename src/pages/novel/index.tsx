import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FolderPlus,
  List,
  LoaderCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  Input,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  novelChapter,
  novelChapters,
  novelImport,
  novelList,
  novelProgressSet,
  novelRemove,
} from '@/services/cmds';

/** A chapter counts as read once it has been scrolled past this percentage. */
const READ_DONE = 95;
/** Progress is written once the reader stops scrolling for this long. */
const SAVE_DELAY = 1200;
/** Shelf width bounds, and the value the divider resets to on double click. */
const SHELF_MIN = 150;
const SHELF_MAX = 230;
const SHELF_DEFAULT = 190;
const SHELF_STORAGE_KEY = 'nvmd-novel-shelf-width';

const readShelfWidth = () => {
  const stored = Number(window.localStorage.getItem(SHELF_STORAGE_KEY));
  return Number.isFinite(stored) && stored >= SHELF_MIN && stored <= SHELF_MAX
    ? stored
    : SHELF_DEFAULT;
};

const pickPaths = (picked: string | string[] | null) => {
  if (!picked) return [];
  return Array.isArray(picked) ? picked : [picked];
};

export const Component: React.FC = () => {
  const { t } = useTranslation();

  const [books, setBooks] = useState<Nvmd.NovelItem[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [chapters, setChapters] = useState<Nvmd.NovelChapterInfo[]>([]);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [content, setContent] = useState<Nvmd.NovelChapter | null>(null);
  const [loadingShelf, setLoadingShelf] = useState(true);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [loadingChapter, setLoadingChapter] = useState(false);
  const [importing, setImporting] = useState(false);
  const [readPercent, setReadPercent] = useState(0);
  const [tocOpen, setTocOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pendingRemove, setPendingRemove] = useState<Nvmd.NovelItem | null>(
    null,
  );
  const [shelfOpen, setShelfOpen] = useState(true);
  const [shelfWidth, setShelfWidth] = useState(readShelfWidth);

  const scrollRef = useRef<HTMLDivElement>(null);
  // Restoring the saved scroll position fires a scroll event that must not be
  // written back as "the user read this much".
  const restoring = useRef(false);
  const saveTimer = useRef<number | null>(null);
  const pendingPercent = useRef(0);
  // One advance per chapter: a burst of scroll events must not skip chapters.
  const advancing = useRef(false);
  const drag = useRef<{ startX: number; width: number } | null>(null);

  const book = useMemo(
    () => books.find((entry) => entry.path === active) ?? null,
    [books, active],
  );

  const shelfPercent = useCallback(async () => {
    const list = await novelList();
    setBooks(list);
  }, []);

  useEffect(() => {
    let cancelled = false;
    novelList()
      .then((list) => {
        if (!cancelled) setBooks(list);
      })
      .catch((err) => toast.error(String(err)))
      .finally(() => {
        if (!cancelled) setLoadingShelf(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* ------------------------------- progress ------------------------------- */

  const commit = useCallback(
    async (index: number, percent: number) => {
      if (!active) return;
      try {
        await novelProgressSet(active, index, percent);
        setChapters((prev) =>
          prev.map((entry) =>
            entry.index === index && entry.percent < percent
              ? { ...entry, percent }
              : entry,
          ),
        );
        await shelfPercent();
      } catch {
        // A failed save must never interrupt reading; the next scroll retries.
      }
    },
    [active, shelfPercent],
  );

  const flush = useCallback(() => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const percent = pendingPercent.current;
    pendingPercent.current = 0;
    return percent;
  }, []);

  const goToChapter = (index: number) => {
    const percent = flush();
    if (percent > 0) void commit(chapterIndex, percent);
    setLoadingChapter(true);
    setChapterIndex(index);
    setTocOpen(false);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    if (restoring.current) return;
    const node = event.currentTarget;
    const max = node.scrollHeight - node.clientHeight;
    const percent =
      max <= 0
        ? 100
        : Math.min(100, Math.max(0, Math.round((node.scrollTop / max) * 100)));

    setReadPercent((prev) => (percent > prev ? percent : prev));

    // Hitting the bottom means the chapter is done: carry on into the next one
    // without a click. The switch flushes 100% as the current chapter's score.
    const atEnd = max > 0 && max - node.scrollTop <= 6;
    if (
      atEnd &&
      content &&
      chapterIndex < content.total - 1 &&
      !advancing.current
    ) {
      advancing.current = true;
      pendingPercent.current = 100;
      goToChapter(chapterIndex + 1);
      return;
    }

    if (percent <= pendingPercent.current) return;

    pendingPercent.current = percent;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      const value = pendingPercent.current;
      pendingPercent.current = 0;
      void commit(chapterIndex, value);
    }, SAVE_DELAY);
  };

  // Leaving a chapter (switch, book change, unmount) must not drop the scroll.
  useEffect(() => {
    return () => {
      const percent = flush();
      if (percent > 0) void commit(chapterIndex, percent);
    };
  }, [chapterIndex, active, commit, flush]);

  /* --------------------------------- reader ------------------------------- */

  const openBook = async (entry: Nvmd.NovelItem) => {
    if (entry.missing) {
      toast.error(t('Novel-Missing'));
      return;
    }

    const percent = flush();
    if (percent > 0) void commit(chapterIndex, percent);
    setActive(entry.path);
    setContent(null);
    setChapters([]);
    setQuery('');
    setLoadingChapters(true);
    setLoadingChapter(true);

    try {
      const list = await novelChapters(entry.path);
      setChapters(list);
      // Continue where the reader stopped instead of jumping back to chapter 1.
      const next =
        list.find((chapter) => chapter.percent < READ_DONE) ?? list[0];
      setChapterIndex(next?.index ?? 0);
      setReadPercent(next?.percent ?? 0);
    } catch (err) {
      toast.error(String(err));
      setActive(null);
    } finally {
      setLoadingChapters(false);
    }
  };

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    novelChapter(active, chapterIndex)
      .then((data) => {
        if (cancelled) return;
        setContent(data);
        setReadPercent(data.percent);
        advancing.current = false;
      })
      .catch((err) => {
        if (!cancelled) {
          setContent(null);
          toast.error(String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingChapter(false);
      });

    return () => {
      cancelled = true;
    };
  }, [active, chapterIndex]);

  // Put the reader back where it stopped in this chapter.
  useEffect(() => {
    if (!content) return;
    const node = scrollRef.current;
    if (!node) return;

    restoring.current = true;
    const max = node.scrollHeight - node.clientHeight;
    node.scrollTop = max > 0 ? (max * content.percent) / 100 : 0;

    const timer = window.setTimeout(() => {
      restoring.current = false;
    }, 140);
    return () => window.clearTimeout(timer);
  }, [content]);

  /* -------------------------------- library ------------------------------- */

  const importPaths = async (paths: string[]) => {
    if (paths.length === 0) return;
    setImporting(true);
    try {
      const before = books.length;
      const next = await novelImport(paths);
      setBooks(next);
      const added = next.length - before;
      if (added > 0) toast.success(t('Novel-Import-Done', { count: added }));
      else toast.message(t('Novel-Import-Nothing'));
    } catch (err) {
      toast.error(String(err));
    } finally {
      setImporting(false);
    }
  };

  const pickFiles = async () => {
    const picked = await openDialog({
      multiple: true,
      title: t('Novel-Import-Files'),
      filters: [{ name: 'Text', extensions: ['txt'] }],
    });
    await importPaths(pickPaths(picked));
  };

  const pickFolder = async () => {
    const picked = await openDialog({
      directory: true,
      multiple: true,
      title: t('Novel-Import-Folder'),
    });
    await importPaths(pickPaths(picked));
  };

  const confirmRemove = async () => {
    if (!pendingRemove) return;
    const target = pendingRemove;
    setPendingRemove(null);
    try {
      await novelRemove(target.path);
      if (active === target.path) {
        setActive(null);
        setContent(null);
        setChapters([]);
      }
      await shelfPercent();
    } catch (err) {
      toast.error(String(err));
    }
  };

  /* --------------------------------- render ------------------------------- */

  const filteredChapters = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return chapters;
    return chapters.filter((chapter) =>
      chapter.title.toLowerCase().includes(keyword),
    );
  }, [chapters, query]);

  const paragraphs = useMemo(() => {
    if (!content) return [];
    return content.content
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }, [content]);

  return (
    <div className='flex h-full min-h-0 min-w-0 flex-col gap-2.5'>
      <header className='flex shrink-0 items-center justify-between gap-3 border-b border-border/60 pb-2.5'>
        <h2 className='flex min-w-0 items-center gap-1.5 text-sm font-semibold'>
          <BookOpen
            className='size-3.5 shrink-0 text-muted-foreground'
            strokeWidth={1.7}
          />
          <span className='shrink-0'>{t('novel')}</span>
          <span className='shrink-0 text-[0.6875rem] font-normal text-muted-foreground'>
            {t('Novel-Shelf-Count', { count: books.length })}
          </span>
        </h2>

        <div className='flex shrink-0 items-center gap-1.5'>
          <Button
            variant='secondary'
            size='sm'
            className='h-8 gap-1.5 px-2.5 text-xs'
            disabled={importing}
            onClick={pickFiles}
          >
            {importing ? (
              <LoaderCircle className='size-3.5 animate-spin motion-reduce:animate-none' />
            ) : (
              <FilePlus2 className='size-3.5' strokeWidth={1.7} />
            )}
            {t('Novel-Import-Files')}
          </Button>
          <Button
            variant='ghost'
            size='sm'
            className='h-8 gap-1.5 px-2.5 text-xs'
            disabled={importing}
            onClick={pickFolder}
          >
            <FolderPlus className='size-3.5' strokeWidth={1.7} />
            {t('Novel-Import-Folder')}
          </Button>
        </div>
      </header>

      <div className='flex min-h-0 flex-1 gap-2'>
        {/* shelf */}
        {shelfOpen && (
          <aside
            className='flex min-h-0 shrink-0 flex-col gap-2'
            style={{ width: shelfWidth }}
          >
            <div className='flex shrink-0 items-center justify-between px-0.5'>
              <p className='text-[0.6875rem] font-medium text-muted-foreground'>
                {t('Novel-Shelf')}
              </p>
              <Button
                variant='ghost'
                size='icon'
                className='size-6'
                aria-label={t('Novel-Shelf-Collapse')}
                title={t('Novel-Shelf-Collapse')}
                onClick={() => setShelfOpen(false)}
              >
                <PanelLeftClose className='size-3.5' strokeWidth={1.7} />
              </Button>
            </div>
            <div className='min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pb-2 pr-0.5'>
              {loadingShelf && (
                <div className='flex items-center justify-center py-10 text-xs text-muted-foreground'>
                  <LoaderCircle className='mr-2 size-3.5 animate-spin motion-reduce:animate-none' />
                  {t('Loading')}
                </div>
              )}

              {!loadingShelf && books.length === 0 && (
                <div className='rounded-xl border border-dashed border-border/70 px-3 py-8 text-center'>
                  <BookOpen
                    className='mx-auto size-6 text-muted-foreground/60'
                    strokeWidth={1.5}
                  />
                  <p className='mt-2 text-xs font-medium'>
                    {t('Novel-Empty-Title')}
                  </p>
                  <p className='mt-1 text-[0.6875rem] leading-relaxed text-muted-foreground'>
                    {t('Novel-Empty-Hint')}
                  </p>
                </div>
              )}

              {books.map((entry) => {
                const selected = entry.path === active;
                return (
                  <div
                    key={entry.path}
                    role='button'
                    tabIndex={0}
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => void openBook(entry)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        void openBook(entry);
                      }
                    }}
                    className={cn(
                      'group relative cursor-pointer rounded-xl border px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      selected
                        ? 'border-primary/35 bg-primary/5'
                        : 'border-border/60 bg-surface-40 hover:bg-surface-60',
                    )}
                  >
                    <div className='flex items-start gap-1.5'>
                      <div className='min-w-0 flex-1'>
                        <p className='truncate text-xs font-medium'>
                          {entry.title}
                        </p>
                        <p className='mt-0.5 truncate text-[0.625rem] text-muted-foreground'>
                          {entry.author ?? t('Novel-Unknown-Author')}
                          {' · '}
                          {t('Novel-Chapter-Count', { count: entry.chapters })}
                        </p>
                      </div>
                      {entry.finished && (
                        <span className='mt-0.5 shrink-0 rounded bg-primary/10 px-1 py-0.5 text-[0.5625rem] leading-none text-primary'>
                          {t('Novel-Finished')}
                        </span>
                      )}
                      <button
                        type='button'
                        aria-label={t('Novel-Remove-Title')}
                        title={t('Novel-Remove-Title')}
                        onClick={(event) => {
                          event.stopPropagation();
                          setPendingRemove(entry);
                        }}
                        className='-mr-0.5 shrink-0 rounded p-0.5 text-muted-foreground/0 transition-colors group-hover:text-muted-foreground hover:text-destructive focus-visible:text-muted-foreground'
                      >
                        <Trash2 className='size-3' strokeWidth={1.8} />
                      </button>
                    </div>

                    <div className='mt-1.5 flex items-center gap-1.5'>
                      <span className='h-1 flex-1 overflow-hidden rounded-full bg-muted'>
                        <span
                          className='block h-full rounded-full bg-primary/70'
                          style={{ width: `${entry.percent}%` }}
                        />
                      </span>
                      <span className='w-7 shrink-0 text-right text-[0.5625rem] tabular-nums text-muted-foreground'>
                        {entry.percent}%
                      </span>
                    </div>

                    {entry.missing && (
                      <p className='mt-1 flex items-center gap-1 text-[0.5625rem] text-destructive'>
                        <TriangleAlert className='size-2.5' strokeWidth={2} />
                        {t('Novel-Missing')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* drag handle: the shelf width survives restarts */}
        {shelfOpen && (
          <div
            role='separator'
            aria-orientation='vertical'
            aria-label={t('Novel-Shelf')}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { startX: event.clientX, width: shelfWidth };
            }}
            onPointerMove={(event) => {
              if (!drag.current) return;
              const next = Math.min(
                SHELF_MAX,
                Math.max(
                  SHELF_MIN,
                  drag.current.width + event.clientX - drag.current.startX,
                ),
              );
              setShelfWidth(next);
              window.localStorage.setItem(SHELF_STORAGE_KEY, String(next));
            }}
            onPointerUp={(event) => {
              drag.current = null;
              event.currentTarget.releasePointerCapture(event.pointerId);
            }}
            onDoubleClick={() => {
              setShelfWidth(SHELF_DEFAULT);
              window.localStorage.setItem(
                SHELF_STORAGE_KEY,
                String(SHELF_DEFAULT),
              );
            }}
            className='w-1 shrink-0 cursor-col-resize touch-none rounded-full bg-transparent transition-colors hover:bg-border'
          />
        )}

        {/* reader */}
        <section className='flex min-h-0 min-w-0 flex-1 flex-col rounded-xl border border-border/60 bg-surface-35'>
          <div className='flex shrink-0 items-center gap-1.5 border-b border-border/60 px-2 py-1.5'>
            {!shelfOpen && (
              <Button
                variant='ghost'
                size='icon'
                className='size-7'
                aria-label={t('Novel-Shelf-Expand')}
                title={t('Novel-Shelf-Expand')}
                onClick={() => setShelfOpen(true)}
              >
                <PanelLeftOpen className='size-4' strokeWidth={1.8} />
              </Button>
            )}
            <Button
              variant='ghost'
              size='icon'
              className='size-7'
              aria-label={t('Novel-Prev')}
              title={t('Novel-Prev')}
              disabled={chapterIndex <= 0}
              onClick={() => goToChapter(chapterIndex - 1)}
            >
              <ChevronLeft className='size-4' strokeWidth={1.8} />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='size-7'
              aria-label={t('Novel-Next')}
              title={t('Novel-Next')}
              disabled={!content || chapterIndex >= (content.total || 1) - 1}
              onClick={() => goToChapter(chapterIndex + 1)}
            >
              <ChevronRight className='size-4' strokeWidth={1.8} />
            </Button>

            <div className='min-w-0 flex-1'>
              <p className='truncate text-xs font-medium'>
                {content?.title ?? book?.title ?? t('Novel-No-Book')}
              </p>
              <p className='truncate text-[0.625rem] text-muted-foreground'>
                {book ? book.title : '—'}
                {content && (
                  <>
                    {' · '}
                    {t('Novel-Chapter-N', {
                      current: content.index + 1,
                      total: content.total,
                    })}
                  </>
                )}
              </p>
            </div>

            <span className='shrink-0 text-[0.6875rem] tabular-nums text-muted-foreground'>
              {t('Novel-Read-Percent', { percent: readPercent })}
            </span>

            <Button
              variant='ghost'
              size='sm'
              className='h-7 gap-1 px-2 text-[0.6875rem]'
              disabled={!active || chapters.length === 0}
              onClick={() => setTocOpen(true)}
            >
              <List className='size-3.5' strokeWidth={1.8} />
              {t('Novel-Contents')}
            </Button>
          </div>

          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3'
          >
            {loadingChapters || loadingChapter ? (
              <div className='flex h-full items-center justify-center text-xs text-muted-foreground'>
                <LoaderCircle className='mr-2 size-4 animate-spin motion-reduce:animate-none' />
                {t('Loading')}
              </div>
            ) : !active ? (
              <div className='flex h-full flex-col items-center justify-center text-center'>
                <BookOpen
                  className='size-7 text-muted-foreground/50'
                  strokeWidth={1.4}
                />
                <p className='mt-2 text-xs text-muted-foreground'>
                  {t('Novel-Empty-Hint')}
                </p>
              </div>
            ) : content ? (
              <article className='mx-auto max-w-[42rem] pb-12'>
                <h3 className='mb-4 text-center text-sm font-semibold'>
                  {content.title}
                </h3>
                {paragraphs.map((line, index) => (
                  <p
                    key={index}
                    className='mb-2.5 indent-8 text-[0.9375rem] leading-8 text-foreground/90 [text-align:justify]'
                  >
                    {line}
                  </p>
                ))}
                <p className='mt-8 text-center text-[0.6875rem] text-muted-foreground/70'>
                  {t('Novel-Chapter-End')}
                </p>
              </article>
            ) : (
              <div className='flex h-full items-center justify-center text-xs text-muted-foreground'>
                {t('Novel-No-Book')}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* chapter list */}
      <Drawer open={tocOpen} onOpenChange={setTocOpen} direction='right'>
        <DrawerContent className='gap-0'>
          <DrawerHeader className='border-b border-border/60 pb-2'>
            <DrawerTitle className='text-xs font-semibold'>
              {t('Novel-Contents')}
            </DrawerTitle>
            <p className='text-[0.625rem] text-muted-foreground'>
              {book?.title}
            </p>
          </DrawerHeader>

          <div className='shrink-0 px-3 py-2'>
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('Novel-Contents-Search')}
              className='h-8 text-xs'
              spellCheck={false}
            />
          </div>

          <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3'>
            {filteredChapters.map((chapter) => (
              <button
                key={chapter.index}
                type='button'
                onClick={() => goToChapter(chapter.index)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors [contain-intrinsic-size:auto_1.75rem] [content-visibility:auto] hover:bg-surface-60',
                  chapter.index === chapterIndex && 'bg-surface-60',
                )}
              >
                <span className='min-w-0 flex-1 truncate text-xs'>
                  {chapter.title}
                </span>
                {chapter.percent >= READ_DONE && (
                  <span className='shrink-0 text-[0.5625rem] text-primary/80'>
                    {t('Novel-Finished-Mark')}
                  </span>
                )}
                <span className='w-8 shrink-0 text-right text-[0.5625rem] tabular-nums text-muted-foreground'>
                  {chapter.percent > 0 ? `${chapter.percent}%` : ''}
                </span>
              </button>
            ))}

            {filteredChapters.length === 0 && (
              <p className='px-2 py-6 text-center text-xs text-muted-foreground'>
                {t('Novel-Contents-Empty')}
              </p>
            )}
          </div>
        </DrawerContent>
      </Drawer>

      <AlertDialog
        open={pendingRemove !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
      >
        <AlertDialogContent
          size='sm'
          onBackdropClick={() => setPendingRemove(null)}
        >
          <AlertDialogTitle>{t('Novel-Remove-Title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('Novel-Remove-Desc', {
              title: pendingRemove?.title ?? '',
            })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <Button variant='destructive' onClick={() => void confirmRemove()}>
              {t('Remove')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

Component.displayName = 'Novel';
