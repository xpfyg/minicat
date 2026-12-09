use crate::lan_sync::protocol::FRAME_VERSION;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chacha20poly1305::{
    aead::{Aead, Payload},
    ChaCha20Poly1305, KeyInit, Nonce,
};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use std::fmt;
use x25519_dalek::{PublicKey, StaticSecret};

type HmacSha256 = Hmac<Sha256>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    IosToPc,
    PcToIos,
}

impl Direction {
    pub const fn bytes(self) -> [u8; 4] {
        match self {
            Direction::IosToPc => *b"I2PC",
            Direction::PcToIos => *b"PC2I",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    Ios,
    Pc,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CryptoError {
    InvalidKeyLength,
    NonContributorySharedSecret,
    InvalidFrameLength,
    UnsupportedFrameVersion(u8),
    NonMonotonicSequence { expected_gt: u64, got: u64 },
    SequenceOverflow,
    AuthenticationFailed,
    HkdfExpandFailed,
}

impl fmt::Display for CryptoError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CryptoError::InvalidKeyLength => write!(f, "invalid key length"),
            CryptoError::NonContributorySharedSecret => {
                write!(f, "non-contributory X25519 shared secret")
            }
            CryptoError::InvalidFrameLength => write!(f, "invalid encrypted frame length"),
            CryptoError::UnsupportedFrameVersion(v) => {
                write!(f, "unsupported encrypted frame version: {}", v)
            }
            CryptoError::NonMonotonicSequence { expected_gt, got } => {
                write!(
                    f,
                    "non-monotonic frame sequence: expected > {}, got {}",
                    expected_gt, got
                )
            }
            CryptoError::SequenceOverflow => write!(f, "frame sequence overflow"),
            CryptoError::AuthenticationFailed => write!(f, "AEAD authentication failed"),
            CryptoError::HkdfExpandFailed => write!(f, "HKDF expand failed"),
        }
    }
}

impl std::error::Error for CryptoError {}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionKeys {
    pub pc_to_ios_key: [u8; 32],
    pub ios_to_pc_key: [u8; 32],
}

pub fn key_fingerprint(public_key: &[u8; 32]) -> String {
    let digest = Sha256::digest(public_key);
    let mut out = String::with_capacity(16);
    for byte in &digest[..8] {
        out.push_str(&format!("{:02x}", byte));
    }
    out
}

pub fn x25519_shared_secret(
    local_secret: &StaticSecret,
    peer_public_bytes: &[u8; 32],
) -> Result<[u8; 32], CryptoError> {
    let peer_pub = PublicKey::from(*peer_public_bytes);
    let shared = local_secret.diffie_hellman(&peer_pub);
    if !shared.was_contributory() {
        return Err(CryptoError::NonContributorySharedSecret);
    }
    Ok(shared.to_bytes())
}

fn pair_transcript(
    pc_device_id: &str,
    ios_device_id: &str,
    ios_static_pub: &[u8; 32],
    ios_eph_pub: &[u8; 32],
    client_nonce: &[u8; 16],
) -> Vec<u8> {
    let mut msg = Vec::with_capacity(
        15 + pc_device_id.len() + ios_device_id.len() + 32 + 32 + 16,
    );
    msg.extend_from_slice(b"minicat-pair-v1");
    msg.extend_from_slice(pc_device_id.as_bytes());
    msg.extend_from_slice(ios_device_id.as_bytes());
    msg.extend_from_slice(ios_static_pub);
    msg.extend_from_slice(ios_eph_pub);
    msg.extend_from_slice(client_nonce);
    msg
}

fn auth_transcript(
    pc_device_id: &str,
    ios_device_id: &str,
    ios_eph_pub: &[u8; 32],
    client_nonce: &[u8; 16],
) -> Vec<u8> {
    let mut msg = Vec::with_capacity(15 + pc_device_id.len() + ios_device_id.len() + 32 + 16);
    msg.extend_from_slice(b"minicat-auth-v1");
    msg.extend_from_slice(pc_device_id.as_bytes());
    msg.extend_from_slice(ios_device_id.as_bytes());
    msg.extend_from_slice(ios_eph_pub);
    msg.extend_from_slice(client_nonce);
    msg
}

