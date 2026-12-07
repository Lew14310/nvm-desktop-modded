import {
  Button,
  Checkbox,
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from '@/components/ui';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  ArrowUpRight,
  Folder,
  LoaderCircle,
  Palette,
  RefreshCw,
  Settings2,
  Share2Icon,
  SquareArrowRightEnter,
  SquareArrowRightExit,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { PageShell } from '@/components/page-shell';
import { SettingTabs } from './setting-tabs';
import { cn } from '@/lib/utils';
import { useAppContext } from '@/app-context';
import { configurationExport, configurationImport } from '@/services/cmds';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';

const items = [
  {
    id: 'color',
    label: 'Theme',
    icon: Palette,
    description: 'Configuration-theme-description',
  },
  {
    id: 'setting',
    label: 'Setting',
    icon: Settings2,
    description: 'Configuration-export-setting',
  },
  {
    id: 'projects',
    label: 'Projects',
    icon: Folder,
    description: 'Configuration-export-projects',
  },
] as const;

const FormSchema = z.object({
  items: z.array(z.string()).refine((value) => value.some((item) => item), {
    message: 'You have to select at least one item.',
  }),
});

/** 页面里的一块卡片：标题 + 说明 + 内容。 */
function SectionCard({
  icon: Icon,
  title,
  description,
  children,
  footer,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
      <header>
        <h3 className='flex items-center gap-2 text-sm font-semibold'>
          <Icon className='size-4 text-muted-foreground' />
          {title}
        </h3>
        <p className='mt-1 text-xs leading-relaxed text-muted-foreground'>
          {description}
        </p>
      </header>
      {children}
      <div className='flex justify-end'>{footer}</div>
    </section>
  );
}

function ExportSection() {
  const [loading, setLoading] = useState<boolean>(false);
  const { color } = useAppContext();
  const { t } = useTranslation();

  const form = useForm({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      items: ['color', 'setting', 'projects'],
    },
  });

  const onExportSubmit = async (values: z.infer<typeof FormSchema>) => {
    const path = await openDialog({
      title: t('Directory-Select'),
      directory: true,
    });
    if (!path) return;

    const { items } = values;
    setLoading(true);
    try {
      // oxlint-disable-next-line react/purity
      const now = Date.now();
      const filename = `${path}${OS_PLATFORM === 'win32' ? '\\' : '/'}configuration_${now}.json`;
      const exportSetting = items.includes('setting');

      await configurationExport(filename, {
        baseColor: items.includes('color') ? color.baseColor : void 0,
        color: items.includes('color') ? color.theme : void 0,
        radius: items.includes('color') ? color.radius : void 0,
        projects: items.includes('projects'),
        setting: exportSetting,
        mirrors: exportSetting
          ? localStorage.getItem('nvmd-mirror') || void 0
          : void 0,
      });
      toast.success(
        t('Configuration-export-success', {
          filename,
        }),
        {
          duration: 5000,
        },
      );
    } catch (err) {
      toast.error(err?.message || err.toString());
    } finally {
      setLoading(false);
    }
  };

  return (
    <SectionCard
      icon={SquareArrowRightExit}
      title={t('Configuration-export')}
      description={t('Configuration-export-tip')}
      footer={
        <Button
          disabled={loading}
          type='submit'
          form='configuration-export'
          size='sm'
        >
          {loading && <LoaderCircle className='animate-spin' />}
          {t('Continue')}
        </Button>
      }
    >
      <form
        id='configuration-export'
        onSubmit={form.handleSubmit(onExportSubmit)}
      >
        <FieldGroup>
          <Controller
            name='items'
            control={form.control}
            render={({ field, fieldState }) => (
              <FieldGroup>
                <FieldSet data-invalid={fieldState.invalid}>
                  <FieldGroup data-slot='checkbox-group' className='gap-2!'>
                    {items.map((item) => (
                      <Field
                        key={item.id}
                        orientation='horizontal'
                        className={cn(
                          'relative gap-3 rounded-xl bg-surface-40 p-3.5 transition-colors hover:bg-surface-hover-70',
                          field.value.includes(item.id) &&
                            'bg-primary/7 hover:bg-primary/10',
                        )}
                        data-invalid={fieldState.invalid}
                      >
                        {/* Keep the checkbox above the stretched label so both remain clickable. */}
                        <Checkbox
                          id={`configuration-export-items-${item.id}`}
                          className='relative z-10'
                          name={field.name}
                          disabled={loading}
                          aria-invalid={fieldState.invalid}
                          checked={field.value.includes(item.id)}
                          onCheckedChange={(checked) => {
                            const newValue = checked
                              ? [...field.value, item.id]
                              : field.value.filter(
                                  (value) => value !== item.id,
                                );
                            field.onChange(newValue);
                          }}
                        />
                        <FieldLabel
                          htmlFor={`configuration-export-items-${item.id}`}
                          className='cursor-pointer items-center gap-3 font-normal after:absolute after:inset-0'
                        >
                          <span className='grid size-9 shrink-0 place-items-center rounded-lg bg-background text-muted-foreground shadow-xs'>
                            <item.icon className='size-4' />
                          </span>
                          <span className='flex min-w-0 flex-col gap-1'>
                            <span className='text-sm font-medium'>
                              {t(item.label)}
                            </span>
                            <span className='text-xs leading-relaxed text-muted-foreground'>
                              {t(item.description)}
                            </span>
                          </span>
                        </FieldLabel>
                      </Field>
                    ))}
                  </FieldGroup>
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </FieldSet>
              </FieldGroup>
            )}
          />
        </FieldGroup>
      </form>
    </SectionCard>
  );
}

