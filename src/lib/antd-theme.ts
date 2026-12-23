/**
 * 把 nvm-desktop 的主题变量映射成 antd 的 ThemeConfig，让 Ant Design X 组件
 * 跟随亮/暗模式与主题强调色（设置里换主题、换强调色时自动重算）。
 */
import { theme, type ThemeConfig } from 'antd';
import { useEffect, useState } from 'react';

const THEME_ATTRS = ['class', 'data-theme', 'data-accent', 'data-palette'];

function readAntdTheme(): ThemeConfig {
  const root = document.documentElement;
  const computed = getComputedStyle(root);
  const read = (name: string, fallback: string) =>
    computed.getPropertyValue(name).trim() || fallback;
  const dark = root.classList.contains('dark') || root.dataset.theme === 'dark';
  const accent = read('--nv-accent', '#b05a14');
  return {
    algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: {
      colorPrimary: accent,
      colorInfo: accent,
      colorLink: accent,
      colorText: read('--ink', '#13151b'),
      colorTextSecondary: read('--ink-2', '#4e5463'),
      colorTextTertiary: read('--ink-3', '#6e7587'),
      colorTextPlaceholder: read('--ink-3', '#6e7587'),
      colorBgContainer: read('--nv-card', '#ffffff'),
      colorBgElevated: read('--nv-card', '#ffffff'),
      colorBgLayout: read('--panel-2', '#eceef3'),
      colorBorder: read('--line-2', 'rgba(18, 20, 28, 0.16)'),
      colorBorderSecondary: read('--line', 'rgba(18, 20, 28, 0.085)'),
      colorFillSecondary: read('--panel-3', '#e7e9ef'),
      colorFillTertiary: read('--panel-3', '#e7e9ef'),
      colorFillQuaternary: read('--panel-3', '#e7e9ef'),
      borderRadius: 10,
      borderRadiusLG: 14,
      controlHeight: 36,
      fontFamily: 'inherit',
    },
  };
}

export function useAntdTheme(): ThemeConfig {
  const [config, setConfig] = useState<ThemeConfig>(readAntdTheme);
  useEffect(() => {
    const update = () => setConfig(readAntdTheme());
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: THEME_ATTRS,
    });
    return () => observer.disconnect();
  }, []);
  return config;
}
