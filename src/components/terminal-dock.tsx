import {
  ChevronDown,
  FolderGit2,
  Play,
  Plus,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type SetStateAction,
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
  /** 为同一项目再开一个独立终端标签（不传时复用已有项目终端） */
  newTab?: boolean;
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
  /** 锁定终端到某个项目（网页版 IDE 用）：只显示该项目终端，不能切到本地或其它项目；传 null 解除 */
  lockProject: (path: string | null) => void;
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
  /** 非空时终端只显示该项目的终端标签（其它标签与本地标签隐藏、不可切换） */
  lockedProjectPath: string | null;
  /** 终端正文高度（不含 40px 工具栏），网页 IDE 浮层据此给底部让位 */
  termHeight: number;
  setTermHeight: Dispatch<SetStateAction<number>>;
  selectTab: (id: string) => void;
  closeTab: (id: string) => void;
  openLocalTerminal: () => void;
  setCollapsed: (next: boolean) => void;
  registerRunner: (id: string, run: ((script: string) => void) | null) => void;
  /** 网页 IDE 顶部运行控件：跑项目脚本（复用/创建该项目终端） */
  runProjectScript: (path: string, name: string, script: string) => void;
  /** 停止某项目正在跑的脚本（发 Ctrl+C） */
  stopProjectScript: (path: string) => void;
  /** 正在运行脚本的项目路径集合（按项目终端标签聚合） */
  runningProjectPaths: ReadonlySet<string>;
  /** 面板把停止当前运行的回调交给坞（内部接线） */
  registerStopper: (id: string, stop: (() => void) | null) => void;
  /** 面板把运行状态同步给坞（内部接线） */
  markRunning: (id: string, running: boolean) => void;
};

const EMPTY_RUNNING_PATHS: ReadonlySet<string> = new Set();

const TerminalDockStateContext = createContext<TerminalDockStateValue | null>(
  null,
);

/**
 * 只读终端停靠区的布局状态：给需要避让底部终端的浮层（网页版 IDE）用。
 * 不在 Provider 内时按「终端收起」处理，不会抛错。
 */
export function useTerminalDockLayout() {
  const state = useContext(TerminalDockStateContext);
  return {
    collapsed: state?.collapsed ?? true,
    termHeight: state?.termHeight ?? 0,
    setCollapsed: state?.setCollapsed,
    runProjectScript: state?.runProjectScript,
    stopProjectScript: state?.stopProjectScript,
    runningProjectPaths: state?.runningProjectPaths ?? EMPTY_RUNNING_PATHS,
    openProjectTerminal: state?.openTerminal,
  };
}

const DEFAULT_TAB_ID = 'local-default';

const MIN_TERM_HEIGHT = 200;
const TERM_HEIGHT_KEY = 'nvmd.terminal.height';
const TERM_POS_KEY = 'nvmd.terminal.pos';
const TERM_FAB_POS_KEY = 'nvmd.terminal.fab.pos';
/** 拖动时终端浮窗距视口边缘的最小留白 */
const DOCK_EDGE_MARGIN = 8;

type DockOffset = { x: number; y: number };

function readDockOffset(key: string): DockOffset {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { x: 0, y: 0 };
    const parsed = JSON.parse(raw) as Partial<DockOffset> | null;
    if (
      parsed &&
      typeof parsed.x === 'number' &&
      Number.isFinite(parsed.x) &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.y)
    ) {
      return { x: Math.round(parsed.x), y: Math.round(parsed.y) };
    }
  } catch {
    /* 隐私模式 / 坏数据时回到默认位置 */
  }
  return { x: 0, y: 0 };
}

function readTermOffset(): DockOffset {
  return readDockOffset(TERM_POS_KEY);
}

function readFabOffset(): DockOffset {
  return readDockOffset(TERM_FAB_POS_KEY);
}

