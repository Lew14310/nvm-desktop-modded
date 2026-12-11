//! NVM Desktop MCP Server.
//!
//! Runs only when the executable is launched with `--mcp`. The GUI, tray icon,
//! global shortcut and updater are not started in this mode: stdout is reserved
//! for the MCP JSON-RPC stream.
//!
//! Every tool maps onto the same `core` / `cmd` functions the UI calls, so an
//! AI client can read *and* modify the exact same state. Anything that needs a
//! webview (progress events, tray refresh, dialogs) is guarded upstream, which
//! lets the whole feature set stay available headless.

use std::path::PathBuf;

use anyhow::Result;
use rmcp::{
    ErrorData as McpError, ServerHandler, ServiceExt,
    handler::server::wrapper::Parameters,
    model::{Implementation, ServerCapabilities, ServerConfig},
    tool, tool_handler, tool_router,
    transport::stdio,
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{
    Config, cmd,
    config::{Group, IProjects, ISettings, Project, UiPreferences},
    core,
};

#[derive(Clone)]
struct NvmDesktopMcp;

/* --------------------------------- params --------------------------------- */

#[derive(Debug, Deserialize, JsonSchema)]
struct NameParams {
    /// Exact name of the item (memo, group, …)
    name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct RenameParams {
    name: String,
    new_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct QueryParams {
    /// Free-text query; empty string returns the full launcher list
    query: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct VersionParams {
    /// Node.js version, e.g. `20.13.1`
    version: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct InstallParams {
    /// Node.js version to install, e.g. `20.13.1` or `lts`
    version: String,
    /// Target architecture: `x64`, `arm64`, `x86`. Defaults to the host arch.
    arch: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SetCurrentNodeParams {
    version: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct PathParams {
    /// Absolute path on disk
    path: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SyncProjectVersionParams {
    path: String,
    version: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct InstallPnpmParams {
    /// Node.js version the pnpm install is scoped to, e.g. `20.13.1`
    node_version: String,
    /// pnpm version to install, e.g. `9.15.0`
    pnpm_version: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct BatchVersionParams {
    paths: Vec<String>,
    version: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct AddProjectParams {
    /// Absolute project directory
    path: String,
    /// Display name override; defaults to the folder name
    alias: Option<String>,
    /// Optional group name to assign the project to
    group: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateProjectParams {
    /// Current absolute path of the project (used to locate it)
    path: String,
    /// New display name
    alias: Option<String>,
    /// Pin a Node version to the project (writes `.nvmdrc` as well)
    version: Option<String>,
    /// Mark the project as active or archived
    active: Option<bool>,
    /// Move the project into this group (empty string removes it from all)
    group: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct OpenProjectParams {
    path: String,
    /// `vscode`, `webstorm` or `terminal`
    target: String,
    /// Only for `terminal`: a package.json script name to run
    script: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SaveGroupParams {
    name: String,
    desc: Option<String>,
    version: Option<String>,
    /// Project paths that belong to the group; omitted keeps the current list
    projects: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct GroupVersionParams {
    name: String,
    version: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SaveMemoParams {
    name: String,
    content: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SaveBookmarkParams {
    /// Existing id to update; omit or pass an empty string to create
    id: Option<String>,
    title: String,
    url: String,
    icon: Option<String>,
    icon_type: Option<String>,
    color: Option<String>,
    icon_text: Option<String>,
    folder: Option<String>,
    pinned: Option<bool>,
    sort: Option<u64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct IdParams {
    id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct IdsParams {
    ids: Vec<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateSettingsParams {
    /* --- general --- */
    /// Colour mode: `system`, `light` or `dark`
    theme: Option<String>,
    /// UI language: `zh-CN`, `en` or `pl`
    locale: Option<String>,
    /// Navigation placement: `left`, `right`, `top` or `bottom`
    nav_position: Option<String>,
    /// Close button behaviour: `minimize` or `close`
    closer: Option<String>,
    /// Editor command used by "open project", e.g. `code.cmd` / `webstorm`
    coder: Option<String>,

    /* --- downloads / network --- */
    /// Node.js download mirror base URL
    mirror: Option<String>,
    /// JDK catalog API base URL
    jdk_api: Option<String>,
    /// GitHub API base URL
    github_api: Option<String>,
    /// Gitee API base URL
    gitee_api: Option<String>,
    /// GitLab API base URL
    gitlab_api: Option<String>,
    /// Prefix applied to short clone URLs (`owner/repo`)
    clone_prefix: Option<String>,
    /// Enable the HTTP proxy for downloads
    proxy_enabled: Option<bool>,
    /// Proxy host, e.g. `127.0.0.1`
    proxy_ip: Option<String>,
    /// Proxy port as text, e.g. `7890`
    proxy_port: Option<String>,
    /// Bypass the system proxy
    no_proxy: Option<bool>,

    /* --- behaviour --- */
    /// Node version file name written into projects, default `.nvmdrc`
    node_version_file: Option<String>,
    /// Embedded server port
    embed_server_port: Option<u16>,
    /// Start with the window hidden
    enable_silent_start: Option<bool>,
    /// Launch at system startup; applied on the next launch
    enable_autostart: Option<bool>,
    /// Global shortcut accelerator, e.g. `Alt+Space`; empty string disables it
    shortcut: Option<String>,

    /* --- window --- */
    /// Panel width in logical pixels, 320-2000
    window_width: Option<f64>,
    /// Panel height in logical pixels, 320-2000
    window_height: Option<f64>,

    /* --- appearance (applied on next launch) --- */
    /// Base colour preset: neutral, stone, zinc, mauve, olive, mist, taupe,
    /// claude, clean_slate, corporate, marvel, nature, pastel_dreams,
    /// perplexity, summer, vs_code
    ui_base_color: Option<String>,
    /// Accent preset: amber, blue, cyan, emerald, fuchsia, green, indigo, lime,
    /// orange, pink, purple, red, rose, sky, teal, violet, yellow
    ui_accent: Option<String>,
    /// Corner radius: `default`, `none`, `small`, `medium`, `large`
    ui_radius: Option<String>,
    /// Show the background video
    background_enabled: Option<bool>,
    /// Panel opacity 0-100 (0 = fully transparent)
    panel_alpha: Option<u8>,
    /// Card opacity 0-100
    card_alpha: Option<u8>,
    /// Glass blur radius in px, 0-60
    blur: Option<u8>,
    /// Installation directory; must already exist and be absolute
    directory: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct GitAccountParams {
    /// Existing account id to update; omit to create a new one
    id: Option<String>,
    /// Host such as `github.com`, `gitee.com` or `gitlab.com`
    host: String,
    username: String,
    /// Personal access token / password. Omit to keep the stored secret.
    password: Option<String>,
    label: Option<String>,
    /// `github`, `gitee`, `gitlab`; inferred from the host when omitted
    provider: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct GitCloneParams {
    /// Full URL, or `owner/repo` when a clone prefix is configured
    url: String,
    /// Folder / project alias
    alias: Option<String>,
    /// Workspace root override
    root: Option<String>,
    /// Account id to clone with; defaults to the host match
    account_id: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct RemoteRepoParams {
    account_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct NovelChapterParams {
    path: String,
    index: usize,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct NovelProgressParams {
    path: String,
    index: usize,
    percent: u8,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct FetchParams {
    /// Refresh the remote catalog instead of using the cached copy
    fetch: Option<bool>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct JdkDownloadParams {
    url: String,
    filename: String,
    /// Total size in bytes; pass 0 when unknown
    total: Option<u64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct VideoParams {
    id: String,
    src: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct ExportParams {
    /// Absolute path of the file to write
    output_path: String,
    /// Export the settings block
    setting: Option<bool>,
    /// Export projects and groups
    projects: Option<bool>,
}

/* --------------------------------- helpers -------------------------------- */

fn internal_error(error: impl std::fmt::Display) -> McpError {
    McpError::internal_error(error.to_string(), None)
}

fn json_text(value: &impl Serialize) -> Result<String, McpError> {
    serde_json::to_string_pretty(value).map_err(internal_error)
}

fn ok(message: impl Into<String>) -> String {
    message.into()
}

/* ------------------------------ validation ------------------------------- */

const BASE_COLORS: &[&str] = &[
    "neutral",
    "stone",
    "zinc",
    "mauve",
    "olive",
    "mist",
    "taupe",
    "claude",
    "clean_slate",
    "corporate",
    "marvel",
    "nature",
    "pastel_dreams",
    "perplexity",
    "summer",
    "vs_code",
];

const ACCENTS: &[&str] = &[
    "amber", "blue", "cyan", "emerald", "fuchsia", "green", "indigo", "lime", "orange", "pink",
    "purple", "red", "rose", "sky", "teal", "violet", "yellow",
];

/// Accept either the radius preset name or the CSS value it maps to.
fn radius_value(raw: &str) -> Option<String> {
    match raw.trim() {
        "" | "default" => Some(String::new()),
        "none" | "0" => Some("0".into()),
        "small" | "0.45rem" => Some("0.45rem".into()),
        "medium" | "0.625rem" => Some("0.625rem".into()),
        "large" | "0.875rem" => Some("0.875rem".into()),
        _ => None,
    }
}

fn pick(field: &str, value: Option<String>, allowed: &[&str]) -> Result<Option<String>, McpError> {
    let Some(raw) = value else { return Ok(None) };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if allowed.contains(&trimmed) {
        return Ok(Some(trimmed.to_string()));
    }
    Err(internal_error(format!(
        "invalid {field} `{trimmed}`; allowed values: {}",
        allowed.join(", ")
    )))
}

/// Millisecond clock used to let the window decide whether this write is newer
/// than the appearance it already has in local storage.
fn now_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or_default()
}

/// Same fallback the GUI uses when the architecture is not given.
fn default_arch(version: &str) -> String {
    let major = version
        .split('.')
        .next()
        .and_then(|part| part.parse::<u64>().ok())
        .unwrap_or_default();
    if (cfg!(all(target_os = "macos", target_arch = "aarch64")) && major < 16)
        || (cfg!(all(target_os = "windows", target_arch = "aarch64")) && major < 20)
    {
        return "x64".into();
    }
    match std::env::consts::ARCH {
        "aarch64" => "arm64",
        "x86" => "x86",
        _ => "x64",
    }
    .into()
}

/// Headless `nvm install`: the GUI path needs a window for progress events,
/// which does not exist under `--mcp`.
async fn install_node_headless(version: &str, arch: Option<String>) -> Result<String> {
    let settings = Config::settings().await.data_arc();
    let directory = settings
        .get_directory()
        .filter(|dir| !dir.trim().is_empty())
        .ok_or_else(|| anyhow::anyhow!("no installation directory configured"))?;
    let mirror = settings.get_mirror();
    let proxy = settings.proxy.clone();
    let no_proxy = settings.no_proxy;

    let path = get_node::archive::fetch_native(get_node::archive::FetchConfig {
        dest: directory.clone(),
        mirror,
        version: version.to_string(),
        arch: Some(arch.unwrap_or_else(|| default_arch(version))),
        proxy,
        no_proxy,
        connect_timeout: None,
        read_timeout: None,
        cancel_signal: None,
        on_progress: Box::new(|_, _, _| {}),
    })
    .await?;

    core::node::sync_installed(Some(directory)).await?;
    Ok(path)
}

async fn current_projects() -> Result<Vec<Project>> {
    core::project::fetch_projects_from_local().await
}

async fn save_projects(list: Vec<Project>) -> Result<()> {
    core::project::update_projects(&IProjects { list: Some(list) }, None, false).await
}

/* --------------------------------- server --------------------------------- */

#[tool_router]
impl NvmDesktopMcp {
    /* ------------------------------ discovery ----------------------------- */

    #[tool(
        name = "nvm_capabilities",
        description = "List everything this NVM Desktop MCP server can do, grouped by domain, with example requests. Call this first when the user asks 'what can you do', 'which features exist', or 'what can you change for me'.",
        annotations(read_only_hint = true)
    )]
    async fn capabilities(&self) -> Result<String, McpError> {
        json_text(&json!({
            "app": "NVM Desktop",
            "summary": "Windows/macOS 本机 Node 版本管理器 + 开发者工具箱。界面上能做的事这里都能做，包括写入；改完直接落到本机 ~/.nvmd，不走网络、不开端口。",
            "canDo": [
                "查看当前 Node 版本、已安装版本、可安装版本；安装、卸载、切换版本；为某个版本装 pnpm。",
                "登记/修改/移除项目，给项目钉 Node 版本（同时写版本文件），批量钉版本，读 package.json 脚本，用 VS Code / WebStorm / 终端打开项目。",
                "新建/修改/删除版本分组，整组切换 Node 版本。",
                "读写设置：明暗主题、界面配色、圆角、语言、导航位置、窗口尺寸、镜像、代理、API 地址、安装目录、版本文件名、快捷键、开机自启。",
                "新建、读取、重命名、删除备忘录。",
                "新增、编辑、删除、排序收藏夹书签。",
                "搜索本机应用与文件（启动器索引），并按路径打开。",
                "管理 Git 账号、工作区根目录，列出远端仓库（GitHub / Gitee / GitLab / 极狐），克隆仓库。",
                "管理 txt 阅读器书架、章节与阅读进度。",
                "查询并下载 JDK；查询并下载背景视频。",
                "打开 Windows 环境变量面板；读取系统明暗主题。",
                "导出配置到 JSON 文件。"
            ],
            "recipes": [
                {
                    "intent": "用户问『你能干什么 / 有什么功能 / 能帮我做什么』",
                    "steps": ["nvm_status", "nvm_capabilities"],
                    "answer": "先用读到的事实开头（当前 Node、项目数、主题、安装目录），再从 canDo 里挑 3-5 条与当前状态相关的建议，最后问他想先做哪件。"
                },
                {
                    "intent": "用户问『我现在什么环境 / 有哪些版本』",
                    "steps": ["list_node_versions", "list_projects", "list_groups"]
                },
                {
                    "intent": "切换当前 Node 版本",
                    "steps": ["list_node_versions 确认已安装", "set_current_node"]
                },
                {
                    "intent": "安装一个新版本并设为默认",
                    "steps": ["list_node_versions 拿可用版本", "install_node", "set_current_node"]
                },
                {
                    "intent": "把若干项目升到同一个版本",
                    "steps": ["list_projects", "batch_set_project_version"],
                    "note": "同时写项目里的版本文件，改动会进版本库。"
                },
                {
                    "intent": "把项目整理成版本分组",
                    "steps": ["list_projects", "list_groups", "save_group", "set_group_version"]
                },
                {
                    "intent": "换主题 / 配色 / 背景 / 透明度",
                    "steps": ["get_settings 看当前值", "update_settings"],
                    "note": "ui_base_color 是基础色，ui_accent 是强调色，ui_radius 是圆角；background_enabled / panel_alpha / card_alpha / blur 控制背景与玻璃效果。写完后约 1 秒内面板自动换，不用重启也不用用户收起面板。"
                },
                {
                    "intent": "改语言 / 导航位置 / 窗口尺寸 / 快捷键 / 开机自启",
                    "steps": ["update_settings"],
                    "note": "locale 取值 zh-CN / en / pl；nav_position 取值 left / right / top / bottom。"
                },
                {
                    "intent": "记一条工作记录",
                    "steps": ["save_memo"],
                    "note": "同名会覆盖；先 read_memo 确认再写更安全。"
                },
                {
                    "intent": "整理收藏夹",
                    "steps": ["list_bookmarks", "save_bookmark / delete_bookmark", "reorder_bookmarks"]
                },
                {
                    "intent": "把远端仓库拉下来",
                    "steps": ["git_status", "git_config", "git_remote_repos", "git_clone"],
                    "note": "克隆会登记成项目，之后可以直接 open_project。"
                },
                {
                    "intent": "找本机某个软件或文件",
                    "steps": ["search_launcher", "open_path"]
                }
            ],
            "domains": {
                "meta": ["nvm_capabilities", "nvm_status", "get_settings", "update_settings", "export_configuration", "get_system_theme", "open_env_variables"],
                "node": ["list_node_versions", "refresh_node_versions", "install_node", "uninstall_node", "set_current_node", "list_pnpm_versions", "install_pnpm"],
                "projects": ["list_projects", "add_project", "update_project", "remove_project", "batch_set_project_version", "sync_project_version", "project_scripts", "open_project"],
                "groups": ["list_groups", "save_group", "delete_group", "set_group_version"],
                "settings": ["get_settings", "update_settings"],
                "memos": ["list_memos", "read_memo", "save_memo", "rename_memo", "delete_memo"],
                "bookmarks": ["list_bookmarks", "save_bookmark", "delete_bookmark", "reorder_bookmarks"],
                "launcher": ["search_launcher", "open_path"],
                "git": ["git_status", "git_config", "git_set_root", "git_save_account", "git_delete_account", "git_set_default_account", "git_list_workspace", "git_remote_repos", "git_clone", "git_remove_workspace"],
                "novels": ["list_novels", "novel_chapters", "read_novel_chapter", "set_novel_progress", "remove_novel"],
                "jdk": ["list_jdk_versions", "list_jdk_downloaded", "jdk_download_dir", "download_jdk"],
                "backgrounds": ["list_background_videos", "download_background_video"]
            },
            "configSurface": {
                "theme": ["system", "light", "dark"],
                "locale": ["zh-CN", "en", "pl"],
                "nav_position": ["left", "right", "top", "bottom"],
                "closer": ["minimize", "close"],
                "ui_base_color": BASE_COLORS,
                "ui_accent": ACCENTS,
                "ui_radius": ["default", "none", "small", "medium", "large"],
                "panel_alpha": "0-100（0 = 完全透明）",
                "card_alpha": "0-100",
                "blur": "0-60（px）",
                "window_width / window_height": "320-2000（逻辑像素）",
                "shortcut": "加速键，如 Alt+Space；空串表示关闭",
                "enable_autostart / enable_silent_start / no_proxy": "true / false",
                "mirror / jdk_api / github_api / gitee_api / gitlab_api / clone_prefix": "URL 或前缀，空串表示用默认值",
                "directory": "绝对路径，必须是已存在的目录",
                "node_version_file": "如 .nvmdrc",
                "embed_server_port": "端口号"
            },
            "exampleRequests": [
                "我现在用的是什么 Node 版本？有哪些项目还在旧版本上？",
                "把 project-a 和 project-b 都切到 20.13.1。",
                "帮我装一个 Node 22，然后设成默认。",
                "主题换成深色，配色用 red，圆角大一点。",
                "背景视频关掉，面板完全不透明。",
                "把语言改成英文，导航挪到顶部。",
                "新建一条备忘录，记录今天的排查过程。",
                "把收藏夹里重复的条目删掉，并按使用频率重排。",
                "列出 GitHub 上的仓库，把 xxx 克隆到工作区。",
                "把当前所有项目按 Node 版本分组，每组给个名字。"
            ],
            "safety": "写入立即持久化到 ~/.nvmd，没有撤销。破坏性工具（remove_project、delete_memo、delete_bookmark、uninstall_node、delete_group、remove_novel、git_remove_workspace、git_delete_account）必须先向用户确认。"
        }))
    }

    #[tool(
        name = "nvm_status",
        description = "Get NVM Desktop status: current Node version, installed versions, project/group/memo counts and data directory.",
        annotations(read_only_hint = true)
    )]
    async fn status(&self) -> Result<String, McpError> {
        let settings = Config::settings().await.data_arc();
        let current = core::node::get_current().await.map_err(internal_error)?;
        let installed = core::node::fetch_installed()
            .await
            .map_err(internal_error)?
            .unwrap_or_default();
        let projects = current_projects().await.map_err(internal_error)?;
        let groups = core::group::group_list().await.map_err(internal_error)?;
        let memos = cmd::memo::memo_list().map_err(internal_error)?;

        json_text(&json!({
            "app": "nvm-desktop",
            "version": env!("CARGO_PKG_VERSION"),
            "currentNode": current,
            "installedNodeCount": installed.len(),
            "installedNode": installed,
            "projectCount": projects.len(),
            "groupCount": groups.len(),
            "memoCount": memos.len(),
            "dataDirectory": settings.get_directory(),
        }))
    }

    /* -------------------------------- node -------------------------------- */

    #[tool(
        name = "list_node_versions",
        description = "List cached Node.js versions, installed versions and the active version.",
        annotations(read_only_hint = true)
    )]
    async fn list_node_versions(&self) -> Result<String, McpError> {
        let current = core::node::get_current().await.map_err(internal_error)?;
        let installed = core::node::fetch_installed()
            .await
            .map_err(internal_error)?
            .unwrap_or_default();
        let available = core::node::get_version_list()
            .await
            .map_err(internal_error)?
            .unwrap_or_default();

        json_text(&json!({
            "current": current,
            "installed": installed,
            "available": available,
        }))
    }

    #[tool(
        name = "refresh_node_versions",
        description = "Re-download the Node.js release index from the configured mirror and return it."
    )]
    async fn refresh_node_versions(&self) -> Result<String, McpError> {
        let available = core::node::get_version_list_with_sync()
            .await
            .map_err(internal_error)?
            .unwrap_or_default();
        json_text(&json!({ "available": available }))
    }

    #[tool(
        name = "install_node",
        description = "Download and install a Node.js version (headless, no GUI progress dialog)."
    )]
    async fn install_node(
        &self,
        Parameters(params): Parameters<InstallParams>,
    ) -> Result<String, McpError> {
        let version = params.version.trim().to_string();
        if version.is_empty() {
            return Err(internal_error("version must not be empty"));
        }
        let path = install_node_headless(&version, params.arch)
            .await
            .map_err(internal_error)?;
        Ok(ok(format!("Node {version} installed at {path}")))
    }

    #[tool(
        name = "uninstall_node",
        description = "Delete an installed Node.js version directory. Destructive: confirm with the user first."
    )]
    async fn uninstall_node(
        &self,
        Parameters(params): Parameters<VersionParams>,
    ) -> Result<String, McpError> {
        core::node::uninstall_node(params.version.trim().to_string())
            .await
            .map_err(internal_error)?;
        Ok(ok(format!("Node {} uninstalled", params.version)))
    }

    #[tool(
        name = "set_current_node",
        description = "Switch the active Node.js version. The version must already be installed."
    )]
    async fn set_current_node(
        &self,
        Parameters(params): Parameters<SetCurrentNodeParams>,
    ) -> Result<String, McpError> {
        let version = params.version.trim().to_string();
        if version.is_empty() {
            return Err(internal_error("version must not be empty"));
        }

        let installed = core::node::fetch_installed()
            .await
            .map_err(internal_error)?
            .unwrap_or_default();
        if !installed.iter().any(|item| item == &version) {
            return Err(internal_error(format!(
                "Node {version} is not installed; installed versions: {installed:?}"
            )));
        }

        core::node::set_current(Some(version.clone()))
            .await
            .map_err(internal_error)?;
        Ok(ok(format!("Active Node version switched to {version}")))
    }

    #[tool(
        name = "list_pnpm_versions",
        description = "List pnpm versions available for each installed Node.js version.",
        annotations(read_only_hint = true)
    )]
    async fn list_pnpm_versions(&self) -> Result<String, McpError> {
        let versions = cmd::pnpm::pnpm_versions().await.map_err(internal_error)?;
        json_text(&versions)
    }

    #[tool(
        name = "install_pnpm",
        description = "Install a pnpm version for one Node.js version."
    )]
    async fn install_pnpm(
        &self,
        Parameters(params): Parameters<InstallPnpmParams>,
    ) -> Result<String, McpError> {
        let path = cmd::pnpm::pnpm_install(params.node_version, params.pnpm_version)
            .await
            .map_err(internal_error)?;
        Ok(ok(format!("pnpm installed: {path}")))
    }

    /* ------------------------------- projects ------------------------------ */

    #[tool(
        name = "list_projects",
        description = "List projects managed by NVM Desktop, including paths, aliases and Node versions.",
        annotations(read_only_hint = true)
    )]
    async fn list_projects(&self) -> Result<String, McpError> {
        json_text(&current_projects().await.map_err(internal_error)?)
    }

    #[tool(
        name = "add_project",
        description = "Register an existing folder as a project."
    )]
    async fn add_project(
        &self,
        Parameters(params): Parameters<AddProjectParams>,
    ) -> Result<String, McpError> {
        let path = PathBuf::from(&params.path);
        if !path.is_dir() {
            return Err(internal_error(format!(
                "{} is not an existing directory",
                params.path
            )));
        }
        let name = path
            .file_name()
            .map(|part| part.to_string_lossy().to_string())
            .unwrap_or_else(|| params.path.clone());

        core::project::add_projects(vec![Project {
            active: true,
            name: name.clone(),
            alias: params.alias.clone(),
            path: params.path.clone(),
            version: None,
            create_at: None,
            update_at: None,
        }])
        .await
        .map_err(internal_error)?;

        if let Some(group) = params.group.filter(|value| !value.trim().is_empty()) {
            let mut groups = core::group::group_list().await.map_err(internal_error)?;
            if let Some(target) = groups.iter_mut().find(|item| item.name == group) {
                if !target.projects.iter().any(|item| item == &params.path) {
                    target.projects.push(params.path.clone());
                }
                core::group::update_groups(groups)
                    .await
                    .map_err(internal_error)?;
            }
        }

        Ok(ok(format!("Project added: {name}")))
    }

    #[tool(
        name = "update_project",
        description = "Rename a project, pin its Node version, archive it, or move it between groups."
    )]
    async fn update_project(
        &self,
        Parameters(params): Parameters<UpdateProjectParams>,
    ) -> Result<String, McpError> {
        let mut projects = current_projects().await.map_err(internal_error)?;
        let index = projects
            .iter()
            .position(|item| item.path == params.path)
            .ok_or_else(|| internal_error(format!("project not found: {}", params.path)))?;

        if let Some(alias) = &params.alias {
            projects[index].alias = Some(alias.clone());
        }
        if let Some(active) = params.active {
            projects[index].active = active;
        }
        if let Some(version) = params.version.as_ref().filter(|v| !v.trim().is_empty()) {
            projects[index].version = Some(version.clone());
            core::project::sync_project_version(PathBuf::from(&params.path), version)
                .await
                .map_err(internal_error)?;
        }

        save_projects(projects).await.map_err(internal_error)?;

        if let Some(group) = params.group {
            let mut groups = core::group::group_list().await.map_err(internal_error)?;
            for item in groups.iter_mut() {
                item.projects.retain(|path| path != &params.path);
            }
            if !group.trim().is_empty() {
                if let Some(target) = groups.iter_mut().find(|item| item.name == group) {
                    target.projects.push(params.path.clone());
                } else {
                    return Err(internal_error(format!("group not found: {group}")));
                }
            }
            core::group::update_groups(groups)
                .await
                .map_err(internal_error)?;
        }

        Ok(ok(format!("Project updated: {}", params.path)))
    }

    #[tool(
        name = "remove_project",
        description = "Remove a project from the NVM Desktop list. The folder and its version file are kept. Destructive: confirm first."
    )]
    async fn remove_project(
        &self,
        Parameters(params): Parameters<PathParams>,
    ) -> Result<String, McpError> {
        let mut projects = current_projects().await.map_err(internal_error)?;
        let before = projects.len();
        projects.retain(|item| item.path != params.path);
        if projects.len() == before {
            return Err(internal_error(format!(
                "project not found: {}",
                params.path
            )));
        }
        save_projects(projects).await.map_err(internal_error)?;
        Ok(ok(format!("Project removed: {}", params.path)))
    }

    #[tool(
        name = "sync_project_version",
        description = "Write a Node version into a project's .nvmdrc version file."
    )]
    async fn sync_project_version(
        &self,
        Parameters(params): Parameters<SyncProjectVersionParams>,
    ) -> Result<String, McpError> {
        let version = params.version.trim().to_string();
        if version.is_empty() {
            return Err(internal_error("version must not be empty"));
        }
        let status = core::project::sync_project_version(PathBuf::from(&params.path), &version)
            .await
            .map_err(internal_error)?;
        json_text(&json!({
            "path": params.path,
            "filename": Config::settings().await.data_arc().get_node_version_file(),
            "version": version,
            "status": status,
        }))
    }

    #[tool(
        name = "batch_set_project_version",
        description = "Pin the same Node version on several projects at once."
    )]
    async fn batch_set_project_version(
        &self,
        Parameters(params): Parameters<BatchVersionParams>,
    ) -> Result<String, McpError> {
        let version = params.version.trim().to_string();
        if version.is_empty() {
            return Err(internal_error("version must not be empty"));
        }
        let paths: Vec<PathBuf> = params.paths.iter().map(PathBuf::from).collect();
        core::project::batch_update_project_version(paths, &version)
            .await
            .map_err(internal_error)?;
        Ok(ok(format!(
            "Node {version} pinned on {} project(s)",
            params.paths.len()
        )))
    }

    #[tool(
        name = "project_scripts",
        description = "List the npm scripts declared in a project's package.json.",
        annotations(read_only_hint = true)
    )]
    async fn project_scripts(
        &self,
        Parameters(params): Parameters<PathParams>,
    ) -> Result<String, McpError> {
        let scripts = core::project::project_scripts(params.path)
            .await
            .map_err(internal_error)?;
        json_text(&scripts)
    }

    #[tool(
        name = "open_project",
        description = "Open a project in VS Code, WebStorm, or a terminal (optionally running a package.json script)."
    )]
    async fn open_project(
        &self,
        Parameters(params): Parameters<OpenProjectParams>,
    ) -> Result<String, McpError> {
        match params.target.trim().to_lowercase().as_str() {
            "vscode" | "code" => core::project::open_with_vscode(params.path.clone())
                .await
                .map_err(internal_error)?,
            "webstorm" => core::project::open_with_webstorm(params.path.clone())
                .await
                .map_err(internal_error)?,
            "terminal" | "shell" => {
                core::project::open_terminal(params.path.clone(), params.script.clone())
                    .map_err(internal_error)?
            }
            other => return Err(internal_error(format!("unknown target: {other}"))),
        }
        Ok(ok(format!("Opened {} with {}", params.path, params.target)))
    }

    /* -------------------------------- groups ------------------------------- */

    #[tool(
        name = "list_groups",
        description = "List version groups and the projects assigned to each group.",
        annotations(read_only_hint = true)
    )]
    async fn list_groups(&self) -> Result<String, McpError> {
        json_text(&core::group::group_list().await.map_err(internal_error)?)
    }

    #[tool(
        name = "save_group",
        description = "Create a group or update an existing one (description, Node version, project members)."
    )]
    async fn save_group(
        &self,
        Parameters(params): Parameters<SaveGroupParams>,
    ) -> Result<String, McpError> {
        let name = params.name.trim().to_string();
        if name.is_empty() {
            return Err(internal_error("group name must not be empty"));
        }
        if name.contains('/') || name.contains('\\') {
            return Err(internal_error("group name must not contain slashes"));
        }

        let mut groups = core::group::group_list().await.map_err(internal_error)?;
        match groups.iter_mut().find(|item| item.name == name) {
            Some(existing) => {
                if let Some(desc) = params.desc {
                    existing.desc = Some(desc);
                }
                if let Some(version) = params.version {
                    existing.version = Some(version);
                }
                if let Some(projects) = params.projects {
                    existing.projects = projects;
                }
            }
            None => groups.push(Group {
                name: name.clone(),
                desc: params.desc,
                version: params.version,
                projects: params.projects.unwrap_or_default(),
            }),
        }

        core::group::update_groups(groups)
            .await
            .map_err(internal_error)?;
        Ok(ok(format!("Group saved: {name}")))
    }

    #[tool(
        name = "delete_group",
        description = "Delete a version group. The projects themselves are kept. Destructive: confirm first."
    )]
    async fn delete_group(
        &self,
        Parameters(params): Parameters<NameParams>,
    ) -> Result<String, McpError> {
        let mut groups = core::group::group_list().await.map_err(internal_error)?;
        let before = groups.len();
        groups.retain(|item| item.name != params.name);
        if groups.len() == before {
            return Err(internal_error(format!("group not found: {}", params.name)));
        }
        core::group::update_groups(groups)
            .await
            .map_err(internal_error)?;
        Ok(ok(format!("Group deleted: {}", params.name)))
    }

    #[tool(
        name = "set_group_version",
        description = "Switch the Node version recorded for a group."
    )]
    async fn set_group_version(
        &self,
        Parameters(params): Parameters<GroupVersionParams>,
    ) -> Result<String, McpError> {
        core::group::update_group_version(params.name.clone(), params.version.clone())
            .await
            .map_err(internal_error)?;
        Ok(ok(format!(
            "Group {} now uses Node {}",
            params.name, params.version
        )))
    }

    /* ------------------------------- settings ------------------------------ */

    #[tool(
        name = "get_settings",
        description = "Get every tunable setting: colour mode, language, navigation, window size, shortcut, autostart, mirror, proxy, API bases, install directory and the appearance block (base colour / accent / radius / background / opacity / blur). Secrets are never returned.",
        annotations(read_only_hint = true)
    )]
    async fn get_settings(&self) -> Result<String, McpError> {
        // 用户可能在 GUI 里刚改过，读之前先对一次盘
        core::setting::refresh_from_disk().await;
        let settings = Config::settings().await.data_arc();
        json_text(&json!({
            "theme": settings.theme,
            "locale": settings.locale,
            "navPosition": settings.get_nav_position(),
            "closer": settings.get_closer(),
            "coder": settings.coder,
            "shortcut": settings.get_shortcut(),
            "enableAutostart": settings.get_enable_autostart(),
            "enableSilentStart": settings.enable_silent_start,
            "windowWidth": settings.get_window_width(),
            "windowHeight": settings.get_window_height(),
            "directory": settings.get_directory(),
            "nodeVersionFile": settings.get_node_version_file(),
            "mirror": settings.get_mirror(),
            "jdkApi": settings.get_jdk_api(),
            "githubApi": settings.get_github_api(),
            "giteeApi": settings.get_gitee_api(),
            "gitlabApi": settings.get_gitlab_api(),
            "clonePrefix": settings.get_clone_prefix(),
            "proxy": settings.proxy,
            "noProxy": settings.no_proxy,
            "embedServerPort": settings.embed_server_port,
            "appearance": settings.ui,
        }))
    }

    #[tool(
        name = "update_settings",
        description = "Change any setting, including appearance (base colour, accent, corner radius, background video, panel/card opacity, blur). Appearance, shortcut and autostart are saved immediately and take effect the next time the window starts; everything else applies as soon as the GUI reads it back."
    )]
    async fn update_settings(
        &self,
        Parameters(params): Parameters<UpdateSettingsParams>,
    ) -> Result<String, McpError> {
        let theme = pick("theme", params.theme, &["system", "light", "dark"])?;
        let locale = pick("locale", params.locale, &["zh-CN", "en", "pl"])?;
        let nav_position = pick(
            "nav_position",
            params.nav_position,
            &["left", "right", "top", "bottom"],
        )?;
        let closer = pick("closer", params.closer, &["minimize", "close"])?;

        let directory = match params.directory {
            Some(raw) if !raw.trim().is_empty() => {
                let path = PathBuf::from(raw.trim());
                if !path.is_absolute() {
                    return Err(internal_error(format!(
                        "directory must be absolute: {}",
                        raw.trim()
                    )));
                }
                if !path.is_dir() {
                    return Err(internal_error(format!(
                        "directory does not exist: {}",
                        path.display()
                    )));
                }
                Some(path.to_string_lossy().to_string())
            }
            _ => None,
        };

        /* appearance: stored with a timestamp so the window can tell whether
        the AI edit is newer than what it already applied */
        let mut ui = UiPreferences::default();
        let mut ui_touched = false;
        if let Some(color) = pick("ui_base_color", params.ui_base_color, BASE_COLORS)? {
            ui.base_color = Some(color);
            ui_touched = true;
        }
        if let Some(accent) = pick("ui_accent", params.ui_accent, ACCENTS)? {
            ui.theme = Some(accent);
            ui_touched = true;
        }
        if let Some(raw) = params.ui_radius.filter(|value| !value.trim().is_empty()) {
            match radius_value(&raw) {
                Some(radius) => {
                    ui.radius = Some(radius);
                    ui_touched = true;
                }
                None => {
                    return Err(internal_error(format!(
                        "invalid ui_radius `{raw}`; use default, none, small, medium or large"
                    )));
                }
            }
        }
        if let Some(enabled) = params.background_enabled {
            ui.background_enabled = Some(enabled);
            ui_touched = true;
        }
        if let Some(alpha) = params.panel_alpha {
            ui.panel_alpha = Some(alpha.min(100));
            ui_touched = true;
        }
        if let Some(alpha) = params.card_alpha {
            ui.card_alpha = Some(alpha.min(100));
            ui_touched = true;
        }
        if let Some(blur) = params.blur {
            ui.blur = Some(blur.min(60));
            ui_touched = true;
        }
        if ui_touched {
            ui.updated_at = Some(now_millis());
        }

        /* proxy is a nested object in the config, so merge instead of replace */
        let proxy = if params.proxy_enabled.is_some()
            || params.proxy_ip.is_some()
            || params.proxy_port.is_some()
        {
            let mut current = Config::settings()
                .await
                .data_arc()
                .proxy
                .clone()
                .unwrap_or_default();
            if let Some(enabled) = params.proxy_enabled {
                current.enabled = enabled;
            }
            if let Some(ip) = params.proxy_ip.filter(|value| !value.trim().is_empty()) {
                current.ip = ip.trim().to_string();
            }
            if let Some(port) = params.proxy_port.filter(|value| !value.trim().is_empty()) {
                current.port = port.trim().to_string();
            }
            Some(current)
        } else {
            None
        };

        let text = |value: Option<String>| {
            value
                .map(|item| item.trim().to_string())
                .filter(|item| !item.is_empty())
        };

        let patch = ISettings {
            theme,
            locale,
            nav_position,
            closer,
            coder: text(params.coder),
            mirror: text(params.mirror),
            jdk_api: text(params.jdk_api),
            github_api: text(params.github_api),
            gitee_api: text(params.gitee_api),
            gitlab_api: text(params.gitlab_api),
            clone_prefix: params.clone_prefix.map(|value| value.trim().to_string()),
            proxy,
            no_proxy: params.no_proxy,
            node_version_file: text(params.node_version_file),
            embed_server_port: params.embed_server_port,
            enable_silent_start: params.enable_silent_start,
            enable_autostart: params.enable_autostart,
            // empty string is meaningful here: it unregisters the shortcut
            shortcut: params.shortcut.map(|value| value.trim().to_string()),
            window_width: params.window_width.map(|value| value.clamp(320.0, 2000.0)),
            window_height: params.window_height.map(|value| value.clamp(320.0, 2000.0)),
            directory,
            ui: ui_touched.then_some(ui),
            ..ISettings::default()
        };

        let changed: Vec<String> = serde_json::to_value(&patch)
            .map_err(internal_error)?
            .as_object()
            .map(|object| {
                object
                    .iter()
                    .filter(|(_, value)| !value.is_null())
                    .map(|(key, _)| key.clone())
                    .collect()
            })
            .unwrap_or_default();

        if changed.is_empty() {
            return Err(internal_error("no setting was provided"));
        }

        core::setting::patch_settings(&patch, true)
            .await
            .map_err(internal_error)?;

        json_text(&json!({
            "ok": true,
            "changed": changed,
            "apply": {
                "written": "所有值已写入 ~/.nvmd/setting.json",
                "immediate": ["locale", "theme", "nav_position", "ui 外观（配色/圆角/透明度/模糊）", "window size", "shortcut", "enable_autostart", "install directory"],
                "nextLaunch": ["embed_server_port"],
                "note": "界面进程每秒对一次账，约 1 秒内自动应用：语言、明暗、导航、配色外观、窗口尺寸、快捷键、开机自启、安装目录都不用重启，也不用用户收起面板。只有嵌入服务端口需要重启 NVM Desktop 才能重新监听。"
            }
        }))
    }

    #[tool(
        name = "export_configuration",
        description = "Export settings and/or projects+groups to a JSON file at an absolute path."
    )]
    async fn export_configuration(
        &self,
        Parameters(params): Parameters<ExportParams>,
    ) -> Result<String, McpError> {
        let payload = json!({
            "setting": params.setting.unwrap_or(true),
            "projects": params.projects.unwrap_or(true),
        });
        let configuration: core::configuration::ConfigurationExport =
            serde_json::from_value(payload).map_err(internal_error)?;
        core::configuration::configuration_export(
            PathBuf::from(&params.output_path),
            configuration,
        )
        .await
        .map_err(internal_error)?;
        Ok(ok(format!(
            "Configuration exported to {}",
            params.output_path
        )))
    }

    /* -------------------------------- memos -------------------------------- */

    #[tool(
        name = "list_memos",
        description = "List NVM Desktop memo files, newest first.",
        annotations(read_only_hint = true)
    )]
    async fn list_memos(&self) -> Result<String, McpError> {
        json_text(&cmd::memo::memo_list().map_err(internal_error)?)
    }

    #[tool(
        name = "read_memo",
        description = "Read a NVM Desktop memo by name.",
        annotations(read_only_hint = true)
    )]
    async fn read_memo(
        &self,
        Parameters(params): Parameters<NameParams>,
    ) -> Result<String, McpError> {
        cmd::memo::memo_read(params.name).map_err(internal_error)
    }

    #[tool(
        name = "save_memo",
        description = "Create or overwrite a NVM Desktop memo by name."
    )]
    async fn save_memo(
        &self,
        Parameters(params): Parameters<SaveMemoParams>,
    ) -> Result<String, McpError> {
        let name = cmd::memo::memo_save(params.name, params.content).map_err(internal_error)?;
        Ok(ok(format!("Memo saved: {name}")))
    }

    #[tool(name = "rename_memo", description = "Rename a memo file.")]
    async fn rename_memo(
        &self,
        Parameters(params): Parameters<RenameParams>,
    ) -> Result<String, McpError> {
        let name = cmd::memo::memo_rename(params.name, params.new_name).map_err(internal_error)?;
        Ok(ok(format!("Memo renamed: {name}")))
    }

    #[tool(
        name = "delete_memo",
        description = "Delete a memo. Destructive: confirm with the user first."
    )]
    async fn delete_memo(
        &self,
        Parameters(params): Parameters<NameParams>,
    ) -> Result<String, McpError> {
        cmd::memo::memo_delete(params.name.clone()).map_err(internal_error)?;
        Ok(ok(format!("Memo deleted: {}", params.name)))
    }

    /* ------------------------------- bookmarks ----------------------------- */

    #[tool(
        name = "list_bookmarks",
        description = "List saved bookmarks (favourites), including pinned state and order.",
        annotations(read_only_hint = true)
    )]
    async fn list_bookmarks(&self) -> Result<String, McpError> {
        json_text(&cmd::bookmark::bookmark_list().map_err(internal_error)?)
    }

    #[tool(
        name = "save_bookmark",
        description = "Create a bookmark, or update one when an id is given."
    )]
    async fn save_bookmark(
        &self,
        Parameters(params): Parameters<SaveBookmarkParams>,
    ) -> Result<String, McpError> {
        if params.url.trim().is_empty() {
            return Err(internal_error("url must not be empty"));
        }
        let item = cmd::bookmark::Bookmark {
            id: params.id.unwrap_or_default(),
            title: params.title,
            url: params.url,
            icon: params.icon.unwrap_or_default(),
            icon_type: params.icon_type.unwrap_or_default(),
            color: params.color.unwrap_or_default(),
            icon_text: params.icon_text.unwrap_or_default(),
            folder: params.folder.unwrap_or_default(),
            pinned: params.pinned.unwrap_or(false),
            sort: params.sort.unwrap_or(0),
            created: 0,
        };
        let list = cmd::bookmark::bookmark_upsert(item).map_err(internal_error)?;
        Ok(ok(format!("Bookmark saved, {} total", list.len())))
    }

    #[tool(
        name = "delete_bookmark",
        description = "Delete one bookmark by id. Destructive: confirm first."
    )]
    async fn delete_bookmark(
        &self,
        Parameters(params): Parameters<IdParams>,
    ) -> Result<String, McpError> {
        let list = cmd::bookmark::bookmark_delete(params.id).map_err(internal_error)?;
        Ok(ok(format!("Bookmark deleted, {} left", list.len())))
    }

    #[tool(
        name = "reorder_bookmarks",
        description = "Reorder bookmarks by an explicit id list."
    )]
    async fn reorder_bookmarks(
        &self,
        Parameters(params): Parameters<IdsParams>,
    ) -> Result<String, McpError> {
        let list = cmd::bookmark::bookmark_reorder(params.ids).map_err(internal_error)?;
        Ok(ok(format!("Bookmarks reordered, {} total", list.len())))
    }

    /* -------------------------------- launcher ----------------------------- */

    #[tool(
        name = "search_launcher",
        description = "Search local applications and documents with the NVM Desktop launcher index.",
        annotations(read_only_hint = true)
    )]
    async fn search_launcher(
        &self,
        Parameters(params): Parameters<QueryParams>,
    ) -> Result<String, McpError> {
        let hits = cmd::launcher::launcher_search(params.query).map_err(internal_error)?;
        // 图标是 base64 PNG，回给模型只会撑爆上下文，这里只留路径和元信息
        let items: Vec<_> = hits
            .iter()
            .map(|hit| {
                serde_json::json!({
                    "name": hit.name,
                    "path": hit.path,
                    "kind": hit.kind,
                    "ext": hit.ext,
                    "count": hit.count,
                    "pinned": hit.pinned,
                })
            })
            .collect();
        json_text(&items)
    }

    #[tool(
        name = "open_path",
        description = "Open a file, folder or application by absolute path."
    )]
    async fn open_path(
        &self,
        Parameters(params): Parameters<PathParams>,
    ) -> Result<String, McpError> {
        core::app::open_dir(params.path.clone()).map_err(internal_error)?;
        Ok(ok(format!("Opened {}", params.path)))
    }

    /* ---------------------------------- git -------------------------------- */

    #[tool(
        name = "git_status",
        description = "Check whether a usable git binary exists and report its version.",
        annotations(read_only_hint = true)
    )]
    async fn git_status(&self) -> Result<String, McpError> {
        json_text(&core::git::detect().await)
    }

    #[tool(
        name = "git_config",
        description = "Read the workspace root, configured git accounts (no secrets) and the default account.",
        annotations(read_only_hint = true)
    )]
    async fn git_config(&self) -> Result<String, McpError> {
        json_text(&core::git::load_config().await)
    }

    #[tool(
        name = "git_set_root",
        description = "Change the shared workspace root folder."
    )]
    async fn git_set_root(
        &self,
        Parameters(params): Parameters<PathParams>,
    ) -> Result<String, McpError> {
        let config = core::git::set_root(params.path.clone())
            .await
            .map_err(internal_error)?;
        json_text(&config)
    }

    #[tool(
        name = "git_save_account",
        description = "Create or update a git host account. The token is stored in the OS credential store, never in the config file."
    )]
    async fn git_save_account(
        &self,
        Parameters(params): Parameters<GitAccountParams>,
    ) -> Result<String, McpError> {
        let account = core::git::GitAccount {
            id: params.id.unwrap_or_default(),
            host: params.host,
            username: params.username,
            label: params.label,
            provider: params.provider,
        };
        let config = core::git::save_account(account, params.password)
            .await
            .map_err(internal_error)?;
        json_text(&config)
    }

    #[tool(
        name = "git_delete_account",
        description = "Delete a git account. Destructive: confirm first."
    )]
    async fn git_delete_account(
        &self,
        Parameters(params): Parameters<IdParams>,
    ) -> Result<String, McpError> {
        let config = core::git::delete_account(params.id)
            .await
            .map_err(internal_error)?;
        json_text(&config)
    }

    #[tool(
        name = "git_set_default_account",
        description = "Set the fallback git account."
    )]
    async fn git_set_default_account(
        &self,
        Parameters(params): Parameters<IdParams>,
    ) -> Result<String, McpError> {
        let config = core::git::set_default_account(params.id)
            .await
            .map_err(internal_error)?;
        json_text(&config)
    }

    #[tool(
        name = "git_list_workspace",
        description = "List repositories already cloned into the workspace.",
        annotations(read_only_hint = true)
    )]
    async fn git_list_workspace(&self) -> Result<String, McpError> {
        let entries = core::git::list_workspace().await.map_err(internal_error)?;
        json_text(&entries)
    }

    #[tool(
        name = "git_remote_repos",
        description = "List repositories available on an account's host (GitHub / Gitee / GitLab).",
        annotations(read_only_hint = true)
    )]
    async fn git_remote_repos(
        &self,
        Parameters(params): Parameters<RemoteRepoParams>,
    ) -> Result<String, McpError> {
        let repos = core::git::list_remote_repos(params.account_id)
            .await
            .map_err(internal_error)?;
        json_text(&repos)
    }

    #[tool(
        name = "git_clone",
        description = "Clone a repository into the workspace and register it."
    )]
    async fn git_clone(
        &self,
        Parameters(params): Parameters<GitCloneParams>,
    ) -> Result<String, McpError> {
        let cloned =
            core::git::clone_repo(params.url, params.alias, params.root, params.account_id)
                .await
                .map_err(internal_error)?;
        json_text(&cloned)
    }

    #[tool(
        name = "git_remove_workspace",
        description = "Unregister a cloned repository and move its folder to the recycle bin. Destructive: confirm first."
    )]
    async fn git_remove_workspace(
        &self,
        Parameters(params): Parameters<PathParams>,
    ) -> Result<String, McpError> {
        core::git::remove_workspace(params.path.clone())
            .await
            .map_err(internal_error)?;
        Ok(ok(format!("Workspace entry removed: {}", params.path)))
    }

    /* -------------------------------- novels ------------------------------- */

    #[tool(
        name = "list_novels",
        description = "List books on the txt reader shelf with their reading progress.",
        annotations(read_only_hint = true)
    )]
    async fn list_novels(&self) -> Result<String, McpError> {
        let items = cmd::novel::novel_list().await.map_err(internal_error)?;
        json_text(&items)
    }

    #[tool(
        name = "novel_chapters",
        description = "List chapter titles and per-chapter progress for a book.",
        annotations(read_only_hint = true)
    )]
    async fn novel_chapters(
        &self,
        Parameters(params): Parameters<PathParams>,
    ) -> Result<String, McpError> {
        let chapters = cmd::novel::novel_chapters(params.path)
            .await
            .map_err(internal_error)?;
        json_text(&chapters)
    }

    #[tool(
        name = "read_novel_chapter",
        description = "Read one chapter body by index.",
        annotations(read_only_hint = true)
    )]
    async fn read_novel_chapter(
        &self,
        Parameters(params): Parameters<NovelChapterParams>,
    ) -> Result<String, McpError> {
        let chapter = cmd::novel::novel_chapter(params.path, params.index)
            .await
            .map_err(internal_error)?;
        json_text(&chapter)
    }

    #[tool(
        name = "set_novel_progress",
        description = "Store the reading position of a chapter."
    )]
    async fn set_novel_progress(
        &self,
        Parameters(params): Parameters<NovelProgressParams>,
    ) -> Result<String, McpError> {
        cmd::novel::novel_progress_set(params.path.clone(), params.index, params.percent)
            .await
            .map_err(internal_error)?;
        Ok(ok(format!(
            "Progress saved for {} chapter {}",
            params.path, params.index
        )))
    }

    #[tool(
        name = "remove_novel",
        description = "Remove a book from the shelf; the txt file stays on disk. Destructive: confirm first."
    )]
    async fn remove_novel(
        &self,
        Parameters(params): Parameters<PathParams>,
    ) -> Result<String, McpError> {
        cmd::novel::novel_remove(params.path.clone())
            .await
            .map_err(internal_error)?;
        Ok(ok(format!("Novel removed from shelf: {}", params.path)))
    }

    /* ---------------------------------- jdk -------------------------------- */

    #[tool(
        name = "list_jdk_versions",
        description = "List Oracle / OpenJDK releases. `fetch` refreshes the remote catalog.",
        annotations(read_only_hint = true)
    )]
    async fn list_jdk_versions(
        &self,
        Parameters(params): Parameters<FetchParams>,
    ) -> Result<String, McpError> {
        let items = cmd::jdk::jdk_version_list(params.fetch.unwrap_or(false))
            .await
            .map_err(internal_error)?;
        json_text(&items)
    }

    #[tool(
        name = "list_jdk_downloaded",
        description = "List JDK archives already downloaded locally.",
        annotations(read_only_hint = true)
    )]
    async fn list_jdk_downloaded(&self) -> Result<String, McpError> {
        let items = cmd::jdk::jdk_downloaded().await.map_err(internal_error)?;
        json_text(&items)
    }

    #[tool(
        name = "jdk_download_dir",
        description = "Return the local folder where JDK archives are stored.",
        annotations(read_only_hint = true)
    )]
    async fn jdk_download_dir(&self) -> Result<String, McpError> {
        let dir = cmd::jdk::jdk_download_dir().map_err(internal_error)?;
        Ok(ok(dir))
    }

    #[tool(
        name = "download_jdk",
        description = "Download one JDK archive to the local JDK folder."
    )]
    async fn download_jdk(
        &self,
        Parameters(params): Parameters<JdkDownloadParams>,
    ) -> Result<String, McpError> {
        cmd::jdk::jdk_download(
            params.url,
            params.filename.clone(),
            params.total.unwrap_or(0),
        )
        .await
        .map_err(internal_error)?;
        Ok(ok(format!("JDK downloaded: {}", params.filename)))
    }

    /* ------------------------------ backgrounds ---------------------------- */

    #[tool(
        name = "list_background_videos",
        description = "List wallpaper background videos provided by the remote catalog.",
        annotations(read_only_hint = true)
    )]
    async fn list_background_videos(&self) -> Result<String, McpError> {
        let videos = cmd::background::background_video_list(None)
            .await
            .map_err(internal_error)?;
        json_text(&videos)
    }

    #[tool(
        name = "download_background_video",
        description = "Download one background video locally."
    )]
    async fn download_background_video(
        &self,
        Parameters(params): Parameters<VideoParams>,
    ) -> Result<String, McpError> {
        let path = cmd::background::background_video_download(params.id, params.src)
            .await
            .map_err(internal_error)?;
        Ok(ok(path))
    }

    /* ---------------------------------- app -------------------------------- */

    #[tool(
        name = "get_system_theme",
        description = "Read the current OS theme (`light` or `dark`).",
        annotations(read_only_hint = true)
    )]
    async fn get_system_theme(&self) -> Result<String, McpError> {
        let theme = core::app::get_system_theme().map_err(internal_error)?;
        Ok(ok(theme))
    }

    #[tool(
        name = "open_env_variables",
        description = "Open the Windows environment variables editor (no-op on macOS/Linux)."
    )]
    async fn open_env_variables(&self) -> Result<String, McpError> {
        core::app::open_env_variables().map_err(internal_error)?;
        Ok(ok("Environment variables dialog opened"))
    }
}

