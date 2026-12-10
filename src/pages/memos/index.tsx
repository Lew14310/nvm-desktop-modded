import 'vditor/dist/index.css';
import './index.css';

import {
  Download,
  FilePlus2,
  FolderUp,
  LoaderCircle,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { open as openExternal } from '@tauri-apps/plugin-shell';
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

/** 只有 http(s)/mailto 交给系统浏览器。javascript:、相对路径这类不往外开，
 *  但点击依然要拦下——webview 里放行默认行为会把整个应用导航走。 */
const EXTERNAL_LINK = /^(https?:\/\/|mailto:)/i;

type Pending = { name: string; content: string };

/** vditor 的内部对象没有出现在 d.ts 里，init 完成前是 undefined */
function isReady(vditor: Vditor | null): boolean {
  return !!vditor && !!(vditor as unknown as { vditor?: unknown }).vditor;
}

export const Component: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [memos, setMemos] = useState<Nvmd.MemoItem[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** 正文还在读盘 / 渲染成 HTML，右栏先显示「加载中」，别让用户对着白屏发呆 */
  const [loading, setLoading] = useState(true);
  /** 本地过滤，纯前端匹配名字与摘要，不碰磁盘 */
  const [query, setQuery] = useState('');
  /** inline rename state for the editor header */
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  /** 浏览态：进来先只读，只有头部「编辑」按钮能切到编辑 */
  const [editing, setEditing] = useState(false);
  const renameCancelledRef = useRef(false);
  const editingRef = useRef(false);
  /** 正文字数：直接写 DOM，避免每敲一个字都让整个列表跟着重渲染 */
  const countRef = useRef<HTMLSpanElement>(null);

  const editorRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  /** 最近一次读/写的 markdown，浏览态与主题切换都拿它重新渲染预览 */
  const previewMdRef = useRef<string | null>(null);
  const vditorRef = useRef<Vditor | null>(null);
  const readyRef = useRef(false);
  /** true while setValue is replaying loaded content, not user typing */
  const loadingRef = useRef(false);
  /** 连点两条备忘录时，只有最后一次读取的结果可以写进编辑器 */
  const loadSeq = useRef(0);
  const activeRef = useRef<string | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const timerRef = useRef<number | null>(null);

  const refreshList = useCallback(async () => {
    setMemos(await memoList());
  }, []);

  /** 字数药丸走命令式更新：改 DOM 文本，不引 state，输入时不触发重渲染 */
  const syncCount = useCallback(
    (value: string) => {
      if (countRef.current) {
        countRef.current.textContent = t('Memo-Chars', { count: value.length });
      }
    },
    [t],
  );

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

  /** 浏览 / 编辑态切换。浏览态不是把 vditor 变只读——那样仍然是个编辑器，
   *  还带着块标记和 0.3 的灰；这里直接换成静态渲染的 HTML，跟读 .md 文件一样。 */
  const setBrowse = useCallback((browse: boolean) => {
    editingRef.current = !browse;
    setEditing(!browse);
  }, []);

  /** 把 markdown 渲染进预览层：散文、表格、代码块都变成普通 DOM，能选能复制 */
  const renderPreview = useCallback(
    async (markdown: string) => {
      const element = previewRef.current;
      if (!element) return;
      const dark = document.documentElement.classList.contains('dark');
      try {
        await Vditor.preview(element, markdown, {
          cdn: '/vditor-cdn',
          mode: dark ? 'dark' : 'light',
          lang: i18n.language.startsWith('zh') ? 'zh_CN' : 'en_US',
          anchor: 0,
          hljs: { style: dark ? 'monokai' : 'github', lineNumber: false },
          theme: { current: dark ? 'dark' : 'light' },
        });
      } catch {
        // 渲染失败就留白，内容还在编辑器里，点「编辑」能看到
      }
    },
    [i18n.language],
  );

  /** 写入正文。init 未完成时 setValue 会读空的 vditor 内部对象并抛
   *  "Cannot read properties of undefined (reading 'currentMode')"，
   *  所以这里只写就绪的实例，写不了就等 after() 重新取一次。 */
  const writeContent = useCallback((content: string) => {
    previewMdRef.current = content;
    const vditor = vditorRef.current;
    if (!isReady(vditor)) return false;
    loadingRef.current = true;
    vditor!.setValue(content);
    window.setTimeout(() => {
      loadingRef.current = false;
    }, 0);
    return true;
  }, []);

  const loadMemo = useCallback(
    async (name: string) => {
      const seq = ++loadSeq.current;
      setLoading(true);
      let content: string;
      try {
        content = await memoRead(name);
      } catch (error) {
        if (seq === loadSeq.current) setLoading(false);
        toast.error(t('Memo-Read-Failed', { error: String(error) }));
        return;
      }
      // 还没读完用户就切到别的备忘录了，这批内容作废（loading 交给新的那次收尾）
      if (seq !== loadSeq.current) return;
      syncCount(content);
      writeContent(content);
      // 查看态等静态渲染真正结束再撤掉「加载中」，否则渲染的那几百毫秒仍是白屏
      if (!editingRef.current) await renderPreview(content);
      if (seq === loadSeq.current) setLoading(false);
    },
    [renderPreview, syncCount, t, writeContent],
  );

  const selectMemo = useCallback(
    async (name: string) => {
      if (name === activeRef.current) return;
      await saveNow();
      activeRef.current = name;
      setActive(name);
      setBrowse(true);
      // 先清掉旧正文，避免查看层闪一下上一条
      previewMdRef.current = null;
      await loadMemo(name);
    },
    [loadMemo, saveNow, setBrowse],
  );

  /** 只有头部「编辑」按钮走这里；正文区的点击一律不切编辑（点内容只是选中/复制/开链接） */
  const enterEdit = useCallback(() => {
    if (editingRef.current || !activeRef.current) return;
    setBrowse(false);
    // 等这一帧撤掉预览层、显示编辑器，focus 才有效
    window.requestAnimationFrame(() => {
      const element = (
        vditorRef.current as unknown as {
          vditor?: { wysiwyg?: { element?: HTMLElement } };
        } | null
      )?.vditor?.wysiwyg?.element;
      if (!element) return;
      element.focus();
      const range = document.createRange();
      range.selectNodeContents(element);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    });
  }, [setBrowse]);

  /** 正文里的链接：一律拦在 webview 外面，http(s)/mailto 交给默认浏览器。
   *  捕获阶段处理，赶在 vditor 自己挂的监听之前，避免编辑器内点链接也跳转。 */
  const handleContentClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!anchor) return;
      const href = anchor.getAttribute('href')?.trim() ?? '';
      event.preventDefault();
      event.stopPropagation();
      // 文档内锚点：预览层是普通 HTML，自己滚过去，别交给 webview
      if (href.startsWith('#')) {
        try {
          previewRef.current
            ?.querySelector(href)
            ?.scrollIntoView({ block: 'start' });
        } catch {
          // 非法选择器，忽略
        }
        return;
      }
      if (!EXTERNAL_LINK.test(href)) return;
      openExternal(href).catch(() => toast.error(t('Memo-Link-Failed')));
    },
    [t],
  );

  // One editor instance for the whole page; memos are swapped with setValue.
  useEffect(() => {
    let cancelled = false;
    // 每个实例独占一个子节点。StrictMode 会把 effect 跑两遍，第一个实例的
    // destroy() 会把「自己的容器」innerHTML 还原成初始内容——如果共用同一个
    // div，这一步会顺手抹掉第二个实例刚渲染好的界面，右侧就空白了。
    const slot = document.createElement('div');
    slot.className = 'absolute inset-0';
    editorRef.current!.appendChild(slot);

    const vditor = new Vditor(slot, {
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
        // 预览区顶部那排 Desktop / Tablet / Mobile·Wechat / 公众号 / 知乎 按钮
        // 对本地备忘录毫无用处，整排去掉（actions 为空时 vditor 不渲染这一行）
        actions: [],
        theme: {
          current: document.documentElement.classList.contains('dark')
            ? 'dark'
            : 'light',
        },
      },
      // 容器是绝对定位的固定高度盒，100% 一定可解析；minHeight 兜底小窗口
      height: '100%',
      minHeight: 420,
      // 精简单行工具栏，避免换行挤压输入区；不给 edit-mode——它会切到分栏预览，
      // 顺带把上面那排设备按钮带出来，浏览模式已经由 setBrowse 接管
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
        'table',
        'line',
        'link',
        'undo',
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
        // 进页面默认只读浏览，点头部「编辑」才进编辑
        setBrowse(true);
        if (activeRef.current) void loadMemo(activeRef.current);
      },
      input(value) {
        // 记下最新正文，切回查看模式时直接拿它重渲染，不用再读盘
        previewMdRef.current = value;
        syncCount(value);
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
      // 先摘掉自己的 slot 再 destroy：destroy 还原的是这个已经脱离文档的节点，
      // 不会影响下面新实例的界面
      slot.remove();
      try {
        vditor.destroy();
      } catch {
        // init 还没完成，内部对象还不存在，没什么可拆的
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

  // 查看层的主题与内容：切回查看模式、切亮暗、切备忘录都由这里重新渲染
  useEffect(() => {
    if (editing) return;
    const markdown = previewMdRef.current;
    if (markdown !== null) void renderPreview(markdown);
  }, [editing, isDark, renderPreview]);

  useEffect(() => {
    let cancelled = false;
    memoList()
      .then((list) => {
        if (cancelled) return;
        setMemos(list);
        // 进页面直接打开最新一条：右侧空着等于让人多点一下。
        // 编辑器可能还没初始化完，那就交给 after() 里的兜底去加载。
        const first = list[0]?.name;
        if (first && !activeRef.current) {
          activeRef.current = first;
          setActive(first);
          if (readyRef.current) void loadMemo(first);
        } else if (!first) {
          // 一条都没有：没东西可加载，撤掉加载态显示空提示
          setLoading(false);
        }
      })
      .catch((error) => {
        setLoading(false);
        toast.error(String(error));
      });
    return () => {
      cancelled = true;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
    // loadMemo 只依赖 t，挂载时取一次即可
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    // 作废还在读盘的那次加载：否则旧内容会写进新建的备忘录里
    loadSeq.current += 1;
    const name = uniqueName(t('Memo-Untitled'));
    try {
      const stored = await memoSave(name, `# ${name}\n\n`);
      await refreshList();
      activeRef.current = stored;
      setActive(stored);
      const draft = `# ${stored}\n\n`;
      syncCount(draft);
      // 新建就是来写字的，直接进编辑态
      setBrowse(false);
      writeContent(draft);
      setLoading(false);
      if (isReady(vditorRef.current)) vditorRef.current?.focus();
    } catch (error) {
      toast.error(t('Memo-New-Failed', { error: String(error) }));
    }
  }, [refreshList, saveNow, setBrowse, syncCount, t, uniqueName, writeContent]);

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
        setBrowse(true);
        await loadMemo(first);
      }
      toast.success(t('Memo-Imported'));
    } catch (error) {
      toast.error(t('Memo-Import-Failed', { error: String(error) }));
    }
  }, [loadMemo, refreshList, saveNow, setBrowse, t]);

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
        setBrowse(true);
        if (next) await loadMemo(next);
        else {
          syncCount('');
          writeContent('');
          await renderPreview('');
          setLoading(false);
        }
      }
      toast.success(t('Memo-Deleted'));
    } catch (error) {
      toast.error(t('Memo-Delete-Failed', { error: String(error) }));
    } finally {
      setPendingRemove(null);
    }
  }, [
    loadMemo,
    pendingRemove,
    refreshList,
    renderPreview,
    setBrowse,
    syncCount,
    t,
    writeContent,
  ]);

  // 搜索只在前端过滤：备忘录是本地文件，条数有限，没必要为此往返后端
  const keyword = query.trim().toLowerCase();
  const filtered = keyword
    ? memos.filter(
        (memo) =>
          memo.name.toLowerCase().includes(keyword) ||
          // excerpt 是后端新加的字段，旧数据 / 旧进程可能给 undefined
          (memo.excerpt ?? '').toLowerCase().includes(keyword),
      )
    : memos;

  return (
    <div className='flex h-full min-h-0 gap-3'>
      {/* 左栏：标题 + 搜索 + 摘要列表 + 底部状态。卡片走和收藏夹同一套玻璃底
          （bg-card/70 + backdrop-blur），壁纸透上来才跟主题一致 */}
      <aside className='flex min-h-0 w-32 shrink-0 flex-col rounded-lg border border-border/50 bg-card/70 backdrop-blur-xl'>
        <div className='flex h-10 items-center gap-1 px-2'>
          <span className='truncate text-xs font-semibold'>
            {t('Memo-Title')}
          </span>
          <span className='ml-auto flex shrink-0 gap-0.5'>
            <Button
              size='icon'
              variant='ghost'
              className='size-6'
              title={t('Memo-Import')}
              onClick={() => void importFiles()}
            >
              <FolderUp className='size-3.5' aria-hidden='true' />
            </Button>
            <Button
              size='icon'
              variant='ghost'
              className='size-6'
              title={t('Memo-New')}
              onClick={() => void createMemo()}
            >
              <FilePlus2 className='size-3.5' aria-hidden='true' />
            </Button>
          </span>
        </div>

        <div className='relative px-2 pb-1.5'>
          <Search
            className='pointer-events-none absolute top-1/2 left-4 size-3.5 -translate-y-1/2 text-muted-foreground/70'
            aria-hidden='true'
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Memo-Search')}
            aria-label={t('Memo-Search')}
            className='h-7 w-full rounded-md bg-background/70 pr-2 pl-7 text-xs outline-none placeholder:text-muted-foreground/70 focus:ring-1 focus:ring-border'
          />
        </div>

        <nav className='min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5'>
          {filtered.map((memo) => (
            <button
              key={memo.name}
              type='button'
              onClick={() => void selectMemo(memo.name)}
              className={cn(
                'flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left transition-colors',
                'hover:bg-background/60',
                active === memo.name && 'bg-background shadow-sm',
              )}
            >
              <span className='w-full truncate text-xs font-medium'>
                {memo.name}
              </span>
              {memo.excerpt && (
                <span className='line-clamp-2 text-[10px] leading-3.5 text-muted-foreground'>
                  {memo.excerpt}
                </span>
              )}
              <span className='text-[10px] text-muted-foreground/70'>
                {formatTime(memo.updated)}
              </span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className='px-3 py-6 text-center text-xs leading-5 text-muted-foreground'>
              {keyword ? (
                t('Memo-Search-Empty')
              ) : (
                <>
                  {t('Memo-Empty-Title')}
                  <br />
                  {t('Memo-Empty-Hint')}
                </>
              )}
            </div>
          )}
        </nav>

        <div className='flex h-8 shrink-0 items-center justify-between px-2 text-[10px] text-muted-foreground/70'>
          <span>{t('Memo-Count', { count: memos.length })}</span>
          <span className='flex items-center gap-1'>
            {saving && (
              <LoaderCircle
                className='size-3 animate-spin'
                aria-hidden='true'
              />
            )}
            {saving ? t('Memo-Saving') : t('Memo-Saved')}
          </span>
        </div>
      </aside>

      <section className='relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-border/50 bg-card/70 backdrop-blur-xl'>
        <div className='flex h-10 shrink-0 items-center gap-1 px-2'>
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
              className='h-7 min-w-0 flex-1 rounded border border-border/70 bg-background/70 px-1.5 text-xs outline-none focus:border-primary/60'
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
          <span className='flex shrink-0 items-center gap-0.5'>
            {active && (
              <Button
                size='sm'
                variant='ghost'
                className='h-7 gap-1 px-2 text-xs'
                onClick={() => (editing ? setBrowse(true) : enterEdit())}
              >
                <Pencil className='size-3' aria-hidden='true' />
                {editing ? t('Memo-Done') : t('Memo-Edit')}
              </Button>
            )}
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
        <div
          className='memos-editor relative min-h-0 flex-1'
          onClickCapture={handleContentClick}
        >
          {/* 绝对定位撑满父级，编辑器 height:100% 不会因 flex 百分比链失效而塌缩。
              浏览态用 invisible 而不是 hidden：保住盒子的尺寸，vditor 初始化时
              量到的不是 0，进编辑时也不用重排。 */}
          <div
            ref={editorRef}
            className={cn('absolute inset-0', !editing && 'invisible')}
          />
          {/* 查看层：markdown 静态渲染成普通 HTML，文字可以选中复制，不带编辑脚手架。
              className 必须写成常量：Vditor.preview 会自己 add('vditor-reset')，
              而 React 一旦重渲染就会把整个 className 覆盖回去，类没了标题就退回
              Tailwind 重置后的 16px（看着就像没渲染 md）。所以隐藏/淡出改用行内 style。 */}
          <div
            ref={previewRef}
            style={{
              display: editing ? 'none' : undefined,
              opacity: loading ? 0 : 1,
            }}
            className='memos-preview vditor-reset absolute inset-0 overflow-y-auto transition-opacity duration-200'
          />
          {/* 读盘 + 静态渲染期间给个明确反馈，别让人对着白屏等 */}
          {loading && (
            <div
              role='status'
              aria-live='polite'
              className='absolute inset-0 z-10 flex items-center justify-center'
            >
              <span className='flex items-center gap-2 rounded-full border border-border/60 bg-background/90 px-3 py-1.5 text-xs text-muted-foreground shadow-sm'>
                <LoaderCircle
                  className='size-3.5 animate-spin text-muted-foreground/80'
                  aria-hidden='true'
                />
                {t('Memo-Loading')}
              </span>
            </div>
          )}
          {/* 一条备忘录都没有时，右栏也别留纯白（空态提示与左栏同源文案） */}
          {!active && !loading && (
            <div className='absolute inset-0 flex flex-col items-center justify-center gap-1 px-6 text-center text-xs text-muted-foreground'>
              <span className='font-medium'>{t('Memo-Empty-Title')}</span>
              <span className='text-[11px] text-muted-foreground/70'>
                {t('Memo-Empty-Hint')}
              </span>
            </div>
          )}
          {/* 字数药丸：内容由 syncCount 直接写 DOM，React 不参与它的文本更新 */}
          <div
            className={cn(
              'pointer-events-none absolute right-3 bottom-2 rounded-full border border-border/50 bg-background/85 px-2 py-0.5 text-[10px] text-muted-foreground/80 transition-opacity',
              active ? 'opacity-100' : 'opacity-0',
            )}
          >
            <span ref={countRef} />
          </div>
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
