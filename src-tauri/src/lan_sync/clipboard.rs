use crate::input_hook;
use crate::lan_sync::crypto::{decode_base64, encode_base64};
use crate::lan_sync::protocol::ClipboardKind;
use arboard::{Clipboard, ImageData};
use std::borrow::Cow;
use std::io::Cursor;
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const MAX_CLIPBOARD_TEXT_BYTES: usize = 512 * 1024;
pub const MAX_CLIPBOARD_PNG_BYTES: usize = 4 * 1024 * 1024;
pub const MAX_CLIPBOARD_IMAGE_DIM: usize = 2048;

#[derive(Debug, Clone)]
pub struct CachedClipboardItem {
    pub kind: ClipboardKind,
    pub text: Option<String>,
    pub image_base64: Option<String>,
    pub updated_at: u64,
}

#[derive(Debug, Clone)]
pub struct ClipboardAppliedMeta {
    pub kind: &'static str,
    pub updated_at: u64,
    pub byte_len: usize,
}

static CACHED_CLIPBOARD: OnceLock<Mutex<Option<CachedClipboardItem>>> = OnceLock::new();
static LAST_SELF_SEQ: AtomicI64 = AtomicI64::new(i64::MIN);
static SUPPRESS_NEXT: AtomicBool = AtomicBool::new(false);
static SUPPRESS_UNTIL_MS: AtomicU64 = AtomicU64::new(0);

fn cache_lock() -> &'static Mutex<Option<CachedClipboardItem>> {
    CACHED_CLIPBOARD.get_or_init(|| Mutex::new(None))
}

pub fn now_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn suppress_next_change() {
    SUPPRESS_NEXT.store(true, Ordering::SeqCst);
    SUPPRESS_UNTIL_MS.store(now_unix_ms().saturating_add(1500), Ordering::SeqCst);
}

pub fn record_self_written_seq() {
    let seq = platform::current_sequence_number();
    LAST_SELF_SEQ.store(seq, Ordering::SeqCst);
}

pub fn encode_rgba_to_png(width: usize, height: usize, rgba: &[u8]) -> Result<Vec<u8>, String> {
    if width == 0
        || height == 0
        || width > MAX_CLIPBOARD_IMAGE_DIM
        || height > MAX_CLIPBOARD_IMAGE_DIM
    {
        return Err("clipboard_image_dimensions_exceeded".to_string());
    }
    let expected = width
        .checked_mul(height)
        .and_then(|n| n.checked_mul(4))
        .ok_or_else(|| "clipboard_image_overflow".to_string())?;
    if rgba.len() != expected {
        return Err("clipboard_image_buffer_mismatch".to_string());
    }

    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, width as u32, height as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|e| format!("png_header_error: {}", e))?;
        writer
            .write_image_data(rgba)
            .map_err(|e| format!("png_encode_error: {}", e))?;
    }
    if out.len() > MAX_CLIPBOARD_PNG_BYTES {
        return Err("clipboard_png_too_large".to_string());
    }
    Ok(out)
}

