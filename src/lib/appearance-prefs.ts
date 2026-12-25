/**
 * 外观偏好（主题配色 / 面板与卡片效果 / 飘雪）同步，只在 dev 浏览器预览里启用。
 *
 * 这些配置平时存在 webview 的 localStorage 里，外部浏览器拥有自己独立的一份；
 * 浏览器预览打开主题页时就会看到默认值，和桌面端正在用的主题、效果对不上。
 * 这里把两边 localStorage 里同一批外观键经 dev 中间件双向同步：
 * 浏览器加载前先取桌面端的快照，之后任一边改动都会实时推给对方。
 */
import { COMMENT_PREFS_CHANGE_EVENT, COMMENT_PREFS_KEY } from './comment-prefs';

export const APPEARANCE_EVENT = '__nvmd_prefs__';

/** 收藏夹搜索历史与外观配置共走同一条同步通道，外部浏览器与桌面端实时一致 */
export const HISTORY_KEY = 'nvmd-bookmark-history';
export const HISTORY_CHANGE_EVENT = 'nvmd-bookmark-history-change';

/** 本地 AI 技能（含启用/关闭状态）与对话也走这条通道，浏览器与软件实时同步 */
export const SKILLS_KEY = 'nvmd-llm-skills-v1';
export const SKILLS_CHANGE_EVENT = 'nvmd-llm-skills-change';
export const CONVERSATIONS_KEY = 'nvmd-llm-conversations-v1';
export const CONVERSATIONS_CHANGE_EVENT = 'nvmd-llm-conversations-change';

/** 用户数据键：不能用对端的空快照清空本地已有内容 */
const DATA_KEYS = new Set<string>([SKILLS_KEY, CONVERSATIONS_KEY]);

const APPEARANCE_KEYS = [
  'nvmd-ui-theme',
  'nvmd.ui.updatedAt',
  'nvmd.background.panelAlpha',
  'nvmd.background.cardAlpha',
  'nvmd.background.blur',
  'nvmd.background.defaultsVersion',
  'nvmd.snow.enabled',
  'nvmd.snow.density',
  'nvmd.snow.shape',
  'nvmd.snow.text',
  'nvmd.snow.tone',
  'nvmd.snow.drift',
  HISTORY_KEY,
  /** 代码注释头基础信息（用户名 / 邮箱 / 附加信息），两端共用同一份设置 */
  COMMENT_PREFS_KEY,
  SKILLS_KEY,
  CONVERSATIONS_KEY,
] as const;

const KEY_SET = new Set<string>(APPEARANCE_KEYS);

export type AppearanceValues = Record<string, string | null>;

const storageSet = Storage.prototype.setItem;
const storageRemove = Storage.prototype.removeItem;
const storageGet = Storage.prototype.getItem;

/** 读桌面端 / 浏览器当前的外观配置；不存在的键用 null 占位，方便对方删除 */
export function readAppearance(): AppearanceValues {
  const values: AppearanceValues = {};
  for (const key of APPEARANCE_KEYS) {
    values[key] = storageGet.call(localStorage, key);
  }
  return values;
}

let applyingRemote = false;
/** 本地已写入、等待推给对端的改动（浏览器端在对端就绪前会先攒着，不能直接丢） */
const pending: AppearanceValues = {};
let flushTimer: ReturnType<typeof setTimeout> | undefined;

/** 对话 store 里一条消息都没有（桌面端初次打开面板的占位会话），不能拿它覆盖本端已有对话 */
export function isBlankConversationStore(
  raw: string | null | undefined,
): boolean {
  if (!raw) return true;
  try {
    const data = JSON.parse(raw) as { conversations?: unknown };
    if (!Array.isArray(data.conversations)) return false;
    return data.conversations.every((item) => {
      const messages = (item as { messages?: unknown } | null)?.messages;
      return !Array.isArray(messages) || messages.length === 0;
    });
  } catch {
    return false;
  }
}

/** 技能列表按 id 取并集：同 id 用远端字段，本端独有的技能保留，先操作的一端不会冲掉另端导入的技能 */
function mergeSkillLists(prev: string, next: string): string {
  try {
    const local = JSON.parse(prev) as unknown;
    const remote = JSON.parse(next) as unknown;
    if (!Array.isArray(local) || !Array.isArray(remote)) return next;
    const idOf = (item: unknown) =>
      item &&
      typeof item === 'object' &&
      typeof (item as { id?: unknown }).id === 'string'
        ? (item as { id: string }).id
        : null;
    const seen = new Set<string>();
    const merged: unknown[] = [...remote];
    for (const item of remote) {
      const id = idOf(item);
      if (id) seen.add(id);
    }
    let added = false;
    for (const item of local) {
      const id = idOf(item);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      merged.push(item);
      added = true;
    }
    if (!added) return next;
    // 两端各自启用的技能并集后可能超过 3 个，按顺序只留前 3 个启用
    let enabled = 0;
    for (const item of merged) {
      if (
        item &&
        typeof item === 'object' &&
        (item as { enabled?: unknown }).enabled === true
      ) {
        enabled += 1;
        if (enabled > 3) (item as { enabled: boolean }).enabled = false;
      }
    }
    return JSON.stringify(merged);
  } catch {
    return next;
  }
}

