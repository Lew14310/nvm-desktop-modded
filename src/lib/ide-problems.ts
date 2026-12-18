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
