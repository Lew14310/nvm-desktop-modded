/**
 * HTML → Markdown。
 *
 * 只做「把网页/富文本片段搬到 Markdown 里」这件事，因此刻意不支持
 * 需要额外语义的东西（自定义组件、iframe、表单控件）；不认识的内联元素
 * 就透传它的文字，不认识的块元素就当普通块拼。
 */

const SKIP_TAGS = new Set([
  'script',
  'style',
  'head',
  'meta',
  'link',
  'title',
  'noscript',
  'template',
]);

/** 这些标签本身不产生文字，但块级上下文要换行 */
const BLOCK_TAGS = new Set([
  'address',
  'article',
  'aside',
  'body',
  'dd',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'ul',
  'blockquote',
  'details',
  'summary',
]);

const isBlock = (element: Element): boolean =>
  BLOCK_TAGS.has(element.tagName.toLowerCase());

const collapse = (text: string): string => text.replaceAll(/\s+/g, ' ');

/**
 * 把元素的所有子节点转成 markdown 片段。
 *
 * 块级子元素两侧要留换行边界，否则 `<blockquote><p>a</p><p>b</p></blockquote>`
 * 会被拼成「ab」——这是最容易漏的一处。
 */
function childrenToMarkdown(element: Element, options: Options): string {
  const gap = options.separator ?? '\n\n';
  let out = '';
  for (const child of element.childNodes) {
    const isBlockChild = child.nodeType === 1 && isBlock(child as Element);
    const piece = toMarkdown(child, options);
    if (!isBlockChild) {
      out += piece;
      continue;
    }
    if (out && !out.endsWith('\n')) out += '\n';
    out += piece;
    if (piece) out += gap;
  }
  return out;
}

interface Options {
  /** 处在 pre 里：保留空白、不再转义 */
  preserve?: boolean;
  /** 列表缩进层级 */
  depth?: number;
  /** 块级子元素之间的分隔：列表项里用单换行（松列表会断开缩进），其余用空行 */
  separator?: '\n' | '\n\n';
}

/** 行内元素：产出单行文本 */
function inline(element: Element, options: Options): string {
  const tag = element.tagName.toLowerCase();
  switch (tag) {
    case 'br': {
      return '  \n';
    }
    case 'strong':
    case 'b': {
      const inner = childrenToMarkdown(element, options).trim();
      return inner ? `**${inner}**` : '';
    }
    case 'em':
    case 'i': {
      const inner = childrenToMarkdown(element, options).trim();
      return inner ? `*${inner}*` : '';
    }
    case 'del':
    case 's':
    case 'strike': {
      const inner = childrenToMarkdown(element, options).trim();
      return inner ? `~~${inner}~~` : '';
    }
    case 'code': {
      const raw = element.textContent ?? '';
      if (!raw) return '';
      // 反引号数量要比内容里最长的一串还多一个
      const runs = /`+/g;
      const longest = Math.max(
        0,
        ...[...raw.matchAll(runs)].map((hit) => hit[0].length),
      );
      const fence = '`'.repeat(longest + 1);
      const padded =
        raw.startsWith('`') || raw.endsWith('`') ? ` ${raw} ` : raw;
      return `${fence}${padded}${fence}`;
    }
    case 'a': {
      const href = element.getAttribute('href') ?? '';
      const inner = childrenToMarkdown(element, options).trim() || href;
      if (!href || href.startsWith('javascript:')) return inner;
      return `[${inner}](${href})`;
    }
    case 'img': {
      const src = element.getAttribute('src') ?? '';
      if (!src) return '';
      const alt = element.getAttribute('alt') ?? '';
      const title = element.getAttribute('title');
      return `![${alt}](${src}${title ? ` "${title}"` : ''})`;
    }
    case 'sup': {
      const inner = childrenToMarkdown(element, options).trim();
      return inner ? `^${inner}` : '';
    }
    case 'mark': {
      const inner = childrenToMarkdown(element, options).trim();
      return inner ? `==${inner}==` : '';
    }
    default: {
      return childrenToMarkdown(element, options);
    }
  }
}

/** 引用块每一行都要带 >，空行写成单个 > 才是合法块引用 */
const quoteLines = (text: string): string =>
  text
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n');

function tableToMarkdown(table: Element, options: Options): string {
  const rows = [...table.querySelectorAll('tr')];
  if (!rows.length) return '';
  const cellsOf = (row: Element): string[] =>
    [...row.children].map(
      (cell) => collapse(childrenToMarkdown(cell, options)).trim() || ' ',
    );
  const matrix = rows.map(cellsOf);
  const width = Math.max(...matrix.map((cells) => cells.length));
  const normalized = matrix.map((cells) => [
    ...cells,
    ...Array.from({ length: width - cells.length }, () => ' '),
  ]);
  const [header, ...body] = normalized;
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
    ...body.map((cells) => `| ${cells.join(' | ')} |`),
  ];
  return lines.join('\n');
}

