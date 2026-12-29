import { invoke } from '@tauri-apps/api/core';
import { SystemTheme } from '@/types';

/**
 * @description: 搜索系统已安装程序与常见文档（程序优先、文档为辅）
 */
export function launcherSearch(query: string) {
  return invoke<Nvmd.LauncherHit[]>('launcher_search', { query });
}

/**
 * @description: 用系统默认方式打开程序/快捷方式/文档
 */
export function launcherOpen(path: string) {
  return invoke<void>('launcher_open', { path });
}

/**
 * @description: 收起面板（带退场动画）。打开外部程序前调用，别让置顶面板压住新窗口
 */
export function hidePanel() {
  return invoke<void>('hide_panel');
}

/**
 * @description: 常用软件（按置顶 + 打开次数排序）与面板内快捷键开关
 * @param {number} limit 0 表示不限
 */
export function launcherOverview(limit = 0) {
  return invoke<Nvmd.LauncherOverview>('launcher_overview', { limit });
}

/**
 * @description: 置顶 / 取消置顶
 */
export function launcherPin(path: string, pinned: boolean) {
  return invoke<void>('launcher_pin', { path, pinned });
}

/**
 * @description: 设置某条程序的面板内快捷键；传空串清除
 */
export function launcherSetShortcut(path: string, keys: string) {
  return invoke<void>('launcher_set_shortcut', { path, keys });
}

/**
 * @description: 面板内快捷键总开关
 */
export function launcherSetHotkeys(enabled: boolean) {
  return invoke<void>('launcher_set_hotkeys', { enabled });
}

/**
 * @description: 面板外（全局）快捷键开关
 * @return 没能注册上的组合键，通常是被别的程序占用
 */
export function launcherSetGlobalHotkeys(enabled: boolean) {
  return invoke<string[]>('launcher_set_global_hotkeys', { enabled });
}

/**
 * @description: Get app settings data
 * @return {Promise<Nvmd.Setting>} Promise-Nvmd.Setting
 */
export async function getSettings() {
  return invoke<Nvmd.Setting>('read_settings');
}

/**
 * @description: Update app settings data
 * @param {Nvmd.Setting} payload app settings data
 * @return {Promise<void>} Promise-void
 */
export async function updateSettings(payload: Nvmd.Setting) {
  return invoke<void>('update_settings', { payload });
}

/**
 * @description: Get current data directory and the built-in default
 */
export async function getDataDirInfo() {
  return invoke<Nvmd.DataDirInfo>('get_data_dir_info');
}

/**
 * @description: Move the data root to a new (ASCII-only) directory
 */
export async function setDataDir(target: string) {
  return invoke<Nvmd.DataDirInfo>('set_data_dir', { target });
}

/**
 * @description: Reset the data root back to the built-in default
 */
export async function resetDataDir() {
  return invoke<Nvmd.DataDirInfo>('reset_data_dir');
}

/**
 * @description: Get the current global node version
 * @param {boolean} fetch whether to read the latest value from the file
 * @return {Promise<string>} node version
 */
export function vCurrent(fetch: boolean = false) {
  return invoke<string>('current', { fetch });
}

/**
 * @description: Set the globally effective node version
 * @param {string} version node version number
 * @return {Promise<void>}	Promise-void
 */
export function vSetCurrent(version: string) {
  return invoke<void>('set_current', { version });
}

/**
 * @description: Get a list of all officially released versions of node
 * @param {boolean} fetch Whether to pull new data from remote services
 * @return {Promise<Nvmd.Versions>}	List of all officially released versions of node
 */
export async function versionList(fetch: boolean = false) {
  const list = await invoke<Nvmd.Versions | null>('version_list', { fetch });
  // 后端安装校验只认 x.y.z 三段纯数字；预发布版（如 v27.0.0-alpha.0.2.0）
  // 点了必报 Invalid version or architecture，直接不展示
  return (Array.isArray(list) ? list : []).filter((item) =>
    /^\d+\.\d+\.\d+$/.test(String(item.version).replace(/^v/, '')),
  );
}

/**
 * @description: Get a list of installed nodes
 * @param {boolean} fetch Whether to read the latest data
 * @return {Promise<Array<string>>} An array containing the node version number
 */
export function installedList(fetch: boolean = false) {
  return invoke<Array<string>>('installed_list', { fetch, tray: false });
}

/**
 * @description: Get a list of installed nodes & refresh tray
 * @param {boolean} need_refresh_tray Whether to refresh tray
 * @return {Promise<Array<string>>} An array containing the node version number
 */
export function installedListWithTray(need_refresh_tray: boolean = false) {
  return invoke<Array<string>>('installed_list', {
    fetch: true,
    tray: need_refresh_tray,
  });
}

/**
 * @description: Download Node
 * @param {string} version node version
 * @param {string} arch	node architecture
 * @return {Promise<string>}	The file path where the downloaded node is saved
 */
export function installNode(version: string, arch?: string) {
  return invoke<string>('install_node', { version, arch });
}

/**
 * @description: Cancel the task of downloading node
 * @return {Promise<void>} Promise-void
 */
export function installNodeCancel() {
  return invoke<void>('install_node_cancel');
}

/**
 * @description: Installed global pnpm versions keyed by Node version
 */
export function pnpmVersions() {
  return invoke<Record<string, string>>('pnpm_versions');
}

/**
 * @description: Install global pnpm into one installed Node version
 */
