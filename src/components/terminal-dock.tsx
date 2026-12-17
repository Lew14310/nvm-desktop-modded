import { ChevronDown, Plus, Terminal as TerminalIcon, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { ptyHome, ptyKillAll } from '@/services/pty';
import { projectList, projectScripts } from '@/services/cmds';
import { TerminalPanel } from './terminal-panel';

export type TerminalRequest = {
  path: string;
  name: string;
  script?: string;
};

type TerminalTab = TerminalRequest & {
  id: string;
  key: string;
  persistent?: boolean;
  /** 最近一次运行的脚本，只用于标签/侧栏高亮；`script` 仅作首次启动用 */
  lastScript?: string;
};

type TerminalDockContextValue = {
  openTerminal: (request: TerminalRequest) => void;
};

const TerminalDockContext = createContext<TerminalDockContextValue | null>(
  null,
);

export function useTerminalDock() {
  const value = useContext(TerminalDockContext);
  if (!value) {
    throw new Error('useTerminalDock must be used inside TerminalDockProvider');
  }
  return value;
}

type TerminalDockStateValue = TerminalDockContextValue & {
  tabs: TerminalTab[];
  activeId: string | null;
  collapsed: boolean;
  /** 首次展开前保持 false，避免终端面板在后台空跑 shell */
  opened: boolean;
  homePath: string | null;
  selectTab: (id: string) => void;
  closeTab: (id: string) => void;
  openLocalTerminal: () => void;
  setCollapsed: (next: boolean) => void;
  registerRunner: (id: string, run: ((script: string) => void) | null) => void;
};

const TerminalDockStateContext = createContext<TerminalDockStateValue | null>(
  null,
);

const DEFAULT_TAB_ID = 'local-default';

export function TerminalDockProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [tabs, setTabs] = useState<TerminalTab[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  // 终端默认收起隐藏，只在右下角保留角标入口，点击后再展开
  const [collapsed, setCollapsedState] = useState(true);
  const [opened, setOpened] = useState(false);
  const [homePath, setHomePath] = useState<string | null>(null);
  const setCollapsed = useCallback((next: boolean) => {
    if (!next) setOpened(true);
    setCollapsedState(next);
  }, []);
  const runnersRef = useRef(new Map<string, (script: string) => void>());
  const pendingRunsRef = useRef(new Map<string, string>());
  const tabsRef = useRef<TerminalTab[]>([]);
  // 标签增删同步写入 ref：连续快速点击时每次都能基于最新列表判断，不会重复建标签
  const updateTabs = useCallback(
    (updater: (previous: TerminalTab[]) => TerminalTab[]) => {
      const next = updater(tabsRef.current);
      if (next === tabsRef.current) return;
      tabsRef.current = next;
      setTabs(next);
    },
    [],
  );

  const registerRunner = useCallback(
    (id: string, run: ((script: string) => void) | null) => {
      if (!run) {
        runnersRef.current.delete(id);
        return;
      }
      runnersRef.current.set(id, run);
      const pending = pendingRunsRef.current.get(id);
      if (pending !== undefined) {
        pendingRunsRef.current.delete(id);
        run(pending);
      }
    },
    [],
  );

  useEffect(() => {
    const stopAll = () => {
      void ptyKillAll();
    };
    window.addEventListener('beforeunload', stopAll);
    window.addEventListener('pagehide', stopAll);
    return () => {
      window.removeEventListener('beforeunload', stopAll);
      window.removeEventListener('pagehide', stopAll);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void ptyHome()
      .then((path) => {
        if (cancelled) return;
        setHomePath(path);
        updateTabs((previous) =>
          previous.some((tab) => tab.key === 'local:default')
            ? previous
            : [
                {
                  id: DEFAULT_TAB_ID,
                  key: 'local:default',
                  path,
                  name: t('Project-Terminal-Local'),
                  persistent: true,
                },
                ...previous,
              ],
        );
        setActiveId((current) => current ?? DEFAULT_TAB_ID);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [t, updateTabs]);

  const openTerminal = useCallback(
    (request: TerminalRequest) => {
      const key = `project:${request.path}`;
      const existing = tabsRef.current.find((tab) => tab.key === key);
      setCollapsed(false);
      if (existing) {
        setActiveId(existing.id);
        if (request.script) {
          const script = request.script;
          updateTabs((previous) =>
            previous.map((tab) =>
              tab.id === existing.id ? { ...tab, lastScript: script } : tab,
            ),
          );
          const runner = runnersRef.current.get(existing.id);
          if (runner) runner(script);
          else pendingRunsRef.current.set(existing.id, script);
        }
        return;
      }
      // 用固定的项目 key 当 id：并发或连点时也只可能落成一个标签
      const id = key;
      updateTabs((previous) => [
        ...previous,
        { ...request, id, key, lastScript: request.script },
      ]);
      setActiveId(id);
    },
    [setCollapsed, updateTabs],
  );

  const openLocalTerminal = useCallback(() => {
    if (!homePath) return;
    const count = tabsRef.current.filter((tab) =>
      tab.key.startsWith('local:'),
    ).length;
    const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const label = t('Project-Terminal-Local');
    updateTabs((previous) => [
      ...previous,
      {
        id,
        key: `local:${id}`,
        path: homePath,
        name: count > 1 ? `${label} ${count + 1}` : label,
      },
    ]);
    setActiveId(id);
    setCollapsed(false);
  }, [homePath, setCollapsed, t, updateTabs]);

  const closeTab = useCallback(
    (id: string) => {
      const current = tabsRef.current;
      const target = current.find((tab) => tab.id === id);
      if (!target || target.persistent) return;
      const index = current.findIndex((tab) => tab.id === id);
      runnersRef.current.delete(id);
      pendingRunsRef.current.delete(id);
      const next = current.filter((tab) => tab.id !== id);
      updateTabs(() => next);
      setActiveId((currentActive) =>
        currentActive === id
          ? next.length
            ? next[Math.min(index, next.length - 1)]!.id
            : null
          : currentActive,
      );
    },
    [updateTabs],
  );

  const value = useMemo(() => ({ openTerminal }), [openTerminal]);
  const state = useMemo(
    () => ({
      openTerminal,
      openLocalTerminal,
      tabs,
      activeId,
      collapsed,
      opened,
      homePath,
      selectTab: setActiveId,
      closeTab,
      setCollapsed,
      registerRunner,
    }),
    [
      openTerminal,
      openLocalTerminal,
      tabs,
      activeId,
      collapsed,
      opened,
      homePath,
      closeTab,
      setCollapsed,
      registerRunner,
    ],
  );

  return (
    <TerminalDockContext.Provider value={value}>
      <TerminalDockStateContext.Provider value={state}>
        {children}
      </TerminalDockStateContext.Provider>
    </TerminalDockContext.Provider>
  );
}

/** 常驻应用底部的多标签终端，挂载在内容区外层，切换页面不销毁。 */
export function TerminalDock() {
  const state = useContext(TerminalDockStateContext);
  if (!state) return null;
  return <TerminalDockView state={state} />;
}

function TerminalDockView({ state }: { state: TerminalDockStateValue }) {
  const { t } = useTranslation();
  const {
    tabs,
    activeId,
    collapsed,
    opened,
    homePath,
    selectTab,
    closeTab,
    openTerminal,
    openLocalTerminal,
    setCollapsed,
    registerRunner,
  } = state;

  const activeTab = tabs.find((tab) => tab.id === activeId) ?? null;
  const activePath = activeTab?.path ?? '';
  /** 本地终端（默认终端）：左侧列出所有项目；项目终端则列出该项目 scripts */
  const isLocal = !!activeTab && activeTab.path === homePath;

  const [projects, setProjects] = useState<Nvmd.Project[]>([]);
  const [scriptData, setScriptData] = useState<{
    path: string;
    items: Nvmd.ProjectScript[];
  } | null>(null);

  useEffect(() => {
    if (!isLocal || !activePath) return;
    let alive = true;
    void projectList()
      .then((items) => {
        if (alive && Array.isArray(items)) setProjects(items);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isLocal, activePath]);

  useEffect(() => {
    if (isLocal || !activePath) return;
    let alive = true;
    void projectScripts(activePath)
      .then((items) => {
        if (!alive) return;
        setScriptData({
          path: activePath,
          items: Array.isArray(items) ? items : [],
        });
      })
      .catch(() => {
        if (alive) setScriptData({ path: activePath, items: [] });
      });
    return () => {
      alive = false;
    };
  }, [isLocal, activePath]);

  if (!tabs.length) return null;

  const scripts =
    !isLocal && scriptData?.path === activePath ? scriptData.items : [];
  // 与项目页保持一致，原样展示全部项目条目；同路径但别名不同的项目也各自保留
  const visibleProjects = projects;

  const openProject = (project: Nvmd.Project) => {
    openTerminal({
      path: project.path,
      name: project.alias || project.name,
    });
  };

  const runProjectScript = (item: Nvmd.ProjectScript) => {
    if (!activeTab) return;
    openTerminal({
      path: activeTab.path,
      name: activeTab.name,
      script: item.name,
    });
  };

  return (
    <>
      <div
        className={cn('nvmd-terminal-dock', collapsed && 'is-collapsed')}
        aria-hidden={collapsed}
      >
        <div className='nvmd-terminal-toolbar'>
          <div className='nvmd-terminal-title'>
            <TerminalIcon className='size-3.5' aria-hidden='true' />
            <span>{t('Project-Terminal')}</span>
          </div>
          <div
            className='nvmd-terminal-tabs'
            role='tablist'
            aria-label={t('Project-Terminal')}
          >
            {tabs.map((tab) => {
              const label = tab.lastScript
                ? `${tab.name} · ${tab.lastScript}`
                : tab.name;
              const selected = tab.id === activeId;
              return (
                <div
                  key={tab.id}
                  role='tab'
                  tabIndex={0}
                  aria-selected={selected}
                  title={tab.path}
                  className='nvmd-terminal-tab'
                  onClick={() => {
                    selectTab(tab.id);
                    setCollapsed(false);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      selectTab(tab.id);
                      setCollapsed(false);
                    }
                  }}
                >
                  <span className='nvmd-terminal-tab-name'>{label}</span>
                  {!tab.persistent && (
                    <button
                      type='button'
                      className='nvmd-terminal-tab-close'
                      title={t('Project-Terminal-Close')}
                      aria-label={`${t('Project-Terminal-Close')} ${label}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        closeTab(tab.id);
                      }}
                    >
                      <X className='size-2.5' />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type='button'
              className='nvmd-terminal-new'
              title={t('Project-Terminal-New')}
              aria-label={t('Project-Terminal-New')}
              onClick={openLocalTerminal}
            >
              <Plus className='size-3.5' />
            </button>
          </div>
          <div className='nvmd-terminal-toolbar-actions'>
            <button
              type='button'
              className='nvmd-terminal-tool'
              title={t('Project-Terminal-Collapse')}
              aria-label={t('Project-Terminal-Collapse')}
              onClick={() => setCollapsed(true)}
            >
              <ChevronDown className='size-3.5' />
            </button>
          </div>
        </div>
        <div className='nvmd-terminal-main'>
          <aside
            className='nvmd-terminal-side'
            aria-label={t(
              isLocal
                ? 'Project-Terminal-Projects'
                : 'Project-Terminal-Scripts',
            )}
          >
            <div className='nvmd-terminal-side-title'>
              {t(
                isLocal
                  ? 'Project-Terminal-Projects'
                  : 'Project-Terminal-Scripts',
              )}
            </div>
            <div className='nvmd-terminal-side-list'>
              {isLocal ? (
                visibleProjects.length ? (
                  visibleProjects.map((project, index) => {
                    const label = project.alias || project.name;
                    return (
                      <button
                        key={`${project.path}:${label}:${index}`}
                        type='button'
                        className='nvmd-terminal-side-item'
                        title={project.path}
                        onClick={() => openProject(project)}
                      >
                        <span className='nvmd-terminal-side-name'>{label}</span>
                      </button>
                    );
                  })
                ) : (
                  <p className='nvmd-terminal-side-empty'>
                    {t('Projects-Empty')}
                  </p>
                )
              ) : scripts.length ? (
                scripts.map((item) => (
                  <button
                    key={item.name}
                    type='button'
                    className='nvmd-terminal-side-item'
                    data-active={activeTab?.lastScript === item.name}
                    title={item.script}
                    onClick={() => runProjectScript(item)}
                  >
                    <span className='nvmd-terminal-side-name'>{item.name}</span>
                    <span className='nvmd-terminal-side-command'>
                      {item.script}
                    </span>
                  </button>
                ))
              ) : (
                <p className='nvmd-terminal-side-empty'>
                  {t('Project-Terminal-No-Scripts')}
                </p>
              )}
            </div>
          </aside>
          <div className='nvmd-terminal-stack'>
            {opened &&
              tabs.map((tab) => (
                <TerminalPanel
                  key={tab.id}
                  path={tab.path}
                  name={tab.name}
                  script={tab.script}
                  active={tab.id === activeId}
                  focused={!collapsed && tab.id === activeId}
                  closable={!tab.persistent}
                  onClose={() => closeTab(tab.id)}
                  onRunnerChange={(run) => registerRunner(tab.id, run)}
                />
              ))}
          </div>
        </div>
      </div>
      {collapsed && (
        <button
          type='button'
          className='nvmd-terminal-fab'
          title={t('Project-Terminal-Expand')}
          aria-label={t('Project-Terminal-Expand')}
          onClick={() => setCollapsed(false)}
        >
          <TerminalIcon className='size-4' />
          {tabs.length > 1 && (
            <span className='nvmd-terminal-fab-count'>{tabs.length}</span>
          )}
        </button>
      )}
    </>
  );
}
