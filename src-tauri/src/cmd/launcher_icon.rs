//! 启动器图标：把 exe / lnk / 文档的系统图标转成 PNG data URL。
//!
//! 搜索结果和「常用软件」都只有一条路径，没有现成的图像资源，所以只能自己取：
//! 1. `.lnk` 先用 IShellLink 解析出「图标位置 + 序号」，解析不到就拿目标 exe；
//! 2. 有资源文件的（exe / dll / ico）用 `ExtractIconExW` 抽大图标，最准；
//! 3. 文档这类没有图标资源的，用 `SHGetFileInfoW` + `SHGFI_USEFILEATTRIBUTES`
//!    取「这种扩展名」的默认图标（和资源管理器一致）；
//! 4. HICON → `GetDIBits` 转 32 位 BGRA → 编码 PNG。
//!
//! 取图是同步的（单次几百微秒），但每次搜索都会问一遍，所以按路径缓存。

use std::collections::HashMap;
use std::sync::Mutex;

use base64::{Engine as _, engine::general_purpose::STANDARD};
use once_cell::sync::Lazy;

static CACHE: Lazy<Mutex<HashMap<String, Option<String>>>> = Lazy::new(Default::default);

/// 缓存条目上限：开始菜单那种量级足够，超了直接清空重来。
const CACHE_LIMIT: usize = 600;

/// 取不到图标就返回 None，前端退回到通用图标。
pub(crate) fn icon_data_url(path: &str) -> Option<String> {
    let mut cache = match CACHE.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    if let Some(hit) = cache.get(path) {
        return hit.clone();
    }
    let value = platform_icon(path);
    if cache.len() >= CACHE_LIMIT {
        cache.clear();
    }
    cache.insert(path.to_string(), value.clone());
    value
}

#[cfg(target_os = "windows")]
fn platform_icon(path: &str) -> Option<String> {
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, HICON};

    let ext = path.rsplit('.').next().unwrap_or("").to_ascii_lowercase();

    let hicon: Option<HICON> = if ext == "lnk" {
        // 快捷方式本身只有一张「带箭头的白纸」，要顺着它找目标
        shortcut_icon_source(path)
            .and_then(|(source, index)| extract_resource_icon(&source, index))
            .or_else(|| shell_type_icon(path))
    } else {
        extract_resource_icon(path, 0).or_else(|| shell_type_icon(path))
    };

    let hicon = hicon?;
    let value = hicon_to_data_url(hicon);
    let _ = unsafe { DestroyIcon(hicon) };
    value
}

#[cfg(not(target_os = "windows"))]
fn platform_icon(_path: &str) -> Option<String> {
    None
}

/// 调 IShellLink 之前先把当前线程的 COM 初始化好（每线程一次）。
#[cfg(target_os = "windows")]
fn ensure_com() {
    use std::cell::Cell;
    use windows::Win32::Foundation::RPC_E_CHANGED_MODE;
    use windows::Win32::System::Com::{
        COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, COINIT_MULTITHREADED, CoInitializeEx,
    };

    thread_local! {
        static READY: Cell<bool> = const { Cell::new(false) };
    }

    READY.with(|ready| {
        if ready.get() {
            return;
        }
        unsafe {
            let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
            // 线程已经进了别的套间就凑合用，CoCreateInstance 照样能跑
            if hr == RPC_E_CHANGED_MODE {
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            }
        }
        ready.set(true);
    });
}

#[cfg(target_os = "windows")]
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

/// 把以 0 结尾的宽字符串转回 String
#[cfg(target_os = "windows")]
fn from_wide(buf: &[u16]) -> String {
    let len = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..len])
}

