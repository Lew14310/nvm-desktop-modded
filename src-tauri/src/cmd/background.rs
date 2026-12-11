use std::{
    fs,
    path::PathBuf,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use anyhow::Result;
use futures::StreamExt;
use serde::{Deserialize, Serialize};

use crate::{cmd::StringifyErr, utils::dirs};

use super::CmdResult;

/// 在线动态壁纸列表接口：按页返回视频直链
const LIST_API: &str = "https://api.wetab.link/api/wallpaper/video-list?pageNo=";
/// 只允许下载这个域名，避免命令被当成任意下载器
const VIDEO_HOST: &str = "https://video.wetab.link/";
/// 兜底页数上限，防止接口 totalPages 异常时无限翻页
const MAX_PAGES: u32 = 10;
/// 列表缓存有效期：一周。
///
/// 每次打开主题页都翻 10 页接口（几十条、每条几十 MB 的视频）是卡顿的根源，
/// 所以列表和封面一律落盘，只有超过一周或显式刷新才再走网络。
const CACHE_TTL_MS: i64 = 7 * 24 * 60 * 60 * 1000;
/// 封面缩略图宽度。列表格子最大也就 300 宽，480 够清晰又不占地方。
const COVER_WIDTH: u32 = 480;
/// 补封面时的并发数：50 张串行要十几秒，全并发又容易被 CDN 限速
const COVER_CONCURRENCY: usize = 6;
/// 一张合法封面的最小体积，用来挡掉「CDN 不认截帧参数、直接回原视频」
const MIN_COVER_BYTES: usize = 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperVideo {
    pub id: String,
    pub src: String,
    /// 接口建议取封面的时间点（秒）；前端用它把视频首帧定格成缩略图
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover_time: Option<String>,
    /// 本地封面缩略图绝对路径；没下载过就没有这个字段
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
}

/// 落盘的列表：远端数据 + 写入时间，前端拿到的就是这份
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VideoCache {
    updated: i64,
    videos: Vec<CachedVideo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CachedVideo {
    id: String,
    src: String,
    #[serde(default)]
    cover_time: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ListResponse {
    data: Option<ListData>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ListData {
    list: Vec<ListItem>,
    total_pages: Option<u32>,
}

#[derive(Debug, Deserialize)]
struct ListItem {
    id: String,
    src: String,
    /// 接口里是字符串（如 "0"），原样透传给前端，解析失败就当没有
    #[serde(rename = "coverTime")]
    cover_time: Option<String>,
}

fn client() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .user_agent("nvm-desktop-background")
        .build()?)
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// id 会进文件名，先洗成纯字母数字，挡掉路径穿越
fn safe_id(id: &str) -> Option<String> {
    let safe: String = id.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    (!safe.is_empty() && safe.len() <= 64).then_some(safe)
}

async fn fetch_page(http: &reqwest::Client, page_no: u32) -> Result<(Vec<WallpaperVideo>, u32)> {
    let url = format!("{LIST_API}{page_no}");
    let body = http
        .get(&url)
        .send()
        .await?
        .error_for_status()?
        .text()
        .await?;
    let parsed: ListResponse = serde_json::from_str(&body)?;
    let data = parsed.data.unwrap_or(ListData {
        list: Vec::new(),
        total_pages: Some(1),
    });
    let videos = data
        .list
        .into_iter()
        .filter(|item| item.src.starts_with(VIDEO_HOST))
        .map(|item| WallpaperVideo {
            id: item.id,
            src: item.src,
            cover_time: item.cover_time,
            cover: None,
        })
        .collect();
    Ok((videos, data.total_pages.unwrap_or(1)))
}

/// 背景视频目录，放在数据目录下面，换数据目录时一起搬走
pub fn backgrounds_dir() -> Result<PathBuf> {
    let dir = dirs::nvmd_home_dir()?.join("backgrounds");
    if !dir.exists() {
        fs::create_dir_all(&dir)?;
    }
    Ok(dir)
}

fn covers_dir() -> Result<PathBuf> {
    let dir = backgrounds_dir()?.join("covers");
    if !dir.exists() {
        fs::create_dir_all(&dir)?;
    }
    Ok(dir)
}

fn cover_file(id: &str) -> Result<PathBuf> {
    let safe = safe_id(id).ok_or_else(|| anyhow::anyhow!("invalid background id: {id}"))?;
    Ok(covers_dir()?.join(format!("{safe}.jpg")))
}

fn cache_file() -> Result<PathBuf> {
    Ok(backgrounds_dir()?.join("videos.json"))
}

fn read_cache() -> Option<VideoCache> {
    let raw = fs::read_to_string(cache_file().ok()?).ok()?;
    let cache: VideoCache = serde_json::from_str(&raw).ok()?;
    // 空列表等于没有缓存，别把「接口当时抽风」当成结果固化一周
    (!cache.videos.is_empty()).then_some(cache)
}

fn write_cache(videos: &[CachedVideo]) -> Result<()> {
    let path = cache_file()?;
    let payload = VideoCache {
        updated: now_ms(),
        videos: videos.to_vec(),
    };
    // 先写 .part 再改名：写到一半被杀掉也不会留下半个 JSON
    let part = path.with_extension("part");
    fs::write(&part, serde_json::to_vec(&payload)?)?;
    fs::rename(&part, &path)?;
    Ok(())
}

/// 把落盘条目补上封面路径（封面存在才带）
fn with_cover(item: CachedVideo) -> WallpaperVideo {
    let cover = cover_file(&item.id)
        .ok()
        .filter(|path| path.exists())
        .map(|path| path.to_string_lossy().to_string());
    WallpaperVideo {
        id: item.id,
        src: item.src,
        cover_time: item.cover_time,
        cover,
    }
}

/// 在线壁纸列表（全部页合并），交给前端做缩略图列表。
///
/// 注意接口的 `pageNo` 是 **0 起** 的：`pageNo=0` 拿前 50 条，`pageNo=1` 拿剩下的。
/// 之前从 1 开始请求，等于跳过第一页，所以只显示了 8 个。
///
/// `force` 为 true 时跳过缓存重新拉一次（「刷新列表」用）。
#[tauri::command]
pub async fn background_video_list(force: Option<bool>) -> CmdResult<Vec<WallpaperVideo>> {
    list_videos(force.unwrap_or(false))
        .await
        .stringify_err()
}

async fn list_videos(force: bool) -> Result<Vec<WallpaperVideo>> {
    let cached = read_cache();
    let fresh = cached
        .as_ref()
        .is_some_and(|cache| now_ms() - cache.updated < CACHE_TTL_MS);

    let cache = if fresh && !force {
        cached.expect("fresh cache is present")
    } else {
        match fetch_all().await {
            Ok(videos) => {
                let entries: Vec<CachedVideo> = videos
                    .into_iter()
                    .map(|video| CachedVideo {
                        id: video.id,
                        src: video.src,
                        cover_time: video.cover_time,
                    })
                    .collect();
                // 缓存写失败不该让列表打不开
                if let Err(err) = write_cache(&entries) {
                    crate::log_err!(Err::<(), _>(err));
                }
                VideoCache {
                    updated: now_ms(),
                    videos: entries,
                }
            }
            // 网络挂了但有旧列表：退回旧的，总比空着强
            Err(err) => match cached {
                Some(old) => {
                    crate::log_err!(Err::<(), _>(err));
                    old
                }
                None => return Err(err),
            },
        }
    };

    Ok(cache.videos.into_iter().map(with_cover).collect())
}

async fn fetch_all() -> Result<Vec<WallpaperVideo>> {
    let http = client()?;
    let (mut videos, total_pages) = fetch_page(&http, 0).await?;
    let total_pages = total_pages.clamp(1, MAX_PAGES);

    for page_no in 1..total_pages {
        match fetch_page(&http, page_no).await {
            Ok((mut more, _)) => videos.append(&mut more),
            // 后面的页挂了不影响已经拿到的，列表少一点也能用
            Err(err) => {
                crate::log_err!(Err::<(), _>(err));
                break;
            }
        }
    }
    Ok(videos)
}

/// 补齐缺失的封面缩略图，返回带封面路径的最新列表。
///
/// 列表第一次落盘时一张封面都没有；前端调一次这个命令，
/// 之后每次进主题页都只是读本地文件，不再碰网络。
#[tauri::command]
pub async fn background_cover_fill() -> CmdResult<Vec<WallpaperVideo>> {
    fill_covers().await.stringify_err()
}

async fn fill_covers() -> Result<Vec<WallpaperVideo>> {
    let cache = read_cache().ok_or_else(|| anyhow::anyhow!("background list not cached yet"))?;
    let http = client()?;

    let missing: Vec<CachedVideo> = cache
        .videos
        .iter()
        .filter(|item| {
            cover_file(&item.id)
                .map(|path| !path.exists())
                .unwrap_or(false)
        })
        .cloned()
        .collect();

    futures::stream::iter(missing)
        .map(|item| {
            let http = http.clone();
            async move {
                // 单张失败不影响其余：下次进列表再补
                if let Err(err) = download_cover(&http, &item).await {
                    crate::log_err!(Err::<(), _>(err));
                }
            }
        })
        .buffer_unordered(COVER_CONCURRENCY)
        .collect::<Vec<_>>()
        .await;

    Ok(cache.videos.into_iter().map(with_cover).collect())
}

async fn download_cover(http: &reqwest::Client, item: &CachedVideo) -> Result<()> {
    let path = cover_file(&item.id)?;
    if path.exists() {
        return Ok(());
    }

    let seconds = item
        .cover_time
        .as_deref()
        .and_then(|value| value.trim().parse::<f32>().ok())
        .unwrap_or(0.0);
    // 接口基本都给 "0"，但不少视频开头是黑场，往后挪一点更稳
    let millis = ((seconds.max(0.0) * 1000.0) as u64).max(600);
    let separator = if item.src.contains('?') { '&' } else { '?' };
    let url = format!(
        "{}{separator}x-oss-process=video/snapshot,t_{millis},f_jpg,w_{COVER_WIDTH}",
        item.src
    );

    let bytes = http
        .get(&url)
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;
    // CDN 不认识截帧参数时会直接回原视频（几十 MB），靠 JPEG 魔数挡掉
    if bytes.len() < MIN_COVER_BYTES || bytes[0] != 0xFF || bytes[1] != 0xD8 {
        return Err(anyhow::anyhow!("unexpected cover payload: {}", item.id));
    }

    let part = path.with_extension("part");
    fs::write(&part, &bytes)?;
    fs::rename(&part, &path)?;
    Ok(())
}

/// 下载背景视频到本地，返回绝对路径；已下载过直接返回缓存
#[tauri::command]
pub async fn background_video_download(id: String, src: String) -> CmdResult<String> {
    download_video(id, src).await.stringify_err()
}

async fn download_video(id: String, src: String) -> Result<String> {
    if !src.starts_with(VIDEO_HOST) {
        return Err(anyhow::anyhow!("unexpected background url: {src}"));
    }
    let safe_id = safe_id(&id).ok_or_else(|| anyhow::anyhow!("invalid background id: {id}"))?;

    let path = backgrounds_dir()?.join(format!("{safe_id}.mp4"));
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > 0 {
            return Ok(path.to_string_lossy().to_string());
        }
    }

    let http = client()?;
    let bytes = http
        .get(&src)
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;
    if bytes.is_empty() {
        return Err(anyhow::anyhow!("empty background video: {src}"));
    }

    // 先写 .part 再改名，半截文件不会当成缓存命中
    let part = path.with_extension("part");
    fs::write(&part, &bytes)?;
    fs::rename(&part, &path)?;
    Ok(path.to_string_lossy().to_string())
}
