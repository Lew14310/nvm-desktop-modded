import { describe, expect, it } from 'vitest';

import {
  baseName,
  decodePathname,
  decodeProjectParam,
  dockOverlayInset,
  extensionOf,
  fileBadge,
  idePathFor,
  joinPath,
  languageForPath,
  languageLabel,
  projectLabel,
  relativeTo,
  webIdeWindowLabel,
} from './web-ide';

describe('baseName', () => {
  it('取 posix 与 windows 路径的最后一段', () => {
    expect(baseName('/Users/me/app/src/App.tsx')).toBe('App.tsx');
    expect(baseName('C:\\project\\src\\main.ts')).toBe('main.ts');
  });

  it('忽略末尾的分隔符', () => {
    expect(baseName('/Users/me/app/')).toBe('app');
    expect(baseName('C:\\project\\')).toBe('project');
  });

  it('只有一个名字时原样返回', () => {
    expect(baseName('package.json')).toBe('package.json');
  });
});

describe('joinPath', () => {
  it('posix 目录用 / 拼接并去掉多余尾斜杠', () => {
    expect(joinPath('/Users/me/app', 'src')).toBe('/Users/me/app/src');
    expect(joinPath('/Users/me/app/', 'src')).toBe('/Users/me/app/src');
  });

  it('windows 目录保持反斜杠', () => {
    expect(joinPath('C:\\project', 'src')).toBe('C:\\project\\src');
    expect(joinPath('C:\\project\\', 'src')).toBe('C:\\project\\src');
  });

  it('根目录不拼出双斜杠', () => {
    expect(joinPath('/', 'src')).toBe('/src');
  });
});

describe('extensionOf', () => {
  it('取小写扩展名', () => {
    expect(extensionOf('src/App.TSX')).toBe('tsx');
    expect(extensionOf('a.b.json')).toBe('json');
  });

  it('隐藏文件与无扩展名返回空串', () => {
    expect(extensionOf('.gitignore')).toBe('');
    expect(extensionOf('.env.local')).toBe('local');
    expect(extensionOf('Makefile')).toBe('');
    expect(extensionOf('file.')).toBe('');
  });
});

describe('relativeTo', () => {
  it('去掉根目录前缀并统一分隔符', () => {
    expect(relativeTo('/repo', '/repo/src/App.tsx')).toBe('src/App.tsx');
    expect(relativeTo('C:\\repo', 'C:\\repo\\src\\App.tsx')).toBe(
      'src/App.tsx',
    );
  });

  it('不在根目录下时原样返回', () => {
    expect(relativeTo('/repo', '/other/file.ts')).toBe('/other/file.ts');
  });
});

describe('languageForPath', () => {
  it('识别常见前端文件', () => {
    expect(languageForPath('/a/App.tsx')).toBe('typescriptreact');
    expect(languageForPath('/a/main.ts')).toBe('typescript');
    expect(languageForPath('/a/index.jsx')).toBe('javascriptreact');
    expect(languageForPath('/a/App.vue')).toBe('vue');
    expect(languageForPath('/a/style.scss')).toBe('scss');
    expect(languageForPath('/a/index.html')).toBe('html');
    expect(languageForPath('/a/readme.md')).toBe('markdown');
    expect(languageForPath('/a/package.json')).toBe('json');
  });

  it('识别常见配置与脚本', () => {
    expect(languageForPath('/a/.env')).toBe('ini');
    expect(languageForPath('/a/Cargo.toml')).toBe('ini');
    expect(languageForPath('/a/Dockerfile')).toBe('dockerfile');
    expect(languageForPath('/a/deploy.sh')).toBe('shell');
    expect(languageForPath('/a/tsconfig.json')).toBe('json');
  });

  it('未知扩展名退回纯文本', () => {
    expect(languageForPath('/a/archive.xyz')).toBe('plaintext');
    expect(languageForPath('/a/LICENSE')).toBe('plaintext');
  });
});

