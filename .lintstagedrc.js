// public/ 下是第三方构建产物（vditor 离线资源），oxfmt/oxlint 的 ignore 配置均已忽略它们：
// 全部命中 vendor 文件时 oxfmt 会因 unmatched pattern 报错、oxlint 会对压缩 JS 误报，
// 因此这里过滤掉 public/ 后自行拼接文件参数（函数返回的命令不会自动附加文件）。
// extensions/ 下是从 Chrome 原样打包出来的第三方浏览器扩展，也不参与格式化/lint。
const notVendored = (files) =>
  files.filter(
    (file) => !file.includes('/public/') && !file.includes('/extensions/'),
  );

const quoted = (files) => files.map((file) => `"${file}"`).join(' ');

export default {
  '**/*.{js,mjs,cjs,ts,jsx,tsx,md,html,css}': (files) => {
    const matched = notVendored(files);
    return matched.length
      ? [`oxfmt --write --no-error-on-unmatched-pattern ${quoted(matched)}`]
      : [];
  },
  // Script-only commits may contain no files after Oxlint applies its ignore rules.
  '**/*.{js,mjs,cjs,ts,jsx,tsx}': (files) => {
    const matched = notVendored(files);
    return matched.length
      ? [`oxlint --no-error-on-unmatched-pattern ${quoted(matched)}`]
      : [];
  },
};
