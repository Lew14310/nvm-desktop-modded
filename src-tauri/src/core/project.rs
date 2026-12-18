use super::handle;
use crate::{
    config::{Config, IProjects, Project, SharedDraft},
    log_err, logging,
    utils::{dirs, help, logging::Type},
};
use anyhow::{Result, anyhow, bail};
use futures::{StreamExt, TryStreamExt, stream};
use std::{
    path::{Path, PathBuf},
    process::Command,
};

pub async fn fetch_projects() -> Result<SharedDraft<IProjects>> {
    let draft = Config::projects().await;
    let data = draft.data_arc();
    Ok(data)
}

pub async fn fetch_projects_from_local() -> Result<Vec<Project>> {
    Ok(fetch_projects().await?.get_list().unwrap_or_default())
}

pub async fn fetch_projects_with_sync() -> Result<Vec<Project>> {
    let path = dirs::projects_path()?;
    let list = help::read_json::<Vec<Project>>(&path).await?;
    patch_projects(&IProjects { list: Some(list) }, false).await?;

    let draft = Config::projects().await.data_arc();
    Ok(draft.get_list().unwrap_or_default())
}

pub async fn patch_projects(patch: &IProjects, need_save_file: bool) -> Result<()> {
    Config::projects().await.edit_draft(|d| d.patch(patch));

    Config::projects().await.apply();
    if need_save_file {
        let projects_data = Config::projects().await.data_arc();
        logging!(debug, Type::Setup, "Saving Projects data to file...");
        projects_data.save_file().await?;
    }

    Ok(())
}

/// add projects
pub async fn add_projects(projects: Vec<Project>) -> Result<()> {
    let draft = Config::settings().await.data_arc();
    let node_version_file = draft.get_node_version_file();
    let node_version_file_ref = &node_version_file;

    let stream = stream::iter(projects.into_iter().map(|mut project| async move {
        let path_buf = Path::new(&project.path);
        let version_path = path_buf.join(node_version_file_ref);

        project.version = tokio::fs::read_to_string(version_path)
            .await
            .ok()
            .map(|s| s.trim().to_string());

        project
    }))
    .buffer_unordered(3);
    let new_projects = stream.collect::<Vec<Project>>().await;

    Config::projects().await.edit_draft(|d| {
        d.extend(new_projects);
    });

    let process_result: std::result::Result<(), anyhow::Error> = {
        super::tray::Tray::global().update_part().await?;
        Ok(())
    };

    if let Err(err) = process_result {
        Config::projects().await.discard();
        return Err(err);
    }
    Config::projects().await.apply();
    let projects_data = Config::projects().await.data_arc();
    logging!(debug, Type::Setup, "Saving Projects data to file...");
    projects_data.save_file().await?;
    Ok(())
}

/// update projects
pub async fn update_projects(
    payload: &IProjects,
    need_remove_path: Option<PathBuf>,
    need_refresh_tary: bool,
) -> Result<()> {
    if let Some(p) = need_remove_path {
        let draft = Config::settings().await.data_arc();
        let file_path = p.join(&draft.get_node_version_file());
        if tokio::fs::try_exists(&file_path).await.unwrap_or(false) {
            tokio::fs::remove_file(file_path).await?;
        }
    }

    Config::projects().await.edit_draft(|d| d.patch(payload));
    let process_result: std::result::Result<(), anyhow::Error> = {
        if need_refresh_tary {
            super::tray::Tray::global().update_part().await?;
        }
        Ok(())
    };

    if let Err(err) = process_result {
        Config::projects().await.discard();
        return Err(err);
    }
    Config::projects().await.apply();
    let projects_data = Config::projects().await.data_arc();
    logging!(debug, Type::Setup, "Saving Projects data to file...");
    projects_data.save_file().await?;

    Ok(())
}

/// sync project version to `.nvmdrc`
pub async fn sync_project_version(path: PathBuf, version: &str) -> Result<i32> {
    if !tokio::fs::try_exists(&path).await.unwrap_or(false) {
        return Ok(404);
    }

    let draft = Config::settings().await.data_arc();
    let node_version_file = draft.get_node_version_file();
    let path = path.join(&node_version_file);
    help::save_string(&path, version).await?;

    Ok(200)
}

