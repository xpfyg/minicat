use crate::config;
use crate::lan_sync::crypto::decode_base64;
use crate::lan_sync::protocol::FILE_CHUNK_RAW_BYTES;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

#[allow(dead_code)]
pub const MAX_FILE_BYTES: u64 = u64::MAX;
pub const MAX_ACTIVE_TRANSFERS: usize = 4;
pub const MAX_OUTBOUND_FILES: usize = 20;
pub const RESUME_MIME_MARKER: &str = ";minicat-resume=1";
pub const STALE_INCOMING_TTL: Duration = Duration::from_secs(30 * 60);

#[derive(Debug)]
pub enum OfferOutcome {
    Completed(ReceivedFileResult),
    Started,
    Resumed { next_index: u32, written_bytes: u64 },
}

static RECENT_SAVED_FILES: OnceLock<Mutex<HashSet<PathBuf>>> = OnceLock::new();

#[derive(Debug, Clone)]
pub struct ReceivedFileResult {
    pub transfer_id: String,
    pub file_name: String,
    pub saved_path: PathBuf,
    pub size_bytes: u64,
    pub mime_type: String,
}

fn is_windows_reserved_stem(stem: &str) -> bool {
    let upper = stem.to_ascii_uppercase();
    matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

pub fn sanitize_file_name(raw_name: &str) -> String {
    let last_segment = raw_name
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .trim();

    let mut cleaned: String = last_segment
        .chars()
        .map(|c| {
            if c.is_control()
                || matches!(
                    c,
                    '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\0'
                )
            {
                '_'
            } else {
                c
            }
        })
        .collect();

    cleaned = cleaned.trim().trim_end_matches(['.', ' ']).to_string();
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        return "received_file".to_string();
    }

    let (raw_stem, raw_ext) = match cleaned.rsplit_once('.') {
        Some((s, e)) if !e.is_empty() => (s, Some(e)),
        _ => (cleaned.as_str(), None),
    };

    let trimmed_stem = raw_stem.trim_end_matches(['.', ' ']);
    let mut stem: String = trimmed_stem.chars().take(120).collect();
    if stem.is_empty() || stem == "." || stem == ".." {
        stem = "received_file".to_string();
    }
    let first_segment = stem.split('.').next().unwrap_or("").trim_end_matches(' ');
    if is_windows_reserved_stem(first_segment) {
        stem = format!("_{}", stem);
    }

    if let Some(ext) = raw_ext {
        let ext_clean: String = ext.chars().take(24).collect();
        if ext_clean.is_empty() {
            stem
        } else {
            format!("{}.{}", stem, ext_clean)
        }
    } else {
        stem
    }
}

fn sanitize_transfer_id(raw: &str) -> Option<String> {
    let clean: String = raw
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(64)
        .collect();
    if clean.is_empty() {
        None
    } else {
        Some(clean)
    }
}

pub fn default_received_files_dir() -> PathBuf {
    let base_dir = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|_| config::app_data_dir());
    let dl_dir = base_dir.join("Downloads").join("MiniCat");
    if dl_dir.exists() || fs::create_dir_all(&dl_dir).is_ok() {
        return dl_dir;
    }
    let fallback = config::app_data_dir().join("ReceivedFiles");
    let _ = fs::create_dir_all(&fallback);
    fallback
}

pub fn received_files_dir() -> PathBuf {
    default_received_files_dir()
}

pub fn resolve_received_files_dir(custom_dir: &str) -> PathBuf {
    let trimmed = config::normalize_received_files_dir(custom_dir);
    if !trimmed.is_empty() {
        let custom_path = PathBuf::from(&trimmed);
        if custom_path.exists() || fs::create_dir_all(&custom_path).is_ok() {
            return custom_path;
        }
    }
    default_received_files_dir()
}

pub fn record_saved_file(path: &Path) {
    let canon = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let set = RECENT_SAVED_FILES.get_or_init(|| Mutex::new(HashSet::new()));
    if let Ok(mut guard) = set.lock() {
        if guard.len() > 256 {
            guard.clear();
        }
        guard.insert(canon);
    }
}

