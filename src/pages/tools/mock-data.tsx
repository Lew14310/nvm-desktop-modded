import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import {
  ClipboardCopy,
  Download,
  LoaderCircle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  Button,
  Checkbox,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/components/ui';
import { saveTextFile } from '@/services/cmds';
import { cn } from '@/lib/utils';
import {
  MOCK_FIELDS,
  MOCK_TEMPLATES,
  OUTPUT_FORMATS,
  CUSTOM_TYPES,
  CUSTOM_TYPE_LABELS,
  bytesLabel,
  formatOutput,
  generateRows,
  type CustomField,
  type CustomType,
  type MockFieldId,
  type MockGroup,
  type OutputFormat,
} from '@/lib/mock-data';

const GROUP_TABS: { id: MockGroup | 'custom'; label: string }[] = [
  { id: 'personal', label: 'Mock-Group-Personal' },
  { id: 'business', label: 'Mock-Group-Business' },
  { id: 'technical', label: 'Mock-Group-Technical' },
  { id: 'custom', label: 'Mock-Group-Custom' },
];

/** 每种自定义类型在规则框下面的语法提示 */
const RULE_HINTS: Record<CustomType, string> = {
  string: 'Mock-Rule-String',
  number: 'Mock-Rule-Number',
  boolean: 'Mock-Rule-Boolean',
  date: 'Mock-Rule-Date',
  array: 'Mock-Rule-Array',
  enum: 'Mock-Rule-Enum',
};

const EMPTY_DRAFT: CustomField = { name: '', type: 'string', rule: '' };

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className='text-[0.6875rem] font-semibold tracking-wide text-muted-foreground'>
      {children}
    </h3>
  );
}