export function pnpmInstall(version: string, pnpmVersion: string) {
  return invoke<string>('pnpm_install', { version, pnpmVersion });
}

/**
 * @description	uninstall node
 * @param {string} version version number
 * @returns {Promise<void>} Promise<void>
 */
export function uninstallNode(version: string) {
  return invoke<void>('uninstall_node', { version });
}

/**
 * @description: Get project list from locale file
 * @param {boolean} fetch whether to read the latest value from the file
 * @return {Promise<Nvmd.Project[]>}
 */
export function projectList(fetch: boolean = false) {
  return invoke<Nvmd.Project[]>('project_list', { fetch });
}

/**
 * @description: Add projects
 * @return {Promise<void>}
 */
export function addProjects(projects: Nvmd.Project[]) {
  return invoke<void>('add_projects', { projects });
}

/**
 * @description: Update projects data
 * @param {Array<Nvmd.Project>} list projects list
 * @return {Promise<void>}
 */
export function updateProjects(list: Nvmd.Project[], path?: string) {
  return invoke<void>('update_projects', { payload: { list }, path });
}

/**
 * @description: Update projects data don't need refresh tray
 * @param {Array<Nvmd.Project>} list projects list
 * @return {Promise<void>}
 */
export function updateProjectsWithoutTray(list: Nvmd.Project[], path?: string) {
  return invoke<void>('update_projects_without_tray', {
    payload: { list },
    path,
  });
}

/**
 * @description: Update project version
 * @param {string} path project floder path
 * @param {string} version node version
 * @return {Promise<200 | 404>}
 */
export function syncProjectVersion(path: string, version: string) {
  return invoke<200 | 404>('sync_project_version', { path, version });
}

/**
 * @description: Batch update project version
 * @param {string[]} paths project floder paths
 * @param {string} version node version
 * @return {Promise<void>}
 */
export function batchUpdateProjectVersion(paths: string[], version: string) {
  return invoke<void>('batch_update_project_version', { paths, version });
}

/**
 * @description: Get group list from locale file
 * @param {boolean} fetch whether to read the latest value from the file
 * @return {Promise<Nvmd.Group[]>}
 */
export function groupList(fetch: boolean = false) {
  return invoke<Nvmd.Group[]>('group_list', { fetch });
}

/**
 * @description: Update groups list & save to local file
 * @param {Array<Nvmd.Group>} list groups list
 * @return {Promise<void>}
 */
export function updateGroups(list: Nvmd.Group[]) {
  return invoke<void>('update_groups', { list });
}

/**
 * @description: Update group version
 * @param {string} name group name
 * @param {string} version version
 * @return {Promise<void>}
 */
export function updateGroupVersion(name: string, version: string) {
  return invoke<void>('update_group_version', { name, version });
}

/**
 * @description: Export configuration data.
 * @param {string} outputPath	Output file path
 * @param {Nvmd.ConfigurationExport} configuration Decide which data to export
 * @returns {Promise<void>}
 */
export function configurationExport(
  outputPath: string,
  configuration: Nvmd.ConfigurationExport,
) {
  return invoke<void>('configuration_export', { outputPath, configuration });
}

/**
 * @description: Import configuration data.
 * @param {boolean} sync Is need to sync `.nvmdrc` file content for projects
 * @returns {Promise<Nvmd.ConfigurationImport | undefined>}
 */
export function configurationImport(sync: boolean = false) {
  return invoke<Nvmd.ConfigurationImport | undefined>('configuration_import', {
    sync,
  });
}

/**
 * @description: Open project with VsCode.
 * @param {string} path
 * @returns {Promise<void>}
 */
export function openWithVSCode(path: string) {
  return invoke<void>('open_with_vscode', { path });
}

/**
 * @description: Open project with WebStorm.
 * @param {string} path
 * @returns {Promise<void>}
 */
export function openWithWebStorm(path: string) {
  return invoke<void>('open_with_webstorm', { path });
}

/**
 * @description: List the scripts declared in the project's package.json.
 * @param {string} path
 * @returns {Promise<Nvmd.ProjectScript[]>}
 */
export function projectScripts(path: string) {
  return invoke<Nvmd.ProjectScript[]>('project_scripts', { path });
}

/**
 * @description: Open a terminal at the project root, optionally running one script.
 * @param {string} path
 * @param {string} [script]
 * @returns {Promise<void>}
 */
export function openProjectTerminal(path: string, script?: string) {
  return invoke<void>('open_project_terminal', { path, script });
}

/**
 * @description: Open dir with the File Explorer.
 * @param {string} dir
 * @returns {Promise<void>}
 */
export function openDir(dir: string) {
  return invoke<void>('open_dir', { dir });
}

/**
 * @description: Whether this machine has a usable git binary.
 * @return {Promise<Nvmd.GitStatus>}
 */
export function gitStatus() {
  return invoke<Nvmd.GitStatus>('git_status');
}

/**
 * @description: Workspace root and configured git accounts (no passwords).
 * @return {Promise<Nvmd.GitConfig>}
 */
export function gitConfigGet() {
  return invoke<Nvmd.GitConfig>('git_config_get');
}

/**
 * @description: Change the shared workspace root.
 * @param {string} root absolute folder path
 * @return {Promise<Nvmd.GitConfig>}
 */
export function gitRootSet(root: string) {
  return invoke<Nvmd.GitConfig>('git_root_set', { root });
}

