/**
 * FeHelper 页面在 WebView2 / WKWebView 里的 chrome.* 兼容层。
 *
 * 扩展页面原本跑在 chrome-extension:// 里，能直接用 chrome.storage /
 * chrome.runtime / chrome.tabs。它们被 fhx 协议搬到普通网页后这些 API
 * 全部不存在，工具页会在启动时直接报错白屏。这里用 localStorage 顶上
 * storage，其余接口给安全空实现，让页面按“扩展没装后台服务”的降级路径
 * 正常渲染。由 Rust 侧的 fhx 协议注入到每个 HTML 的 <head> 之后。
 */
(() => {
  if (window.chrome && window.chrome.__fhShim) return;

  // 扩展根目录：页面都在 /<tool>/index.html，去掉最后两段即可
  const BASE = (() => {
    const segments = location.pathname.replace(/^\/+/, '').split('/');
    segments.pop();
    segments.pop();
    const prefix = segments.length ? `${segments.join('/')}/` : '';
    return `${location.protocol}//${location.host}/${prefix}`;
  })();

  const PREFIX = 'fh:';
  const store = () => window.localStorage;

  const readValue = (key) => {
    try {
      const raw = store().getItem(PREFIX + key);
      return raw === null ? undefined : JSON.parse(raw);
    } catch {
      return undefined;
    }
  };

  const writeValue = (key, value) => {
    try {
      store().setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* 配额满等异常不影响页面继续跑 */
    }
  };

  // chrome.* 的 Node 风格：给了回调就异步回调，没给就返回 Promise
  const settle = (cb, run) => {
    try {
      const value = run();
      if (typeof cb === 'function') {
        setTimeout(() => cb(value), 0);
        return undefined;
      }
      return Promise.resolve(value);
    } catch (error) {
      if (typeof cb === 'function') {
        setTimeout(() => cb(undefined), 0);
        return undefined;
      }
      return Promise.reject(error);
    }
  };

  const event = () => {
    const listeners = [];
    return {
      addListener: (fn) => {
        if (typeof fn === 'function' && !listeners.includes(fn)) listeners.push(fn);
      },
      removeListener: (fn) => {
        const index = listeners.indexOf(fn);
        if (index >= 0) listeners.splice(index, 1);
      },
      hasListener: (fn) => listeners.includes(fn),
      hasListeners: () => listeners.length > 0,
    };
  };

  const storageArea = {
    get(keys, cb) {
      return settle(cb, () => {
        const out = {};
        if (keys === null || keys === undefined) {
          for (let index = 0; index < store().length; index += 1) {
            const raw = store().key(index);
            if (!raw || !raw.startsWith(PREFIX)) continue;
            const key = raw.slice(PREFIX.length);
            out[key] = readValue(key);
          }
        } else if (typeof keys === 'string') {
          out[keys] = readValue(keys);
        } else if (Array.isArray(keys)) {
          keys.forEach((key) => {
            out[key] = readValue(key);
          });
        } else {
          Object.keys(keys).forEach((key) => {
            const value = readValue(key);
            out[key] = value === undefined ? keys[key] : value;
          });
        }
        return out;
      });
    },
    set(items, cb) {
      return settle(cb, () => {
        Object.keys(items).forEach((key) => writeValue(key, items[key]));
      });
    },
    remove(keys, cb) {
      return settle(cb, () => {
        (Array.isArray(keys) ? keys : [keys]).forEach((key) => {
          try {
            store().removeItem(PREFIX + key);
          } catch {
            /* ignore */
          }
        });
      });
    },
    clear(cb) {
      return settle(cb, () => {
        const doomed = [];
        for (let index = 0; index < store().length; index += 1) {
          const raw = store().key(index);
          if (raw && raw.startsWith(PREFIX)) doomed.push(raw);
        }
        doomed.forEach((raw) => {
          try {
            store().removeItem(raw);
          } catch {
            /* ignore */
          }
        });
      });
    },
    onChanged: event(),
  };

  const fakeTab = () => ({
    id: 1,
    windowId: 1,
    index: 0,
    active: true,
    highlighted: true,
    pinned: false,
    status: 'complete',
    title: document.title || 'FeHelper',
    url: 'about:blank',
  });

  const callbackOf = (args) => args.find((arg) => typeof arg === 'function');

  const runtime = {
    id: 'pkgccpejnmalmdinmhkkfafefagiiiad',
    lastError: undefined,
    getURL: (path) => BASE + String(path || '').replace(/^\/+/, ''),
    getManifest: () => ({
      manifest_version: 3,
      name: 'FeHelper',
      version: window.__FH_VERSION__ || '0',
      permissions: [],
    }),
    // 后台 service worker 不存在：回空对象，调用方的 if (resp) 分支自然跳过
    sendMessage: (message, ...rest) => settle(callbackOf(rest), () => ({})),
    sendNativeMessage: (message, ...rest) =>
      settle(callbackOf(rest), () => ({})),
    connect: () => ({
      name: 'fehelper',
      postMessage() {},
      disconnect() {},
      onMessage: event(),
      onDisconnect: event(),
    }),
    openOptionsPage: () => {},
    reload: () => location.reload(),
    setUninstallURL: () => {},
    onMessage: event(),
    onConnect: event(),
    onInstalled: event(),
    onStartup: event(),
    onSuspend: event(),
  };

  const tabs = {
    query(query, cb) {
      if (typeof query === 'function') {
        cb = query;
        query = {};
      }
      return settle(cb, () => [fakeTab()]);
    },
    create(props, cb) {
      return settle(cb, () => {
        if (props && props.url) window.open(props.url, '_blank', 'noopener');
        return fakeTab();
      });
    },
    sendMessage: (tabId, message, ...rest) =>
      settle(callbackOf(rest), () => ({})),
    captureVisibleTab: (windowId, options, cb) =>
      settle(typeof cb === 'function' ? cb : undefined, () => null),
    update: (tabId, props, cb) =>
      settle(typeof cb === 'function' ? cb : undefined, () => fakeTab()),
    remove: (tabIds, cb) =>
      settle(typeof cb === 'function' ? cb : undefined, () => undefined),
    onUpdated: event(),
    onActivated: event(),
  };

  const noop = (cb) => settle(typeof cb === 'function' ? cb : undefined, () => undefined);

  const chrome = window.chrome || {};
  Object.assign(chrome, {
    __fhShim: true,
    runtime,
    storage: {
      local: storageArea,
      sync: storageArea,
      session: storageArea,
      onChanged: event(),
    },
    tabs,
    windows: {
      create: (props, cb) => settle(cb, () => fakeTab()),
      getCurrent: (cb) => settle(cb, () => fakeTab()),
      onFocusChanged: event(),
    },
    notifications: {
      create: (id, options, cb) => {
        const done = typeof cb === 'function' ? cb : typeof options === 'function' ? options : undefined;
        return settle(done, () => 'fehelper-notification');
      },
      clear: (id, cb) => noop(cb),
      onClicked: event(),
      onButtonClicked: event(),
    },
    commands: {
      getAll: (cb) => settle(cb, () => []),
      onCommand: event(),
    },
    contextMenus: {
      create: (props, cb) => noop(cb),
      update: (id, props, cb) => noop(cb),
      remove: (id, cb) => noop(cb),
      removeAll: (cb) => noop(cb),
      onClicked: event(),
    },
    i18n: {
      getMessage: (key) => key,
      getUILanguage: () => 'zh-CN',
    },
    extension: {
      getURL: (path) => runtime.getURL(path),
      getBackgroundPage: () => null,
    },
    action: {
      onClicked: event(),
      setBadgeText: (details, cb) => noop(cb),
    },
    browserAction: {
      onClicked: event(),
      setBadgeText: (details, cb) => noop(cb),
    },
    scripting: {
      executeScript: (details, cb) => noop(cb),
    },
  });

  window.chrome = chrome;
  if (!window.browser) window.browser = chrome;
})();
