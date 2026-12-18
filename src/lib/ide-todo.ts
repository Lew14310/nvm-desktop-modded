/**
 * TODO / FIXME 面板的纯函数：从搜索命中的行预览里解析关键词与说明，
 * 并按文件分组。不碰文件系统，便于单测。
 */

export type IdeTodoKind = 'TODO' | 'FIXME' | 'HACK' | 'NOTE' | 'XXX';

export const IDE_TODO_KINDS: IdeTodoKind[] = [
  'TODO',
  'FIXME',
  'HACK',
  'NOTE',
  'XXX',
];

export interface IdeTodoItem {
  path: string;
  name: string;
  line: number;
  /** 关键词在该行文本里的 1 起始列；后端命中只有去空白预览时固定为 1 */
  column: number;
  kind: IdeTodoKind;
  /** 关键词之后剩余的说明文本（已去掉常见注释收尾） */
  text: string;
}

export interface IdeTodoGroup {
  path: string;
  name: string;
  items: IdeTodoItem[];
}

// 关键词后可跟 `(负责人)` / `[标签]`（内容不能为空，避免把 `todo()` 之类代码函数当待办），
// 再跟冒号 / 短横线 / 空白 / 行尾；与中间件和 Rust 侧的扫描口径保持一致
const TODO_PATTERN =
  /\b(TODO|FIXME|HACK|NOTE|XXX)\b(?:\s*(?:\([^)\]\s][^)\]]*\)|\[[^)\]\s][^)\]]*\]))?(?:\s*[:：-]\s*|\s+|$)(.*)$/i;

/** 解析单行文本，找出第一个 TODO 类关键词；没有返回 null */
export function parseTodoLine(
  line: string,
): { kind: IdeTodoKind; column: number; text: string } | null {
  const match = TODO_PATTERN.exec(line);
  if (!match || match.index === undefined) return null;
  const kind = (match[1] ?? '').toUpperCase() as IdeTodoKind;
  if (!IDE_TODO_KINDS.includes(kind)) return null;
  const text = (match[2] ?? '')
    .trim()
    .replace(/\s*(?:\*\/|-->|\/\/)\s*$/, '')
    .trim()
    .slice(0, 160);
  return { kind, column: match.index + 1, text };
}

/** 解析整段文件文本，返回其中所有 TODO 类条目（按行号升序） */
export function parseTodoItems(
  path: string,
  content: string,
  name = path.split(/[\\/]/).pop() ?? path,
): IdeTodoItem[] {
  const items: IdeTodoItem[] = [];
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const parsed = parseTodoLine(lines[index] ?? '');
    if (!parsed) continue;
    items.push({
      path,
      name,
      line: index + 1,
      column: parsed.column,
      kind: parsed.kind,
      text: parsed.text,
    });
  }
  return items;
}

/** 把后端 `web_ide_todos` 返回的命中（行号 + 预览）转成面板条目 */
export function todoItemsFromHits(
  hits: {
    path: string;
    name: string;
    line: number | null;
    preview: string | null;
  }[],
): IdeTodoItem[] {
  const items: IdeTodoItem[] = [];
  for (const hit of hits) {
    if (hit.line === null || !hit.preview) continue;
    const parsed = parseTodoLine(hit.preview);
    if (!parsed) continue;
    items.push({
      path: hit.path,
      name: hit.name,
      line: hit.line,
      // 预览已去掉行首缩进，按原列跳转会落在行内偏左；统一落到行首更稳妥
      column: 1,
      kind: parsed.kind,
      text: parsed.text,
    });
  }
  return items;
}

/** 按文件路径分组，保持传入顺序（后端已按目录顺序返回） */
export function groupTodoItems(items: IdeTodoItem[]): IdeTodoGroup[] {
  const groups = new Map<string, IdeTodoGroup>();
  for (const item of items) {
    const existing = groups.get(item.path);
    if (existing) {
      existing.items.push(item);
    } else {
      groups.set(item.path, {
        path: item.path,
        name: item.name,
        items: [item],
      });
    }
  }
  return Array.from(groups.values());
}

/** 统计各关键词数量，用于面板顶部汇总 */
export function countTodoKinds(
  items: IdeTodoItem[],
): Record<IdeTodoKind, number> {
  const counts: Record<IdeTodoKind, number> = {
    TODO: 0,
    FIXME: 0,
    HACK: 0,
    NOTE: 0,
    XXX: 0,
  };
  for (const item of items) counts[item.kind] += 1;
  return counts;
}