describe('fileBadge', () => {
  it('按扩展名给出短标签与色调', () => {
    expect(fileBadge('src/App.tsx')).toEqual({ label: 'TS', tone: 'ts' });
    expect(fileBadge('src/index.js')).toEqual({ label: 'JS', tone: 'js' });
    expect(fileBadge('src/App.vue')).toEqual({ label: 'VUE', tone: 'vue' });
    expect(fileBadge('package.json')).toEqual({ label: '{}', tone: 'json' });
    expect(fileBadge('index.html')).toEqual({ label: '<>', tone: 'html' });
    expect(fileBadge('logo.png')).toEqual({ label: 'IMG', tone: 'img' });
  });

  it('配置文件与隐藏文件归为 config', () => {
    expect(fileBadge('.gitignore')).toEqual({ label: 'CFG', tone: 'config' });
    expect(fileBadge('.prettierrc')).toEqual({ label: 'CFG', tone: 'config' });
    expect(fileBadge('vite.config.ts')).toEqual({ label: 'TS', tone: 'ts' });
    expect(fileBadge('Dockerfile')).toEqual({ label: 'CFG', tone: 'config' });
  });

  it('readme / license 单独处理', () => {
    expect(fileBadge('README.md')).toEqual({ label: 'MD', tone: 'md' });
    expect(fileBadge('LICENSE')).toEqual({ label: 'TXT', tone: 'text' });
  });

  it('未知类型显示 TXT', () => {
    expect(fileBadge('data.xyz')).toEqual({ label: 'TXT', tone: 'text' });
  });
});

describe('languageLabel', () => {
  it('常见语言给出展示名，其余首字母大写', () => {
    expect(languageLabel('typescript')).toBe('TypeScript');
    expect(languageLabel('javascript')).toBe('JavaScript');
    expect(languageLabel('plaintext')).toBe('Plain Text');
    expect(languageLabel('vue')).toBe('Vue');
    expect(languageLabel('json')).toBe('Json');
  });
});

describe('dockOverlayInset', () => {
  it('终端收起时铺满全屏', () => {
    expect(dockOverlayInset(true, 300)).toBe(0);
  });

  it('终端展开时让出工具栏 + 正文高度（贴底无留边）', () => {
    expect(dockOverlayInset(false, 300)).toBe(340);
    expect(dockOverlayInset(false, 0)).toBe(40);
    expect(dockOverlayInset(false, -20)).toBe(40);
  });
});

describe('projectLabel', () => {
  it('别名优先，其次项目名，最后目录名', () => {
    expect(
      projectLabel({ name: 'demo', alias: '我的项目', path: '/a/demo' }),
    ).toBe('我的项目');
    expect(projectLabel({ name: 'demo', alias: '', path: '/a/demo' })).toBe(
      'demo',
    );
    expect(projectLabel({ name: '', alias: '  ', path: '/a/demo' })).toBe(
      'demo',
    );
    expect(projectLabel({ name: '  demo  ', path: '/a/x' })).toBe('demo');
  });
});

describe('idePathFor / decodeProjectParam / decodePathname', () => {
  it('中文项目名编码进路径', () => {
    expect(idePathFor('我的项目')).toBe(
      '/%E6%88%91%E7%9A%84%E9%A1%B9%E7%9B%AE',
    );
    expect(idePathFor(' demo ')).toBe('/demo');
  });

  it('解码路由参数与地址栏，坏编码原样返回', () => {
    expect(decodeProjectParam('%E6%88%91%E7%9A%84%E9%A1%B9%E7%9B%AE')).toBe(
      '我的项目',
    );
    expect(decodeProjectParam('%E6%88')).toBe('%E6%88');
    expect(decodeProjectParam(undefined)).toBe('');
    expect(decodePathname('/%E6%88%91%E7%9A%84%E9%A1%B9%E7%9B%AE/')).toBe(
      '/我的项目',
    );
    expect(decodePathname('/')).toBe('/');
  });
});

describe('webIdeWindowLabel', () => {
  it('同一项目名稳定、不同项目名区分，且只含窗口 label 允许的字符', () => {
    const a = webIdeWindowLabel('我的项目');
    expect(a).toBe(webIdeWindowLabel('我的项目'));
    expect(a).not.toBe(webIdeWindowLabel('另一个项目'));
    expect(a).toMatch(/^web-ide-[a-z0-9]+$/);
    expect(webIdeWindowLabel(' demo ')).toBe(webIdeWindowLabel('demo'));
  });
});
