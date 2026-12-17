// Vite dev 中间件：
// 1. 把 ~/.nvmd 下真实的数据文件暴露成只读 JSON（桌面端没跑时的只读兜底）
// 2. 浏览器预览与桌面端 Tauri 窗口之间的中转：桌面端窗口里的 preview-bridge
//    长轮询领取 invoke 请求，用真实 Tauri 后端执行后回传结果；后端事件经 SSE
//    推给浏览器预览页面。这样浏览器里能干和桌面端完全一样的事（下载 node、改配置、
//    启动 vscode 等），两边共用同一套 Rust 命令，不重复实现。
// 只在 dev server 生效，不进生产包。
import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  createReadStream,
} from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve as resolvePath } from 'node:path';

const PREFIX = '/__nvmd__/';
/** 与 src/lib/appearance-prefs.ts 的 APPEARANCE_EVENT 一致 */
const APPEARANCE_EVENT = '__nvmd_prefs__';

const isAppearanceKey = (key) =>
  key === 'nvmd-ui-theme' ||
  key === 'nvmd.ui.updatedAt' ||
  key === 'nvmd-bookmark-history' ||
  key.startsWith('nvmd.background.') ||
  key.startsWith('nvmd.snow.');

/** 只允许外观相关的键，值一律字符串或 null（null 表示删掉这个键） */
const sanitizeAppearance = (input) => {
  if (!input || typeof input !== 'object') return {};
  const values = {};
  for (const [key, value] of Object.entries(input)) {
    if (!isAppearanceKey(key)) continue;
    if (value === null) {
      values[key] = null;
    } else if (typeof value === 'string' && value.length <= 8192) {
      values[key] = value;
    }
  }
  return values;
};

/** 与 Rust 端 dirs::nvmd_home_dir 同规则：NVMD_HOME → ~/.nvmd-dir 指针 → ~/.nvmd */
function resolveHome() {
  if (process.env.NVMD_HOME) return process.env.NVMD_HOME;
  try {
    const configured = readFileSync(
      join(homedir(), '.nvmd-dir'),
      'utf8',
    ).trim();
    if (configured && isAbsolute(configured) && existsSync(configured)) {
      return configured;
    }
  } catch {
    // 没有指针文件就用默认目录
  }
  return join(homedir(), '.nvmd');
}

const HOME = resolveHome();

const readText = (file) => {
  try {
    return readFileSync(join(HOME, file), 'utf8');
  } catch {
    return null;
  }
};

