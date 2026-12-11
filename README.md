<div align="center">
  <img src="https://github.com/1111mp/nvm-desktop/assets/31227919/67132758-8aa9-4b05-b987-18fdd5980936" alt="NVM Desktop" />

  <h1>NVM Desktop</h1>
  <p><strong>让每个项目，都用上合适的 Node.js。</strong></p>
  <p>通过桌面应用和命令行，在 macOS、Windows 和 Linux 上管理 Node.js 版本。</p>

  <p>
    <a href="https://lew14310.github.io/nvm-desktop-modded/">官网</a> ·
    <a href="https://github.com/Lew14310/nvm-desktop-modded/releases">下载应用</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#命令行">命令行</a> ·
    <a href="https://github.com/Lew14310/nvm-desktop-modded/issues">反馈问题</a>
  </p>
  <p><a href="./README-EN.md">English</a> · 简体中文</p>
</div>

## 多个 Node.js 版本，一个工作空间

维护旧服务、开发新应用，或同时处理多个相关仓库时，不必让所有项目共用同一个运行时。NVM Desktop 支持安装多个版本、设置全局默认版本、为单个项目指定版本，以及按分组统一管理项目环境。

用 **NVM Desktop** 浏览和整理环境，用 **`nvmd`** 在终端中执行命令和编写脚本。

| 能力       | 可以做什么                                                                                |
| ---------- | ----------------------------------------------------------------------------------------- |
| 版本管理   | 浏览发行版本，选择架构，安装和卸载 Node.js。                                              |
| 项目环境   | 为项目文件夹指定版本，无需改变全局默认版本。                                              |
| 项目分组   | 让相关项目共用一个版本，在一处统一切换。                                                  |
| 收藏夹     | 常用站点图标缓存在本地，拖拽排序，可固定成导航入口。                                      |
| 备忘录     | 多篇 Markdown 笔记，自动保存，随开随写。                                                  |
| 剪贴板     | 复制即记录，按日期归档，每天 200 条，可星标、转备忘录。                                   |
| 挂机游戏   | 《孤刃·裂隙行者》：自动推层、装备强化、天赋星级、副本孤营，关掉也能离线结算。             |
| GUI 与 CLI | 根据工作习惯，在图形界面或终端中管理版本。                                                |
| 外观定制   | 浅色 / 深色 / 跟随系统，基础色、强调色、完整主题、圆角，以及可调透明度的动态视频背景。    |
| 飘雪特效   | 面板上落雪：雪量可调，圆点 / 星形 / 雪花 / 文字四种样式，单色、七彩或渐变，可给边框积雪。 |
| 配置管理   | 自定义镜像源、代理、项目默认设置，并导入或导出配置。                                      |

## 本仓库的改动

