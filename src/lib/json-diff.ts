/**
 * JSON / 文本对比的核心算法，行为对齐 FeHelper 的「文本/JSON Diff」：
 *
 * - JSON 侧走 JSON Pointer 递归（新增 / 删除 / 修改），路径按 RFC 6901 转义；
 * - 文本侧先剥掉公共前缀与后缀，再对中间段做 LCS，矩阵超过 25 万格时
 *   退化成按行号对位比较（旧版 `MAX_TEXT_DIFF_MATRIX_CELLS` 的同一条线）。
 *
 * 这里不依赖任何编辑器：JSON 侧用 `renderJsonLines` 自己把结构摊成
 * 「一行一条、带 path」的列表，于是「结构化差异 → 高亮哪一行」直接按
 * path 命中，不用像旧版那样再引 json-source-map 做行号映射。
 */

/* ------------------------------ JSON 对比 ------------------------------ */

export type DiffOp = 'add' | 'remove' | 'replace';

export interface DiffEntry {
  op: DiffOp;
  /** JSON Pointer，如 `/data/users/0/name` */
  path: string;
  /** 右侧的值（remove 没有） */
  value?: unknown;
}

export const DIFF_OP_LABELS: Record<DiffOp, string> = {
  add: 'Diff-Op-Add',
  remove: 'Diff-Op-Remove',
  replace: 'Diff-Op-Replace',
};

