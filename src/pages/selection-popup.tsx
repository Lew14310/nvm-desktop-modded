/**
 * 系统级划词小窗（独立透明窗口 /selection-popup）。
 * Windows 端全局钩子在别的软件里选中词后，通过 `nvmd-selection-text` 事件把
 * 选中的文字与屏幕坐标传进来；这里复用离线词典算出结果，量好卡片尺寸后
 * 交给 Rust 把窗口无焦点地摆到光标旁边。点击条目由 Rust 写剪贴板，避免
 * 非激活窗口调 navigator.clipboard 被拒绝。
 *
 * 卡片底部固定带「交给我吧」：即使没有翻译结果也能把选中的内容交给本地 AI
 * 回答。点击后小窗钉在原地并展开 AI 面板，拖动标题栏可移动，Esc 关闭。
 */
import { invoke } from '@tauri-apps/api/core';
import { emit, listen, type Event } from '@tauri-apps/api/event';
import {
  ArrowUp,
  Check,
  Copy,
  FileText,
  GripHorizontal,
  LoaderCircle,
  NotebookPen,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MarkdownView } from '@/components/markdown-view';
import { SelectionResultCard } from '@/components/selection-result-card';
import { translateSelectionWithEngine } from '@/lib/bergamot-engine';
import { loadCommentPrefs } from '@/lib/comment-prefs';
import {
  buildLocalLlmMessages,
  getLlmModelStatus,
  LOCAL_LLM_PARAMS,
  localLlmFetch,
  type LlmChatMessage,
} from '@/lib/llm-engine';
import {
  canEngineSelection,
  MAX_SELECTION_LENGTH,
  translateSelection,
  type SelectionTranslation,
} from '@/lib/selection-translate';
import {
  loadZhEnDictionary,
  subscribeZhEnDictionaryChange,
  type ZhEnDictionary,
} from '@/lib/zh-en-dict';
import { memoSave } from '@/services/cmds';
import { isTauriRuntime } from '@/services/pty';

const SELECTION_EVENT = 'nvmd-selection-text';
const POPUP_CLOSE_EVENT = 'nvmd-selection-popup-close';
const POPUP_PAD = 8;
const MAX_AI_ANSWER_CHARS = 4000;

/** 备忘录文件名：Windows 不允许冒号，时间改用点并带毫秒，避免同秒连点互相覆盖 */
function memoName(ms: number): string {
  const d = new Date(ms);
  const p = (n: number, width = 2) => String(n).padStart(width, '0');
  return `划词 ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

type SelectionPayload = { id: number; text: string; x: number; y: number };

type PopupState = {
  id: number;
  x: number;
  y: number;
  text: string;
  result: SelectionTranslation | null;
  translating: boolean;
  pinned: boolean;
};

type AiPhase = 'idle' | 'loading' | 'streaming' | 'done' | 'error';

type AiTurn = { role: 'user' | 'assistant'; content: string };

type AiState = {
  phase: AiPhase;
  answer: string;
  error: string;
  /** 本地大模型还没导入（不是请求出错） */
  unavailable: boolean;
  /** 已完成的对话（首轮回答 + 追问与回复），当前流式内容仍在 answer 里 */
  thread: AiTurn[];
};

const EMPTY_AI: AiState = {
  phase: 'idle',
  answer: '',
  error: '',
  unavailable: false,
  thread: [],
};

/** 面板用途：交给我吧问答 / 选中代码生成注释 */
type AiMode = 'qa' | 'comment';

const hideWindow = () => {
  void invoke('selection_popup_hide').catch(() => {});
};

/** 选中的是问句就回答，否则解释这段内容；英文提问模型会自然用英文答 */
function buildSelectionPrompt(text: string): string {
  const trimmed = text.trim();
  const isQuestion =
    /[?？]\s*$/.test(trimmed) ||
    /(吗|呢|么|如何|怎么|怎样|为什么|是什么)[？?]?\s*$/.test(trimmed);
  return isQuestion
    ? `请回答下面这个问题，条理清晰、直接给结论：\n\n${trimmed}`
    : `请解释下面这段选中的内容，直接给出要点和结论：\n\n${trimmed}`;
}

/** 注释模式专用系统提示：固定 用途 / 参数 / 返回值 / 逻辑 / 用户信息 五类，缺一不可 */
const COMMENT_SYSTEM_PROMPT =
  '你是代码注释生成助手。严格按照用户指定的注释语法与字段顺序，只输出一个可以直接粘贴到代码里的完整注释块；' +
  '注释必须包含用途、参数、返回值、逻辑、用户信息五类，缺一不可；没有参数写无参数占位，没有返回值写无返回值占位。' +
  '用户信息一律按用户消息里给出的值输出；示例中的张三、邮箱和示例公司只是占位，绝对不能照抄。' +
  '不要输出 Markdown、加粗标题、代码围栏、原代码或任何解释文字。';
/** 注释可能较长（多参数 + 逻辑 + 说明），放宽生成上限避免输出在半途被截断而缺少收尾 */
const COMMENT_MAX_TOKENS = 512;
/** 选中代码送进提示词的上限字数：给上下文和输出留够空间，超出只截前段 */
const COMMENT_CODE_CHARS = 3000;

/** 注释目标语言：按选中代码自动识别，选用对应注释语法与模板 */
type CommentLang = 'js' | 'python' | 'java' | 'sql' | 'shell' | 'css' | 'html';

const COMMENT_LANG_NAME: Record<CommentLang, string> = {
  js: 'JavaScript / TypeScript',
  python: 'Python',
  java: 'Java',
  sql: 'SQL',
  shell: 'Shell',
  css: 'CSS',
  html: 'HTML / Vue 模板',
};

/** 每种语言的命中特征：命中条数最多的语言胜出，平票或全不命中按 JavaScript 处理 */
const LANG_PATTERNS: ReadonlyArray<readonly [CommentLang, readonly RegExp[]]> =
  [
    [
      'python',
      [
        /^\s*(?:async\s+)?def\s+\w+\s*\([^)]*\)\s*(?:->[^:]+)?\s*:/m,
        /^\s*class\s+\w+(?:\([^)]*\))?\s*:\s*$/m,
        /\bself\b/,
        /^\s*(?:from\s+[\w.]+\s+import|import\s+[\w.]+(?:\s+as\s+\w+)?)\b/m,
        /\b(?:None|True|False)\b/,
        /"""|'''/,
        /\bprint\s*\(/,
      ],
    ],
    [
      'java',
      [
        /\b(?:public|private|protected)\s+(?:static\s+)?(?:final\s+)?(?:synchronized\s+)?[\w<>[\], ?]+\s+\w+\s*\([^)]*\)\s*(?:throws\s+[\w, ]+)?\s*\{/,
        /\b(?:public|private|protected)\s+(?:abstract\s+|final\s+|static\s+)*class\s+\w+/,
        /\bSystem\.(?:out|err)\./,
        /@Override\b/,
        /^\s*package\s+[\w.]+\s*;/m,
        /^\s*import\s+java\./m,
        /\b(?:String|Integer|Long|Boolean|List|Map)<[^>]+>/,
      ],
    ],
    [
      'sql',
      [
        /^\s*(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(?:TABLE|VIEW|INDEX|DATABASE)|ALTER\s+TABLE|DROP\s+(?:TABLE|VIEW|INDEX))\b/im,
        /\bFROM\s+[`"\w.]/i,
        /\bWHERE\s+[`"\w.]/i,
        /\b(?:GROUP\s+BY|ORDER\s+BY|LEFT\s+JOIN|INNER\s+JOIN|LIMIT\s+\d+)\b/i,
      ],
    ],
    [
      'shell',
      [
        /^#!.*\b(?:sh|bash|zsh)\b/m,
        /^\s*(?:echo\b|printf\b|export\s+\w+=|sudo\s+\w+|chmod\s+\w+|fi\b|done\b|esac\b)/m,
        /\$\{?\w+\}?|\$\(/,
      ],
    ],
    [
      'html',
      [
        /^\s*<!DOCTYPE\s+html/im,
        /^\s*<(?:template|div|section|header|footer|main|nav|ul|li|table|form|button|input|span|p|a|img|h[1-6])\b[^>]*>/im,
        /<\/(?:template|div|section|header|footer|main|nav|ul|li|table|form|button|span|p|a|h[1-6])>/i,
      ],
    ],
    [
      'css',
      [
        /^\s*[.#]?[\w-]+(?::(?:hover|focus|active|before|after)|\s+[.#]?[\w-]+)?\s*\{[^}]*[\w-]+\s*:\s*[^;}]+;/m,
        /@(?:media|keyframes|import|supports|font-face)\b/,
        /\b(?:display\s*:\s*(?:flex|grid|block|none)|margin|padding|color)\s*:[^;]+;/i,
      ],
    ],
    [
      'js',
      [
        /\bfunction\b/,
        /=>/,
        /\b(?:const|let|var)\s+\w+\s*=/,
        /\b(?:export|import)\b/,
        /\bconsole\.\w+\(/,
        /\basync\s+\w+\s*\(/,
        /\$\{[^}]+\}/,
        /\b(?:interface|type|enum)\s+\w+/,
        /\.(?:map|filter|forEach|reduce|then|catch|find|some)\(/,
        /<\/?[A-Z][\w]*[\s>]/,
      ],
    ],
  ];

/** 根据选中的代码猜测语言，决定生成 JSDoc / Javadoc / docstring / 行注释 */
function detectCommentLang(text: string): CommentLang {
  let best: CommentLang = 'js';
  let bestScore = 0;
  for (const [lang, patterns] of LANG_PATTERNS) {
    let score = 0;
    for (const pattern of patterns) {
      if (pattern.test(text)) score += 1;
    }
    // JS 是兜底语言：平票时也归给 JS（模板字符串里的 ${x} 不能把 JS 抢去 Shell）
    if (
      score > bestScore ||
      (lang === 'js' && score === bestScore && score > 0)
    ) {
      best = lang;
      bestScore = score;
    }
  }
  return best;
}

/** 非 JSDoc 语言统一的五类中文字段行，按目标语言套上对应注释符 */
function wrapLabeledLines(lines: readonly string[], lang: CommentLang): string {
  if (lang === 'python') return ['"""', ...lines, '"""'].join('\n');
  if (lang === 'sql') {
    return lines.map((line) => (line.trim() ? `-- ${line}` : '--')).join('\n');
  }
  if (lang === 'shell') {
    return lines.map((line) => (line.trim() ? `# ${line}` : '#')).join('\n');
  }
  if (lang === 'css') {
    return [
      '/*',
      ...lines.map((line) => (line.trim() ? ` * ${line}` : ' *')),
      ' */',
    ].join('\n');
  }
  if (lang === 'html') return ['<!--', ...lines, '-->'].join('\n');
  return lines.join('\n');
}