function listToMarkdown(list: Element, options: Options): string {
  const ordered = list.tagName.toLowerCase() === 'ol';
  const depth = options.depth ?? 0;
  const lead = '  '.repeat(depth);
  const items = [...list.children].filter(
    (child) => child.tagName.toLowerCase() === 'li',
  );
  const lines = items.map((item, index) => {
    const marker = ordered ? `${index + 1}. ` : '- ';
    const inner = childrenToMarkdown(item, {
      ...options,
      depth: depth + 1,
      separator: '\n',
    }).trim();
    const bodyLines = inner.split('\n').filter((line) => line !== '');
    const [first = '', ...rest] = bodyLines;
    // 续行对齐到文字起点；已经有缩进的（嵌套列表）别再叠一层
    const continuation = rest
      .map((line) =>
        line.startsWith(' ')
          ? `${lead}${line}`
          : `${lead}${' '.repeat(marker.length)}${line}`,
      )
      .join('\n');
    return `${lead}${marker}${first}${continuation ? `\n${continuation}` : ''}`;
  });
  return lines.join('\n');
}

function block(element: Element, options: Options): string {
  const tag = element.tagName.toLowerCase();
  const depth = options.depth ?? 0;
  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = Number(tag.slice(1));
      const text = collapse(childrenToMarkdown(element, options)).trim();
      return text ? `${'#'.repeat(level)} ${text}` : '';
    }
    case 'p': {
      return collapse(childrenToMarkdown(element, options)).trim();
    }
    case 'hr': {
      return '---';
    }
    case 'pre': {
      const code = element.querySelector('code');
      const source = (code ?? element).textContent ?? '';
      const language =
        /language-([\w-]+)/.exec((code ?? element).className)?.[1] ?? '';
      return `\`\`\`${language}\n${source.replace(/\n$/, '')}\n\`\`\``;
    }
    case 'blockquote': {
      const inner = childrenToMarkdown(element, options).trim();
      return inner ? quoteLines(inner) : '';
    }
    case 'ul':
    case 'ol': {
      return listToMarkdown(element, options);
    }
    case 'table': {
      return tableToMarkdown(element, options);
    }
    case 'img':
    case 'a':
    case 'code':
    case 'strong':
    case 'em':
    case 'b':
    case 'i':
    case 'del':
    case 's':
    case 'span':
    case 'mark':
    case 'sup':
    case 'sub': {
      return inline(element, options).trim();
    }
    case 'dl': {
      const parts: string[] = [];
      for (const child of element.children) {
        const childTag = child.tagName.toLowerCase();
        if (childTag === 'dt')
          parts.push(
            `**${collapse(childrenToMarkdown(child, options)).trim()}**`,
          );
        if (childTag === 'dd')
          parts.push(
            `: ${collapse(childrenToMarkdown(child, options)).trim()}`,
          );
      }
      return parts.join('\n');
    }
    case 'summary': {
      return `**${collapse(childrenToMarkdown(element, options)).trim()}**`;
    }
    default: {
      // 不认识的块：如果里面还套着块，递归拼；否则当段落
      const hasBlockChild = [...element.children].some(isBlock);
      if (hasBlockChild)
        return childrenToMarkdown(element, { ...options, depth });
      const text = collapse(childrenToMarkdown(element, options)).trim();
      return text ? `${text}` : '';
    }
  }
}

function toMarkdown(node: Node, options: Options): string {
  if (node.nodeType === 3) {
    const text = node.nodeValue ?? '';
    return options.preserve ? text : collapse(text);
  }
  if (node.nodeType !== 1) return '';
  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (SKIP_TAGS.has(tag)) return '';
  if (isBlock(element)) return block(element, options);
  return inline(element, options);
}

/** 把一个 DOM 子树转成 markdown 文本 */
export function elementToMarkdown(element: Element): string {
  const chunks: string[] = [];
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 1 && isBlock(child as Element)) {
        chunks.push(block(child as Element, {}));
      } else {
        const inlineText = toMarkdown(child, {});
        if (inlineText.trim()) chunks.push(inlineText.trim());
      }
    }
  };
  walk(element);
  return chunks
    .filter(Boolean)
    .join('\n\n')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim();
}

/** HTML 字符串 → Markdown。传入的片段可以不合规范，浏览器解析器会兜住 */
export function htmlToMarkdown(html: string): string {
  const source = html.trim();
  if (!source) return '';
  const parsed = new DOMParser().parseFromString(source, 'text/html');
  return elementToMarkdown(parsed.body);
}

/** 判断一段文本「看起来是 HTML」，用来决定要不要显示转换按钮 */
export function looksLikeHtml(text: string): boolean {
  return /<\/?[a-z][\w-]*(?:\s[^>]*)?>/i.test(text);
}

/**
 * 整理 Markdown：去行尾空白、把连续空行压成一个、结尾留且留一个换行。
 * 不碰缩进和换行语义（两个空格断行是 Markdown 的语法，不能顺手删）。
 */
export function normalizeMarkdown(text: string): string {
  const lines = text
    .replaceAll(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      // 行尾两个空格是 Markdown 的硬换行，别删；其余的尾巴都清掉
      const hardBreak = / {2,}$/.test(line);
      const trimmed = line.replaceAll(/[ \t]+$/g, '');
      return hardBreak ? `${trimmed}  ` : trimmed;
    });
  return `${lines
    .join('\n')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim()}\n`;
}
