/**
 * 图片 / SVG 预览标签：读取本地资源（base64）后直接展示，
 * 支持适应窗口 / 1:1 / 放大缩小、透明棋盘格、原始尺寸信息，
 * 以及拖拽平移、滚轮以光标为锚点缩放、双击在适应窗口与 1:1 间切换。
 */
import { LoaderCircle, Minus, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { imageMimeForPath } from '@/lib/ide-media';
import { webIdeReadAsset } from '@/services/cmds';

const MIN_SCALE = 0.05;
const MAX_SCALE = 8;
const FIT_PADDING = 28;
const ZOOM_STEP = 1.25;

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; url: string };

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  scrollLeft: number;
  scrollTop: number;
};

type ZoomAnchor = {
  clientX: number;
  clientY: number;
  px: number;
  py: number;
};

export const IdeImageView: React.FC<{
  path: string;
  name: string;
  /** 浏览器拖入的临时图片直接给 data URL，不走本地磁盘读取 */
  src?: string;
}> = ({ path, name, src }) => {
  const { t } = useTranslation();
  const stageRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const zoomAnchorRef = useRef<ZoomAnchor | null>(null);
  const [dragging, setDragging] = useState(false);
  const [remoteState, setRemoteState] = useState<LoadState>({
    status: 'loading',
  });
  // src 直接给 data URL 时无需走后端读取，渲染时派生即可
  const state: LoadState = src ? { status: 'ready', url: src } : remoteState;
  const [loaded, setLoaded] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [fitScale, setFitScale] = useState(1);

  const recalcFit = useCallback(() => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img || !img.naturalWidth || !img.naturalHeight) return;
    const width = Math.max(1, stage.clientWidth - FIT_PADDING * 2);
    const height = Math.max(1, stage.clientHeight - FIT_PADDING * 2);
    const next = Math.min(
      1,
      width / img.naturalWidth,
      height / img.naturalHeight,
    );
    setFitScale(Math.max(MIN_SCALE, next));
  }, []);

  const recalcRef = useRef(recalcFit);
  recalcRef.current = recalcFit;

  useEffect(() => {
    if (src) return;
    let cancelled = false;
    void webIdeReadAsset(path)
      .then((base64) => {
        if (cancelled) return;
        const mime = imageMimeForPath(path) ?? 'application/octet-stream';
        setRemoteState({
          status: 'ready',
          url: `data:${mime};base64,${base64}`,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setRemoteState({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [path, src]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => {
      recalcRef.current();
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const scale = zoom === 'fit' ? fitScale : zoom;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  // 滚轮缩放：以光标下的图片点为锚点，缩放后把该点滚回光标下方
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const onWheel = (event: WheelEvent) => {
      const img = imgRef.current;
      if (!img || !img.naturalWidth) return;
      event.preventDefault();
      const current = scaleRef.current;
      const factor = event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, current * factor));
      if (Math.abs(next - current) < 0.0001) return;
      const rect = img.getBoundingClientRect();
      zoomAnchorRef.current = {
        clientX: event.clientX,
        clientY: event.clientY,
        px: (event.clientX - rect.left) / current,
        py: (event.clientY - rect.top) / current,
      };
      setZoom(next);
    };
    body.addEventListener('wheel', onWheel, { passive: false });
    return () => body.removeEventListener('wheel', onWheel);
  }, []);

  // 缩放渲染完成后修正滚动位置，保持锚点不动
  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    zoomAnchorRef.current = null;
    const body = bodyRef.current;
    const img = imgRef.current;
    if (!anchor || !body || !img) return;
    const rect = img.getBoundingClientRect();
    const targetX = rect.left + anchor.px * scale;
    const targetY = rect.top + anchor.py * scale;
    body.scrollLeft += targetX - anchor.clientX;
    body.scrollTop += targetY - anchor.clientY;
  }, [zoom, fitScale, scale]);

  const scalePercent = Math.round(scale * 100);

  const zoomBy = (factor: number) => {
    zoomAnchorRef.current = null;
    const current = zoom === 'fit' ? fitScale : zoom;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, current * factor));
    setZoom(next);
  };

  const handleLoaded = () => {
    const img = imgRef.current;
    if (!img) return;
    setSize({ width: img.naturalWidth, height: img.naturalHeight });
    setLoaded(true);
    window.requestAnimationFrame(() => recalcRef.current());
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || state.status !== 'ready') return;
    const body = bodyRef.current;
    if (!body) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: body.scrollLeft,
      scrollTop: body.scrollTop,
    };
    body.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const body = bodyRef.current;
    if (!body) return;
    body.scrollLeft = drag.scrollLeft - (event.clientX - drag.startX);
    body.scrollTop = drag.scrollTop - (event.clientY - drag.startY);
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const body = bodyRef.current;
    if (body?.hasPointerCapture(event.pointerId)) {
      body.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  const handleDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (state.status !== 'ready') return;
    event.preventDefault();
    zoomAnchorRef.current = null;
    const atActual = zoom !== 'fit' && Math.abs(zoom - 1) < 0.01;
    setZoom(atActual ? 'fit' : 1);
  };

  return (
    <div
      ref={stageRef}
      className='nvmd-ide-image'
      aria-label={t('WebIde-Image-Preview', { name })}
    >
      <div className='nvmd-ide-image-bar'>
        <span className='nvmd-ide-image-title' title={path}>
          {name}
        </span>
        {size && (
          <span className='nvmd-ide-image-size'>
            {size.width} × {size.height}
          </span>
        )}
        <span className='nvmd-ide-image-hint' title={t('WebIde-Image-Hint')}>
          {t('WebIde-Image-Hint')}
        </span>
        <span className='nvmd-ide-image-tools'>
          <button
            type='button'
            className='nvmd-ide-image-btn'
            title={t('WebIde-Image-ZoomOut')}
            aria-label={t('WebIde-Image-ZoomOut')}
            disabled={state.status !== 'ready'}
            onClick={() => zoomBy(1 / ZOOM_STEP)}
          >
            <Minus aria-hidden='true' />
          </button>
          <span className='nvmd-ide-image-percent'>{scalePercent}%</span>
          <button
            type='button'
            className='nvmd-ide-image-btn'
            title={t('WebIde-Image-ZoomIn')}
            aria-label={t('WebIde-Image-ZoomIn')}
            disabled={state.status !== 'ready'}
            onClick={() => zoomBy(ZOOM_STEP)}
          >
            <Plus aria-hidden='true' />
          </button>
          <button
            type='button'
            className='nvmd-ide-image-btn nvmd-ide-image-btn--text'
            title={t('WebIde-Image-Fit')}
            aria-label={t('WebIde-Image-Fit')}
            disabled={state.status !== 'ready'}
            onClick={() => {
              zoomAnchorRef.current = null;
              setZoom('fit');
            }}
          >
            {t('WebIde-Image-Fit')}
          </button>
          <button
            type='button'
            className='nvmd-ide-image-btn nvmd-ide-image-btn--text'
            title={t('WebIde-Image-Actual')}
            aria-label={t('WebIde-Image-Actual')}
            disabled={state.status !== 'ready'}
            onClick={() => {
              zoomAnchorRef.current = null;
              setZoom(1);
            }}
          >
            1:1
          </button>
        </span>
      </div>
      <div
        ref={bodyRef}
        className={`nvmd-ide-image-body${dragging ? ' is-dragging' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onDoubleClick={handleDoubleClick}
      >
        {state.status === 'loading' && (
          <div className='nvmd-ide-image-state'>
            <LoaderCircle className='is-spin' aria-hidden='true' />
            <span>{t('WebIde-Image-Loading')}</span>
          </div>
        )}
        {state.status === 'error' && (
          <div className='nvmd-ide-image-state is-error'>
            <span>{t('WebIde-Image-Load-Failed')}</span>
            <span className='nvmd-ide-image-error'>{state.message}</span>
          </div>
        )}
        {state.status === 'ready' && (
          <div className='nvmd-ide-image-canvas'>
            <img
              ref={imgRef}
              className='nvmd-ide-image-img'
              src={state.url}
              alt={name}
              draggable={false}
              style={
                loaded && size
                  ? {
                      width: `${Math.max(1, Math.round(size.width * scale))}px`,
                      maxWidth: 'none',
                    }
                  : { opacity: 0 }
              }
              onLoad={handleLoaded}
            />
          </div>
        )}
        {state.status === 'ready' && !loaded && (
          <div className='nvmd-ide-image-state'>
            <LoaderCircle className='is-spin' aria-hidden='true' />
            <span>{t('WebIde-Image-Loading')}</span>
          </div>
        )}
      </div>
    </div>
  );
};
