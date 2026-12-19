/**
 * 网页 IDE 的代码智能入口：一次性注册 snippets / Emmet / Tailwind / Vue SFC 补全、
 * ESLint 规则检查与 Prettier 格式化。由 monaco-setup 在首次初始化时调用；
 * 插件面板可逐项注销 / 重新注册（LSP 由工作区单独连接 / 断开）。
 */
import {
  installIdeAntDesignVue,
  uninstallIdeAntDesignVue,
} from './ide-ant-design-vue';
import { installIdeAutoTag, uninstallIdeAutoTag } from './ide-auto-tag';
import {
  installIdeCodeActions,
  disposeIdeCodeActions,
} from './ide-code-actions';
import { installIdeColors, uninstallIdeColors } from './ide-color';
import { installIdeCss, uninstallIdeCss } from './ide-css';
import { uninstallIdeCustomSnippets } from './ide-custom-snippets';
import { refreshIdeEditorFeature } from './ide-editor-features';
import {
  installIdeElementPlus,
  uninstallIdeElementPlus,
} from './ide-element-plus';
import { installIdeEmmet, uninstallIdeEmmet } from './ide-emmet';
import { installIdeEslint, uninstallIdeEslint } from './ide-eslint';
import { installIdeFormat, uninstallIdeFormat } from './ide-format';
import {
  installIdeImportCompletion,
  uninstallIdeImportCompletion,
} from './ide-import-completion';
import {
  installIdePathCompletion,
  uninstallIdePathCompletion,
} from './ide-path-completion';
import {
  IDE_PLUGIN_IDS,
  readPluginPrefs,
  type IdePluginId,
} from './ide-plugins';
import { installIdeReact, uninstallIdeReact } from './ide-react';
import { installIdeSnippets, uninstallIdeSnippets } from './ide-snippets';
import { installIdeTailwind, uninstallIdeTailwind } from './ide-tailwind';
import { installIdeVant, uninstallIdeVant } from './ide-vant';
import { installIdeVue, uninstallIdeVue } from './ide-vue';
import {
  installIdeVueQuickFix,
  uninstallIdeVueQuickFix,
} from './ide-vue-quick-fix';
import {
  installIdeVueRefactor,
  uninstallIdeVueRefactor,
} from './ide-vue-refactor';
import { installIdeVueScript, uninstallIdeVueScript } from './ide-vue-script';

let installed = false;

export function installIdeIntellisense() {
  if (installed) return;
  installed = true;
  installIdeSnippets();
  installIdeEmmet();
  installIdeCss();
  installIdeTailwind();
  installIdeColors();
  installIdeVue();
  installIdeVueScript();
  installIdeVueRefactor();
  installIdeVueQuickFix();
  installIdeElementPlus();
  installIdeAntDesignVue();
  installIdeVant();
  installIdeReact();
  installIdeEslint();
  installIdeFormat();
  installIdePathCompletion();
  installIdeAutoTag();
  installIdeImportCompletion();
  installIdeCodeActions();
  // 按本机保存的插件开关恢复停用项
  const saved = readPluginPrefs();
  for (const id of IDE_PLUGIN_IDS) {
    if (id !== 'lsp' && !saved[id]) setIdePluginEnabled(id, false);
  }
}

/**
 * 注销所有内置补全 / 诊断提供器。
 * 开发态 Vite HMR 会重新执行 ide-intellisense → monaco-setup 并再次 install，
 * 不先销毁旧实例的提供器会在 Monaco 全局注册表里层层叠加（补全列表同一项出现 N 份）。
 */
export function uninstallIdeIntellisense() {
  installed = false;
  for (const dispose of [
    uninstallIdeSnippets,
    uninstallIdeEmmet,
    uninstallIdeCss,
    uninstallIdeTailwind,
    uninstallIdeColors,
    uninstallIdeVue,
    uninstallIdeVueScript,
    uninstallIdeVueRefactor,
    uninstallIdeVueQuickFix,
    uninstallIdeElementPlus,
    uninstallIdeAntDesignVue,
    uninstallIdeVant,
    uninstallIdeReact,
    uninstallIdeEslint,
    uninstallIdeFormat,
    uninstallIdePathCompletion,
    uninstallIdeAutoTag,
    uninstallIdeImportCompletion,
    disposeIdeCodeActions,
    uninstallIdeCustomSnippets,
  ]) {
    try {
      dispose();
    } catch {
      // 单个能力未安装或已销毁时忽略
    }
  }
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => uninstallIdeIntellisense());
}

/** 按插件开关启用 / 停用内置语言能力（LSP 单独处理，传进来会被忽略） */
export function setIdePluginEnabled(id: IdePluginId, enabled: boolean) {
  switch (id) {
    case 'error-lens':
    case 'better-comments':
    case 'indent-rainbow':
    case 'gitlens':
      refreshIdeEditorFeature(id, enabled);
      break;
    case 'path-intellisense':
      if (enabled) installIdePathCompletion();
      else uninstallIdePathCompletion();
      break;
    case 'auto-tag':
      if (enabled) installIdeAutoTag();
      else uninstallIdeAutoTag();
      refreshIdeEditorFeature(id, enabled);
      break;
    case 'snippets':
      if (enabled) installIdeSnippets();
      else uninstallIdeSnippets();
      break;
    case 'emmet':
      if (enabled) installIdeEmmet();
      else uninstallIdeEmmet();
      break;
    case 'tailwind':
      if (enabled) installIdeTailwind();
      else uninstallIdeTailwind();
      break;
    case 'vue':
      if (enabled) {
        installIdeVue();
        installIdeVueScript();
        installIdeVueRefactor();
        installIdeVueQuickFix();
      } else {
        uninstallIdeVue();
        uninstallIdeVueScript();
        uninstallIdeVueRefactor();
        uninstallIdeVueQuickFix();
      }
      break;
    case 'element-plus':
      if (enabled) installIdeElementPlus();
      else uninstallIdeElementPlus();
      break;
    case 'ant-design-vue':
      if (enabled) installIdeAntDesignVue();
      else uninstallIdeAntDesignVue();
      break;
    case 'vant':
      if (enabled) installIdeVant();
      else uninstallIdeVant();
      break;
    case 'react':
      if (enabled) installIdeReact();
      else uninstallIdeReact();
      break;
    case 'eslint':
      if (enabled) installIdeEslint();
      else uninstallIdeEslint();
      break;
    case 'format':
      if (enabled) installIdeFormat();
      else uninstallIdeFormat();
      break;
    case 'import-completion':
      if (enabled) installIdeImportCompletion();
      else uninstallIdeImportCompletion();
      break;
    case 'lsp':
      break;
  }
}
