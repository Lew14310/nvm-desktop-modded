/**
 * 收藏夹搜索框下的离线中→英单词翻译卡片。
 * 左侧输入中文，右侧给出英文候选、音标与中文释义；点候选可切换，
 * 支持复制英文与系统语音朗读，全部词条来自本地 ECDICT 精简词库。
 */
import {
  ArrowLeftRight,
  Check,
  Copy,
  LoaderCircle,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { cn } from '@/lib/utils';
import {
  loadZhEnDictionary,
  normalizeZhEnQuery,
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
  const [copiedWord, copyWord] = useCopyToClipboard();
  const inputRef = useRef<HTMLInputElement>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    const load = () => {
      loadZhEnDictionary()
        .then((loaded) => {
          if (aliveRef.current) setDict(loaded);
        })
        .catch(() => {
          if (aliveRef.current) setFailed(true);
        });
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(load, { timeout: 1200 });
      return () => {
        aliveRef.current = false;
        window.cancelIdleCallback(id);
      };
    }
    const timer = window.setTimeout(load, 300);
    return () => {
      aliveRef.current = false;
      window.clearTimeout(timer);
    };
  }, []);

  const normalized = normalizeZhEnQuery(query);
  const words = useMemo(
    () => (dict && normalized ? dict.lookup(normalized) : []),
    [dict, normalized],
  );
  const suggestions = useMemo(
    () => (dict && normalized && !words.length ? dict.suggest(normalized) : []),
    [dict, normalized, words.length],
  );
  const safeActive = words.length ? Math.min(active, words.length - 1) : 0;
  const current = words.length ? words[safeActive] : null;

  const retry = () => {
    if (!aliveRef.current) return;
    setFailed(false);
    loadZhEnDictionary()
      .then((loaded) => setDict(loaded))
      .catch(() => setFailed(true));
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
    if (!current) return;
    const ok = await copyWord(current.word);
    if (ok) toast.success(t('ZhEn-Copied', { word: current.word }));
  };

  const handleSpeak = () => {
    if (!current || !canSpeak()) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(current.word);
    utterance.lang = 'en-US';
    utterance.rate = 0.95;
    synth.speak(utterance);
  };

  const speakable = canSpeak();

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
            {t('ZhEn-Source')}
          </span>
          {current && (
            <div className='nvmd-zhen-actions'>
              {words.length > 1 && (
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
              <button
                type='button'
                className='nvmd-zhen-iconbtn'
                aria-label={t('ZhEn-Copy')}
                title={t('ZhEn-Copy')}
                onClick={() => void handleCopy()}
              >
                {copiedWord === current.word ? (
                  <Check className='size-3.5' aria-hidden='true' />
                ) : (
                  <Copy className='size-3.5' aria-hidden='true' />
                )}
              </button>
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
          {!normalized ? (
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
          ) : current ? (
            <div className='nvmd-zhen-entry'>
              <div className='nvmd-zhen-wordrow'>
                <span className='nvmd-zhen-word'>{current.word}</span>
                {current.phonetic && (
                  <span className='nvmd-zhen-phonetic'>
                    /{current.phonetic}/
                  </span>
                )}
              </div>
              {current.translation && (
                <p
                  className='nvmd-zhen-def'
                  title={current.translation.replace(/\\n/g, '\n')}
                >
                  {current.translation
                    .replace(/\\n/g, '\n')
                    .split('\n')
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .map((line) => line.replace(/^\[计\]\s*/, ''))
                    .join(' / ')}
                </p>
              )}
            </div>
          ) : (
            <div className='nvmd-zhen-empty'>
              <span className='nvmd-zhen-nomatch'>
                {t('ZhEn-No-Match', { query: normalized })}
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
