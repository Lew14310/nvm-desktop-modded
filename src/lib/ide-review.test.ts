import { describe, expect, it } from 'vitest';

import {
  isReviewablePath,
  reviewLanguageForPath,
  reviewSource,
} from './ide-review';

describe('reviewLanguageForPath', () => {
  it('maps supported frontend extensions and ignores others', () => {
    expect(reviewLanguageForPath('/repo/a.js')).toBe('js');
    expect(reviewLanguageForPath('/repo/a.mjs')).toBe('js');
    expect(reviewLanguageForPath('/repo/a.jsx')).toBe('jsx');
    expect(reviewLanguageForPath('/repo/a.ts')).toBe('ts');
    expect(reviewLanguageForPath('/repo/a.TSX')).toBe('tsx');
    expect(reviewLanguageForPath('/repo/a.vue')).toBe('vue');
    expect(reviewLanguageForPath('/repo/a.html')).toBe('html');
    expect(reviewLanguageForPath('/repo/a.css')).toBeNull();
    expect(reviewLanguageForPath('/repo/Makefile')).toBeNull();
    expect(isReviewablePath('/repo/a.htm')).toBe(true);
    expect(isReviewablePath('/repo/a.md')).toBe(false);
  });
});

describe('reviewSource for JS / TS / JSX / TSX', () => {
  it('reports error / warning rules with line and column', () => {
    const source = [
      'import { unused } from "./mod"',
      'var count = 1',
      'if (count == 1) {',
      '  console.log("x")',
      '}',
      'try { eval("1") } catch {}',
      'let alone = 1',
      '',
    ].join('\n');
    const diagnostics = reviewSource('/repo/a.ts', source);
    const byRule = new Map(diagnostics.map((item) => [item.ruleId, item]));
    expect(byRule.get('no-unused-vars')).toMatchObject({
      line: 1,
      column: 10,
      severity: 'warning',
    });
    expect(byRule.get('no-var')).toMatchObject({
      line: 2,
      column: 1,
      severity: 'warning',
    });
    expect(byRule.get('eqeqeq')).toMatchObject({
      line: 3,
      column: 11,
      severity: 'warning',
    });
    expect(byRule.get('no-console')).toMatchObject({
      line: 4,
      column: 3,
      severity: 'warning',
    });
    expect(byRule.get('no-eval')).toMatchObject({
      line: 6,
      column: 7,
      severity: 'error',
    });
    expect(byRule.get('no-empty')).toMatchObject({
      line: 6,
      column: 19,
      severity: 'warning',
    });
    expect(byRule.get('prefer-const')).toMatchObject({
      line: 7,
      severity: 'warning',
    });
    expect(byRule.get('prefer-const')?.message).toContain("'alone'");
  });

  it('skips strings and comments', () => {
    const source = [
      '// console.log("comment")',
      'const text = "debugger eval(1)"',
      '/* var old = 1 */',
    ].join('\n');
    expect(reviewSource('/repo/a.js', source)).toEqual([]);
  });

  it('warns on dangerouslySetInnerHTML only for JSX / TSX', () => {
    const source =
      'const el = <div dangerouslySetInnerHTML={{ __html: html }} />';
    expect(
      reviewSource('/repo/a.jsx', source).some((d) => d.ruleId === 'no-danger'),
    ).toBe(true);
    expect(
      reviewSource('/repo/a.tsx', source).some((d) => d.ruleId === 'no-danger'),
    ).toBe(true);
    expect(
      reviewSource('/repo/a.ts', source).some((d) => d.ruleId === 'no-danger'),
    ).toBe(false);
  });
});

describe('reviewSource for Vue SFC', () => {
  it('checks script, template attributes and SFC structure', () => {
    const source = [
      '<template>',
      '  <div v-html="raw"></div>',
      '  <li v-for="item in list">{{ item }}</li>',
      '</template>',
      '<script setup lang="ts">',
      'console.log("vue")',
      '</script>',
      '',
    ].join('\n');
    const diagnostics = reviewSource('/repo/App.vue', source);
    expect(
      diagnostics.some(
        (item) => item.ruleId === 'vue/no-v-html' && item.line === 2,
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) => item.ruleId === 'vue/require-v-for-key' && item.line === 3,
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) => item.ruleId === 'no-console' && item.line === 6,
      ),
    ).toBe(true);
  });

  it('accepts v-for with key and reports mismatched template tags', () => {
    const ok = [
      '<template>',
      '  <li v-for="item in list" :key="item.id">{{ item }}</li>',
      '</template>',
      '',
    ].join('\n');
    expect(
      reviewSource('/repo/App.vue', ok).some(
        (item) => item.ruleId === 'vue/require-v-for-key',
      ),
    ).toBe(false);

    const bad = '<template><div></template>\n';
    expect(
      reviewSource('/repo/App.vue', bad).some((item) =>
        item.ruleId.startsWith('vue-'),
      ),
    ).toBe(true);
  });
});

describe('reviewSource for HTML', () => {
  it('reports tag errors and attribute warnings', () => {
    const source = [
      '<!DOCTYPE html>',
      '<html>',
      '<body>',
      '  <img src="a.png">',
      '  <a href="javascript:alert(1)" target="_blank">go</a>',
      '  <div id="dup">a</div>',
      '  <span id="dup" onclick="run()">b</span>',
      '</body>',
      '</html>',
    ].join('\n');
    const diagnostics = reviewSource('/repo/index.html', source);
    const rules = diagnostics.map((item) => item.ruleId);
    expect(rules).toContain('html/img-alt');
    expect(rules).toContain('html/script-url');
    expect(rules).toContain('html/inline-handler');
    expect(rules).toContain('html/target-blank');
    expect(rules).toContain('html/duplicate-id');
    expect(diagnostics.find((d) => d.ruleId === 'html/img-alt')).toMatchObject({
      line: 4,
      severity: 'warning',
    });
  });

  it('ignores valid HTML and finds unclosed / mismatched tags', () => {
    const clean = [
      '<!DOCTYPE html>',
      '<html lang="zh-CN"><head><meta charset="utf-8"><title>t</title></head>',
      '<body><img src="a.png" alt="a"><a href="https://example.com" target="_blank" rel="noopener">go</a></body>',
      '</html>',
    ].join('\n');
    expect(reviewSource('/repo/index.html', clean)).toEqual([]);

    const broken = '<div><span></div>';
    const diagnostics = reviewSource('/repo/broken.html', broken);
    expect(diagnostics.some((d) => d.ruleId === 'html-tag')).toBe(true);
    expect(diagnostics[0]?.severity).toBe('error');
  });
});
