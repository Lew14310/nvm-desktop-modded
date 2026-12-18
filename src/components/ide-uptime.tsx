/**
 * 状态栏里的「已安全运行」计时：每个开发工具窗口（独立的 React 根）各自计时，
 * 挂载即从秒开始，按 月/天/小时/分/秒 从最大非零单位展示。
 */
import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatUptime } from '@/lib/ide-uptime';

export const IdeUptime: React.FC = () => {
  const { t } = useTranslation();
  const [startedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const tick = () => setElapsed(Date.now() - startedAt);
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const time = formatUptime(elapsed, {
    month: t('WebIde-Uptime-Month'),
    day: t('WebIde-Uptime-Day'),
    hour: t('WebIde-Uptime-Hour'),
    minute: t('WebIde-Uptime-Minute'),
    second: t('WebIde-Uptime-Second'),
  });

  return (
    <span className='nvmd-ide-status-uptime' title={t('WebIde-Uptime-Tip')}>
      <ShieldCheck aria-hidden='true' />
      <span>{t('WebIde-Uptime', { time })}</span>
    </span>
  );
};
