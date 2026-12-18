/**
 * 问题面板的数据整理：把 Monaco markers 收集出的扁平列表按文件分组排序。
 */
import { baseName } from './web-ide';

export type IdeProblemSeverity = 'error' | 'warning';

export type IdeProblem = {
  path: string;
  line: number;
  column: number;
  severity: IdeProblemSeverity;
  message: string;
  source: string;
};

export type IdeProblemGroup = {
  path: string;
  name: string;
  items: IdeProblem[];
};

export function sortIdeProblems(items: IdeProblem[]): IdeProblem[] {
  return [...items].sort(
    (a, b) =>
      a.path.localeCompare(b.path) ||
      a.line - b.line ||
      a.column - b.column ||
      a.message.localeCompare(b.message),
  );
}

export function groupIdeProblems(items: IdeProblem[]): IdeProblemGroup[] {
  const groups: IdeProblemGroup[] = [];
  for (const item of sortIdeProblems(items)) {
    const last = groups[groups.length - 1];
    if (last && last.path === item.path) {
      last.items.push(item);
    } else {
      groups.push({
        path: item.path,
        name: baseName(item.path),
        items: [item],
      });
    }
  }
  return groups;
}

export function countIdeProblems(items: IdeProblem[]): {
  errors: number;
  warnings: number;
} {
  let errors = 0;
  let warnings = 0;
  for (const item of items) {
    if (item.severity === 'error') errors += 1;
    else warnings += 1;
  }
  return { errors, warnings };
}

/**
 * 合并「已打开文件的 Monaco markers」与「项目扫描结果」：
 * 已打开文件以实时 markers 为准（项目扫描结果跳过，避免同一问题重复出现），
 * 未打开文件使用项目扫描结果。重复问题按 路径+行列+严重度+消息 去重。
 */
export function mergeIdeProblems(
  openProblems: IdeProblem[],
  scanProblems: IdeProblem[],
  openPaths: ReadonlySet<string>,
): IdeProblem[] {
  const seen = new Set<string>();
  const result: IdeProblem[] = [];
  const push = (item: IdeProblem) => {
    const key = `${item.path}\n${item.line}\n${item.column}\n${item.severity}\n${item.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(item);
  };
  for (const item of openProblems) push(item);
  for (const item of scanProblems) {
    if (openPaths.has(item.path)) continue;
    push(item);
  }
  return result;
}
