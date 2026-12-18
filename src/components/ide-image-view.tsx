/**
 * 图片 / SVG 预览标签：读取本地资源（base64）后直接展示，
 * 支持适应窗口 / 1:1 / 放大缩小、透明棋盘格与原始尺寸信息。
 */
import { LoaderCircle, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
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

export const IdeImageView: React.FC<{ path: string; name: string }> = ({
  path,
  name,
}) => {
  const { t } = useTranslation();
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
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
    let cancelled = false;
    void webIdeReadAsset(path)
      .then((base64) => {
        if (cancelled) return;
        const mime = imageMimeForPath(path) ?? 'application/octet-stream';
        setState({ status: 'ready', url: `data:${mime};base64,${base64}` });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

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
  const scalePercent = Math.round(scale * 100);

  const zoomBy = (factor: number) => {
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
            onClick={() => setZoom('fit')}
          >
            {t('WebIde-Image-Fit')}
          </button>
          <button
            type='button'
            className='nvmd-ide-image-btn nvmd-ide-image-btn--text'
            title={t('WebIde-Image-Actual')}
            aria-label={t('WebIde-Image-Actual')}
            disabled={state.status !== 'ready'}
            onClick={() => setZoom(1)}
          >
            1:1
          </button>
        </span>
      </div>
      <div className='nvmd-ide-image-body'>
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
