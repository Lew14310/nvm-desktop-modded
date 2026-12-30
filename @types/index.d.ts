import { Closer, NavPosition, SystemTheme, Themes } from '@/types';

type Platform =
  | 'aix'
  | 'android'
  | 'darwin'
  | 'freebsd'
  | 'haiku'
  | 'linux'
  | 'openbsd'
  | 'sunos'
  | 'win32'
  | 'cygwin'
  | 'netbsd';
type Architecture =
  | 'arm'
  | 'arm64'
  | 'ia32'
  | 'loong64'
  | 'mips'
  | 'mipsel'
  | 'ppc'
  | 'ppc64'
  | 'riscv64'
  | 's390'
  | 's390x'
  | 'x64';

declare global {
  /**
   * defines in `vite.config.ts`
   */
  const OS_ARCH: Architecture;
  const OS_PLATFORM: Platform;
  /** package.json version, defined in vite.config.ts */
  const __APP_VERSION__: string;

  interface Window {
    __NVMD_INITIAL_SETTINGS__: Nvmd.Setting;
    __NVMD_INITIAL_THEME__: SystemTheme;
  }

  namespace Nvmd {
    interface Version {
      version: string;
      npm: string;
      lts: string | false;
      date: string;
      v8: string;
      files: string[];
    }

    type Versions = Array<Version>;

    interface ProgressData {
      source: 'download' | 'unzip';
      transferred: number;
      total: number;
    }

    interface PnpmProgress {
      version: string;
      stage: 'start' | 'running' | 'complete' | 'failed';
      percent: number;
      message: string;
    }

    interface Proxy {
      enabled?: boolean;
      ip?: string;
      port?: string;
    }

    /** 外观偏好：平时存在 webview 本地存储，AI 通过 MCP 写这份配置 */
    interface UiPreferences {
      /** 毫秒时间戳，窗口只应用比自己更新的值 */
      updated_at?: number;
      base_color?: string;
      theme?: string;
      radius?: string;
      panel_alpha?: number;
      card_alpha?: number;
      blur?: number;
    }

    interface Setting {
      closer: Closer;
      coder: string;
      directory: string;
      enable_silent_start?: boolean;
      /** 开机自启动，默认 true */
      enable_autostart?: boolean;
      locale: string;
      mirror: string;
      jdk_api?: string;
      github_api?: string;
      gitee_api?: string;
      gitlab_api?: string;
      clone_prefix?: string;
      proxy?: Proxy;
      no_proxy?: boolean;
      theme: Themes;
      node_version_file?: string;
      embed_server_port?: number;
      nav_position?: NavPosition;
      window_width?: number;
      window_height?: number;
      /** 全局快捷键，加速键格式如 `Alt+Space`；空串表示关闭 */
      shortcut?: string;
      /** 一级菜单顺序（NavKey 列表），缺省按内置顺序 */
      nav_order?: string[];
      /** 隐藏的一级菜单（NavKey 列表） */
      nav_hidden?: string[];
      /** 启动后默认打开的菜单（NavKey） */
      default_nav?: string;
      /** AI 写入的外观偏好，下次启动窗口时应用 */
      ui?: UiPreferences;
    }

    // type UpdateInfo = ElectronUpdateInfo | "update-not-available";

    interface Project {
      name: string;
      /** custom display name, falls back to `name` when empty */
      alias?: string;
      path: string;
      version?: string;
      active: boolean;
      createAt: string;
      updateAt: string;
    }

    interface ProjectScript {
      name: string;
      script: string;
    }

    interface DataDirInfo {
      current: string;
      default: string;
    }

    /** 外部完整翻译词库压缩包内的版本信息 */
    interface TranslationPackMeta {
      version: number;
      words: number;
      terms: number;
      builtAt: string;
    }

    /** 完整翻译词库导入状态（设置 → 翻译） */
    interface TranslationPackStatus {
      installed: boolean;
      /** 解压后的词库 JSON 绝对路径 */
      path: string;
      /** 解压后 JSON 字节数 */
      bytes: number;
      /** 导入的压缩包字节数 */
      archiveBytes: number;
      /** 导入时间（毫秒时间戳） */
      importedAt: number;
      meta: TranslationPackMeta | null;
    }

    /** Bergamot 单个翻译方向的模型文件绝对路径 */
    interface TranslationEngineFileMap {
      model: string;
      lex: string;
      srcvocab?: string | null;
      trgvocab?: string | null;
      vocab?: string | null;
    }

    /** Bergamot 本地神经翻译模型导入状态（设置 → 翻译） */
    interface TranslationEngineStatus {
      installed: boolean;
      /** 解压后的模型目录绝对路径 */
      dir: string;
      /** 已解压模型文件总字节数 */
      bytes: number;
      /** 导入的 zip 压缩包字节数 */
      archiveBytes: number;
      /** 导入时间（毫秒时间戳） */
      importedAt: number;
      version: string;
      builtAt: string;
      /** 翻译方向 → 各模型文件绝对路径；未安装时为空对象 */
      directions: Record<string, TranslationEngineFileMap>;
    }

    /** 本地大模型（Qwen3.5-4B GGUF）导入状态（设置 → 翻译） */
    interface LlmModelStatus {
      installed: boolean;
      /** 模型展示名（导入文件名） */
      name: string;
      /** 模型文件字节数 */
      bytes: number;
      /** 导入时间（毫秒时间戳） */
      importedAt: number;
      /** 模型文件绝对路径；未安装时为空 */
      path: string;
    }

    /** 本地大模型推理服务的本地地址与访问密钥 */
    interface LlmServerInfo {
      port: number;
      apiKey: string;
    }

    /** 本地大模型推理服务运行状态（跨窗口 / 网页共享） */
    interface LlmEngineStatus {
      running: boolean;
    }

    /** 启动器搜索结果：程序/快捷方式优先，文档为辅 */
    interface LauncherHit {
      name: string;
      path: string;
      /** 'app' | 'doc' */
      kind: string;
      ext: string;
      /** 打开过几次，决定排序 */
      count: number;
      pinned: boolean;
      /** 面板内快捷键（如 "alt+1"），空串表示没设 */
      shortcut: string;
      /** PNG data URL，取不到图标时为 null */
      icon?: string | null;
    }

    /** 常用软件 + 面板内快捷键开关 */
    interface LauncherOverview {
      hotkeys: boolean;
      /** 面板收起后快捷键是否仍然生效（注册为系统全局键） */
      globalHotkeys: boolean;
      apps: Nvmd.LauncherHit[];
    }

    interface PInfo {
      path: string;
      version?: string;
    }

    interface Group {
      name: string;
      desc?: string;
      version: string;
      projects: string[];
    }

    /** A git host account. The password stays in the OS credential store. */
    interface GitAccount {
      id: string;
      host: string;
      username: string;
      label?: string | null;
      provider?: string | null;
    }

    interface GitConfig {
      /** shared workspace root every cloned repository lands in */
      root: string;
      accounts: GitAccount[];
      /** fallback account for hosts that match no configured entry */
      defaultId?: string | null;
    }

    interface GitStatus {
      available: boolean;
      version?: string | null;
      path?: string | null;
    }

    interface GitCloneProgress {
      line: string;
    }

    /** repository shape decided from the files in its root */
    type GitProjectKind = 'frontend' | 'java' | 'unknown';

    interface ClonedProject {
      name: string;
      path: string;
      kind: GitProjectKind;
      /** `user@host` of the account used for the clone */
      account?: string | null;
      /** whether it was appended to the node project list */
      added: boolean;
    }

    interface GitWorkspaceEntry {
      name: string;
      path: string;
      kind: GitProjectKind;
      /** custom project name, when the folder is a registered project */
      alias?: string | null;
    }

    /** a repository that already exists on the account's host */
    interface GitRemoteRepo {
      id: string;
      name: string;
      fullName: string;
      cloneUrl: string;
      webUrl: string;
      description?: string | null;
      private: boolean;
      updatedAt?: string | null;
      language?: string | null;
      provider: 'github' | 'gitee' | 'gitlab';
    }

    /** one JDK build offered by Oracle or an OpenJDK distribution */
    interface JdkRelease {
      version: string;
      major: number;
      vendor: 'oracle' | 'openjdk';
      lts: boolean;
      size: number;
      filename: string;
      url: string;
    }

    /** progress of one JDK archive being written to disk */
    interface JdkDownloadProgress {
      filename: string;
      received: number;
      total: number;
      done: boolean;
      path?: string | null;
      error?: string | null;
    }

    /** a book on the local novels shelf */
    interface NovelItem {
      path: string;
      title: string;
      author?: string | null;
      chapters: number;
      /** whole-book percentage, weighted by chapter length */
      percent: number;
      finished: boolean;
      /** the txt file was moved or deleted after the import */
      missing: boolean;
    }

    interface NovelChapterInfo {
      index: number;
      title: string;
      /** reading percentage of this chapter */
      percent: number;
      chars: number;
    }

    interface NovelChapter {
      index: number;
      total: number;
      title: string;
      content: string;
      percent: number;
    }

    /** 备忘录 / 代码文件，name 含后缀（如 `Manager.vue`） */
    interface MemoItem {
      name: string;
      updated: number;
      /** 列表里显示的正文摘要（后端截取，已去掉 markdown 标记） */
      excerpt: string;
    }

    interface ClipItem {
      id: string;
      text: string;
      /** 毫秒时间戳：同一秒里复制多次也能排出先后 */
      at: number;
      /** 星标条目占用当天额度，但永远不会被挤掉 */
      starred: boolean;
    }

    /** 请求监听里保存的一个目标地址 */
    interface NetBase {
      id: string;
      /** 归一化后的基址，无尾部斜杠，例如 https://api.example.com */
      base: string;
    }

    /** 一个监听项目：页面按它切换，地址挂在项目下 */
    interface NetProject {
      id: string;
      name: string;
      bases: NetBase[];
    }

    /** 一条被网关转发并记录的请求 */
    interface NetHit {
      id: string;
      /** 毫秒时间戳 */
      at: number;
      /** 本地自然日 YYYY-MM-DD */
      day: string;
      method: string;
      /** 真实目标地址（含 query） */
      url: string;
      host: string;
      /** 不含 query，按它分类 */
      path: string;
      query: string;
      /** 0 表示没拿到响应（连接失败） */
      status: number;
      ms: number;
      size: number;
      error: string | null;
      /** 命中的项目；旧记录为空，页面按地址前缀兜底 */
      projectId: string | null;
      /** 用户自定义的请求头（已滤掉浏览器样板头） */
      reqHeaders: [string, string][];
      /** 响应侧的自定义头 */
      resHeaders: [string, string][];
      /** 请求 content-type */
      reqType: string | null;
      /** 请求体原文（二进制/压缩体只留一行说明） */
      reqBody: string | null;
      reqTruncated: boolean;
      resType: string | null;
      resBody: string | null;
      resTruncated: boolean;
    }

    interface Bookmark {
      id: string;
      title: string;
      url: string;
      /** custom icon url, data URL for local uploads; empty means "derive from the domain" */
      icon: string;
      /** how the tile is painted */
      iconType: 'auto' | 'online' | 'color' | 'upload';
      /** solid tile background, `#rrggbb` */
      color: string;
      /** 1-2 characters drawn on a solid tile */
      iconText: string;
      /** folder name kept from a Chrome import */
      folder: string;
      /** shown in the bottom dock */
      pinned: boolean;
      /** manual order, smaller comes first */
      sort: number;
      created: number;
    }

    interface BookmarkProfile {
      browser: string;
      profile: string;
      path: string;
      count: number;
    }

    interface BookmarkImportSummary {
      added: number;
      skipped: number;
      items: Bookmark[];
    }

    interface ConfigurationExport {
      baseColor?: string;
      color?: string;
      radius?: string;
      mirrors?: string;
      projects?: boolean;
      setting?: boolean;
    }

    interface ConfigurationImport {
      baseColor?: string;
      color?: string;
      radius?: string;
      mirrors?: string;
      setting?: Setting;
    }

    interface SystemDisk {
      name: string;
      mount: string;
      /** 字节 */
      total: number;
      /** 字节 */
      available: number;
    }

    interface SystemProcess {
      pid: number;
      name: string;
      /** 可执行文件路径；无权限读取时为 null */
      exe: string | null;
      /** 占整机 CPU 的百分比，0-100 */
      cpu: number;
      /** 字节 */
      mem: number;
    }

    interface SystemCore {
      /** 单核占用，0-100 */
      usage: number;
      /** 当前频率，MHz */
      freq: number;
    }

    interface SystemGpu {
      name: string;
      /** 整卡利用率，0-100；首次采样可能为 null */
      usage: number | null;
      /** 字节 */
      mem_used: number;
      /** 字节 */
      mem_total: number;
    }

    interface SystemBattery {
      /** 电量百分比，0-100 */
      percent: number;
      charging: boolean;
      plugged: boolean;
      /** 预计剩余使用时间，秒；充电中或未知时为 null */
      remaining: number | null;
    }

    interface SystemBatteryHealth {
      /** 设计容量，mWh */
      design: number;
      /** 当前满充容量，mWh */
      full: number;
      /** 循环次数；固件不提供时为 null */
      cycles: number | null;
      /** 健康度百分比 */
      health: number;
    }

    interface SystemNetIf {
      /** 适配器名，如 WLAN / 以太网 */
      name: string;
      ip: string;
    }

    interface SystemPing {
      /** gateway / domestic / overseas */
      key: string;
      /** 平均握手耗时，毫秒；全部失败时为 null */
      ms: number | null;
      /** 抖动（最大 - 最小），毫秒 */
      jitter: number | null;
      /** 丢包率百分比 0-100 */
      loss: number;
    }

    interface SystemSnapshot {
      /** 整机 CPU 占用，0-100 */
      cpu: number;
      /** CPU 型号 */
      cpu_brand: string;
      cores: number;
      mem_total: number;
      mem_used: number;
      /** 虚拟内存（交换区）总量与已用，字节 */
      swap_total: number;
      swap_used: number;
      /** 进程数（不含 Idle 0 号进程） */
      process_count: number;
      /** 系统线程总数 */
      thread_count: number;
      /** 开机时长，秒 */
      uptime: number;
      /** 网络实时速率，字节/秒 */
      net_rx_bps: number;
      net_tx_bps: number;
      /** 固定磁盘合计读写速率，字节/秒 */
      disk_read_bps: number;
      disk_write_bps: number;
      /** 带 IPv4 的主网络适配器 */
      net_if: SystemNetIf | null;
      per_core: SystemCore[];
      gpus: SystemGpu[];
      /** 台式机没有电池时为 null */
      battery: SystemBattery | null;
      disks: SystemDisk[];
      top_cpu: SystemProcess[];
      top_mem: SystemProcess[];
      /** 全部进程，按 CPU 占用降序 */
      processes: SystemProcess[];
      /** 已建立 / 监听中的 TCP 连接数（仅 IPv4） */
      tcp_established: number;
      tcp_listening: number;
      /** 多点延迟：网关 / 国内 / 境外 */
      pings: SystemPing[];
      /** CPU 温度，摄氏度；需要管理员授权传感器助手 */
      cpu_temp: number | null;
      /** 风扇转速，RPM */
      fan_rpm: number | null;
      /** 显卡温度，摄氏度；需要管理员授权传感器助手 */
      gpu_temp: number | null;
      /** 电池充放电功率，毫瓦，正为充电负为放电 */
      battery_power: number | null;
      /** 硬盘最大磨损百分比（0-100） */
      disk_wear: number | null;
      /** 硬盘 S.M.A.R.T. 是否健康；无法读取时为 null */
      disk_smart: boolean | null;
      /** 电池健康度；需要管理员授权传感器助手 */
      battery_health: SystemBatteryHealth | null;
      /** 传感器助手是否在运行且数据新鲜 */
      sensor_ready: boolean;
    }

    interface WeatherNow {
      temp: number;
      feels: number;
      humidity: number;
      wind: number;
      /** 风向（度，0=北，顺时针）；旧后端可能没有 */
      wind_dir?: number;
      /** WMO 天气代码 */
      code: number;
      is_day: boolean;
    }

    interface WeatherHour {
      time: string;
      temp: number;
      code: number;
      is_day: boolean;
    }

    interface WeatherDay {
      date: string;
      code: number;
      min: number;
      max: number;
      /** 当日最大降水概率（%）；接口未返回时为 null */
      precip: number | null;
    }

    interface AirData {
      aqi: number | null;
      pm2_5: number | null;
      pm10: number | null;
      ozone: number | null;
      no2: number | null;
      so2: number | null;
      co: number | null;
    }

    interface WeatherData {
      city: string;
      province: string;
      updated: number;
      current: WeatherNow;
      hourly: WeatherHour[];
      daily: WeatherDay[];
      /** 空气质量；接口失败时为 null */
      air: AirData | null;
    }
  }
}