/** 把选中的方法 / 代码交给 AI 生成对应语言的完整注释，并按设置带上用户名、邮箱等注释头信息 */
function buildCommentPrompt(
  text: string,
  lang: CommentLang = detectCommentLang(text),
): string {
  const prefs = loadCommentPrefs();
  const author = prefs.author.trim();
  const email = prefs.email.trim();
  const extra = prefs.extra.trim();
  const code = text.trim().slice(0, COMMENT_CODE_CHARS);

  if (lang === 'js' || lang === 'java') {
    const javadoc = lang === 'java';
    const headerLines = [
      author && ` * @author ${author}`,
      email && ` * @email ${email}`,
      extra && ` * ${extra}`,
    ].filter(Boolean);
    // 格式示例固定用假名「张三」，不沿用设置里的真实姓名
    const example = [
      '/**',
      ' * @description 初始化表单数据并加载考勤组列表',
      javadoc ? ' * @param event 触发事件' : ' * @param {Event} event 触发事件',
      javadoc
        ? ' * @param groupId 考勤组 ID'
        : ' * @param {string} groupId 考勤组 ID',
      javadoc
        ? ' * @return Promise<void> 无返回值'
        : ' * @returns {Promise<void>} 无返回值',
      ' * @logic 1. 校验事件来源；2. 重置表单状态；3. 请求考勤组列表并回填。',
      ' * @author 张三',
      ' * @email zhangsan@example.com',
      ' * 示例科技有限公司',
      ' */',
    ].join('\n');
    const paramRule = javadoc
      ? '2. 参数：每个参数单独一行 @param 参数名 说明；确实没有参数时必须写 @param 无 无参数。'
      : '2. 参数：每个参数单独一行 @param {类型} 参数名 说明，类型根据代码推断；确实没有参数时必须写 @param {void} 无 无参数。';
    const returnRule = javadoc
      ? '3. 返回值：有返回值写 @return 返回类型 说明；没有返回值时必须写 @return void 无返回值。'
      : '3. 返回值：有返回值写 @returns {类型} 说明；没有返回值时必须写 @returns {void} 无返回值。';
    return [
      `请为下面选中的 ${javadoc ? 'Java' : 'JavaScript / TypeScript'} 方法生成一段可以直接粘贴在方法上方的完整 ${javadoc ? 'Javadoc' : 'JSDoc'} 注释。`,
      '注释必须包含以下五类信息，缺一不可，并且按这个顺序排列：',
      '1. 用途：@description 一句话说明方法做什么。',
      paramRule,
      returnRule,
      '4. 逻辑：@logic 按执行顺序概述实现步骤与关键分支（判断、循环、异步请求、异常处理等），可写成 1. 2. 3. 步骤。',
      headerLines.length
        ? `5. 用户信息：@logic 之后必须原样保留以下信息行，不得改写或省略：\n${headerLines.join('\n')}`
        : '5. 用户信息：未配置时写 @author 未填写 与 @email 未填写，不要照抄示例里的张三或邮箱。',
      '格式要求：',
      '- 第一行必须是 /**，最后一行必须是 */，首尾都不能省略；中间每一行都以 " * " 开头。',
      '- 不要用 **用途** 这类加粗中文小标题，不要输出 Markdown、代码围栏、原代码或解释寒暄。',
      `输出格式示例（仅参考结构与标签顺序，内容按选中代码填写；张三、zhangsan@example.com、示例科技有限公司都是占位，不要照抄）：\n${example}`,
      `选中的代码：\n${code}`,
    ].join('\n\n');
  }

  const styleRule: Record<Exclude<CommentLang, 'js' | 'java'>, string> = {
    python:
      'docstring：用三引号 """ 包裹，首尾三引号各占一行；参数可缩进分行写「名称 (类型)：说明」',
    sql: '每条注释行以 "-- " 开头',
    shell: '每条注释行以 "# " 开头',
    css: '块注释 /* ... */ 包裹，中间每行以 " * " 开头',
    html: 'HTML 注释 <!-- ... --> 包裹',
  };
  const exampleLines = [
    '用途：初始化表单数据并加载考勤组列表',
    ...(lang === 'python'
      ? [
          '参数：',
          '    event (Event)：触发事件',
          '    groupId (string)：考勤组 ID',
        ]
      : ['参数：event (Event) 触发事件；groupId (string) 考勤组 ID']),
    '返回值：Promise<void> 无返回值',
    ...(lang === 'python'
      ? [
          '逻辑：',
          '    1. 校验事件来源；2. 重置表单状态；3. 请求考勤组列表并回填。',
        ]
      : ['逻辑：1. 校验事件来源；2. 重置表单状态；3. 请求考勤组列表并回填。']),
    '作者：张三',
    '邮箱：zhangsan@example.com',
    '示例科技有限公司',
  ];
  const userLines = [
    author && `作者：${author}`,
    email && `邮箱：${email}`,
    extra,
  ].filter(Boolean);
  return [
    `请为下面选中的 ${COMMENT_LANG_NAME[lang]} 生成一段可以直接粘贴到代码里的完整注释${lang === 'python' ? '（放在方法下方作 docstring）' : lang === 'css' || lang === 'html' ? '' : '（放在语句上方）'}。`,
    `注释格式：${styleRule[lang]}。`,
    '注释必须包含以下五类信息，缺一不可，并且按这个顺序排列：',
    '1. 用途：以「用途：」开头一句话说明这段代码做什么。',
    '2. 参数：以「参数：」开头逐个说明参数（名称、类型、含义）；确实没有参数时必须写「参数：无参数」。',
    '3. 返回值：以「返回值：」开头说明返回结果与类型；没有返回值时必须写「返回值：无返回值」。',
    '4. 逻辑：以「逻辑：」开头按执行顺序概述实现步骤与关键分支（判断、循环、异步请求、异常处理等），可写成 1. 2. 3. 步骤。',
    userLines.length
      ? `5. 用户信息：逻辑之后必须原样保留以下信息行，不得改写或省略：\n${userLines.join('\n')}`
      : '5. 用户信息：未配置时写「作者：未填写」与「邮箱：未填写」，不要照抄示例里的张三或邮箱。',
    '格式要求：',
    '- 只输出注释本身：不要用 **用途** 这类加粗中文小标题，不要输出 Markdown、代码围栏、原代码或解释寒暄。',
    `输出格式示例（仅参考结构与格式，内容按选中代码填写；张三、zhangsan@example.com、示例科技有限公司都是占位，不要照抄）：\n${wrapLabeledLines(exampleLines, lang)}`,
    `选中的代码：\n${code}`,
  ].join('\n\n');
}

