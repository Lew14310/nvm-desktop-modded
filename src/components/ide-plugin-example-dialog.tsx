/**
 * 自定义插件示例说明弹窗：说明当前可用能力、清单字段职责、示例清单与后续规划。
 * 入口在插件面板自定义插件区的「查看插件示例说明」。
 */
import { Download, X } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { IDE_CUSTOM_PLUGIN_EXAMPLE } from '@/lib/ide-custom-plugins';

type Props = {
  onClose: () => void;
  onDownloadTemplate: () => void;
};

const FIELDS: { field: string; key: string }[] = [
  { field: 'id / name', key: 'WebIde-Plugins-Custom-Field-Id' },
  { field: 'languages', key: 'WebIde-Plugins-Custom-Field-Languages' },
  { field: 'snippets', key: 'WebIde-Plugins-Custom-Field-Snippets' },
  { field: 'prefix', key: 'WebIde-Plugins-Custom-Field-Prefix' },
  { field: 'body', key: 'WebIde-Plugins-Custom-Field-Body' },
  { field: 'description', key: 'WebIde-Plugins-Custom-Field-Description' },
  { field: 'languages / scope', key: 'WebIde-Plugins-Custom-Field-Scope' },
];

export function IdePluginExampleDialog({ onClose, onDownloadTemplate }: Props) {
  const { t } = useTranslation();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div
      className='nvmd-ide-modal nvmd-ide-modal--plugin-example'
      role='presentation'
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className='nvmd-ide-dialog nvmd-ide-dialog--plugin-example'
        role='dialog'
        aria-modal='true'
        aria-labelledby='nvmd-ide-plugin-example-title'
      >
        <header className='nvmd-ide-plugin-example-head'>
          <div>
            <p
              className='nvmd-ide-dialog-title'
              id='nvmd-ide-plugin-example-title'
            >
              <span>{t('WebIde-Plugins-Custom-Example-Title')}</span>
              <span className='nvmd-ide-plugin-dev'>
                {t('WebIde-Plugins-Custom-Dev')}
              </span>
            </p>
            <p className='nvmd-ide-dialog-hint'>
              {t('WebIde-Plugins-Custom-Example-Desc')}
            </p>
          </div>
          <button
            type='button'
            className='nvmd-ide-icon-btn'
            title={t('WebIde-Close')}
            aria-label={t('WebIde-Close')}
            autoFocus
            onClick={onClose}
          >
            <X aria-hidden='true' />
          </button>
        </header>

        <section className='nvmd-ide-plugin-example-section'>
          <h3 className='nvmd-ide-plugin-example-heading'>
            {t('WebIde-Plugins-Custom-Example-Now-Title')}
          </h3>
          <ul className='nvmd-ide-plugin-guide-tips'>
            <li>{t('WebIde-Plugins-Custom-Example-Now-Upload')}</li>
            <li>{t('WebIde-Plugins-Custom-Example-Now-Completion')}</li>
            <li>{t('WebIde-Plugins-Custom-Example-Now-Manage')}</li>
            <li>{t('WebIde-Plugins-Custom-Example-Now-Conflict')}</li>
          </ul>
        </section>

        <section className='nvmd-ide-plugin-example-section'>
          <h3 className='nvmd-ide-plugin-example-heading'>
            {t('WebIde-Plugins-Custom-Example-Fields-Title')}
          </h3>
          <pre className='nvmd-ide-plugin-guide-code'>
            <code>{IDE_CUSTOM_PLUGIN_EXAMPLE}</code>
          </pre>
          <dl className='nvmd-ide-plugin-example-fields'>
            {FIELDS.map(({ field, key }) => (
              <div className='nvmd-ide-plugin-example-field' key={field}>
                <dt>
                  <code>{field}</code>
                </dt>
                <dd>{t(key)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className='nvmd-ide-plugin-example-section'>
          <h3 className='nvmd-ide-plugin-example-heading'>
            {t('WebIde-Plugins-Custom-Example-Roadmap-Title')}
          </h3>
          <ul className='nvmd-ide-plugin-guide-tips'>
            <li>{t('WebIde-Plugins-Custom-Example-Roadmap-Now')}</li>
            <li>{t('WebIde-Plugins-Custom-Example-Roadmap-Later')}</li>
          </ul>
        </section>

        <div className='nvmd-ide-dialog-actions'>
          <button type='button' className='nvmd-ide-action' onClick={onClose}>
            {t('WebIde-Close')}
          </button>
          <button
            type='button'
            className='nvmd-ide-action is-primary'
            onClick={onDownloadTemplate}
          >
            <Download aria-hidden='true' />
            {t('WebIde-Plugins-Custom-Template')}
          </button>
        </div>
      </div>
    </div>
  );
}
