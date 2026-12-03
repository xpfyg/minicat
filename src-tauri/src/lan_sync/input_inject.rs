use crate::input_hook;
use crate::lan_sync::protocol::TextInputAction;

#[allow(dead_code)]
pub const MINICAT_INJECT_EXTRA_INFO: usize = 0x4D43_494E;
#[allow(dead_code)]
pub const MINICAT_INJECT_TAG: i64 = 0x4D43_494E;

const MAX_COMMIT_BYTES: usize = 16 * 1024;

pub fn chunk_utf16_surrogate_safe(text: &str, max_units: usize) -> Vec<Vec<u16>> {
    let limit = max_units.max(2);
    let mut chunks = Vec::new();
    let mut current: Vec<u16> = Vec::with_capacity(limit);
    let mut buf = [0u16; 2];

    for ch in text.chars() {
        let encoded = ch.encode_utf16(&mut buf);
        if !current.is_empty() && current.len() + encoded.len() > limit {
            chunks.push(current);
            current = Vec::with_capacity(limit);
        }
        current.extend_from_slice(encoded);
    }

    if !current.is_empty() {
        chunks.push(current);
    }
    chunks
}

pub fn inject_text_input(
    action: TextInputAction,
    text: Option<&str>,
    count: Option<u32>,
) -> Result<u32, String> {
    inject_text_input_with(
        action,
        text,
        count,
        platform::inject_commit,
        platform::inject_backspace,
        platform::inject_enter,
    )
}

fn inject_text_input_with<FCommit, FBack, FEnter>(
    action: TextInputAction,
    text: Option<&str>,
    count: Option<u32>,
    on_commit: FCommit,
    on_backspace: FBack,
    on_enter: FEnter,
) -> Result<u32, String>
where
    FCommit: FnOnce(&str) -> Result<(), String>,
    FBack: FnOnce(u32) -> Result<(), String>,
    FEnter: FnOnce(u32) -> Result<(), String>,
{
    if input_hook::is_password_privacy_active() {
        return Err("privacy_active".to_string());
    }
    if input_hook::is_hooks_paused() {
        return Err("hooks_paused".to_string());
    }

    match action {
        TextInputAction::Commit => {
            let s = text.unwrap_or("");
            if s.is_empty() {
                return Ok(0);
            }
            if s.len() > MAX_COMMIT_BYTES {
                return Err("text_too_large".to_string());
            }
            let char_count = s.chars().count().min(u32::MAX as usize) as u32;
            on_commit(s)?;
            Ok(char_count)
        }
        TextInputAction::Backspace => {
            let n = count.unwrap_or(1).clamp(1, 64);
            on_backspace(n)?;
            Ok(n)
        }
        TextInputAction::Enter => {
            let n = count.unwrap_or(1).clamp(1, 16);
            on_enter(n)?;
            Ok(n)
        }
    }
}