pub fn decode_png_to_rgba(png_bytes: &[u8]) -> Result<(usize, usize, Vec<u8>), String> {
    if png_bytes.is_empty() || png_bytes.len() > MAX_CLIPBOARD_PNG_BYTES {
        return Err("clipboard_png_size_invalid".to_string());
    }
    let mut decoder = png::Decoder::new(Cursor::new(png_bytes));
    decoder.set_transformations(
        png::Transformations::EXPAND | png::Transformations::STRIP_16 | png::Transformations::ALPHA,
    );
    let mut reader = decoder
        .read_info()
        .map_err(|_| "clipboard_png_decode_failed".to_string())?;
    let info = reader.info();
    let width = info.width as usize;
    let height = info.height as usize;
    if width == 0
        || height == 0
        || width > MAX_CLIPBOARD_IMAGE_DIM
        || height > MAX_CLIPBOARD_IMAGE_DIM
    {
        return Err("clipboard_image_dimensions_exceeded".to_string());
    }
    let buf_size = reader
        .output_buffer_size()
        .ok_or_else(|| "clipboard_png_buffer_overflow".to_string())?;
    let max_raw = MAX_CLIPBOARD_IMAGE_DIM * MAX_CLIPBOARD_IMAGE_DIM * 4;
    if buf_size > max_raw {
        return Err("clipboard_png_buffer_too_large".to_string());
    }
    let mut raw = vec![0u8; buf_size];
    let frame_info = reader
        .next_frame(&mut raw)
        .map_err(|_| "clipboard_png_frame_failed".to_string())?;
    raw.truncate(frame_info.buffer_size());

    let rgba = match frame_info.color_type {
        png::ColorType::Rgba => raw,
        png::ColorType::Rgb => {
            let mut out = Vec::with_capacity(width * height * 4);
            for px in raw.chunks_exact(3) {
                out.extend_from_slice(&[px[0], px[1], px[2], 255]);
            }
            out
        }
        png::ColorType::GrayscaleAlpha => {
            let mut out = Vec::with_capacity(width * height * 4);
            for px in raw.chunks_exact(2) {
                out.extend_from_slice(&[px[0], px[0], px[0], px[1]]);
            }
            out
        }
        png::ColorType::Grayscale => {
            let mut out = Vec::with_capacity(width * height * 4);
            for &g in &raw {
                out.extend_from_slice(&[g, g, g, 255]);
            }
            out
        }
        png::ColorType::Indexed => return Err("clipboard_png_unsupported_indexed".to_string()),
    };

    if rgba.len() != width * height * 4 {
        return Err("clipboard_png_rgba_mismatch".to_string());
    }
    Ok((width, height, rgba))
}

#[derive(Debug, Clone)]
enum OsClipboardState {
    Item(CachedClipboardItem),
    EmptyOrIneligible,
    Unavailable,
}

fn read_os_clipboard_state() -> OsClipboardState {
    if input_hook::is_password_privacy_active() || platform::is_concealed() {
        return OsClipboardState::EmptyOrIneligible;
    }
    let Ok(mut cb) = Clipboard::new() else {
        return OsClipboardState::Unavailable;
    };
    if let Ok(text) = cb.get_text() {
        if !text.is_empty() && text.len() <= MAX_CLIPBOARD_TEXT_BYTES {
            return OsClipboardState::Item(CachedClipboardItem {
                kind: ClipboardKind::Text,
                text: Some(text),
                image_base64: None,
                updated_at: now_unix_ms(),
            });
        }
    }
    if let Ok(img) = cb.get_image() {
        if let Ok(png_bytes) = encode_rgba_to_png(img.width, img.height, &img.bytes) {
            return OsClipboardState::Item(CachedClipboardItem {
                kind: ClipboardKind::ImagePng,
                text: None,
                image_base64: Some(encode_base64(&png_bytes)),
                updated_at: now_unix_ms(),
            });
        }
    }
    OsClipboardState::EmptyOrIneligible
}

fn apply_clipboard_state_to_cache(state: OsClipboardState) -> Option<CachedClipboardItem> {
    match state {
        OsClipboardState::Item(fresh) => {
            if let Ok(mut guard) = cache_lock().lock() {
                let reuse_ts = guard.as_ref().and_then(|prev| {
                    if prev.kind == fresh.kind
                        && prev.text == fresh.text
                        && prev.image_base64 == fresh.image_base64
                    {
                        Some(prev.updated_at)
                    } else {
                        None
                    }
                });
                let mut item = fresh;
                if let Some(ts) = reuse_ts {
                    item.updated_at = ts;
                }
                *guard = Some(item.clone());
                return Some(item);
            }
            Some(fresh)
        }
        OsClipboardState::EmptyOrIneligible => {
            if let Ok(mut guard) = cache_lock().lock() {
                *guard = None;
            }
            None
        }
        OsClipboardState::Unavailable => None,
    }
}