/// batch update project version
pub async fn batch_update_project_version(paths: Vec<PathBuf>, version: &str) -> Result<()> {
    let draft = Config::settings().await.data_arc();
    let node_version_file = draft.get_node_version_file();
    let file_name_ref = &node_version_file;

    stream::iter(paths.into_iter().map(Ok::<_, anyhow::Error>)) // 这里的 Error 替换成你的 Result Error 类型
        .try_for_each_concurrent(3, |path| async move {
            let full_path = path.join(file_name_ref);
            help::save_string(&full_path, version).await
        })
        .await?;

    Ok(())
}

/// change project with version from menu
pub async fn change_with_version(name: &str, version: &str) -> Result<()> {
    let ret = {
        let project_path = Config::projects()
            .await
            .edit_draft(|d| d.update_version(name, version))?;
        let need_update_groups = Config::groups()
            .await
            .edit_draft(|d| d.update_projects(&project_path))?;

        sync_project_version(PathBuf::from(&project_path), &version).await?;

        log_err!(
            handle::Handle::update_tray_part_and_emit(
                "nvm-desktop://refresh-project-info",
                &version
            )
            .await
        );

        <Result<bool>>::Ok(need_update_groups)
    };

    match ret {
        Ok(need_update_groups) => {
            Config::projects().await.apply();
            let projects_data = Config::projects().await.data_arc();
            logging!(debug, Type::Cmd, "Saving Projects data to file...");
            projects_data.save_file().await?;

            if need_update_groups {
                Config::groups().await.apply();
                let groups_data = Config::groups().await.data_arc();
                logging!(debug, Type::Cmd, "Saving Groups data to file...");
                groups_data.save_file().await?;
            }

            Ok(())
        }
        Err(err) => {
            Config::projects().await.discard();
            Config::groups().await.discard();
            Err(err)
        }
    }
}

/// change project with group from menu
pub async fn change_with_group(name: &str, group_name: &str) -> Result<()> {
    let ret = {
        let project_path = Config::projects()
            .await
            .edit_draft(|d| d.update_version(name, group_name))?;
        let version = Config::groups()
            .await
            .edit_draft(|d| d.update_projects_version(&project_path, group_name))?
            .ok_or_else(|| anyhow!("failed to find the group version \"name:{}\"", group_name))?;

        sync_project_version(PathBuf::from(&project_path), &version).await?;

        log_err!(
            handle::Handle::update_tray_part_and_emit(
                "nvm-desktop://refresh-project-info",
                &version
            )
            .await
        );

        <Result<()>>::Ok(())
    };

    match ret {
        Ok(()) => {
            Config::projects().await.apply();
            let projects_data = Config::projects().await.data_arc();
            logging!(debug, Type::Cmd, "Saving Projects data to file...");
            projects_data.save_file().await?;

            Config::groups().await.apply();
            let groups_data = Config::groups().await.data_arc();
            logging!(debug, Type::Cmd, "Saving Groups data to file...");
            groups_data.save_file().await?;

            Ok(())
        }
        Err(err) => {
            Config::projects().await.discard();
            Config::groups().await.discard();
            Err(err)
        }
    }
}

pub async fn update_from_notice(name: &str, version: &str) -> Result<()> {
    let ret = {
        let project_path = Config::projects()
            .await
            .edit_draft(|d| d.update_version(name, version))?;
        let need_update_groups = if Config::groups().await.data_arc().exists(version) {
            Config::groups()
                .await
                .edit_draft(|d| d.update_projects_version(&project_path, version))?;
            true
        } else {
            Config::groups()
                .await
                .edit_draft(|d| d.update_projects(&project_path))?
        };

        <Result<bool>>::Ok(need_update_groups)
    };

    match ret {
        Ok(need_update_groups) => {
            Config::projects().await.apply();

            if need_update_groups {
                Config::groups().await.apply();
            }

            Ok(())
        }
        Err(err) => {
            Config::projects().await.discard();
            Config::groups().await.discard();
            Err(err)
        }
    }
}

