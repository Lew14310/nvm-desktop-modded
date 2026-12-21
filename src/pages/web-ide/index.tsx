/**
 * 网页版 IDE 页面：路由是 /项目名（别名优先，中文名直接进地址栏），
 * 页面铺满整个窗口，只给底部终端停靠区让位；标题同步成项目名。
 */
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';

import {
  useTerminalDock,
  useTerminalDockLayout,
} from '@/components/terminal-dock';
import { WebIdeWorkspace } from '@/components/web-ide-workspace';
import {
  baseName,
  decodePathname,
  decodeProjectParam,
  dockOverlayInset,
  idePathFor,
  projectLabel,
} from '@/lib/web-ide';
import { projectList } from '@/services/cmds';
import { getCurrent } from '@/services/api';
import { isTauriRuntime } from '@/services/pty';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; project: Nvmd.Project }
  | { status: 'missing' };

export const Component: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ projectName: string }>();
  const wanted = useMemo(
    () => decodeProjectParam(params.projectName).trim(),
    [params.projectName],
  );
  const { collapsed, termHeight } = useTerminalDockLayout();
  const { openTerminal, lockProject } = useTerminalDock();
  const [loaded, setLoaded] = useState<{
    key: string;
    state: LoadState;
  } | null>(null);
  // 没加载完 / 项目名变了都算加载中（不在 effect 里同步 setState）
  const state: LoadState = !wanted
    ? { status: 'missing' }
    : loaded?.key === wanted
      ? loaded.state
      : { status: 'loading' };

  // 项目解析出来后：底部终端锁定到本项目（只显示当前项目终端，不能切本地/加其它项目）
  const readyPath = state.status === 'ready' ? state.project.path : null;
  const readyName = state.status === 'ready' ? projectLabel(state.project) : '';
  useEffect(() => {
    if (!readyPath) return;
    lockProject(readyPath);
    openTerminal({ path: readyPath, name: readyName });
    // 离开 IDE 页面解除锁定，恢复本地与其它项目终端标签
    return () => lockProject(null);
  }, [readyPath, readyName, openTerminal, lockProject]);

  // 地址栏 + 标题：进来写成 /项目名，离开还原；浏览器后退回到上一页
  useEffect(() => {
    if (!wanted) return;
    const previousTitle = document.title;
    document.title = wanted;
    // 桌面端独立窗口：同步原生窗口标题
    if (isTauriRuntime()) {
      void getCurrent()
        .setTitle(wanted)
        .catch(() => {});
    }
    const targetPath = idePathFor(wanted);
    if (decodePathname(window.location.pathname) !== `/${wanted}`) {
      try {
        window.history.pushState({ nvmdWebIde: true }, '', targetPath);
      } catch {
        /* 自定义协议等环境不允许改地址栏时忽略，页面照常工作 */
      }
    }
    const onPopState = () => {
      navigate('/projects');
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      document.title = previousTitle;
      if (isTauriRuntime()) {
        void getCurrent()
          .setTitle(previousTitle)
          .catch(() => {});
      }
      // 离开 IDE 后别在地址栏留下一个没有项目可开的 /项目名
      if (decodePathname(window.location.pathname) === `/${wanted}`) {
        try {
          window.history.replaceState(null, '', '/');
        } catch {
          /* 同上 */
        }
      }
    };
  }, [navigate, wanted]);

  // 地址栏里只有项目名：从项目列表里按 别名 / 名称 / 目录名 反查真实路径
  useEffect(() => {
    let alive = true;
    if (!wanted) return;
    void projectList()
      .then((items) => {
        if (!alive) return;
        const list = Array.isArray(items) ? items : [];
        const match =
          list.find((item) => projectLabel(item) === wanted) ??
          list.find((item) => item.name === wanted) ??
          list.find((item) => baseName(item.path) === wanted);
        setLoaded({
          key: wanted,
          state: match
            ? { status: 'ready', project: match }
            : { status: 'missing' },
        });
      })
      .catch(() => {
        if (alive) setLoaded({ key: wanted, state: { status: 'missing' } });
      });
    return () => {
      alive = false;
    };
  }, [wanted]);

  // 入场动画只放行到工作区出现后 1.4 秒：窗口还没拿到焦点时不被 is-idle 暂停，避免主区域停在透明帧
  useEffect(() => {
    const rootEl = document.querySelector('.nvmd-ide-root');
    if (!rootEl) return;
    rootEl.classList.add('is-enter');
    if (state.status !== 'ready') {
      return () => rootEl.classList.remove('is-enter');
    }
    const timer = window.setTimeout(() => {
      rootEl.classList.remove('is-enter');
    }, 1400);
    return () => {
      window.clearTimeout(timer);
      rootEl.classList.remove('is-enter');
    };
  }, [state.status]);

  const style = {
    '--nvmd-ide-bottom': `${dockOverlayInset(collapsed, termHeight)}px`,
  } as CSSProperties;

  return (
    <div className='nvmd-ide-root' style={style}>
      {state.status === 'loading' && (
        <div className='nvmd-ide-loading' role='status'>
          <LoaderCircle className='size-5 animate-spin' aria-hidden='true' />
          <span>{t('WebIde-Loading')}</span>
        </div>
      )}
      {state.status === 'missing' && (
        <div className='nvmd-ide-missing'>
          <p>{t('WebIde-Project-Missing')}</p>
          <span>{wanted}</span>
          <button
            type='button'
            className='nvmd-ide-action'
            onClick={() => navigate('/projects')}
          >
            <ArrowLeft aria-hidden='true' />
            <span>{t('WebIde-Back')}</span>
          </button>
        </div>
      )}
      {state.status === 'ready' && (
        <WebIdeWorkspace root={state.project.path} />
      )}
    </div>
  );
};