pub fn snapshot_text_for_restore() -> Option<String> {
    if input_hook::is_password_privacy_active() || platform::is_concealed() {
        return None;
    }
    let mut cb = Clipboard::new().ok()?;
    cb.get_text()
        .ok()
        .filter(|t| !t.is_empty() && t.len() <= MAX_CLIPBOARD_TEXT_BYTES)
}

pub fn pull_current() -> Option<CachedClipboardItem> {
    pull_current_with(
        input_hook::is_password_privacy_active(),
        platform::is_concealed(),
        read_os_clipboard_state,
    )
}

fn pull_current_with<F>(
    privacy_active: bool,
    concealed: bool,
    read_state: F,
) -> Option<CachedClipboardItem>
where
    F: FnOnce() -> OsClipboardState,
{
    if privacy_active || concealed {
        return apply_clipboard_state_to_cache(OsClipboardState::EmptyOrIneligible);
    }
    apply_clipboard_state_to_cache(read_state())
}

pub fn apply_remote_push(
    kind: ClipboardKind,
    text: Option<String>,
    image_base64: Option<String>,
) -> Result<ClipboardAppliedMeta, String> {
    let updated_at = now_unix_ms();
    match kind {
        ClipboardKind::Text => {
            let txt = text.ok_or_else(|| "missing_clipboard_text".to_string())?;
            if txt.is_empty() || txt.len() > MAX_CLIPBOARD_TEXT_BYTES {
                return Err("clipboard_text_size_invalid".to_string());
            }
            let byte_len = txt.len();
            let mut cb =
                Clipboard::new().map_err(|e| format!("clipboard_open_failed: {}", e))?;
            suppress_next_change();
            cb.set_text(&txt)
                .map_err(|e| format!("clipboard_write_failed: {}", e))?;
            record_self_written_seq();
            if let Ok(mut guard) = cache_lock().lock() {
                *guard = Some(CachedClipboardItem {
                    kind: ClipboardKind::Text,
                    text: Some(txt),
                    image_base64: None,
                    updated_at,
                });
            }
            Ok(ClipboardAppliedMeta {
                kind: "text",
                updated_at,
                byte_len,
            })
        }
        ClipboardKind::ImagePng => {
            let b64 = image_base64.ok_or_else(|| "missing_clipboard_image".to_string())?;
            let png_bytes =
                decode_base64(&b64).map_err(|_| "invalid_clipboard_base64".to_string())?;
            let byte_len = png_bytes.len();
            let (width, height, rgba) = decode_png_to_rgba(&png_bytes)?;
            let mut cb =
                Clipboard::new().map_err(|e| format!("clipboard_open_failed: {}", e))?;
            suppress_next_change();
            cb.set_image(ImageData {
                width,
                height,
                bytes: Cow::Owned(rgba),
            })
            .map_err(|e| format!("clipboard_image_write_failed: {}", e))?;
            record_self_written_seq();
            if let Ok(mut guard) = cache_lock().lock() {
                *guard = Some(CachedClipboardItem {
                    kind: ClipboardKind::ImagePng,
                    text: None,
                    image_base64: Some(b64),
                    updated_at,
                });
            }
            Ok(ClipboardAppliedMeta {
                kind: "image_png",
                updated_at,
                byte_len,
            })
        }
    }
}

pub struct ClipboardWatcherHandle {
    stop_flag: Arc<AtomicBool>,
    join_handle: Option<std::thread::JoinHandle<()>>,
}

