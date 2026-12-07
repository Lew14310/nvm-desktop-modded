import {
  ClipboardCopy,
  Download,
  ImagePlus,
  QrCode,
  ScanLine,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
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
  BARCODE_FORMATS,
  MAX_QR_TEXT,
  QR_ERROR_LEVELS,
  buildBarcodeSvg,
  buildQrSvg,
  injectCenterLogo,
  svgToDataUri,
} from '@/lib/qr-code';
import type { BarcodeFormat } from '@/lib/qr-code';
import type { QRCodeErrorCorrectionLevel } from 'qrcode';
import { saveTextFile } from '@/services/cmds';

type Mode = 'generate' | 'decode';
type Kind = 'qr' | 'barcode';

const MODES: { id: Mode; label: string; icon: typeof QrCode }[] = [
  { id: 'generate', label: 'Qr-Mode-Generate', icon: QrCode },
  { id: 'decode', label: 'Qr-Mode-Decode', icon: ScanLine },
];

const KINDS: { id: Kind; label: string }[] = [
  { id: 'qr', label: 'Qr-Kind-Qr' },
  { id: 'barcode', label: 'Qr-Kind-Barcode' },
];

const DEFAULT_TEXT = 'https://example.com';
const DEFAULT_BARCODE = 'NVMD-2024-0001';
/** 解码只在缩小后的图上跑，超大图凭 jsQR 的 O(n²) 扫描会卡住界面 */
const MAX_DECODE_SIZE = 1024;
/** 中心图标文件上限，再大 base64 会把 SVG 撑爆 */
const MAX_LOGO_BYTES = 512 * 1024;

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className='text-[0.6875rem] font-semibold tracking-wide text-muted-foreground'>
      {children}
    </h3>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className='flex items-center gap-1.5 rounded-md bg-inset-50 px-1.5 py-1'>
      <input
        type='color'
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className='size-4 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0'
      />
      <span className='min-w-0 flex-1 truncate text-[0.625rem] text-muted-foreground'>
        {label}
      </span>
      <span className='shrink-0 font-mono text-[0.5625rem] text-muted-foreground/70'>
        {value.slice(0, 7)}
      </span>
    </label>
  );
}

