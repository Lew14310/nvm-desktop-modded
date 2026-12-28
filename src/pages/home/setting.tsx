import { useInstallTasks } from '@/components/install-tasks';
import { isInstallActive } from '@/lib/install-tasks';
import {
  AutoComplete,
  Button,
  Drawer,
  DrawerContent,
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
  Switch,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  Check,
  Download,
  FileCode2,
  FileText,
  Folder,
  Globe2,
  HardDrive,
  Home,
  InfoIcon,
  LoaderCircle,
  Network,
  Power,
  RotateCcw,
  SettingsIcon,
  SlidersHorizontal,
  SquarePenIcon,
  Variable,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useAppContext } from '@/app-context';
import { UpdatePanel } from '@/components/update-panel';
import { SettingTabs } from './setting-tabs';
import {
  COMMENT_PREFS_CHANGE_EVENT,
  loadCommentPrefs,
  MAX_COMMENT_FIELD_CHARS,
  saveCommentPrefs,
  type CommentPrefs,
} from '@/lib/comment-prefs';
import { compareObject, getSystem } from '@/lib/utils';
import { z } from '@/lib/zod';
import {
  browserHomeSaveExtension,
  browserHomeUrl,
  getDataDirInfo,
  openEnvVariables,
  relaunch,
  resetDataDir,
  setDataDir,
  gitConfigGet,
  gitRootSet,
  quitApp,
  shortcutStatus,
} from '@/services/cmds';
import { Closer } from '@/types';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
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
  // global-hotkey 的 parse_key 不认识 "Plus"；主键盘 + 实际是 Shift+=，
  // 落到的物理键是 Equal，这里必须对齐否则注册失败。
  '+': 'Equal',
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
/** 新版标签页重定向扩展（New Tab Redirect）的选项页 */
const BROWSER_HOME_EXTENSION_OPTIONS =
  'chrome-extension://hcgnaibeefpfacibeljajkgmdnogiaci/options.html';
/** 放在 public/ 下的浏览器首页扩展安装包，设置页可直接下载 */
const BROWSER_HOME_EXTENSION_FILE =
  'New-Tab-Redirect-hcgnaibeefpfacibeljajkgmdnogiaci.crx';
const BROWSER_HOME_EXTENSION_URL = `/extensions/${BROWSER_HOME_EXTENSION_FILE}`;

/** 当前页面在浏览器里可访问的地址；桌面端打包后是 tauri 协议，返回空 */
function getPreviewUrl() {
  if (typeof window === 'undefined') return '';
  const { protocol, hostname, origin } = window.location;
  if (protocol !== 'http:' && protocol !== 'https:') return '';
  if (hostname === 'tauri.localhost') return '';
  return `${origin}/`;
}

/** 页面跑在浏览器（dev 预览或打包版内置首页服务）里；桌面端窗口返回 false */
function isBrowserPage() {
  return document.documentElement.dataset.nvmdPreview === 'true';
}
const DefMirrors = [
  'https://nodejs.org/dist',
  'https://npmmirror.com/mirrors/node',
];

// Built-in defaults for the download / API endpoints. Mirrors the Rust
// `DEFAULT_*` constants so the UI can offer an obvious "reset" value.
const DefaultEndpoints = {
  mirror: 'https://nodejs.org/dist',
  jdkApi: 'https://api.foojay.io/disco/v3.0',
  githubApi: 'https://api.github.com',
  giteeApi: 'https://gitee.com/api/v5',
  gitlabApi: 'https://gitlab.com/api/v4',
  clonePrefix: '',
};

const formSchema = z.object({
  enable_autostart: z.boolean(),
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
  gitlab_api: z.url({ message: 'Invalid GitLab API url' }),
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
  shortcut: z.string(),
});

export const Setting: React.FC<Props> = () => {
  const { t } = useTranslation();
  const [open, setOpen] = useState<boolean>(false);

  return (
    <Drawer
      direction='right'
      handleOnly
      repositionInputs={false}
      autoFocus
      open={open}
      onOpenChange={setOpen}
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
      <DrawerContent className='gap-0'>
        <SettingBody onSaved={() => setOpen(false)} />
      </DrawerContent>
    </Drawer>
  );
};

