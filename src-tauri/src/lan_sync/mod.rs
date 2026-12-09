pub mod clipboard;
pub mod crypto;
pub mod input_inject;
pub mod mdns;
pub mod protocol;
pub mod server;
pub mod transfer;

use crate::config::{self, AppSettings};
use crate::economy::{self, WalletSnapshot};
use crate::lan_sync::clipboard::{ClipboardAppliedMeta, ClipboardWatcherHandle};
use crate::lan_sync::mdns::MdnsHandle;
use crate::lan_sync::protocol::{ClipboardKind, LanMessage, TextInputAction};
use crate::lan_sync::server::{
    generate_uuid_v4, start_ws_listener, ClipboardReceivedEvent, FileReceivedEvent,
    FileTransferProgressEvent, LanHostCallbacks, LanPairingQrResult, LanServerCore,
    LanStoragePaths, LanSyncStatus, RemoteTypingEvent, ServerRunnerHandle,
};
use crate::AppState;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, Weak};
use tauri::{AppHandle, Emitter, Manager};

struct TauriHostCallbacks {
    app: AppHandle,
    lan_connected: Arc<AtomicBool>,
    core_ref: OnceLock<Weak<LanServerCore>>,
}

impl LanHostCallbacks for TauriHostCallbacks {
    fn pull_clipboard(&self) -> Option<clipboard::CachedClipboardItem> {
        clipboard::pull_current()
    }

    fn apply_clipboard_push(
        &self,
        kind: ClipboardKind,
        text: Option<String>,
        image_base64: Option<String>,
    ) -> Result<ClipboardAppliedMeta, String> {
        clipboard::apply_remote_push(kind, text, image_base64)
    }

    fn inject_text(
        &self,
        action: TextInputAction,
        text: Option<&str>,
        count: Option<u32>,
    ) -> Result<u32, String> {
        input_inject::inject_text_input(action, text, count)
    }

    fn apply_remote_cat_delta(
        &self,
        source_device: &str,
        event_id: &str,
        keystrokes_delta: u32,
        coins_delta: u32,
        intimacy_xp_delta: u32,
    ) -> Option<WalletSnapshot> {
        economy::apply_remote_sync_delta(
            source_device,
            event_id,
            keystrokes_delta,
            coins_delta,
            intimacy_xp_delta,
        )
    }

    fn wallet_summary(&self) -> Option<(u64, u32, u64)> {
        let snap = economy::get_wallet_snapshot();
        Some((snap.coins, snap.intimacy_level as u32, snap.intimacy_xp))
    }

    fn on_status_changed(&self) {
        if let Some(weak) = self.core_ref.get() {
            if let Some(core) = weak.upgrade() {
                let is_connected = core.enabled.load(Ordering::Relaxed)
                    && core.running.load(Ordering::Relaxed)
                    && core.connected_peer_count() > 0;
                self.lan_connected.store(is_connected, Ordering::Relaxed);
                let _ = self.app.emit("mini-lan-status", core.status());
                return;
            }
        }
        self.lan_connected.store(false, Ordering::Relaxed);
    }

    fn on_remote_typing(&self, ev: RemoteTypingEvent) {
        let _ = self.app.emit("mini-remote-typing", ev);
    }

    fn on_file_received(&self, ev: FileReceivedEvent) {
        let _ = self.app.emit("mini-file-received", ev);
    }

    fn on_transfer_progress(&self, ev: FileTransferProgressEvent) {
        let _ = self.app.emit("mini-file-transfer-progress", ev);
    }

    fn on_clipboard_received(&self, ev: ClipboardReceivedEvent) {
        let _ = self.app.emit("mini-clipboard-received", ev);
    }

    fn on_wallet_updated(&self, snap: WalletSnapshot) {
        let _ = self.app.emit("mini-wallet", snap);
    }
}

struct ActiveRuntimeServices {
    runtime: tokio::runtime::Runtime,
    runner: ServerRunnerHandle,
    mdns: Option<MdnsHandle>,
    clipboard_watcher: ClipboardWatcherHandle,
    bound_port_setting: u16,
}

pub struct LanSyncManager {
    core: Arc<LanServerCore>,
    active: Option<ActiveRuntimeServices>,
    lan_connected: Arc<AtomicBool>,
}

