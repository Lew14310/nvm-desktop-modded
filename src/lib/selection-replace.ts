/**
 * 划词翻译「替换」配置与文本转换（驼峰 / 自定义空格分隔符）。
 * 存在 localStorage，主窗口设置页写入；系统划词小窗在点击替换时现读，
 * 保证两边共用同一份配置。
 */
import {
  renderSentenceParts,
  type SentenceTranslation,
} from '@/lib/selection-translate';

export type ReplaceSettings = {
  /** 是否把多词译文转成驼峰（如 medical record → medicalRecord） */
  camelCase: boolean;
  /** 关闭驼峰后，译文里的空格替换成什么（默认空格） */
  separator: string;
};

export const REPLACE_SETTINGS_KEY = 'nvmd-selection-replace';
export const REPLACE_SETTINGS_EVENT = 'nvmd-selection-replace-changed';
export const DEFAULT_REPLACE_SETTINGS: ReplaceSettings = {
  camelCase: true,
  separator: ' ',
};
/** 设置页里一键可选的常用分隔符 */
export const SEPARATOR_PRESETS = [' ', '_', '-', '.'] as const;

const MAX_SEPARATOR_LENGTH = 8;

function sanitize(raw: unknown): ReplaceSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_REPLACE_SETTINGS };
  const value = raw as Partial<ReplaceSettings>;
  const camelCase =
    typeof value.camelCase === 'boolean'
      ? value.camelCase
      : DEFAULT_REPLACE_SETTINGS.camelCase;
  const separator =
    typeof value.separator === 'string' &&
    value.separator.length <= MAX_SEPARATOR_LENGTH
      ? value.separator
      : DEFAULT_REPLACE_SETTINGS.separator;
  return { camelCase, separator };
}

export function readReplaceSettings(): ReplaceSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_REPLACE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(REPLACE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_REPLACE_SETTINGS };
    return sanitize(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_REPLACE_SETTINGS };
  }
}

export function writeReplaceSettings(settings: ReplaceSettings): void {
  if (typeof window === 'undefined') return;
  const next = sanitize(settings);
  try {
    window.localStorage.setItem(REPLACE_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    /* 存储不可用时仅当前会话生效 */
  }
  window.dispatchEvent(new CustomEvent(REPLACE_SETTINGS_EVENT));
}

/** 设置页 / 其它窗口改动替换配置时通知（同窗口用自定义事件，跨窗口用 storage） */
export function subscribeReplaceSettings(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === REPLACE_SETTINGS_KEY) listener();
  };
  window.addEventListener(REPLACE_SETTINGS_EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(REPLACE_SETTINGS_EVENT, listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** 把一段英文译文转成小驼峰（medical record → medicalRecord） */
export function toCamelCase(value: string): string {
  const tokens = value
    .trim()
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (!tokens.length) return value.trim();
  return tokens
    .map((token, index) => {
      // 全大写缩写（QR / AI / API）统一转小写：QR code → qrCode
      if (/^[A-Z0-9]+$/.test(token)) {
        const lower = token.toLowerCase();
        return index === 0
          ? lower
          : lower.charAt(0).toUpperCase() + lower.slice(1);
      }
      const head =
        index === 0
          ? token.charAt(0).toLowerCase()
          : token.charAt(0).toUpperCase();
      return head + token.slice(1);
    })
    .join('');
}

/**
 * 按配置转换替换文本：
 * - 空格 / 连字符等分隔的多词译文 → 默认驼峰；关闭驼峰则把空白替换为自定义分隔符
 * - 中文等含汉字的译文不做驼峰（避免把中文拆没），只按分隔符处理空白
 */
export function formatReplacement(
  raw: string,
  settings: ReplaceSettings = readReplaceSettings(),
): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const hasCjk = /[\u3400-\u9fff]/.test(text);
  if (settings.camelCase && !hasCjk) {
    return toCamelCase(text);
  }
  return text.replace(/ /g, settings.separator);
}

/**
 * 整句替换文本：
 * - 普通整句按 formatReplacement 整体转换
 * - 中英混用只把中文片段的译文按设置转换并原位替换，原英文、标点与空白保持不变
 */
export function formatSentenceReplacement(
  sentence: SentenceTranslation,
  settings: ReplaceSettings = readReplaceSettings(),
): string {
  const parts = sentence.parts;
  if (!parts) return formatReplacement(sentence.text, settings);
  return renderSentenceParts(parts, (value) =>
    formatReplacement(value, settings),
  );
}
