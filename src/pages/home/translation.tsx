import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  CheckCircle2,
  Download,
  FileArchive,
  Languages,
  LoaderCircle,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui';
import { refreshZhEnDictionary } from '@/lib/zh-en-dict';
import {
  translationPackImport,
  translationPackRemove,
  translationPackStatus,
} from '@/services/cmds';
import { SettingTabs } from './setting-tabs';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

/** 设置 → 翻译：导入 / 移除外部完整翻译词库压缩包。 */
function TranslationPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Nvmd.TranslationPackStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'import' | 'remove' | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        setStatus(await translationPackStatus());
      } catch (err) {
        toast.error(t('Translation-Pack-Status-Failed'), {
          description: String(err),
        });
      } finally {
        setLoading(false);
      }
    })();
  }, [t]);

  const handleImport = async () => {
    let selected: string | string[] | null = null;
    try {
      selected = await openDialog({
        multiple: false,
        filters: [
          { name: t('Translation-Pack-File-Type'), extensions: ['gz'] },
        ],
      });
    } catch (err) {
      toast.error(t('Translation-Pack-Import-Failed'), {
        description: String(err),
      });
      return;
    }
    if (!selected || Array.isArray(selected)) return;
    setBusy('import');
    try {
      const next = await translationPackImport(selected);
      setStatus(next);
      refreshZhEnDictionary();
      toast.success(t('Translation-Pack-Imported'));
    } catch (err) {
      toast.error(t('Translation-Pack-Import-Failed'), {
        description: String(err),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async () => {
    if (!window.confirm(t('Translation-Pack-Remove-Confirm'))) return;
    setBusy('remove');
    try {
      const next = await translationPackRemove();
      setStatus(next);
      refreshZhEnDictionary();
      toast.success(t('Translation-Pack-Removed'));
    } catch (err) {
      toast.error(t('Translation-Pack-Remove-Failed'), {
        description: String(err),
      });
    } finally {
      setBusy(null);
    }
  };

  const installed = Boolean(status?.installed);
  const meta = status?.meta ?? null;

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <SettingTabs />
      <div className='scrollbar-hidden min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain pb-2'>
        <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
          <h3 className='flex items-center gap-2 text-xs font-semibold'>
            <Languages className='size-3.5 text-muted-foreground' />
            {t('Translation-Pack-Title')}
          </h3>
          <p className='text-xs leading-relaxed text-muted-foreground'>
            {t('Translation-Pack-Description')}
          </p>

          <div className='space-y-2 rounded-lg bg-inset-60 p-3'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='text-xs font-medium'>
                {t('Translation-Pack-Status')}
              </span>
              <span
                className={
                  installed
                    ? 'inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-[0.625rem] font-medium text-primary'
                    : 'inline-flex items-center gap-1 rounded-full bg-inset-70 px-2 py-0.5 text-[0.625rem] font-medium text-muted-foreground'
                }
              >
                {installed ? (
                  <CheckCircle2 className='size-3' aria-hidden='true' />
                ) : (
                  <FileArchive className='size-3' aria-hidden='true' />
                )}
                {installed
                  ? t('Translation-Pack-Installed')
                  : t('Translation-Pack-Bundled')}
              </span>
            </div>
            {loading ? (
              <span className='inline-flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground'>
                <LoaderCircle
                  className='size-3 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
                {t('Translation-Pack-Checking')}
              </span>
            ) : installed && status ? (
              <div className='space-y-1 text-[0.6875rem] leading-relaxed text-muted-foreground'>
                {meta && meta.words > 0 && (
                  <p>
                    {t('Translation-Pack-Stats', {
                      words: meta.words.toLocaleString(),
                      terms: meta.terms.toLocaleString(),
                    })}
                  </p>
                )}
                <p>
                  {t('Translation-Pack-Files', {
                    size: formatBytes(status.bytes),
                    archive: formatBytes(status.archiveBytes),
                  })}
                </p>
                {status.importedAt > 0 && (
                  <p>
                    {t('Translation-Pack-Imported-At', {
                      time: new Date(status.importedAt).toLocaleString(),
                    })}
                  </p>
                )}
                <p className='font-mono text-[0.625rem] break-all opacity-75'>
                  {status.path}
                </p>
              </div>
            ) : (
              <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
                {t('Translation-Pack-Bundled-Hint')}
              </p>
            )}
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            <Button
              type='button'
              size='sm'
              className='h-9 gap-1.5 px-3 text-xs'
              disabled={busy !== null}
              onClick={() => void handleImport()}
            >
              {busy === 'import' ? (
                <LoaderCircle
                  className='size-3.5 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
              ) : (
                <Download className='size-3.5' aria-hidden='true' />
              )}
              {installed
                ? t('Translation-Pack-Reimport')
                : t('Translation-Pack-Import')}
            </Button>
            {installed && (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='h-9 gap-1.5 px-3 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive'
                disabled={busy !== null}
                onClick={() => void handleRemove()}
              >
                {busy === 'remove' ? (
                  <LoaderCircle
                    className='size-3.5 animate-spin motion-reduce:animate-none'
                    aria-hidden='true'
                  />
                ) : (
                  <Trash2 className='size-3.5' aria-hidden='true' />
                )}
                {t('Translation-Pack-Remove')}
              </Button>
            )}
          </div>

          <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
            {t('Translation-Pack-File-Hint')}
          </p>
        </section>
      </div>
    </div>
  );
}

export const Component = TranslationPage;
export default TranslationPage;
