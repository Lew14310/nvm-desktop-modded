//! 翻译相关的外部资源包导入 / 状态 / 移除：
//! - 完整 ECDICT 双解词库（`.json.gz`，约 22MB）：解压到 `<数据目录>/dict/zh-en-dict-full.json`
//! - Bergamot 本地神经翻译模型（`.zip`，约 58MB）：解压到 `<数据目录>/bergamot-models/`
//!
//! 两者都不进安装包，由用户在「设置 → 翻译」里选择压缩包导入，前端通过资源协议读取。

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use tauri::Emitter;
use zip::ZipArchive;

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

// ---------------------------------------------------------------------------
// Bergamot 本地神经翻译模型（.zip 外部导入）
// ---------------------------------------------------------------------------

const ENGINE_DIR: &str = "bergamot-models";
const ENGINE_MANIFEST: &str = "bergamot-models.json";
const ENGINE_META: &str = "engine.meta.json";
const MAX_ENGINE_ENTRIES: usize = 32;
const MAX_ENGINE_FILE_BYTES: u64 = 128 * 1024 * 1024;
const MAX_ENGINE_UNPACKED_BYTES: u64 = 256 * 1024 * 1024;

pub const ENGINE_CHANGED_EVENT: &str = "nvmd-translation-engine-changed";