pub fn is_allowed_reveal_path(path: &Path, custom_dir: &str) -> bool {
    let Ok(canon_target) = fs::canonicalize(path) else {
        return false;
    };
    if let Some(set) = RECENT_SAVED_FILES.get() {
        if let Ok(guard) = set.lock() {
            if guard.contains(&canon_target) {
                return true;
            }
        }
    }
    let resolved = resolve_received_files_dir(custom_dir);
    if let Ok(canon_resolved) = fs::canonicalize(&resolved) {
        if canon_target.starts_with(&canon_resolved) {
            return true;
        }
    }
    let default_dir = default_received_files_dir();
    if let Ok(canon_default) = fs::canonicalize(&default_dir) {
        if canon_target.starts_with(&canon_default) {
            return true;
        }
    }
    false
}

#[allow(dead_code)]
pub fn is_within_received_dir(path: &Path) -> bool {
    is_allowed_reveal_path(path, "")
}

fn path_exists_including_symlinks(path: &Path) -> bool {
    !matches!(
        fs::symlink_metadata(path),
        Err(ref e) if e.kind() == std::io::ErrorKind::NotFound
    )
}

pub fn unique_target_path(dir: &Path, clean_name: &str) -> PathBuf {
    let direct = dir.join(clean_name);
    if !path_exists_including_symlinks(&direct) {
        return direct;
    }

    let (stem, ext) = match clean_name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() && !e.is_empty() => (s, Some(e)),
        _ => (clean_name, None),
    };

    for idx in 1..=9999 {
        let candidate_name = match ext {
            Some(e) => format!("{} ({}).{}", stem, idx, e),
            None => format!("{} ({})", stem, idx),
        };
        let candidate = dir.join(candidate_name);
        if !path_exists_including_symlinks(&candidate) {
            return candidate;
        }
    }

    dir.join(format!(
        "{}_{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis(),
        clean_name
    ))
}

pub fn guess_mime_type(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "heic" | "heif" => "image/heic",
        "svg" => "image/svg+xml",
        "pdf" => "application/pdf",
        "txt" | "md" | "log" | "csv" => "text/plain",
        "json" => "application/json",
        "zip" => "application/zip",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        _ => "application/octet-stream",
    }
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{:02x}", b));
    }
    out
}

struct ActiveIncoming {
    transfer_id: String,
    clean_name: String,
    mime_type: String,
    size_bytes: u64,
    expected_sha256: String,
    total_chunks: u32,
    next_index: u32,
    written: u64,
    hasher: Sha256,
    part_path: PathBuf,
    file: Option<File>,
    owner_conn_id: u64,
    last_updated: Instant,
}

impl ActiveIncoming {
    fn abort_cleanup(mut self) {
        self.file.take();
        let _ = fs::remove_file(&self.part_path);
    }
}

pub struct TransferReceiver {
    base_dir: PathBuf,
    active: HashMap<String, ActiveIncoming>,
}

impl TransferReceiver {
    pub fn new(base_dir: PathBuf) -> Self {
        Self {
            base_dir,
            active: HashMap::new(),
        }
    }

    #[allow(dead_code)]
    pub fn for_downloads() -> Self {
        Self::new(received_files_dir())
    }

    pub fn set_base_dir(&mut self, base_dir: PathBuf) {
        self.base_dir = base_dir;
    }

    pub fn active_progress(&self, transfer_id: &str) -> Option<(String, u64, u64)> {
        let tid = sanitize_transfer_id(transfer_id)?;
        let st = self.active.get(&tid)?;
        Some((st.clean_name.clone(), st.written, st.size_bytes))
    }

    pub fn prune_stale(&mut self, max_idle: Duration) {
        let stale_ids: Vec<String> = self
            .active
            .iter()
            .filter_map(|(k, v)| {
                if v.last_updated.elapsed() > max_idle {
                    Some(k.clone())
                } else {
                    None
                }
            })
            .collect();
        for id in stale_ids {
            if let Some(st) = self.active.remove(&id) {
                st.abort_cleanup();
            }
        }
    }

