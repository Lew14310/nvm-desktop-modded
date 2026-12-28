import './index.css';

import {
  Bold,
  Code,
  Download,
  FilePlus2,
  FolderUp,
  Heading2,
  Italic,
  Link2,
  List,
  LoaderCircle,
  Pencil,
  Quote,
  Search,
  Trash2,
} from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { open as openExternal } from '@tauri-apps/plugin-shell';
import type { ComponentProps as XMarkdownComponentProps } from '@ant-design/x-markdown';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { MarkdownView } from '@/components/markdown-view';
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

/** 与后端 memo.rs 白名单一致，导入对话框一次列出全部可导入后缀 */
const MEMO_EXTENSIONS = [
  'md',
  'markdown',
  'tsx',
  'ts',
  'jsx',
  'js',
  'css',
  'html',
  'vue',
  'json',
  'yaml',
  'yml',
];

/** 非 Markdown 后缀一律按代码模式展示（语法高亮 + 语言标签 + 复制） */
const CODE_EXTENSIONS = new Set(
  MEMO_EXTENSIONS.filter((ext) => ext !== 'md' && ext !== 'markdown'),
);

/** 拆出主名与后缀；后缀作为独立不收缩项，长文件名也不会被折叠掉 */
function splitMemoName(name: string | null): [string, string] {
  if (!name) return ['', ''];
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
}

function memoLang(name: string | null): string | null {
  const [, ext] = splitMemoName(name);
  const lang = ext.slice(1).toLowerCase();
  return CODE_EXTENSIONS.has(lang) ? lang : null;
}

