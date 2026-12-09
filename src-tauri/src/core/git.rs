use crate::{
    config::{
        Config, DEFAULT_GITEE_API, DEFAULT_GITHUB_API, DEFAULT_GITLAB_API, IProjects, Project,
    },
    core::{group, handle, project},
    logging,
    utils::{dirs as nvmd_dirs, help, logging::Type},
};
use anyhow::{Context, Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    process::Stdio,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::Emitter;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt, BufReader},
    process::Command,
};

/// Service name used for every entry in the OS credential store.
const KEYRING_SERVICE: &str = "nvm-desktop-git";
/// Streamed while `git clone` prints its progress blocks.
pub const CLONE_PROGRESS_EVENT: &str = "nvm-desktop://git-clone-progress";

/// A git host account. The password never lives in this struct: it is kept in
/// the system credential store and addressed by `id`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitAccount {
    /// stable id, also the keyring user name
    #[serde(default)]
    pub id: String,
    /// host used to match a repository url, e.g. `github.com`
    #[serde(default)]
    pub host: String,
    #[serde(default)]
    pub username: String,
    /// optional note shown in the ui
    #[serde(default)]
    pub label: Option<String>,
    /// explicit provider, needed for self-hosted instances whose host cannot
    /// be recognised from a well-known domain
    #[serde(default)]
    pub provider: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitConfig {
    /// shared workspace every cloned repository lands in
    #[serde(default)]
    pub root: String,
    #[serde(default)]
    pub accounts: Vec<GitAccount>,
    /// account used when the repository host matches no configured one
    #[serde(default)]
    pub default_id: Option<String>,
}

impl Default for GitConfig {
    fn default() -> Self {
        Self {
            root: default_root().to_string_lossy().to_string(),
            accounts: Vec::new(),
            default_id: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub available: bool,
    pub version: Option<String>,
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloneProgress {
    pub line: String,
}

/// What the cloned repository looks like, decided from its top-level files.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ProjectKind {
    Frontend,
    Java,
    Unknown,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClonedProject {
    pub name: String,
    pub path: String,
    pub kind: ProjectKind,
    /// `user@host` of the account that was used, if any
    pub account: Option<String>,
    /// whether the repository was added to the node project list
    pub added: bool,
}

/// A repository that already exists on the account's host, listed from the
/// GitHub / Gitee API so it can be pulled with one click.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteRepo {
    pub id: String,
    pub name: String,
    pub full_name: String,
    pub clone_url: String,
    /// browser page of the repository, opened by the "view online" action
    pub web_url: String,
    pub description: Option<String>,
    pub private: bool,
    pub updated_at: Option<String>,
    pub language: Option<String>,
    /// `github`, `gitee` or `gitlab`
    pub provider: String,
}

/// One folder inside the workspace root.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceEntry {
    pub name: String,
    pub path: String,
    pub kind: ProjectKind,
    /// custom project name, when the folder is also a registered project
    pub alias: Option<String>,
}

/// `~/WebProjects`: one folder for every cloned project, front end and back end
/// side by side, so the workspace stays predictable.
fn default_root() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("WebProjects")
}

pub async fn load_config() -> GitConfig {
    let mut config = match nvmd_dirs::git_config_path() {
        Ok(path) => help::read_json::<GitConfig>(&path)
            .await
            .unwrap_or_default(),
        Err(_) => GitConfig::default(),
    };

    if config.root.trim().is_empty() {
        config.root = default_root().to_string_lossy().to_string();
    }

    config.accounts.retain(|account| !account.id.is_empty());

    config
}

async fn save_config(config: &GitConfig) -> Result<()> {
    let path = nvmd_dirs::git_config_path()?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await.ok();
    }
    help::save_json(&path, config, None).await
}

/* ---------------------------------- secret --------------------------------- */

#[cfg(any(target_os = "windows", target_os = "macos"))]
mod secret {
    use anyhow::{Context, Result, anyhow};

    use super::KEYRING_SERVICE;

    fn entry(id: &str) -> Result<keyring::Entry> {
        keyring::Entry::new(KEYRING_SERVICE, id)
            .map_err(|err| anyhow!("credential store unavailable: {err}"))
    }

    pub fn set(id: &str, password: &str) -> Result<()> {
        entry(id)?
            .set_password(password)
            .with_context(|| "failed to save the git password")
    }

