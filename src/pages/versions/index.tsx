import { useInstallTasks } from '@/components/install-tasks';
import { isInstallActive } from '@/lib/install-tasks';
import {
  Badge,
  Button,
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerHeader,
  DrawerTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui';
import { checkSupportive } from '@/lib/utils';
import {
  ArrowUpRight,
  CircleCheckBig,
  CloudDownload,
  CloudSync,
  Ellipsis,
  HardDrive,
  Layers,
  LoaderCircle,
  MousePointerClick,
  Terminal,
  Trash,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { toast } from 'sonner';
import { Modal, type ModalRef } from './modal';
import { NodeTabs } from './node-tabs';

import { useAppContext } from '@/app-context';
import { getCurrent } from '@/services/api';
import {
  installedList,
  installedListWithTray,
  uninstallNode,
  vCurrent,
  versionList,
  vSetCurrent,
} from '@/services/cmds';
import { open } from '@tauri-apps/plugin-shell';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';

type VersionsResult = [string, Nvmd.Versions, Array<string>];

type MajorGroup = {
  major: string;
  items: Nvmd.Version[];
  latest: Nvmd.Version;
  installed: number;
  lts: string | false;
};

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
  const versions = await Promise.all([
    vCurrent(),
    versionList(),
    installedList(),
  ]).catch(() => {
    return ['', [], []];
  });

  return versions;
}

export const Versions: React.FC = () => {
  const versionsData = useLoaderData<VersionsResult>();
  const [currentVersion, allVersions, allInstalledVersions] = versionsData;

  const [current, setCurrent] = useState<string>(() => currentVersion);
  const [versions, setVersions] = useState<Nvmd.Versions>(() => allVersions);
  const [installedVersions, setInstalledVersions] = useState<string[]>(
    () => allInstalledVersions,
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeMajor, setActiveMajor] = useState<string | null>(null);

  const { settings } = useAppContext();
  const { directory } = settings;
  const { t } = useTranslation();

  const { tasks, show: showTasks } = useInstallTasks();
  const queued = (version: string) =>
    tasks.some(
      (task) =>
        task.version === version.slice(1) &&
        task.directory === directory &&
        isInstallActive(task),
    );
  const modal = useRef<ModalRef>(null);

  const groups = useMemo<MajorGroup[]>(() => {
    const buckets = new Map<string, Nvmd.Version[]>();
    for (const item of versions) {
      const major = item.version.replace(/^v/, '').split('.')[0] ?? '0';
      const bucket = buckets.get(major);
      if (bucket) bucket.push(item);
      else buckets.set(major, [item]);
    }

    return [...buckets.entries()]
      .map(([major, items]) => {
        const sorted = [...items].sort(byVersionDesc);
        return {
          major,
          items: sorted,
          latest: sorted[0]!,
          installed: sorted.filter((item) =>
            installedVersions.includes(item.version.slice(1)),
          ).length,
          lts: sorted.find((item) => item.lts)?.lts ?? false,
        };
      })
      .sort((a, b) => Number(b.major) - Number(a.major));
  }, [versions, installedVersions]);

  const activeGroup = groups.find((group) => group.major === activeMajor);
  const latestRelease = groups[0]?.latest.version;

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
          const installed = await installedList();
          setInstalledVersions(installed);
        }
      },
    );

    return () => {
      unlisted.then((fn) => fn());
    };
  }, [t]);

  useEffect(() => {
    const fetcher = async () => {
      const iVersions = await installedList();
      setInstalledVersions(iVersions);
    };
    fetcher();
  }, [directory]);

  const onDataUpdate = async () => {
    setLoading(true);
    try {
      const [currentVersion, versions, installeds] = await Promise.all([
        vCurrent(true),
        versionList(true),
        installedList(true),
      ]);
      setCurrent(currentVersion);
      setVersions(versions);
      setInstalledVersions(installeds);
      toast.success(t('Refresh-successful'));
    } catch (err) {
      toast.error(err);
    } finally {
      setLoading(false);
    }
  };

  const onInstalledRefresh = async () => {
    const [current, versions] = await Promise.all([
      vCurrent(true),
      installedListWithTray(true),
    ]);

    setCurrent(current);
    setInstalledVersions(versions);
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
      setInstalledVersions(installeds);
      toast.success(t('Tip-Uninstall', { version }));
    } catch (err) {
      toast.error(err);
    }
  };

  const minorCard = (item: Nvmd.Version) => {
    const { version, lts, npm, v8, date, files } = item;
    const installed = installedVersions.includes(version.slice(1));
    const isCurrent = !!current && version === `v${current}`;
    const supported = checkSupportive(files);

    return (
      <article
        key={version}
        className='rounded-xl bg-surface-40 p-3.5 transition-colors hover:bg-surface-60'
      >
        <div className='flex items-start justify-between gap-3'>
          <div className='min-w-0 space-y-1.5'>
            <div className='flex flex-wrap items-center gap-1.5'>
              <button
                type='button'
                className='rounded-md font-mono text-sm font-semibold tracking-tight underline-offset-4 transition-colors outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring'
                title={t('Whats-new')}
                onClick={() =>
                  open(`https://github.com/nodejs/node/releases/tag/${version}`)
                }
              >
                {version}
              </button>
              {lts ? (
                <Badge
                  variant='secondary'
                  title={`LTS · ${lts}`}
                  className='h-5 gap-1 rounded-md border-0 bg-primary/8 px-1.5 text-[0.625rem] font-medium text-foreground'
                >
                  <span className='size-1 rounded-full bg-primary' />
                  {lts}
                </Badge>
              ) : version === latestRelease ? (
                <Badge
                  variant='secondary'
                  className='h-5 rounded-md border-0 bg-muted px-1.5 text-[0.625rem] font-medium text-muted-foreground'
                >
                  {t('latest')}
                </Badge>
              ) : null}
              {isCurrent && (
                <Badge
                  variant='secondary'
                  className='h-5 gap-1 rounded-md border-0 bg-primary/12 px-1.5 text-[0.625rem] font-medium text-foreground'
                >
                  <CircleCheckBig className='size-3' />
                  {t('Current')}
                </Badge>
              )}
              {!installed && !supported && (
                <Badge
                  variant='destructive'
                  className='h-5 rounded-md px-1.5 text-[0.625rem] font-medium'
                >
                  {t('Not-Supported')}
                </Badge>
              )}
            </div>
            <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] text-muted-foreground'>
              <span className='font-mono'>npm {npm}</span>
              <span className='font-mono'>V8 {v8}</span>
              <span className='tabular-nums'>
                {dayjs(date).format('YYYY-MM-DD')}
              </span>
            </div>
          </div>
          <div className='flex shrink-0 items-center'>
            {queued(version) ? (
              <Button
                size='xs'
                variant='ghost'
                className='text-muted-foreground'
                onClick={showTasks}
              >
                <LoaderCircle className='size-3 animate-spin motion-reduce:animate-none' />
                {t('Batch-View-Task')}
              </Button>
            ) : installed ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      size='icon-xs'
                      variant='ghost'
                      aria-label={`${t('More')} ${version}`}
                      className='text-muted-foreground hover:bg-muted hover:text-foreground data-popup-open:bg-surface-hover-100 data-popup-open:text-foreground'
                    >
                      <Ellipsis className='size-3.5' />
                    </Button>
                  }
                />
                <DropdownMenuContent
                  align='end'
                  className='w-52 rounded-xl p-1.5'
                >
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className='flex items-center justify-between gap-2 px-2 py-2.5'>
                      <span className='font-mono text-xs font-semibold'>
                        {version}
                      </span>
                      <span className='text-[0.625rem] font-normal text-muted-foreground'>
                        {t(isCurrent ? 'Current' : 'Installed')}
                      </span>
                    </DropdownMenuLabel>

                    <DropdownMenuItem
                      disabled={isCurrent}
                      className='gap-2.5 rounded-lg px-2 py-2.5'
                      onClick={() => onApply(version)}
                    >
                      <MousePointerClick />
                      {t('Apply')}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className='mx-1 my-1 bg-muted' />
                    <DropdownMenuItem
                      className='gap-2.5 rounded-lg px-2 py-2.5'
                      variant='destructive'
                      onClick={() => onUninstall(version)}
                    >
                      <Trash />
                      {t('Uninstall')}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button
                size='xs'
                variant='secondary'
                className='gap-1 bg-primary/10 text-foreground hover:bg-primary/18'
                aria-label={`${t('Install')} ${version}`}
                onClick={() => modal.current?.show(item)}
              >
                <CloudDownload className='size-3' />
                {t('Install')}
              </Button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <>
      <div className='flex h-full min-h-0 min-w-0 flex-col gap-2.5'>
        <section
          id='version-catalog'
          className='flex min-h-0 flex-1 flex-col overflow-hidden'
        >
          <header className='flex shrink-0 items-center justify-between gap-3 border-b border-border/60 pb-2.5'>
            <h2 className='flex min-w-0 items-center gap-1.5 text-sm font-semibold'>
              <Terminal
                className='size-3.5 shrink-0 text-muted-foreground'
                strokeWidth={1.7}
                aria-hidden='true'
              />
              <span className='shrink-0'>{t('Release-Catalog')}</span>
              <span className='shrink-0 text-[0.6875rem] font-normal text-muted-foreground tabular-nums'>
                {t('Available-Releases', { count: versions.length })}
              </span>
            </h2>
            <Button
              variant='ghost'
              size='sm'
              className='h-8 shrink-0 gap-1.5 rounded-lg bg-card/80 px-2.5 text-xs font-medium text-muted-foreground hover:bg-card hover:text-foreground'
              aria-busy={loading}
              disabled={loading}
              onClick={onDataUpdate}
            >
              {loading ? (
                <LoaderCircle className='size-3.5 animate-spin motion-reduce:animate-none' />
              ) : (
                <CloudSync className='size-3.5' />
              )}
              {t('Data-Update')}
            </Button>
          </header>

          <NodeTabs />

          <div className='scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain pt-3 pb-10'>
            {groups.length ? (
              <div className='grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4'>
                {groups.map((group) => {
                  const installedLabel = t('Installed-Count', {
                    count: group.installed,
                  });
                  return (
                    <button
                      key={group.major}
                      type='button'
                      onClick={() => {
                        setActiveMajor(group.major);
                        setDrawerOpen(true);
                      }}
                      aria-label={`v${group.major} · ${t('Available-Releases', {
                        count: group.items.length,
                      })}`}
                      className='group flex min-w-0 flex-col gap-3 rounded-2xl bg-surface-40 p-3.5 text-left transition-colors outline-none hover:bg-surface-60 focus-visible:ring-2 focus-visible:ring-ring'
                    >
                      <div className='flex items-start justify-between gap-2'>
                        <span className='font-mono text-lg leading-none font-semibold tracking-tight'>
                          v{group.major}
                        </span>
                        <span className='flex min-w-0 items-center gap-1.5'>
                          {group.lts && (
                            <Badge
                              variant='secondary'
                              title={`LTS · ${group.lts}`}
                              className='h-5 max-w-24 gap-1 truncate rounded-md border-0 bg-primary/8 px-1.5 text-[0.625rem] font-medium text-foreground'
                            >
                              <span className='size-1 shrink-0 rounded-full bg-primary' />
                              <span className='truncate'>{group.lts}</span>
                            </Badge>
                          )}
                          <ArrowUpRight className='size-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground' />
                        </span>
                      </div>

                      <div className='mt-auto space-y-1.5'>
                        <span className='block truncate font-mono text-[0.6875rem] text-muted-foreground'>
                          {group.latest.version}
                        </span>
                        <div className='flex items-center justify-between gap-2 text-[0.6875rem] text-muted-foreground'>
                          <span
                            className='inline-flex items-center gap-1 tabular-nums'
                            title={installedLabel}
                          >
                            <HardDrive className='size-3' />
                            {group.installed}
                          </span>
                          <span
                            className='inline-flex items-center gap-1 tabular-nums'
                            title={t('Available-Releases', {
                              count: group.items.length,
                            })}
                          >
                            <Layers className='size-3' />
                            {group.items.length}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className='py-10 text-center text-xs text-muted-foreground'>
                {t('Available-Releases', { count: 0 })}
              </p>
            )}

            <p className='pt-4 text-center text-[0.625rem] text-muted-foreground/70'>
              {t('Node-Source-Note')}{' '}
              <button
                type='button'
                className='font-mono underline-offset-2 hover:text-foreground hover:underline'
                onClick={() => void open('https://nodejs.org/dist/index.json')}
              >
                nodejs.org/dist/index.json
              </button>
            </p>
          </div>
        </section>
      </div>

      <Drawer
        direction='right'
        handleOnly
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      >
        <DrawerContent className='gap-0'>
          <DrawerHandle aria-label={t('Drawer-Drag')} />
          <DrawerHeader className='shrink-0 gap-3 rounded-t-2xl bg-surface-40 bg-linear-to-br from-primary/8 to-transparent p-5 sm:p-6'>
            <span className='grid size-10 place-items-center rounded-xl bg-background text-primary shadow-xs'>
              <Layers className='size-5' />
            </span>
            <div className='space-y-1.5'>
              <DrawerTitle className='font-mono text-xl font-semibold tracking-tight'>
                {activeGroup ? `v${activeGroup.major}` : ''}
              </DrawerTitle>
              <DrawerDescription className='text-xs leading-relaxed'>
                {t('Available-Releases', {
                  count: activeGroup?.items.length ?? 0,
                })}
                {activeGroup?.lts ? ` · LTS ${activeGroup.lts}` : ''}
              </DrawerDescription>
            </div>
          </DrawerHeader>
          <div className='scrollbar-hidden min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-5 sm:p-6'>
            {activeGroup?.items.map(minorCard)}
          </div>
        </DrawerContent>
      </Drawer>

      <Modal ref={modal} onRefrresh={onInstalledRefresh} />
    </>
  );
};