export function MockDataTool() {
  const { t } = useTranslation();
  const [group, setGroup] = useState<MockGroup | 'custom'>('personal');
  const [selected, setSelected] = useState<Set<MockFieldId>>(() => new Set());
  const [customs, setCustoms] = useState<CustomField[]>([]);
  const [draft, setDraft] = useState<CustomField>(EMPTY_DRAFT);
  const [count, setCount] = useState(10);
  const [format, setFormat] = useState<OutputFormat>('json');
  const [output, setOutput] = useState('');
  const [rowCount, setRowCount] = useState(0);
  const [saving, setSaving] = useState(false);

  const visibleFields = useMemo(
    () =>
      group === 'custom'
        ? []
        : MOCK_FIELDS.filter((field) => field.group === group),
    [group],
  );

  const size = useMemo(() => (output ? bytesLabel(output) : '—'), [output]);

  const selectedIds = useMemo(
    () =>
      MOCK_FIELDS.filter((field) => selected.has(field.id)).map(
        (field) => field.id,
      ),
    [selected],
  );

  const toggle = (id: MockFieldId) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const emit = (
    fields: MockFieldId[],
    extra: CustomField[],
    nextFormat = format,
  ) => {
    if (!fields.length && !extra.length) {
      toast.error(t('Mock-Need-Field'));
      return;
    }
    const rows = generateRows({ count, fields, customs: extra });
    setOutput(formatOutput(rows, nextFormat));
    setRowCount(rows.length);
  };

  const onGenerate = () => emit(selectedIds, customs);

  const onFormatChange = (value: string | null) => {
    if (!value) return;
    const next = value as OutputFormat;
    setFormat(next);
    // 已经有结果就顺手换格式重排，不用再点一次「生成」
    if (output && (selectedIds.length || customs.length)) {
      emit(selectedIds, customs, next);
    }
  };

  const onTemplate = (id: string) => {
    const template = MOCK_TEMPLATES.find((item) => item.id === id);
    if (!template) return;
    const fields = new Set(template.fields);
    setSelected(fields);
    const first = MOCK_FIELDS.find((field) =>
      template.fields.includes(field.id),
    );
    setGroup(first?.group ?? 'personal');
    emit(template.fields, customs);
  };

  const onSelectAll = () => {
    if (group === 'custom') return;
    setSelected((previous) => {
      const next = new Set(previous);
      for (const field of visibleFields) next.add(field.id);
      return next;
    });
  };

  const onClearAll = () => {
    setSelected(new Set());
    setCustoms([]);
    setOutput('');
    setRowCount(0);
  };

  const onAddCustom = () => {
    const name = draft.name.trim();
    if (!name) {
      toast.error(t('Mock-Custom-Name-Required'));
      return;
    }
    if (customs.some((item) => item.name === name)) {
      toast.error(t('Mock-Custom-Exists'));
      return;
    }
    setCustoms((previous) => [...previous, { ...draft, name }]);
    setDraft(EMPTY_DRAFT);
  };

  const onCopy = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      toast.success(t('Mock-Copied'));
    } catch {
      toast.error(t('Mock-Copy-Failed'));
    }
  };

  const onDownload = async () => {
    if (!output || saving) return;
    const preset = OUTPUT_FORMATS.find((item) => item.id === format);
    const extension = preset?.extension ?? 'txt';
    // oxlint-disable-next-line react/purity
    const stamp = Date.now();
    setSaving(true);
    try {
      const path = await saveDialog({
        defaultPath: `mock-data-${stamp}.${extension}`,
        filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
      });
      if (!path) return;
      await saveTextFile(path, output);
      toast.success(t('Mock-Saved', { path }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className='grid min-h-0 flex-1 grid-cols-[15.5rem_minmax(0,1fr)] gap-2.5'>
      {/* ------------------------------ 左：配置 ------------------------------ */}
      <aside className='scrollbar-hidden flex min-h-0 flex-col gap-3 overflow-y-auto rounded-xl bg-surface-35 p-3'>
        <section className='space-y-2'>
          <SectionTitle>{t('Mock-Templates')}</SectionTitle>
          <div className='flex flex-wrap gap-1'>
            {MOCK_TEMPLATES.map((template) => (
              <Button
                key={template.id}
                size='sm'
                variant='ghost'
                className='h-6 rounded-md bg-inset-70 px-1.5 text-[0.6875rem] font-normal text-muted-foreground hover:bg-surface-hover-70 hover:text-foreground'
                onClick={() => onTemplate(template.id)}
              >
                {t(template.label)}
              </Button>
            ))}
          </div>
        </section>

        <section className='flex gap-1'>
          <Button size='sm' className='h-7 flex-1 text-xs' onClick={onGenerate}>
            <Sparkles className='size-3.5' />
            {t('Mock-Generate')}
          </Button>
          <Button
            size='sm'
            variant='ghost'
            className='h-7 bg-inset-70 px-2 text-xs'
            onClick={onSelectAll}
            disabled={group === 'custom'}
          >
            {t('Mock-Select-All')}
          </Button>
          <Button
            size='sm'
            variant='ghost'
            className='h-7 bg-inset-70 px-2 text-xs'
            onClick={onClearAll}
          >
            {t('Mock-Clear')}
          </Button>
        </section>

        <section className='space-y-2'>
          <SectionTitle>{t('Mock-Groups')}</SectionTitle>
          <div className='grid grid-cols-2 gap-1'>
            {GROUP_TABS.map((tab) => {
              const active = group === tab.id;
              return (
                <button
                  key={tab.id}
                  type='button'
                  aria-pressed={active}
                  onClick={() => setGroup(tab.id)}
                  className={cn(
                    'h-6 rounded-md text-[0.6875rem] font-medium transition-colors',
                    active
                      ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                      : 'bg-inset-50 text-muted-foreground hover:bg-surface-hover-70 hover:text-foreground',
                  )}
                >
                  {t(tab.label)}
                </button>
              );
            })}
          </div>
        </section>

        {group !== 'custom' ? (
          <section className='space-y-1.5'>
            <SectionTitle>{t('Mock-Fields')}</SectionTitle>
            <div className='grid grid-cols-2 gap-x-1 gap-y-1'>
              {visibleFields.map((field) => (
                <Label
                  key={field.id}
                  htmlFor={`mock-field-${field.id}`}
                  className='flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 text-[0.6875rem] font-normal text-muted-foreground hover:bg-surface-hover-70 hover:text-foreground'
                >
                  <Checkbox
                    id={`mock-field-${field.id}`}
                    className='size-3.5'
                    checked={selected.has(field.id)}
                    onCheckedChange={() => toggle(field.id)}
                  />
                  <span className='truncate'>{t(field.label)}</span>
                </Label>
              ))}
            </div>
          </section>
        ) : (
          <section className='space-y-2'>
            <SectionTitle>
              {t('Mock-Custom-Count', { count: customs.length })}
            </SectionTitle>
            <div className='space-y-1.5'>
              <Input
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
                placeholder={t('Mock-Custom-Name')}
                className='h-7 border-0 bg-inset-70 text-xs'
              />
              <Select
                items={CUSTOM_TYPES.map((type) => ({
                  value: type,
                  label: t(CUSTOM_TYPE_LABELS[type]),
                }))}
                value={draft.type}
                onValueChange={(value) =>
                  setDraft({ ...draft, type: value as CustomType })
                }
              >
                <SelectTrigger className='h-7 w-full border-0 bg-inset-70 text-xs'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CUSTOM_TYPES.map((type) => (
                    <SelectItem key={type} value={type} className='text-xs'>
                      {t(CUSTOM_TYPE_LABELS[type])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={draft.rule}
                onChange={(event) =>
                  setDraft({ ...draft, rule: event.target.value })
                }
                onKeyDown={(event) => {
                  if (event.key === 'Enter') onAddCustom();
                }}
                placeholder={t('Mock-Custom-Rule')}
                className='h-7 border-0 bg-inset-70 font-mono text-[0.6875rem]'
              />
              <p className='rounded-md bg-inset-40 px-1.5 py-1 text-[0.625rem] leading-relaxed text-muted-foreground'>
                {t(RULE_HINTS[draft.type])}
              </p>
              <Button
                size='sm'
                variant='secondary'
                className='h-7 w-full text-xs'
                onClick={onAddCustom}
              >
                {t('Mock-Custom-Add')}
              </Button>
            </div>
            {customs.length > 0 && (
              <ul className='space-y-1'>
                {customs.map((item, index) => (
                  <li
                    key={item.name}
                    className='flex items-center gap-1 rounded-md bg-inset-50 px-1.5 py-1'
                  >
                    <span className='min-w-0 flex-1 truncate font-mono text-[0.6875rem]'>
                      {item.name}
                      <span className='text-muted-foreground'>
                        {' '}
                        : {t(CUSTOM_TYPE_LABELS[item.type])}
                      </span>
                      {item.rule && (
                        <span className='text-muted-foreground'>
                          {' '}
                          {item.rule}
                        </span>
                      )}
                    </span>
                    <Button
                      size='icon-xs'
                      variant='ghost'
                      className='size-5 shrink-0 text-muted-foreground hover:text-destructive'
                      aria-label={t('Mock-Custom-Remove')}
                      onClick={() =>
                        setCustoms((previous) =>
                          previous.filter((_, at) => at !== index),
                        )
                      }
                    >
                      <Trash2 className='size-3' />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className='space-y-2 pt-1'>
          <SectionTitle>{t('Mock-Options')}</SectionTitle>
          <div className='flex items-center gap-2'>
            <Label
              htmlFor='mock-count'
              className='shrink-0 text-[0.6875rem] font-normal text-muted-foreground'
            >
              {t('Mock-Count')}
            </Label>
            <Input
              id='mock-count'
              type='number'
              min={1}
              max={1000}
              value={count}
              onChange={(event) => {
                const next = Number(event.target.value);
                setCount(
                  Number.isFinite(next) ? Math.min(Math.max(next, 1), 1000) : 1,
                );
              }}
              className='h-7 border-0 bg-inset-70 text-xs tabular-nums'
            />
          </div>
          <div className='flex items-center gap-2'>
            <Label
              htmlFor='mock-format'
              className='shrink-0 text-[0.6875rem] font-normal text-muted-foreground'
            >
              {t('Mock-Format')}
            </Label>
            <Select
              items={OUTPUT_FORMATS.map((item) => ({
                value: item.id,
                label: t(item.label),
              }))}
              value={format}
              onValueChange={onFormatChange}
            >
              <SelectTrigger
                id='mock-format'
                className='h-7 w-full border-0 bg-inset-70 text-xs'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OUTPUT_FORMATS.map((item) => (
                  <SelectItem key={item.id} value={item.id} className='text-xs'>
                    {t(item.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </section>
      </aside>

      {/* ------------------------------ 右：结果 ------------------------------ */}
      <section className='flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface-35'>
        <header className='flex shrink-0 items-center gap-2 border-b border-border/50 px-3 py-2'>
          <h3 className='min-w-0 truncate text-xs font-semibold'>
            {rowCount > 0
              ? t('Mock-Result-Count', { count: rowCount })
              : t('Mock-Result')}
          </h3>
          <span className='shrink-0 text-[0.625rem] text-muted-foreground tabular-nums'>
            {size}
          </span>
          <div className='ml-auto flex shrink-0 items-center gap-1'>
            <Button
              size='sm'
              variant='ghost'
              className='h-7 px-2 text-xs'
              disabled={!output}
              onClick={onCopy}
            >
              <ClipboardCopy className='size-3.5' />
              {t('Mock-Copy')}
            </Button>
            <Button
              size='sm'
              variant='ghost'
              className='h-7 px-2 text-xs'
              disabled={!output || saving}
              onClick={onDownload}
            >
              {saving ? (
                <LoaderCircle className='size-3.5 animate-spin' />
              ) : (
                <Download className='size-3.5' />
              )}
              {t('Mock-Download')}
            </Button>
          </div>
        </header>
        {output ? (
          <Textarea
            readOnly
            value={output}
            aria-label={t('Mock-Result')}
            className='scrollbar-hidden min-h-0 flex-1 resize-none rounded-none border-0 bg-transparent px-3 py-2 font-mono text-[0.6875rem] leading-relaxed field-sizing-fixed focus-visible:ring-0'
          />
        ) : (
          <div className='flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-6 text-center'>
            <span className='grid size-10 place-items-center rounded-xl bg-inset-70 text-muted-foreground'>
              <Sparkles className='size-4' strokeWidth={1.6} />
            </span>
            <p className='text-xs font-medium text-muted-foreground'>
              {t('Mock-Result-Empty')}
            </p>
            <p className='max-w-60 text-[0.6875rem] leading-relaxed text-muted-foreground/70'>
              {t('Mock-Result-Empty-Hint')}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
