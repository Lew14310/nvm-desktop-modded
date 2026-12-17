// monaco-editor 的语言定义文件只导出运行时对象，官方包没带 .d.ts；这里补一个通配声明供深层引入。
declare module 'monaco-editor/languages/definitions/*' {
  import type { languages } from 'monaco-editor';

  export const language: languages.IMonarchLanguage;
  export const conf: languages.LanguageConfiguration;
}
