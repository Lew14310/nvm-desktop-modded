//! JDK release catalog.
//!
//! Oracle has no public download API, and Adoptium only serves OpenJDK builds,
//! so both vendors are read from the Foojay Disco API (`/disco/v3.0/packages`) —
//! it indexes Oracle's artifacts and Eclipse Temurin's OpenJDK builds alike.
//! Archives are `zip` on Windows and `tar.gz` everywhere else.

use crate::{
    config::{Config, DEFAULT_JDK_API},
    core::handle,
    utils::{dirs as nvmd_dirs, help},
};
use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::Emitter;

/// A cached catalog older than this is refreshed on the next load.
const CACHE_TTL_SECONDS: u64 = 60 * 60 * 12;
/// Streamed while an archive is written to disk.
pub const JDK_DOWNLOAD_EVENT: &str = "nvm-desktop://jdk-download-progress";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JdkRelease {
    /// exact java version, e.g. `21.0.12.1`
    pub version: String,
    /// feature release, e.g. `21`
    pub major: u32,
    /// `oracle` or `openjdk`
    pub vendor: String,
    pub lts: bool,
    /// archive size in bytes
    pub size: u64,
    pub filename: String,
    /// redirect that hands the archive over
    pub url: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct JdkCache {
    #[serde(default)]
    fetched_at: u64,
    #[serde(default)]
    items: Vec<JdkRelease>,
}

/// Progress of one archive being fetched into `~/.nvmd/jdk`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JdkDownloadProgress {
    pub filename: String,
    pub received: u64,
    /// 0 when the catalog did not report a size
    pub total: u64,
    pub done: bool,
    pub path: Option<String>,
    pub error: Option<String>,
}

fn now_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_secs())
        .unwrap_or_default()
}

fn platform_os() -> &'static str {
    match std::env::consts::OS {
        "windows" => "windows",
        "macos" => "macos",
        _ => "linux",
    }
}

fn platform_arch() -> &'static str {
    match std::env::consts::ARCH {
        "aarch64" => "aarch64",
        _ => "x64",
    }
}

/// Foojay serves `zip` for Windows and `tar.gz` (plus `dmg`/`pkg`) for macOS and
/// Linux. Asking every platform for `zip` silently returns zero rows there, so
/// the archive type has to follow the OS.
fn platform_archive() -> &'static str {
    if std::env::consts::OS == "windows" {
        "zip"
    } else {
        "tar.gz"
    }
}

/// `https://api.foojay.io/disco/v3.0` is the **endpoint index** — it answers with
/// a list of `{"uri": ...}` entries and no release fields at all, which used to
/// come back as "0 rows, 0 errors". The catalog itself lives under `/packages`;
/// older configs stored the bare base, so append it unless it is already there.
fn catalog_endpoint(api: &str) -> String {
    let api = api.trim().trim_end_matches('/');
    if api.ends_with("/packages") {
        api.to_string()
    } else {
        format!("{api}/packages")
    }
}