fn ack_transcript(
    client_nonce: &[u8; 16],
    server_nonce: &[u8; 16],
    client_eph_pub: &[u8; 32],
    server_eph_pub: &[u8; 32],
) -> Vec<u8> {
    let mut msg = Vec::with_capacity(14 + 16 + 16 + 32 + 32);
    msg.extend_from_slice(b"minicat-ack-v1");
    msg.extend_from_slice(client_nonce);
    msg.extend_from_slice(server_nonce);
    msg.extend_from_slice(client_eph_pub);
    msg.extend_from_slice(server_eph_pub);
    msg
}

pub fn make_pair_proof(
    pair_token: &[u8; 32],
    pc_device_id: &str,
    ios_device_id: &str,
    ios_static_pub: &[u8; 32],
    ios_eph_pub: &[u8; 32],
    client_nonce: &[u8; 16],
) -> [u8; 32] {
    let mut mac = <HmacSha256 as Mac>::new_from_slice(pair_token).expect("HMAC accepts 32-byte key");
    mac.update(&pair_transcript(
        pc_device_id,
        ios_device_id,
        ios_static_pub,
        ios_eph_pub,
        client_nonce,
    ));
    mac.finalize().into_bytes().into()
}

pub fn verify_pair_proof(
    proof: &[u8],
    pair_token: &[u8; 32],
    pc_device_id: &str,
    ios_device_id: &str,
    ios_static_pub: &[u8; 32],
    ios_eph_pub: &[u8; 32],
    client_nonce: &[u8; 16],
) -> bool {
    if proof.len() != 32 {
        return false;
    }
    let mut mac = <HmacSha256 as Mac>::new_from_slice(pair_token).expect("HMAC accepts 32-byte key");
    mac.update(&pair_transcript(
        pc_device_id,
        ios_device_id,
        ios_static_pub,
        ios_eph_pub,
        client_nonce,
    ));
    mac.verify_slice(proof).is_ok()
}

pub fn make_auth_proof(
    static_secret: &[u8; 32],
    pc_device_id: &str,
    ios_device_id: &str,
    ios_eph_pub: &[u8; 32],
    client_nonce: &[u8; 16],
) -> [u8; 32] {
    let mut mac = <HmacSha256 as Mac>::new_from_slice(static_secret).expect("HMAC accepts 32-byte key");
    mac.update(&auth_transcript(
        pc_device_id,
        ios_device_id,
        ios_eph_pub,
        client_nonce,
    ));
    mac.finalize().into_bytes().into()
}

pub fn verify_auth_proof(
    proof: &[u8],
    static_secret: &[u8; 32],
    pc_device_id: &str,
    ios_device_id: &str,
    ios_eph_pub: &[u8; 32],
    client_nonce: &[u8; 16],
) -> bool {
    if proof.len() != 32 {
        return false;
    }
    let mut mac = <HmacSha256 as Mac>::new_from_slice(static_secret).expect("HMAC accepts 32-byte key");
    mac.update(&auth_transcript(
        pc_device_id,
        ios_device_id,
        ios_eph_pub,
        client_nonce,
    ));
    mac.verify_slice(proof).is_ok()
}

pub fn make_ack_proof(
    pc_to_ios_key: &[u8; 32],
    client_nonce: &[u8; 16],
    server_nonce: &[u8; 16],
    client_eph_pub: &[u8; 32],
    server_eph_pub: &[u8; 32],
) -> [u8; 32] {
    let mut mac = <HmacSha256 as Mac>::new_from_slice(pc_to_ios_key).expect("HMAC accepts 32-byte key");
    mac.update(&ack_transcript(
        client_nonce,
        server_nonce,
        client_eph_pub,
        server_eph_pub,
    ));
    mac.finalize().into_bytes().into()
}

pub fn verify_ack_proof(
    proof: &[u8],
    pc_to_ios_key: &[u8; 32],
    client_nonce: &[u8; 16],
    server_nonce: &[u8; 16],
    client_eph_pub: &[u8; 32],
    server_eph_pub: &[u8; 32],
) -> bool {
    if proof.len() != 32 {
        return false;
    }
    let mut mac = <HmacSha256 as Mac>::new_from_slice(pc_to_ios_key).expect("HMAC accepts 32-byte key");
    mac.update(&ack_transcript(
        client_nonce,
        server_nonce,
        client_eph_pub,
        server_eph_pub,
    ));
    mac.verify_slice(proof).is_ok()
}

