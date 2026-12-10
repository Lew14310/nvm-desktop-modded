/**
 * 导航菜单的自定义顺序与隐藏。
 *
 * 存盘的是 NavKey 数组，不是整个菜单对象：文案和图标都在前端，配置里只留
 * 键名，改文案、换图标都不会让用户存下来的顺序失效。
 *
 * 两个容错点：顺序里出现已经不存在的键直接忽略；顺序里漏掉的新键（升级后
 * 多出来的菜单）按内置顺序补在后面，不会被悄悄藏起来。
 */

type NavLike = { key: string };

/**
 * 首次启动（配置里还没有 nav_hidden）时默认隐藏的菜单。
 *
 * 只对「从未动过显隐开关」的用户生效：用户一旦在设置里拨过任何一项，
 * 存下来的就是完整列表（哪怕空数组），此后一律以存盘为准——
 * 所以 `resolveHidden` 不能写成 `hidden ?? DEFAULT` 之外的合并逻辑，
 * 否则用户手动打开的小说会又被默认值压回去。
 */
export const DEFAULT_HIDDEN_NAV = ['novel'];

/** 配置里的显隐列表 → 实际生效的隐藏键 */
export function resolveHidden(hidden?: string[] | null): string[] {
  return hidden ?? DEFAULT_HIDDEN_NAV;
}

/**
 * @param items  内置顺序
 * @param order  用户顺序（可缺省，缺省即内置顺序）
 * @param hidden 要隐藏的键
 */
export function resolveNav<T extends NavLike>(
  items: T[],
  order?: string[] | null,
  hidden?: string[] | null,
): T[] {
  const hiddenKeys = new Set(hidden ?? []);
  const visible = items.filter((item) => !hiddenKeys.has(item.key));

  if (!order?.length) return visible;

  const rank = new Map<string, number>();
  for (const key of order) {
    // 重复键只认第一次出现的位置，后面的空位不占名次
    if (!rank.has(key)) rank.set(key, rank.size);
  }

  if (!visible.some((item) => rank.has(item.key))) return visible;

  const top = [...rank.values()].reduce(
    (max, value) => Math.max(max, value),
    0,
  );

  // 存盘顺序里没有的键 = 升级后新增的菜单。它按内置位置插在前后两个已排名
  // 菜单的中间，这样新菜单落在设计好的位置（剪贴板紧跟备忘录），而不是掉到末尾。
  const slots = visible.map((item, index) => {
    const own = rank.get(item.key);
    if (own !== undefined) return { item, slot: own };

    const neighbor = (step: -1 | 1) => {
      for (let i = index + step; i >= 0 && i < visible.length; i += step) {
        const found = rank.get(visible[i].key);
        if (found !== undefined) return found;
      }
      return null;
    };
    const before = neighbor(-1);
    const after = neighbor(1);

    return {
      item,
      slot:
        ((before ?? -1) + (after ?? top + 1)) / 2 +
        // 同一段里有多个新菜单时靠内置顺序区分，别让它们互换位置
        index / 1000,
    };
  });

  // sort 在现代引擎里是稳定的，slot 相同时保持内置顺序
  return slots.sort((a, b) => a.slot - b.slot).map((entry) => entry.item);
}

/** 上移/下移一位，越界时原样返回（调用方不用自己判边界） */
export function moveKey(order: string[], key: string, delta: -1 | 1): string[] {
  const index = order.indexOf(key);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= order.length) return order;
  const next = order.slice();
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