/**
 * @description: Create or update a git account. Send `password` only when the
 * user typed a new one, otherwise the stored secret is kept.
 * @param {Nvmd.GitAccount} account account without the password
 * @param {string} [password] plain password, stored in the OS credential store
 * @return {Promise<Nvmd.GitConfig>}
 */
export function gitAccountSave(account: Nvmd.GitAccount, password?: string) {
  return invoke<Nvmd.GitConfig>('git_account_save', { account, password });
}

/**
 * @description: Remove a git account and its stored secret.
 * @param {string} id
 * @return {Promise<Nvmd.GitConfig>}
 */
export function gitAccountDelete(id: string) {
  return invoke<Nvmd.GitConfig>('git_account_delete', { id });
}

/**
 * @description: Mark an account as the fallback for unmatched hosts.
 * @param {string} id
 * @return {Promise<Nvmd.GitConfig>}
 */
export function gitAccountDefault(id: string) {
  return invoke<Nvmd.GitConfig>('git_account_default', { id });
}

/**
 * @description: Folders currently sitting in the workspace root.
 * @return {Promise<Nvmd.GitWorkspaceEntry[]>}
 */
export function gitWorkspaceList() {
  return invoke<Nvmd.GitWorkspaceEntry[]>('git_workspace_list');
}

/**
 * @description: Unregister a cloned repository and move its folder to the
 * system recycle bin.
 * @param {string} path absolute folder path inside the workspace
 * @return {Promise<void>}
 */
export function gitWorkspaceRemove(path: string) {
  return invoke<void>('git_workspace_remove', { path });
}

/**
 * @description: Clone a repository into the workspace and register it.
 * @param {string} url repository url
 * @param {string} [alias] optional display name; the folder keeps the repo name
 * @param {string} [root] optional workspace root override
 * @param {string} [accountId] account picked in the ui, overrides host matching
 * @return {Promise<Nvmd.ClonedProject>}
 */
export function gitClone(
  url: string,
  alias?: string,
  root?: string,
  accountId?: string,
) {
  return invoke<Nvmd.ClonedProject>('git_clone', {
    url,
    alias,
    root,
    accountId,
  });
}

/**
 * @description: Every repository the account owns on github.com / gitee.com.
 * @param {string} accountId configured account id
 * @return {Promise<Nvmd.GitRemoteRepo[]>}
 */
export function gitRemoteRepos(accountId: string) {
  return invoke<Nvmd.GitRemoteRepo[]>('git_remote_repos', { accountId });
}

/**
 * @description: Get native theme of system
 * @returns {Promise<SystemTheme>}
 */
export function getSystemTheme() {
  return invoke<SystemTheme>('get_system_theme');
}

/**
 * @description: Exits the current instance of the app then relaunches it
 * @returns {Promise<void>}
 */
export function relaunch() {
  return invoke<void>('restart');
}

/**
 * @description: Quit the application completely
 * @returns {Promise<void>}
 */
export function quitApp() {
  return invoke<void>('exit_app');
}

/**
 * @description: Open the Windows environment variables settings dialog
 * @returns {Promise<void>}
 */
export function openEnvVariables() {
  return invoke<void>('open_env_variables');
}

/**
 * @description: Absolute path of the running executable (used for the MCP config)
 * @returns {Promise<string>}
 */
export function getExePath() {
  return invoke<string>('get_exe_path');
}

/**
 * @description: Apply the tray panel size immediately
 * @param {number} width logical pixels
 * @param {number} height logical pixels
 * @return {Promise<void>}
 */
export function applyWindowSize(width: number, height: number) {
  return invoke<void>('set_window_size', { width, height });
}

/**
 * @description: Books on the local novels shelf, with reading percentages.
 * @return {Promise<Nvmd.NovelItem[]>}
 */
export function novelList() {
  return invoke<Nvmd.NovelItem[]>('novel_list');
}

/**
 * @description: Import txt files and/or folders into the shelf.
 * @param {string[]} paths files or directories picked by the user
 * @return {Promise<Nvmd.NovelItem[]>} the updated shelf
 */
export function novelImport(paths: string[]) {
  return invoke<Nvmd.NovelItem[]>('novel_import', { paths });
}

/**
 * @description: Chapter titles and per-chapter percentages of one book.
 * @param {string} path book path
 * @return {Promise<Nvmd.NovelChapterInfo[]>}
 */
export function novelChapters(path: string) {
  return invoke<Nvmd.NovelChapterInfo[]>('novel_chapters', { path });
}

/**
 * @description: Body of a single chapter.
 * @param {string} path book path
 * @param {number} index chapter index
 * @return {Promise<Nvmd.NovelChapter>}
 */
export function novelChapter(path: string, index: number) {
  return invoke<Nvmd.NovelChapter>('novel_chapter', { path, index });
}

/**
 * @description: Store the scroll percentage of one chapter.
 * @param {string} path book path
 * @param {number} index chapter index
 * @param {number} percent 0-100
 * @return {Promise<void>}
 */
export function novelProgressSet(path: string, index: number, percent: number) {
  return invoke<void>('novel_progress_set', { path, index, percent });
}

/**
 * @description: Drop a book from the shelf; the txt file stays on disk.
 * @param {string} path book path
 * @return {Promise<void>}
 */
export function novelRemove(path: string) {
  return invoke<void>('novel_remove', { path });
}

/**
 * @description: Oracle JDK and OpenJDK feature releases for this platform.
 * @param {boolean} fetch bypass the cached catalog and hit the network
 * @return {Promise<Nvmd.JdkRelease[]>}
 */
