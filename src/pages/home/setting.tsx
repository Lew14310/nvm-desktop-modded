import { useInstallTasks } from '@/components/install-tasks';
import { isInstallActive } from '@/lib/install-tasks';
import {
  AutoComplete,
  Button,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHandle,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
  Input,
  IpInput,
  LabelCopyable,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Switch,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  Check,
  FileCode2,
  Folder,
  Globe2,
  HardDrive,
  InfoIcon,
  LoaderCircle,
  Network,
  Palette,
  Power,
  RotateCcw,
  SettingsIcon,
  SlidersHorizontal,
  SquarePenIcon,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';

import { useAppContext } from '@/app-context';
import { UpdatePanel } from '@/components/update-panel';
import { compareObject } from '@/lib/utils';
import { z } from '@/lib/zod';
import {
  applyWindowSize,
  getDataDirInfo,
  relaunch,
  resetDataDir,
  setDataDir,
  gitConfigGet,
  gitRootSet,
  quitApp,
} from '@/services/cmds';
import { Closer, NavPosition, Themes } from '@/types';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
const languageOptions = [
  {
    value: 'zh-CN',
    short: '中',
    label: '简体中文',
  },
  {
    value: 'pl',
    short: 'PL',
    label: 'Polski',
  },
  {
    value: 'en',
    short: 'EN',
    label: 'English',
  },
];

function LanguageOptionLabel({
  short,
  label,
}: {
  short: string;
  label: string;
}) {
  return (
    <>
      <span
        aria-hidden='true'
        className='grid size-6 shrink-0 place-items-center rounded-md bg-surface-60 text-[0.625rem] text-muted-foreground'
      >
        {short}
      </span>
      <span>{label}</span>
    </>
  );
}

// Base UI resolves the closed trigger from items, so share the full visual label.
const languageItems = languageOptions.map(({ value, short, label }) => ({
  value,
  label: <LanguageOptionLabel short={short} label={label} />,
}));

type Props = unknown;

/** 全局快捷键默认值，与后端 DEFAULT_SHORTCUT 保持一致 */
const DEFAULT_SHORTCUT = 'Alt+Space';

const MODIFIER_KEYS = new Set([
  'Control',
  'Alt',
  'Shift',
  'Meta',
  'CapsLock',
  'Dead',
]);

const NAMED_KEYS: Record<string, string> = {
  ' ': 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  '+': 'Plus',
};

/** 键盘事件 → Tauri 加速键（如 Alt+Space）；只按修饰键或落到裸字母时返回空串 */
function toAccelerator(event: React.KeyboardEvent): string {
  if (MODIFIER_KEYS.has(event.key)) return '';

  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Control');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey) parts.push('Super');

  const key =
    NAMED_KEYS[event.key] ??
    (event.key.length === 1 ? event.key.toUpperCase() : event.key);

  // 裸字母会抢掉系统里所有按键，只放行 F1-F12
  if (parts.length === 0 && !/^F\d{1,2}$/.test(key)) return '';

  return [...parts, key].join('+');
}

const DefNodeVersionFiles = ['.nvmrc', '.nvmdrc', '.node-version'];
const DefMirrors = [
  'https://nodejs.org/dist',
  'https://npmmirror.com/mirrors/node',
];

// Built-in defaults for the download / API endpoints. Mirrors the Rust
// `DEFAULT_*` constants so the UI can offer an obvious "reset" value.
export const DefaultEndpoints = {
  mirror: 'https://nodejs.org/dist',
  jdkApi: 'https://api.foojay.io/disco/v3.0',
  githubApi: 'https://api.github.com',
  giteeApi: 'https://gitee.com/api/v5',
  clonePrefix: '',
};

const formSchema = z.object({
  locale: z.string(),
  theme: z.enum(Themes),
  nav_position: z.enum(NavPosition),
  closer: z.enum(Closer),
  coder: z.string(),
  node_version_file: z.string(),
  directory: z.string().min(1),
  mirror: z.url({
    message: 'Invalid mirror url',
  }),
  jdk_api: z.url({ message: 'Invalid JDK API url' }),
  github_api: z.url({ message: 'Invalid GitHub API url' }),
  gitee_api: z.url({ message: 'Invalid Gitee API url' }),
  clone_prefix: z.string(),
  proxy: z
    .object({
      enabled: z.boolean().default(false).optional(),
      ip: z
        .ipv4({
          message: 'Invalid ip',
        })
        .optional()
        .or(z.literal('')),
      port: z
        .string()
        .regex(/^\d+$/, 'Invalid port')
        .optional()
        .or(z.literal('')),
    })
    .superRefine((val, ctx) => {
      if (val.enabled && (val.ip === '' || val.ip === void 0)) {
        ctx.addIssue({
          code: 'custom',
          path: ['ip'],
          message: 'Invalid ip',
        });
      }

      if (
        val.enabled &&
        (val.port === '' || val.port === '0' || val.port === void 0)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['port'],
          message: 'Invalid port',
        });
      }
    }),
  embed_server_port: z
    .number()
    .int('Port must be an integer')
    .min(3000, 'Port must be between 3000 and 65535.')
    .max(65535, 'Port must be between 3000 and 65535.'),
  window_width: z
    .number()
    .int('Width must be an integer')
    .min(400, 'Width must be between 400 and 2000.')
    .max(2000, 'Width must be between 400 and 2000.'),
  window_height: z
    .number()
    .int('Height must be an integer')
    .min(300, 'Height must be between 300 and 1400.')
    .max(1400, 'Height must be between 300 and 1400.'),
  shortcut: z.string(),
});

