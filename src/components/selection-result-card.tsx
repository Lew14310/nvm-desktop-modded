/**
 * 选中翻译结果卡片：应用内弹窗与系统级划词小窗共用同一套结构与样式。
 * 点击任一条即触发 onPick（由调用方负责复制、提示与关闭）。
 */
import { Check, Copy } from 'lucide-react';
import type { CSSProperties, MouseEventHandler, Ref } from 'react';
import { useTranslation } from 'react-i18next';

import {
  formatTranslationInline,
  selectionCopyText,
  type SelectionTranslation,
} from '@/lib/selection-translate';
import type { ZhEnWord } from '@/lib/zh-en-dict';

type SelectionResultCardProps = {
  result: SelectionTranslation;
  /** 刚复制的文本，与某条结果一致时把复制图标换成对勾 */
  copied?: string | null;
  className?: string;
  cardRef?: Ref<HTMLDivElement>;
  style?: CSSProperties;
  onPick: (word: ZhEnWord, copyText: string) => void;
  onMouseDown?: MouseEventHandler<HTMLDivElement>;
};

export const SelectionResultCard: React.FC<SelectionResultCardProps> = ({
  result,
  copied,
  className,
  cardRef,
  style,
  onPick,
  onMouseDown,
}) => {
  const { t } = useTranslation();
  return (
    <div
      ref={cardRef}
      className={className ? `nvmd-selpop ${className}` : 'nvmd-selpop'}
      data-direction={result.direction}
      role='dialog'
      aria-label={t('Sel-Trans-Label')}
      style={style}
      onMouseDown={onMouseDown}
    >
      <div className='nvmd-selpop-head'>
        <span className='nvmd-selpop-dir'>
          {result.direction === 'zh-en'
            ? t('Sel-Trans-ZhEn')
            : t('Sel-Trans-EnZh')}
        </span>
        <span className='nvmd-selpop-source' title={result.source}>
          {result.source}
        </span>
        <span className='nvmd-selpop-hint'>{t('Sel-Trans-Copy')}</span>
      </div>
      <div className='nvmd-selpop-list'>
        {result.words.map((word, index) => {
          const target = selectionCopyText(result.direction, word);
          const done = Boolean(copied) && copied === target;
          return (
            <button
              key={`${word.word}-${index}`}
              type='button'
              className='nvmd-selpop-item'
              title={t('Sel-Trans-Copy')}
              onClick={() => onPick(word, target)}
            >
              <span className='nvmd-selpop-body'>
                <span className='nvmd-selpop-toprow'>
                  <span className='nvmd-selpop-word'>{word.word}</span>
                  {word.phonetic && (
                    <span className='nvmd-selpop-phonetic'>
                      /{word.phonetic}/
                    </span>
                  )}
                </span>
                <span className='nvmd-selpop-def'>
                  {formatTranslationInline(word.translation)}
                </span>
              </span>
              {done ? (
                <Check
                  className='nvmd-selpop-copy is-done'
                  aria-hidden='true'
                />
              ) : (
                <Copy className='nvmd-selpop-copy' aria-hidden='true' />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