function defaultTermHeight() {
  if (typeof window === 'undefined') return 300;
  return Math.round(Math.min(340, Math.max(224, window.innerHeight * 0.38)));
}

function readTermHeight() {
  try {
    const stored = Number(window.localStorage.getItem(TERM_HEIGHT_KEY));
    if (Number.isFinite(stored) && stored >= MIN_TERM_HEIGHT) {
      return Math.round(stored);
    }
  } catch {
    /* 隐私模式等不可写时退回默认高度 */
  }
  return defaultTermHeight();
}

/** 项目 / 标签的彩色标识，按路径哈希稳定取色。 */
const PROJECT_TONES: ReadonlyArray<readonly [string, string]> = [
  ['#34d399', '#0d9488'],
  ['#38bdf8', '#2563eb'],
  ['#a78bfa', '#7c3aed'],
  ['#fb7185', '#be123c'],
  ['#fbbf24', '#d97706'],
  ['#2dd4bf', '#0f766e'],
];

function toneFor(text: string) {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) | 0;
  }
  const tone =
    PROJECT_TONES[Math.abs(hash) % PROJECT_TONES.length] ?? PROJECT_TONES[0];
  return { from: tone[0], to: tone[1] };
}

function baseName(path: string) {
  return (
    path
      .split(/[\\/]+/)
      .filter(Boolean)
      .at(-1) ?? path
  );
}

/** 项目副标题：目录名与名称重复时不再重复展示，只有别名等不同信息才补充目录名。 */
function projectSubtitle(path: string, label: string) {
  const base = baseName(path);
  return base.toLowerCase() === label.toLowerCase() ? null : base;
}

