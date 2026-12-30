import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { LoaderCircle, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Input, Switch } from '@/components/ui';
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

function formatTime(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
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
    <div className='nvmd-page-shell'>
      <SettingTabs />
      <div className='nvmd-page-scroll scrollbar-hidden'>
        {/* 01 完整翻译词库 */}
        <section className='nvmd-card'>
          <div className='nvmd-gh'>
            <h3>{t('Translation-Pack-Title')}</h3>
            <span className='nvmd-chip-st'>
              <i
                className={cn(
                  'nvmd-dot',
                  installed && 'is-ok',
                  loading && 'is-warn',
                )}
              />
              {installed
                ? t('Translation-Pack-Installed')
                : t('Translation-Pack-Bundled')}
            </span>
          </div>
          <p className='nvmd-gdesc'>{t('Translation-Pack-Description')}</p>
          {loading ? (
            <p className='nvmd-hint nvmd-inline-loading'>
              <LoaderCircle
                className='size-3 animate-spin'
                aria-hidden='true'
              />
              {t('Translation-Pack-Checking')}
            </p>
          ) : installed && status ? (
            <div className='nvmd-kv'>
              <b>
                <i className='nvmd-dot is-ok' />
                {t('Translation-Pack-Status')}
              </b>
              {meta && meta.words > 0 && (
                <div className='nvmd-kv-row'>
                  <span>{t('Translation-Kv-Words')}</span>
                  <em className='nvmd-num'>
                    {t('Translation-Pack-Words', {
                      words: meta.words.toLocaleString(),
                      terms: meta.terms.toLocaleString(),
                    })}
                  </em>
                </div>
              )}
              <div className='nvmd-kv-row'>
                <span>{t('Translation-Kv-Archive')}</span>
                <em className='nvmd-num'>
                  {t('Translation-Pack-Files-Value', {
                    size: formatBytes(status.bytes),
                    archive: formatBytes(status.archiveBytes),
                  })}
                </em>
              </div>
              {status.importedAt > 0 && (
                <div className='nvmd-kv-row'>
                  <span>{t('Translation-Kv-Imported')}</span>
                  <em className='nvmd-num'>{formatTime(status.importedAt)}</em>
                </div>
              )}
              <div className='nvmd-kv-row'>
                <span>{t('Translation-Kv-Path')}</span>
                <em className='is-mono'>{status.path}</em>
              </div>
            </div>
          ) : (
            <p className='nvmd-hint'>{t('Translation-Pack-Bundled-Hint')}</p>
          )}
          <div className='nvmd-acts'>
            <button
              type='button'
              className='nvmd-btn nvmd-btn-soft nvmd-btn-sm'
              disabled={busy !== null}
              onClick={() => void handleImport()}
            >
              {busy === 'import' ? (
                <LoaderCircle
                  className='size-3.5 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
              ) : (
                <Upload className='size-3.5' aria-hidden='true' />
              )}
              {installed
                ? t('Translation-Pack-Reimport')
                : t('Translation-Pack-Import')}
            </button>
            {installed && (
              <button
                type='button'
                className='nvmd-btn nvmd-btn-sm is-danger'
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
              </button>
            )}
          </div>
          <p className='nvmd-hint'>{t('Translation-Pack-File-Hint')}</p>
        </section>

        {/* 02 神经翻译引擎 */}
        <section className='nvmd-card'>
          <div className='nvmd-gh'>
            <h3>{t('Engine-Title')}</h3>
            <span className='nvmd-chip-st'>
              <i
                className={cn(
                  'nvmd-dot',
                  engineInstalled && 'is-ok',
                  engineLoading && 'is-warn',
                )}
              />
              {engineInstalled ? t('Engine-Installed') : t('Engine-Bundled')}
            </span>
          </div>
          <p className='nvmd-gdesc'>{t('Engine-Description')}</p>
          {engineLoading ? (
            <p className='nvmd-hint nvmd-inline-loading'>
              <LoaderCircle
                className='size-3 animate-spin'
                aria-hidden='true'
              />
              {t('Translation-Pack-Checking')}
            </p>
          ) : engineInstalled && engine ? (
            <div className='nvmd-kv'>
              <b>
                <i className='nvmd-dot is-ok' />
                {t('Translation-Pack-Status')}
              </b>
              <div className='nvmd-kv-row'>
                <span>{t('Translation-Kv-Model')}</span>
                <em className='nvmd-num'>
                  {t('Engine-Stats-Value', {
                    size: formatBytes(engine.bytes),
                    archive: formatBytes(engine.archiveBytes),
                  })}
                </em>
              </div>
              {engineDirections.length > 0 && (
                <div className='nvmd-kv-row'>
                  <span>{t('Translation-Kv-Directions')}</span>
                  <em>
                    {engineDirections
                      .map((key) =>
                        key === 'enzh'
                          ? t('Engine-Dir-EnZh')
                          : key === 'zhen'
                            ? t('Engine-Dir-ZhEn')
                            : key,
                      )
                      .join(' · ')}
                  </em>
                </div>
              )}
              {engine.version && (
                <div className='nvmd-kv-row'>
                  <span>{t('Translation-Kv-Version')}</span>
                  <em className='is-mono'>{engine.version}</em>
                </div>
              )}
              {engine.importedAt > 0 && (
                <div className='nvmd-kv-row'>
                  <span>{t('Translation-Kv-Imported')}</span>
                  <em className='nvmd-num'>{formatTime(engine.importedAt)}</em>
                </div>
              )}
              <div className='nvmd-kv-row'>
                <span>{t('Translation-Kv-Path')}</span>
                <em className='is-mono'>{engine.dir}</em>
              </div>
            </div>
          ) : (
            <p className='nvmd-hint'>{t('Engine-Bundled-Hint')}</p>
          )}
          <div className='nvmd-acts'>
            <button
              type='button'
              className='nvmd-btn nvmd-btn-soft nvmd-btn-sm'
              disabled={engineBusy !== null}
              onClick={() => void handleEngineImport()}
            >
              {engineBusy === 'import' ? (
                <LoaderCircle
                  className='size-3.5 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
              ) : (
                <Upload className='size-3.5' aria-hidden='true' />
              )}
              {engineInstalled ? t('Engine-Reimport') : t('Engine-Import')}
            </button>
            {engineInstalled && (
              <button
                type='button'
                className='nvmd-btn nvmd-btn-sm is-danger'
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
              </button>
            )}
          </div>
          <p className='nvmd-hint'>{t('Engine-File-Hint')}</p>
        </section>

        {/* 03 本地 AI */}
        <section className='nvmd-card'>
          <div className='nvmd-gh'>
            <h3>{t('Llm-Title')}</h3>
            <span className='nvmd-chip-st'>
              <i
                className={cn(
                  'nvmd-dot',
                  llmInstalled && 'is-ok',
                  llmLoading && 'is-warn',
                )}
              />
              {llmInstalled ? t('Llm-Installed') : t('Llm-Bundled')}
            </span>
          </div>
          <p className='nvmd-gdesc'>{t('Llm-Description')}</p>
          {llmLoading ? (
            <p className='nvmd-hint nvmd-inline-loading'>
              <LoaderCircle
                className='size-3 animate-spin'
                aria-hidden='true'
              />
              {t('Translation-Pack-Checking')}
            </p>
          ) : llmInstalled && llm ? (
            <div className='nvmd-kv'>
              <b>
                <i className='nvmd-dot is-ok' />
                {t('Llm-Status')}
              </b>
              <div className='nvmd-kv-row'>
                <span>{t('Translation-Kv-Model')}</span>
                <em className='nvmd-num'>
                  {t('Llm-Stats', {
                    name: llm.name || 'GGUF',
                    size: formatBytes(llm.bytes),
                  })}
                </em>
              </div>
              {llm.importedAt > 0 && (
                <div className='nvmd-kv-row'>
                  <span>{t('Translation-Kv-Imported')}</span>
                  <em className='nvmd-num'>{formatTime(llm.importedAt)}</em>
                </div>
              )}
              <div className='nvmd-kv-row'>
                <span>{t('Translation-Kv-Path')}</span>
                <em className='is-mono'>{llm.path}</em>
              </div>
            </div>
          ) : (
            <p className='nvmd-hint'>{t('Llm-Bundled-Hint')}</p>
          )}
          <div className='nvmd-acts'>
            <button
              type='button'
              className='nvmd-btn nvmd-btn-soft nvmd-btn-sm'
              disabled={llmBusy !== null}
              onClick={() => void handleLlmImport()}
            >
              {llmBusy === 'import' ? (
                <LoaderCircle
                  className='size-3.5 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
              ) : (
                <Upload className='size-3.5' aria-hidden='true' />
              )}
              {llmInstalled ? t('Llm-Reimport') : t('Llm-Import')}
            </button>
            {llmInstalled && (
              <button
                type='button'
                className='nvmd-btn nvmd-btn-sm is-danger'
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
              </button>
            )}
          </div>
          <p className='nvmd-hint'>{t('Llm-File-Hint')}</p>
        </section>

        {/* 04 划词替换 */}
        <section className='nvmd-card'>
          <div className='nvmd-gh'>
            <h3>{t('Replace-Config-Title')}</h3>
          </div>
          <p className='nvmd-gdesc'>{t('Replace-Config-Description')}</p>
          <div className='nvmd-row nvmd-replace-first'>
            <div className='nvmd-row-b'>
              <b>{t('Replace-Camel')}</b>
              <span>{t('Replace-Camel-Hint')}</span>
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
          <div className={cn('nvmd-row is-col', replace.camelCase && 'is-dim')}>
            <div className='nvmd-row-b'>
              <b>{t('Replace-Separator')}</b>
            </div>
            <div className='nvmd-seg nvmd-seg-wrap'>
              {SEPARATOR_PRESETS.map((preset) => {
                const active = replace.separator === preset;
                const label =
                  preset === ' ' ? t('Replace-Separator-Space') : preset;
                return (
                  <button
                    key={preset === ' ' ? 'space' : preset}
                    type='button'
                    aria-pressed={active}
                    className={cn('nvmd-seg-item', active && 'on')}
                    disabled={replace.camelCase}
                    onClick={() => updateReplace({ separator: preset })}
                  >
                    {label}
                  </button>
                );
              })}
              <Input
                aria-label={t('Replace-Separator-Custom')}
                placeholder={t('Replace-Separator-Custom')}
                className='nvmd-inp nvmd-sep-custom'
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
            <p className='nvmd-hint'>{t('Replace-Separator-Hint')}</p>
          </div>
          <div className='nvmd-row'>
            <span className='nvmd-row-label'>{t('Replace-Preview')}</span>
            <code className='nvmd-preview-code'>
              {formatReplacement('medical record', replace) ||
                t('Replace-Separator-Space')}
            </code>
            <span className='nvmd-hint nvmd-inline-hint'>
              {t('Replace-Preview-From')}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}

export const Component = TranslationPage;
export default TranslationPage;
