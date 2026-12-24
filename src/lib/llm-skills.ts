/**
 * 本地 AI 技能（SKILL.md 风格）：
 * - 上传一个 .md / .txt 技能文件，解析出「名称 / 介绍 / 怎么用 / 示例」
 * - 启用的技能在每次提问前自动拼进系统提示词，让本地 Qwen3.5-4B 按该技能的方式工作
 * - 技能只存本机 localStorage，桌面与网页模式通用；内置 2 个示例可直接体验
 */

import { SKILLS_KEY } from './appearance-prefs';

const STORAGE_KEY = SKILLS_KEY;
const MAX_SKILLS = 20;
const MAX_SKILL_BYTES = 64 * 1024;
/** 本地 CPU 预填充较慢，限制单个技能与总体注入长度 */
const MAX_SKILL_PROMPT_CHARS = 900;
export const MAX_ENABLED_SKILLS = 3;
const MAX_SKILL_PROMPT_TOTAL = 2400;
const SKILL_EXT_RE = /\.(md|markdown|txt)$/i;
const USAGE_HEADING =
  /^(怎么用|使用方法|使用步骤|用法|步骤|如何|usage|how[\s-]?to|steps?)$/i;
const EXAMPLE_HEADING = /^(示例|例子|举例|用例|examples?|e\.g\.?|sample)$/i;

export type LlmSkill = {
  id: string;
  name: string;
  description: string;
  usage: string;
  examples: string;
  fileName: string;
  builtin: boolean;
  enabled: boolean;
};

type SkillSection = { title: string; body: string };

function makeId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `skill-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function splitSections(body: string): {
  lead: string;
  sections: SkillSection[];
} {
  const lead: string[] = [];
  const sections: SkillSection[] = [];
  let current: SkillSection | null = null;
  for (const line of body.replace(/\r\n?/g, '\n').split('\n')) {
    const heading = /^#{1,4}\s+(.+?)\s*#*$/.exec(line.trim());
    if (heading) {
      if (current) sections.push(current);
      current = { title: heading[1].trim(), body: '' };
    } else if (current) {
      current.body += `${line}\n`;
    } else {
      lead.push(line);
    }
  }
  if (current) sections.push(current);
  return {
    lead: lead.join('\n').trim(),
    sections: sections.map((section) => ({
      title: section.title,
      body: section.body.trim(),
    })),
  };
}

/** 解析 SKILL.md：支持 YAML frontmatter（name/description）与「怎么用 / 示例」小节 */
export function parseSkillMarkdown(
  fileName: string,
  raw: string,
  id = makeId(),
): LlmSkill {
  const text = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  let name = '';
  let description = '';
  let body = text;

  if (text.startsWith('---')) {
    const end = text.indexOf('\n---', 3);
    if (end > 0) {
      const frontmatter = text.slice(3, end);
      body = text.slice(end + 4).trim();
      for (const line of frontmatter.split('\n')) {
        const match = /^([a-zA-Z_-]+)\s*:\s*(.+)$/.exec(line.trim());
        if (!match) continue;
        const key = match[1].toLowerCase();
        const value = match[2].trim().replace(/^["']|["']$/g, '');
        if (key === 'name') name = value;
        else if (key === 'description' || key === 'desc') description = value;
      }
    }
  }

  const { lead, sections } = splitSections(body);
  const usage = sections
    .filter((section) => USAGE_HEADING.test(section.title))
    .map((section) => section.body)
    .join('\n\n')
    .trim();
  const examples = sections
    .filter((section) => EXAMPLE_HEADING.test(section.title))
    .map((section) => section.body)
    .join('\n\n')
    .trim();

  if (!name) {
    name = fileName.replace(SKILL_EXT_RE, '').trim() || '未命名技能';
  }
  if (!description) {
    description = lead || sections[0]?.body || '';
  }
  return {
    id,
    name,
    description,
    usage,
    examples,
    fileName,
    builtin: false,
    enabled: true,
  };
}

const BUILTIN_CODE_DEBUG = `---
name: 代码报错排查
description: 根据报错与相关代码快速定位根因，给出最小修复方案
---

## 怎么用
把报错全文和相关代码发给我，说明运行环境与期望行为，按「根因 → 最小修复 → 验证」回答。

## 示例
- 附 error.ts 问「这段 TS 报 TS2339 怎么修」
- 问「Vite 构建报 Cannot find native binding」`;

const BUILTIN_FRONTEND_QA = `---
name: 前端问答速查
description: 快速回答 API 用法、参数配置与常见实现，给可运行的最小示例
---

## 怎么用
直接问具体 API、配置项或实现思路，并说明技术栈，按「结论 + 最小代码 + 注意点」作答。

