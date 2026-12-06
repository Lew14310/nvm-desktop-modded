//! Local novel library.
//!
//! Only the reading progress lives in `~/.nvmd/novels.json`; the books stay
//! where the user keeps them, so importing a 15 MB txt is a stat plus one
//! decode pass and never copies the file anywhere.

use crate::utils::{dirs as nvmd_dirs, help};
use anyhow::{Context, Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// A chapter counts as read once it has been scrolled past this percentage.
const READ_DONE: u8 = 95;
/// A file without any `第 N 章` heading is split into blocks of this size.
const FALLBACK_CHARS: usize = 4000;
/// Longer lines that open with `第 N 章` are prose, not headings.
const HEADING_MAX_CHARS: usize = 30;

/* ---------------------------------- model --------------------------------- */

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NovelBook {
    pub path: String,
    pub title: String,
    #[serde(default)]
    pub author: Option<String>,
    #[serde(default)]
    pub chapters: usize,
    /// char count per chapter, used to weight the whole-book percentage
    #[serde(default)]
    pub lengths: Vec<u32>,
    /// reading percentage per chapter, 0-100
    #[serde(default)]
    pub progress: Vec<u8>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NovelLibrary {
    #[serde(default)]
    pub books: Vec<NovelBook>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NovelItem {
    pub path: String,
    pub title: String,
    pub author: Option<String>,
    pub chapters: usize,
    /// whole-book percentage, weighted by chapter length
    pub percent: u8,
    pub finished: bool,
    /// the txt file was moved or deleted after the import
    pub missing: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NovelChapterInfo {
    pub index: usize,
    pub title: String,
    pub percent: u8,
    pub chars: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NovelChapter {
    pub index: usize,
    pub total: usize,
    pub title: String,
    pub content: String,
    pub percent: u8,
}

/* -------------------------------- storage --------------------------------- */

pub async fn load_library() -> NovelLibrary {
    match nvmd_dirs::novels_path() {
        Ok(path) => help::read_json::<NovelLibrary>(&path)
            .await
            .unwrap_or_default(),
        Err(_) => NovelLibrary::default(),
    }
}

async fn save_library(library: &NovelLibrary) -> Result<()> {
    let path = nvmd_dirs::novels_path()?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await.ok();
    }
    help::save_json(&path, library, None).await
}

fn path_key(path: &str) -> String {
    path.replace('\\', "/").trim_end_matches('/').to_lowercase()
}

fn book_percent(book: &NovelBook) -> u8 {
    if book.chapters == 0 {
        return 0;
    }

    // Weighted when the char counts line up with the chapter count; plain mean
    // otherwise, which is what an edited file ends up with.
    if book.lengths.len() == book.chapters {
        let total: u64 = book.lengths.iter().map(|len| u64::from(*len)).sum();
        if total > 0 {
            let done: u64 = book
                .lengths
                .iter()
                .enumerate()
                .map(|(index, len)| {
                    u64::from(*len) * u64::from(book.progress.get(index).copied().unwrap_or(0))
                })
                .sum();
            return ((done as f64 / total as f64).round() as u8).min(100);
        }
    }

    let sum: u32 = (0..book.chapters)
        .map(|index| u32::from(book.progress.get(index).copied().unwrap_or(0)))
        .sum();
    ((sum as f64 / book.chapters as f64).round() as u8).min(100)
}

fn item_of(book: &NovelBook) -> NovelItem {
    NovelItem {
        path: book.path.clone(),
        title: book.title.clone(),
        author: book.author.clone(),
        chapters: book.chapters,
        percent: book_percent(book),
        finished: book.chapters > 0
            && (0..book.chapters).all(|index| {
                book.progress.get(index).copied().unwrap_or(0) >= READ_DONE
            }),
        missing: !Path::new(&book.path).is_file(),
    }
}

pub async fn list() -> Vec<NovelItem> {
    load_library()
        .await
        .books
        .iter()
        .map(item_of)
        .collect()
}

/* --------------------------------- parsing -------------------------------- */

/// Decode the file. GBK/GB18030 is the common encoding for Chinese txt novels
/// and it is practically never valid UTF-8, so one validation pass is enough to
/// tell the two apart.
fn decode(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return String::from_utf8_lossy(&bytes[3..]).into_owned();
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
            .collect();
        return String::from_utf16_lossy(&units);
    }
    match std::str::from_utf8(bytes) {
        Ok(text) => text.to_string(),
        Err(_) => encoding_rs::GB18030.decode(bytes).0.into_owned(),
    }
}

fn is_numeral(ch: char) -> bool {
    ch.is_ascii_digit()
        || matches!(
            ch,
            '零' | '〇'
                | '一'
                | '二'
                | '两'
                | '三'
                | '四'
                | '五'
                | '六'
                | '七'
                | '八'
                | '九'
                | '十'
                | '百'
                | '千'
        )
}

fn is_heading(line: &str) -> bool {
    let text = line.trim();
    if !text.starts_with('第') || text.contains('。') || text.chars().count() > HEADING_MAX_CHARS {
        return false;
    }

    let mut digits = 0;
    for ch in text.chars().skip(1) {
        if is_numeral(ch) {
            digits += 1;
            continue;
        }
        return digits > 0 && matches!(ch, '章' | '回');
    }

    false
}

struct Span {
    title: String,
    start: usize,
    end: usize,
}

fn push_span(spans: &mut Vec<Span>, title: String, start: usize, end: usize, text: &str) {
    if end <= start || end > text.len() {
        return;
    }
    // An empty chapter is a heading with nothing under it; the reader would
    // show a blank page, so drop it instead of counting it as unread.
    if text[start..end].trim().is_empty() {
        return;
    }
    spans.push(Span { title, start, end });
}

fn parse(text: &str) -> Vec<Span> {
    let mut spans = Vec::new();
    let mut pending: Option<(String, usize)> = None;
    let mut offset = 0;

    for raw in text.split_inclusive('\n') {
        let line = raw.trim_end_matches(['\r', '\n']);
        if is_heading(line) {
            if let Some((title, start)) = pending.take() {
                push_span(&mut spans, title, start, offset, text);
            }
            pending = Some((line.trim().to_string(), offset + raw.len()));
        }
        offset += raw.len();
    }

    if let Some((title, start)) = pending {
        push_span(&mut spans, title, start, text.len(), text);
    }

    if spans.is_empty() {
        chunk(text)
    } else {
        spans
    }
}

/// Last resort for files that carry no chapter headings at all.
fn chunk(text: &str) -> Vec<Span> {
    let mut spans = Vec::new();
    let mut start = 0;
    let mut byte = 0;
    let mut count = 0;

    for ch in text.chars() {
        byte += ch.len_utf8();
        count += 1;
        if count == FALLBACK_CHARS {
            let title = format!("第 {} 节", spans.len() + 1);
            push_span(&mut spans, title, start, byte, text);
            start = byte;
            count = 0;
        }
    }

    if start < text.len() {
        let title = format!("第 {} 节", spans.len() + 1);
        push_span(&mut spans, title, start, text.len(), text);
    }

    spans
}

async fn read_book(path: &str) -> Result<(String, Vec<Span>)> {
    let bytes = tokio::fs::read(path)
        .await
        .with_context(|| format!("failed to open the novel file: {path}"))?;
    let text = decode(&bytes);
    let spans = parse(&text);
    if spans.is_empty() {
        bail!("this file has no readable text: {path}");
    }
    Ok((text, spans))
}

/* --------------------------------- paths ---------------------------------- */

fn is_text_file(path: &Path) -> bool {
    path.is_file()
        && path
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.eq_ignore_ascii_case("txt"))
            .unwrap_or(false)
}

/// Windows `canonicalize` returns `\\?\C:\...`; store the human form so paths
/// stay comparable with what the rest of the app already persists.
fn clean_path(path: &Path) -> String {
    let absolute = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    let text = absolute.to_string_lossy().to_string();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = text.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        text
    }
}

async fn expand(paths: Vec<String>) -> Result<Vec<String>> {
    let mut files = Vec::new();

    for entry in paths {
        let path = PathBuf::from(&entry);
        if path.is_dir() {
            // One level only: a novels folder is flat, and walking a whole disk
            // tree on an accidental selection would take minutes.
            let mut found = Vec::new();
            let mut dir = tokio::fs::read_dir(&path).await?;
            while let Some(child) = dir.next_entry().await? {
                let child = child.path();
                if is_text_file(&child) {
                    found.push(child);
                }
            }
            found.sort();
            files.extend(found.iter().map(|child| clean_path(child)));
        } else if is_text_file(&path) {
            files.push(clean_path(&path));
        }
    }

    if files.is_empty() {
        bail!("no .txt file was found in the selection");
    }

    Ok(files)
}

fn title_and_author(path: &Path) -> (String, Option<String>) {
    let stem = path
        .file_stem()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default();

    let title = stem
        .split('《')
        .nth(1)
        .and_then(|rest| rest.split('》').next())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| stem.trim().to_string());

    let author = stem
        .split("作者")
        .nth(1)
        .map(|rest| rest.trim_start_matches([':', '：', ' ', '　']).trim())
        .filter(|value| !value.is_empty())
        .map(str::to_string);

    (title, author)
}

