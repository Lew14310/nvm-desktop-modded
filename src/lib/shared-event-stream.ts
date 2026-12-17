/**
 * 同源跨标签页共享 SSE：浏览器同源 HTTP/1.1 最多 6 条连接，
 * 每个标签页各开一条事件流（终端 / LSP / 桌面端桥）时，多开几个标签页就会把连接池占满，
 * 后续 EventSource 迟迟收不到 open → 前端报 stream timeout。
 *
 * 这里用 Web Locks 在标签页之间选主：只有 leader 标签页真正打开 EventSource，
 * 收到的帧经 BroadcastChannel 转发给其它标签页；leader 关闭 / 断线后由下一个标签页接任。
 * 不支持 BroadcastChannel / Web Locks 的环境退回本页独立 EventSource。
 */
export type SharedEventStreamOptions = {
  /** 同源 SSE 地址 */
  url: string;
  /** BroadcastChannel 与 Web Locks 的共用名称（同一端点必须一致） */
  name: string;
  /** 等待连接就绪的超时毫秒数，默认 4000 */
  timeoutMs?: number;
  /** 超时错误文案（沿用各模块原有文案） */
  timeoutMessage?: string;
  /** 连接不可用错误文案 */
  unavailableMessage?: string;
};

export type SharedEventStream = {
  /** 等待事件流可用（可能由其它标签页持有连接） */
  ensureReady: () => Promise<void>;
  /** 订阅原始 SSE message.data 帧 */
  subscribe: (listener: (data: string) => void) => () => void;
};

type ChannelMessage =
  | { type: 'frame'; data: string; from?: string }
  | { type: 'ready'; from?: string }
  | { type: 'reset'; from?: string }
  | { type: 'hello'; from?: string };

