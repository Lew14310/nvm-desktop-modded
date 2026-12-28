import {
  Activity,
  ArrowDown,
  ArrowUp,
  BatteryCharging,
  BatteryMedium,
  Cpu,
  Fan,
  Gauge,
  HardDrive,
  MemoryStick,
  Network,
  Pause,
  Play,
  Thermometer,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import {
  killProcess,
  requestSensorAccess,
  systemMonitor,
} from '@/services/cmds';

/** 系统指标轮询间隔：和任务管理器一样按 2 秒一档 */
const POLL_MS = 2000;
/** 折线保留最近 30 个点（约 60 秒） */
const HISTORY_LEN = 30;
/** 刷新档位与暂停状态存本地 */
const POLL_KEY = 'nvmd-overview-poll-v1';
const POLL_OPTIONS = [1000, 2000, 5000];
const DEFAULT_ALERTS: AlertConfig = { cpu: 85, mem: 90, temp: 85 };

type AlertConfig = { cpu: number; mem: number; temp: number };

type ModuleId =
  | 'cpu'
  | 'memory'
  | 'gpu'
  | 'network'
  | 'battery'
  | 'thermal'
  | 'disk';

type SparkTone = 'accent' | 'down' | 'up' | 'read' | 'write';

type HistoryState = {
  cpu: number[];
  temp: number[];
  rx: number[];
  tx: number[];
  diskRead: number[];
  diskWrite: number[];
  gpu: number[][];
};

const emptyHistory = (): HistoryState => ({
  cpu: [],
  temp: [],
  rx: [],
  tx: [],
  diskRead: [],
  diskWrite: [],
  gpu: [],
});

/** 固定展示顺序，不支持拖动与隐藏 */
const ALL_MODULES: ModuleId[] = [
  'cpu',
  'memory',
  'gpu',
  'network',
  'disk',
  'thermal',
  'battery',
];

const MODULE_TITLE: Record<ModuleId, string> = {
  cpu: 'Overview-Cpu',
  memory: 'Overview-Memory',
  gpu: 'Overview-Gpu',
  network: 'Overview-Network',
  battery: 'Overview-Battery',
  thermal: 'Overview-Thermal',
  disk: 'Overview-Disk',
};

const MODULE_ICON: Record<ModuleId, LucideIcon> = {
  cpu: Cpu,
  memory: MemoryStick,
  gpu: Gauge,
  network: Network,
  battery: BatteryMedium,
  thermal: Thermometer,
  disk: HardDrive,
};

function loadPoll(): number {
  try {
    const value = Number(localStorage.getItem(POLL_KEY));
    return POLL_OPTIONS.includes(value) ? value : POLL_MS;
  } catch {
    return POLL_MS;
  }
}

function savePrefs(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 隐私模式等场景写不进去，本次会话内仍然生效
  }
}

const toGb = (bytes: number) => (bytes / 1024 ** 3).toFixed(1);

const percent = (part: number, total: number) =>
  total > 0 ? Math.round((part / total) * 100) : 0;

/** 字节/秒 → 人类可读速率 */
function fmtRate(bps: number) {
  if (!Number.isFinite(bps) || bps < 0.5) return '0 B/s';
  if (bps < 1024) return `${Math.round(bps)} B/s`;
  if (bps < 1024 ** 2) return `${(bps / 1024).toFixed(1)} KB/s`;
  return `${(bps / 1024 ** 2).toFixed(2)} MB/s`;
}

/** 统一的小折线：面积渐变 + 描边，数值按最大值自适应 */
function Sparkline({
  values,
  max,
  tone,
  className,
}: {
  values: number[];
  /** 固定上限（CPU 固定 0-100）；不传按当前序列最大值自适应 */
  max?: number;
  tone: SparkTone;
  className?: string;
}) {
  const ceiling = max ?? Math.max(1, ...values);
  const points =
    values.length > 1
      ? values
          .map((value, index) => {
            const x = (index / (values.length - 1)) * 100;
            const y =
              27 - (Math.min(ceiling, Math.max(0, value)) / ceiling) * 24;
            return `${x.toFixed(2)},${y.toFixed(2)}`;
          })
          .join(' ')
      : '';
  return (
    <svg
      className={cn('nvmd-ov-spark', `nvmd-ov-spark--${tone}`, className)}
      viewBox='0 0 100 28'
      preserveAspectRatio='none'
      aria-hidden='true'
    >
      {points ? (
        <>
          <polygon points={`0,28 ${points} 100,28`} />
          <polyline
            points={points}
            fill='none'
            vectorEffect='non-scaling-stroke'
          />
        </>
      ) : null}
    </svg>
  );
}

