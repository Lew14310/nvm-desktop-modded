use std::{fs, path::PathBuf, time::Duration};

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::{cmd::StringifyErr, utils::dirs};

use super::CmdResult;

/// 在线动态壁纸列表接口：按页返回视频直链
const LIST_API: &str = "https://api.wetab.link/api/wallpaper/video-list?pageNo=";
/// 只允许下载这个域名，避免命令被当成任意下载器
const VIDEO_HOST: &str = "https://video.wetab.link/";
/// 兜底页数上限，防止接口 totalPages 异常时无限翻页
const MAX_PAGES: u32 = 10;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperVideo {
    pub id: String,
    pub src: String,
    /// 接口建议取封面的时间点（秒）；前端用它把视频首帧定格成缩略图
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover_time: Option<String>,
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

/// 在线壁纸列表（全部页合并），交给前端做缩略图列表。
///
/// 注意接口的 `pageNo` 是 **0 起** 的：`pageNo=0` 拿前 50 条，`pageNo=1` 拿剩下的。
/// 之前从 1 开始请求，等于跳过第一页，所以只显示了 8 个。
#[tauri::command]
pub async fn background_video_list() -> CmdResult<Vec<WallpaperVideo>> {
    list_videos().await.stringify_err()
}

async fn list_videos() -> Result<Vec<WallpaperVideo>> {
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

/// 下载背景视频到本地，返回绝对路径；已下载过直接返回缓存
#[tauri::command]
pub async fn background_video_download(id: String, src: String) -> CmdResult<String> {
    download_video(id, src).await.stringify_err()
}

async fn download_video(id: String, src: String) -> Result<String> {
    if !src.starts_with(VIDEO_HOST) {
        return Err(anyhow::anyhow!("unexpected background url: {src}"));
    }
    let safe_id: String = id.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    if safe_id.is_empty() {
        return Err(anyhow::anyhow!("invalid background id: {id}"));
    }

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