/* ------------------------------ instructions ----------------------------- */

const GUIDE_HEAD: &str = r#"# NVM Desktop MCP Server

你现在连接的是用户本机的 NVM Desktop：Windows / macOS 上的 Node 版本管理器 + 开发者工具箱。
下面这些工具就是它界面的全部能力，读写都直接落到本机数据目录，没有端口、没有云端、不经过网络。

## 一、首次连接先做这三步

1. 先调用 `nvm_status`，拿到当前 Node 版本、已装版本数、项目 / 分组 / 备忘录数量、安装目录。
2. 用户问「你能干什么 / 都有什么功能 / 有什么活能交给你」时，调用 `nvm_capabilities`：它返回能力清单（canDo）、任务配方（recipes）、每个配置项的可选值（configSurface）和示例问法。
3. 第一次回答必须带读到的真实数据，例如「你现在用 Node 20.13.1，8 个项目里有 3 个还钉在 18.x，主题是深色」。不要给通用介绍，也不要复述本文。

## 二、本次连接的环境快照

"#;

const GUIDE_TAIL: &str = r#"
（快照只是开场提示。任何与工具返回不一致的地方，一律以工具返回为准。）

## 三、按意图找工具

| 用户想做的事 | 调用顺序 |
| --- | --- |
| 看当前环境 / 有哪些版本 | `list_node_versions` →（可选）`list_projects`、`list_groups` |
| 切换 Node 版本 | `list_node_versions` 确认已安装 → `set_current_node` |
| 装一个新版本并设为默认 | `list_node_versions` 取可用版本 → `install_node` → `set_current_node` |
| 卸载版本 | `list_node_versions` → 确认 → `uninstall_node` |
| 给某个版本装 pnpm | `list_pnpm_versions` → `install_pnpm` |
| 项目升到同一版本 | `list_projects` → `batch_set_project_version`（会写项目里的版本文件） |
| 项目改名 / 归档 / 换分组 | `list_projects` → `update_project` |
| 登记新项目 | `add_project`（目录必须已存在） |
| 整理版本分组 | `list_groups` → `save_group` / `set_group_version` |
| 打开项目 | `open_project`（`vscode` / `webstorm` / `terminal`，可带脚本名） |
| 看项目有哪些脚本 | `project_scripts` |
| 改主题 / 配色 / 背景 / 透明度 | `get_settings` → `update_settings` |
| 改语言 / 导航 / 窗口尺寸 / 快捷键 / 自启 | `update_settings` |
| 记工作记录 | `save_memo`（同名覆盖，先 `read_memo` 更稳） |
| 整理收藏夹 | `list_bookmarks` → `save_bookmark` / `delete_bookmark` → `reorder_bookmarks` |
| 克隆远端仓库 | `git_status` → `git_config` → `git_remote_repos` → `git_clone` |
| 找本机软件 / 文件 | `search_launcher` → `open_path` |
| 备份配置 | `export_configuration`（给绝对路径） |

