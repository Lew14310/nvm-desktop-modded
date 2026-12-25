// Vite dev 中间件：
// 1. 把 ~/.nvmd 下真实的数据文件暴露成只读 JSON（桌面端没跑时的只读兜底）
// 2. 浏览器预览与桌面端 Tauri 窗口之间的中转：桌面端窗口里的 preview-bridge
//    长轮询领取 invoke 请求，用真实 Tauri 后端执行后回传结果；后端事件经 SSE
//    推给浏览器预览页面。这样浏览器里能干和桌面端完全一样的事（下载 node、改配置、
//    启动 vscode 等），两边共用同一套 Rust 命令，不重复实现。
// 只在 dev server 生效，不进生产包。
import { execFileSync, spawn } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  createReadStream,
  realpathSync,
} from 'node:fs';
import { homedir } from 'node:os';
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  resolve as resolvePath,
  sep,
} from 'node:path';
import { fileURLToPath } from 'node:url';

const PREFIX = '/__nvmd__/';
/** 仓库根目录：预览模式的 LSP 直接跑仓库里装的 typescript-language-server */
const REPO_ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');
/** 与 src/lib/appearance-prefs.ts 的 APPEARANCE_EVENT 一致 */
const APPEARANCE_EVENT = '__nvmd_prefs__';

const DATA_KEYS = new Set(['nvmd-llm-skills-v1', 'nvmd-llm-conversations-v1']);
const isAppearanceKey = (key) =>
  key === 'nvmd-ui-theme' ||
  key === 'nvmd.ui.updatedAt' ||
  key === 'nvmd-bookmark-history' ||
  key === 'nvmd-comment-prefs-v1' ||
  DATA_KEYS.has(key) ||
  key.startsWith('nvmd.background.') ||
  key.startsWith('nvmd.snow.');

/** 只允许外观 / 技能 / 对话相关的键，值一律字符串或 null（null 表示删掉这个键） */
const sanitizeAppearance = (input) => {
  if (!input || typeof input !== 'object') return {};
  const values = {};
  for (const [key, value] of Object.entries(input)) {
    if (!isAppearanceKey(key)) continue;
    // 技能与对话是完整 JSON，可能远超外观配置的长度，单独放宽
    const maxLen = DATA_KEYS.has(key) ? 4 * 1024 * 1024 : 8192;
    if (value === null) {
      values[key] = null;
    } else if (typeof value === 'string' && value.length <= maxLen) {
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

  // 网页 IDE：浏览器预览直接读本机项目文件，不依赖桌面端窗口桥（窗口挂起时也不会卡住）
  web_ide_list: (params) => {
    const dir = params.get('dir') ?? '';
    const showIgnored = params.get('showIgnored') === 'true';
    if (!dir || !isAbsolute(dir)) throw new Error('bad dir');
    const entries = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name;
      const full = join(dir, name);
      let stats;
      try {
        stats = statSync(full);
      } catch {
        continue;
      }
      const isDir = stats.isDirectory();
      if (isDir) {
        if (!showIgnored && HIDDEN_IDE_DIRS.has(name)) continue;
      } else if (name === '.DS_Store' || name === 'Thumbs.db') {
        continue;
      }
      entries.push({
        name,
        path: full,
        isDir,
        mtime: Math.round(stats.mtimeMs),
      });
    }
    entries.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    return entries;
  },

  web_ide_read: (params) => {
    const file = params.get('path') ?? '';
    if (!file || !isAbsolute(file)) throw new Error('bad path');
    const stats = statSync(file);
    if (!stats.isFile()) throw new Error('not a regular file');
    if (stats.size > 2 * 1024 * 1024) {
      throw new Error('file is larger than 2 MB, open it in a local editor');
    }
    const bytes = readFileSync(file);
    if (bytes.subarray(0, 8192).includes(0)) {
      throw new Error('binary files are not editable here');
    }
    return bytes.toString('utf8');
  },

  web_ide_read_asset: (params) => {
    const file = params.get('path') ?? '';
    if (!file || !isAbsolute(file)) throw new Error('bad path');
    const stats = statSync(file);
    if (!stats.isFile()) throw new Error('not a regular file');
    if (stats.size > 16 * 1024 * 1024) {
      throw new Error('image is larger than 16 MB, open it in a local app');
    }
    return readFileSync(file).toString('base64');
  },

  web_ide_stat: (params) => {
    const file = params.get('path') ?? '';
    if (!file || !isAbsolute(file)) throw new Error('bad path');
    const stats = statSync(file);
    return {
      name: basename(file),
      path: file,
      isDir: stats.isDirectory(),
      size: stats.isDirectory() ? 0 : stats.size,
      mtime: Math.round(stats.mtimeMs),
    };
  },

  web_ide_search: (params) => {
    const root = params.get('root') ?? '';
    const query = (params.get('query') ?? '').trim();
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    if (!query) return [];
    const matchCase =
      (params.get('matchCase') ?? params.get('match_case')) === 'true';
    const wholeWord =
      (params.get('wholeWord') ?? params.get('whole_word')) === 'true';
    return ideSearch(root, query, params.get('content') !== 'false', {
      matchCase,
      wholeWord,
    });
  },

  web_ide_todos: (params) => {
    const root = params.get('root') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    return ideTodos(root);
  },

  web_ide_review_files: (params) => {
    const root = params.get('root') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    return ideReviewFiles(root);
  },

  web_ide_git_status: (params) => {
    const root = params.get('root') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    return ideGitStatus(root);
  },

  web_ide_git_diff: (params) => {
    const root = params.get('root') ?? '';
    const file = params.get('path') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    return ideGitDiff(root, file);
  },

  web_ide_git_commit_files: (params) => {
    const root = params.get('root') ?? '';
    const hash = params.get('hash') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    if (!hash || hash.startsWith('-')) throw new Error('invalid commit hash');
    return ideGitCommitFiles(root, hash);
  },

  web_ide_git_commit_file: (params) => {
    const root = params.get('root') ?? '';
    const hash = params.get('hash') ?? '';
    const file = params.get('path') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    if (!hash || hash.startsWith('-')) throw new Error('invalid commit hash');
    if (!file || !isAbsolute(file)) throw new Error('bad path');
    return ideGitCommitFile(root, hash, file);
  },

  web_ide_git_log: (params) => {
    const root = params.get('root') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    const limit = Number.parseInt(params.get('limit') ?? '', 10);
    return ideGitLog(
      root,
      Number.isFinite(limit) ? limit : 30,
      params.get('path'),
    );
  },

  web_ide_git_graph: (params) => {
    const root = params.get('root') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    const limit = Number.parseInt(params.get('limit') ?? '', 10);
    return ideGitGraph(root, Number.isFinite(limit) ? limit : 80);
  },

  web_ide_git_blame: (params) => {
    const root = params.get('root') ?? '';
    const file = params.get('path') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    if (!file || !isAbsolute(file)) throw new Error('bad path');
    return ideGitBlame(root, file);
  },

  web_ide_git_branches: (params) => {
    const root = params.get('root') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    return ideGitBranches(root);
  },

  web_ide_git_check_conflicts: (params) => {
    const root = params.get('root') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    return ideGitCheckConflicts(root);
  },

  web_ide_reveal: (params) => {
    const file = params.get('path') ?? '';
    if (!file || !isAbsolute(file)) throw new Error('bad path');
    if (!existsSync(file)) throw new Error('path does not exist');
    ideReveal(file);
    return null;
  },

  web_ide_open_terminal: (params) => {
    const dir = params.get('dir') ?? '';
    if (!dir || !isAbsolute(dir)) throw new Error('bad dir');
    ideOpenTerminal(dir);
    return null;
  },

  // 第三方依赖类型：与 src-tauri/src/cmd/web_ide.rs 的 web_ide_packages / web_ide_package_types 对应
  web_ide_packages: (params) => {
    const root = params.get('root') ?? '';
    if (!root || !isAbsolute(root)) throw new Error('bad root');
    const manifest = join(root, 'package.json');
    if (!existsSync(manifest)) return [];
    let json;
    try {
      json = JSON.parse(readFileSync(manifest, 'utf8'));
    } catch {
      return [];
    }
    const deps =
      json && typeof json.dependencies === 'object' && json.dependencies
        ? Object.keys(json.dependencies)
        : [];
    const packages = [];
    for (const name of deps.sort()) {
      const dir = join(root, 'node_modules', name);
      const pkgFile = join(dir, 'package.json');
      if (!existsSync(pkgFile)) continue;
      let pkg;
      try {
        pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
      } catch {
        continue;
      }
      const rawTypes = pkg && (pkg.types || pkg.typings);
      const types =
        typeof rawTypes === 'string' ? rawTypes.replace(/^\.\//, '') : null;
      packages.push({ name, dir, types });
    }
    return packages;
  },

  // 以入口声明文件为起点做闭包遍历（与 Rust 版 web_ide_package_types 逻辑一致），
  // 只收集真正被 import / export 引用到的 .d.ts
  web_ide_package_types: (params) => {
    const dir = params.get('dir') ?? '';
    if (!dir || !isAbsolute(dir)) throw new Error('bad dir');
    const MAX_FILES = 1500;
    const MAX_BYTES = 4500 * 1024;
    const files = [];
    let total = 0;
    const pkgFile = join(dir, 'package.json');
    if (existsSync(pkgFile)) {
      try {
        const content = readFileSync(pkgFile, 'utf8');
        total += content.length;
        files.push({ path: 'package.json', content });
      } catch {
        // 忽略
      }
    }
    let entry = (params.get('types') ?? '').trim().replace(/^\.\//, '');
    if (!entry) {
      entry = existsSync(join(dir, 'index.d.ts')) ? 'index.d.ts' : '';
    }
    if (!entry) return files;

    const normalizeRel = (rel) => {
      const parts = [];
      for (const part of rel.split('/')) {
        if (!part || part === '.') continue;
        if (part === '..') parts.pop();
        else parts.push(part);
      }
      return parts.join('/');
    };
    const seen = new Set();
    const queue = [entry];
    while (queue.length) {
      const rel = queue.pop();
      if (seen.has(rel)) continue;
      if (seen.size >= MAX_FILES || total >= MAX_BYTES) break;
      const full = join(dir, rel);
      let stats;
      try {
        stats = statSync(full);
      } catch {
        continue;
      }
      if (!stats.isFile() || stats.size > 2 * 1024 * 1024) continue;
      let content;
      try {
        content = readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      if (total + content.length > MAX_BYTES) continue;
      seen.add(rel);
      total += content.length;
      files.push({ path: rel, content });
      const specRe = /['"]((?:\.\.?\/)[^'"]+)['"]/g;
      let match;
      while ((match = specRe.exec(content))) {
        const slash = rel.lastIndexOf('/');
        const base = normalizeRel(
          `${slash >= 0 ? rel.slice(0, slash) + '/' : ''}${match[1]}`,
        );
        if (!base) continue;
        // 声明文件里按 ESM 习惯写成 `.js` / `.mjs` / `.cjs`，要映射回同名 `.d.ts`
        const candidates = [
          base,
          `${base}.d.ts`,
          `${base}.d.mts`,
          `${base}.d.cts`,
          `${base}/index.d.ts`,
        ];
        for (const [ext, repl] of [
          ['.js', '.d.ts'],
          ['.mjs', '.d.mts'],
          ['.cjs', '.d.cts'],
        ]) {
          if (base.endsWith(ext)) {
            const stem = base.slice(0, -ext.length);
            candidates.push(stem + repl);
            if (repl !== '.d.ts') candidates.push(`${stem}.d.ts`);
          }
        }
        for (const candidate of candidates) {
          if (existsSync(join(dir, candidate))) {
            queue.push(candidate);
            break;
          }
        }
      }
    }
    return files;
  },
};

/** 网页 IDE 目录列表里直接隐藏的目录：与 src-tauri/src/cmd/web_ide.rs 保持一致 */
const HIDDEN_IDE_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'target',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.output',
  '.svelte-kit',
  '.turbo',
  '.cache',
  '.parcel-cache',
  '.pnpm-store',
  '.venv',
  'venv',
  '__pycache__',
  '.gradle',
  'coverage',
]);

// ---- 网页 IDE：回收站 / 复制 / 搜索 / Git 状态 / 本机打开（与 Rust 侧 web_ide_* 语义对齐） ----

const IDE_TRASH_TTL_MS = 24 * 60 * 60 * 1000;
const IDE_SEARCH_MAX_HITS = 200;
const IDE_SEARCH_MAX_FILES = 20000;
const IDE_SEARCH_MAX_BYTES = 512 * 1024;
const IDE_SEARCH_MAX_LINE_HITS = 5;
const IDE_TODO_MAX_HITS = 400;
const IDE_TODO_MAX_PER_FILE = 30;
const IDE_REVIEW_MAX_FILES = 800;
const IDE_REVIEW_MAX_BYTES = 512 * 1024;
const IDE_REVIEW_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.mts',
  '.cts',
  '.tsx',
  '.vue',
  '.html',
  '.htm',
]);