#[cfg(windows)]
mod platform {
    use super::MINICAT_INJECT_EXTRA_INFO;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE,
        VK_BACK, VK_RETURN,
    };

    fn make_vk_input(vk: u16, key_up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: if key_up { KEYEVENTF_KEYUP } else { 0 },
                    time: 0,
                    dwExtraInfo: MINICAT_INJECT_EXTRA_INFO,
                },
            },
        }
    }

    fn make_unicode_input(unit: u16, key_up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: 0,
                    wScan: unit,
                    dwFlags: if key_up {
                        KEYEVENTF_UNICODE | KEYEVENTF_KEYUP
                    } else {
                        KEYEVENTF_UNICODE
                    },
                    time: 0,
                    dwExtraInfo: MINICAT_INJECT_EXTRA_INFO,
                },
            },
        }
    }

    fn flush_inputs(inputs: &[INPUT]) -> Result<(), String> {
        for batch in inputs.chunks(256) {
            let sent = unsafe {
                SendInput(
                    batch.len() as u32,
                    batch.as_ptr(),
                    std::mem::size_of::<INPUT>() as i32,
                )
            };
            if sent == 0 {
                return Err("send_input_failed".to_string());
            }
        }
        Ok(())
    }

    pub fn inject_commit(text: &str) -> Result<(), String> {
        let mut inputs: Vec<INPUT> = Vec::with_capacity(text.len().saturating_mul(2));
        let mut chars = text.chars().peekable();
        let mut utf16_buf = [0u16; 2];

        while let Some(c) = chars.next() {
            if c == '\r' {
                if chars.peek() == Some(&'\n') {
                    chars.next();
                }
                inputs.push(make_vk_input(VK_RETURN, false));
                inputs.push(make_vk_input(VK_RETURN, true));
            } else if c == '\n' {
                inputs.push(make_vk_input(VK_RETURN, false));
                inputs.push(make_vk_input(VK_RETURN, true));
            } else {
                let slice = c.encode_utf16(&mut utf16_buf);
                for &unit in slice.iter() {
                    inputs.push(make_unicode_input(unit, false));
                    inputs.push(make_unicode_input(unit, true));
                }
            }
        }
        flush_inputs(&inputs)
    }

    pub fn inject_backspace(count: u32) -> Result<(), String> {
        let mut inputs = Vec::with_capacity((count as usize) * 2);
        for _ in 0..count {
            inputs.push(make_vk_input(VK_BACK, false));
            inputs.push(make_vk_input(VK_BACK, true));
        }
        flush_inputs(&inputs)
    }

    pub fn inject_enter(count: u32) -> Result<(), String> {
        let mut inputs = Vec::with_capacity((count as usize) * 2);
        for _ in 0..count {
            inputs.push(make_vk_input(VK_RETURN, false));
            inputs.push(make_vk_input(VK_RETURN, true));
        }
        flush_inputs(&inputs)
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use super::{chunk_utf16_surrogate_safe, MINICAT_INJECT_TAG};
    use crate::lan_sync::clipboard;
    use arboard::SetExtApple;
    use std::ffi::c_void;
    use std::time::Duration;

    const K_CG_HID_EVENT_TAP: u32 = 0;
    const K_CG_EVENT_SOURCE_USER_DATA: u32 = 42;
    const KVK_RETURN: u16 = 0x24;
    const KVK_DELETE: u16 = 0x33;
    const KVK_ANSI_V: u16 = 0x09;
    const FLAG_COMMAND: u64 = 0x0010_0000;

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
        fn CGEventCreateKeyboardEvent(
            source: *const c_void,
            virtual_key: u16,
            key_down: bool,
        ) -> *mut c_void;
        fn CGEventKeyboardSetUnicodeString(
            event: *mut c_void,
            string_length: usize,
            unicode_string: *const u16,
        );
        fn CGEventSetIntegerValueField(event: *mut c_void, field: u32, value: i64);
        fn CGEventSetFlags(event: *mut c_void, flags: u64);
        fn CGEventPost(tap: u32, event: *mut c_void);
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(cf: *const c_void);
    }

    fn ensure_ax_trusted() -> Result<(), String> {
        if unsafe { AXIsProcessTrusted() } {
            Ok(())
        } else {
            Err("accessibility_permission_required".to_string())
        }
    }

    fn post_vk(vk: u16, flags: u64) -> Result<(), String> {
        unsafe {
            let down = CGEventCreateKeyboardEvent(std::ptr::null(), vk, true);
            let up = CGEventCreateKeyboardEvent(std::ptr::null(), vk, false);
            if down.is_null() || up.is_null() {
                if !down.is_null() {
                    CFRelease(down);
                }
                if !up.is_null() {
                    CFRelease(up);
                }
                return Err("cgevent_create_failed".to_string());
            }
            if flags != 0 {
                CGEventSetFlags(down, flags);
                CGEventSetFlags(up, flags);
            }
            CGEventSetIntegerValueField(down, K_CG_EVENT_SOURCE_USER_DATA, MINICAT_INJECT_TAG);
            CGEventSetIntegerValueField(up, K_CG_EVENT_SOURCE_USER_DATA, MINICAT_INJECT_TAG);
            CGEventPost(K_CG_HID_EVENT_TAP, down);
            CGEventPost(K_CG_HID_EVENT_TAP, up);
            CFRelease(down);
            CFRelease(up);
        }
        Ok(())
    }

    fn post_unicode_chunks(text: &str) -> Result<(), String> {
        for chunk in chunk_utf16_surrogate_safe(text, 20) {
            unsafe {
                let down = CGEventCreateKeyboardEvent(std::ptr::null(), 0, true);
                let up = CGEventCreateKeyboardEvent(std::ptr::null(), 0, false);
                if down.is_null() || up.is_null() {
                    if !down.is_null() {
                        CFRelease(down);
                    }
                    if !up.is_null() {
                        CFRelease(up);
                    }
                    return Err("cgevent_create_failed".to_string());
                }
                CGEventKeyboardSetUnicodeString(down, chunk.len(), chunk.as_ptr());
                CGEventKeyboardSetUnicodeString(up, chunk.len(), chunk.as_ptr());
                CGEventSetIntegerValueField(down, K_CG_EVENT_SOURCE_USER_DATA, MINICAT_INJECT_TAG);
                CGEventSetIntegerValueField(up, K_CG_EVENT_SOURCE_USER_DATA, MINICAT_INJECT_TAG);
                CGEventPost(K_CG_HID_EVENT_TAP, down);
                CGEventPost(K_CG_HID_EVENT_TAP, up);
                CFRelease(down);
                CFRelease(up);
            }
        }
        Ok(())
    }

    fn paste_fallback(text: &str) -> Result<(), String> {
        let prev_text = clipboard::snapshot_text_for_restore();
        {
            let mut cb = arboard::Clipboard::new().map_err(|_| "clipboard_open_failed".to_string())?;
            clipboard::suppress_next_change();
            cb.set()
                .exclude_from_history()
                .text(text)
                .map_err(|_| "clipboard_write_failed".to_string())?;
            clipboard::record_self_written_seq();
        }

        post_vk(KVK_ANSI_V, FLAG_COMMAND)?;
        std::thread::sleep(Duration::from_millis(100));

        if let Some(prev) = prev_text {
            if let Ok(mut cb) = arboard::Clipboard::new() {
                clipboard::suppress_next_change();
                let _ = cb.set().exclude_from_history().text(&prev);
                clipboard::record_self_written_seq();
            }
        }
        Ok(())
    }

    pub fn inject_commit(text: &str) -> Result<(), String> {
        ensure_ax_trusted()?;
        let utf16_len = text.encode_utf16().count();
        if utf16_len <= 64 && !text.contains('\n') && !text.contains('\r') {
            return post_unicode_chunks(text);
        }
        if utf16_len <= 256 {
            let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
            let mut first = true;
            for line in normalized.split('\n') {
                if !first {
                    post_vk(KVK_RETURN, 0)?;
                }
                first = false;
                if !line.is_empty() {
                    post_unicode_chunks(line)?;
                }
            }
            return Ok(());
        }
        paste_fallback(text)
    }

    pub fn inject_backspace(count: u32) -> Result<(), String> {
        ensure_ax_trusted()?;
        for _ in 0..count {
            post_vk(KVK_DELETE, 0)?;
        }
        Ok(())
    }

    pub fn inject_enter(count: u32) -> Result<(), String> {
        ensure_ax_trusted()?;
        for _ in 0..count {
            post_vk(KVK_RETURN, 0)?;
        }
        Ok(())
    }
}

