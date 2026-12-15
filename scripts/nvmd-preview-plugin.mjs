// Vite dev 中间件：把 ~/.nvmd 下真实的数据文件暴露成只读 JSON，
// 供纯浏览器打开 dev server 时（browser-preview 模式）拉真实数据。
// 只在 dev server 生效，不进生产包；写入类命令不在这里做，仍由预览层抛错提示。
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  createReadStream,
} from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

const PREFIX = '/__nvmd__/';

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

const backgroundVideos = () => {
  const cache = readJson('backgrounds/videos.json', { videos: [] });
  const videos = Array.isArray(cache.videos) ? cache.videos : [];
  return videos.map((video) => {
    const id = String(video.id ?? '');
    const coverPath = join(HOME, 'backgrounds', 'covers', `${id}.jpg`);
    const safeId = /^[A-Za-z0-9_-]+$/.test(id);
    const entry = { id, src: video.src };
    if (video.coverTime !== undefined) entry.coverTime = video.coverTime;
    if (safeId && pathExists(coverPath)) {
      entry.cover = `${PREFIX}cover/${id}.jpg`;
    }
    return entry;
  });
};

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

  background_video_list: () => backgroundVideos(),
  background_cover_fill: () => backgroundVideos(),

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

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function sendFile(res, file) {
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
  res.statusCode = 200;
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', size);
  res.setHeader('Accept-Ranges', 'none');
  createReadStream(file).pipe(res);
}

/**
 * @returns {import('vite').Plugin}
 */
export default function nvmdPreviewPlugin() {
  return {
    name: 'nvmd-preview-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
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
          sendFile(res, file);
          return;
        }

        if (rest.startsWith('cover/')) {
          const file = rest.slice('cover/'.length);
          if (!/^[A-Za-z0-9_-]+\.jpg$/.test(file)) {
            res.statusCode = 400;
            res.end('bad cover id');
            return;
          }
          sendFile(res, join(HOME, 'backgrounds', 'covers', file));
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
