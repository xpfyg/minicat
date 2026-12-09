use crate::economy::WalletSnapshot;
use crate::lan_sync::clipboard::{self, ClipboardAppliedMeta};
use crate::lan_sync::crypto::{
    decode_base64, encode_base64, key_fingerprint, make_ack_proof, verify_auth_proof,
    verify_pair_proof, x25519_shared_secret, LanFrameCipher, Role,
};
use crate::lan_sync::mdns;
use crate::lan_sync::protocol::{
    ClipboardKind, FileAckStatus, HandshakeMessage, LanMessage, LanPairingQRPayload,
    TextInputAction, FILE_CHUNK_RAW_BYTES, PROTOCOL_VERSION,
};
use crate::lan_sync::transfer::{
    self, guess_mime_type, sha256_hex, OfferOutcome, ReceivedFileResult, TransferReceiver,
    MAX_OUTBOUND_FILES,
};
use futures_util::{SinkExt, StreamExt};
use rand_core::{OsRng, RngCore};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::Read;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU16, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::net::TcpListener;
use tokio::sync::{mpsc, oneshot, watch};
use tokio::task::AbortHandle;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::http::StatusCode;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::Message;
use x25519_dalek::{PublicKey, StaticSecret};

pub const PAIR_TOKEN_TTL: Duration = Duration::from_secs(300);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedDeviceRecord {
    pub device_id: String,
    pub device_name: String,
    pub static_pub: String,
    pub paired_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedDeviceInfo {
    pub device_id: String,
    pub device_name: String,
    pub paired_at: u64,
    pub connected: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanSyncStatus {
    pub enabled: bool,
    pub running: bool,
    pub port: u16,
    pub device_id: String,
    pub device_name: String,
    pub fp: String,
    pub hosts: Vec<String>,
    pub paired_devices: Vec<PairedDeviceInfo>,
    pub connected_device_ids: Vec<String>,
    pub connected_peer_count: usize,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanPairingQrResult {
    pub payload: LanPairingQRPayload,
    pub qr_json: String,
    pub expires_at_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteTypingEvent {
    pub action: String,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileReceivedEvent {
    pub transfer_id: String,
    pub file_name: String,
    pub saved_path: String,
    pub size_bytes: u64,
    pub mime_type: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileTransferProgressEvent {
    pub transfer_id: String,
    pub direction: String,
    pub file_name: String,
    pub sent_bytes: u64,
    pub total_bytes: u64,
    pub status: String,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardReceivedEvent {
    pub kind: String,
    pub updated_at: u64,
    pub byte_len: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LanIdentityDisk {
    device_id: String,
    static_priv_base64: String,
}

pub struct LanIdentity {
    pub device_id: String,
    pub static_priv: StaticSecret,
    pub static_pub: [u8; 32],
    pub fp: String,
}

#[derive(Debug, Clone)]
pub struct LanStoragePaths {
    pub identity_path: PathBuf,
    pub paired_path: PathBuf,
    pub received_dir: PathBuf,
}

impl LanStoragePaths {
    pub fn from_app_data_dir(app_data_dir: &Path, received_dir: PathBuf) -> Self {
        Self {
            identity_path: app_data_dir.join("lan_identity.json"),
            paired_path: app_data_dir.join("paired_devices.json"),
            received_dir,
        }
    }
}

pub trait LanHostCallbacks: Send + Sync + 'static {
    fn pull_clipboard(&self) -> Option<clipboard::CachedClipboardItem>;
    fn apply_clipboard_push(
        &self,
        kind: ClipboardKind,
        text: Option<String>,
        image_base64: Option<String>,
    ) -> Result<ClipboardAppliedMeta, String>;
    fn inject_text(
        &self,
        action: TextInputAction,
        text: Option<&str>,
        count: Option<u32>,
    ) -> Result<u32, String>;
    fn apply_remote_cat_delta(
        &self,
        source_device: &str,
        event_id: &str,
        keystrokes_delta: u32,
        coins_delta: u32,
        intimacy_xp_delta: u32,
    ) -> Option<WalletSnapshot>;
    fn wallet_summary(&self) -> Option<(u64, u32, u64)>;
    fn on_status_changed(&self);
    fn on_remote_typing(&self, ev: RemoteTypingEvent);
    fn on_file_received(&self, ev: FileReceivedEvent);
    fn on_transfer_progress(&self, ev: FileTransferProgressEvent);
    fn on_clipboard_received(&self, ev: ClipboardReceivedEvent);
    fn on_wallet_updated(&self, snap: WalletSnapshot);
}

#[derive(Clone)]
struct ActivePairToken {
    bytes: [u8; 32],
    created_at: Instant,
    expires_at_ms: u64,
}

struct ActivePeerEntry {
    conn_id: u64,
    tx: mpsc::Sender<LanMessage>,
    unpair_tx: Option<oneshot::Sender<Option<String>>>,
    force_abort_tx: Option<oneshot::Sender<()>>,
    abort: AbortHandle,
}

struct OutboundAckEntry {
    conn_id: u64,
    tx: oneshot::Sender<(FileAckStatus, Option<String>)>,
}

static NEXT_CONN_ID: AtomicU64 = AtomicU64::new(1);

pub fn now_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub fn generate_uuid_v4() -> String {
    let mut b = [0u8; 16];
    OsRng.fill_bytes(&mut b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    format!(
        "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7],
        b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]
    )
}

fn atomic_write_bytes(path: &Path, bytes: &[u8], secret_mode: bool) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("mkdir failed: {}", e))?;
    }
    let tmp_path = path.with_extension(format!("tmp.{}", generate_uuid_v4()));
    fs::write(&tmp_path, bytes).map_err(|e| format!("write tmp failed: {}", e))?;
    #[cfg(unix)]
    if secret_mode {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o600));
    }
    #[cfg(not(unix))]
    let _ = secret_mode;
    fs::rename(&tmp_path, path).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("rename failed: {}", e)
    })?;
    Ok(())
}

pub fn load_or_create_identity(path: &Path) -> LanIdentity {
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(disk) = serde_json::from_str::<LanIdentityDisk>(&raw) {
            if !disk.device_id.trim().is_empty() {
                if let Ok(priv_bytes) = decode_base64(&disk.static_priv_base64) {
                    if let Ok(arr) = <[u8; 32]>::try_from(priv_bytes.as_slice()) {
                        let static_priv = StaticSecret::from(arr);
                        let static_pub = PublicKey::from(&static_priv).to_bytes();
                        let fp = key_fingerprint(&static_pub);
                        return LanIdentity {
                            device_id: disk.device_id,
                            static_priv,
                            static_pub,
                            fp,
                        };
                    }
                }
            }
        }
    }

    let device_id = format!("pc-{}", generate_uuid_v4());
    let static_priv = StaticSecret::random_from_rng(OsRng);
    let static_pub = PublicKey::from(&static_priv).to_bytes();
    let fp = key_fingerprint(&static_pub);
    let disk = LanIdentityDisk {
        device_id: device_id.clone(),
        static_priv_base64: encode_base64(&static_priv.to_bytes()),
    };
    if let Ok(json) = serde_json::to_vec_pretty(&disk) {
        let _ = atomic_write_bytes(path, &json, true);
    }
    LanIdentity {
        device_id,
        static_priv,
        static_pub,
        fp,
    }
}

pub fn load_paired_devices(path: &Path) -> Vec<PairedDeviceRecord> {
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<PairedDeviceRecord>>(&raw).unwrap_or_default()
}

pub fn save_paired_devices(path: &Path, devices: &[PairedDeviceRecord]) -> Result<(), String> {
    let json = serde_json::to_vec_pretty(devices)
        .map_err(|e| format!("serialize paired_devices failed: {}", e))?;
    atomic_write_bytes(path, &json, false)
}

pub struct LanServerCore {
    pub identity: LanIdentity,
    pub storage: LanStoragePaths,
    pub callbacks: Arc<dyn LanHostCallbacks>,
    pub enabled: AtomicBool,
    pub running: AtomicBool,
    pub port: AtomicU16,
    device_name: Mutex<String>,
    received_dir: Mutex<PathBuf>,
    last_error: Mutex<Option<String>>,
    paired_devices: Mutex<Vec<PairedDeviceRecord>>,
    active_pair_token: Mutex<Option<ActivePairToken>>,
    active_peers: Mutex<HashMap<String, ActivePeerEntry>>,
    outbound_acks: Mutex<HashMap<String, OutboundAckEntry>>,
    shared_receiver: Mutex<TransferReceiver>,
}

impl LanServerCore {
    pub fn new(
        storage: LanStoragePaths,
        device_name: String,
        callbacks: Arc<dyn LanHostCallbacks>,
    ) -> Arc<Self> {
        let identity = load_or_create_identity(&storage.identity_path);
        let paired = load_paired_devices(&storage.paired_path);
        let initial_received_dir = storage.received_dir.clone();
        Arc::new(Self {
            identity,
            storage,
            callbacks,
            enabled: AtomicBool::new(false),
            running: AtomicBool::new(false),
            port: AtomicU16::new(0),
            device_name: Mutex::new(device_name),
            received_dir: Mutex::new(initial_received_dir.clone()),
            last_error: Mutex::new(None),
            paired_devices: Mutex::new(paired),
            active_pair_token: Mutex::new(None),
            active_peers: Mutex::new(HashMap::new()),
            outbound_acks: Mutex::new(HashMap::new()),
            shared_receiver: Mutex::new(TransferReceiver::new(initial_received_dir)),
        })
    }

    pub fn set_received_dir(&self, dir: PathBuf) {
        if let Ok(mut g) = self.received_dir.lock() {
            *g = dir.clone();
        }
        if let Ok(mut rx) = self.shared_receiver.lock() {
            rx.set_base_dir(dir);
        }
    }