#[cfg(all(not(windows), not(target_os = "macos")))]
mod platform {
    pub fn inject_commit(_text: &str) -> Result<(), String> {
        Err("unsupported_platform".to_string())
    }

    pub fn inject_backspace(_count: u32) -> Result<(), String> {
        Err("unsupported_platform".to_string())
    }

    pub fn inject_enter(_count: u32) -> Result<(), String> {
        Err("unsupported_platform".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chunk_utf16_surrogate_safe_keeps_emoji_pairs_intact() {
        // "🐱" is 2 UTF-16 code units (surrogate pair: D83D DC31)
        let text = "你好喵🐱测试🐱";
        let chunks = chunk_utf16_surrogate_safe(text, 4);
        assert!(chunks.len() >= 2);
        let mut reassembled = Vec::new();
        for c in &chunks {
            assert!(c.len() <= 4);
            // Decoding individual chunk as UTF-16 must have ZERO unpaired surrogates!
            assert!(String::from_utf16(c).is_ok());
            reassembled.extend_from_slice(c);
        }
        assert_eq!(String::from_utf16(&reassembled).unwrap(), text);

        // Exact boundary where a 2-unit emoji lands at index 19 (max_units=20): must move to next chunk
        let prefix = "a".repeat(19);
        let boundary_text = format!("{}🐱b", prefix);
        let boundary_chunks = chunk_utf16_surrogate_safe(&boundary_text, 20);
        assert_eq!(boundary_chunks.len(), 2);
        assert_eq!(boundary_chunks[0].len(), 19);
        assert_eq!(String::from_utf16(&boundary_chunks[0]).unwrap(), prefix);
        assert_eq!(String::from_utf16(&boundary_chunks[1]).unwrap(), "🐱b");
    }

    struct HookStateGuard {
        prev_privacy: bool,
        prev_paused: bool,
    }

    impl HookStateGuard {
        fn set(privacy: bool, paused: bool) -> Self {
            let prev_privacy = input_hook::is_password_privacy_active();
            let prev_paused = input_hook::is_hooks_paused();
            input_hook::set_password_privacy_active(privacy);
            input_hook::set_hooks_paused(paused);
            Self {
                prev_privacy,
                prev_paused,
            }
        }
    }

    impl Drop for HookStateGuard {
        fn drop(&mut self) {
            input_hook::set_password_privacy_active(self.prev_privacy);
            input_hook::set_hooks_paused(self.prev_paused);
        }
    }

    #[test]
    fn inject_text_input_rejects_when_password_privacy_active() {
        let _lock = input_hook::TEST_HOOK_STATE_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let _state = HookStateGuard::set(true, false);
        let res = inject_text_input(TextInputAction::Commit, Some("secret"), None);
        assert_eq!(res, Err("privacy_active".to_string()));
    }

    #[test]
    fn empty_commit_and_none_text_is_noop() {
        let _lock = input_hook::TEST_HOOK_STATE_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let _state = HookStateGuard::set(false, false);

        assert_eq!(inject_text_input(TextInputAction::Commit, None, None), Ok(0));
        assert_eq!(
            inject_text_input(TextInputAction::Commit, Some(""), Some(5)),
            Ok(0)
        );
        let oversized = "a".repeat(MAX_COMMIT_BYTES + 1);
        assert_eq!(
            inject_text_input(TextInputAction::Commit, Some(&oversized), None),
            Err("text_too_large".to_string())
        );
    }

    #[test]
    fn backspace_and_enter_count_bounds_clamp_zero_none_and_u32_max() {
        let _lock = input_hook::TEST_HOOK_STATE_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let _state = HookStateGuard::set(false, false);

        let recorded = std::cell::RefCell::new(Vec::<(&'static str, u32)>::new());
        let cases = [
            (TextInputAction::Backspace, Some(0), 1u32),
            (TextInputAction::Backspace, None, 1u32),
            (TextInputAction::Backspace, Some(12), 12u32),
            (TextInputAction::Backspace, Some(u32::MAX), 64u32),
            (TextInputAction::Enter, Some(0), 1u32),
            (TextInputAction::Enter, None, 1u32),
            (TextInputAction::Enter, Some(u32::MAX), 16u32),
        ];

        for (action, count, expected) in cases {
            let res = inject_text_input_with(
                action,
                None,
                count,
                |_| unreachable!("commit should not be called"),
                |n| {
                    recorded.borrow_mut().push(("backspace", n));
                    Ok(())
                },
                |n| {
                    recorded.borrow_mut().push(("enter", n));
                    Ok(())
                },
            );
            assert_eq!(res, Ok(expected));
        }

        assert_eq!(
            *recorded.borrow(),
            vec![
                ("backspace", 1),
                ("backspace", 1),
                ("backspace", 12),
                ("backspace", 64),
                ("enter", 1),
                ("enter", 1),
                ("enter", 16),
            ]
        );
    }

    #[test]
    fn inject_text_input_rejects_when_hooks_paused() {
        let _lock = input_hook::TEST_HOOK_STATE_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let _state = HookStateGuard::set(false, true);

        assert_eq!(
            inject_text_input(TextInputAction::Commit, Some("hello"), None),
            Err("hooks_paused".to_string())
        );
        assert_eq!(
            inject_text_input(TextInputAction::Backspace, None, Some(2)),
            Err("hooks_paused".to_string())
        );
        assert_eq!(
            inject_text_input(TextInputAction::Enter, None, Some(1)),
            Err("hooks_paused".to_string())
        );
    }
}