/// 解析 .lnk：优先「图标位置 + 序号」，没有就用目标程序。
#[cfg(target_os = "windows")]
fn shortcut_icon_source(path: &str) -> Option<(String, i32)> {
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, CoCreateInstance, IPersistFile, STGM_READ,
    };
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};
    use windows::core::{Interface, PCWSTR};

    ensure_com();
    let w = wide(path);

    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        let persist: IPersistFile = link.cast().ok()?;
        persist.Load(PCWSTR(w.as_ptr()), STGM_READ).ok()?;

        let mut icon = [0u16; 1024];
        let mut index = 0i32;
        if link.GetIconLocation(&mut icon, &mut index).is_ok() {
            let icon_path = from_wide(&icon);
            if !icon_path.is_empty() && std::path::Path::new(&icon_path).exists() {
                return Some((icon_path, index));
            }
        }

        let mut target = [0u16; 1024];
        link.GetPath(&mut target, std::ptr::null_mut(), 0).ok()?;
        let target_path = from_wide(&target);
        if target_path.is_empty() {
            None
        } else {
            Some((target_path, 0))
        }
    }
}

/// 解析 .lnk 指向的程序路径（不要图标位置，只要真正要跑的那个 exe）。
#[cfg(target_os = "windows")]
pub(crate) fn shortcut_target(path: &str) -> Option<String> {
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, CoCreateInstance, IPersistFile, STGM_READ,
    };
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};
    use windows::core::{Interface, PCWSTR};

    ensure_com();
    let w = wide(path);

    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        let persist: IPersistFile = link.cast().ok()?;
        persist.Load(PCWSTR(w.as_ptr()), STGM_READ).ok()?;

        let mut target = [0u16; 1024];
        link.GetPath(&mut target, std::ptr::null_mut(), 0).ok()?;
        let target_path = from_wide(&target);
        (!target_path.is_empty()).then_some(target_path)
    }
}

/// exe / dll / ico 里自带图标资源，按序号抽大图标。
#[cfg(target_os = "windows")]
fn extract_resource_icon(
    path: &str,
    index: i32,
) -> Option<windows::Win32::UI::WindowsAndMessaging::HICON> {
    use windows::Win32::UI::Shell::ExtractIconExW;
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, HICON};
    use windows::core::PCWSTR;

    let w = wide(path);
    let mut large = HICON::default();
    let mut small = HICON::default();
    let count = unsafe {
        ExtractIconExW(
            PCWSTR(w.as_ptr()),
            index,
            Some(&mut large),
            Some(&mut small),
            1,
        )
    };
    // 只要大图标，小图标拿到就释放，否则每查一次漏一个句柄
    if !small.is_invalid() {
        let _ = unsafe { DestroyIcon(small) };
    }
    if count == 0 || count == u32::MAX || large.is_invalid() {
        None
    } else {
        Some(large)
    }
}

/// 文档这类没有图标资源的，拿「这种扩展名」的默认图标（和资源管理器一致）。
#[cfg(target_os = "windows")]
fn shell_type_icon(path: &str) -> Option<windows::Win32::UI::WindowsAndMessaging::HICON> {
    use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_NORMAL;
    use windows::Win32::UI::Shell::{
        SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON, SHGFI_USEFILEATTRIBUTES, SHGetFileInfoW,
    };
    use windows::core::PCWSTR;

    let w = wide(path);
    let mut info = SHFILEINFOW::default();
    // 带 USEFILEATTRIBUTES 时不碰磁盘，按扩展名就给图；不带的话在某些进程里
    // （比如没有资源管理器上下文的）会直接返回 0。
    let ok = unsafe {
        SHGetFileInfoW(
            PCWSTR(w.as_ptr()),
            FILE_ATTRIBUTE_NORMAL,
            Some(&mut info),
            std::mem::size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON | SHGFI_USEFILEATTRIBUTES,
        )
    };
    if ok == 0 || info.hIcon.is_invalid() {
        None
    } else {
        Some(info.hIcon)
    }
}

