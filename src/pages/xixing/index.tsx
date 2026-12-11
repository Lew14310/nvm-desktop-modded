import { Swords, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';

/**
 * 西行云游（第三方试玩版，静态文件在 public/games/xixing-yunyou）。
 *
 * 用 iframe 隔离：它自带 540×960 固定舞台、BGM 和 localStorage 存档，
 * 与主应用的路由、主题、存档互不干扰；刷新只重建 iframe，不动主进程。
 */
export function XixingYunyouPage() {
  const { t } = useTranslation();
  const [nonce, setNonce] = useState(0);

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <PageHeader
        icon={Swords}
        title={t('xixing')}
        description={t('Xixing-Desc')}
        actions={
          <Button
            size='sm'
            variant='outline'
            onClick={() => setNonce((n) => n + 1)}
          >
            <RotateCw className='size-3.5' />
            {t('Xixing-Reload')}
          </Button>
        }
      />
      <div className='min-h-0 flex-1 overflow-hidden rounded-lg border border-border/60 bg-[#241c4e]'>
        <iframe
          key={nonce}
          title={t('xixing')}
          src='/games/xixing-yunyou/index.html'
          className='size-full border-0'
          allow='autoplay; fullscreen'
        />
      </div>
    </div>
  );
}

export const Component = XixingYunyouPage;
export default XixingYunyouPage;
