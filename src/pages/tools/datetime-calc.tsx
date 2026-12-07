import {
  ArrowLeftRight,
  Calculator,
  ClipboardCopy,
  Clock,
  Code2,
  Database,
  Eraser,
  ListOrdered,
  WandSparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  CODE_LANGUAGES,
  DEFAULT_TIME_ZONE,
  TIME_UNITS,
  TIME_ZONES,
  batchParse,
  durationBetween,
  formatInTimeZone,
  formatLocal,
  generateCode,
  parseTime,
  shiftTime,
  timeZoneLabel,
  timestampEntries,
  type CodeLanguage,
  type TimeUnit,
} from '@/lib/datetime-tool';

type Panel = 'parse' | 'calc' | 'timezone' | 'batch' | 'code';

const PANELS: { id: Panel; label: string; icon: typeof Clock }[] = [
  { id: 'parse', label: 'Time-Panel-Parse', icon: WandSparkles },
  { id: 'calc', label: 'Time-Panel-Calc', icon: Calculator },
  { id: 'timezone', label: 'Time-Panel-Zone', icon: ArrowLeftRight },
  { id: 'batch', label: 'Time-Panel-Batch', icon: ListOrdered },
  { id: 'code', label: 'Time-Panel-Code', icon: Code2 },
];

const zoneItems = TIME_ZONES.map((zone) => ({
  value: zone.id,
  label: timeZoneLabel(zone),
}));

const PanelTitle = ({ children }: { children: string }) => (
  <h3 className='text-[0.6875rem] font-semibold tracking-wide text-muted-foreground'>
    {children}
  </h3>
);

/** 只用来「填一个时间进输入框」 */
const nowValue = () => formatLocal(new Date());

/**
 * 解析失败时把异常收成 i18n key，成功时返回时间戳。
 * 放在组件外面，避免进 useMemo 依赖列表时把 t 也拖进去。
 */
const parseSafe = (
  text: string,
  timeZone: string,
): { timestamp: number | null; error: string | null } => {
  try {
    return { timestamp: parseTime(text, timeZone).timestamp, error: null };
  } catch (error) {
    const key = error instanceof Error ? error.message : String(error);
    return { timestamp: null, error: key };
  }
};

