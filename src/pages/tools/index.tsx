import {
  CalendarClock,
  Code2,
  Dices,
  FileCode2,
  FileJson2,
  QrCode,
  Regex,
  Send,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/page-header';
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
  { id: 'mock', label: 'Tools-Tab-Mock', icon: Dices },
  { id: 'diff', label: 'Tools-Tab-Diff', icon: FileJson2 },
  { id: 'regex', label: 'Tools-Tab-Regex', icon: Regex },
  { id: 'codec', label: 'Tools-Tab-Codec', icon: Code2 },
  { id: 'time', label: 'Tools-Tab-Time', icon: CalendarClock },
  { id: 'markdown', label: 'Tools-Tab-Markdown', icon: FileCode2 },
  { id: 'post', label: 'Tools-Tab-Post', icon: Send },
  { id: 'qr', label: 'Tools-Tab-Qr', icon: QrCode },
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
      <PageHeader
        icon={Wrench}
        title={t('Tools')}
        description={t('Tools-Desc')}
      />

      <div
        role='tablist'
        aria-label={t('Tools')}
        className='scrollbar-hidden flex shrink-0 items-center gap-1 overflow-x-auto'
      >
        {TOOLS.map(({ id, label, icon: Icon }) => {
          const selected = active === id;
          return (
            <button
              key={id}
              type='button'
              role='tab'
              aria-selected={selected}
              onClick={() => setActive(id)}
              className={cn(
                'flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors',
                selected
                  ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              <Icon className='size-4' strokeWidth={1.7} aria-hidden='true' />
              {t(label)}
            </button>
          );
        })}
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