const IDE_WORD_CHAR_RE = /[A-Za-z0-9_$]/;

/** 全词匹配：手写边界扫描，不用 lookbehind（旧 WebView 不支持会 SyntaxError） */
function ideWholeWordIncludes(hay, needle) {
  let from = 0;
  while (from <= hay.length) {
    const index = hay.indexOf(needle, from);
    if (index < 0) return false;
    const before = index > 0 ? hay[index - 1] : undefined;
    const after =
      index + needle.length < hay.length
        ? hay[index + needle.length]
        : undefined;
    if (
      !(before !== undefined && IDE_WORD_CHAR_RE.test(before)) &&
      !(after !== undefined && IDE_WORD_CHAR_RE.test(after))
    ) {
      return true;
    }
    from = index + 1;
  }
  return false;
}

/** 与 Rust 侧 TextMatcher / 前端 web-ide-search 同口径：字面量匹配，可选区分大小写 / 全词 */
function ideCreateMatcher(needle, matchCase, wholeWord) {
  if (!needle) return () => false;
  const lowerNeedle = matchCase ? needle : needle.toLowerCase();
  if (!wholeWord) {
    if (matchCase) return (text) => text.includes(needle);
    return (text) => text.toLowerCase().includes(lowerNeedle);
  }
  if (matchCase) return (text) => ideWholeWordIncludes(text, needle);
  return (text) => ideWholeWordIncludes(text.toLowerCase(), lowerNeedle);
}

// 与前端 TODO_PATTERN 同口径：关键词可带 `(负责人)` / `[标签]`，后接冒号 / 短横线 / 空白 / 行尾
const IDE_TODO_LINE_RE =
  /\b(?:TODO|FIXME|HACK|NOTE|XXX)\b(?:\s*(?:\([^)\]\s][^)\]]*\)|\[[^)\]\s][^)\]]*\]))?(?:\s*[:：-]\s*|\s+|$)/i;

function ideLineHasTodo(line) {
  return IDE_TODO_LINE_RE.test(line);
}

function ideTrashRoot() {
  return join(resolveHome(), 'ide-trash');
}

function ideSafeToken(token) {
  return typeof token === 'string' && /^[A-Za-z0-9-]+$/.test(token);
}

function ideMovePath(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  try {
    renameSync(from, to);
  } catch {
    cpSync(from, to, { recursive: true });
    rmSync(from, { recursive: true, force: true });
  }
}