    pub fn get(id: &str) -> Result<Option<String>> {
        match entry(id)?.get_password() {
            Ok(password) => Ok(Some(password)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(err) => Err(anyhow!("failed to read the git password: {err}")),
        }
    }

    pub fn delete(id: &str) -> Result<()> {
        match entry(id)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(err) => Err(anyhow!("failed to delete the git password: {err}")),
        }
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
mod secret {
    use anyhow::{Result, bail};

    pub fn set(_id: &str, _password: &str) -> Result<()> {
        bail!("the system credential store is not supported on this platform")
    }

    pub fn get(_id: &str) -> Result<Option<String>> {
        Ok(None)
    }

    pub fn delete(_id: &str) -> Result<()> {
        Ok(())
    }
}

/* ---------------------------------- config --------------------------------- */

pub async fn set_root(root: String) -> Result<GitConfig> {
    let root = root.trim().to_string();
    if root.is_empty() {
        bail!("workspace root must not be empty");
    }

    let mut config = load_config().await;
    config.root = root;

    tokio::fs::create_dir_all(&config.root)
        .await
        .with_context(|| format!("failed to create the workspace \"{}\"", config.root))?;

    save_config(&config).await?;
    Ok(config)
}

/// Save an account; a non-empty `password` replaces whatever is stored.
pub async fn save_account(account: GitAccount, password: Option<String>) -> Result<GitConfig> {
    let host = normalize_host(&account.host);
    if host.is_empty() {
        bail!("host must not be empty");
    }
    if account.username.trim().is_empty() {
        bail!("username must not be empty");
    }

    let mut config = load_config().await;
    let id = if account.id.trim().is_empty() {
        new_id(&host)
    } else {
        account.id.clone()
    };

    let entry = GitAccount {
        id: id.clone(),
        host,
        username: account.username.trim().to_string(),
        label: account
            .label
            .map(|label| label.trim().to_string())
            .filter(|label| !label.is_empty()),
        provider: account
            .provider
            .map(|provider| provider.trim().to_ascii_lowercase())
            .filter(|provider| matches!(provider.as_str(), "github" | "gitee" | "gitlab")),
    };

    match config.accounts.iter_mut().find(|item| item.id == id) {
        Some(slot) => *slot = entry,
        None => config.accounts.push(entry),
    }

    // Always keep a usable default: the first account becomes it automatically,
    // and a stale id (deleted outside the ui) is repaired here as well.
    let default_valid = config
        .default_id
        .as_ref()
        .is_some_and(|default| config.accounts.iter().any(|item| &item.id == default));
    if !default_valid {
        config.default_id = Some(id.clone());
    }

    if let Some(password) = password.filter(|password| !password.is_empty()) {
        secret::set(&id, &password)?;
    }

    save_config(&config).await?;
    Ok(config)
}

pub async fn set_default_account(id: String) -> Result<GitConfig> {
    let mut config = load_config().await;
    if !config.accounts.iter().any(|account| account.id == id) {
        bail!("account not found: {id}");
    }

    config.default_id = Some(id);
    save_config(&config).await?;
    Ok(config)
}

pub async fn delete_account(id: String) -> Result<GitConfig> {
    if id.trim().is_empty() {
        bail!("account id must not be empty");
    }

    let mut config = load_config().await;
    config.accounts.retain(|account| account.id != id);

    // The default must never point at a removed account.
    if config.default_id.as_deref() == Some(id.as_str()) {
        config.default_id = config.accounts.first().map(|account| account.id.clone());
    }

    // A missing secret is fine: the config entry is what the ui lists.
    if let Err(err) = secret::delete(&id) {
        logging!(
            error,
            Type::Config,
            "failed to delete git credential: {err}"
        );
    }

    save_config(&config).await?;
    Ok(config)
}

/* ---------------------------------- detect --------------------------------- */

fn git_command() -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new("git");
    #[cfg(target_os = "windows")]
    {
        // Without this every git call flashes a console window.
        command.creation_flags(0x0800_0000);
    }
    command
}

pub async fn detect() -> GitStatus {
    let output = git_command().arg("--version").output().await;

    let Ok(output) = output else {
        return GitStatus {
            available: false,
            version: None,
            path: None,
        };
    };

    if !output.status.success() {
        return GitStatus {
            available: false,
            version: None,
            path: None,
        };
    }

    let version = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let version = version
        .strip_prefix("git version ")
        .unwrap_or(&version)
        .to_string();

    #[cfg(target_os = "windows")]
    let locator = "where";
    #[cfg(not(target_os = "windows"))]
    let locator = "which";

    let path = match git_command().arg(locator).arg("git").output().await {
        Ok(output) if output.status.success() => {
            let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
            text.lines().next().map(|line| line.trim().to_string())
        }
        _ => None,
    };

    GitStatus {
        available: true,
        version: Some(version),
        path,
    }
}

/* --------------------------------- remote --------------------------------- */

/// Hosts whose API we know how to page through.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Provider {
    GitHub,
    Gitee,
    GitLab,
}

const REMOTE_PAGE_SIZE: usize = 100;
/// Enough for a few thousand repositories; stops a broken pagination loop.
const REMOTE_MAX_PAGES: usize = 5;

/// The account may pin a provider for a self-hosted instance; otherwise the
/// host decides. `gitlab` inside a custom hostname is a useful last resort.
fn provider_of(host: &str, explicit: Option<&str>) -> Option<Provider> {
    match explicit
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_ascii_lowercase)
        .as_deref()
    {
        Some("github") => return Some(Provider::GitHub),
        Some("gitee") => return Some(Provider::Gitee),
        Some("gitlab") => return Some(Provider::GitLab),
        _ => {}
    }

    let host = normalize_host(host);
    if host == "github.com" || host.ends_with(".github.com") {
        return Some(Provider::GitHub);
    }
    if host == "gitee.com" || host.ends_with(".gitee.com") {
        return Some(Provider::Gitee);
    }
    // 极狐 GitLab（jihulab.com）等国内 GitLab 发行的域名不含 "gitlab"，
    // 用显式名单兜住，避免用户误以为要在平台下拉里手动选。
    if is_gitlab_host(&host) {
        return Some(Provider::GitLab);
    }
    None
}

/// 能自动识别为 GitLab 的主机名：GitLab 官方域名、含 gitlab 的自托管域名，
/// 以及已知不含 gitlab 字样的发行版域名（如极狐 jihulab.com）。
fn is_gitlab_host(host: &str) -> bool {
    if host == "gitlab.com" || host.ends_with(".gitlab.com") || host.contains("gitlab") {
        return true;
    }
    matches!(host, "jihulab.com" | "jihu-lab.com" | "gitlab.cn")
        || host.ends_with(".jihulab.com")
        || host.ends_with(".gitlab.cn")
}

fn provider_name(provider: Provider) -> &'static str {
    match provider {
        Provider::GitHub => "GitHub",
        Provider::Gitee => "Gitee",
        Provider::GitLab => "GitLab",
    }
}

/// `curl` reads its whole configuration from stdin, so the token never shows up
/// in the process list the way `-H "Authorization: …"` would.
fn curl_command() -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new("curl");
    #[cfg(target_os = "windows")]
    {
        command.creation_flags(0x0800_0000);
    }
    command
}

