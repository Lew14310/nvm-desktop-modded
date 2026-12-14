/**
 * 快捷命令速查表。
 *
 * 纯静态数据：`desc` 直接写中文（命令速查是给本机用的，翻译收益低），
 * `tags` 放英文关键词，让搜索既能按中文说明命中，也能按 `install`、`undo`
 * 这类英文习惯词命中。
 */
/** 命令只在某个平台成立时标注；不写即跨平台 */
export type CommandPlatform = 'win' | 'mac';

export type CommandItem = {
  /** 实际要执行的命令；点整行复制这一条 */
  cmd: string;
  /** 中文说明 */
  desc: string;
  /** 额外搜索词（空格分隔），不显示 */
  tags?: string;
  /** 该条目专属于哪个平台（组级已标注时可省略） */
  platform?: CommandPlatform;
};

export type CommandGroup = {
  title: string;
  /** 整组属于某个平台时标注，组内条目不必重复写 */
  platform?: CommandPlatform;
  items: CommandItem[];
};

export type CommandSection = {
  id: 'node' | 'npm' | 'pnpm' | 'npx' | 'nvm' | 'nvmd' | 'git';
  /** tab 上的短标签 */
  label: string;
  /** tab 悬停提示 */
  hint: string;
  /** 搜索时参与匹配的别名 */
  tags: string;
  groups: CommandGroup[];
};