impl ClipboardWatcherHandle {
    pub fn start() -> Self {
        let stop_flag = Arc::new(AtomicBool::new(false));
        let flag = stop_flag.clone();
        let join_handle = std::thread::Builder::new()
            .name("minicat-lan-clipboard".to_string())
            .spawn(move || {
                let mut last_seq = platform::current_sequence_number();
                while !flag.load(Ordering::Relaxed) {
                    std::thread::sleep(Duration::from_millis(450));
                    if flag.load(Ordering::Relaxed) {
                        break;
                    }
                    let seq = platform::current_sequence_number();
                    if seq == last_seq {
                        continue;
                    }
                    last_seq = seq;

                    let self_seq = LAST_SELF_SEQ.load(Ordering::SeqCst);
                    if seq == self_seq {
                        continue;
                    }
                    if SUPPRESS_NEXT.swap(false, Ordering::SeqCst)
                        && now_unix_ms() <= SUPPRESS_UNTIL_MS.load(Ordering::SeqCst)
                    {
                        continue;
                    }
                    if input_hook::is_password_privacy_active() || platform::is_concealed() {
                        let _ = apply_clipboard_state_to_cache(OsClipboardState::EmptyOrIneligible);
                        continue;
                    }
                    let _ = apply_clipboard_state_to_cache(read_os_clipboard_state());
                }
            })
            .ok();
        Self {
            stop_flag,
            join_handle,
        }
    }

    pub fn stop(mut self) {
        self.stop_inner();
    }

    fn stop_inner(&mut self) {
        self.stop_flag.store(true, Ordering::SeqCst);
        if let Some(jh) = self.join_handle.take() {
            let _ = jh.join();
        }
    }
}