export function DateTimeTool() {
  const { t } = useTranslation();
  const [panel, setPanel] = useState<Panel>('parse');
  const [zone, setZone] = useState(DEFAULT_TIME_ZONE);
  const [tick, setTick] = useState(() => Date.now());

  const [input, setInput] = useState(() => nowValue());
  const [diffFrom, setDiffFrom] = useState(() =>
    formatLocal(new Date(Date.now() - 86_400_000)),
  );
  const [diffTo, setDiffTo] = useState(() => nowValue());
  const [shiftBase, setShiftBase] = useState(() => nowValue());
  const [shiftUnit, setShiftUnit] = useState<TimeUnit>('day');
  const [shiftAmount, setShiftAmount] = useState('1');
  const [shiftDirection, setShiftDirection] = useState<1 | -1>(1);
  const [zoneInput, setZoneInput] = useState(() => nowValue());
  const [zoneFrom, setZoneFrom] = useState(DEFAULT_TIME_ZONE);
  const [zoneTo, setZoneTo] = useState('UTC');
  const [batchText, setBatchText] = useState('');
  const [codeInput, setCodeInput] = useState(() => nowValue());
  const [language, setLanguage] = useState<CodeLanguage>('javascript');

  // 实时时钟：只在本机时间变化时更新，别每次渲染都读 Date.now()
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('Tools-Copied'));
    } catch {
      toast.error(t('Tools-Copy-Failed'));
    }
  };

  /** 库里的错误都是 i18n key，其余原样显示 */
  const message = (key: string): string =>
    key.startsWith('Time-Err-') ? `${t(key)}` : key;

  const parsed = useMemo(() => parseSafe(input, zone), [input, zone]);
  const detail = useMemo(
    () =>
      parsed.timestamp === null ? [] : timestampEntries(parsed.timestamp, zone),
    [parsed.timestamp, zone],
  );

  const diff = useMemo(() => {
    const from = parseSafe(diffFrom, zone).timestamp;
    const to = parseSafe(diffTo, zone).timestamp;
    if (from === null || to === null) return null;
    return durationBetween(from, to);
  }, [diffFrom, diffTo, zone]);

  const shifted = useMemo(() => {
    const base = parseSafe(shiftBase, zone).timestamp;
    const amount = Number(shiftAmount);
    if (base === null || !Number.isFinite(amount) || amount < 0) return null;
    return shiftTime(base, shiftUnit, amount, shiftDirection);
  }, [shiftBase, shiftUnit, shiftAmount, shiftDirection, zone]);

  const zoneConverted = useMemo(() => {
    const source = parseSafe(zoneInput, zoneFrom).timestamp;
    if (source === null) return null;
    return { source, target: formatInTimeZone(new Date(source), zoneTo) };
  }, [zoneInput, zoneFrom, zoneTo]);

  const batchRows = useMemo(
    () => batchParse(batchText, zone),
    [batchText, zone],
  );

  const code = useMemo(() => {
    const source = parseSafe(codeInput, zone).timestamp;
    if (source === null) return '';
    return generateCode(language, source);
  }, [codeInput, language, zone]);

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2.5'>
      {/* 实时时钟 */}
      <div className='flex shrink-0 flex-wrap items-center gap-2 rounded-xl bg-surface-35 px-2.5 py-1.5'>
        <Clock
          className='size-3 shrink-0 text-muted-foreground'
          aria-hidden='true'
        />
        <span className='font-mono text-xs tabular-nums'>
          {formatInTimeZone(new Date(tick), zone)}
        </span>
        <span className='text-[0.625rem] text-muted-foreground'>{zone}</span>
        <span className='font-mono text-[0.625rem] text-muted-foreground tabular-nums'>
          {Math.floor(tick / 1000)} · {tick}
        </span>
        <div className='ml-auto flex items-center gap-1'>
          <Select
            items={zoneItems}
            value={zone}
            onValueChange={(value) => {
              if (value) setZone(value);
            }}
          >
            <SelectTrigger
              className='h-6 w-40 border-0 bg-inset-70 text-[0.6875rem]'
              aria-label={t('Time-Zone')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              alignItemWithTrigger={false}
              align='end'
              className='max-h-[min(18rem,var(--available-height))]'
            >
              {TIME_ZONES.map((item) => (
                <SelectItem key={item.id} value={item.id} className='text-xs'>
                  {timeZoneLabel(item)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size='xs'
            variant='ghost'
            className='gap-1 text-xs'
            onClick={() => copy(tick.toString())}
          >
            <ClipboardCopy className='size-3' />
            {t('Time-Copy-Millis')}
          </Button>
        </div>
      </div>

      {/* 子面板 */}
      <div
        role='tablist'
        aria-label={t('Time')}
        className='flex shrink-0 items-center gap-1'
      >
        {PANELS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type='button'
            role='tab'
            aria-selected={panel === id}
            onClick={() => setPanel(id)}
            className={cn(
              'flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors',
              panel === id
                ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )}
          >
            <Icon className='size-3.5' strokeWidth={1.7} aria-hidden='true' />
            {t(label)}
          </button>
        ))}
      </div>

      <div className='scrollbar-hidden min-h-0 flex-1 overflow-y-auto'>
        {/* ------------------------------ 解析 ------------------------------ */}
        {panel === 'parse' && (
          <div className='space-y-2'>
            <div className='flex items-center gap-1.5'>
              <Input
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={t('Time-Input-Placeholder')}
                spellCheck={false}
                className='h-7 min-w-0 flex-1 border-0 bg-inset-70 font-mono text-xs'
              />
              {(['now', 'today', 'yesterday'] as const).map((key) => (
                <Button
                  key={key}
                  size='xs'
                  variant='ghost'
                  className='shrink-0 text-[0.6875rem]'
                  onClick={() => setInput(key)}
                >
                  {t(`Time-Quick-${key}`)}
                </Button>
              ))}
            </div>
            {parsed.error ? (
              <p className='rounded-lg bg-destructive/10 px-2 py-1 text-[0.6875rem] text-destructive'>
                {message(parsed.error)}
              </p>
            ) : (
              <div className='grid grid-cols-2 gap-1'>
                {detail.map((entry) => (
                  <button
                    key={entry.key}
                    type='button'
                    onClick={() => copy(entry.value)}
                    className='group flex items-center gap-1.5 rounded-lg bg-surface-35 px-2 py-1.5 text-left transition-colors hover:bg-surface-hover-70'
                  >
                    <span className='w-20 shrink-0 text-[0.625rem] text-muted-foreground'>
                      {t(entry.key)}
                    </span>
                    <span className='min-w-0 flex-1 truncate font-mono text-[0.6875rem]'>
                      {entry.value}
                    </span>
                    {entry.suffix && (
                      <span className='shrink-0 text-[0.5625rem] text-muted-foreground/60'>
                        {entry.suffix}
                      </span>
                    )}
                    <ClipboardCopy className='size-2.5 shrink-0 text-muted-foreground/0 group-hover:text-muted-foreground' />
                  </button>
                ))}
              </div>
            )}
            <div className='flex items-center justify-between rounded-lg bg-inset-40 px-2 py-1'>
              <span className='text-[0.625rem] text-muted-foreground'>
                {t('Time-Now-Live')}
              </span>
              <span className='font-mono text-[0.625rem] text-muted-foreground tabular-nums'>
                {formatLocal(new Date(tick))}
              </span>
            </div>
          </div>
        )}

        {/* ------------------------------ 计算 ------------------------------ */}
        {panel === 'calc' && (
          <div className='space-y-2.5'>
            <section className='space-y-1.5 rounded-xl bg-surface-35 p-2.5'>
              <PanelTitle>{t('Time-Diff-Title')}</PanelTitle>
              <div className='flex items-center gap-1.5'>
                <Input
                  value={diffFrom}
                  onChange={(event) => setDiffFrom(event.target.value)}
                  placeholder={t('Time-From')}
                  spellCheck={false}
                  className='h-7 min-w-0 flex-1 border-0 bg-inset-70 font-mono text-xs'
                />
                <span className='shrink-0 text-[0.625rem] text-muted-foreground'>
                  {t('Time-From-Suffix')}
                </span>
                <Input
                  value={diffTo}
                  onChange={(event) => setDiffTo(event.target.value)}
                  placeholder={t('Time-To')}
                  spellCheck={false}
                  className='h-7 min-w-0 flex-1 border-0 bg-inset-70 font-mono text-xs'
                />
              </div>
              {diff ? (
                <div className='grid grid-cols-4 gap-1'>
                  {(
                    [
                      ['Time-Unit-day', diff.days],
                      ['Time-Unit-hour', diff.hours],
                      ['Time-Unit-minute', diff.minutes],
                      ['Time-Unit-second', diff.seconds],
                    ] as [string, number][]
                  ).map(([key, value]) => (
                    <div
                      key={key}
                      className='rounded-lg bg-inset-40 px-1.5 py-1 text-center'
                    >
                      <div className='font-mono text-sm tabular-nums'>
                        {value}
                      </div>
                      <div className='text-[0.5625rem] text-muted-foreground'>
                        {t(key)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className='text-[0.625rem] text-destructive'>
                  {t('Time-Err-Format')}
                </p>
              )}
            </section>

            <section className='space-y-1.5 rounded-xl bg-surface-35 p-2.5'>
              <PanelTitle>{t('Time-Shift-Title')}</PanelTitle>
              <div className='flex items-center gap-1.5'>
                <Input
                  value={shiftBase}
                  onChange={(event) => setShiftBase(event.target.value)}
                  spellCheck={false}
                  className='h-7 min-w-0 flex-1 border-0 bg-inset-70 font-mono text-xs'
                />
                <div className='flex shrink-0 items-center gap-0.5'>
                  <Button
                    size='xs'
                    variant={shiftDirection === 1 ? 'default' : 'ghost'}
                    className='h-6 px-1.5 text-[0.625rem]'
                    onClick={() => setShiftDirection(1)}
                  >
                    {t('Time-Shift-Add')}
                  </Button>
                  <Button
                    size='xs'
                    variant={shiftDirection === -1 ? 'default' : 'ghost'}
                    className='h-6 px-1.5 text-[0.625rem]'
                    onClick={() => setShiftDirection(-1)}
                  >
                    {t('Time-Shift-Sub')}
                  </Button>
                </div>
                <Input
                  value={shiftAmount}
                  onChange={(event) =>
                    setShiftAmount(event.target.value.replaceAll(/[^\d]/g, ''))
                  }
                  className='h-7 w-14 shrink-0 border-0 bg-inset-70 text-center font-mono text-xs tabular-nums'
                />
                <Select
                  items={TIME_UNITS.map((unit) => ({
                    value: unit,
                    label: t(`Time-Unit-${unit}`),
                  }))}
                  value={shiftUnit}
                  onValueChange={(value) => {
                    if (value) setShiftUnit(value as TimeUnit);
                  }}
                >
                  <SelectTrigger className='h-7 w-24 shrink-0 border-0 bg-inset-70 text-xs'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIME_UNITS.map((unit) => (
                      <SelectItem key={unit} value={unit} className='text-xs'>
                        {t(`Time-Unit-${unit}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {shifted === null ? (
                <p className='text-[0.625rem] text-destructive'>
                  {t('Time-Err-Format')}
                </p>
              ) : (
                <div className='grid grid-cols-2 gap-1'>
                  {[
                    [
                      'Time-Out-Zone',
                      formatInTimeZone(new Date(shifted), zone),
                    ],
                    ['Time-Out-Iso', new Date(shifted).toISOString()],
                    ['Time-Out-Seconds', Math.floor(shifted / 1000).toString()],
                    ['Time-Out-Millis', shifted.toString()],
                  ].map(([key, value]) => (
                    <button
                      key={key}
                      type='button'
                      onClick={() => copy(value)}
                      className='flex items-center gap-1.5 rounded-lg bg-inset-40 px-2 py-1 text-left'
                    >
                      <span className='w-14 shrink-0 text-[0.5625rem] text-muted-foreground'>
                        {t(key)}
                      </span>
                      <span className='min-w-0 flex-1 truncate font-mono text-[0.625rem]'>
                        {value}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ------------------------------ 时区 ------------------------------ */}
        {panel === 'timezone' && (
          <div className='space-y-2'>
            <div className='flex items-center gap-1.5'>
              <Input
                value={zoneInput}
                onChange={(event) => setZoneInput(event.target.value)}
                spellCheck={false}
                className='h-7 min-w-0 flex-1 border-0 bg-inset-70 font-mono text-xs'
              />
              <Button
                size='xs'
                variant='ghost'
                className='shrink-0 text-xs'
                onClick={() => setZoneInput(nowValue())}
              >
                {t('Time-Quick-now')}
              </Button>
            </div>
            <div className='flex items-center gap-1.5'>
              <Select
                items={zoneItems}
                value={zoneFrom}
                onValueChange={(value) => {
                  if (value) setZoneFrom(value);
                }}
              >
                <SelectTrigger
                  className='h-7 min-w-0 flex-1 border-0 bg-inset-70 text-xs'
                  aria-label={t('Time-Zone-From')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  alignItemWithTrigger={false}
                  className='max-h-[min(18rem,var(--available-height))]'
                >
                  {TIME_ZONES.map((item) => (
                    <SelectItem
                      key={item.id}
                      value={item.id}
                      className='text-xs'
                    >
                      {timeZoneLabel(item)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ArrowLeftRight
                className='size-3 shrink-0 text-muted-foreground'
                aria-hidden='true'
              />
              <Select
                items={[{ value: 'UTC', label: 'UTC' }, ...zoneItems]}
                value={zoneTo}
                onValueChange={(value) => {
                  if (value) setZoneTo(value);
                }}
              >
                <SelectTrigger
                  className='h-7 min-w-0 flex-1 border-0 bg-inset-70 text-xs'
                  aria-label={t('Time-Zone-To')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  alignItemWithTrigger={false}
                  className='max-h-[min(18rem,var(--available-height))]'
                >
                  <SelectItem value='UTC' className='text-xs'>
                    UTC
                  </SelectItem>
                  {TIME_ZONES.map((item) => (
                    <SelectItem
                      key={item.id}
                      value={item.id}
                      className='text-xs'
                    >
                      {timeZoneLabel(item)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {zoneConverted ? (
              <div className='space-y-1'>
                {(
                  [
                    [
                      zoneFrom,
                      formatInTimeZone(
                        new Date(zoneConverted.source),
                        zoneFrom,
                      ),
                      false,
                    ],
                    [zoneTo, zoneConverted.target, true],
                    [
                      'Time-Out-Iso',
                      new Date(zoneConverted.source).toISOString(),
                      false,
                    ],
                  ] as [string, string, boolean][]
                ).map(([label, value, highlight]) => (
                  <button
                    key={label}
                    type='button'
                    onClick={() => copy(value)}
                    className={cn(
                      'flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface-hover-70',
                      highlight
                        ? 'bg-primary/15 ring-1 ring-primary/25 ring-inset'
                        : 'bg-inset-40',
                    )}
                  >
                    <span className='min-w-0 flex-1 truncate text-[0.625rem] text-muted-foreground'>
                      {label.startsWith('Time-') ? t(label) : label}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 font-mono text-[0.6875rem]',
                        highlight && 'font-semibold',
                      )}
                    >
                      {value}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className='rounded-lg bg-destructive/10 px-2 py-1 text-[0.6875rem] text-destructive'>
                {t('Time-Err-Format')}
              </p>
            )}
          </div>
        )}

        {/* ------------------------------ 批量 ------------------------------ */}
        {panel === 'batch' && (
          <div className='grid min-h-0 grid-cols-2 gap-2'>
            <Textarea
              value={batchText}
              onChange={(event) => setBatchText(event.target.value)}
              placeholder={t('Time-Batch-Placeholder')}
              spellCheck={false}
              className='scrollbar-hidden h-56 resize-none border-0 bg-surface-35 px-2.5 py-2 font-mono text-[0.6875rem] leading-relaxed'
            />
            <div className='scrollbar-hidden h-56 overflow-auto rounded-xl bg-surface-35 p-2'>
              {batchRows.length ? (
                <ul className='space-y-0.5'>
                  {batchRows.map((row, index) => {
                    const stamp = row.timestamp;
                    return (
                      <li
                        key={`${row.input}-${index}`}
                        className='flex items-baseline gap-1.5 text-[0.625rem]'
                      >
                        <code className='min-w-0 max-w-[45%] shrink-0 truncate font-mono text-muted-foreground'>
                          {row.input}
                        </code>
                        <span className='text-muted-foreground/40'>→</span>
                        {stamp === null ? (
                          <span className='text-destructive'>
                            {t('Time-Err-Format')}
                          </span>
                        ) : (
                          <button
                            type='button'
                            onClick={() =>
                              copy(formatInTimeZone(new Date(stamp), zone))
                            }
                            className='min-w-0 flex-1 truncate text-left font-mono'
                          >
                            {formatInTimeZone(new Date(stamp), zone)}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className='text-[0.625rem] text-muted-foreground/60'>
                  {t('Time-Batch-Empty')}
                </p>
              )}
            </div>
          </div>
        )}

        {/* ------------------------------ 代码 ------------------------------ */}
        {panel === 'code' && (
          <div className='space-y-2'>
            <div className='flex items-center gap-1.5'>
              <Input
                value={codeInput}
                onChange={(event) => setCodeInput(event.target.value)}
                spellCheck={false}
                className='h-7 min-w-0 flex-1 border-0 bg-inset-70 font-mono text-xs'
              />
              <Select
                items={CODE_LANGUAGES.map((item) => ({
                  value: item,
                  label: item,
                }))}
                value={language}
                onValueChange={(value) => {
                  if (value) setLanguage(value as CodeLanguage);
                }}
              >
                <SelectTrigger className='h-7 w-32 shrink-0 border-0 bg-inset-70 text-xs'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CODE_LANGUAGES.map((item) => (
                    <SelectItem key={item} value={item} className='text-xs'>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size='xs'
                variant='ghost'
                className='shrink-0 gap-1 text-xs'
                onClick={() => copy(code)}
                disabled={!code}
              >
                <ClipboardCopy className='size-3' />
                {t('Tools-Copy')}
              </Button>
            </div>
            <pre className='scrollbar-hidden h-64 overflow-auto whitespace-pre rounded-xl bg-surface-35 p-2.5 font-mono text-[0.6875rem] leading-relaxed'>
              {code || (
                <span className='text-muted-foreground/60'>
                  {t('Time-Err-Format')}
                </span>
              )}
            </pre>
          </div>
        )}
      </div>

      <div className='flex shrink-0 items-center gap-1'>
        <Button
          size='xs'
          variant='ghost'
          className='gap-1 text-xs'
          onClick={() => {
            setInput(nowValue());
            setDiffFrom(formatLocal(new Date(Date.now() - 86_400_000)));
            setDiffTo(nowValue());
            setShiftBase(nowValue());
            setZoneInput(nowValue());
            setCodeInput(nowValue());
            setBatchText('');
          }}
        >
          <Eraser className='size-3' />
          {t('Tools-Reset')}
        </Button>
        <span className='ml-auto flex items-center gap-1 text-[0.625rem] text-muted-foreground'>
          <Database className='size-2.5' aria-hidden='true' />
          {t('Time-Zone-Hint')}
        </span>
      </div>
    </div>
  );
}
