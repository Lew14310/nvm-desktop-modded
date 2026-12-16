/** 构建期注入的 package.json 版本号；测试 / 旧 dev server 未定义时退化为空串 */
export const APP_VERSION =
  typeof __APP_VERSION__ === 'undefined' ? '' : __APP_VERSION__;