    #[allow(dead_code)]
    pub fn handle_offer(
        &mut self,
        transfer_id: &str,
        file_name: &str,
        mime_type: &str,
        size_bytes: u64,
        sha256: &str,
        total_chunks: u32,
    ) -> Result<Option<ReceivedFileResult>, String> {
        match self.handle_offer_for_conn(
            0,
            transfer_id,
            file_name,
            mime_type,
            size_bytes,
            sha256,
            total_chunks,
        )? {
            OfferOutcome::Completed(res) => Ok(Some(res)),
            OfferOutcome::Started | OfferOutcome::Resumed { .. } => Ok(None),
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn handle_offer_for_conn(
        &mut self,
        conn_id: u64,
        transfer_id: &str,
        file_name: &str,
        mime_type: &str,
        size_bytes: u64,
        sha256: &str,
        total_chunks: u32,
    ) -> Result<OfferOutcome, String> {
        self.prune_stale(STALE_INCOMING_TTL);

        let tid = sanitize_transfer_id(transfer_id)
            .ok_or_else(|| "invalid_transfer_id".to_string())?;

        let (clean_mime, is_resume_query) = match mime_type.trim().strip_suffix(RESUME_MIME_MARKER) {
            Some(base) => (base.trim(), true),
            None => (mime_type.trim(), false),
        };

        let expected_chunks = if size_bytes == 0 {
            0u64
        } else {
            size_bytes.div_ceil(FILE_CHUNK_RAW_BYTES as u64)
        };
        if expected_chunks > u32::MAX as u64 || (total_chunks as u64) != expected_chunks {
            return Err("invalid_total_chunks".to_string());
        }

        let expected_sha256 = sha256.trim().to_ascii_lowercase();
        if expected_sha256.len() != 64 || !expected_sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("invalid_sha256_hex".to_string());
        }

        if let Some(existing) = self.active.get_mut(&tid) {
            if is_resume_query || existing.owner_conn_id != conn_id {
                if existing.size_bytes == size_bytes
                    && existing.expected_sha256 == expected_sha256
                    && existing.total_chunks == total_chunks
                {
                    existing.owner_conn_id = conn_id;
                    existing.last_updated = Instant::now();
                    return Ok(OfferOutcome::Resumed {
                        next_index: existing.next_index,
                        written_bytes: existing.written,
                    });
                }
                return Err("resume_metadata_mismatch".to_string());
            }
            return Err("duplicate_transfer_id".to_string());
        }

        if self.active.len() >= MAX_ACTIVE_TRANSFERS {
            return Err("too_many_active_transfers".to_string());
        }

        let clean_name = sanitize_file_name(file_name);
        fs::create_dir_all(&self.base_dir)
            .map_err(|e| format!("create_receive_dir_failed: {}", e))?;
        let incoming_dir = self.base_dir.join(".incoming");
        fs::create_dir_all(&incoming_dir)
            .map_err(|e| format!("create_incoming_dir_failed: {}", e))?;

        let part_path = incoming_dir.join(format!("{}.part", tid));
        let file = File::create(&part_path)
            .map_err(|e| format!("create_part_file_failed: {}", e))?;

        let state = ActiveIncoming {
            transfer_id: tid.clone(),
            clean_name,
            mime_type: clean_mime.to_string(),
            size_bytes,
            expected_sha256,
            total_chunks,
            next_index: 0,
            written: 0,
            hasher: Sha256::new(),
            part_path,
            file: Some(file),
            owner_conn_id: conn_id,
            last_updated: Instant::now(),
        };

        if total_chunks == 0 {
            return self.finalize_state(state).map(OfferOutcome::Completed);
        }

        self.active.insert(tid, state);
        if is_resume_query {
            Ok(OfferOutcome::Resumed {
                next_index: 0,
                written_bytes: 0,
            })
        } else {
            Ok(OfferOutcome::Started)
        }
    }

    pub fn handle_chunk(
        &mut self,
        transfer_id: &str,
        index: u32,
        data_base64: &str,
    ) -> Result<Option<ReceivedFileResult>, String> {
        let tid = sanitize_transfer_id(transfer_id)
            .ok_or_else(|| "invalid_transfer_id".to_string())?;
        let state = self
            .active
            .get_mut(&tid)
            .ok_or_else(|| "unknown_transfer_id".to_string())?;

        if index != state.next_index || index >= state.total_chunks {
            if let Some(st) = self.active.remove(&tid) {
                st.abort_cleanup();
            }
            return Err("unexpected_chunk_index".to_string());
        }

        let chunk = match decode_base64(data_base64) {
            Ok(c) => c,
            Err(_) => {
                if let Some(st) = self.active.remove(&tid) {
                    st.abort_cleanup();
                }
                return Err("invalid_chunk_base64".to_string());
            }
        };

        if chunk.len() > FILE_CHUNK_RAW_BYTES
            || state.written.saturating_add(chunk.len() as u64) > state.size_bytes
        {
            if let Some(st) = self.active.remove(&tid) {
                st.abort_cleanup();
            }
            return Err("chunk_size_exceeded".to_string());
        }

        if let Some(ref mut f) = state.file {
            if let Err(e) = f.write_all(&chunk) {
                if let Some(st) = self.active.remove(&tid) {
                    st.abort_cleanup();
                }
                return Err(format!("write_chunk_failed: {}", e));
            }
        }
        state.hasher.update(&chunk);
        state.written = state.written.saturating_add(chunk.len() as u64);
        state.next_index = state.next_index.saturating_add(1);
        state.last_updated = Instant::now();

        if state.next_index == state.total_chunks {
            let finished = self.active.remove(&tid).unwrap();
            return self.finalize_state(finished).map(Some);
        }

        Ok(None)
    }

    fn finalize_state(&self, mut state: ActiveIncoming) -> Result<ReceivedFileResult, String> {
        if let Some(mut f) = state.file.take() {
            if let Err(e) = f.flush() {
                let _ = fs::remove_file(&state.part_path);
                return Err(format!("flush_part_failed: {}", e));
            }
        }

        if state.written != state.size_bytes {
            let _ = fs::remove_file(&state.part_path);
            return Err("file_size_mismatch".to_string());
        }

        let digest = state.hasher.finalize();
        let mut actual_hex = String::with_capacity(64);
        for b in digest {
            actual_hex.push_str(&format!("{:02x}", b));
        }

        if actual_hex != state.expected_sha256 {
            let _ = fs::remove_file(&state.part_path);
            return Err("sha256_mismatch".to_string());
        }

        let final_path = unique_target_path(&self.base_dir, &state.clean_name);
        if let Err(e) = fs::rename(&state.part_path, &final_path) {
            let _ = fs::remove_file(&state.part_path);
            return Err(format!("finalize_rename_failed: {}", e));
        }

        let final_name = final_path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&state.clean_name)
            .to_string();

        Ok(ReceivedFileResult {
            transfer_id: state.transfer_id,
            file_name: final_name,
            saved_path: final_path,
            size_bytes: state.size_bytes,
            mime_type: state.mime_type,
        })
    }