impl Drop for ClipboardWatcherHandle {
    fn drop(&mut self) {
        self.stop_inner();
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::ffi::{c_char, c_void, CString};
    use std::mem::transmute;

    #[link(name = "objc")]
    extern "C" {
        fn sel_registerName(name: *const c_char) -> *mut c_void;
        fn objc_getClass(name: *const c_char) -> *mut c_void;
        fn objc_msgSend();
        fn objc_autoreleasePoolPush() -> *mut c_void;
        fn objc_autoreleasePoolPop(pool: *mut c_void);
    }

    #[link(name = "AppKit", kind = "framework")]
    extern "C" {}

    type Id = *mut c_void;

    unsafe fn sel(name: &[u8]) -> Id {
        sel_registerName(name.as_ptr() as *const c_char)
    }

    unsafe fn cls(name: &[u8]) -> Id {
        objc_getClass(name.as_ptr() as *const c_char)
    }

    unsafe fn ns_string(s: &str) -> Id {
        let c = CString::new(s).unwrap_or_default();
        let f: extern "C" fn(Id, Id, *const c_char) -> Id = transmute(objc_msgSend as *const ());
        f(cls(b"NSString\0"), sel(b"stringWithUTF8String:\0"), c.as_ptr())
    }

    pub fn current_sequence_number() -> i64 {
        unsafe {
            let pool = objc_autoreleasePoolPush();
            let msg_obj: extern "C" fn(Id, Id) -> Id = transmute(objc_msgSend as *const ());
            let msg_isize: extern "C" fn(Id, Id) -> isize = transmute(objc_msgSend as *const ());
            let pb = msg_obj(cls(b"NSPasteboard\0"), sel(b"generalPasteboard\0"));
            let cnt = if pb.is_null() {
                0
            } else {
                msg_isize(pb, sel(b"changeCount\0")) as i64
            };
            objc_autoreleasePoolPop(pool);
            cnt
        }
    }

    pub fn is_concealed() -> bool {
        unsafe {
            let pool = objc_autoreleasePoolPush();
            let msg_obj: extern "C" fn(Id, Id) -> Id = transmute(objc_msgSend as *const ());
            let pb = msg_obj(cls(b"NSPasteboard\0"), sel(b"generalPasteboard\0"));
            let concealed = is_concealed_in_pasteboard(pb);
            objc_autoreleasePoolPop(pool);
            concealed
        }
    }

    pub(crate) unsafe fn is_concealed_in_pasteboard(pb: Id) -> bool {
        if pb.is_null() {
            return false;
        }
        let msg_obj: extern "C" fn(Id, Id) -> Id = transmute(objc_msgSend as *const ());
        let msg_usize: extern "C" fn(Id, Id) -> usize = transmute(objc_msgSend as *const ());
        let msg_obj_usize: extern "C" fn(Id, Id, usize) -> Id =
            transmute(objc_msgSend as *const ());
        let msg_bool_obj: extern "C" fn(Id, Id, Id) -> i8 = transmute(objc_msgSend as *const ());

        let markers = [
            ns_string("org.nspasteboard.ConcealedType"),
            ns_string("org.nspasteboard.TransientType"),
            ns_string("org.nspasteboard.AutoGeneratedType"),
        ];

        let top_types = msg_obj(pb, sel(b"types\0"));
        if !top_types.is_null() {
            for &m in &markers {
                if msg_bool_obj(top_types, sel(b"containsObject:\0"), m) != 0 {
                    return true;
                }
            }
        }

        let items = msg_obj(pb, sel(b"pasteboardItems\0"));
        if !items.is_null() {
            let n = msg_usize(items, sel(b"count\0")).min(64);
            for i in 0..n {
                let item = msg_obj_usize(items, sel(b"objectAtIndex:\0"), i);
                if item.is_null() {
                    continue;
                }
                let types = msg_obj(item, sel(b"types\0"));
                if !types.is_null() {
                    for &m in &markers {
                        if msg_bool_obj(types, sel(b"containsObject:\0"), m) != 0 {
                            return true;
                        }
                    }
                }
            }
        }
        false
    }

    #[cfg(test)]
    pub(crate) fn test_isolated_pasteboard_markers() {
        unsafe {
            let pool = objc_autoreleasePoolPush();
            let msg_obj: extern "C" fn(Id, Id) -> Id = transmute(objc_msgSend as *const ());
            let msg_isize: extern "C" fn(Id, Id) -> isize = transmute(objc_msgSend as *const ());
            let msg_obj_obj: extern "C" fn(Id, Id, Id) -> Id =
                transmute(objc_msgSend as *const ());
            let msg_isize_obj_obj: extern "C" fn(Id, Id, Id, Id) -> isize =
                transmute(objc_msgSend as *const ());
            let msg_bool_obj_obj: extern "C" fn(Id, Id, Id, Id) -> i8 =
                transmute(objc_msgSend as *const ());
            let msg_void: extern "C" fn(Id, Id) = transmute(objc_msgSend as *const ());

            let pb = msg_obj(cls(b"NSPasteboard\0"), sel(b"pasteboardWithUniqueName\0"));
            assert!(!pb.is_null(), "pasteboardWithUniqueName must succeed");

            let set_single_type = |uti: &str, val: &str| {
                let _ = msg_isize(pb, sel(b"clearContents\0"));
                let uti_ns = ns_string(uti);
                let val_ns = ns_string(val);
                let arr = msg_obj_obj(cls(b"NSArray\0"), sel(b"arrayWithObject:\0"), uti_ns);
                let _ = msg_isize_obj_obj(
                    pb,
                    sel(b"declareTypes:owner:\0"),
                    arr,
                    std::ptr::null_mut(),
                );
                let ok = msg_bool_obj_obj(pb, sel(b"setString:forType:\0"), val_ns, uti_ns);
                assert_ne!(ok, 0, "setString:forType: failed for {}", uti);
            };

            set_single_type("public.utf8-plain-text", "plain-hello");
            assert!(
                !is_concealed_in_pasteboard(pb),
                "plain text pasteboard must not be treated as concealed"
            );

            for marker in [
                "org.nspasteboard.ConcealedType",
                "org.nspasteboard.TransientType",
                "org.nspasteboard.AutoGeneratedType",
            ] {
                set_single_type(marker, "");
                assert!(
                    is_concealed_in_pasteboard(pb),
                    "pasteboard with {} must be detected as concealed",
                    marker
                );
            }

            msg_void(pb, sel(b"releaseGlobally\0"));
            objc_autoreleasePoolPop(pool);
        }
    }
}

#[cfg(windows)]
mod platform {
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, GetClipboardSequenceNumber, IsClipboardFormatAvailable,
        OpenClipboard, RegisterClipboardFormatW,
    };
    use windows_sys::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    pub fn current_sequence_number() -> i64 {
        unsafe { GetClipboardSequenceNumber() as i64 }
    }

