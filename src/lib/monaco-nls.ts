/**
 * Monaco 0.58 的 ESM 版不带中文 NLS 资源，界面文案固定回退英文。
 * 在加载 monaco-editor 之前注入全局消息表，把编辑器内置界面（查找 / 替换等）切到中文。
 * 必须早于任何 `import ... from 'monaco-editor'` 执行，故由 main.tsx 靠前引入。
 */
import i18n from '@/services/i18n';

type NlsGlobal = typeof globalThis & {
  _VSCODE_NLS_LANGUAGE?: string;
  _VSCODE_NLS_MESSAGES?: Record<number, string>;
};

/** 查找 / 替换面板及其按钮、输入框、选项开关、匹配计数的中文文案 */
export const ZH_CN_MESSAGES: Record<number, string> = {
  1: '输入',
  2: '区分大小写',
  3: '全字匹配',
  4: '使用正则表达式',
  5: '输入',
  6: '保留大小写',
  9: '错误：{0}',
  10: '警告：{0}',
  11: '信息：{0}',
  12: '，按 {0} 查看历史记录',
  13: '（{0} 查看历史记录）',
  14: '已清除输入',
  1001: '文件过大，无法执行全部替换。',
  1004: '未找到匹配项，请尝试其他关键词。',
  1005: '输入数字跳转到指定匹配项（1 到 {0}）',
  1006: '请输入 1 到 {0} 之间的数字',
  1007: '请输入 1 到 {0} 之间的数字',
  1025: '查找 / 替换',
  1026: '查找',
  1027: '查找',
  1028: '上一个匹配项',
  1029: '下一个匹配项',
  1030: '在选定内容中查找',
  1031: '关闭',
  1032: '替换',
  1033: '替换',
  1034: '替换',
  1035: '全部替换',
  1036: '切换替换',
  1037: '仅高亮前 {0} 个结果，但所有查找操作都会作用于完整文本。',
  1038: '第 {0} 个，共 {1} 个',
  1039: '无结果',
  1040: '找到 {0} 个',
  1041: '找到 {0} 个“{1}”',
  1042: '找到 {0} 个“{1}”，位于 {2}',
  1043: '找到 {0} 个“{1}”',
  1044: '按 {0} 获取辅助功能帮助',
  1045: '{0}，{1}',
  1046: '{0}，{1}',
};

/** 依据应用语言设置全局 NLS 表；非中文回退 Monaco 自带的英文 */
export function applyMonacoNls(locale: string) {
  const g = globalThis as NlsGlobal;
  if (locale.toLowerCase().startsWith('zh')) {
    g._VSCODE_NLS_LANGUAGE = 'zh-cn';
    g._VSCODE_NLS_MESSAGES = ZH_CN_MESSAGES;
  } else {
    g._VSCODE_NLS_LANGUAGE = locale;
    delete g._VSCODE_NLS_MESSAGES;
  }
}

applyMonacoNls(i18n.language || 'zh-CN');
i18n.on('languageChanged', (locale) => applyMonacoNls(locale));
