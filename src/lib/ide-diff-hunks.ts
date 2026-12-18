/**
 * Unified diff 分块解析：为差异面板提供逐块「暂存 / 放弃」。
 * 每个 hunk 保留可重新应用的 patch 文本：文件头 + 该 hunk 原文。
 */

export interface IdeDiffHunk {
  /** 块序号（0 起始） */
  index: number;
  /** hunk 头（@@ -a,b +c,d @@） */
  header: string;
  /** hunk 原文（含头行，以 \n 结尾） */
  patch: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: { kind: 'add' | 'del' | 'context' | 'meta'; text: string }[];
  additions: number;
  deletions: number;
}

export interface IdeParsedDiff {
  /** diff --git / --- / +++ 等文件头（无 hunk 时为空） */
  header: string;
  hunks: IdeDiffHunk[];
  oldPath: string | null;
  newPath: string | null;
}

function stripPrefix(path: string): string {
  const trimmed = path.trim();
  if (trimmed === '/dev/null') return trimmed;
  return trimmed.replace(/^[ab]\//, '');
}

function parseRange(range: string): { start: number; lines: number } {
  const match = /^([+-])(\d+)(?:,(\d+))?/.exec(range);
  const start = match ? Number.parseInt(match[2] ?? '0', 10) : 0;
  const lines =
    match && match[3] !== undefined ? Number.parseInt(match[3], 10) : 1;
  return { start, lines };
}

/** 解析 `git diff` 输出的单个文件 diff；遇到下一个 diff --git 停止 */
export function parseUnifiedDiff(diff: string): IdeParsedDiff {
  const lines = diff.replace(/\r\n/g, '\n').split('\n');
  // 末尾空行由 split 产生，不参与构建
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const headerLines: string[] = [];
  const hunks: IdeDiffHunk[] = [];
  let oldPath: string | null = null;
  let newPath: string | null = null;
  let i = 0;
  for (; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.startsWith('@@')) break;
    headerLines.push(line);
    if (line.startsWith('--- ')) oldPath = stripPrefix(line.slice(4));
    else if (line.startsWith('+++ ')) newPath = stripPrefix(line.slice(4));
  }
  const header = headerLines.length ? `${headerLines.join('\n')}\n` : '';

  while (i < lines.length) {
    const head = lines[i];
    if (head === undefined) break;
    if (!head.startsWith('@@')) {
      i += 1;
      continue;
    }
    const match = /^@@\s+(-\d+(?:,\d+)?)\s+(\+\d+(?:,\d+)?)\s+@@(.*)$/.exec(
      head,
    );
    if (!match) {
      i += 1;
      continue;
    }
    const oldRange = parseRange(match[1] ?? '-0,0');
    const newRange = parseRange(match[2] ?? '+0,0');
    const hunkLines: string[] = [head];
    const parsedLines: IdeDiffHunk['lines'] = [];
    let additions = 0;
    let deletions = 0;
    let j = i + 1;
    while (j < lines.length) {
      const line = lines[j]!;
      if (line.startsWith('@@') || line.startsWith('diff --git ')) break;
      if (line.startsWith('\\')) {
        // `\ No newline at end of file` 归入元信息，仍属于本块 patch
        hunkLines.push(line);
        parsedLines.push({ kind: 'meta', text: line });
        j += 1;
        continue;
      }
      const marker = line[0];
      if (marker === '+') {
        additions += 1;
        parsedLines.push({ kind: 'add', text: line.slice(1) });
      } else if (marker === '-') {
        deletions += 1;
        parsedLines.push({ kind: 'del', text: line.slice(1) });
      } else if (marker === ' ' || line === '') {
        parsedLines.push({ kind: 'context', text: line.slice(1) });
      } else {
        // 非 diff 行（如后续标题）结束当前块
        break;
      }
      hunkLines.push(line);
      j += 1;
    }
    hunks.push({
      index: hunks.length,
      header: head,
      patch: `${header}${hunkLines.join('\n')}\n`,
      oldStart: oldRange.start,
      oldLines: oldRange.lines,
      newStart: newRange.start,
      newLines: newRange.lines,
      lines: parsedLines,
      additions,
      deletions,
    });
    i = j;
  }
  return { header, hunks, oldPath, newPath };
}

/** 把选中的 hunk 拼成可直接 `git apply` 的 patch 文本 */
export function buildHunkPatch(
  parsed: IdeParsedDiff,
  indexes: readonly number[],
): string {
  const picked = new Set(indexes);
  const bodies = parsed.hunks
    .filter((hunk) => picked.has(hunk.index))
    .map((hunk) => hunk.patch.slice(parsed.header.length))
    .join('');
  if (!bodies) return '';
  return `${parsed.header}${bodies}`;
}

/** 解析整份 diff 的所有 hunk（多文件历史详情不常用；取首个文件） */
export function diffStats(parsed: IdeParsedDiff): {
  additions: number;
  deletions: number;
} {
  return parsed.hunks.reduce(
    (sum, hunk) => ({
      additions: sum.additions + hunk.additions,
      deletions: sum.deletions + hunk.deletions,
    }),
    { additions: 0, deletions: 0 },
  );
}