/**
 * 把模型输出规整成完整合法的 JSDoc / Javadoc 注释块：剥掉代码围栏 / 前后说明文字 / Markdown 加粗，
 * 统一成 `/** ... *\/` 包裹、每行 ` * ` 开头，确保展示和复制的注释都带首尾且用 @description。
 * `finalize` 为 true（回答已完成 / 复制时）再补齐模型漏掉的标签占位与用户信息，避免流式过程中来回跳动。
 */
function normalizeJsDoc(
  raw: string,
  finalize: boolean,
  lang: 'js' | 'java',
): string {
  let text = raw.replace(/\r\n?/g, '\n').trim();
  if (!text) return '';
  // 去掉 Markdown 代码围栏行（模型常把注释包在 ```js ... ``` 里）
  text = text
    .split('\n')
    .filter((line) => !/^\s*```/.test(line))
    .join('\n')
    .trim();
  // 只保留 /** 开头到 */ 结尾之间的内容，模型加的前后说明直接丢弃
  const open = text.indexOf('/**');
  if (open >= 0) text = text.slice(open);
  const close = text.lastIndexOf('*/');
  if (close >= 0) {
    text = text.slice(0, close + 2);
  } else {
    // 没写 /** 时丢掉「以下是注释：」之类的开场白
    const opening = text.split('\n');
    while (
      opening.length &&
      /^\s*(?:以下|下面|这是|生成|注释|JSDoc|Javadoc)/i.test(opening[0]) &&
      /[:：]\s*$/.test(opening[0])
    ) {
      opening.shift();
    }
    text = opening.join('\n').trim();
  }
  const body = text.replace(/^\/\*\*?/, '').replace(/\*\/$/, '');
  let lines = body
    .split('\n')
    .map((line) => {
      let value = line.trim();
      if (/^\*\s+/.test(value)) value = value.replace(/^\*\s+/, '');
      else if (/^\*(?=@)/.test(value)) value = value.slice(1);
      else if (value === '*') value = '';
      // **用途**：xxx 这类中文小标题改成 @description，其余残留的 Markdown 加粗去掉
      return (
        value
          .replace(
            /^\*\*(用途|功能|描述|说明)\*\*\s*[:：]?\s*/,
            '@description ',
          )
          .replace(/^\*\*(参数|入参)\*\*\s*[:：]?\s*/, '@param ')
          .replace(/^\*\*(返回|返回值|出参)\*\*\s*[:：]?\s*/, '@returns ')
          .replace(/^\*\*(逻辑|实现逻辑|流程)\*\*\s*[:：]?\s*/, '@logic ')
          .replace(/^\*\*(注意|备注)\*\*\s*[:：]?\s*/, '@remarks ')
          .replace(/^\*\*用户信息\*\*\s*[:：]?\s*$/, '')
          // 只去掉成对的 Markdown 加粗；Python 的 **kwargs、glob 的 ** 不能被当成加粗吃掉
          .replace(/\*\*([^*\n]+?)\*\*(?!\w)/g, '$1')
          .trimEnd()
      );
    })
    // 去掉连续空行，首尾空行在下面统一清掉
    .filter(
      (line, index, all) =>
        line !== '' || (all[index - 1] !== undefined && all[index - 1] !== ''),
    );
  while (lines[0] === '') lines.shift();
  while (lines[lines.length - 1] === '') lines.pop();
  if (!lines.length) return '';
  // 第一行既不是标签也不是 @description：把开头连续说明并成 @description
  const firstTag = lines.findIndex((line) => line.startsWith('@'));
  if (firstTag !== 0) {
    const plainEnd = firstTag === -1 ? lines.length : firstTag;
    const plain = lines
      .slice(0, plainEnd)
      .filter(Boolean)
      .join(' ')
      .replace(/^(?:用途|功能|描述|说明)\s*[:：]\s*/, '')
      .trim();
    const rest = lines.slice(plainEnd);
    lines = plain ? [`@description ${plain}`, ...rest] : rest;
  }
  // 标签别名归一：@arg / @argument → @param，@return → @returns，@desc / @summary / @purpose → @description
  const TAG_ALIAS: Record<string, string> = {
    arg: '@param',
    argument: '@param',
    return: '@returns',
    returns: '@returns',
    desc: '@description',
    summary: '@description',
    purpose: '@description',
  };
  lines = lines.map((line) => {
    const matched = line.match(/^@([A-Za-z]+)([\s\S]*)$/);
    if (!matched) return line;
    const tag = TAG_ALIAS[matched[1].toLowerCase()];
    return tag ? `${tag}${matched[2]}`.trimEnd() : line;
  });
  if (finalize) {
    const javadoc = lang === 'java';
    lines = lines.filter((line) => line !== '');
    const hasTag = (tag: string) =>
      lines.some((line) => new RegExp(`^${tag}(?:\\s|$)`).test(line));
    // 五类缺一不可：模型漏写时按固定占位补齐（用途 / 参数 / 返回值 / 逻辑）
    if (!hasTag('@description')) {
      const at = lines.findIndex((line) => line.startsWith('@'));
      const placeholder = '@description 见方法实现';
      if (at >= 0) lines.splice(at, 0, placeholder);
      else lines.unshift(placeholder);
    }
    if (!hasTag('@param')) {
      const at = lines.findIndex((line) =>
        /^@(returns|logic|author|email)\b/.test(line),
      );
      const placeholder = javadoc
        ? '@param 无 无参数'
        : '@param {void} 无 无参数';
      if (at >= 0) lines.splice(at, 0, placeholder);
      else lines.push(placeholder);
    }
    if (!hasTag('@returns')) {
      const at = lines.findIndex((line) =>
        /^@(logic|author|email)\b/.test(line),
      );
      const placeholder = javadoc
        ? '@return void 无返回值'
        : '@returns {void} 无返回值';
      if (at >= 0) lines.splice(at, 0, placeholder);
      else lines.push(placeholder);
    }
    if (!hasTag('@logic')) {
      const at = lines.findIndex((line) => /^@(author|email)\b/.test(line));
      if (at >= 0) lines.splice(at, 0, '@logic 见方法实现');
      else lines.push('@logic 见方法实现');
    }
    // 用户信息以设置为准：模型可能照抄示例里的张三 / 示例公司，一律删掉后按设置值重建到末尾，
    // 未配置时写「未填写」占位，保证五类信息齐全又不把假名写进正式注释
    const prefs = loadCommentPrefs();
    const author = prefs.author.trim();
    const email = prefs.email.trim();
    const extraLines = prefs.extra
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const extraSet = new Set(extraLines);
    lines = lines.filter(
      (line) =>
        !/^@author\b/.test(line) &&
        !/^@email\b/.test(line) &&
        !extraSet.has(line) &&
        !/^示例(?:科技)?有限公司$/.test(line),
    );
    lines.push(`@author ${author || '未填写'}`);
    lines.push(`@email ${email || '未填写'}`);
    lines.push(...extraLines);
  }
  // Javadoc 用单数 @return，JSDoc 用 @returns（内部统一用 @returns 处理）
  const outputLines =
    lang === 'java'
      ? lines.map((line) => line.replace(/^@returns\b/, '@return'))
      : lines;
  const bodyLines = outputLines.map((line) => (line ? ` * ${line}` : ' *'));
  return ['/**', ...bodyLines, ' */'].join('\n');
}

/**
 * 非 JSDoc 语言（Python / SQL / Shell / CSS / HTML）的注释规整：
 * 统一成「用途 / 参数 / 返回值 / 逻辑 / 作者 / 邮箱」五类中文字段行，再按目标语言包上对应注释符。
 * 模型若混用 JSDoc 标签或加粗小标题，这里统一转成中文字段。
 */
function normalizeLabeled(
  raw: string,
  finalize: boolean,
  lang: Exclude<CommentLang, 'js' | 'java'>,
): string {
  let source = raw.replace(/\r\n?/g, '\n').trim();
  if (!source) return '';
  // 模型常加开场白 / 代码围栏：有独立成行的注释开闭标记时，只保留标记之间的注释块
  const rawLines = source.split('\n');
  const openAt = rawLines.findIndex((line) =>
    /^\s*(?:\/\*\*?|"""|'''|<!--)\s*$/.test(line),
  );
  if (openAt > 0) source = rawLines.slice(openAt).join('\n').trim();
  const blockLines = source.split('\n');
  let closeAt = -1;
  for (let i = blockLines.length - 1; i >= 0; i -= 1) {
    if (/^\s*(?:\*\/|-->|"""|''')\s*$/.test(blockLines[i])) {
      closeAt = i;
      break;
    }
  }
  if (closeAt > 0)
    source = blockLines
      .slice(0, closeAt + 1)
      .join('\n')
      .trim();
  // 没有包裹标记（SQL / Shell）时，去掉开头「以下是注释：」这类引导语；
  // 已经带注释符号或字段标签的行是正文，不能误删
  const prelude = source.split('\n');
  while (
    prelude.length &&
    !/^\s*(?:\/\/|--|#|\/\*|\*|<!--|"""|''')/.test(prelude[0]) &&
    !/^\s*(?:用途|功能|描述|说明|参数|返回值|逻辑|作者|用户名|邮箱)\s*[:：]/.test(
      prelude[0],
    ) &&
    /[:：]\s*$/.test(prelude[0].trim()) &&
    prelude[0].trim().length <= 30
  ) {
    prelude.shift();
  }
  source = prelude.join('\n').trim();
  if (!source) return '';
  /** 剥掉各种注释符号 / 代码围栏（保留缩进，Python 参数与逻辑的分行缩进要靠它） */
  const stripMarker = (line: string): string => {
    const trimmed = line.trim();
    if (!trimmed) return '';
    if (/^(?:\/\*\*?|\*\/|\*|"""|'''|<!--|-->|```.*|~~~.*)$/.test(trimmed)) {
      return '';
    }
    return line
      .replace(/\s+$/, '')
      .replace(/^\s*(?:\/\/|--|#)\s?/, '')
      .replace(/^\s*\/\*+\s?/, '')
      .replace(/^\s*\*\s+/, '')
      .replace(/^\s*\*(?=@)/, '')
      .replace(/^\s*<!--\s?/, '')
      .replace(/^\s*(?:"""|''')\s?/, '')
      .replace(/\s*(?:"""|'''|-->|\*\/)\s*$/, '')
      .replace(/\s+$/, '');
  };
  const convertLine = (line: string): string => {
    let value = stripMarker(line);
    // 先去加粗小标题，再处理 JSDoc 风格标签
    value = value
      .replace(/^\*\*(用途|功能|描述|说明)\*\*\s*[:：]?\s*/, '用途：')
      .replace(/^\*\*(参数|入参)\*\*\s*[:：]?\s*/, '参数：')
      .replace(/^\*\*(返回|返回值|出参)\*\*\s*[:：]?\s*/, '返回值：')
      .replace(/^\*\*(逻辑|实现逻辑|流程)\*\*\s*[:：]?\s*/, '逻辑：')
      .replace(/^\*\*(作者|用户名)\*\*\s*[:：]?\s*/, '作者：')
      .replace(/^\*\*邮箱\*\*\s*[:：]?\s*/, '邮箱：')
      .replace(/^\*\*(?:用户信息|用途说明)\*\*\s*[:：]?\s*$/, '')
      // 只去掉成对的 Markdown 加粗，保留 **kwargs 这类代码写法
      .replace(/\*\*([^*\n]+?)\*\*(?!\w)/g, '$1');
    const tag = value.match(/^@([A-Za-z]+)\s*([\s\S]*)$/);
    if (tag) {
      const name = tag[1].toLowerCase();
      const rest = tag[2].trim();
      if (
        name === 'description' ||
        name === 'desc' ||
        name === 'summary' ||
        name === 'purpose'
      ) {
        value = `用途：${rest}`;
      } else if (name === 'param' || name === 'arg' || name === 'argument') {
        const param = rest.match(/^(?:\{([^}]+)\}\s*)?(\S+)\s*(.*)$/);
        value = param
          ? `参数：${param[2]}${param[1] ? ` (${param[1]})` : ''}${param[3] ? `：${param[3]}` : ''}`
          : `参数：${rest}`;
      } else if (name === 'returns' || name === 'return') {
        const ret = rest.match(/^(?:\{([^}]+)\}\s*)?(.*)$/);
        value =
          `返回值：${ret?.[1] ? `${ret[1]} ` : ''}${ret?.[2] ?? ''}`.trim();
      } else if (name === 'logic') {
        value = `逻辑：${rest}`;
      } else if (name === 'author') {
        value = `作者：${rest}`;
      } else if (name === 'email') {
        value = `邮箱：${rest}`;
      }
    }
    return value.replace(/\s+$/, '');
  };
  let lines = source.split('\n').map(convertLine);
  // 去连续空行与首尾空行（Python 的段落空行保留一个）
  lines = lines.filter(
    (line, index, all) => line !== '' || (index > 0 && all[index - 1] !== ''),
  );
  while (lines[0] === '') lines.shift();
  while (lines[lines.length - 1] === '') lines.pop();
  if (!lines.length) return '';
  if (finalize) {
    lines = lines.filter((line) => line.trim() !== '');
    const hasLabel = (label: string) =>
      lines.some((line) => new RegExp(`^\\s*${label}\\s*[:：]`).test(line));
    const insertBefore = (labels: string[], text: string) => {
      const at = lines.findIndex((line) =>
        labels.some((label) => new RegExp(`^\\s*${label}\\s*[:：]`).test(line)),
      );
      if (at >= 0) lines.splice(at, 0, text);
      else lines.push(text);
    };
    if (!hasLabel('用途')) {
      insertBefore(
        ['参数', '返回值', '逻辑', '作者', '邮箱'],
        '用途：见方法实现',
      );
    }
    if (!hasLabel('参数')) {
      insertBefore(['返回值', '逻辑', '作者', '邮箱'], '参数：无参数');
    }
    if (!hasLabel('返回值')) {
      insertBefore(['逻辑', '作者', '邮箱'], '返回值：无返回值');
    }
    if (!hasLabel('逻辑')) {
      insertBefore(['作者', '邮箱'], '逻辑：见方法实现');
    }
    // 用户信息以设置为准：删除模型可能照抄的示例姓名 / 邮箱 / 公司，再按设置值重建到末尾，
    // 未配置时写「未填写」占位，保证五类信息齐全又不把假名写进正式注释
    const prefs = loadCommentPrefs();
    const author = prefs.author.trim();
    const email = prefs.email.trim();
    const extraLines = prefs.extra
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const extraSet = new Set(extraLines);
    lines = lines.filter(
      (line) =>
        !/^\s*作者\s*[:：]/.test(line) &&
        !/^\s*邮箱\s*[:：]/.test(line) &&
        !extraSet.has(line.trim()) &&
        !/^\s*示例(?:科技)?有限公司\s*$/.test(line),
    );
    lines.push(`作者：${author || '未填写'}`);
    lines.push(`邮箱：${email || '未填写'}`);
    lines.push(...extraLines);
  }
  return wrapLabeledLines(lines, lang);
}

/** 按检测到的语言分发到 JSDoc / Javadoc 或中文字段行规整 */
function normalizeComment(
  raw: string,
  finalize = false,
  lang: CommentLang = 'js',
): string {
  if (lang === 'js' || lang === 'java') {
    return normalizeJsDoc(raw, finalize, lang);
  }
  return normalizeLabeled(raw, finalize, lang);
}

/** 流式读本地 llama-server 的 SSE；返回 unavailable 表示模型未导入 */
async function streamLocalAi(
  messages: ReadonlyArray<LlmChatMessage>,
  signal: AbortSignal,
  onDelta: (answer: string) => void,
  mode: AiMode = 'qa',
): Promise<'done' | 'unavailable'> {
  const status = await getLlmModelStatus();
  if (signal.aborted) return 'done';
  if (!status.installed) return 'unavailable';
  const commenting = mode === 'comment';
  const response = await localLlmFetch('http://127.0.0.1/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...LOCAL_LLM_PARAMS,
      ...(commenting ? { max_tokens: COMMENT_MAX_TOKENS } : {}),
      messages: buildLocalLlmMessages(
        messages,
        '',
        commenting
          ? {
              system: COMMENT_SYSTEM_PROMPT,
              latestChars: 6000,
              historyChars: 4200,
            }
          : undefined,
      ),
    }),
    signal,
  });
  const reader = response.body?.getReader();
  if (!reader) throw new Error('EMPTY_STREAM');
  const decoder = new TextDecoder();
  let buffer = '';
  let answer = '';
  const consumeLine = (raw: string) => {
    const line = raw.trim();
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    try {
      const parsed = JSON.parse(data) as {
        choices?: Array<{ delta?: { content?: unknown } }>;
      };
      const piece = parsed.choices?.[0]?.delta?.content;
      if (
        typeof piece === 'string' &&
        piece &&
        answer.length < MAX_AI_ANSWER_CHARS
      ) {
        answer = (answer + piece).slice(0, MAX_AI_ANSWER_CHARS);
        onDelta(answer);
      }
    } catch {
      /* 忽略非 JSON 的心跳 / 注释行 */
    }
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) consumeLine(line);
  }
  buffer += decoder.decode();
  if (buffer) consumeLine(buffer);
  return 'done';
}

export const Component: React.FC = () => {
  const { t } = useTranslation();
  const [popup, setPopup] = useState<PopupState | null>(null);
  const [ai, setAi] = useState<AiState>(EMPTY_AI);
  const [copied, setCopied] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState('');
  const [aiMode, setAiMode] = useState<AiMode>('qa');
  const [commentLang, setCommentLang] = useState<CommentLang>('js');
  const [commentCopied, setCommentCopied] = useState(false);
  const [memoState, setMemoState] = useState<'idle' | 'saved' | 'error'>(
    'idle',
  );
  const memoTimerRef = useRef<number | null>(null);
  const memoSavingRef = useRef(false);
  const dictRef = useRef<ZhEnDictionary | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const aliveRef = useRef(true);
  const activeIdRef = useRef(0);
  const pinnedRef = useRef(false);
  const aiAbortRef = useRef<AbortController | null>(null);
  const historyRef = useRef<LlmChatMessage[]>([]);
  const hideTimerRef = useRef<number | null>(null);
  const aiBusy = ai.phase === 'loading' || ai.phase === 'streaming';

  useEffect(() => {
    aliveRef.current = true;
    const clearHideTimer = () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
    const abortAi = () => {
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
      historyRef.current = [];
      setFollowUp('');
      setAiMode('qa');
      setCommentLang('js');
      setCommentCopied(false);
      setMemoState('idle');
      if (memoTimerRef.current !== null) {
        window.clearTimeout(memoTimerRef.current);
        memoTimerRef.current = null;
      }
      setAi(EMPTY_AI);
    };

    // 词库改为首次真正选中时再加载：完整词库有 60MB，隐藏窗口启动时不该预载
    if (!isTauriRuntime()) {
      return () => {
        aliveRef.current = false;
        clearHideTimer();
        if (memoTimerRef.current !== null) {
          window.clearTimeout(memoTimerRef.current);
          memoTimerRef.current = null;
        }
      };
    }

    const offDictChange = subscribeZhEnDictionaryChange(() => {
      dictRef.current = null;
    });

    const off = listen<SelectionPayload>(
      SELECTION_EVENT,
      (event: Event<SelectionPayload>) => {
        const payload = event.payload;
        if (!payload || typeof payload.text !== 'string') return;
        if (!aliveRef.current) return;
        // 固定态（AI 面板展开）期间新的选区不替换、不收起，只能 Esc / × 关闭
        if (pinnedRef.current) return;
        const id = Number(payload.id) || 0;
        const tooLongForDict =
          Array.from(payload.text).length > MAX_SELECTION_LENGTH;
        activeIdRef.current = id;
        clearHideTimer();
        setCopied(null);
        abortAi();

        const patch = (fields: Partial<PopupState>) => {
          if (!aliveRef.current || id !== activeIdRef.current) return;
          setPopup((prev) =>
            prev && prev.id === id ? { ...prev, ...fields } : prev,
          );
        };
        setPopup({
          id,
          x: payload.x,
          y: payload.y,
          text: payload.text,
          result: null,
          translating: !tooLongForDict,
          pinned: false,
        });
        // 多行 / 长选区不走词典翻译（≤120 字才查词），直接弹卡片交给 AI
        if (tooLongForDict) return;

        const apply = (dict: ZhEnDictionary) => {
          if (!aliveRef.current || id !== activeIdRef.current) return;
          const quick = translateSelection(dict, payload.text);
          if (
            quick?.words.length ||
            (quick && !canEngineSelection(payload.text))
          ) {
            patch({ result: quick, translating: false });
            return;
          }
          if (quick) patch({ result: quick, translating: false });
          // 先摆出词典直译保底；神经引擎译完后原位更新成通顺整句
          void translateSelectionWithEngine(dict, payload.text)
            .then((result) => {
              if (result && (result.sentence?.engine || !quick)) {
                patch({ result, translating: false });
              } else if (!result && !quick) {
                patch({ result: null, translating: false });
              } else {
                patch({ translating: false });
              }
            })
            .catch(() => patch({ translating: false }));
        };

        if (dictRef.current) {
          apply(dictRef.current);
          return;
        }
        void loadZhEnDictionary()
          .then((dict) => {
            dictRef.current = dict;
            apply(dict);
          })
          .catch(() => {
            // 词库加载失败也保留小窗：仍然可以「交给我吧」让 AI 回答
            patch({ translating: false });
          });
      },
    );

    const offClose = listen(POPUP_CLOSE_EVENT, () => {
      if (!aliveRef.current) return;
      pinnedRef.current = false;
      activeIdRef.current = 0;
      abortAi();
      setPopup(null);
      setCopied(null);
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      clearHideTimer();
      pinnedRef.current = false;
      activeIdRef.current = 0;
      abortAi();
      setPopup(null);
      setCopied(null);
      void invoke('selection_popup_drag_arm', { armed: false }).catch(() => {});
      hideWindow();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      aliveRef.current = false;
      pinnedRef.current = false;
      clearHideTimer();
      if (memoTimerRef.current !== null) {
        window.clearTimeout(memoTimerRef.current);
        memoTimerRef.current = null;
      }
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
      window.removeEventListener('keydown', onKeyDown);
      offDictChange();
      void off.then((unlisten) => unlisten());
      void offClose.then((unlisten) => unlisten());
      void invoke('selection_popup_drag_arm', { armed: false }).catch(() => {});
    };
  }, []);

  // 卡片渲染完后量出真实尺寸，把物理像素宽高连同事件 id 交给 Rust 摆窗口。
  // 用 offsetWidth / offsetHeight 而不是 getBoundingClientRect：入场动画的 scale(0.92)
  // 还在进行时 rect 会被缩放偏小，窗口就会被设小、右下被截掉一截
  useEffect(() => {
    if (!popup || !cardRef.current) return;
    const card = cardRef.current;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.ceil((card.offsetWidth + POPUP_PAD * 2) * dpr);
    const height = Math.ceil((card.offsetHeight + POPUP_PAD * 2) * dpr);
    void invoke('selection_popup_present', {
      id: popup.id,
      x: popup.x,
      y: popup.y,
      width,
      height,
      pinned: popup.pinned,
    }).catch(() => {});
  }, [popup]);

  // 对话区始终跟到最底下：流式输出、发出追问、切换新会话都不再停在顶部
  useEffect(() => {
    const el = answerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [ai.thread, ai.answer, ai.phase, ai.unavailable]);

  const finishAndHide = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      setPopup(null);
      setCopied(null);
      hideWindow();
    }, 520);
  };

  const handlePick = async (text: string) => {
    setCopied(text);
    try {
      await invoke('selection_popup_copy', { text });
    } catch {
      /* 复制失败也继续收起 */
    }
    finishAndHide();
  };

  const handleReplace = async (text: string) => {
    if (!popup) return;
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    try {
      await invoke('selection_popup_replace', { text });
    } catch {
      /* 替换失败也收起，避免小窗残留挡视线 */
    }
    setPopup(null);
    setCopied(null);
    hideWindow();
  };

  const armDrag = (armed: boolean) => {
    void invoke('selection_popup_drag_arm', { armed }).catch(() => {});
  };

  /** 发起一轮本地 AI 请求：流式更新当前回答，完成后落入会话记录 */
  const runAi = (
    request: LlmChatMessage[],
    controller: AbortController,
    mode: AiMode,
  ) => {
    setAi((prev) => ({
      ...prev,
      phase: 'loading',
      answer: '',
      error: '',
      unavailable: false,
    }));
    let answer = '';
    void streamLocalAi(
      request,
      controller.signal,
      (next) => {
        answer = next;
        if (!aliveRef.current || aiAbortRef.current !== controller) return;
        setAi((prev) => ({ ...prev, phase: 'streaming', answer: next }));
      },
      mode,
    )
      .then((outcome) => {
        if (!aliveRef.current || aiAbortRef.current !== controller) return;
        aiAbortRef.current = null;
        if (outcome === 'unavailable') {
          setAi((prev) => ({
            ...prev,
            phase: 'error',
            answer: '',
            error: '',
            unavailable: true,
          }));
          return;
        }
        if (!answer) {
          setAi((prev) => ({
            ...prev,
            phase: 'error',
            answer: '',
            error: t('Sel-Ai-Empty'),
          }));
          return;
        }
        historyRef.current = [
          ...request,
          { role: 'assistant', content: answer },
        ];
        setAi((prev) => ({
          ...prev,
          phase: 'done',
          answer: '',
          thread: [...prev.thread, { role: 'assistant', content: answer }],
        }));
      })
      .catch((err: unknown) => {
        if (!aliveRef.current || aiAbortRef.current !== controller) return;
        aiAbortRef.current = null;
        if (err instanceof Error && err.name === 'AbortError') {
          setAi((prev) => ({ ...prev, phase: 'done', answer: '' }));
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        setAi((prev) => ({
          ...prev,
          phase: 'error',
          answer: '',
          error: message,
        }));
      });
  };

  /** 点「交给我吧」：小窗钉在原位置，展开 AI 面板并开始流式回答 */
  const handleAskAi = () => {
    if (!popup || popup.pinned) return;
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    const text = popup.text;
    pinnedRef.current = true;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    historyRef.current = [
      { role: 'user', content: buildSelectionPrompt(text) },
    ];
    setFollowUp('');
    setAiMode('qa');
    setCommentCopied(false);
    setPopup((prev) => (prev ? { ...prev, pinned: true } : prev));
    setAi({ ...EMPTY_AI, phase: 'loading' });
    runAi(historyRef.current, controller, 'qa');
  };

  /** 点「生成注释」：固定小窗，带上注释头基础信息让 AI 只输出注释文本 */
  const handleGenComment = () => {
    if (!popup || popup.pinned) return;
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    const text = popup.text;
    pinnedRef.current = true;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    const lang = detectCommentLang(text);
    historyRef.current = [
      { role: 'user', content: buildCommentPrompt(text, lang) },
    ];
    setFollowUp('');
    setAiMode('comment');
    setCommentLang(lang);
    setCommentCopied(false);
    setPopup((prev) => (prev ? { ...prev, pinned: true } : prev));
    setAi({ ...EMPTY_AI, phase: 'loading' });
    runAi(historyRef.current, controller, 'comment');
  };

  /** 复制生成的注释（按识别语言规整成完整注释块），由 Rust 写入剪贴板 */
  const handleCopyComment = async () => {
    const text = normalizeComment(
      ai.answer ||
        [...ai.thread].reverse().find((turn) => turn.role === 'assistant')
          ?.content ||
        '',
      true,
      commentLang,
    );
    if (!text) return;
    try {
      await invoke('selection_popup_copy', { text });
    } catch {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        /* 复制失败时注释仍在面板里可手动选中 */
      }
    }
    setCommentCopied(true);
    window.setTimeout(() => setCommentCopied(false), 1800);
  };

  /** 选中的文字 / 代码存成一篇备忘录，文件名带时间戳；按钮短暂显示保存结果 */
  const handleSaveMemo = async () => {
    if (!popup || memoSavingRef.current) return;
    memoSavingRef.current = true;
    try {
      await memoSave(memoName(Date.now()), popup.text);
      // 通知已经挂载的备忘录页刷新列表（跨窗口事件）
      void emit('nvmd-memo-changed').catch(() => {});
      setMemoState('saved');
    } catch {
      setMemoState('error');
    } finally {
      memoSavingRef.current = false;
      if (memoTimerRef.current !== null) {
        window.clearTimeout(memoTimerRef.current);
      }
      memoTimerRef.current = window.setTimeout(() => {
        memoTimerRef.current = null;
        setMemoState('idle');
      }, 1800);
    }
  };

  /** 输入框获得焦点时把键盘焦点交给小窗，才能继续打字追问 */
  const focusComposer = () => {
    if (!pinnedRef.current) return;
    void invoke('selection_popup_focus')
      .then(() => inputRef.current?.focus())
      .catch(() => {});
  };

  /** 回答说完后继续追问：带上前面完整会话作为上下文 */
  const sendFollowUp = () => {
    const question = followUp.trim();
    if (!question || aiBusy || ai.unavailable || !pinnedRef.current) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    const request: LlmChatMessage[] = [
      ...historyRef.current,
      { role: 'user', content: question },
    ];
    setFollowUp('');
    setAi((prev) => ({
      ...prev,
      thread: [...prev.thread, { role: 'user', content: question }],
    }));
    runAi(request, controller, aiMode);
  };

  const handleCloseAi = () => {
    pinnedRef.current = false;
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    historyRef.current = [];
    setFollowUp('');
    setAiMode('qa');
    setCommentLang('js');
    setCommentCopied(false);
    setMemoState('idle');
    if (memoTimerRef.current !== null) {
      window.clearTimeout(memoTimerRef.current);
      memoTimerRef.current = null;
    }
    activeIdRef.current = 0;
    setAi(EMPTY_AI);
    setPopup(null);
    setCopied(null);
    armDrag(false);
    hideWindow();
  };

  const commentText =
    aiMode === 'comment'
      ? normalizeComment(
          ai.answer ||
            [...ai.thread].reverse().find((turn) => turn.role === 'assistant')
              ?.content ||
            '',
          ai.phase === 'done',
          commentLang,
        )
      : '';

  return (
    <div className='nvmd-popup-root'>
      {popup &&
        (popup.pinned ? (
          <div
            ref={cardRef}
            className='nvmd-selpop nvmd-selpop-standalone nvmd-selpop-ai'
            role='dialog'
            aria-label={t('Sel-Ai-Title')}
          >
            <div className='nvmd-selpop-ai-head'>
              <div
                className='nvmd-selpop-ai-drag'
                title={t('Sel-Ai-Drag')}
                onPointerEnter={() => armDrag(true)}
                onPointerLeave={() => armDrag(false)}
                onPointerDown={() => armDrag(true)}
                onPointerUp={() => armDrag(false)}
                onPointerCancel={() => armDrag(false)}
              >
                {aiMode === 'comment' ? (
                  <FileText
                    className='nvmd-selpop-ai-icon'
                    aria-hidden='true'
                  />
                ) : (
                  <Sparkles
                    className='nvmd-selpop-ai-icon'
                    aria-hidden='true'
                  />
                )}
                <span className='nvmd-selpop-ai-title'>
                  {t(aiMode === 'comment' ? 'Sel-Comment-Title' : 'Sel-Ai-Ask')}
                </span>
                <GripHorizontal
                  className='nvmd-selpop-ai-grip'
                  aria-hidden='true'
                />
              </div>
              <button
                type='button'
                className='nvmd-selpop-ai-close'
                title={t('Sel-Ai-Close')}
                aria-label={t('Sel-Ai-Close')}
                onClick={handleCloseAi}
              >
                <X className='nvmd-selpop-ai-closeicon' aria-hidden='true' />
              </button>
            </div>
            <div className='nvmd-selpop-ai-question'>
              <span className='nvmd-selpop-ai-qlabel'>
                {t('Sel-Ai-Selected')}
              </span>
              <span className='nvmd-selpop-ai-qtext' title={popup.text}>
                {popup.text}
              </span>
            </div>
            <div ref={answerRef} className='nvmd-selpop-ai-answer'>
              {ai.unavailable ? (
                <div className='nvmd-selpop-ai-error'>
                  <strong>{t('Llm-Not-Installed')}</strong>
                  <span>{t('Llm-Not-Installed-Hint')}</span>
                </div>
              ) : aiMode === 'comment' ? (
                ai.phase === 'error' ? (
                  <div className='nvmd-selpop-ai-error'>
                    {t('Llm-Error-Detail', {
                      error: ai.error || t('Llm-Error'),
                    })}
                  </div>
                ) : commentText ? (
                  <pre className='nvmd-selpop-ai-comment'>{commentText}</pre>
                ) : aiBusy ? (
                  <span className='nvmd-selpop-ai-loading'>
                    <LoaderCircle
                      className='nvmd-selpop-ai-spin'
                      aria-hidden='true'
                    />
                    {t('Sel-Comment-Loading')}
                  </span>
                ) : null
              ) : (
                <>
                  {ai.thread.map((turn, index) => (
                    <div
                      key={`${turn.role}-${index}`}
                      className={`nvmd-selpop-ai-turn is-${turn.role}`}
                    >
                      {turn.role === 'assistant' ? (
                        <MarkdownView
                          content={turn.content}
                          className='nvmd-ai-md'
                        />
                      ) : (
                        turn.content
                      )}
                    </div>
                  ))}
                  {ai.phase === 'error' ? (
                    <div className='nvmd-selpop-ai-error'>
                      {t('Llm-Error-Detail', {
                        error: ai.error || t('Llm-Error'),
                      })}
                    </div>
                  ) : null}
                  {ai.answer ? (
                    <div className='nvmd-selpop-ai-turn is-assistant'>
                      <MarkdownView
                        content={ai.answer}
                        className='nvmd-ai-md'
                        streaming={
                          aiBusy
                            ? {
                                hasNextChunk: true,
                                incompleteMarkdown: 'complete',
                                enableAnimation: false,
                              }
                            : false
                        }
                      />
                      {aiBusy ? (
                        <span
                          className='nvmd-selpop-ai-cursor'
                          aria-hidden='true'
                        />
                      ) : null}
                    </div>
                  ) : aiBusy ? (
                    <span className='nvmd-selpop-ai-loading'>
                      <LoaderCircle
                        className='nvmd-selpop-ai-spin'
                        aria-hidden='true'
                      />
                      {t('Sel-Ai-Loading')}
                    </span>
                  ) : null}
                </>
              )}
            </div>
            {!ai.unavailable &&
              (aiMode === 'comment' ? (
                <div className='nvmd-selpop-comment-foot'>
                  <button
                    type='button'
                    className='nvmd-selpop-ai-btn'
                    disabled={!commentText || aiBusy}
                    onClick={() => void handleCopyComment()}
                  >
                    {commentCopied ? (
                      <Check
                        className='nvmd-selpop-ai-btnicon'
                        aria-hidden='true'
                      />
                    ) : (
                      <Copy
                        className='nvmd-selpop-ai-btnicon'
                        aria-hidden='true'
                      />
                    )}
                    <span>
                      {t(
                        commentCopied
                          ? 'Sel-Comment-Copied'
                          : 'Sel-Comment-Copy',
                      )}
                    </span>
                  </button>
                </div>
              ) : (
                <form
                  className='nvmd-selpop-ai-compose'
                  onSubmit={(event) => {
                    event.preventDefault();
                    sendFollowUp();
                  }}
                >
                  <input
                    ref={inputRef}
                    className='nvmd-selpop-ai-input'
                    value={followUp}
                    placeholder={t('Sel-Ai-Follow-Placeholder')}
                    aria-label={t('Sel-Ai-Follow-Placeholder')}
                    autoComplete='off'
                    spellCheck={false}
                    disabled={aiBusy}
                    onChange={(event) => setFollowUp(event.target.value)}
                    onPointerDown={focusComposer}
                    onFocus={focusComposer}
                  />
                  <button
                    type='submit'
                    className='nvmd-selpop-ai-send'
                    title={t('Sel-Ai-Send')}
                    aria-label={t('Sel-Ai-Send')}
                    disabled={aiBusy || !followUp.trim()}
                  >
                    <ArrowUp
                      className='nvmd-selpop-ai-sendicon'
                      aria-hidden='true'
                    />
                  </button>
                </form>
              ))}
          </div>
        ) : (
          <SelectionResultCard
            result={popup.result}
            sourceText={popup.text}
            placeholder={
              popup.translating ? t('Sel-Trans-Loading') : t('Sel-Ai-No-Result')
            }
            copied={copied}
            cardRef={cardRef}
            className='nvmd-selpop-standalone'
            onPick={(target) => void handlePick(target)}
            onReplace={(target) => void handleReplace(target)}
            footer={
              <div className='nvmd-selpop-foot'>
                <button
                  type='button'
                  className='nvmd-selpop-ai-btn'
                  onClick={handleAskAi}
                >
                  <Sparkles
                    className='nvmd-selpop-ai-btnicon'
                    aria-hidden='true'
                  />
                  <span>{t('Sel-Ai-Ask')}</span>
                </button>
                <button
                  type='button'
                  className='nvmd-selpop-ai-btn'
                  onClick={handleGenComment}
                >
                  <FileText
                    className='nvmd-selpop-ai-btnicon'
                    aria-hidden='true'
                  />
                  <span>{t('Sel-Comment-Ask')}</span>
                </button>
                <button
                  type='button'
                  className='nvmd-selpop-ai-btn'
                  onClick={() => void handleSaveMemo()}
                >
                  {memoState === 'saved' ? (
                    <Check
                      className='nvmd-selpop-ai-btnicon'
                      aria-hidden='true'
                    />
                  ) : (
                    <NotebookPen
                      className='nvmd-selpop-ai-btnicon'
                      aria-hidden='true'
                    />
                  )}
                  <span>
                    {memoState === 'saved'
                      ? t('Sel-Memo-Saved')
                      : memoState === 'error'
                        ? t('Sel-Memo-Failed')
                        : t('Sel-Memo-Save')}
                  </span>
                </button>
              </div>
            }
          />
        ))}
    </div>
  );
};