export function jdkVersionList(fetch: boolean = false) {
  return invoke<Nvmd.JdkRelease[]>('jdk_version_list', { fetch });
}

/**
 * @description: File names already downloaded into the local JDK folder.
 * @return {Promise<string[]>}
 */
export function jdkDownloaded() {
  return invoke<string[]>('jdk_downloaded');
}

/**
 * @description: Local folder JDK archives are written to.
 * @return {Promise<string>}
 */
export function jdkDownloadDir() {
  return invoke<string>('jdk_download_dir');
}

/**
 * @description: Stream a JDK archive to disk; progress comes over the
 * `nvm-desktop://jdk-download-progress` event.
 * @param {string} url redirect url from the catalog
 * @param {string} filename archive name
 * @param {number} total expected byte count (0 when unknown)
 * @return {Promise<void>}
 */
export function jdkDownload(url: string, filename: string, total: number) {
  return invoke<void>('jdk_download', { url, filename, total });
}

/**
 * @description: Memos and imported code files on the shelf, newest first.
 * @return {Promise<Nvmd.MemoItem[]>}
 */
export function memoList() {
  return invoke<Nvmd.MemoItem[]>('memo_list');
}

/**
 * @description: Read one memo's body.
 * @param {string} name full file name including extension
 * @return {Promise<string>}
 */
export function memoRead(name: string) {
  return invoke<string>('memo_read', { name });
}

/**
 * @description: Write a memo body; returns the stored full file name.
 * @param {string} name memo title / file name
 * @param {string} content markdown or code body
 * @return {Promise<string>}
 */
export function memoSave(name: string, content: string) {
  return invoke<string>('memo_save', { name, content });
}

/**
 * @description: Delete one memo file.
 * @param {string} name full file name including extension
 * @return {Promise<void>}
 */
export function memoDelete(name: string) {
  return invoke<void>('memo_delete', { name });
}

/**
 * @description: Import picked memo / code files by absolute path; returns the shelf.
 * @param {string[]} paths absolute file paths from the dialog plugin
 * @return {Promise<Nvmd.MemoItem[]>}
 */
export function memoImport(paths: string[]) {
  return invoke<Nvmd.MemoItem[]>('memo_import', { paths });
}

/**
 * @description: Rename a memo file on disk; returns the stored full file name.
 * @param {string} name current full file name
 * @param {string} newName requested new name (keeps the current extension if omitted)
 * @return {Promise<string>}
 */
export function memoRename(name: string, newName: string) {
  return invoke<string>('memo_rename', { name, newName });
}

/**
 * @description: Saved web links, newest first.
 * @return {Promise<Nvmd.Bookmark[]>}
 */
export function bookmarkList() {
  return invoke<Nvmd.Bookmark[]>('bookmark_list');
}

/**
 * @description: Create (empty id) or update a bookmark; returns the shelf.
 * @param {Nvmd.Bookmark} item bookmark payload
 * @return {Promise<Nvmd.Bookmark[]>}
 */
export function bookmarkUpsert(item: Nvmd.Bookmark) {
  return invoke<Nvmd.Bookmark[]>('bookmark_upsert', { item });
}

/**
 * @description: Remove one bookmark; returns the shelf.
 * @param {string} id bookmark id
 * @return {Promise<Nvmd.Bookmark[]>}
 */
export function bookmarkDelete(id: string) {
  return invoke<Nvmd.Bookmark[]>('bookmark_delete', { id });
}

/**
 * @description: Delete many bookmarks in one write; returns the shelf.
 * @param {string[]} ids bookmark ids
 * @return {Promise<Nvmd.Bookmark[]>}
 */
export function bookmarkDeleteMany(ids: string[]) {
  return invoke<Nvmd.Bookmark[]>('bookmark_delete_many', { ids });
}

/**
 * @description: Chrome / Edge / Brave / Chromium bookmark files found locally.
 * @return {Promise<Nvmd.BookmarkProfile[]>}
 */
export function bookmarkChromeProfiles() {
  return invoke<Nvmd.BookmarkProfile[]>('bookmark_chrome_profiles');
}

/**
 * @description: Import the given bookmark files, de-duplicated by URL.
 * @param {string[]} paths absolute paths to `Bookmarks` files
 * @return {Promise<Nvmd.BookmarkImportSummary>}
 */
export function bookmarkImport(paths: string[]) {
  return invoke<Nvmd.BookmarkImportSummary>('bookmark_import', { paths });
}

/**
 * @description: Persist a manual order (grid / dock drag), returns the shelf.
 * @param {string[]} ids bookmark ids in display order
 * @return {Promise<Nvmd.Bookmark[]>}
 */
export function bookmarkReorder(ids: string[]) {
  return invoke<Nvmd.Bookmark[]>('bookmark_reorder', { ids });
}

/**
 * @description: Read a local image and return it as a data URL.
 * @param {string} path absolute image path
 * @return {Promise<string>}
 */
export function bookmarkIconDataUrl(path: string) {
  return invoke<string>('bookmark_icon_data_url', { path });
}

/**
 * @description: 最近一次注册全局快捷键的失败原因，null 表示正常。
 * @return {Promise<string | null>}
 */
export function shortcutStatus() {
  return invoke<string | null>('shortcut_status');
}

