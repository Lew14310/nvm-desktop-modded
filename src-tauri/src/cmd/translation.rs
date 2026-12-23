//! 完整翻译词库（外部压缩包）导入 / 状态 / 移除。
//!
//! 安装包只内置一份小词库；完整 ECDICT 词库压缩包（`.json.gz`，约 22MB）单独分发。
//! 用户在「设置 → 翻译」里选择压缩包后，这里自动解压到数据目录
//! `<数据目录>/dict/zh-en-dict-full.json`，前端通过资源协议读取；移除即恢复内置词库。

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use tauri::Emitter;

use super::CmdResult;
use crate::utils::dirs;

const PACK_FILE: &str = "zh-en-dict-full.json";
const META_FILE: &str = "zh-en-dict-full.meta.json";
const TMP_FILE: &str = "zh-en-dict-full.json.tmp";
/// 解压上限：防止异常 / 恶意压缩包把磁盘写满（正常完整词库约 60MB）
const MAX_UNPACKED_BYTES: u64 = 256 * 1024 * 1024;

pub const PACK_CHANGED_EVENT: &str = "nvmd-translation-pack-changed";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PackMeta {
    #[serde(default)]
    pub version: u32,
    #[serde(default)]
    pub words: u64,
    #[serde(default)]
    pub terms: u64,
    #[serde(default)]
    pub built_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslationPackStatus {
    pub installed: bool,
    /// 解压后的完整词库 JSON 绝对路径（未安装时也返回预期路径）
    pub path: String,
    /// 解压后的 JSON 字节数
    pub bytes: u64,
    /// 导入的压缩包字节数
    pub archive_bytes: u64,
    /// 导入时间（毫秒时间戳）
    pub imported_at: u64,
    pub meta: Option<PackMeta>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct StoredMeta {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    words: u64,
    #[serde(default)]
    terms: u64,
    #[serde(default)]
    built_at: String,
    #[serde(default)]
    imported_at: u64,
    #[serde(default)]
    archive_bytes: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn pack_dir() -> Result<PathBuf, String> {
    dirs::nvmd_home_dir()
        .map(|dir| dir.join("dict"))
        .map_err(|err| format!("无法定位数据目录：{err}"))
}

fn status_sync() -> Result<TranslationPackStatus, String> {
    let dir = pack_dir()?;
    let path = dir.join(PACK_FILE);
    let installed = path.is_file();
    let bytes = if installed {
        fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0)
    } else {
        0
    };
    let stored = fs::read_to_string(dir.join(META_FILE))
        .ok()
        .and_then(|text| serde_json::from_str::<StoredMeta>(&text).ok())
        .unwrap_or_default();
    Ok(TranslationPackStatus {
        installed,
        path: path.to_string_lossy().to_string(),
        bytes,
        archive_bytes: stored.archive_bytes,
        imported_at: stored.imported_at,
        meta: installed.then_some(PackMeta {
            version: stored.version,
            words: stored.words,
            terms: stored.terms,
            built_at: stored.built_at,
        }),
    })
}

/// 词库 JSON 开头是 `{"v":2,"meta":{...},"w":...}`，读取前几 KB 拿到统计信息
fn extract_pack_meta(prefix: &str) -> PackMeta {
    let Some(meta_at) = prefix.find("\"meta\"") else {
        return PackMeta::default();
    };
    let rest = &prefix[meta_at..];
    let Some(open) = rest.find('{') else {
        return PackMeta::default();
    };
    let Some(close) = rest[open..].find('}') else {
        return PackMeta::default();
    };
    serde_json::from_str(&rest[open..=open + close]).unwrap_or_default()
}

fn import_sync(source: &str) -> Result<TranslationPackStatus, String> {
    let input = PathBuf::from(source.trim());
    if input.as_os_str().is_empty() {
        return Err("词典压缩包路径不能为空".to_string());
    }
    if !input.is_file() {
        return Err("找不到所选的词典压缩包".to_string());
    }
    let file = File::open(&input).map_err(|err| format!("无法打开词典压缩包：{err}"))?;
    let archive_bytes = file.metadata().map(|meta| meta.len()).unwrap_or(0);

    let dir = pack_dir()?;
    fs::create_dir_all(&dir).map_err(|err| format!("无法创建词典目录：{err}"))?;
    let tmp = dir.join(TMP_FILE);
    let dest = dir.join(PACK_FILE);

    let mut decoder = GzDecoder::new(file).take(MAX_UNPACKED_BYTES + 1);
    let mut out = File::create(&tmp).map_err(|err| format!("无法写入词典文件：{err}"))?;
    let copied = std::io::copy(&mut decoder, &mut out).map_err(|err| {
        let _ = fs::remove_file(&tmp);
        format!("词典压缩包解压失败：{err}")
    })?;
    if copied > MAX_UNPACKED_BYTES {
        let _ = fs::remove_file(&tmp);
        return Err("词典压缩包解压后体积超出上限（256MB）".to_string());
    }
    if copied < 1024 {
        let _ = fs::remove_file(&tmp);
        return Err("词典压缩包内容为空或不是有效的词库文件".to_string());
    }
    out.flush()
        .map_err(|err| format!("写入词典文件失败：{err}"))?;
    drop(out);

    let mut prefix_bytes = Vec::with_capacity(4096);
    File::open(&tmp)
        .and_then(|handle| handle.take(4096).read_to_end(&mut prefix_bytes))
        .map_err(|err| {
            let _ = fs::remove_file(&tmp);
            format!("读取词典文件失败：{err}")
        })?;
    let prefix = String::from_utf8_lossy(&prefix_bytes);
    if !prefix.starts_with("{\"v\":") {
        let _ = fs::remove_file(&tmp);
        return Err(
            "所选压缩包不是翻译词库（需要 zh-en-dict-full 的 .json.gz 压缩包）".to_string(),
        );
    }
    let meta = extract_pack_meta(&prefix);

    if dest.exists() {
        let _ = fs::remove_file(&dest);
    }
    fs::rename(&tmp, &dest).map_err(|err| {
        let _ = fs::remove_file(&tmp);
        format!("保存词典文件失败：{err}")
    })?;

    let stored = StoredMeta {
        version: meta.version,
        words: meta.words,
        terms: meta.terms,
        built_at: meta.built_at,
        imported_at: now_ms(),
        archive_bytes,
    };
    let meta_text =
        serde_json::to_string_pretty(&stored).map_err(|err| format!("写入词典信息失败：{err}"))?;
    fs::write(dir.join(META_FILE), meta_text).map_err(|err| format!("写入词典信息失败：{err}"))?;

    status_sync()
}

fn remove_sync() -> Result<TranslationPackStatus, String> {
    let dir = pack_dir()?;
    for name in [PACK_FILE, META_FILE, TMP_FILE] {
        let path = dir.join(name);
        if path.is_file() {
            fs::remove_file(&path).map_err(|err| format!("移除词典文件失败：{err}"))?;
        }
    }
    status_sync()
}

/// 查询完整词库是否已导入，以及版本 / 体积信息
#[tauri::command]
pub async fn translation_pack_status() -> CmdResult<TranslationPackStatus> {
    tauri::async_runtime::spawn_blocking(status_sync)
        .await
        .map_err(|err| err.to_string())?
}

/// 导入外部词库压缩包：自动解压到数据目录并替换旧词库
#[tauri::command]
pub async fn translation_pack_import(
    app: tauri::AppHandle,
    path: String,
) -> CmdResult<TranslationPackStatus> {
    let result = tauri::async_runtime::spawn_blocking(move || import_sync(&path))
        .await
        .map_err(|err| err.to_string())?;
    if let Ok(status) = &result {
        let _ = app.emit(PACK_CHANGED_EVENT, status);
    }
    result
}

/// 移除已导入的完整词库，恢复使用安装包内置的小词库
#[tauri::command]
pub async fn translation_pack_remove(app: tauri::AppHandle) -> CmdResult<TranslationPackStatus> {
    let result = tauri::async_runtime::spawn_blocking(remove_sync)
        .await
        .map_err(|err| err.to_string())?;
    if let Ok(status) = &result {
        let _ = app.emit(PACK_CHANGED_EVENT, status);
    }
    result
}
