import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, Check, Copy } from 'lucide-react';

import { Button } from '@/components/ui';
import { CodeSnippet } from '@/components/code-snippet';
import { PageHeader } from '@/components/page-header';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { getExePath } from '@/services/cmds';
import { SettingTabs } from './setting-tabs';

/**
 * AI 任务联动 MCP。
 *
 * 原来这块塞在设置表单最底下，和「保存」按钮共用一屏；配好一次之后基本不再动，
 * 却一直占着设置页的滚动高度。拆成独立页后：配置片段、提问模板、生效说明可以
 * 摊开写，设置页也就只剩真正需要频繁调的项。
 */
function McpPage() {
  const { t } = useTranslation();
  // MCP 配置依赖当前可执行文件路径，挂载后再取一次
  const [mcpConfig, setMcpConfig] = useState('');
  const [configCopied, copyConfig] = useCopyToClipboard();
  const [promptCopied, copyPrompt] = useCopyToClipboard();

  const mcpPrompt = [
    '连上之后先做两件事：',
    '1. 调用 nvm_status，读我本机的真实环境（当前 Node、项目数、主题、安装目录）；',
    '2. 调用 nvm_capabilities，看完整能力清单、任务配方和可配置项。',
    '然后用我的真实数据回答：',
    '· 我现在这套环境是什么情况？',
    '· 你能干什么、都有什么功能？',
    '· 我有哪些活可以直接交给你做、大概怎么用？',
    '之后我说「换主题 / 改配色 / 调透明度 / 换语言 / 挪导航 / 改快捷键」，',
    '你直接用 update_settings 改，改完告诉我生效了没有。',
  ].join('\n');

  useEffect(() => {
    void (async () => {
      try {
        const exePath = await getExePath();
        setMcpConfig(
          JSON.stringify(
            {
              mcpServers: {
                'nvm-desktop': { command: exePath, args: ['--mcp'] },
              },
            },
            null,
            2,
          ),
        );
      } catch {
        // 取不到路径就只展示说明，不影响页面其余部分
      }
    })();
  }, []);

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <PageHeader
        icon={Bot}
        title={t('MCP-Section')}
        description={t('MCP-Desc-Short')}
      />
      <SettingTabs />
      <div className='scrollbar-hidden min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain pb-2'>
        <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
          <h3 className='flex items-center gap-2 text-xs font-semibold'>
            <Bot className='size-3.5 text-muted-foreground' />
            {t('MCP-Config')}
          </h3>
          <p className='text-xs leading-relaxed text-muted-foreground'>
            {t('MCP-Desc')}
          </p>
          {mcpConfig && <CodeSnippet>{mcpConfig}</CodeSnippet>}
          <div className='flex flex-wrap items-center gap-2'>
            <Button
              type='button'
              size='sm'
              className='h-9 gap-1.5 border-0 px-3 text-xs'
              disabled={!mcpConfig}
              onClick={() => void copyConfig(mcpConfig)}
            >
              {configCopied === mcpConfig ? (
                <Check className='size-3.5' />
              ) : (
                <Copy className='size-3.5' />
              )}
              {t(configCopied === mcpConfig ? 'MCP-Copied' : 'MCP-Copy-Config')}
            </Button>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              className='h-9 gap-1.5 px-3 text-xs'
              onClick={() => void copyPrompt(mcpPrompt)}
            >
              {promptCopied === mcpPrompt ? (
                <Check className='size-3.5' />
              ) : (
                <Copy className='size-3.5' />
              )}
              {t(promptCopied === mcpPrompt ? 'MCP-Copied' : 'MCP-Copy-Prompt')}
            </Button>
          </div>
        </section>
        <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
          <h3 className='flex items-center gap-2 text-xs font-semibold'>
            <Bot className='size-3.5 text-muted-foreground' />
            {t('MCP-Ask-Title')}
          </h3>
          <div className='rounded-lg bg-inset-70 p-3 text-[0.65rem] leading-relaxed text-muted-foreground'>
            <p>{t('MCP-Ask-Hint')}</p>
            <pre className='mt-1.5 font-mono text-[0.6rem] whitespace-pre-wrap break-all text-popover-foreground'>
              {mcpPrompt}
            </pre>
          </div>
          <p className='text-[0.625rem] leading-relaxed text-muted-foreground'>
            {t('MCP-Note')}
          </p>
        </section>
      </div>
    </div>
  );
}

export const Component = McpPage;
export default McpPage;
