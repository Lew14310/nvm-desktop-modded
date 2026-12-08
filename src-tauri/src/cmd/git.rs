use super::CmdResult;
use crate::{
    cmd::StringifyErr,
    core::git::{
        self, ClonedProject, GitAccount, GitConfig, GitStatus, RemoteRepo, WorkspaceEntry,
    },
};

/// whether the machine has a usable `git` binary
#[tauri::command]
pub async fn git_status() -> CmdResult<GitStatus> {
    Ok(git::detect().await)
}

/// workspace root + configured accounts (never includes passwords)
#[tauri::command]
pub async fn git_config_get() -> CmdResult<GitConfig> {
    Ok(git::load_config().await)
}

/// change the shared workspace root
#[tauri::command]
pub async fn git_root_set(root: String) -> CmdResult<GitConfig> {
    git::set_root(root).await.stringify_err()
}

/// create or update an account; `password` is optional so editing the host or
/// user name alone does not wipe the stored secret
#[tauri::command]
pub async fn git_account_save(
    account: GitAccount,
    password: Option<String>,
) -> CmdResult<GitConfig> {
    git::save_account(account, password).await.stringify_err()
}

#[tauri::command]
pub async fn git_account_delete(id: String) -> CmdResult<GitConfig> {
    git::delete_account(id).await.stringify_err()
}

/// mark an account as the fallback for hosts without their own entry
#[tauri::command]
pub async fn git_account_default(id: String) -> CmdResult<GitConfig> {
    git::set_default_account(id).await.stringify_err()
}

/// folders currently sitting in the workspace root
#[tauri::command]
pub async fn git_workspace_list() -> CmdResult<Vec<WorkspaceEntry>> {
    git::list_workspace().await.stringify_err()
}

/// unregister a cloned repository and move its folder to the recycle bin
#[tauri::command]
pub async fn git_workspace_remove(path: String) -> CmdResult<()> {
    git::remove_workspace(path).await.stringify_err()
}

/// clone a repository into the workspace and register it; `alias` is only a
/// display name, the folder keeps the repository name. `account_id` overrides
/// the host/default matching when the ui already picked an account.
#[tauri::command]
pub async fn git_clone(
    url: String,
    alias: Option<String>,
    root: Option<String>,
    account_id: Option<String>,
) -> CmdResult<ClonedProject> {
    git::clone_repo(url, alias, root, account_id)
        .await
        .stringify_err()
}

/// every repository the account owns on github.com / gitee.com / gitlab.com
#[tauri::command]
pub async fn git_remote_repos(account_id: String) -> CmdResult<Vec<RemoteRepo>> {
    git::list_remote_repos(account_id).await.stringify_err()
}
