import {
  ArrowUpRight,
  Check,
  CloudSync,
  Coffee,
  Download,
  Folder,
  FolderOpen,
  FolderTree,
  HardDrive,
  Layers,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  Badge,
  Button,
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { getCurrent } from '@/services/api';
import {
  jdkDownload,
  jdkDownloadDir,
  jdkDownloaded,
  jdkVersionList,
  openDir,
} from '@/services/cmds';

const JDK_TABS = [
  { key: 'versions', label: 'Jdk-Tab-Versions', icon: Layers },
  { key: 'installed', label: 'Jdk-Tab-Installed', icon: HardDrive },
  { key: 'projects', label: 'Jdk-Tab-Projects', icon: Folder },
  { key: 'groups', label: 'Jdk-Tab-Groups', icon: FolderTree },
] as const;

type JdkTab = (typeof JDK_TABS)[number]['key'];

type MajorGroup = {
  major: number;
  items: Nvmd.JdkRelease[];
  latest: Nvmd.JdkRelease;
  lts: boolean;
};

const versionKey = (version: string) =>
  version
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((part) => Number(part) || 0);

/** Newest first; the API returns builds in no guaranteed order. */
const byVersionDesc = (a: Nvmd.JdkRelease, b: Nvmd.JdkRelease) => {
  const left = versionKey(a.version);
  const right = versionKey(b.version);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (right[index] ?? 0) - (left[index] ?? 0);
    if (diff) return diff;
  }
  return 0;
};

const groupByMajor = (list: Nvmd.JdkRelease[]): MajorGroup[] => {
  const buckets = new Map<number, Nvmd.JdkRelease[]>();
  for (const release of list) {
    const bucket = buckets.get(release.major);
    if (bucket) bucket.push(release);
    else buckets.set(release.major, [release]);
  }

  return [...buckets.entries()]
    .map(([major, items]) => {
      const sorted = [...items].sort(byVersionDesc);
      return {
        major,
        items: sorted,
        latest: sorted[0]!,
        lts: sorted.some((item) => item.lts),
      };
    })
    .sort((a, b) => b.major - a.major);
};

const megabytes = (bytes: number) =>
  bytes >= 1024 * 1024 ? Math.round(bytes / 1024 / 1024) : 0;