fn curl_quote(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

async fn curl_get(url: &str, headers: &[String]) -> Result<(u16, String)> {
    let mut config = String::from("silent\nshow-error\nlocation\nmax-time = \"40\"\n");
    config.push_str(&format!("url = \"{}\"\n", curl_quote(url)));
    for header in headers {
        config.push_str(&format!("header = \"{}\"\n", curl_quote(header)));
    }
    config.push_str("write-out = \"\\n%{http_code}\"\n");

    let mut child = curl_command()
        .args(["--config", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|err| anyhow!("curl is required to list remote repositories: {err}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(config.as_bytes()).await?;
    }

    let output = child.wait_with_output().await?;
    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
        bail!("network request failed: {detail}");
    }

    let text = String::from_utf8_lossy(&output.stdout).to_string();
    match text.rsplit_once('\n') {
        Some((body, code)) => Ok((code.trim().parse().unwrap_or(0), body.to_string())),
        None => Ok((0, text)),
    }
}

/// Short human readable reason taken from the API error envelope.
fn api_message(body: &str) -> String {
    serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|value| {
            value
                .get("error_description")
                .and_then(|message| message.as_str())
                .or_else(|| value.get("message").and_then(|message| message.as_str()))
                .or_else(|| value.get("error").and_then(|error| error.as_str()))
                .map(str::to_string)
        })
        .unwrap_or_else(|| body.trim().chars().take(200).collect())
}

/// Browser page of a repository derived from its https clone url.
fn web_url_from_clone(url: &str) -> String {
    url.trim()
        .trim_end_matches('/')
        .trim_end_matches(".git")
        .to_string()
}

fn map_github(item: &serde_json::Value) -> Option<RemoteRepo> {
    let full_name = item.get("full_name")?.as_str()?.to_string();
    let clone_url = item.get("clone_url")?.as_str()?.to_string();
    let web_url = item
        .get("html_url")
        .and_then(|value| value.as_str())
        .map(str::to_string)
        .unwrap_or_else(|| web_url_from_clone(&clone_url));

    Some(RemoteRepo {
        id: full_name.clone(),
        name: item
            .get("name")
            .and_then(|value| value.as_str())
            .unwrap_or(&full_name)
            .to_string(),
        full_name,
        clone_url,
        web_url,
        description: item
            .get("description")
            .and_then(|value| value.as_str())
            .map(str::to_string),
        private: item
            .get("private")
            .and_then(|value| value.as_bool())
            .unwrap_or(false),
        updated_at: item
            .get("updated_at")
            .and_then(|value| value.as_str())
            .map(str::to_string),
        language: item
            .get("language")
            .and_then(|value| value.as_str())
            .map(str::to_string),
        provider: "github".to_string(),
    })
}

fn map_gitee(item: &serde_json::Value) -> Option<RemoteRepo> {
    let full_name = item.get("full_name")?.as_str()?.to_string();
    let web_url = item
        .get("html_url")
        .and_then(|value| value.as_str())
        .map(|html| web_url_from_clone(html));
    // Gitee exposes no `clone_url`; the web url plus `.git` is the https remote.
    let clone_url = item
        .get("clone_url")
        .and_then(|value| value.as_str())
        .map(str::to_string)
        .or_else(|| web_url.as_ref().map(|web| format!("{web}.git")))?;
    let web_url = web_url.unwrap_or_else(|| web_url_from_clone(&clone_url));

    let private = item
        .get("private")
        .and_then(|value| value.as_bool())
        .or_else(|| {
            item.get("public")
                .and_then(|value| value.as_bool())
                .map(|public| !public)
        })
        .unwrap_or(false);

    Some(RemoteRepo {
        id: full_name.clone(),
        name: item
            .get("path")
            .and_then(|value| value.as_str())
            .or_else(|| item.get("name").and_then(|value| value.as_str()))
            .unwrap_or(&full_name)
            .to_string(),
        full_name,
        clone_url,
        web_url,
        description: item
            .get("description")
            .and_then(|value| value.as_str())
            .map(str::to_string),
        private,
        updated_at: item
            .get("updated_at")
            .and_then(|value| value.as_str())
            .map(str::to_string),
        language: item
            .get("language")
            .and_then(|value| value.as_str())
            .map(str::to_string),
        provider: "gitee".to_string(),
    })
}

fn map_gitlab(item: &serde_json::Value) -> Option<RemoteRepo> {
    let path = item.get("path")?.as_str()?;
    let full_name = item
        .get("path_with_namespace")
        .and_then(|value| value.as_str())
        .unwrap_or(path)
        .to_string();
    let id = match item.get("id")? {
        serde_json::Value::Number(number) => number.to_string(),
        serde_json::Value::String(text) => text.clone(),
        _ => return None,
    };
    let web_url = item
        .get("web_url")
        .and_then(|value| value.as_str())
        .map(str::to_string);
    let clone_url = item
        .get("http_url_to_repo")
        .and_then(|value| value.as_str())
        .map(str::to_string)
        .or_else(|| web_url.as_ref().map(|web| format!("{web}.git")))?;
    let web_url = web_url.unwrap_or_else(|| web_url_from_clone(&clone_url));
    let visibility = item
        .get("visibility")
        .and_then(|value| value.as_str())
        .unwrap_or("public");

    Some(RemoteRepo {
        id,
        name: path.to_string(),
        full_name,
        clone_url,
        web_url,
        description: item
            .get("description")
            .and_then(|value| value.as_str())
            .map(str::to_string),
        private: visibility != "public",
        // The GitLab list endpoint does not include a language field.
        language: None,
        updated_at: item
            .get("last_activity_at")
            .and_then(|value| value.as_str())
            .map(str::to_string),
        provider: "gitlab".to_string(),
    })
}

/// A custom API override wins; otherwise a self-hosted host derives its own
/// endpoint, while gitlab.com keeps the shared default.
fn gitlab_api_base(account: &GitAccount, configured: &str) -> String {
    let base = configured.trim().trim_end_matches('/');
    if !base.is_empty() && base != DEFAULT_GITLAB_API {
        return base.to_string();
    }

    let host = normalize_host(&account.host);
    if host.is_empty() || host == "gitlab.com" {
        return DEFAULT_GITLAB_API.to_string();
    }
    format!("https://{host}/api/v4")
}

/// Every repository the account owns, newest first, paged to completion.
pub async fn list_remote_repos(account_id: String) -> Result<Vec<RemoteRepo>> {
    let config = load_config().await;
    let account = config
        .accounts
        .iter()
        .find(|account| account.id == account_id)
        .ok_or_else(|| anyhow!("account not found: {account_id}"))?;

    let provider = provider_of(&account.host, account.provider.as_deref()).ok_or_else(|| {
        anyhow!(
            "listing repositories is only supported for github.com, gitee.com, gitlab.com and jihulab.com; set the provider to gitlab for self-hosted instances"
        )
    })?;

    let token = secret::get(&account.id)?
        .map(|token| token.trim().to_string())
        .filter(|token| !token.is_empty())
        .ok_or_else(|| {
            anyhow!(
                "no access token stored for {}@{}",
                account.username,
                account.host
            )
        })?;

    let settings = Config::settings().await;
    let settings = settings.data_arc();
    let (github_base, gitee_base, gitlab_base) = (
        settings.get_github_api(),
        settings.get_gitee_api(),
        settings.get_gitlab_api(),
    );
    let github_base = github_base.trim().trim_end_matches('/');
    let gitee_base = gitee_base.trim().trim_end_matches('/');
    let github_base = if github_base.is_empty() {
        DEFAULT_GITHUB_API
    } else {
        github_base
    };
    let gitee_base = if gitee_base.is_empty() {
        DEFAULT_GITEE_API
    } else {
        gitee_base
    };

    let mut repos = Vec::new();

    for page in 1..=REMOTE_MAX_PAGES {
        let (code, body) = match provider {
            Provider::GitHub => {
                let url = format!(
                    "{github_base}/user/repos?per_page={REMOTE_PAGE_SIZE}&page={page}&sort=updated&affiliation=owner"
                );
                curl_get(
                    &url,
                    &[
                        "Accept: application/vnd.github+json".to_string(),
                        format!("Authorization: Bearer {token}"),
                        "User-Agent: nvm-desktop".to_string(),
                        "X-GitHub-Api-Version: 2022-11-28".to_string(),
                    ],
                )
                .await?
            }
            Provider::Gitee => {
                let url = format!(
                    "{gitee_base}/user/repos?access_token={}&per_page={REMOTE_PAGE_SIZE}&page={page}&sort=updated",
                    encode_userinfo(&token)
                );
                curl_get(
                    &url,
                    &[
                        "Accept: application/json".to_string(),
                        "User-Agent: nvm-desktop".to_string(),
                    ],
                )
                .await?
            }
            Provider::GitLab => {
                let base = gitlab_api_base(account, &gitlab_base);
                let url = format!(
                    "{base}/projects?membership=true&per_page={REMOTE_PAGE_SIZE}&page={page}&order_by=updated_at&sort=desc"
                );
                curl_get(
                    &url,
                    &[
                        "Accept: application/json".to_string(),
                        format!("PRIVATE-TOKEN: {token}"),
                        "User-Agent: nvm-desktop".to_string(),
                    ],
                )
                .await?
            }
        };

        if code == 401 || code == 403 {
            bail!(
                "{} rejected the access token: {}",
                provider_name(provider),
                api_message(&body)
            );
        }
        if code != 200 {
            bail!(
                "{} API returned {code}: {}",
                provider_name(provider),
                api_message(&body)
            );
        }

        let items: Vec<serde_json::Value> = serde_json::from_str(&body)
            .with_context(|| format!("unexpected {} response", provider_name(provider)))?;

        let before = repos.len();
        for item in &items {
            let mapped = match provider {
                Provider::GitHub => map_github(item),
                Provider::Gitee => map_gitee(item),
                Provider::GitLab => map_gitlab(item),
            };
            if let Some(repo) = mapped {
                repos.push(repo);
            }
        }

        // A short page means the end; a page that added nothing is a guard
        // against an API ignoring `page`.
        if items.len() < REMOTE_PAGE_SIZE || repos.len() == before {
            break;
        }
    }

    Ok(repos)
}

/* ----------------------------------- clone --------------------------------- */

/// Strip scheme, user info and port, lowercase: only the bare host is compared.
fn normalize_host(raw: &str) -> String {
    let host = raw.trim();
    let host = host.rsplit("://").next().unwrap_or(host);
    let host = host.rsplit('@').next().unwrap_or(host);
    let host = host.split('/').next().unwrap_or(host);
    let host = host.split(':').next().unwrap_or(host);
    host.to_ascii_lowercase()
}

/// Split `https://host/path` into scheme, host and the remaining path.
fn split_http(url: &str) -> Option<(&'static str, String, String)> {
    let (scheme, rest) = if let Some(rest) = url.strip_prefix("https://") {
        ("https", rest)
    } else if let Some(rest) = url.strip_prefix("http://") {
        ("http", rest)
    } else {
        return None;
    };

    // Drop an inline `user@` so only the real host takes part in matching.
    let rest = rest.rsplit_once('@').map_or(rest, |(_, tail)| tail);

    Some(match rest.split_once('/') {
        Some((host, path)) => (scheme, host.to_string(), path.to_string()),
        None => (scheme, rest.to_string(), String::new()),
    })
}

/// RFC 3986 unreserved characters only, so `@`, `:`, `/` inside a password
/// cannot break the url.
fn encode_userinfo(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                out.push(byte as char)
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// Host key carried by a repository url, http(s) or ssh alike.
fn url_host(url: &str) -> String {
    match split_http(url) {
        Some((_, host, _)) => normalize_host(&host),
        None => normalize_host(url),
    }
}

/// Pick the account for a repository: an exact host match wins, otherwise the
/// configured default is used. The flag tells the ui which rule applied.
fn resolve_account<'a>(config: &'a GitConfig, url: &str) -> Option<(&'a GitAccount, bool)> {
    let host = url_host(url);
    if !host.is_empty() {
        if let Some(account) = config
            .accounts
            .iter()
            .find(|account| normalize_host(&account.host) == host)
        {
            return Some((account, false));
        }
    }

    config
        .default_id
        .as_ref()
        .and_then(|id| config.accounts.iter().find(|account| &account.id == id))
        .map(|account| (account, true))
}

/// Returns the url to clone with and the clean url to leave in `.git/config`.
/// The account is chosen by the caller so an explicitly picked one wins over
/// the host/default resolution.
fn with_credentials(url: &str, account: Option<&GitAccount>) -> (String, String) {
    let Some((scheme, host, path)) = split_http(url) else {
        // ssh / scp style urls carry no http credentials.
        return (url.to_string(), url.to_string());
    };

    let clean = match path.is_empty() {
        true => format!("{scheme}://{host}"),
        false => format!("{scheme}://{host}/{path}"),
    };

    let Some(account) = account else {
        return (clean.clone(), clean);
    };

    let password = match secret::get(&account.id) {
        Ok(Some(password)) if !password.is_empty() => password,
        Ok(_) => return (clean.clone(), clean),
        Err(err) => {
            logging!(warn, Type::Setup, "git credential read failed: {err}");
            return (clean.clone(), clean);
        }
    };

    // Gitee and GitLab accept a fixed token user in the password slot;
    // GitHub wants the real user name next to a personal access token.
    let user = match provider_of(&account.host, account.provider.as_deref()) {
        Some(Provider::Gitee) | Some(Provider::GitLab) => "oauth2",
        _ => account.username.as_str(),
    };

    let auth = format!("{}:{}@", encode_userinfo(user), encode_userinfo(&password));
    let auth_url = match path.is_empty() {
        true => format!("{scheme}://{auth}{host}"),
        false => format!("{scheme}://{auth}{host}/{path}"),
    };

    (auth_url, clean)
}

fn repo_name_from_url(url: &str) -> String {
    let trimmed = url.trim().trim_end_matches('/');
    let last = trimmed
        .rsplit(['/', ':'])
        .next()
        .unwrap_or(trimmed)
        .trim_end_matches(".git");

    last.to_string()
}

/// Keep folder names filesystem-safe; the original name stays in the ui.
fn sanitize_name(name: String) -> String {
    let name = name.trim().trim_end_matches(".git").trim();
    let cleaned: String = name
        .chars()
        .map(|ch| match ch {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            _ => ch,
        })
        .collect();

    cleaned.trim_start_matches('.').trim().to_string()
}

async fn run_clone(url: &str, dest: &Path) -> Result<()> {
    let mut child = git_command()
        .arg("clone")
        .arg("--progress")
        .arg(url)
        .arg(dest)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|err| anyhow!("failed to start git: {err}"))?;

    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| anyhow!("git produced no output stream"))?;
    let mut reader = BufReader::new(stderr);
    // Headless (MCP) callers have no window to notify.
    let app = handle::Handle::try_app_handle().cloned();

    // `git clone` repaints its progress with `\r`, so split on both markers.
    let mut line = Vec::<u8>::new();
    let mut chunk = [0u8; 2048];
    let mut last_emit = Instant::now() - Duration::from_secs(1);

    loop {
        let read = reader.read(&mut chunk).await?;
        if read == 0 {
            break;
        }

        for byte in &chunk[..read] {
            if *byte == b'\r' || *byte == b'\n' {
                if !line.is_empty() {
                    let text = String::from_utf8_lossy(&line).trim().to_string();
                    line.clear();
                    if !text.is_empty() && last_emit.elapsed() >= Duration::from_millis(80) {
                        if let Some(app) = &app {
                            let _ = app.emit(CLONE_PROGRESS_EVENT, CloneProgress { line: text });
                        }
                        last_emit = Instant::now();
                    }
                }
            } else {
                line.push(*byte);
            }
        }
    }

    if !line.is_empty() {
        let text = String::from_utf8_lossy(&line).trim().to_string();
        if !text.is_empty() {
            if let Some(app) = &app {
                let _ = app.emit(CLONE_PROGRESS_EVENT, CloneProgress { line: text });
            }
        }
    }

    let status = child.wait().await?;
    if !status.success() {
        bail!("git clone failed with status {status}");
    }

    Ok(())
}

