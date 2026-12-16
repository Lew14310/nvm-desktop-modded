import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { DateTimeTool } from './datetime-calc';
import { EncodeDecodeTool } from './encode-decode';
import { HtmlMarkdownTool } from './html-markdown';
import { JsonDiffTool } from './json-diff';
import { MockDataTool } from './mock-data';
import { PostmanTool } from './postman';
import { QrCodeTool } from './qr-code';
import { RegexTool } from './regexp';

const TOOLS = [
  { id: 'mock', label: 'Tools-Tab-Mock' },
  { id: 'diff', label: 'Tools-Tab-Diff' },
  { id: 'regex', label: 'Tools-Tab-Regex' },
  { id: 'codec', label: 'Tools-Tab-Codec' },
  { id: 'time', label: 'Tools-Tab-Time' },
  { id: 'markdown', label: 'Tools-Tab-Markdown' },
  { id: 'post', label: 'Tools-Tab-Post' },
  { id: 'qr', label: 'Tools-Tab-Qr' },
] as const;

type ToolId = (typeof TOOLS)[number]['id'];

/**
 * 工具：一条横向 tab 切工具，tab 用本地 state 而不是路由。
 * 所有工具都常驻挂载、只切 display —— 来回切标签时已经填好的内容和结果
 * 不会丢（对比工具里丢一次粘贴的 JSON 很致命）。
 */
function ToolsPage() {
  const { t } = useTranslation();
  const [active, setActive] = useState<ToolId>('mock');

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <div className='nvmd-seg-scroll shrink-0'>
        <div role='tablist' aria-label={t('Tools')} className='nvmd-seg-tabs'>
          {TOOLS.map(({ id, label }) => {
            const selected = active === id;
            return (
              <button
                key={id}
                type='button'
                role='tab'
                aria-selected={selected}
                onClick={() => setActive(id)}
                className={cn('nvmd-seg-tab', selected && 'on')}
              >
                {t(label)}
              </button>
            );
          })}
        </div>
      </div>

      <div
        className={cn(
          'min-h-0 flex-1 flex-col',
          active === 'mock' ? 'flex' : 'hidden',
        )}
      >
        <MockDataTool />
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 flex-col',
          active === 'diff' ? 'flex' : 'hidden',
        )}
      >
        <JsonDiffTool />
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 flex-col',
          active === 'regex' ? 'flex' : 'hidden',
        )}
      >
        <RegexTool />
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 flex-col',
          active === 'codec' ? 'flex' : 'hidden',
        )}
      >
        <EncodeDecodeTool />
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 flex-col',
          active === 'time' ? 'flex' : 'hidden',
        )}
      >
        <DateTimeTool />
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 flex-col',
          active === 'markdown' ? 'flex' : 'hidden',
        )}
      >
        <HtmlMarkdownTool />
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 flex-col',
          active === 'post' ? 'flex' : 'hidden',
        )}
      >
        <PostmanTool />
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 flex-col',
          active === 'qr' ? 'flex' : 'hidden',
        )}
      >
        <QrCodeTool />
      </div>
    </div>
  );
}

export const Component = ToolsPage;
export default ToolsPage;