function ImportSection() {
  const [loading, setLoading] = useState<boolean>(false);
  const { updateColor, updateSetting } = useAppContext();
  const { t } = useTranslation();

  const onConfigurationImport = async (sync: boolean) => {
    if (loading) return;
    setLoading(true);
    try {
      const data = await configurationImport(sync);
      if (!data) return;

      const { baseColor, color, radius, mirrors, setting } = data;
      if (baseColor || color || radius) {
        updateColor({
          baseColor: baseColor ?? void 0,
          theme: color ?? void 0,
          radius: radius ?? void 0,
        });
      }

      if (mirrors) {
        localStorage.setItem('nvmd-mirror', mirrors);
      }

      if (setting) {
        updateSetting(setting);
      }

      toast.success(t('Configuration-import-success'), {
        duration: 5000,
      });
    } catch (err) {
      toast.error(err?.message || err.toString());
    } finally {
      setLoading(false);
    }
  };

  return (
    <SectionCard
      icon={SquareArrowRightEnter}
      title={t('Configuration-import')}
      description={t('Configuration-import-tip')}
      footer={
        loading ? (
          <span
            role='status'
            className='flex items-center text-muted-foreground'
          >
            <LoaderCircle className='size-4 animate-spin' />
            <span className='sr-only'>{t('Configuration-import')}</span>
          </span>
        ) : null
      }
    >
      <div className='space-y-2' aria-busy={loading}>
        {[
          {
            sync: false,
            label: 'Import-only',
            description: 'Configuration-import-only-description',
            icon: SquareArrowRightEnter,
          },
          {
            sync: true,
            label: 'Import-and-sync',
            description: 'Configuration-import-sync-description',
            icon: RefreshCw,
          },
        ].map(({ sync, label, description, icon: Icon }) => (
          <button
            key={label}
            type='button'
            disabled={loading}
            onClick={() => onConfigurationImport(sync)}
            className='group flex w-full cursor-pointer items-center gap-3 rounded-xl bg-surface-50 p-4 text-left transition-colors hover:bg-surface-primary-hover-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50'
          >
            <span className='grid size-10 shrink-0 place-items-center rounded-lg bg-background text-primary shadow-xs'>
              <Icon className='size-4' />
            </span>
            <span className='flex-1 space-y-1'>
              <span className='block text-sm font-medium'>{t(label)}</span>
              <span className='block text-xs leading-relaxed text-muted-foreground'>
                {t(description)}
              </span>
            </span>
            <ArrowUpRight className='size-4 shrink-0 text-muted-foreground group-hover:text-primary' />
          </button>
        ))}
      </div>
    </SectionCard>
  );
}

/** 配置导入导出：原来是一个下拉菜单 + 两个对话框，现在合成一个页面。 */
function ConfigurationPage() {
  const { t } = useTranslation();

  return (
    <PageShell
      icon={Share2Icon}
      title={t('Configuration')}
      description={t('Configuration-export-tip')}
      tabs={<SettingTabs />}
    >
      <div className='space-y-4'>
        <ExportSection />
        <ImportSection />
      </div>
    </PageShell>
  );
}

export const Component = ConfigurationPage;
export default ConfigurationPage;