async fn curl_json(url: &str) -> Result<String> {
    let output = tokio::process::Command::new("curl")
        .args([
            "--silent",
            "--show-error",
            "--fail",
            "--location",
            "--max-time",
            "30",
            "--user-agent",
            "nvm-desktop",
            url,
        ])
        .output()
        .await
        .context("failed to run curl; a system curl is required to list JDK releases")?;

    if !output.status.success() {
        bail!(
            "the JDK catalog is unreachable: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

/// Numeric parts of `21.0.12.1+2`, comparable component by component.
fn version_key(value: &str) -> Vec<u64> {
    value
        .split(|ch: char| !ch.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .map(|part| part.parse::<u64>().unwrap_or(0))
        .collect()
}

fn map_release(item: &serde_json::Value, vendor: &str) -> Option<JdkRelease> {
    let url = item
        .get("links")?
        .get("pkg_download_redirect")?
        .as_str()?
        .to_string();

    Some(JdkRelease {
        version: item.get("java_version")?.as_str()?.to_string(),
        major: item.get("major_version")?.as_u64()? as u32,
        vendor: vendor.to_string(),
        lts: item
            .get("term_of_support")
            .and_then(|value| value.as_str())
            .map(|value| value == "lts")
            .unwrap_or(false),
        size: item
            .get("size")
            .and_then(|value| value.as_u64())
            .unwrap_or(0),
        filename: item
            .get("filename")
            .and_then(|value| value.as_str())
            .unwrap_or_default()
            .to_string(),
        url,
    })
}

async fn fetch_vendor(distribution: &str, vendor: &str) -> Result<Vec<JdkRelease>> {
    let api = Config::settings().await.data_arc().get_jdk_api();
    let api = api.trim();
    let api = if api.is_empty() { DEFAULT_JDK_API } else { api };
    let endpoint = catalog_endpoint(api);
    // Every GA archive, not just the newest build per major: the draw-down
    // list shows the patch releases the same way the node page does.
    let url = format!(
        "{endpoint}?distribution={distribution}&operating_system={}&architecture={}&package_type=jdk&release_status=ga&archive_type={}",
        platform_os(),
        platform_arch(),
        platform_archive()
    );
    let body = curl_json(&url).await?;
    let json: serde_json::Value = serde_json::from_str(&body)
        .with_context(|| format!("unexpected response while listing {vendor} builds"))?;

    let items = json
        .get("result")
        .and_then(|value| value.as_array())
        .cloned()
        .unwrap_or_default();

    let mut releases: Vec<JdkRelease> = Vec::new();
    for item in items {
        let Some(release) = map_release(&item, vendor) else {
            continue;
        };
        // The same java version can be listed twice across GA rebuilds.
        if releases
            .iter()
            .any(|entry| entry.major == release.major && entry.version == release.version)
        {
            continue;
        }
        releases.push(release);
    }

    // A 200 with nothing usable is the difference between "the filter is wrong"
    // and "the network is down"; without this the caller bails with an empty
    // reason and the page only shows "failed to load the JDK catalog: ".
    if releases.is_empty() {
        bail!(
            "{distribution} returned no {} packages for {}/{} (endpoint: {url})",
            platform_archive(),
            platform_os(),
            platform_arch()
        );
    }

    Ok(releases)
}

async fn read_cache() -> JdkCache {
    match nvmd_dirs::jdk_versions_path() {
        Ok(path) => help::read_json::<JdkCache>(&path).await.unwrap_or_default(),
        Err(_) => JdkCache::default(),
    }
}

async fn save_cache(items: &[JdkRelease]) -> Result<()> {
    let path = nvmd_dirs::jdk_versions_path()?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await.ok();
    }
    let cache = JdkCache {
        fetched_at: now_seconds(),
        items: items.to_vec(),
    };
    help::save_json(&path, &cache, None).await
}

/// Oracle and OpenJDK releases side by side, newest feature release first.
/// `fetch` forces a network refresh; otherwise the cached copy is served until
/// it ages out.
pub async fn version_list(fetch: bool) -> Result<Vec<JdkRelease>> {
    let cache = read_cache().await;
    let fresh = now_seconds().saturating_sub(cache.fetched_at) < CACHE_TTL_SECONDS;

    if !fetch && fresh && !cache.items.is_empty() {
        return Ok(cache.items);
    }

    let (oracle, openjdk) = tokio::join!(
        fetch_vendor("oracle", "oracle"),
        fetch_vendor("temurin", "openjdk")
    );

    let mut items = Vec::new();
    let mut errors = Vec::new();
    match oracle {
        Ok(list) => items.extend(list),
        Err(err) => errors.push(err.to_string()),
    }
    match openjdk {
        Ok(list) => items.extend(list),
        Err(err) => errors.push(err.to_string()),
    }

    if items.is_empty() {
        // Offline with a stale cache: better than an empty page.
        if !cache.items.is_empty() {
            return Ok(cache.items);
        }
        bail!("failed to load the JDK catalog: {}", errors.join(" / "));
    }

    items.sort_by(|a, b| {
        b.major
            .cmp(&a.major)
            .then_with(|| version_key(&b.version).cmp(&version_key(&a.version)))
    });
    save_cache(&items).await.ok();

    Ok(items)
}

/* -------------------------------- downloads ------------------------------- */

fn emit_progress(payload: JdkDownloadProgress) {
    // Headless (MCP) downloads have no window to stream progress to.
    if let Some(app) = handle::Handle::try_app_handle() {
        let _ = app.emit(JDK_DOWNLOAD_EVENT, payload);
    }
}

fn safe_name(filename: &str) -> String {
    let name = filename
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .trim()
        .to_string();
    if name.is_empty() || name.contains("..") {
        "jdk-archive.zip".to_string()
    } else {
        name
    }
}

/// Archives already sitting in `~/.nvmd/jdk`, by file name.
pub async fn downloaded() -> Vec<String> {
    let Ok(dir) = nvmd_dirs::jdk_dir() else {
        return Vec::new();
    };
    let Ok(mut entries) = tokio::fs::read_dir(&dir).await else {
        return Vec::new();
    };

    let mut names = Vec::new();
    while let Ok(Some(entry)) = entries.next_entry().await {
        let Some(name) = entry.file_name().to_str().map(str::to_string) else {
            continue;
        };
        if !name.ends_with(".part") {
            names.push(name);
        }
    }
    names.sort();

    names
}

/// Stream one archive into `~/.nvmd/jdk` with the system curl, emitting the
/// byte count so the page can draw a real progress bar instead of a spinner.
pub async fn download(url: String, filename: String, total: u64) -> Result<()> {
    if !url.starts_with("https://") {
        bail!("refusing to download from an insecure url");
    }

    let dir = nvmd_dirs::jdk_dir()?;
    tokio::fs::create_dir_all(&dir).await.ok();

    let name = safe_name(&filename);
    let target = dir.join(&name);
    let part = dir.join(format!("{name}.part"));

    if tokio::fs::try_exists(&target).await.unwrap_or(false) {
        emit_progress(JdkDownloadProgress {
            filename: name,
            received: total,
            total,
            done: true,
            path: Some(target.to_string_lossy().to_string()),
            error: None,
        });
        return Ok(());
    }

    let _ = tokio::fs::remove_file(&part).await;

    let mut child = tokio::process::Command::new("curl")
        .args([
            "--silent",
            "--show-error",
            "--fail",
            "--location",
            "--retry",
            "2",
            "--output",
        ])
        .arg(&part)
        .arg(&url)
        .spawn()
        .context("failed to run curl; a system curl is required to download")?;

    emit_progress(JdkDownloadProgress {
        filename: name.clone(),
        received: 0,
        total,
        done: false,
        path: None,
        error: None,
    });

    loop {
        tokio::select! {
            status = child.wait() => {
                let status = status?;
                if !status.success() {
                    let _ = tokio::fs::remove_file(&part).await;
                    let message = format!("download failed with status {status}");
                    emit_progress(JdkDownloadProgress {
                        filename: name.clone(),
                        received: 0,
                        total,
                        done: false,
                        path: None,
                        error: Some(message.clone()),
                    });
                    bail!("{message}");
                }
                break;
            }
            _ = tokio::time::sleep(Duration::from_millis(400)) => {
                let received = tokio::fs::metadata(&part)
                    .await
                    .map(|meta| meta.len())
                    .unwrap_or(0);
                emit_progress(JdkDownloadProgress {
                    filename: name.clone(),
                    received,
                    total,
                    done: false,
                    path: None,
                    error: None,
                });
            }
        }
    }

    tokio::fs::rename(&part, &target)
        .await
        .with_context(|| format!("failed to finish {}", target.display()))?;

    emit_progress(JdkDownloadProgress {
        filename: name,
        received: total,
        total,
        done: true,
        path: Some(target.to_string_lossy().to_string()),
        error: None,
    });

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_keys_compare_numerically() {
        assert!(version_key("21.0.12.1") > version_key("21.0.9"));
        assert!(version_key("27.0.1.1") > version_key("27.0.1"));
        assert!(version_key("11.0.32") < version_key("17.0.2"));
    }

    #[test]
    fn mapping_reads_the_redirect_link() {
        let item = serde_json::json!({
            "java_version": "21.0.12.1",
            "major_version": 21,
            "term_of_support": "lts",
            "size": 196945976,
            "filename": "jdk-21.0.12.1_windows-x64_bin.zip",
            "links": {
                "pkg_download_redirect": "https://api.foojay.io/disco/v3.0/ids/abc/redirect"
            }
        });

        let release = map_release(&item, "oracle").expect("mapped");
        assert_eq!(release.major, 21);
        assert!(release.lts);
        assert_eq!(release.vendor, "oracle");
        assert_eq!(
            release.url,
            "https://api.foojay.io/disco/v3.0/ids/abc/redirect"
        );
    }

    /// The bare `/disco/v3.0` base is the endpoint *index*; hitting it returns
    /// `{"result":[{"uri":...}]}` with no release fields, so the catalog has to
    /// come from `/packages`. Old configs still store the bare base.
    #[test]
    fn catalog_endpoint_points_at_packages() {
        assert_eq!(
            catalog_endpoint("https://api.foojay.io/disco/v3.0"),
            "https://api.foojay.io/disco/v3.0/packages"
        );
        assert_eq!(
            catalog_endpoint("https://api.foojay.io/disco/v3.0/"),
            "https://api.foojay.io/disco/v3.0/packages"
        );
        assert_eq!(
            catalog_endpoint("  https://api.foojay.io/disco/v3.0/packages  "),
            "https://api.foojay.io/disco/v3.0/packages"
        );
    }

    /// macOS/Linux only publish `tar.gz`; asking for `zip` there yields 0 rows.
    #[test]
    fn archive_type_follows_the_platform() {
        let archive = platform_archive();
        assert!(matches!(archive, "zip" | "tar.gz"), "unexpected {archive}");
        if std::env::consts::OS == "windows" {
            assert_eq!(archive, "zip");
        } else {
            assert_eq!(archive, "tar.gz");
        }
    }
}
