import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { open as openExternal } from '@tauri-apps/plugin-shell';
import {
  CircleCheckBig,
  CloudDownload,
  Download,
  ExternalLink,
  FolderGit2,
  FolderOpen,
  GitBranch,
  KeyRound,
  LoaderCircle,
  Lock,
  Pencil,
  RefreshCw,
  Star,
  Trash,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Button,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHandle,
  DrawerHeader,
  DrawerTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui';
import { getCurrent } from '@/services/api';
import {
  gitAccountDefault,
  gitAccountDelete,
  gitAccountSave,
  gitClone,
  gitConfigGet,
  gitRemoteRepos,
  gitRootSet,
  gitStatus,
  gitWorkspaceList,
  gitWorkspaceRemove,
  openDir,
} from '@/services/cmds';

/** GitHub mark; the icon set dropped brand glyphs, so it lives here. */
const GitHubLogo: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg viewBox='0 0 16 16' fill='currentColor' aria-hidden='true' {...props}>
    <path d='M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z' />
  </svg>
);

/** GitLab mark; kept next to GitHub so the provider is obvious at a glance. */
const GitLabLogo: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg viewBox='0 0 16 16' fill='currentColor' aria-hidden='true' {...props}>
    <path d='M7.96 15.3 1.27 5.94a.84.84 0 0 1 .33-1.19L3.43 3.38a.84.84 0 0 1 .98 0L8 5.94l3.59-2.56a.84.84 0 0 1 .98 0l1.83 1.37a.84.84 0 0 1 .33 1.19Z' />
  </svg>
);

/** Mirror of the Rust host normalisation, so the form can preview the match. */
const normalizeHost = (raw: string) => {
  const host = raw.trim();
  const rest = host.split('://').pop() ?? host;
  const bare = rest.split('/')[0];
  return bare.split('@').pop()!.split(':')[0].toLowerCase();
};