/* -------------------------------- commands -------------------------------- */

pub async fn import(paths: Vec<String>) -> Result<Vec<NovelItem>> {
    let mut library = load_library().await;
    let files = expand(paths).await?;
    let mut added = 0;
    let mut first_error: Option<String> = None;

    for file in files {
        let key = path_key(&file);
        if library.books.iter().any(|book| path_key(&book.path) == key) {
            continue;
        }

        match read_book(&file).await {
            Ok((_, spans)) => {
                let (title, author) = title_and_author(Path::new(&file));
                library.books.push(NovelBook {
                    path: file,
                    title,
                    author,
                    chapters: spans.len(),
                    lengths: spans
                        .iter()
                        .map(|span| span.end.saturating_sub(span.start) as u32)
                        .collect(),
                    progress: vec![0; spans.len()],
                });
                added += 1;
            }
            Err(err) => {
                if first_error.is_none() {
                    first_error = Some(err.to_string());
                }
            }
        }
    }

    if added == 0 {
        match first_error {
            Some(err) => bail!("{err}"),
            None => bail!("every selected book is already in the library"),
        }
    }

    save_library(&library).await?;
    Ok(library.books.iter().map(item_of).collect())
}

pub async fn chapters(path: String) -> Result<Vec<NovelChapterInfo>> {
    let library = load_library().await;
    let key = path_key(&path);
    let book = library
        .books
        .iter()
        .find(|book| path_key(&book.path) == key)
        .ok_or_else(|| anyhow!("this novel is not in the library"))?;

    let (_, spans) = read_book(&book.path).await?;
    Ok(spans
        .iter()
        .enumerate()
        .map(|(index, span)| NovelChapterInfo {
            index,
            title: span.title.clone(),
            percent: book.progress.get(index).copied().unwrap_or(0),
            chars: span.end.saturating_sub(span.start),
        })
        .collect())
}