impl LanSyncManager {
    fn new(app: AppHandle, settings: &AppSettings, lan_connected: Arc<AtomicBool>) -> Self {
        let callbacks = Arc::new(TauriHostCallbacks {
            app,
            lan_connected: lan_connected.clone(),
            core_ref: OnceLock::new(),
        });
        let storage = LanStoragePaths::from_app_data_dir(
            &config::app_data_dir(),
            transfer::resolve_received_files_dir(&settings.received_files_dir),
        );
        let core = LanServerCore::new(storage, settings.device_name.clone(), callbacks.clone());
        let _ = callbacks.core_ref.set(Arc::downgrade(&core));

        let mut mgr = Self {
            core,
            active: None,
            lan_connected,
        };
        if settings.lan_sync_enabled {
            let _ = mgr.start_services(settings.lan_sync_port);
        }
        mgr
    }

    fn start_services(&mut self, configured_port: u16) -> Result<(), String> {
        if self.active.is_some() {
            return Ok(());
        }
        self.core.enabled.store(true, Ordering::SeqCst);
        self.core.set_last_error(None);

        let runtime = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .thread_name("minicat-lan-ws")
            .enable_all()
            .build()
            .map_err(|e| format!("tokio runtime init failed: {}", e))?;

        let bind_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), configured_port);
        let core_clone = self.core.clone();
        let (actual_port, runner) = match runtime.block_on(start_ws_listener(core_clone, bind_addr))
        {
            Ok(ok) => ok,
            Err(err) => {
                self.core.enabled.store(false, Ordering::SeqCst);
                self.core.set_last_error(Some(err.clone()));
                self.core.callbacks.on_status_changed();
                return Err(err);
            }
        };

        let mdns = match MdnsHandle::start(
            &self.core.identity.device_id,
            &self.core.get_device_name(),
            &self.core.identity.fp,
            actual_port,
        ) {
            Ok(m) => Some(m),
            Err(e) => {
                self.core.set_last_error(Some(e));
                None
            }
        };

        let clipboard_watcher = ClipboardWatcherHandle::start();

        self.active = Some(ActiveRuntimeServices {
            runtime,
            runner,
            mdns,
            clipboard_watcher,
            bound_port_setting: configured_port,
        });
        self.core.callbacks.on_status_changed();
        Ok(())
    }

    fn stop_services(&mut self) {
        self.core.enabled.store(false, Ordering::SeqCst);
        self.lan_connected.store(false, Ordering::Relaxed);
        if let Some(svc) = self.active.take() {
            svc.clipboard_watcher.stop();
            if let Some(mdns) = svc.mdns {
                mdns.stop();
            }
            svc.runner.stop(&self.core);
            svc.runtime.shutdown_timeout(std::time::Duration::from_millis(300));
        } else {
            self.core.clear_pairing_token();
            self.core.disconnect_all_peers();
            self.core.callbacks.on_status_changed();
        }
    }

    fn apply_settings(&mut self, settings: &AppSettings) -> Result<(), String> {
        let prev_name = self.core.get_device_name();
        let new_name = config::normalize_device_name(&settings.device_name);
        let name_changed = prev_name != new_name;
        self.core.set_device_name(new_name);
        self.core
            .set_received_dir(transfer::resolve_received_files_dir(&settings.received_files_dir));

        if !settings.lan_sync_enabled {
            self.stop_services();
            return Ok(());
        }

        let need_restart = match &self.active {
            None => true,
            Some(svc) => svc.bound_port_setting != settings.lan_sync_port || name_changed,
        };
        if need_restart {
            self.stop_services();
            self.start_services(settings.lan_sync_port)?;
        } else {
            self.core.callbacks.on_status_changed();
        }
        Ok(())
    }
}

static MANAGER: OnceLock<Mutex<LanSyncManager>> = OnceLock::new();

pub fn init(app: &AppHandle, settings: &AppSettings, lan_connected: Arc<AtomicBool>) {
    let _ = MANAGER.get_or_init(|| Mutex::new(LanSyncManager::new(app.clone(), settings, lan_connected)));
}

pub fn shutdown() {
    if let Some(m) = MANAGER.get() {
        if let Ok(mut guard) = m.lock() {
            guard.stop_services();
        }
    }
}