/// HICON → RGBA → PNG data URL
#[cfg(target_os = "windows")]
fn hicon_to_data_url(hicon: windows::Win32::UI::WindowsAndMessaging::HICON) -> Option<String> {
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAP, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC,
        DeleteObject, GetDIBits, GetObjectW,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetIconInfo, ICONINFO};

    let mut icon_info = ICONINFO::default();
    unsafe { GetIconInfo(hicon, &mut icon_info) }.ok()?;
    let color = icon_info.hbmColor;
    let mask = icon_info.hbmMask;

    let pixels = (|| -> Option<(u32, u32, Vec<u8>)> {
        let mut bitmap = BITMAP::default();
        let got = unsafe {
            GetObjectW(
                color.into(),
                std::mem::size_of::<BITMAP>() as i32,
                Some(&mut bitmap as *mut _ as *mut std::ffi::c_void),
            )
        };
        if got == 0 || bitmap.bmWidth <= 0 || bitmap.bmHeight <= 0 {
            return None;
        }

        let width = bitmap.bmWidth as u32;
        let height = bitmap.bmHeight as u32;
        let mut header = BITMAPINFO::default();
        header.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        header.bmiHeader.biWidth = width as i32;
        // 负高度 = 自上而下，省掉一次翻转
        header.bmiHeader.biHeight = -(height as i32);
        header.bmiHeader.biPlanes = 1;
        header.bmiHeader.biBitCount = 32;
        header.bmiHeader.biCompression = BI_RGB.0;

        let mut buf = vec![0u8; width as usize * height as usize * 4];
        let dc = unsafe { CreateCompatibleDC(None) };
        let lines = unsafe {
            GetDIBits(
                dc,
                color,
                0,
                height,
                Some(buf.as_mut_ptr() as *mut std::ffi::c_void),
                &mut header,
                DIB_RGB_COLORS,
            )
        };
        unsafe {
            let _ = DeleteDC(dc);
        }
        if lines == 0 {
            return None;
        }

        // 现代图标都带 alpha；早期 8 位图标全是 0，这时按不透明处理，
        // 否则整张图会全透明看不见。
        let has_alpha = buf.chunks_exact(4).any(|px| px[3] != 0);
        let mut rgba = Vec::with_capacity(buf.len());
        for px in buf.chunks_exact(4) {
            rgba.push(px[2]);
            rgba.push(px[1]);
            rgba.push(px[0]);
            rgba.push(if has_alpha { px[3] } else { 255 });
        }
        Some((width, height, rgba))
    })();

    let _ = unsafe { DeleteObject(mask.into()) };
    let _ = unsafe { DeleteObject(color.into()) };

    let (width, height, rgba) = pixels?;
    let image = image::RgbaImage::from_raw(width, height, rgba)?;
    let mut png = std::io::Cursor::new(Vec::new());
    image.write_to(&mut png, image::ImageFormat::Png).ok()?;
    Some(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(png.into_inner())
    ))
}

#[cfg(test)]
mod tests {
    /// 真机取图标：exe 走资源抽取，快捷方式要先解析目标。
    #[test]
    fn windows_icon_becomes_png_data_url() {
        if !cfg!(target_os = "windows") {
            return;
        }
        let url = super::icon_data_url(r"C:\Windows\System32\notepad.exe")
            .expect("notepad 应该能取到图标");
        assert!(
            url.starts_with("data:image/png;base64,"),
            "{}",
            &url[..32.min(url.len())]
        );
        assert!(url.len() > 400, "图标太小，可能只是空图: {}", url.len());
    }

    /// 快捷方式不能只抽到那张「带箭头的白纸」：解析出的目标必须有图，
    /// 而且要和直接抽 exe 的结果一致。
    #[test]
    fn shortcut_resolves_to_target_icon() {
        if !cfg!(target_os = "windows") {
            return;
        }
        let lnk = r"C:\Users\Administrator\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Visual Studio Code\Visual Studio Code.lnk";
        if !std::path::Path::new(lnk).exists() {
            return;
        }
        let Some((source, _)) = super::shortcut_icon_source(lnk) else {
            panic!("快捷方式应该能解析出目标");
        };
        assert!(
            source.to_lowercase().ends_with("code.exe"),
            "解析到 {source}"
        );
        let from_link = super::icon_data_url(lnk).expect("快捷方式图标");
        let from_exe = super::icon_data_url(&source).expect("目标图标");
        assert_eq!(from_link, from_exe, "快捷方式和目标程序的图标应当一致");
    }
}