export const Component: React.FC = () => {
  const { t } = useTranslation();

  const [tab, setTab] = useState<JdkTab>('versions');
  const [releases, setReleases] = useState<Nvmd.JdkRelease[]>([]);
  const [downloaded, setDownloaded] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<
    Record<string, Nvmd.JdkDownloadProgress>
  >({});
  const [downloadDir, setDownloadDir] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeGroup, setActiveGroup] = useState<{
    vendor: 'oracle' | 'openjdk';
    major: number;
  } | null>(null);

  const load = useCallback(async (fetch: boolean) => {
    setLoading(true);
    setError('');
    try {
      setReleases(await jdkVersionList(fetch));
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    jdkVersionList(false)
      .then((list) => {
        if (!cancelled) setReleases(list);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    jdkDownloaded()
      .then((names) => {
        if (!cancelled) setDownloaded(new Set(names));
      })
      .catch(() => undefined);

    jdkDownloadDir()
      .then((dir) => {
        if (!cancelled) setDownloadDir(dir);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  // Byte-level progress from the host downloader.
  useEffect(() => {
    const unlisten = getCurrent().listen<Nvmd.JdkDownloadProgress>(
      'nvm-desktop://jdk-download-progress',
      ({ payload }) => {
        setProgress((prev) => ({ ...prev, [payload.filename]: payload }));

        if (payload.done) {
          setDownloaded((prev) => new Set(prev).add(payload.filename));
          toast.success(t('Jdk-Download-Done', { name: payload.filename }));
        } else if (payload.error) {
          toast.error(payload.error);
        }
      },
    );

    return () => {
      unlisten.then((fn) => fn());
    };
  }, [t]);

  const groups = useMemo(
    () => ({
      oracle: groupByMajor(
        releases.filter((release) => release.vendor === 'oracle'),
      ),
      openjdk: groupByMajor(
        releases.filter((release) => release.vendor === 'openjdk'),
      ),
    }),
    [releases],
  );

  const vendors = useMemo(
    () => [
      {
        key: 'oracle' as const,
        label: t('Jdk-Vendor-Oracle'),
        note: t('Jdk-Vendor-Oracle-Note'),
        items: groups.oracle,
      },
      {
        key: 'openjdk' as const,
        label: t('Jdk-Vendor-OpenJDK'),
        note: t('Jdk-Vendor-OpenJDK-Note'),
        items: groups.openjdk,
      },
    ],
    [groups, t],
  );

  const current = activeGroup
    ? activeGroup.vendor === 'oracle'
      ? groups.oracle.find((group) => group.major === activeGroup.major)
      : groups.openjdk.find((group) => group.major === activeGroup.major)
    : undefined;

  const refresh = async () => {
    await load(true);
    toast.success(t('Jdk-Refresh-Done'));
  };

  const startDownload = async (release: Nvmd.JdkRelease) => {
    if (downloaded.has(release.filename)) return;
    setProgress((prev) => ({
      ...prev,
      [release.filename]: {
        filename: release.filename,
        received: 0,
        total: release.size,
        done: false,
      },
    }));

    try {
      await jdkDownload(release.url, release.filename, release.size);
    } catch (err) {
      setProgress((prev) => {
        const next = { ...prev };
        delete next[release.filename];
        return next;
      });
      toast.error(String(err));
    }
  };

  const downloadedCount = (items: Nvmd.JdkRelease[]) =>
    items.filter((item) => downloaded.has(item.filename)).length;

  const majorCard = (vendor: 'oracle' | 'openjdk', group: MajorGroup) => {
    const owned = downloadedCount(group.items);
    return (
      <button
        key={`${vendor}-${group.major}`}
        type='button'
        onClick={() => setActiveGroup({ vendor, major: group.major })}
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
                className='h-5 gap-1 rounded-md border-0 bg-primary/8 px-1.5 text-[0.625rem] font-medium text-foreground'
              >
                <span className='size-1 rounded-full bg-primary' />
                LTS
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
              title={t('Jdk-Builds', { count: group.items.length })}
            >
              <Layers className='size-3' />
              {group.items.length}
            </span>
            <span
              className='inline-flex items-center gap-1 tabular-nums'
              title={t('Jdk-Downloaded')}
            >
              <HardDrive className='size-3' />
              {owned}
            </span>
          </div>
        </div>
      </button>
    );
  };

  const buildRow = (release: Nvmd.JdkRelease) => {
    const state = progress[release.filename];
    const isDone = downloaded.has(release.filename);
    const percent =
      state && !state.done
        ? state.total > 0
          ? Math.min(99, Math.round((state.received / state.total) * 100))
          : null
        : null;

    return (
      <div
        key={release.filename}
        className='rounded-xl bg-surface-40 px-3 py-2 transition-colors hover:bg-surface-60'
      >
        <div className='flex items-center gap-2'>
          <div className='min-w-0 flex-1'>
            <div className='flex min-w-0 items-center gap-1.5'>
              <span className='font-mono text-xs font-semibold'>
                {release.version}
              </span>
              {release.lts && (
                <span className='rounded bg-primary/8 px-1 py-0.5 text-[0.5625rem] leading-none text-foreground'>
                  LTS
                </span>
              )}
            </div>
            <p
              className='mt-0.5 truncate font-mono text-[0.625rem] text-muted-foreground'
              title={release.filename}
            >
              {release.filename}
            </p>
          </div>

          <span className='shrink-0 text-[0.625rem] tabular-nums text-muted-foreground'>
            {t('Jdk-Size', { size: megabytes(release.size) })}
          </span>

          {isDone ? (
            <Button
              size='xs'
              variant='ghost'
              className='shrink-0 gap-1 text-primary'
              onClick={() => downloadDir && void openDir(downloadDir)}
            >
              <Check className='size-3' />
              {t('Jdk-Downloaded')}
            </Button>
          ) : state && !state.done ? (
            <Button
              size='xs'
              variant='secondary'
              className='shrink-0 gap-1'
              disabled
            >
              <LoaderCircle className='size-3 animate-spin motion-reduce:animate-none' />
              {percent === null
                ? t('Jdk-Downloading')
                : t('Jdk-Downloading-Percent', { percent })}
            </Button>
          ) : (
            <Button
              size='xs'
              variant='secondary'
              className='shrink-0 gap-1 bg-primary/10 text-foreground hover:bg-primary/18'
              onClick={() => void startDownload(release)}
            >
              <Download className='size-3' />
              {t('Jdk-Download')}
            </Button>
          )}
        </div>

        {percent !== null && (
          <span className='mt-1.5 block h-1 overflow-hidden rounded-full bg-muted'>
            <span
              className='block h-full rounded-full bg-primary/70'
              style={{ width: `${percent}%` }}
            />
          </span>
        )}
      </div>
    );
  };

  const currentTab = JDK_TABS.find((entry) => entry.key === tab);
  const TabIcon = currentTab?.icon ?? Layers;

  return (
    <div className='flex h-full min-h-0 min-w-0 flex-col gap-2.5'>
      <header className='flex shrink-0 items-center justify-between gap-3 border-b border-border/60 pb-2.5'>
        <h2 className='flex min-w-0 items-center gap-1.5 text-sm font-semibold'>
          <Coffee
            className='size-3.5 shrink-0 text-muted-foreground'
            strokeWidth={1.7}
          />
          <span className='shrink-0'>JDK</span>
          <span className='shrink-0 text-[0.6875rem] font-normal text-muted-foreground'>
            {t('Jdk-Release-Total', { count: releases.length })}
          </span>
        </h2>

        <div className='flex shrink-0 items-center gap-1.5'>
          <Button
            variant='ghost'
            size='sm'
            className='h-8 gap-1.5 px-2.5 text-xs text-muted-foreground'
            disabled={!downloadDir}
            title={downloadDir}
            onClick={() => downloadDir && void openDir(downloadDir)}
          >
            <FolderOpen className='size-3.5' strokeWidth={1.7} />
            {t('Jdk-Open-Downloads')}
          </Button>
          <Button
            variant='ghost'
            size='sm'
            className='h-8 gap-1.5 rounded-lg bg-card/80 px-2.5 text-xs font-medium text-muted-foreground hover:bg-card hover:text-foreground'
            aria-busy={loading}
            disabled={loading}
            onClick={() => void refresh()}
          >
            {loading ? (
              <LoaderCircle className='size-3.5 animate-spin motion-reduce:animate-none' />
            ) : (
              <CloudSync className='size-3.5' />
            )}
            {t('Jdk-Refresh')}
          </Button>
        </div>
      </header>

      <div
        role='tablist'
        aria-label='JDK'
        className='flex shrink-0 items-center gap-1'
      >
        {JDK_TABS.map(({ key, label, icon: Icon }) => {
          const selected = tab === key;
          return (
            <Button
              key={key}
              role='tab'
              aria-selected={selected}
              variant='ghost'
              size='sm'
              onClick={() => setTab(key)}
              className={cn(
                'h-7 gap-1.5 px-2.5 text-xs font-medium tracking-wide transition-colors motion-reduce:transition-none',
                selected
                  ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset hover:bg-muted'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              <Icon className='size-3.5' strokeWidth={1.7} aria-hidden='true' />
              {t(label)}
            </Button>
          );
        })}
      </div>

      {tab !== 'versions' ? (
        <div className='grid min-h-0 flex-1 place-items-center pb-10'>
          <div className='flex max-w-64 flex-col items-center gap-2 text-center'>
            <span className='grid size-11 place-items-center rounded-2xl bg-surface-40 text-muted-foreground'>
              <TabIcon className='size-5' strokeWidth={1.6} />
            </span>
            <p className='text-sm font-medium'>
              {currentTab ? t(currentTab.label) : ''}
            </p>
            <p className='text-xs leading-relaxed text-muted-foreground'>
              {t('Jdk-Tab-Soon')}
            </p>
          </div>
        </div>
      ) : (
        <div className='scrollbar-hidden min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain pt-1 pb-10'>
          {error && (
            <div className='flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive'>
              <TriangleAlert className='mt-0.5 size-3.5 shrink-0' />
              <span className='min-w-0 flex-1 break-words'>{error}</span>
              <Button
                size='xs'
                variant='ghost'
                className='shrink-0 text-destructive hover:text-destructive'
                onClick={() => void load(true)}
              >
                {t('Retry')}
              </Button>
            </div>
          )}

          {loading && releases.length === 0 && (
            <div className='flex items-center justify-center py-16 text-xs text-muted-foreground'>
              <LoaderCircle className='mr-2 size-4 animate-spin motion-reduce:animate-none' />
              {t('Loading')}
            </div>
          )}

          {vendors.map((vendor) => (
            <section key={vendor.key} className='space-y-2.5'>
              <header className='flex items-baseline justify-between gap-3'>
                <div className='min-w-0'>
                  <h3 className='text-xs font-semibold'>{vendor.label}</h3>
                  <p className='truncate text-[0.625rem] text-muted-foreground'>
                    {vendor.note}
                  </p>
                </div>
                <span className='shrink-0 text-[0.6875rem] tabular-nums text-muted-foreground'>
                  {t('Jdk-Release-Count', { count: vendor.items.length })}
                </span>
              </header>

              {vendor.items.length > 0 ? (
                <div className='grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4'>
                  {vendor.items.map((group) => majorCard(vendor.key, group))}
                </div>
              ) : (
                <p className='rounded-xl border border-dashed border-border/70 px-3 py-6 text-center text-[0.6875rem] text-muted-foreground'>
                  {t('Jdk-No-Versions')}
                </p>
              )}
            </section>
          ))}

          {!loading && releases.length > 0 && (
            <p className='pt-1 text-center text-[0.625rem] text-muted-foreground/70'>
              {t('Jdk-Source-Note')}
            </p>
          )}
        </div>
      )}

      <Drawer
        open={activeGroup !== null}
        onOpenChange={(open) => {
          if (!open) setActiveGroup(null);
        }}
        direction='right'
      >
        <DrawerContent className='gap-0'>
          <DrawerHeader className='shrink-0 gap-2 border-b border-border/60 p-5'>
            <span className='grid size-10 place-items-center rounded-xl bg-surface-40 text-primary'>
              <Layers className='size-5' strokeWidth={1.6} />
            </span>
            <DrawerTitle className='font-mono text-xl font-semibold tracking-tight'>
              {current ? `v${current.major}` : ''}
            </DrawerTitle>
            <DrawerDescription className='text-xs leading-relaxed text-muted-foreground'>
              {activeGroup?.vendor === 'oracle'
                ? t('Jdk-Vendor-Oracle')
                : t('Jdk-Vendor-OpenJDK')}
              {' · '}
              {t('Jdk-Builds', { count: current?.items.length ?? 0 })}
            </DrawerDescription>
          </DrawerHeader>

          <div className='scrollbar-hidden min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-4'>
            {current?.items.map(buildRow)}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
};

Component.displayName = 'Jdk';