/**
 * 收藏夹右侧半屏：CPU（含每核占用）/ 内存与虚拟内存 / 显卡 / 网络 /
 * 磁盘 / 温度 / 电池，固定顺序全量展示。
 * 页面不可见时停止轮询。
 */
export function OverviewPanel() {
  const { t } = useTranslation();
  const [snap, setSnap] = useState<Nvmd.SystemSnapshot | null>(null);
  const [sysFailed, setSysFailed] = useState(false);
  const [history, setHistory] = useState<HistoryState>(emptyHistory);
  const [pollMs, setPollMs] = useState(loadPoll);
  const [paused, setPaused] = useState(false);
  const [refreshSeq, setRefreshSeq] = useState(0);
  const [sensorRequesting, setSensorRequesting] = useState(false);
  const [sensorError, setSensorError] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (paused) return;
    let cancelled = false;
    const tick = () => {
      if (document.hidden) return;
      systemMonitor()
        .then((next) => {
          if (cancelled) return;
          setSnap(next);
          setSysFailed(false);
          setActionError('');
          setHistory((prev) => ({
            cpu: [...prev.cpu.slice(-(HISTORY_LEN - 1)), next.cpu],
            temp:
              next.cpu_temp !== null
                ? [...prev.temp.slice(-(HISTORY_LEN - 1)), next.cpu_temp]
                : prev.temp,
            rx: [...prev.rx.slice(-(HISTORY_LEN - 1)), next.net_rx_bps],
            tx: [...prev.tx.slice(-(HISTORY_LEN - 1)), next.net_tx_bps],
            diskRead: [
              ...prev.diskRead.slice(-(HISTORY_LEN - 1)),
              next.disk_read_bps,
            ],
            diskWrite: [
              ...prev.diskWrite.slice(-(HISTORY_LEN - 1)),
              next.disk_write_bps,
            ],
            gpu: next.gpus.map((gpu, index) => [
              ...(prev.gpu[index]?.slice(-(HISTORY_LEN - 1)) ?? []),
              gpu.usage ?? 0,
            ]),
          }));
        })
        .catch(() => {
          if (!cancelled) setSysFailed(true);
        });
    };
    void tick();
    const timer = window.setInterval(tick, pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pollMs, paused, refreshSeq]);

  const memPct = snap ? percent(snap.mem_used, snap.mem_total) : 0;

  // 浏览器预览等没有桌面命令的环境直接给出空态
  if (!snap && sysFailed) {
    return (
      <section
        className='nvmd-bookmarks-panel nvmd-ov-wrap'
        aria-label={t('Overview-Title')}
      >
        <header className='nvmd-ov-page-head'>
          <span className='nvmd-ov-page-title'>
            <Activity className='size-3.5' aria-hidden='true' />
            {t('Overview-Title')}
          </span>
        </header>
        <p className='nvmd-ov-empty'>{t('Overview-Unavailable')}</p>
      </section>
    );
  }

  const durationText = (seconds: number) => {
    const total = Math.max(0, Math.floor(seconds));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const parts: string[] = [];
    if (days) parts.push(t('Overview-Dur-Day', { n: days }));
    if (days || hours) parts.push(t('Overview-Dur-Hour', { n: hours }));
    parts.push(t('Overview-Dur-Min', { n: mins }));
    return parts.join(' ');
  };

  const applyPoll = (next: number) => {
    setPollMs(next);
    savePrefs(POLL_KEY, next);
  };

  const requestSensor = () => {
    if (sensorRequesting) return;
    setSensorRequesting(true);
    setSensorError('');
    requestSensorAccess()
      .then(() => {
        setRefreshSeq((value) => value + 1);
      })
      .catch((err: unknown) => {
        setSensorError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setSensorRequesting(false));
  };

  const killProc = (item: Nvmd.SystemProcess) => {
    if (item.pid === 0) return;
    const ok = window.confirm(
      t('Overview-Kill-Confirm', { name: item.name, pid: item.pid }),
    );
    if (!ok) return;
    killProcess(item.pid)
      .then(() => setRefreshSeq((value) => value + 1))
      .catch((err: unknown) => {
        setActionError(err instanceof Error ? err.message : String(err));
      });
  };

  const renderProcRow = (
    item: Nvmd.SystemProcess,
    value: string,
    key: string,
  ) => (
    <div key={`${key}-${item.pid}`} className='nvmd-ov-row nvmd-ov-proc'>
      <span className='nvmd-ov-name' title={item.exe ?? item.name}>
        {item.name}
        <small className='nvmd-ov-pid'>{item.pid}</small>
      </span>
      <span className='nvmd-ov-proc-right'>
        <b>{value}</b>
        <button
          type='button'
          className='nvmd-ov-kill'
          title={t('Overview-Kill')}
          aria-label={t('Overview-Kill')}
          onClick={() => killProc(item)}
        >
          <X aria-hidden='true' />
        </button>
      </span>
    </div>
  );

  // 电池只在机器确实有电池时出现；传感器读数拿到才显示温度/风扇
  const batteryAvailable = Boolean(snap?.battery);
  const thermalAvailable =
    Boolean(snap?.sensor_ready) &&
    (snap?.cpu_temp != null || snap?.fan_rpm != null);
  const modules = ALL_MODULES.filter((id) => {
    if (id === 'battery') return batteryAvailable;
    if (id === 'thermal') return thermalAvailable;
    return true;
  });
  const canRequestSensor = Boolean(snap && !snap.sensor_ready);
  const avgFreq = snap?.per_core.length
    ? Math.round(
        snap.per_core.reduce((sum, core) => sum + core.freq, 0) /
          snap.per_core.length,
      )
    : 0;
  const alerts = DEFAULT_ALERTS;
  const alertOf = (id: ModuleId) => {
    if (!snap) return false;
    if (id === 'cpu') {
      return (
        (alerts.cpu > 0 && snap.cpu >= alerts.cpu) ||
        (alerts.temp > 0 &&
          snap.cpu_temp != null &&
          snap.cpu_temp >= alerts.temp)
      );
    }
    if (id === 'memory') return alerts.mem > 0 && memPct >= alerts.mem;
    if (id === 'thermal') {
      return (
        alerts.temp > 0 && snap.cpu_temp != null && snap.cpu_temp >= alerts.temp
      );
    }
    return false;
  };

  // 前六个模块双列；电池占整行。双列落单时最后一张铺满整行
  const wideModules = new Set<ModuleId>(['battery']);
  const dualModules = modules.filter((id) => !wideModules.has(id));
  if (dualModules.length % 2 === 1) {
    wideModules.add(dualModules[dualModules.length - 1]);
  }

  const renderCard = (id: ModuleId, meta: ReactNode, body: ReactNode) => {
    const Icon = MODULE_ICON[id];
    return (
      <section
        key={id}
        className={cn(
          'nvmd-ov-panel',
          `nvmd-ov-mod-${id}`,
          wideModules.has(id) && 'is-wide',
          alertOf(id) && 'is-alert',
        )}
      >
        <header className='nvmd-ov-head'>
          <span className='nvmd-ov-head-title'>
            <span className='nvmd-ov-head-icon'>
              <Icon aria-hidden='true' />
            </span>
            <span>{t(MODULE_TITLE[id])}</span>
          </span>
          <span className='nvmd-ov-head-right'>
            {alertOf(id) ? (
              <span className='nvmd-ov-alert-badge'>{t('Overview-Alert')}</span>
            ) : null}
            {meta}
          </span>
        </header>
        {body}
      </section>
    );
  };

  const moduleBody = (id: ModuleId): ReactNode => {
    switch (id) {
      case 'cpu':
        return renderCard(
          id,
          <small>
            {snap
              ? `${t('Overview-Cores', { count: snap.cores })}${avgFreq ? ` · ${(avgFreq / 1000).toFixed(1)} GHz` : ''}`
              : ''}
          </small>,
          <>
            {snap?.cpu_brand ? (
              <p className='nvmd-ov-brand' title={snap.cpu_brand}>
                {snap.cpu_brand}
              </p>
            ) : null}
            <div className='nvmd-ov-metric'>
              <strong>{snap ? `${Math.round(snap.cpu)}%` : '—'}</strong>
              <Sparkline values={history.cpu} max={100} tone='accent' />
            </div>
            {snap?.per_core.length ? (
              <div className='nvmd-ov-cores'>
                {snap.per_core.map((core, index) => (
                  <span
                    key={index}
                    className='nvmd-ov-core'
                    title={t('Overview-Core-Tip', {
                      index: index + 1,
                      usage: Math.round(core.usage),
                      freq: core.freq,
                    })}
                  >
                    <span
                      style={{
                        height: `${Math.max(4, Math.min(100, core.usage))}%`,
                      }}
                    />
                  </span>
                ))}
              </div>
            ) : null}
            <p className='nvmd-ov-sub'>{t('Overview-TopCpu')}</p>
            <div className='nvmd-ov-list'>
              {(snap?.top_cpu ?? []).map((item) =>
                renderProcRow(item, `${item.cpu.toFixed(1)}%`, 'cpu'),
              )}
            </div>
          </>,
        );
      case 'memory':
        return renderCard(
          id,
          <small>
            {snap ? `${toGb(snap.mem_used)} / ${toGb(snap.mem_total)} GB` : ''}
          </small>,
          <>
            <div className='nvmd-ov-metric'>
              <strong>{snap ? `${memPct}%` : '—'}</strong>
              <span className='nvmd-ov-unit'>{t('Overview-Used')}</span>
            </div>
            <div className='nvmd-ov-bar'>
              <span style={{ width: `${memPct}%` }} />
            </div>
            <div className='nvmd-ov-swap'>
              <div className='nvmd-ov-row'>
                <span className='nvmd-ov-name'>{t('Overview-Swap')}</span>
                <b>
                  {snap && snap.swap_total > 0
                    ? `${toGb(snap.swap_used)} / ${toGb(snap.swap_total)} GB`
                    : '—'}
                </b>
              </div>
              <div className='nvmd-ov-bar nvmd-ov-bar-swap'>
                <span
                  style={{
                    width: `${
                      snap && snap.swap_total > 0
                        ? percent(snap.swap_used, snap.swap_total)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
            <p className='nvmd-ov-sub'>{t('Overview-TopMem')}</p>
            <div className='nvmd-ov-list'>
              {(snap?.top_mem ?? []).map((item) =>
                renderProcRow(item, `${toGb(item.mem)} GB`, 'mem'),
              )}
            </div>
          </>,
        );
      case 'gpu':
        return renderCard(
          id,
          null,
          snap?.gpus.length ? (
            <div className='nvmd-ov-gpus'>
              {snap.gpus.map((gpu, index) => {
                const usage = gpu.usage === null ? null : Math.round(gpu.usage);
                return (
                  <div key={`${gpu.name}-${index}`} className='nvmd-ov-gpu'>
                    <div className='nvmd-ov-row'>
                      <span className='nvmd-ov-name' title={gpu.name}>
                        {gpu.name}
                      </span>
                      <b>{usage === null ? '—' : `${usage}%`}</b>
                    </div>
                    <div className='nvmd-ov-bar'>
                      <span style={{ width: `${usage ?? 0}%` }} />
                    </div>
                    <Sparkline
                      values={history.gpu[index] ?? []}
                      max={100}
                      tone='accent'
                      className='nvmd-ov-gpu-spark'
                    />
                    <div className='nvmd-ov-disk-foot'>
                      {gpu.mem_total > 0
                        ? `${toGb(gpu.mem_used)} / ${toGb(gpu.mem_total)} GB`
                        : '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className='nvmd-ov-empty'>{t('Overview-Gpu-Empty')}</p>
          ),
        );
      case 'network':
        return renderCard(
          id,
          null,
          <>
            <div className='nvmd-ov-tiles'>
              <div className='nvmd-ov-tile'>
                <span className='nvmd-ov-tile-label'>
                  <ArrowDown aria-hidden='true' />
                  {t('Overview-Down')}
                </span>
                <strong>{snap ? fmtRate(snap.net_rx_bps) : '—'}</strong>
                <Sparkline
                  values={history.rx}
                  tone='down'
                  className='nvmd-ov-tile-spark'
                />
              </div>
              <div className='nvmd-ov-tile'>
                <span className='nvmd-ov-tile-label'>
                  <ArrowUp aria-hidden='true' />
                  {t('Overview-Up')}
                </span>
                <strong>{snap ? fmtRate(snap.net_tx_bps) : '—'}</strong>
                <Sparkline
                  values={history.tx}
                  tone='up'
                  className='nvmd-ov-tile-spark'
                />
              </div>
            </div>
            <div className='nvmd-ov-netfoot'>
              <Network aria-hidden='true' />
              <span>
                {snap?.net_if
                  ? `${snap.net_if.name} · ${snap.net_if.ip}`
                  : t('Overview-Net-Idle')}
              </span>
            </div>
            <div className='nvmd-ov-netstats'>
              <span>
                {t('Overview-Tcp', {
                  est: snap?.tcp_established ?? 0,
                  listen: snap?.tcp_listening ?? 0,
                })}
              </span>
              <span>
                {snap?.ping_ms != null
                  ? t('Overview-Ping', { ms: snap.ping_ms })
                  : t('Overview-Ping-Unknown')}
              </span>
            </div>
          </>,
        );
      case 'battery': {
        const battery = snap?.battery;
        if (!battery) return null;
        const health = snap?.battery_health ?? null;
        return renderCard(
          id,
          <small>
            {battery.charging
              ? t('Overview-Battery-Charging')
              : battery.plugged
                ? t('Overview-Battery-Plugged')
                : t('Overview-Battery-Using')}
          </small>,
          <>
            <div className='nvmd-ov-metric'>
              <strong>{battery.percent}%</strong>
              {battery.charging ? (
                <BatteryCharging
                  className='nvmd-ov-batt-icon'
                  aria-hidden='true'
                />
              ) : (
                <BatteryMedium
                  className='nvmd-ov-batt-icon'
                  aria-hidden='true'
                />
              )}
            </div>
            <div className='nvmd-ov-bar'>
              <span style={{ width: `${battery.percent}%` }} />
            </div>
            {battery.remaining !== null ? (
              <p className='nvmd-ov-batt-remain'>
                {t('Overview-Battery-Remain', {
                  time: durationText(battery.remaining),
                })}
              </p>
            ) : null}
            {health ? (
              <div className='nvmd-ov-health'>
                <div className='nvmd-ov-row'>
                  <span className='nvmd-ov-name'>
                    {t('Overview-Battery-Health')}
                  </span>
                  <b>{Math.round(health.health)}%</b>
                </div>
                <div className='nvmd-ov-bar nvmd-ov-bar-health'>
                  <span style={{ width: `${Math.min(100, health.health)}%` }} />
                </div>
                <div className='nvmd-ov-disk-foot'>
                  {t('Overview-Battery-Capacity', {
                    full: (health.full / 1000).toFixed(1),
                    design: (health.design / 1000).toFixed(1),
                  })}
                  {health.cycles !== null
                    ? ` · ${t('Overview-Battery-Cycles', { n: health.cycles })}`
                    : ''}
                </div>
              </div>
            ) : null}
          </>,
        );
      }
      case 'thermal': {
        const temp = snap?.cpu_temp ?? null;
        const fan = snap?.fan_rpm ?? null;
        return renderCard(
          id,
          null,
          <div className='nvmd-ov-thermal'>
            <div className='nvmd-ov-thermal-head'>
              <div className='nvmd-ov-metric'>
                <strong>
                  {temp !== null
                    ? `${temp.toFixed(1)}°C`
                    : fan !== null
                      ? `${fan} RPM`
                      : '—'}
                </strong>
                <span className='nvmd-ov-unit'>
                  {temp !== null ? t('Overview-Cpu-Temp') : t('Overview-Fan')}
                </span>
              </div>
              {temp !== null && fan !== null ? (
                <div className='nvmd-ov-netfoot'>
                  <Fan aria-hidden='true' />
                  <span>{t('Overview-Fan-Rpm', { rpm: fan })}</span>
                </div>
              ) : null}
            </div>
            {temp !== null ? (
              <Sparkline
                values={history.temp}
                max={100}
                tone='down'
                className='nvmd-ov-thermal-spark'
              />
            ) : null}
          </div>,
        );
      }
      case 'disk':
        return renderCard(
          id,
          null,
          <>
            <div className='nvmd-ov-tiles'>
              <div className='nvmd-ov-tile'>
                <span className='nvmd-ov-tile-label'>
                  {t('Overview-Disk-Read')}
                </span>
                <strong>{snap ? fmtRate(snap.disk_read_bps) : '—'}</strong>
                <Sparkline
                  values={history.diskRead}
                  tone='read'
                  className='nvmd-ov-tile-spark'
                />
              </div>
              <div className='nvmd-ov-tile'>
                <span className='nvmd-ov-tile-label'>
                  {t('Overview-Disk-Write')}
                </span>
                <strong>{snap ? fmtRate(snap.disk_write_bps) : '—'}</strong>
                <Sparkline
                  values={history.diskWrite}
                  tone='write'
                  className='nvmd-ov-tile-spark'
                />
              </div>
            </div>
            <div className='nvmd-ov-disks'>
              {(snap?.disks ?? []).map((disk) => {
                const used = percent(disk.total - disk.available, disk.total);
                return (
                  <div key={disk.mount} className='nvmd-ov-disk'>
                    <div className='nvmd-ov-row'>
                      <span className='nvmd-ov-name' title={disk.name}>
                        {disk.mount}
                        {disk.name && disk.name !== disk.mount
                          ? ` · ${disk.name}`
                          : ''}
                      </span>
                      <b>
                        {t('Overview-Free', { value: toGb(disk.available) })}
                      </b>
                    </div>
                    <div className='nvmd-ov-bar'>
                      <span style={{ width: `${used}%` }} />
                    </div>
                    <div className='nvmd-ov-disk-foot'>
                      {used}% · {toGb(disk.total)} GB
                    </div>
                  </div>
                );
              })}
              {!snap?.disks.length ? <p className='nvmd-ov-empty'>—</p> : null}
            </div>
          </>,
        );
      default:
        return null;
    }
  };

  return (
    <section
      className='nvmd-bookmarks-panel nvmd-ov-wrap'
      aria-label={t('Overview-Title')}
    >
      <header className='nvmd-ov-page-head'>
        <span className='nvmd-ov-page-title'>
          <Activity className='size-3.5' aria-hidden='true' />
          {t('Overview-Title')}
        </span>
        <span className='nvmd-ov-head-actions'>
          <select
            className='nvmd-ov-poll-select'
            value={pollMs}
            aria-label={t('Overview-Poll-Rate')}
            title={t('Overview-Poll-Rate')}
            onChange={(event) => applyPoll(Number(event.target.value))}
          >
            {POLL_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value / 1000}s
              </option>
            ))}
          </select>
          <button
            type='button'
            className={cn('nvmd-ov-icon-btn', paused && 'is-on')}
            title={
              paused ? t('Overview-Poll-Resume') : t('Overview-Poll-Pause')
            }
            aria-label={
              paused ? t('Overview-Poll-Resume') : t('Overview-Poll-Pause')
            }
            aria-pressed={paused}
            onClick={() => {
              if (paused) setRefreshSeq((value) => value + 1);
              setPaused((value) => !value);
            }}
          >
            {paused ? (
              <Play className='size-3' aria-hidden='true' />
            ) : (
              <Pause className='size-3' aria-hidden='true' />
            )}
          </button>
          {canRequestSensor ? (
            <button
              type='button'
              className='nvmd-ov-perm-btn'
              title={t('Overview-Perm-Hint')}
              disabled={sensorRequesting}
              onClick={requestSensor}
            >
              {sensorRequesting
                ? t('Overview-Perm-Requesting')
                : t('Overview-Perm-Request')}
            </button>
          ) : null}
        </span>
      </header>

      {snap ? (
        <div className='nvmd-ov-meta'>
          <span>{t('Overview-Processes', { count: snap.process_count })}</span>
          <span>{t('Overview-Threads', { count: snap.thread_count })}</span>
          <span>
            {t('Overview-Uptime', { time: durationText(snap.uptime) })}
          </span>
          {actionError ? (
            <span className='nvmd-ov-meta-err' title={actionError}>
              {actionError}
            </span>
          ) : null}
          {sensorError ? (
            <span className='nvmd-ov-meta-err' title={sensorError}>
              {sensorError}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className='nvmd-ov-grid'>{modules.map((id) => moduleBody(id))}</div>
    </section>
  );
}