## 四、可配置项（全部走 `update_settings`）

- 明暗：`theme` = `system` / `light` / `dark`
- 语言：`locale` = `zh-CN` / `en` / `pl`
- 导航位置：`nav_position` = `left` / `right` / `top` / `bottom`
- 关闭按钮：`closer` = `minimize` / `close`
- 基础色：`ui_base_color`（neutral、stone、zinc、mauve、olive、mist、taupe、claude、clean_slate、corporate、marvel、nature、pastel_dreams、perplexity、summer、vs_code）
- 强调色：`ui_accent`（amber、blue、cyan、emerald、fuchsia、green、indigo、lime、orange、pink、purple、red、rose、sky、teal、violet、yellow）
- 圆角：`ui_radius` = `default` / `none` / `small` / `medium` / `large`
- 背景与玻璃：`background_enabled`、`panel_alpha`（0-100）、`card_alpha`（0-100）、`blur`（0-60）
- 窗口：`window_width` / `window_height`（320-2000）
- 网络：`mirror`、`proxy_enabled`、`proxy_ip`、`proxy_port`、`no_proxy`、`jdk_api`、`github_api`、`gitee_api`、`gitlab_api`、`clone_prefix`
- 其他：`node_version_file`、`embed_server_port`、`enable_silent_start`、`enable_autostart`、`shortcut`、`directory`

