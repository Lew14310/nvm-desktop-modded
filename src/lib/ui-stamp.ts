/**
 * 外观偏好的时间戳。
 *
 * 外观平时存在 webview 本地存储里，AI 通过 MCP 改的那份存在设置文件里。
 * 两边都记一个毫秒时间戳，窗口启动时只应用「比本地更新」的那份，
 * 于是「界面里刚改的」不会被一份旧设置覆盖，也不需要双向同步。
 */
const STAMP_KEY = 'nvmd.ui.updatedAt';

export const uiPreferenceStamp = () => {
  try {
    return Number(localStorage.getItem(STAMP_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
};

/** 界面里改了外观就盖个时间戳。 */
export const markUiPreferenceChange = () => {
  try {
    localStorage.setItem(STAMP_KEY, String(Date.now()));
  } catch {
    // 存储不可用时忽略，最坏情况只是启动时多应用一次
  }
};

export const writeUiPreferenceStamp = (value: number) => {
  try {
    localStorage.setItem(STAMP_KEY, String(value));
  } catch {
    // 同上
  }
};
