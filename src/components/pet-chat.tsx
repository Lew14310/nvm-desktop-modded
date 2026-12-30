/**
 * 桌宠「深深」的 AI 对话面板：贴在桌宠旁边的玻璃小窗。
 * 逻辑都在 usePetChat（src/lib/pet-chat.ts），这里只负责渲染与输入。
 */
import {
  Eraser,
  LoaderCircle,
  Power,
  MessageSquare,
  Send,
  Square,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';

import { cn } from '@/lib/utils';
import { PET_CHAT_SUGGESTIONS, type PetChatController } from '@/lib/pet-chat';

const AVATAR_SRC = '/pet/avatar.png';

type Props = {
  style: CSSProperties;
  chat: PetChatController;
  onClose: () => void;
  onImportModel: () => void;
};

function describeStatus(chat: PetChatController): {
  text: string;
  tone: 'on' | 'off' | 'busy' | 'idle';
} {
  if (chat.runtime === 'checking')
    return { text: '正在检查本地 AI…', tone: 'busy' };
  if (chat.runtime === 'desktop-only')
    return { text: '本地 AI 仅在桌面端可用', tone: 'off' };
  if (chat.runtime === 'not-installed') return { text: '未挂载', tone: 'off' };
  if (chat.engine === 'starting')
    return { text: '正在挂载本地 AI…', tone: 'busy' };
  if (chat.engine === 'mounted') {
    return { text: `本地 AI · ${chat.modelName || '已挂载'}`, tone: 'on' };
  }
  return { text: '未挂载', tone: 'idle' };
}

export function PetChat({ style, chat, onClose, onImportModel }: Props) {
  const [input, setInput] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const status = describeStatus(chat);
  const unavailable =
    chat.runtime === 'desktop-only' || chat.runtime === 'not-installed';
  const lastBotId = [...chat.messages]
    .reverse()
    .find((m) => m.role === 'assistant')?.id;

  // 新消息 / 流式增量时滚到底
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.messages, chat.streaming]);

  // 打开面板先聚焦输入框（不可用时聚焦无用）
  useEffect(() => {
    if (chat.runtime === 'ready') inputRef.current?.focus();
  }, [chat.runtime]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (chat.streaming) {
      chat.stop();
      return;
    }
    const text = input.trim();
    if (!text || chat.runtime !== 'ready') return;
    chat.send(text);
    setInput('');
  };

  return (
    <section
      className='nvmd-pet-chat'
      style={style}
      role='dialog'
      aria-label='和深深聊天'
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <header className='nvmd-pet-chat-head'>
        <img
          className='nvmd-pet-chat-avatar'
          src={AVATAR_SRC}
          alt=''
          draggable={false}
        />
        <div className='nvmd-pet-chat-title'>
          <strong>深深</strong>
          <span data-tone={status.tone}>{status.text}</span>
        </div>
        <button
          type='button'
          className='nvmd-pet-chat-icon'
          title='清空对话'
          aria-label='清空对话'
          disabled={!chat.messages.length || chat.streaming}
          onClick={chat.clear}
        >
          <Eraser />
        </button>
        <button
          type='button'
          className='nvmd-pet-chat-icon'
          title='关闭'
          aria-label='关闭聊天'
          onClick={onClose}
        >
          <X />
        </button>
      </header>

      <div className='nvmd-pet-chat-body' ref={bodyRef}>
        {chat.runtime === 'checking' ? (
          <div className='nvmd-pet-chat-empty'>
            <span className='nvmd-pet-chat-empty-icon'>
              <LoaderCircle className='nvmd-pet-spin' />
            </span>
            <p className='nvmd-pet-chat-empty-title'>正在检查本地 AI…</p>
          </div>
        ) : unavailable ? (
          <div className='nvmd-pet-chat-empty'>
            <span className='nvmd-pet-chat-empty-icon'>
              <MessageSquare />
            </span>
            <p className='nvmd-pet-chat-empty-title'>
              {chat.runtime === 'desktop-only'
                ? '本地 AI 只在桌面端可用'
                : '还没有导入本地模型'}
            </p>
            <p className='nvmd-pet-chat-empty-hint'>
              {chat.runtime === 'desktop-only'
                ? '在桌面端打开 NVM Desktop，深深就能接上本机的本地模型陪你聊天啦。'
                : '到「设置 → 翻译」导入 Qwen3.5-4B 模型后，再回来和深深聊天吧。'}
            </p>
            {chat.runtime === 'not-installed' ? (
              <button
                type='button'
                className='nvmd-pet-chat-cta'
                onClick={onImportModel}
              >
                去导入本地模型
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {chat.messages.length === 0 ? (
              <div className='nvmd-pet-chat-empty'>
                <span className='nvmd-pet-chat-empty-icon'>
                  <MessageSquare />
                </span>
                <p className='nvmd-pet-chat-empty-title'>主人，想聊点什么？</p>
                <p className='nvmd-pet-chat-empty-hint'>
                  本机本地模型回答，简短可爱、不联网。
                </p>
                {chat.engine !== 'mounted' ? (
                  <button
                    type='button'
                    className='nvmd-pet-chat-cta'
                    disabled={chat.engine === 'starting'}
                    onClick={chat.mount}
                  >
                    {chat.engine === 'starting' ? (
                      <LoaderCircle className='nvmd-pet-spin' />
                    ) : (
                      <Power />
                    )}
                    {chat.engine === 'starting' ? '正在唤醒…' : '挂载本地 AI'}
                  </button>
                ) : null}
              </div>
            ) : null}

            {chat.messages.map((message) => {
              const isUser = message.role === 'user';
              const waiting = !isUser && !message.content;
              return (
                <div
                  key={message.id}
                  className={cn('nvmd-pet-chat-row', isUser && 'is-user')}
                >
                  <div className='nvmd-pet-chat-msg'>
                    {waiting ? (
                      <span
                        className='nvmd-pet-chat-dots'
                        aria-label='正在思考'
                      >
                        <i />
                        <i />
                        <i />
                      </span>
                    ) : (
                      message.content
                    )}
                    {!waiting &&
                    !isUser &&
                    chat.streaming &&
                    message.id === lastBotId ? (
                      <span
                        className='nvmd-pet-chat-caret'
                        aria-hidden='true'
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </>
        )}

        {chat.error ? (
          <div className='nvmd-pet-chat-error' role='alert'>
            <span>{chat.error}</span>
            <button
              type='button'
              aria-label='知道了'
              title='知道了'
              onClick={chat.dismissError}
            >
              <X />
            </button>
          </div>
        ) : null}
      </div>

      {!unavailable && chat.runtime !== 'checking' ? (
        <div className='nvmd-pet-chat-foot'>
          {chat.messages.length === 0 && !chat.error ? (
            <div className='nvmd-pet-chat-chips'>
              {PET_CHAT_SUGGESTIONS.map((text) => (
                <button
                  key={text}
                  type='button'
                  disabled={chat.streaming}
                  onClick={() => chat.send(text)}
                >
                  {text}
                </button>
              ))}
            </div>
          ) : null}
          <form className='nvmd-pet-chat-form' onSubmit={submit}>
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder='和深深说点什么…'
              aria-label='输入消息'
              maxLength={400}
              autoComplete='off'
              disabled={chat.streaming}
            />
            <button
              type='submit'
              className={cn('nvmd-pet-chat-send', chat.streaming && 'is-stop')}
              aria-label={chat.streaming ? '停止回答' : '发送'}
              title={chat.streaming ? '停止回答' : '发送'}
              onMouseDown={(event) => {
                // 阻止点按钮时输入框失焦
                event.preventDefault();
              }}
            >
              {chat.streaming ? <Square /> : <Send />}
            </button>
          </form>
        </div>
      ) : null}
    </section>
  );
}