export const COMMAND_SECTIONS: CommandSection[] = [
  {
    id: 'node',
    label: 'Node',
    hint: '运行时、调试、内存与内置工具',
    tags: 'node nodejs runtime js javascript',
    groups: [
      {
        title: '运行与版本',
        items: [
          { cmd: 'node -v', desc: '查看当前 Node 版本', tags: 'version' },
          { cmd: 'node app.js', desc: '运行一个脚本', tags: 'run' },
          {
            cmd: 'node --watch app.js',
            desc: '改文件自动重启（18.11+）',
            tags: 'watch reload dev',
          },
          {
            cmd: 'node -e "console.log(process.version)"',
            desc: '直接执行一段内联代码',
            tags: 'eval inline',
          },
          {
            cmd: 'node --check app.js',
            desc: '只做语法检查，不执行',
            tags: 'syntax lint check',
          },
          {
            cmd: 'node -p "process.arch"',
            desc: '打印表达式结果（比 -e 少写 console.log）',
            tags: 'print arch x64 arm64',
          },
        ],
      },
      {
        title: '调试与诊断',
        items: [
          {
            cmd: 'node --inspect-brk app.js',
            desc: '首行断点启动，用 chrome://inspect 接管',
            tags: 'debug inspect breakpoint',
          },
          {
            cmd: 'node --max-old-space-size=4096 app.js',
            desc: '把堆上限放宽到 4GB，治 OOM',
            tags: 'memory oom heap',
          },
          {
            cmd: 'node -r dotenv/config app.js',
            desc: '预加载模块后运行（读取 .env）',
            tags: 'require preload env',
          },
          {
            cmd: 'node --env-file=.env app.js',
            desc: '原生读取 .env 文件（20.6+）',
            tags: 'env dotenv config',
          },
          {
            cmd: 'node --test',
            desc: '跑内置测试运行器（18+）',
            tags: 'test unit',
          },
          {
            cmd: 'node --cpu-prof app.js',
            desc: '生成 CPU profile，定位热点函数',
            tags: 'profile perf flame',
          },
        ],
      },
      {
        title: '常用片段',
        items: [
          {
            cmd: 'node -p "require(\'./package.json\').version"',
            desc: '从 package.json 里读版本号',
            tags: 'package version read',
          },
          {
            cmd: 'node -p "Object.keys(require(\'./package.json\').scripts)"',
            desc: '列出所有 npm scripts',
            tags: 'scripts list',
          },
          { cmd: 'node', desc: '进入交互式 REPL', tags: 'repl interactive' },
          {
            cmd: 'node --input-type=module -e "import os from \'os\';console.log(os.cpus().length)"',
            desc: '按 ESM 方式执行内联代码',
            tags: 'esm module import',
          },
        ],
      },
    ],
  },
  {
    id: 'npm',
    label: 'npm',
    hint: '依赖安装、发布、配置与缓存',
    tags: 'npm node package manager',
    groups: [
      {
        title: '安装与卸载',
        items: [
          {
            cmd: 'npm init -y',
            desc: '生成默认 package.json',
            tags: 'init new',
          },
          {
            cmd: 'npm install',
            desc: '按 package.json 装全部依赖',
            tags: 'i install deps',
          },
          {
            cmd: 'npm install lodash',
            desc: '装到 dependencies',
            tags: 'add save prod',
          },
          {
            cmd: 'npm install -D typescript',
            desc: '装到 devDependencies',
            tags: 'dev save-dev',
          },
          {
            cmd: 'npm install -g pnpm',
            desc: '全局安装命令行工具',
            tags: 'global bin',
          },
          {
            cmd: 'npm uninstall lodash',
            desc: '卸载并同步 package.json',
            tags: 'remove rm uninstall',
          },
          {
            cmd: 'npm ci',
            desc: '按 lockfile 干净安装，CI 用这个',
            tags: 'ci clean install lock',
          },
          {
            cmd: 'npm dedupe',
            desc: '合并重复依赖，减小体积',
            tags: 'dedupe flatten',
          },
        ],
      },
      {
        title: '脚本与查询',
        items: [
          {
            cmd: 'npm run dev',
            desc: '执行 scripts 里的 dev',
            tags: 'run script',
          },
          { cmd: 'npm run', desc: '列出所有可用脚本', tags: 'scripts list' },
          {
            cmd: 'npm ls --depth=0',
            desc: '只看顶层已装依赖',
            tags: 'list tree deps',
          },
          {
            cmd: 'npm outdated',
            desc: '列出有新版本的依赖',
            tags: 'outdated update',
          },
          {
            cmd: 'npm update',
            desc: '在 semver 允许范围内升级',
            tags: 'upgrade update',
          },
          {
            cmd: 'npm view lodash version',
            desc: '查远端最新版本',
            tags: 'view info version',
          },
          {
            cmd: 'npm view lodash versions --json',
            desc: '列出全部历史版本',
            tags: 'versions history',
          },
          {
            cmd: 'npm audit fix',
            desc: '自动修复已知漏洞',
            tags: 'audit security vuln',
          },
        ],
      },
      {
        title: '配置、发布与缓存',
        items: [
          {
            cmd: 'npm config get registry',
            desc: '查看当前镜像源',
            tags: 'registry config mirror',
          },
          {
            cmd: 'npm config set registry https://registry.npmmirror.com',
            desc: '切到国内镜像',
            tags: 'registry mirror taobao',
          },
          { cmd: 'npm login', desc: '登录 npm 账号', tags: 'login auth' },
          {
            cmd: 'npm version patch',
            desc: '升版本并打 tag（patch / minor / major）',
            tags: 'version bump tag',
          },
          { cmd: 'npm publish', desc: '发布当前包', tags: 'publish release' },
          {
            cmd: 'npm publish --access public',
            desc: '发布 scoped 公开包',
            tags: 'publish scoped public',
          },
          { cmd: 'npm pack', desc: '先打 tgz 看包内容', tags: 'pack tarball' },
          {
            cmd: 'npm cache clean --force',
            desc: '清缓存，治安装玄学问题',
            tags: 'cache clean',
          },
        ],
      },
    ],
  },
  {
    id: 'pnpm',
    label: 'pnpm',
    hint: '快、省磁盘，monorepo 首选',
    tags: 'pnpm package manager workspace monorepo',
    groups: [
      {
        title: '安装与升级',
        items: [
          {
            cmd: 'pnpm install',
            desc: '装全部依赖（简写 pnpm i）',
            tags: 'i install',
          },
          {
            cmd: 'pnpm add lodash',
            desc: '加到 dependencies',
            tags: 'add install',
          },
          {
            cmd: 'pnpm add -D vite',
            desc: '加到 devDependencies',
            tags: 'dev add',
          },
          { cmd: 'pnpm add -g pnpm', desc: '全局安装', tags: 'global' },
          { cmd: 'pnpm remove lodash', desc: '卸载依赖', tags: 'remove rm' },
          {
            cmd: 'pnpm up',
            desc: '按 semver 升级依赖',
            tags: 'update upgrade',
          },
          {
            cmd: 'pnpm up --latest',
            desc: '忽略 semver 升到最新（注意破坏性变更）',
            tags: 'update latest major',
          },
          {
            cmd: 'pnpm up -i',
            desc: '交互式挑版本升级',
            tags: 'interactive update',
          },
        ],
      },
      {
        title: '脚本与工作区',
        items: [
          {
            cmd: 'pnpm dev',
            desc: '等价 pnpm run dev（可省 run）',
            tags: 'run script dev',
          },
          { cmd: 'pnpm run', desc: '列出全部脚本', tags: 'scripts list' },
          {
            cmd: 'pnpm -r build',
            desc: '在所有 workspace 包里跑 build',
            tags: 'recursive workspace all',
          },
          {
            cmd: 'pnpm --filter web dev',
            desc: '只对某个子包执行',
            tags: 'filter workspace subset',
          },
          {
            cmd: 'pnpm --filter web... build',
            desc: '连同它的依赖一起构建',
            tags: 'filter dependencies build',
          },
          {
            cmd: 'pnpm why lodash',
            desc: '查是谁把它引进来的',
            tags: 'why tree',
          },
          { cmd: 'pnpm ls --depth 0', desc: '看顶层依赖', tags: 'list deps' },
          { cmd: 'pnpm dedupe', desc: '去重依赖', tags: 'dedupe' },
        ],
      },
      {
        title: '存储、补丁与发布',
        items: [
          {
            cmd: 'pnpm store path',
            desc: '查看全局内容寻址存储位置',
            tags: 'store path',
          },
          {
            cmd: 'pnpm store prune',
            desc: '清理不再被引用的包',
            tags: 'store prune clean',
          },
          {
            cmd: 'pnpm approve-builds',
            desc: '允许依赖执行安装脚本（v10 需要）',
            tags: 'approve build scripts v10',
          },
          {
            cmd: 'pnpm patch lodash',
            desc: '把包解到临时目录，改完再提交补丁',
            tags: 'patch modify fork',
          },
          {
            cmd: 'pnpm patch-commit <dir>',
            desc: '把修改固化成 patches 记录',
            tags: 'patch commit',
          },
          { cmd: 'pnpm licenses list', desc: '列依赖许可证', tags: 'license' },
          { cmd: 'pnpm publish', desc: '发布包', tags: 'publish release' },
          {
            cmd: 'pnpm env use --global 20',
            desc: '用它管理全局 Node 版本',
            tags: 'node version env',
          },
        ],
      },
    ],
  },
  {
    id: 'npx',
    label: 'npx / dlx',
    hint: '不装到项目里，临时跑一个包',
    tags: 'npx dlx npmd exec bunx execute temp',
    groups: [
      {
        title: '一次性执行',
        items: [
          {
            cmd: 'npx create-vite@latest my-app',
            desc: '脚手架创建项目',
            tags: 'create scaffold',
          },
          {
            cmd: 'npx prettier --write .',
            desc: '临时跑格式化',
            tags: 'format prettier',
          },
          {
            cmd: 'npx --yes serve dist',
            desc: '跳过“是否安装”确认',
            tags: 'yes skip confirm',
          },
          {
            cmd: 'npx --package=typescript tsc -v',
            desc: '指定包名，执行包内命令',
            tags: 'package bin command',
          },
          {
            cmd: 'npx npm-check-updates',
            desc: '检查依赖大版本更新',
            tags: 'update ncu',
          },
        ],
      },
      {
        title: 'pnpm / yarn / bun 等价写法',
        items: [
          {
            cmd: 'pnpm dlx create-vite my-app',
            desc: 'pnpm 的临时执行',
            tags: 'pnpm dlx',
          },
          {
            cmd: 'yarn dlx create-vite my-app',
            desc: 'yarn 的临时执行',
            tags: 'yarn dlx',
          },
          {
            cmd: 'bunx create-vite my-app',
            desc: 'bun 的临时执行',
            tags: 'bun bunx',
          },
          {
            cmd: 'npm exec -- prettier --write .',
            desc: 'npx 的完整写法',
            tags: 'npm exec',
          },
        ],
      },
    ],
  },
  {
    id: 'nvm',
    label: 'nvm',
    hint: '系统级切换 Node；Windows 与 macOS 是两套不同的命令',
    tags: 'nvm node version switch nvm-sh 版本切换 换版本',
    groups: [
      {
        title: '安装 nvm 本身',
        items: [
          {
            cmd: 'winget install CoreyButler.NVMforWindows',
            desc: 'Windows 用它装 nvm-windows',
            tags: 'install winget setup',
            platform: 'win',
          },
          {
            cmd: 'curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash',
            desc: 'macOS / Linux 用官方脚本安装',
            tags: 'install script curl',
            platform: 'mac',
          },
          {
            cmd: 'brew install nvm',
            desc: 'macOS 用 Homebrew 安装',
            tags: 'install brew homebrew',
            platform: 'mac',
          },
          {
            cmd: 'source ~/.zshrc',
            desc: '装完让它进 PATH，或直接重开终端',
            tags: 'path reload shell',
            platform: 'mac',
          },
          {
            cmd: 'nvm version',
            desc: '确认 nvm-windows 装好了',
            tags: 'version check',
            platform: 'win',
          },
          {
            cmd: 'command -v nvm',
            desc: '确认 nvm-sh 已加载（应输出 nvm）',
            tags: 'version check which',
            platform: 'mac',
          },
        ],
      },
      {
        title: 'nvm-windows 常用命令',
        platform: 'win',
        items: [
          {
            cmd: 'nvm list',
            desc: '列出本机已安装的版本',
            tags: 'ls list installed',
          },
          {
            cmd: 'nvm list available',
            desc: '查远端可安装的版本（代替 ls-remote）',
            tags: 'remote available all',
          },
          {
            cmd: 'nvm install 20.18.0',
            desc: '安装指定版本',
            tags: 'install add',
          },
          {
            cmd: 'nvm use 20.18.0',
            desc: '切到该版本（需管理员终端）',
            tags: 'use switch',
          },
          {
            cmd: 'nvm uninstall 20.18.0',
            desc: '卸载指定版本',
            tags: 'remove uninstall',
          },
          {
            cmd: 'nvm on',
            desc: '启用 nvm 接管 node 命令',
            tags: 'enable',
          },
          {
            cmd: 'nvm off',
            desc: '停用接管，交还给系统 PATH',
            tags: 'disable',
          },
          {
            cmd: 'nvm arch',
            desc: '看当前跑的是 32 还是 64 位',
            tags: 'arch x64 x86 bit',
          },
          {
            cmd: 'nvm root',
            desc: '查看 nvm 的安装目录',
            tags: 'root dir path',
          },
          {
            cmd: 'nvm node_mirror https://npmmirror.com/mirrors/node/',
            desc: '换 Node 下载镜像，治下载卡住',
            tags: 'mirror registry cn',
          },
          {
            cmd: 'nvm npm_mirror https://npmmirror.com/mirrors/npm/',
            desc: '换 npm 下载镜像',
            tags: 'mirror registry cn',
          },
          {
            cmd: 'nvm proxy none',
            desc: '清掉代理设置（下载失败时先试）',
            tags: 'proxy network',
          },
        ],
      },
      {
        title: 'nvm-sh 常用命令',
        platform: 'mac',
        items: [
          {
            cmd: 'nvm ls',
            desc: '列出本机已安装的版本',
            tags: 'list installed',
          },
          {
            cmd: 'nvm ls-remote',
            desc: '远端可安装版本（代替 list available）',
            tags: 'remote available all',
          },
          {
            cmd: 'nvm ls-remote --lts',
            desc: '只看远端 LTS 版本',
            tags: 'remote lts',
          },
          {
            cmd: 'nvm install 20.18.0',
            desc: '安装指定版本',
            tags: 'install add',
          },
          {
            cmd: 'nvm install --lts',
            desc: '安装最新 LTS',
            tags: 'install lts',
          },
          {
            cmd: 'nvm use 20.18.0',
            desc: '切到该版本（只对当前 shell 生效）',
            tags: 'use switch',
          },
          {
            cmd: 'nvm use --lts',
            desc: '切到最新 LTS',
            tags: 'use lts',
          },
          {
            cmd: 'nvm current',
            desc: '当前用的是哪个版本',
            tags: 'current version',
          },
          {
            cmd: 'nvm alias default 20.18.0',
            desc: '设默认版本，新开终端就用它',
            tags: 'default alias persistent',
          },
          {
            cmd: 'nvm unalias default',
            desc: '删掉某个别名',
            tags: 'alias remove',
          },
          {
            cmd: 'nvm uninstall 20.18.0',
            desc: '卸载指定版本',
            tags: 'remove uninstall',
          },
          {
            cmd: 'nvm exec 20.18.0 node -v',
            desc: '临时用某版本执行一条命令',
            tags: 'exec temporary',
          },
          {
            cmd: 'nvm run 20.18.0 app.js',
            desc: '用指定版本跑脚本',
            tags: 'run script',
          },
          {
            cmd: 'nvm which 20.18.0',
            desc: '看该版本 node 的真实路径',
            tags: 'which path bin',
          },
          {
            cmd: 'nvm reinstall-packages 18.20.0',
            desc: '把旧版本的全局包迁到当前版本',
            tags: 'migrate global packages',
          },
          {
            cmd: 'nvm deactivate',
            desc: '退出 nvm 环境，恢复系统 node',
            tags: 'deactivate off',
          },
        ],
      },
    ],
  },
  {
    id: 'nvmd',
    label: 'nvmd',
    hint: '本应用附带的命令行，全局 / 项目级切换都在这里',
    tags: 'nvmd nvm-desktop cli app 命令行',
    groups: [
      {
        title: '版本管理',
        items: [
          {
            cmd: 'nvmd --version',
            desc: '确认 CLI 可用并查看版本',
            tags: 'version check',
          },
          {
            cmd: 'nvmd list',
            desc: '列出已安装的版本',
            tags: 'ls installed',
          },
          {
            cmd: 'nvmd current',
            desc: '查看当前生效的版本',
            tags: 'current version',
          },
          {
            cmd: 'nvmd install 20.18.0',
            desc: '安装指定版本（等同应用内安装）',
            tags: 'install add',
          },
          {
            cmd: 'nvmd use 20.18.0',
            desc: '设为全局默认版本',
            tags: 'use global default',
          },
          {
            cmd: 'nvmd uninstall 20.18.0',
            desc: '卸载指定版本',
            tags: 'remove uninstall',
          },
          {
            cmd: 'nvmd which node',
            desc: '查 node 实际指向哪个版本',
            tags: 'which path bin',
          },
          {
            cmd: 'nvmd which npm',
            desc: '查 npm 实际指向哪个版本',
            tags: 'which path bin',
          },
          {
            cmd: 'nvmd --help',
            desc: '列出全部子命令',
            tags: 'help usage',
          },
        ],
      },
      {
        title: '项目级切换',
        items: [
          {
            cmd: 'nvmd use 20.18.0 --project',
            desc: '写进当前目录的版本文件，只管这个项目',
            tags: 'project local pin per-directory',
          },
          {
            cmd: 'nvmd use 20.18.0 --project --force',
            desc: '项目没登记过时也强写版本文件',
            tags: 'project force',
          },
          {
            cmd: 'type .nvmdrc',
            desc: '查看项目版本文件内容',
            tags: 'read version file cat',
            platform: 'win',
          },
          {
            cmd: 'cat .nvmdrc',
            desc: '查看项目版本文件内容',
            tags: 'read version file type',
            platform: 'mac',
          },
        ],
      },
      {
        title: 'PATH 与定位',
        items: [
          {
            cmd: 'where.exe node',
            desc: '确认 node 指向 nvmd 的 shim',
            tags: 'where path which',
            platform: 'win',
          },
          {
            cmd: 'where.exe nvmd',
            desc: '确认 nvmd 在 PATH 里',
            tags: 'where path which',
            platform: 'win',
          },
          {
            cmd: 'echo %USERPROFILE%\\.nvmd\\bin',
            desc: '该目录需要排在其它 Node 之前',
            tags: 'path bin env',
            platform: 'win',
          },
          {
            cmd: 'which node',
            desc: '确认 node 指向 nvmd 的 shim',
            tags: 'which path where',
            platform: 'mac',
          },
          {
            cmd: 'which nvmd',
            desc: '确认 nvmd 在 PATH 里',
            tags: 'which path where',
            platform: 'mac',
          },
          {
            cmd: "echo $PATH | tr ':' '\\n' | grep -i nvmd",
            desc: '检查 PATH 里有没有 nvmd 的 bin',
            tags: 'path bin env',
            platform: 'mac',
          },
          {
            cmd: 'source ~/.zshrc',
            desc: '改完 PATH 后重载，或直接重开终端',
            tags: 'path reload shell',
            platform: 'mac',
          },
        ],
      },
    ],
  },
  {
    id: 'git',
    label: 'Git',
    hint: '提交、分支、同步与撤销',
    tags: 'git scm version control',
    groups: [
      {
        title: '仓库与远程',
        items: [
          { cmd: 'git init', desc: '初始化仓库', tags: 'init new repo' },
          { cmd: 'git clone <url>', desc: '克隆仓库', tags: 'clone' },
          {
            cmd: 'git clone --depth 1 <url>',
            desc: '只拉最新一次提交（快）',
            tags: 'shallow clone depth',
          },
          { cmd: 'git remote -v', desc: '查看远程地址', tags: 'remote' },
          {
            cmd: 'git remote set-url origin <url>',
            desc: '换远程地址',
            tags: 'remote url change',
          },
          {
            cmd: 'git submodule update --init --recursive',
            desc: '拉齐所有子模块',
            tags: 'submodule',
          },
        ],
      },
      {
        title: '提交与暂存',
        items: [
          { cmd: 'git status -sb', desc: '紧凑看改动状态', tags: 'status' },
          {
            cmd: 'git add -A',
            desc: '暂存全部改动（含删除）',
            tags: 'add stage all',
          },
          {
            cmd: 'git add -p',
            desc: '按块挑选要提交的改动',
            tags: 'add patch hunk',
          },
          {
            cmd: 'git commit -m "msg"',
            desc: '提交并写说明',
            tags: 'commit message',
          },
          {
            cmd: 'git commit --amend --no-edit',
            desc: '把改动并入上一次提交，说明不变',
            tags: 'amend fix last commit',
          },
          {
            cmd: 'git rm --cached <file>',
            desc: '从版本控制移除但保留本地文件',
            tags: 'rm cached untrack',
          },
        ],
      },
      {
        title: '分支与切换',
        items: [
          { cmd: 'git branch', desc: '列出本地分支', tags: 'branch list' },
          {
            cmd: 'git switch -c feat/x',
            desc: '新建并切到分支',
            tags: 'switch create branch',
          },
          {
            cmd: 'git switch main',
            desc: '切分支（替代 checkout）',
            tags: 'switch checkout',
          },
          {
            cmd: 'git branch -d feat/x',
            desc: '删除已合并分支',
            tags: 'branch delete',
          },
          {
            cmd: 'git branch -m new-name',
            desc: '重命名当前分支',
            tags: 'branch rename',
          },
          {
            cmd: 'git worktree add ../hotfix main',
            desc: '另开目录同步处理其他分支',
            tags: 'worktree parallel',
          },
        ],
      },
      {
        title: '同步与发布',
        items: [
          {
            cmd: 'git fetch --prune',
            desc: '拉远端并清掉已删分支',
            tags: 'fetch prune',
          },
          {
            cmd: 'git pull --rebase',
            desc: '拉取并以变基方式合并（历史干净）',
            tags: 'pull rebase',
          },
          {
            cmd: 'git push -u origin main',
            desc: '首推并建立跟踪',
            tags: 'push upstream',
          },
          {
            cmd: 'git push --force-with-lease',
            desc: '安全强推（别人推过就失败）',
            tags: 'force push lease',
          },
          { cmd: 'git tag v1.0.0', desc: '打轻量标签', tags: 'tag release' },
          {
            cmd: 'git push origin v1.0.0',
            desc: '推送标签',
            tags: 'tag push release',
          },
        ],
      },
      {
        title: '撤销与回滚',
        items: [
          {
            cmd: 'git restore <file>',
            desc: '丢弃工作区改动',
            tags: 'restore discard undo',
          },
          {
            cmd: 'git restore --staged <file>',
            desc: '取消暂存，改动保留',
            tags: 'unstage restore',
          },
          {
            cmd: 'git reset --soft HEAD~1',
            desc: '撤销上次提交，改动回到暂存区',
            tags: 'reset undo commit soft',
          },
          {
            cmd: 'git reset --hard origin/main',
            desc: '强行使本地与远端一致（会丢改动）',
            tags: 'reset hard discard',
          },
          {
            cmd: 'git revert <sha>',
            desc: '用新提交抵消某次提交（安全）',
            tags: 'revert undo',
          },
          {
            cmd: 'git cherry-pick <sha>',
            desc: '把某个提交摘到当前分支',
            tags: 'cherry-pick',
          },
          {
            cmd: 'git stash push -m "wip"',
            desc: '暂存当前改动',
            tags: 'stash save',
          },
          {
            cmd: 'git stash pop',
            desc: '恢复并删除最近一次暂存',
            tags: 'stash pop apply',
          },
          {
            cmd: 'git reflog',
            desc: '找回误删的提交（后悔药）',
            tags: 'reflog recover',
          },
          {
            cmd: 'git clean -nd',
            desc: '先预览将被删的未跟踪文件',
            tags: 'clean untracked dry-run',
          },
          {
            cmd: 'git clean -fd',
            desc: '删除未跟踪文件与目录（确认后再跑）',
            tags: 'clean untracked',
          },
        ],
      },
      {
        title: '查看与检索',
        items: [
          {
            cmd: 'git log --oneline -10',
            desc: '最近 10 条提交',
            tags: 'log history',
          },
          {
            cmd: 'git log --oneline --graph --all',
            desc: '全部分支的图形化历史',
            tags: 'log graph all branches',
          },
          { cmd: 'git diff', desc: '工作区与暂存区的差异', tags: 'diff' },
          {
            cmd: 'git diff --staged',
            desc: '已暂存待提交的差异',
            tags: 'diff staged',
          },
          {
            cmd: 'git show <sha>:<file>',
            desc: '看某次提交里该文件的内容',
            tags: 'show file',
          },
          {
            cmd: 'git log -S "keyword"',
            desc: '按代码内容搜索提交',
            tags: 'pickaxe search code',
          },
          {
            cmd: 'git blame <file>',
            desc: '逐行看是谁改的',
            tags: 'blame author',
          },
          {
            cmd: 'git shortlog -sn',
            desc: '按作者统计提交数',
            tags: 'shortlog stats',
          },
        ],
      },
      {
        title: '配置',
        items: [
          {
            cmd: 'git config --global user.name "name"',
            desc: '设置提交作者名',
            tags: 'config user name',
          },
          {
            cmd: 'git config --global user.email "a@b.com"',
            desc: '设置提交邮箱',
            tags: 'config user email',
          },
          {
            cmd: 'git config --global core.autocrlf false',
            desc: '关掉换行自动转换',
            tags: 'config crlf eol',
          },
          {
            cmd: 'git config --global --list',
            desc: '查看全部全局配置',
            tags: 'config list',
          },
        ],
      },
    ],
  },
];

/** 全部条目拍平，供跨 tab 搜索 */
export function flattenCommands(sections: CommandSection[]) {
  return sections.flatMap((section) =>
    section.groups.flatMap((group) =>
      group.items.map((item) => ({ ...item, section, group: group.title })),
    ),
  );
}

/** 平台在搜索里的展开写法，`win` 也要能被 `windows` 命中 */
function platformWords(platform?: CommandPlatform) {
  if (!platform) return '';
  return platform === 'win' ? 'win windows' : 'mac macos mac-os';
}

/** 一条命令是否命中搜索词 */
export function matchCommand(
  item: CommandItem,
  section: CommandSection,
  query: string,
  group?: CommandGroup,
): boolean {
  if (!query) return true;
  const hay = `${item.cmd} ${item.desc} ${item.tags ?? ''} ${platformWords(
    item.platform ?? group?.platform,
  )} ${group?.title ?? ''} ${section.label} ${section.tags}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}
