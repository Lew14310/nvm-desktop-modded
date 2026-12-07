use super::CmdResult;
use crate::{cmd::StringifyErr, core::pnpm};
use std::collections::HashMap;

/// Installed pnpm versions keyed by Node version.
#[tauri::command]
pub async fn pnpm_versions() -> CmdResult<HashMap<String, String>> {
    pnpm::installed_versions().await.stringify_err()
}

/// Install pnpm globally into one Node version's directory.
#[tauri::command]
pub async fn pnpm_install(version: String, pnpm_version: String) -> CmdResult<String> {
    pnpm::install(&version, &pnpm_version).await.stringify_err()
}
