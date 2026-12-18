import { describe, expect, it } from 'vitest';

import {
  countIdeManualItems,
  filterIdeManualSections,
  getIdeManualSections,
  normalizeIdeManualLocale,
} from './ide-manual';

describe('ide-manual', () => {
  it('按语言代码归一化手册语言', () => {
    expect(normalizeIdeManualLocale('zh-CN')).toBe('zh');
    expect(normalizeIdeManualLocale('pl')).toBe('pl');
    expect(normalizeIdeManualLocale('en-US')).toBe('en');
    expect(normalizeIdeManualLocale('')).toBe('zh');
    expect(normalizeIdeManualLocale(null)).toBe('zh');
  });

  it('三种语言章节结构一致且都有足够条目', () => {
    const ids = (locale: string) =>
      getIdeManualSections(locale).map((section) => section.id);
    expect(ids('zh')).toEqual(ids('en'));
    expect(ids('zh')).toEqual(ids('pl'));
    expect(ids('zh')).toHaveLength(8);
    for (const locale of ['zh', 'en', 'pl']) {
      const sections = getIdeManualSections(locale);
      expect(countIdeManualItems(sections)).toBeGreaterThan(40);
      for (const section of sections) {
        expect(section.title.length).toBeGreaterThan(0);
        expect(section.groups.length).toBeGreaterThan(0);
        for (const group of section.groups) {
          for (const item of group.items) {
            expect(item.title.length).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('空查询返回全部章节，关键字可按标题、说明与快捷键过滤', () => {
    const sections = getIdeManualSections('zh-CN');
    expect(filterIdeManualSections(sections, '  ')).toEqual(sections);

    const refs = filterIdeManualSections(sections, 'Shift+F12');
    expect(countIdeManualItems(refs)).toBeGreaterThan(0);
    expect(refs.some((section) => section.id === 'navigation')).toBe(true);

    const importFix = filterIdeManualSections(sections, 'import');
    expect(importFix.length).toBeGreaterThan(0);
    expect(
      importFix.some((section) =>
        section.groups.some((group) =>
          group.items.some((item) => item.title.includes('Quick Fix')),
        ),
      ),
    ).toBe(true);

    expect(filterIdeManualSections(sections, 'zzz-not-found')).toEqual([]);
  });
});