pub async fn clone_repo(
    url: String,
    alias: Option<String>,
    root: Option<String>,
    account_id: Option<String>,
) -> Result<ClonedProject> {
    let mut url = url.trim().to_string();
    if url.is_empty() {
        bail!("repository url must not be empty");
    }

    // A bare `owner/repo` (or `repo`) is expanded with the configured clone
    // prefix. Full URLs are left untouched, so this is purely additive.
    if !url.contains("://") && !url.contains('@') {
        let settings = Config::settings().await;
        let prefix = settings.data_arc().get_clone_prefix();
        let prefix = prefix.trim().trim_end_matches('/');
        if !prefix.is_empty() {
            url = format!("{prefix}/{}", url.trim_start_matches('/'));
        }
    }

    let config = load_config().await;

    // An account picked in the ui wins; otherwise the host match / default rule
    // applies, exactly like the hint in the clone form.
    let account = match account_id.filter(|id| !id.trim().is_empty()) {
        Some(id) => Some(
            config
                .accounts
                .iter()
                .find(|account| account.id == id)
                .ok_or_else(|| anyhow!("account not found: {id}"))?,
        ),
        None => resolve_account(&config, &url).map(|(account, _)| account),
    };

    // An http(s) clone needs credentials far more often than not, so refuse
    // early instead of letting git fail with an opaque authentication error.
    if split_http(&url).is_some() && account.is_none() {
        bail!(
            "no git account configured for {}; add one before cloning",
            url_host(&url)
        );
    }

    let root_dir = PathBuf::from(
        root.filter(|root| !root.trim().is_empty())
            .unwrap_or_else(|| config.root.clone()),
    );
    if root_dir.as_os_str().is_empty() {
        bail!("workspace root is not configured");
    }

    // The folder always keeps the repository name; a custom name is only a
    // display alias on the project entry.
    let folder = sanitize_name(repo_name_from_url(&url));
    if folder.is_empty() {
        bail!("cannot derive a repository name from the url");
    }

    let alias = alias
        .map(|alias| alias.trim().to_string())
        .filter(|alias| !alias.is_empty());

    let dest = root_dir.join(&folder);
    if tokio::fs::try_exists(&dest).await.unwrap_or(false) {
        bail!("target folder already exists: {}", dest.display());
    }

    tokio::fs::create_dir_all(&root_dir)
        .await
        .with_context(|| format!("failed to create the workspace \"{}\"", root_dir.display()))?;

    let (auth_url, clean_url) = with_credentials(&url, account);

    logging!(
        info,
        Type::Setup,
        "Cloning {} into {}",
        url_host(&url),
        dest.display()
    );

    if let Err(err) = run_clone(&auth_url, &dest).await {
        // A failed clone can leave a half-written folder behind.
        tokio::fs::remove_dir_all(&dest).await.ok();
        return Err(err);
    }

    // Never keep credentials inside `.git/config`.
    if auth_url != clean_url {
        let rewritten = git_command()
            .arg("-C")
            .arg(&dest)
            .args(["remote", "set-url", "origin", &clean_url])
            .output()
            .await;

        if let Err(err) = rewritten {
            logging!(warn, Type::Setup, "failed to reset the remote url: {err}");
        }
    }

    let kind = detect_kind(&dest);
    let path = dest.to_string_lossy().to_string();

    // Only front end projects join the node project list; java and unknown
    // repositories stay in the workspace without a node version attached.
    let added = kind == ProjectKind::Frontend;
    if added {
        let now = now_iso8601();
        project::add_projects(vec![Project {
            active: true,
            name: folder.clone(),
            alias,
            path: path.clone(),
            version: None,
            create_at: Some(now.clone()),
            update_at: Some(now),
        }])
        .await?;
    }

    Ok(ClonedProject {
        name: folder,
        path,
        kind,
        account: account.map(|account| format!("{}@{}", account.username, account.host)),
        added,
    })
}