/** 单个 key 转成一段 JSON Pointer（RFC 6901：`~`→`~0`、`/`→`~1`） */
export const pointerSegment = (key: string) =>
  key.replace(/~/g, '~0').replace(/\//g, '~1');

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object';

/**
 * 递归比较两个已解析的 JSON 值，返回扁平化的差异列表。
 * 类型不同或任一侧不是容器时，整块记一条 `replace`。
 */
export function compareJsonValues(
  left: unknown,
  right: unknown,
  path = '',
): DiffEntry[] {
  if (left === right) return [];

  const leftObject = isPlainObject(left);
  const rightObject = isPlainObject(right);
  if (
    !leftObject ||
    !rightObject ||
    Array.isArray(left) !== Array.isArray(right)
  ) {
    return [{ op: 'replace', path, value: right }];
  }

  const entries: DiffEntry[] = [];
  const child = (key: string) => `${path}/${pointerSegment(key)}`;

  // 反向遍历：删除项排在修改项前面，和旧版的呈现顺序一致
  for (const key of Object.keys(left).reverse()) {
    if (Object.prototype.hasOwnProperty.call(right, key)) {
      entries.push(...compareJsonValues(left[key], right[key], child(key)));
    } else {
      entries.push({ op: 'remove', path: child(key) });
    }
  }
  for (const key of Object.keys(right)) {
    if (!Object.prototype.hasOwnProperty.call(left, key)) {
      entries.push({ op: 'add', path: child(key), value: right[key] });
    }
  }
  return entries;
}

/** 路径自身或任一祖先命中，就算这条被改动（新增的整棵子树要一起高亮） */
export function matchesPath(paths: ReadonlySet<string>, path: string): boolean {
  if (paths.has(path)) return true;
  let cursor = path;
  while (cursor.length) {
    const cut = cursor.lastIndexOf('/');
    if (cut <= 0) return paths.has('');
    cursor = cursor.slice(0, cut);
    if (paths.has(cursor)) return true;
  }
  return false;
}

/* ------------------------------ 文本对比 ------------------------------ */

export interface TextDiffResult {
  leftLines: string[];
  rightLines: string[];
  /** 左侧被改动/删除的行号（0 基） */
  leftChanged: number[];
  /** 右侧新增/改动后的行号（0 基） */
  rightChanged: number[];
  changeCount: number;
  isDifferent: boolean;
  algorithm: 'lcs' | 'position';
}

/** LCS 矩阵格子上限，超了就退化成按位置比较（跟旧版同一个数） */
const MAX_MATRIX_CELLS = 250_000;

export const splitLines = (text: string) =>
  text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

interface RangeDiff {
  leftChanged: number[];
  rightChanged: number[];
  algorithm: 'lcs' | 'position';
}

function compareByPosition(left: string[], right: string[]): RangeDiff {
  const leftChanged: number[] = [];
  const rightChanged: number[] = [];
  const total = Math.max(left.length, right.length);
  for (let index = 0; index < total; index += 1) {
    if (left[index] === right[index]) continue;
    if (index < left.length) leftChanged.push(index);
    if (index < right.length) rightChanged.push(index);
  }
  return { leftChanged, rightChanged, algorithm: 'position' };
}

function compareByLcs(left: string[], right: string[]): RangeDiff {
  if ((left.length + 1) * (right.length + 1) > MAX_MATRIX_CELLS) {
    return compareByPosition(left, right);
  }

  const rows = left.length + 1;
  const columns = right.length + 1;
  const matrix: number[][] = Array.from({ length: rows }, () =>
    Array.from({ length: columns }, () => 0),
  );

  for (let row = left.length - 1; row >= 0; row -= 1) {
    for (let column = right.length - 1; column >= 0; column -= 1) {
      matrix[row][column] =
        left[row] === right[column]
          ? matrix[row + 1][column + 1] + 1
          : Math.max(matrix[row + 1][column], matrix[row][column + 1]);
    }
  }

  const leftChanged: number[] = [];
  const rightChanged: number[] = [];
  let row = 0;
  let column = 0;
  while (row < left.length && column < right.length) {
    if (left[row] === right[column]) {
      row += 1;
      column += 1;
    } else if (matrix[row + 1][column] >= matrix[row][column + 1]) {
      leftChanged.push(row);
      row += 1;
    } else {
      rightChanged.push(column);
      column += 1;
    }
  }
  while (row < left.length) {
    leftChanged.push(row);
    row += 1;
  }
  while (column < right.length) {
    rightChanged.push(column);
    column += 1;
  }

  return { leftChanged, rightChanged, algorithm: 'lcs' };
}

/** 按行对比两段文本；返回两侧的行与需要标红的行号 */
export function compareTextLines(
  leftText: string,
  rightText: string,
): TextDiffResult {
  const leftLines = splitLines(leftText);
  const rightLines = splitLines(rightText);

  let head = 0;
  while (
    head < leftLines.length &&
    head < rightLines.length &&
    leftLines[head] === rightLines[head]
  ) {
    head += 1;
  }

  let leftEnd = leftLines.length;
  let rightEnd = rightLines.length;
  while (
    leftEnd > head &&
    rightEnd > head &&
    leftLines[leftEnd - 1] === rightLines[rightEnd - 1]
  ) {
    leftEnd -= 1;
    rightEnd -= 1;
  }

  const middle = compareByLcs(
    leftLines.slice(head, leftEnd),
    rightLines.slice(head, rightEnd),
  );
  const leftChanged = middle.leftChanged.map((index) => index + head);
  const rightChanged = middle.rightChanged.map((index) => index + head);

  return {
    leftLines,
    rightLines,
    leftChanged,
    rightChanged,
    changeCount: Math.max(leftChanged.length, rightChanged.length),
    isDifferent: leftChanged.length > 0 || rightChanged.length > 0,
    algorithm: middle.algorithm,
  };
}

/* --------------------------- 结构化 JSON 行渲染 --------------------------- */

export interface JsonLine {
  /** 该行对应的 JSON Pointer；容器开/闭行用容器自身的 path */
  path: string;
  depth: number;
  /** 不含缩进的行内容（已带行尾逗号） */
  text: string;
  /** 是否是可展开的容器行 */
  bracket: boolean;
}

interface JsonNode {
  path: string;
  depth: number;
  text: string;
  close?: string;
  children?: JsonNode[];
}

function buildNode(
  value: unknown,
  path: string,
  depth: number,
  key: string | null,
): JsonNode {
  const prefix = key === null ? '' : `${JSON.stringify(key)}: `;

  if (value === null || typeof value !== 'object') {
    return { path, depth, text: `${prefix}${JSON.stringify(value) ?? 'null'}` };
  }

  const isArray = Array.isArray(value);
  const children = isArray
    ? (value as unknown[]).map((item, index) =>
        buildNode(item, `${path}/${index}`, depth + 1, null),
      )
    : Object.entries(value as Record<string, unknown>).map(
        ([entryKey, entryValue]) =>
          buildNode(
            entryValue,
            `${path}/${pointerSegment(entryKey)}`,
            depth + 1,
            entryKey,
          ),
      );

  return {
    path,
    depth,
    text: `${prefix}${isArray ? '[' : '{'}`,
    close: isArray ? ']' : '}',
    children,
  };
}

function flattenNode(node: JsonNode, isLast: boolean, lines: JsonLine[]) {
  const suffix = isLast ? '' : ',';

  if (node.close === undefined) {
    lines.push({
      path: node.path,
      depth: node.depth,
      text: node.text + suffix,
      bracket: false,
    });
    return;
  }
  if (!node.children?.length) {
    lines.push({
      path: node.path,
      depth: node.depth,
      text: node.text + node.close + suffix,
      bracket: false,
    });
    return;
  }

  lines.push({
    path: node.path,
    depth: node.depth,
    text: node.text,
    bracket: true,
  });
  node.children.forEach((child, index) => {
    flattenNode(child, index === node.children!.length - 1, lines);
  });
  lines.push({
    path: node.path,
    depth: node.depth,
    text: `${node.close}${suffix}`,
    bracket: true,
  });
}

/** 把已解析的 JSON 摊成带 path 的代码行，UI 直接按 path 决定高亮 */
export function renderJsonLines(value: unknown): JsonLine[] {
  const lines: JsonLine[] = [];
  flattenNode(buildNode(value, '', 0, null), true, lines);
  return lines;
}

/* ------------------------------ 展示辅助 ------------------------------ */

const MAX_PREVIEW = 180;

export function stringifyValue(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return String(value);
  }
}

/** 摘要里的值预览：字符串原样、其余转 JSON，超长截断 */
export function previewValue(value: unknown): string {
  const text = stringifyValue(value);
  return text.length > MAX_PREVIEW
    ? `${text.slice(0, MAX_PREVIEW - 3)}...`
    : text;
}

/** 从 JSON.parse 的报错里抠出行列，给用户更准的位置 */
export function jsonErrorPosition(
  text: string,
  error: unknown,
): { line: number; column: number } | null {
  const message = error instanceof Error ? error.message : String(error);
  const explicit = /line (\d+) column (\d+)/i.exec(message);
  if (explicit)
    return { line: Number(explicit[1]), column: Number(explicit[2]) };

  const positioned = /position (\d+)/i.exec(message);
  if (!positioned) return null;
  const offset = Math.min(Number(positioned[1]), text.length);
  const before = text.slice(0, offset);
  const line = before.split('\n').length;
  return { line, column: offset - before.lastIndexOf('\n') };
}