const readJson = (file, fallback) => {
  const raw = readText(file);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const pathExists = (path) => {
  try {
    return existsSync(path);
  } catch {
    return false;
  }
};

/** 与 Rust git.rs 的 path_key 一致：反斜杠转斜杠、去尾斜杠、小写 */
const pathKey = (path) =>
  String(path ?? '')
    .replaceAll('\\', '/')
    .replace(/\/+$/, '')
    .toLowerCase();

const memoExcerpt = (file) => {
  try {
    const text = readFileSync(file).subarray(0, 1024).toString('utf8');
    const joined = text
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith('#'))
      .map((line) => line.trim().replace(/^[-*>`\s]+/, ''))
      .filter(Boolean)
      .join(' ');
    return [...joined].slice(0, 90).join('');
  } catch {
    return '';
  }
};

const READ_DONE = 95;

function bookPercent(book) {
  const chapters = book.chapters ?? 0;
  if (!chapters) return 0;
  const progress = Array.isArray(book.progress) ? book.progress : [];
  const lengths = Array.isArray(book.lengths) ? book.lengths : [];
  if (lengths.length === chapters) {
    const total = lengths.reduce((sum, len) => sum + len, 0);
    if (total > 0) {
      const done = lengths.reduce(
        (sum, len, index) => sum + len * (progress[index] ?? 0),
        0,
      );
      return Math.min(100, Math.round(done / total));
    }
  }
  const sum = progress
    .slice(0, chapters)
    .reduce((acc, value) => acc + value, 0);
  return Math.min(100, Math.round(sum / chapters));
}

const workspaceKind = (dir) => {
  const markers = [
    'pom.xml',
    'build.gradle',
    'build.gradle.kts',
    'settings.gradle',
    'settings.gradle.kts',
    'mvnw',
    'gradlew',
    '.mvn',
  ];
  if (
    markers.some((file) => existsSync(join(dir, file))) ||
    existsSync(join(dir, 'src', 'main', 'java'))
  ) {
    return 'java';
  }
  if (existsSync(join(dir, 'package.json'))) return 'frontend';
  return 'unknown';
};

const defaultSettings = () => ({
  closer: 'minimize',
  coder: process.platform === 'win32' ? 'code.cmd' : 'code',
  directory: join(HOME, 'versions'),
  enable_silent_start: false,
  enable_autostart: true,
  locale: 'zh-CN',
  mirror: 'https://nodejs.org/dist',
  jdk_api: 'https://api.foojay.io/disco/v3.0',
  github_api: 'https://api.github.com',
  gitee_api: 'https://gitee.com/api/v5',
  gitlab_api: 'https://gitlab.com/api/v4',
  clone_prefix: '',
  proxy: { enabled: false, ip: '', port: '' },
  no_proxy: false,
  theme: 'system',
  node_version_file: '.nvmdrc',
  embed_server_port: 53333,
  nav_position: 'left',
  window_width: 800,
  window_height: 600,
  shortcut: 'Alt+Space',
});

/** 只读命令 → 真实数据。参数从 query string 取（前端按 invoke 的 payload 原样带过来） */
const handlers = {
  read_settings: () => ({
    ...defaultSettings(),
    ...readJson('setting.json', {}),
  }),

  current: () => readText('default')?.trim() ?? '',

  version_list: () => {
    const list = readJson('versions.json', []);
    return Array.isArray(list) ? list : [];
  },

  installed_list: () => {
    const dir = join(HOME, 'versions');
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter(
        (name) =>
          pathExists(join(dir, name, 'node.exe')) ||
          pathExists(join(dir, name, 'bin', 'node')),
      )
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  },

  project_list: () => {
    const list = readJson('projects.json', []);
    return Array.isArray(list) ? list : [];
  },
  group_list: () => {
    const list = readJson('groups.json', []);
    return Array.isArray(list) ? list : [];
  },
  bookmark_list: () => {
    const list = readJson('bookmarks.json', []);
    return Array.isArray(list) ? list : [];
  },
  clipboard_list: () => {
    const store = readJson('clipboard.json', {});
    return Array.isArray(store.items) ? store.items : [];
  },

  project_scripts: (params) => {
    const dir = params.get('path') ?? '';
    try {
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      const scripts =
        pkg && typeof pkg.scripts === 'object' && pkg.scripts
          ? pkg.scripts
          : {};
      return Object.entries(scripts)
        .filter(([, value]) => typeof value === 'string')
        .map(([name, script]) => ({ name, script }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return [];
    }
  },

  memo_list: () => {
    const dir = join(HOME, 'memos');
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const items = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md'))
        continue;
      const file = join(dir, entry.name);
      let updated = 0;
      try {
        updated = Math.floor(statSync(file).mtimeMs / 1000);
      } catch {
        // 读不到时间不影响列表
      }
      items.push({
        name: entry.name.slice(0, -3),
        updated,
        excerpt: memoExcerpt(file),
      });
    }
    items.sort((a, b) => b.updated - a.updated);
    return items;
  },

  memo_read: (params) => {
    const name = (params.get('name') ?? '').trim();
    if (
      !name ||
      name.includes('/') ||
      name.includes('\\') ||
      name.includes('..')
    ) {
      return '';
    }
    const file = name.toLowerCase().endsWith('.md') ? name : `${name}.md`;
    return readText(join('memos', file)) ?? '';
  },

  novel_list: () => {
    const library = readJson('novels.json', { books: [] });
    const books = Array.isArray(library.books) ? library.books : [];
    return books.map((book) => {
      const chapters = book.chapters ?? 0;
      const progress = Array.isArray(book.progress) ? book.progress : [];
      return {
        path: book.path,
        title: book.title,
        author: book.author ?? null,
        chapters,
        percent: bookPercent(book),
        finished:
          chapters > 0 &&
          Array.from({ length: chapters }).every(
            (_, index) => (progress[index] ?? 0) >= READ_DONE,
          ),
        missing: !pathExists(book.path),
      };
    });
  },

  git_config_get: () => {
    const config = readJson('git.json', {});
    return {
      root: config.root ?? '',
      accounts: Array.isArray(config.accounts) ? config.accounts : [],
      ...(config.defaultId === undefined
        ? {}
        : { defaultId: config.defaultId }),
    };
  },

  git_status: () => {
    try {
      const raw = execFileSync('git', ['--version'], {
        encoding: 'utf8',
        timeout: 3000,
      }).trim();
      const version = raw.replace(/^git version\s+/i, '');
      return { available: true, version, path: '' };
    } catch {
      return { available: false, version: null, path: null };
    }
  },

  git_workspace_list: () => {
    const config = readJson('git.json', {});
    const root = config.root;
    if (!root || !pathExists(root)) return [];
    const projects = readJson('projects.json', []);
    const aliasByPath = new Map();
    for (const project of Array.isArray(projects) ? projects : []) {
      if (project?.alias && project.alias.trim()) {
        aliasByPath.set(pathKey(project.path), project.alias);
      }
    }
    let dirs = [];
    try {
      dirs = readdirSync(root, { withFileTypes: true });
    } catch {
      return [];
    }
    return dirs
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => {
        const path = join(root, entry.name);
        return {
          name: entry.name,
          path,
          kind: workspaceKind(path),
          alias: aliasByPath.get(pathKey(path)) ?? null,
        };
      })
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  },

  netlog_port: () => 4789,

  netlog_projects: () => {
    const store = readJson('netlog-projects.json', {});
    return Array.isArray(store.projects) ? store.projects : [];
  },

  netlog_days: () => {
    let entries = [];
    try {
      entries = readdirSync(join(HOME, 'netlog'));
    } catch {
      return [];
    }
    return entries
      .filter((name) => name.endsWith('.jsonl'))
      .map((name) => name.slice(0, -6))
      .sort()
      .reverse();
  },

  netlog_hits: (params) => {
    const day = params.get('day') ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
    const raw = readText(join('netlog', `${day}.jsonl`));
    if (!raw) return [];
    return (
      raw
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          try {
            return JSON.parse(line);
          } catch {
            return null;
          }
        })
        .filter(Boolean)
        // 老记录没有后加的字段；补齐成 Rust NetHit 序列化后的形状（默认空数组/false/null）
        .map((hit) => ({
          id: hit.id,
          at: hit.at ?? 0,
          day: hit.day ?? day,
          method: hit.method ?? '',
          url: hit.url ?? '',
          host: hit.host ?? '',
          path: hit.path ?? '',
          query: hit.query ?? '',
          status: hit.status ?? 0,
          ms: hit.ms ?? 0,
          size: hit.size ?? 0,
          error: hit.error ?? null,
          projectId: hit.projectId ?? null,
          reqHeaders: Array.isArray(hit.reqHeaders) ? hit.reqHeaders : [],
          resHeaders: Array.isArray(hit.resHeaders) ? hit.resHeaders : [],
          reqType: hit.reqType ?? null,
          reqBody: hit.reqBody ?? null,
          reqTruncated: hit.reqTruncated ?? false,
          resType: hit.resType ?? null,
          resBody: hit.resBody ?? null,
          resTruncated: hit.resTruncated ?? false,
        }))
        .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    );
  },

  jdk_version_list: () => {
    const store = readJson('jdk-versions.json', { items: [] });
    return Array.isArray(store.items) ? store.items : [];
  },
  jdk_downloaded: () => {
    try {
      return readdirSync(join(HOME, 'jdk')).filter(
        (name) => !name.endsWith('.part'),
      );
    } catch {
      return [];
    }
  },
  jdk_download_dir: () => join(HOME, 'jdk'),

  launcher_overview: (params) => {
    const store = readJson('launcher.json', {});
    const usage = Object.values(store.usage ?? {});
    const pinned = new Set(
      (Array.isArray(store.pinned) ? store.pinned : []).map(pathKey),
    );
    const shortcuts = store.shortcuts ?? {};
    let apps = usage
      .filter((item) => item && item.path && pathExists(item.path))
      .map((item) => {
        const key = pathKey(item.path);
        return {
          name: item.name,
          path: item.path,
          kind: item.kind ?? 'app',
          ext: item.ext ?? '',
          count: item.count ?? 0,
          pinned: pinned.has(key),
          shortcut: shortcuts[key] ?? '',
          icon: null,
        };
      });
    apps.sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        b.count - a.count ||
        a.name.localeCompare(b.name),
    );
    const limit = Number(params.get('limit') ?? 0);
    if (limit > 0) apps = apps.slice(0, limit);
    return {
      hotkeys: store.hotkeys ?? true,
      globalHotkeys: store.global_hotkeys ?? false,
      apps,
    };
  },

  pnpm_versions: () => readJson('pnpm-versions.json', {}),
  install_tasks: () => [],
  get_data_dir_info: () => ({
    current: HOME,
    default: join(homedir(), '.nvmd'),
  }),
  shortcut_status: () => null,
};

const MEDIA_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

/** 本机 dev server 才接受桥调用，挡住外站页面顺手打 localhost */
function allowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '[::1]'
    );
  } catch {
    return false;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 16 * 1024 * 1024) {
        req.destroy();
        reject(new Error('payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** 解析单段 `Range: bytes=...`，返回闭区间；不合法返回 null */
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === '' && rawEnd === '') return null;
  let start;
  let end;
  if (rawStart === '') {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? size - 1 : Math.min(Number(rawEnd), size - 1);
  }
  if (start < 0 || start > end || start >= size) return null;
  return { start, end };
}

function sendFile(req, res, file) {
  const ext = file.slice(file.lastIndexOf('.')).toLowerCase();
  const type = MEDIA_TYPES[ext];
  if (!type) {
    res.statusCode = 415;
    res.end('unsupported media type');
    return;
  }
  let size = 0;
  try {
    size = statSync(file).size;
  } catch {
    res.statusCode = 404;
    res.end('not found');
    return;
  }
  res.setHeader('Content-Type', type);
  // 浏览器 <video> 靠 Range 读取头尾元数据；不少 mp4 的 moov 在文件末尾，
  // 不支持 Range 时 Chrome 只能整包下载完再开播，看起来就像"加载很慢"
  res.setHeader('Accept-Ranges', 'bytes');
  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const range = parseRange(rangeHeader, size);
    if (!range) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${size}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    res.setHeader('Content-Length', range.end - range.start + 1);
    createReadStream(file, { start: range.start, end: range.end }).pipe(res);
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Length', size);
  createReadStream(file).pipe(res);
}

const isWindows = process.platform === 'win32';

/** 与 Rust core/project.rs 的 package_manager 一致 */
function terminalPackageManager(dir) {
  if (existsSync(join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(join(dir, 'yarn.lock'))) return 'yarn';
  if (existsSync(join(dir, 'bun.lockb')) || existsSync(join(dir, 'bun.lock')))
    return 'bun';
  return 'npm';
}

function findExecutable(names) {
  const envPath = process.env.PATH || process.env.Path || '';
  const dirs = envPath.split(isWindows ? ';' : ':').filter(Boolean);
  if (isWindows) {
    const systemRoot = process.env.SystemRoot || process.env.windir;
    if (systemRoot) {
      dirs.push(join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0'));
      dirs.push(join(systemRoot, 'System32'));
    }
  }
  for (const name of names) {
    for (const dir of dirs) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/** 与 Rust pty.rs 的 search_path 一致：项目绑定的 node 目录与 ~/.nvmd/bin 放到 PATH 最前 */
function terminalPath(cwd) {
  const paths = [];
  try {
    const settings = { ...defaultSettings(), ...readJson('setting.json', {}) };
    const projects = readJson('projects.json', []);
    const groups = readJson('groups.json', []);
    const project = Array.isArray(projects)
      ? projects.find((item) => item?.path === cwd)
      : null;
    const version = project?.version;
    if (settings.directory && version) {
      const group = Array.isArray(groups)
        ? groups.find((item) => item?.name === version)
        : null;
      const resolved = String(group?.version ?? version);
      const nodeDir = join(
        String(settings.directory),
        resolved.replace(/^v/, ''),
      );
      if (existsSync(nodeDir)) {
        if (!isWindows) paths.push(join(nodeDir, 'bin'));
        paths.push(nodeDir);
      }
    }
  } catch {
    // 配置读不出来时退回继承的 PATH
  }
  const shim = join(HOME, 'bin');
  if (existsSync(shim)) paths.push(shim);
  return paths;
}

function terminalEnv(cwd) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (key.toLowerCase() === 'path') continue;
    env[key] = value;
  }
  const inherited = process.env.PATH || process.env.Path || '';
  env.PATH = [...terminalPath(cwd), inherited]
    .filter(Boolean)
    .join(isWindows ? ';' : ':');
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';
  // 浏览器预览没有真实 PTY，子进程 stdout 是管道，工具会自动关闭彩色输出；
  // 这里强制打开 ANSI 颜色（cargo/chalk 类工具/通用 CLICOLOR），让终端和 VS Code 一样带样式
  delete env.NO_COLOR;
  env.FORCE_COLOR = '1';
  env.CLICOLOR = '1';
  env.CLICOLOR_FORCE = '1';
  env.CARGO_TERM_COLOR = 'always';
  return env;
}

function terminalShell(command) {
  if (isWindows) {
    const shell = findExecutable(['pwsh.exe', 'powershell.exe']);
    if (shell) {
      const enc =
        '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8; ';
      return {
        file: shell,
        args: [
          '-NoLogo',
          '-NoProfile',
          '-ExecutionPolicy',
          'RemoteSigned',
          '-Command',
          enc + command,
        ],
      };
    }
    return {
      file: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/s', '/c', `chcp 65001>nul & ${command}`],
    };
  }
  const shell = process.env.SHELL || '/bin/sh';
  return { file: shell, args: ['-lc', command] };
}

/**
 * @returns {import('vite').Plugin}
 */
export default function nvmdPreviewPlugin() {
  return {
    name: 'nvmd-preview-data',
    apply: 'serve',
    configureServer(server) {
      /** 桌面端窗口里的 preview-bridge 每 20s 轮询一次，超过这个时长算掉线 */
      const WORKER_TTL = 45_000;
      /** 单条命令（如 下载 node）最多等这么久 */
      const CALL_TIMEOUT = 10 * 60_000;
      const bridge = {
        queue: [],
        waiters: [],
        pending: new Map(),
        sse: new Set(),
        lastSeen: 0,
        nextId: 1,
      };
      /** 桌面端窗口推来的外观配置快照，浏览器预览加载时取它对齐主题设置 */
      const prefs = { ready: false, values: {} };
      const workerOnline = () => Date.now() - bridge.lastSeen < WORKER_TTL;

      /** 把任务交给最早在等长轮询的 worker；没人在等就排队 */
      const dispatch = (task) => {
        while (bridge.waiters.length) {
          const waiter = bridge.waiters.shift();
          if (waiter(task)) return;
        }
        bridge.queue.push(task);
      };

      const broadcast = (event) => {
        const frame = `data: ${JSON.stringify(event)}\n\n`;
        for (const client of bridge.sse) {
          try {
            client.write(frame);
          } catch {
            bridge.sse.delete(client);
          }
        }
      };

      // ---- 浏览器预览的轻量终端：无 PTY，按整行执行命令并流式回传输出 ----
      const terminals = new Map();
      const terminalSession = (id) => {
        let session = terminals.get(id);
        if (!session) {
          session = {
            id,
            cwd: '',
            manager: 'npm',
            cols: 80,
            rows: 24,
            clients: new Set(),
            events: [],
            nextSeq: 1,
            child: null,
            interrupted: false,
            initialized: false,
          };
          terminals.set(id, session);
        }
        return session;
      };
      const pushTerminalEvent = (session, event) => {
        const seq = session.nextSeq;
        session.nextSeq += 1;
        session.events.push({ seq, event });
        if (session.events.length > 800) {
          session.events.splice(0, session.events.length - 800);
        }
        const frame = `id: ${seq}\ndata: ${JSON.stringify(event)}\n\n`;
        for (const client of session.clients) {
          try {
            client.write(frame);
          } catch {
            session.clients.delete(client);
          }
        }
      };
      const pushTerminalData = (session, chunk) => {
        const buffer = Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(String(chunk), 'utf8');
        if (!buffer.length) return;
        pushTerminalEvent(session, {
          type: 'Data',
          data: buffer.toString('base64'),
        });
      };
      const terminateTerminalChild = (session) => {
        const child = session.child;
        if (!child || child.exitCode !== null) return;
        try {
          if (isWindows && child.pid) {
            const killer = spawn(
              'taskkill',
              ['/pid', String(child.pid), '/T', '/F'],
              { windowsHide: true, stdio: 'ignore' },
            );
            killer.on('error', () => {
              try {
                child.kill();
              } catch {
                // 进程可能已退出
              }
            });
          } else if (!isWindows && child.pid) {
            try {
              process.kill(-child.pid, 'SIGTERM');
            } catch {
              try {
                child.kill();
              } catch {
                // 进程可能已退出
              }
            }
          } else {
            child.kill();
          }
        } catch {
          // 进程可能已退出
        }
      };
      const interruptTerminal = (session) => {
        if (!session.child) return;
        session.interrupted = true;
        terminateTerminalChild(session);
      };
      const cdTerminal = (session, command) => {
        let target = command.slice(2).trim();
        if (!target) target = homedir();
        if (
          (target.startsWith('"') && target.endsWith('"')) ||
          (target.startsWith("'") && target.endsWith("'"))
        ) {
          target = target.slice(1, -1);
        }
        if (target === '~') target = homedir();
        else if (target.startsWith('~/') || target.startsWith('~\\')) {
          target = join(homedir(), target.slice(2));
        } else if (isWindows && /^[a-zA-Z]:$/.test(target)) {
          target += '\\';
        }
        const next = resolvePath(session.cwd, target);
        try {
          if (!statSync(next).isDirectory()) throw new Error('not a directory');
          session.cwd = next;
          pushTerminalEvent(session, { type: 'Cwd', data: next });
          pushTerminalEvent(session, { type: 'Exit', data: 0 });
        } catch {
          pushTerminalData(session, `cd: ${target}: no such directory\r\n`);
          pushTerminalEvent(session, { type: 'Exit', data: 1 });
        }
      };
      const runTerminalCommand = (session, rawCommand) => {
        const command = rawCommand.trim();
        if (!command) {
          pushTerminalEvent(session, { type: 'Exit', data: 0 });
          return;
        }
        if (session.child) return;
        if (/^(clear|cls)$/i.test(command)) {
          pushTerminalData(session, '\x1b[2J\x1b[3J\x1b[H');
          pushTerminalEvent(session, { type: 'Exit', data: 0 });
          return;
        }
        if (command === 'cd' || /^cd\s/.test(command)) {
          cdTerminal(session, command);
          return;
        }
        if (/^pwd$/i.test(command)) {
          pushTerminalData(session, `${session.cwd}\r\n`);
          pushTerminalEvent(session, { type: 'Exit', data: 0 });
          return;
        }
        if (/^exit$/i.test(command)) {
          pushTerminalEvent(session, { type: 'Exit', data: 0 });
          return;
        }
        let child;
        try {
          const spec = terminalShell(command);
          child = spawn(spec.file, spec.args, {
            cwd: session.cwd,
            env: terminalEnv(session.cwd),
            windowsHide: true,
            detached: !isWindows,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
        } catch (error) {
          pushTerminalData(session, `${String(error)}\r\n`);
          pushTerminalEvent(session, { type: 'Exit', data: 127 });
          return;
        }
        session.child = child;
        session.interrupted = false;
        let settled = false;
        const finish = (code) => {
          if (settled) return;
          settled = true;
          if (session.child === child) session.child = null;
          const exitCode = session.interrupted ? 130 : code;
          session.interrupted = false;
          pushTerminalEvent(session, { type: 'Exit', data: exitCode });
        };
        child.stdout?.on('data', (chunk) => pushTerminalData(session, chunk));
        child.stderr?.on('data', (chunk) => pushTerminalData(session, chunk));
        child.on('error', (error) => {
          pushTerminalData(session, `${error.message}\r\n`);
          finish(127);
        });
        child.on('close', (code) => {
          finish(typeof code === 'number' ? code : 1);
        });
      };

      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '';
        if (!url.startsWith(PREFIX)) return next();

        const parsed = new URL(url, 'http://localhost');
        const rest = parsed.pathname.slice(PREFIX.length);

        if (rest === 'file') {
          const file = parsed.searchParams.get('path') ?? '';
          if (!file || !isAbsolute(file)) {
            res.statusCode = 400;
            res.end('bad path');
            return;
          }
          sendFile(req, res, file);
          return;
        }

        // ---- 浏览器预览 ↔ 桌面端外观配置同步（主题配色 / 面板效果 / 飘雪） ----
        if (rest === 'prefs' || rest.startsWith('prefs/')) {
          if (rest !== 'prefs' && !allowedOrigin(req)) {
            sendJson(res, 403, { error: 'origin not allowed' });
            return;
          }
          try {
            if (rest === 'prefs' && req.method === 'GET') {
              sendJson(res, 200, {
                ready: prefs.ready && workerOnline(),
                values: prefs.values,
              });
              return;
            }
            if (rest === 'prefs/seed' && req.method === 'POST') {
              const body = await readJsonBody(req);
              prefs.values = sanitizeAppearance(body.values);
              prefs.ready = true;
              broadcast({
                event: APPEARANCE_EVENT,
                payload: { values: prefs.values },
              });
              sendJson(res, 200, { ok: true });
              return;
            }
            if (rest === 'prefs/set' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const values = sanitizeAppearance(body.values);
              if (!Object.keys(values).length) {
                sendJson(res, 200, { ok: true });
                return;
              }
              prefs.values = { ...prefs.values, ...values };
              broadcast({ event: APPEARANCE_EVENT, payload: { values } });
              sendJson(res, 200, { ok: true });
              return;
            }
            sendJson(res, 404, { error: `unknown prefs route: ${rest}` });
          } catch (error) {
            sendJson(res, 500, { error: String(error) });
          }
          return;
        }

        // ---- 浏览器内嵌终端（dev 中间件执行命令，SSE 回传输出） ----
        if (rest.startsWith('pty/')) {
          if (!allowedOrigin(req)) {
            sendJson(res, 403, { error: 'origin not allowed' });
            return;
          }
          try {
            if (rest === 'pty/home' && req.method === 'GET') {
              sendJson(res, 200, { path: homedir() });
              return;
            }
            if (rest === 'pty/events' && req.method === 'GET') {
              const id = parsed.searchParams.get('id') ?? '';
              if (!id) {
                sendJson(res, 400, { error: 'missing id' });
                return;
              }
              const session = terminalSession(id);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.setHeader('Connection', 'keep-alive');
              res.setHeader('X-Accel-Buffering', 'no');
              res.flushHeaders?.();
              res.write(': connected\n\n');
              const lastId = Number(req.headers['last-event-id']) || 0;
              for (const entry of session.events) {
                if (entry.seq <= lastId) continue;
                try {
                  res.write(
                    `id: ${entry.seq}\ndata: ${JSON.stringify(entry.event)}\n\n`,
                  );
                } catch {
                  break;
                }
              }
              session.clients.add(res);
              const ping = setInterval(() => {
                try {
                  res.write(': ping\n\n');
                } catch {
                  // 连接已关闭
                }
              }, 15_000);
              res.on('close', () => {
                clearInterval(ping);
                session.clients.delete(res);
              });
              return;
            }

            if (rest === 'pty/spawn' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const id = typeof body.id === 'string' ? body.id : '';
              const cwd = typeof body.cwd === 'string' ? body.cwd : '';
              const cols = Number(body.cols) || 80;
              const rows = Number(body.rows) || 24;
              const script =
                typeof body.script === 'string' && body.script.trim()
                  ? body.script.trim()
                  : null;
              if (!id || !cwd) {
                sendJson(res, 400, { error: 'missing id or cwd' });
                return;
              }
              let isDir = false;
              try {
                isDir = statSync(cwd).isDirectory();
              } catch {
                isDir = false;
              }
              if (!isDir) {
                sendJson(res, 400, {
                  error: `project folder no longer exists: ${cwd}`,
                });
                return;
              }
              const existing = terminals.get(id);
              if (existing?.initialized) {
                terminateTerminalChild(existing);
                for (const client of existing.clients) {
                  try {
                    client.end();
                  } catch {
                    // ignore
                  }
                }
                terminals.delete(id);
              }
              const session = terminalSession(id);
              session.cwd = resolvePath(cwd);
              session.manager = terminalPackageManager(session.cwd);
              session.cols = cols;
              session.rows = rows;
              session.events = [];
              session.nextSeq = 1;
              session.initialized = true;
              pushTerminalEvent(session, { type: 'Cwd', data: session.cwd });
              if (script) {
                const line = `${session.manager} run ${script}`;
                pushTerminalEvent(session, {
                  type: 'Data',
                  data: Buffer.from(`\x1b[2m${line}\x1b[0m\r\n`).toString(
                    'base64',
                  ),
                });
                runTerminalCommand(session, line);
              }
              sendJson(res, 200, { ok: true, manager: session.manager });
              return;
            }

            if (rest === 'pty/write' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const session = terminals.get(String(body.id ?? ''));
              if (!session?.initialized) {
                sendJson(res, 404, {
                  error: 'terminal session is not running',
                });
                return;
              }
              const data = typeof body.data === 'string' ? body.data : '';
              if (data.includes('\x03')) {
                interruptTerminal(session);
              } else if (/[\r\n]$/.test(data)) {
                runTerminalCommand(session, data.replace(/[\r\n]+$/, ''));
              }
              sendJson(res, 200, { ok: true });
              return;
            }

            if (rest === 'pty/resize' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const session = terminals.get(String(body.id ?? ''));
              if (session) {
                session.cols = Number(body.cols) || session.cols;
                session.rows = Number(body.rows) || session.rows;
              }
              sendJson(res, 200, { ok: true });
              return;
            }

            if (rest === 'pty/kill' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const id = String(body.id ?? '');
              const session = terminals.get(id);
              if (session) {
                terminateTerminalChild(session);
                for (const client of session.clients) {
                  try {
                    client.end();
                  } catch {
                    // ignore
                  }
                }
                terminals.delete(id);
              }
              sendJson(res, 200, { ok: true });
              return;
            }

            if (rest === 'pty/kill-all' && req.method === 'POST') {
              await readJsonBody(req).catch(() => ({}));
              for (const session of terminals.values()) {
                terminateTerminalChild(session);
                session.child = null;
                for (const client of session.clients) {
                  try {
                    client.end();
                  } catch {
                    // ignore
                  }
                }
              }
              terminals.clear();
              sendJson(res, 200, { ok: true });
              return;
            }

            sendJson(res, 404, { error: `unknown pty route: ${rest}` });
          } catch (error) {
            sendJson(res, 500, { error: String(error) });
          }
          return;
        }

        // ---- 浏览器预览 ↔ 桌面端窗口桥 ----
        if (rest === 'invoke' || rest.startsWith('bridge/')) {
          if (!allowedOrigin(req)) {
            sendJson(res, 403, { error: 'origin not allowed' });
            return;
          }
          try {
            if (rest === 'bridge/status') {
              sendJson(res, 200, { online: workerOnline() });
              return;
            }

            if (rest === 'bridge/next' && req.method === 'GET') {
              bridge.lastSeen = Date.now();
              const wait = Math.min(
                Math.max(Number(parsed.searchParams.get('wait')) || 20_000, 0),
                60_000,
              );
              if (bridge.queue.length) {
                sendJson(res, 200, bridge.queue.shift());
                return;
              }
              let done = false;
              const timer = setTimeout(() => {
                if (done) return;
                done = true;
                const index = bridge.waiters.indexOf(take);
                if (index >= 0) bridge.waiters.splice(index, 1);
                res.statusCode = 204;
                res.end();
              }, wait);
              const take = (task) => {
                if (done) return false;
                done = true;
                clearTimeout(timer);
                bridge.lastSeen = Date.now();
                sendJson(res, 200, task);
                return true;
              };
              bridge.waiters.push(take);
              // 用 res 的 close：req 的 close 在请求体收完就触发，会立刻取消长轮询
              res.on('close', () => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                const index = bridge.waiters.indexOf(take);
                if (index >= 0) bridge.waiters.splice(index, 1);
              });
              return;
            }

            if (rest === 'bridge/result' && req.method === 'POST') {
              bridge.lastSeen = Date.now();
              const body = await readJsonBody(req);
              const pending = bridge.pending.get(body.id);
              if (pending) {
                bridge.pending.delete(body.id);
                pending.resolve(
                  body.ok
                    ? { ok: true, data: body.data ?? null }
                    : { ok: false, error: body.error ?? '命令执行失败' },
                );
              }
              sendJson(res, 200, { ok: true });
              return;
            }

            if (rest === 'bridge/event' && req.method === 'POST') {
              bridge.lastSeen = Date.now();
              const body = await readJsonBody(req);
              if (typeof body.event === 'string') {
                broadcast({ event: body.event, payload: body.payload ?? null });
              }
              sendJson(res, 200, { ok: true });
              return;
            }

            if (rest === 'bridge/events' && req.method === 'GET') {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.setHeader('Connection', 'keep-alive');
              res.setHeader('X-Accel-Buffering', 'no');
              res.flushHeaders?.();
              res.write('retry: 1500\n\n');
              bridge.sse.add(res);
              const ping = setInterval(() => {
                try {
                  res.write(': ping\n\n');
                } catch {
                  // 连接已走，close 回调里清理
                }
              }, 15_000);
              res.on('close', () => {
                clearInterval(ping);
                bridge.sse.delete(res);
              });
              return;
            }

            if (rest === 'invoke' && req.method === 'POST') {
              if (!workerOnline()) {
                sendJson(res, 503, { error: 'bridge-offline' });
                return;
              }
              const body = await readJsonBody(req);
              if (typeof body.command !== 'string' || !body.command) {
                sendJson(res, 400, { error: 'missing command' });
                return;
              }
              const id = bridge.nextId++;
              const result = await new Promise((resolve) => {
                const timer = setTimeout(() => {
                  bridge.pending.delete(id);
                  resolve({ ok: false, error: '命令执行超时（10 分钟）' });
                }, CALL_TIMEOUT);
                bridge.pending.set(id, {
                  resolve: (value) => {
                    clearTimeout(timer);
                    resolve(value);
                  },
                });
                dispatch({
                  id,
                  command: body.command,
                  payload: body.payload ?? null,
                });
              });
              sendJson(res, 200, result);
              return;
            }

            sendJson(res, 404, { error: `unknown bridge route: ${rest}` });
          } catch (error) {
            sendJson(res, 500, { error: String(error) });
          }
          return;
        }

        const handler = handlers[rest];
        if (!handler) {
          sendJson(res, 404, { error: `unknown preview command: ${rest}` });
          return;
        }
        try {
          sendJson(res, 200, handler(parsed.searchParams));
        } catch (error) {
          sendJson(res, 500, { error: String(error) });
        }
      });
    },
  };
}
