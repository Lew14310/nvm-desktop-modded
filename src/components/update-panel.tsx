import { check, type Update } from '@tauri-apps/plugin-updater';
import { getVersion } from '@tauri-apps/api/app';
import { Download, LoaderCircle, RefreshCw, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Progress } from '@/components/ui';
import { APP_VERSION } from '@/lib/app-version';
import { relaunch } from '@/services/cmds';

type Status =
  | 'idle'
  | 'checking'
  | 'latest'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error';

const isDev = import.meta.env.DEV;

/**
 * Version + updater block for the settings drawer.
 *
 * The manifest lives at `<repo>/releases/latest/download/latest.json`, written
 * by the release workflow; the pubkey in tauri.conf.json must match the private
 * key used there, otherwise every downloaded bundle is rejected.
 */
export function UpdatePanel() {
  const { t } = useTranslation();
  const [version, setVersion] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [percent, setPercent] = useState(0);
  const [notes, setNotes] = useState('');
  const updateRef = useRef<Update | null>(null);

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

  const onCheck = async () => {
    setStatus('checking');
    setError('');
    setNotes('');
    setPercent(0);
    try {
      const update = await check();
      updateRef.current = update;
      if (update) {
        setNotes(update.body ?? '');
        setStatus('available');
      } else {
        setStatus('latest');
      }
    } catch (err) {
      setError(String(err));
      setStatus('error');
    }
  };

  const onInstall = async () => {
    const update = updateRef.current;
    if (!update) return;
    setStatus('downloading');
    setPercent(0);
    setError('');
    let total = 0;
    let received = 0;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
        } else if (event.event === 'Progress') {
          received += event.data.chunkLength;
          if (total > 0) {
            setPercent(Math.min(99, Math.round((received / total) * 100)));
          }
        } else if (event.event === 'Finished') {
          setPercent(100);
        }
      });
      setStatus('ready');
    } catch (err) {
      setError(String(err));
      setStatus('error');
    }
  };

  const busy = status === 'checking' || status === 'downloading';

  let summary = t('Update-Current', { version: version || '—' });
  if (status === 'checking') summary = t('Update-Checking');
  else if (status === 'latest') summary = t('Update-Latest');
  else if (status === 'available') summary = t('Update-Available');
  else if (status === 'downloading')
    summary = t('Update-Downloading', { percent });
  else if (status === 'ready') summary = t('Update-Ready');
  else if (status === 'error') summary = `${t('Update-Failed')}：${error}`;

  return (
    <section className='space-y-3 rounded-xl bg-surface-35 p-4'>
      <h3 className='flex items-center gap-2 text-xs font-semibold'>
        <RefreshCw className='size-3.5 text-muted-foreground' />
        {t('Update-Section')}
      </h3>

      <div className='flex items-center justify-between gap-3 rounded-lg bg-inset-70 p-3'>
        <div className='min-w-0'>
          <p className='text-xs font-medium'>
            {t('Update-Current-Version')} v{version || '…'}
          </p>
          <p
            className='mt-0.5 text-xs break-words text-muted-foreground'
            role={status === 'error' ? 'alert' : 'status'}
          >
            {summary}
          </p>
        </div>
        {status === 'available' ? (
          <Button size='xs' type='button' onClick={onInstall}>
            <Download />
            {t('Update-Download')}
          </Button>
        ) : status === 'ready' ? (
          <Button size='xs' type='button' onClick={() => relaunch()}>
            <RotateCcw />
            {t('Update-Restart')}
          </Button>
        ) : (
          <Button
            size='xs'
            type='button'
            variant='outline'
            disabled={busy}
            onClick={onCheck}
          >
            {busy ? <LoaderCircle className='animate-spin' /> : <RefreshCw />}
            {busy ? t('Update-Checking') : t('Update-Check')}
          </Button>
        )}
      </div>

      {status === 'downloading' && (
        <Progress
          value={percent}
          aria-label={t('Update-Downloading', { percent })}
        />
      )}

      {status === 'available' && notes && (
        <p className='max-h-24 overflow-y-auto rounded-lg bg-inset-70 p-3 text-xs leading-relaxed whitespace-pre-line text-muted-foreground'>
          {notes}
        </p>
      )}

      {isDev && (
        <p className='text-xs leading-relaxed text-muted-foreground'>
          {t('Update-Dev-Notice')}
        </p>
      )}
    </section>
  );
}