/**
 * @description: 把工具页生成的内容写到用户选好的路径（配合 dialog 的 save 使用）
 * @param {string} outputPath 目标文件绝对路径
 * @param {string} contents 文本内容
 * @return {Promise<void>}
 */
export function saveTextFile(outputPath: string, contents: string) {
  return invoke<void>('save_text_file', { outputPath, contents });
}

interface HttpRequestSpec {
  method: string;
  url: string;
  headers: [string, string][];
  body?: string;
}

export interface HttpRequestResult {
  status: number;
  reason: string;
  headers: [string, string][];
  body: string;
  durationMs: number;
  size: number;
  truncated: boolean;
}

/**
 * @description: 简易 Postman 的请求执行（走 Rust 的 reqwest）。
 * webview 的 CSP 只放开了 ipc，前端 fetch 发不出去，只能交给后端。
 * @param {HttpRequestSpec} spec 方法 / 地址 / 请求头 / 请求体
 * @return {Promise<HttpRequestResult>} 状态码、响应头、响应体、耗时与字节数
 */
export function httpRequest(spec: HttpRequestSpec) {
  return invoke<HttpRequestResult>('http_request', { spec });
}

export interface WebIdeEntry {
  name: string;
  path: string;
  isDir: boolean;
  mtime: number;
}

/**
 * @description: 网页版 IDE 展开一层目录（默认隐藏 node_modules / target 等大目录，showIgnored 时一并列出）
 */
export function webIdeList(dir: string, showIgnored = false) {
  return invoke<WebIdeEntry[]>('web_ide_list', { dir, showIgnored });
}

/**
 * @description: 网页版 IDE 读取文本文件（后端限制 2MB 内、非二进制、UTF-8）
 */
export function webIdeRead(path: string) {
  return invoke<string>('web_ide_read', { path });
}

/**
 * @description: 网页版 IDE 读取图片 / SVG 等资源（base64，上限 16MB），供图片预览标签使用
 */
export function webIdeReadAsset(path: string) {
  return invoke<string>('web_ide_read_asset', { path });
}

/**
 * @description: 网页版 IDE 保存文本文件（整份覆盖写回）
 */
export function webIdeWrite(path: string, content: string) {
  return invoke<void>('web_ide_write', { path, content });
}

/**
 * @description: 网页版 IDE 新建文本文件（已存在会报错；名称带子目录时自动建父目录）
 */
export function webIdeCreate(path: string, content: string) {
  return invoke<void>('web_ide_create', { path, content });
}

/**
 * @description: 网页版 IDE 新建目录（可建多层）
 */
export function webIdeMkdir(path: string) {
  return invoke<void>('web_ide_mkdir', { path });
}

/**
 * @description: 网页版 IDE 重命名 / 移动文件或目录（目标已存在会报错）
 */
export function webIdeRename(from: string, to: string) {
  return invoke<void>('web_ide_rename', { from, to });
}

/**
 * @description: 网页版 IDE 删除文件或目录（目录连同内容一起删；移入 IDE 回收站并返回 token，可用 webIdeRestore 撤销）
 */
export function webIdeDelete(path: string) {
  return invoke<string>('web_ide_delete', { path });
}

/**
 * @description: 从回收站恢复（token 来自 webIdeDelete），返回恢复后的原路径
 */
export function webIdeRestore(token: string) {
  return invoke<string>('web_ide_restore', { token });
}

/**
 * @description: 彻底清除回收站里的某一条
 */
export function webIdePurge(token: string) {
  return invoke<void>('web_ide_purge', { token });
}

/**
 * @description: 复制文件/目录到目标目录（同名自动加后缀不覆盖；newName 用于「创建副本」），返回实际创建路径
 */
export function webIdeCopy(from: string, toDir: string, newName?: string) {
  return invoke<string>('web_ide_copy', { from, toDir, newName });
}

/** 文件 / 目录属性 */
export interface WebIdeStat {
  name: string;
  path: string;
  isDir: boolean;
  /** 文件字节数；目录为 0 */
  size: number;
  mtime: number;
}

/**
 * @description: 读取文件或目录的属性（大小、修改时间）
 */
export function webIdeStat(path: string) {
  return invoke<WebIdeStat>('web_ide_stat', { path });
}

/** 工作区搜索命中：文件/目录名命中或文件内容某一行命中 */
export interface WebIdeSearchHit {
  name: string;
  path: string;
  isDir: boolean;
  mtime: number;
  /** 内容命中时是 1 起始行号；纯文件名命中为 null */
  line: number | null;
  /** 内容命中行的预览文本 */
  preview: string | null;
}

/** 全局搜索的匹配选项 */
export interface WebIdeSearchOptions {
  /** 区分大小写 */
  matchCase?: boolean;
  /** 全词匹配（两侧不能紧邻字母 / 数字 / _ / $） */
  wholeWord?: boolean;
}

/**
 * @description: 递归搜索文件名（content=true 时同时搜文件内容），跳过依赖与构建产物目录
 */
export function webIdeSearch(
  root: string,
  query: string,
  content = true,
  options: WebIdeSearchOptions = {},
) {
  return invoke<WebIdeSearchHit[]>('web_ide_search', {
    root,
    query,
    content,
    matchCase: Boolean(options.matchCase),
    wholeWord: Boolean(options.wholeWord),
  });
}

/**
 * @description: 扫描工作区里的 TODO / FIXME / HACK / NOTE / XXX 行，用于待办面板
 */
export function webIdeTodos(root: string) {
  return invoke<WebIdeSearchHit[]>('web_ide_todos', { root });
}

