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
  order.forEach((key, index) => {
    // 重复键只认第一次出现的位置
    if (!rank.has(key)) rank.set(key, index);
  });

  // 排序要稳定：没有排名的键视为「内置顺序的后半段」
  return visible
    .map((item, builtinIndex) => ({
      item,
      builtinIndex,
      custom: rank.get(item.key),
    }))
    .sort((a, b) => {
      if (a.custom !== undefined && b.custom !== undefined) {
        return a.custom - b.custom;
      }
      if (a.custom !== undefined) return -1;
      if (b.custom !== undefined) return 1;
      return a.builtinIndex - b.builtinIndex;
    })
    .map((entry) => entry.item);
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