    pub fn is_concealed() -> bool {
        unsafe {
            let excl_name = to_wide("ExcludeClipboardContentFromMonitorProcessing");
            let excl_fmt = RegisterClipboardFormatW(excl_name.as_ptr());
            if excl_fmt != 0 && IsClipboardFormatAvailable(excl_fmt) != 0 {
                return true;
            }

            let hist_name = to_wide("CanIncludeInClipboardHistory");
            let hist_fmt = RegisterClipboardFormatW(hist_name.as_ptr());
            if hist_fmt != 0 && IsClipboardFormatAvailable(hist_fmt) != 0 {
                if OpenClipboard(std::ptr::null_mut()) != 0 {
                    let mut blocked = false;
                    let handle = GetClipboardData(hist_fmt);
                    if !handle.is_null() && GlobalSize(handle) >= 4 {
                        let ptr = GlobalLock(handle);
                        if !ptr.is_null() {
                            let val = *(ptr as *const u32);
                            if val == 0 {
                                blocked = true;
                            }
                            let _ = GlobalUnlock(handle);
                        }
                    }
                    let _ = CloseClipboard();
                    if blocked {
                        return true;
                    }
                }
            }
            false
        }
    }
}

#[cfg(all(not(windows), not(target_os = "macos")))]
mod platform {
    pub fn current_sequence_number() -> i64 {
        0
    }

    pub fn is_concealed() -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    static TEST_CACHE_LOCK: Mutex<()> = Mutex::new(());

    #[test]
    fn png_rgba_roundtrip_and_bounds_checks() {
        let width = 3;
        let height = 2;
        let rgba: Vec<u8> = vec![
            255, 0, 0, 255, 0, 255, 0, 200, 0, 0, 255, 128,
            12, 34, 56, 255, 78, 90, 12, 64, 255, 255, 255, 255,
        ];
        let png_bytes = encode_rgba_to_png(width, height, &rgba).expect("encode PNG");
        let (dw, dh, decoded) = decode_png_to_rgba(&png_bytes).expect("decode PNG");
        assert_eq!((dw, dh), (width, height));
        assert_eq!(decoded, rgba);

        // Dimension limit > 2048 rejected
        assert!(encode_rgba_to_png(2049, 1, &[0u8; 2049 * 4]).is_err());
        // Buffer mismatch rejected
        assert!(encode_rgba_to_png(2, 2, &[0u8; 4]).is_err());
        // Oversized PNG payload rejected
        assert!(decode_png_to_rgba(&[]).is_err());
    }

    #[test]
    fn password_privacy_active_suppresses_clipboard_pull_and_clears_cache() {
        let _hook_lock = input_hook::TEST_HOOK_STATE_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let _guard = TEST_CACHE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _ = apply_clipboard_state_to_cache(OsClipboardState::Item(CachedClipboardItem {
            kind: ClipboardKind::Text,
            text: Some("cached-before-privacy".to_string()),
            image_base64: None,
            updated_at: 123,
        }));
        assert!(cache_lock().lock().unwrap().is_some());

        let prev = input_hook::is_password_privacy_active();
        input_hook::set_password_privacy_active(true);
        let pulled = pull_current();
        let snapshot = snapshot_text_for_restore();
        input_hook::set_password_privacy_active(prev);

        assert!(pulled.is_none());
        assert!(snapshot.is_none());
        assert!(cache_lock().lock().unwrap().is_none());
    }