export function QrCodeTool() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('generate');
  const [kind, setKind] = useState<Kind>('qr');

  // 生成
  const [text, setText] = useState(DEFAULT_TEXT);
  const [size, setSize] = useState(320);
  const [margin, setMargin] = useState(2);
  const [dark, setDark] = useState('#111827');
  const [light, setLight] = useState('#ffffff');
  const [level, setLevel] = useState<QRCodeErrorCorrectionLevel>('M');
  const [format, setFormat] = useState<BarcodeFormat['id']>('CODE128');
  const [barWidth, setBarWidth] = useState(2);
  const [barHeight, setBarHeight] = useState(90);
  const [showValue, setShowValue] = useState(true);
  const [logo, setLogo] = useState('');
  const [svg, setSvg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const logoInput = useRef<HTMLInputElement>(null);

  // 解码
  const [preview, setPreview] = useState('');
  const [decoded, setDecoded] = useState('');
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [dragging, setDragging] = useState(false);

  const barcodePreset = BARCODE_FORMATS.find((item) => item.id === format);

  useEffect(() => {
    let cancelled = false;
    // 颜色/尺寸连续拖动时每次都重算 SVG 太浪费，攒 120ms 再生成
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const next =
            kind === 'qr'
              ? injectCenterLogo(
                  await buildQrSvg({ text, size, margin, dark, light, level }),
                  logo,
                )
              : await buildBarcodeSvg(text, {
                  format,
                  lineColor: dark,
                  background: light,
                  displayValue: showValue,
                  barWidth,
                  height: barHeight,
                  fontSize: 12,
                  margin: 8,
                });
          if (cancelled) return;
          setSvg(next);
          setError(null);
        } catch (thrown) {
          if (cancelled) return;
          setSvg('');
          const message =
            thrown instanceof Error ? thrown.message : String(thrown);
          setError(message);
        }
      })();
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    kind,
    text,
    size,
    margin,
    dark,
    light,
    level,
    format,
    barWidth,
    barHeight,
    showValue,
    logo,
  ]);

  // 库里的错误码是 i18n key，原生异常原样显示
  const describe = (message: string): string =>
    message.startsWith('Qr-') ? t(message) : message;

  const copySvg = async () => {
    if (!svg) return;
    try {
      await navigator.clipboard.writeText(svg);
      toast.success(t('Qr-Copied-Svg'));
    } catch {
      toast.error(t('Tools-Copy-Failed'));
    }
  };

  const saveSvg = async () => {
    if (!svg || saving) return;
    // oxlint-disable-next-line react/purity
    const stamp = Date.now();
    setSaving(true);
    try {
      const path = await saveDialog({
        defaultPath:
          kind === 'qr' ? `qrcode-${stamp}.svg` : `barcode-${stamp}.svg`,
        filters: [{ name: 'SVG', extensions: ['svg'] }],
      });
      if (!path) return;
      await saveTextFile(path, svg);
      toast.success(t('Qr-Saved', { path }));
    } catch (thrown) {
      toast.error(thrown instanceof Error ? thrown.message : String(thrown));
    } finally {
      setSaving(false);
    }
  };

  const onLogoPick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      toast.error(t('Qr-Err-Logo-Size'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string') setLogo(result);
    };
    reader.readAsDataURL(file);
  };

  const runDecode = async (file: File) => {
    if (decoding) return;
    setDecoding(true);
    setDecodeError(null);
    setDecoded('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result;
          if (typeof result === 'string') resolve(result);
          else reject(new Error('read failed'));
        };
        reader.onerror = () => reject(new Error('read failed'));
        reader.readAsDataURL(file);
      });
      setPreview(dataUrl);

      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error('Qr-Decode-NotFound'));
        element.src = dataUrl;
      });

      const ratio = Math.min(
        1,
        MAX_DECODE_SIZE / Math.max(image.naturalWidth, image.naturalHeight),
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Qr-Decode-NotFound');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      // 解码器只在识别模式用得上，跟着这一下才加载，别拖累工具页首屏
      const { default: jsQR } = await import('jsqr');
      const found = jsQR(pixels.data, pixels.width, pixels.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (found) setDecoded(found.data);
      else setDecodeError('Qr-Decode-NotFound');
    } catch (thrown) {
      setDecodeError(
        thrown instanceof Error ? thrown.message : 'Qr-Decode-NotFound',
      );
    } finally {
      setDecoding(false);
    }
  };

  const copyDecoded = async () => {
    if (!decoded) return;
    try {
      await navigator.clipboard.writeText(decoded);
      toast.success(t('Tools-Copied'));
    } catch {
      toast.error(t('Tools-Copy-Failed'));
    }
  };

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2.5'>
      <div
        role='tablist'
        aria-label={t('Tools-Tab-Qr')}
        className='flex shrink-0 items-center gap-1'
      >
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type='button'
            role='tab'
            aria-selected={mode === id}
            onClick={() => setMode(id)}
            className={cn(
              'flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors',
              mode === id
                ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )}
          >
            <Icon className='size-3.5' strokeWidth={1.7} aria-hidden='true' />
            {t(label)}
          </button>
        ))}
        {mode === 'generate' && (
          <div className='ml-auto flex items-center gap-1 rounded-md bg-inset-40 p-0.5'>
            {KINDS.map((item) => (
              <button
                key={item.id}
                type='button'
                aria-pressed={kind === item.id}
                onClick={() => {
                  setKind(item.id);
                  setText(item.id === 'qr' ? DEFAULT_TEXT : DEFAULT_BARCODE);
                }}
                className={cn(
                  'h-6 rounded px-2 text-[0.6875rem] font-medium transition-colors',
                  kind === item.id
                    ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(item.label)}
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === 'generate' ? (
        <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_15.5rem] gap-2.5'>
          {/* 预览 */}
          <div className='flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface-35'>
            <header className='flex shrink-0 items-center gap-1.5 px-2.5 py-1.5'>
              <h3 className='text-[0.6875rem] font-semibold text-muted-foreground'>
                {t('Qr-Preview')}
              </h3>
              {svg && (
                <span className='font-mono text-[0.625rem] text-muted-foreground/60'>
                  {kind === 'qr' ? 'SVG' : format}
                </span>
              )}
              <div className='ml-auto flex items-center gap-1'>
                <Button
                  size='xs'
                  variant='ghost'
                  className='gap-1 text-xs'
                  onClick={copySvg}
                  disabled={!svg}
                >
                  <ClipboardCopy className='size-3' />
                  {t('Qr-Copy-Svg')}
                </Button>
                <Button
                  size='xs'
                  variant='ghost'
                  className='gap-1 text-xs'
                  onClick={saveSvg}
                  disabled={!svg || saving}
                >
                  <Download className='size-3' />
                  {t('Qr-Download')}
                </Button>
              </div>
            </header>

            <div className='flex min-h-0 flex-1 items-center justify-center p-3'>
              {error ? (
                <p className='max-w-[24rem] rounded-lg bg-destructive/10 px-2.5 py-1.5 text-center text-[0.6875rem] text-destructive'>
                  {describe(error)}
                </p>
              ) : svg ? (
                <img
                  src={svgToDataUri(svg)}
                  alt={t('Qr-Preview')}
                  className='max-h-full max-w-full object-contain [image-rendering:pixelated]'
                />
              ) : (
                <span className='text-[0.6875rem] text-muted-foreground/60'>
                  {t('Qr-Waiting')}
                </span>
              )}
            </div>

            <footer className='flex shrink-0 items-center gap-1.5 px-2.5 pb-1.5 font-mono text-[0.5625rem] text-muted-foreground/60'>
              {kind === 'qr'
                ? t('Qr-Chars', { count: text.length, max: MAX_QR_TEXT })
                : format}
            </footer>
          </div>

          {/* 参数 */}
          <aside className='scrollbar-hidden flex min-h-0 flex-col gap-3 overflow-y-auto rounded-xl bg-surface-35 p-2.5'>
            <section className='space-y-1.5'>
              <SectionTitle>{t('Qr-Content')}</SectionTitle>
              <Textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={
                  kind === 'qr'
                    ? t('Qr-Content-Placeholder')
                    : (barcodePreset?.sample ?? '')
                }
                spellCheck={false}
                aria-label={t('Qr-Content')}
                className='scrollbar-hidden min-h-14 resize-none rounded-md border-0 bg-inset-70 px-2 py-1.5 font-mono text-[0.6875rem] leading-relaxed field-sizing-content focus-visible:ring-0'
              />
              {kind === 'barcode' && barcodePreset && (
                <p className='text-[0.5625rem] leading-relaxed text-muted-foreground'>
                  {t(barcodePreset.hint)}
                </p>
              )}
            </section>

            {kind === 'qr' ? (
              <>
                <section className='space-y-1.5'>
                  <SectionTitle>{t('Qr-Ecc')}</SectionTitle>
                  <div className='flex gap-1'>
                    {QR_ERROR_LEVELS.map((item) => (
                      <button
                        key={item.id}
                        type='button'
                        aria-pressed={level === item.id}
                        onClick={() => setLevel(item.id)}
                        className={cn(
                          'h-6 flex-1 rounded text-[0.625rem] font-medium transition-colors',
                          level === item.id
                            ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                            : 'bg-inset-50 text-muted-foreground hover:text-foreground',
                        )}
                        title={item.hint}
                      >
                        {t(item.label)}
                        <span className='ml-1 font-mono text-[0.5rem] opacity-60'>
                          {item.hint}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>

                <section className='space-y-1.5'>
                  <SectionTitle>
                    {t('Qr-Size')}
                    <span className='ml-1 font-mono font-normal text-muted-foreground/60'>
                      {size}px
                    </span>
                  </SectionTitle>
                  <input
                    type='range'
                    min={128}
                    max={1024}
                    step={16}
                    value={size}
                    onChange={(event) => setSize(Number(event.target.value))}
                    aria-label={t('Qr-Size')}
                    className='h-1.5 w-full cursor-pointer appearance-none rounded-full bg-inset-70 accent-primary'
                  />
                  <div className='flex items-center justify-between text-[0.5625rem] text-muted-foreground'>
                    <span>{t('Qr-Quiet-Zone')}</span>
                    <Input
                      type='number'
                      min={0}
                      max={8}
                      value={margin}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        setMargin(
                          Number.isFinite(next)
                            ? Math.min(8, Math.max(0, next))
                            : 0,
                        );
                      }}
                      aria-label={t('Qr-Quiet-Zone')}
                      className='h-6 w-12 border-0 bg-inset-70 px-1 text-center font-mono text-[0.625rem]'
                    />
                  </div>
                </section>

                <section className='space-y-1'>
                  <SectionTitle>{t('Qr-Logo')}</SectionTitle>
                  <div className='flex items-center gap-1'>
                    <Button
                      size='xs'
                      variant='ghost'
                      className='h-7 flex-1 gap-1 rounded-md bg-inset-70 text-[0.6875rem] font-normal text-muted-foreground hover:text-foreground'
                      onClick={() => logoInput.current?.click()}
                    >
                      <ImagePlus className='size-3' />
                      {logo ? t('Qr-Logo-Replace') : t('Qr-Logo-Pick')}
                    </Button>
                    {logo && (
                      <Button
                        size='xs'
                        variant='ghost'
                        className='h-7 gap-1 rounded-md text-[0.6875rem] text-muted-foreground hover:text-foreground'
                        onClick={() => setLogo('')}
                        aria-label={t('Qr-Logo-Clear')}
                      >
                        <Trash2 className='size-3' />
                      </Button>
                    )}
                  </div>
                  <input
                    ref={logoInput}
                    type='file'
                    accept='image/*'
                    className='hidden'
                    onChange={(event) => {
                      onLogoPick(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                </section>
              </>
            ) : (
              <>
                <section className='space-y-1.5'>
                  <SectionTitle>{t('Qr-Format')}</SectionTitle>
                  <Select
                    items={BARCODE_FORMATS.map((item) => ({
                      value: item.id,
                      label: t(item.label),
                    }))}
                    value={format}
                    onValueChange={(value) => {
                      if (value) setFormat(value as BarcodeFormat['id']);
                    }}
                  >
                    <SelectTrigger className='h-7 w-full border-0 bg-inset-70 text-xs'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false} align='start'>
                      {BARCODE_FORMATS.map((item) => (
                        <SelectItem
                          key={item.id}
                          value={item.id}
                          className='text-xs'
                        >
                          {t(item.label)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </section>

                <section className='space-y-1.5'>
                  <SectionTitle>{t('Qr-Bar-Shape')}</SectionTitle>
                  <div className='flex items-center justify-between gap-1.5 text-[0.5625rem] text-muted-foreground'>
                    <span className='shrink-0'>{t('Qr-Bar-Width')}</span>
                    <Input
                      type='number'
                      min={1}
                      max={6}
                      value={barWidth}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        setBarWidth(
                          Number.isFinite(next)
                            ? Math.min(6, Math.max(1, next))
                            : 1,
                        );
                      }}
                      className='h-6 w-14 border-0 bg-inset-70 px-1 text-right font-mono text-[0.625rem]'
                    />
                  </div>
                  <div className='flex items-center justify-between gap-1.5 text-[0.5625rem] text-muted-foreground'>
                    <span className='shrink-0'>{t('Qr-Bar-Height')}</span>
                    <Input
                      type='number'
                      min={30}
                      max={240}
                      value={barHeight}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        setBarHeight(
                          Number.isFinite(next)
                            ? Math.min(240, Math.max(30, next))
                            : 30,
                        );
                      }}
                      className='h-6 w-14 border-0 bg-inset-70 px-1 text-right font-mono text-[0.625rem]'
                    />
                  </div>
                  <label className='flex items-center justify-between rounded-md bg-inset-50 px-1.5 py-1 text-[0.625rem] text-muted-foreground'>
                    {t('Qr-Show-Text')}
                    <input
                      type='checkbox'
                      checked={showValue}
                      onChange={(event) => setShowValue(event.target.checked)}
                      className='size-3 accent-primary'
                    />
                  </label>
                </section>
              </>
            )}

            <section className='space-y-1'>
              <SectionTitle>{t('Qr-Colors')}</SectionTitle>
              <ColorField
                label={t('Qr-Color-Dark')}
                value={dark}
                onChange={setDark}
              />
              <ColorField
                label={t('Qr-Color-Light')}
                value={light}
                onChange={setLight}
              />
            </section>

            <p className='rounded-md bg-inset-40 px-1.5 py-1 text-[0.5625rem] leading-relaxed text-muted-foreground'>
              {t('Qr-Local-Hint')}
            </p>
          </aside>
        </div>
      ) : (
        <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_15.5rem] gap-2.5'>
          {/* 拖拽区 */}
          <div
            role='button'
            tabIndex={0}
            onClick={() => document.getElementById('qr-decode-input')?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                document.getElementById('qr-decode-input')?.click();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files?.[0];
              if (file) void runDecode(file);
            }}
            onPaste={(event) => {
              const file = event.clipboardData.files?.[0];
              if (file) void runDecode(file);
            }}
            className={cn(
              'flex min-h-0 cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-dashed p-3 transition-colors',
              dragging
                ? 'border-primary/60 bg-primary/5'
                : 'border-border/60 bg-surface-35 hover:border-border',
            )}
          >
            {preview ? (
              <>
                <img
                  src={preview}
                  alt={t('Qr-Decode-Preview')}
                  className='min-h-0 max-h-full max-w-full rounded-lg object-contain'
                />
                <p className='shrink-0 text-[0.5625rem] text-muted-foreground/70'>
                  {decoding ? t('Qr-Decode-Running') : t('Qr-Decode-Replace')}
                </p>
              </>
            ) : (
              <>
                <Upload
                  className='size-6 text-muted-foreground/50'
                  strokeWidth={1.5}
                  aria-hidden='true'
                />
                <p className='text-[0.6875rem] text-muted-foreground'>
                  {decoding ? t('Qr-Decode-Running') : t('Qr-Decode-Drop')}
                </p>
                <p className='text-[0.5625rem] text-muted-foreground/60'>
                  {t('Qr-Decode-Paste')}
                </p>
              </>
            )}
            <input
              id='qr-decode-input'
              type='file'
              accept='image/*'
              className='hidden'
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void runDecode(file);
              }}
            />
          </div>

          {/* 解码结果 */}
          <aside className='flex min-h-0 flex-col gap-2 rounded-xl bg-surface-35 p-2.5'>
            <div className='flex shrink-0 items-center gap-1.5'>
              <SectionTitle>{t('Qr-Decode-Result')}</SectionTitle>
              <div className='ml-auto flex items-center gap-1'>
                <Button
                  size='xs'
                  variant='ghost'
                  className='gap-1 text-xs'
                  onClick={copyDecoded}
                  disabled={!decoded}
                >
                  <ClipboardCopy className='size-3' />
                  {t('Tools-Copy')}
                </Button>
                <Button
                  size='xs'
                  variant='ghost'
                  className='gap-1 text-xs'
                  onClick={() => {
                    setPreview('');
                    setDecoded('');
                    setDecodeError(null);
                  }}
                  disabled={!preview && !decoded && !decodeError}
                >
                  <Trash2 className='size-3' />
                  {t('Tools-Clear')}
                </Button>
              </div>
            </div>

            {decodeError ? (
              <p className='rounded-lg bg-destructive/10 px-2 py-1 text-[0.6875rem] text-destructive'>
                {describe(decodeError)}
              </p>
            ) : (
              <Textarea
                readOnly
                value={decoded}
                placeholder={t('Qr-Decode-Waiting')}
                aria-label={t('Qr-Decode-Result')}
                className='scrollbar-hidden min-h-0 flex-1 resize-none rounded-md border-0 bg-inset-70 px-2 py-1.5 font-mono text-[0.6875rem] leading-relaxed field-sizing-fixed focus-visible:ring-0'
              />
            )}

            <p className='mt-auto rounded-md bg-inset-40 px-1.5 py-1 text-[0.5625rem] leading-relaxed text-muted-foreground'>
              {t('Qr-Decode-Hint')}
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