/// Classify a repository from the files sitting in its root.
fn detect_kind(dir: &Path) -> ProjectKind {
    const JAVA_MARKERS: [&str; 8] = [
        "pom.xml",
        "build.gradle",
        "build.gradle.kts",
        "settings.gradle",
        "settings.gradle.kts",
        "mvnw",
        "gradlew",
        ".mvn",
    ];

    if JAVA_MARKERS.iter().any(|file| dir.join(file).exists()) || dir.join("src/main/java").is_dir()
    {
        return ProjectKind::Java;
    }

    if dir.join("package.json").is_file() {
        return ProjectKind::Frontend;
    }

    ProjectKind::Unknown
}

/// Paths compare case- and separator-insensitively on every platform.
/// `canonicalize` returns a verbatim `\\?\C:\…` path on windows while the stored
/// project keeps `C:\…`, so the `\\?\` prefix has to be dropped or the two never
/// match and a removed project stays in the node project list.
fn path_key(path: &str) -> String {
    let mut key = path.replace('\\', "/").to_lowercase();

    if let Some(rest) = key.strip_prefix("//?/unc/") {
        // `\\?\UNC\srv\share` is the same folder as `\\srv\share`.
        key = format!("//{rest}");
    } else if let Some(rest) = key.strip_prefix("//?/") {
        key = rest.to_string();
    }

    key.trim_end_matches('/').to_string()
}