    pub fn cleanup_all(&mut self) {
        let entries: Vec<ActiveIncoming> = self.active.drain().map(|(_, v)| v).collect();
        for st in entries {
            st.abort_cleanup();
        }
    }
}

impl Drop for TransferReceiver {
    fn drop(&mut self) {
        self.cleanup_all();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lan_sync::crypto::encode_base64;

    fn temp_test_dir(tag: &str) -> PathBuf {
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("lan_sync_test_tmp")
            .join(format!(
                "transfer_{}_{}",
                tag,
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_nanos()
            ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn sanitize_file_name_blocks_traversal_and_windows_reserved_names() {
        assert_eq!(sanitize_file_name("../../evil.png"), "evil.png");
        assert_eq!(sanitize_file_name("..\\..\\Windows\\evil.exe"), "evil.exe");
        assert_eq!(sanitize_file_name("CON.txt"), "_CON.txt");
        assert_eq!(sanitize_file_name("CON.tar.gz"), "_CON.tar.gz");
        assert_eq!(sanitize_file_name("CON .txt"), "_CON.txt");
        assert_eq!(sanitize_file_name("   .txt"), "received_file.txt");
        assert_eq!(sanitize_file_name(".txt"), "received_file.txt");
        assert_eq!(sanitize_file_name("lpt1"), "_lpt1");
        assert_eq!(sanitize_file_name("a/b\\c\0:name?.png"), "c__name_.png");
        assert_eq!(sanitize_file_name(".."), "received_file");
        assert_eq!(sanitize_file_name("   "), "received_file");
    }

    #[test]
    fn receiver_assembles_chunks_handles_collisions_and_cleans_part_on_corruption() {
        let dir = temp_test_dir("assembly");
        let mut rx = TransferReceiver::new(dir.clone());

        let payload = vec![0x5A; FILE_CHUNK_RAW_BYTES + 123];
        let digest = sha256_hex(&payload);
        let total_chunks = 2u32;

        // 1. Valid multi-chunk transfer
        assert!(rx
            .handle_offer(
                "tx-1",
                "../photo.png",
                "image/png",
                payload.len() as u64,
                &digest,
                total_chunks
            )
            .unwrap()
            .is_none());
        assert!(rx
            .handle_chunk("tx-1", 0, &encode_base64(&payload[..FILE_CHUNK_RAW_BYTES]))
            .unwrap()
            .is_none());
        let saved1 = rx
            .handle_chunk("tx-1", 1, &encode_base64(&payload[FILE_CHUNK_RAW_BYTES..]))
            .unwrap()
            .expect("final chunk should complete transfer");
        assert_eq!(saved1.file_name, "photo.png");
        assert_eq!(fs::read(&saved1.saved_path).unwrap(), payload);

        // 2. Second transfer with same filename gets collision-free "photo (1).png"
        rx.handle_offer(
            "tx-2",
            "photo.png",
            "image/png",
            payload.len() as u64,
            &digest,
            total_chunks,
        )
        .unwrap();
        rx.handle_chunk("tx-2", 0, &encode_base64(&payload[..FILE_CHUNK_RAW_BYTES]))
            .unwrap();
        let saved2 = rx
            .handle_chunk("tx-2", 1, &encode_base64(&payload[FILE_CHUNK_RAW_BYTES..]))
            .unwrap()
            .unwrap();
        assert_eq!(saved2.file_name, "photo (1).png");
        assert!(saved2.saved_path.exists());

        // 3. Corrupted SHA-256 deletes .part file and rejects
        rx.handle_offer(
            "tx-bad",
            "bad.bin",
            "application/octet-stream",
            4,
            &"0".repeat(64),
            1,
        )
        .unwrap();
        let err = rx
            .handle_chunk("tx-bad", 0, &encode_base64(b"test"))
            .unwrap_err();
        assert_eq!(err, "sha256_mismatch");
        assert!(!dir.join(".incoming/tx-bad.part").exists());
        assert!(!dir.join("bad.bin").exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn zero_byte_and_multi_gib_file_offers_allowed_without_100mib_cap() {
        let dir = temp_test_dir("size_limits");
        let mut rx = TransferReceiver::new(dir.clone());

        let empty_sha = sha256_hex(b"");
        let empty_res = rx
            .handle_offer("tx-empty", "empty.txt", "text/plain", 0, &empty_sha, 0)
            .expect("0-byte offer with total_chunks=0 should succeed")
            .expect("0-byte offer should finalize immediately");
        assert_eq!(empty_res.size_bytes, 0);
        assert_eq!(fs::read(&empty_res.saved_path).unwrap().len(), 0);

        let bad_chunks_err = rx
            .handle_offer(
                "tx-empty-bad-chunks",
                "empty.txt",
                "text/plain",
                0,
                &empty_sha,
                1,
            )
            .unwrap_err();
        assert_eq!(bad_chunks_err, "invalid_total_chunks");

        // 5 GiB LAN file offer must be accepted without any 100 MiB cap
        let five_gib: u64 = 5 * 1024 * 1024 * 1024;
        let expected_chunks = five_gib.div_ceil(FILE_CHUNK_RAW_BYTES as u64) as u32;
        let large_ok = rx
            .handle_offer(
                "tx-5gib",
                "movie.mkv",
                "video/x-matroska",
                five_gib,
                &"a".repeat(64),
                expected_chunks,
            )
            .expect("multi-GiB LAN offer should be allowed");
        assert!(large_ok.is_none());
        rx.cleanup_all();

        let exact_err = rx
            .handle_offer(
                "tx-bad-chunks",
                "exact.bin",
                "application/octet-stream",
                five_gib,
                &"a".repeat(64),
                0,
            )
            .unwrap_err();
        assert_eq!(exact_err, "invalid_total_chunks");

        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn receiver_deduplicates_past_broken_symlink_without_overwriting() {
        let dir = temp_test_dir("broken_symlink");
        let broken_link = dir.join("photo.png");
        let missing_target = PathBuf::from("/nonexistent_minicat_rust_symlink_target");
        std::os::unix::fs::symlink(&missing_target, &broken_link).unwrap();

        let mut rx = TransferReceiver::new(dir.clone());
        let payload = b"png-payload".to_vec();
        let digest = sha256_hex(&payload);

        assert!(rx
            .handle_offer(
                "tx-symlink",
                "photo.png",
                "image/png",
                payload.len() as u64,
                &digest,
                1,
            )
            .unwrap()
            .is_none());
        let saved = rx
            .handle_chunk("tx-symlink", 0, &encode_base64(&payload))
            .unwrap()
            .expect("transfer should succeed via collision deduplication");

        assert_eq!(saved.file_name, "photo (1).png");
        assert_eq!(fs::read(&saved.saved_path).unwrap(), payload);
        assert_eq!(fs::read_link(&broken_link).unwrap(), missing_target);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn interrupted_transfer_resumes_from_next_chunk_across_reconnect() {
        let dir = temp_test_dir("resume");
        let mut rx = TransferReceiver::new(dir.clone());

        let mut payload = vec![0u8; FILE_CHUNK_RAW_BYTES * 2 + 321];
        for (i, b) in payload.iter_mut().enumerate() {
            *b = (i % 251) as u8;
        }
        let digest = sha256_hex(&payload);
        let total_chunks = 3u32;

        // Connection 1 starts transfer and uploads chunk 0, then drops
        let start = rx
            .handle_offer_for_conn(
                101,
                "tx-resume-1",
                "big_video.mp4",
                "video/mp4",
                payload.len() as u64,
                &digest,
                total_chunks,
            )
            .unwrap();
        assert!(matches!(start, OfferOutcome::Started));
        assert!(rx
            .handle_chunk("tx-resume-1", 0, &encode_base64(&payload[..FILE_CHUNK_RAW_BYTES]))
            .unwrap()
            .is_none());

        // Connection 2 reconnects and sends resume offer for the same transfer_id
        let resumed = rx
            .handle_offer_for_conn(
                202,
                "tx-resume-1",
                "big_video.mp4",
                "video/mp4;minicat-resume=1",
                payload.len() as u64,
                &digest,
                total_chunks,
            )
            .unwrap();
        match resumed {
            OfferOutcome::Resumed {
                next_index,
                written_bytes,
            } => {
                assert_eq!(next_index, 1);
                assert_eq!(written_bytes, FILE_CHUNK_RAW_BYTES as u64);
            }
            other => panic!("expected OfferOutcome::Resumed, got {:?}", other),
        }

        // Connection 2 uploads remaining chunks 1 and 2
        assert!(rx
            .handle_chunk(
                "tx-resume-1",
                1,
                &encode_base64(&payload[FILE_CHUNK_RAW_BYTES..FILE_CHUNK_RAW_BYTES * 2]),
            )
            .unwrap()
            .is_none());
        let saved = rx
            .handle_chunk(
                "tx-resume-1",
                2,
                &encode_base64(&payload[FILE_CHUNK_RAW_BYTES * 2..]),
            )
            .unwrap()
            .expect("final resumed chunk should complete transfer");
        assert_eq!(saved.file_name, "big_video.mp4");
        assert_eq!(saved.mime_type, "video/mp4");
        assert_eq!(fs::read(&saved.saved_path).unwrap(), payload);

        let _ = fs::remove_dir_all(&dir);
    }
}