生效时机分两档，改完说清楚即可：

- **约 1 秒内自动生效（除端口外全部）**：`theme`、`locale`、`nav_position`、`closer`、`coder`、`ui_*`、`background_enabled`、`panel_alpha`、`card_alpha`、`blur`、`window_width`、`window_height`、`shortcut`、`enable_autostart`、`directory`。界面进程每秒对比一次 `setting.json` 的修改时间，变了就整份重读并重画；换安装目录还会就地重读已安装版本，用户不用重启，也不用收起/唤出面板。
- **必须重启 NVM Desktop**：`embed_server_port`——嵌入服务只在本进程启动时监听一次，要换端口只能重启。

网络配置（`mirror`、`proxy`、各 API）下一次下载/请求就生效。除非属于第二档，否则不要说「需要重启」。

`ui_accent` 是强调色（主按钮、选中态），`theme` 是明暗模式，两个不要混。

## 五、规则

1. 路径一律用绝对路径；版本号写完整（`20.13.1`，不是 `20`）。
2. 写入立即持久化到本机数据目录，**没有撤销**。改之前先说清楚会改什么。
3. 破坏性工具必须先确认：`uninstall_node`、`remove_project`、`delete_group`、`delete_memo`、`delete_bookmark`、`git_remove_workspace`、`remove_novel`、`git_delete_account`。
4. 不要猜项目、分组、版本是否存在，先用 `list_*` 查。
5. 工具报错就照实转述错误信息，不要编造成功结果。
6. 安装 Node、克隆仓库会真的下载磁盘数据，可能耗时几十秒到几分钟，调用前告知用户。
7. 回答语言跟随用户：中文提问就用中文，英文提问就用英文。
8. 结果要给具体值（版本号、数量、路径），不要只说「已完成」。

