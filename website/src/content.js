/**
 * 官网文案。中英各一份，键名对齐，切换语言只换数据源。
 * 版本号、下载地址在这里集中改，改版时不用翻组件。
 */

export const REPO = 'https://github.com/Lew14310/nvm-desktop-modded';
export const RELEASES = `${REPO}/releases`;
export const LATEST = `${RELEASES}/latest`;
export const VERSION = 'v4.1.7';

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
      title: ['装好 Node，', '管好项目，', '管好日常'],
      lead: 'NVM Desktop 把多版本 Node.js、项目环境、收藏夹、备忘录和剪贴板收进同一个窗口。装、切、开终端，都在一个面板里点完。',
      primary: `下载 ${VERSION}`,
      secondary: '看看源码',
      note: '免费开源 · MIT · Windows 安装包约 50 MB',
      stats: [
        ['3', '平台支持'],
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
          body: '玻璃拟态面板、动态视频背景（列表缓存一周、封面缩略图落盘）、飘雪特效、透明度与背景模糊都可拖；明暗模式、多种主题与语言随时换。',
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
          version: 'v4.1.7',
          date: '2026-12-29',
          summary:
            'The start page is redesigned and unified across the desktop app and web preview, with a new brand icon, a fully hidden sidebar by default, and a refreshed light-flow intro with spring animations.',
          groups: [
            {
              tag: 'New',
              items: [
                'The start page (formerly Bookmarks) puts clock and weather cards on top, followed by the overview status bar, search box, translation panel and local AI panel, while bookmarks stay in the bottom sheet',
                'The search box now hosts translation and local AI modes, both expanded by default and toggled independently from the top-right buttons',
                'A new brand icon — warm gradient rounded square, cream rounded N and a node dot — across app, tray, window, taskbar and website icons',
                'The left menu is fully hidden by default with only the floating N icon at the top-left; hover or focus reveals the full menu over the content',
                'New page-open intro: only the background and light flow show first, zooming in from a huge view for 1.5 seconds before components spring in with a soft glow burst',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'The Bookmarks nav item is renamed to Home',
                'The clock and weather cards are more compact, and the start page hides its scrollbar while keeping wheel scrolling',
                'The bottom dock matches the top launcher, and the search box matches the overview status bar in size and borders',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed the page-open intro being skipped when window animations are disabled in the OS',
                'Fixed the stray vertical line left by the hidden sidebar, and top cards being clipped when the AI and translation panels are both open',
                'Removed the redundant engine buttons and local AI status row under the search box',
              ],
            },
          ],
        },
        {
          version: 'v4.1.6',
          date: '2026-12-28',
          summary:
            '系统概览扩展进程管理、多点延迟、传感器深度数据与曲线统计，天气补全降水与明日预报，并修复传感器权限申请无反馈。',
          groups: [
            {
              tag: '新增',
              items: [
                '概览 CPU 卡可展开全部进程，支持搜索与按 CPU / 内存 / 名称排序；进程右键可复制 PID、复制路径、打开文件所在位置或结束进程',
                '网络延迟改为网关、国内、境外三点探测，显示延迟、抖动与丢包率，并增加国内延迟折线',
                '传感器助手新增显卡温度、电池充放电功率、硬盘磨损与 S.M.A.R.T. 状态，温度卡、电池卡、磁盘卡同步展示，S.M.A.R.T. 异常时告警',
                '内存与显存新增 60 秒折线，CPU、内存、显卡、温度卡片显示最近 60 秒峰值与均值',
                '5 天预报新增降水概率；日历底部增加明日温度区间、今日降水概率与恶劣天气提示；底栏天气摘要新增降水胶囊与恶劣天气警示色',
                '托盘悬停提示每 5 秒更新 CPU、内存与温度',
              ],
            },
            {
              tag: '优化',
              items: [
                '传感器权限申请：应用已以管理员权限运行时直接启动助手不再弹 UAC，普通权限下才请求提权',
                '申请与读取期间显示状态条，成功后概览显示「传感器已连接」',
                '脚本首次采样不再阻塞界面，超时后提示重试',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复传感器脚本无 BOM 导致 PowerShell 解析中文注释报语法错误、申请权限后无反应的问题',
                '修复已具备管理员权限时仍走 RunAs、命令阻塞等待首次采样导致先报错数据后到的问题',
              ],
            },
          ],
        },
        {
          version: 'v4.1.5',
          date: '2026-12-28',
          summary:
            '系统概览升级为实时进阶监听，天气与空气质量搬进日历和底部固定栏，本地 AI 改为按需挂载。',
          groups: [
            {
              tag: '新增',
              items: [
                '概览进程列表按单个进程展示 PID 与名称，悬停可结束进程；网络卡新增 TCP 已建立 / 监听连接数与每 10 秒一次的延迟测速',
                '点击「申请权限」以管理员身份读取传感器后显示 CPU 温度与 60 秒折线、风扇转速与电池健康（设计容量、满充容量、循环次数），没有数据的设备不显示',
                '概览支持 1 / 2 / 5 秒刷新与暂停，CPU 达到 85%、内存达到 90%、温度达到 85°C 时卡片高亮告警',
                '天气新增空气质量：AQI 六档配色与 PM2.5 / PM10 / O3 / NO2 / SO2 / CO；天气与空气质量移入日历弹层右侧两栏，日历底部显示省份、今日温度区间与空气质量',
                '收藏夹底部固定栏新增天气摘要：天气图标、今日温度区间、省份与 AQI',
                '本地 AI 支持挂载 / 停用：默认停用不占内存，挂载后才启动本地模型服务，停用或离开收藏夹页自动释放内存',
              ],
            },
            {
              tag: '优化',
              items: [
                '概览去掉拖拽排序、隐藏与模块面板，固定顺序全部展示；前六个模块改为双列等高布局，温度卡带温度折线，面板变窄自动缩小字号',
                '日历与底栏共用同一份天气数据，切换城市两处同时更新，底栏天气加载中或失败时不占位',
              ],
            },
          ],
        },
        {
          version: 'v4.1.4',
          date: '2026-12-28',
          summary:
            '收藏夹页新增「系统概览」面板，与本地 AI 左右对半；对话记录改为悬停浮出。',
          groups: [
            {
              tag: '新增',
              items: [
                '收藏夹右侧新增「系统概览」面板与本地 AI 各占一半：CPU 占用与 60 秒折线、每核心柱条与频率、内存与虚拟内存、显卡利用率与显存、网络上下行速率、磁盘容量与读写速率、电池电量（仅笔记本）、进程 / 线程数与开机时长',
              ],
            },
            {
              tag: '优化',
              items: [
                '收藏夹 AI 面板去掉顶部标题与模型徽标整行，Skills 与「清空对话」移到输入框底部「附件」按钮之后',
                'AI 对话记录侧栏收起为细轨，鼠标移入或键盘聚焦时缩放浮出，不再挤占聊天区宽度',
                '天气加载区分「加载中」与具体失败原因',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复 reqwest 未启用 query 特性导致天气请求编译失败、sysinfo 的 GPU 查询句柄跨线程编译失败及单核 CPU 占用方法名不匹配的问题',
                '修复无电池设备（台式机）概览中仍出现电池模块的问题',
              ],
            },
          ],
        },
        {
          version: 'v4.1.3',
          date: '2026-12-25',
          summary:
            '「生成注释」自动识别语言，剪贴板历史增加类型标签与 JSON 格式化复制，划词可一键存为备忘录。',
          groups: [
            {
              tag: '新增',
              items: [
                '「生成注释」自动识别代码语言：JavaScript / TypeScript 输出 JSDoc，Java 输出 Javadoc（@return），Python 输出三引号文档字符串，SQL 用 --、Shell 用 #、CSS 用 /* */、HTML 用 <!-- -->，统一按「用途 / 参数 / 返回值 / 逻辑 / 作者 / 邮箱」中文标签生成',
                '剪贴板历史条目新增类型标签（JSON / URL / 代码 / 文本）；JSON 条目增加「格式化后复制」按钮，按 2 空格缩进写入剪贴板且不写回历史',
                '划词弹窗新增「存备忘录」：选中文字一键保存为备忘录（文件名「划词 日期 时间」），保存后备忘录页自动刷新',
              ],
            },
            {
              tag: '修复',
              items: [
                '未填写注释用户信息时不再套用示例里的姓名、邮箱与公司，统一写「未填写」；修复 **kwargs 等成对加粗符号被吞、Python / CSS 注释残留开场白与单行标记的问题',
                '修复 Java 方法及含 ${} 的模板字符串被误判为其他语言、剪贴板类型标签文案未命中翻译的问题',
                '修复工具写入剪贴板不记入历史时可能误吞下一次复制、保存备忘录后需手动刷新、设置页注释输入框可超过 200 字及弹窗关闭后定时器未清理的问题',
              ],
            },
          ],
        },
        {
          version: 'v4.1.2',
          date: '2026-12-25',
          summary:
            '「生成注释」固定为用途、参数、返回值、逻辑、用户信息五类信息缺一不可。',
          groups: [
            {
              tag: '优化',
              items: [
                '「生成注释」提示词重写：强制按顺序输出 @description 用途、@param 参数、@returns 返回值、@logic 实现逻辑、@author / @email 用户信息；没有参数必须写 @param {void} 无 无参数，没有返回值必须写 @returns {void} 无返回值',
                '输出完成时自动补齐模型漏写的用途 / 参数 / 返回值 / 逻辑标签占位，用户信息统一按设置页内容重建到末尾；兼容 @arg / @return / @desc 等常见别名',
                '提示词格式示例与设置页占位示例统一改为假名「张三 / zhangsan@example.com」，不再出现真实姓名',
              ],
            },
          ],
        },
        {
          version: 'v4.1.1',
          date: '2026-12-25',
          summary:
            '划词弹窗新增「生成注释」，设置页可配置注释头基础信息，网页端与软件端实时同步。',
          groups: [
            {
              tag: '新增',
              items: [
                '划词弹窗在「交给我吧」旁新增「生成注释」：选中方法 / 代码片段后点击，由本地 AI 生成完整 JSDoc 注释（/** 开头、*/ 结尾，@description 写用途，@param / @returns 标准标签），流式输出并支持继续追问调整',
                '「生成注释」默认提示词与输出兜底重写：不再出现 **用途** 这类 Markdown 中文小标题，模型漏写首尾或夹带代码围栏 / 开场白时自动规整为完整 JSDoc 块，并放宽生成长度避免半途截断',
                '「生成注释」面板提供「复制注释」按钮，一键写入剪贴板后可直接粘贴到自己的方法里；关闭面板即清空本轮记忆',
                '设置页新增「代码注释」区块：可填写用户名、邮箱与其他基础信息（公司 / 部门 / 版本等），生成注释时自动写入注释头',
                '注释基础信息在浏览器预览页与桌面软件端双向实时同步，并随偏好设置持久化',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复「交给我吧」关闭后仍保留上一轮对话内容的问题，重新打开即为全新会话',
                '修复选中内容较长（超过 1000 字）时划词弹窗不出现：选区上限放宽到 12000 字，超出时截取前段照常弹出，不再整段丢弃',
                '修复不同分辨率 / 缩放下划词弹窗（「交给我吧」「生成注释」面板）被截掉一截：窗口尺寸改按布局尺寸测量，不再被入场缩放动画量小；尺寸上限改跟屏幕工作区走，不再写死 640 物理像素',
              ],
            },
          ],
        },
        {
          version: 'v4.1.0',
          date: '2026-12-24',
          summary:
            '「交给我吧」回答改用 Markdown 渲染并自动滚到底部，翻译卡片入场更顺滑，收藏夹底栏更轻巧。',
          groups: [
            {
              tag: '优化',
              items: [
                '划词翻译卡片入场动画升级：模糊放大后回弹落定，遵循系统「减少动画」设置',
                '「交给我吧」AI 回答与多轮历史按 Markdown 渲染：标题、列表、加粗与带语言标签和复制按钮的代码块，流式输出时同样实时高亮',
                '「交给我吧」对话区自动跟随到底部：发出追问、流式输出与报错都会滚到最新内容，不再停在最上方',
                '去掉「交给我吧」面板底部提示条，界面更干净',
                '收藏夹底部栏整体压扁为单行薄玻璃条：日历日期与收藏夹入口改为单行 30px，书签入口改为 28px 扁平胶囊，去掉描边、阴影与上浮动效，总高由约 70px 降到约 40px',
              ],
            },
          ],
        },
        {
          version: 'v4.0.9',
          date: '2026-12-24',
          summary:
            '划词弹窗新增「交给我吧」本地 AI 问答并支持固定拖动，修复划词翻译干扰微信截屏与剪贴板的问题。',
          groups: [
            {
              tag: '新增',
              items: [
                '划词弹窗在翻译之外新增「交给我吧」：没有词典翻译也会弹出卡片，点击即展开本地 AI 问答面板并自动流式回答（问句按回答问题处理，其余按解释选中内容处理）',
                '「交给我吧」回答完成后可在底部输入框继续追问（Enter 发送），带上本轮上下文多轮问答；点击输入框临时激活小窗接收键盘',
                '点击「交给我吧」后小窗固定原位置并可按住标题栏拖动，点击外部或打字都不收起，按 Esc 或点 × 关闭并清空本轮对话记忆',
              ],
            },
            {
              tag: '修复',
              items: [
                '划词翻译跳过微信 / WeChat / QQ 等聊天客户端，不再影响其截屏与复制',
                '恢复剪贴板前校验序号，仅当仍为本次划词结果时才恢复，不再覆盖新复制的内容',
                '多行 / 长选区（≤1000 字）也能弹出划词卡片并使用「交给我吧」：超过 120 字跳过词典翻译直接交给 AI，Shift+点击扩选同样触发',
                '浏览器预览页选中文字不再同时弹页内卡片和系统小窗（重复两个窗口），统一只用系统级划词小窗',
                '「交给我吧」AI 面板展开后重新划选其他内容不再替换当前面板，固定态只有 Esc 或点 × 才关闭',
              ],
            },
          ],
        },
        {
          version: 'v4.0.8',
          date: '2026-12-24',
          summary:
            '修复浏览器预览与桌面端本地 AI 技能（含开关状态）与对话记录不同步的问题。',
          groups: [
            {
              tag: '修复',
              items: [
                '浏览器预览与桌面端本地 AI 的技能列表（含开启 / 关闭状态）和对话记录双向实时同步',
                '浏览器端在桌面端就绪前的写入（导入技能、切换开关、聊天）不再被丢弃，就绪后自动补发',
                '桌面端首次打开 AI 面板时不再用空会话覆盖另一端已有对话',
                '浏览器本地已有的技能 / 对话会在连接后自动补推送到桌面端；技能列表按 id 取并集合并，不会互相冲掉',
              ],
            },
          ],
        },
        {
          version: 'v4.0.7',
          date: '2026-12-24',
          summary:
            '备忘录改用 Ant Design X 源码编辑与实时高亮预览，支持导入代码文件并常显后缀。',
          groups: [
            {
              tag: '新增',
              items: [
                '备忘录支持导入代码文件（.tsx / .ts / .jsx / .js / .css / .html / .vue / .json / .yaml / .yml 及原有 Markdown），导入后默认按代码模式高亮展示，带语言标签与一键复制',
                '每个文件显示完整文件名与后缀，长文件名下后缀始终常显不被折叠；重命名与导出均保留原后缀',
              ],
            },
            {
              tag: '优化',
              items: [
                '备忘录查看与编辑改用 Ant Design X（XMarkdown + CodeHighlighter），移除 Vditor；编辑态左源码 + 右实时预览，与本地 AI 对话共用高亮体验',
                '代码模式自动隐藏 Markdown 快捷工具栏，避免误插入 Markdown 语法',
              ],
            },
          ],
        },
        {
          version: 'v4.0.6',
          date: '2026-12-24',
          summary:
            '增强收藏夹页本地 AI：支持文件识别与可展开文件卡片、输入排队（可插队 / 修改 / 删除），并修复复制与附件读取问题。',
          groups: [
            {
              tag: '新增',
              items: [
                '本地 AI 支持附加文本 / 代码文件（点击「附加文件」或直接拖入），作为上下文交由 Qwen3.5-4B 分析；用户消息以可展开的文件卡片展示，不再平铺全文',
                '输入排队：生成中仍可继续发送，输入框上方显示排队列表，支持插队、修改、单条删除与一键清空，前一条完成后自动派发',
              ],
            },
            {
              tag: '优化',
              items: [
                '移除「深度思考」开关，固定直接输出答案，回复更快',
                '修复 AI 回复与代码块复制按钮失效，增加剪贴板兼容兜底',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复附件扩展名正则误判导致文本文件无法读取，以及输入框右侧溢出贴边的问题',
              ],
            },
          ],
        },
        {
          version: 'v4.0.5',
          date: '2026-12-23',
          summary:
            '接入 Qwen3.5-4B 本地大模型（外部导入、不增大安装包），收藏夹页新增本地 AI 对话面板，底部固定项新增「收藏夹」弹窗。',
          groups: [
            {
              tag: '新增',
              items: [
                '收藏夹页新增本地 AI 对话面板：Qwen3.5-4B 本地流式问答、随时停止、清空、复制与示例问题',
                '基于 Ant Design X：多对话管理、Think 思考过程、CodeHighlighter 代码高亮、X Markdown 与深度思考开关',
                '内置 llama.cpp 运行库；设置 → 翻译新增「本地大模型」卡片，支持导入 / 更换 / 移除 .zip 或 .gguf',
                '底部固定项日历旁新增「收藏夹」按钮，弹出与日历同款的收藏夹管理弹窗（筛选、导入、编辑、拖拽固定、文件夹、批量删除）',
              ],
            },
            {
              tag: '优化',
              items: [
                '精简提示词与历史截断、按 CPU 核数调优线程、面板预热引擎，首字与回复更快',
                '关闭主窗口、退出应用或更换 / 移除模型时自动结束本地推理进程，不常驻后台',
              ],
            },
          ],
        },
        {
          version: 'v4.0.4',
          date: '2026-12-23',
          summary:
            '修复浏览器主页网页模式无法调用 Bergamot 神经翻译引擎的问题，网页端也能使用本地量化模型。',
          groups: [
            {
              tag: '修复',
              items: [
                '浏览器主页（网页模式）不再被运行时检测排除，输入整句时正常调用 Bergamot 量化模型',
                '网页端加载本机模型文件经文件桥放行 bergamot-models 下的 .bin / .spm 文件，其他二进制仍被拒绝',
                '桌面端导入 / 移除模型后，已打开的网页自动重置引擎并刷新状态',
              ],
            },
          ],
        },
        {
          version: 'v4.0.3',
          date: '2026-12-23',
          summary:
            '接入 Bergamot 本地神经翻译引擎：中译英 tiny 档、英译中 base-memory 档，整句翻译更通顺；模型通过外部 zip 导入，不增大安装包。',
          groups: [
            {
              tag: '新增',
              items: [
                '接入 Mozilla Bergamot（Firefox 本地翻译同款 WASM 引擎）：书签页翻译卡片、应用内划词弹窗、Windows 系统划词小窗支持整句神经翻译',
                '设置 → 翻译新增「神经翻译引擎（Bergamot）」：导入模型压缩包自动解压生效，支持查看体积 / 方向 / 版本 / 路径与移除',
                '中英混用整句仅翻译连续中文片段，英文、数字、符号与空白原样保留；替换仍只替换中文片段',
              ],
            },
            {
              tag: '说明',
              items: [
                '中译英使用 tiny 档、英译中因官方无 tiny 档使用 base-memory；模型 zip 单独分发，引擎 WASM 随安装包内置',
                '未导入模型或引擎异常时自动回退原逐词直译',
              ],
            },
          ],
        },
        {
          version: 'v4.0.2',
          date: '2026-12-23',
          summary:
            '新增离线中英翻译：系统级划词弹窗、书签页翻译卡片、外部完整双解词库压缩包导入与划词替换，中英混用只翻译中文。',
          groups: [
            {
              tag: '新增',
              items: [
                'Windows 任意软件选中 / 双击文字自动弹出离线翻译小窗，支持点击复制与一键替换回原选区',
                '书签页搜索框下新增翻译卡片：自动识别中英方向，单词、短语、整句均可翻译并展示逐词拆解',
                '设置新增「翻译」Tab：可导入外部完整双解词库压缩包（.json.gz），自动解压生效，支持查看统计与移除',
                '完整双解词库 v3 合并 ECDICT、CC-CEDICT 与现代技术 / 医疗术语，约 81.5 万英文词条、73.5 万中文词条',
                '中英混用（含英文、数字、特殊符号）默认只翻译中文，其他内容原样保留；替换仅替换中文片段',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复划词小窗偶发不显示：支持图片剪贴板、连续选同词、慢应用、Shift 选区、长句选区与 UIA 重试',
                '修复划词替换焦点 / 剪贴板恢复问题，替换后还原原剪贴板内容',
              ],
            },
            {
              tag: '调整',
              items: [
                '划词结果卡复制 / 替换按钮统一为图标并保持对齐；完整词库首次输入时按需加载',
              ],
            },
          ],
        },
        {
          version: 'v4.0.1',
          date: '2026-12-21',
          summary:
            '修复 IDE 多开项目时的卡顿与白屏，新增书签页万年历与外部文件拖入编辑，并限制同时最多打开两个开发窗口。',
          groups: [
            {
              tag: '新增',
              items: [
                '书签页固定项左侧新增日历入口：弹窗万年历展示农历、节气、传统节日、法定假期与调休、宜忌、干支生肖与下一大节倒计时，纯本地计算无需联网',
                '支持将外部文件直接拖入 IDE：自动识别语言并在编辑器中打开，保存直接写回源文件，图片可直接预览',
                '自定义插件支持 @ 等符号前缀补全；插件示例说明改为弹窗并补充字段说明',
                '同时打开的独立开发窗口最多 2 个，超出时提示先关闭一个',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复补全候选重复出现：补全提供器增加全局槽位登记，热更新后自动注销旧实例',
                '修复闭合引号后的属性位置补全丢失',
                '修复窗口较窄时状态栏文字换行：按宽度逐级隐藏次要信息，保持单行',
                '优化多开项目卡顿与白屏：阻塞命令改走独立阻塞线程，全项目审查与 Git 状态不再阻塞主线程，浏览器预览桥请求增加超时兜底',
              ],
            },
            {
              tag: '调整',
              items: ['移除底部任务面板，项目打开时隐藏终端左侧运行脚本列表'],
            },
          ],
        },
        {
          version: 'v4.0.0',
          date: '2026-12-19',
          summary:
            '网页版 IDE 4.0：补齐快速修复、重命名与引用、合并冲突、提交图谱、分栏、Markdown 增强、多终端与项目任务；强化 Vue / TypeScript 支持与代码审查；新增自定义插件（开发中）、待办面板与功能手册。',
          groups: [
            {
              tag: '新增',
              items: [
                '自定义插件（开发中）：支持上传 JSON / .nvmd-plugin / VS Code .code-snippets 片段插件，Schema v2 清单、语言限定、模板下载、导出、前缀冲突提示、启停与移除',
                '插件示例说明：内置可展开的清单示例与字段说明，并显著标注「开发中」，当前仅开放片段补全',
                'Vue <script setup> 支持组合式 API、浏览器全局对象与 unplugin-auto-import 自动导入，纯 JS 项目全局补全恢复正常',
                'CSS 补全：Vue <style> 属性名、属性值与 !important',
                '快速修复：移除未使用导入、补全缺失导入',
                '重命名符号、查找所有引用与合并冲突解决界面',
                'Git 提交图谱与 Diff 区块级暂存 / 取消暂存 / 放弃',
                '分栏拖拽、Markdown 目录与代码复制、图片平移缩放',
                '多终端与端口面板、项目脚本任务面板、待办面板与功能手册',
                '项目级代码自动审查（JS / JSX / TSX / TS / Vue / HTML）并接入问题面板',
                '搜索支持区分大小写与全词匹配',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复纯 JS Vue <script setup> 全局补全与诊断全空',
                '修复补全列表同一片段重复出现（双源合并 + HMR 注销旧 provider）',
                '修复 unplugin-auto-import 场景下 Vue 3 / TS 的未定义误报',
                '修复取色器弹层偏移、blame 闪动与行尾装饰捕获光标',
                '修复问题面板分组默认折叠并显示错误 / 警告计数',
              ],
            },
          ],
        },
        {
          version: 'v3.8.8',
          date: '2026-12-18',
          summary:
            '完善网页版 IDE 的问题诊断与开发效率：新增问题面板、Vue SFC 结构检查、图片 / SVG 预览、行书签、终端搜索 / 清屏 / 复制选中与本地端口一键预览；修复模块解析、行内 blame、Markdown 相对图片与语言服务占用资源的问题。',
          groups: [
            {
              tag: '新增',
              items: [
                '问题面板：汇总已打开文件的错误与警告（TS / Vue / ESLint），左侧竖条角标、状态栏计数，按文件分组并点击跳转到行列',
                'Vue SFC 结构诊断：校验顶层块、未闭合的 template / script / style、多余结束标签与模板标签配平',
                '图片 / SVG 预览标签：支持 png / jpg / gif / webp / bmp / ico / svg / avif，缩放、适应窗口、1:1 与透明棋盘格',
                '行书签：行号左侧点击或 Alt+B 添加 / 取消，gutter 书签图标、书签侧栏与上下跳转，刷新后保留',
                '终端标签搜索、清屏与复制选中：Ctrl/Cmd+F 搜索并高亮匹配、计数与上下跳转',
                '端口探测：终端输出 localhost 地址后状态栏出现预览按钮，一键用系统浏览器打开',
                '依赖 Import 补全插件：补全 package.json 依赖包名与包导出成员',
                '相对路径 import 点击跳转，自动补齐扩展名与 /index',
                '每个独立开发窗口显示各自的已安全运行时间',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复 Cannot find module @/utils/bridge、axios 及 antd / vant 子路径等模块解析误报：读取 tsconfig / jsconfig 的 baseUrl 与 paths，按需注入依赖类型到真实 node_modules 路径',
                '修复打开项目卡顿与控制台窗口吃满 CPU：隐藏语言服务子进程控制台窗口、结束进程树、按窗口清理语言服务，tsserver 堆上限 1GB',
                '修复 GitLens 行内 blame 与 Error Lens 行内诊断不显示',
                '修复 Markdown 预览本地相对图片（含 HTML img）无法显示',
                '修复 Vue ESLint 未使用变量误报：模板中使用的组件（含 kebab-case）与嵌套 template 计入使用',
                '项目内终端固定贴底，不再随首页终端悬浮拖动',
                'TextMate 语法改为按实际打开的语言按需加载',
              ],
            },
          ],
        },
        {
          version: 'v3.8.7',
          date: '2026-12-18',
          summary:
            '修复打包版网页版 IDE 的类型检查与项目运行问题：补齐语言服务资源、区分 TSX/JSX 语言模式、支持真实项目脚本；新增仿 WebStorm 的右上角运行控件并强制暗黑模式。',
          groups: [
            {
              tag: '新增',
              items: [
                '网页版 IDE 右上角新增运行控件：读取项目 package.json 的 scripts 下拉选择，支持一键启动 / 重启 / 停止，运行状态与输出反馈到项目终端，记住上次选择的脚本，图标使用 npm 品牌标志',
                '网页版 IDE 强制使用暗黑模式，移除设置中的编辑器配色切换',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复打包版网页 IDE 打开项目报 Cannot find module react (2307) 与 Cannot find namespace JSX (2503)：打包时补齐 typescript-language-server 与 ts-lsp 语言服务及依赖',
                '修复 .tsx / .jsx 被当作普通 TS / JS 解析而报 Cannot find name display (2304) 与 Unreachable code detected (7027)：改用 typescriptreact / javascriptreact 语言 id 并同步高亮、格式化、ESLint、大纲与 LSP 选择器',
                '修复外部用 pnpm 安装依赖后执行 pnpm run dev 会重新下载依赖：终端禁用 pnpm 运行前依赖校验，运行控件与终端改为按 packageManager 与 lockfile 识别包管理器',
                '修复打包版通过浏览器预览打开网页 IDE 看不到项目文件与文件内容：web_ide_* 命令改经桌面端预览桥执行',
                '修复独立 IDE 窗口继承首页面板弹跳动画的问题',
              ],
            },
          ],
        },
        {
          version: 'v3.8.6',
          date: '2026-12-18',
          summary:
            '完善网页版 IDE 的编辑体验与窗口形态：内置行内错误提示、彩色注释、缩进彩虹、路径补全、标签自动闭合重命名与 Git 行内 blame 插件；新增独立的无边框 IDE 窗口与自绘窗口控制按钮，终端胶囊可自由拖动；同时修复打包版终端连接失败与查找替换界面全英文。',
          groups: [
            {
              tag: '新增',
              items: [
                '内置 IDE 插件：Error Lens 行内错误提示、Better Comments 彩色注释、Indent Rainbow 缩进彩虹、Path Intellisense 路径补全、Auto Close/Rename Tag 标签自动闭合与重命名、GitLens 行内 blame',
                '扩充 React 代码片段',
                '项目页「开发」拆分为「浏览器开发」与「窗口开发」两个按钮，版本下拉框独占一行，操作按钮右对齐',
                '「窗口开发」打开独立无边框 IDE 窗口：去掉系统标题栏，顶部标签栏可拖动，右上角自绘最小化 / 最大化（还原）/ 关闭按钮；在浏览器页面点「窗口开发」同样由桌面端打开该窗口',
                '右下角收起态的终端胶囊支持拖动切换位置，并记住位置',
                '设置页「浏览器首页」的扩展安装包改为直接下载 New-Tab-Redirect 的 .crx 文件',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复打包版终端报 terminal backend unavailable：共享终端事件流广播与无会话订阅',
                '修复网页版 IDE 查找、替换等界面仍显示全英文，补充中文文案',
                '网页版 IDE 右键菜单与状态栏行列提示中文化',
                '修复网页字体加载晚于编辑器首次渲染导致光标与点击位置错位',
              ],
            },
          ],
        },
        {
          version: 'v3.8.5',
          date: '2026-12-18',
          summary:
            '新增网页版 IDE 工作区：Monaco 多标签编辑、文件树、Git 提交、搜索与预览，接入 TextMate 高亮、VS Code 主题、Maple Mono 字体与 LSP 语言服务，并补充命令面板、插件面板与编辑器设置。',
          groups: [
            {
              tag: '新增',
              items: [
                '网页版 IDE（Web IDE）工作区：Monaco 多标签编辑器、文件树、拆分视图、标签右键菜单与拖动排序、可拖分隔线（最小 50，双击还原）',
                '代码提交面板与提交 diff、文件与内容搜索、Markdown 实时预览与右键菜单、命令面板、大纲、自动保存',
                'TextMate 语法高亮、VS Code 主题、Maple Mono 字体与 LSP 语言服务',
                '插件面板与插件开关、组件库与 React 补全插件、编辑器设置面板、默认开启代码小地图',
                '终端停靠区与 IDE 统一深海军蓝加青绿 / 天蓝流光风格，新增流光动画与右键菜单展开动画',
              ],
            },
            {
              tag: '修复',
              items: [
                '浏览器预览保存设置时嵌套写入失败、需依赖桌面端的问题',
                '启动器预览相关问题',
                '外部修改已打开文件时提示覆盖或按当前保存，避免静默丢失修改',
                '多标签页共享终端事件流，避免重复或丢失输出',
              ],
            },
          ],
        },
        {
          version: 'v3.8.4',
          date: '2026-12-17',
          summary:
            '修复内嵌终端启动项目脚本时的包管理器错配：所有项目脚本统一用 npm 运行，不再按 lockfile 切换 pnpm / yarn / bun。',
          groups: [
            {
              tag: '修复',
              items: [
                '项目脚本启动固定为 npm run <script>，WebStorm 里用 npm 正常、内嵌终端却走 pnpm 导致异常或重新拉包的问题不再出现',
                '桌面端外部终端、内嵌终端与浏览器预览终端的启动命令统一为 npm',
                '终端脚本补全候选只保留 npm run，不再混入 pnpm run',
              ],
            },
          ],
        },
        {
          version: 'v3.8.3',
          date: '2026-12-17',
          summary:
            '重做内嵌终端的悬浮布局与交互：终端覆盖在页面之上不再挤压内容，顶部横杠可拖动调整高度并自动记住，补全浮层跟随光标不遮挡输入行，展开与收起补齐过渡动画。',
          groups: [
            {
              tag: '新增',
              items: [
                '终端坞视觉升级：悬浮圆角玻璃面板、渐变流光描边、按项目稳定取色的头像、脚本运行状态与数量角标',
                '终端顶部新增横杠：上下拖动可调整终端高度，最低 200px，自动记住上次高度，也支持键盘 ↑/↓ 微调',
                '补全提示改为悬浮卡片：按光标位置定位，底部空间不足时自动翻到输入行上方，带脚本 / 历史 / 命令类型徽标与运行状态提示',
              ],
            },
            {
              tag: '修复',
              items: [
                '展开终端时不再挤压、顶起上方页面内容：终端坞改为绝对定位悬浮覆盖',
                '输入时补全浮层不再挤占正文空间，也不会遮挡正在输入的光标行',
                '展开与收起终端补齐高度、透明度、位移过渡动画，收起后延迟隐藏避免内容瞬间消失',
                '终端切换为深蓝配色并升级彩色启动横幅',
              ],
            },
          ],
        },
        {
          version: 'v3.8.2',
          date: '2026-12-17',
          summary:
            '完善内嵌终端：启动时展示带配色的 NVM Desktop 品牌横幅且 GitHub 地址可点击打开，项目侧栏展示全部项目，并在刷新或关闭页面/窗口前自动结束所有终端进程。',
          groups: [
            {
              tag: '新增',
              items: [
                '终端启动横幅：打开终端先展示 NVM Desktop 品牌信息，品牌名、版权、GitHub 与链接地址分色显示，替代 PowerShell 自带版权横幅',
                '横幅中的 GitHub 地址可点击跳转：浏览器预览与打包版浏览器首页在新标签页打开，桌面端交给系统默认浏览器',
                '页面刷新或关闭前自动结束全部终端进程：浏览器通过 sendBeacon 调用 kill-all 接口，桌面端新增 pty_kill_all 并在关闭窗口前统一清理，避免后台残留占用端口',
              ],
            },
            {
              tag: '修复',
              items: [
                '终端坞左侧项目列表不再按同路径合并而漏掉带别名的项目，全部项目条目与项目页一致展示',
                '浏览器模式下终端链接点击无响应的问题',
              ],
            },
          ],
        },
        {
          version: 'v3.8.1',
          date: '2026-12-17',
          summary:
            '修复内嵌终端的几处问题：打包版浏览器首页执行命令卡住不返回、切换脚本时旧脚本排队串联执行、快速连点生成重复标签与项目重复显示。',
          groups: [
            {
              tag: '修复',
              items: [
                '打包版内置浏览器首页终端执行命令卡住、收不到输出与结束事件：复用 SSE 预先建立的同一会话，并在命令结束后等待子进程退出、释放 ConPTY，确保输出读完并返回 Exit',
                '运行脚本时切换另一个脚本，先中断当前运行的命令，等它停止后再执行最新选择的脚本，不再把多个脚本依次排队执行',
                '快速连点项目反复打开终端不再生成重复标签，同一项目固定复用同一个终端标签',
                '终端坞左侧项目列表按项目路径去重，重复记录优先保留带别名的条目，不再重复显示同一项目',
              ],
            },
          ],
        },
        {
          version: 'v3.8.0',
          date: '2026-12-17',
          summary:
            '终端搬进应用内：项目页的终端与脚本运行改为底部终端坞内嵌运行，支持多标签、脚本复用、命令提示与复制粘贴；同步清理了大量无用组件、样式与依赖。',
          groups: [
            {
              tag: '新增',
              items: [
                '项目页内嵌终端：xterm.js 搭配 Rust 本地 PTY，终端坞默认隐藏、点击右下角角标展开，支持多标签与折叠，本地终端和各项目各自保留会话',
                '终端支持复制粘贴、窗口自适应、重新启动、退出运行与进程退出提示',
                '内嵌终端支持 ANSI 彩色输出、粗体/下划线与进度条等样式，浏览器预览与打包版内置首页终端同样带颜色',
                '点项目脚本复用同一项目的终端标签，直接向当前终端敲入命令并回车执行；保留在外部终端打开的入口',
                '终端命令提示结合命令历史与 package.json 脚本，支持 Tab 补全、上下键选择与点击填入',
                '浏览器预览与打包版内置浏览器首页同样支持内嵌终端',
              ],
            },
            {
              tag: '优化',
              items: [
                '提示符识别与初始脚本输入适配 Windows ConPTY，退出或重启应用时自动结束全部终端会话',
                '终端与项目共用同一套 Node PATH 与包管理器识别',
              ],
            },
            {
              tag: '变更',
              items: [
                '清理 33 个无引用组件、样式和资源文件，移除 8 个未使用依赖',
              ],
            },
          ],
        },
        {
          version: 'v3.8.0',
          date: '2026-12-17',
          summary:
            'The terminal moves inside the app: opening a terminal or running a script from Projects now runs in the bottom terminal dock with tabs, script reuse, command suggestions and copy/paste; dead components, styles and dependencies are cleaned up along the way.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Embedded terminal on Projects: xterm.js backed by a local Rust PTY, hidden by default and opened from a bottom-right corner badge, with tabs, collapse and a separate session per project plus a local terminal',
                'Copy/paste, auto resize, restart, stop running and process exit notices',
                'Embedded terminal renders ANSI colors, bold/underline and progress bars, including in browser preview and the packaged built-in browser homepage',
                "Running a project script reuses that project's terminal tab, typing the command into the current terminal and pressing Enter; an open-in-external-terminal action stays available",
                'Command suggestions from history and package.json scripts, with Tab completion, arrow keys and click to fill',
                'Embedded terminal also works in browser preview and the packaged built-in browser homepage',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Prompt detection and initial script input handle Windows ConPTY, and every terminal session is closed when quitting or restarting the app',
                'Terminals share the same Node PATH and package manager detection as projects',
              ],
            },
            {
              tag: 'Changed',
              items: [
                'Removed 33 unreferenced components, styles and assets plus 8 unused dependencies',
              ],
            },
          ],
        },
        {
          version: 'v3.7.2',
          date: '2026-12-16',
          summary:
            '消息提示按设计稿重做为底部居中的反色胶囊并补齐进出场动画，各主页面小标签统一为 NODE 分段胶囊并支持窄屏横向滚动，收藏夹搜索历史与桌面端实时同步；页面切换恢复旧版 3D 入场动画。',
          groups: [
            {
              tag: '优化',
              items: [
                '消息提示改为底部居中反色胶囊，无图标、每次一条，进场回弹、退场下沉淡出，系统关闭动效时仍保留淡入淡出',
                '版本 / JDK / 命令大全 / 妙妙小工具 / 设置的二级标签统一为 NODE 同款分段胶囊，去图标、计数常显，窄屏可横向滚动',
                '收藏夹搜索历史接入桌面端与外部浏览器的实时同步通道，任一端修改另一端立即刷新',
              ],
            },
            {
              tag: '修复',
              items: [
                '窄屏下点完导航后侧栏仍保持展开遮挡内容的问题',
                '系统启用「减少动态效果」时消息提示没有进出场动画的问题',
              ],
            },
            {
              tag: '变更',
              items: [
                '页面切换恢复旧版随机 8 向 3D 入场动画，主题切换遮罩动效不变',
              ],
            },
          ],
        },
        {
          version: 'v3.7.1',
          date: '2026-12-16',
          summary:
            '打磨外壳与交互细节：页面切换接入主题同款随机遮罩动效，文件夹抽屉支持拖动关闭，请求监听与剪贴板布局更紧凑，并修复搜索下拉遮挡与 NODE 分段条计数闪烁。',
          groups: [
            {
              tag: '新增',
              items: [
                '页面切换复用主题切换的 15 种随机遮罩转场，从侧栏切换页面不再叠旧入场动画',
                '收藏夹文件夹抽屉把手支持拖动关闭：向右跟随指针、向左果冻拉伸，松手后飞出关闭，轻点不关闭',
              ],
            },
            {
              tag: '优化',
              items: [
                '请求监听布局收紧：地址复制与清空入口移入左侧项目面板底部，去掉顶部空行，空态改为居中卡片',
                '侧栏品牌区与顶部启动栏统一为 46px 高并由贯通横线相连；窗口变窄时侧栏收为图标列，鼠标移入或聚焦时浮出展开',
                '设置页去掉导航位置选项与各二级页旧页头，仅保留紧凑标签栏；剪贴板左栏去掉顶部标题条',
                '启动栏搜索框去掉放大镜与快捷键提示，输入内容居中显示',
              ],
            },
            {
              tag: '修复',
              items: [
                '收藏夹搜索历史关闭后再次点击输入框不自动展开的问题',
                '启动栏搜索下拉被收藏夹页头等页面浮层遮挡的层级问题',
                'NODE 分段标签切页时计数角标与右侧当前环境版本先消失再出现的一闪一闪问题，改用模块级缓存即时显示',
              ],
            },
          ],
        },
        {
          version: 'v3.7.0',
          date: '2026-12-16',
          summary:
            '整套界面按新设计稿重做：常驻启动搜索栏、分组侧栏与玻璃层次卡片，主题合并为 50 套配色预设；同时移除动态背景视频，重做收藏夹与各版本页面。',
          groups: [
            {
              tag: '新增',
              items: [
                '外壳重构：分组侧栏带版本与计数标记，常驻启动搜索栏支持本地常用软件、后端应用搜索与页面直达（↑↓ Enter Esc 操作）',
                '主题切换随机动效：15 种过渡动画洗牌抽取不重复，并带无 View Transition 时的降级回退',
                '50 套配色预设：原「基础颜色 / 强调色 / 完整主题」合并为一个「配色」区，点选即全站换色，旧存储的 16 色名称自动映射到 5 套强调色',
                '版本目录 / 已安装 / 项目 / 分组 / JDK 改用玻璃分段标签与卡片，标签后的计数切页始终显示不消失',
                '字体内置 MiSans VF（中文、拉丁与数字统一的可变字体），代码区保留 JetBrains Mono',
                '面板透明度、卡片透明度与面板模糊度可调，面板与卡片统一渐变底、描边、内高光与投影',
              ],
            },
            {
              tag: '优化',
              items: [
                '收藏夹重做：氛围渐变背景、玻璃搜索栏与面板、幽灵样式搜索引擎按钮；默认搜索引擎改为百度',
                '备忘录、剪贴板、妙妙小工具、命令大全、请求监听、设置去掉旧的全局顶栏和页内大标题，操作按钮并入首行并统一玻璃层次',
                '请求监听删除左栏「日期」模块；命令大全隐藏纵向滚动条并禁止横向滚动；云端拉取「账号」按钮移到「远程仓库」标题行',
                'NODE 页去掉安装新版本按钮、最新 LTS 卡片、筛选工具栏与打开目录按钮；已安装当前版本卡与项目 / 分组拖拽态有独立强调样式',
              ],
            },
            {
              tag: '移除',
              items: [
                '动态背景视频整体移除：前端选视频、在线壁纸列表、封面缓存、本地视频、Rust 命令与 MCP 工具、配置字段与相关文案全部清理，安装包体积减小约 20MB',
              ],
            },
            {
              tag: '修复',
              items: [
                '浏览器预览与桌面端外观保持一致：删除旧 data-nvmd-preview 覆盖规则，透明度变量联动并保留可读下限',
                '构建版本号改由 vite.config.ts 注入，并在测试或未重启的开发服务中安全回退，避免启动崩溃',
                '删除背景视频后壳层缺底色与卡片层次的问题，改用氛围渐变底与玻璃面板区分页面、面板和卡片',
              ],
            },
          ],
        },
        {
          version: 'v3.5.0',
          date: '2026-12-15',
          summary:
            '打包版也有能用的浏览器首页：应用自带本地首页服务，设置页直接复制地址、下载扩展；背景视频起播慢也修好了。',
          groups: [
            {
              tag: '新增',
              items: [
                '打包版内置浏览器首页服务：启动应用后用浏览器打开 http://localhost:1420/ 即可使用同一套页面，数据与写操作经桌面端窗口执行（端口被占用自动顺延）',
                '设置页「浏览器首页」在打包版完整可用：显示真实启动地址并支持一键复制，下载扩展压缩包直接保存到系统下载目录',
                '扩展压缩包随项目与安装包一起分发：官网下载区新增「浏览器首页扩展」直接下载，仓库 public/extensions/ 与安装包内置同一份 new-tab-redirect.zip',
              ],
            },
            {
              tag: '修复',
              items: [
                '浏览器预览背景视频起播慢：本地视频接口支持 HTTP Range（206 分片）并改为流式发送，moov 在文件尾部的 MP4 不再需要整包下载后才能开播',
                '浏览器预览的本地视频与封面不再整文件读入内存，大视频缓冲、循环与拖动更顺畅',
              ],
            },
          ],
        },
        {
          version: 'v3.4.1',
          date: '2026-12-15',
          summary:
            '打包后的桌面应用隐藏了依赖 pnpm dev 的「浏览器首页」设置区块。',
          groups: [
            {
              tag: '修复',
              items: [
                '正式安装包不再显示「浏览器首页」开发指引（该区块依赖 pnpm dev，打包后无法复制地址），仅在开发预览或浏览器访问时出现',
              ],
            },
          ],
        },
        {
          version: 'v3.4.0',
          date: '2026-12-15',
          summary:
            '浏览器预览成了真正能用的工作台：数据接真、写操作落到本机，首页换成导航页，主题与透明度跟桌面端同步。',
          groups: [
            {
              tag: '新增',
              items: [
                '浏览器预览接入真实数据：开发模式下打开 http://localhost:1420/ 就能看到 ~/.nvmd 里的版本、项目、收藏、备忘录与剪贴板',
                '写操作与桌面端一致：安装 / 切换版本、启动项目、保存设置等命令经由桌面端窗口执行，结果与软件里相同',
                '外观配置双向同步：主题、透明度、壁纸、雪花等设置在浏览器与桌面端之间即时互相同步，刷新不再闪回默认主题',
                '浏览器首页设置指引：设置页可一键复制当前启动地址，New Tab Redirect 扩展打包成 zip 可直接下载加载',
                '首页与托盘常驻「系统软件」搜索与「常用记录」条',
                '请求监听页新增日历日期选择器：点选日期切换，有记录的日期带圆点，与剪贴板页同一套交互',
                '全新默认 logo，替换沿用自 Vite 的图标',
              ],
            },
            {
              tag: '优化',
              items: [
                '浏览器预览首页改为导航页布局：搜索栏居中，卡片与视频壁纸通透，桌面端与浏览器共用同一套透明度变量',
                '左侧导航按内容高度垂直居中，预览下固定在左侧，窄窗口不遮挡内容；悬停展开时仍保持居中',
                '常用条、系统软件搜索与书签搜索统一 720px 宽度并居中对齐，搜索结果下拉同宽跟随',
                '收藏卡片与底部固定导航留出间距；主题配置等页面收进与弹窗一致的实底卡片，不再透出壁纸',
                '壁纸压暗与卡片可读性做了折中，保留视频背景通透感的同时文字依然清晰',
                '外部浏览器打开时跳过面板进场动画，直接进入首页；仅桌面端保留动画',
              ],
            },
            {
              tag: '修复',
              items: [
                '版本列表过滤后端无法安装的预发布 Node 版本，安装时不再报 Invalid version or architecture',
                '浏览器预览各页只读命令补齐，不再报 git_status 等错误',
                '搜索结果下拉与居中的搜索框同宽，不再错位',
              ],
            },
            {
              tag: '移除',
              items: ['移除内置挂机游戏《孤刃·裂隙行者》的代码、资源与入口'],
            },
          ],
        },
        {
          version: 'v3.2.0',
          date: '2026-12-14',
          summary:
            '新增请求监听：把站点地址指过来，请求照常走，每条参数与返回都记下来拆开看。',
          groups: [
            {
              tag: '新增',
              items: [
                '请求监听：本机入口 http://127.0.0.1:4789/g/，请求原样转发，同时记下方法、状态、耗时、query、请求体与响应体',
                '只转发保存过的地址，其余一律 409 —— 不是开放代理',
                '按项目分组：一个项目可挂多个地址，最长前缀归属，列表里只显示前缀之后的部分',
                '接口按「方法 + 路径」归类，GET / POST / PUT / DELETE 四个标签带数量，记录按天归档',
                '请求参数、请求头、返回参数、响应头各成一块，JSON 与表单体递归展开，可逐层折叠',
                '参数一键复制成 JSON；头单独复制。重新发起按原方法、地址、请求体与自定义头再发一次',
                '项目可直接从 Node 项目列表拉过来，拉完接着绑地址',
              ],
            },
            {
              tag: '优化',
              items: [
                '监听页地址配置并进左栏，工具栏收成一行，列表不再被顶部配置区挤下去',
                '请求 / 返回参数合成一棵完整 JSON 树，与复制出去的 JSON 结构一致',
              ],
            },
            {
              tag: '修复',
              items: [
                '命令大全页的侧栏高亮错误地落在 NODE 上',
                '从托盘或二次启动唤起时，头部残留快捷键面板的搜索栏',
              ],
            },
          ],
        },
        {
          version: 'v3.1.1',
          date: '2026-12-14',
          summary:
            '新增命令大全：七个工具、174 条命令，按 Windows / macOS 分开标注。',
          groups: [
            {
              tag: '新增',
              items: [
                '命令大全：Node、npm、pnpm、npx / dlx、nvm、nvmd、Git 共 174 条，点整行即复制',
                '搜索跨工具命中，标签上直接显示命中条数；搜 windows 或 macos 可筛出对应平台',
                'nvm 拆成 nvm-windows 与 nvm-sh 两套命令，常用差异对着看',
                'nvmd 补全版本管理、--project 项目级切换与两平台的 PATH 定位',
              ],
            },
            {
              tag: '优化',
              items: [
                '页面头统一 30px、头内按钮 24px，切页与切标签不再上下跳',
                '设置页标签改为横向滚动，不再折行挤掉内容',
              ],
            },
            {
              tag: '修复',
              items: [
                '收藏夹搜索框恢复 44px 原始高度',
                '英文与波兰语的命令大全描述补回工具列表',
              ],
            },
          ],
        },
        {
          version: 'v3.1.0',
          date: '2026-12-11',
          summary: '让「放着不管」真的成立：战术人格、自动整理、离线时间线。',
          groups: [
            {
              tag: '新增',
              items: [
                '战术人格三选一：孤狼只进不退（伤害 +12% · 收益 +10%）、猎手卡两次退一层、拾荒金币 +35% 但经验 −10%，决定打不过时怎么处理',
                '离线时间线：归来弹窗把整夜拆成 2–6 段，逐段写着清了多少、进账多少，加起来正好是结算总额',
                '夜间奇遇信：拾荒者的木箱、裂隙风暴、一封没有称呼的信，结果先定再算钱',
                '长途加成：离开越久倍率越高，2 小时内 ×1、10 小时以上 ×2，一天开一次比每小时点一次更划算',
                '自动整理三档：按品质自动上锁、低于同部位最高评分一定比例直接熔、每个部位保留几件',
                '战报时间线：击退、掉落、里程碑、突破、人格切换按类型分色，倒序可翻',
              ],
            },
            {
              tag: '优化',
              items: [
                '自动再战不再「打三架就停」：连输 3 次按战力反推能站的层自动降级，永远不停手',
                '人格倍率接进统一结算，离线收益也能吃到人格加成，不再只有在开着窗口时生效',
                '离线与在线的金币、经验改用同一套倍率（词条 / 天赋 / 图鉴 / 人格）',
              ],
            },
            {
              tag: '修复',
              items: [
                '离线收益漏乘人格与图鉴倍率，导致纯挂机反而比在线亏一截',
                '战报不分类型、翻不出「哪一层被劝退过」，现按类型上色并保留关键节点',
              ],
            },
          ],
        },
        {
          version: 'v3.0.1',
          date: '2026-12-11',
          summary: '修掉一处等级死锁，顺手补上背包一键熔炼与装备加锁。',
          groups: [
            {
              tag: '新增',
              items: [
                '背包一键熔炼：每个部位留评分最高的一件，已加锁的一件不动，其余一次熔成金币与强化石',
                '装备加锁：背包与装备面板都能单独上锁，锁上后不会被自动换装顶掉、不会被满包替换、也不会被分解',
              ],
            },
            {
              tag: '修复',
              items: [
                '等级上限与下潜上限互相锁死：Lv95 最多到 101 层，而 101 层给出的等级上限正好是 95，两边一起卡住',
                '等级墙改为按「可下潜深度」计算并留出余量，卡层时也能继续升级，最终仍受境界上限约束',
                '角色面板与境界卡片显示真正生效的等级上限，被深度或境界卡住时直接写明原因',
                '最后一个境界的突破按钮不再显示误导性的「还需 N 级」，改为「已达最高境界」',
              ],
            },
          ],
        },
        {
          version: 'v3.0.0',
          date: '2026-12-11',
          summary: '版本号跳到 3.0：加了一整个能自己跑下去的挂机游戏。',
          groups: [
            {
              tag: '新增',
              items: [
                '新一级菜单《孤刃·裂隙行者》：双职业开局，Lv25 解锁第二人，等级共享、星级各自独立',
                '自动推层，8 套像素场景随机切换，人物用素材库里的真实精灵帧，技能按 CD 自动释放',
                '装备 6 部位 × 5 品质，紫装金装掉落带闪光；强化加在槽位上，换装、分解都不掉级',
                '300 格背包可开自动替换与熔炼；天赋 6 线 36 节点、星级 100 层、4 座副本、孤营 8 建筑',
                '挂机八件套：宝箱、本层词缀、远征、扫荡、里程碑、日常、成就，以及 60 格图鉴',
                '主题新增飘雪：四种样式、三种配色，可给面板边框积雪；动态背景列表缓存一周并预存封面缩略图',
              ],
            },
            {
              tag: '优化',
              items: [
                '数值重定标为单条骨架曲线，深度上限 = 6 + 等级：60 级约 3,800 战力，约 90 分钟到下潜上限',
                '面板改读每帧快照，点天赋、升星、孤营当场生效，不用切页刷新',
                '背包展开显示全部词缀与主属性，强化用金色标签与括号增量标注',
              ],
            },
            {
              tag: '修复',
              items: [
                '旧存档升级不再丢进度：逐字段校验补默认值，旧装备按原公式反解层数后重算',
                '离线结算缺时间戳时不再算出 NaN 金币，把整个存档带崩',
              ],
            },
          ],
        },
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
      extension: {
        title: '浏览器首页扩展',
        body: '把 NVM Desktop 设为 Chrome 新标签页：解压后在 chrome://extensions 打开开发者模式，加载已解压的扩展程序即可。',
        file: 'new-tab-redirect.zip · 随安装包内置',
        cta: '直接下载',
      },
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
      note: '本项目是 1111mp/nvm-desktop（tauri 分支）的二次开发版本：界面与交互整体重做，并在 Node.js 之外扩展了 Git、JDK 和小说。原版的安装方式、CLI 与常规用法请参考原仓库文档。',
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
      title: ['Install Node,', 'manage projects,', 'handle the daily bits'],
      lead: 'NVM Desktop puts Node.js versions, project runtimes, bookmarks, memos and clipboard history in one window. Install, switch, open a terminal, all from a single panel.',
      primary: `Download ${VERSION}`,
      secondary: 'Browse the source',
      note: 'Free and open source · MIT · ~50 MB Windows installer',
      stats: [
        ['3', 'platforms'],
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
          body: 'Glass panels, a video background (list cached for a week, covers stored locally), snow effects, adjustable opacity and blur, light / dark modes, themes and languages.',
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
          version: 'v4.1.7',
          date: '2026-12-29',
          summary:
            '首页起始页全面改版，桌面端与网页预览统一；换装全新品牌图标，左侧菜单默认完全收起，打开页面改为流光开场与弹簧入场动效。',
          groups: [
            {
              tag: '新增',
              items: [
                '首页（原收藏夹）起始页：时钟与天气并排卡片置顶，下方依次是系统概览状态条、搜索框、翻译面板与本地 AI 面板，书签保留在底部收藏夹浮层',
                '搜索框内置翻译与本地 AI 模式，两块面板默认同时展开，右上角按钮可独立切换',
                '全新品牌图标：暖橙渐变圆角方块、奶白圆角 N 与节点圆点，同步更新应用、托盘、窗口、任务栏图标与官网图标',
                '左侧菜单屏蔽：侧栏不占列宽默认完全隐藏，只在左上角保留悬浮 N 图标，悬停或聚焦时浮出完整菜单',
                '打开页面流光开场：先只显示背景与流光，流光由巨大视角收缩 1.5 秒，随后各组件弹簧回弹错峰进场并伴随光晕爆发',
              ],
            },
            {
              tag: '优化',
              items: [
                '收藏夹菜单更名为「首页」',
                '时钟与天气卡片压缩高度；首页隐藏滚动条但保留滚轮滚动',
                '底部栏与顶部启动栏、搜索框与系统概览状态条统一宽高与边线规格',
              ],
            },
            {
              tag: '修复',
              items: [
                '修复系统关闭窗口动画效果时首页开场动画被跳过的问题',
                '修复侧栏收起后左侧残留竖线、AI 与翻译同时展开时顶部卡片被裁切的问题',
                '移除搜索框下方多余的引擎按钮与本地 AI 状态提示行',
              ],
            },
          ],
        },
        {
          version: 'v4.1.6',
          date: '2026-12-28',
          summary:
            'The system overview gains process management, multi-point latency, deeper sensor data and more charts, while weather adds precipitation and tomorrow forecasts; sensor permission feedback is fixed.',
          groups: [
            {
              tag: 'New',
              items: [
                'The CPU card can expand all processes with search and sorting by CPU / memory / name; right-click any process to copy its PID, copy its path, open its folder or end it',
                'Network latency now probes the gateway, a domestic DNS and an overseas host, showing latency, jitter and loss with a domestic latency chart',
                'The sensor helper adds GPU temperature, battery charge / discharge power, disk wear and S.M.A.R.T. status, shown on the thermal, battery and disk cards with an alert on S.M.A.R.T. failure',
                'Memory and VRAM get 60-second charts, and CPU, memory, GPU and temperature cards show 60-second peak and average values',
                'The 5-day forecast adds precipitation probability; the calendar footer adds tomorrow range, today precipitation and severe weather hints; the dock summary adds a precipitation pill and severe-weather warning colors',
                'The tray tooltip refreshes CPU, memory and temperature every 5 seconds',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Sensor access launches the helper directly without a UAC prompt when the app already runs as administrator, and only requests elevation otherwise',
                'Clear status notices while requesting and reading, with a "Sensors connected" indicator once data arrives',
                'The first sensor sample no longer blocks the UI; polling continues in the background with a retry hint on timeout',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed the sensor script being written without a BOM so PowerShell misread its comments and failed to parse, making the access request appear to do nothing',
                'Fixed the access request still using RunAs when already elevated, and blocking on the first sample so an error appeared before the data arrived',
              ],
            },
          ],
        },
        {
          version: 'v4.1.5',
          date: '2026-12-28',
          summary:
            'The system overview gains live advanced monitoring, weather and air quality move into the calendar and bottom dock, and the local AI now mounts on demand.',
          groups: [
            {
              tag: 'New',
              items: [
                'The overview process list shows one row per process with PID and name, and hovering a row lets you end the process; the network card adds TCP established / listening counts and a latency probe every 10 seconds',
                'Click "Request access" to read sensors as administrator and show CPU temperature with a 60-second chart, fan speed and battery health (design capacity, full charge capacity, cycle count); devices without sensor data hide them',
                'The overview supports 1 / 2 / 5 second refresh intervals and pause, and highlights cards when CPU reaches 85%, memory 90% or temperature 85°C',
                'Weather adds air quality: AQI in six color levels with PM2.5 / PM10 / O3 / NO2 / SO2 / CO; weather and air quality move into the right column of the calendar popover, whose bottom shows province, the temperature range and air quality',
                'The bottom dock of the Bookmarks page adds a weather summary: weather icon, today temperature range, province and AQI',
                'The local AI can be mounted / stopped: stopped by default with no memory use, it starts the local model server only after "Mount AI", and stopping or leaving the Bookmarks page releases the memory',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Overview drops drag reordering, hiding and the Modules panel, showing all cards in a fixed order; the first six cards use a two-column equal-height layout, the temperature card gets a chart, and font sizes shrink when the panel is narrow',
                'Calendar and dock share one weather state so changing the city updates both, and the dock weather takes no space while loading or on failure',
              ],
            },
          ],
        },
        {
          version: 'v4.1.4',
          date: '2026-12-28',
          summary:
            'The Bookmarks page adds a system overview panel beside the local AI, and conversation history now floats out on hover.',
          groups: [
            {
              tag: 'New',
              items: [
                'A system overview panel now sits beside the local AI on the Bookmarks page, each taking half the width: CPU usage with a 60-second chart, per-core bars and frequency, RAM and virtual memory, GPU utilization and VRAM, network upload / download rates, disk usage and read / write rates, battery (laptops only), process / thread counts and uptime',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'The Bookmarks AI panel drops the header row with title and model badge; Skills and Clear conversation move after the Attach button in the composer footer',
                'The conversation history sidebar collapses to a narrow rail and scales out on hover or keyboard focus instead of taking chat width',
                'Weather loading now distinguishes loading from the actual failure reason',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed the weather request failing to compile because the reqwest query feature was not enabled, the sysinfo GPU handle failing to compile across threads, and a mismatched per-core CPU usage method name',
                'Fixed the battery module still appearing on devices without a battery (desktops)',
              ],
            },
          ],
        },
        {
          version: 'v4.1.3',
          date: '2026-12-25',
          summary:
            '"Generate comment" now detects the language, clipboard history gains type labels and JSON formatting copy, and selected text can be saved as a memo in one click.',
          groups: [
            {
              tag: 'New',
              items: [
                '"Generate comment" detects the code language: JavaScript / TypeScript produce JSDoc, Java produces Javadoc (@return), Python produces a triple-quoted docstring, SQL uses --, Shell uses #, CSS uses /* */ and HTML uses <!-- -->, all following the same purpose / parameters / return / logic / author / email labels',
                'Clipboard history entries now show a type label (JSON / URL / code / text); JSON entries get a "Copy formatted" button that writes 2-space indented JSON to the clipboard without adding to history',
                'The selection popup adds "Save as memo": save selected text as a memo in one click (named "Selection date time"), and the memos page refreshes automatically',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Without comment user info configured, output no longer copies the example name, email and company and writes "Not set" instead; fixed paired bold markers like **kwargs being swallowed and leftover chatter / single-line markers in Python / CSS comments',
                'Fixed Java methods and template strings containing ${} being misdetected as other languages, and clipboard type labels missing translation keys',
                'Fixed clipboard writes that skip history possibly swallowing the next copy, the memos page needing a manual refresh, the comment info inputs exceeding 200 characters, and a timer not being cleaned up when the popup closes',
              ],
            },
          ],
        },
        {
          version: 'v4.1.2',
          date: '2026-12-25',
          summary:
            '"Generate comment" now always covers all five parts: purpose, parameters, return value, logic and user info.',
          groups: [
            {
              tag: 'Improved',
              items: [
                'Rewrote the "Generate comment" prompt to always output, in order: @description (purpose), @param (parameters), @returns (return value), @logic (implementation logic), and @author / @email (user info); with no parameters it must write @param {void} 无 无参数, and with no return value it must write @returns {void} 无返回值',
                'When the answer completes, missing purpose / parameter / return / logic tags are filled with placeholders and user info is rebuilt from the settings page at the end; common aliases like @arg / @return / @desc are normalized',
                'The prompt example and settings placeholders now use the fake name "Zhang San / zhangsan@example.com" instead of a real name',
              ],
            },
          ],
        },
        {
          version: 'v4.1.1',
          date: '2026-12-25',
          summary:
            'The selection popup adds "Generate comment", and the settings page now configures comment header info that syncs live between browser and desktop.',
          groups: [
            {
              tag: 'New',
              items: [
                'The selection popup adds "Generate comment" next to "Leave it to me": select a method or code snippet and the local AI writes a full JSDoc comment (starting with /** and ending with */, @description for the purpose, standard @param / @returns tags) streamed live, with follow-up questions to refine it',
                'Rewrote the default "Generate comment" prompt and output fallback: no more Markdown **Purpose** headings, missing wrappers / code fences / chatter are normalized into a complete JSDoc block, and the output length limit is raised so comments are not cut off mid-way',
                'The comment panel offers a "Copy comment" button that writes the result to the clipboard so you can paste it straight into your method; closing the panel clears the conversation',
                'The settings page adds a "Code comments" section for username, email and other basic info (company / team / version) that is written into the comment header automatically',
                'Comment info syncs live both ways between the browser preview and the desktop app, and persists with your preferences',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed "Leave it to me" keeping the previous conversation after being closed — reopening now starts a fresh session',
                'Fixed the selection popup not appearing for very long selections (over 1000 characters): the limit is raised to 12000 characters and anything longer is truncated to its leading part so the popup still shows instead of being dropped',
                'Fixed the selection popup ("Leave it to me" / "Generate comment" panels) being clipped at different resolutions / display scales: the window is now sized from layout dimensions instead of a rect shrunk by the entrance scale animation, and its size cap follows the screen work area instead of a hard-coded 640 physical pixels',
              ],
            },
          ],
        },
        {
          version: 'v4.1.0',
          date: '2026-12-24',
          summary:
            '"Leave it to me" answers now render as Markdown and auto-scroll to the bottom, the translation card has a smoother entrance, and the bookmark dock is lighter.',
          groups: [
            {
              tag: 'Improved',
              items: [
                'The selection translation card has a smoother entrance animation: blur and scale, then settle with a spring (respects reduced-motion settings)',
                '"Leave it to me" AI answers and multi-turn history now render as Markdown: headings, lists, bold text and code blocks with language labels and copy buttons, live-highlighted while streaming',
                'The "leave it to me" conversation area now auto-scrolls to the bottom on follow-ups, streaming output and errors instead of staying at the top',
                'Removed the hint bar at the bottom of the "leave it to me" panel for a cleaner look',
                'The bookmarks bottom dock is flattened into a slim single-row glass bar: date and favorites entries are single-row 30px, bookmark entries are flat 28px pills without outlines, shadows or hover lift — overall height drops from about 70px to about 40px',
              ],
            },
          ],
        },
        {
          version: 'v4.0.9',
          date: '2026-12-24',
          summary:
            'Adds a "leave it to me" local AI Q&A to the selection popup with pinning and dragging, and fixes selection translation interfering with WeChat screenshots and clipboard.',
          groups: [
            {
              tag: 'Added',
              items: [
                'The selection popup now offers "leave it to me" beyond translation: the card appears even without a dictionary result, and clicking it opens a local AI Q&A panel that streams an answer (questions are answered, other text is explained)',
                'After the answer finishes, keep asking follow-up questions from the input at the bottom (Enter to send) with full context; clicking the input temporarily activates the popup for keyboard input',
                'Clicking it pins the popup in place and lets you drag it by the title bar; clicking elsewhere or typing keeps it open, while Esc or × closes it and clears the conversation memory',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Selection translation now skips chat clients such as WeChat and QQ, so their screenshots and copy are no longer affected',
                'Clipboard contents are restored only when the clipboard sequence still matches this selection, so newly copied content is not overwritten',
                'Multi-line / long selections (up to 1,000 chars) now show the card and support "leave it to me"; beyond 120 chars translation is skipped and the text goes straight to AI, and Shift+click extensions also trigger it',
                'Selecting text in the browser preview no longer opens both the in-page card and the system popup; the preview uses only the system-level popup',
                'Once the "leave it to me" AI panel is open, selecting other text no longer replaces it — it closes only via Esc or ×',
              ],
            },
          ],
        },
        {
          version: 'v4.0.8',
          date: '2026-12-24',
          summary:
            'Fixes local AI skills (including enable state) and conversations not syncing between the browser preview and the desktop app.',
          groups: [
            {
              tag: 'Fixed',
              items: [
                'Local AI skills (with enable state) and conversations now sync bidirectionally between the browser preview and the desktop app',
                'Writes made in the browser before the desktop is ready (importing skills, toggling, chatting) are queued and flushed instead of dropped',
                'Opening the AI panel for the first time on the desktop no longer overwrites the other side with an empty conversation',
                'Skills and conversations already stored in the browser are backfilled to the desktop on connect; skill lists merge by id so neither side wipes the other',
              ],
            },
          ],
        },
        {
          version: 'v4.0.7',
          date: '2026-12-24',
          summary:
            'Moves memos to Ant Design X source editing with live highlighted preview, adds code-file import and always-visible extensions.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Import code files into memos (.tsx / .ts / .jsx / .js / .css / .html / .vue / .json / .yaml / .yml plus Markdown); they open in code mode with syntax highlighting, a language label and one-click copy',
                'Every memo shows its full file name and extension; the suffix stays visible even for long names, and rename / export preserve it',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Memos now use Ant Design X (XMarkdown + CodeHighlighter) for viewing and editing, dropping Vditor; edit mode shows source on the left and live preview on the right, sharing the local AI highlighting',
                'Code mode hides the Markdown formatting toolbar to avoid inserting Markdown syntax into source',
              ],
            },
          ],
        },
        {
          version: 'v4.0.6',
          date: '2026-12-24',
          summary:
            'Enhances the Bookmarks local AI: file recognition with expandable file cards, an editable message queue, and fixes for copy and attachment reading.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Attach text / code files to the local AI (via the attach button or drag-and-drop) for Qwen3.5-4B to analyze; user messages show an expandable file card instead of dumping raw text',
                'Input queue: keep sending while a reply is generating, with a visible queue above the input that supports reordering, editing, removing and clearing, auto-dispatching the next item',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Removed the deep-thinking toggle for faster direct answers',
                'Fixed reply and code-block copy buttons with a clipboard fallback',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed the attachment extension regex rejecting all text files, and the input box right-edge overflow',
              ],
            },
          ],
        },
        {
          version: 'v4.0.5',
          date: '2026-12-23',
          summary:
            'Adds Qwen3.5-4B as a local large language model (imported externally so the installer stays small), with a local AI chat panel on the Bookmarks page and a Bookmarks popover in the bottom dock.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Local AI chat panel on the Bookmarks page: Qwen3.5-4B streaming answers, stop, clear, copy and example prompts',
                'Built on Ant Design X: multi-conversation management, Think reasoning, CodeHighlighter code blocks, X Markdown and a deep-thinking toggle',
                'Bundled llama.cpp runtime; Settings → Translation gains a Local LLM card to import / replace / remove a .zip or .gguf model',
                'A Bookmarks button beside the dock calendar opens the same popover-style bookmark manager (filter, import, edit, pin & drag, folders, bulk delete)',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Faster local inference: trimmed prompt and history, CPU-core-aware threads, engine prewarm on panel open',
                'The local inference process exits on window close, app quit or model change instead of staying resident',
              ],
            },
          ],
        },
        {
          version: 'v4.0.4',
          date: '2026-12-23',
          summary:
            'Fixes the browser home page (web mode) being unable to use the Bergamot neural translation engine, so web pages can run the local quantized model too.',
          groups: [
            {
              tag: 'Fixed',
              items: [
                'The browser home page (web mode) is no longer excluded by the runtime check and now calls the Bergamot quantized model for full-sentence translation',
                'Web pages can now load local model files: the file bridge allows .bin / .spm files under bergamot-models while still rejecting other binaries',
                'After the desktop app imports or removes a model, open web pages automatically reset the engine and refresh its status',
              ],
            },
          ],
        },
        {
          version: 'v4.0.3',
          date: '2026-12-23',
          summary:
            'Adds the Bergamot local neural translation engine: tiny tier for Chinese to English, base-memory tier for English to Chinese, with more natural full-sentence translation; models are imported as an external zip so the installer stays small.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Integrated Mozilla Bergamot (the WASM engine behind Firefox Translations): full-sentence neural translation in the bookmark translator card, in-app selection popup and Windows selection popup',
                'New Translation engine card in Settings → Translation: import the model zip to unpack and activate it, view size / directions / version / path, or remove it',
                'Mixed Chinese/English sentences send only Chinese runs to the engine; English, numbers, symbols and whitespace stay untouched, and replace still only replaces the Chinese parts',
              ],
            },
            {
              tag: 'Notes',
              items: [
                'Chinese to English uses the tiny tier; English to Chinese uses base-memory because Mozilla does not ship a tiny tier for that direction; the model zip is distributed separately while the engine WASM is bundled',
                'Without an imported model, or if the engine fails, translation falls back to the original word-by-word gloss',
              ],
            },
          ],
        },
        {
          version: 'v4.0.2',
          date: '2026-12-23',
          summary:
            'Adds offline Chinese-English translation: a system-wide selection popup, a bookmark translator card, importable full bilingual dictionary packs, and selection replace; mixed text translates Chinese only.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Windows selection popup: selecting or double-clicking text in any app shows offline translation with one-click copy and replace',
                'Translation card under the bookmarks search box: detects Chinese/English direction automatically, translates words, phrases and sentences with a per-word breakdown',
                'New Translation tab in Settings: import an external full dictionary pack (.json.gz), decompress and activate it automatically, view stats and remove it',
                'Full dictionary pack v3 combines ECDICT, CC-CEDICT and a modern tech / medical glossary, with about 815k English entries and 735k Chinese entries',
                'Mixed Chinese/English text (including numbers and special symbols) translates Chinese only and leaves everything else untouched; replace updates only the Chinese parts',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed intermittent missing selection popup: image clipboard support, repeated selection of the same word, slow apps, Shift selections, long selections and UIA retry',
                'Fixed replace focus and clipboard restore; the original clipboard content is restored after replacing',
              ],
            },
            {
              tag: 'Changed',
              items: [
                'Copy and replace buttons on the selection card are now icons and stay aligned; the full dictionary loads lazily on first input',
              ],
            },
          ],
        },
        {
          version: 'v4.0.1',
          date: '2026-12-21',
          summary:
            'Fixes lag and blank screens when opening multiple IDE projects, adds a calendar to the bookmarks page and drag-and-drop editing for external files, and limits the app to two development windows at once.',
          groups: [
            {
              tag: 'Added',
              items: [
                "Calendar entry on the left of pinned items on the bookmarks page: a popover calendar with lunar dates, solar terms, festivals, statutory holidays and workday swaps, dos and don'ts, sexagenary cycle and zodiac, plus a countdown to the next major festival, all computed locally",
                'Drag external files straight into the IDE: language is detected automatically, the file opens in the editor and saves back to the source file directly; images can be previewed',
                'Custom plugins support symbol prefixes such as @; the plugin example guide is now a dialog with field descriptions',
                'At most two standalone development windows can be open at once, with a prompt to close one first',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed duplicate completion items: completion providers register global slots and dispose old instances after hot reload',
                'Fixed missing attribute completions after a closed quote',
                'Fixed status bar text wrapping in narrow windows: secondary info hides progressively to keep a single line',
                'Reduced lag and blank screens with multiple projects: blocking commands run on a dedicated blocking thread pool, project-wide review and Git status no longer block the main thread, and browser preview bridge requests now time out gracefully',
              ],
            },
            {
              tag: 'Changed',
              items: [
                'Removed the bottom tasks panel and hid the terminal run-scripts sidebar while a project is open',
              ],
            },
          ],
        },
        {
          version: 'v4.0.0',
          date: '2026-12-19',
          summary:
            'Web IDE 4.0: quick fixes, rename symbol and references, merge conflicts, commit graph, split panes, Markdown enhancements, multiple terminals and project tasks; stronger Vue / TypeScript support and project-wide code review; plus custom plugins (in development), a todo panel and a built-in manual.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Custom plugins (in development): upload JSON / .nvmd-plugin / VS Code .code-snippets snippet plugins with Schema v2 manifests, per-snippet language scope, template download, export, prefix conflict warnings, enable/disable and removal',
                'Built-in plugin example and guide with an expandable manifest sample and a prominent "In development" notice; snippet completion is the only capability open for now',
                'Vue <script setup> now supports composables, browser globals (window, document, Number...) and unplugin-auto-import globals; fixed empty completions in JS-only projects',
                'CSS completion for Vue <style> properties, values and !important',
                'Quick fixes: remove unused imports and add missing imports',
                'Rename symbol, find all references and merge conflict resolver',
                'Git commit graph and hunk-level stage / unstage / discard',
                'Split panes by drag, Markdown table of contents and code copy, image pan and zoom',
                'Multiple terminals and ports panel, project script tasks, todo panel and feature manual',
                'Project-wide code review (JS / JSX / TSX / TS / Vue / HTML) wired into the Problems panel',
                'Search case-sensitive and whole-word options',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed empty global completions and diagnostics in JS-only Vue <script setup>',
                'Fixed duplicate snippet entries caused by dual snippet sources and HMR re-registration',
                'Fixed false undefined errors in Vue 3 / TS projects using unplugin-auto-import',
                'Fixed color picker popup offset, blame flicker and end-of-line decorations capturing the caret',
                'Problems panel groups collapse by default and show error / warning counts',
              ],
            },
          ],
        },
        {
          version: 'v3.8.8',
          date: '2026-12-18',
          summary:
            'Improved diagnostics and daily workflow in the Web IDE: Problems panel, Vue SFC structure checks, image / SVG preview, line bookmarks, terminal search / clear / copy selection and one-click local preview URLs; fixed module resolution, inline blame, relative Markdown images and language service resource usage.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Problems panel: collects errors and warnings from opened files (TS / Vue / ESLint) with rail badge, status bar counts, per-file grouping and click-to-jump',
                'Vue SFC structure diagnostics: validates top-level blocks, unclosed template / script / style, stray closing tags and template tag balance',
                'Image / SVG preview tabs for png / jpg / gif / webp / bmp / ico / svg / avif with zoom, fit, 1:1 and transparency checkerboard',
                'Line bookmarks: click the gutter or press Alt+B, bookmark icons, bookmarks sidebar and previous / next navigation, persisted across reloads',
                'Terminal tab search, clear and copy selection: Ctrl/Cmd+F highlights matches with counters and next / previous navigation',
                'Port detection: when the terminal prints a localhost URL, the status bar shows a preview button that opens it in the system browser',
                'Import completion plugin: completes package.json dependencies and package exports',
                'Clickable relative import paths with automatic extension and /index resolution',
                'Each standalone dev window shows its own safe uptime',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed Cannot find module @/utils/bridge, axios and antd / vant subpath resolution by loading baseUrl and paths from tsconfig / jsconfig and injecting dependency types into the real node_modules path on demand',
                'Fixed project-open lag and console windows eating CPU: hidden console windows for spawned language service processes, process-tree cleanup, per-window language service shutdown and a 1GB tsserver heap cap',
                'Fixed GitLens inline blame and Error Lens inline diagnostics not rendering',
                'Fixed local relative images (including HTML img) in Markdown preview',
                'Fixed Vue ESLint unused variable false positives by counting components used in templates (including kebab-case) and nested template blocks',
                'The in-project terminal is now docked to the bottom instead of floating like the home terminal',
                'TextMate grammars now load on demand per opened language',
              ],
            },
          ],
        },
        {
          version: 'v3.8.7',
          date: '2026-12-18',
          summary:
            'Fixed type checking and project running in the packaged Web IDE: bundled the language service resources, separated TSX/JSX language modes and supported real project scripts; added a WebStorm-style run control at the top right and enforced dark mode.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Run control at the top right of the Web IDE: reads package.json scripts into a dropdown, starts / restarts / stops the project with status and output fed to the project terminal, remembers the last chosen script and uses the npm brand icon',
                'Web IDE now enforces dark mode; removed the editor color scheme switch in settings',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed Cannot find module react (2307) and Cannot find namespace JSX (2503) in the packaged Web IDE by bundling typescript-language-server and ts-lsp with their dependencies',
                'Fixed .tsx / .jsx parsed as plain TS / JS causing Cannot find name display (2304) and Unreachable code detected (7027): switched to typescriptreact / javascriptreact language ids and updated highlighting, formatting, ESLint, outline and LSP selector',
                'Fixed pnpm run dev re-downloading packages after installing dependencies externally with pnpm: disabled pnpm verify-before-run in the terminal and detect pnpm / yarn / bun / npm from packageManager and lockfiles',
                'Fixed missing project files and contents when opening the Web IDE through browser preview in the packaged build by routing web_ide_* commands through the desktop preview bridge',
                'Fixed the standalone IDE window inheriting the home panel entrance animation',
              ],
            },
          ],
        },
        {
          version: 'v3.8.6',
          date: '2026-12-18',
          summary:
            'Polished the Web IDE editing experience and window shape: built-in inline error hints, colorful comments, indent rainbow, path completion, auto close/rename tag and inline Git blame plugins; new standalone borderless IDE window with custom window controls and a draggable collapsed terminal pill; fixed the packaged app terminal connection failure and English-only find/replace UI.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Built-in IDE plugins: Error Lens inline error hints, Better Comments, Indent Rainbow, Path Intellisense, Auto Close/Rename Tag, GitLens inline blame',
                'Expanded React code snippets',
                'Split Develop into Browser Dev and Window Dev buttons on the project card, with the version selector on its own row and actions right-aligned',
                'Window Dev opens a standalone borderless IDE window: no system title bar, draggable top tab bar, custom minimize / maximize (restore) / close buttons at the top right; clicking Window Dev in a browser page also opens the same window through the desktop app',
                'The collapsed terminal pill in the bottom-right corner can be dragged to a new position and remembers it',
                'The browser homepage extension download in Settings now saves the New-Tab-Redirect .crx file directly',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Fixed terminal backend unavailable in the packaged build via a shared terminal event stream broadcast and session-free subscription',
                'Fixed the Web IDE find/replace UI still showing English by adding Chinese messages',
                'Localized the Web IDE context menu and status bar position label',
                'Fixed cursor and click offset when the web font loads after the editor first renders',
              ],
            },
          ],
        },
        {
          version: 'v3.8.5',
          date: '2026-12-18',
          summary:
            'Added the Web IDE workspace: Monaco multi-tab editing, file tree, Git commits, search and preview, with TextMate highlighting, VS Code themes, Maple Mono font and LSP language services, plus command palette, plugin panel and editor settings.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Web IDE workspace: Monaco multi-tab editor, file tree, split view, tab context menu and drag sorting, draggable dividers (minimum 50, double-click to reset)',
                'Commit panel with diffs, file and content search, live Markdown preview with context menu, command palette, outline and autosave',
                'TextMate syntax highlighting, VS Code themes, Maple Mono font and LSP language services',
                'Plugin panel and plugin toggles, component library and React completion plugin, editor settings panel, code minimap enabled by default',
                'Terminal dock and IDE share a deep navy with teal / sky-blue glow styling, adding glow animation and context menu reveal motion',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Browser preview settings failed to write nested values and depended on the desktop app',
                'Launcher preview issues',
                'Externally modified open files now prompt to overwrite or keep the current buffer instead of silently losing edits',
                'Multiple tabs share the terminal event stream without duplicating or dropping output',
              ],
            },
          ],
        },
        {
          version: 'v3.8.4',
          date: '2026-12-17',
          summary:
            'Fixed package manager mismatch when launching project scripts from the embedded terminal: every project script now runs with npm instead of switching to pnpm / yarn / bun based on lockfiles.',
          groups: [
            {
              tag: 'Fixed',
              items: [
                'Project scripts now always run as npm run <script>, so projects that work with npm in WebStorm no longer fail or reinstall packages via pnpm in the embedded terminal',
                'External desktop terminal, embedded terminal and browser preview terminal now share the same npm launch command',
                'Script autocomplete now offers only npm run candidates, without mixing in pnpm run',
              ],
            },
          ],
        },
        {
          version: 'v3.8.3',
          date: '2026-12-17',
          summary:
            'Reworked the embedded terminal overlay and interactions: it now floats above page content instead of squeezing it, a top bar lets you drag to resize and remembers the height, autocomplete floats with the cursor without covering the input line, and opening/closing has smooth transitions.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Refreshed terminal dock visuals: floating rounded glass panel, animated gradient border, stable per-project color avatars, script running state and count badges',
                'New drag bar on top of the terminal: drag up/down to resize with a 200px minimum, height is remembered automatically, and arrow keys nudge it too',
                'Autocomplete is now a floating card: positioned at the cursor and flips above the input line when space is tight, with script / history / command badges and a running status hint',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Opening the terminal no longer squeezes or pushes up page content: the dock is now absolutely positioned as an overlay',
                'The autocomplete popup no longer takes layout space while typing or covers the active cursor line',
                'Opening and closing the terminal now animate height, opacity and position, with delayed hiding so content does not vanish abruptly',
                'Switched the terminal to a deep-blue palette and upgraded the colored startup banner',
              ],
            },
          ],
        },
        {
          version: 'v3.8.2',
          date: '2026-12-17',
          summary:
            'Embedded terminal polish: a color-coded NVM Desktop startup banner with a clickable GitHub link, all projects shown in the sidebar, and every terminal process is stopped before a page refresh or close.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Terminal startup banner: each terminal opens with NVM Desktop branding in distinct colors for the name, copyright, GitHub label and link, replacing the stock PowerShell banner',
                'The GitHub URL in the banner opens on click: a new tab in browser preview and the packaged browser homepage, or the system browser in the desktop app',
                'All terminal processes stop before page refresh or close: browsers call a kill-all endpoint via sendBeacon, and the desktop app adds pty_kill_all plus cleanup when the window is closed, preventing background leftovers from holding ports',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'The terminal dock project list no longer merges entries with the same path and drops aliased projects; every entry now matches the Projects page',
                'Terminal links not responding to clicks in browser mode',
              ],
            },
          ],
        },
        {
          version: 'v3.8.1',
          date: '2026-12-17',
          summary:
            'Fixes several embedded terminal issues: commands hanging without output in the packaged browser homepage, scripts queuing behind the previous run when switched, duplicate tabs on rapid clicks, and duplicated project rows.',
          groups: [
            {
              tag: 'Fixed',
              items: [
                'Packaged built-in browser homepage terminal hanging with no output or exit event: reuse the same session created by SSE instead of deleting and recreating it on spawn, and wait for the child process to exit and release ConPTY before finishing the output and sending Exit',
                'Switching scripts while one is running now interrupts the current command first and runs only the latest choice once it has stopped, instead of queuing scripts one after another',
                'Rapidly clicking a project no longer creates duplicate terminal tabs; each project always reuses a single tab',
                'Project list in the terminal dock is deduplicated by project path, preferring entries with an alias, so the same project is no longer listed twice',
              ],
            },
          ],
        },
        {
          version: 'v3.7.2',
          date: '2026-12-16',
          summary:
            'Toasts redesigned as a bottom-centered inverted pill with enter and exit motion, page tab rows now share the NODE segmented pill style and scroll horizontally on narrow windows, and bookmark search history syncs live with the desktop app; page switches return to the previous 3D enter animation.',
          groups: [
            {
              tag: 'Improved',
              items: [
                'Toasts redesigned as a bottom-centered inverted pill with no icons, one at a time, with spring enter and sink-fade exit — and fade preserved even when reduced motion is on',
                'Versions / JDK / Commands / Tools / Settings tab rows now share the NODE segmented pill style with counts always shown and horizontal scrolling on narrow windows',
                'Bookmark search history joins the live sync channel between the desktop app and external browsers',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Sidebar staying expanded and covering content after clicking a nav item on narrow windows',
                'Toasts showing no enter or exit animation when reduced motion is enabled',
              ],
            },
            {
              tag: 'Changed',
              items: [
                'Page switches return to the previous randomized 8-direction 3D enter animation; theme mask transitions stay unchanged',
              ],
            },
          ],
        },
        {
          version: 'v3.7.1',
          date: '2026-12-16',
          summary:
            'Shell and interaction polish: page switches now share the randomized theme mask transition, folder drawers can be dragged closed, Request Inspector and Clipboard are tighter, and the search dropdown layering and NODE tab count flicker are fixed.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Page switches reuse the 15 randomized theme mask transitions; sidebar navigation no longer stacks the old enter animation',
                'Bookmark folder drawer handle can be dragged to close: follows the pointer to the right, stretches like jelly to the left, flies out on release, and ignores a plain tap',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Request Inspector tightened: address copy and clear actions moved to the bottom of the left projects panel, top row removed, empty states centered cards',
                'Sidebar brand row and top launcher share a 46px height connected by a full-width rule; on narrow windows the sidebar collapses to icons and floats open on hover or focus',
                'Settings drops the nav position option and secondary pages drop their old headers, keeping only the compact tab row; Clipboard drops the sidebar title row',
                'Launcher search box drops the search icon and shortcut hint, centering the input text',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Bookmark search history no longer fails to reopen after being dismissed and clicking the input again',
                'Launcher search dropdown is no longer covered by the bookmarks header or other page layers',
                'NODE tab counts and the current environment version no longer disappear and reappear when switching tabs — they now render instantly from a module-level cache',
              ],
            },
          ],
        },
        {
          version: 'v3.7.0',
          date: '2026-12-16',
          summary:
            'A full interface rebuild: a persistent launcher search bar, grouped sidebar and glass cards, plus 50 color palette presets — with the background video feature removed and bookmarks and version pages redesigned.',
          groups: [
            {
              tag: 'Added',
              items: [
                'New shell: grouped sidebar with version and count badges, plus a persistent launcher search bar covering local apps, backend app search and page jumps (↑↓ Enter Esc)',
                'Randomized theme transition: 15 animations drawn without repeats, with a fallback when View Transition is unavailable',
                '50 color palette presets merging base color, accent color and full themes into one Palette section, applied app-wide on click; old stored 16-color names map onto the 5 accents',
                'Versions, Installed, Projects, Groups and JDK use glass segmented tabs and cards; counts always stay visible across pages',
                'Bundled MiSans VF for Chinese, Latin and numerals, keeping JetBrains Mono for code',
                'Panel opacity, card opacity and panel blur are adjustable, with unified gradient fills, borders, inner highlights and shadows on panels and cards',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Bookmarks redesigned: ambient gradient backdrop, glass search bar and panel, ghost engine buttons; default search engine switched to Baidu',
                'Memos, Clipboard, Tools, Commands, Request Inspector and Settings drop the old global top bar and in-page title headers, with actions moved to the first row and unified glass hierarchy',
                'Request Inspector drops the Date module; Commands hides the vertical scrollbar and disables horizontal scrolling; Cloud Pull moves the Accounts button onto the Remote Repositories header row',
                'NODE page drops the install button, latest LTS card, filter toolbar and open-folder button; current installed cards and dragged project/group cards get distinct emphasis styles',
              ],
            },
            {
              tag: 'Removed',
              items: [
                'Dynamic background video removed entirely: video picker, online wallpaper list, cover cache, local videos, Rust commands, MCP tools, settings fields and copy — shrinking the installer by about 20MB',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Browser preview now matches desktop appearance: old data-nvmd-preview override rules removed, opacity variables linked with a readability floor',
                'App version is injected by vite.config.ts with a safe fallback in tests and stale dev servers, preventing startup crashes',
                'Shell background and card hierarchy lost after removing background video, restored with an ambient gradient backdrop and glass panels',
              ],
            },
          ],
        },
        {
          version: 'v3.5.0',
          date: '2026-12-15',
          summary:
            'The packaged app now ships a working browser homepage: a built-in local page server, a copyable address and direct extension download — plus faster background video startup.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Built-in browser homepage server in packaged builds: open http://localhost:1420/ in a browser to use the same pages, with data and writes relayed through the desktop window (ports fall back automatically)',
                'The "Browser homepage" settings section now works in packaged builds: shows the real address with one-click copy, and saves the extension zip straight to the system Downloads folder',
                'The extension zip ships with the project and the installer: a direct download card in the website download section, with the same new-tab-redirect.zip in public/extensions/ and inside the app bundle',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Slow background video startup in browser preview: local media endpoints now support HTTP Range (206 partial responses) and stream from disk, so MP4s with the moov atom at the end start playing without downloading the whole file first',
                'Local videos and covers are no longer read fully into memory, keeping large clips smooth to buffer, loop and seek',
              ],
            },
          ],
        },
        {
          version: 'v3.4.1',
          date: '2026-12-15',
          summary:
            'The packaged desktop app now hides the "browser homepage" settings section that requires pnpm dev.',
          groups: [
            {
              tag: 'Fixed',
              items: [
                'Installed builds no longer show the browser homepage dev guide (it relies on pnpm dev and the address cannot be copied there); it only appears in dev preview or when opened via a browser',
              ],
            },
          ],
        },
        {
          version: 'v3.4.0',
          date: '2026-12-15',
          summary:
            'Browser preview becomes a real workbench: live data, writes that hit the machine, a navigation-style home, and theme and opacity synced with the desktop app.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Browser preview reads real data: with the dev server on, http://localhost:1420/ shows the versions, projects, bookmarks, notes and clipboard from ~/.nvmd',
                'Writes match the desktop app: installing or switching versions, launching projects and saving settings run through the desktop window and produce the same result',
                'Appearance settings sync both ways: theme, opacity, wallpaper and snow settings update live between browser and desktop, with no flash back to the default theme on refresh',
                'Browser homepage setup guide in Settings: copy the current start URL in one click, and download the New Tab Redirect extension as a zip ready to load',
                'System app search and Recent items stay pinned to the home page and the tray panel',
                'Calendar date picker in the request inspector: pick a day, dots mark days with records, same interaction as the clipboard page',
                'New default logo replacing the stock Vite icon',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Browser preview home is now a navigation page: centered search bar, translucent cards over the video wallpaper, sharing the desktop opacity variables',
                'The side navigation centers vertically by content height and stays pinned left in preview without covering content; expanding on hover keeps it centered',
                'Recent bar, system app search and bookmark search all share a centered 720px width, and the search dropdown follows it',
                'Spacing between bookmark cards and the fixed bottom bar; theme and appearance pages use solid cards matching their dialogs instead of showing the wallpaper through',
                'A middle ground between dimming the wallpaper and keeping cards readable: the video still shows through while text stays crisp',
                'External browser opens skip the panel entrance animation straight to home; desktop keeps the animation',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Prerelease Node versions that cannot be installed are filtered out, so installing no longer fails with Invalid version or architecture',
                'Read-only commands in browser preview are filled in, no more git_status and similar errors',
                'The search dropdown matches the centered search box width instead of drifting',
              ],
            },
            {
              tag: 'Removed',
              items: [
                'Removed the built-in idle game "孤刃·裂隙行者" along with its code, assets and entry points',
              ],
            },
          ],
        },
        {
          version: 'v3.2.0',
          date: '2026-12-14',
          summary:
            'Request inspector: point a site at it, traffic passes through untouched, and every call is recorded and broken down.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Request inspector: a local entry at http://127.0.0.1:4789/g/ forwards requests unchanged while recording method, status, timing, query, request and response bodies',
                'Only saved addresses are forwarded; everything else gets 409 — it is not an open proxy',
                'Grouped by project: one project can hold several addresses, matched by longest prefix, and the list hides the shared prefix',
                'Calls are grouped by method + path, with GET / POST / PUT / DELETE tabs showing counts and records archived per day',
                'Parameters, request headers, response body and response headers each get their own block; JSON and form bodies expand recursively',
                'Copy parameters as JSON in one click, copy headers separately, or replay a call with its original method, URL, body and custom headers',
                'Projects can be imported straight from the Node project list, then bound to an address',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'The inspector layout folds address setup into the sidebar and collapses the toolbar to one row',
                'Request and response parameters render as a single JSON tree that matches what "copy as JSON" produces',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'The command reference page highlighted NODE in the sidebar',
                'Opening from the tray or a second launch kept the shortcut launcher search bar visible',
              ],
            },
          ],
        },
        {
          version: 'v3.1.1',
          date: '2026-12-14',
          summary:
            'A command cheat-sheet: 174 entries across seven tools, split by Windows and macOS.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Command reference: Node, npm, pnpm, npx / dlx, nvm, nvmd and Git, 174 entries in total, click a row to copy',
                'Search spans every tool and each tab shows its hit count; search windows or macos to filter by platform',
                'nvm is split into nvm-windows and nvm-sh, so the differing syntax sits side by side',
                'nvmd gains version management, --project pinning and the per-platform PATH checks',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Page headers are a uniform 30px with 24px actions, so switching pages or tabs no longer jumps',
                'Settings tabs scroll horizontally instead of wrapping',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'The bookmarks search field is back to its original 44px height',
                'The English and Polish command-page description lost its tool list',
              ],
            },
          ],
        },
        {
          version: 'v3.1.0',
          date: '2026-12-11',
          summary:
            'Making "leave it running" actually work: tactics, auto-tidy and an offline timeline.',
          groups: [
            {
              tag: 'Added',
              items: [
                'Three tactics: Lone Wolf never retreats (+12% damage, +10% yields), Hunter drops one floor after two stalls, Scavenger trades 10% EXP for +35% gold — it decides what happens when a floor is too hard',
                'Offline timeline: the return dialog splits the night into 2–6 segments, each with its own kills and income, adding up to the exact total',
                'Night letters: a scavenger\u2019s crate, a rift storm, an unsigned letter — the outcome is rolled before the maths, so the letter always matches the ledger',
                'Long-absence bonus: ×1 under 2 hours, up to ×2 past 10 hours, so checking in once a day beats checking in hourly',
                'Auto-tidy: lock by quality, melt anything below a share of the best piece in its slot, keep N per slot',
                'Battle timeline: retreats, drops, milestones, breakthroughs and tactic switches, colour-coded and newest first',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Auto-retry no longer gives up after three fights: after three losses it derives a floor the team can hold and keeps going, indefinitely',
                'Tactic multipliers now flow through the shared stat pipeline, so offline income benefits from them too',
                'Offline and online income use the same multipliers (affixes, talents, codex, tactics)',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Offline income skipped tactic and codex multipliers, making pure idling pay less than staying open',
                'The battle log had no types, so "which floor pushed us back" was unfindable',
              ],
            },
          ],
        },
        {
          version: 'v3.0.1',
          date: '2026-12-11',
          summary:
            'Fixes a level deadlock, and rounds out bag cleanup with bulk melting and gear locks.',
          groups: [
            {
              tag: 'Added',
              items: [
                'One-click melt keeps the best item per slot and anything locked, melting the rest for gold and stones',
                'Gear locks, on both the bag and the equipped slot: a locked piece is never auto-replaced, never pushed out by a full bag, and never melted',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Level cap and depth cap had locked each other: Lv95 could only reach floor 101, and floor 101 handed back a cap of exactly 95',
                'The level wall now measures attainable depth and leaves headroom, so a stalled run still levels up; the realm cap remains the hard stop',
                'The hero panel and realm card show the cap that is actually in effect, and name the reason when depth or realm is holding it back',
                'The last realm no longer shows a misleading "N levels to go" on a disabled button',
              ],
            },
          ],
        },
        {
          version: 'v3.0.0',
          date: '2026-12-11',
          summary:
            'A major bump: the app now ships a full idle game that keeps running without you.',
          groups: [
            {
              tag: 'Added',
              items: [
                'A new top-level menu, Riftwalker: two classes, the second unlocks at Lv25, levels shared and stars separate',
                'Auto-descend through eight randomised pixel scenes, real sprite frames, skills fired on cooldown',
                'Six gear slots across five qualities with glitter on purple and gold drops; enhancement lives on the slot and survives swapping',
                'A 300-slot bag with automatic replacement and melting; six talent lines (36 nodes), 100 star layers, four dungeons, eight camp buildings',
                'Idle kit: chests, floor modifiers, expeditions, sweeps, milestones, dailies, achievements and a 60-entry codex',
                'Snow effects in the theme panel (four shapes, three tone modes, snow on panel borders); the video list is cached for a week with local cover thumbnails',
              ],
            },
            {
              tag: 'Improved',
              items: [
                'Rebalanced onto one curve with a depth cap of 6 + level: about 3,800 combat power at Lv60 and roughly 90 minutes to the cap',
                'Panels read a fresh snapshot each frame, so talents, stars and camp upgrades apply instantly',
                'Gear rows show every affix and main stat; enhancement is marked with a gold tag and the delta in brackets',
              ],
            },
            {
              tag: 'Fixed',
              items: [
                'Old saves no longer break on upgrade: every field is validated with a default, and legacy gear is back-solved and regenerated on the new curve',
                'A missing timestamp no longer turns offline settlement into NaN gold and corrupts the save',
              ],
            },
          ],
        },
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
      extension: {
        title: 'Browser homepage extension',
        body: 'Make NVM Desktop your Chrome new tab: unzip it, then enable developer mode at chrome://extensions and load it as an unpacked extension.',
        file: 'new-tab-redirect.zip · bundled with the app',
        cta: 'Download zip',
      },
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