pub fn derive_session_keys(
    eph_secret: &[u8; 32],
    static_secret: &[u8; 32],
    client_nonce: &[u8; 16],
    server_nonce: &[u8; 16],
) -> Result<SessionKeys, CryptoError> {
    let mut ikm = [0u8; 64];
    ikm[..32].copy_from_slice(eph_secret);
    ikm[32..].copy_from_slice(static_secret);

    let mut salt = [0u8; 32];
    salt[..16].copy_from_slice(client_nonce);
    salt[16..].copy_from_slice(server_nonce);

    let hkdf = Hkdf::<Sha256>::new(Some(&salt), &ikm);

    let mut pc_to_ios_key = [0u8; 32];
    hkdf.expand(b"minicat-v1-pc2ios", &mut pc_to_ios_key)
        .map_err(|_| CryptoError::HkdfExpandFailed)?;

    let mut ios_to_pc_key = [0u8; 32];
    hkdf.expand(b"minicat-v1-ios2pc", &mut ios_to_pc_key)
        .map_err(|_| CryptoError::HkdfExpandFailed)?;

    Ok(SessionKeys {
        pc_to_ios_key,
        ios_to_pc_key,
    })
}

pub fn encrypt_frame(
    key: &[u8; 32],
    direction: Direction,
    seq: u64,
    plaintext: &[u8],
) -> Result<Vec<u8>, CryptoError> {
    if seq == 0 {
        return Err(CryptoError::NonMonotonicSequence {
            expected_gt: 0,
            got: 0,
        });
    }
    let seq_be = seq.to_be_bytes();

    let mut aad = [0u8; 9];
    aad[0] = FRAME_VERSION;
    aad[1..9].copy_from_slice(&seq_be);

    let mut nonce_bytes = [0u8; 12];
    nonce_bytes[..4].copy_from_slice(&direction.bytes());
    nonce_bytes[4..12].copy_from_slice(&seq_be);

    let cipher = ChaCha20Poly1305::new(key.into());
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(
            nonce,
            Payload {
                msg: plaintext,
                aad: &aad,
            },
        )
        .map_err(|_| CryptoError::AuthenticationFailed)?;

    let mut frame = Vec::with_capacity(9 + ciphertext.len());
    frame.extend_from_slice(&aad);
    frame.extend_from_slice(&ciphertext);
    Ok(frame)
}

pub fn decrypt_frame(
    key: &[u8; 32],
    direction: Direction,
    last_recv_seq: u64,
    frame: &[u8],
) -> Result<(u64, Vec<u8>), CryptoError> {
    if frame.len() < 25 {
        return Err(CryptoError::InvalidFrameLength);
    }
    let version = frame[0];
    if version != FRAME_VERSION {
        return Err(CryptoError::UnsupportedFrameVersion(version));
    }

    let mut seq_be = [0u8; 8];
    seq_be.copy_from_slice(&frame[1..9]);
    let seq = u64::from_be_bytes(seq_be);

    if seq == 0 || seq <= last_recv_seq {
        return Err(CryptoError::NonMonotonicSequence {
            expected_gt: last_recv_seq,
            got: seq,
        });
    }

    let aad = &frame[0..9];
    let mut nonce_bytes = [0u8; 12];
    nonce_bytes[..4].copy_from_slice(&direction.bytes());
    nonce_bytes[4..12].copy_from_slice(&seq_be);

    let cipher = ChaCha20Poly1305::new(key.into());
    let nonce = Nonce::from_slice(&nonce_bytes);
    let plaintext = cipher
        .decrypt(
            nonce,
            Payload {
                msg: &frame[9..],
                aad,
            },
        )
        .map_err(|_| CryptoError::AuthenticationFailed)?;

    Ok((seq, plaintext))
}

#[derive(Debug)]
pub struct LanFrameCipher {
    send_direction: Direction,
    recv_direction: Direction,
    send_key: [u8; 32],
    recv_key: [u8; 32],
    send_seq: u64,
    last_recv_seq: u64,
}