export interface WebIdeReviewFile {
  path: string;
  size: number;
  mtime: number;
}

/**
 * @description: 列出工作区里纳入自动审查的前端源码文件（js/jsx/ts/tsx/vue/html）
 */
export function webIdeReviewFiles(root: string) {
  return invoke<WebIdeReviewFile[]>('web_ide_review_files', { root });
}

export interface WebIdeGitEntry {
  path: string;
  /** 单字母状态：U 未跟踪 / A 新增 / M 修改 / D 删除 / R 重命名 / C 冲突 */
  status: string;
}

export interface WebIdeGitStatus {
  available: boolean;
  branch: string;
  entries: WebIdeGitEntry[];
}

/**
 * @description: 项目根目录的 Git 变更清单（不是仓库时 available=false）
 */
export function webIdeGitStatus(root: string) {
  return invoke<WebIdeGitStatus>('web_ide_git_status', { root });
}

export interface WebIdeGitCommitResult {
  /** 新提交的短 hash */
  hash: string;
  /** 新提交的标题（提交信息首行） */
  summary: string;
  /** 提交成功后推送失败时的错误文本；没推送或推送成功为 null */
  pushError: string | null;
}

/**
 * @description: 提交勾选的文件（只提交选中路径，其余已暂存内容不受影响）；amend 修正上次提交；push 提交成功后接着推送
 */
export function webIdeGitCommit(
  root: string,
  message: string,
  paths: string[],
  amend = false,
  push = false,
) {
  return invoke<WebIdeGitCommitResult>('web_ide_git_commit', {
    root,
    message,
    paths,
    amend,
    push,
  });
}

/**
 * @description: 单个文件的未提交差异（unified diff 文本；未跟踪文件按整份新增返回）
 */
export function webIdeGitDiff(root: string, path: string) {
  return invoke<string>('web_ide_git_diff', { root, path });
}

export interface WebIdeGitCommitFile {
  /** 绝对路径 */
  path: string;
  /** 相对仓库根路径 */
  rel: string;
  /** A 新增 / M 修改 / D 删除 */
  status: string;
}

/**
 * @description: 某次提交改动的文件清单
 */
export function webIdeGitCommitFiles(root: string, hash: string) {
  return invoke<WebIdeGitCommitFile[]>('web_ide_git_commit_files', {
    root,
    hash,
  });
}

export interface WebIdeGitFileVersions {
  old: string;
  new: string;
}

/**
 * @description: 某次提交里单个文件改动前后的内容（用于并排 diff）
 */
export function webIdeGitCommitFile(root: string, hash: string, path: string) {
  return invoke<WebIdeGitFileVersions>('web_ide_git_commit_file', {
    root,
    hash,
    path,
  });
}

/**
 * @description: 丢弃选中文件的未提交更改（未跟踪文件会被删除，不可撤销）
 */
export function webIdeGitDiscard(root: string, paths: string[]) {
  return invoke<void>('web_ide_git_discard', { root, paths });
}

export interface WebIdeGitCommit {
  hash: string;
  shortHash: string;
  author: string;
  /** git 的相对时间（如 "2 hours ago"） */
  date: string;
  subject: string;
}

/**
 * @description: 提交历史（path 给定时只看该文件的历史）
 */
export function webIdeGitLog(root: string, limit = 30, path?: string) {
  return invoke<WebIdeGitCommit[]>('web_ide_git_log', { root, limit, path });
}

export interface WebIdeGitGraphCommit {
  hash: string;
  shortHash: string;
  /** 父提交 hash（合并提交有多个） */
  parents: string[];
  author: string;
  date: string;
  subject: string;
  /** 分支 / 标签装饰 */
  refs: string[];
}

/**
 * @description: 全部分支的提交图谱（拓扑顺序 + 父提交 + 装饰）
 */
export function webIdeGitGraph(root: string, limit = 80) {
  return invoke<WebIdeGitGraphCommit[]>('web_ide_git_graph', { root, limit });
}

/**
 * @description: 应用区块级补丁（cached 只改暂存区；reverse 反向放弃）
 */
export function webIdeGitApplyPatch(
  root: string,
  patch: string,
  cached = false,
  reverse = false,
) {
  return invoke<void>('web_ide_git_apply_patch', {
    root,
    patch,
    cached,
    reverse,
  });
}

/**
 * @description: 结束监听指定端口的进程
 */
export function webIdeKillPort(port: number) {
  return invoke<string>('web_ide_kill_port', { port });
}

export interface WebIdeScriptRunResult {
  code: number;
  durationMs: number;
  output: string;
}

/**
 * @description: 运行 package.json 脚本（任务面板），返回退出码 / 耗时 / 输出
 */
export function webIdeScriptRun(root: string, name: string) {
  return invoke<WebIdeScriptRunResult>('web_ide_script_run', { root, name });
}

/**
 * @description: 停止运行中的脚本任务
 */
export function webIdeScriptStop(root: string, name: string) {
  return invoke<void>('web_ide_script_stop', { root, name });
}

export interface WebIdeGitBlameLine {
  line: number;
  hash: string;
  shortHash: string;
  author: string;
  authorTime: number;
  summary: string;
  uncommitted: boolean;
}

/**
 * @description: 按行 git blame（当前工作区文件），未跟踪 / 无提交时返回空数组
 */