pub fn on_settings_updated(_app: &AppHandle, settings: &AppSettings) {
    if let Some(m) = MANAGER.get() {
        if let Ok(mut guard) = m.lock() {
            let _ = guard.apply_settings(settings);
        }
    }
}

pub fn set_lan_sync_enabled_internal(
    app: &AppHandle,
    enabled: bool,
) -> Result<LanSyncStatus, String> {
    let mut updated_settings = {
        let state = app.state::<AppState>();
        let mut s = state.settings.lock().unwrap();
        s.lan_sync_enabled = enabled;
        config::save_settings(&s);
        s.clone()
    };

    crate::tray::sync_lan_toggle(app, enabled);

    let res = if let Some(m) = MANAGER.get() {
        match m.lock() {
            Ok(mut guard) => {
                if enabled {
                    match guard.apply_settings(&updated_settings) {
                        Ok(()) => Ok(guard.core.status()),
                        Err(e) => Err(e),
                    }
                } else {
                    guard.stop_services();
                    Ok(guard.core.status())
                }
            }
            Err(_) => Err("lan_manager_poisoned".to_string()),
        }
    } else {
        Err("lan_manager_not_initialized".to_string())
    };

    if enabled && res.is_err() {
        updated_settings = {
            let state = app.state::<AppState>();
            let mut s = state.settings.lock().unwrap();
            s.lan_sync_enabled = false;
            config::save_settings(&s);
            s.clone()
        };
        crate::tray::sync_lan_toggle(app, false);
    }

    let _ = app.emit("mini-settings", updated_settings);
    if let Ok(ref status) = res {
        let _ = app.emit("mini-lan-status", status.clone());
    } else if let Ok(core) = core_arc() {
        let _ = app.emit("mini-lan-status", core.status());
    }
    res
}

fn core_arc() -> Result<Arc<LanServerCore>, String> {
    let mgr = MANAGER
        .get()
        .ok_or_else(|| "lan_manager_not_initialized".to_string())?;
    let guard = mgr.lock().map_err(|_| "lan_manager_poisoned".to_string())?;
    Ok(guard.core.clone())
}

#[tauri::command]
pub fn get_lan_sync_status() -> LanSyncStatus {
    match core_arc() {
        Ok(core) => core.status(),
        Err(e) => LanSyncStatus {
            enabled: false,
            running: false,
            port: 0,
            device_id: String::new(),
            device_name: config::default_device_name(),
            fp: String::new(),
            hosts: Vec::new(),
            paired_devices: Vec::new(),
            connected_device_ids: Vec::new(),
            connected_peer_count: 0,
            last_error: Some(e),
        },
    }
}

#[tauri::command]
pub fn set_lan_sync_enabled(app: AppHandle, enabled: bool) -> Result<LanSyncStatus, String> {
    set_lan_sync_enabled_internal(&app, enabled)
}

#[tauri::command]
pub fn get_pairing_qr_payload(force_refresh: Option<bool>) -> Result<LanPairingQrResult, String> {
    let core = core_arc()?;
    core.issue_pairing_qr(force_refresh.unwrap_or(false))
}

#[tauri::command]
pub fn unpair_device(device_id: String) -> Result<LanSyncStatus, String> {
    let core = core_arc()?;
    core.unpair_device(&device_id)?;
    Ok(core.status())
}

#[tauri::command]
pub async fn send_files_to_phone(paths: Vec<String>) -> Result<Vec<String>, String> {
    let core = core_arc()?;
    let mgr = MANAGER
        .get()
        .ok_or_else(|| "lan_manager_not_initialized".to_string())?;

    let handle = {
        let guard = mgr.lock().map_err(|_| "lan_manager_poisoned".to_string())?;
        let svc = guard
            .active
            .as_ref()
            .ok_or_else(|| "lan_sync_disabled".to_string())?;
        svc.runtime.handle().clone()
    };

    handle
        .spawn(async move { core.send_files_to_phone(paths).await })
        .await
        .map_err(|e| format!("send_files_task_failed: {}", e))?
}