pub async fn open_with_vscode(path: String) -> Result<()> {
    let draft = Config::settings().await.data_arc();
    let Some(cmd) = draft.coder.clone() else {
        bail!("coder should not be null");
    };

    let mut command = Command::new(cmd);
    command.arg(&path);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use windows::Win32::System::Threading::CREATE_NO_WINDOW;
        command.creation_flags(CREATE_NO_WINDOW.0);
    }
    command.status()?;
    Ok(())
}

/// WebStorm launcher file name, per platform.
fn is_webstorm_launcher(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
        return false;
    };

    #[cfg(target_os = "windows")]
    {
        name.eq_ignore_ascii_case("webstorm64.exe") || name.eq_ignore_ascii_case("webstorm.exe")
    }

    #[cfg(not(target_os = "windows"))]
    {
        name == "webstorm" || name == "webstorm.sh"
    }
}

/// Depth-first scan; Toolbox nests launchers a few levels deep.
fn collect_webstorm_launchers(dir: &Path, depth: u8, found: &mut Vec<PathBuf>) {
    if depth == 0 {
        return;
    }

    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_webstorm_launchers(&path, depth - 1, found);
        } else if is_webstorm_launcher(&path) {
            found.push(path);
        }
    }
}

/// Look for WebStorm on PATH, then in the usual install locations, so users do
/// not have to configure a command like they do for VS Code.
fn webstorm_candidates() -> Vec<PathBuf> {
    #[allow(unused_mut)]
    let mut candidates: Vec<PathBuf> = Vec::new();
    #[allow(unused_mut)]
    let mut roots: Vec<PathBuf> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        candidates.push(PathBuf::from("webstorm64.exe"));
        candidates.push(PathBuf::from("webstorm"));

        for key in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
            if let Ok(base) = std::env::var(key) {
                let base = PathBuf::from(base);
                roots.push(base.join("JetBrains"));
                roots.push(base.join("Programs"));
                roots.push(
                    base.join("JetBrains")
                        .join("Toolbox")
                        .join("apps")
                        .join("WebStorm"),
                );
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        candidates.push(PathBuf::from("webstorm"));
        candidates.push(PathBuf::from(
            "/Applications/WebStorm.app/Contents/MacOS/webstorm",
        ));

        if let Ok(home) = std::env::var("HOME") {
            let home = PathBuf::from(home);
            candidates.push(home.join("Applications/WebStorm.app/Contents/MacOS/webstorm"));
            roots.push(
                home.join("Library")
                    .join("Application Support")
                    .join("JetBrains")
                    .join("Toolbox")
                    .join("apps")
                    .join("WebStorm"),
            );
        }
    }

    #[cfg(target_os = "linux")]
    {
        candidates.push(PathBuf::from("webstorm"));
        candidates.push(PathBuf::from("webstorm.sh"));

        if let Ok(home) = std::env::var("HOME") {
            roots.push(
                PathBuf::from(home)
                    .join(".local")
                    .join("share")
                    .join("JetBrains")
                    .join("Toolbox")
                    .join("apps")
                    .join("WebStorm"),
            );
        }
    }

    for root in roots {
        collect_webstorm_launchers(&root, 6, &mut candidates);
    }

    candidates
}

pub async fn open_with_webstorm(path: String) -> Result<()> {
    let mut last_error: Option<anyhow::Error> = None;

    for candidate in webstorm_candidates() {
        let mut command = Command::new(&candidate);
        command.arg(&path);
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            use windows::Win32::System::Threading::CREATE_NO_WINDOW;
            command.creation_flags(CREATE_NO_WINDOW.0);
        }

        // WebStorm is a GUI app: spawning returns at once, while `status()`
        // would block until the user closes the IDE.
        match command.spawn() {
            Ok(_) => return Ok(()),
            Err(err) => last_error = Some(err.into()),
        }
    }

    // 兜底：PATH 和固定安装目录都扑空时，复用启动器索引（开始菜单/桌面的
    // .lnk/.exe）。ShellExecute 会解析快捷方式并把项目路径转给真正的 IDE。
    if let Some(hit) = crate::cmd::launcher::find_best_app("WebStorm") {
        match crate::cmd::launcher::launch_with_arg(&hit.path, &path) {
            Ok(()) => return Ok(()),
            Err(err) => last_error = Some(anyhow!(err)),
        }
    }

    match last_error {
        Some(err) => Err(anyhow!("webstorm not found: {err}")),
        None => bail!("webstorm not found"),
    }
}