pub async fn chapter(path: String, index: usize) -> Result<NovelChapter> {
    let library = load_library().await;
    let key = path_key(&path);
    let book = library
        .books
        .iter()
        .find(|book| path_key(&book.path) == key)
        .ok_or_else(|| anyhow!("this novel is not in the library"))?;

    let (text, spans) = read_book(&book.path).await?;
    let span = spans
        .get(index)
        .ok_or_else(|| anyhow!("chapter {index} is out of range"))?;

    Ok(NovelChapter {
        index,
        total: spans.len(),
        title: span.title.clone(),
        content: text[span.start..span.end].trim().to_string(),
        percent: book.progress.get(index).copied().unwrap_or(0),
    })
}

pub async fn set_progress(path: String, index: usize, percent: u8) -> Result<()> {
    let mut library = load_library().await;
    let key = path_key(&path);
    let book = library
        .books
        .iter_mut()
        .find(|book| path_key(&book.path) == key)
        .ok_or_else(|| anyhow!("this novel is not in the library"))?;

    if book.progress.len() <= index {
        book.progress.resize(index + 1, 0);
    }
    book.progress[index] = percent.min(100);

    save_library(&library).await
}

pub async fn remove(path: String) -> Result<()> {
    let mut library = load_library().await;
    let key = path_key(&path);
    let before = library.books.len();
    library.books.retain(|book| path_key(&book.path) != key);

    if library.books.len() == before {
        bail!("this novel is not in the library");
    }

    save_library(&library).await
}

/* ---------------------------------- tests --------------------------------- */

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn headings_are_recognised_but_prose_is_not() {
        assert!(is_heading("第一章 山边小村"));
        assert!(is_heading("第12章 青牛镇"));
        assert!(is_heading("第两百零一章 突破"));
        assert!(!is_heading("第一卷 七玄门风云"));
        assert!(!is_heading("他翻到第一章的时候，天已经黑了。"));
        assert!(!is_heading("这里没有任何章节"));
    }

    #[test]
    fn parse_keeps_chapter_bodies_apart() {
        let text = "简介\n\n第一章 开始\n正文一\n\n第二章 继续\n正文二\n";
        let spans = parse(text);
        assert_eq!(spans.len(), 2);
        assert_eq!(spans[0].title, "第一章 开始");
        assert_eq!(text[spans[0].start..spans[0].end].trim(), "正文一");
        assert_eq!(text[spans[1].start..spans[1].end].trim(), "正文二");
    }

    #[test]
    fn files_without_headings_are_chunked() {
        let text = "字".repeat(FALLBACK_CHARS + 10);
        let spans = parse(&text);
        assert_eq!(spans.len(), 2);
        assert_eq!(spans[0].title, "第 1 节");
    }

    #[test]
    fn title_and_author_come_from_the_file_name() {
        let (title, author) = title_and_author(Path::new(
            "《凡人修仙传》（校对版全本+番外）作者：忘语.txt",
        ));
        assert_eq!(title, "凡人修仙传");
        assert_eq!(author.as_deref(), Some("忘语"));
    }

    #[test]
    fn book_percent_is_weighted_by_chapter_length() {
        let book = NovelBook {
            chapters: 2,
            lengths: vec![900, 100],
            progress: vec![0, 100],
            ..Default::default()
        };
        assert_eq!(book_percent(&book), 10);
        assert!(!item_of(&book).finished);
    }

    #[test]
    fn gbk_bytes_fall_back_from_utf8() {
        let text = decode(&[0xB5, 0xDA, 0xD2, 0xBB, 0xD5, 0xC2]);
        assert_eq!(text, "第一章");
    }
}
