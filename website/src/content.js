/**
 * 官网文案。中英各一份，键名对齐，切换语言只换数据源。
 * 版本号、下载地址在这里集中改，改版时不用翻组件。
 */

export const REPO = 'https://github.com/Lew14310/nvm-desktop-modded';
export const RELEASES = `${REPO}/releases`;
export const LATEST = `${RELEASES}/latest`;
export const VERSION = 'v2.3.6';

export const copy = {
  zh: {
    nav: {
      features: '功能',
      screens: '界面',
      changelog: '更新日志',
      download: '下载',
      github: 'GitHub',
      theme: '切换明暗',
      lang: 'English',
    },
    hero: {
      badge: 'Windows · macOS · Linux',
      title: ['装好 Node，', '管好项目，', '顺手记点东西'],
      lead: 'NVM Desktop 把多版本 Node.js、项目环境、收藏夹、备忘录和剪贴板收进同一个窗口。装、切、开终端，都在一个面板里点完。',
      primary: '下载 v2.3.6',
      secondary: '看看源码',
      note: '免费开源 · MIT · Windows 安装包约 50 MB',
      stats: [
        ['3', '平台支持'],
        ['200', '条剪贴记录 / 天'],
        ['9', '个日常模块'],
      ],
    },
    features: {
      eyebrow: '功能',
      title: '该在一个窗口里的事，就不该开五个程序',
      lead: '版本、项目、收藏夹、备忘、剪贴板都是同一天里会反复碰的东西，放在一起才顺手。',
      newTag: '新增',
      items: [
        {
          title: '多版本 Node.js',
          body: '浏览全部发行版，按大版本分组进卡片，抽屉里挑小版本；可选架构、装与卸、一键切换全局默认。',
        },
        {
          title: '项目指定版本',
          body: '给每个文件夹单独指定版本，不动全局；按 lockfile 认出 npm / pnpm / yarn，卡片里直接开终端或跑 scripts。',
        },
        {
          title: '分组统一管理',
          body: '同一套技术栈的项目归到一组，改一次版本整组生效，不用挨个点。',
        },
        {
          title: '收藏夹与启动器',
          body: '常用软件按打开次数排序、置顶、设快捷键；Alt+Space 随时唤起，图标从 exe 与快捷方式里直接抽，缓存在本地。',
        },
        {
          title: '备忘录',
          body: 'Markdown 查看 / 编辑两种模式，标题层级、表格、代码高亮照原样显示；自动保存，链接交给默认浏览器打开。',
        },
        {
          title: '剪贴板历史',
          body: '任意程序里复制的文字自动记下来，按天归档；每天 200 条，星标不会被挤掉，看中哪条一键转成备忘录。',
          isNew: true,
        },
        {
          title: '云端拉取项目',
          body: '支持多个 Git 账号，按主机名匹配；GitHub / Gitee 仓库列表一键拉到本地，自动识别前端与 Java 项目。',
        },
        {
          title: 'JDK 也能一起管',
          body: 'Oracle JDK 与 Eclipse Temurin 分栏列出，大版本卡片 + 小版本抽屉，应用内下载带字节级进度。',
        },
        {
          title: '外观随便调',
          body: '玻璃拟态面板、动态视频背景、透明度与背景模糊都可拖；明暗模式、多种主题与语言随时换。',
        },
      ],
    },
    screens: {
      eyebrow: '界面',
      title: '点一下，看真实的样子',
      lead: '下面都是应用里的实拍，不是渲染稿。',
      tabs: [
        {
          label: '收藏夹',
          src: 'shots/bookmarks.jpg',
          caption: '默认首页：常用项目、命令与链接收在一处，图标缓存在本地。',
        },
        {
          label: '版本目录',
          src: 'shots/versions.jpg',
          caption: '按大版本分组的卡片，抽屉里挑具体的补丁版本。',
        },
        {
          label: '已安装',
          src: 'shots/installed.jpg',
          caption: '本地版本一目了然，应用与卸载就在卡片上。',
        },
        {
          label: '项目',
          src: 'shots/projects.jpg',
          caption: '为每个项目钉一个版本，顺手开终端跑脚本。',
        },
        {
          label: '分组',
          src: 'shots/groups.jpg',
          caption: '拖拽排序、创建分组，一组共用一个版本。',
        },
        {
          label: '备忘录',
          src: 'shots/memos.jpg',
          caption:
            '查看模式按 Markdown 原样渲染：标题、代码块、表格与引用都在，正文可直接选中复制。',
        },
        {
          label: '剪贴板',
          src: 'shots/clipboard.jpg',
          caption:
            '复制的文字按天归档，星标固定在顶部，看中哪条一键转成备忘录。',
        },
        {
          label: '云端拉取',
          src: 'shots/cloud-projects.jpg',
          caption: '多个 Git 账号的远程仓库列表，一键拉到本地。',
        },
        {
          label: '小说',
          src: 'shots/novels.jpg',
          caption: '导入 txt 自动分章，按章节记录阅读进度。',
        },
      ],
    },
    changelog: {
      eyebrow: '更新日志',
      title: '这一版改了什么',
      lead: '完整历史在仓库的 UPDATELOG.md，应用内也能直接看。',
      more: '查看全部版本',
      entries: [
        {
          version: 'v2.3.6',
          date: '2026-12-10',
          summary: '新增剪贴板历史，并把备忘录重新收拾了一遍。',
          groups: [
            {
              tag: '新增',
              items: [
                '剪贴板：任意程序复制的文字自动记录，按日期归档，默认显示当天，可切日期或从月历选日',
                '每条记录带秒级时间，支持星标、复制回剪贴板、一键转备忘录、单条删除与清空当天',
                '每天上限 200 条，满了挤掉最旧的非星标记录；星标占额度但不会被挤掉',
                '剪贴板入口默认排在备忘录下面，改过菜单顺序也会落在正确位置',
              ],
            },
            {
              tag: '优化',
              items: [
                '备忘录查看模式改为静态 Markdown 渲染，标题、表格、代码高亮按原样显示，正文可选中复制',
                '备忘录首屏先显示「加载中」再淡入，左栏收窄、正文铺满',
                '快捷键唤起已运行的程序改为直接激活原窗口，微信这类单实例程序不再等四五秒',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复备忘录刚打开右侧空白、切条时残留上一次内容',
                '修复查看模式正文发灰、点内容就进编辑，现在只认「编辑」按钮',
                '修复 Markdown 里的链接在应用内跳转，改为默认浏览器打开',
              ],
            },
          ],
        },
        {
          version: 'v2.3.5',
          date: '2026-12-06',
          summary: '搜索更跟手，收藏夹快捷键不再局限于面板内。',
          groups: [
            {
              tag: '新增',
              items: [
                '收藏夹快捷键可注册成系统级全局快捷键，面板收起时也能启动软件',
              ],
            },
            {
              tag: '优化',
              items: [
                '搜索系统软件加 320ms 防抖，中文输入法拼音阶段不再触发查询',
              ],
            },
          ],
        },
        {
          version: 'v2.3.4',
          date: '2026-12-02',
          summary: '修整快捷条容量与收藏夹工具栏的位置。',
          groups: [
            {
              tag: '优化',
              items: [
                '常用软件快捷条上限从 10 个放宽到 100 个，超出部分横向滚动',
                '「导入浏览器收藏」移到卡片工具栏，进入多选后自动隐藏',
              ],
            },
          ],
        },
      ],
    },
    download: {
      eyebrow: '下载',
      title: '挑一个平台，装完就能用',
      lead: '安装包从 GitHub Releases 下载；装好之后，新版本会在应用内提示，确认一下就能更新。',
      cta: '打开 Releases',
      platforms: [
        {
          name: 'Windows',
          detail: 'Windows 10 及以上（x64）',
          file: 'NSIS 安装包 · .exe',
        },
        {
          name: 'macOS',
          detail: 'Apple Silicon 与 Intel 两个包',
          file: '应用包 · .dmg',
        },
        {
          name: 'Linux',
          detail: 'Debian / Ubuntu（amd64）',
          file: '系统包 · .deb',
        },
      ],
      tips: [
        ['免费开源', 'MIT 许可，源码在 GitHub 上，随时可以自己编译。'],
        ['安装到本机', '版本文件下载到本地目录，换台机器照样能用。'],
        ['自动更新', '启动时检查新版本，签名校验通过后才会替换。'],
      ],
    },
    footer: {
      tagline: '一个窗口，管好 Node 与日常开发里那些零碎事。',
      product: '产品',
      resources: '资源',
      links: {
        features: '功能',
        screens: '界面截图',
        changelog: '更新日志',
        download: '下载',
        repo: '源码仓库',
        releases: 'Releases',
        upstream: '上游项目',
        license: 'MIT 许可',
      },
      note: '本项目是 1111mp/nvm-desktop（tauri 分支）的二次开发版本：界面与交互整体重做，并在 Node.js 之外扩展了 Git、JDK 和小说模块。原版的安装方式、CLI 与常规用法请参考原仓库文档。',
      rights: '基于 MIT 许可发布。',
    },
  },

  en: {
    nav: {
      features: 'Features',
      screens: 'Screens',
      changelog: 'Changelog',
      download: 'Download',
      github: 'GitHub',
      theme: 'Toggle theme',
      lang: '中文',
    },
    hero: {
      badge: 'Windows · macOS · Linux',
      title: ['Install Node,', 'manage projects,', 'keep small notes'],
      lead: 'NVM Desktop puts Node.js versions, project runtimes, bookmarks, memos and clipboard history in one window. Install, switch, open a terminal — all from a single panel.',
      primary: 'Download v2.3.6',
      secondary: 'Browse the source',
      note: 'Free and open source · MIT · ~50 MB Windows installer',
      stats: [
        ['3', 'platforms'],
        ['200', 'clipboard entries a day'],
        ['9', 'everyday modules'],
      ],
    },
    features: {
      eyebrow: 'Features',
      title: 'Things that belong in one window',
      lead: 'Versions, projects, bookmarks, notes and clipboard are the bits you touch all day. Keeping them together is the whole point.',
      newTag: 'New',
      items: [
        {
          title: 'Every Node.js version',
          body: 'Browse all releases grouped by major version, pick a patch release in the drawer, choose the architecture, install, uninstall, or switch the global default.',
        },
        {
          title: 'Per-project runtimes',
          body: 'Pin a version to a folder without touching the global default. The package manager is detected from the lockfile, and the card can open a terminal or run a script.',
        },
        {
          title: 'Shared groups',
          body: 'Put projects with the same stack in a group and change the version once for all of them.',
        },
        {
          title: 'Bookmarks and launcher',
          body: 'Frequent apps sorted by usage, pinnable, with per-app shortcuts. Alt+Space brings the panel up anywhere; icons are pulled from the real exe and cached locally.',
        },
        {
          title: 'Memos',
          body: 'Markdown notes with separate view and edit modes — headings, tables and syntax highlighting render as written. Auto-saved, links open in your browser.',
        },
        {
          title: 'Clipboard history',
          body: 'Text copied anywhere is recorded per day: 200 entries, starred ones never pushed out, and any entry can become a memo in one click.',
          isNew: true,
        },
        {
          title: 'Clone from cloud',
          body: 'Multiple Git accounts matched by host, GitHub and Gitee repository lists, one-click clone, and frontend / Java detection.',
        },
        {
          title: 'JDK, too',
          body: 'Oracle JDK and Eclipse Temurin side by side, major cards with patch drawers, and in-app downloads with byte-level progress.',
        },
        {
          title: 'Make it yours',
          body: 'Glass panels, a video background, adjustable opacity and blur, light / dark modes, themes and languages.',
        },
      ],
    },
    screens: {
      eyebrow: 'Screens',
      title: 'Click through the real thing',
      lead: 'Every shot below is taken from the app, not a mockup.',
      tabs: [
        {
          label: 'Bookmarks',
          src: 'shots/bookmarks.jpg',
          caption:
            'The default page: projects, commands and links in one place, icons cached locally.',
        },
        {
          label: 'Catalog',
          src: 'shots/versions.jpg',
          caption:
            'Cards grouped by major version; the drawer holds the patch releases.',
        },
        {
          label: 'Installed',
          src: 'shots/installed.jpg',
          caption:
            'Local versions at a glance, with apply and uninstall on the card.',
        },
        {
          label: 'Projects',
          src: 'shots/projects.jpg',
          caption:
            'Pin a version per project, then open a terminal or run a script.',
        },
        {
          label: 'Groups',
          src: 'shots/groups.jpg',
          caption:
            'Drag to reorder, create groups, share one version across them.',
        },
        {
          label: 'Memos',
          src: 'shots/memos.jpg',
          caption:
            'View mode renders Markdown as written — headings, code blocks, tables and quotes — and the text stays selectable.',
        },
        {
          label: 'Clipboard',
          src: 'shots/clipboard.jpg',
          caption:
            'Copied text filed by day, starred entries pinned on top, any entry turned into a memo.',
        },
        {
          label: 'Cloud',
          src: 'shots/cloud-projects.jpg',
          caption:
            'Remote repository lists across Git accounts, cloned in one click.',
        },
        {
          label: 'Novels',
          src: 'shots/novels.jpg',
          caption:
            'Import txt files, split chapters automatically, track progress per chapter.',
        },
      ],
    },
    changelog: {
      eyebrow: 'Changelog',
      title: 'What changed in this release',
      lead: 'The full history lives in UPDATELOG.md and is also readable inside the app.',
      more: 'See all releases',
      entries: [
        {
          version: 'v2.3.6',
          date: '2026-12-10',
          summary: 'Adds clipboard history and rebuilds the memo view mode.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Clipboard: text copied in any app is recorded per day, today by default, with a date picker and a month calendar',
                'Each entry shows a second-precision time and can be starred, copied back, turned into a memo, deleted, or the whole day cleared',
                '200 entries per day; the oldest unstarred entry makes room, starred entries are never pushed out',
                'The clipboard entry sits right below Memos, even if the menu order was customised earlier',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Memo view mode is now static Markdown rendering: headings, tables and syntax highlighting as written, text selectable',
                'Memos show a loading state before fading in; the list column is narrower and the body fills the rest',
                'Launching an already-running app now activates its window directly, so single-instance apps no longer take seconds',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed the blank right pane when opening Memos and stale content when switching notes',
                'Fixed the greyed-out, unselectable view mode and clicks entering edit; only the Edit button enters edit now',
                'Fixed Markdown links opening inside the app — they go to the default browser',
              ],
            },
          ],
        },
        {
          version: 'v2.3.5',
          date: '2026-12-06',
          summary:
            'Snappier search, and bookmark shortcuts work outside the panel.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Bookmark shortcuts can register as system-wide hotkeys and launch apps while the panel is hidden',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Software search is debounced by 320ms, so IME pinyin input no longer triggers queries',
              ],
            },
          ],
        },
        {
          version: 'v2.3.4',
          date: '2026-12-02',
          summary: 'Quick-bar capacity and bookmark toolbar placement.',
          groups: [
            {
              tag: 'Improved',
              items: [
                'The quick bar holds up to 100 apps, scrolling horizontally beyond that',
                'Import bookmarks moved into the card toolbar and hides in multi-select',
              ],
            },
          ],
        },
      ],
    },
    download: {
      eyebrow: 'Download',
      title: 'Pick a platform and go',
      lead: 'Installers come from GitHub Releases. Once installed, new versions show up in the app and update after a signature check.',
      cta: 'Open Releases',
      platforms: [
        {
          name: 'Windows',
          detail: 'Windows 10 or newer (x64)',
          file: 'NSIS installer · .exe',
        },
        {
          name: 'macOS',
          detail: 'Apple Silicon and Intel builds',
          file: 'App bundle · .dmg',
        },
        {
          name: 'Linux',
          detail: 'Debian / Ubuntu (amd64)',
          file: 'Package · .deb',
        },
      ],
      tips: [
        [
          'Open source',
          'MIT licensed, source on GitHub, build it yourself any time.',
        ],
        [
          'Local installs',
          'Version files download to your own directory; the setup travels with you.',
        ],
        [
          'Auto update',
          'Checks on launch and only replaces the app after a signature check.',
        ],
      ],
    },
    footer: {
      tagline: 'One window for Node and all the small things around it.',
      product: 'Product',
      resources: 'Resources',
      links: {
        features: 'Features',
        screens: 'Screens',
        changelog: 'Changelog',
        download: 'Download',
        repo: 'Repository',
        releases: 'Releases',
        upstream: 'Upstream project',
        license: 'MIT license',
      },
      note: 'A fork of 1111mp/nvm-desktop (the tauri branch): the interface and interactions were rebuilt from scratch, and Git, JDK and a novel reader were added on top of Node.js. Installation, the CLI and general usage follow the upstream documentation.',
      rights: 'Released under the MIT license.',
    },
  },
};