impl LanFrameCipher {
    pub fn new(role: Role, keys: SessionKeys) -> Self {
        match role {
            Role::Ios => Self {
                send_direction: Direction::IosToPc,
                recv_direction: Direction::PcToIos,
                send_key: keys.ios_to_pc_key,
                recv_key: keys.pc_to_ios_key,
                send_seq: 0,
                last_recv_seq: 0,
            },
            Role::Pc => Self {
                send_direction: Direction::PcToIos,
                recv_direction: Direction::IosToPc,
                send_key: keys.pc_to_ios_key,
                recv_key: keys.ios_to_pc_key,
                send_seq: 0,
                last_recv_seq: 0,
            },
        }
    }

    pub fn send_seq(&self) -> u64 {
        self.send_seq
    }

    pub fn last_recv_seq(&self) -> u64 {
        self.last_recv_seq
    }

    pub fn seal(&mut self, plaintext: &[u8]) -> Result<Vec<u8>, CryptoError> {
        let next_seq = self
            .send_seq
            .checked_add(1)
            .ok_or(CryptoError::SequenceOverflow)?;
        let frame = encrypt_frame(&self.send_key, self.send_direction, next_seq, plaintext)?;
        self.send_seq = next_seq;
        Ok(frame)
    }

    pub fn open(&mut self, frame: &[u8]) -> Result<(u64, Vec<u8>), CryptoError> {
        let (seq, plaintext) =
            decrypt_frame(&self.recv_key, self.recv_direction, self.last_recv_seq, frame)?;
        self.last_recv_seq = seq;
        Ok((seq, plaintext))
    }
}

pub fn encode_base64(bytes: &[u8]) -> String {
    BASE64.encode(bytes)
}

