/**
 * GitLens 精简版：当前行尾内联 blame（作者 · 日期 · 提交摘要），悬停查看完整提交信息。
 * 数据来自后端 `web_ide_git_blame`（git blame --line-porcelain），按文件缓存并在过期后静默刷新。
 */
import * as monaco from 'monaco-editor';

import i18n from '@/services/i18n';
import { webIdeGitBlame, type WebIdeGitBlameLine } from '@/services/cmds';

import type { IdeEditorFeature } from './ide-editor-features';
import { ideModelPath } from './ide-workspace-context';

const CACHE_TTL_MS = 20_000;
const SUMMARY_LIMIT = 44;

type BlameEntry = {
  at: number;
  lines: Map<number, WebIdeGitBlameLine>;
};

function pad2(value: number) {
  return String(value).padStart(2, '0');
}

function formatDate(epochSeconds: number): string {
  if (!epochSeconds) return '';
  const date = new Date(epochSeconds * 1000);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function truncate(text: string, limit: number): string {
  const value = text.trim();
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

function inlineText(entry: WebIdeGitBlameLine): string {
  if (entry.uncommitted) return i18n.t('WebIde-Blame-Uncommitted');
  const parts = [entry.author || 'unknown'];
  const date = formatDate(entry.authorTime);
  if (date) parts.push(date);
  if (entry.summary) parts.push(truncate(entry.summary, SUMMARY_LIMIT));
  return parts.join(' · ');
}

function hoverMarkdown(entry: WebIdeGitBlameLine): string {
  if (entry.uncommitted) {
    return `**${i18n.t('WebIde-Blame-Uncommitted')}**`;
  }
  const lines = [
    `**${entry.author || 'unknown'}**${entry.shortHash ? ` · \`${entry.shortHash}\`` : ''}`,
  ];
  const date = formatDate(entry.authorTime);
  if (date) lines.push(date);
  if (entry.summary) lines.push('', entry.summary);
  return lines.join('\n');
}

export const gitBlameFeature: IdeEditorFeature = {
  id: 'gitlens',
  attach(editor, ctx) {
    const decorations = editor.createDecorationsCollection([]);
    const cache = new Map<string, BlameEntry>();
    let disposed = false;
    let lastPath: string | null = null;
    // 当前已渲染的注解（路径 + 行 + 文本），相同则不再重建装饰，避免每次光标移动都移除/重加注入文本导致闪动
    let renderedKey: string | null = null;
    let loadingPath: string | null = null;
    let raf = 0;
    let pendingTimer: ReturnType<typeof setTimeout> | null = null;

    const clear = () => {
      renderedKey = null;
      decorations.set([]);
    };

    function fetchBlame(path: string) {
      if (loadingPath === path) return;
      const root = ctx.getRoot();
      if (!root) return;
      loadingPath = path;
      void webIdeGitBlame(root, path)
        .then((lines) => {
          if (disposed) return;
          const map = new Map<number, WebIdeGitBlameLine>();
          for (const item of lines) map.set(item.line, item);
          cache.set(path, { at: Date.now(), lines: map });
        })
        .catch(() => {
          cache.set(path, { at: Date.now(), lines: new Map() });
        })
        .finally(() => {
          if (loadingPath === path) loadingPath = null;
          if (!disposed) schedule();
        });
    }

    function update() {
      if (disposed) return;
      const model = editor.getModel();
      const position = editor.getPosition();
      if (!model || !position) {
        clear();
        return;
      }
      const path = ideModelPath(model);
      if (!path) {
        clear();
        lastPath = null;
        return;
      }
      if (path !== lastPath) {
        lastPath = path;
        clear();
      }
      let cached = cache.get(path);
      if (!cached) {
        fetchBlame(path);
        clear();
        return;
      }
      if (Date.now() - cached.at > CACHE_TTL_MS && loadingPath !== path) {
        fetchBlame(path);
      }
      const blame = cached.lines.get(position.lineNumber);
      if (!blame) {
        clear();
        return;
      }
      const text = inlineText(blame);
      const key = [
        path,
        position.lineNumber,
        text,
        blame.shortHash ?? '',
        blame.summary ?? '',
        blame.authorTime ?? '',
      ].join('\n');
      // 目标未变且装饰仍在（setValue 等整体替换会清空装饰，此时必须重建）才跳过
      if (key === renderedKey && decorations.getRanges().length > 0) return;
      renderedKey = key;
      const endColumn = model.getLineMaxColumn(position.lineNumber);
      decorations.set([
        {
          range: new monaco.Range(
            position.lineNumber,
            endColumn,
            position.lineNumber,
            endColumn,
          ),
          options: {
            // 行尾注入装饰是折叠区间，必须显式允许，否则 Monaco 会把注入文本过滤掉
            showIfCollapsed: true,
            after: {
              content: `  ${text}  `,
              inlineClassName: 'nvmd-git-blame-annotation',
              // 行尾注入文本不能被光标停靠：否则 End / 上下移动 / 规范化会把光标停在 blame 右侧，
              // 看起来像光标跑到了注解后面，且要等下一次刷新才回到代码末尾
              cursorStops: monaco.editor.InjectedTextCursorStops.None,
            },
            hoverMessage: { value: hoverMarkdown(blame) },
          },
        },
      ]);
    }

    function schedule() {
      if (disposed || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        update();
      });
    }

    const cursorSub = editor.onDidChangeCursorPosition(schedule);
    const modelSub = editor.onDidChangeModel(() => {
      lastPath = null;
      renderedKey = null;
      schedule();
    });
    // 停止输入一会儿后静默刷新一次，保存后能尽量反映最新行归属；
    // 保留旧注解直到新结果回来，避免行尾提示先消失再出现
    const contentSub = editor.onDidChangeModelContent(() => {
      if (pendingTimer) clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        const model = editor.getModel();
        const path = ideModelPath(model);
        if (!path) return;
        const cached = cache.get(path);
        if (cached) cached.at = 0;
        fetchBlame(path);
        schedule();
      }, 1200);
    });
    schedule();

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      if (pendingTimer) clearTimeout(pendingTimer);
      cursorSub.dispose();
      modelSub.dispose();
      contentSub.dispose();
      decorations.clear();
      cache.clear();
    };
  },
};
