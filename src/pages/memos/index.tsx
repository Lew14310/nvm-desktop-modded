import 'vditor/dist/index.css';
import './index.css';

import {
  Download,
  FilePlus2,
  FolderUp,
  LoaderCircle,
  NotebookPen,
  Pencil,
  Trash2,
} from 'lucide-react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import Vditor from 'vditor';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Button,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  memoDelete,
  memoImport,
  memoList,
  memoRead,
  memoRename,
  memoSave,
} from '@/services/cmds';

/** autosave fires once typing has been quiet for this long */
const SAVE_DELAY = 800;

/** 12/07 14:30 style stamp for the memo list */
function formatTime(seconds: number) {
  const date = new Date(seconds * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type Pending = { name: string; content: string };

export const Component: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [memos, setMemos] = useState<Nvmd.MemoItem[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** inline rename state for the editor header */
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  const renameCancelledRef = useRef(false);

  const editorRef = useRef<HTMLDivElement>(null);
  const vditorRef = useRef<Vditor | null>(null);
  const readyRef = useRef(false);
  /** true while setValue is replaying loaded content, not user typing */
  const loadingRef = useRef(false);
  const activeRef = useRef<string | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const timerRef = useRef<number | null>(null);

  const refreshList = useCallback(async () => {
    setMemos(await memoList());
  }, []);

  /** write the dirty buffer now (if any) and keep the shelf in sync */
  const saveNow = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    setSaving(true);
    try {
      await memoSave(pending.name, pending.content);
      setMemos(await memoList());
    } catch (error) {
      toast.error(t('Memo-Save-Failed', { error: String(error) }));
    } finally {
      setSaving(false);
    }
  }, [t]);

  const scheduleSave = useCallback(
    (content: string) => {
      const name = activeRef.current;
      if (!name || loadingRef.current) return;
      pendingRef.current = { name, content };
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => void saveNow(), SAVE_DELAY);
    },
    [saveNow],
  );

  const loadMemo = useCallback(
    async (name: string) => {
      try {
        const content = await memoRead(name);
        if (!vditorRef.current) return;
        loadingRef.current = true;
        vditorRef.current.setValue(content);
        window.setTimeout(() => {
          loadingRef.current = false;
        }, 0);
      } catch (error) {
        toast.error(t('Memo-Read-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  const selectMemo = useCallback(
    async (name: string) => {
      if (name === activeRef.current) return;
      await saveNow();
      activeRef.current = name;
      setActive(name);
      await loadMemo(name);
    },
    [loadMemo, saveNow],
  );

  // One editor instance for the whole page; memos are swapped with setValue.
  useEffect(() => {
    let cancelled = false;
    const vditor = new Vditor(editorRef.current!, {
      // 全部静态资源走本地拷贝（public/vditor-cdn），离线可用
      cdn: '/vditor-cdn',
      // 编辑器自带文案跟随应用语言（vditor 只提供 zh_CN / en_US 两套）
      lang: i18n.language.startsWith('zh') ? 'zh_CN' : 'en_US',
      mode: 'wysiwyg',
      // 跟随应用主题（html 上的 dark class），否则深色下文字与背景同色。
      // theme 管工具栏/面板变量，preview.theme 才管正文颜色（.vditor-reset 是写死的深色）。
      // vditor 的 d.ts 把 light 误标为 classic，运行时只认 dark/light
      theme: (document.documentElement.classList.contains('dark')
        ? 'dark'
        : 'light') as 'classic',
      preview: {
        theme: {
          current: document.documentElement.classList.contains('dark')
            ? 'dark'
            : 'light',
        },
      },
      // 容器是绝对定位的固定高度盒，100% 一定可解析；minHeight 兜底小窗口
      height: '100%',
      minHeight: 420,
      // 精简单行工具栏，避免换行挤压输入区
      toolbar: [
        'headings',
        'bold',
        'italic',
        'strike',
        'list',
        'ordered-list',
        'check',
        'quote',
        'code',
        'link',
        'undo',
        'edit-mode',
      ],
      toolbarConfig: { pin: true },
      placeholder: t('Memo-Placeholder'),
      cache: { enable: false },
      undoDelay: 300,
      after() {
        // ```vue 代码块没有对应的 hljs 语言，复用 xml 语法渲染
        const hljs = (
          window as unknown as {
            hljs?: {
              registerAliases?: (
                aliases: string[],
                options: { languageName: string },
              ) => void;
            };
          }
        ).hljs;
        hljs?.registerAliases?.(['vue'], { languageName: 'xml' });

        if (cancelled) {
          try {
            vditor.destroy();
          } catch {
            // not fully initialized yet — nothing to tear down
          }
          return;
        }
        readyRef.current = true;
        if (activeRef.current) void loadMemo(activeRef.current);
      },
      input(value) {
        scheduleSave(value);
      },
    });
    vditorRef.current = vditor;

    return () => {
      cancelled = true;
      readyRef.current = false;
      // never lose an unsaved edit when leaving the page
      if (pendingRef.current) {
        const { name, content } = pendingRef.current;
        pendingRef.current = null;
        void memoSave(name, content);
      }
      try {
        vditor.destroy();
      } catch {
        // not fully initialized yet — nothing to tear down
      }
      vditorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 应用切换亮/暗主题时同步编辑器主题（applyTheme 会改 html 的 class）
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains('dark'),
  );
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (readyRef.current) {
      // 两个参数分别对应面板变量与正文 content-theme
      // vditor 的 d.ts 把 light 误标为 classic，运行时实际只认 dark/light
      const theme = (isDark ? 'dark' : 'light') as Parameters<
        Vditor['setTheme']
      >[0];
      vditorRef.current?.setTheme(theme, theme);
    }
  }, [isDark]);

  useEffect(() => {
    let cancelled = false;
    memoList()
      .then((list) => {
        if (!cancelled) setMemos(list);
      })
      .catch((error) => toast.error(String(error)));
    return () => {
      cancelled = true;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const uniqueName = useCallback(
    (base: string) => {
      const names = new Set(memos.map((memo) => memo.name));
      if (!names.has(base)) return base;
      let index = 2;
      while (names.has(`${base}-${index}`)) index += 1;
      return `${base}-${index}`;
    },
    [memos],
  );

  const createMemo = useCallback(async () => {
    await saveNow();
    const name = uniqueName(t('Memo-Untitled'));
    try {
      const stored = await memoSave(name, `# ${name}\n\n`);
      await refreshList();
      activeRef.current = stored;
      setActive(stored);
      loadingRef.current = true;
      vditorRef.current?.setValue(`# ${stored}\n\n`);
      window.setTimeout(() => {
        loadingRef.current = false;
      }, 0);
    } catch (error) {
      toast.error(t('Memo-New-Failed', { error: String(error) }));
    }
  }, [refreshList, saveNow, t, uniqueName]);

  const startRename = useCallback(() => {
    const name = activeRef.current;
    if (!name) return;
    renameCancelledRef.current = false;
    setDraftName(name);
    setRenaming(true);
  }, []);

  const commitRename = useCallback(async () => {
    const current = activeRef.current;
    const next = draftName.trim();
    setRenaming(false);
    if (!current || !next || next === current) return;
    try {
      // 先把未落盘的内容写到旧文件，改名时一起搬过去，不丢字
      await saveNow();
      const stored = await memoRename(current, next);
      activeRef.current = stored;
      setActive(stored);
      await refreshList();
      toast.success(t('Memo-Renamed'));
    } catch (error) {
      toast.error(t('Memo-Rename-Failed', { error: String(error) }));
    }
  }, [draftName, refreshList, saveNow, t]);

  const importFiles = useCallback(async () => {
    const picked = await openDialog({
      title: t('Memo-Import-Dialog'),
      multiple: true,
      filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
    });
    if (!picked) return;
    await saveNow();
    try {
      const list = await memoImport(Array.isArray(picked) ? picked : [picked]);
      await refreshList();
      if (list.length) {
        const first = list[0].name;
        activeRef.current = first;
        setActive(first);
        await loadMemo(first);
      }
      toast.success(t('Memo-Imported'));
    } catch (error) {
      toast.error(t('Memo-Import-Failed', { error: String(error) }));
    }
  }, [loadMemo, refreshList, saveNow, t]);

  const exportMemo = useCallback(() => {
    const name = activeRef.current;
    if (!name) return;
    const content =
      pendingRef.current?.content ?? vditorRef.current?.getValue() ?? '';
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${name}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, []);

  const confirmRemove = useCallback(async () => {
    const name = pendingRemove;
    if (!name) return;
    try {
      if (pendingRef.current?.name === name) pendingRef.current = null;
      await memoDelete(name);
      await refreshList();
      if (activeRef.current === name) {
        const next = (await memoList())[0]?.name ?? null;
        activeRef.current = next;
        setActive(next);
        if (next) await loadMemo(next);
        else vditorRef.current?.setValue('');
      }
      toast.success(t('Memo-Deleted'));
    } catch (error) {
      toast.error(t('Memo-Delete-Failed', { error: String(error) }));
    } finally {
      setPendingRemove(null);
    }
  }, [loadMemo, pendingRemove, refreshList, t]);

  return (
    <div className='flex h-full min-h-0 gap-2'>
      <aside className='flex w-44 min-h-0 shrink-0 flex-col rounded-lg border border-border/60 bg-background/40'>
        <div className='flex h-8 items-center gap-1 border-b border-border/50 px-2'>
          <NotebookPen
            className='size-3.5 text-muted-foreground'
            aria-hidden='true'
          />
          <span className='text-xs font-medium text-muted-foreground'>
            {t('Memo-Title')}
          </span>
          <span className='ml-auto flex gap-0.5'>
            <Button
              size='icon'
              variant='ghost'
              className='size-7'
              title={t('Memo-Import')}
              onClick={() => void importFiles()}
            >
              <FolderUp className='size-4' aria-hidden='true' />
            </Button>
            <Button
              size='icon'
              variant='ghost'
              className='size-7'
              title={t('Memo-New')}
              onClick={() => void createMemo()}
            >
              <FilePlus2 className='size-4' aria-hidden='true' />
            </Button>
          </span>
        </div>
        <nav className='min-h-0 flex-1 overflow-y-auto p-1'>
          {memos.map((memo) => (
            <button
              key={memo.name}
              type='button'
              onClick={() => void selectMemo(memo.name)}
              className={cn(
                'flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1 text-left transition-colors',
                'hover:bg-muted/60',
                active === memo.name && 'bg-muted text-foreground',
              )}
            >
              <span className='w-full truncate text-xs font-medium'>
                {memo.name}
              </span>
              <span className='text-[10px] text-muted-foreground'>
                {formatTime(memo.updated)}
              </span>
            </button>
          ))}
          {memos.length === 0 && (
            <div className='p-4 text-center text-xs leading-5 text-muted-foreground'>
              {t('Memo-Empty-Title')}
              <br />
              {t('Memo-Empty-Hint')}
            </div>
          )}
        </nav>
      </aside>

      <section className='flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-border/60 bg-background/40'>
        <div className='flex h-8 shrink-0 items-center gap-1 border-b border-border/50 px-1.5'>
          {renaming ? (
            <input
              autoFocus
              value={draftName}
              aria-label={t('Memo-Name-Label')}
              onChange={(event) => setDraftName(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              onBlur={() => {
                if (renameCancelledRef.current) {
                  renameCancelledRef.current = false;
                  setRenaming(false);
                  return;
                }
                void commitRename();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.currentTarget.blur();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  renameCancelledRef.current = true;
                  event.currentTarget.blur();
                }
              }}
              className='h-6 min-w-0 flex-1 rounded border border-border/70 bg-background/70 px-1.5 text-xs outline-none focus:border-primary/60'
            />
          ) : (
            <button
              type='button'
              disabled={!active}
              title={active ? t('Memo-Rename-Tip') : undefined}
              onClick={startRename}
              className='group -ml-0.5 flex min-w-0 flex-1 items-center gap-1 rounded px-1 py-0.5 text-left text-xs font-medium transition-colors hover:bg-muted/60 disabled:cursor-default disabled:hover:bg-transparent'
            >
              <span className='truncate'>{active ?? t('Memo-None')}</span>
              {active && (
                <Pencil
                  className='size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100'
                  aria-hidden='true'
                />
              )}
            </button>
          )}
          {saving && (
            <LoaderCircle
              className='size-3.5 shrink-0 animate-spin text-muted-foreground'
              aria-hidden='true'
            />
          )}
          <span className='flex shrink-0 items-center gap-0.5'>
            <Button
              size='icon'
              variant='ghost'
              className='size-7'
              title={t('Memo-Export')}
              disabled={!active}
              onClick={exportMemo}
            >
              <Download className='size-4' aria-hidden='true' />
            </Button>
            <Button
              size='icon'
              variant='ghost'
              className='size-7'
              title={t('Memo-Delete')}
              disabled={!active}
              onClick={() => setPendingRemove(active)}
            >
              <Trash2 className='size-4' aria-hidden='true' />
            </Button>
          </span>
        </div>
        <div className='memos-editor relative min-h-0 flex-1'>
          {/* 绝对定位撑满父级，编辑器 height:100% 不会因 flex 百分比链失效而塌缩 */}
          <div ref={editorRef} className='absolute inset-1' />
        </div>
      </section>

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
          <AlertDialogTitle>{t('Memo-Delete-Title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('Memo-Delete-Desc', { name: pendingRemove ?? '' })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <Button variant='destructive' onClick={() => void confirmRemove()}>
              {t('Memo-Delete')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

Component.displayName = 'Memos';