/** 应用另一端推来的配置，并按改动范围通知界面刷新 */
export function applyAppearance(values: AppearanceValues) {
  const changed: string[] = [];
  /** 技能并集合并后多出本端独有项，需要回推给对端让两边最终一致 */
  const echoBack: Array<[string, string]> = [];
  applyingRemote = true;
  try {
    for (const key of APPEARANCE_KEYS) {
      if (!(key in values)) continue;
      const next = values[key];
      const prev = storageGet.call(localStorage, key);
      if (next === null) {
        // 技能 / 对话是用户数据，对端没有该键时不能据此清空本端已有内容
        if (DATA_KEYS.has(key)) continue;
        if (prev !== null) {
          storageRemove.call(localStorage, key);
          changed.push(key);
        }
      } else if (prev !== next) {
        // 本端还有尚未送出的更新时，不让对端的旧值覆盖刚写入的内容
        if (DATA_KEYS.has(key) && key in pending) continue;
        let value = next;
        if (prev !== null && key === SKILLS_KEY) {
          value = mergeSkillLists(prev, next);
          if (value !== next) echoBack.push([key, value]);
        } else if (
          prev !== null &&
          key === CONVERSATIONS_KEY &&
          isBlankConversationStore(next)
        ) {
          // 对端只推来一个没有任何消息的占位对话，别把本端已有对话冲掉
          continue;
        }
        if (value === prev) continue;
        storageSet.call(localStorage, key, value);
        changed.push(key);
      }
    }
  } finally {
    applyingRemote = false;
  }
  for (const [key, value] of echoBack) queueChange(key, value);
  if (!changed.length) return;
  if (changed.includes('nvmd-ui-theme')) {
    window.dispatchEvent(new Event('nvmd-color-change'));
  }
  if (changed.some((key) => key.startsWith('nvmd.background.'))) {
    window.dispatchEvent(new Event('nvmd-surface-change'));
  }
  if (changed.some((key) => key.startsWith('nvmd.snow.'))) {
    window.dispatchEvent(new Event('nvmd-snow-change'));
  }
  if (changed.includes(HISTORY_KEY)) {
    window.dispatchEvent(new Event(HISTORY_CHANGE_EVENT));
  }
  if (changed.includes(COMMENT_PREFS_KEY)) {
    window.dispatchEvent(new Event(COMMENT_PREFS_CHANGE_EVENT));
  }
  if (changed.includes(SKILLS_KEY)) {
    window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
  }
  if (changed.includes(CONVERSATIONS_KEY)) {
    window.dispatchEvent(new Event(CONVERSATIONS_CHANGE_EVENT));
  }
}

type SyncOptions = {
  /** 把一批本地改动推给另一端 */
  send: (values: AppearanceValues) => void;
  /** 对端还没就绪时不推，避免把本页的默认值盖过去 */
  canSend: () => boolean;
};

let patched = false;
let sendValues: SyncOptions['send'] = () => {};
let canSendNow: SyncOptions['canSend'] = () => false;

const queueChange = (key: string, value: string | null) => {
  if (applyingRemote || !KEY_SET.has(key)) return;
  pending[key] = value;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = undefined;
    flushAppearanceSync();
  }, 30);
};

/** 把攒着的本地改动推给对端；浏览器端等到对端就绪（收到广播）后调用一次即可补发 */
export function flushAppearanceSync() {
  if (!canSendNow()) return;
  const batch: AppearanceValues = {};
  for (const [name, val] of Object.entries(pending)) {
    batch[name] = val;
    delete pending[name];
  }
  if (Object.keys(batch).length) sendValues(batch);
}

/** 监听本地 localStorage 的外观写入并推给另一端 */
export function installAppearanceSync(options: SyncOptions) {
  sendValues = options.send;
  canSendNow = options.canSend;
  if (patched) return;
  patched = true;
  Storage.prototype.setItem = function (
    this: Storage,
    key: string,
    value: string,
  ) {
    storageSet.call(this, key, value);
    if (this === localStorage) queueChange(key, String(value));
  };
  Storage.prototype.removeItem = function (this: Storage, key: string) {
    storageRemove.call(this, key);
    if (this === localStorage) queueChange(key, null);
  };
}