    pub fn get_received_dir(&self) -> PathBuf {
        self.received_dir
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| self.storage.received_dir.clone())
    }

    pub fn set_device_name(&self, name: String) {
        if let Ok(mut g) = self.device_name.lock() {
            *g = name;
        }
    }

    pub fn get_device_name(&self) -> String {
        self.device_name
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| "MiniCat Desktop".to_string())
    }

    pub fn set_last_error(&self, err: Option<String>) {
        if let Ok(mut g) = self.last_error.lock() {
            *g = err;
        }
    }

    pub fn connected_device_ids(&self) -> Vec<String> {
        let mut ids: Vec<String> = self
            .active_peers
            .lock()
            .map(|m| m.keys().cloned().collect())
            .unwrap_or_default();
        ids.sort();
        ids
    }

    pub fn connected_peer_count(&self) -> usize {
        self.active_peers.lock().map(|m| m.len()).unwrap_or(0)
    }

    pub fn status(&self) -> LanSyncStatus {
        let connected_ids = self.connected_device_ids();
        let connected_set: HashSet<&str> = connected_ids.iter().map(|s| s.as_str()).collect();
        let paired_devices = self
            .paired_devices
            .lock()
            .map(|list| {
                list.iter()
                    .map(|r| PairedDeviceInfo {
                        device_id: r.device_id.clone(),
                        device_name: r.device_name.clone(),
                        paired_at: r.paired_at,
                        connected: connected_set.contains(r.device_id.as_str()),
                    })
                    .collect()
            })
            .unwrap_or_default();

        let hosts: Vec<String> = if self.enabled.load(Ordering::Relaxed) {
            mdns::enumerate_lan_ipv4s()
                .into_iter()
                .map(|ip| ip.to_string())
                .collect()
        } else {
            Vec::new()
        };

        LanSyncStatus {
            enabled: self.enabled.load(Ordering::Relaxed),
            running: self.running.load(Ordering::Relaxed),
            port: self.port.load(Ordering::Relaxed),
            device_id: self.identity.device_id.clone(),
            device_name: self.get_device_name(),
            fp: self.identity.fp.clone(),
            hosts,
            paired_devices,
            connected_peer_count: connected_ids.len(),
            connected_device_ids: connected_ids,
            last_error: self.last_error.lock().ok().and_then(|g| g.clone()),
        }
    }

    pub fn issue_pairing_qr(&self, force_refresh: bool) -> Result<LanPairingQrResult, String> {
        if !self.enabled.load(Ordering::Relaxed) || !self.running.load(Ordering::Relaxed) {
            return Err("lan_sync_disabled".to_string());
        }
        let port = self.port.load(Ordering::Relaxed);
        if port == 0 {
            return Err("lan_sync_port_unavailable".to_string());
        }

        let token = {
            let mut guard = self.active_pair_token.lock().unwrap();
            let valid_existing = guard.as_ref().and_then(|t| {
                if !force_refresh && t.created_at.elapsed() < PAIR_TOKEN_TTL {
                    Some(t.clone())
                } else {
                    None
                }
            });
            if let Some(existing) = valid_existing {
                existing
            } else {
                let mut bytes = [0u8; 32];
                OsRng.fill_bytes(&mut bytes);
                let created_at = Instant::now();
                let expires_at_ms = now_unix_ms().saturating_add(PAIR_TOKEN_TTL.as_millis() as u64);
                let fresh = ActivePairToken {
                    bytes,
                    created_at,
                    expires_at_ms,
                };
                *guard = Some(fresh.clone());
                fresh
            }
        };

        let hosts: Vec<String> = mdns::enumerate_lan_ipv4s()
            .into_iter()
            .map(|ip| ip.to_string())
            .collect();

        let payload = LanPairingQRPayload {
            v: PROTOCOL_VERSION,
            device_id: self.identity.device_id.clone(),
            name: self.get_device_name(),
            hosts: if hosts.is_empty() {
                vec!["127.0.0.1".to_string()]
            } else {
                hosts
            },
            port,
            pub_key: encode_base64(&self.identity.static_pub),
            pair_token: encode_base64(&token.bytes),
            fp: self.identity.fp.clone(),
        };

        let qr_json = serde_json::to_string(&payload)
            .map_err(|e| format!("serialize_qr_payload_failed: {}", e))?;

        Ok(LanPairingQrResult {
            payload,
            qr_json,
            expires_at_ms: token.expires_at_ms,
        })
    }

    pub fn clear_pairing_token(&self) {
        if let Ok(mut g) = self.active_pair_token.lock() {
            *g = None;
        }
    }

    pub fn disconnect_all_peers(&self) {
        if let Ok(mut peers) = self.active_peers.lock() {
            for (_, entry) in peers.drain() {
                entry.abort.abort();
            }
        }
        if let Ok(mut acks) = self.outbound_acks.lock() {
            for (_, entry) in acks.drain() {
                let _ = entry
                    .tx
                    .send((FileAckStatus::Error, Some("connection_closed".to_string())));
            }
        }
        if let Ok(mut rx) = self.shared_receiver.lock() {
            rx.cleanup_all();
        }
    }

    fn fail_outbound_acks_for_conn(&self, conn_id: u64) {
        if let Ok(mut acks) = self.outbound_acks.lock() {
            let matching_ids: Vec<String> = acks
                .iter()
                .filter_map(|(tid, entry)| {
                    if entry.conn_id == conn_id {
                        Some(tid.clone())
                    } else {
                        None
                    }
                })
                .collect();
            for tid in matching_ids {
                if let Some(entry) = acks.remove(&tid) {
                    let _ = entry
                        .tx
                        .send((FileAckStatus::Error, Some("connection_closed".to_string())));
                }
            }
        }
    }

    pub fn unpair_device(&self, device_id: &str) -> Result<(), String> {
        let target = device_id.trim();
        if target.is_empty() {
            return Err("invalid_device_id".to_string());
        }
        {
            let mut list = self.paired_devices.lock().unwrap();
            list.retain(|d| d.device_id != target);
            save_paired_devices(&self.storage.paired_path, &list)?;
        }
        let removed_entry = {
            let mut peers = self.active_peers.lock().unwrap();
            peers.remove(target)
        };
        if let Some(mut entry) = removed_entry {
            if let Some(unpair_tx) = entry.unpair_tx.take() {
                let _ = unpair_tx.send(Some("unpaired_by_pc".to_string()));
            }
            if let Some(force_abort_tx) = entry.force_abort_tx.take() {
                let _ = force_abort_tx.send(());
            }
            self.fail_outbound_acks_for_conn(entry.conn_id);
        }
        self.callbacks.on_status_changed();
        Ok(())
    }

    pub fn broadcast_message(&self, msg: LanMessage) -> usize {
        let senders: Vec<mpsc::Sender<LanMessage>> = self
            .active_peers
            .lock()
            .map(|m| m.values().map(|e| e.tx.clone()).collect())
            .unwrap_or_default();
        let mut count = 0usize;
        for tx in senders {
            if tx.try_send(msg.clone()).is_ok() {
                count += 1;
            }
        }
        count
    }

    fn primary_peer(&self) -> Option<(u64, mpsc::Sender<LanMessage>)> {
        let peers = self.active_peers.lock().ok()?;
        let mut keys: Vec<&String> = peers.keys().collect();
        keys.sort();
        keys.first()
            .and_then(|k| peers.get(*k))
            .map(|e| (e.conn_id, e.tx.clone()))
    }

    pub async fn send_file_bytes_to_phone(
        self: &Arc<Self>,
        file_name: String,
        mime_type: String,
        bytes: Vec<u8>,
    ) -> Result<String, String> {
        if !self.enabled.load(Ordering::Relaxed) || !self.running.load(Ordering::Relaxed) {
            return Err("lan_sync_disabled".to_string());
        }
        let (peer_conn_id, peer_tx) = self
            .primary_peer()
            .ok_or_else(|| "no_connected_phone".to_string())?;

        let clean_name = transfer::sanitize_file_name(&file_name);
        let transfer_id = format!("pc-tx-{}", generate_uuid_v4());
        let total_bytes = bytes.len() as u64;
        let sha256 = sha256_hex(&bytes);
        let total_chunks_u64 = if bytes.is_empty() {
            0u64
        } else {
            total_bytes.div_ceil(FILE_CHUNK_RAW_BYTES as u64)
        };
        if total_chunks_u64 > u32::MAX as u64 {
            return Err("file_too_many_chunks".to_string());
        }
        let total_chunks = total_chunks_u64 as u32;

        let (ack_tx, ack_rx) = oneshot::channel();
        {
            let peers = self.active_peers.lock().unwrap();
            if !peers.values().any(|e| e.conn_id == peer_conn_id) {
                return Err("peer_channel_closed".to_string());
            }
            self.outbound_acks.lock().unwrap().insert(
                transfer_id.clone(),
                OutboundAckEntry {
                    conn_id: peer_conn_id,
                    tx: ack_tx,
                },
            );
        }

        self.callbacks.on_transfer_progress(FileTransferProgressEvent {
            transfer_id: transfer_id.clone(),
            direction: "outbound".to_string(),
            file_name: clean_name.clone(),
            sent_bytes: 0,
            total_bytes,
            status: "sending".to_string(),
            reason: None,
        });

        let offer = LanMessage::FileOffer {
            transfer_id: transfer_id.clone(),
            file_name: clean_name.clone(),
            mime_type,
            size_bytes: total_bytes,
            sha256,
            total_chunks,
        };

        if peer_tx.send(offer).await.is_err() {
            self.outbound_acks.lock().unwrap().remove(&transfer_id);
            return Err("peer_channel_closed".to_string());
        }

        let mut sent_bytes = 0u64;
        for (idx, chunk) in bytes.chunks(FILE_CHUNK_RAW_BYTES).enumerate() {
            let msg = LanMessage::FileChunk {
                transfer_id: transfer_id.clone(),
                index: idx as u32,
                data_base64: encode_base64(chunk),
            };
            if peer_tx.send(msg).await.is_err() {
                self.outbound_acks.lock().unwrap().remove(&transfer_id);
                return Err("peer_channel_closed".to_string());
            }
            sent_bytes = sent_bytes.saturating_add(chunk.len() as u64);
            if idx % 4 == 0 || sent_bytes == total_bytes {
                self.callbacks.on_transfer_progress(FileTransferProgressEvent {
                    transfer_id: transfer_id.clone(),
                    direction: "outbound".to_string(),
                    file_name: clean_name.clone(),
                    sent_bytes,
                    total_bytes,
                    status: "sending".to_string(),
                    reason: None,
                });
            }
            tokio::task::yield_now().await;
        }

        let ack = tokio::time::timeout(Duration::from_secs(300), ack_rx).await;
        self.outbound_acks.lock().unwrap().remove(&transfer_id);

        match ack {
            Ok(Ok((status, reason))) => {
                let status_str = match status {
                    FileAckStatus::Received => "received",
                    FileAckStatus::Saved => "saved",
                    FileAckStatus::Rejected => "rejected",
                    FileAckStatus::Error => "error",
                };
                self.callbacks.on_transfer_progress(FileTransferProgressEvent {
                    transfer_id: transfer_id.clone(),
                    direction: "outbound".to_string(),
                    file_name: clean_name,
                    sent_bytes: total_bytes,
                    total_bytes,
                    status: status_str.to_string(),
                    reason: reason.clone(),
                });
                match status {
                    FileAckStatus::Received | FileAckStatus::Saved => Ok(transfer_id),
                    FileAckStatus::Rejected | FileAckStatus::Error => {
                        Err(reason.unwrap_or_else(|| "peer_rejected_file".to_string()))
                    }
                }
            }
            Ok(Err(_)) => Err("transfer_ack_channel_dropped".to_string()),
            Err(_) => Err("transfer_ack_timeout".to_string()),
        }
    }

    async fn send_file_path_streaming(
        self: &Arc<Self>,
        path: &Path,
        file_name: String,
        mime_type: String,
        total_bytes: u64,
    ) -> Result<String, String> {
        if !self.enabled.load(Ordering::Relaxed) || !self.running.load(Ordering::Relaxed) {
            return Err("lan_sync_disabled".to_string());
        }
        let (peer_conn_id, peer_tx) = self
            .primary_peer()
            .ok_or_else(|| "no_connected_phone".to_string())?;

        let total_chunks_u64 = if total_bytes == 0 {
            0u64
        } else {
            total_bytes.div_ceil(FILE_CHUNK_RAW_BYTES as u64)
        };
        if total_chunks_u64 > u32::MAX as u64 {
            return Err("file_too_many_chunks".to_string());
        }
        let total_chunks = total_chunks_u64 as u32;

        // Pass 1: streaming SHA-256 on blocking thread so large files never load into RAM
        let path_for_hash = path.to_path_buf();
        let sha256 = tokio::task::spawn_blocking(move || -> Result<String, String> {
            let mut f = File::open(&path_for_hash)
                .map_err(|e| format!("read_file_failed: {}", e))?;
            let mut hasher = Sha256::new();
            let mut buf = vec![0u8; 256 * 1024];
            loop {
                let n = f
                    .read(&mut buf)
                    .map_err(|e| format!("read_file_failed: {}", e))?;
                if n == 0 {
                    break;
                }
                hasher.update(&buf[..n]);
            }
            let digest = hasher.finalize();
            let mut hex = String::with_capacity(64);
            for b in digest {
                hex.push_str(&format!("{:02x}", b));
            }
            Ok(hex)
        })
        .await
        .map_err(|e| format!("hash_task_failed: {}", e))??;

        let clean_name = transfer::sanitize_file_name(&file_name);
        let transfer_id = format!("pc-tx-{}", generate_uuid_v4());

        let (ack_tx, ack_rx) = oneshot::channel();
        {
            let peers = self.active_peers.lock().unwrap();
            if !peers.values().any(|e| e.conn_id == peer_conn_id) {
                return Err("peer_channel_closed".to_string());
            }
            self.outbound_acks.lock().unwrap().insert(
                transfer_id.clone(),
                OutboundAckEntry {
                    conn_id: peer_conn_id,
                    tx: ack_tx,
                },
            );
        }

        self.callbacks.on_transfer_progress(FileTransferProgressEvent {
            transfer_id: transfer_id.clone(),
            direction: "outbound".to_string(),
            file_name: clean_name.clone(),
            sent_bytes: 0,
            total_bytes,
            status: "sending".to_string(),
            reason: None,
        });

        let offer = LanMessage::FileOffer {
            transfer_id: transfer_id.clone(),
            file_name: clean_name.clone(),
            mime_type,
            size_bytes: total_bytes,
            sha256,
            total_chunks,
        };

        if peer_tx.send(offer).await.is_err() {
            self.outbound_acks.lock().unwrap().remove(&transfer_id);
            return Err("peer_channel_closed".to_string());
        }

        // Pass 2: stream 48 KiB chunks directly from disk
        if total_bytes > 0 {
            let mut file = File::open(path).map_err(|e| {
                self.outbound_acks.lock().unwrap().remove(&transfer_id);
                format!("read_file_failed: {}", e)
            })?;
            let mut buf = vec![0u8; FILE_CHUNK_RAW_BYTES];
            let mut chunk_idx: u32 = 0;
            let mut sent_bytes: u64 = 0;
            loop {
                let mut filled = 0usize;
                while filled < FILE_CHUNK_RAW_BYTES {
                    match file.read(&mut buf[filled..]) {
                        Ok(0) => break,
                        Ok(n) => filled += n,
                        Err(e) => {
                            self.outbound_acks.lock().unwrap().remove(&transfer_id);
                            return Err(format!("read_file_failed: {}", e));
                        }
                    }
                }
                if filled == 0 {
                    break;
                }
                let msg = LanMessage::FileChunk {
                    transfer_id: transfer_id.clone(),
                    index: chunk_idx,
                    data_base64: encode_base64(&buf[..filled]),
                };
                if peer_tx.send(msg).await.is_err() {
                    self.outbound_acks.lock().unwrap().remove(&transfer_id);
                    return Err("peer_channel_closed".to_string());
                }
                sent_bytes = sent_bytes.saturating_add(filled as u64);
                if chunk_idx % 16 == 0 || sent_bytes >= total_bytes {
                    self.callbacks.on_transfer_progress(FileTransferProgressEvent {
                        transfer_id: transfer_id.clone(),
                        direction: "outbound".to_string(),
                        file_name: clean_name.clone(),
                        sent_bytes,
                        total_bytes,
                        status: "sending".to_string(),
                        reason: None,
                    });
                }
                chunk_idx = chunk_idx.saturating_add(1);
                if chunk_idx % 32 == 0 {
                    tokio::task::yield_now().await;
                }
            }
        }

        let ack = tokio::time::timeout(Duration::from_secs(300), ack_rx).await;
        self.outbound_acks.lock().unwrap().remove(&transfer_id);

        match ack {
            Ok(Ok((status, reason))) => {
                let status_str = match status {
                    FileAckStatus::Received => "received",
                    FileAckStatus::Saved => "saved",
                    FileAckStatus::Rejected => "rejected",
                    FileAckStatus::Error => "error",
                };
                self.callbacks.on_transfer_progress(FileTransferProgressEvent {
                    transfer_id: transfer_id.clone(),
                    direction: "outbound".to_string(),
                    file_name: clean_name,
                    sent_bytes: total_bytes,
                    total_bytes,
                    status: status_str.to_string(),
                    reason: reason.clone(),
                });
                match status {
                    FileAckStatus::Received | FileAckStatus::Saved => Ok(transfer_id),
                    FileAckStatus::Rejected | FileAckStatus::Error => {
                        Err(reason.unwrap_or_else(|| "peer_rejected_file".to_string()))
                    }
                }
            }
            Ok(Err(_)) => Err("transfer_ack_channel_dropped".to_string()),
            Err(_) => Err("transfer_ack_timeout".to_string()),
        }
    }

    pub async fn send_files_to_phone(
        self: &Arc<Self>,
        paths: Vec<String>,
    ) -> Result<Vec<String>, String> {
        if !self.enabled.load(Ordering::Relaxed) || !self.running.load(Ordering::Relaxed) {
            return Err("lan_sync_disabled".to_string());
        }
        if self.connected_peer_count() == 0 {
            return Err("no_connected_phone".to_string());
        }
        if paths.is_empty() {
            return Ok(Vec::new());
        }

        let mut transfer_ids = Vec::new();
        for raw_path in paths.into_iter().take(MAX_OUTBOUND_FILES) {
            let p = PathBuf::from(&raw_path);
            let meta = fs::metadata(&p)
                .map_err(|_| format!("unreadable_file: {}", raw_path))?;
            if !meta.is_file() {
                return Err(format!("not_a_regular_file: {}", raw_path));
            }
            let file_name = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("file")
                .to_string();
            let mime = guess_mime_type(&p).to_string();
            let tid = self
                .send_file_path_streaming(&p, file_name, mime, meta.len())
                .await?;
            transfer_ids.push(tid);
        }
        Ok(transfer_ids)
    }

    fn verify_and_consume_pair_hello(
        &self,
        v: u8,
        device_id: &str,
        device_name: &str,
        static_pub_b64: &str,
        eph_pub_b64: &str,
        client_nonce_b64: &str,
        proof_b64: &str,
    ) -> Result<(String, String, [u8; 32], [u8; 32], [u8; 16]), String> {
        if v != PROTOCOL_VERSION {
            return Err("unsupported_protocol_version".to_string());
        }
        let dev_id = device_id.trim().to_string();
        if dev_id.is_empty() || dev_id.len() > 64 {
            return Err("invalid_device_id".to_string());
        }
        let dev_name = {
            let t: String = device_name.trim().chars().take(64).collect();
            if t.is_empty() {
                "iPhone".to_string()
            } else {
                t
            }
        };

        let ios_static_pub: [u8; 32] = decode_base64(static_pub_b64)
            .ok()
            .and_then(|b| b.try_into().ok())
            .ok_or_else(|| "invalid_static_pub".to_string())?;
        let ios_eph_pub: [u8; 32] = decode_base64(eph_pub_b64)
            .ok()
            .and_then(|b| b.try_into().ok())
            .ok_or_else(|| "invalid_eph_pub".to_string())?;
        let client_nonce: [u8; 16] = decode_base64(client_nonce_b64)
            .ok()
            .and_then(|b| b.try_into().ok())
            .ok_or_else(|| "invalid_client_nonce".to_string())?;
        let proof = decode_base64(proof_b64).map_err(|_| "invalid_proof_b64".to_string())?;

        // Check active token (without consuming until proof passes, then consume atomically!)
        {
            let mut token_guard = self.active_pair_token.lock().unwrap();
            let Some(active) = token_guard.as_ref() else {
                return Err("no_active_pair_token".to_string());
            };
            if active.created_at.elapsed() > PAIR_TOKEN_TTL {
                *token_guard = None;
                return Err("pair_token_expired".to_string());
            }
            if !verify_pair_proof(
                &proof,
                &active.bytes,
                &self.identity.device_id,
                &dev_id,
                &ios_static_pub,
                &ios_eph_pub,
                &client_nonce,
            ) {
                return Err("pair_proof_invalid".to_string());
            }
            // Single-use: consume token immediately upon valid PairHello
            *token_guard = None;
        }

        let static_secret = x25519_shared_secret(&self.identity.static_priv, &ios_static_pub)
            .map_err(|e| e.to_string())?;

        // Persist paired device
        {
            let mut list = self.paired_devices.lock().unwrap();
            let now = now_unix_secs();
            if let Some(existing) = list.iter_mut().find(|d| d.device_id == dev_id) {
                existing.device_name = dev_name.clone();
                existing.static_pub = static_pub_b64.to_string();
                existing.paired_at = now;
            } else {
                list.push(PairedDeviceRecord {
                    device_id: dev_id.clone(),
                    device_name: dev_name.clone(),
                    static_pub: static_pub_b64.to_string(),
                    paired_at: now,
                });
            }
            save_paired_devices(&self.storage.paired_path, &list)?;
        }

        Ok((dev_id, dev_name, static_secret, ios_eph_pub, client_nonce))
    }

    fn verify_auth_hello(
        &self,
        v: u8,
        device_id: &str,
        eph_pub_b64: &str,
        client_nonce_b64: &str,
        proof_b64: &str,
    ) -> Result<(String, String, [u8; 32], [u8; 32], [u8; 16]), String> {
        if v != PROTOCOL_VERSION {
            return Err("unsupported_protocol_version".to_string());
        }
        let dev_id = device_id.trim().to_string();
        let record = {
            let list = self.paired_devices.lock().unwrap();
            list.iter().find(|d| d.device_id == dev_id).cloned()
        }
        .ok_or_else(|| "unknown_paired_device".to_string())?;

        let peer_static_pub: [u8; 32] = decode_base64(&record.static_pub)
            .ok()
            .and_then(|b| b.try_into().ok())
            .ok_or_else(|| "corrupt_stored_peer_key".to_string())?;
        let ios_eph_pub: [u8; 32] = decode_base64(eph_pub_b64)
            .ok()
            .and_then(|b| b.try_into().ok())
            .ok_or_else(|| "invalid_eph_pub".to_string())?;
        let client_nonce: [u8; 16] = decode_base64(client_nonce_b64)
            .ok()
            .and_then(|b| b.try_into().ok())
            .ok_or_else(|| "invalid_client_nonce".to_string())?;
        let proof = decode_base64(proof_b64).map_err(|_| "invalid_proof_b64".to_string())?;

        let static_secret = x25519_shared_secret(&self.identity.static_priv, &peer_static_pub)
            .map_err(|e| e.to_string())?;

        if !verify_auth_proof(
            &proof,
            &static_secret,
            &self.identity.device_id,
            &dev_id,
            &ios_eph_pub,
            &client_nonce,
        ) {
            return Err("auth_proof_invalid".to_string());
        }

        Ok((
            dev_id,
            record.device_name,
            static_secret,
            ios_eph_pub,
            client_nonce,
        ))
    }
}

