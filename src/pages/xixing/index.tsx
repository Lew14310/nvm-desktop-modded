import { LogicalSize, PhysicalPosition } from '@tauri-apps/api/dpi';
import { getCurrentWindow, currentMonitor } from '@tauri-apps/api/window';
import { Swords, RotateCw, Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';

/**
 * 西行云游（第三方试玩版，静态文件在 public/games/xixing-yunyou）。
 *
 * 开发期走独立端口（scripts/xixing-server.mjs，由 vite 插件自动拉起）：
 * 放在 Vite 静态目录下会被 SPA 回退改写成主应用 index.html，iframe 里就成了自己。
 * 打包后 Tauri 是纯静态资源解析、没有回退，直接用随包分发的相对路径。
 *
 * 宽屏：游戏舞台写死 540 宽，index.html 里的补丁提供两种呈现——
 * contain（默认，整屏可见，两侧用场景图模糊铺底）与 cover（铺满宽度、纵向滚动）。
 *
 * iframe 隔离的原因：它自带 BGM 和 localStorage 存档，
 * 与主应用的路由、主题、存档互不干扰；刷新只重建 iframe，不动主进程。
 */
/** 独立服务端口，与 scripts/xixing-server.mjs 的默认值保持一致 */
const DEV_PORT = 4319;

/** 进游戏时窗口切成竖屏尺寸，离开时恢复 */
const GAME_SIZE = { width: 500, height: 800 };

const GAME_SRC = import.meta.env.DEV
  ? `http://127.0.0.1:${DEV_PORT}/`
  : '/games/xixing-yunyou/index.html';

export function XixingYunyouPage() {
  const { t } = useTranslation();
  const [nonce, setNonce] = useState(0);
  // 窗口已强制成 500×800 竖屏，默认完整显示刚好贴合；只有窗口被拉宽时才给出「铺满」
  const [cover, setCover] = useState(false);
  const [wide, setWide] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      setWide(el.clientWidth / Math.max(1, el.clientHeight) > 0.72);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const win = getCurrentWindow();
    let prev: { size: LogicalSize; position: PhysicalPosition } | null = null;
    let alive = true;

    void (async () => {
      try {
        const [physical, scale, position, monitor] = await Promise.all([
          win.innerSize(),
          win.scaleFactor(),
          win.outerPosition(),
          currentMonitor(),
        ]);
        if (!alive) return;
        prev = {
          size: new LogicalSize(
            physical.width / scale,
            physical.height / scale,
          ),
          position,
        };
        // 小屏幕上别让 800 高度顶出工作区
        const limitW = monitor
          ? monitor.workArea.size.width / monitor.scaleFactor
          : Number.POSITIVE_INFINITY;
        const limitH = monitor
          ? monitor.workArea.size.height / monitor.scaleFactor
          : Number.POSITIVE_INFINITY;
        // 面板窗口创建时 min=max=设置尺寸，不先放开会被拉回原大小
        await win.setMinSize(null);
        await win.setMaxSize(null);
        await win.setSize(
          new LogicalSize(
            Math.min(GAME_SIZE.width, limitW - 24),
            Math.min(GAME_SIZE.height, limitH - 24),
          ),
        );
        await win.center();
      } catch {
        // 普通浏览器里没有 Tauri IPC，忽略即可
      }
    })();

    return () => {
      alive = false;
      if (!prev) return;
      const { size, position } = prev;
      void (async () => {
        try {
          await win.setSize(size);
          await win.setPosition(position);
          await win.setMinSize(size);
          await win.setMaxSize(size);
        } catch {
          // 关窗过程中恢复失败可以接受
        }
      })();
    };
  }, []);

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <PageHeader
        icon={Swords}
        title={t('xixing')}
        description={t('Xixing-Desc')}
        actions={
          <>
            {wide && (
              <Button
                size='sm'
                variant='outline'
                onClick={() => setCover((v) => !v)}
              >
                {cover ? (
                  <Minimize2 className='size-3.5' />
                ) : (
                  <Maximize2 className='size-3.5' />
                )}
                {t(cover ? 'Xixing-Contain' : 'Xixing-Cover')}
              </Button>
            )}
            <Button
              size='sm'
              variant='outline'
              onClick={() => setNonce((n) => n + 1)}
            >
              <RotateCw className='size-3.5' />
              {t('Xixing-Reload')}
            </Button>
          </>
        }
      />
      <div
        ref={boxRef}
        className='min-h-0 flex-1 overflow-hidden rounded-lg border border-border/60 bg-[#241c4e]'
      >
        <iframe
          key={`${nonce}-${cover ? 'cover' : 'contain'}`}
          title={t('xixing')}
          src={`${GAME_SRC}?fit=${cover ? 'cover' : 'contain'}`}
          className='size-full border-0'
          allow='autoplay; fullscreen'
        />
      </div>
    </div>
  );
}

export const Component = XixingYunyouPage;
export default XixingYunyouPage;
