import { ThemeBody } from '@/components/theme-customizer';
import { SettingTabs } from './setting-tabs';

/** 主题定制：内容体与抽屉共用一份实现，这里只做页面包装（带「设置」的二级菜单）。 */
function ThemePage() {
  return <ThemeBody tabs={<SettingTabs />} />;
}

export const Component = ThemePage;
export default ThemePage;
