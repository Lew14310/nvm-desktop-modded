import { describe, expect, it } from 'vitest';

import { analyzeVueSfc } from './ide-vue-diagnostics';

describe('analyzeVueSfc', () => {
  it('accepts a complete SFC including nested templates and self-closing tags', () => {
    const source = `<template>
  <div class="page">
    <img src="./a.png" alt="" />
    <template v-if="ready">
      <MyCard :item="item" />
    </template>
    <p>{{ title }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
const ready = ref(true);
</script>

<style scoped lang="less">
.page {
  color: red;
}
</style>
`;
    expect(analyzeVueSfc(source)).toEqual([]);
  });

  it('flags a broken SFC like a deleted </template> and script open tag', () => {
    const source = `<template>
    <div class="blf">

const navHeight = ref(0)
const onSubmit = () => {
    showToast('x')
}
</script>

<style scoped lang="less">
.blf { color: red; }
</style>
`;
    const messages = analyzeVueSfc(source).map((item) => item.message);
    expect(messages).toContain('未闭合的 <template>：缺少 </template>');
    expect(
      messages.some((message) => message.includes('无效的结束标签 </script>')),
    ).toBe(true);
  });

  it('flags top-level text outside blocks', () => {
    const source = `<template><div></div></template>
const leaked = 1
<script setup></script>`;
    const messages = analyzeVueSfc(source).map((item) => item.message);
    expect(messages.some((message) => message.includes('顶层内容不在'))).toBe(
      true,
    );
  });

  it('flags unclosed and mismatched template tags', () => {
    const source = `<template>
  <div>
    <span>hello</div>
  </section>
</template>`;
    const messages = analyzeVueSfc(source).map((item) => item.message);
    expect(messages).toContain('未闭合的标签 <span>：缺少 </span>');
    expect(messages).toContain('结束标签 </section> 没有匹配的开始标签');
  });

  it('flags missing </script> and missing <template> closure', () => {
    expect(
      analyzeVueSfc(
        '<template><div /></template>\n<script setup>const a = 1</script>',
      ),
    ).toEqual([]);
    const missingScriptClose = analyzeVueSfc(
      '<template><div /></template>\n<script setup>const a = 1',
    );
    expect(missingScriptClose.map((item) => item.message)).toContain(
      '未闭合的 <script>：缺少 </script>',
    );
    const missingTemplateClose = analyzeVueSfc(
      '<template><div /></template>\n<script setup></script>\n<template><div />',
    );
    expect(missingTemplateClose.map((item) => item.message)).toContain(
      '未闭合的 <template>：缺少 </template>',
    );
  });
});
