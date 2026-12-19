/**
 * 补全提供器的全局槽位登记。
 * Monaco 的提供器注册表在页面生命周期内常驻，而 Vite HMR 重新求值模块时会丢掉旧模块闭包里的
 * disposable；没有跨模块实例的登记，旧提供器就再也无法销毁，同一个候选会在补全列表里出现多份。
 * 每个能力按固定 slot 登记，新实例安装时先销毁同一 slot 的旧提供器。
 */
type Disposable = { dispose(): void };

const SLOTS_KEY = Symbol.for('nvmd.ide.providerSlots');
const globalWithSlots = globalThis as typeof globalThis & {
  [SLOTS_KEY]?: Map<string, Disposable[]>;
};

function providerSlots(): Map<string, Disposable[]> {
  if (!globalWithSlots[SLOTS_KEY]) {
    globalWithSlots[SLOTS_KEY] = new Map();
  }
  return globalWithSlots[SLOTS_KEY];
}

/** 销毁并移除某个 slot 已登记的提供器（未登记时无操作） */
export function disposeIdeProviderSlot(slot: string): void {
  const map = providerSlots();
  const tracked = map.get(slot);
  if (!tracked) return;
  map.delete(slot);
  for (const item of tracked) {
    try {
      item.dispose();
    } catch {
      // 已销毁的提供器直接忽略
    }
  }
}

/** 登记当前实例的提供器：先清理同 slot 旧实例（包括 HMR 前身）残留的注册 */
export function trackIdeProviderSlot(
  slot: string,
  disposables: Disposable[],
): void {
  disposeIdeProviderSlot(slot);
  providerSlots().set(slot, disposables);
}
