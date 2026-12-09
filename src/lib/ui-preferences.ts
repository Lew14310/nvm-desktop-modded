import {
  setBackgroundEnabled,
  setBlur,
  setCardAlpha,
  setPanelAlpha,
} from './background';
import { uiPreferenceStamp, writeUiPreferenceStamp } from './ui-stamp';

/** useColor 用的存储键 */
const COLOR_KEY = 'nvmd-ui-theme';

type StoredColor = {
  baseColor: string;
  theme: string;
  radius: string;
};

/**
 * 应用设置文件里的外观配置（AI 通过 MCP 写入的那种）。
 *
 * 两个调用时机：窗口渲染前一次（启动即生效），以及面板热重载时（`useColor`
 * 和背景样式都从本地存储取初值，所以先落盘，再派发 `nvmd-color-change`
 * 让 React 重新读取）。
 */
export const applyUiPreferences = (ui?: Nvmd.UiPreferences | null) => {
  const editedAt = ui?.updated_at ?? 0;
  if (!editedAt) return;
  // 界面里后来改过，就以界面为准
  if (editedAt <= uiPreferenceStamp()) return;

  try {
    const stored = localStorage.getItem(COLOR_KEY);
    const color: StoredColor = {
      baseColor: 'neutral',
      theme: '',
      radius: '',
      ...(stored ? (JSON.parse(stored) as Partial<StoredColor>) : {}),
    };
    if (ui?.base_color) color.baseColor = ui.base_color;
    if (ui?.theme !== undefined) color.theme = ui.theme;
    if (ui?.radius !== undefined) color.radius = ui.radius;
    localStorage.setItem(COLOR_KEY, JSON.stringify(color));
  } catch {
    // 本地存储不可用就只应用背景部分
  }

  if (ui?.background_enabled !== undefined) {
    setBackgroundEnabled(ui.background_enabled);
  }
  if (ui?.panel_alpha !== undefined) setPanelAlpha(ui.panel_alpha);
  if (ui?.card_alpha !== undefined) setCardAlpha(ui.card_alpha);
  if (ui?.blur !== undefined) setBlur(ui.blur);

  // 上面的 setter 会盖新的时间戳，这里改回设置里那个，
  // 免得下次启动把同一份配置反复应用。
  writeUiPreferenceStamp(editedAt);
};