export function webIdeGitBlame(root: string, path: string) {
  return invoke<WebIdeGitBlameLine[]>('web_ide_git_blame', { root, path });
}

export interface WebIdeGitBranches {
  current: string;
  branches: string[];
}

/**
 * @description: 本地分支列表与当前分支
 */
export function webIdeGitBranches(root: string) {
  return invoke<WebIdeGitBranches>('web_ide_git_branches', { root });
}

/**
 * @description: 切换分支
 */
export function webIdeGitCheckout(root: string, branch: string) {
  return invoke<void>('web_ide_git_checkout', { root, branch });
}

/**
 * @description: 新建分支（默认并切换过去）
 */
export function webIdeGitBranchCreate(
  root: string,
  name: string,
  checkout = true,
) {
  return invoke<void>('web_ide_git_branch_create', { root, name, checkout });
}

/**
 * @description: git push（无上游 / 无凭据时把 git 的错误文本抛回来）
 */
export function webIdeGitPush(root: string) {
  return invoke<string>('web_ide_git_push', { root });
}

/**
 * @description: git pull --no-edit
 */
export function webIdeGitPull(root: string) {
  return invoke<string>('web_ide_git_pull', { root });
}

/** 与远端新提交撞车的本地改动文件 */
export interface WebIdeGitConflictFile {
  path: string;
  /** 相对仓库根目录（`/` 分隔） */
  rel: string;
  /** 本地状态字母 M / A / D / U / R / C */
  status: string;
}

/** 提交前远端冲突检查结果 */
export interface WebIdeGitConflictCheck {
  available: boolean;
  branch: string;
  /** 跟踪的远端分支（origin/master 等）；未关联远端为 null */
  upstream: string | null;
  ahead: number;
  behind: number;
  localChanged: number;
  remoteChanged: number;
  /** 远端新提交也改到、且本地有改动的文件 */
  conflicts: WebIdeGitConflictFile[];
  /** 这次是否成功连上远端拉取了最新状态 */
  fetched: boolean;
  /** fetch / 计算失败原因（离线时仍有上次同步的比对结果） */
  error: string | null;
}

/**
 * @description: 提交前检查远端更新：fetch 后比对本地改动与远端新提交涉及的文件，列出冲突文件
 */
export function webIdeGitCheckConflicts(root: string) {
  return invoke<WebIdeGitConflictCheck>('web_ide_git_check_conflicts', {
    root,
  });
}

/**
 * @description: 在系统文件管理器中显示文件或目录
 */
export function webIdeReveal(path: string) {
  return invoke<void>('web_ide_reveal', { path });
}

/**
 * @description: 在系统终端中打开目录
 */
export function webIdeOpenTerminal(dir: string) {
  return invoke<void>('web_ide_open_terminal', { dir });
}

/** 项目 package.json dependencies 里声明、且 node_modules 里存在的包 */
export interface WebIdePackage {
  name: string;
  dir: string;
  /** package.json 的 types / typings 字段（相对包目录），没有为 null */
  types: string | null;
}

/** 某个包里的 `.d.ts` 文件内容（path 相对包目录） */
export interface WebIdeTypeFile {
  path: string;
  content: string;
}

/**
 * @description: 网页版 IDE 列出项目的第三方依赖包（只读 dependencies）
 */
export function webIdePackages(root: string) {
  return invoke<WebIdePackage[]>('web_ide_packages', { root });
}

/**
 * @description: 网页版 IDE 读取一个依赖包的类型声明文件（有大小与数量上限）
 */
export function webIdePackageTypes(dir: string, types?: string | null) {
  return invoke<WebIdeTypeFile[]>('web_ide_package_types', {
    dir,
    types: types ?? '',
  });
}

/**
 * @description: 剪贴板历史（新 → 旧，后端按自然日限制条数）
 */
export function clipboardList() {
  return invoke<Nvmd.ClipItem[]>('clipboard_list');
}

/**
 * @description: 星标 / 取消星标；星标条目不会被额度挤掉
 */
export function clipboardStar(id: string, starred: boolean) {
  return invoke<void>('clipboard_star', { id, starred });
}

export function clipboardDelete(id: string) {
  return invoke<void>('clipboard_delete', { id });
}

/**
 * @description: 清空某一天（`YYYY-MM-DD`），星标保留
 */
export function clipboardClearDay(day: string) {
  return invoke<void>('clipboard_clear_day', { day });
}

/**
 * @description: 把历史条目复制回系统剪贴板
 */
export function clipboardCopy(id: string) {
  return invoke<void>('clipboard_copy', { id });
}

/**
 * @description: 把派生文本（如格式化后的 JSON）写入系统剪贴板，不记入历史
 */
export function clipboardCopyText(text: string) {
  return invoke<void>('clipboard_copy_text', { text });
}

/**
 * @description: 本机网关实际监听的端口，0 表示没起来
 */
export function netlogPort() {
  return invoke<number>('netlog_port');
}

/**
 * @description: 全部监听项目（含各自的地址）
 */
export function netlogProjects() {
  return invoke<Nvmd.NetProject[]>('netlog_projects');
}

/**
 * @description: 新建项目，返回全量
 */
export function netlogAddProject(name: string) {
  return invoke<Nvmd.NetProject[]>('netlog_add_project', { name });
}

/**
 * @description: 按名字批量导入（同名跳过），返回全量
 */
export function netlogImportProjects(names: string[]) {
  return invoke<Nvmd.NetProject[]>('netlog_import_projects', { names });
}

