/**
 * 起始页底部系统状态条：只拉一份轻量系统快照展示关键指标，
 * 点「全部进程 →」在弹层里打开完整系统概览面板（复用 OverviewPanel）。
 */
import { ArrowRight, X } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { systemMonitor } from '@/services/cmds';
import { OverviewPanel } from './overview-panel';

const POLL_MS = 2000;

function fmtRate(bps: number) {
  if (!Number.isFinite(bps) || bps < 0.5) return '0 B/s';
  if (bps < 1024) return `${Math.round(bps)} B/s`;
  if (bps < 1024 ** 2) return `${(bps / 1024).toFixed(1)} KB/s`;
  return `${(bps / 1024 ** 2).toFixed(1)} MB/s`;
}

/** 「109.3 KB/s」→ ['109.3', 'KB/s']，读数与单位分开排版（单位用小字） */
function rateParts(bps: number): [string, string] {
  const [value = '—', unit = ''] = fmtRate(bps).split(' ');
  return [value, unit];
}

const toGb = (bytes: number) => (bytes / 1024 ** 3).toFixed(1);

const tick = (pct: number) =>
  ({ '--p': `${Math.min(100, Math.max(0, pct))}%` }) as CSSProperties;

export function StartStatusBar() {
  const { t } = useTranslation();
  const [snap, setSnap] = useState<Nvmd.SystemSnapshot | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const tick = () => {
      if (document.hidden) return;
      systemMonitor()
        .then((next) => {
          if (!cancelled) setSnap(next);
        })
        .catch(() => undefined);
    };
    void tick();
    const timer = window.setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const memPct =
    snap && snap.mem_total > 0 ? (snap.mem_used / snap.mem_total) * 100 : 0;
  const gpu = snap?.gpus.find((item) => item.usage !== null);
  const gpuUsage = gpu?.usage ?? null;
  const diskRate = snap ? snap.disk_read_bps + snap.disk_write_bps : 0;
  const [netRx, netRxUnit] = snap ? rateParts(snap.net_rx_bps) : ['—', ''];
  const [netTx, netTxUnit] = snap ? rateParts(snap.net_tx_bps) : ['—', ''];
  const [diskValue, diskUnit] = snap ? rateParts(diskRate) : ['—', ''];

  return (
    <>
      <section className='nvmd-sys' aria-label={t('Overview-Title')}>
        <div className='nvmd-seclab'>
          <span>{t('Overview-Title')}</span>
          <i className='rule' />
          {snap?.sensor_ready ? (
            <span className='nvmd-sys-flag'>
              <i className='nvmd-dot is-ok' aria-hidden='true' />
              {t('Overview-Sensor-On')}
            </span>
          ) : null}
          <button type='button' className='more' onClick={() => setOpen(true)}>
            {t('Overview-Expand-All')}
            <ArrowRight aria-hidden='true' />
          </button>
        </div>

        <div className='nvmd-gauges'>
          <div className='nvmd-g'>
            <span className='nvmd-g-k'>{t('Overview-Cpu')}</span>
            <span className='nvmd-g-v'>
              {snap ? Math.round(snap.cpu) : '—'}
              <small>%</small>
            </span>
            <span className='nvmd-ticks' aria-hidden='true'>
              <i style={tick(snap?.cpu ?? 0)} />
            </span>
          </div>
          <div className='nvmd-g'>
            <span className='nvmd-g-k'>{t('Overview-Memory')}</span>
            <span className='nvmd-g-v'>
              {snap ? toGb(snap.mem_used) : '—'}
              <small>{snap ? ` / ${toGb(snap.mem_total)} GB` : ' GB'}</small>
            </span>
            <span className='nvmd-ticks' aria-hidden='true'>
              <i style={tick(memPct)} />
            </span>
          </div>
          <div className='nvmd-g' title={gpu?.name}>
            <span className='nvmd-g-k'>{t('Overview-Gpu')}</span>
            <span className='nvmd-g-v'>
              {gpuUsage !== null ? Math.round(gpuUsage) : '—'}
              <small>%</small>
            </span>
            <span className='nvmd-ticks' aria-hidden='true'>
              <i style={tick(gpuUsage ?? 0)} />
            </span>
          </div>
          <div className='nvmd-g nvmd-g--net'>
            <span className='nvmd-g-k'>{t('Overview-Network')}</span>
            <span className='nvmd-g-v'>
              <small>↓</small>
              {netRx}
              <small> {netRxUnit}</small>
              <span className='nvmd-g-gap' aria-hidden='true' />
              <small>↑</small>
              {netTx}
              <small> {netTxUnit}</small>
            </span>
          </div>
          <div
            className='nvmd-g'
            title={
              snap
                ? `${t('Overview-Disk-Read')} ${fmtRate(snap.disk_read_bps)} · ${t('Overview-Disk-Write')} ${fmtRate(snap.disk_write_bps)}`
                : undefined
            }
          >
            <span className='nvmd-g-k'>{t('Overview-Disk')}</span>
            <span className='nvmd-g-v'>
              {diskValue}
              <small> {diskUnit}</small>
            </span>
          </div>
        </div>
      </section>

      {open
        ? createPortal(
            <div
              className='nvmd-start-ov-layer'
              onPointerDown={(event) => {
                if (event.target === event.currentTarget) setOpen(false);
              }}
            >
              <div className='nvmd-start-ov-shell'>
                <button
                  type='button'
                  className='nvmd-start-ov-close'
                  aria-label={t('Close')}
                  title={t('Close')}
                  onClick={() => setOpen(false)}
                >
                  <X className='size-4' aria-hidden='true' />
                </button>
                <div
                  className='nvmd-start-ov-dialog'
                  role='dialog'
                  aria-modal='true'
                  aria-label={t('Overview-Title')}
                >
                  <OverviewPanel />
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