fn percent_decode_utf8(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16);
            let h2 = (bytes[i + 2] as char).to_digit(16);
            if let (Some(a), Some(b)) = (h1, h2) {
                out.push(((a << 4) | b) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

#[tauri::command]
pub async fn send_file_bytes_to_phone(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let raw_name = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode_utf8)
        .unwrap_or_else(|| "file.bin".to_string());
    let mime_type = request
        .headers()
        .get("x-mime-type")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "application/octet-stream".to_string());

    let bytes: Vec<u8> = match request.body() {
        tauri::ipc::InvokeBody::Raw(b) => b.to_vec(),
        tauri::ipc::InvokeBody::Json(_) => {
            return Err("expected_binary_ipc_body".to_string());
        }
    };

    let core = core_arc()?;
    let mgr = MANAGER
        .get()
        .ok_or_else(|| "lan_manager_not_initialized".to_string())?;
    let handle = {
        let guard = mgr.lock().map_err(|_| "lan_manager_poisoned".to_string())?;
        let svc = guard
            .active
            .as_ref()
            .ok_or_else(|| "lan_sync_disabled".to_string())?;
        svc.runtime.handle().clone()
    };

    handle
        .spawn(async move {
            core.send_file_bytes_to_phone(raw_name, mime_type, bytes)
                .await
        })
        .await
        .map_err(|e| format!("send_file_bytes_task_failed: {}", e))?
}

#[tauri::command]
pub fn report_cat_mood(mood: String) -> Result<(), String> {
    let m = mood.trim().to_ascii_lowercase();
    if !matches!(
        m.as_str(),
        "neutral" | "curious" | "happy" | "relaxed" | "annoyed" | "sleepy"
    ) {
        return Err("invalid_cat_mood".to_string());
    }

    let core = core_arc()?;
    if !core.enabled.load(Ordering::Relaxed)
        || !core.running.load(Ordering::Relaxed)
        || core.connected_peer_count() == 0
    {
        return Ok(());
    }

    let summary = core.callbacks.wallet_summary();
    let msg = LanMessage::CatStateSync {
        device_id: core.identity.device_id.clone(),
        event_id: generate_uuid_v4(),
        mood: Some(m),
        keystrokes_delta: 0,
        coins_delta: 0,
        intimacy_xp_delta: 0,
        total_coins: summary.map(|s| s.0),
        intimacy_level: summary.map(|s| s.1),
        intimacy_xp: summary.map(|s| s.2),
    };
    core.broadcast_message(msg);
    Ok(())
}

