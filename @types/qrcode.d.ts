/**
 * `qrcode` 自己不带类型，官方的 @types/qrcode 里有一行
 * `/// <reference types="node" />` 和 `import stream = require("stream")`，
 * 一旦装进来就把 Node 的全局类型（Buffer / process / 返回 Timeout 的 setTimeout）
 * 灌进整个渲染进程，浏览器代码里写 `Buffer` 都能通过检查、跑到真机上才炸。
 *
 * 这里只声明本项目真正用到的那个 API，保持渲染进程的 DOM 类型干净。
 */
declare module 'qrcode' {
  export type QRCodeErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

  export interface QRCodeColor {
    /** 深色（码点）颜色，支持 #rgb / #rrggbb / #rrggbbaa */
    dark?: string;
    /** 浅色（背景）颜色；全透明用 #00000000 */
    light?: string;
  }

  export interface QRCodeToStringOptions {
    type?: 'svg' | 'utf8' | 'terminal' | 'terminal-small';
    errorCorrectionLevel?: QRCodeErrorCorrectionLevel;
    /** 静区宽度，单位为模块数 */
    margin?: number;
    /** 输出宽高（像素），不小于 21；不传则按模块数放大 */
    width?: number;
    color?: QRCodeColor;
  }

  export function toString(
    text: string,
    options?: QRCodeToStringOptions,
  ): Promise<string>;

  export function toString(
    text: string,
    options: QRCodeToStringOptions,
    callback: (error: Error | null, value: string) => void,
  ): void;
}