export function TerminalDockProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [tabs, setTabs] = useState<TerminalTab[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  // 终端默认收起隐藏，只在右下角保留角标入口，点击后再展开
  const [collapsed, setCollapsedState] = useState(true);
  const [opened, setOpened] = useState(false);
  const [homePath, setHomePath] = useState<string | null>(null);
  const [lockedProjectPath, setLockedProjectPath] = useState<string | null>(
    null,
  );
  const lockProject = useCallback((path: string | null) => {
    setLockedProjectPath(path);
  }, []);
  // 终端正文高度（不含 40px 工具栏），放在 Provider 里：网页 IDE 浮层也要读它让位
  const [termHeight, setTermHeight] = useState(readTermHeight);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        TERM_HEIGHT_KEY,
        String(Math.round(termHeight)),
      );
    } catch {
      /* 忽略持久化失败 */
    }
  }, [termHeight]);
  const setCollapsed = useCallback((next: boolean) => {
    if (!next) setOpened(true);
    setCollapsedState(next);
  }, []);
  const runnersRef = useRef(new Map<string, (script: string) => void>());
  const pendingRunsRef = useRef(new Map<string, string>());
  const stoppersRef = useRef(new Map<string, () => void>());
  const [runningTabs, setRunningTabs] = useState<Record<string, boolean>>({});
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

  const registerStopper = useCallback(
    (id: string, stop: (() => void) | null) => {
      if (!stop) stoppersRef.current.delete(id);
      else stoppersRef.current.set(id, stop);
    },
    [],
  );

  const markRunning = useCallback((id: string, running: boolean) => {
    setRunningTabs((previous) => {
      if (Boolean(previous[id]) === running) return previous;
      if (!running) {
        const next = { ...previous };
        delete next[id];
        return next;
      }
      return { ...previous, [id]: true };
    });
  }, []);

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
      const sameProjectTabs = tabsRef.current.filter((tab) => tab.key === key);
      const existing = request.newTab ? undefined : sameProjectTabs[0];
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
      // 第一个标签沿用固定 key 当 id；同一项目再开终端时用唯一 id，key 仍按项目聚合（锁定/运行状态）
      const id =
        sameProjectTabs.length === 0
          ? key
          : `${key}#${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      const label =
        sameProjectTabs.length === 0
          ? request.name
          : `${request.name} #${sameProjectTabs.length + 1}`;
      updateTabs((previous) => [
        ...previous,
        { ...request, name: label, id, key, lastScript: request.script },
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
        name: count > 0 ? `${label} ${count + 1}` : label,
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
      stoppersRef.current.delete(id);
      setRunningTabs((previous) => {
        if (!(id in previous)) return previous;
        const next = { ...previous };
        delete next[id];
        return next;
      });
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

  const runProjectScript = useCallback(
    (path: string, name: string, script: string) => {
      openTerminal({ path, name, script });
    },
    [openTerminal],
  );

  const stopProjectScript = useCallback((path: string) => {
    for (const tab of tabsRef.current) {
      if (tab.key === `project:${path}`) stoppersRef.current.get(tab.id)?.();
    }
  }, []);

  const runningProjectPaths = useMemo(() => {
    const paths = new Set<string>();
    for (const tab of tabs) {
      if (tab.key.startsWith('project:') && runningTabs[tab.id]) {
        paths.add(tab.path);
      }
    }
    return paths;
  }, [tabs, runningTabs]);

  const value = useMemo(
    () => ({ openTerminal, lockProject }),
    [openTerminal, lockProject],
  );
  const state = useMemo(
    () => ({
      openTerminal,
      lockProject,
      openLocalTerminal,
      tabs,
      activeId,
      collapsed,
      opened,
      homePath,
      lockedProjectPath,
      termHeight,
      setTermHeight,
      selectTab: setActiveId,
      closeTab,
      setCollapsed,
      registerRunner,
      registerStopper,
      markRunning,
      runProjectScript,
      stopProjectScript,
      runningProjectPaths,
    }),
    [
      openTerminal,
      lockProject,
      openLocalTerminal,
      tabs,
      activeId,
      collapsed,
      opened,
      homePath,
      lockedProjectPath,
      termHeight,
      closeTab,
      setCollapsed,
      registerRunner,
      registerStopper,
      markRunning,
      runProjectScript,
      stopProjectScript,
      runningProjectPaths,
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
export function TerminalDock({ docked = false }: { docked?: boolean }) {
  const state = useContext(TerminalDockStateContext);
  if (!state) return null;
  return <TerminalDockView state={state} docked={docked} />;
}

function TerminalDockView({
  state,
  docked,
}: {
  state: TerminalDockStateValue;
  docked: boolean;
}) {
  const { t } = useTranslation();
  const {
    tabs,
    activeId,
    collapsed,
    opened,
    homePath,
    lockedProjectPath,
    termHeight,
    setTermHeight,
    selectTab,
    closeTab,
    openTerminal,
    openLocalTerminal,
    setCollapsed,
    registerRunner,
    registerStopper,
    markRunning,
  } = state;

  // 锁定项目时只显示该项目的终端标签：其它终端仍挂在后台继续跑，只是隐藏且不可切换
  const lockedKey = lockedProjectPath ? `project:${lockedProjectPath}` : null;
  const visibleTabs = lockedKey
    ? tabs.filter((tab) => tab.key === lockedKey)
    : tabs;
  const visibleActiveId = lockedKey
    ? (visibleTabs.find((tab) => tab.id === activeId)?.id ??
      visibleTabs[0]?.id ??
      null)
    : activeId;
  const activeTab =
    visibleTabs.find((tab) => tab.id === visibleActiveId) ?? null;
  const activePath = activeTab?.path ?? '';
  /** 本地终端（默认终端）：左侧列出所有项目；项目终端则列出该项目 scripts */
  const isLocal = !!activeTab && activeTab.path === homePath;

  const [projects, setProjects] = useState<Nvmd.Project[]>([]);
  const [scriptData, setScriptData] = useState<{
    path: string;
    items: Nvmd.ProjectScript[];
  } | null>(null);

  // 终端高度可拖动顶部横杠调整，最低 200px（状态存在 Provider，见上）
  const dockRef = useRef<HTMLDivElement>(null);
  const [resizing, setResizing] = useState(false);
  const [offset, setOffset] = useState<DockOffset>(readTermOffset);
  const [moving, setMoving] = useState(false);
  const offsetRef = useRef(offset);
  const moveRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    rect: DOMRect;
  } | null>(null);
  // 右下角收起胶囊也能拖动换位置，单独记住偏移量
  const fabRef = useRef<HTMLButtonElement>(null);
  const [fabOffset, setFabOffset] = useState<DockOffset>(readFabOffset);
  const [fabMoving, setFabMoving] = useState(false);
  const fabOffsetRef = useRef(fabOffset);
  const fabDragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    rect: DOMRect;
    moved: boolean;
  } | null>(null);
  const fabSuppressClickRef = useRef(false);
  const heightRef = useRef(termHeight);
  const dragRef = useRef<{
    startY: number;
    startHeight: number;
    max: number;
  } | null>(null);

  useEffect(() => {
    heightRef.current = termHeight;
  }, [termHeight]);

  useEffect(() => {
    offsetRef.current = offset;
  }, [offset]);

  useEffect(() => {
    fabOffsetRef.current = fabOffset;
  }, [fabOffset]);

  // 拖动工具栏空白处移动终端浮窗位置，限制在视口内并落 localStorage
  const onMoveStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    // 项目内（Web IDE）终端固定贴底，不允许拖动浮窗，只保留顶部横杠调高度
    if (docked) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(
        'button, [role="tab"], input, textarea, select, a, .nvmd-terminal-resize',
      )
    ) {
      return;
    }
    const dock = dockRef.current;
    if (!dock || collapsed) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    moveRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: offsetRef.current.x,
      originY: offsetRef.current.y,
      rect: dock.getBoundingClientRect(),
    };
    setMoving(true);
  };

  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = moveRef.current;
    if (!drag) return;
    const minDx = DOCK_EDGE_MARGIN - drag.rect.left;
    const maxDx = Math.max(
      minDx,
      window.innerWidth - DOCK_EDGE_MARGIN - drag.rect.right,
    );
    const minDy = DOCK_EDGE_MARGIN - drag.rect.top;
    const maxDy = Math.max(
      minDy,
      window.innerHeight - DOCK_EDGE_MARGIN - drag.rect.bottom,
    );
    const dx = Math.max(minDx, Math.min(maxDx, event.clientX - drag.startX));
    const dy = Math.max(minDy, Math.min(maxDy, event.clientY - drag.startY));
    const next = {
      x: Math.round(drag.originX + dx),
      y: Math.round(drag.originY + dy),
    };
    if (next.x === offsetRef.current.x && next.y === offsetRef.current.y) {
      return;
    }
    offsetRef.current = next;
    setOffset(next);
  };

  const persistOffset = (key: string, next: DockOffset) => {
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* 忽略持久化失败 */
    }
  };

  const onMoveEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!moveRef.current) return;
    moveRef.current = null;
    setMoving(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    persistOffset(TERM_POS_KEY, offsetRef.current);
  };

  // 窗口缩放或终端高度变化后把浮窗拉回视口内
  useEffect(() => {
    if (collapsed) return;
    const clamp = () => {
      const dock = dockRef.current;
      if (!dock) return;
      const rect = dock.getBoundingClientRect();
      const current = offsetRef.current;
      const baseLeft = rect.left - current.x;
      const baseTop = rect.top - current.y;
      const minX = DOCK_EDGE_MARGIN - baseLeft;
      const maxX = Math.max(
        minX,
        window.innerWidth - DOCK_EDGE_MARGIN - (baseLeft + rect.width),
      );
      const minY = DOCK_EDGE_MARGIN - baseTop;
      const maxY = Math.max(
        minY,
        window.innerHeight - DOCK_EDGE_MARGIN - (baseTop + rect.height),
      );
      const next = {
        x: Math.round(Math.max(minX, Math.min(maxX, current.x))),
        y: Math.round(Math.max(minY, Math.min(maxY, current.y))),
      };
      if (next.x === current.x && next.y === current.y) return;
      offsetRef.current = next;
      setOffset(next);
      persistOffset(TERM_POS_KEY, next);
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [collapsed, termHeight]);

  // 收起胶囊拖动：跟手移动、限制在视口内；松手后区分拖拽与点击
  const onFabPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const fab = fabRef.current;
    if (!fab) return;
    fabSuppressClickRef.current = false;
    fabDragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: fabOffsetRef.current.x,
      originY: fabOffsetRef.current.y,
      rect: fab.getBoundingClientRect(),
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onFabPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = fabDragRef.current;
    if (!drag) return;
    const rawDx = event.clientX - drag.startX;
    const rawDy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(rawDx, rawDy) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      setFabMoving(true);
    }
    event.preventDefault();
    const minDx = DOCK_EDGE_MARGIN - drag.rect.left;
    const maxDx = Math.max(
      minDx,
      window.innerWidth - DOCK_EDGE_MARGIN - drag.rect.right,
    );
    const minDy = DOCK_EDGE_MARGIN - drag.rect.top;
    const maxDy = Math.max(
      minDy,
      window.innerHeight - DOCK_EDGE_MARGIN - drag.rect.bottom,
    );
    const dx = Math.max(minDx, Math.min(maxDx, rawDx));
    const dy = Math.max(minDy, Math.min(maxDy, rawDy));
    const next = {
      x: Math.round(drag.originX + dx),
      y: Math.round(drag.originY + dy),
    };
    if (
      next.x === fabOffsetRef.current.x &&
      next.y === fabOffsetRef.current.y
    ) {
      return;
    }
    fabOffsetRef.current = next;
    setFabOffset(next);
  };

  const finishFabDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = fabDragRef.current;
    if (!drag) return;
    fabDragRef.current = null;
    setFabMoving(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag.moved) {
      fabSuppressClickRef.current = true;
      persistOffset(TERM_FAB_POS_KEY, fabOffsetRef.current);
    }
  };

  // 窗口缩放后把收起胶囊拉回可视区域
  useEffect(() => {
    if (!collapsed) return;
    const clamp = () => {
      const fab = fabRef.current;
      if (!fab) return;
      const rect = fab.getBoundingClientRect();
      const current = fabOffsetRef.current;
      const baseLeft = rect.left - current.x;
      const baseTop = rect.top - current.y;
      const minX = DOCK_EDGE_MARGIN - baseLeft;
      const maxX = Math.max(
        minX,
        window.innerWidth - DOCK_EDGE_MARGIN - (baseLeft + rect.width),
      );
      const minY = DOCK_EDGE_MARGIN - baseTop;
      const maxY = Math.max(
        minY,
        window.innerHeight - DOCK_EDGE_MARGIN - (baseTop + rect.height),
      );
      const next = {
        x: Math.round(Math.max(minX, Math.min(maxX, current.x))),
        y: Math.round(Math.max(minY, Math.min(maxY, current.y))),
      };
      if (next.x === current.x && next.y === current.y) return;
      fabOffsetRef.current = next;
      setFabOffset(next);
      persistOffset(TERM_FAB_POS_KEY, next);
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [collapsed]);

  const maxTermHeight = useCallback(() => {
    const parentHeight =
      dockRef.current?.parentElement?.clientHeight ?? window.innerHeight;
    return Math.max(
      MIN_TERM_HEIGHT,
      Math.round(Math.min(window.innerHeight * 0.82, parentHeight - 96)),
    );
  }, []);

  const onResizeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      startY: event.clientY,
      startHeight: heightRef.current,
      max: maxTermHeight(),
    };
    setResizing(true);
  };

  const onResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const next = drag.startHeight + (drag.startY - event.clientY);
    setTermHeight(
      Math.round(Math.max(MIN_TERM_HEIGHT, Math.min(drag.max, next))),
    );
  };

  const onResizeEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onResizeKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const step = event.shiftKey ? 48 : 16;
    const delta = event.key === 'ArrowUp' ? step : -step;
    const max = maxTermHeight();
    setTermHeight((current) =>
      Math.round(Math.max(MIN_TERM_HEIGHT, Math.min(max, current + delta))),
    );
  };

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
  // 锁定项目但对应的项目终端还没建好时先不渲染，避免露出一排空工具栏
  if (lockedKey && !visibleTabs.length) return null;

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
        ref={dockRef}
        className={cn(
          'nvmd-terminal-dock',
          docked && 'is-docked',
          collapsed && 'is-collapsed',
          resizing && 'is-resizing',
          moving && 'is-dragging',
        )}
        style={
          {
            '--nvmd-term-h': `${termHeight}px`,
            '--nvmd-term-x': `${docked ? 0 : offset.x}px`,
            '--nvmd-term-y': `${docked ? 0 : offset.y}px`,
          } as CSSProperties
        }
        aria-hidden={collapsed}
      >
        <div
          className='nvmd-terminal-resize'
          role='separator'
          aria-orientation='horizontal'
          aria-label={t('Project-Terminal-Resize')}
          aria-valuemin={MIN_TERM_HEIGHT}
          aria-valuemax={maxTermHeight()}
          aria-valuenow={Math.round(termHeight)}
          tabIndex={collapsed ? -1 : 0}
          title={t('Project-Terminal-Resize')}
          onPointerDown={onResizeStart}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeEnd}
          onPointerCancel={onResizeEnd}
          onLostPointerCapture={onResizeEnd}
          onKeyDown={onResizeKey}
        >
          <span className='nvmd-terminal-resize-grip' aria-hidden='true' />
        </div>
        <div
          className='nvmd-terminal-toolbar'
          onPointerDown={onMoveStart}
          onPointerMove={onMove}
          onPointerUp={onMoveEnd}
          onPointerCancel={onMoveEnd}
          onLostPointerCapture={onMoveEnd}
        >
          <div
            className='nvmd-terminal-title'
            title={t('Project-Terminal-Drag')}
          >
            <span className='nvmd-terminal-mark' aria-hidden='true'>
              <TerminalIcon className='size-3' />
            </span>
            <span className='nvmd-terminal-title-text'>
              {t('Project-Terminal')}
            </span>
          </div>
          <div
            className='nvmd-terminal-tabs'
            role='tablist'
            aria-label={t('Project-Terminal')}
          >
            {visibleTabs.map((tab) => {
              const label = tab.lastScript
                ? `${tab.name} · ${tab.lastScript}`
                : tab.name;
              const selected = tab.id === visibleActiveId;
              const tone = toneFor(tab.path);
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
                  <span
                    className='nvmd-terminal-tab-dot'
                    style={{
                      background: `linear-gradient(135deg, ${tone.from}, ${tone.to})`,
                      boxShadow: selected ? `0 0 9px ${tone.from}` : undefined,
                    }}
                    aria-hidden='true'
                  />
                  <span className='nvmd-terminal-tab-name'>{tab.name}</span>
                  {tab.lastScript && (
                    <span className='nvmd-terminal-tab-script'>
                      {tab.lastScript}
                    </span>
                  )}
                  {!tab.persistent &&
                    (!lockedKey || visibleTabs.length > 1) && (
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
            {/* 锁定项目（网页版 IDE）时新建的是同一项目的另一个终端标签 */}
            <button
              type='button'
              className='nvmd-terminal-new'
              title={t('Project-Terminal-New')}
              aria-label={t('Project-Terminal-New')}
              onClick={() => {
                if (lockedKey && lockedProjectPath) {
                  openTerminal({
                    path: lockedProjectPath,
                    name: baseName(lockedProjectPath),
                    newTab: true,
                  });
                } else {
                  openLocalTerminal();
                }
              }}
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
              {isLocal ? (
                <FolderGit2 aria-hidden='true' />
              ) : (
                <Play aria-hidden='true' />
              )}
              <span>
                {t(
                  isLocal
                    ? 'Project-Terminal-Projects'
                    : 'Project-Terminal-Scripts',
                )}
              </span>
              <span className='nvmd-terminal-side-count'>
                {isLocal ? visibleProjects.length : scripts.length}
              </span>
            </div>
            <div className='nvmd-terminal-side-list'>
              {isLocal ? (
                visibleProjects.length ? (
                  visibleProjects.map((project, index) => {
                    const label = project.alias || project.name;
                    const subtitle = projectSubtitle(project.path, label);
                    const tone = toneFor(project.path);
                    return (
                      <button
                        key={`${project.path}:${label}:${index}`}
                        type='button'
                        className='nvmd-terminal-side-item'
                        title={project.path}
                        onClick={() => openProject(project)}
                      >
                        <span
                          className='nvmd-terminal-side-avatar'
                          style={{
                            background: `linear-gradient(135deg, ${tone.from}, ${tone.to})`,
                          }}
                          aria-hidden='true'
                        >
                          {Array.from(label)[0]?.toUpperCase() ?? '·'}
                        </span>
                        <span className='nvmd-terminal-side-body'>
                          <span className='nvmd-terminal-side-name'>
                            {label}
                          </span>
                          {subtitle && (
                            <span className='nvmd-terminal-side-sub'>
                              {subtitle}
                            </span>
                          )}
                        </span>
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
                    <span
                      className='nvmd-terminal-side-icon'
                      aria-hidden='true'
                    >
                      <Play className='size-2.5' fill='currentColor' />
                    </span>
                    <span className='nvmd-terminal-side-body'>
                      <span className='nvmd-terminal-side-name'>
                        {item.name}
                      </span>
                      <span className='nvmd-terminal-side-command'>
                        {item.script}
                      </span>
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
                  active={tab.id === visibleActiveId}
                  focused={!collapsed && tab.id === visibleActiveId}
                  closable={!tab.persistent}
                  onClose={() => closeTab(tab.id)}
                  onRunnerChange={(run) => registerRunner(tab.id, run)}
                  onRunningChange={(running) => markRunning(tab.id, running)}
                  onStopChange={(stop) => registerStopper(tab.id, stop)}
                />
              ))}
          </div>
        </div>
      </div>
      {collapsed && (
        <button
          ref={fabRef}
          type='button'
          className={cn('nvmd-terminal-fab', fabMoving && 'is-dragging')}
          style={
            {
              '--nvmd-fab-x': `${fabOffset.x}px`,
              '--nvmd-fab-y': `${fabOffset.y}px`,
            } as CSSProperties
          }
          title={t('Project-Terminal-Expand')}
          aria-label={t('Project-Terminal-Expand')}
          onPointerDown={onFabPointerDown}
          onPointerMove={onFabPointerMove}
          onPointerUp={finishFabDrag}
          onPointerCancel={finishFabDrag}
          onLostPointerCapture={finishFabDrag}
          onClick={(event) => {
            if (fabSuppressClickRef.current) {
              fabSuppressClickRef.current = false;
              event.preventDefault();
              return;
            }
            setCollapsed(false);
          }}
        >
          <span className='nvmd-terminal-fab-icon' aria-hidden='true'>
            <TerminalIcon className='size-4' />
          </span>
          <span className='nvmd-terminal-fab-label'>
            {t('Project-Terminal')}
          </span>
          {visibleTabs.length > 1 && (
            <span className='nvmd-terminal-fab-count'>
              {visibleTabs.length}
            </span>
          )}
        </button>
      )}
    </>
  );
}