> 本项目是 [1111mp/nvm-desktop](https://github.com/1111mp/nvm-desktop/blob/tauri/README.md)（`tauri` 分支）的二次开发版本：界面与交互整体重做，并在 Node.js 之外扩展了 Git、JDK、小说与一个完整的内置挂机游戏。原版的安装方式、CLI 与常规用法请参考上面的原仓库文档。

### 已经完成

| 模块     | 更新内容                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 界面     | 玻璃拟态主界面（动态视频背景 + 半透明面板，关掉背景可直透桌面）、卡片化版本 / 项目 / 分组列表、页面与抽屉进出场动画、主题面板改为右侧抽屉并内置语言与明暗切换、全局快捷键唤起、更新入口指向本仓库的 GitHub Releases。                                                                                                                                                                                                                                                                                                                      |
| 收藏夹   | 本地缓存站点图标、拖拽排序、固定成导航入口，支持导入浏览器收藏与分组管理；已打开为默认首页。                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 备忘录   | 多篇 Markdown 笔记，左侧列表 + 右侧查看 / 编辑双模式，自动保存，可导出为文件；查看模式下表格、代码高亮与标题层级按原样渲染，正文可直接选中复制，链接交给默认浏览器打开。                                                                                                                                                                                                                                                                                                                                                                   |
| 剪贴板   | 任意程序里复制的文本自动记录，按自然日归档、默认显示当天，可切日期或从月历选日；每条带秒级时间，支持星标、复制回剪贴板、一键转成备忘录、单条删除与清空当天。每天上限 200 条，超出时挤掉最旧的非星标记录，星标不会被挤掉。                                                                                                                                                                                                                                                                                                                  |
| 动态背景 | 内置默认视频 + 在线壁纸列表按需下载，也可选本地视频；列表本地缓存一周、封面缩略图落盘，面板 / 卡片透明度与背景模糊度可调，关闭后窗口直接透明。                                                                                                                                                                                                                                                                                                                                                                                             |
| 版本目录 | 按大版本分组的卡片，抽屉里查看小版本；底部标注版本数据来源（`nodejs.org/dist/index.json`）；刷新、安装、卸载与当前版本切换保持可用。                                                                                                                                                                                                                                                                                                                                                                                                       |
| 已安装   | 卡片列表，应用 / 卸载直接放在卡片里，卸载需要二次确认。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 项目     | 自定义显示名（文件夹名不变）、别名与真实项目名同时展示、中文日期、WebStorm / VS Code 打开、按 lockfile 识别包管理器，卡片底部可直接开终端或运行 `package.json` 里的 scripts。                                                                                                                                                                                                                                                                                                                                                              |
| 分组     | 卡片化分组，拖拽调整顺序、创建分组、统一改版本。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 云端拉取 | 支持多个 Git 账号（按主机名匹配、可设默认账号）、GitHub / Gitee 远程仓库列表与一键拉取、工作区扫描、识别前端 / Java 项目、删除时可选移入回收站，远程仓库可在浏览器打开。                                                                                                                                                                                                                                                                                                                                                                   |
| 小说     | 导入本地 `.txt` 或按目录批量导入，自动识别章节（兼容 GBK / UTF-8）、按章节记录阅读百分比、整本进度按章节字数加权、读到本章末尾自动进入下一章、书架可拖拽调宽或收起。                                                                                                                                                                                                                                                                                                                                                                       |
| 挂机游戏 | 《孤刃·裂隙行者》：双职业（Lv25 解锁第二人，等级共享、星级独立）、自动推层（深度上限 = 6 + 等级）、8 套随机像素场景、装备 6 部位 5 品质、强化加在槽位上可继承、300 格背包自动替换熔炼、天赋 6 线 36 节点、星级 100 层、4 座副本、孤营 8 建筑、宝箱 / 词缀 / 远征 / 扫荡 / 里程碑 / 日常 / 成就 / 图鉴 60 格；**战术人格三选一**（只进不退 / 稳扎稳打 / 闷声发财，决定打不过时怎么处理）、**自动整理**（按品质上锁、劣质直熔、每部位保留件数）、**离线时间线与夜间奇遇信**、长途加成最高 ×2；数值按单条骨架曲线重定标，60 级约 3,800 战力。 |
| JDK      | Oracle JDK 与 OpenJDK（Eclipse Temurin）分栏列出，大版本卡片 + 小版本抽屉，**在应用内直接下载**安装包（带字节级进度）到 `~/.nvmd/jdk`，可一键打开下载目录；「已安装 / 项目 / 分组」为后续页面。                                                                                                                                                                                                                                                                                                                                            |

### 后续计划

- **JDK 完整管理**：解压安装、卸载、切换当前 JDK（`JAVA_HOME`），以及 JDK 项目和分组。
- **账号登录与多端共享**：配置、项目、分组跨设备同步。
- **Git 密钥只在本地**：密码 / Token 仅保存在本机系统凭据管理器（Windows Credential Manager / macOS Keychain），不写入配置文件、不上传服务器；后续同步也只同步仓库地址与账号主机，绝不包含凭据。

### 已知限制

- 小说阅读进度保存在本地 `~/.nvmd/novels.json`，只记录百分比，不复制原文件。
- JDK 版本目录来自 Foojay Disco API，首次加载需要网络，离线时回退到最近一次缓存；下载依赖系统 `curl`（Windows 10+ 与 macOS 自带）。
- 游戏存档只写在本机 WebView 的 localStorage（键 `nvmd.riftwalker.save.v1`），不联网、无排行榜，换机不会同步；旧版本存档在首次启动时自动迁移，迁移只做数值换算，不回滚已获得的装备与星级。

## 应用截图

**收藏夹 — 默认首页，图标缓存在本地，可固定成导航**

<p align="center">
  <img src="./docs/images/fork/bookmarks.jpg" alt="收藏夹 — 默认首页，图标缓存与固定导航" width="80%" />
</p>

**Node.js：所有版本 / 已安装**

<p align="center">
  <img src="./docs/images/fork/versions.jpg" alt="所有版本 — 卡片目录，按大版本分组" width="49%" />
  <img src="./docs/images/fork/installed.jpg" alt="已安装 — 本地版本列表与一键切换" width="49%" />
</p>

**项目与分组**

<p align="center">
  <img src="./docs/images/fork/projects.jpg" alt="项目 — 自定义名称、编辑器与终端" width="49%" />
  <img src="./docs/images/fork/groups.jpg" alt="分组 — 卡片化分组" width="49%" />
</p>

**云端拉取与备忘录**

<p align="center">
  <img src="./docs/images/fork/cloud-projects.jpg" alt="云端拉取 — 远程仓库列表与一键拉取" width="49%" />
  <img src="./docs/images/fork/memos.jpg" alt="备忘录 — Markdown 查看模式，标题、表格与代码高亮按原样渲染" width="49%" />
</p>

**剪贴板**

<p align="center">
  <img src="./docs/images/fork/clipboard.jpg" alt="剪贴板 — 按天归档，星标固定，可转成备忘录" width="80%" />
</p>

**小说**

<p align="center">
  <img src="./docs/images/fork/novels.jpg" alt="小说 — 本地书架与阅读进度" width="80%" />
</p>

**挂机游戏 — 孤刃·裂隙行者**

<p align="center">
  <img src="./docs/images/fork/game-battle.jpg" alt="游戏 — 自动推层，8 套像素场景随机切换" width="49%" />
  <img src="./docs/images/fork/game-idle.jpg" alt="挂机 — 战术人格、自动整理、宝箱、本层词缀、扫荡与远征" width="49%" />
</p>

<p align="center">
  <img src="./docs/images/fork/game-gear.jpg" alt="装备 — 强化加在槽位上，换装不掉级" width="49%" />
  <img src="./docs/images/fork/game-talent.jpg" alt="天赋 — 六条线，末端大节点改玩法" width="49%" />
</p>

## 快速开始

### 1. 安装桌面应用

前往 [GitHub Releases](https://github.com/Lew14310/nvm-desktop-modded/releases)，下载适合操作系统和架构的安装包。安装并启动 NVM Desktop，首次引导会介绍终端配置和版本安装流程。

### 2. 配置终端环境

**macOS 和 Linux** — 将以下内容添加到 Shell 启动文件中，例如 Zsh 的 `~/.zshrc` 或 Bash 的 `~/.bashrc`：

```shell
export NVMD_DIR="$HOME/.nvmd"
export PATH="$NVMD_DIR/bin:$PATH"
```

保存后重新打开终端。

**Windows** — 确认用户 `PATH` 中包含以下目录，再重新打开终端：

```text
%USERPROFILE%\.nvmd\bin
```

确认命令行工具可用：

```shell
nvmd --version
```

### 3. 安装并选择 Node.js

在**版本列表**中选择版本和架构并安装，然后到**已安装**页面将某个版本设为全局默认版本。

也可以使用终端。以下版本号仅作示例，请替换成你需要的版本：

```shell
nvmd install 20.18.0
nvmd use 20.18.0
node --version
npm --version
```

## 日常工作流

### 查找和管理运行时

在**版本列表**中浏览和筛选可安装的发行版本，在**已安装**中查看本地运行时、切换全局默认版本，或移除不再需要的版本。安装时，应用会显示下载和解压状态。

### 为每个项目指定版本

1. 打开**项目**页面，添加项目文件夹。
2. 为项目选择一个已安装的 Node.js 版本。
3. 在项目目录中打开终端，运行 `node --version` 确认版本。

应用会把项目版本写入版本文件。默认文件名为 `.nvmdrc`，也可以在**设置**中改为 `.nvmrc`、`.node-version` 等名称。当前目录中配置的版本文件优先于全局默认版本。

在项目目录中，也可以通过命令指定版本：

```shell
nvmd use 20.18.0 --project
```

### 统一管理相关项目

在**分组**页面创建分组、选择 Node.js 版本，并关联需要统一管理的项目。修改分组版本会更新其关联项目。每个项目最多属于一个分组。

项目文件夹需要存在且可写，以便应用更新其中的版本文件。

## 命令行

应用附带的 **`nvmd`** 工具可以配合桌面应用，完成终端中的版本管理工作。

| 操作             | 命令                                  |
| ---------------- | ------------------------------------- |
| 安装版本         | `nvmd install 20.18.0`                |
| 查看已安装版本   | `nvmd list`                           |
| 设置全局默认版本 | `nvmd use 20.18.0`                    |
| 设置当前项目版本 | `nvmd use 20.18.0 --project`          |
| 查看当前版本     | `nvmd current`                        |
| 卸载版本         | `nvmd uninstall 20.18.0`              |
| 查找可执行文件   | `nvmd which node` 或 `nvmd which npm` |
| 查看命令帮助     | `nvmd --help`                         |

在终端中切换版本后，可以刷新应用的相关页面以更新显示信息。CLI 在独立仓库 [nvmd-command](https://github.com/1111mp/nvmd-command) 中维护。

## 按习惯配置应用

侧栏底部提供主题、Tip、配置管理、设置和应用更新入口。

**主题。** 打开右侧的主题抽屉，可以切换语言和浅色 / 深色 / 跟随系统，单独使用 Base Color 或选择 Full Theme，并调整圆角。同一面板里还有**动态背景**：开关背景视频、拖动面板透明度 / 卡片透明度 / 背景模糊度，从在线壁纸里挑一个（选中后按需下载到本地），或选择自己的视频文件；右上角一键恢复默认主题。

**设置。** 可以配置窗口尺寸、全局快捷键（默认 `Alt+Space`，通过快捷键唤起时窗口水平居中、垂直偏中下；托盘唤起仍在屏幕右下角）、关闭窗口行为、编辑器命令、项目版本文件名、安装目录、下载镜像源和代理。

**配置管理。** 可以导出设置、外观和项目／分组配置，也可以导入已保存的配置。导入项目时可选择同步版本文件。配置导出不包含已安装的 Node.js 运行时或项目源码。

**帮助与更新。** Tip 提供使用说明和可复制的命令；应用更新弹窗提供版本说明、下载进度，以及安装和重启操作。

## 常见问题

<details>
<summary>找不到 nvmd，或者 node 仍然指向其他安装位置？</summary>

修改 `PATH` 后重新打开终端，确认 NVM Desktop 的 `bin` 目录已加入 `PATH`，且排在其他 Node.js 安装路径之前。选择运行时后，可以将 `nvmd which node` 的结果与 macOS/Linux 上的 `which node` 或 Windows 上的 `where.exe node` 进行比较。

</details>

<details>
<summary>为什么项目中使用的版本与全局默认版本不同？</summary>

当前项目目录中配置的版本文件优先于全局默认版本。请检查项目指定的版本、所属分组，以及设置中的版本文件名。

</details>

<details>
<summary>不同 Node.js 版本共享全局 npm 包吗？</summary>

默认按 Node.js 版本隔离，需要为各个运行时安装所需工具。如果希望使用共享目录，可以执行 `npm config set prefix "/path/to/shared-global"`，并确认该目录已加入 `PATH`。

</details>

<details>
<summary>下载或更新项目版本失败时，应该检查什么？</summary>

下载失败时，检查网络、镜像源和代理设置。更新项目失败时，检查文件夹是否仍然存在，以及配置的版本文件是否可写。如果问题持续，请[提交 Issue](https://github.com/Lew14310/nvm-desktop-modded/issues)，附上应用版本、操作系统、复现步骤和错误信息。

</details>

## 数据与配置

默认数据目录在 macOS/Linux 上为 `~/.nvmd`，在 Windows 上为 `%USERPROFILE%\.nvmd`。桌面应用也支持通过 `NVMD_HOME` 覆盖数据目录；运行时安装目录可以在设置中修改。

| 位置            | 内容                              |
| --------------- | --------------------------------- |
| `bin/`          | 命令行工具和可执行文件 shim。     |
| `versions/`     | 默认安装布局中的 Node.js 运行时。 |
| `default`       | 全局默认版本。                    |
| `projects.json` | 项目与版本的关联。                |
| `groups.json`   | 项目分组。                        |
| `setting.json`  | 应用设置。                        |

## 开发与贡献

桌面应用使用 **Tauri、Rust、React、TypeScript、Tailwind CSS 和 Base UI**。本地开发需要安装 Rust 和对应平台的 Tauri 构建依赖，Node.js 版本参考 [`.node-version`](./.node-version)，pnpm 版本参考 [`package.json`](./package.json) 中的声明。

```shell
pnpm install
pnpm check
pnpm dev
```

`pnpm check` 用于准备内置命令行资源，`pnpm dev` 启动桌面开发应用。仅开发前端时可以使用 `pnpm ui:dev`，原生 Tauri 操作需要在桌面应用中验证。

<p align="center">
  <img src="./docs/images/fork/dev-setup.jpg" alt="本地开发 — Tauri dev 中运行的桌面应用" width="80%" />
</p>

提交 Pull Request 前执行：

```shell
pnpm type-check
pnpm oxlint
pnpm format:check
node --test tests/*.test.mjs
pnpm ui:build
```

运行 `pnpm build` 构建桌面安装包，产物位于 `src-tauri/target/release/bundle`。

欢迎反馈问题和提交职责明确的 Pull Request。涉及界面变更时，请附上截图，并说明已验证的操作系统和主题模式。

## 许可证

[MIT](./LICENSE)
