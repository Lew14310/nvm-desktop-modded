/**
 * 网页 IDE 的代码智能入口：一次性注册 snippets / Emmet / Tailwind / Vue SFC 补全、
 * ESLint 规则检查与 Prettier 格式化。由 monaco-setup 在首次初始化时调用。
 */
import { installIdeEmmet } from './ide-emmet';
import { installIdeEslint } from './ide-eslint';
import { installIdeFormat } from './ide-format';
import { installIdeSnippets } from './ide-snippets';
import { installIdeTailwind } from './ide-tailwind';
import { installIdeVue } from './ide-vue';
import { installIdeVueScript } from './ide-vue-script';

let installed = false;

export function installIdeIntellisense() {
  if (installed) return;
  installed = true;
  installIdeSnippets();
  installIdeEmmet();
  installIdeTailwind();
  installIdeVue();
  installIdeVueScript();
  installIdeEslint();
  installIdeFormat();
}