function ideCleanupTrash(root) {
  let entries;
  try {
    entries = readdirSync(root);
  } catch {
    return;
  }
  const now = Date.now();
  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    try {
      const meta = JSON.parse(readFileSync(join(root, name), 'utf8'));
      if (!meta || typeof meta.at !== 'number') continue;
      if (now - meta.at <= IDE_TRASH_TTL_MS) continue;
      const token = name.slice(0, -5);
      if (ideSafeToken(token)) {
        rmSync(join(root, token), { recursive: true, force: true });
      }
      rmSync(join(root, name), { force: true });
    } catch {
      // 坏条目忽略
    }
  }
}

function ideTrash(file) {
  if (!existsSync(file)) throw new Error('source does not exist');
  const root = ideTrashRoot();
  mkdirSync(root, { recursive: true });
  ideCleanupTrash(root);
  const millis = Date.now();
  let token = `t${millis}`;
  let suffix = 1;
  while (existsSync(join(root, token))) {
    suffix += 1;
    token = `t${millis}-${suffix}`;
  }
  const name = basename(file);
  const entryDir = join(root, token);
  mkdirSync(entryDir, { recursive: true });
  ideMovePath(file, join(entryDir, name));
  writeFileSync(
    join(root, `${token}.json`),
    JSON.stringify({ path: file, name, at: millis }),
  );
  return token;
}

function ideRestore(token) {
  if (!ideSafeToken(token)) throw new Error('invalid token');
  const root = ideTrashRoot();
  const metaPath = join(root, `${token}.json`);
  if (!existsSync(metaPath)) throw new Error('trash entry not found');
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  const stored = join(root, token, meta.name);
  if (!existsSync(stored)) {
    rmSync(metaPath, { force: true });
    throw new Error('trash entry is empty');
  }
  if (existsSync(meta.path)) throw new Error('target already exists');
  ideMovePath(stored, meta.path);
  rmSync(join(root, token), { recursive: true, force: true });
  rmSync(metaPath, { force: true });
  return meta.path;
}

function idePurge(token) {
  if (!ideSafeToken(token)) return;
  const root = ideTrashRoot();
  rmSync(join(root, token), { recursive: true, force: true });
  rmSync(join(root, `${token}.json`), { force: true });
}

function ideUniqueDest(dir, name) {
  const first = join(dir, name);
  if (!existsSync(first)) return first;
  const ext = extnameOf(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  for (let index = 2; index < 100000; index += 1) {
    const next = ext ? `${stem} (${index})${ext}` : `${name} (${index})`;
    const candidate = join(dir, next);
    if (!existsSync(candidate)) return candidate;
  }
  return first;
}

function extnameOf(name) {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot);
}

function ideCopy(from, toDir, newName) {
  if (!existsSync(from)) throw new Error('source does not exist');
  if (!statSync(toDir).isDirectory()) throw new Error('target is not a folder');
  let base;
  if (typeof newName === 'string' && newName.trim()) {
    const trimmed = newName.trim();
    if (
      trimmed === '.' ||
      trimmed === '..' ||
      trimmed.includes('/') ||
      trimmed.includes('\\')
    ) {
      throw new Error('invalid name');
    }
    base = trimmed;
  } else {
    base = basename(from);
  }
  if (statSync(from).isDirectory()) {
    const realFrom = resolvePath(from);
    const realDest = resolvePath(toDir);
    if (realDest === realFrom || realDest.startsWith(realFrom + sep)) {
      throw new Error('cannot copy a folder into itself');
    }
  }
  const target = ideUniqueDest(toDir, base);
  cpSync(from, target, { recursive: true });
  return target;
}

function ideSearch(root, query, searchContent, options = {}) {
  const needle = query.trim();
  if (!needle) return [];
  const matchCase = Boolean(options.matchCase);
  const wholeWord = Boolean(options.wholeWord);
  const matches = ideCreateMatcher(needle, matchCase, wholeWord);
  const hits = [];
  let visited = 0;
  const walk = (dir) => {
    if (hits.length >= IDE_SEARCH_MAX_HITS || visited >= IDE_SEARCH_MAX_FILES) {
      return;
    }
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const items = [];
    for (const entry of entries) {
      const name = entry.name;
      const full = join(dir, name);
      let stats;
      try {
        stats = statSync(full);
      } catch {
        continue;
      }
      const isDir = stats.isDirectory();
      if (isDir) {
        if (HIDDEN_IDE_DIRS.has(name)) continue;
      } else if (name === '.DS_Store' || name === 'Thumbs.db') {
        continue;
      }
      items.push({ name, full, isDir, stats });
    }
    items.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    for (const item of items) {
      if (
        hits.length >= IDE_SEARCH_MAX_HITS ||
        visited >= IDE_SEARCH_MAX_FILES
      ) {
        return;
      }
      visited += 1;
      if (matches(item.name)) {
        hits.push({
          name: item.name,
          path: item.full,
          isDir: item.isDir,
          mtime: Math.round(item.stats.mtimeMs),
          line: null,
          preview: null,
        });
      }
      if (item.isDir) {
        walk(item.full);
        continue;
      }
      if (!searchContent) continue;
      if (item.stats.size > IDE_SEARCH_MAX_BYTES) continue;
      let bytes;
      try {
        bytes = readFileSync(item.full);
      } catch {
        continue;
      }
      if (bytes.subarray(0, 4096).includes(0)) continue;
      const text = bytes.toString('utf8');
      if (!Buffer.from(text, 'utf8').equals(bytes)) continue;
      const lines = text.split(/\r?\n/);
      let inFile = 0;
      for (let index = 0; index < lines.length; index += 1) {
        if (
          inFile >= IDE_SEARCH_MAX_LINE_HITS ||
          hits.length >= IDE_SEARCH_MAX_HITS
        ) {
          break;
        }
        const line = lines[index];
        if (!matches(line)) continue;
        hits.push({
          name: item.name,
          path: item.full,
          isDir: false,
          mtime: Math.round(item.stats.mtimeMs),
          line: index + 1,
          preview: [...line.trim()].slice(0, 140).join(''),
        });
        inFile += 1;
      }
    }
  };
  walk(root);
  return hits;
}

function ideTodos(root) {
  const hits = [];
  let visited = 0;
  const walk = (dir) => {
    if (hits.length >= IDE_TODO_MAX_HITS || visited >= IDE_SEARCH_MAX_FILES) {
      return;
    }
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const items = [];
    for (const entry of entries) {
      const name = entry.name;
      const full = join(dir, name);
      let stats;
      try {
        stats = statSync(full);
      } catch {
        continue;
      }
      const isDir = stats.isDirectory();
      if (isDir) {
        if (HIDDEN_IDE_DIRS.has(name)) continue;
      } else if (name === '.DS_Store' || name === 'Thumbs.db') {
        continue;
      }
      items.push({ name, full, isDir, stats });
    }
    items.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    for (const item of items) {
      if (hits.length >= IDE_TODO_MAX_HITS || visited >= IDE_SEARCH_MAX_FILES) {
        return;
      }
      visited += 1;
      if (item.isDir) {
        walk(item.full);
        continue;
      }
      if (item.stats.size > IDE_SEARCH_MAX_BYTES) continue;
      let bytes;
      try {
        bytes = readFileSync(item.full);
      } catch {
        continue;
      }
      if (bytes.subarray(0, 4096).includes(0)) continue;
      const text = bytes.toString('utf8');
      if (!Buffer.from(text, 'utf8').equals(bytes)) continue;
      const lines = text.split(/\r?\n/);
      let inFile = 0;
      for (let index = 0; index < lines.length; index += 1) {
        if (
          inFile >= IDE_TODO_MAX_PER_FILE ||
          hits.length >= IDE_TODO_MAX_HITS
        ) {
          break;
        }
        const line = lines[index];
        if (!ideLineHasTodo(line)) continue;
        hits.push({
          name: item.name,
          path: item.full,
          isDir: false,
          mtime: Math.round(item.stats.mtimeMs),
          line: index + 1,
          preview: [...line.trim()].slice(0, 160).join(''),
        });
        inFile += 1;
      }
    }
  };
  walk(root);
  return hits;
}