Setting.displayName = 'Setting';

/** 设置页：抽屉里那份内容体，独立成页面。 */
function SettingPage() {
  return <SettingBody />;
}

export const Component = SettingPage;
export default SettingPage;

/**
 * 内容体：抽屉里和独立页面里共用同一份实现。
 * 上层决定是否加外壳（Drawer）以及滚动容器。
 */
function SettingBody({ onSaved }: { onSaved?: () => void }) {
  const [loading, setLoading] = useState<boolean>(false);
  // 代码注释头基础信息：独立于设置表单，边输边落盘并同步到另一端
  const [commentPrefs, setCommentPrefs] = useState<CommentPrefs>(() =>
    loadCommentPrefs(),
  );
  const commentPrefsRef = useRef(commentPrefs);
  commentPrefsRef.current = commentPrefs;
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
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const { settings, updateSetting } = useAppContext();
  const defaultSettings = {
    ...settings,
    node_version_file: settings.node_version_file ?? '.nvmdrc',
    jdk_api: settings.jdk_api ?? DefaultEndpoints.jdkApi,
    github_api: settings.github_api ?? DefaultEndpoints.githubApi,
    gitee_api: settings.gitee_api ?? DefaultEndpoints.giteeApi,
    gitlab_api: settings.gitlab_api ?? DefaultEndpoints.gitlabApi,
    clone_prefix: settings.clone_prefix ?? DefaultEndpoints.clonePrefix,
    proxy: settings.proxy || {
      enabled: false,
      ip: '',
      port: '',
    },
    embed_server_port: settings.embed_server_port ?? 53333,
    shortcut: settings.shortcut ?? DEFAULT_SHORTCUT,
    enable_autostart: settings.enable_autostart ?? true,
  };

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: defaultSettings,
  });

  const drawerContent = useRef<HTMLDivElement>(null);

  const { t } = useTranslation();

  const platform = getSystem();
  const browserPage = isBrowserPage();
  const [previewUrl, setPreviewUrl] = useState(getPreviewUrl);
  const [savingExtension, setSavingExtension] = useState(false);

  const downloadExtension = async () => {
    if (savingExtension) return;
    setSavingExtension(true);
    try {
      const path = await browserHomeSaveExtension();
      toast.success(t('Settings-Browser-Downloaded', { path }));
    } catch (error) {
      toast.error(typeof error === 'string' ? error : String(error));
    } finally {
      setSavingExtension(false);
    }
  };

  // 打包版窗口跑在 tauri.localhost，没有浏览器可访问的地址：向后端要内置首页服务的地址
  // 服务在后台异步绑定端口，一次没拿到就稍等重试几次
  useEffect(() => {
    if (previewUrl) return;
    let alive = true;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      void browserHomeUrl()
        .then((url) => {
          if (!alive) return;
          if (url) {
            setPreviewUrl(url);
            return;
          }
          if (attempt < 20) {
            attempt += 1;
            timer = setTimeout(ask, 250);
          }
        })
        .catch(() => {});
    };
    ask();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [previewUrl]);

  // 另一端（浏览器预览 / 桌面端）改了注释基础信息时刷新输入框
  useEffect(() => {
    const sync = () => setCommentPrefs(loadCommentPrefs());
    window.addEventListener(COMMENT_PREFS_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COMMENT_PREFS_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // 停止输入 350ms 后写入 localStorage（同步通道自动推给另一端），卸载时补存最后一次
  useEffect(() => {
    const timer = window.setTimeout(() => saveCommentPrefs(commentPrefs), 350);
    return () => window.clearTimeout(timer);
  }, [commentPrefs]);
  useEffect(() => () => saveCommentPrefs(commentPrefsRef.current), []);

  // 抽屉打开 / 页面进入时刷新一遍外部状态：目录信息、工作区根、快捷键占用情况。
  // 表单本身不用重置——Body 每次挂载都是新实例，useForm 的 defaultValues 已是新值。
  useEffect(() => {
    void (async () => {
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
      // 快捷键被别的软件占住时，注册会失败，这里把原因摊开给用户看
      setShortcutError(await shortcutStatus());
    })();
  }, []);

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    if (loading) return;
    setLoading(true);
    const {
      closer: newCloser,
      coder: newCoder,
      node_version_file: newNodeVersionFile,
      directory: newDirectory,
      mirror: newMirror,
      jdk_api: newJdkApi,
      github_api: newGithubApi,
      gitee_api: newGiteeApi,
      gitlab_api: newGitlabApi,
      clone_prefix: newClonePrefix,
      proxy: newProxy,
      embed_server_port: newEmbedServerPort,
      shortcut: newShortcut,
      enable_autostart: newEnableAutostart,
    } = values;
    if (
      (settings.enable_autostart ?? true) === newEnableAutostart &&
      settings.closer === newCloser &&
      settings.coder === newCoder &&
      settings.node_version_file === newNodeVersionFile &&
      settings.directory === newDirectory &&
      settings.mirror === newMirror &&
      (settings.jdk_api ?? DefaultEndpoints.jdkApi) === newJdkApi &&
      (settings.github_api ?? DefaultEndpoints.githubApi) === newGithubApi &&
      (settings.gitee_api ?? DefaultEndpoints.giteeApi) === newGiteeApi &&
      (settings.gitlab_api ?? DefaultEndpoints.gitlabApi) === newGitlabApi &&
      (settings.clone_prefix ?? DefaultEndpoints.clonePrefix) ===
        newClonePrefix &&
      compareObject(settings.proxy, newProxy) &&
      settings.embed_server_port === newEmbedServerPort &&
      (settings.shortcut ?? DEFAULT_SHORTCUT) === newShortcut
    ) {
      setLoading(false);
      onSaved?.();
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
        ...settings,
        closer: newCloser,
        coder: newCoder,
        node_version_file: newNodeVersionFile,
        directory: newDirectory,
        mirror: newMirror,
        jdk_api: newJdkApi,
        github_api: newGithubApi,
        gitee_api: newGiteeApi,
        gitlab_api: newGitlabApi,
        clone_prefix: newClonePrefix,
        proxy: newProxy,
        embed_server_port: newEmbedServerPort,
        shortcut: newShortcut,
        enable_autostart: newEnableAutostart,
      });
      onSaved?.();
    } catch (error) {
      toast.error(error);
    } finally {
      // 注册成功或被占用都要刷新，避免"改键"后仍显示上一次的占用提示
      setShortcutError(await shortcutStatus());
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
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <SettingTabs />
      <div
        ref={drawerContent}
        className='scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2'
      >
        <form id='form-setting' onSubmit={form.handleSubmit(onSubmit)}>
          <fieldset disabled={loading} className='space-y-5'>
            <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
              <h3 className='flex items-center gap-2 text-xs font-semibold'>
                <FileText className='size-3.5 text-muted-foreground' />
                {t('Settings-Comment')}
              </h3>
              <FieldGroup className='gap-4'>
                <Field>
                  <FieldLabel
                    htmlFor='form-setting-comment-author'
                    className='text-xs font-medium'
                  >
                    {t('Settings-Comment-Author')}
                  </FieldLabel>
                  <Input
                    id='form-setting-comment-author'
                    value={commentPrefs.author}
                    maxLength={MAX_COMMENT_FIELD_CHARS}
                    placeholder={t('Settings-Comment-Author-Placeholder')}
                    autoComplete='off'
                    spellCheck={false}
                    className='h-9 border-0 bg-inset-70 text-xs shadow-none'
                    onChange={(event) =>
                      setCommentPrefs((prev) => ({
                        ...prev,
                        author: event.target.value,
                      }))
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.preventDefault();
                    }}
                  />
                </Field>
                <Field>
                  <FieldLabel
                    htmlFor='form-setting-comment-email'
                    className='text-xs font-medium'
                  >
                    {t('Settings-Comment-Email')}
                  </FieldLabel>
                  <Input
                    id='form-setting-comment-email'
                    type='text'
                    inputMode='email'
                    value={commentPrefs.email}
                    maxLength={MAX_COMMENT_FIELD_CHARS}
                    placeholder={t('Settings-Comment-Email-Placeholder')}
                    autoComplete='off'
                    spellCheck={false}
                    className='h-9 border-0 bg-inset-70 font-mono text-xs shadow-none'
                    onChange={(event) =>
                      setCommentPrefs((prev) => ({
                        ...prev,
                        email: event.target.value,
                      }))
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.preventDefault();
                    }}
                  />
                </Field>
                <Field>
                  <FieldLabel
                    htmlFor='form-setting-comment-extra'
                    className='text-xs font-medium'
                  >
                    {t('Settings-Comment-Extra')}
                  </FieldLabel>
                  <Input
                    id='form-setting-comment-extra'
                    value={commentPrefs.extra}
                    maxLength={MAX_COMMENT_FIELD_CHARS}
                    placeholder={t('Settings-Comment-Extra-Placeholder')}
                    autoComplete='off'
                    spellCheck={false}
                    className='h-9 border-0 bg-inset-70 text-xs shadow-none'
                    onChange={(event) =>
                      setCommentPrefs((prev) => ({
                        ...prev,
                        extra: event.target.value,
                      }))
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.preventDefault();
                    }}
                  />
                </Field>
              </FieldGroup>
              <FieldDescription className='text-xs'>
                {t('Settings-Comment-Tip')}
              </FieldDescription>
            </section>
            <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
              <h3 className='flex items-center gap-2 text-xs font-semibold'>
                <SquarePenIcon className='size-3.5 text-muted-foreground' />
                {t('Settings-Window')}
              </h3>
              <FieldGroup className='gap-4'>
                <Controller
                  name='enable_autostart'
                  control={form.control}
                  render={({ field }) => (
                    <Field orientation='horizontal'>
                      <FieldContent>
                        <FieldLabel
                          htmlFor='form-setting-autostart'
                          className='text-xs font-medium'
                        >
                          {t('Auto-Start')}
                        </FieldLabel>
                        <FieldDescription className='text-[0.625rem]'>
                          {t('Auto-Start-Hint')}
                        </FieldDescription>
                      </FieldContent>
                      <Switch
                        id='form-setting-autostart'
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={loading}
                        aria-label={t('Auto-Start')}
                      />
                    </Field>
                  )}
                />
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
                          value={field.value}
                          onChange={field.onChange}
                          placeholder={DEFAULT_SHORTCUT}
                          aria-invalid={fieldState.invalid}
                          onKeyDown={(event) => {
                            // Backspace / Delete 直接清空，表示关闭快捷键
                            if (
                              event.key === 'Backspace' ||
                              event.key === 'Delete'
                            ) {
                              event.preventDefault();
                              field.onChange('');
                              return;
                            }
                            const hasModifier =
                              event.ctrlKey ||
                              event.altKey ||
                              event.shiftKey ||
                              event.metaKey;
                            // 裸字母/数字放行，允许手动敲入加速键文本（如 Ctrl+Shift+P）。
                            // 带修饰键的组合走录制并吃掉按键，避免触发系统热键。
                            if (
                              !hasModifier &&
                              !MODIFIER_KEYS.has(event.key) &&
                              !/^F\d{1,2}$/.test(event.key)
                            ) {
                              return;
                            }
                            event.preventDefault();
                            const next = toAccelerator(event);
                            if (next) field.onChange(next);
                          }}
                          className='h-9 flex-1 border-0 bg-inset-70 font-mono text-xs shadow-none'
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
                      {shortcutError && (
                        <p className='text-[0.625rem] text-destructive'>
                          {t('Shortcut-Taken')} {shortcutError}
                        </p>
                      )}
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
            {previewUrl && (
              <section className='space-y-4 rounded-xl bg-surface-35 p-4'>
                <h3 className='flex items-center gap-2 text-xs font-semibold'>
                  <Home className='size-3.5 text-muted-foreground' />
                  {t('Settings-Browser-Home')}
                </h3>
                <Field>
                  <FieldLabel className='text-xs font-medium'>
                    {t('Settings-Browser-Url')}
                  </FieldLabel>
                  <div className='flex min-w-0 items-center rounded-lg bg-inset-70 p-2.5'>
                    <LabelCopyable
                      rootClassName='min-w-0 flex-1'
                      className='min-w-0 flex-1 break-all font-mono text-xs leading-5'
                      title={previewUrl}
                    >
                      {previewUrl}
                    </LabelCopyable>
                  </div>
                  <FieldDescription className='text-xs'>
                    {t('Settings-Browser-Url-Tip')}
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel className='text-xs font-medium'>
                    {t('Settings-Browser-Package')}
                  </FieldLabel>
                  <div>
                    {browserPage ? (
                      <Button
                        variant='outline'
                        size='sm'
                        render={
                          <a
                            href={BROWSER_HOME_EXTENSION_URL}
                            download={BROWSER_HOME_EXTENSION_FILE}
                          />
                        }
                      >
                        <Download className='size-3.5' />
                        {t('Settings-Browser-Download')}
                      </Button>
                    ) : (
                      <Button
                        type='button'
                        variant='outline'
                        size='sm'
                        disabled={savingExtension}
                        onClick={() => void downloadExtension()}
                      >
                        <Download className='size-3.5' />
                        {t('Settings-Browser-Download')}
                      </Button>
                    )}
                  </div>
                  <FieldDescription className='text-xs'>
                    {t('Settings-Browser-Package-Tip')}
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel className='text-xs font-medium'>
                    {t('Settings-Browser-Extension')}
                  </FieldLabel>
                  <div className='flex min-w-0 items-center rounded-lg bg-inset-70 p-2.5'>
                    <LabelCopyable
                      rootClassName='min-w-0 flex-1'
                      className='min-w-0 flex-1 break-all font-mono text-xs leading-5'
                      title={BROWSER_HOME_EXTENSION_OPTIONS}
                    >
                      {BROWSER_HOME_EXTENSION_OPTIONS}
                    </LabelCopyable>
                  </div>
                  <FieldDescription className='text-xs'>
                    {t('Settings-Browser-Extension-Tip')}
                  </FieldDescription>
                </Field>
                <div className='space-y-2'>
                  <p className='text-xs font-medium'>
                    {t('Settings-Browser-Steps-Title')}
                  </p>
                  <ol className='list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-muted-foreground'>
                    <li>{t('Settings-Browser-Step-1')}</li>
                    <li>{t('Settings-Browser-Step-2')}</li>
                    <li>{t('Settings-Browser-Step-3')}</li>
                    <li>{t('Settings-Browser-Step-4')}</li>
                    <li>{t('Settings-Browser-Step-5')}</li>
                  </ol>
                </div>
              </section>
            )}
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
                  name='gitlab_api'
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel
                        htmlFor='form-setting-gitlab-api'
                        className='text-xs font-medium'
                      >
                        {t('GitLab-Api-Url')}
                      </FieldLabel>
                      <Input
                        {...field}
                        id='form-setting-gitlab-api'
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
                {platform === 'windows' && (
                  <Field orientation='horizontal'>
                    <FieldContent>
                      <FieldLabel className='text-xs font-medium'>
                        {t('Env-Vars')}
                      </FieldLabel>
                      <FieldDescription className='text-[0.625rem]'>
                        {t('Env-Vars-Hint')}
                      </FieldDescription>
                    </FieldContent>
                    <Button
                      type='button'
                      variant='secondary'
                      size='sm'
                      className='h-9 gap-1.5 px-3 text-xs'
                      onClick={() => {
                        void openEnvVariables().catch((err) => {
                          toast.error(t('Env-Vars-Failed'), {
                            description: String(err),
                          });
                        });
                      }}
                    >
                      <Variable className='size-3.5' />
                      {t('Env-Vars-Open')}
                    </Button>
                  </Field>
                )}
              </FieldGroup>
            </section>
          </fieldset>
        </form>
        <div className='mt-5'>
          <UpdatePanel />
        </div>
      </div>
      <footer className='mt-auto flex shrink-0 flex-row items-center justify-between gap-2 border-t border-border/50 pt-3 pb-2'>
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
          {/* page mode has no close button */}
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
      </footer>
    </div>
  );
}
