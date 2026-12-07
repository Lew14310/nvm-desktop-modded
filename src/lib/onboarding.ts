// Keep the existing key so users who dismissed the old tour are not prompted again.
const STORAGE_KEY = 'nvmd-first';

/** 「重新播放引导」按钮用完即走，靠这个事件唤醒当前会话里已挂载的引导。 */
export const ONBOARDING_REPLAY_EVENT = 'nvmd-onboarding-replay';

export function shouldShowOnboarding() {
  try {
    return localStorage.getItem(STORAGE_KEY) === null;
  } catch {
    return false;
  }
}

export function markOnboardingSeen() {
  try {
    localStorage.setItem(STORAGE_KEY, 'no');
  } catch {
    // Dismissing the dialog must still work when storage is unavailable.
  }
}

export function resetOnboarding() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    // 引导组件是常驻挂载的，只清存储不会让它自己弹回来
    window.dispatchEvent(new Event(ONBOARDING_REPLAY_EVENT));
    return true;
  } catch {
    return false;
  }
}
