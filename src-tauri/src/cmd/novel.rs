use super::CmdResult;
use crate::{
    cmd::StringifyErr,
    core::novel::{
        self, NovelChapter, NovelChapterInfo, NovelItem,
    },
};

/// every book on the shelf with its reading percentage
#[tauri::command]
pub async fn novel_list() -> CmdResult<Vec<NovelItem>> {
    Ok(novel::list().await)
}

/// import txt files and/or whole folders
#[tauri::command]
pub async fn novel_import(paths: Vec<String>) -> CmdResult<Vec<NovelItem>> {
    novel::import(paths).await.stringify_err()
}

/// chapter titles + per-chapter percentage
#[tauri::command]
pub async fn novel_chapters(path: String) -> CmdResult<Vec<NovelChapterInfo>> {
    novel::chapters(path).await.stringify_err()
}

/// one chapter body
#[tauri::command]
pub async fn novel_chapter(path: String, index: usize) -> CmdResult<NovelChapter> {
    novel::chapter(path, index).await.stringify_err()
}

/// store the scroll position of a chapter
#[tauri::command]
pub async fn novel_progress_set(path: String, index: usize, percent: u8) -> CmdResult {
    novel::set_progress(path, index, percent)
        .await
        .stringify_err()
}

/// drop a book from the shelf; the txt file stays on disk
#[tauri::command]
pub async fn novel_remove(path: String) -> CmdResult {
    novel::remove(path).await.stringify_err()
}
