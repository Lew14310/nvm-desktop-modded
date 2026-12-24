/**
 * 翻译结果卡片：应用内划词弹窗、系统级划词小窗、书签页句子结果共用样式。
 * 整句结果（逐词直译）和单词结果二选一展示；点击任一条即触发 onPick 复制。
 * 没有翻译结果时仍渲染卡片外壳（可带 placeholder 与 footer，承载「交给我吧」AI 入口）。
 */
import { Check, Copy, Replace } from 'lucide-react';
import type { CSSProperties, MouseEventHandler, ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';

import {
  formatTranslationInline,
  selectionCopyText,
  type SelectionTranslation,
} from '@/lib/selection-translate';
import {
  formatReplacement,
  formatSentenceReplacement,
} from '@/lib/selection-replace';

type SelectionResultCardProps = {
  result: SelectionTranslation | null;
  /** 无翻译结果时显示在标题栏的原文 */
  sourceText?: string;
  /** 无翻译结果时的占位文案 */
  placeholder?: string;
  /** 卡片底部附加区（如「交给我吧」AI 问答入口） */
  footer?: ReactNode;
  /** 刚复制的文本，与某条结果一致时把复制图标换成对勾 */
  copied?: string | null;
  className?: string;
  cardRef?: Ref<HTMLDivElement>;
  style?: CSSProperties;
  onPick: (copyText: string) => void;
  /** 点击「替换」：传入按设置（驼峰 / 分隔符）转换后的文本 */
  onReplace?: (replaceText: string) => void;
  onMouseDown?: MouseEventHandler<HTMLDivElement>;
};

export const SelectionResultCard: React.FC<SelectionResultCardProps> = ({
  result,
  sourceText,
  placeholder,
  footer,
  copied,
  className,
  cardRef,
  style,
  onPick,
  onReplace,
  onMouseDown,
}) => {
  const { t } = useTranslation();
  const sentence = result?.sentence;
  const source = result?.source ?? sourceText ?? '';
  const classes = ['nvmd-selpop'];
  if (sentence) classes.push('has-sentence');
  if (!result) classes.push('is-empty');
  if (className) classes.push(className);

  return (
    <div
      ref={cardRef}
      className={classes.join(' ')}
      data-direction={result?.direction}
      role='dialog'
      aria-label={t('Sel-Trans-Label')}
      style={style}
      onMouseDown={onMouseDown}
    >
      <div className='nvmd-selpop-head'>
        {result ? (
          <span className='nvmd-selpop-dir'>
            {result.direction === 'zh-en'
              ? t('Sel-Trans-ZhEn')
              : t('Sel-Trans-EnZh')}
          </span>
        ) : null}
        <span className='nvmd-selpop-source' title={source}>
          {source}
        </span>
        {result ? (
          <span className='nvmd-selpop-hint'>{t('Sel-Trans-Copy')}</span>
        ) : null}
      </div>
      <div className='nvmd-selpop-list'>
        {!result ? (
          <div className='nvmd-selpop-empty'>{placeholder}</div>
        ) : sentence ? (
          <>
            <div className='nvmd-selpop-item is-sentence'>
              <button
                type='button'
                className='nvmd-selpop-pick nvmd-selpop-sentbtn'
                title={t('Sel-Trans-Copy')}
                onClick={() => onPick(sentence.text)}
              >
                <span className='nvmd-selpop-body'>
                  <span className='nvmd-selpop-toprow'>
                    <span className='nvmd-selpop-sentlabel'>
                      {t('Sel-Trans-Gloss')}
                    </span>
                  </span>
                  <span className='nvmd-selpop-senttext'>{sentence.text}</span>
                </span>
                {copied === sentence.text ? (
                  <Check
                    className='nvmd-selpop-copy is-done'
                    aria-hidden='true'
                  />
                ) : (
                  <Copy className='nvmd-selpop-copy' aria-hidden='true' />
                )}
              </button>
              {onReplace && (
                <button
                  type='button'
                  className='nvmd-selpop-replace'
                  title={t('Sel-Trans-Replace-Title')}
                  aria-label={t('Sel-Trans-Replace')}
                  onClick={() => onReplace(formatSentenceReplacement(sentence))}
                >
                  <Replace
                    className='nvmd-selpop-replaceicon'
                    aria-hidden='true'
                  />
                </button>
              )}
            </div>
            {sentence.segments.length > 0 && (
              <div className='nvmd-selpop-segs'>
                {sentence.segments.map((segment, index) => (
                  <div
                    key={`${segment.source}-${index}`}
                    className='nvmd-selpop-seg'
                  >
                    <span className='nvmd-selpop-segsrc'>{segment.source}</span>
                    <span className='nvmd-selpop-segdef'>
                      {segment.translated ??
                        (segment.words.length
                          ? result.direction === 'zh-en'
                            ? segment.words
                                .slice(0, 3)
                                .map((item) => item.word)
                                .join(' / ')
                            : formatTranslationInline(
                                segment.words[0].translation,
                              )
                          : segment.preserved
                            ? t('Sel-Trans-Kept')
                            : t('Sel-Trans-Unknown'))}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          result.words.map((word, index) => {
            const target = selectionCopyText(result.direction, word);
            const done = Boolean(copied) && copied === target;
            return (
              <div key={`${word.word}-${index}`} className='nvmd-selpop-item'>
                <button
                  type='button'
                  className='nvmd-selpop-pick'
                  title={t('Sel-Trans-Copy')}
                  onClick={() => onPick(target)}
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
                {onReplace && (
                  <button
                    type='button'
                    className='nvmd-selpop-replace'
                    title={t('Sel-Trans-Replace-Title')}
                    aria-label={t('Sel-Trans-Replace')}
                    onClick={() => onReplace(formatReplacement(target))}
                  >
                    <Replace
                      className='nvmd-selpop-replaceicon'
                      aria-hidden='true'
                    />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
      {footer}
    </div>
  );
};