pub struct ServerRunnerHandle {
    shutdown_tx: watch::Sender<bool>,
    accept_abort: AbortHandle,
}

impl ServerRunnerHandle {
    pub fn stop(self, core: &LanServerCore) {
        let _ = self.shutdown_tx.send(true);
        self.accept_abort.abort();
        core.running.store(false, Ordering::SeqCst);
        core.port.store(0, Ordering::SeqCst);
        core.clear_pairing_token();
        core.disconnect_all_peers();
        core.callbacks.on_status_changed();
    }
}

pub async fn start_ws_listener(
    core: Arc<LanServerCore>,
    bind_addr: SocketAddr,
) -> Result<(u16, ServerRunnerHandle), String> {
    let listener = TcpListener::bind(bind_addr)
        .await
        .map_err(|e| format!("LAN WS bind failed on {}: {}", bind_addr, e))?;
    let actual_port = listener
        .local_addr()
        .map_err(|e| format!("local_addr failed: {}", e))?
        .port();

    core.running.store(true, Ordering::SeqCst);
    core.port.store(actual_port, Ordering::SeqCst);
    core.set_last_error(None);

    let (shutdown_tx, mut shutdown_rx) = watch::channel(false);
    let core_loop = core.clone();
    let shutdown_tx_for_conns = shutdown_tx.clone();

    let join = tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = shutdown_rx.changed() => {
                    break;
                }
                accept_res = listener.accept() => {
                    match accept_res {
                        Ok((stream, _addr)) => {
                            let conn_core = core_loop.clone();
                            let conn_shutdown = shutdown_tx_for_conns.subscribe();
                            tokio::spawn(async move {
                                handle_connection(conn_core, stream, conn_shutdown).await;
                            });
                        }
                        Err(e) => {
                            core_loop.set_last_error(Some(format!("accept_error: {}", e)));
                            break;
                        }
                    }
                }
            }
        }
        core_loop.running.store(false, Ordering::SeqCst);
    });

    let handle = ServerRunnerHandle {
        shutdown_tx,
        accept_abort: join.abort_handle(),
    };
    core.callbacks.on_status_changed();
    Ok((actual_port, handle))
}

