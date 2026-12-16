import { getVersion } from '@tauri-apps/api/app';
import { check } from '@tauri-apps/plugin-updater';
import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Dialog, DialogContent, DialogTitle } from '@/components/ui';
import { UpdatePanel } from '@/components/update-panel';
import { APP_VERSION } from '@/lib/app-version';
import { cn } from '@/lib/utils';

type CardStatus = 'idle' | 'checking' | 'latest' | 'available';

/** 侧栏底部更新卡：启动后静默检查，点开复用完整更新面板 */
export function SidebarUpdateCard() {
  const { t } = useTranslation();
  const [version, setVersion] = useState('');
  const [status, setStatus] = useState<CardStatus>('checking');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getVersion()
      .then((value) => {
        if (!cancelled) setVersion(value);
      })
      .catch(() => {
        if (!cancelled) setVersion(APP_VERSION);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    check()
      .then((update) => {
        if (!cancelled) setStatus(update ? 'available' : 'latest');
      })
      .catch(() => {
        if (!cancelled) setStatus('idle');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  let title = t('Update-Check');
  let subtitle = version ? `v${version}` : '';
  if (status === 'checking') {
    title = t('Update-Checking');
  } else if (status === 'latest') {
    title = t('Update-Latest');
    subtitle = version
      ? `v${version} · ${t('Update-Just-Checked')}`
      : t('Update-Just-Checked');
  } else if (status === 'available') {
    title = t('Update-Available');
    subtitle = version ? `v${version}` : '';
  }

  return (
    <>
      <button
        type='button'
        className='nvmd-update-card'
        title={t('Update-Section')}
        onClick={() => setOpen(true)}
      >
        <span
          className={cn(
            'nvmd-update-dot',
            status === 'available' && 'available',
            status === 'idle' && 'idle',
          )}
        />
        <span className='nvmd-update-text'>
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </span>
        <RefreshCw aria-hidden='true' />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='gap-0 p-0 sm:max-w-md'>
          <DialogTitle className='sr-only'>{t('Update-Section')}</DialogTitle>
          <div className='p-4'>
            <UpdatePanel />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