/// Every folder inside the workspace root, whether or not it is registered.
pub async fn list_workspace() -> Result<Vec<WorkspaceEntry>> {
    let config = load_config().await;
    let root = PathBuf::from(&config.root);

    if !tokio::fs::try_exists(&root).await.unwrap_or(false) {
        return Ok(Vec::new());
    }

    let aliases: HashMap<String, String> = project::fetch_projects_from_local()
        .await
        .unwrap_or_default()
        .into_iter()
        .filter_map(|project| {
            project
                .alias
                .filter(|alias| !alias.trim().is_empty())
                .map(|alias| (path_key(&project.path), alias))
        })
        .collect();

    let mut entries = Vec::new();
    let mut dir = tokio::fs::read_dir(&root).await?;

    while let Some(entry) = dir.next_entry().await? {
        if !entry.file_type().await?.is_dir() {
            continue;
        }

        let name = entry.file_name().to_string_lossy().to_string();
        // Dot folders are caches and tooling, never cloned projects.
        if name.starts_with('.') {
            continue;
        }

        let path = entry.path();
        let path = path.to_string_lossy().to_string();
        entries.push(WorkspaceEntry {
            alias: aliases.get(&path_key(&path)).cloned(),
            kind: detect_kind(Path::new(&path)),
            name,
            path,
        });
    }

    entries.sort_by_key(|entry| entry.name.to_lowercase());

    Ok(entries)
}

/// Remove a cloned repository: move the folder to the system recycle bin so a
/// wrong click stays recoverable, then drop every config entry pointing at it.
pub async fn remove_workspace(path: String) -> Result<()> {
    let target = PathBuf::from(&path);
    if !tokio::fs::try_exists(&target).await.unwrap_or(false) {
        bail!("folder no longer exists: {}", target.display());
    }

    let config = load_config().await;
    let root = tokio::fs::canonicalize(&config.root)
        .await
        .with_context(|| format!("workspace root is missing: {}", config.root))?;
    let target = tokio::fs::canonicalize(&target).await?;

    // Only a direct child of the workspace may go; a crafted path must never
    // be able to reach anything else on disk.
    if target.parent() != Some(root.as_path()) || !target.is_dir() {
        bail!("refusing to remove a folder outside the workspace");
    }

    // Delete the folder first: if the recycle bin refuses (a file is locked, for
    // instance), the project entry must stay intact so the list still matches
    // what is on disk. The pre-canonical path goes to the shell, which does not
    // understand the `\\?\` form.
    trash::delete(Path::new(&path))
        .map_err(|err| anyhow!("failed to move the folder to the trash: {err}"))?;

    // Now drop every trace of the folder from the node project list and the
    // groups. Failures here are logged rather than surfaced: the folder is
    // already gone, so an error toast would only look like nothing was deleted.
    let list = project::fetch_projects_from_local()
        .await
        .unwrap_or_default();
    let key = path_key(&target.to_string_lossy());
    let kept: Vec<Project> = list
        .iter()
        .filter(|project| path_key(&project.path) != key)
        .cloned()
        .collect();

    if kept.len() != list.len() {
        if let Err(err) =
            project::update_projects(&IProjects { list: Some(kept) }, None, true).await
        {
            logging!(
                error,
                Type::Setup,
                "failed to unregister the removed project: {err}"
            );
        }
    }

    // Groups keep project paths, so drop the removed one instead of leaving a
    // dangling entry behind.
    let mut groups = group::group_list_with_sync().await.unwrap_or_default();
    let mut groups_changed = false;
    for entry in groups.iter_mut() {
        let before = entry.projects.len();
        entry.projects.retain(|path| path_key(path) != key);
        groups_changed |= entry.projects.len() != before;
    }
    if groups_changed {
        if let Err(err) = group::update_groups(groups).await {
            logging!(
                error,
                Type::Setup,
                "failed to drop the removed project from its group: {err}"
            );
        }
    }

    Ok(())
}