async fn handle_connection(
    core: Arc<LanServerCore>,
    stream: tokio::net::TcpStream,
    mut shutdown_rx: watch::Receiver<bool>,
) {
    if *shutdown_rx.borrow() || !core.enabled.load(Ordering::Relaxed) {
        return;
    }

    let mut ws_cfg = WebSocketConfig::default();
    ws_cfg.max_message_size = Some(8 * 1024 * 1024);
    ws_cfg.max_frame_size = Some(8 * 1024 * 1024);

    let ws_stream = match tokio_tungstenite::accept_hdr_async_with_config(
        stream,
        |req: &Request, resp: Response| {
            if req.uri().path() != "/ws" {
                let mut err = ErrorResponse::new(Some("Not Found".to_string()));
                *err.status_mut() = StatusCode::NOT_FOUND;
                return Err(err);
            }
            Ok(resp)
        },
        Some(ws_cfg),
    )
    .await
    {
        Ok(ws) => ws,
        Err(_) => return,
    };

    let (mut ws_tx, mut ws_rx) = ws_stream.split();

    // Wait up to 10s for HandshakeMessage
    let first_msg = tokio::select! {
        _ = shutdown_rx.changed() => return,
        res = tokio::time::timeout(Duration::from_secs(10), ws_rx.next()) => {
            match res {
                Ok(Some(Ok(msg))) => msg,
                _ => return,
            }
        }
    };

    let Message::Text(hello_txt) = first_msg else {
        let _ = ws_tx.close().await;
        return;
    };

    let Ok(hello) = serde_json::from_str::<HandshakeMessage>(&hello_txt) else {
        let _ = ws_tx.close().await;
        return;
    };

    let auth_res = match hello {
        HandshakeMessage::PairHello {
            v,
            device_id,
            device_name,
            static_pub,
            eph_pub,
            client_nonce,
            proof,
        } => core.verify_and_consume_pair_hello(
            v,
            &device_id,
            &device_name,
            &static_pub,
            &eph_pub,
            &client_nonce,
            &proof,
        ),
        HandshakeMessage::AuthHello {
            v,
            device_id,
            eph_pub,
            client_nonce,
            proof,
        } => core.verify_auth_hello(v, &device_id, &eph_pub, &client_nonce, &proof),
        HandshakeMessage::HelloAck { .. } => Err("unexpected_hello_ack".to_string()),
    };

    let (peer_device_id, _peer_name, static_secret, ios_eph_pub, client_nonce) = match auth_res {
        Ok(ok) => ok,
        Err(_) => {
            let _ = ws_tx.close().await;
            return;
        }
    };

    let pc_eph_priv = StaticSecret::random_from_rng(OsRng);
    let pc_eph_pub = PublicKey::from(&pc_eph_priv).to_bytes();
    let mut server_nonce = [0u8; 16];
    OsRng.fill_bytes(&mut server_nonce);

    let Ok(eph_secret) = x25519_shared_secret(&pc_eph_priv, &ios_eph_pub) else {
        let _ = ws_tx.close().await;
        return;
    };
    let Ok(keys) = crate::lan_sync::crypto::derive_session_keys(
        &eph_secret,
        &static_secret,
        &client_nonce,
        &server_nonce,
    ) else {
        let _ = ws_tx.close().await;
        return;
    };
    let ack_proof = make_ack_proof(
        &keys.pc_to_ios_key,
        &client_nonce,
        &server_nonce,
        &ios_eph_pub,
        &pc_eph_pub,
    );

    let ack = HandshakeMessage::HelloAck {
        v: PROTOCOL_VERSION,
        device_id: core.identity.device_id.clone(),
        device_name: core.get_device_name(),
        eph_pub: encode_base64(&pc_eph_pub),
        server_nonce: encode_base64(&server_nonce),
        proof: encode_base64(&ack_proof),
    };
    let Ok(ack_json) = serde_json::to_string(&ack) else {
        return;
    };
    if ws_tx.send(Message::Text(ack_json.into())).await.is_err() {
        return;
    }

    let mut cipher = LanFrameCipher::new(Role::Pc, keys);
    let (out_tx, mut out_rx) = mpsc::channel::<LanMessage>(128);
    let (unpair_tx, mut unpair_rx) = oneshot::channel::<Option<String>>();
    let (force_abort_tx, force_abort_rx) = oneshot::channel::<()>();
    let conn_id = NEXT_CONN_ID.fetch_add(1, Ordering::Relaxed);

    let core_task = core.clone();
    let peer_id_task = peer_device_id.clone();
    let out_tx_loop = out_tx.clone();

    let mut session_join = tokio::spawn(async move {
        loop {
            tokio::select! {
                biased;
                _ = shutdown_rx.changed() => {
                    break;
                }
                maybe_reason = &mut unpair_rx => {
                    if let Ok(reason) = maybe_reason {
                        let msg = LanMessage::Unpair { reason };
                        if let Ok(json) = serde_json::to_vec(&msg) {
                            if let Ok(frame) = cipher.seal(&json) {
                                let _ = tokio::time::timeout(
                                    Duration::from_millis(500),
                                    async {
                                        let _ = ws_tx.send(Message::Binary(frame.into())).await;
                                        let _ = ws_tx.flush().await;
                                    },
                                )
                                .await;
                            }
                        }
                    }
                    break;
                }
                maybe_out = out_rx.recv() => {
                    let Some(msg) = maybe_out else {
                        break;
                    };
                    let Ok(json) = serde_json::to_vec(&msg) else {
                        continue;
                    };
                    let Ok(frame) = cipher.seal(&json) else {
                        break;
                    };
                    if ws_tx.send(Message::Binary(frame.into())).await.is_err() {
                        break;
                    }
                }
                maybe_in = ws_rx.next() => {
                    match maybe_in {
                        Some(Ok(Message::Binary(frame))) => {
                            let Ok((_seq, plaintext)) = cipher.open(&frame) else {
                                break;
                            };
                            let Ok(msg) = serde_json::from_slice::<LanMessage>(&plaintext) else {
                                break;
                            };
                            if !dispatch_inbound_message(
                                &core_task,
                                &peer_id_task,
                                conn_id,
                                &out_tx_loop,
                                msg,
                            ) {
                                break;
                            }
                        }
                        Some(Ok(Message::Ping(p))) => {
                            let _ = ws_tx.send(Message::Pong(p)).await;
                        }
                        Some(Ok(Message::Pong(_))) => {}
                        Some(Ok(Message::Text(_))) | Some(Ok(Message::Close(_))) | Some(Err(_)) | None => {
                            // Post-handshake plaintext Message::Text is a protocol violation -> close immediately
                            break;
                        }
                        Some(Ok(Message::Frame(_))) => {}
                    }
                }
            }
        }
        let _ = tokio::time::timeout(Duration::from_millis(250), ws_tx.close()).await;
    });

    let replaced_conn_id = {
        let mut peers = core.active_peers.lock().unwrap();
        peers
            .insert(
                peer_device_id.clone(),
                ActivePeerEntry {
                    conn_id,
                    tx: out_tx,
                    unpair_tx: Some(unpair_tx),
                    force_abort_tx: Some(force_abort_tx),
                    abort: session_join.abort_handle(),
                },
            )
            .map(|old| {
                old.abort.abort();
                old.conn_id
            })
    };
    if let Some(old_conn_id) = replaced_conn_id {
        core.fail_outbound_acks_for_conn(old_conn_id);
    }
    core.callbacks.on_status_changed();

    let force_abort_future = async {
        if force_abort_rx.await.is_ok() {
            tokio::time::sleep(Duration::from_millis(800)).await;
            true
        } else {
            std::future::pending::<()>().await;
            false
        }
    };
    tokio::select! {
        _ = &mut session_join => {}
        should_abort = force_abort_future => {
            if should_abort {
                session_join.abort();
            }
        }
    }

    let mut removed = false;
    {
        let mut peers = core.active_peers.lock().unwrap();
        if peers.get(&peer_device_id).is_some_and(|e| e.conn_id == conn_id) {
            peers.remove(&peer_device_id);
            removed = true;
        }
    }
    core.fail_outbound_acks_for_conn(conn_id);
    if removed {
        core.callbacks.on_status_changed();
    }
}

fn dispatch_inbound_message(
    core: &Arc<LanServerCore>,
    peer_device_id: &str,
    conn_id: u64,
    out_tx: &mpsc::Sender<LanMessage>,
    msg: LanMessage,
) -> bool {
    if !core.enabled.load(Ordering::Relaxed) {
        return false;
    }
    match msg {
        LanMessage::Ping { ts } => {
            let _ = out_tx.try_send(LanMessage::Pong { ts });
        }
        LanMessage::Pong { .. } => {}
        LanMessage::ClipboardPull { request_id } => {
            if let Some(item) = core.callbacks.pull_clipboard() {
                let _ = out_tx.try_send(LanMessage::ClipboardData {
                    request_id: Some(request_id),
                    kind: item.kind,
                    text: item.text,
                    image_base64: item.image_base64,
                    updated_at: item.updated_at,
                });
            } else {
                let _ = out_tx.try_send(LanMessage::ClipboardData {
                    request_id: Some(request_id),
                    kind: ClipboardKind::Text,
                    text: None,
                    image_base64: None,
                    updated_at: 0,
                });
            }
        }
        LanMessage::ClipboardData { .. } => {}
        LanMessage::ClipboardPush {
            kind,
            text,
            image_base64,
        } => {
            if let Ok(meta) = core.callbacks.apply_clipboard_push(kind, text, image_base64) {
                core.callbacks.on_clipboard_received(ClipboardReceivedEvent {
                    kind: meta.kind.to_string(),
                    updated_at: meta.updated_at,
                    byte_len: meta.byte_len,
                });
            }
        }
        LanMessage::TextInput {
            action,
            text,
            count,
        } => {
            if let Ok(injected_count) = core.callbacks.inject_text(action, text.as_deref(), count) {
                if injected_count > 0 {
                    let action_str = match action {
                        TextInputAction::Commit => "commit",
                        TextInputAction::Backspace => "backspace",
                        TextInputAction::Enter => "enter",
                    };
                    core.callbacks.on_remote_typing(RemoteTypingEvent {
                        action: action_str.to_string(),
                        count: injected_count,
                    });
                }
            }
        }
        LanMessage::FileOffer {
            transfer_id,
            file_name,
            mime_type,
            size_bytes,
            sha256,
            total_chunks,
        } => {
            let outcome = {
                let mut rx = core.shared_receiver.lock().unwrap();
                rx.set_base_dir(core.get_received_dir());
                rx.handle_offer_for_conn(
                    conn_id,
                    &transfer_id,
                    &file_name,
                    &mime_type,
                    size_bytes,
                    &sha256,
                    total_chunks,
                )
            };
            match outcome {
                Ok(OfferOutcome::Completed(res)) => {
                    notify_received_file(core, out_tx, res);
                }
                Ok(OfferOutcome::Started) => {
                    core.callbacks.on_transfer_progress(FileTransferProgressEvent {
                        transfer_id,
                        direction: "inbound".to_string(),
                        file_name: transfer::sanitize_file_name(&file_name),
                        sent_bytes: 0,
                        total_bytes: size_bytes,
                        status: "receiving".to_string(),
                        reason: None,
                    });
                }
                Ok(OfferOutcome::Resumed {
                    next_index,
                    written_bytes,
                }) => {
                    core.callbacks.on_transfer_progress(FileTransferProgressEvent {
                        transfer_id: transfer_id.clone(),
                        direction: "inbound".to_string(),
                        file_name: transfer::sanitize_file_name(&file_name),
                        sent_bytes: written_bytes,
                        total_bytes: size_bytes,
                        status: "receiving".to_string(),
                        reason: None,
                    });
                    let _ = out_tx.try_send(LanMessage::FileAck {
                        transfer_id,
                        status: FileAckStatus::Received,
                        reason: Some(format!("resume:{}", next_index)),
                    });
                }
                Err(reason) => {
                    let _ = out_tx.try_send(LanMessage::FileAck {
                        transfer_id,
                        status: FileAckStatus::Error,
                        reason: Some(reason),
                    });
                }
            }
        }
        LanMessage::FileChunk {
            transfer_id,
            index,
            data_base64,
        } => {
            let (chunk_res, progress_snap) = {
                let mut rx = core.shared_receiver.lock().unwrap();
                let res = rx.handle_chunk(&transfer_id, index, &data_base64);
                let snap = if matches!(res, Ok(None)) && index % 16 == 0 {
                    rx.active_progress(&transfer_id)
                } else {
                    None
                };
                (res, snap)
            };
            match chunk_res {
                Ok(Some(res)) => {
                    notify_received_file(core, out_tx, res);
                }
                Ok(None) => {
                    if let Some((name, written, total)) = progress_snap {
                        core.callbacks.on_transfer_progress(FileTransferProgressEvent {
                            transfer_id,
                            direction: "inbound".to_string(),
                            file_name: name,
                            sent_bytes: written,
                            total_bytes: total,
                            status: "receiving".to_string(),
                            reason: None,
                        });
                    }
                }
                Err(reason) => {
                    let _ = out_tx.try_send(LanMessage::FileAck {
                        transfer_id,
                        status: FileAckStatus::Error,
                        reason: Some(reason),
                    });
                }
            }
        }
        LanMessage::FileAck {
            transfer_id,
            status,
            reason,
        } => {
            let mut acks = core.outbound_acks.lock().unwrap();
            if acks.get(&transfer_id).is_some_and(|e| e.conn_id == conn_id) {
                if let Some(entry) = acks.remove(&transfer_id) {
                    let _ = entry.tx.send((status, reason));
                }
            }
        }
        LanMessage::CatStateSync {
            event_id,
            keystrokes_delta,
            coins_delta,
            intimacy_xp_delta,
            ..
        } => {
            // Use authenticated peer_device_id (never trust unverified inner deviceId for dedup key)
            // Do NOT echo CatStateSync back to prevent sync loops.
            if let Some(snap) = core.callbacks.apply_remote_cat_delta(
                peer_device_id,
                &event_id,
                keystrokes_delta,
                coins_delta,
                intimacy_xp_delta,
            ) {
                core.callbacks.on_wallet_updated(snap);
            }
        }
        LanMessage::Unpair { .. } => {
            {
                let mut list = core.paired_devices.lock().unwrap();
                list.retain(|d| d.device_id != peer_device_id);
                let _ = save_paired_devices(&core.storage.paired_path, &list);
            }
            return false;
        }
    }
    true
}

