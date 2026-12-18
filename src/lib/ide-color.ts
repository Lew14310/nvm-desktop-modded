/**
 * Vue SFC 的 CSS 色块与取色器：CSS / SCSS / Less 由 Monaco 内置 CSS 语言服务提供，
 * 这里给语言 id 为 `vue` 的模型补上 `<style>` 块与内联 style 属性里的静态颜色。
 */
import * as monaco from 'monaco-editor';

import { findVueColors, formatCssColor } from './ide-color-parse';
import { vueBlockRanges } from './vue-sfc-context';

let colorProvider: monaco.IDisposable | null = null;

export function installIdeColors() {
  if (colorProvider) return;
  colorProvider = monaco.languages.registerColorProvider('vue', {
    provideDocumentColors(model) {
      if (model.getLanguageId() !== 'vue') return [];
      const source = model.getValue();
      const styleRanges: { start: number; end: number }[] = [];
      const scriptRanges: { start: number; end: number }[] = [];
      for (const range of vueBlockRanges(source)) {
        if (range.block === 'style') styleRanges.push(range);
        else if (range.block === 'script') scriptRanges.push(range);
      }
      return findVueColors(source, styleRanges, scriptRanges).map((item) => {
        const from = model.getPositionAt(item.start);
        const to = model.getPositionAt(item.start + item.length);
        return {
          range: new monaco.Range(
            from.lineNumber,
            from.column,
            to.lineNumber,
            to.column,
          ),
          color: item.color,
        };
      });
    },
    provideColorPresentations(_model, colorInfo) {
      const label = formatCssColor(colorInfo.color);
      return [
        {
          label,
          textEdit: {
            range: colorInfo.range,
            text: label,
          },
        },
      ];
    },
  });
}

export function uninstallIdeColors() {
  colorProvider?.dispose();
  colorProvider = null;
}