#[tauri::command]
pub fn push_clipboard_to_phone() -> Result<(), String> {
    let core = core_arc()?;
    if !core.enabled.load(Ordering::Relaxed)
        || !core.running.load(Ordering::Relaxed)
        || core.connected_peer_count() == 0
    {
        return Err("no_connected_phone".to_string());
    }

    let item = clipboard::pull_current().ok_or_else(|| "clipboard_empty_or_private".to_string())?;
    let msg = LanMessage::ClipboardData {
        request_id: None,
        kind: item.kind,
        text: item.text,
        image_base64: item.image_base64,
        updated_at: item.updated_at,
    };
    let sent = core.broadcast_message(msg);
    if sent == 0 {
        return Err("no_connected_phone".to_string());
    }
    Ok(())
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceivedFilesDirInfo {
    pub custom_dir: String,
    pub resolved_dir: String,
    pub default_dir: String,
    pub is_default: bool,
}

fn build_received_files_dir_info(custom_raw: &str) -> ReceivedFilesDirInfo {
    let custom_dir = config::normalize_received_files_dir(custom_raw);
    let default_dir = transfer::default_received_files_dir();
    let resolved_dir = transfer::resolve_received_files_dir(&custom_dir);
    let is_default = custom_dir.is_empty();
    ReceivedFilesDirInfo {
        custom_dir,
        resolved_dir: resolved_dir.to_string_lossy().to_string(),
        default_dir: default_dir.to_string_lossy().to_string(),
        is_default,
    }
}

fn apply_received_files_dir(
    app: &AppHandle,
    state: &AppState,
    raw_dir: String,
) -> Result<ReceivedFilesDirInfo, String> {
    let normalized = config::normalize_received_files_dir(&raw_dir);
    if !normalized.is_empty() {
        let p = PathBuf::from(&normalized);
        std::fs::create_dir_all(&p)
            .map_err(|e| format!("create_received_dir_failed: {}", e))?;
    }
    let updated_settings = {
        let mut s = state.settings.lock().unwrap();
        s.received_files_dir = normalized;
        config::save_settings(&s);
        s.clone()
    };
    on_settings_updated(app, &updated_settings);
    let _ = app.emit("mini-settings", updated_settings.clone());
    Ok(build_received_files_dir_info(
        &updated_settings.received_files_dir,
    ))
}

#[tauri::command]
pub fn get_received_files_dir(state: tauri::State<'_, AppState>) -> Result<ReceivedFilesDirInfo, String> {
    let custom = state.settings.lock().unwrap().received_files_dir.clone();
    Ok(build_received_files_dir_info(&custom))
}

#[tauri::command]
pub fn set_received_files_dir(
    app: AppHandle,
    state: tauri::State<'_, AppState>,
    dir: String,
) -> Result<ReceivedFilesDirInfo, String> {
    apply_received_files_dir(&app, &state, dir)
}

#[tauri::command]
pub async fn pick_received_files_dir(
    app: AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<Option<ReceivedFilesDirInfo>, String> {
    let picked = tokio::task::spawn_blocking(pick_folder_native)
        .await
        .map_err(|e| format!("pick_folder_task_failed: {}", e))??;
    let Some(dir) = picked else {
        return Ok(None);
    };
    let info = apply_received_files_dir(&app, &state, dir)?;
    Ok(Some(info))
}

#[cfg(target_os = "macos")]
fn pick_folder_native() -> Result<Option<String>, String> {
    let output = std::process::Command::new("osascript")
        .args([
            "-e",
            "POSIX path of (choose folder with prompt \"选择手机发来文件的保存位置\")",
        ])
        .output()
        .map_err(|e| format!("osascript_failed: {}", e))?;
    if !output.status.success() {
        return Ok(None);
    }
    let chosen = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if chosen.is_empty() {
        Ok(None)
    } else {
        Ok(Some(chosen))
    }
}

#[cfg(windows)]
fn pick_folder_native() -> Result<Option<String>, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let script = r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = '选择手机发来文件的保存位置'
$dlg.ShowNewFolderButton = $true
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $dlg.SelectedPath
}
"#;
    let output = std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-STA", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("powershell_dialog_failed: {}", e))?;
    if !output.status.success() {
        return Ok(None);
    }
    let chosen = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if chosen.is_empty() {
        Ok(None)
    } else {
        Ok(Some(chosen))
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn pick_folder_native() -> Result<Option<String>, String> {
    let try_zenity = std::process::Command::new("zenity")
        .args([
            "--file-selection",
            "--directory",
            "--title=选择手机发来文件的保存位置",
        ])
        .output();
    if let Ok(out) = try_zenity {
        if out.status.success() {
            let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
            return Ok(if chosen.is_empty() { None } else { Some(chosen) });
        }
        return Ok(None);
    }
    let try_kdialog = std::process::Command::new("kdialog")
        .args(["--getexistingdirectory"])
        .output();
    if let Ok(out) = try_kdialog {
        if out.status.success() {
            let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
            return Ok(if chosen.is_empty() { None } else { Some(chosen) });
        }
        return Ok(None);
    }
    Err("no_native_folder_dialog_available".to_string())
}

#[tauri::command]
pub fn reveal_received_file(
    path: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    let custom_dir = state.settings.lock().unwrap().received_files_dir.clone();
    let p = PathBuf::from(&path);
    if !p.exists() || !transfer::is_allowed_reveal_path(&p, &custom_dir) {
        return Err("path_outside_received_dir".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open")
            .arg("-R")
            .arg(&p)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(windows)]
    {
        let _ = std::process::Command::new("explorer.exe")
            .arg(format!("/select,{}", p.to_string_lossy()))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    {
        if let Some(parent) = p.parent() {
            let _ = std::process::Command::new("xdg-open").arg(parent).spawn();
        }
    }
    Ok(())
}

#[tauri::command]
pub fn open_received_folder(state: tauri::State<'_, AppState>) -> Result<String, String> {
    let custom_dir = state.settings.lock().unwrap().received_files_dir.clone();
    let dir = transfer::resolve_received_files_dir(&custom_dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open")
            .arg(&dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(windows)]
    {
        let _ = std::process::Command::new("explorer.exe")
            .arg(&dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    {
        let _ = std::process::Command::new("xdg-open").arg(&dir).spawn();
    }
    Ok(dir.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::AtomicU64;

    struct TestNoopCallbacks {
        status_changes: AtomicU64,
    }

    impl LanHostCallbacks for TestNoopCallbacks {
        fn pull_clipboard(&self) -> Option<clipboard::CachedClipboardItem> {
            None
        }
        fn apply_clipboard_push(
            &self,
            _kind: ClipboardKind,
            _text: Option<String>,
            _image_base64: Option<String>,
        ) -> Result<ClipboardAppliedMeta, String> {
            Err("noop".to_string())
        }
        fn inject_text(
            &self,
            _action: TextInputAction,
            _text: Option<&str>,
            _count: Option<u32>,
        ) -> Result<u32, String> {
            Ok(0)
        }
        fn apply_remote_cat_delta(
            &self,
            _source_device: &str,
            _event_id: &str,
            _keystrokes_delta: u32,
            _coins_delta: u32,
            _intimacy_xp_delta: u32,
        ) -> Option<WalletSnapshot> {
            None
        }
        fn wallet_summary(&self) -> Option<(u64, u32, u64)> {
            None
        }
        fn on_status_changed(&self) {
            self.status_changes.fetch_add(1, Ordering::Relaxed);
        }
        fn on_remote_typing(&self, _ev: RemoteTypingEvent) {}
        fn on_file_received(&self, _ev: FileReceivedEvent) {}
        fn on_transfer_progress(&self, _ev: FileTransferProgressEvent) {}
        fn on_clipboard_received(&self, _ev: ClipboardReceivedEvent) {}
        fn on_wallet_updated(&self, _snap: WalletSnapshot) {}
    }

    #[tokio::test]
    async fn mdns_teardown_and_port_zero_listener_stop_services_cleanly() {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("lan_sync_test_tmp")
            .join(format!("mdns_teardown_{}", generate_uuid_v4()));
        fs::create_dir_all(&root).unwrap();
        let storage = LanStoragePaths::from_app_data_dir(&root, root.join("Received"));
        let cb = Arc::new(TestNoopCallbacks {
            status_changes: AtomicU64::new(0),
        });
        let core = LanServerCore::new(storage, "MiniCat-mDNS-Test".to_string(), cb);
        core.enabled.store(true, Ordering::SeqCst);

        let bind_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);
        let (actual_port, runner) = start_ws_listener(core.clone(), bind_addr)
            .await
            .expect("port=0 listener should bind cleanly");
        assert_ne!(actual_port, 0);
        assert!(core.running.load(Ordering::SeqCst));
        assert_eq!(core.port.load(Ordering::SeqCst), actual_port);

        let _qr = core.issue_pairing_qr(true).expect("QR should generate");
        let mdns = MdnsHandle::start(
            &core.identity.device_id,
            &core.get_device_name(),
            &core.identity.fp,
            actual_port,
        )
        .expect("MdnsHandle::start should register _minicat._tcp");
        let watcher = ClipboardWatcherHandle::start();

        // Kill-switch teardown sequence matching LanSyncManager::stop_services
        core.enabled.store(false, Ordering::SeqCst);
        watcher.stop();
        mdns.stop();
        runner.stop(&core);
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;

        assert!(!core.running.load(Ordering::SeqCst));
        assert_eq!(core.port.load(Ordering::SeqCst), 0);
        assert_eq!(core.issue_pairing_qr(false).unwrap_err(), "lan_sync_disabled");
        assert!(tokio::net::TcpStream::connect(("127.0.0.1", actual_port))
            .await
            .is_err());

        // Also verify Drop on MdnsHandle cleans up without panic
        let mdns_drop = MdnsHandle::start(
            &core.identity.device_id,
            "MiniCat-Drop-Test",
            &core.identity.fp,
            actual_port.saturating_add(1).max(1024),
        )
        .expect("second MdnsHandle::start should succeed");
        drop(mdns_drop);

        let _ = fs::remove_dir_all(&root);
    }
}