/// One entry of `package.json` → `scripts`.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ProjectScript {
    pub name: String,
    pub script: String,
}

/// Read the scripts declared in the project's `package.json`, sorted by name so
/// the menu order stays stable between opens.
pub async fn project_scripts(path: String) -> Result<Vec<ProjectScript>> {
    let manifest = Path::new(&path).join("package.json");
    let text = tokio::fs::read_to_string(&manifest)
        .await
        .map_err(|err| anyhow!("this project has no package.json: {err}"))?;
    let json: serde_json::Value = serde_json::from_str(&text)?;

    let mut list: Vec<ProjectScript> = json
        .get("scripts")
        .and_then(|value| value.as_object())
        .map(|map| {
            map.iter()
                .filter_map(|(name, script)| {
                    script.as_str().map(|script| ProjectScript {
                        name: name.clone(),
                        script: script.to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    list.sort_by(|a, b| a.name.cmp(&b.name));

    Ok(list)
}

/// 按 packageManager 字段 / lockfile 判断项目使用的包管理器，供运行控件与终端输入脚本命令
pub(crate) fn package_manager(dir: &Path) -> &'static str {
    if let Ok(raw) = std::fs::read_to_string(dir.join("package.json")) {
        if let Ok(pkg) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(name) = pkg
                .get("packageManager")
                .and_then(|value| value.as_str())
                .and_then(|value| value.split_once('@').map(|(name, _)| name))
            {
                match name {
                    "pnpm" => return "pnpm",
                    "yarn" => return "yarn",
                    "bun" => return "bun",
                    "npm" => return "npm",
                    _ => {}
                }
            }
        }
    }
    let has = |file: &str| dir.join(file).is_file();
    if has("pnpm-lock.yaml") {
        "pnpm"
    } else if has("yarn.lock") {
        "yarn"
    } else if has("bun.lockb") || has("bun.lock") {
        "bun"
    } else {
        "npm"
    }
}

/// Open a terminal at the project root, optionally running one `package.json`
/// script there.
pub fn open_terminal(path: String, script: Option<String>) -> Result<()> {
    let dir = PathBuf::from(&path);
    if !dir.is_dir() {
        bail!("project folder no longer exists: {path}");
    }

    let line = script.map(|name| format!("{} run {name}", package_manager(&dir)));

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NEW_CONSOLE opens a fresh window. `start` would need a second
        // round of quote parsing, which breaks on paths with spaces.
        const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;

        let mut command = Command::new("cmd");
        command.current_dir(&dir).creation_flags(CREATE_NEW_CONSOLE);
        if let Some(line) = line {
            command.args(["/K", &line]);
        }
        command.spawn()?;
    }

    #[cfg(target_os = "macos")]
    {
        match line {
            // `do script` opens a window and runs the command inside it.
            Some(line) => {
                let cd = format!("cd '{}'", path.replace('\'', r"'\''"));
                let script = format!("{cd} && {line}").replace('"', "\\\"");
                Command::new("osascript")
                    .args([
                        "-e",
                        &format!(r#"tell application "Terminal" to do script "{script}""#),
                        "-e",
                        r#"tell application "Terminal" to activate"#,
                    ])
                    .spawn()?;
            }
            None => {
                Command::new("open")
                    .args(["-a", "Terminal", &path])
                    .spawn()?;
            }
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let cd = format!("cd '{}'", path.replace('\'', r"'\''"));
        let inner = match line {
            Some(line) => format!("{cd} && {line}"),
            None => format!("{cd} && exec bash"),
        };

        let mut last_error = None;
        for binary in ["x-terminal-emulator", "gnome-terminal", "konsole", "xterm"] {
            match Command::new(binary)
                .args(["-e", "bash", "-c", &inner])
                .spawn()
            {
                Ok(_) => return Ok(()),
                Err(err) => last_error = Some(err),
            }
        }
        match last_error {
            Some(err) => return Err(anyhow!("no terminal emulator found: {err}")),
            None => bail!("no terminal emulator found"),
        }
    }

    #[cfg(not(any(target_os = "windows", unix)))]
    let _ = (&dir, &line);

    Ok(())
}