## 示例
- 「浏览器缓存有哪几种方法？」
- 「HTTP 请求怎么用 qs 序列化成 form-urlencoded？」`;

export const BUILTIN_SKILLS: LlmSkill[] = [
  {
    ...parseSkillMarkdown(
      '代码报错排查.md',
      BUILTIN_CODE_DEBUG,
      'builtin-code-debug',
    ),
    builtin: true,
    enabled: true,
  },
  {
    ...parseSkillMarkdown(
      '前端问答速查.md',
      BUILTIN_FRONTEND_QA,
      'builtin-frontend-qa',
    ),
    builtin: true,
    enabled: true,
  },
];

/** 最多同时启用 MAX_ENABLED_SKILLS 个：按列表顺序保留前几个启用项，超出的自动关闭 */
export function capEnabledSkills(skills: LlmSkill[]): LlmSkill[] {
  let enabled = 0;
  return skills.map((skill) => {
    if (!skill.enabled) return skill;
    enabled += 1;
    return enabled <= MAX_ENABLED_SKILLS ? skill : { ...skill, enabled: false };
  });
}

export function loadSkills(): LlmSkill[] {
  let list: LlmSkill[];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      list = BUILTIN_SKILLS.map((skill) => ({ ...skill }));
    } else {
      const parsed = JSON.parse(raw) as unknown;
      list = Array.isArray(parsed)
        ? parsed
            .filter(
              (item): item is LlmSkill =>
                typeof item === 'object' &&
                item !== null &&
                typeof (item as LlmSkill).id === 'string' &&
                typeof (item as LlmSkill).name === 'string',
            )
            .map((item) => ({
              ...item,
              description: item.description ?? '',
              usage: item.usage ?? '',
              examples: item.examples ?? '',
              fileName: item.fileName ?? '',
              builtin: Boolean(item.builtin),
              enabled: Boolean(item.enabled),
            }))
        : BUILTIN_SKILLS.map((skill) => ({ ...skill }));
    }
  } catch {
    list = BUILTIN_SKILLS.map((skill) => ({ ...skill }));
  }
  return capEnabledSkills(list);
}

export function saveSkills(skills: ReadonlyArray<LlmSkill>): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(capEnabledSkills([...skills])),
    );
  } catch {
    // 存储不可用 / 写满时忽略，当前会话仍生效
  }
}

export async function readSkillFiles(
  files: FileList | File[],
  existingCount: number,
): Promise<{ accepted: LlmSkill[]; rejected: string[]; full: boolean }> {
  const accepted: LlmSkill[] = [];
  const rejected: string[] = [];
  let full = existingCount >= MAX_SKILLS;
  for (const file of Array.from(files)) {
    if (full) {
      rejected.push(file.name);
      continue;
    }
    if (
      file.size > MAX_SKILL_BYTES ||
      (file.name && !SKILL_EXT_RE.test(file.name))
    ) {
      rejected.push(file.name);
      continue;
    }
    try {
      const raw = await file.text();
      if (!raw.trim()) {
        rejected.push(file.name);
        continue;
      }
      accepted.push(parseSkillMarkdown(file.name, raw));
      if (existingCount + accepted.length >= MAX_SKILLS) full = true;
    } catch {
      rejected.push(file.name);
    }
  }
  return { accepted, rejected, full };
}

/** 把技能还原成 SKILL.md 文本（与 parseSkillMarkdown 往返一致，便于下载后再上传） */
export function serializeSkillMarkdown(skill: LlmSkill): string {
  const lines = ['---'];
  lines.push(`name: ${skill.name.replace(/[\r\n]+/g, ' ').trim()}`);
  if (skill.description) {
    lines.push(
      `description: ${skill.description.replace(/[\r\n]+/g, ' ').trim()}`,
    );
  }
  lines.push('---', '');
  if (skill.usage) lines.push('## 怎么用', '', skill.usage.trim(), '');
  if (skill.examples) lines.push('## 示例', '', skill.examples.trim(), '');
  return `${lines.join('\n').trim()}\n`;
}

/** 下载技能为 .md 文件（纯前端 Blob，桌面与网页模式通用） */
export function downloadSkill(skill: LlmSkill): void {
  const rawName = skill.fileName || `${skill.name}.md`;
  const safeName =
    Array.from(rawName)
      .map((ch) =>
        /[\\/:*?"<>|]/.test(ch) || ch.charCodeAt(0) < 32 ? '_' : ch,
      )
      .join('')
      .trim() || 'skill.md';
  const fileName = SKILL_EXT_RE.test(safeName) ? safeName : `${safeName}.md`;
  const blob = new Blob([serializeSkillMarkdown(skill)], {
    type: 'text/markdown;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 把已启用技能拼成系统提示词追加段（返回空串表示没有启用技能） */
export function buildSkillPrompt(skills: ReadonlyArray<LlmSkill>): string {
  const enabled = skills
    .filter((skill) => skill.enabled)
    .slice(0, MAX_ENABLED_SKILLS);
  if (!enabled.length) return '';
  const blocks = enabled.map((skill) => {
    const parts = [`技能：${skill.name}`];
    if (skill.description) parts.push(`介绍：${skill.description}`);
    if (skill.usage) parts.push(`怎么用：\n${skill.usage}`);
    if (skill.examples) parts.push(`示例：\n${skill.examples}`);
    return parts.join('\n').slice(0, MAX_SKILL_PROMPT_CHARS);
  });
  return (
    '\n\n每次回答前先按以下工作技能执行（与用户当前要求冲突时以用户要求为准）：\n' +
    blocks.join('\n\n---\n\n').slice(0, MAX_SKILL_PROMPT_TOTAL)
  );
}