fn new_id(host: &str) -> String {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|time| time.as_millis())
        .unwrap_or_default();
    format!("{}-{}", host.replace('.', "-"), stamp)
}

/* ----------------------------------- time ---------------------------------- */

/// Minimal UTC ISO-8601 stamp, so the project list keeps the same shape the ui
/// already renders without pulling in a date crate.
fn now_iso8601() -> String {
    let total = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;

    let days = total.div_euclid(86_400);
    let seconds = total.rem_euclid(86_400);

    let (year, month, day) = civil_from_days(days);
    let (hour, minute, second) = (seconds / 3600, (seconds % 3600) / 60, seconds % 60);

    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

/// Howard Hinnant's `civil_from_days`, valid for any proleptic Gregorian date.
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;

    (if month <= 2 { year + 1 } else { year }, month, day)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_is_normalized() {
        assert_eq!(normalize_host("https://GitHub.com"), "github.com");
        assert_eq!(normalize_host("gitlab.local:8443"), "gitlab.local");
        assert_eq!(normalize_host("alice@example.com"), "example.com");
    }

    #[test]
    fn urls_split_into_scheme_host_and_path() {
        assert_eq!(
            split_http("https://github.com/foo/bar.git"),
            Some(("https", "github.com".to_string(), "foo/bar.git".to_string()))
        );
        assert_eq!(
            split_http("http://git.local:8080/a/b"),
            Some(("http", "git.local:8080".to_string(), "a/b".to_string()))
        );
        assert_eq!(
            split_http("git@github.com:foo/bar.git"),
            None,
            "ssh urls carry no http credentials"
        );
    }

    #[test]
    fn credentials_stay_out_of_the_clean_url() {
        let mut config = GitConfig::default();
        config.accounts.push(GitAccount {
            id: "x".to_string(),
            host: "github.com".to_string(),
            username: "alice".to_string(),
            label: None,
            provider: None,
        });

        let (auth, clean) = with_credentials("https://github.com/a/b.git", config.accounts.first());
        assert_eq!(clean, "https://github.com/a/b.git");
        // No secret is stored in this test, so both sides stay identical.
        assert_eq!(auth, clean);
    }

    fn account(id: &str, host: &str, username: &str) -> GitAccount {
        GitAccount {
            id: id.to_string(),
            host: host.to_string(),
            username: username.to_string(),
            label: None,
            provider: None,
        }
    }

    #[test]
    fn host_match_wins_and_default_covers_the_rest() {
        let mut config = GitConfig::default();
        config.accounts.push(account("a", "github.com", "alice"));
        config.accounts.push(account("b", "gitlab.local", "bob"));
        config.default_id = Some("b".to_string());

        let (matched, by_default) =
            resolve_account(&config, "https://github.com/x/y.git").expect("host match");
        assert_eq!(matched.username, "alice");
        assert!(!by_default);

        let (fallback, by_default) =
            resolve_account(&config, "https://bitbucket.org/x/y.git").expect("default");
        assert_eq!(fallback.username, "bob");
        assert!(by_default);
    }

    #[test]
    fn ssh_urls_resolve_by_host_without_credentials() {
        let mut config = GitConfig::default();
        config.accounts.push(account("a", "github.com", "alice"));

        let (matched, _) = resolve_account(&config, "git@github.com:foo/bar.git").expect("match");
        assert_eq!(matched.username, "alice");

        // ssh clone urls are used verbatim, never rewritten with a password.
        let (auth, clean) = with_credentials("git@github.com:foo/bar.git", config.accounts.first());
        assert_eq!(auth, "git@github.com:foo/bar.git");
        assert_eq!(clean, auth);
    }

    #[test]
    fn no_account_and_no_default_resolves_to_none() {
        let config = GitConfig::default();
        assert!(resolve_account(&config, "https://github.com/a/b.git").is_none());
        assert_eq!(url_host("https://GitHub.com/a/b.git"), "github.com");
        assert_eq!(url_host("git@GitHub.com:a/b.git"), "github.com");
    }

    #[test]
    fn kinds_are_detected_from_root_files() {
        let base = std::env::temp_dir().join(format!("nvmd-git-kind-{}", std::process::id()));
        let front = base.join("front");
        let java = base.join("java");
        let bare = base.join("bare");

        std::fs::create_dir_all(&front).expect("front dir");
        std::fs::create_dir_all(java.join("src/main/java")).expect("java dir");
        std::fs::create_dir_all(&bare).expect("bare dir");
        std::fs::write(front.join("package.json"), "{}").expect("package.json");

        assert_eq!(detect_kind(&front), ProjectKind::Frontend);
        assert_eq!(detect_kind(&java), ProjectKind::Java);
        assert_eq!(detect_kind(&bare), ProjectKind::Unknown);

        std::fs::remove_dir_all(&base).ok();
    }

    #[test]
    fn path_keys_ignore_separators_and_case() {
        assert_eq!(path_key("C:\\Work\\Demo\\"), "c:/work/demo");
        assert_eq!(path_key("/home/demo/"), "/home/demo");
    }

    #[test]
    fn path_keys_match_canonical_and_stored_paths() {
        // `canonicalize` prefixes windows paths with `\\?\`; the stored project
        // path does not, and both must produce the same key.
        assert_eq!(
            path_key("\\\\?\\C:\\Work\\Demo"),
            path_key("C:\\Work\\Demo")
        );
        assert_eq!(path_key("\\\\?\\UNC\\srv\\share\\demo"), "//srv/share/demo");
    }

    #[test]
    fn userinfo_is_percent_encoded() {
        assert_eq!(encode_userinfo("p@ss:word"), "p%40ss%3Aword");
        assert_eq!(encode_userinfo("plain"), "plain");
    }

    #[test]
    fn repository_name_comes_from_the_url() {
        assert_eq!(repo_name_from_url("https://github.com/a/b.git"), "b");
        assert_eq!(repo_name_from_url("git@github.com:a/b.git"), "b");
        assert_eq!(repo_name_from_url("https://github.com/a/b/"), "b");
    }

    #[test]
    fn folder_names_are_safe() {
        assert_eq!(sanitize_name("my:repo".to_string()), "my-repo");
        assert_eq!(sanitize_name(".hidden".to_string()), "hidden");
    }

    #[test]
    fn iso_stamp_is_well_formed() {
        let stamp = now_iso8601();
        assert_eq!(stamp.len(), 20, "unexpected stamp: {stamp}");
        assert!(stamp.ends_with('Z'));
    }

    #[test]
    fn providers_come_from_the_host() {
        assert_eq!(provider_of("github.com", None), Some(Provider::GitHub));
        assert_eq!(
            provider_of("https://Gitee.com/acme", None),
            Some(Provider::Gitee)
        );
        assert_eq!(provider_of("gitlab.com", None), Some(Provider::GitLab));
        assert_eq!(provider_of("gitlab.internal", None), Some(Provider::GitLab));
        assert_eq!(provider_of("jihulab.com", None), Some(Provider::GitLab));
        // 用户直接把登录页 URL 粘进 host 框，normalize_host 会剥掉路径
        assert_eq!(
            provider_of("https://jihulab.com/users/sign_in", None),
            Some(Provider::GitLab)
        );
        assert_eq!(
            provider_of("git.example.com", Some("gitlab")),
            Some(Provider::GitLab)
        );
        assert_eq!(provider_of("git.example.com", None), None);
    }

    #[test]
    fn github_repositories_map_from_the_api_shape() {
        let item = serde_json::json!({
            "full_name": "acme/web",
            "name": "web",
            "clone_url": "https://github.com/acme/web.git",
            "description": "demo",
            "private": true,
            "updated_at": "2026-01-02T03:04:05Z",
            "language": "TypeScript"
        });

        let repo = map_github(&item).expect("mapped");
        assert_eq!(repo.name, "web");
        assert_eq!(repo.clone_url, "https://github.com/acme/web.git");
        assert_eq!(repo.web_url, "https://github.com/acme/web");
        assert_eq!(repo.provider, "github");
        assert!(repo.private);
    }

    #[test]
    fn gitee_repositories_build_the_clone_url_from_html_url() {
        let item = serde_json::json!({
            "full_name": "acme/web",
            "path": "web",
            "html_url": "https://gitee.com/acme/web",
            "public": false,
            "updated_at": "2026-01-02T03:04:05Z"
        });

        let repo = map_gitee(&item).expect("mapped");
        assert_eq!(repo.name, "web");
        assert_eq!(repo.clone_url, "https://gitee.com/acme/web.git");
        assert_eq!(repo.web_url, "https://gitee.com/acme/web");
        assert_eq!(repo.provider, "gitee");
        assert!(repo.private);
    }

    #[test]
    fn gitlab_repositories_map_from_the_api_shape() {
        let item = serde_json::json!({
            "id": 42,
            "name": "web",
            "path": "web",
            "path_with_namespace": "acme/web",
            "http_url_to_repo": "https://gitlab.com/acme/web.git",
            "web_url": "https://gitlab.com/acme/web",
            "visibility": "private",
            "last_activity_at": "2026-01-02T03:04:05Z"
        });

        let repo = map_gitlab(&item).expect("mapped");
        assert_eq!(repo.id, "42");
        assert_eq!(repo.name, "web");
        assert_eq!(repo.clone_url, "https://gitlab.com/acme/web.git");
        assert_eq!(repo.provider, "gitlab");
        assert!(repo.private);
    }

    #[test]
    fn gitlab_api_base_prefers_override_then_derives_from_host() {
        let gitlab = account("g", "gitlab.internal", "alice");
        assert_eq!(
            gitlab_api_base(&gitlab, DEFAULT_GITLAB_API),
            "https://gitlab.internal/api/v4"
        );
        assert_eq!(
            gitlab_api_base(&gitlab, "https://git.example.com/api/v4/"),
            "https://git.example.com/api/v4"
        );
        let public = account("g", "gitlab.com", "alice");
        assert_eq!(
            gitlab_api_base(&public, DEFAULT_GITLAB_API),
            DEFAULT_GITLAB_API
        );
        let jihu = account("g", "jihulab.com", "alice");
        assert_eq!(
            gitlab_api_base(&jihu, DEFAULT_GITLAB_API),
            "https://jihulab.com/api/v4"
        );
    }

    #[test]
    fn api_message_surfaces_granular_scope_hint() {
        let body = r#"{"error":"insufficient_granular_scope","error_description":"Access denied: This operation requires a fine-grained personal access token with the following user permissions: [Project: Read]."}"#;
        assert_eq!(
            api_message(body),
            "Access denied: This operation requires a fine-grained personal access token with the following user permissions: [Project: Read]."
        );
    }

    #[test]
    fn curl_config_values_are_escaped() {
        assert_eq!(curl_quote("a\"b\\c"), "a\\\"b\\\\c");
    }
}
