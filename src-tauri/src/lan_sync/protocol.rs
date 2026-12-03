use serde::{Deserialize, Serialize};

pub const PROTOCOL_VERSION: u8 = 1;
pub const FRAME_VERSION: u8 = 0x01;
pub const MDNS_SERVICE_TYPE: &str = "_minicat._tcp";
pub const FILE_CHUNK_RAW_BYTES: usize = 48 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanPairingQRPayload {
    pub v: u8,
    pub device_id: String,
    pub name: String,
    pub hosts: Vec<String>,
    pub port: u16,
    pub pub_key: String,
    pub pair_token: String,
    pub fp: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum HandshakeMessage {
    PairHello {
        v: u8,
        #[serde(rename = "deviceId")]
        device_id: String,
        #[serde(rename = "deviceName")]
        device_name: String,
        #[serde(rename = "staticPub")]
        static_pub: String,
        #[serde(rename = "ephPub")]
        eph_pub: String,
        #[serde(rename = "clientNonce")]
        client_nonce: String,
        proof: String,
    },
    AuthHello {
        v: u8,
        #[serde(rename = "deviceId")]
        device_id: String,
        #[serde(rename = "ephPub")]
        eph_pub: String,
        #[serde(rename = "clientNonce")]
        client_nonce: String,
        proof: String,
    },
    HelloAck {
        v: u8,
        #[serde(rename = "deviceId")]
        device_id: String,
        #[serde(rename = "deviceName")]
        device_name: String,
        #[serde(rename = "ephPub")]
        eph_pub: String,
        #[serde(rename = "serverNonce")]
        server_nonce: String,
        proof: String,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClipboardKind {
    Text,
    ImagePng,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TextInputAction {
    Commit,
    Backspace,
    Enter,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FileAckStatus {
    Received,
    Saved,
    Rejected,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum LanMessage {
    Ping {
        ts: u64,
    },
    Pong {
        ts: u64,
    },
    ClipboardPull {
        #[serde(rename = "requestId")]
        request_id: String,
    },
    ClipboardData {
        #[serde(rename = "requestId", default, skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        kind: ClipboardKind,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
        #[serde(rename = "imageBase64", default, skip_serializing_if = "Option::is_none")]
        image_base64: Option<String>,
        #[serde(rename = "updatedAt")]
        updated_at: u64,
    },
    ClipboardPush {
        kind: ClipboardKind,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
        #[serde(rename = "imageBase64", default, skip_serializing_if = "Option::is_none")]
        image_base64: Option<String>,
    },
    TextInput {
        action: TextInputAction,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        count: Option<u32>,
    },
    FileOffer {
        #[serde(rename = "transferId")]
        transfer_id: String,
        #[serde(rename = "fileName")]
        file_name: String,
        #[serde(rename = "mimeType")]
        mime_type: String,
        #[serde(rename = "sizeBytes")]
        size_bytes: u64,
        sha256: String,
        #[serde(rename = "totalChunks")]
        total_chunks: u32,
    },
    FileChunk {
        #[serde(rename = "transferId")]
        transfer_id: String,
        index: u32,
        #[serde(rename = "dataBase64")]
        data_base64: String,
    },
    FileAck {
        #[serde(rename = "transferId")]
        transfer_id: String,
        status: FileAckStatus,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
    },
    CatStateSync {
        #[serde(rename = "deviceId")]
        device_id: String,
        #[serde(rename = "eventId")]
        event_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mood: Option<String>,
        #[serde(rename = "keystrokesDelta")]
        keystrokes_delta: u32,
        #[serde(rename = "coinsDelta")]
        coins_delta: u32,
        #[serde(rename = "intimacyXpDelta")]
        intimacy_xp_delta: u32,
        #[serde(rename = "totalCoins", default, skip_serializing_if = "Option::is_none")]
        total_coins: Option<u64>,
        #[serde(rename = "intimacyLevel", default, skip_serializing_if = "Option::is_none")]
        intimacy_level: Option<u32>,
        #[serde(rename = "intimacyXp", default, skip_serializing_if = "Option::is_none")]
        intimacy_xp: Option<u64>,
    },
    Unpair {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
    },
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn pairing_qr_payload_roundtrip_uses_camel_case_keys() {
        let payload = LanPairingQRPayload {
            v: PROTOCOL_VERSION,
            device_id: "pc-123".to_string(),
            name: "MacBook Pro".to_string(),
            hosts: vec!["192.168.1.10".to_string(), "macbook.local".to_string()],
            port: 39876,
            pub_key: "AAAA".to_string(),
            pair_token: "BBBB".to_string(),
            fp: "0123456789abcdef".to_string(),
        };

        let json = serde_json::to_string(&payload).expect("serialize QR payload");
        let val: Value = serde_json::from_str(&json).expect("parse QR JSON");
        assert!(val.get("deviceId").is_some());
        assert!(val.get("pubKey").is_some());
        assert!(val.get("pairToken").is_some());

        let decoded: LanPairingQRPayload =
            serde_json::from_str(&json).expect("deserialize QR payload");
        assert_eq!(decoded, payload);
    }

    #[test]
    fn handshake_messages_roundtrip_all_variants() {
        let cases = vec![
            (
                HandshakeMessage::PairHello {
                    v: PROTOCOL_VERSION,
                    device_id: "ios-1".to_string(),
                    device_name: "iPhone".to_string(),
                    static_pub: "AAAA".to_string(),
                    eph_pub: "BBBB".to_string(),
                    client_nonce: "CCCC".to_string(),
                    proof: "DDDD".to_string(),
                },
                "pair_hello",
            ),
            (
                HandshakeMessage::AuthHello {
                    v: PROTOCOL_VERSION,
                    device_id: "ios-1".to_string(),
                    eph_pub: "BBBB".to_string(),
                    client_nonce: "CCCC".to_string(),
                    proof: "EEEE".to_string(),
                },
                "auth_hello",
            ),
            (
                HandshakeMessage::HelloAck {
                    v: PROTOCOL_VERSION,
                    device_id: "pc-1".to_string(),
                    device_name: "Mac".to_string(),
                    eph_pub: "FFFF".to_string(),
                    server_nonce: "GGGG".to_string(),
                    proof: "HHHH".to_string(),
                },
                "hello_ack",
            ),
        ];

        for (msg, expected_type) in cases {
            let json = serde_json::to_string(&msg).expect("serialize handshake");
            let val: Value = serde_json::from_str(&json).expect("parse handshake json");
            assert_eq!(
                val.get("type").and_then(|v| v.as_str()),
                Some(expected_type)
            );
            let decoded: HandshakeMessage =
                serde_json::from_str(&json).expect("deserialize handshake");
            assert_eq!(decoded, msg);
        }
    }

    #[test]
    fn lan_message_roundtrip_all_eleven_variants() {
        let cases = vec![
            (LanMessage::Ping { ts: 1700000000000 }, "ping"),
            (LanMessage::Pong { ts: 1700000000001 }, "pong"),
            (
                LanMessage::ClipboardPull {
                    request_id: "req-1".to_string(),
                },
                "clipboard_pull",
            ),
            (
                LanMessage::ClipboardData {
                    request_id: Some("req-1".to_string()),
                    kind: ClipboardKind::Text,
                    text: Some("hello".to_string()),
                    image_base64: None,
                    updated_at: 42,
                },
                "clipboard_data",
            ),
            (
                LanMessage::ClipboardPush {
                    kind: ClipboardKind::ImagePng,
                    text: None,
                    image_base64: Some("iVBORw0KGgo=".to_string()),
                },
                "clipboard_push",
            ),
            (
                LanMessage::TextInput {
                    action: TextInputAction::Commit,
                    text: Some("你好喵🐱".to_string()),
                    count: None,
                },
                "text_input",
            ),
            (
                LanMessage::FileOffer {
                    transfer_id: "tx-1".to_string(),
                    file_name: "cat.png".to_string(),
                    mime_type: "image/png".to_string(),
                    size_bytes: 1234,
                    sha256: "deadbeef".to_string(),
                    total_chunks: 1,
                },
                "file_offer",
            ),
            (
                LanMessage::FileChunk {
                    transfer_id: "tx-1".to_string(),
                    index: 0,
                    data_base64: "AQID".to_string(),
                },
                "file_chunk",
            ),
            (
                LanMessage::FileAck {
                    transfer_id: "tx-1".to_string(),
                    status: FileAckStatus::Saved,
                    reason: None,
                },
                "file_ack",
            ),
            (
                LanMessage::CatStateSync {
                    device_id: "ios-1".to_string(),
                    event_id: "ev-1".to_string(),
                    mood: Some("happy".to_string()),
                    keystrokes_delta: 12,
                    coins_delta: 2,
                    intimacy_xp_delta: 5,
                    total_coins: Some(100),
                    intimacy_level: Some(3),
                    intimacy_xp: Some(250),
                },
                "cat_state_sync",
            ),
            (
                LanMessage::Unpair {
                    reason: Some("user_disabled".to_string()),
                },
                "unpair",
            ),
        ];

        assert_eq!(cases.len(), 11);

        for (msg, expected_type) in cases {
            let json = serde_json::to_string(&msg).expect("serialize LanMessage");
            let val: Value = serde_json::from_str(&json).expect("parse LanMessage json");
            assert_eq!(
                val.get("type").and_then(|v| v.as_str()),
                Some(expected_type)
            );
            let decoded: LanMessage = serde_json::from_str(&json).expect("deserialize LanMessage");
            assert_eq!(decoded, msg);
        }
    }

    #[test]
    fn golden_plaintext_json_matches_expected_wire_bytes() {
        let ping_json = serde_json::to_string(&LanMessage::Ping { ts: 1700000000000 }).unwrap();
        assert_eq!(ping_json, r#"{"type":"ping","ts":1700000000000}"#);

        let text_json = serde_json::to_string(&LanMessage::TextInput {
            action: TextInputAction::Commit,
            text: Some("你好喵🐱".to_string()),
            count: None,
        })
        .unwrap();
        assert_eq!(
            text_json,
            r#"{"type":"text_input","action":"commit","text":"你好喵🐱"}"#
        );
    }
}