type Waiter = {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

function randomId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function getLockManager(): LockManager | null {
  if (typeof navigator === 'undefined') return null;
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  return locks ?? null;
}

export function createSharedEventStream(
  options: SharedEventStreamOptions,
): SharedEventStream {
  const {
    url,
    name,
    timeoutMs = 4000,
    timeoutMessage = 'stream timeout',
    unavailableMessage = 'stream backend unavailable',
  } = options;
  const tabId = randomId();
  const listeners = new Set<(data: string) => void>();

  let readyState: 'idle' | 'pending' | 'ready' = 'idle';
  let waiter: Waiter | null = null;
  let closed = false;

  let channel: BroadcastChannel | null = null;
  let canShare = false;
  if (typeof BroadcastChannel === 'function' && getLockManager()) {
    try {
      channel = new BroadcastChannel(name);
      canShare = true;
    } catch {
      channel = null;
      canShare = false;
    }
  }

  let electionRunning = false;
  let isLeader = false;
  let leaderOpen = false;
  let leaderSource: EventSource | null = null;
  let releaseLeadership: (() => void) | null = null;
  let leadershipEnd: 'failed' | 'dropped' | null = null;
  let retryDelay = 300;

  function emit(data: string) {
    for (const listener of listeners) {
      try {
        listener(data);
      } catch {
        // 单个订阅回调出错不影响其它订阅者
      }
    }
  }

  function post(message: ChannelMessage) {
    if (!channel) return;
    try {
      channel.postMessage(message);
    } catch {
      // 频道已关闭（页面卸载中）
    }
  }

  function markReady() {
    readyState = 'ready';
    if (!waiter) return;
    const current = waiter;
    waiter = null;
    clearTimeout(current.timer);
    current.resolve();
  }

  function rejectWaiter(error: Error) {
    const current = waiter;
    if (!current) {
      if (readyState === 'pending') readyState = 'idle';
      return;
    }
    waiter = null;
    clearTimeout(current.timer);
    if (!isLeader || !leaderOpen) readyState = 'idle';
    current.reject(error);
  }

  function createWaiter(): Waiter {
    if (waiter) return waiter;
    let resolveFn!: () => void;
    let rejectFn!: (error: Error) => void;
    const promise = new Promise<void>((resolve, reject) => {
      resolveFn = resolve;
      rejectFn = reject;
    });
    const entry: Waiter = {
      promise,
      resolve: resolveFn,
      reject: rejectFn,
      timer: setTimeout(() => {
        if (waiter !== entry) return;
        waiter = null;
        readyState = 'idle';
        if (isLeader && !leaderOpen) {
          leadershipEnd = 'failed';
          releaseLeadership?.();
        }
        rejectFn(new Error(timeoutMessage));
      }, timeoutMs),
    };
    waiter = entry;
    readyState = 'pending';
    return entry;
  }

  function startLeaderSource(): boolean {
    if (typeof EventSource === 'undefined') {
      rejectWaiter(new Error(unavailableMessage));
      return false;
    }
    let source: EventSource;
    try {
      source = new EventSource(url);
    } catch {
      rejectWaiter(new Error(unavailableMessage));
      return false;
    }
    leaderSource = source;
    leaderOpen = false;
    source.onopen = () => {
      if (leaderSource !== source) return;
      leaderOpen = true;
      retryDelay = 300;
      markReady();
      post({ type: 'ready', from: tabId });
    };
    source.onmessage = (message) => {
      if (leaderSource !== source) return;
      if (typeof message.data !== 'string') return;
      emit(message.data);
      post({ type: 'frame', data: message.data, from: tabId });
    };
    source.onerror = () => {
      if (leaderSource !== source) return;
      if (!leaderOpen) {
        // 还没连上就失败：报后端不可用，并释放 leader 让队列里的下一个标签页尝试
        leadershipEnd = 'failed';
        rejectWaiter(new Error(unavailableMessage));
        releaseLeadership?.();
        return;
      }
      if (source.readyState === 2) {
        // EventSource 已进入 CLOSED（不再自动重连）：释放 leader，退避后重新选主
        leadershipEnd = 'dropped';
        readyState = 'idle';
        post({ type: 'reset', from: tabId });
        releaseLeadership?.();
      }
    };
    return true;
  }

  function acquireLeadership(): Promise<void> {
    return new Promise<void>((resolveLock) => {
      let done = false;
      const release = () => {
        if (done) return;
        done = true;
        releaseLeadership = null;
        isLeader = false;
        leaderOpen = false;
        const source = leaderSource;
        leaderSource = null;
        if (source) {
          try {
            source.close();
          } catch {
            // 连接可能已关闭
          }
        }
        resolveLock();
      };
      releaseLeadership = release;
      isLeader = true;
      if (!startLeaderSource()) release();
    });
  }

  async function runElection() {
    if (electionRunning || closed) return;
    const locks = getLockManager();
    if (!locks) return;
    electionRunning = true;
    try {
      while (!closed) {
        leadershipEnd = null;
        try {
          await locks.request(name, { mode: 'exclusive' }, async () => {
            if (closed) return;
            await acquireLeadership();
          });
        } catch {
          // 锁请求被中断 / 不可用：结束本轮，下次 ensureReady 再试
          break;
        }
        if (closed) break;
        if (leadershipEnd === 'failed') break;
        const wait = retryDelay;
        retryDelay = Math.min(retryDelay * 2, 5000);
        await new Promise<void>((resolve) => setTimeout(resolve, wait));
      }
    } finally {
      electionRunning = false;
    }
  }

  // ---- 单页兜底（旧浏览器没有 Web Locks / BroadcastChannel） ----
  let localSource: EventSource | null = null;
  let localOpen = false;
  let localPending: Promise<void> | null = null;

  function ensureLocalReady(): Promise<void> {
    if (localOpen && localSource) return Promise.resolve();
    if (localPending) return localPending;
    if (typeof EventSource === 'undefined') {
      return Promise.reject(new Error(unavailableMessage));
    }
    localPending = new Promise<void>((resolve, reject) => {
      let source: EventSource | null = null;
      try {
        source = new EventSource(url);
      } catch {
        localPending = null;
        reject(new Error(unavailableMessage));
        return;
      }
      localSource = source;
      let settled = false;
      let connected = false;
      const active = source;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        localPending = null;
        try {
          active.close();
        } catch {
          // 忽略
        }
        if (localSource === active) localSource = null;
        reject(new Error(timeoutMessage));
      }, timeoutMs);
      active.onopen = () => {
        if (settled) return;
        settled = true;
        connected = true;
        localOpen = true;
        clearTimeout(timer);
        localPending = null;
        resolve();
      };
      active.onmessage = (message) => {
        if (typeof message.data === 'string') emit(message.data);
      };
      active.onerror = () => {
        if (!connected) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          localPending = null;
          try {
            active.close();
          } catch {
            // 忽略
          }
          if (localSource === active) localSource = null;
          reject(new Error(unavailableMessage));
          return;
        }
        // 连上后的断线交给 EventSource 自动重连，保持同一个连接避免重复占用连接池
      };
    });
    return localPending;
  }

  if (channel) {
    channel.onmessage = (event: MessageEvent<ChannelMessage>) => {
      const message = event.data;
      if (!message || typeof message !== 'object') return;
      if (message.from === tabId) return;
      if (message.type === 'frame' && typeof message.data === 'string') {
        emit(message.data);
        return;
      }
      if (message.type === 'ready') {
        markReady();
        return;
      }
      if (message.type === 'reset') {
        if (!isLeader && readyState === 'ready') readyState = 'idle';
        return;
      }
      if (message.type === 'hello') {
        if (isLeader && leaderOpen) post({ type: 'ready', from: tabId });
      }
    };
  }

  if (typeof window !== 'undefined') {
    // 持有连接的标签页关闭 / 刷新前通知其它标签页重置就绪状态，避免新终端输出落进无人接收的间隙
    window.addEventListener('pagehide', () => {
      if (isLeader) post({ type: 'reset', from: tabId });
    });
  }

  function ensureReady(): Promise<void> {
    if (readyState === 'ready') return Promise.resolve();
    if (closed) return Promise.reject(new Error(unavailableMessage));
    if (!canShare) return ensureLocalReady();
    const current = createWaiter();
    void runElection();
    post({ type: 'hello', from: tabId });
    return current.promise;
  }

  function subscribe(listener: (data: string) => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  const stream: SharedEventStream & { close: () => void } = {
    ensureReady,
    subscribe,
    close() {
      if (closed) return;
      closed = true;
      rejectWaiter(new Error(unavailableMessage));
      releaseLeadership?.();
      try {
        localSource?.close();
      } catch {
        // 忽略
      }
      localSource = null;
      localOpen = false;
      try {
        channel?.close();
      } catch {
        // 忽略
      }
      channel = null;
    },
  };
  return stream;
}