/** Host of an http(s) URL; `null` for ssh, where no password is injected. */
const httpHost = (url: string) => {
  if (!/^https?:\/\//i.test(url)) return null;
  const host = normalizeHost(url);
  return host || null;
};

const emptyAccount = (): Nvmd.GitAccount => ({
  id: '',
  host: '',
  username: '',
  label: null,
  provider: null,
});

export const Component: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [status, setStatus] = useState<Nvmd.GitStatus | null>(null);
  const [config, setConfig] = useState<Nvmd.GitConfig | null>(null);
  const [workspace, setWorkspace] = useState<Nvmd.GitWorkspaceEntry[]>([]);

  const [remoteAccount, setRemoteAccount] = useState<string | null>(null);
  const [remote, setRemote] = useState<Nvmd.GitRemoteRepo[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState('');
  const [pulling, setPulling] = useState<string | null>(null);

  const [url, setUrl] = useState('');
  const [alias, setAlias] = useState('');
  const [cloning, setCloning] = useState(false);
  const [progress, setProgress] = useState('');

  const [accountsOpen, setAccountsOpen] = useState(false);
  const [noAccountOpen, setNoAccountOpen] = useState(false);
  const [draft, setDraft] = useState<Nvmd.GitAccount>(emptyAccount);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Nvmd.GitAccount | null>(
    null,
  );
  const [pendingRemove, setPendingRemove] =
    useState<Nvmd.GitWorkspaceEntry | null>(null);

  // Out-of-order responses must not overwrite the account the user just picked.
  const remoteRequest = useRef(0);

  const loadRemote = useCallback(async (accountId: string | null) => {
    const request = ++remoteRequest.current;

    if (!accountId) {
      setRemote([]);
      setRemoteError('');
      setRemoteLoading(false);
      return;
    }

    setRemoteLoading(true);
    setRemoteError('');

    try {
      const list = await gitRemoteRepos(accountId);
      if (request === remoteRequest.current) setRemote(list);
    } catch (err) {
      if (request === remoteRequest.current) {
        setRemote([]);
        setRemoteError(String(err));
      }
    } finally {
      if (request === remoteRequest.current) setRemoteLoading(false);
    }
  }, []);

  useEffect(() => {
    let disposed = false;

    void (async () => {
      try {
        const [nextStatus, nextConfig, list] = await Promise.all([
          gitStatus(),
          gitConfigGet(),
          gitWorkspaceList(),
        ]);
        if (disposed) return;
        setStatus(nextStatus);
        setConfig(nextConfig);
        setWorkspace(list);

        // Land on the default account so the remote list is useful right away.
        const accountId =
          nextConfig.defaultId ?? nextConfig.accounts[0]?.id ?? null;
        setRemoteAccount(accountId);
        await loadRemote(accountId);
      } catch (err) {
        if (!disposed) toast.error(String(err));
      }
    })();

    return () => {
      disposed = true;
    };
  }, [loadRemote]);

  const providerOptions = useMemo(
    () => [
      { value: 'auto', label: t('Git-Account-Provider-Auto') },
      { value: 'github', label: 'GitHub' },
      { value: 'gitee', label: 'Gitee' },
      { value: 'gitlab', label: 'GitLab' },
    ],
    [t],
  );

  const accountOptions = useMemo(
    () =>
      (config?.accounts ?? []).map((account) => ({
        value: account.id,
        label: `${account.username} · ${account.host}`,
      })),
    [config],
  );

  const onPullRemote = async (repo: Nvmd.GitRemoteRepo) => {
    if (!remoteAccount || pulling || !gitReady) return;

    setPulling(repo.cloneUrl);
    setProgress(t('Clone-Preparing'));

    try {
      const cloned = await gitClone(
        repo.cloneUrl,
        undefined,
        undefined,
        remoteAccount,
      );
      setWorkspace(await gitWorkspaceList());

      if (cloned.kind === 'frontend' && cloned.added) {
        toast.success(t('Clone-Frontend-Done', { name: cloned.name }));
      } else if (cloned.kind === 'java') {
        toast.info(t('Clone-Java-Pending', { name: cloned.name }));
      } else {
        toast.success(t('Clone-Success', { name: cloned.name }));
      }
    } catch (err) {
      toast.error(String(err));
    } finally {
      setPulling(null);
      setProgress('');
    }
  };

  const isDownloaded = (repo: Nvmd.GitRemoteRepo) =>
    workspace.some(
      (entry) => entry.name.toLowerCase() === repo.name.toLowerCase(),
    );

  const onOpenRemote = async (repo: Nvmd.GitRemoteRepo) => {
    try {
      // The system browser handles the page; the webview never leaves the app.
      await openExternal(repo.webUrl);
    } catch (err) {
      toast.error(String(err));
    }
  };

  // `git clone` streams every progress repaint of its stderr here.
  useEffect(() => {
    const current = getCurrent();
    const unlisten = current.listen<Nvmd.GitCloneProgress>(
      'nvm-desktop://git-clone-progress',
      ({ payload }) => setProgress(payload.line),
    );

    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  const root = config?.root ?? '';
  const gitReady = status?.available ?? false;

  const repositoryHost = useMemo(() => httpHost(url.trim()), [url]);

  // Exact host match first, configured default second: same rule as the clone
  // command, so what the form promises is what actually gets used.
  const matchedAccount = useMemo(() => {
    if (!repositoryHost || !config) return null;

    const exact = config.accounts.find(
      (account) => normalizeHost(account.host) === repositoryHost,
    );
    if (exact) return { account: exact, byDefault: false };

    const fallback = config.accounts.find(
      (account) => account.id === config.defaultId,
    );
    return fallback ? { account: fallback, byDefault: true } : null;
  }, [config, repositoryHost]);

  const needsAccount = repositoryHost !== null && matchedAccount === null;

  const resetDraft = () => {
    setDraft(emptyAccount());
    setPassword('');
  };

  const onChangeRoot = async () => {
    const dir = await openDialog({
      title: t('Workspace-Root'),
      directory: true,
    });
    if (typeof dir !== 'string') return;

    try {
      setConfig(await gitRootSet(dir));
      setWorkspace(await gitWorkspaceList());
    } catch (err) {
      toast.error(String(err));
    }
  };

  const onClone = async () => {
    const repository = url.trim();
    if (!repository || cloning || !gitReady) return;

    if (needsAccount) {
      setNoAccountOpen(true);
      return;
    }

    setCloning(true);
    setProgress(t('Clone-Preparing'));

    try {
      const cloned = await gitClone(repository, alias.trim() || undefined);
      setUrl('');
      setAlias('');

      if (cloned.kind === 'frontend' && cloned.added) {
        toast.success(t('Clone-Frontend-Done', { name: cloned.name }));
        navigate('/projects');
        return;
      }

      if (cloned.kind === 'java') {
        toast.info(t('Clone-Java-Pending', { name: cloned.name }));
      } else {
        toast.success(t('Clone-Success', { name: cloned.name }));
      }

      setWorkspace(await gitWorkspaceList());
    } catch (err) {
      toast.error(String(err));
    } finally {
      setCloning(false);
      setProgress('');
    }
  };

  const onSetDefault = async (id: string) => {
    try {
      setConfig(await gitAccountDefault(id));
    } catch (err) {
      toast.error(String(err));
    }
  };

  const onRemoveWorkspace = async (entry: Nvmd.GitWorkspaceEntry) => {
    setPendingRemove(null);
    try {
      await gitWorkspaceRemove(entry.path);
      setWorkspace(await gitWorkspaceList());
      toast.success(
        t('Workspace-Remove-Done', { name: entry.alias || entry.name }),
      );
    } catch (err) {
      toast.error(String(err));
    }
  };

  const onSaveAccount = async () => {
    if (!draft.host.trim() || !draft.username.trim() || saving) return;

    setSaving(true);
    try {
      const nextConfig = await gitAccountSave(
        {
          id: draft.id,
          host: draft.host.trim(),
          username: draft.username.trim(),
          label: draft.label?.trim() || null,
          provider: draft.provider?.trim() || null,
        },
        // Empty means "keep the stored secret".
        password || undefined,
      );
      setConfig(nextConfig);

      // A new token should take effect immediately; a brand new account becomes
      // the selection when nothing else was picked.
      const next =
        remoteAccount &&
        nextConfig.accounts.some((account) => account.id === remoteAccount)
          ? remoteAccount
          : (nextConfig.defaultId ?? nextConfig.accounts[0]?.id ?? null);
      setRemoteAccount(next);
      void loadRemote(next);

      resetDraft();
      toast.success(t('Git-Account-Saved'));
    } catch (err) {
      toast.error(String(err));
    } finally {
      setSaving(false);
    }
  };

  const onDeleteAccount = async (account: Nvmd.GitAccount) => {
    setPendingDelete(null);
    try {
      const nextConfig = await gitAccountDelete(account.id);
      setConfig(nextConfig);
      if (draft.id === account.id) resetDraft();

      const next =
        remoteAccount &&
        nextConfig.accounts.some((item) => item.id === remoteAccount)
          ? remoteAccount
          : (nextConfig.defaultId ?? nextConfig.accounts[0]?.id ?? null);
      setRemoteAccount(next);
      void loadRemote(next);
    } catch (err) {
      toast.error(String(err));
    }
  };

  return (
    <div className='flex h-full min-h-0 min-w-0 flex-col gap-2.5'>
      <header className='flex shrink-0 items-center justify-between gap-3 border-b border-border/60 pb-2.5'>
        <h2 className='flex min-w-0 items-center gap-1.5 text-sm font-semibold'>
          <FolderGit2
            className='size-3.5 shrink-0 text-muted-foreground'
            strokeWidth={1.7}
          />
          <span className='truncate'>{t('cloudProject')}</span>
        </h2>
        <Button
          variant='secondary'
          size='sm'
          className='h-8 shrink-0 gap-1.5 px-2.5 text-xs'
          onClick={() => setAccountsOpen(true)}
        >
          <KeyRound className='size-3.5' strokeWidth={1.7} />
          {t('Git-Accounts')}
        </Button>
      </header>

      <div className='scrollbar-hidden min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pb-4'>
        <section className='flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-surface-40 px-3 py-2.5 text-xs'>
          <span className='flex min-w-0 items-center gap-1.5'>
            {gitReady ? (
              <CircleCheckBig
                className='size-3.5 shrink-0 text-primary'
                strokeWidth={1.8}
              />
            ) : (
              <TriangleAlert
                className='size-3.5 shrink-0 text-destructive'
                strokeWidth={1.8}
              />
            )}
            <span className='truncate'>
              {gitReady
                ? t('Git-Status-Ready', { version: status?.version ?? '' })
                : t('Git-Not-Found')}
            </span>
          </span>

          <span className='flex min-w-0 flex-1 items-center gap-1.5'>
            <span className='shrink-0 text-muted-foreground'>
              {t('Workspace-Root')}
            </span>
            <span className='min-w-0 flex-1 truncate font-mono text-[0.6875rem] text-muted-foreground'>
              {root || '—'}
            </span>
            <Button
              variant='ghost'
              size='xs'
              className='h-6 shrink-0 px-2 text-[0.6875rem]'
              onClick={onChangeRoot}
            >
              {t('Workspace-Root-Change')}
            </Button>
          </span>
        </section>

        {!gitReady && status !== null && (
          <p className='rounded-lg bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive'>
            {t('Git-Not-Found-Desc')}
          </p>
        )}

        <section className='space-y-2.5 rounded-xl border border-border/60 bg-surface-35 p-3'>
          <div className='flex flex-col gap-2 sm:flex-row'>
            <Input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={t('Clone-Url-Hint')}
              aria-label={t('Clone-Url')}
              spellCheck={false}
              disabled={cloning || !gitReady}
              className='h-9 min-w-0 flex-1 font-mono text-xs'
            />
            <Input
              value={alias}
              onChange={(event) => setAlias(event.target.value)}
              placeholder={t('Clone-Alias')}
              title={t('Clone-Alias-Hint')}
              aria-label={t('Clone-Alias')}
              spellCheck={false}
              disabled={cloning || !gitReady}
              className='h-9 w-full text-xs sm:w-44'
            />
            <Button
              className='h-9 shrink-0 gap-1.5 px-3.5 text-xs'
              disabled={cloning || !gitReady || !url.trim()}
              onClick={onClone}
            >
              {cloning ? (
                <LoaderCircle className='size-3.5 animate-spin motion-reduce:animate-none' />
              ) : (
                <CloudDownload className='size-3.5' strokeWidth={1.7} />
              )}
              {t('Clone-Start')}
            </Button>
          </div>

          {/* Which account the clone will use, decided before git ever runs. */}
          {repositoryHost && (
            <p
              className={`flex min-w-0 items-center gap-1.5 text-[0.6875rem] ${
                needsAccount ? 'text-destructive' : 'text-muted-foreground'
              }`}
            >
              {needsAccount ? (
                <TriangleAlert className='size-3 shrink-0' strokeWidth={1.8} />
              ) : (
                <KeyRound className='size-3 shrink-0' strokeWidth={1.8} />
              )}
              <span className='truncate'>
                {matchedAccount
                  ? t(
                      matchedAccount.byDefault
                        ? 'Git-Account-Match-Default'
                        : 'Git-Account-Match',
                      {
                        username: matchedAccount.account.username,
                        host: repositoryHost,
                      },
                    )
                  : t('Git-No-Account-Hint', { host: repositoryHost })}
              </span>
            </p>
          )}

          {cloning && (
            <div
              role='status'
              aria-live='polite'
              className='flex items-center gap-2 rounded-lg bg-surface-60 px-2.5 py-1.5'
            >
              <LoaderCircle className='size-3 shrink-0 animate-spin text-primary motion-reduce:animate-none' />
              <span className='min-w-0 flex-1 truncate font-mono text-[0.6875rem] text-muted-foreground'>
                {progress || t('Clone-Preparing')}
              </span>
            </div>
          )}
        </section>

        <section className='space-y-2'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h3 className='flex min-w-0 items-center gap-1.5 text-xs font-medium'>
              <span className='truncate'>{t('Git-Remote-Title')}</span>
              {!remoteLoading && remote.length > 0 && (
                <span className='shrink-0 text-[0.6875rem] font-normal text-muted-foreground'>
                  {t('Git-Remote-Count', { count: remote.length })}
                </span>
              )}
            </h3>

            <div className='flex shrink-0 items-center gap-1.5'>
              {accountOptions.length > 0 && (
                <Select
                  items={accountOptions}
                  value={remoteAccount}
                  onValueChange={(next) => {
                    if (next === null) return;
                    setRemoteAccount(next);
                    void loadRemote(next);
                  }}
                >
                  <SelectTrigger
                    className='h-7 w-56 min-w-0 rounded-lg border-0 bg-surface-50 px-2 text-xs shadow-none hover:bg-surface-hover-80'
                    aria-label={t('Git-Remote-Account')}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent
                    alignItemWithTrigger={false}
                    align='start'
                    className='max-w-[calc(100dvw-2rem)]'
                  >
                    {accountOptions.map((option) => (
                      <SelectItem
                        key={option.value}
                        value={option.value}
                        className='text-xs'
                      >
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Button
                variant='ghost'
                size='icon-xs'
                title={t('Git-Remote-Refresh')}
                aria-label={t('Git-Remote-Refresh')}
                disabled={!remoteAccount || remoteLoading}
                onClick={() => void loadRemote(remoteAccount)}
              >
                <RefreshCw
                  className={`size-3.5 ${
                    remoteLoading
                      ? 'animate-spin motion-reduce:animate-none'
                      : ''
                  }`}
                  strokeWidth={1.7}
                />
              </Button>
            </div>
          </div>

          {!config ? (
            <div className='h-18 animate-pulse rounded-lg bg-surface-40' />
          ) : accountOptions.length === 0 ? (
            <div className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border/70 px-3 py-3'>
              <p className='min-w-0 flex-1 text-[0.6875rem] leading-relaxed text-muted-foreground'>
                {t('Git-Remote-No-Account')}
              </p>
              <Button
                variant='secondary'
                size='xs'
                className='h-7 shrink-0 gap-1.5 px-2.5 text-[0.6875rem]'
                onClick={() => setAccountsOpen(true)}
              >
                <KeyRound className='size-3' strokeWidth={1.7} />
                {t('Git-Remote-Add-Account')}
              </Button>
            </div>
          ) : remoteLoading ? (
            <div className='grid gap-2 sm:grid-cols-2 xl:grid-cols-3'>
              {[0, 1, 2].map((index) => (
                <div
                  key={index}
                  className='h-18 animate-pulse rounded-lg bg-surface-40'
                />
              ))}
            </div>
          ) : remoteError ? (
            <div className='space-y-1 rounded-lg bg-destructive/10 px-3 py-2'>
              <p className='text-[0.6875rem] leading-relaxed break-words text-destructive'>
                {remoteError}
              </p>
              <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
                {t('Git-Account-Token-Hint')}
              </p>
            </div>
          ) : remote.length === 0 ? (
            <p className='rounded-lg bg-surface-40 px-3 py-2 text-[0.6875rem] leading-relaxed text-muted-foreground'>
              {t('Git-Remote-Empty')}
            </p>
          ) : (
            <div className='grid gap-2 sm:grid-cols-2 xl:grid-cols-3'>
              {remote.map((repo) => {
                const downloaded = isDownloaded(repo);
                const busy = pulling === repo.cloneUrl;

                return (
                  <div
                    key={repo.id}
                    className='flex min-w-0 flex-col gap-1 rounded-lg border border-border/60 bg-surface-35 px-2.5 py-2'
                  >
                    <div className='flex min-w-0 items-center gap-1.5'>
                      {repo.provider === 'github' ? (
                        <GitHubLogo className='size-3.5 shrink-0' />
                      ) : repo.provider === 'gitlab' ? (
                        <GitLabLogo className='size-3.5 shrink-0' />
                      ) : (
                        <GitBranch
                          className='size-3.5 shrink-0 text-muted-foreground'
                          strokeWidth={1.8}
                        />
                      )}
                      <span className='truncate text-xs font-medium'>
                        {repo.name}
                      </span>
                      {repo.private && (
                        <span className='flex shrink-0 items-center gap-0.5 rounded bg-surface-60 px-1 py-0.5 text-[0.5625rem] leading-none text-muted-foreground'>
                          <Lock className='size-2' strokeWidth={2.2} />
                          {t('Git-Remote-Private')}
                        </span>
                      )}
                      <Button
                        variant='ghost'
                        size='icon-xs'
                        className='ml-auto size-6 shrink-0 text-muted-foreground hover:text-foreground'
                        title={t('Git-Remote-Open')}
                        aria-label={t('Git-Remote-Open')}
                        disabled={!repo.webUrl}
                        onClick={() => void onOpenRemote(repo)}
                      >
                        <ExternalLink className='size-3' strokeWidth={1.7} />
                      </Button>
                    </div>

                    {repo.description && (
                      <p className='line-clamp-2 text-[0.6875rem] leading-relaxed text-muted-foreground'>
                        {repo.description}
                      </p>
                    )}

                    <div className='mt-auto flex min-w-0 items-center justify-between gap-2'>
                      <span className='truncate font-mono text-[0.625rem] text-muted-foreground'>
                        {[repo.language, repo.updatedAt?.slice(0, 10)]
                          .filter(Boolean)
                          .join(' · ') || repo.fullName}
                      </span>
                      <Button
                        variant={downloaded ? 'ghost' : 'secondary'}
                        size='xs'
                        className='h-6 shrink-0 gap-1 px-2 text-[0.6875rem]'
                        disabled={downloaded || !!pulling || !gitReady}
                        onClick={() => void onPullRemote(repo)}
                      >
                        {busy ? (
                          <LoaderCircle className='size-3 animate-spin motion-reduce:animate-none' />
                        ) : downloaded ? (
                          <CircleCheckBig className='size-3' />
                        ) : (
                          <Download className='size-3' />
                        )}
                        {busy
                          ? t('Git-Remote-Pulling')
                          : downloaded
                            ? t('Git-Remote-Pulled')
                            : t('Git-Remote-Pull')}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className='space-y-2'>
          <div className='flex items-center justify-between gap-3'>
            <h3 className='text-xs font-medium'>{t('Workspace-Projects')}</h3>
            {workspace.length > 0 && (
              <span className='text-[0.6875rem] text-muted-foreground'>
                {t('Workspace-Count', { count: workspace.length })}
              </span>
            )}
          </div>

          {workspace.length === 0 ? (
            <div className='grid place-items-center rounded-xl border border-dashed border-border/70 py-8'>
              <div className='flex max-w-64 flex-col items-center gap-1.5 text-center'>
                <span className='grid size-9 place-items-center rounded-xl bg-surface-40 text-muted-foreground'>
                  <FolderGit2
                    className='size-4'
                    strokeWidth={1.6}
                    aria-hidden='true'
                  />
                </span>
                <p className='text-xs font-medium'>{t('Workspace-Empty')}</p>
                <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
                  {t('Workspace-Empty-Desc')}
                </p>
              </div>
            </div>
          ) : (
            <div className='grid gap-2 sm:grid-cols-2 xl:grid-cols-3'>
              {workspace.map((entry) => (
                <div
                  key={entry.path}
                  className='flex min-w-0 items-center gap-2 rounded-lg border border-border/60 bg-surface-35 px-2.5 py-2'
                >
                  <FolderGit2
                    className='size-4 shrink-0 text-muted-foreground'
                    strokeWidth={1.6}
                    aria-hidden='true'
                  />
                  <div className='min-w-0 flex-1'>
                    <p className='flex min-w-0 items-center gap-1.5 text-xs font-medium'>
                      <span className='truncate'>
                        {entry.alias || entry.name}
                      </span>
                      {entry.kind !== 'unknown' && (
                        <span className='shrink-0 rounded bg-primary/10 px-1 py-0.5 text-[0.5625rem] leading-none text-primary'>
                          {t(
                            entry.kind === 'frontend'
                              ? 'Workspace-Kind-Frontend'
                              : 'Workspace-Kind-Java',
                          )}
                        </span>
                      )}
                    </p>
                    <p className='truncate font-mono text-[0.625rem] text-muted-foreground'>
                      {entry.path}
                    </p>
                  </div>
                  <Button
                    variant='ghost'
                    size='icon-xs'
                    title={t('Open-Directory')}
                    aria-label={t('Open-Directory')}
                    onClick={() => {
                      void openDir(entry.path).catch(() =>
                        toast.error(t('Invalid-project-path')),
                      );
                    }}
                  >
                    <FolderOpen className='size-3.5' strokeWidth={1.7} />
                  </Button>
                  <Button
                    variant='ghost'
                    size='icon-xs'
                    title={t('Workspace-Remove')}
                    aria-label={t('Workspace-Remove')}
                    className='text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                    onClick={() => setPendingRemove(entry)}
                  >
                    <Trash className='size-3.5' strokeWidth={1.7} />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <Drawer
        direction='right'
        handleOnly
        repositionInputs={false}
        open={accountsOpen}
        onOpenChange={(open) => {
          setAccountsOpen(open);
          if (!open) resetDraft();
        }}
      >
        <DrawerContent className='gap-0'>
          <DrawerHandle aria-label={t('Drawer-Drag')} />
          <DrawerHeader className='shrink-0 gap-3 rounded-t-2xl bg-surface-40 bg-linear-to-br from-primary/8 to-transparent p-5 sm:p-6'>
            <div className='flex items-center justify-between gap-3'>
              <span className='grid size-10 place-items-center rounded-xl bg-background text-primary shadow-xs'>
                <KeyRound className='size-5' />
              </span>
              <DrawerClose asChild>
                <Button variant='ghost' size='icon-sm' aria-label={t('Close')}>
                  <X className='size-4' strokeWidth={1.7} />
                </Button>
              </DrawerClose>
            </div>
            <div className='space-y-1.5'>
              <DrawerTitle className='text-xl font-semibold tracking-tight'>
                {t('Git-Accounts')}
              </DrawerTitle>
              <DrawerDescription className='max-w-sm text-xs leading-relaxed'>
                {t('Git-Accounts-Desc')}
              </DrawerDescription>
            </div>
          </DrawerHeader>

          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 sm:p-6'>
            <section className='space-y-2'>
              <h3 className='text-xs font-medium'>{t('Git-Account-List')}</h3>

              {config && config.accounts.length > 0 ? (
                <ul className='space-y-1.5'>
                  {config.accounts.map((account) => {
                    const active = draft.id === account.id;
                    const isDefault = account.id === config.defaultId;
                    return (
                      <li
                        key={account.id}
                        className={`flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 ${
                          active
                            ? 'border-primary/40 bg-primary/8'
                            : 'border-border/60 bg-surface-35'
                        }`}
                      >
                        <KeyRound
                          className='size-3.5 shrink-0 text-muted-foreground'
                          strokeWidth={1.7}
                          aria-hidden='true'
                        />
                        <div className='min-w-0 flex-1'>
                          <p className='flex min-w-0 items-center gap-1.5 text-xs font-medium'>
                            <span className='truncate'>{account.host}</span>
                            {isDefault && (
                              <span className='shrink-0 rounded bg-primary/10 px-1 py-0.5 text-[0.5625rem] leading-none text-primary'>
                                {t('Git-Account-Default')}
                              </span>
                            )}
                          </p>
                          <p className='truncate text-[0.625rem] text-muted-foreground'>
                            {account.username}
                            {account.label ? ` · ${account.label}` : ''}
                          </p>
                        </div>
                        <Button
                          variant='ghost'
                          size='icon-xs'
                          title={t(
                            isDefault
                              ? 'Git-Account-Default'
                              : 'Git-Account-Set-Default',
                          )}
                          aria-label={t('Git-Account-Set-Default')}
                          aria-pressed={isDefault}
                          disabled={isDefault}
                          className={
                            isDefault
                              ? 'text-primary'
                              : 'text-muted-foreground hover:text-primary'
                          }
                          onClick={() => void onSetDefault(account.id)}
                        >
                          <Star
                            className={`size-3 ${isDefault ? 'fill-primary' : ''}`}
                            strokeWidth={1.7}
                          />
                        </Button>
                        <Button
                          variant='ghost'
                          size='icon-xs'
                          title={t('Edit')}
                          aria-label={t('Edit')}
                          onClick={() => {
                            setDraft({
                              ...account,
                              label: account.label ?? '',
                              provider: account.provider ?? null,
                            });
                            setPassword('');
                          }}
                        >
                          <Pencil className='size-3' strokeWidth={1.7} />
                        </Button>
                        <Button
                          variant='ghost'
                          size='icon-xs'
                          title={t('Remove')}
                          aria-label={t('Remove')}
                          className='text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                          onClick={() => setPendingDelete(account)}
                        >
                          <Trash className='size-3' strokeWidth={1.7} />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className='rounded-lg bg-surface-40 px-3 py-2 text-[0.6875rem] leading-relaxed text-muted-foreground'>
                  {t('Git-Account-Empty')}
                </p>
              )}

              {config && config.accounts.length > 0 && (
                <p className='px-1 text-[0.6875rem] leading-relaxed text-muted-foreground'>
                  {t('Git-Account-Default-Hint')}
                </p>
              )}
            </section>

            <section className='space-y-2.5 rounded-xl border border-border/60 bg-surface-35 p-3'>
              <h3 className='text-xs font-medium'>
                {draft.id ? t('Git-Account-Edit') : t('Git-Account-Add')}
              </h3>

              <label className='block space-y-1'>
                <span className='text-[0.6875rem] text-muted-foreground'>
                  {t('Git-Account-Provider')}
                </span>
                <Select
                  items={providerOptions}
                  value={draft.provider ?? 'auto'}
                  onValueChange={(next) => {
                    if (next === null) return;
                    setDraft((prev) => ({ ...prev, provider: next }));
                  }}
                >
                  <SelectTrigger
                    className='h-8 w-full text-xs'
                    aria-label={t('Git-Account-Provider')}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false} align='start'>
                    {providerOptions.map((option) => (
                      <SelectItem
                        key={option.value}
                        value={option.value}
                        className='text-xs'
                      >
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>

              <label className='block space-y-1'>
                <span className='text-[0.6875rem] text-muted-foreground'>
                  {t('Git-Account-Host')}
                </span>
                <Input
                  value={draft.host}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, host: event.target.value }))
                  }
                  placeholder='github.com'
                  spellCheck={false}
                  className='h-8 font-mono text-xs'
                />
              </label>

              <div className='grid gap-2 sm:grid-cols-2'>
                <label className='block space-y-1'>
                  <span className='text-[0.6875rem] text-muted-foreground'>
                    {t('Git-Account-Username')}
                  </span>
                  <Input
                    value={draft.username}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        username: event.target.value,
                      }))
                    }
                    autoComplete='off'
                    spellCheck={false}
                    className='h-8 text-xs'
                  />
                </label>

                <label className='block space-y-1'>
                  <span className='text-[0.6875rem] text-muted-foreground'>
                    {t('Git-Account-Password')}
                  </span>
                  <Input
                    type='password'
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={draft.id ? t('Git-Account-Password-Kept') : ''}
                    autoComplete='new-password'
                    className='h-8 text-xs'
                  />
                </label>
              </div>

              <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
                {t('Git-Account-Token-Hint')}
              </p>

              <label className='block space-y-1'>
                <span className='text-[0.6875rem] text-muted-foreground'>
                  {t('Git-Account-Label')}
                </span>
                <Input
                  value={draft.label ?? ''}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, label: event.target.value }))
                  }
                  className='h-8 text-xs'
                />
              </label>
            </section>
          </div>

          <DrawerFooter className='shrink-0 flex-row items-center justify-end gap-2 rounded-b-2xl bg-surface-40 px-5 py-4 sm:px-6'>
            {draft.id && (
              <Button
                variant='ghost'
                className='mr-auto'
                onClick={() => {
                  const account = config?.accounts.find(
                    (item) => item.id === draft.id,
                  );
                  if (account) setPendingDelete(account);
                }}
              >
                {t('Remove')}
              </Button>
            )}
            <DrawerClose asChild>
              <Button variant='ghost'>{t('Cancel')}</Button>
            </DrawerClose>
            <Button
              disabled={saving || !draft.host.trim() || !draft.username.trim()}
              onClick={onSaveAccount}
              className='min-w-24'
            >
              {saving ? (
                <LoaderCircle className='size-3.5 animate-spin motion-reduce:animate-none' />
              ) : (
                <CircleCheckBig className='size-3.5' />
              )}
              {t('Save')}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      <AlertDialog
        open={!!pendingRemove}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
      >
        <AlertDialogContent
          size='sm'
          onBackdropClick={() => setPendingRemove(null)}
        >
          <AlertDialogTitle>{t('Workspace-Remove-Title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('Workspace-Remove-Desc', {
              name: pendingRemove?.alias || pendingRemove?.name || '',
            })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <Button
              variant='destructive'
              onClick={() => {
                if (pendingRemove) void onRemoveWorkspace(pendingRemove);
              }}
            >
              <Trash />
              {t('Workspace-Remove')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={noAccountOpen} onOpenChange={setNoAccountOpen}>
        <AlertDialogContent
          size='sm'
          onBackdropClick={() => setNoAccountOpen(false)}
        >
          <AlertDialogTitle>{t('Git-No-Account-Title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('Git-No-Account-Desc', { host: repositoryHost ?? '' })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <Button
              onClick={() => {
                setNoAccountOpen(false);
                setAccountsOpen(true);
              }}
            >
              <KeyRound />
              {t('Git-No-Account-Action')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent
          size='sm'
          onBackdropClick={() => setPendingDelete(null)}
        >
          <AlertDialogTitle>{t('Git-Account-Delete-Title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('Git-Account-Delete-Desc', { host: pendingDelete?.host ?? '' })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <Button
              variant='destructive'
              onClick={() => {
                if (pendingDelete) void onDeleteAccount(pendingDelete);
              }}
            >
              <Trash />
              {t('Remove')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

Component.displayName = 'CloudProject';
