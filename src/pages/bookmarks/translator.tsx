/**
 * 收藏夹搜索框下的离线双语翻译卡片。
 * 输入框自动识别中 / 英：中文→英文候选，英文→中文释义；
 * 单词、短语、整句都能译（整句优先查词典，查不到按词直译）。
 * 全部词条来自本地 ECDICT：内置精简词库，或设置里导入的完整大词库。
 */
import {
  ArrowLeftRight,
  Check,
  Copy,
  LoaderCircle,
  Volume2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { translateTextWithEngine } from '@/lib/bergamot-engine';
import { cn } from '@/lib/utils';
import {
  detectTranslationDirection,
  formatTranslationInline,
  selectionCopyText,
  translateText,
  type SelectionTranslation,
} from '@/lib/selection-translate';
import {
  loadZhEnDictionary,
  normalizeZhEnQuery,
  subscribeZhEnDictionaryChange,
  ZH_EN_EXAMPLES,
  type ZhEnDictionary,
} from '@/lib/zh-en-dict';

const canSpeak = () =>
  typeof window !== 'undefined' &&
  'speechSynthesis' in window &&
  typeof SpeechSynthesisUtterance !== 'undefined';

export const BookmarkTranslator: React.FC = () => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [dict, setDict] = useState<ZhEnDictionary | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const [copiedValue, copyValue] = useCopyToClipboard();
  const inputRef = useRef<HTMLInputElement>(null);
  const aliveRef = useRef(true);
  const loadRef = useRef(0);
  const loadingRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      loadRef.current += 1;
    };
  }, []);

  const load = useCallback(() => {
    if (!aliveRef.current || loadingRef.current || dict) return;
    const seq = ++loadRef.current;
    loadingRef.current = true;
    setFailed(false);
    loadZhEnDictionary()
      .then((loaded) => {
        if (!aliveRef.current || seq !== loadRef.current) return;
        loadingRef.current = false;
        setDict(loaded);
      })
      .catch(() => {
        if (!aliveRef.current || seq !== loadRef.current) return;
        loadingRef.current = false;
        setFailed(true);
      });
  }, [dict]);

  // 导入 / 移除完整词库后丢掉当前词库，输入框有内容时会自动重新加载
  useEffect(
    () =>
      subscribeZhEnDictionaryChange(() => {
        loadRef.current += 1;
        loadingRef.current = false;
        setFailed(false);
        setDict(null);
      }),
    [],
  );

  const trimmed = query.trim();
  const hasQuery = trimmed.length > 0;

  // 首次输入才加载词库：完整词库约 60MB，不该在刚打开收藏夹时预载
  useEffect(() => {
    if (!hasQuery || dict || failed || loadingRef.current) return;
    load();
  }, [hasQuery, dict, failed, load]);

  const direction = detectTranslationDirection(query);
  const syncResult = useMemo(
    () => (dict && trimmed ? translateText(dict, trimmed) : null),
    [dict, trimmed],
  );
  const [engineState, setEngineState] = useState<{
    dict: ZhEnDictionary;
    query: string;
    result: SelectionTranslation | null;
  } | null>(null);

  // 已导入 Bergamot 模型时整句走本地神经引擎；未导入或失败自动回退词典直译
  useEffect(() => {
    if (!dict || !trimmed) return;
    let cancelled = false;
    void translateTextWithEngine(dict, trimmed)
      .then((next) => {
        if (!cancelled) {
          setEngineState({ dict, query: trimmed, result: next });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEngineState({ dict, query: trimmed, result: null });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dict, trimmed]);

  const engineSettled =
    Boolean(dict) &&
    engineState !== null &&
    engineState.dict === dict &&
    engineState.query === trimmed;
  const result =
    dict && trimmed
      ? engineSettled
        ? (engineState?.result ?? syncResult)
        : syncResult
      : null;
  const enginePending = hasQuery && Boolean(dict) && !engineSettled && !result;
  const sentence = result?.sentence ?? null;
  const words = result?.words ?? [];
  const normalizedZh =
    direction === 'zh-en' && !result ? normalizeZhEnQuery(trimmed) : '';
  const suggestions = useMemo(() => {
    if (!dict || !normalizedZh || normalizedZh.length > 30) return [];
    return dict.suggest(normalizedZh);
  }, [dict, normalizedZh]);

  const safeActive = words.length ? Math.min(active, words.length - 1) : 0;
  const current = words.length ? words[safeActive] : null;
  const copyTarget = sentence
    ? sentence.text
    : current
      ? selectionCopyText(direction, current)
      : '';
  const copied = Boolean(copyTarget) && copiedValue === copyTarget;
  const speakTarget =
    direction === 'zh-en'
      ? (current?.word ?? sentence?.text ?? '')
      : (current?.word ?? '');
  const speakable = canSpeak() && Boolean(speakTarget);

  const retry = () => {
    loadRef.current += 1;
    loadingRef.current = false;
    setFailed(false);
    load();
  };

  const updateQuery = (value: string) => {
    setQuery(value);
    setActive(0);
  };

  const pickTerm = (term: string) => {
    updateQuery(term);
    inputRef.current?.focus();
  };

  const handleCopy = async () => {
    if (!copyTarget) return;
    const ok = await copyValue(copyTarget);
    if (!ok) return;
    const preview =
      copyTarget.length > 28 ? `${copyTarget.slice(0, 28)}…` : copyTarget;
    toast.success(t('ZhEn-Copied', { word: preview.replace(/\s+/g, ' ') }));
  };

  const handleSpeak = () => {
    if (!speakTarget || !canSpeak()) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(speakTarget);
    utterance.lang = 'en-US';
    utterance.rate = 0.95;
    synth.speak(utterance);
  };

  return (
    <section className='nvmd-zhen' aria-label={t('ZhEn-Source')}>
      <div className='nvmd-zhen-pane nvmd-zhen-source'>
        <div className='nvmd-zhen-bar'>
          <span className='nvmd-zhen-lang'>{t('ZhEn-Lang-Zh')}</span>
          <ArrowLeftRight
            className='nvmd-zhen-arrow size-3.5'
            aria-hidden='true'
          />
          <span className='nvmd-zhen-lang'>{t('ZhEn-Lang-En')}</span>
          {query && (
            <button
              type='button'
              className='nvmd-zhen-clear'
              aria-label={t('ZhEn-Clear')}
              title={t('ZhEn-Clear')}
              onClick={() => {
                updateQuery('');
                inputRef.current?.focus();
              }}
            >
              <X className='size-3.5' aria-hidden='true' />
            </button>
          )}
        </div>
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => updateQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query) {
              event.preventDefault();
              updateQuery('');
            }
          }}
          placeholder={t('ZhEn-Placeholder')}
          aria-label={t('ZhEn-Placeholder')}
          className='nvmd-zhen-input'
          spellCheck={false}
          autoComplete='off'
        />
      </div>

      <div className='nvmd-zhen-pane nvmd-zhen-result'>
        <div className='nvmd-zhen-bar nvmd-zhen-result-bar'>
          <span className='nvmd-zhen-source-tag' title='ECDICT · MIT'>
            {direction === 'zh-en' ? t('ZhEn-Source') : t('ZhEn-Source-EnZh')}
            {dict?.source === 'pack' && !sentence?.engine && (
              <span className='nvmd-zhen-pack-tag'>{t('ZhEn-Pack-Tag')}</span>
            )}
            {sentence?.engine && (
              <span className='nvmd-zhen-pack-tag'>{t('ZhEn-Engine-Tag')}</span>
            )}
          </span>
          {(current || sentence) && (
            <div className='nvmd-zhen-actions'>
              {!sentence && words.length > 1 && (
                <div className='nvmd-zhen-cands'>
                  {words.map((item, index) => (
                    <button
                      key={item.word}
                      type='button'
                      aria-pressed={index === safeActive}
                      onClick={() => setActive(index)}
                      className={cn(
                        'nvmd-zhen-cand',
                        index === safeActive && 'is-active',
                      )}
                    >
                      {item.word}
                    </button>
                  ))}
                </div>
              )}
              {copyTarget && (
                <button
                  type='button'
                  className='nvmd-zhen-iconbtn'
                  aria-label={
                    sentence || direction === 'en-zh'
                      ? t('ZhEn-Copy-Def')
                      : t('ZhEn-Copy')
                  }
                  title={
                    sentence || direction === 'en-zh'
                      ? t('ZhEn-Copy-Def')
                      : t('ZhEn-Copy')
                  }
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check className='size-3.5' aria-hidden='true' />
                  ) : (
                    <Copy className='size-3.5' aria-hidden='true' />
                  )}
                </button>
              )}
              {speakable && (
                <button
                  type='button'
                  className='nvmd-zhen-iconbtn'
                  aria-label={t('ZhEn-Speak')}
                  title={t('ZhEn-Speak')}
                  onClick={handleSpeak}
                >
                  <Volume2 className='size-3.5' aria-hidden='true' />
                </button>
              )}
            </div>
          )}
        </div>

        <div className='nvmd-zhen-body'>
          {!hasQuery ? (
            <div className='nvmd-zhen-empty'>
              <span>{t('ZhEn-Empty')}</span>
              <div className='nvmd-zhen-chips'>
                <span className='nvmd-zhen-hint'>{t('ZhEn-Examples')}</span>
                {ZH_EN_EXAMPLES.map((term) => (
                  <button
                    key={term}
                    type='button'
                    className='nvmd-zhen-chip'
                    onClick={() => pickTerm(term)}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          ) : failed ? (
            <button type='button' className='nvmd-zhen-retry' onClick={retry}>
              {t('ZhEn-Load-Failed')}
            </button>
          ) : !dict ? (
            <span className='nvmd-zhen-loading'>
              <LoaderCircle
                className='size-3.5 animate-spin motion-reduce:animate-none'
                aria-hidden='true'
              />
              {t('ZhEn-Loading')}
            </span>
          ) : enginePending ? (
            <span className='nvmd-zhen-loading'>
              <LoaderCircle
                className='size-3.5 animate-spin motion-reduce:animate-none'
                aria-hidden='true'
              />
              {t('ZhEn-Translating')}
            </span>
          ) : sentence ? (
            <div className='nvmd-zhen-sentence'>
              <div className='nvmd-zhen-sentblock'>
                <span className='nvmd-zhen-sentlabel'>{t('ZhEn-Gloss')}</span>
                <p className='nvmd-zhen-senttext'>{sentence.text}</p>
              </div>
              {sentence.segments.length > 0 && (
                <div className='nvmd-zhen-segs'>
                  {sentence.segments.map((segment, index) => (
                    <div
                      key={`${segment.source}-${index}`}
                      className='nvmd-zhen-seg'
                    >
                      <span className='nvmd-zhen-segsrc'>
                        {segment.source}
                      </span>
                      <span className='nvmd-zhen-segdef'>
                        {segment.translated ??
                          (segment.words.length
                            ? direction === 'zh-en'
                              ? segment.words
                                  .slice(0, 3)
                                  .map((item) => item.word)
                                  .join(' / ')
                              : formatTranslationInline(
                                  segment.words[0].translation,
                                )
                            : segment.preserved
                              ? t('Sel-Trans-Kept')
                              : '—')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : current ? (
            <div className='nvmd-zhen-entry'>
              <div className='nvmd-zhen-wordrow'>
                <span
                  className={cn(
                    'nvmd-zhen-word',
                    /\s/.test(current.word) && 'is-phrase',
                  )}
                >
                  {current.word}
                </span>
                {current.phonetic && (
                  <span className='nvmd-zhen-phonetic'>
                    /{current.phonetic}/
                  </span>
                )}
              </div>
              {current.translation && (
                <p
                  className={cn(
                    'nvmd-zhen-def',
                    direction === 'en-zh' && 'is-zh',
                  )}
                  title={formatTranslationInline(current.translation)}
                >
                  {formatTranslationInline(current.translation)}
                </p>
              )}
            </div>
          ) : (
            <div className='nvmd-zhen-empty'>
              <span className='nvmd-zhen-nomatch'>
                {t('ZhEn-No-Match', { query: trimmed })}
              </span>
              {suggestions.length > 0 && (
                <div className='nvmd-zhen-chips'>
                  <span className='nvmd-zhen-hint'>
                    {t('ZhEn-Suggestions')}
                  </span>
                  {suggestions.map((term) => (
                    <button
                      key={term}
                      type='button'
                      className='nvmd-zhen-chip'
                      onClick={() => pickTerm(term)}
                    >
                      {term}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