function ideReviewFiles(root) {
  const files = [];
  let visited = 0;
  const walk = (dir) => {
    if (
      files.length >= IDE_REVIEW_MAX_FILES ||
      visited >= IDE_SEARCH_MAX_FILES
    ) {
      return;
    }
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const items = [];
    for (const entry of entries) {
      const name = entry.name;
      const full = join(dir, name);
      let stats;
      try {
        stats = statSync(full);
      } catch {
        continue;
      }
      const isDir = stats.isDirectory();
      if (isDir) {
        if (HIDDEN_IDE_DIRS.has(name)) continue;
      } else if (name === '.DS_Store' || name === 'Thumbs.db') {
        continue;
      }
      items.push({ name, full, isDir, stats });
    }
    items.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    for (const item of items) {
      if (
        files.length >= IDE_REVIEW_MAX_FILES ||
        visited >= IDE_SEARCH_MAX_FILES
      ) {
        return;
      }
      visited += 1;
      if (item.isDir) {
        walk(item.full);
        continue;
      }
      if (item.stats.size > IDE_REVIEW_MAX_BYTES) continue;
      if (!IDE_REVIEW_EXTENSIONS.has(extnameOf(item.name).toLowerCase()))
        continue;
      files.push({
        path: item.full,
        size: item.stats.size,
        mtime: Math.round(item.stats.mtimeMs),
      });
    }
  };
  walk(root);
  return files;
}

function ideGitStatus(root) {
  const empty = { available: false, branch: '', entries: [] };
  let raw;
  try {
    raw = execFileSync(
      'git',
      ['-C', root, 'status', '--porcelain=v1', '-z', '-uall'],
      {
        encoding: 'utf8',
        timeout: 5000,
        maxBuffer: 8 * 1024 * 1024,
      },
    );
  } catch {
    return empty;
  }
  let branch = '';
  try {
    branch = execFileSync(
      'git',
      ['-C', root, 'rev-parse', '--abbrev-ref', 'HEAD'],
      {
        encoding: 'utf8',
        timeout: 3000,
      },
    ).trim();
  } catch {
    branch = '';
  }
  const sepChar = root.includes('\\') && !root.includes('/') ? '\\' : '/';
  const trimmedRoot = root.replace(/[\\/]+$/, '');
  const joinRoot = (rel) =>
    `${trimmedRoot}${sepChar}${rel.split('/').join(sepChar)}`;
  const entries = [];
  const parts = raw.split('\0');
  for (let index = 0; index < parts.length; index += 1) {
    const record = parts[index];
    if (record.length < 4) continue;
    const x = record[0];
    const y = record[1];
    let status;
    if (x === '!') continue;
    else if (x === '?') status = 'U';
    else if (
      x === 'U' ||
      y === 'U' ||
      (x === 'A' && y === 'A') ||
      (x === 'D' && y === 'D')
    )
      status = 'C';
    else if (x === 'R' || y === 'R' || x === 'C' || y === 'C') status = 'R';
    else if (x === 'A' || y === 'A') status = 'A';
    else if (x === 'D' || y === 'D') status = 'D';
    else status = 'M';
    entries.push({ path: joinRoot(record.slice(3)), status });
    if (x === 'R' || y === 'R' || x === 'C' || y === 'C') index += 1;
  }
  return { available: true, branch, entries };
}

// ---- 网页 IDE：Git 提交 / 差异 / 回滚 / 历史 / 分支 / 推送拉取（与 Rust 侧 web_ide_git_* 语义对齐） ----

const IDE_GIT_ENV = {
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GIT_EDITOR: 'true',
  GCM_INTERACTIVE: 'never',
};

function ideRelInRoot(root, input) {
  const normalizedRoot = String(root).replace(/\\/g, '/').replace(/\/+$/, '');
  const normalized = String(input ?? '').replace(/\\/g, '/');
  if (normalized === normalizedRoot)
    throw new Error('path is the project root');
  if (!normalized.startsWith(`${normalizedRoot}/`))
    throw new Error('path outside project');
  const rel = normalized.slice(normalizedRoot.length + 1);
  if (
    !rel ||
    rel.split('/').some((seg) => !seg || seg === '.' || seg === '..')
  ) {
    throw new Error('invalid path');
  }
  return rel;
}

/** stdout 保持原样（porcelain 输出首字符可能是空格，trim 会破坏状态位） */
function ideGitRun(root, args, timeout = 15000) {
  try {
    const stdout = execFileSync('git', ['-C', root, ...args], {
      encoding: 'utf8',
      env: IDE_GIT_ENV,
      timeout,
      maxBuffer: 8 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, stdout: String(stdout ?? ''), stderr: '' };
  } catch (error) {
    const stderr = error && error.stderr ? String(error.stderr).trim() : '';
    const stdout = error && error.stdout ? String(error.stdout).trim() : '';
    return {
      ok: false,
      stdout: '',
      stderr: stderr || stdout || String((error && error.message) || error),
    };
  }
}

function ideGitSynthNewFileDiff(rel, abs) {
  let stats;
  try {
    stats = statSync(abs);
  } catch {
    return '';
  }
  if (!stats.isFile()) return '';
  if (stats.size > 2 * 1024 * 1024) {
    return `diff --git a/${rel} b/${rel}\n(new file is larger than 2 MB)\n`;
  }
  let bytes;
  try {
    bytes = readFileSync(abs);
  } catch {
    return '';
  }
  if (bytes.subarray(0, 4096).includes(0)) {
    return `diff --git a/${rel} b/${rel}\nBinary file\n`;
  }
  const content = bytes.toString('utf8');
  const list =
    content === ''
      ? []
      : (content.endsWith('\n') ? content.slice(0, -1) : content).split('\n');
  const out = [
    `diff --git a/${rel} b/${rel}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${rel}`,
    `@@ -0,0 +1,${list.length} @@`,
  ];
  for (const line of list) out.push(`+${line}`);
  return `${out.join('\n')}\n`;
}

function ideGitDiff(root, file) {
  const rel = ideRelInRoot(root, file);
  const diff = ideGitRun(root, ['diff', 'HEAD', '--', rel]);
  const text = diff.ok ? diff.stdout : '';
  if (text.trim()) return text;
  const status = ideGitRun(root, [
    'status',
    '--porcelain=v1',
    '-z',
    '-uall',
    '--',
    rel,
  ]);
  const code = status.ok ? status.stdout : '';
  if (code.startsWith('??') || code.startsWith('A ')) {
    return ideGitSynthNewFileDiff(rel, file);
  }
  return text;
}

function ideGitCommit(root, message, paths, amend, push) {
  const text = String(message ?? '').trim();
  if (!text) throw new Error('commit message is empty');
  const list = (Array.isArray(paths) ? paths : []).map((item) =>
    ideRelInRoot(root, item),
  );
  if (!list.length && !amend) throw new Error('no files selected');
  if (list.length) {
    const added = ideGitRun(root, ['add', '-A', '--', ...list], 30000);
    if (!added.ok) throw new Error(`git add failed: ${added.stderr}`);
  }
  const args = ['commit', '-m', text];
  if (amend) args.push('--amend');
  if (list.length) args.push('--', ...list);
  const committed = ideGitRun(root, args, 30000);
  if (!committed.ok) throw new Error(`git commit failed: ${committed.stderr}`);
  const hash = ideGitRun(root, ['rev-parse', '--short', 'HEAD']).stdout.trim();
  const summary = ideGitRun(root, ['log', '-1', '--pretty=%s']).stdout.trim();
  let pushError = null;
  if (push) {
    const pushed = ideGitRun(root, ['push'], 60000);
    if (!pushed.ok) pushError = pushed.stderr;
  }
  return { hash, summary, pushError };
}

function ideGitDiscard(root, paths) {
  const list = (Array.isArray(paths) ? paths : []).map((item) => ({
    abs: item,
    rel: ideRelInRoot(root, item),
  }));
  const status = ideGitRun(root, ['status', '--porcelain=v1', '-z', '-uall']);
  if (!status.ok) throw new Error(`git status failed: ${status.stderr}`);
  const codes = new Map();
  const records = status.stdout.split('\0');
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (record.length < 4) continue;
    const x = record[0];
    const y = record[1];
    codes.set(record.slice(3), { x, y });
    if (x === 'R' || y === 'R' || x === 'C' || y === 'C') index += 1;
  }
  const failures = [];
  for (const { abs, rel } of list) {
    const code = codes.get(rel);
    if (!code) continue;
    if (code.x === '?' && code.y === '?') {
      try {
        rmSync(abs, { recursive: true, force: true });
      } catch (error) {
        failures.push(`${rel}: ${error}`);
      }
      continue;
    }
    if (code.x === 'A') {
      ideGitRun(root, ['rm', '-f', '--cached', '--ignore-unmatch', '--', rel]);
      try {
        rmSync(abs, { force: true });
      } catch (error) {
        failures.push(`${rel}: ${error}`);
      }
      continue;
    }
    const restored = ideGitRun(root, ['checkout', 'HEAD', '--', rel]);
    if (!restored.ok) failures.push(`${rel}: ${restored.stderr}`);
  }
  if (failures.length) throw new Error(failures.join('; '));
}

