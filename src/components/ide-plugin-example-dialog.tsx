/**
 * 自定义插件示例说明弹窗：展示 Schema v2 清单示例、字段说明与使用要点。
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
        <pre className='nvmd-ide-plugin-guide-code'>
          <code>{IDE_CUSTOM_PLUGIN_EXAMPLE}</code>
        </pre>
        <ul className='nvmd-ide-plugin-guide-tips'>
          <li>{t('WebIde-Plugins-Custom-Example-Tip-Formats')}</li>
          <li>{t('WebIde-Plugins-Custom-Example-Tip-Scope')}</li>
        </ul>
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