/// 单个翻译方向的模型文件（清单里是相对路径，返回给前端时是绝对路径）
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct EngineFileMap {
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub lex: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub srcvocab: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trgvocab: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vocab: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct EngineManifest {
    #[serde(default)]
    v: u32,
    #[serde(default)]
    version: String,
    #[serde(default)]
    built_at: String,
    #[serde(default)]
    directions: BTreeMap<String, EngineFileMap>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslationEngineStatus {
    pub installed: bool,
    pub dir: String,
    /// 已解压模型文件总字节数
    pub bytes: u64,
    /// 导入的 zip 压缩包字节数
    pub archive_bytes: u64,
    pub imported_at: u64,
    pub version: String,
    pub built_at: String,
    /// 方向 → 各文件绝对路径（未安装时为空）
    pub directions: BTreeMap<String, EngineFileMap>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct StoredEngineMeta {
    #[serde(default)]
    archive_bytes: u64,
    #[serde(default)]
    imported_at: u64,
}

fn engine_paths() -> Result<(PathBuf, PathBuf), String> {
    let base = dirs::nvmd_home_dir().map_err(|err| format!("无法定位数据目录：{err}"))?;
    Ok((base.join(ENGINE_DIR), base.join("bergamot-models.tmp")))
}

/// 只接受普通相对路径（拒绝绝对路径、盘符、`..`）
fn validate_rel_path(rel: &str) -> Option<PathBuf> {
    let path = Path::new(rel);
    if rel.is_empty() || path.is_absolute() {
        return None;
    }
    let mut clean = PathBuf::new();
    for component in path.components() {
        match component {
            std::path::Component::Normal(part) => clean.push(part),
            _ => return None,
        }
    }
    if clean.as_os_str().is_empty() {
        None
    } else {
        Some(clean)
    }
}

fn existing_engine_file(dir: &Path, rel: &str, total: &mut u64) -> Option<String> {
    let clean = validate_rel_path(rel)?;
    let path = dir.join(clean);
    let meta = fs::metadata(&path).ok()?;
    if !meta.is_file() {
        return None;
    }
    *total += meta.len();
    Some(path.to_string_lossy().into_owned())
}

fn engine_status_sync() -> Result<TranslationEngineStatus, String> {
    let (dir, _) = engine_paths()?;
    let dir_text = dir.to_string_lossy().into_owned();
    let empty_status = |dir: String| TranslationEngineStatus {
        installed: false,
        dir,
        bytes: 0,
        archive_bytes: 0,
        imported_at: 0,
        version: String::new(),
        built_at: String::new(),
        directions: BTreeMap::new(),
    };
    let manifest_text = match fs::read_to_string(dir.join(ENGINE_MANIFEST)) {
        Ok(text) => text,
        Err(_) => return Ok(empty_status(dir_text)),
    };
    let manifest: EngineManifest = match serde_json::from_str(&manifest_text) {
        Ok(value) => value,
        Err(_) => return Ok(empty_status(dir_text)),
    };

    let mut directions = BTreeMap::new();
    let mut bytes = 0u64;
    for (key, files) in &manifest.directions {
        let model = existing_engine_file(&dir, &files.model, &mut bytes);
        let lex = existing_engine_file(&dir, &files.lex, &mut bytes);
        let srcvocab = files
            .srcvocab
            .as_deref()
            .and_then(|rel| existing_engine_file(&dir, rel, &mut bytes));
        let trgvocab = files
            .trgvocab
            .as_deref()
            .and_then(|rel| existing_engine_file(&dir, rel, &mut bytes));
        let vocab = files
            .vocab
            .as_deref()
            .and_then(|rel| existing_engine_file(&dir, rel, &mut bytes));
        let (Some(model), Some(lex)) = (model, lex) else {
            continue;
        };
        let has_vocab = vocab.is_some() || (srcvocab.is_some() && trgvocab.is_some());
        if !has_vocab {
            continue;
        }
        directions.insert(
            key.clone(),
            EngineFileMap {
                model,
                lex,
                srcvocab,
                trgvocab,
                vocab,
            },
        );
    }
    if directions.is_empty() {
        return Ok(empty_status(dir_text));
    }

    let stored = fs::read_to_string(dir.join(ENGINE_META))
        .ok()
        .and_then(|text| serde_json::from_str::<StoredEngineMeta>(&text).ok())
        .unwrap_or_default();
    Ok(TranslationEngineStatus {
        installed: true,
        dir: dir_text,
        bytes,
        archive_bytes: stored.archive_bytes,
        imported_at: stored.imported_at,
        version: manifest.version,
        built_at: manifest.built_at,
        directions,
    })
}

fn unpack_engine_archive(input: &Path, staging: &Path) -> Result<(), String> {
    let file = File::open(input).map_err(|err| format!("无法打开模型压缩包：{err}"))?;
    let mut archive =
        ZipArchive::new(file).map_err(|err| format!("模型压缩包不是有效的 ZIP 文件：{err}"))?;
    let count = archive.len();
    if count == 0 || count > MAX_ENGINE_ENTRIES {
        return Err("模型压缩包内容数量异常".to_string());
    }
    let mut total = 0u64;
    for index in 0..count {
        let mut entry = archive
            .by_index(index)
            .map_err(|err| format!("读取模型压缩包失败：{err}"))?;
        let Some(rel) = entry.enclosed_name() else {
            return Err("模型压缩包包含不安全的路径".to_string());
        };
        if entry.is_dir() {
            continue;
        }
        if entry.size() > MAX_ENGINE_FILE_BYTES {
            return Err("模型文件超出体积上限（128MB）".to_string());
        }
        let out_path = staging.join(&rel);
        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent).map_err(|err| format!("写入模型文件失败：{err}"))?;
        }
        let mut out = File::create(&out_path).map_err(|err| format!("写入模型文件失败：{err}"))?;
        let mut limited = (&mut entry).take(MAX_ENGINE_FILE_BYTES + 1);
        let copied = std::io::copy(&mut limited, &mut out)
            .map_err(|err| format!("解压模型文件失败：{err}"))?;
        if copied > MAX_ENGINE_FILE_BYTES {
            return Err("模型文件超出体积上限（128MB）".to_string());
        }
        total += copied;
        if total > MAX_ENGINE_UNPACKED_BYTES {
            return Err("模型压缩包解压后体积超出上限（256MB）".to_string());
        }
    }
    Ok(())
}

fn check_manifest_file(staging: &Path, rel: &str) -> Result<(), String> {
    let clean = validate_rel_path(rel).ok_or_else(|| "模型清单包含不安全的路径".to_string())?;
    if !staging.join(clean).is_file() {
        return Err(format!("模型压缩包缺少文件：{rel}"));
    }
    Ok(())
}

fn prepare_engine_staging(input: &Path, staging: &Path, archive_bytes: u64) -> Result<(), String> {
    unpack_engine_archive(input, staging)?;

    let manifest_text = fs::read_to_string(staging.join(ENGINE_MANIFEST))
        .map_err(|_| "模型压缩包缺少 bergamot-models.json 清单".to_string())?;
    let manifest: EngineManifest =
        serde_json::from_str(&manifest_text).map_err(|err| format!("模型清单格式错误：{err}"))?;
    if manifest.v != 1 {
        return Err("模型清单版本不受支持".to_string());
    }
    if manifest.directions.is_empty() {
        return Err("模型清单缺少翻译方向".to_string());
    }
    for (key, files) in &manifest.directions {
        if files.model.is_empty() || files.lex.is_empty() {
            return Err(format!("模型清单中 {key} 缺少主模型或词表"));
        }
        check_manifest_file(staging, &files.model)?;
        check_manifest_file(staging, &files.lex)?;
        if let Some(rel) = &files.srcvocab {
            check_manifest_file(staging, rel)?;
        }
        if let Some(rel) = &files.trgvocab {
            check_manifest_file(staging, rel)?;
        }
        if let Some(rel) = &files.vocab {
            check_manifest_file(staging, rel)?;
        }
        let has_vocab =
            files.vocab.is_some() || (files.srcvocab.is_some() && files.trgvocab.is_some());
        if !has_vocab {
            return Err(format!("模型清单中 {key} 缺少词表文件"));
        }
    }

    let stored = StoredEngineMeta {
        archive_bytes,
        imported_at: now_ms(),
    };
    let meta_text =
        serde_json::to_string_pretty(&stored).map_err(|err| format!("写入模型信息失败：{err}"))?;
    fs::write(staging.join(ENGINE_META), meta_text)
        .map_err(|err| format!("写入模型信息失败：{err}"))?;
    Ok(())
}

fn import_engine_sync(source: &str) -> Result<TranslationEngineStatus, String> {
    let input = PathBuf::from(source.trim());
    if input.as_os_str().is_empty() {
        return Err("模型压缩包路径不能为空".to_string());
    }
    if !input.is_file() {
        return Err("找不到所选的模型压缩包".to_string());
    }
    let archive_bytes = fs::metadata(&input).map(|meta| meta.len()).unwrap_or(0);
    let (engine_root, staging) = engine_paths()?;
    if let Some(parent) = engine_root.parent() {
        fs::create_dir_all(parent).map_err(|err| format!("无法创建模型目录：{err}"))?;
    }
    if staging.exists() {
        fs::remove_dir_all(&staging).map_err(|err| format!("清理临时目录失败：{err}"))?;
    }
    fs::create_dir_all(&staging).map_err(|err| format!("无法创建临时目录：{err}"))?;

    if let Err(err) = prepare_engine_staging(&input, &staging, archive_bytes) {
        let _ = fs::remove_dir_all(&staging);
        return Err(err);
    }

    if engine_root.exists() {
        fs::remove_dir_all(&engine_root).map_err(|err| {
            let _ = fs::remove_dir_all(&staging);
            format!("清理旧模型失败：{err}")
        })?;
    }
    fs::rename(&staging, &engine_root).map_err(|err| {
        let _ = fs::remove_dir_all(&staging);
        format!("保存模型文件失败：{err}")
    })?;
    engine_status_sync()
}

fn remove_engine_sync() -> Result<TranslationEngineStatus, String> {
    let (engine_root, staging) = engine_paths()?;
    for path in [engine_root, staging] {
        if path.exists() {
            fs::remove_dir_all(&path).map_err(|err| format!("移除翻译引擎失败：{err}"))?;
        }
    }
    engine_status_sync()
}

/// 查询 Bergamot 本地翻译模型是否已导入
#[tauri::command]
pub async fn translation_engine_status() -> CmdResult<TranslationEngineStatus> {
    tauri::async_runtime::spawn_blocking(engine_status_sync)
        .await
        .map_err(|err| err.to_string())?
}

/// 导入 Bergamot 模型压缩包（.zip）：校验并解压到数据目录，替换旧模型
#[tauri::command]
pub async fn translation_engine_import(
    app: tauri::AppHandle,
    path: String,
) -> CmdResult<TranslationEngineStatus> {
    let result = tauri::async_runtime::spawn_blocking(move || import_engine_sync(&path))
        .await
        .map_err(|err| err.to_string())?;
    if let Ok(status) = &result {
        let _ = app.emit(ENGINE_CHANGED_EVENT, status);
    }
    result
}

/// 移除已导入的 Bergamot 翻译模型（整句翻译退回词典直译）
#[tauri::command]
pub async fn translation_engine_remove(
    app: tauri::AppHandle,
) -> CmdResult<TranslationEngineStatus> {
    let result = tauri::async_runtime::spawn_blocking(remove_engine_sync)
        .await
        .map_err(|err| err.to_string())?;
    if let Ok(status) = &result {
        let _ = app.emit(ENGINE_CHANGED_EVENT, status);
    }
    result
}