## 六、做不到的事

- 不能点击、最小化、截图窗口，也不能模拟界面操作。
- 背景视频只能列出目录、下载到本地，以及开关；具体选哪一支要在界面里点。
- 读取不到 webview 的其它本地状态（如侧栏展开状态）。
"#;

fn read_json(path: &std::path::Path) -> Option<serde_json::Value> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
}

fn count_of(value: &serde_json::Value) -> usize {
    value
        .get("list")
        .and_then(|list| list.as_array())
        .map(|list| list.len())
        .unwrap_or_default()
}

/// Live environment summary injected into the first-connection instructions.
/// All reads are synchronous and non-fatal: a missing file just drops a line.
fn snapshot() -> String {
    use crate::utils::dirs;

    let mut lines = vec![format!(
        "- 平台：{} / {}；NVM Desktop {}",
        std::env::consts::OS,
        std::env::consts::ARCH,
        env!("CARGO_PKG_VERSION")
    )];

    if let Ok(home) = dirs::nvmd_home_dir() {
        lines.push(format!("- 数据目录：{}", home.display()));
    }

    if let Ok(path) = dirs::default_version_path() {
        let current = std::fs::read_to_string(path)
            .map(|text| text.trim().to_string())
            .unwrap_or_default();
        lines.push(format!(
            "- 当前 Node：{}",
            if current.is_empty() {
                "未设置"
            } else {
                current.as_str()
            }
        ));
    }

    if let Ok(path) = dirs::projects_path() {
        if let Some(value) = read_json(&path) {
            lines.push(format!("- 已登记项目：{} 个", count_of(&value)));
        }
    }

    if let Ok(path) = dirs::groups_path() {
        if let Some(value) = read_json(&path) {
            lines.push(format!("- 版本分组：{} 个", count_of(&value)));
        }
    }

    if let Ok(memos) = cmd::memo::memo_list() {
        lines.push(format!("- 备忘录：{} 条", memos.len()));
    }

    if let Ok(path) = dirs::settings_path() {
        if let Some(value) = read_json(&path) {
            let field = |key: &str| {
                value
                    .get(key)
                    .and_then(|item| item.as_str())
                    .unwrap_or("未设置")
                    .to_string()
            };
            lines.push(format!(
                "- 明暗主题：{}；语言：{}；导航：{}",
                field("theme"),
                field("locale"),
                field("nav_position")
            ));
            lines.push(format!(
                "- 安装目录：{}；镜像：{}",
                field("directory"),
                field("mirror")
            ));
            if let Some(ui) = value.get("ui").filter(|item| !item.is_null()) {
                lines.push(format!(
                    "- 界面配色：基础色 {}，强调色 {}，圆角 {}",
                    ui.get("base_color")
                        .and_then(|item| item.as_str())
                        .unwrap_or("默认"),
                    ui.get("theme")
                        .and_then(|item| item.as_str())
                        .unwrap_or("默认"),
                    ui.get("radius")
                        .and_then(|item| item.as_str())
                        .unwrap_or("默认")
                ));
            }
        }
    }

    lines.join("\n")
}

fn instructions() -> String {
    format!("{GUIDE_HEAD}{}\n{GUIDE_TAIL}", snapshot())
}

#[tool_handler]
impl ServerHandler for NvmDesktopMcp {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new(
                "nvm-desktop",
                env!("CARGO_PKG_VERSION"),
            ))
            .with_instructions(instructions())
    }
}

pub fn run() -> Result<()> {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()?;

    runtime.block_on(async {
        let service = NvmDesktopMcp.serve(stdio()).await?;
        service.waiting().await?;
        Ok(())
    })
}