function ideGitCommitFiles(root, hash) {
  const result = ideGitRun(root, [
    'diff-tree',
    '--no-commit-id',
    '--name-status',
    '-r',
    '--no-renames',
    hash,
  ]);
  if (!result.ok) throw new Error(`git show failed: ${result.stderr}`);
  const files = [];
  for (const line of result.stdout.split('\n')) {
    if (!line.trim()) continue;
    const [code, rel] = line.split('\t');
    if (!code || !rel) continue;
    files.push({
      path: join(root, rel),
      rel,
      status: code[0] || 'M',
    });
  }
  return files;
}

function ideGitCommitFile(root, hash, file) {
  const rel = ideRelInRoot(root, file);
  const oldVersion = ideGitRun(root, ['show', `${hash}^:${rel}`]);
  const newVersion = ideGitRun(root, ['show', `${hash}:${rel}`]);
  return {
    old: oldVersion.ok ? oldVersion.stdout : '',
    new: newVersion.ok ? newVersion.stdout : '',
  };
}

function ideGitBlame(root, file) {
  const rel = ideRelInRoot(root, file);
  const result = ideGitRun(root, ['blame', '--line-porcelain', '--', rel]);
  if (!result.ok) return [];
  const lines = [];
  let pending = null;
  let author = '';
  let authorTime = 0;
  let summary = '';
  for (const raw of result.stdout.split('\n')) {
    if (pending) {
      if (raw.startsWith('\t')) {
        const uncommitted = /^0+$/.test(pending.hash);
        lines.push({
          line: pending.line,
          hash: pending.hash,
          shortHash: pending.hash.slice(0, 7),
          author: uncommitted ? '' : author,
          authorTime: uncommitted ? 0 : authorTime,
          summary: uncommitted ? '' : summary,
          uncommitted,
        });
        pending = null;
        author = '';
        authorTime = 0;
        summary = '';
        continue;
      }
      if (raw.startsWith('author ')) author = raw.slice(7).trim();
      else if (raw.startsWith('author-time '))
        authorTime = Number.parseInt(raw.slice(12).trim(), 10) || 0;
      else if (raw.startsWith('summary ')) summary = raw.slice(8).trim();
      continue;
    }
    const match = /^\^?([0-9a-f]{7,40}) \d+ (\d+)(?: \d+)?$/.exec(raw.trim());
    if (match) pending = { hash: match[1], line: Number(match[2]) };
  }
  return lines;
}

function ideGitLog(root, limit, file) {
  const max = Math.min(Math.max(Number.isFinite(limit) ? limit : 30, 1), 200);
  const args = [
    'log',
    '-n',
    String(max),
    '--pretty=format:%H%x1f%h%x1f%an%x1f%ar%x1f%s%x1e',
  ];
  if (file && String(file).trim()) {
    args.push('--', ideRelInRoot(root, String(file).trim()));
  }
  const result = ideGitRun(root, args);
  if (!result.ok) return [];
  return result.stdout
    .split('\x1e')
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const fields = record.split('\x1f');
      if (fields.length < 5) return null;
      return {
        hash: fields[0],
        shortHash: fields[1],
        author: fields[2],
        date: fields[3],
        subject: fields[4],
      };
    })
    .filter(Boolean);
}

function ideGitGraph(root, limit) {
  const max = Math.min(Math.max(Number.isFinite(limit) ? limit : 80, 1), 300);
  const result = ideGitRun(root, [
    'log',
    '--all',
    '--topo-order',
    '-n',
    String(max),
    '--pretty=format:%H%x1f%h%x1f%P%x1f%an%x1f%ar%x1f%s%x1f%D%x1e',
  ]);
  if (!result.ok) return [];
  return result.stdout
    .split('\x1e')
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const fields = record.split('\x1f');
      if (fields.length < 7) return null;
      return {
        hash: fields[0],
        shortHash: fields[1],
        parents: fields[2].split(/\s+/).filter(Boolean),
        author: fields[3],
        date: fields[4],
        subject: fields[5],
        refs: fields[6]
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean)
          .map((value) => value.replace(/^HEAD -> /, '').replace(/^tag: /, '')),
      };
    })
    .filter(Boolean);
}