const Setting: React.FC<Props> = () => {
  const [open, setOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [dataDirInfo, setDataDirInfo] = useState<Nvmd.DataDirInfo | null>(null);
  const [workspaceRoot, setWorkspaceRoot] = useState<string>('');
  const [pathBusy, setPathBusy] = useState<'data' | 'workspace' | null>(null);

  const [versionFileOpts, setVersionFileOptions] = useState<string[]>(() => {
    const optStr = localStorage.getItem('nvmd-version-file');
    return optStr ? optStr.split('__') : [];
  });
  const [mirrorOpts, setMirrorOpts] = useState<string[]>(() => {
    const optStr = localStorage.getItem('nvmd-mirror');
    return optStr ? optStr.split('__') : [];
  });

  const { tasks } = useInstallTasks();
  const installBusy = tasks.some(isInstallActive);
  const { settings, updateSetting } = useAppContext();
  const defaultSettings = {
    ...settings,
    node_version_file: settings.node_version_file ?? '.nvmdrc',
    jdk_api: settings.jdk_api ?? DefaultEndpoints.jdkApi,
    github_api: settings.github_api ?? DefaultEndpoints.githubApi,
    gitee_api: settings.gitee_api ?? DefaultEndpoints.giteeApi,
    clone_prefix: settings.clone_prefix ?? DefaultEndpoints.clonePrefix,
    proxy: settings.proxy || {
      enabled: false,
      ip: '',
      port: '',
    },
    embed_server_port: settings.embed_server_port ?? 53333,
    nav_position: settings.nav_position ?? NavPosition.Left,
    window_width: settings.window_width ?? 650,
    window_height: settings.window_height ?? 550,
    shortcut: settings.shortcut ?? DEFAULT_SHORTCUT,
  };

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: defaultSettings,
  });

  const drawerContent = useRef<HTMLDivElement>(null);

  const { t } = useTranslation();

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    if (loading) return;
    setLoading(true);
    const {
      locale: newLocale,
      theme: newTheme,
      nav_position: newNavPosition,
      closer: newCloser,
      coder: newCoder,
      node_version_file: newNodeVersionFile,
      directory: newDirectory,
      mirror: newMirror,
      jdk_api: newJdkApi,
      github_api: newGithubApi,
      gitee_api: newGiteeApi,
      clone_prefix: newClonePrefix,
      proxy: newProxy,
      embed_server_port: newEmbedServerPort,
      window_width: newWindowWidth,
      window_height: newWindowHeight,
      shortcut: newShortcut,
    } = values;
    if (
      settings.locale === newLocale &&
      settings.theme === newTheme &&
      (settings.nav_position ?? NavPosition.Left) === newNavPosition &&
      settings.closer === newCloser &&
      settings.coder === newCoder &&
      settings.node_version_file === newNodeVersionFile &&
      settings.directory === newDirectory &&
      settings.mirror === newMirror &&
      (settings.jdk_api ?? DefaultEndpoints.jdkApi) === newJdkApi &&
      (settings.github_api ?? DefaultEndpoints.githubApi) === newGithubApi &&
      (settings.gitee_api ?? DefaultEndpoints.giteeApi) === newGiteeApi &&
      (settings.clone_prefix ?? DefaultEndpoints.clonePrefix) ===
        newClonePrefix &&
      compareObject(settings.proxy, newProxy) &&
      settings.embed_server_port === newEmbedServerPort &&
      (settings.window_width ?? 650) === newWindowWidth &&
      (settings.window_height ?? 550) === newWindowHeight &&
      (settings.shortcut ?? DEFAULT_SHORTCUT) === newShortcut
    ) {
      setLoading(false);
      setOpen(false);
      return;
    }

    // for custom node file config name
    // if not exesit need to cache
    if (
      ![...DefNodeVersionFiles, ...versionFileOpts].includes(newNodeVersionFile)
    ) {
      setVersionFileOptions((pre) => {
        let newOptions = [...pre];
        newOptions.unshift(newNodeVersionFile);
        // max cache 5
        newOptions = newOptions.slice(0, 5);
        localStorage.setItem('nvmd-version-file', newOptions.join('__'));

        return newOptions;
      });
    }

    // for custom mirror url
    // if not exesit need to cache
    if (![...DefMirrors, ...mirrorOpts].includes(newMirror)) {
      setMirrorOpts((pre) => {
        let newOptions = [...pre];
        newOptions.unshift(newMirror);
        // max cache 5
        newOptions = newOptions.slice(0, 5);
        localStorage.setItem('nvmd-mirror', newOptions.join('__'));

        return newOptions;
      });
    }

    try {
      await updateSetting({
        locale: newLocale,
        theme: newTheme,
        nav_position: newNavPosition,
        closer: newCloser,
        coder: newCoder,
        node_version_file: newNodeVersionFile,
        directory: newDirectory,
        mirror: newMirror,
        jdk_api: newJdkApi,
        github_api: newGithubApi,
        gitee_api: newGiteeApi,
        clone_prefix: newClonePrefix,
        proxy: newProxy,
        embed_server_port: newEmbedServerPort,
        window_width: newWindowWidth,
        window_height: newWindowHeight,
        shortcut: newShortcut,
      });
      // 尺寸变了立即生效，不用重启
      if (
        (settings.window_width ?? 650) !== newWindowWidth ||
        (settings.window_height ?? 550) !== newWindowHeight
      ) {
        await applyWindowSize(newWindowWidth, newWindowHeight);
      }
      setOpen(false);
    } catch (error) {
      toast.error(error);
    } finally {
      setLoading(false);
    }
  };

  const pickDirectory = () =>
    openDialog({ title: t('Directory-Select'), directory: true });

  const onChangeDataDir = async () => {
    if (pathBusy) return;
    const chosen = await pickDirectory();
    if (!chosen) return;
    setPathBusy('data');
    try {
      const info = await setDataDir(chosen);
      setDataDirInfo(info);
      // Directory change needs a restart to reload cached paths.
      toast.success(t('Data-Dir-Changed'), {
        description: t('Data-Dir-Restart-Hint'),
        action: { label: t('Update-Restart'), onClick: () => void relaunch() },
      });
    } catch (err) {
      toast.error(String(err));
    } finally {
      setPathBusy(null);
    }
  };

  const onResetDataDir = async () => {
    if (pathBusy) return;
    setPathBusy('data');
    try {
      const info = await resetDataDir();
      setDataDirInfo(info);
      toast.success(t('Data-Dir-Changed'), {
        description: t('Data-Dir-Restart-Hint'),
        action: { label: t('Update-Restart'), onClick: () => void relaunch() },
      });
    } catch (err) {
      toast.error(String(err));
    } finally {
      setPathBusy(null);
    }
  };

  const onChangeWorkspaceRoot = async () => {
    if (pathBusy) return;
    const chosen = await pickDirectory();
    if (!chosen) return;
    setPathBusy('workspace');
    try {
      const cfg = await gitRootSet(chosen);
      setWorkspaceRoot(cfg.root ?? '');
      toast.success(t('Workspace-Root-Change-Success'));
    } catch (err) {
      toast.error(String(err));
    } finally {
      setPathBusy(null);
    }
  };

  const enabled = useWatch({
      control: form.control,
      name: 'proxy.enabled',
    }),
    versionFileItems = [
      {
        value: t('Custom'),
        items: versionFileOpts,
      },
      {
        value: t('Default'),
        items: DefNodeVersionFiles,
      },
    ],
    mirrorItems = [
      {
        value: t('Custom'),
        items: mirrorOpts,
      },
      {
        value: t('Default'),
        items: DefMirrors,
      },
    ];

  return (
    <Drawer
      direction='right'
      handleOnly
      repositionInputs={false}
      autoFocus
      dismissible={!loading}
      open={open}
      onOpenChange={async (open) => {
        if (loading) return;
        if (open) {
          form.reset(defaultSettings);
          // Paths are managed by dedicated commands, not the settings form.
          try {
            const [dirInfo, gitCfg] = await Promise.all([
              getDataDirInfo(),
              gitConfigGet(),
            ]);
            setDataDirInfo(dirInfo);
            setWorkspaceRoot(gitCfg.root ?? '');
          } catch {
            // Ignore — the section will show empty until reopened.
          }
        } else setLanguageOpen(false);
        setOpen(open);
      }}
    >
      <DrawerTrigger asChild>
        <Button
          size='sm'
          variant='ghost'
          title={t('Setting')}
          aria-label={t('Setting')}
          className='nvmd-setting'
        >
          <SettingsIcon />
        </Button>
      </DrawerTrigger>
      <DrawerContent
        ref={drawerContent}
        className='gap-0'
        onEscapeKeyDown={(event) => {
          // Vaul handles Escape in capture before Base UI can dismiss its select.
          if (languageOpen) event.preventDefault();
        }}
      >
        <DrawerHandle aria-label={t('Drawer-Drag')} />
        <DrawerHeader className='shrink-0 gap-3 rounded-t-2xl bg-surface-40 bg-linear-to-br from-primary/8 to-transparent p-5 sm:p-6'>
          <div className='flex items-center justify-between gap-3'>
            <span className='grid size-10 place-items-center rounded-xl bg-background text-primary shadow-xs'>
              <SettingsIcon className='size-5' />
            </span>
            <DrawerClose asChild>
              <Button
                variant='ghost'
                size='icon-sm'
                disabled={loading}
                aria-label={t('Close')}
              >
                <X />
              </Button>
            </DrawerClose>
          </div>
          <div className='space-y-1.5'>
            <DrawerTitle className='text-xl font-semibold tracking-tight'>
              {t('Setting')}
            </DrawerTitle>
            <DrawerDescription className='max-w-sm text-xs leading-relaxed'>
              {t('Setting-Desc')}
            </DrawerDescription>
          </div>
        </DrawerHeader>
        <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6'>
          <form id='form-setting' onSubmit={form.handleSubmit(onSubmit)}>
            <fieldset disabled={loading} className='space-y-5'>
              <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
                <h3 className='flex items-center gap-2 text-xs font-semibold'>
                  <Palette className='size-3.5 text-muted-foreground' />
                  {t('Settings-Appearance')}
                </h3>
                <FieldGroup className='gap-4'>
                  <Controller
                    name='locale'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          htmlFor='form-setting-locale'
                          className='text-xs font-medium'
                        >
                          {t('Language')}
                        </FieldLabel>
                        <Select
                          items={languageItems}
                          onOpenChange={setLanguageOpen}
                          name={field.name}
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <SelectTrigger
                            className='h-9 w-full border-0 bg-inset-70 shadow-none'
                            id='form-setting-locale'
                            aria-invalid={fieldState.invalid}
                          >
                            <SelectValue placeholder={t('Language')} />
                          </SelectTrigger>
                          <SelectContent
                            // Keep popup interaction inside Vaul's modal boundary.
                            container={drawerContent}
                            alignItemWithTrigger={false}
                            align='start'
                            className='p-1.5'
                          >
                            <SelectGroup>
                              <SelectLabel className='px-2.5 py-2 text-[0.625rem]'>
                                {t('Language')}
                              </SelectLabel>
                              {languageOptions.map(
                                ({ value, short, label }) => (
                                  <SelectItem
                                    key={value}
                                    value={value}
                                    label={label}
                                  >
                                    <LanguageOptionLabel
                                      short={short}
                                      label={label}
                                    />
                                  </SelectItem>
                                ),
                              )}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name='theme'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel className='text-xs font-medium'>
                          {t('Themes')}
                        </FieldLabel>
                        <RadioGroup
                          name={field.name}
                          value={field.value}
                          onValueChange={field.onChange}
                          className='grid-cols-3 gap-2'
                        >
                          <FieldLabel
                            htmlFor='form-setting-theme-system'
                            className='min-w-0 cursor-pointer rounded-lg border-0! bg-inset-70 has-data-checked:bg-primary/10! focus-within:ring-2 focus-within:ring-ring'
                          >
                            <Field
                              orientation='horizontal'
                              className='gap-2 px-2.5! py-3! **:data-[slot=field-label]:text-xs'
                            >
                              <RadioGroupItem
                                value={Themes.System}
                                id='form-setting-theme-system'
                              />
                              <FieldContent>
                                <FieldTitle>{t('System-Default')}</FieldTitle>
                              </FieldContent>
                            </Field>
                          </FieldLabel>
                          <FieldLabel
                            htmlFor='form-setting-theme-light'
                            className='min-w-0 cursor-pointer rounded-lg border-0! bg-inset-70 has-data-checked:bg-primary/10! focus-within:ring-2 focus-within:ring-ring'
                          >
                            <Field
                              orientation='horizontal'
                              className='gap-2 px-2.5! py-3! **:data-[slot=field-label]:text-xs'
                            >
                              <RadioGroupItem
                                value={Themes.Light}
                                id='form-setting-theme-light'
                              />
                              <FieldContent>
                                <FieldTitle>{t('Light')}</FieldTitle>
                              </FieldContent>
                            </Field>
                          </FieldLabel>
                          <FieldLabel
                            htmlFor='form-setting-theme-dark'
                            className='min-w-0 cursor-pointer rounded-lg border-0! bg-inset-70 has-data-checked:bg-primary/10! focus-within:ring-2 focus-within:ring-ring'
                          >
                            <Field
                              orientation='horizontal'
                              className='gap-2 px-2.5! py-3! **:data-[slot=field-label]:text-xs'
                            >
                              <RadioGroupItem
                                value={Themes.Dark}
                                id='form-setting-theme-dark'
                              />
                              <FieldContent>
                                <FieldTitle>{t('Dark')}</FieldTitle>
                              </FieldContent>
                            </Field>
                          </FieldLabel>
                        </RadioGroup>
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name='nav_position'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel className='text-xs font-medium'>
                          {t('Nav-Position')}
                        </FieldLabel>
                        <RadioGroup
                          name={field.name}
                          value={field.value}
                          onValueChange={field.onChange}
                          className='grid-cols-2 gap-2'
                        >
                          {[
                            { value: NavPosition.Left, label: t('Nav-Left') },
                            { value: NavPosition.Right, label: t('Nav-Right') },
                          ].map(({ value, label }) => (
                            <FieldLabel
                              key={value}
                              htmlFor={`form-setting-nav-${value}`}
                              className='min-w-0 cursor-pointer rounded-lg border-0! bg-inset-70 has-data-checked:bg-primary/10! focus-within:ring-2 focus-within:ring-ring'
                            >
                              <Field
                                orientation='horizontal'
                                className='justify-center gap-2 px-2.5! py-3! **:data-[slot=field-label]:text-xs'
                              >
                                <RadioGroupItem
                                  value={value}
                                  id={`form-setting-nav-${value}`}
                                />
                                <FieldContent>
                                  <FieldTitle>{label}</FieldTitle>
                                </FieldContent>
                              </Field>
                            </FieldLabel>
                          ))}
                        </RadioGroup>
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <div className='grid grid-cols-2 gap-3'>
                    <Controller
                      name='window_width'
                      control={form.control}
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <FieldLabel
                            htmlFor='form-setting-window-width'
                            className='text-xs font-medium'
                          >
                            {t('Window-Width')}
                          </FieldLabel>
                          <Input
                            id='form-setting-window-width'
                            type='number'
                            min={400}
                            max={2000}
                            step={1}
                            className='h-9 border-0 bg-inset-70 shadow-none'
                            aria-invalid={fieldState.invalid}
                            value={Number.isNaN(field.value) ? '' : field.value}
                            onChange={(event) =>
                              field.onChange(event.target.valueAsNumber)
                            }
                          />
                          {fieldState.invalid && (
                            <FieldError errors={[fieldState.error]} />
                          )}
                        </Field>
                      )}
                    />
                    <Controller
                      name='window_height'
                      control={form.control}
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <FieldLabel
                            htmlFor='form-setting-window-height'
                            className='text-xs font-medium'
                          >
                            {t('Window-Height')}
                          </FieldLabel>
                          <Input
                            id='form-setting-window-height'
                            type='number'
                            min={300}
                            max={1400}
                            step={1}
                            className='h-9 border-0 bg-inset-70 shadow-none'
                            aria-invalid={fieldState.invalid}
                            value={Number.isNaN(field.value) ? '' : field.value}
                            onChange={(event) =>
                              field.onChange(event.target.valueAsNumber)
                            }
                          />
                          {fieldState.invalid && (
                            <FieldError errors={[fieldState.error]} />
                          )}
                        </Field>
                      )}
                    />
                  </div>
                  <Controller
                    name='shortcut'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          htmlFor='form-setting-shortcut'
                          className='text-xs font-medium'
                        >
                          {t('Shortcut')}
                        </FieldLabel>
                        <div className='flex items-center gap-2'>
                          <Input
                            id='form-setting-shortcut'
                            readOnly
                            value={field.value}
                            placeholder={DEFAULT_SHORTCUT}
                            aria-invalid={fieldState.invalid}
                            onKeyDown={(event) => {
                              // 直接吃掉按键，避免快捷键在输入框里触发
                              event.preventDefault();
                              if (
                                event.key === 'Backspace' ||
                                event.key === 'Delete'
                              ) {
                                field.onChange('');
                                return;
                              }
                              const next = toAccelerator(event);
                              if (next) field.onChange(next);
                            }}
                            className='h-9 flex-1 cursor-pointer border-0 bg-inset-70 font-mono text-xs shadow-none'
                          />
                          <Button
                            type='button'
                            variant='ghost'
                            size='sm'
                            title={t('Shortcut-Reset')}
                            aria-label={t('Shortcut-Reset')}
                            className='h-9 px-2'
                            onClick={() => field.onChange(DEFAULT_SHORTCUT)}
                          >
                            <RotateCcw className='size-3.5' />
                          </Button>
                        </div>
                        <FieldDescription className='text-[0.625rem]'>
                          {t('Shortcut-Hint')}
                        </FieldDescription>
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name='closer'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel className='text-xs font-medium'>
                          {t('When-Closing')}
                        </FieldLabel>
                        <RadioGroup
                          name={field.name}
                          value={field.value}
                          onValueChange={field.onChange}
                          className='grid-cols-1 gap-2 sm:grid-cols-2'
                        >
                          <FieldLabel
                            htmlFor='form-setting-closer-minimize'
                            className='min-w-0 cursor-pointer rounded-lg border-0! bg-inset-70 has-data-checked:bg-primary/10! focus-within:ring-2 focus-within:ring-ring'
                          >
                            <Field
                              orientation='horizontal'
                              className='gap-2 px-2.5! py-3! **:data-[slot=field-label]:text-xs'
                            >
                              <RadioGroupItem
                                value={Closer.Minimize}
                                id='form-setting-closer-minimize'
                              />
                              <FieldContent>
                                <FieldTitle>{t('Minimize-Window')}</FieldTitle>
                              </FieldContent>
                            </Field>
                          </FieldLabel>
                          <FieldLabel
                            htmlFor='form-setting-closer-close'
                            className='min-w-0 cursor-pointer rounded-lg border-0! bg-inset-70 has-data-checked:bg-primary/10! focus-within:ring-2 focus-within:ring-ring'
                          >
                            <Field
                              orientation='horizontal'
                              className='gap-2 px-2.5! py-3! **:data-[slot=field-label]:text-xs'
                            >
                              <RadioGroupItem
                                value={Closer.Close}
                                id='form-setting-closer-close'
                              />
                              <FieldContent>
                                <FieldTitle>{t('Quit-App')}</FieldTitle>
                              </FieldContent>
                            </Field>
                          </FieldLabel>
                        </RadioGroup>
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                </FieldGroup>
              </section>
              <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
                <h3 className='flex items-center gap-2 text-xs font-semibold'>
                  <Folder className='size-3.5 text-muted-foreground' />
                  {t('Settings-Projects')}
                </h3>
                <FieldGroup className='gap-4'>
                  <Controller
                    name='coder'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          className='text-xs font-medium'
                          htmlFor='form-setting-coder'
                        >
                          {t('VSCode-Code-Command')}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type='button'
                                  variant='ghost'
                                  size='icon-xs'
                                  className='text-muted-foreground'
                                  aria-label={t('Settings-More-Info')}
                                >
                                  <InfoIcon className='size-3.5' />
                                </Button>
                              }
                            />
                            <TooltipContent className='w-96 max-w-[calc(100dvw-3rem)]'>
                              {t('VSCode-Code-Command-tip')}
                            </TooltipContent>
                          </Tooltip>
                        </FieldLabel>
                        <Input
                          {...field}
                          id='form-setting-coder'
                          aria-invalid={fieldState.invalid}
                          placeholder={t('VSCode-Code-Command')}
                          className='h-9 border-0 bg-inset-70 text-sm shadow-none'
                        />
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name='node_version_file'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          className='text-xs font-medium'
                          htmlFor='form-setting-version_file'
                        >
                          {t('Node-Version-File')}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type='button'
                                  variant='ghost'
                                  size='icon-xs'
                                  className='text-muted-foreground'
                                  aria-label={t('Settings-More-Info')}
                                >
                                  <InfoIcon className='size-3.5' />
                                </Button>
                              }
                            />
                            <TooltipContent className='w-96 max-w-[calc(100dvw-3rem)] break-normal'>
                              {t('Node-Version-File-Tip')}
                            </TooltipContent>
                          </Tooltip>
                        </FieldLabel>
                        <AutoComplete
                          value={field.value}
                          container={drawerContent}
                          className='h-9 border-0 bg-inset-70 shadow-none'
                          items={versionFileItems}
                          id='form-setting-version_file'
                          title={t('Node-Version-File')}
                          icon={FileCode2}
                          disabled={loading}
                          placeholder={t('Node-Version-File')}
                          aria-invalid={fieldState.invalid}
                          onChange={field.onChange}
                        />
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name='directory'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel className='text-xs font-medium'>
                          {t('Installation-Directory')}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type='button'
                                  variant='ghost'
                                  size='icon-xs'
                                  className='text-muted-foreground'
                                  aria-label={t('Settings-More-Info')}
                                >
                                  <InfoIcon className='size-3.5' />
                                </Button>
                              }
                            />
                            <TooltipContent className='w-96 max-w-[calc(100dvw-3rem)]'>
                              {t('Installation-Directory-tip')}
                            </TooltipContent>
                          </Tooltip>
                        </FieldLabel>
                        <div className='flex min-w-0 items-start justify-between gap-3 rounded-lg bg-inset-70 p-3'>
                          <Tooltip>
                            <TooltipTrigger
                              delay={700}
                              render={
                                <LabelCopyable
                                  rootClassName='flex min-w-0 flex-1 items-start'
                                  className='min-w-0 flex-1 break-all font-mono text-xs leading-5'
                                >
                                  {field.value}
                                </LabelCopyable>
                              }
                            />
                            <TooltipContent>{field.value}</TooltipContent>
                          </Tooltip>
                          <Button
                            size='xs'
                            type='button'
                            variant='ghost'
                            disabled={installBusy || loading}
                            aria-label={t('Directory-Select')}
                            onClick={async (evt) => {
                              evt.preventDefault();
                              const path = await openDialog({
                                title: t('Directory-Select'),
                                directory: true,
                              });

                              if (path) {
                                field.onChange(path);
                              }
                            }}
                          >
                            <SquarePenIcon />
                          </Button>
                        </div>
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                </FieldGroup>
              </section>
              <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
                <h3 className='flex items-center gap-2 text-xs font-semibold'>
                  <HardDrive className='size-3.5 text-muted-foreground' />
                  {t('Settings-Storage')}
                </h3>

                {/* Data root — managed by dedicated commands, not the form */}
                <Field>
                  <FieldLabel className='text-xs font-medium'>
                    {t('Data-Dir')}
                  </FieldLabel>
                  <div className='flex min-w-0 items-center gap-2 rounded-lg bg-inset-70 p-2.5'>
                    <span className='min-w-0 flex-1 break-all font-mono text-xs leading-5'>
                      {dataDirInfo?.current || '—'}
                    </span>
                    <Button
                      size='xs'
                      type='button'
                      variant='ghost'
                      title={t('Data-Dir-Change')}
                      aria-label={t('Data-Dir-Change')}
                      disabled={installBusy || pathBusy !== null}
                      onClick={() => void onChangeDataDir()}
                    >
                      <SquarePenIcon />
                    </Button>
                    {dataDirInfo &&
                      dataDirInfo.current !== dataDirInfo.default && (
                        <Button
                          size='xs'
                          type='button'
                          variant='ghost'
                          title={t('Data-Dir-Reset')}
                          aria-label={t('Data-Dir-Reset')}
                          disabled={installBusy || pathBusy !== null}
                          onClick={() => void onResetDataDir()}
                        >
                          <X />
                        </Button>
                      )}
                  </div>
                  <FieldDescription className='text-xs'>
                    {t('Data-Dir-Tip')}
                  </FieldDescription>
                </Field>

                {/* Workspace root for cloned projects */}
                <Field>
                  <FieldLabel className='text-xs font-medium'>
                    {t('Workspace-Root')}
                  </FieldLabel>
                  <div className='flex min-w-0 items-center gap-2 rounded-lg bg-inset-70 p-2.5'>
                    <span className='min-w-0 flex-1 break-all font-mono text-xs leading-5'>
                      {workspaceRoot || '—'}
                    </span>
                    <Button
                      size='xs'
                      type='button'
                      variant='ghost'
                      title={t('Workspace-Root-Change')}
                      aria-label={t('Workspace-Root-Change')}
                      disabled={pathBusy !== null}
                      onClick={() => void onChangeWorkspaceRoot()}
                    >
                      <SquarePenIcon />
                    </Button>
                  </div>
                </Field>

                <FieldGroup className='gap-4'>
                  <Controller
                    name='jdk_api'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          htmlFor='form-setting-jdk-api'
                          className='text-xs font-medium'
                        >
                          {t('Jdk-Api-Url')}
                        </FieldLabel>
                        <Input
                          {...field}
                          id='form-setting-jdk-api'
                          className='h-9 border-0 bg-inset-70 font-mono text-xs shadow-none'
                          aria-invalid={fieldState.invalid}
                        />
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name='github_api'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          htmlFor='form-setting-github-api'
                          className='text-xs font-medium'
                        >
                          {t('Github-Api-Url')}
                        </FieldLabel>
                        <Input
                          {...field}
                          id='form-setting-github-api'
                          className='h-9 border-0 bg-inset-70 font-mono text-xs shadow-none'
                          aria-invalid={fieldState.invalid}
                        />
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name='gitee_api'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          htmlFor='form-setting-gitee-api'
                          className='text-xs font-medium'
                        >
                          {t('Gitee-Api-Url')}
                        </FieldLabel>
                        <Input
                          {...field}
                          id='form-setting-gitee-api'
                          className='h-9 border-0 bg-inset-70 font-mono text-xs shadow-none'
                          aria-invalid={fieldState.invalid}
                        />
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name='clone_prefix'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          htmlFor='form-setting-clone-prefix'
                          className='text-xs font-medium'
                        >
                          {t('Clone-Prefix')}
                        </FieldLabel>
                        <Input
                          {...field}
                          id='form-setting-clone-prefix'
                          className='h-9 border-0 bg-inset-70 font-mono text-xs shadow-none'
                          aria-invalid={fieldState.invalid}
                          placeholder={t('Clone-Prefix-Placeholder')}
                        />
                        <FieldDescription className='text-xs'>
                          {t('Clone-Prefix-Tip')}
                        </FieldDescription>
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                </FieldGroup>
              </section>
              <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
                <h3 className='flex items-center gap-2 text-xs font-semibold'>
                  <Network className='size-3.5 text-muted-foreground' />
                  {t('Settings-Network')}
                </h3>
                {installBusy && (
                  <p role='status' className='text-xs text-muted-foreground'>
                    {t('Batch-Settings-Locked')}
                  </p>
                )}
                <FieldGroup className='gap-4'>
                  <Controller
                    name='mirror'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          className='text-xs font-medium'
                          htmlFor='form-setting-mirror'
                        >
                          {t('Mirror-Url')}
                        </FieldLabel>
                        <AutoComplete
                          value={field.value}
                          container={drawerContent}
                          className='h-9 border-0 bg-inset-70 shadow-none'
                          items={mirrorItems}
                          id='form-setting-mirror'
                          title={t('Mirror-Url')}
                          icon={Globe2}
                          disabled={loading || installBusy}
                          placeholder={t('Mirror-Url')}
                          aria-invalid={fieldState.invalid}
                          onChange={field.onChange}
                        />
                        <FieldDescription className='text-xs leading-relaxed'>
                          {t('Mirror-Tip')}
                        </FieldDescription>
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name='proxy'
                    control={form.control}
                    render={() => (
                      <Field>
                        <FieldLabel className='inline-block text-xs font-medium'>
                          {t('Proxy')}
                        </FieldLabel>
                        <div className='space-y-4'>
                          <Controller
                            name='proxy.enabled'
                            control={form.control}
                            render={({ field, fieldState }) => (
                              <Field
                                orientation='horizontal'
                                data-invalid={fieldState.invalid}
                              >
                                <Switch
                                  checked={field.value}
                                  onCheckedChange={field.onChange}
                                  disabled={installBusy || loading}
                                  id='form-setting-proxy-enabled'
                                  aria-label={t('Proxy')}
                                  aria-invalid={fieldState.invalid}
                                />
                                <FieldDescription className='text-xs leading-relaxed'>
                                  {t(field.value ? 'Enabled' : 'Disabled')}
                                </FieldDescription>
                              </Field>
                            )}
                          />
                          <div className='flex items-center gap-2'>
                            <Controller
                              name='proxy.ip'
                              control={form.control}
                              render={({ field, fieldState }) => {
                                return (
                                  <Field
                                    className='relative w-40'
                                    data-disabled={
                                      !enabled || installBusy || loading
                                    }
                                    data-invalid={fieldState.invalid}
                                  >
                                    <IpInput
                                      {...field}
                                      className='border-0 bg-inset-70 shadow-none'
                                      disabled={
                                        !enabled || installBusy || loading
                                      }
                                    />
                                    {fieldState.invalid && (
                                      <FieldError
                                        className='absolute top-full'
                                        errors={[fieldState.error]}
                                      />
                                    )}
                                  </Field>
                                );
                              }}
                            />
                            <span>:</span>
                            <div className='w-20'>
                              <Controller
                                name='proxy.port'
                                control={form.control}
                                render={({ field, fieldState }) => {
                                  return (
                                    <Field
                                      className='relative'
                                      data-invalid={fieldState.invalid}
                                    >
                                      <Input
                                        {...field}
                                        disabled={
                                          !enabled || installBusy || loading
                                        }
                                        className='border-0 bg-inset-70 shadow-none'
                                        aria-label={t('Settings-Proxy-Port')}
                                      />
                                      {fieldState.invalid && (
                                        <FieldError
                                          className='absolute top-full'
                                          errors={[fieldState.error]}
                                        />
                                      )}
                                    </Field>
                                  );
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </Field>
                    )}
                  />
                </FieldGroup>
              </section>
              <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
                <h3 className='flex items-center gap-2 text-xs font-semibold'>
                  <SlidersHorizontal className='size-3.5 text-muted-foreground' />
                  {t('Settings-Advanced')}
                </h3>
                <FieldGroup className='gap-4'>
                  <Controller
                    name='embed_server_port'
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel
                          className='text-xs font-medium'
                          htmlFor='form-setting-port'
                        >
                          {t('Embedded-Server-Port')}
                        </FieldLabel>
                        <Input
                          value={field.value}
                          onChange={(evt) => {
                            field.onChange(evt.target.valueAsNumber);
                          }}
                          type='number'
                          id='form-setting-port'
                          className='h-9 max-w-36 border-0 bg-inset-70 shadow-none'
                        />
                        <FieldDescription className='text-xs leading-relaxed'>
                          {t('Restart-Required')}
                        </FieldDescription>
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                </FieldGroup>
              </section>
            </fieldset>
          </form>
          <div className='mt-5'>
            <UpdatePanel />
          </div>
        </div>
        <DrawerFooter className='shrink-0 flex-row items-center justify-between gap-2 rounded-b-2xl bg-surface-40 px-5 py-4 sm:px-6'>
          <div className='flex items-center gap-1'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='gap-1.5 px-2 text-xs'
              title={t('Restart-App')}
              aria-label={t('Restart-App')}
              onClick={() => void relaunch()}
            >
              <RotateCcw className='size-3.5' />
              {t('Restart-App')}
            </Button>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='gap-1.5 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive'
              title={t('Quit-App-Now')}
              aria-label={t('Quit-App-Now')}
              onClick={() => {
                if (window.confirm(t('Quit-Confirm'))) void quitApp();
              }}
            >
              <Power className='size-3.5' />
              {t('Quit-App-Now')}
            </Button>
          </div>
          <div className='flex items-center gap-2'>
            <DrawerClose asChild>
              <Button variant='ghost' disabled={loading}>
                {t('Cancel')}
              </Button>
            </DrawerClose>
            <Button
              disabled={loading}
              type='submit'
              form='form-setting'
              className='min-w-28 border-0'
            >
              {loading ? <LoaderCircle className='animate-spin' /> : <Check />}
              {t('Settings-Save')}
            </Button>
          </div>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
};

Setting.displayName = 'Setting';

export default Setting;