fn notify_received_file(
    core: &Arc<LanServerCore>,
    out_tx: &mpsc::Sender<LanMessage>,
    res: ReceivedFileResult,
) {
    transfer::record_saved_file(&res.saved_path);
    let saved_path = res.saved_path.to_string_lossy().to_string();
    let _ = out_tx.try_send(LanMessage::FileAck {
        transfer_id: res.transfer_id.clone(),
        status: FileAckStatus::Saved,
        reason: None,
    });
    core.callbacks.on_transfer_progress(FileTransferProgressEvent {
        transfer_id: res.transfer_id.clone(),
        direction: "inbound".to_string(),
        file_name: res.file_name.clone(),
        sent_bytes: res.size_bytes,
        total_bytes: res.size_bytes,
        status: "saved".to_string(),
        reason: None,
    });
    core.callbacks.on_file_received(FileReceivedEvent {
        transfer_id: res.transfer_id,
        file_name: res.file_name,
        saved_path,
        size_bytes: res.size_bytes,
        mime_type: res.mime_type,
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lan_sync::crypto::{
        derive_session_keys, make_auth_proof, make_pair_proof, verify_ack_proof,
    };
    use std::net::{IpAddr, Ipv4Addr};
    use tokio_tungstenite::connect_async;

    struct MockCallbacks {
        clipboard_item: Mutex<Option<clipboard::CachedClipboardItem>>,
        pushed_clipboard: Mutex<Vec<String>>,
        injected_texts: Mutex<Vec<(TextInputAction, Option<String>, Option<u32>)>>,
        cat_deltas: Mutex<Vec<(String, String, u32, u32, u32)>>,
        remote_typing_events: Mutex<Vec<RemoteTypingEvent>>,
        file_received_events: Mutex<Vec<FileReceivedEvent>>,
        clipboard_received_events: Mutex<Vec<ClipboardReceivedEvent>>,
        status_changes: AtomicU64,
    }

    impl MockCallbacks {
        fn new() -> Arc<Self> {
            Arc::new(Self {
                clipboard_item: Mutex::new(Some(clipboard::CachedClipboardItem {
                    kind: ClipboardKind::Text,
                    text: Some("pc-clipboard-hello".to_string()),
                    image_base64: None,
                    updated_at: 1700000000123,
                })),
                pushed_clipboard: Mutex::new(Vec::new()),
                injected_texts: Mutex::new(Vec::new()),
                cat_deltas: Mutex::new(Vec::new()),
                remote_typing_events: Mutex::new(Vec::new()),
                file_received_events: Mutex::new(Vec::new()),
                clipboard_received_events: Mutex::new(Vec::new()),
                status_changes: AtomicU64::new(0),
            })
        }
    }

    impl LanHostCallbacks for MockCallbacks {
        fn pull_clipboard(&self) -> Option<clipboard::CachedClipboardItem> {
            self.clipboard_item.lock().unwrap().clone()
        }

        fn apply_clipboard_push(
            &self,
            _kind: ClipboardKind,
            text: Option<String>,
            _image_base64: Option<String>,
        ) -> Result<ClipboardAppliedMeta, String> {
            let txt = text.unwrap_or_default();
            let len = txt.len();
            self.pushed_clipboard.lock().unwrap().push(txt);
            Ok(ClipboardAppliedMeta {
                kind: "text",
                updated_at: 1700000000999,
                byte_len: len,
            })
        }

        fn inject_text(
            &self,
            action: TextInputAction,
            text: Option<&str>,
            count: Option<u32>,
        ) -> Result<u32, String> {
            self.injected_texts
                .lock()
                .unwrap()
                .push((action, text.map(|s| s.to_string()), count));
            Ok(match action {
                TextInputAction::Commit => text.unwrap_or("").chars().count() as u32,
                TextInputAction::Backspace | TextInputAction::Enter => count.unwrap_or(1),
            })
        }

        fn apply_remote_cat_delta(
            &self,
            source_device: &str,
            event_id: &str,
            keystrokes_delta: u32,
            coins_delta: u32,
            intimacy_xp_delta: u32,
        ) -> Option<WalletSnapshot> {
            self.cat_deltas.lock().unwrap().push((
                source_device.to_string(),
                event_id.to_string(),
                keystrokes_delta,
                coins_delta,
                intimacy_xp_delta,
            ));
            None
        }

        fn wallet_summary(&self) -> Option<(u64, u32, u64)> {
            Some((350, 2, 120))
        }

        fn on_status_changed(&self) {
            self.status_changes.fetch_add(1, Ordering::Relaxed);
        }

        fn on_remote_typing(&self, ev: RemoteTypingEvent) {
            self.remote_typing_events.lock().unwrap().push(ev);
        }

        fn on_file_received(&self, ev: FileReceivedEvent) {
            self.file_received_events.lock().unwrap().push(ev);
        }

        fn on_transfer_progress(&self, _ev: FileTransferProgressEvent) {}

        fn on_clipboard_received(&self, ev: ClipboardReceivedEvent) {
            self.clipboard_received_events.lock().unwrap().push(ev);
        }

        fn on_wallet_updated(&self, _snap: WalletSnapshot) {}
    }

    fn test_storage(tag: &str) -> (PathBuf, LanStoragePaths) {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("lan_sync_test_tmp")
            .join(format!("{}_{}", tag, generate_uuid_v4()));
        fs::create_dir_all(&root).unwrap();
        let storage = LanStoragePaths::from_app_data_dir(&root, root.join("Received"));
        (root, storage)
    }

    #[tokio::test]
    async fn ws_pairing_e2ee_roundtrip_security_rejections_and_kill_switch() {
        let (root, storage) = test_storage("ws_e2ee");
        let cb = MockCallbacks::new();
        let core = LanServerCore::new(storage, "Test-PC".to_string(), cb.clone());
        core.enabled.store(true, Ordering::SeqCst);

        let bind_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);
        let (port, runner) = start_ws_listener(core.clone(), bind_addr)
            .await
            .expect("WS server should bind loopback");

        // 1. Wrong HTTP path rejected
        let bad_path_res = connect_async(format!("ws://127.0.0.1:{}/wrong", port)).await;
        assert!(bad_path_res.is_err());

        // 2. Issue pairing QR
        let qr = core.issue_pairing_qr(true).expect("QR should generate");
        let pc_static_pub: [u8; 32] = decode_base64(&qr.payload.pub_key)
            .unwrap()
            .try_into()
            .unwrap();
        let pair_token: [u8; 32] = decode_base64(&qr.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();

        let ios_device_id = "ios-test-device-1";
        let ios_static_priv = StaticSecret::random_from_rng(OsRng);
        let ios_static_pub = PublicKey::from(&ios_static_priv).to_bytes();

        // 3. Invalid pair token rejected
        {
            let (mut ws, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
                .await
                .unwrap();
            let eph_priv = StaticSecret::random_from_rng(OsRng);
            let eph_pub = PublicKey::from(&eph_priv).to_bytes();
            let mut client_nonce = [0u8; 16];
            OsRng.fill_bytes(&mut client_nonce);
            let bad_token = [0x99u8; 32];
            let proof = make_pair_proof(
                &bad_token,
                &qr.payload.device_id,
                ios_device_id,
                &ios_static_pub,
                &eph_pub,
                &client_nonce,
            );
            let hello = HandshakeMessage::PairHello {
                v: PROTOCOL_VERSION,
                device_id: ios_device_id.to_string(),
                device_name: "iPhone".to_string(),
                static_pub: encode_base64(&ios_static_pub),
                eph_pub: encode_base64(&eph_pub),
                client_nonce: encode_base64(&client_nonce),
                proof: encode_base64(&proof),
            };
            ws.send(Message::Text(serde_json::to_string(&hello).unwrap().into()))
                .await
                .unwrap();
            let next = ws.next().await;
            assert!(matches!(next, Some(Ok(Message::Close(_))) | None | Some(Err(_))));
        }

        // 4. Full valid PairHello + E2EE roundtrips (Ping, ClipboardPull, ClipboardPush, TextInput, CatStateSync, FileOffer/Chunk/Ack)
        let (mut ws, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
            .await
            .unwrap();
        let ios_eph_priv = StaticSecret::random_from_rng(OsRng);
        let ios_eph_pub = PublicKey::from(&ios_eph_priv).to_bytes();
        let mut client_nonce = [0u8; 16];
        OsRng.fill_bytes(&mut client_nonce);
        let proof = make_pair_proof(
            &pair_token,
            &qr.payload.device_id,
            ios_device_id,
            &ios_static_pub,
            &ios_eph_pub,
            &client_nonce,
        );
        let pair_hello = HandshakeMessage::PairHello {
            v: PROTOCOL_VERSION,
            device_id: ios_device_id.to_string(),
            device_name: "Test iPhone".to_string(),
            static_pub: encode_base64(&ios_static_pub),
            eph_pub: encode_base64(&ios_eph_pub),
            client_nonce: encode_base64(&client_nonce),
            proof: encode_base64(&proof),
        };
        ws.send(Message::Text(
            serde_json::to_string(&pair_hello).unwrap().into(),
        ))
        .await
        .unwrap();

        let ack_frame = ws.next().await.unwrap().unwrap();
        let Message::Text(ack_txt) = ack_frame else {
            panic!("expected HelloAck text frame");
        };
        let HandshakeMessage::HelloAck {
            eph_pub: pc_eph_pub_b64,
            server_nonce: server_nonce_b64,
            proof: ack_proof_b64,
            ..
        } = serde_json::from_str::<HandshakeMessage>(&ack_txt).unwrap()
        else {
            panic!("expected HelloAck");
        };
        let pc_eph_pub: [u8; 32] = decode_base64(&pc_eph_pub_b64).unwrap().try_into().unwrap();
        let server_nonce: [u8; 16] = decode_base64(&server_nonce_b64).unwrap().try_into().unwrap();
        let ack_proof = decode_base64(&ack_proof_b64).unwrap();

        let static_secret = x25519_shared_secret(&ios_static_priv, &pc_static_pub).unwrap();
        let eph_secret = x25519_shared_secret(&ios_eph_priv, &pc_eph_pub).unwrap();
        let keys =
            derive_session_keys(&eph_secret, &static_secret, &client_nonce, &server_nonce).unwrap();
        assert!(verify_ack_proof(
            &ack_proof,
            &keys.pc_to_ios_key,
            &client_nonce,
            &server_nonce,
            &ios_eph_pub,
            &pc_eph_pub
        ));

        let mut ios_cipher = LanFrameCipher::new(Role::Ios, keys);

        // Ping -> Pong
        let ping = LanMessage::Ping { ts: 12345 };
        let ping_frame = ios_cipher.seal(&serde_json::to_vec(&ping).unwrap()).unwrap();
        ws.send(Message::Binary(ping_frame.clone().into()))
            .await
            .unwrap();
        let Message::Binary(pong_bin) = ws.next().await.unwrap().unwrap() else {
            panic!("expected binary pong");
        };
        let (_, pong_plain) = ios_cipher.open(&pong_bin).unwrap();
        assert_eq!(
            serde_json::from_slice::<LanMessage>(&pong_plain).unwrap(),
            LanMessage::Pong { ts: 12345 }
        );

        // ClipboardPull -> ClipboardData
        let pull = LanMessage::ClipboardPull {
            request_id: "r-1".to_string(),
        };
        ws.send(Message::Binary(
            ios_cipher
                .seal(&serde_json::to_vec(&pull).unwrap())
                .unwrap()
                .into(),
        ))
        .await
        .unwrap();
        let Message::Binary(cb_bin) = ws.next().await.unwrap().unwrap() else {
            panic!("expected binary clipboard_data");
        };
        let (_, cb_plain) = ios_cipher.open(&cb_bin).unwrap();
        match serde_json::from_slice::<LanMessage>(&cb_plain).unwrap() {
            LanMessage::ClipboardData {
                request_id, text, ..
            } => {
                assert_eq!(request_id.as_deref(), Some("r-1"));
                assert_eq!(text.as_deref(), Some("pc-clipboard-hello"));
            }
            other => panic!("unexpected: {:?}", other),
        }

        // ClipboardPush + TextInput + CatStateSync
        for m in [
            LanMessage::ClipboardPush {
                kind: ClipboardKind::Text,
                text: Some("from-iphone".to_string()),
                image_base64: None,
            },
            LanMessage::TextInput {
                action: TextInputAction::Commit,
                text: Some("你好喵🐱".to_string()),
                count: None,
            },
            LanMessage::CatStateSync {
                device_id: ios_device_id.to_string(),
                event_id: "ev-sync-1".to_string(),
                mood: Some("happy".to_string()),
                keystrokes_delta: 10,
                coins_delta: 2,
                intimacy_xp_delta: 4,
                total_coins: None,
                intimacy_level: None,
                intimacy_xp: None,
            },
        ] {
            ws.send(Message::Binary(
                ios_cipher
                    .seal(&serde_json::to_vec(&m).unwrap())
                    .unwrap()
                    .into(),
            ))
            .await
            .unwrap();
        }

        // FileOffer + FileChunk -> FileAck(Saved)
        let file_bytes = b"hello minicat file payload".to_vec();
        let offer = LanMessage::FileOffer {
            transfer_id: "tx-e2e-1".to_string(),
            file_name: "note.txt".to_string(),
            mime_type: "text/plain".to_string(),
            size_bytes: file_bytes.len() as u64,
            sha256: sha256_hex(&file_bytes),
            total_chunks: 1,
        };
        let chunk = LanMessage::FileChunk {
            transfer_id: "tx-e2e-1".to_string(),
            index: 0,
            data_base64: encode_base64(&file_bytes),
        };
        for m in [offer, chunk] {
            ws.send(Message::Binary(
                ios_cipher
                    .seal(&serde_json::to_vec(&m).unwrap())
                    .unwrap()
                    .into(),
            ))
            .await
            .unwrap();
        }
        let Message::Binary(ack_bin) = ws.next().await.unwrap().unwrap() else {
            panic!("expected FileAck");
        };
        let (_, ack_plain) = ios_cipher.open(&ack_bin).unwrap();
        assert_eq!(
            serde_json::from_slice::<LanMessage>(&ack_plain).unwrap(),
            LanMessage::FileAck {
                transfer_id: "tx-e2e-1".to_string(),
                status: FileAckStatus::Saved,
                reason: None,
            }
        );

        assert_eq!(cb.pushed_clipboard.lock().unwrap().as_slice(), &["from-iphone"]);
        assert_eq!(cb.injected_texts.lock().unwrap().len(), 1);
        assert_eq!(cb.cat_deltas.lock().unwrap().len(), 1);
        assert_eq!(cb.file_received_events.lock().unwrap().len(), 1);

        // Replay seq=1 frame must close connection
        ws.send(Message::Binary(ping_frame.into())).await.unwrap();
        let after_replay = ws.next().await;
        assert!(matches!(
            after_replay,
            Some(Ok(Message::Close(_))) | None | Some(Err(_))
        ));

        // 5. Reusing already-consumed pair_token by another device must fail
        {
            let (mut ws2, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
                .await
                .unwrap();
            let other_priv = StaticSecret::random_from_rng(OsRng);
            let other_pub = PublicKey::from(&other_priv).to_bytes();
            let other_eph = PublicKey::from(&StaticSecret::random_from_rng(OsRng)).to_bytes();
            let mut n = [0u8; 16];
            OsRng.fill_bytes(&mut n);
            let p = make_pair_proof(
                &pair_token,
                &qr.payload.device_id,
                "ios-attacker",
                &other_pub,
                &other_eph,
                &n,
            );
            let h = HandshakeMessage::PairHello {
                v: PROTOCOL_VERSION,
                device_id: "ios-attacker".to_string(),
                device_name: "Attacker".to_string(),
                static_pub: encode_base64(&other_pub),
                eph_pub: encode_base64(&other_eph),
                client_nonce: encode_base64(&n),
                proof: encode_base64(&p),
            };
            ws2.send(Message::Text(serde_json::to_string(&h).unwrap().into()))
                .await
                .unwrap();
            let next = ws2.next().await;
            assert!(matches!(next, Some(Ok(Message::Close(_))) | None | Some(Err(_))));
        }

        // 6. Reconnect via AuthHello succeeds without pair_token, and post-handshake Text closes socket
        {
            let (mut ws_auth, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
                .await
                .unwrap();
            let eph2 = PublicKey::from(&StaticSecret::random_from_rng(OsRng)).to_bytes();
            let mut n2 = [0u8; 16];
            OsRng.fill_bytes(&mut n2);
            let auth_proof = make_auth_proof(
                &static_secret,
                &qr.payload.device_id,
                ios_device_id,
                &eph2,
                &n2,
            );
            let auth_hello = HandshakeMessage::AuthHello {
                v: PROTOCOL_VERSION,
                device_id: ios_device_id.to_string(),
                eph_pub: encode_base64(&eph2),
                client_nonce: encode_base64(&n2),
                proof: encode_base64(&auth_proof),
            };
            ws_auth
                .send(Message::Text(
                    serde_json::to_string(&auth_hello).unwrap().into(),
                ))
                .await
                .unwrap();
            let ack2 = ws_auth.next().await.unwrap().unwrap();
            assert!(matches!(ack2, Message::Text(_)));

            // Post-handshake plaintext Message::Text rejected
            ws_auth
                .send(Message::Text(r#"{"type":"ping","ts":1}"#.into()))
                .await
                .unwrap();
            let after_text = ws_auth.next().await;
            assert!(matches!(
                after_text,
                Some(Ok(Message::Close(_))) | None | Some(Err(_))
            ));
        }

        // 7. Kill switch immediately tears down listener & active client sockets
        let (mut ws_live, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
            .await
            .unwrap();
        let eph3 = PublicKey::from(&StaticSecret::random_from_rng(OsRng)).to_bytes();
        let mut n3 = [0u8; 16];
        OsRng.fill_bytes(&mut n3);
        let auth_proof3 = make_auth_proof(
            &static_secret,
            &qr.payload.device_id,
            ios_device_id,
            &eph3,
            &n3,
        );
        ws_live
            .send(Message::Text(
                serde_json::to_string(&HandshakeMessage::AuthHello {
                    v: PROTOCOL_VERSION,
                    device_id: ios_device_id.to_string(),
                    eph_pub: encode_base64(&eph3),
                    client_nonce: encode_base64(&n3),
                    proof: encode_base64(&auth_proof3),
                })
                .unwrap()
                .into(),
            ))
            .await
            .unwrap();
        let _ = ws_live.next().await.unwrap().unwrap();

        core.enabled.store(false, Ordering::SeqCst);
        runner.stop(&core);
        tokio::time::sleep(Duration::from_millis(50)).await;

        let reconnect_after_kill =
            tokio::net::TcpStream::connect(format!("127.0.0.1:{}", port)).await;
        assert!(reconnect_after_kill.is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn outbound_file_transfer_fails_immediately_on_peer_disconnect_and_duplicate_replace() {
        let (root, storage) = test_storage("outbound_disconnect");
        let cb = MockCallbacks::new();
        let core = LanServerCore::new(storage, "Test-PC".to_string(), cb.clone());
        core.enabled.store(true, Ordering::SeqCst);

        let bind_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);
        let (port, runner) = start_ws_listener(core.clone(), bind_addr)
            .await
            .expect("WS server should bind loopback");

        let qr = core.issue_pairing_qr(true).expect("QR should generate");
        let pc_static_pub: [u8; 32] = decode_base64(&qr.payload.pub_key)
            .unwrap()
            .try_into()
            .unwrap();
        let pair_token: [u8; 32] = decode_base64(&qr.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();

        let ios_device_id = "ios-disconnect-test";
        let ios_static_priv = StaticSecret::random_from_rng(OsRng);
        let ios_static_pub = PublicKey::from(&ios_static_priv).to_bytes();

        // Pair & authenticate first connection
        let (mut ws1, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
            .await
            .unwrap();
        let eph1_priv = StaticSecret::random_from_rng(OsRng);
        let eph1_pub = PublicKey::from(&eph1_priv).to_bytes();
        let mut n1 = [0u8; 16];
        OsRng.fill_bytes(&mut n1);
        let proof1 = make_pair_proof(
            &pair_token,
            &qr.payload.device_id,
            ios_device_id,
            &ios_static_pub,
            &eph1_pub,
            &n1,
        );
        ws1.send(Message::Text(
            serde_json::to_string(&HandshakeMessage::PairHello {
                v: PROTOCOL_VERSION,
                device_id: ios_device_id.to_string(),
                device_name: "Test iPhone".to_string(),
                static_pub: encode_base64(&ios_static_pub),
                eph_pub: encode_base64(&eph1_pub),
                client_nonce: encode_base64(&n1),
                proof: encode_base64(&proof1),
            })
            .unwrap()
            .into(),
        ))
        .await
        .unwrap();
        let Message::Text(ack1_txt) = ws1.next().await.unwrap().unwrap() else {
            panic!("expected HelloAck");
        };
        let HandshakeMessage::HelloAck {
            eph_pub: pc_eph1_b64,
            server_nonce: sn1_b64,
            ..
        } = serde_json::from_str::<HandshakeMessage>(&ack1_txt).unwrap()
        else {
            panic!("expected HelloAck");
        };
        let pc_eph1: [u8; 32] = decode_base64(&pc_eph1_b64).unwrap().try_into().unwrap();
        let sn1: [u8; 16] = decode_base64(&sn1_b64).unwrap().try_into().unwrap();
        let static_secret = x25519_shared_secret(&ios_static_priv, &pc_static_pub).unwrap();
        let eph_secret1 = x25519_shared_secret(&eph1_priv, &pc_eph1).unwrap();
        let keys1 = derive_session_keys(&eph_secret1, &static_secret, &n1, &sn1).unwrap();
        let mut cipher1 = LanFrameCipher::new(Role::Ios, keys1);

        for _ in 0..40 {
            if core.connected_peer_count() == 1 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        assert_eq!(core.connected_peer_count(), 1);

        // 1. Normal disconnect mid-outbound-transfer without FileAck must fail immediately (< 2s)
        let core_send = core.clone();
        let send_task = tokio::spawn(async move {
            core_send
                .send_file_bytes_to_phone(
                    "mid-drop.bin".to_string(),
                    "application/octet-stream".to_string(),
                    vec![0xAB; 1024],
                )
                .await
        });

        let Message::Binary(offer_bin) = ws1.next().await.unwrap().unwrap() else {
            panic!("expected FileOffer binary frame");
        };
        let (_, offer_plain) = cipher1.open(&offer_bin).unwrap();
        assert!(matches!(
            serde_json::from_slice::<LanMessage>(&offer_plain).unwrap(),
            LanMessage::FileOffer { .. }
        ));
        let _ = ws1.close(None).await;
        drop(ws1);

        let res = tokio::time::timeout(Duration::from_secs(2), send_task)
            .await
            .expect("send_file_bytes_to_phone must not hang for 30s on disconnect")
            .expect("send task should not panic");
        assert_eq!(res.unwrap_err(), "connection_closed");

        // 2. Duplicate device_id reconnect mid-outbound-transfer must fail the replaced connection's transfer immediately
        let (mut ws2, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
            .await
            .unwrap();
        let eph2_priv = StaticSecret::random_from_rng(OsRng);
        let eph2_pub = PublicKey::from(&eph2_priv).to_bytes();
        let mut n2 = [0u8; 16];
        OsRng.fill_bytes(&mut n2);
        let proof2 = make_auth_proof(
            &static_secret,
            &qr.payload.device_id,
            ios_device_id,
            &eph2_pub,
            &n2,
        );
        ws2.send(Message::Text(
            serde_json::to_string(&HandshakeMessage::AuthHello {
                v: PROTOCOL_VERSION,
                device_id: ios_device_id.to_string(),
                eph_pub: encode_base64(&eph2_pub),
                client_nonce: encode_base64(&n2),
                proof: encode_base64(&proof2),
            })
            .unwrap()
            .into(),
        ))
        .await
        .unwrap();
        let Message::Text(_) = ws2.next().await.unwrap().unwrap() else {
            panic!("expected HelloAck for ws2");
        };
        for _ in 0..40 {
            if core.connected_peer_count() == 1 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }

        let core_send2 = core.clone();
        let send_task2 = tokio::spawn(async move {
            core_send2
                .send_file_bytes_to_phone(
                    "dup-replace.bin".to_string(),
                    "application/octet-stream".to_string(),
                    vec![0xCD; 512],
                )
                .await
        });
        let _ = ws2.next().await.unwrap().unwrap();

        let (mut ws3, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
            .await
            .unwrap();
        let eph3_priv = StaticSecret::random_from_rng(OsRng);
        let eph3_pub = PublicKey::from(&eph3_priv).to_bytes();
        let mut n3 = [0u8; 16];
        OsRng.fill_bytes(&mut n3);
        let proof3 = make_auth_proof(
            &static_secret,
            &qr.payload.device_id,
            ios_device_id,
            &eph3_pub,
            &n3,
        );
        ws3.send(Message::Text(
            serde_json::to_string(&HandshakeMessage::AuthHello {
                v: PROTOCOL_VERSION,
                device_id: ios_device_id.to_string(),
                eph_pub: encode_base64(&eph3_pub),
                client_nonce: encode_base64(&n3),
                proof: encode_base64(&proof3),
            })
            .unwrap()
            .into(),
        ))
        .await
        .unwrap();
        let _ = ws3.next().await.unwrap().unwrap();

        let res2 = tokio::time::timeout(Duration::from_secs(2), send_task2)
            .await
            .expect("send_file_bytes_to_phone must fail immediately when connection is replaced")
            .expect("send task 2 should not panic");
        assert_eq!(res2.unwrap_err(), "connection_closed");

        core.enabled.store(false, Ordering::SeqCst);
        runner.stop(&core);
        let _ = fs::remove_dir_all(&root);
    }

    async fn send_pair_hello_and_expect_ack(
        port: u16,
        qr: &LanPairingQrResult,
        pair_token: &[u8; 32],
        ios_device_id: &str,
        ios_static_priv: &StaticSecret,
    ) -> Result<
        (
            tokio_tungstenite::WebSocketStream<
                tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
            >,
            LanFrameCipher,
            [u8; 32],
        ),
        (),
    > {
        let pc_static_pub: [u8; 32] = decode_base64(&qr.payload.pub_key)
            .unwrap()
            .try_into()
            .unwrap();
        let ios_static_pub = PublicKey::from(ios_static_priv).to_bytes();
        let ios_eph_priv = StaticSecret::random_from_rng(OsRng);
        let ios_eph_pub = PublicKey::from(&ios_eph_priv).to_bytes();
        let mut client_nonce = [0u8; 16];
        OsRng.fill_bytes(&mut client_nonce);
        let proof = make_pair_proof(
            pair_token,
            &qr.payload.device_id,
            ios_device_id,
            &ios_static_pub,
            &ios_eph_pub,
            &client_nonce,
        );
        let (mut ws, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
            .await
            .unwrap();
        let hello = HandshakeMessage::PairHello {
            v: PROTOCOL_VERSION,
            device_id: ios_device_id.to_string(),
            device_name: "Test iPhone".to_string(),
            static_pub: encode_base64(&ios_static_pub),
            eph_pub: encode_base64(&ios_eph_pub),
            client_nonce: encode_base64(&client_nonce),
            proof: encode_base64(&proof),
        };
        ws.send(Message::Text(serde_json::to_string(&hello).unwrap().into()))
            .await
            .unwrap();
        let Some(Ok(Message::Text(ack_txt))) = ws.next().await else {
            return Err(());
        };
        let HandshakeMessage::HelloAck {
            eph_pub: pc_eph_b64,
            server_nonce: sn_b64,
            proof: ack_proof_b64,
            ..
        } = serde_json::from_str::<HandshakeMessage>(&ack_txt).unwrap()
        else {
            return Err(());
        };
        let pc_eph_pub: [u8; 32] = decode_base64(&pc_eph_b64).unwrap().try_into().unwrap();
        let server_nonce: [u8; 16] = decode_base64(&sn_b64).unwrap().try_into().unwrap();
        let ack_proof = decode_base64(&ack_proof_b64).unwrap();
        let static_secret = x25519_shared_secret(ios_static_priv, &pc_static_pub).unwrap();
        let eph_secret = x25519_shared_secret(&ios_eph_priv, &pc_eph_pub).unwrap();
        let keys =
            derive_session_keys(&eph_secret, &static_secret, &client_nonce, &server_nonce).unwrap();
        assert!(verify_ack_proof(
            &ack_proof,
            &keys.pc_to_ios_key,
            &client_nonce,
            &server_nonce,
            &ios_eph_pub,
            &pc_eph_pub
        ));
        Ok((ws, LanFrameCipher::new(Role::Ios, keys), static_secret))
    }

    async fn send_auth_hello_and_expect_ack(
        port: u16,
        pc_device_id: &str,
        ios_device_id: &str,
        static_secret: &[u8; 32],
    ) -> Result<
        (
            tokio_tungstenite::WebSocketStream<
                tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
            >,
            LanFrameCipher,
        ),
        (),
    > {
        let (mut ws, _) = connect_async(format!("ws://127.0.0.1:{}/ws", port))
            .await
            .unwrap();
        let ios_eph_priv = StaticSecret::random_from_rng(OsRng);
        let ios_eph_pub = PublicKey::from(&ios_eph_priv).to_bytes();
        let mut client_nonce = [0u8; 16];
        OsRng.fill_bytes(&mut client_nonce);
        let proof = make_auth_proof(
            static_secret,
            pc_device_id,
            ios_device_id,
            &ios_eph_pub,
            &client_nonce,
        );
        let hello = HandshakeMessage::AuthHello {
            v: PROTOCOL_VERSION,
            device_id: ios_device_id.to_string(),
            eph_pub: encode_base64(&ios_eph_pub),
            client_nonce: encode_base64(&client_nonce),
            proof: encode_base64(&proof),
        };
        ws.send(Message::Text(serde_json::to_string(&hello).unwrap().into()))
            .await
            .unwrap();
        let Some(Ok(Message::Text(ack_txt))) = ws.next().await else {
            return Err(());
        };
        let HandshakeMessage::HelloAck {
            eph_pub: pc_eph_b64,
            server_nonce: sn_b64,
            ..
        } = serde_json::from_str::<HandshakeMessage>(&ack_txt).unwrap()
        else {
            return Err(());
        };
        let pc_eph_pub: [u8; 32] = decode_base64(&pc_eph_b64).unwrap().try_into().unwrap();
        let server_nonce: [u8; 16] = decode_base64(&sn_b64).unwrap().try_into().unwrap();
        let eph_secret = x25519_shared_secret(&ios_eph_priv, &pc_eph_pub).unwrap();
        let keys =
            derive_session_keys(&eph_secret, static_secret, &client_nonce, &server_nonce).unwrap();
        Ok((ws, LanFrameCipher::new(Role::Ios, keys)))
    }

    #[tokio::test]
    async fn rejects_unknown_unpaired_auth_hello_and_post_unpair_reconnect() {
        let (root, storage) = test_storage("unpair_auth_reject");
        let cb = MockCallbacks::new();
        let core = LanServerCore::new(storage, "Test-PC".to_string(), cb);
        core.enabled.store(true, Ordering::SeqCst);

        let bind_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);
        let (port, runner) = start_ws_listener(core.clone(), bind_addr).await.unwrap();

        // 1. Unknown/unpaired device AuthHello is rejected & closed
        let fake_secret = [0x42u8; 32];
        assert!(send_auth_hello_and_expect_ack(
            port,
            &core.identity.device_id,
            "ios-unknown-device",
            &fake_secret,
        )
        .await
        .is_err());

        // 2. Pair a device, verify connected, then unpair from PC side -> active WS dropped & AuthHello rejected
        let qr1 = core.issue_pairing_qr(true).unwrap();
        let token1: [u8; 32] = decode_base64(&qr1.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();
        let ios_id = "ios-unpair-target";
        let ios_priv = StaticSecret::random_from_rng(OsRng);
        let (mut ws1, mut cipher1, static_secret) =
            send_pair_hello_and_expect_ack(port, &qr1, &token1, ios_id, &ios_priv)
                .await
                .expect("initial pairing must succeed");

        for _ in 0..40 {
            if core.connected_peer_count() == 1 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        assert_eq!(core.connected_peer_count(), 1);

        core.unpair_device(ios_id).unwrap();
        assert_eq!(core.connected_peer_count(), 0);
        assert!(load_paired_devices(&core.storage.paired_path).is_empty());
        let Message::Binary(unpair_bin) = ws1
            .next()
            .await
            .expect("expected Unpair frame")
            .expect("expected valid binary frame")
        else {
            panic!("expected encrypted binary Unpair frame before close");
        };
        let (_, unpair_plain) = cipher1.open(&unpair_bin).unwrap();
        assert_eq!(
            serde_json::from_slice::<LanMessage>(&unpair_plain).unwrap(),
            LanMessage::Unpair {
                reason: Some("unpaired_by_pc".to_string())
            }
        );
        let after_pc_unpair = ws1.next().await;
        assert!(matches!(
            after_pc_unpair,
            Some(Ok(Message::Close(_))) | None | Some(Err(_))
        ));

        // Subsequent AuthHello from unpaired device must be rejected
        assert!(send_auth_hello_and_expect_ack(
            port,
            &core.identity.device_id,
            ios_id,
            &static_secret,
        )
        .await
        .is_err());

        // 3. Re-pair, send encrypted LanMessage::Unpair from phone -> closed & removed from paired_devices.json
        let qr2 = core.issue_pairing_qr(true).unwrap();
        let token2: [u8; 32] = decode_base64(&qr2.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();
        let (mut ws2, mut cipher2, static_secret2) =
            send_pair_hello_and_expect_ack(port, &qr2, &token2, ios_id, &ios_priv)
                .await
                .expect("re-pairing must succeed");
        let unpair_frame = cipher2
            .seal(
                &serde_json::to_vec(&LanMessage::Unpair {
                    reason: Some("removed_on_ios".to_string()),
                })
                .unwrap(),
            )
            .unwrap();
        ws2.send(Message::Binary(unpair_frame.into())).await.unwrap();
        let after_ios_unpair = ws2.next().await;
        assert!(matches!(
            after_ios_unpair,
            Some(Ok(Message::Close(_))) | None | Some(Err(_))
        ));
        for _ in 0..40 {
            if core.connected_peer_count() == 0 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        assert_eq!(core.connected_peer_count(), 0);
        assert!(load_paired_devices(&core.storage.paired_path).is_empty());

        // AuthHello after inbound LanMessage::Unpair must also be rejected
        assert!(send_auth_hello_and_expect_ack(
            port,
            &core.identity.device_id,
            ios_id,
            &static_secret2,
        )
        .await
        .is_err());

        core.enabled.store(false, Ordering::SeqCst);
        runner.stop(&core);
        let _ = fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn pair_token_rotation_and_expiry_invalidate_stale_token() {
        let (root, storage) = test_storage("pair_token_rotation_expiry");
        let cb = MockCallbacks::new();
        let core = LanServerCore::new(storage, "Test-PC".to_string(), cb);
        core.enabled.store(true, Ordering::SeqCst);

        let bind_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);
        let (port, runner) = start_ws_listener(core.clone(), bind_addr).await.unwrap();

        // 1. force_refresh=false reuses unexpired token; force_refresh=true rotates it
        let qr1 = core.issue_pairing_qr(false).unwrap();
        let qr1_reused = core.issue_pairing_qr(false).unwrap();
        assert_eq!(qr1.payload.pair_token, qr1_reused.payload.pair_token);

        let qr2 = core.issue_pairing_qr(true).unwrap();
        assert_ne!(qr1.payload.pair_token, qr2.payload.pair_token);

        let stale_token: [u8; 32] = decode_base64(&qr1.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();
        let rotated_token: [u8; 32] = decode_base64(&qr2.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();

        let ios_priv = StaticSecret::random_from_rng(OsRng);
        // Live WS with stale qr1 token must be rejected
        assert!(
            send_pair_hello_and_expect_ack(port, &qr1, &stale_token, "ios-rot-1", &ios_priv)
                .await
                .is_err()
        );
        // Live WS with rotated qr2 token succeeds
        let (mut ws_ok, _, _) =
            send_pair_hello_and_expect_ack(port, &qr2, &rotated_token, "ios-rot-1", &ios_priv)
                .await
                .expect("rotated token must be accepted");
        let _ = ws_ok.close(None).await;

        // 2. Backdating created_at past PAIR_TOKEN_TTL expires token and forces regeneration on next QR
        let qr3 = core.issue_pairing_qr(true).unwrap();
        let expired_token: [u8; 32] = decode_base64(&qr3.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();
        if let Some(past) = Instant::now().checked_sub(PAIR_TOKEN_TTL + Duration::from_secs(1)) {
            {
                let mut guard = core.active_pair_token.lock().unwrap();
                guard.as_mut().unwrap().created_at = past;
            }
            let ios_pub = PublicKey::from(&ios_priv).to_bytes();
            let eph_pub = PublicKey::from(&StaticSecret::random_from_rng(OsRng)).to_bytes();
            let nonce = [0x11u8; 16];
            let proof = make_pair_proof(
                &expired_token,
                &qr3.payload.device_id,
                "ios-exp-1",
                &ios_pub,
                &eph_pub,
                &nonce,
            );
            let res = core.verify_and_consume_pair_hello(
                PROTOCOL_VERSION,
                "ios-exp-1",
                "Expired iPhone",
                &encode_base64(&ios_pub),
                &encode_base64(&eph_pub),
                &encode_base64(&nonce),
                &encode_base64(&proof),
            );
            assert_eq!(res.unwrap_err(), "pair_token_expired");

            let qr4 = core.issue_pairing_qr(false).unwrap();
            assert_ne!(qr4.payload.pair_token, qr3.payload.pair_token);
        }

        core.enabled.store(false, Ordering::SeqCst);
        runner.stop(&core);
        let _ = fs::remove_dir_all(&root);
    }

    struct RealInjectCallbacks {
        inner: Arc<MockCallbacks>,
        inject_attempts: AtomicU64,
        last_inject_err: Mutex<Option<String>>,
    }

    impl RealInjectCallbacks {
        fn new() -> Arc<Self> {
            Arc::new(Self {
                inner: MockCallbacks::new(),
                inject_attempts: AtomicU64::new(0),
                last_inject_err: Mutex::new(None),
            })
        }
    }

    impl LanHostCallbacks for RealInjectCallbacks {
        fn pull_clipboard(&self) -> Option<clipboard::CachedClipboardItem> {
            self.inner.pull_clipboard()
        }
        fn apply_clipboard_push(
            &self,
            kind: ClipboardKind,
            text: Option<String>,
            image_base64: Option<String>,
        ) -> Result<ClipboardAppliedMeta, String> {
            self.inner.apply_clipboard_push(kind, text, image_base64)
        }
        fn inject_text(
            &self,
            action: TextInputAction,
            text: Option<&str>,
            count: Option<u32>,
        ) -> Result<u32, String> {
            self.inject_attempts.fetch_add(1, Ordering::SeqCst);
            let res = crate::lan_sync::input_inject::inject_text_input(action, text, count);
            if let Err(ref e) = res {
                *self.last_inject_err.lock().unwrap() = Some(e.clone());
            }
            res
        }
        fn apply_remote_cat_delta(
            &self,
            source_device: &str,
            event_id: &str,
            keystrokes_delta: u32,
            coins_delta: u32,
            intimacy_xp_delta: u32,
        ) -> Option<WalletSnapshot> {
            self.inner.apply_remote_cat_delta(
                source_device,
                event_id,
                keystrokes_delta,
                coins_delta,
                intimacy_xp_delta,
            )
        }
        fn wallet_summary(&self) -> Option<(u64, u32, u64)> {
            self.inner.wallet_summary()
        }
        fn on_status_changed(&self) {
            self.inner.on_status_changed();
        }
        fn on_remote_typing(&self, ev: RemoteTypingEvent) {
            self.inner.on_remote_typing(ev);
        }
        fn on_file_received(&self, ev: FileReceivedEvent) {
            self.inner.on_file_received(ev);
        }
        fn on_transfer_progress(&self, ev: FileTransferProgressEvent) {
            self.inner.on_transfer_progress(ev);
        }
        fn on_clipboard_received(&self, ev: ClipboardReceivedEvent) {
            self.inner.on_clipboard_received(ev);
        }
        fn on_wallet_updated(&self, snap: WalletSnapshot) {
            self.inner.on_wallet_updated(snap);
        }
    }

    struct ServerHookStateGuard {
        prev_privacy: bool,
        prev_paused: bool,
    }

    impl ServerHookStateGuard {
        fn set(privacy: bool, paused: bool) -> Self {
            let prev_privacy = crate::input_hook::is_password_privacy_active();
            let prev_paused = crate::input_hook::is_hooks_paused();
            crate::input_hook::set_password_privacy_active(privacy);
            crate::input_hook::set_hooks_paused(paused);
            Self {
                prev_privacy,
                prev_paused,
            }
        }
    }

    impl Drop for ServerHookStateGuard {
        fn drop(&mut self) {
            crate::input_hook::set_password_privacy_active(self.prev_privacy);
            crate::input_hook::set_hooks_paused(self.prev_paused);
        }
    }

    #[tokio::test]
    async fn remote_text_input_ignored_when_disabled_or_paused() {
        let _lock = crate::input_hook::TEST_HOOK_STATE_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let _hook_guard = ServerHookStateGuard::set(false, true);

        let (root, storage) = test_storage("text_input_disabled_or_paused");
        let cb = RealInjectCallbacks::new();
        let core = LanServerCore::new(storage, "Test-PC".to_string(), cb.clone());
        core.enabled.store(true, Ordering::SeqCst);

        let bind_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);
        let (port, runner) = start_ws_listener(core.clone(), bind_addr).await.unwrap();

        let qr = core.issue_pairing_qr(true).unwrap();
        let token: [u8; 32] = decode_base64(&qr.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();
        let ios_priv = StaticSecret::random_from_rng(OsRng);
        let (mut ws, mut cipher, _) =
            send_pair_hello_and_expect_ack(port, &qr, &token, "ios-pause-1", &ios_priv)
                .await
                .unwrap();

        // 1. When HOOKS_PAUSED=true, remote TextInput is ignored with 0 remote_typing_events and WS stays alive
        let paused_input = LanMessage::TextInput {
            action: TextInputAction::Commit,
            text: Some("should-be-ignored-paused".to_string()),
            count: None,
        };
        let ping = LanMessage::Ping { ts: 805 };
        for m in [paused_input, ping] {
            ws.send(Message::Binary(
                cipher.seal(&serde_json::to_vec(&m).unwrap()).unwrap().into(),
            ))
            .await
            .unwrap();
        }
        let Message::Binary(pong_bin) = ws.next().await.unwrap().unwrap() else {
            panic!("expected binary pong while paused");
        };
        let (_, pong_plain) = cipher.open(&pong_bin).unwrap();
        assert_eq!(
            serde_json::from_slice::<LanMessage>(&pong_plain).unwrap(),
            LanMessage::Pong { ts: 805 }
        );
        assert_eq!(cb.inject_attempts.load(Ordering::SeqCst), 1);
        assert_eq!(
            cb.last_inject_err.lock().unwrap().as_deref(),
            Some("hooks_paused")
        );
        assert!(cb.inner.remote_typing_events.lock().unwrap().is_empty());

        // 2. When core.enabled=false, dispatch_inbound_message returns false without calling inject_text
        crate::input_hook::set_hooks_paused(false);
        core.enabled.store(false, Ordering::SeqCst);
        let attempts_before = cb.inject_attempts.load(Ordering::SeqCst);
        let (out_tx, _out_rx) = mpsc::channel(4);
        let keep_alive = dispatch_inbound_message(
            &core,
            "ios-pause-1",
            1,
            &out_tx,
            LanMessage::TextInput {
                action: TextInputAction::Commit,
                text: Some("should-not-dispatch-disabled".to_string()),
                count: None,
            },
        );
        assert!(!keep_alive);
        assert_eq!(cb.inject_attempts.load(Ordering::SeqCst), attempts_before);
        assert!(cb.inner.remote_typing_events.lock().unwrap().is_empty());

        // Live WS frame sent while core.enabled=false must also close without calling inject_text
        let disabled_ws_msg = LanMessage::TextInput {
            action: TextInputAction::Commit,
            text: Some("closed-when-disabled".to_string()),
            count: None,
        };
        ws.send(Message::Binary(
            cipher
                .seal(&serde_json::to_vec(&disabled_ws_msg).unwrap())
                .unwrap()
                .into(),
        ))
        .await
        .unwrap();
        let after_disabled = ws.next().await;
        assert!(matches!(
            after_disabled,
            Some(Ok(Message::Close(_))) | None | Some(Err(_))
        ));
        assert_eq!(cb.inject_attempts.load(Ordering::SeqCst), attempts_before);

        runner.stop(&core);
        let _ = fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn unpair_device_sends_encrypted_unpair_before_close() {
        let (root, storage) = test_storage("unpair_sends_wire_frame");
        let cb = MockCallbacks::new();
        let core = LanServerCore::new(storage, "Test-PC".to_string(), cb);
        core.enabled.store(true, Ordering::SeqCst);

        let bind_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);
        let (port, runner) = start_ws_listener(core.clone(), bind_addr).await.unwrap();

        let qr = core.issue_pairing_qr(true).unwrap();
        let token: [u8; 32] = decode_base64(&qr.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();
        let ios_id = "ios-unpair-wire-1";
        let ios_priv = StaticSecret::random_from_rng(OsRng);
        let (mut ws, mut cipher, _static_secret) =
            send_pair_hello_and_expect_ack(port, &qr, &token, ios_id, &ios_priv)
                .await
                .expect("pairing should succeed");

        for _ in 0..40 {
            if core.connected_peer_count() == 1 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        assert_eq!(core.connected_peer_count(), 1);

        core.unpair_device(ios_id).expect("unpair_device should succeed");
        assert_eq!(core.connected_peer_count(), 0);
        assert!(load_paired_devices(&core.storage.paired_path).is_empty());

        let first = tokio::time::timeout(Duration::from_secs(2), ws.next())
            .await
            .expect("client must receive Unpair frame without hanging")
            .expect("stream must yield a frame")
            .expect("frame must be Ok");
        let Message::Binary(bin) = first else {
            panic!("expected encrypted binary frame, got {:?}", first);
        };
        let (_, plain) = cipher.open(&bin).expect("Unpair frame must decrypt");
        let decoded: LanMessage = serde_json::from_slice(&plain).expect("valid LanMessage");
        assert_eq!(
            decoded,
            LanMessage::Unpair {
                reason: Some("unpaired_by_pc".to_string())
            }
        );

        let second = tokio::time::timeout(Duration::from_secs(2), ws.next())
            .await
            .expect("WebSocket close must follow Unpair frame promptly");
        assert!(matches!(
            second,
            Some(Ok(Message::Close(_))) | None | Some(Err(_))
        ));

        core.enabled.store(false, Ordering::SeqCst);
        runner.stop(&core);
        let _ = fs::remove_dir_all(&root);
    }

    struct PrivacyRespectingPullCallbacks {
        inner: Arc<MockCallbacks>,
    }

    impl PrivacyRespectingPullCallbacks {
        fn new() -> Arc<Self> {
            Arc::new(Self {
                inner: MockCallbacks::new(),
            })
        }
    }

    impl LanHostCallbacks for PrivacyRespectingPullCallbacks {
        fn pull_clipboard(&self) -> Option<clipboard::CachedClipboardItem> {
            if crate::input_hook::is_password_privacy_active() {
                return crate::lan_sync::clipboard::pull_current();
            }
            self.inner.pull_clipboard()
        }
        fn apply_clipboard_push(
            &self,
            kind: ClipboardKind,
            text: Option<String>,
            image_base64: Option<String>,
        ) -> Result<ClipboardAppliedMeta, String> {
            self.inner.apply_clipboard_push(kind, text, image_base64)
        }
        fn inject_text(
            &self,
            action: TextInputAction,
            text: Option<&str>,
            count: Option<u32>,
        ) -> Result<u32, String> {
            self.inner.inject_text(action, text, count)
        }
        fn apply_remote_cat_delta(
            &self,
            source_device: &str,
            event_id: &str,
            keystrokes_delta: u32,
            coins_delta: u32,
            intimacy_xp_delta: u32,
        ) -> Option<WalletSnapshot> {
            self.inner.apply_remote_cat_delta(
                source_device,
                event_id,
                keystrokes_delta,
                coins_delta,
                intimacy_xp_delta,
            )
        }
        fn wallet_summary(&self) -> Option<(u64, u32, u64)> {
            self.inner.wallet_summary()
        }
        fn on_status_changed(&self) {
            self.inner.on_status_changed();
        }
        fn on_remote_typing(&self, ev: RemoteTypingEvent) {
            self.inner.on_remote_typing(ev);
        }
        fn on_file_received(&self, ev: FileReceivedEvent) {
            self.inner.on_file_received(ev);
        }
        fn on_transfer_progress(&self, ev: FileTransferProgressEvent) {
            self.inner.on_transfer_progress(ev);
        }
        fn on_clipboard_received(&self, ev: ClipboardReceivedEvent) {
            self.inner.on_clipboard_received(ev);
        }
        fn on_wallet_updated(&self, snap: WalletSnapshot) {
            self.inner.on_wallet_updated(snap);
        }
    }

    #[tokio::test]
    async fn clipboard_pull_sends_empty_response_when_empty_or_privacy_active() {
        let _lock = crate::input_hook::TEST_HOOK_STATE_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let _hook_guard = ServerHookStateGuard::set(true, false);

        let (root, storage) = test_storage("clipboard_pull_empty_and_privacy");
        let cb = PrivacyRespectingPullCallbacks::new();
        *cb.inner.clipboard_item.lock().unwrap() = Some(clipboard::CachedClipboardItem {
            kind: ClipboardKind::Text,
            text: Some("secret-password-clipboard".to_string()),
            image_base64: None,
            updated_at: 1_700_000_000_001,
        });
        let core = LanServerCore::new(storage, "Test-PC".to_string(), cb.clone());
        core.enabled.store(true, Ordering::SeqCst);

        let bind_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);
        let (port, runner) = start_ws_listener(core.clone(), bind_addr).await.unwrap();

        let qr = core.issue_pairing_qr(true).unwrap();
        let token: [u8; 32] = decode_base64(&qr.payload.pair_token)
            .unwrap()
            .try_into()
            .unwrap();
        let ios_priv = StaticSecret::random_from_rng(OsRng);
        let (mut ws, mut cipher, _) =
            send_pair_hello_and_expect_ack(port, &qr, &token, "ios-cb-empty-1", &ios_priv)
                .await
                .unwrap();

        // 1. Password privacy active: ClipboardPull must promptly reply with empty ClipboardData (zero leak)
        for m in [
            LanMessage::ClipboardPull {
                request_id: "pull-privacy-1".to_string(),
            },
            LanMessage::Ping { ts: 901 },
        ] {
            ws.send(Message::Binary(
                cipher.seal(&serde_json::to_vec(&m).unwrap()).unwrap().into(),
            ))
            .await
            .unwrap();
        }

        let first = tokio::time::timeout(Duration::from_secs(2), ws.next())
            .await
            .expect("ClipboardData must arrive promptly when privacy is active")
            .expect("stream yield")
            .expect("valid frame");
        let Message::Binary(first_bin) = first else {
            panic!("expected binary ClipboardData frame");
        };
        let (_, first_plain) = cipher.open(&first_bin).unwrap();
        assert_eq!(
            serde_json::from_slice::<LanMessage>(&first_plain).unwrap(),
            LanMessage::ClipboardData {
                request_id: Some("pull-privacy-1".to_string()),
                kind: ClipboardKind::Text,
                text: None,
                image_base64: None,
                updated_at: 0,
            }
        );

        let pong1 = tokio::time::timeout(Duration::from_secs(2), ws.next())
            .await
            .unwrap()
            .unwrap()
            .unwrap();
        let Message::Binary(pong1_bin) = pong1 else {
            panic!("expected binary Pong frame");
        };
        let (_, pong1_plain) = cipher.open(&pong1_bin).unwrap();
        assert_eq!(
            serde_json::from_slice::<LanMessage>(&pong1_plain).unwrap(),
            LanMessage::Pong { ts: 901 }
        );

        // 2. Empty/concealed clipboard (pull_clipboard returns None): must also reply promptly with empty ClipboardData
        crate::input_hook::set_password_privacy_active(false);
        *cb.inner.clipboard_item.lock().unwrap() = None;

        for m in [
            LanMessage::ClipboardPull {
                request_id: "pull-empty-2".to_string(),
            },
            LanMessage::Ping { ts: 902 },
        ] {
            ws.send(Message::Binary(
                cipher.seal(&serde_json::to_vec(&m).unwrap()).unwrap().into(),
            ))
            .await
            .unwrap();
        }

        let second = tokio::time::timeout(Duration::from_secs(2), ws.next())
            .await
            .expect("ClipboardData must arrive promptly when clipboard is empty")
            .expect("stream yield")
            .expect("valid frame");
        let Message::Binary(second_bin) = second else {
            panic!("expected binary ClipboardData frame");
        };
        let (_, second_plain) = cipher.open(&second_bin).unwrap();
        assert_eq!(
            serde_json::from_slice::<LanMessage>(&second_plain).unwrap(),
            LanMessage::ClipboardData {
                request_id: Some("pull-empty-2".to_string()),
                kind: ClipboardKind::Text,
                text: None,
                image_base64: None,
                updated_at: 0,
            }
        );

        let pong2 = tokio::time::timeout(Duration::from_secs(2), ws.next())
            .await
            .unwrap()
            .unwrap()
            .unwrap();
        let Message::Binary(pong2_bin) = pong2 else {
            panic!("expected binary Pong frame");
        };
        let (_, pong2_plain) = cipher.open(&pong2_bin).unwrap();
        assert_eq!(
            serde_json::from_slice::<LanMessage>(&pong2_plain).unwrap(),
            LanMessage::Pong { ts: 902 }
        );

        core.enabled.store(false, Ordering::SeqCst);
        runner.stop(&core);
        let _ = fs::remove_dir_all(&root);
    }
}
