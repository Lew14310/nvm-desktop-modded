import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Badge,
  Button,
  Input,
  Progress,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui';
import {
  CircleCheckBig,
  HardDrive,
  LoaderCircle,
  MousePointerClick,
  Package,
  RefreshCw,
  Trash,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { toast } from 'sonner';

import { useAppContext } from '@/app-context';
import { getCurrent } from '@/services/api';
import {
  installedList,
  installedListWithTray,
  pnpmInstall,
  pnpmVersions,
  uninstallNode,
  vCurrent,
  versionList,
  vSetCurrent,
} from '@/services/cmds';
import { open } from '@tauri-apps/plugin-shell';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';

import { NodeTabs } from '@/pages/versions/node-tabs';

type VersionsResult = [string, Nvmd.Versions, Array<string>];

const dotted = (version: string) =>
  version
    .replace(/^v/, '')
    .split('.')
    .map((part) => Number(part) || 0);

/** Newest first; stable releases only carry numeric segments. */
const byVersionDesc = (a: Nvmd.Version, b: Nvmd.Version) => {
  const left = dotted(a.version);
  const right = dotted(b.version);
  for (let i = 0; i < 3; i += 1) {
    const diff = (right[i] ?? 0) - (left[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
};

export async function loader() {
  try {
    const versions = await Promise.all([
      vCurrent(),
      versionList(),
      installedList(),
    ]);

    return versions;
  } catch {
    return ['', [], []];
  }
}

export const Component: React.FC = () => {
  const [currentVersion, allVersions, allInstalledVersions] =
    useLoaderData<VersionsResult>();

  const [current, setCurrent] = useState<string>(() => currentVersion);
  const [versions, setVersions] = useState<Nvmd.Versions>(() =>
    allVersions.filter(({ version }) =>
      allInstalledVersions.includes(version.slice(1)),
    ),
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [pendingUninstall, setPendingUninstall] = useState<string | null>(null);
  const [pnpmMap, setPnpmMap] = useState<Record<string, string>>({});
  const [pendingPnpm, setPendingPnpm] = useState<string | null>(null);
  const [pnpmSpec, setPnpmSpec] = useState('latest');
  const [pnpmProgress, setPnpmProgress] = useState<Nvmd.PnpmProgress>();
  const [pnpmBusy, setPnpmBusy] = useState(false);
  const pendingPnpmRef = useRef<string | null>(null);

  const { settings } = useAppContext();
  const { directory } = settings;
  const { t } = useTranslation();

  const installed = useMemo(
    () => [...versions].sort(byVersionDesc),
    [versions],
  );

  useEffect(() => {
    const unlisted = getCurrent().listen<string>(
      'nvm-desktop://refresh-version-info',
      async ({ payload }) => {
        if (payload) {
          setCurrent(payload);
          toast.success(
            t('Restart-Terminal', {
              version: `v${payload}`,
            }),
          );
        } else {
          const iVersions = await installedList();
          setVersions(
            allVersions.filter(({ version }) =>
              iVersions.includes(version.slice(1)),
            ),
          );
        }
      },
    );

    return () => {
      unlisted.then((fn) => fn());
    };
  }, [t, allVersions]);

  useEffect(() => {
    const fetcher = async () => {
      const iVersions = await installedList();
      setVersions(
        allVersions.filter(({ version }) =>
          iVersions.includes(version.slice(1)),
        ),
      );
    };
    fetcher();
    pnpmVersions()
      .then(setPnpmMap)
      .catch(() => {});
  }, [directory, allVersions]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrent()
      .listen<Nvmd.PnpmProgress>(
        'nvm-desktop://pnpm-install-progress',
        ({ payload }) => {
          if (payload.version === pendingPnpmRef.current)
            setPnpmProgress(payload);
        },
      )
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      unlisten?.();
    };
  }, []);

  const onPageReload = async () => {
    setLoading(true);
    try {
      const [currentVersion, versions, installeds, pnpm] = await Promise.all([
        vCurrent(true),
        versionList(),
        installedList(true),
        pnpmVersions(),
      ]);
      setPnpmMap(pnpm);
      setCurrent(currentVersion);
      setVersions(
        versions.filter(({ version }) => installeds.includes(version.slice(1))),
      );
      toast.success(t('Refresh-successful'));
    } catch (err) {
      toast.error(err);
    } finally {
      setLoading(false);
    }
  };

  const onApply = async (version: string) => {
    try {
      await vSetCurrent(version.slice(1));
      setCurrent(version.slice(1));
      toast.success(t('Restart-Terminal', { version }));
    } catch (err) {
      toast.error(err);
    }
  };

  const onUninstall = async (version: string) => {
    try {
      await uninstallNode(version.slice(1));
      const [currentVersion, installeds] = await Promise.all([
        vCurrent(),
        installedListWithTray(true),
      ]);
      setCurrent(currentVersion);
      setVersions(
        allVersions.filter(({ version }) =>
          installeds.includes(version.slice(1)),
        ),
      );
      toast.success(t('Tip-Uninstall', { version }));
    } catch (err) {
      toast.error(err);
    }
  };

  const onPnpmInstall = async () => {
    const version = pendingPnpm;
    if (!version || pnpmBusy || !pnpmSpec.trim()) return;
    setPnpmBusy(true);
    setPnpmProgress({
      version,
      stage: 'start',
      percent: 5,
      message: t('Pnpm-Preparing'),
    });
    try {
      const installed = await pnpmInstall(version, pnpmSpec.trim());
      setPnpmMap((current) => ({ ...current, [version]: installed }));
      toast.success(t('Pnpm-Success', { version: installed }));
      setPendingPnpm(null);
      pendingPnpmRef.current = null;
    } catch (err) {
      toast.error(String(err));
    } finally {
      setPnpmBusy(false);
      setPnpmProgress(undefined);
    }
  };

  const versionCard = (item: Nvmd.Version) => {
    const { version, lts } = item;
    const isCurrent = !!current && version === `v${current}`;

    return (
      <article
        key={version}
        className={
          isCurrent
            ? 'group flex min-w-0 flex-col gap-3 rounded-2xl bg-primary/8 p-3.5 ring-1 ring-primary/15 ring-inset transition-colors hover:bg-primary/12'
            : 'group flex min-w-0 flex-col gap-3 rounded-2xl bg-surface-40 p-3.5 transition-colors hover:bg-surface-60'
        }
      >
        <div className='flex items-start justify-between gap-2'>
          <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
            <Tooltip disableHoverablePopup={true}>
              <TooltipTrigger
                render={
                  <button
                    type='button'
                    className='cursor-pointer rounded-md font-mono text-sm font-semibold tracking-tight underline-offset-4 transition-colors outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring'
                    onClick={() =>
                      open(
                        `https://github.com/nodejs/node/releases/tag/${version}`,
                      )
                    }
                  >
                    {version}
                  </button>
                }
              />
              <TooltipContent
                className='bg-primary text-primary-foreground'
                arrowClassName='bg-primary fill-primary'
              >
                {`${version} · ${t('Whats-new')}`}
              </TooltipContent>
            </Tooltip>
            {lts ? (
              <Badge
                variant='secondary'
                title={`LTS · ${lts}`}
                className='h-5 gap-1 rounded-md border-0 bg-primary/8 px-1.5 text-[0.625rem] font-medium text-foreground'
              >
                <span className='size-1 rounded-full bg-primary' />
                {lts}
              </Badge>
            ) : version === allVersions[0]?.version ? (
              <Badge
                variant='secondary'
                className='h-5 rounded-md border-0 bg-muted px-1.5 text-[0.625rem] font-medium text-muted-foreground'
              >
                {t('latest')}
              </Badge>
            ) : null}
          </div>
          {!isCurrent && (
            <span className='shrink-0 text-[0.625rem] font-medium text-muted-foreground'>
              {t('Installed')}
            </span>
          )}
        </div>

        <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] text-muted-foreground'>
          <span className='font-mono'>npm {item.npm}</span>
          <span className='font-mono'>V8 {item.v8}</span>
          <span className='tabular-nums'>
            {dayjs(item.date).format('YYYY-MM-DD')}
          </span>
        </div>

        <div className='mt-auto flex items-center justify-between gap-1.5 border-t border-border/50 pt-2.5'>
          <Button
            size='xs'
            variant='ghost'
            className='h-6 gap-1 rounded-md px-2 text-[0.6875rem] font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
            aria-label={`${t('Uninstall')} ${version}`}
            onClick={() => setPendingUninstall(version)}
          >
            <Trash className='size-3' />
            {t('Uninstall')}
          </Button>
          <Button
            size='xs'
            variant='ghost'
            className='h-6 gap-1 rounded-md px-2 text-[0.6875rem] font-medium text-muted-foreground hover:bg-primary/10 hover:text-primary'
            title={`${t('Pnpm-Install')} ${version}`}
            aria-label={`${t('Pnpm-Install')} ${version}`}
            onClick={() => {
              pendingPnpmRef.current = version;
              setPendingPnpm(version);
              setPnpmSpec('latest');
              setPnpmProgress(undefined);
            }}
          >
            <Package className='size-3' />
            {pnpmMap[version] ? `pnpm ${pnpmMap[version]}` : 'pnpm'}
          </Button>
          {isCurrent ? (
            <span className='inline-flex h-6 items-center gap-1 rounded-md bg-primary/12 px-2 text-[0.6875rem] font-medium text-primary'>
              <CircleCheckBig className='size-3' />
              {t('Current')}
            </span>
          ) : (
            <Button
              size='xs'
              variant='ghost'
              className='h-6 gap-1 rounded-md bg-background/70 px-2 text-[0.6875rem] font-medium text-foreground hover:bg-background'
              aria-label={`${t('Apply')} ${version}`}
              onClick={() => onApply(version)}
            >
              <MousePointerClick className='size-3' />
              {t('Apply')}
            </Button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className='flex h-full min-h-0 min-w-0 flex-col gap-2.5'>
      <section
        id='installed-catalog'
        className='flex min-h-0 flex-1 flex-col overflow-hidden'
      >
        <header className='flex shrink-0 items-center justify-between gap-3 border-b border-border/60 pb-2.5'>
          <h2 className='text-sm font-semibold'>{t('Installed-Catalog')}</h2>
          <div className='flex items-center gap-2'>
            <span className='text-xs text-muted-foreground tabular-nums'>
              {t('Installed-Count', { count: installed.length })}
            </span>
            <Button
              variant='ghost'
              size='icon-xs'
              title={t('Page-Reload')}
              aria-label={t('Page-Reload')}
              aria-busy={loading}
              disabled={loading}
              onClick={onPageReload}
            >
              {loading ? (
                <LoaderCircle className='size-3.5 animate-spin motion-reduce:animate-none' />
              ) : (
                <RefreshCw className='size-3.5' />
              )}
            </Button>
          </div>
        </header>

        <NodeTabs />

        <div className='scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain pt-3 pb-10'>
          {installed.length ? (
            <div className='grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3'>
              {installed.map(versionCard)}
            </div>
          ) : (
            <div className='flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground'>
              <HardDrive className='size-6 opacity-40' />
              <p className='text-xs'>{t('Installed-Count', { count: 0 })}</p>
            </div>
          )}
        </div>
      </section>

      <AlertDialog
        open={!!pendingUninstall}
        onOpenChange={(open) => {
          if (!open) setPendingUninstall(null);
        }}
      >
        <AlertDialogContent size='sm'>
          <AlertDialogTitle>
            {t('Uninstall-Confirm-Title', { version: pendingUninstall })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('Uninstall-Confirm-Description')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <Button
              variant='destructive'
              onClick={() => {
                const version = pendingUninstall;
                setPendingUninstall(null);
                if (version) onUninstall(version);
              }}
            >
              <Trash />
              {t('Uninstall')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!pendingPnpm}
        onOpenChange={(open) => {
          if (open || pnpmBusy) return;
          setPendingPnpm(null);
          pendingPnpmRef.current = null;
          setPnpmProgress(undefined);
        }}
      >
        <AlertDialogContent size='sm'>
          <AlertDialogTitle>
            {t('Pnpm-Install')} · v{pendingPnpm}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('Pnpm-Install-Tip')}
          </AlertDialogDescription>
          <div className='space-y-3 py-1'>
            <label htmlFor='pnpm-version' className='block text-xs font-medium'>
              {t('Pnpm-Version')}
            </label>
            <Input
              id='pnpm-version'
              value={pnpmSpec}
              onChange={(event) => setPnpmSpec(event.target.value)}
              placeholder='latest'
              disabled={pnpmBusy}
              className='h-9 font-mono text-sm'
            />
            {(pnpmBusy || pnpmProgress) && (
              <div className='space-y-2'>
                <Progress
                  value={pnpmProgress?.percent ?? 0}
                  aria-label={t('Pnpm-Install')}
                  className='h-2 bg-primary/10'
                />
                <p
                  role='status'
                  className='truncate text-xs text-muted-foreground'
                >
                  {pnpmProgress?.message || t('Pnpm-Preparing')}
                </p>
              </div>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pnpmBusy}>
              {t('Cancel')}
            </AlertDialogCancel>
            <Button
              disabled={pnpmBusy || !pnpmSpec.trim()}
              onClick={() => void onPnpmInstall()}
            >
              {pnpmBusy ? (
                <LoaderCircle className='animate-spin' />
              ) : (
                <Package />
              )}
              {pnpmBusy ? t('Pnpm-Installing') : t('Pnpm-Start')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

Component.displayName = 'Installed';