pub fn decode_base64(encoded: &str) -> Result<Vec<u8>, base64::DecodeError> {
    BASE64.decode(encoded)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex_to_bytes(hex: &str) -> Vec<u8> {
        assert_eq!(hex.len() % 2, 0);
        (0..hex.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
            .collect()
    }

    fn hex_to_32(hex: &str) -> [u8; 32] {
        let v = hex_to_bytes(hex);
        v.try_into().expect("expected 32 bytes")
    }

    fn hex_to_16(hex: &str) -> [u8; 16] {
        let v = hex_to_bytes(hex);
        v.try_into().expect("expected 16 bytes")
    }

    fn bytes_to_hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{:02x}", b)).collect()
    }

    #[test]
    fn golden_vectors_match_swift_cryptokit_byte_for_byte() {
        let pc_device_id = "pc-00112233-4455-6677-8899-aabbccddeeff";
        let ios_device_id = "ios-ffeeddcc-bbaa-9988-7766-554433221100";

        let pc_static_priv = StaticSecret::from(hex_to_32(
            "101112131415161718191a1b1c1d1e1f202122232425262728292a2b2c2d2e2f",
        ));
        let ios_static_priv = StaticSecret::from(hex_to_32(
            "303132333435363738393a3b3c3d3e3f404142434445464748494a4b4c4d4e4f",
        ));
        let pc_eph_priv = StaticSecret::from(hex_to_32(
            "505152535455565758595a5b5c5d5e5f606162636465666768696a6b6c6d6e6f",
        ));
        let ios_eph_priv = StaticSecret::from(hex_to_32(
            "707172737475767778797a7b7c7d7e7f808182838485868788898a8b8c8d8e8f",
        ));
        let pair_token =
            hex_to_32("909192939495969798999a9b9c9d9e9fa0a1a2a3a4a5a6a7a8a9aaabacadaeaf");
        let client_nonce = hex_to_16("0102030405060708090a0b0c0d0e0f10");
        let server_nonce = hex_to_16("1112131415161718191a1b1c1d1e1f20");

        let pc_static_pub = PublicKey::from(&pc_static_priv).to_bytes();
        let ios_static_pub = PublicKey::from(&ios_static_priv).to_bytes();
        let pc_eph_pub = PublicKey::from(&pc_eph_priv).to_bytes();
        let ios_eph_pub = PublicKey::from(&ios_eph_priv).to_bytes();

        assert_eq!(
            bytes_to_hex(&pc_static_pub),
            "d89e3bad79437dbed9f843418304f460ff05c7fe81fe4a9577a804cb9367ff66"
        );
        assert_eq!(
            encode_base64(&pc_static_pub),
            "2J47rXlDfb7Z+ENBgwT0YP8Fx/6B/kqVd6gEy5Nn/2Y="
        );
        assert_eq!(
            bytes_to_hex(&ios_static_pub),
            "34e42d4af5ef94a07a3a84201b889d4cd1a743cb27b11b6a10438a8feb8e5847"
        );
        assert_eq!(
            encode_base64(&ios_static_pub),
            "NOQtSvXvlKB6OoQgG4idTNGnQ8snsRtqEEOKj+uOWEc="
        );
        assert_eq!(
            bytes_to_hex(&pc_eph_pub),
            "392d174a38b3b1beafaf1fe824870841c5fa531bc6eafdb6402c124664488c1c"
        );
        assert_eq!(
            encode_base64(&pc_eph_pub),
            "OS0XSjizsb6vrx/oJIcIQcX6UxvG6v22QCwSRmRIjBw="
        );
        assert_eq!(
            bytes_to_hex(&ios_eph_pub),
            "23b7bb8c91ae008711fb12846780bcdf1e065f821bdfec49f57e7c7dcd4c4823"
        );
        assert_eq!(
            encode_base64(&ios_eph_pub),
            "I7e7jJGuAIcR+xKEZ4C83x4GX4Ib3+xJ9X58fc1MSCM="
        );

        assert_eq!(key_fingerprint(&pc_static_pub), "1aeb44c4f0f5c20c");

        let static_secret_pc = x25519_shared_secret(&pc_static_priv, &ios_static_pub).unwrap();
        let static_secret_ios = x25519_shared_secret(&ios_static_priv, &pc_static_pub).unwrap();
        assert_eq!(static_secret_pc, static_secret_ios);
        assert_eq!(
            bytes_to_hex(&static_secret_pc),
            "6e3c33b4c96fcb38dfa7862eae5bb902fe66cc2a41ca553280ded9dc363c852f"
        );

        let eph_secret_pc = x25519_shared_secret(&pc_eph_priv, &ios_eph_pub).unwrap();
        let eph_secret_ios = x25519_shared_secret(&ios_eph_priv, &pc_eph_pub).unwrap();
        assert_eq!(eph_secret_pc, eph_secret_ios);
        assert_eq!(
            bytes_to_hex(&eph_secret_pc),
            "006c14a7f1faeb7d6a36a8bfa03008a8e09a98639dea63b71b325b11fe38cb0f"
        );

        let pair_proof = make_pair_proof(
            &pair_token,
            pc_device_id,
            ios_device_id,
            &ios_static_pub,
            &ios_eph_pub,
            &client_nonce,
        );
        assert_eq!(
            encode_base64(&pair_proof),
            "FhMxGks91tEMqAM3n+uhM+sXGsz0d5d+PAZ7Zhw6Qm8="
        );
        assert!(verify_pair_proof(
            &pair_proof,
            &pair_token,
            pc_device_id,
            ios_device_id,
            &ios_static_pub,
            &ios_eph_pub,
            &client_nonce
        ));

        let auth_proof = make_auth_proof(
            &static_secret_ios,
            pc_device_id,
            ios_device_id,
            &ios_eph_pub,
            &client_nonce,
        );
        assert_eq!(
            encode_base64(&auth_proof),
            "z/2xdZ8HsyIVAw/0PDUi1tYN9U2T1w1kzPRtYaMguOw="
        );
        assert!(verify_auth_proof(
            &auth_proof,
            &static_secret_pc,
            pc_device_id,
            ios_device_id,
            &ios_eph_pub,
            &client_nonce
        ));

        let keys = derive_session_keys(
            &eph_secret_pc,
            &static_secret_pc,
            &client_nonce,
            &server_nonce,
        )
        .unwrap();
        assert_eq!(
            bytes_to_hex(&keys.pc_to_ios_key),
            "09b0e390eded134fd34bd6a1c59823cd1b5119757f7f08e8b043d2ac1e5a9f01"
        );
        assert_eq!(
            encode_base64(&keys.pc_to_ios_key),
            "CbDjkO3tE0/TS9ahxZgjzRtRGXV/fwjosEPSrB5anwE="
        );
        assert_eq!(
            bytes_to_hex(&keys.ios_to_pc_key),
            "56c447c102c04f6a60538830829592c76d3e1ba8d35db6f131419a5202b78517"
        );
        assert_eq!(
            encode_base64(&keys.ios_to_pc_key),
            "VsRHwQLAT2pgU4gwgpWSx20+G6jTXbbxMUGaUgK3hRc="
        );

        let ack_proof = make_ack_proof(
            &keys.pc_to_ios_key,
            &client_nonce,
            &server_nonce,
            &ios_eph_pub,
            &pc_eph_pub,
        );
        assert_eq!(
            encode_base64(&ack_proof),
            "Ato/F6saWY3sGB6BSljSni/X0S0WFVxuofFB8ITlHes="
        );
        assert!(verify_ack_proof(
            &ack_proof,
            &keys.pc_to_ios_key,
            &client_nonce,
            &server_nonce,
            &ios_eph_pub,
            &pc_eph_pub
        ));

        // Frame Vector 1 (IosToPc, seq = 1)
        let mut ios_cipher = LanFrameCipher::new(Role::Ios, keys.clone());
        let mut pc_cipher = LanFrameCipher::new(Role::Pc, keys);
        let ping_plaintext = br#"{"type":"ping","ts":1700000000000}"#;
        let sealed_ping = ios_cipher.seal(ping_plaintext).unwrap();
        assert_eq!(
            bytes_to_hex(&sealed_ping),
            "0100000000000000011e7b7797324752c82060b9599a3b5d5688567533b994e1668cf76a5abc9ff632e99deb1ba05d6bdb927aa202ab70195df650"
        );
        assert_eq!(
            encode_base64(&sealed_ping),
            "AQAAAAAAAAABHnt3lzJHUsggYLlZmjtdVohWdTO5lOFmjPdqWryf9jLpnesboF1r25J6ogKrcBld9lA="
        );
        let (seq, opened_ping) = pc_cipher.open(&sealed_ping).unwrap();
        assert_eq!(seq, 1);
        assert_eq!(opened_ping, ping_plaintext);

        // Frame Vector 2 (PcToIos, seq = 1, UTF-8 Chinese + Emoji)
        let text_plaintext = r#"{"type":"text_input","action":"commit","text":"你好喵🐱"}"#.as_bytes();
        let sealed_text = pc_cipher.seal(text_plaintext).unwrap();
        assert_eq!(
            bytes_to_hex(&sealed_text),
            "0100000000000000013224ba6f1de15ca79f84763400b63963b3109c30844057356ac7513a03eaaa70f07019807ef2f2c6cc2981cae343b0f8160185024ab315429cdbe5c77c6130e5cd69249ec9e01ef9490a56101ca6"
        );
        assert_eq!(
            encode_base64(&sealed_text),
            "AQAAAAAAAAABMiS6bx3hXKefhHY0ALY5Y7MQnDCEQFc1asdROgPqqnDwcBmAfvLyxswpgcrjQ7D4FgGFAkqzFUKc2+XHfGEw5c1pJJ7J4B75SQpWEBym"
        );
        let (seq, opened_text) = ios_cipher.open(&sealed_text).unwrap();
        assert_eq!(seq, 1);
        assert_eq!(opened_text, text_plaintext);
    }

    #[test]
    fn non_contributory_zero_public_key_is_rejected() {
        let priv_key = StaticSecret::from([7u8; 32]);
        let zero_pub = [0u8; 32];
        assert_eq!(
            x25519_shared_secret(&priv_key, &zero_pub),
            Err(CryptoError::NonContributorySharedSecret)
        );
    }

    #[test]
    fn proof_verification_rejects_tampering() {
        let pair_token = [1u8; 32];
        let static_secret = [2u8; 32];
        let pc_to_ios_key = [3u8; 32];
        let ios_static_pub = [4u8; 32];
        let ios_eph_pub = [5u8; 32];
        let pc_eph_pub = [6u8; 32];
        let client_nonce = [7u8; 16];
        let server_nonce = [8u8; 16];

        let pair_proof = make_pair_proof(
            &pair_token,
            "pc-1",
            "ios-1",
            &ios_static_pub,
            &ios_eph_pub,
            &client_nonce,
        );
        assert!(!verify_pair_proof(
            &pair_proof,
            &pair_token,
            "pc-2",
            "ios-1",
            &ios_static_pub,
            &ios_eph_pub,
            &client_nonce,
        ));
        assert!(!verify_pair_proof(
            &pair_proof[..31],
            &pair_token,
            "pc-1",
            "ios-1",
            &ios_static_pub,
            &ios_eph_pub,
            &client_nonce,
        ));

        let auth_proof = make_auth_proof(
            &static_secret,
            "pc-1",
            "ios-1",
            &ios_eph_pub,
            &client_nonce,
        );
        assert!(!verify_auth_proof(
            &auth_proof,
            &static_secret,
            "pc-1",
            "ios-tampered",
            &ios_eph_pub,
            &client_nonce,
        ));

        let ack_proof = make_ack_proof(
            &pc_to_ios_key,
            &client_nonce,
            &server_nonce,
            &ios_eph_pub,
            &pc_eph_pub,
        );
        let mut tampered_nonce = server_nonce;
        tampered_nonce[0] ^= 0xff;
        assert!(!verify_ack_proof(
            &ack_proof,
            &pc_to_ios_key,
            &client_nonce,
            &tampered_nonce,
            &ios_eph_pub,
            &pc_eph_pub,
        ));
    }

    #[test]
    fn frame_cipher_rejects_replay_seq0_tamper_and_wrong_direction() {
        let keys = SessionKeys {
            pc_to_ios_key: [0x11; 32],
            ios_to_pc_key: [0x22; 32],
        };
        let mut ios = LanFrameCipher::new(Role::Ios, keys.clone());
        let mut pc = LanFrameCipher::new(Role::Pc, keys);

        let f1 = ios.seal(b"first").unwrap();
        let f2 = ios.seal(b"second").unwrap();
        assert_eq!(ios.send_seq(), 2);

        let (s1, p1) = pc.open(&f1).unwrap();
        assert_eq!(s1, 1);
        assert_eq!(p1, b"first");

        // Replay seq=1 rejected
        assert_eq!(
            pc.open(&f1),
            Err(CryptoError::NonMonotonicSequence {
                expected_gt: 1,
                got: 1,
            })
        );

        // seq=0 rejected
        let mut seq_zero = f2.clone();
        seq_zero[1..9].fill(0);
        assert_eq!(
            pc.open(&seq_zero),
            Err(CryptoError::NonMonotonicSequence {
                expected_gt: 1,
                got: 0,
            })
        );

        // Wrong frame version rejected
        let mut bad_ver = f2.clone();
        bad_ver[0] = 0x02;
        assert_eq!(pc.open(&bad_ver), Err(CryptoError::UnsupportedFrameVersion(0x02)));

        // Too short frame rejected
        assert_eq!(pc.open(&f2[..24]), Err(CryptoError::InvalidFrameLength));

        // Tampered ciphertext rejected without advancing last_recv_seq
        let mut tampered_cipher = f2.clone();
        tampered_cipher[9] ^= 0x01;
        assert_eq!(
            pc.open(&tampered_cipher),
            Err(CryptoError::AuthenticationFailed)
        );
        assert_eq!(pc.last_recv_seq(), 1);

        // Tampered tag rejected without advancing last_recv_seq
        let mut tampered_tag = f2.clone();
        let last = tampered_tag.len() - 1;
        tampered_tag[last] ^= 0x80;
        assert_eq!(
            pc.open(&tampered_tag),
            Err(CryptoError::AuthenticationFailed)
        );
        assert_eq!(pc.last_recv_seq(), 1);

        // Wrong direction (feeding I2PC frame into iOS cipher expecting PC2I) rejected
        assert_eq!(ios.open(&f1), Err(CryptoError::AuthenticationFailed));

        // Valid f2 still succeeds
        let (s2, p2) = pc.open(&f2).unwrap();
        assert_eq!(s2, 2);
        assert_eq!(p2, b"second");
        assert_eq!(pc.last_recv_seq(), 2);
    }
}