    #[test]
    fn concealed_and_transient_pasteboard_markers_are_skipped_and_clear_cache() {
        let _hook_lock = input_hook::TEST_HOOK_STATE_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let _guard = TEST_CACHE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _ = apply_clipboard_state_to_cache(OsClipboardState::Item(CachedClipboardItem {
            kind: ClipboardKind::Text,
            text: Some("cached-before-concealed".to_string()),
            image_base64: None,
            updated_at: 456,
        }));
        assert!(cache_lock().lock().unwrap().is_some());

        let pulled = pull_current_with(false, true, || {
            panic!("read_state must not be called when pasteboard is concealed")
        });
        assert!(pulled.is_none());
        assert!(cache_lock().lock().unwrap().is_none());

        #[cfg(target_os = "macos")]
        platform::test_isolated_pasteboard_markers();
    }

    #[test]
    fn apply_remote_push_rejects_malformed_and_oversized_clipboard_payloads() {
        let _guard = TEST_CACHE_LOCK.lock().unwrap_or_else(|e| e.into_inner());

        assert_eq!(
            apply_remote_push(ClipboardKind::Text, None, None).unwrap_err(),
            "missing_clipboard_text"
        );
        assert_eq!(
            apply_remote_push(ClipboardKind::Text, Some(String::new()), None).unwrap_err(),
            "clipboard_text_size_invalid"
        );
        let oversized_text = "X".repeat(MAX_CLIPBOARD_TEXT_BYTES + 1);
        assert_eq!(
            apply_remote_push(ClipboardKind::Text, Some(oversized_text), None).unwrap_err(),
            "clipboard_text_size_invalid"
        );

        assert_eq!(
            apply_remote_push(ClipboardKind::ImagePng, None, None).unwrap_err(),
            "missing_clipboard_image"
        );
        assert_eq!(
            apply_remote_push(
                ClipboardKind::ImagePng,
                None,
                Some("not-valid-base64!".to_string())
            )
            .unwrap_err(),
            "invalid_clipboard_base64"
        );
        assert_eq!(
            apply_remote_push(ClipboardKind::ImagePng, None, Some(String::new())).unwrap_err(),
            "clipboard_png_size_invalid"
        );
        assert_eq!(
            apply_remote_push(
                ClipboardKind::ImagePng,
                None,
                Some(encode_base64(b"not-a-png"))
            )
            .unwrap_err(),
            "clipboard_png_decode_failed"
        );
        let oversized_png_b64 = encode_base64(&vec![0u8; MAX_CLIPBOARD_PNG_BYTES + 1]);
        assert_eq!(
            apply_remote_push(ClipboardKind::ImagePng, None, Some(oversized_png_b64)).unwrap_err(),
            "clipboard_png_size_invalid"
        );
    }

    #[test]
    fn empty_or_ineligible_state_clears_cached_clipboard() {
        let _guard = TEST_CACHE_LOCK.lock().unwrap();
        let first = apply_clipboard_state_to_cache(OsClipboardState::Item(CachedClipboardItem {
            kind: ClipboardKind::Text,
            text: Some("hello".to_string()),
            image_base64: None,
            updated_at: 1000,
        }))
        .expect("should cache item");
        assert_eq!(first.updated_at, 1000);

        // Identical content reuses cached updated_at
        let second = apply_clipboard_state_to_cache(OsClipboardState::Item(CachedClipboardItem {
            kind: ClipboardKind::Text,
            text: Some("hello".to_string()),
            image_base64: None,
            updated_at: 2000,
        }))
        .expect("should reuse timestamp");
        assert_eq!(second.updated_at, 1000);

        // Transitioning to EmptyOrIneligible clears CACHED_CLIPBOARD
        let cleared = apply_clipboard_state_to_cache(OsClipboardState::EmptyOrIneligible);
        assert!(cleared.is_none());
        assert!(cache_lock().lock().unwrap().is_none());
    }
}
