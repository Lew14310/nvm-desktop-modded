/**
 * onigasm 兼容层：运行时改用 VS Code 官方的 vscode-oniguruma（WASM）。
 * monaco-textmate 内部 require('onigasm') 取 OnigScanner / OnigString，
 * 在 vite.config.ts 里把 onigasm 别名到本文件，以支持 VS Code 官方语法里
 * 的变长后行断言（CSS 选择器、TS 的 using 声明等，旧版 onigasm 编译不了）。
 */
import {
  OnigScanner,
  OnigString,
  loadWASM as loadOnigWasm,
  type IOnigCaptureIndex,
  type IOnigMatch,
} from 'vscode-oniguruma';
import onigWasmUrl from 'vscode-oniguruma/release/onig.wasm?url';

export { OnigScanner, OnigString };
export type { IOnigCaptureIndex, IOnigMatch };
export { onigWasmUrl };

export async function loadWASM(
  data: ArrayBuffer | ArrayBufferView,
): Promise<void> {
  await loadOnigWasm(data);
}
