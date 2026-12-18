import { describe, expect, it, vi } from 'vitest';

vi.mock('monaco-editor', () => ({}));

import { collectHits, extractTemplateBlocks, maskCode } from './ide-eslint';

function unusedHits(script: string, template: string) {
  return collectHits(maskCode(script), template).filter(
    (hit) => hit.rule === 'no-unused-vars',
  );
}

describe('ide-eslint no-unused-vars', () => {
  it('keeps unused imports in plain scripts', () => {
    const hits = unusedHits(
      `import ManagerHeader from './Component/header.vue'\n`,
      '',
    );
    expect(hits.map((hit) => hit.message)).toEqual([
      "'ManagerHeader' is defined but never used. (no-unused-vars)",
    ]);
  });

  it('treats imports used in vue template as used', () => {
    const hits = unusedHits(
      [
        `import ManagerHeader from './Component/header.vue'`,
        `import { ElButton } from 'element-plus'`,
        `import ManagerCard from './Component/card.vue'`,
        `import UnusedOne from './Component/unused.vue'`,
        `const show = ref(false)`,
        ``,
      ].join('\n'),
      [
        `<template>`,
        `  <ManagerHeader />`,
        `  <el-button @click="show = true">ok</el-button>`,
        `  <manager-card></manager-card>`,
        `  <!-- <UnusedOne /> -->`,
        `</template>`,
      ].join('\n'),
    );
    expect(hits.map((hit) => hit.message)).toEqual([
      "'UnusedOne' is defined but never used. (no-unused-vars)",
    ]);
  });

  it('ignores commented-out template usage', () => {
    const hits = unusedHits(
      `import { Foo } from './foo.vue'\n`,
      `<template><!-- <Foo /> --></template>`,
    );
    expect(hits).toHaveLength(1);
  });

  it('finds components after nested template blocks', () => {
    const template = [
      `<template>`,
      `  <div>`,
      `    <template v-if="open">`,
      `      <span>inner</span>`,
      `    </template>`,
      `    <el-button @click="open = true">open</el-button>`,
      `    <DialogShell v-if="open" />`,
      `  </div>`,
      `</template>`,
    ].join('\n');
    const extracted = extractTemplateBlocks(template).join('\n');
    expect(extracted).toContain('<el-button');
    expect(extracted).toContain('<DialogShell');
    const hits = unusedHits(
      [
        `import { ElButton } from 'element-plus'`,
        `import DialogShell from './DialogShell.vue'`,
      ].join('\n'),
      extracted,
    );
    expect(hits).toHaveLength(0);
  });
});