/**
 * @description: 删除项目（连同它的地址），返回全量
 */
export function netlogRemoveProject(id: string) {
  return invoke<Nvmd.NetProject[]>('netlog_remove_project', { id });
}

/**
 * @description: 给项目加一个监听地址，返回全量
 */
export function netlogAddBase(projectId: string, base: string) {
  return invoke<Nvmd.NetProject[]>('netlog_add_base', { projectId, base });
}

/**
 * @description: 从项目里删掉一个地址，返回全量
 */
export function netlogRemoveBase(projectId: string, baseId: string) {
  return invoke<Nvmd.NetProject[]>('netlog_remove_base', {
    projectId,
    baseId,
  });
}

/**
 * @description: 有记录的日期，新 → 旧
 */
export function netlogDays() {
  return invoke<string[]>('netlog_days');
}

/**
 * @description: 某一天的全部请求记录，新 → 旧
 */
export function netlogHits(day: string) {
  return invoke<Nvmd.NetHit[]>('netlog_hits', { day });
}

/**
 * @description: 按原样再发一次，返回这次的新记录
 */
export function netlogReplay(id: string) {
  return invoke<Nvmd.NetHit>('netlog_replay', { id });
}

/**
 * @description: 清空一天的记录；不传日期就全清，传项目就只清这个项目的
 */
export function netlogClear(day?: string, projectId?: string) {
  return invoke<void>('netlog_clear', {
    day: day ?? null,
    projectId: projectId ?? null,
  });
}

/**
 * @description: 打包版内置浏览器首页的地址（如 http://localhost:1420/）；未启动时为空串
 */
export function browserHomeUrl() {
  return invoke<string>('browser_home_url');
}

/**
 * @description: 把扩展压缩包保存到系统下载目录，返回保存路径
 */
export function browserHomeSaveExtension() {
  return invoke<string>('browser_home_save_extension');
}

/**
 * @description: 完整翻译词库（外部压缩包）当前状态
 */
export function translationPackStatus() {
  return invoke<Nvmd.TranslationPackStatus>('translation_pack_status');
}

/**
 * @description: 导入完整翻译词库压缩包（.json.gz），自动解压到数据目录
 */
export function translationPackImport(path: string) {
  return invoke<Nvmd.TranslationPackStatus>('translation_pack_import', {
    path,
  });
}

/**
 * @description: 移除已导入的完整翻译词库，恢复内置小词库
 */
export function translationPackRemove() {
  return invoke<Nvmd.TranslationPackStatus>('translation_pack_remove');
}

/**
 * @description: Bergamot 本地神经翻译模型当前状态
 */
export function translationEngineStatus() {
  return invoke<Nvmd.TranslationEngineStatus>('translation_engine_status');
}

/**
 * @description: 导入 Bergamot 模型压缩包（.zip），自动解压到数据目录
 */
export function translationEngineImport(path: string) {
  return invoke<Nvmd.TranslationEngineStatus>('translation_engine_import', {
    path,
  });
}

/**
 * @description: 移除已导入的 Bergamot 翻译模型，整句翻译退回词典直译
 */
export function translationEngineRemove() {
  return invoke<Nvmd.TranslationEngineStatus>('translation_engine_remove');
}

/**
 * @description: 系统概览快照：CPU 占用、内存占用、磁盘容量与占用最高的进程
 */
export function systemMonitor() {
  return invoke<Nvmd.SystemSnapshot>('system_monitor');
}

/**
 * @description: 按城市名取天气（当前、逐时与 5 天预报），同一城市缓存 10 分钟
 */
export function weatherSnapshot(city: string) {
  return invoke<Nvmd.WeatherData>('weather_snapshot', { city });
}

/**
 * @description: 结束指定 PID 的进程
 */
export function killProcess(pid: number) {
  return invoke<void>('kill_process', { pid });
}

/**
 * @description: 打开文件管理器并选中指定进程的可执行文件
 */
export function openProcessFolder(pid: number) {
  return invoke<void>('open_process_folder', { pid });
}

/**
 * @description: 申请管理员权限读取温度 / 风扇 / 电池健康（会弹 UAC）
 */
export function requestSensorAccess() {
  return invoke<void>('request_sensor_access');
}

/**
 * @description: 本地大模型（Qwen3.5-4B GGUF）当前状态
 */
export function llmModelStatus() {
  return invoke<Nvmd.LlmModelStatus>('llm_model_status');
}

/**
 * @description: 导入本地大模型（.zip 压缩包或 .gguf 单文件），替换旧模型
 */
export function llmModelImport(path: string) {
  return invoke<Nvmd.LlmModelStatus>('llm_model_import', { path });
}

/**
 * @description: 移除已导入的本地大模型
 */
export function llmModelRemove() {
  return invoke<Nvmd.LlmModelStatus>('llm_model_remove');
}

/**
 * @description: 启动本地大模型推理服务（已启动则复用），返回本地端口与访问密钥
 */
export function llmServerStart() {
  return invoke<Nvmd.LlmServerInfo>('llm_server_start');
}

/**
 * @description: 停止本地大模型推理服务，释放模型占用的内存
 */
export function llmServerStop() {
  return invoke<null>('llm_server_stop');
}

/**
 * @description: 查询本地大模型推理服务是否在运行（跨窗口 / 网页共享挂载状态）
 */
export function llmServerStatus() {
  return invoke<Nvmd.LlmEngineStatus>('llm_server_status');
}
