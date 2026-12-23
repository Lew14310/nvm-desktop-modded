import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  CheckCircle2,
  Cpu,
  Download,
  FileArchive,
  Languages,
  LoaderCircle,
  Replace,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button, Input, Switch } from '@/components/ui';
import { refreshTranslationEngine } from '@/lib/bergamot-engine';
import { refreshLlmModel } from '@/lib/llm-engine';
import {
  SEPARATOR_PRESETS,
  formatReplacement,
  readReplaceSettings,
  subscribeReplaceSettings,
  writeReplaceSettings,
  type ReplaceSettings,
} from '@/lib/selection-replace';
import { refreshZhEnDictionary } from '@/lib/zh-en-dict';
import {
  llmModelImport,
  llmModelRemove,
  llmModelStatus,
  translationEngineImport,
  translationEngineRemove,
  translationEngineStatus,
  translationPackImport,
  translationPackRemove,
  translationPackStatus,
} from '@/services/cmds';
import { cn } from '@/lib/utils';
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
  const [engine, setEngine] = useState<Nvmd.TranslationEngineStatus | null>(
    null,
  );
  const [engineLoading, setEngineLoading] = useState(true);
  const [engineBusy, setEngineBusy] = useState<'import' | 'remove' | null>(
    null,
  );
  const [llm, setLlm] = useState<Nvmd.LlmModelStatus | null>(null);
  const [llmLoading, setLlmLoading] = useState(true);
  const [llmBusy, setLlmBusy] = useState<'import' | 'remove' | null>(null);
  const [replace, setReplace] = useState<ReplaceSettings>(() =>
    readReplaceSettings(),
  );

  useEffect(
    () => subscribeReplaceSettings(() => setReplace(readReplaceSettings())),
    [],
  );

  const updateReplace = (patch: Partial<ReplaceSettings>) => {
    const next = { ...replace, ...patch };
    setReplace(next);
    writeReplaceSettings(next);
  };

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
      try {
        setEngine(await translationEngineStatus());
      } catch (err) {
        toast.error(t('Engine-Status-Failed'), {
          description: String(err),
        });
      } finally {
        setEngineLoading(false);
      }
      try {
        setLlm(await llmModelStatus());
      } catch (err) {
        toast.error(t('Llm-Status-Failed'), {
          description: String(err),
        });
      } finally {
        setLlmLoading(false);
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

  const handleEngineImport = async () => {
    let selected: string | string[] | null = null;
    try {
      selected = await openDialog({
        multiple: false,
        filters: [{ name: t('Engine-File-Type'), extensions: ['zip'] }],
      });
    } catch (err) {
      toast.error(t('Engine-Import-Failed'), {
        description: String(err),
      });
      return;
    }
    if (!selected || Array.isArray(selected)) return;
    setEngineBusy('import');
    try {
      const next = await translationEngineImport(selected);
      setEngine(next);
      refreshTranslationEngine();
      toast.success(t('Engine-Imported'));
    } catch (err) {
      toast.error(t('Engine-Import-Failed'), {
        description: String(err),
      });
    } finally {
      setEngineBusy(null);
    }
  };

  const handleEngineRemove = async () => {
    if (!window.confirm(t('Engine-Remove-Confirm'))) return;
    setEngineBusy('remove');
    try {
      const next = await translationEngineRemove();
      setEngine(next);
      refreshTranslationEngine();
      toast.success(t('Engine-Removed'));
    } catch (err) {
      toast.error(t('Engine-Remove-Failed'), {
        description: String(err),
      });
    } finally {
      setEngineBusy(null);
    }
  };

  const handleLlmImport = async () => {
    let selected: string | string[] | null = null;
    try {
      selected = await openDialog({
        multiple: false,
        filters: [{ name: t('Llm-File-Type'), extensions: ['zip', 'gguf'] }],
      });
    } catch (err) {
      toast.error(t('Llm-Import-Failed'), {
        description: String(err),
      });
      return;
    }
    if (!selected || Array.isArray(selected)) return;
    setLlmBusy('import');
    try {
      const next = await llmModelImport(selected);
      setLlm(next);
      refreshLlmModel();
      toast.success(t('Llm-Imported'));
    } catch (err) {
      toast.error(t('Llm-Import-Failed'), {
        description: String(err),
      });
    } finally {
      setLlmBusy(null);
    }
  };

  const handleLlmRemove = async () => {
    if (!window.confirm(t('Llm-Remove-Confirm'))) return;
    setLlmBusy('remove');
    try {
      const next = await llmModelRemove();
      setLlm(next);
      refreshLlmModel();
      toast.success(t('Llm-Removed'));
    } catch (err) {
      toast.error(t('Llm-Remove-Failed'), {
        description: String(err),
      });
    } finally {
      setLlmBusy(null);
    }
  };

  const installed = Boolean(status?.installed);
  const meta = status?.meta ?? null;
  const engineInstalled = Boolean(engine?.installed);
  const llmInstalled = Boolean(llm?.installed);
  const engineDirections = engine?.directions
    ? Object.keys(engine.directions)
    : [];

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

        <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
          <h3 className='flex items-center gap-2 text-xs font-semibold'>
            <Cpu className='size-3.5 text-muted-foreground' />
            {t('Engine-Title')}
          </h3>
          <p className='text-xs leading-relaxed text-muted-foreground'>
            {t('Engine-Description')}
          </p>

          <div className='space-y-2 rounded-lg bg-inset-60 p-3'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='text-xs font-medium'>
                {t('Translation-Pack-Status')}
              </span>
              <span
                className={
                  engineInstalled
                    ? 'inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-[0.625rem] font-medium text-primary'
                    : 'inline-flex items-center gap-1 rounded-full bg-inset-70 px-2 py-0.5 text-[0.625rem] font-medium text-muted-foreground'
                }
              >
                {engineInstalled ? (
                  <CheckCircle2 className='size-3' aria-hidden='true' />
                ) : (
                  <FileArchive className='size-3' aria-hidden='true' />
                )}
                {engineInstalled ? t('Engine-Installed') : t('Engine-Bundled')}
              </span>
            </div>
            {engineLoading ? (
              <span className='inline-flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground'>
                <LoaderCircle
                  className='size-3 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
                {t('Translation-Pack-Checking')}
              </span>
            ) : engineInstalled && engine ? (
              <div className='space-y-1 text-[0.6875rem] leading-relaxed text-muted-foreground'>
                <p>
                  {t('Engine-Stats', {
                    size: formatBytes(engine.bytes),
                    archive: formatBytes(engine.archiveBytes),
                  })}
                </p>
                {engineDirections.length > 0 && (
                  <div className='flex flex-wrap items-center gap-1.5'>
                    <span>{t('Engine-Directions')}</span>
                    {engineDirections.map((key) => (
                      <span
                        key={key}
                        className='rounded bg-inset-70 px-1.5 py-0.5 text-[0.625rem] text-foreground'
                      >
                        {key === 'enzh'
                          ? t('Engine-Dir-EnZh')
                          : key === 'zhen'
                            ? t('Engine-Dir-ZhEn')
                            : key}
                      </span>
                    ))}
                  </div>
                )}
                {engine.version && (
                  <p>{t('Engine-Version', { version: engine.version })}</p>
                )}
                {engine.importedAt > 0 && (
                  <p>
                    {t('Engine-Imported-At', {
                      time: new Date(engine.importedAt).toLocaleString(),
                    })}
                  </p>
                )}
                <p className='font-mono text-[0.625rem] break-all opacity-75'>
                  {engine.dir}
                </p>
              </div>
            ) : (
              <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
                {t('Engine-Bundled-Hint')}
              </p>
            )}
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            <Button
              type='button'
              size='sm'
              className='h-9 gap-1.5 px-3 text-xs'
              disabled={engineBusy !== null}
              onClick={() => void handleEngineImport()}
            >
              {engineBusy === 'import' ? (
                <LoaderCircle
                  className='size-3.5 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
              ) : (
                <Download className='size-3.5' aria-hidden='true' />
              )}
              {engineInstalled ? t('Engine-Reimport') : t('Engine-Import')}
            </Button>
            {engineInstalled && (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='h-9 gap-1.5 px-3 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive'
                disabled={engineBusy !== null}
                onClick={() => void handleEngineRemove()}
              >
                {engineBusy === 'remove' ? (
                  <LoaderCircle
                    className='size-3.5 animate-spin motion-reduce:animate-none'
                    aria-hidden='true'
                  />
                ) : (
                  <Trash2 className='size-3.5' aria-hidden='true' />
                )}
                {t('Engine-Remove')}
              </Button>
            )}
          </div>

          <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
            {t('Engine-File-Hint')}
          </p>
        </section>

        <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
          <h3 className='flex items-center gap-2 text-xs font-semibold'>
            <Sparkles className='size-3.5 text-muted-foreground' />
            {t('Llm-Title')}
          </h3>
          <p className='text-xs leading-relaxed text-muted-foreground'>
            {t('Llm-Description')}
          </p>

          <div className='space-y-2 rounded-lg bg-inset-60 p-3'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='text-xs font-medium'>{t('Llm-Status')}</span>
              <span
                className={
                  llmInstalled
                    ? 'inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-[0.625rem] font-medium text-primary'
                    : 'inline-flex items-center gap-1 rounded-full bg-inset-70 px-2 py-0.5 text-[0.625rem] font-medium text-muted-foreground'
                }
              >
                {llmInstalled ? (
                  <CheckCircle2 className='size-3' aria-hidden='true' />
                ) : (
                  <FileArchive className='size-3' aria-hidden='true' />
                )}
                {llmInstalled ? t('Llm-Installed') : t('Llm-Bundled')}
              </span>
            </div>
            {llmLoading ? (
              <span className='inline-flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground'>
                <LoaderCircle
                  className='size-3 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
                {t('Translation-Pack-Checking')}
              </span>
            ) : llmInstalled && llm ? (
              <div className='space-y-1 text-[0.6875rem] leading-relaxed text-muted-foreground'>
                <p>
                  {t('Llm-Stats', {
                    name: llm.name || 'GGUF',
                    size: formatBytes(llm.bytes),
                  })}
                </p>
                {llm.importedAt > 0 && (
                  <p>
                    {t('Llm-Imported-At', {
                      time: new Date(llm.importedAt).toLocaleString(),
                    })}
                  </p>
                )}
                <p className='font-mono text-[0.625rem] break-all opacity-75'>
                  {llm.path}
                </p>
              </div>
            ) : (
              <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
                {t('Llm-Bundled-Hint')}
              </p>
            )}
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            <Button
              type='button'
              size='sm'
              className='h-9 gap-1.5 px-3 text-xs'
              disabled={llmBusy !== null}
              onClick={() => void handleLlmImport()}
            >
              {llmBusy === 'import' ? (
                <LoaderCircle
                  className='size-3.5 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
              ) : (
                <Download className='size-3.5' aria-hidden='true' />
              )}
              {llmInstalled ? t('Llm-Reimport') : t('Llm-Import')}
            </Button>
            {llmInstalled && (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='h-9 gap-1.5 px-3 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive'
                disabled={llmBusy !== null}
                onClick={() => void handleLlmRemove()}
              >
                {llmBusy === 'remove' ? (
                  <LoaderCircle
                    className='size-3.5 animate-spin motion-reduce:animate-none'
                    aria-hidden='true'
                  />
                ) : (
                  <Trash2 className='size-3.5' aria-hidden='true' />
                )}
                {t('Llm-Remove')}
              </Button>
            )}
          </div>

          <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
            {t('Llm-File-Hint')}
          </p>
        </section>

        <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
          <h3 className='flex items-center gap-2 text-xs font-semibold'>
            <Replace className='size-3.5 text-muted-foreground' />
            {t('Replace-Config-Title')}
          </h3>
          <p className='text-xs leading-relaxed text-muted-foreground'>
            {t('Replace-Config-Description')}
          </p>

          <div className='space-y-3 rounded-lg bg-inset-60 p-3'>
            <div className='flex items-center justify-between gap-3'>
              <div className='min-w-0'>
                <label htmlFor='replace-camel' className='text-xs font-medium'>
                  {t('Replace-Camel')}
                </label>
                <p className='mt-0.5 text-[0.6875rem] leading-relaxed text-muted-foreground'>
                  {t('Replace-Camel-Hint')}
                </p>
              </div>
              <Switch
                id='replace-camel'
                checked={replace.camelCase}
                onCheckedChange={(checked) =>
                  updateReplace({ camelCase: checked })
                }
                aria-label={t('Replace-Camel')}
              />
            </div>

            <div
              className={cn(
                'space-y-2 border-t border-border/60 pt-3',
                replace.camelCase && 'opacity-55',
              )}
            >
              <p className='text-xs font-medium'>{t('Replace-Separator')}</p>
              <div className='flex flex-wrap items-center gap-1.5'>
                {SEPARATOR_PRESETS.map((preset) => {
                  const active = replace.separator === preset;
                  const label =
                    preset === ' ' ? t('Replace-Separator-Space') : preset;
                  return (
                    <Button
                      key={preset === ' ' ? 'space' : preset}
                      type='button'
                      size='sm'
                      variant={active ? 'default' : 'outline'}
                      className='h-7 px-2.5 text-[0.6875rem]'
                      disabled={replace.camelCase}
                      onClick={() => updateReplace({ separator: preset })}
                    >
                      {label}
                    </Button>
                  );
                })}
                <Input
                  aria-label={t('Replace-Separator-Custom')}
                  placeholder={t('Replace-Separator-Custom')}
                  className='h-7 w-24 text-[0.6875rem]'
                  maxLength={8}
                  disabled={replace.camelCase}
                  value={replace.separator === ' ' ? '' : replace.separator}
                  onChange={(event) =>
                    updateReplace({
                      separator: event.target.value || ' ',
                    })
                  }
                />
              </div>
              <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
                {t('Replace-Separator-Hint')}
              </p>
            </div>

            <div className='flex flex-wrap items-center gap-2 border-t border-border/60 pt-3 text-[0.6875rem] text-muted-foreground'>
              <span>{t('Replace-Preview')}</span>
              <code className='rounded bg-inset-70 px-1.5 py-0.5 font-mono text-[0.6875rem] text-foreground'>
                {formatReplacement('medical record', replace) ||
                  t('Replace-Separator-Space')}
              </code>
              <span className='opacity-70'>{t('Replace-Preview-From')}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export const Component = TranslationPage;
export default TranslationPage;