function ideGitApplyPatch(root, patch, cached, reverse) {
  if (typeof patch !== 'string' || !patch.trim()) {
    throw new Error('empty patch');
  }
  const args = ['-C', root, 'apply', '--whitespace=nowarn'];
  if (cached) args.push('--cached');
  if (reverse) args.push('-R');
  args.push('-');
  try {
    execFileSync('git', args, {
      encoding: 'utf8',
      env: IDE_GIT_ENV,
      timeout: 15000,
      input: patch,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (error) {
    const stderr = error && error.stderr ? String(error.stderr).trim() : '';
    throw new Error(stderr || String((error && error.message) || error));
  }
}

function ideKillPort(port) {
  const value = Number(port);
  if (!Number.isInteger(value) || value < 1024 || value > 65535) {
    throw new Error('invalid port');
  }
  if (process.platform === 'win32') {
    const raw = execFileSync('netstat', ['-ano', '-p', 'tcp'], {
      encoding: 'utf8',
      timeout: 5000,
    });
    const pids = new Set();
    for (const line of raw.split(/\r?\n/)) {
      const cols = line.trim().split(/\s+/);
      if (
        cols.length >= 5 &&
        cols[1].endsWith(`:${value}`) &&
        cols[3].toUpperCase() === 'LISTENING'
      ) {
        pids.add(cols[4]);
      }
    }
    if (!pids.size) throw new Error(`no process listening on port ${value}`);
    for (const pid of pids) {
      editTry(() => execFileSync('taskkill', ['/PID', pid, '/T', '/F']));
    }
    return `killed pid ${Array.from(pids).join(',')}`;
  }
  const raw = execFileSync('lsof', ['-ti', `tcp:${value}`, '-sTCP:LISTEN'], {
    encoding: 'utf8',
    timeout: 5000,
  });
  const pids = raw.split(/\s+/).filter((item) => /^\d+$/.test(item));
  if (!pids.length) throw new Error(`no process listening on port ${value}`);
  for (const pid of pids) {
    editTry(() => execFileSync('kill', ['-9', pid]));
  }
  return `killed pid ${pids.join(',')}`;
}

function editTry(fn) {
  try {
    fn();
  } catch {
    // 进程可能已退出
  }
}

const ideScriptChildren = new Map();

function ideScriptManager(root) {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(join(root, 'yarn.lock'))) return 'yarn';
  if (
    existsSync(join(root, 'bun.lockb')) ||
    existsSync(join(root, 'bun.lock'))
  ) {
    return 'bun';
  }
  return 'npm';
}

function ideScriptRun(root, name) {
  const scriptName = String(name ?? '').trim();
  if (
    !scriptName ||
    scriptName.startsWith('-') ||
    !/^[A-Za-z0-9:_.\-/]+$/.test(scriptName)
  ) {
    throw new Error('invalid script name');
  }
  const manager = ideScriptManager(root);
  const key = `${root}\u0000${scriptName}`;
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(manager, ['run', scriptName], {
      cwd: root,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    ideScriptChildren.set(key, child);
    let output = '';
    const append = (chunk) => {
      if (output.length >= 64000) return;
      output += chunk.toString('utf8');
    };
    child.stdout?.on('data', append);
    child.stderr?.on('data', append);
    child.on('error', (error) => {
      if (ideScriptChildren.get(key) === child) ideScriptChildren.delete(key);
      reject(error);
    });
    child.on('close', (code) => {
      if (ideScriptChildren.get(key) === child) ideScriptChildren.delete(key);
      resolve({
        code: typeof code === 'number' ? code : -1,
        durationMs: Date.now() - started,
        output: output.slice(0, 64000),
      });
    });
  });
}

function ideScriptStop(root, name) {
  const key = `${root}\u0000${String(name ?? '').trim()}`;
  const child = ideScriptChildren.get(key);
  if (!child) return;
  if (process.platform === 'win32' && child.pid) {
    editTry(() =>
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F']),
    );
  } else {
    editTry(() => child.kill('SIGKILL'));
  }
}

function ideGitBranches(root) {
  const current = ideGitRun(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const listed = ideGitRun(root, ['branch', '--format=%(refname:short)']);
  return {
    current: current.ok ? current.stdout.trim() : '',
    branches: listed.ok
      ? listed.stdout
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
      : [],
  };
}

function ideValidateBranchName(name) {
  const value = String(name ?? '').trim();
  if (!value) throw new Error('branch name is empty');
  if (
    value.startsWith('-') ||
    /\s/.test(value) ||
    value.includes('..') ||
    /[~^:]/.test(value)
  ) {
    throw new Error('invalid branch name');
  }
  return value;
}

function ideGitCheckout(root, branch) {
  const name = ideValidateBranchName(branch);
  const out = ideGitRun(root, ['checkout', name], 30000);
  if (!out.ok) throw new Error(out.stderr);
}

function ideGitBranchCreate(root, name, checkout) {
  const next = ideValidateBranchName(name);
  const out =
    checkout === false
      ? ideGitRun(root, ['branch', next], 20000)
      : ideGitRun(root, ['checkout', '-b', next], 20000);
  if (!out.ok) throw new Error(out.stderr);
}

function ideGitPush(root) {
  const out = ideGitRun(root, ['push'], 60000);
  if (!out.ok) throw new Error(out.stderr);
  return out.stdout.trim();
}

function ideGitPull(root) {
  const out = ideGitRun(root, ['pull', '--no-edit'], 60000);
  if (!out.ok) throw new Error(out.stderr);
  return out.stdout.trim();
}

/** 提交前远端冲突检查：与 Rust 侧 web_ide_git_check_conflicts 语义对齐 */
function ideGitCheckConflicts(root) {
  const result = {
    available: false,
    branch: '',
    upstream: null,
    ahead: 0,
    behind: 0,
    localChanged: 0,
    remoteChanged: 0,
    conflicts: [],
    fetched: false,
    error: null,
  };
  const status = ideGitRun(root, ['status', '--porcelain=v1', '-z', '-uall']);
  if (!status.ok) return result;
  result.available = true;
  const branch = ideGitRun(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  result.branch = branch.ok ? branch.stdout.trim() : '';
  const locals = new Map();
  const records = status.stdout.split('\0');
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (record.length < 4) continue;
    const x = record[0];
    const y = record[1];
    let letter = 'M';
    if (x === '?') letter = 'U';
    else if (
      x === 'U' ||
      y === 'U' ||
      (x === 'A' && y === 'A') ||
      (x === 'D' && y === 'D')
    ) {
      letter = 'C';
    } else if (x === 'R' || y === 'R' || x === 'C' || y === 'C') letter = 'R';
    else if (x === 'A' || y === 'A') letter = 'A';
    else if (x === 'D' || y === 'D') letter = 'D';
    locals.set(record.slice(3), letter);
    if (x === 'R' || y === 'R' || x === 'C' || y === 'C') index += 1;
  }
  result.localChanged = locals.size;
  const upstream = ideGitRun(root, [
    'rev-parse',
    '--abbrev-ref',
    '--symbolic-full-name',
    '@{u}',
  ]);
  const up = upstream.ok ? upstream.stdout.trim() : '';
  if (!up) return result;
  result.upstream = up;
  const fetched = ideGitRun(root, ['fetch', '--prune'], 20000);
  result.fetched = fetched.ok;
  const error = fetched.ok
    ? null
    : (fetched.stderr.split('\n')[0] || 'git fetch failed').slice(0, 240);
  const base = ideGitRun(root, ['merge-base', 'HEAD', up]);
  if (!base.ok) {
    result.error =
      error ||
      (base.stderr.split('\n')[0] || 'git merge-base failed').slice(0, 240);
    return result;
  }
  result.error = error;
  const counts = ideGitRun(root, [
    'rev-list',
    '--left-right',
    '--count',
    `HEAD...${up}`,
  ]);
  if (counts.ok) {
    const [ahead, behind] = counts.stdout.trim().split(/\s+/);
    result.ahead = Number.parseInt(ahead ?? '', 10) || 0;
    result.behind = Number.parseInt(behind ?? '', 10) || 0;
  }
  const diff = ideGitRun(root, [
    'diff',
    '--name-only',
    `${base.stdout.trim()}..${up}`,
  ]);
  const remoteFiles = new Set(
    diff.ok
      ? diff.stdout
          .split('\n')
          .map((line) => line.trim().replace(/\\/g, '/'))
          .filter(Boolean)
      : [],
  );
  result.remoteChanged = remoteFiles.size;
  result.conflicts = [...locals.entries()]
    .filter(([rel]) => remoteFiles.has(rel))
    .map(([rel, code]) => ({
      path: join(root, rel),
      rel,
      status: code,
    }));
  return result;
}

function ideSpawnDetached(command, args) {
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

function ideReveal(file) {
  if (process.platform === 'darwin') {
    ideSpawnDetached('open', ['-R', file]);
  } else if (process.platform === 'win32') {
    ideSpawnDetached('explorer', [`/select,${file}`]);
  } else {
    const dir = statSync(file).isDirectory() ? file : dirname(file);
    ideSpawnDetached('xdg-open', [dir]);
  }
}

function ideOpenTerminal(dir) {
  if (process.platform === 'darwin') {
    ideSpawnDetached('open', ['-a', 'Terminal', dir]);
  } else if (process.platform === 'win32') {
    const child = spawn('cmd', ['/c', 'start', 'cmd'], {
      cwd: dir,
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', () => {});
    child.unref();
  } else {
    ideSpawnDetached('x-terminal-emulator', [
      '-e',
      'bash',
      '-c',
      `cd '${dir.replace(/'/g, "'\\''")}' && exec bash`,
    ]);
  }
}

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

/** 浏览器主页里的 Bergamot 模型文件：只放行数据目录 bergamot-models 下的 .bin/.spm */
function isEngineModelFile(file) {
  const ext = extname(file).toLowerCase();
  if (ext !== '.bin' && ext !== '.spm') return false;
  try {
    const root = realpathSync(join(HOME, 'bergamot-models')) + sep;
    return realpathSync(file).toLowerCase().startsWith(root.toLowerCase());
  } catch {
    return false;
  }
}

/** 浏览器主页里的完整词库 JSON：只放行数据目录 dict/zh-en-dict-full.json */
function isDictionaryPackFile(file) {
  try {
    const target = realpathSync(join(HOME, 'dict', 'zh-en-dict-full.json'));
    return realpathSync(file).toLowerCase() === target.toLowerCase();
  } catch {
    return false;
  }
}

function sendFile(req, res, file) {
  const ext = file.slice(file.lastIndexOf('.')).toLowerCase();
  const type =
    MEDIA_TYPES[ext] ||
    (isDictionaryPackFile(file)
      ? 'application/json; charset=utf-8'
      : isEngineModelFile(file)
        ? 'application/octet-stream'
        : null);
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

/** 与 Rust core/project.rs 一致：启动脚本统一 npm */
function terminalPackageManager(_dir) {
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
      // ---- 浏览器预览里的 LSP 桥：typescript-language-server --stdio 与前端之间转发 JSON-RPC ----
      const lspSessions = new Map();
      // 与终端一样全页共用一条 SSE，帧形如 { id, message } / { id, exit }
      const lspHub = new Set();
      const pushLspEvent = (event) => {
        const frame = `data: ${JSON.stringify(event)}\n\n`;
        for (const client of lspHub) {
          try {
            client.write(frame);
          } catch {
            lspHub.delete(client);
          }
        }
      };
      const stopLspSession = (id) => {
        const session = lspSessions.get(id);
        if (!session) return;
        lspSessions.delete(id);
        try {
          session.child.kill();
        } catch {
          // 进程可能已经退出
        }
      };
      const startLspSession = (id, root) => {
        let isDir = false;
        try {
          isDir = statSync(root).isDirectory();
        } catch {
          isDir = false;
        }
        if (!isDir) throw new Error(`project folder no longer exists: ${root}`);
        stopLspSession(id);
        const cli = join(
          REPO_ROOT,
          'node_modules',
          'typescript-language-server',
          'lib',
          'cli.mjs',
        );
        if (!existsSync(cli)) {
          throw new Error('typescript-language-server is not installed');
        }
        const nodeBinDir = dirname(process.execPath);
        const pathKey =
          Object.keys(process.env).find(
            (key) => key.toLowerCase() === 'path',
          ) ?? 'PATH';
        const env = {
          ...process.env,
          [pathKey]: [
            join(REPO_ROOT, 'node_modules', '.bin'),
            nodeBinDir,
            process.env[pathKey] ?? '',
          ]
            .filter(Boolean)
            .join(isWindows ? ';' : ':'),
        };
        const child = spawn(process.execPath, [cli, '--stdio'], {
          cwd: root,
          env,
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        });
        const session = { child, buffer: Buffer.alloc(0) };
        lspSessions.set(id, session);
        child.stdout.on('data', (chunk) => {
          session.buffer = Buffer.concat([session.buffer, chunk]);
          // LSP 帧：Content-Length: N\r\n\r\n<N 字节 UTF-8 JSON>
          for (;;) {
            const headerEnd = session.buffer.indexOf('\r\n\r\n');
            if (headerEnd < 0) break;
            const header = session.buffer
              .subarray(0, headerEnd)
              .toString('utf8');
            const match = /content-length:\s*(\d+)/i.exec(header);
            if (!match) {
              session.buffer = session.buffer.subarray(headerEnd + 4);
              continue;
            }
            const length = Number(match[1]);
            const start = headerEnd + 4;
            if (session.buffer.length < start + length) break;
            const message = session.buffer
              .subarray(start, start + length)
              .toString('utf8');
            session.buffer = session.buffer.subarray(start + length);
            pushLspEvent({ id, message });
          }
        });
        child.stderr.on('data', (chunk) => {
          // 语言服务器的日志进 dev server 控制台，不混进 LSP 协议流
          const text = chunk.toString('utf8').trim();
          if (text) console.warn('[nvmd-lsp]', text);
        });
        child.on('error', (error) => {
          if (lspSessions.get(id) === session) lspSessions.delete(id);
          pushLspEvent({ id, error: String(error?.message ?? error) });
        });
        child.on('close', (code) => {
          if (lspSessions.get(id) === session) lspSessions.delete(id);
          pushLspEvent({ id, exit: typeof code === 'number' ? code : 1 });
        });
      };
      const sendLspMessage = (id, message) => {
        const session = lspSessions.get(id);
        if (!session) throw new Error('lsp session is not running');
        const payload = Buffer.from(message, 'utf8');
        session.child.stdin.write(`Content-Length: ${payload.length}\r\n\r\n`);
        session.child.stdin.write(payload);
      };

      // 每个终端各开一条 SSE 会把浏览器同源 6 条连接占满 → 额外提供一条共享流，按 { id, seq, event } 分发
      const ptyHub = new Set();
      const writePtyHub = (frame) => {
        for (const client of ptyHub) {
          try {
            client.write(frame);
          } catch {
            ptyHub.delete(client);
          }
        }
      };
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
            clientId: '',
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
        writePtyHub(
          `data: ${JSON.stringify({ id: session.id, seq, event })}\n\n`,
        );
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

        // 浏览器预览里改设置（语言 / 主题等）：直接合并写回 ~/.nvmd/setting.json，
        // 不依赖桌面端窗口桥在线（与 Rust 侧 update_settings 的合并语义一致）
        if (rest === 'update_settings' && req.method === 'POST') {
          if (!allowedOrigin(req)) {
            sendJson(res, 403, { error: 'origin not allowed' });
            return;
          }
          try {
            // 调用方可能把设置整对象包在 { payload } 里（Tauri invoke 的参数形状），
            // 这里统一解包成纯设置对象再合并，避免把 payload 字段写进 setting.json
            let patch = await readJsonBody(req);
            while (
              patch &&
              typeof patch === 'object' &&
              !Array.isArray(patch) &&
              typeof patch.payload === 'object' &&
              patch.payload &&
              Object.keys(patch).every((key) => key === 'payload')
            ) {
              patch = patch.payload;
            }
            if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
              sendJson(res, 400, { error: 'missing payload' });
              return;
            }
            const { payload: _wrapped, ...payload } = patch;
            if (!Object.keys(payload).length) {
              sendJson(res, 400, { error: 'missing payload' });
              return;
            }
            const current = readJson('setting.json', {});
            const merged = {
              ...(current && typeof current === 'object' ? current : {}),
              ...payload,
            };
            // 老版本误写入的嵌套 payload 字段清掉，防止脏数据留在设置文件里
            delete merged.payload;
            mkdirSync(HOME, { recursive: true });
            writeFileSync(
              join(HOME, 'setting.json'),
              `${JSON.stringify(merged, null, 2)}\n`,
              'utf8',
            );
            sendJson(res, 200, { ok: true, result: null });
          } catch (error) {
            sendJson(res, 500, { error: String(error) });
          }
          return;
        }

        // 网页 IDE 的文件写操作（保存 / 新建 / 新建目录 / 重命名 / 删除 / 复制 / 恢复 / 清除）：
        // 浏览器预览直写本机，不依赖桌面端窗口桥；与 Rust 侧 web_ide_* 命令语义一致
        if (
          (rest === 'web_ide_write' ||
            rest === 'web_ide_create' ||
            rest === 'web_ide_mkdir' ||
            rest === 'web_ide_rename' ||
            rest === 'web_ide_delete' ||
            rest === 'web_ide_copy' ||
            rest === 'web_ide_restore' ||
            rest === 'web_ide_purge' ||
            rest === 'web_ide_git_commit' ||
            rest === 'web_ide_git_discard' ||
            rest === 'web_ide_git_push' ||
            rest === 'web_ide_git_pull' ||
            rest === 'web_ide_git_checkout' ||
            rest === 'web_ide_git_branch_create' ||
            rest === 'web_ide_git_apply_patch' ||
            rest === 'web_ide_kill_port' ||
            rest === 'web_ide_script_run' ||
            rest === 'web_ide_script_stop') &&
          req.method === 'POST'
        ) {
          if (!allowedOrigin(req)) {
            sendJson(res, 403, { error: 'origin not allowed' });
            return;
          }
          try {
            const body = await readJsonBody(req);
            const absolutePath = (value) => {
              if (typeof value !== 'string' || !value || !isAbsolute(value)) {
                return '';
              }
              return value;
            };
            let result = null;
            if (rest === 'web_ide_script_stop') {
              ideScriptStop(body.root, body.name);
            } else if (rest === 'web_ide_script_run') {
              const root = absolutePath(body.root);
              if (!root) {
                sendJson(res, 400, { error: 'bad root' });
                return;
              }
              result = await ideScriptRun(root, body.name);
            } else if (rest === 'web_ide_kill_port') {
              result = ideKillPort(body.port);
            } else if (rest === 'web_ide_git_apply_patch') {
              const root = absolutePath(body.root);
              if (!root) {
                sendJson(res, 400, { error: 'bad root' });
                return;
              }
              ideGitApplyPatch(
                root,
                body.patch,
                body.cached === true,
                body.reverse === true,
              );
            } else if (rest.startsWith('web_ide_git_')) {
              const root = absolutePath(body.root);
              if (!root) {
                sendJson(res, 400, { error: 'bad root' });
                return;
              }
              if (rest === 'web_ide_git_commit') {
                result = ideGitCommit(
                  root,
                  body.message,
                  body.paths,
                  body.amend === true,
                  body.push === true,
                );
              } else if (rest === 'web_ide_git_discard') {
                ideGitDiscard(root, body.paths);
              } else if (rest === 'web_ide_git_push') {
                result = ideGitPush(root);
              } else if (rest === 'web_ide_git_pull') {
                result = ideGitPull(root);
              } else if (rest === 'web_ide_git_checkout') {
                ideGitCheckout(root, body.branch);
              } else if (rest === 'web_ide_git_branch_create') {
                ideGitBranchCreate(root, body.name, body.checkout !== false);
              }
            } else if (rest === 'web_ide_restore') {
              result = ideRestore(String(body.token ?? ''));
            } else if (rest === 'web_ide_purge') {
              idePurge(String(body.token ?? ''));
            } else if (rest === 'web_ide_copy') {
              const source = absolutePath(body.from);
              const targetDir = absolutePath(body.toDir);
              if (!source || !targetDir) {
                sendJson(res, 400, { error: 'bad path' });
                return;
              }
              result = ideCopy(source, targetDir, body.newName);
            } else {
              // rename / copy 的源路径参数名是 from，其余命令是 path（与 Rust 侧命令签名一致）
              const file = absolutePath(
                rest === 'web_ide_rename' ? body.from : body.path,
              );
              if (!file) {
                sendJson(res, 400, { error: 'bad path' });
                return;
              }
              if (rest === 'web_ide_write') {
                if (typeof body.content !== 'string') {
                  sendJson(res, 400, { error: 'missing content' });
                  return;
                }
                writeFileSync(file, body.content);
              } else if (rest === 'web_ide_create') {
                if (existsSync(file)) throw new Error('already exists');
                mkdirSync(dirname(file), { recursive: true });
                if (typeof body.content !== 'string') {
                  sendJson(res, 400, { error: 'missing content' });
                  return;
                }
                writeFileSync(file, body.content);
              } else if (rest === 'web_ide_mkdir') {
                if (existsSync(file)) throw new Error('already exists');
                mkdirSync(file, { recursive: true });
              } else if (rest === 'web_ide_rename') {
                const next = absolutePath(body.to);
                if (!next) {
                  sendJson(res, 400, { error: 'bad path' });
                  return;
                }
                if (file !== next) {
                  if (!existsSync(file))
                    throw new Error('source does not exist');
                  if (existsSync(next))
                    throw new Error('target already exists');
                  mkdirSync(dirname(next), { recursive: true });
                  renameSync(file, next);
                }
              } else if (rest === 'web_ide_delete') {
                result = ideTrash(file);
              }
            }
            sendJson(res, 200, { ok: true, result });
          } catch (error) {
            sendJson(res, 500, { error: String(error) });
          }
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
              const values = sanitizeAppearance(body.values);
              // 技能 / 对话是用户数据：中间件里已经存着对端推来的值就别被桌面端启动快照盖掉
              for (const key of DATA_KEYS) {
                if (typeof prefs.values[key] === 'string') {
                  values[key] = prefs.values[key];
                }
              }
              prefs.values = values;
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
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.setHeader('Connection', 'keep-alive');
              res.setHeader('X-Accel-Buffering', 'no');
              res.flushHeaders?.();
              res.write(': connected\n\n');
              const ping = setInterval(() => {
                try {
                  res.write(': ping\n\n');
                } catch {
                  // 连接已关闭
                }
              }, 15_000);
              if (!id) {
                // 共享事件流：一条连接收全页所有终端事件，消息形如 { id, seq, event }
                ptyHub.add(res);
                res.on('close', () => {
                  clearInterval(ping);
                  ptyHub.delete(res);
                });
                return;
              }
              const session = terminalSession(id);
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
              const clientId =
                typeof body.clientId === 'string' ? body.clientId : '';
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
              session.clientId = clientId;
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
              const body = await readJsonBody(req).catch(() => ({}));
              const clientId =
                typeof body?.clientId === 'string' ? body.clientId : '';
              for (const [id, session] of [...terminals.entries()]) {
                // 多标签页开发：带上 clientId 时只清理本页打开的终端
                if (
                  clientId &&
                  session.clientId &&
                  session.clientId !== clientId
                ) {
                  continue;
                }
                terminateTerminalChild(session);
                session.child = null;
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

            sendJson(res, 404, { error: `unknown pty route: ${rest}` });
          } catch (error) {
            sendJson(res, 500, { error: String(error) });
          }
          return;
        }

        // ---- 浏览器预览的 LSP 桥（typescript-language-server --stdio，HTTP + 共享 SSE） ----
        if (rest.startsWith('lsp/')) {
          if (!allowedOrigin(req)) {
            sendJson(res, 403, { error: 'origin not allowed' });
            return;
          }
          try {
            if (rest === 'lsp/events' && req.method === 'GET') {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.setHeader('Connection', 'keep-alive');
              res.setHeader('X-Accel-Buffering', 'no');
              res.flushHeaders?.();
              res.write(': connected\n\n');
              const ping = setInterval(() => {
                try {
                  res.write(': ping\n\n');
                } catch {
                  // 连接已关闭
                }
              }, 15_000);
              lspHub.add(res);
              res.on('close', () => {
                clearInterval(ping);
                lspHub.delete(res);
              });
              return;
            }
            if (rest === 'lsp/start' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const id = typeof body.id === 'string' ? body.id : '';
              const root = typeof body.root === 'string' ? body.root : '';
              if (!id || !root || !isAbsolute(root)) {
                sendJson(res, 400, { error: 'missing id or root' });
                return;
              }
              const tsserverPath = join(
                REPO_ROOT,
                'node_modules',
                'ts-lsp',
                'lib',
                'tsserver.js',
              );
              startLspSession(id, root);
              sendJson(res, 200, {
                ok: true,
                tsserverPath: existsSync(tsserverPath) ? tsserverPath : null,
              });
              return;
            }
            if (rest === 'lsp/send' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const id = typeof body.id === 'string' ? body.id : '';
              const message =
                typeof body.message === 'string' ? body.message : '';
              if (!id || !message) {
                sendJson(res, 400, { error: 'missing id or message' });
                return;
              }
              sendLspMessage(id, message);
              sendJson(res, 200, { ok: true });
              return;
            }
            if (rest === 'lsp/stop' && req.method === 'POST') {
              const body = await readJsonBody(req);
              stopLspSession(String(body.id ?? ''));
              sendJson(res, 200, { ok: true });
              return;
            }
            sendJson(res, 404, { error: `unknown lsp route: ${rest}` });
          } catch (error) {
            sendJson(res, 500, { error: String(error?.message ?? error) });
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