/** 用比正文内最长反引号串更长一格的围栏包住源码，避免代码里的 ``` 提前闭合 */
function wrapCode(content: string, lang: string): string {
  const runs = content.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}${lang}\n${content}\n${fence}`;
}

function MemoName({ name }: { name: string | null }) {
  const [stem, ext] = splitMemoName(name);
  return (
    <span className='flex w-full min-w-0 items-baseline'>
      <span className='min-w-0 truncate'>{stem}</span>
      {ext && <span className='shrink-0 text-muted-foreground'>{ext}</span>}
    </span>
  );
}

/** 只有 http(s)/mailto 交给系统浏览器。javascript:、相对路径这类不往外开，
 *  但点击依然要拦下——webview 里放行默认行为会把整个应用导航走。 */
const EXTERNAL_LINK = /^(https?:\/\/|mailto:)/i;

type Pending = { name: string; content: string };

/** 备忘录里的外链渲染成真实 <a>，点击由 handleContentClick 统一拦到系统浏览器 */
const MEMO_MARKDOWN_COMPONENTS = {
  a: (props: XMarkdownComponentProps) => {
    const href = (props as { href?: unknown }).href;
    return (
      <a
        href={typeof href === 'string' ? href : undefined}
        className='nvmd-ai-link'
      >
        {props.children}
      </a>
    );
  },
};

export const Component: React.FC = () => {
  const { t } = useTranslation();
  const [memos, setMemos] = useState<Nvmd.MemoItem[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** 正文还在读盘，右栏先显示「加载中」，别让用户对着白屏发呆 */
  const [loading, setLoading] = useState(true);
  /** 本地过滤，纯前端匹配名字与摘要，不碰磁盘 */
  const [query, setQuery] = useState('');
  /** inline rename state for the editor header */
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  /** 浏览态：进来先只读，只有头部「编辑」按钮能切到编辑 */
  const [editing, setEditing] = useState(false);
  /** 当前备忘录正文（源码），编辑与 XMarkdown 预览共用这一份 */
  const [content, setContent] = useState('');
  const renameCancelledRef = useRef(false);
  const editingRef = useRef(false);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  /** 连点两条备忘录时，只有最后一次读取的结果可以写进编辑器 */
  const loadSeq = useRef(0);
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
    (value: string) => {
      const name = activeRef.current;
      if (!name) return;
      pendingRef.current = { name, content: value };
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => void saveNow(), SAVE_DELAY);
    },
    [saveNow],
  );

  /** 浏览 / 编辑态切换 */
  const setBrowse = useCallback((browse: boolean) => {
    editingRef.current = !browse;
    setEditing(!browse);
  }, []);

  const loadMemo = useCallback(
    async (name: string) => {
      const seq = ++loadSeq.current;
      setLoading(true);
      let text: string;
      try {
        text = await memoRead(name);
      } catch (error) {
        if (seq === loadSeq.current) setLoading(false);
        toast.error(t('Memo-Read-Failed', { error: String(error) }));
        return;
      }
      // 还没读完用户就切到别的备忘录了，这批内容作废（loading 交给新的那次收尾）
      if (seq !== loadSeq.current) return;
      setContent(text);
      if (seq === loadSeq.current) setLoading(false);
    },
    [t],
  );

  const selectMemo = useCallback(
    async (name: string) => {
      if (name === activeRef.current) return;
      await saveNow();
      activeRef.current = name;
      setActive(name);
      setBrowse(true);
      // 先清掉旧正文，避免查看层闪一下上一条
      setContent('');
      await loadMemo(name);
    },
    [loadMemo, saveNow, setBrowse],
  );

  /** 只有头部「编辑」按钮走这里；正文区的点击一律不切编辑 */
  const enterEdit = useCallback(() => {
    if (editingRef.current || !activeRef.current) return;
    setBrowse(false);
    window.requestAnimationFrame(() => sourceRef.current?.focus());
  }, [setBrowse]);

  /** 围绕选区插入 Markdown 语法，保留光标位置 */
  const insertFormat = useCallback(
    (before: string, after: string, placeholder: string) => {
      const el = sourceRef.current;
      if (!el) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = content.slice(start, end) || placeholder;
      const next =
        content.slice(0, start) +
        before +
        selected +
        after +
        content.slice(end);
      setContent(next);
      scheduleSave(next);
      window.requestAnimationFrame(() => {
        el.focus();
        const selStart = start + before.length;
        el.setSelectionRange(selStart, selStart + selected.length);
      });
    },
    [content, scheduleSave],
  );

  /** 正文里的链接：一律拦在 webview 外面，http(s)/mailto 交给默认浏览器 */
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

  useEffect(() => {
    let cancelled = false;
    memoList()
      .then((list) => {
        if (cancelled) return;
        setMemos(list);
        // 进页面直接打开最新一条：右侧空着等于让人多点一下
        const first = list[0]?.name;
        if (first && !activeRef.current) {
          activeRef.current = first;
          setActive(first);
          void loadMemo(first);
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

  // 划词小窗里「存备忘录」等其他窗口写入后，刷新左栏列表
  useEffect(() => {
    const off = listen('nvmd-memo-changed', () => {
      void refreshList().catch(() => {});
    });
    return () => {
      void off.then((unlisten) => unlisten());
    };
  }, [refreshList]);

  // 离开页面时也把还没落盘的编辑存下来
  useEffect(
    () => () => {
      if (pendingRef.current) {
        const { name, content: text } = pendingRef.current;
        pendingRef.current = null;
        void memoSave(name, text);
      }
    },
    [],
  );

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
      const draft = `# ${name}\n\n`;
      setContent(draft);
      // 新建就是来写字的，直接进编辑态
      setBrowse(false);
      setLoading(false);
      window.requestAnimationFrame(() => sourceRef.current?.focus());
    } catch (error) {
      toast.error(t('Memo-New-Failed', { error: String(error) }));
    }
  }, [refreshList, saveNow, setBrowse, t, uniqueName]);

  const startRename = useCallback(() => {
    const name = activeRef.current;
    if (!name) return;
    renameCancelledRef.current = false;
    // 后缀固定显示在输入框右侧，只编辑主名，不会误改后缀
    setDraftName(splitMemoName(name)[0]);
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
      filters: [{ name: t('Memo-Import-Filter'), extensions: MEMO_EXTENSIONS }],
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
    // name 已带后缀（.md / .vue / .tsx ...），导出时直接沿用，不再拼 .md
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [content]);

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
          setContent('');
          setLoading(false);
        }
      }
      toast.success(t('Memo-Deleted'));
    } catch (error) {
      toast.error(t('Memo-Delete-Failed', { error: String(error) }));
    } finally {
      setPendingRemove(null);
    }
  }, [loadMemo, pendingRemove, refreshList, setBrowse, t]);

  /** 代码文件按代码块高亮展示，普通 md 走 XMarkdown 富文本预览 */
  const codeLang = memoLang(active);
  const [, activeExt] = splitMemoName(active);
  const previewContent = codeLang ? wrapCode(content, codeLang) : content;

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

  const formatTools = [
    {
      key: 'heading',
      icon: Heading2,
      label: 'Memo-Fmt-Heading',
      before: '## ',
      after: '',
      placeholder: t('Memo-Fmt-Heading'),
    },
    {
      key: 'bold',
      icon: Bold,
      label: 'Memo-Fmt-Bold',
      before: '**',
      after: '**',
      placeholder: t('Memo-Fmt-Bold'),
    },
    {
      key: 'italic',
      icon: Italic,
      label: 'Memo-Fmt-Italic',
      before: '*',
      after: '*',
      placeholder: t('Memo-Fmt-Italic'),
    },
    {
      key: 'code',
      icon: Code,
      label: 'Memo-Fmt-Code',
      before: '```\n',
      after: '\n```',
      placeholder: 'code',
    },
    {
      key: 'list',
      icon: List,
      label: 'Memo-Fmt-List',
      before: '- ',
      after: '',
      placeholder: t('Memo-Fmt-List'),
    },
    {
      key: 'quote',
      icon: Quote,
      label: 'Memo-Fmt-Quote',
      before: '> ',
      after: '',
      placeholder: t('Memo-Fmt-Quote'),
    },
    {
      key: 'link',
      icon: Link2,
      label: 'Memo-Fmt-Link',
      before: '[',
      after: '](https://)',
      placeholder: t('Memo-Fmt-Link'),
    },
  ];

  return (
    <div className='flex h-full min-h-0 gap-3'>
      {/* 左栏：标题 + 搜索 + 摘要列表 + 底部状态。卡片走和收藏夹同一套玻璃底
          （bg-card/70 + backdrop-blur），壁纸透上来才跟主题一致 */}
      <aside className='nvmd-panel-card flex min-h-0 w-48 shrink-0 flex-col'>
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
              style={{
                marginTop: '8px',
              }}
              className={cn(
                'flex w-full flex-col gap-0.5 px-2 py-1.5 text-left',
                active === memo.name
                  ? 'nvmd-node-card is-current'
                  : 'nvmd-node-card',
              )}
            >
              <MemoName name={memo.name} />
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

      <section className='nvmd-panel-card relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'>
        <div className='flex h-10 shrink-0 items-center gap-1 px-2'>
          {renaming ? (
            <div className='flex min-w-0 flex-1 items-center gap-1'>
              <input
                autoFocus
                value={draftName}
                aria-label={t('Memo-Name-Label')}
                onChange={(event) => setDraftName(event.currentTarget.value)}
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
              {activeExt && (
                <span className='shrink-0 text-xs text-muted-foreground'>
                  {activeExt}
                </span>
              )}
            </div>
          ) : (
            <button
              type='button'
              disabled={!active}
              title={active ? t('Memo-Rename-Tip') : undefined}
              onClick={startRename}
              className='group -ml-0.5 flex min-w-0 flex-1 items-center gap-1 rounded px-1 py-0.5 text-left text-xs font-medium transition-colors hover:bg-muted/60 disabled:cursor-default disabled:hover:bg-transparent'
            >
              <MemoName name={active ?? t('Memo-None')} />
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

        {/* 编辑态的快捷格式工具栏（代码模式不插入 Markdown 语法，只保留提示） */}
        {editing && active ? (
          <div className='memos-tools flex h-8 shrink-0 items-center gap-0.5 px-2'>
            {!codeLang &&
              formatTools.map(
                ({ key, icon: Icon, label, before, after, placeholder }) => (
                  <button
                    key={key}
                    type='button'
                    className='memos-tool-btn'
                    title={t(label)}
                    aria-label={t(label)}
                    onClick={() => insertFormat(before, after, placeholder)}
                  >
                    <Icon className='size-3.5' aria-hidden='true' />
                  </button>
                ),
              )}
            <span className='memos-tools-hint ml-auto'>
              {t(codeLang ? 'Memo-Code-Preview' : 'Memo-Live-Preview')}
            </span>
          </div>
        ) : null}

        <div
          className='memos-body relative flex min-h-0 flex-1'
          onClickCapture={handleContentClick}
        >
          {/* 编辑态：左源码 + 右实时 XMarkdown 预览 */}
          {editing ? (
            <textarea
              ref={sourceRef}
              value={content}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setContent(value);
                scheduleSave(value);
              }}
              placeholder={t('Memo-Placeholder')}
              spellCheck={false}
              className='memos-source min-h-0 min-w-0 flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none'
            />
          ) : null}
          {/* 查看态全宽、编辑态右半实时预览：都走 XMarkdown + CodeHighlighter；
              代码文件包成单个围栏代码块，直接走语法高亮与复制 */}
          <div
            ref={previewRef}
            className={cn(
              'memos-preview min-h-0 min-w-0 flex-1 overflow-y-auto',
              editing && 'memos-preview-split',
            )}
          >
            {content ? (
              <MarkdownView
                content={previewContent}
                className='nvmd-ai-md memos-md'
                components={MEMO_MARKDOWN_COMPONENTS}
              />
            ) : null}
          </div>

          {/* 读盘期间给个明确反馈，别让人对着白屏等 */}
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
          {/* 字数药丸 */}
          <div
            className={cn(
              'pointer-events-none absolute right-3 bottom-2 rounded-full border border-border/50 bg-background/85 px-2 py-0.5 text-[10px] text-muted-foreground/80 transition-opacity',
              active ? 'opacity-100' : 'opacity-0',
            )}
          >
            {t('Memo-Chars', { count: content.length })}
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
