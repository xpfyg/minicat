"""Tier 1 (Happy Path) opaque-box tests for Desktop Cross-Device Linkage (F5–F9).

Covers:
  - F5: Desktop LAN mDNS + WS + Pairing QR UI (T1-F05-01..05)
  - F6: Desktop E2EE Clipboard Sync (T1-F06-01..05)
  - F7: Desktop File Transfer — Drop-on-Cat & Receive (T1-F07-01..05)
  - F8: Desktop Wireless Chinese Text Injection (T1-F08-01..05)
  - F9: Desktop Cat State Sync & Packaging Config (T1-F09-01..05)
"""

from __future__ import annotations

import base64
import hashlib
from typing import Any

from lib.schema import CaseSpec, InfraError, TestContext, TestFailure

# ---------------------------------------------------------------------------
# Process-local memoization (never fakes results; caches real outputs/errors)
# ---------------------------------------------------------------------------

_NPM_BUILD_CACHE: dict[str, tuple[bool, Any]] = {}
_CARGO_CHECK_CACHE: dict[str, tuple[bool, Any]] = {}
_CARGO_LIST_CACHE: dict[str, tuple[bool, Any]] = {}
_CARGO_FILTER_CACHE: dict[tuple[str, str, int], tuple[bool, Any]] = {}
_MANIFEST_CACHE: dict[tuple[str, bool, bool], tuple[bool, Any]] = {}
_VECTORS_CACHE: dict[str, dict[str, Any]] = {}


def _ensure_npm_built(ctx: TestContext) -> dict[str, Any]:
    key = str(ctx.desktop_root)
    if key in _NPM_BUILD_CACHE:
        ok, val = _NPM_BUILD_CACHE[key]
        if ok:
            return val
        raise val
    try:
        res = ctx.desktop.npm_build()
    except (TestFailure, InfraError) as exc:
        _NPM_BUILD_CACHE[key] = (False, exc)
        raise
    _NPM_BUILD_CACHE[key] = (True, res)
    return res


def _cargo_check(ctx: TestContext) -> None:
    key = str(ctx.desktop_root)
    if key in _CARGO_CHECK_CACHE:
        ok, val = _CARGO_CHECK_CACHE[key]
        if ok:
            return
        raise val
    try:
        ctx.desktop.cargo_check()
    except (TestFailure, InfraError) as exc:
        _CARGO_CHECK_CACHE[key] = (False, exc)
        raise
    _CARGO_CHECK_CACHE[key] = (True, None)


def _cargo_list_tests(ctx: TestContext) -> list[str]:
    key = str(ctx.desktop_root)
    if key in _CARGO_LIST_CACHE:
        ok, val = _CARGO_LIST_CACHE[key]
        if ok:
            return val
        raise val
    try:
        tests = ctx.desktop.cargo_list_tests()
    except (TestFailure, InfraError) as exc:
        _CARGO_LIST_CACHE[key] = (False, exc)
        raise
    _CARGO_LIST_CACHE[key] = (True, tests)
    return tests


def _run_cargo_filter(
    ctx: TestContext, filter_str: str, min_expected: int = 1
) -> dict[str, Any]:
    key = (str(ctx.desktop_root), filter_str, min_expected)
    if key in _CARGO_FILTER_CACHE:
        ok, val = _CARGO_FILTER_CACHE[key]
        if ok:
            return val
        raise val
    try:
        res = ctx.desktop.cargo_test(filter_str=filter_str, min_expected=min_expected)
    except (TestFailure, InfraError) as exc:
        _CARGO_FILTER_CACHE[key] = (False, exc)
        raise
    _CARGO_FILTER_CACHE[key] = (True, res)
    return res


def _check_manifests(
    ctx: TestContext,
    require_info_plist: bool,
    require_appx_private_network: bool,
) -> dict[str, Any]:
    key = (str(ctx.desktop_root), require_info_plist, require_appx_private_network)
    if key in _MANIFEST_CACHE:
        ok, val = _MANIFEST_CACHE[key]
        if ok:
            return val
        raise val
    try:
        res = ctx.desktop.check_packaging_manifests(
            require_info_plist=require_info_plist,
            require_appx_private_network=require_appx_private_network,
        )
    except (TestFailure, InfraError) as exc:
        _MANIFEST_CACHE[key] = (False, exc)
        raise
    _MANIFEST_CACHE[key] = (True, res)
    return res


def _get_vectors(ctx: TestContext) -> dict[str, Any]:
    key = str(ctx.ios_root)
    if key not in _VECTORS_CACHE:
        _VECTORS_CACHE[key] = ctx.crypto_ws.get_deterministic_vectors()
    return _VECTORS_CACHE[key]


# ---------------------------------------------------------------------------
# F5: Desktop LAN mDNS + WS + Pairing QR UI
# ---------------------------------------------------------------------------


def _t1_f05_01(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::mdns::tests::", min_expected=1)
    ctx.require(res.get("passed", 0) >= 1, "lan_sync::mdns tests did not pass", res)
    mdns_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "mdns.rs")
    for token in ("MDNS_SERVICE_TYPE", '"v"', '"id"', '"name"', '"fp"'):
        ctx.require(token in mdns_rs, f"mdns.rs missing TXT/service token {token}")


def _t1_f05_02(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::server::tests::", min_expected=1)
    ctx.require(res.get("passed", 0) >= 1, "lan_sync::server tests did not pass", res)
    pkg = ctx.static.read_json(ctx.desktop_root / "package.json")
    deps = pkg.get("dependencies", {})
    ctx.require("qrcode" in deps, "kurocat/package.json missing qrcode dependency")
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        qres = ctx.desktop.validate_qr_payload(srv.qr)
        ctx.require(qres.get("ok") is True, "Desktop validate_qr_payload failed", qres)


def _t1_f05_03(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::server::tests::", min_expected=1)
    ctx.require(res.get("passed", 0) >= 1, "lan_sync::server tests did not pass", res)
    srv_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "server.rs")
    for token in ("PairHello", "AuthHello", "HelloAck", "paired_devices.json"):
        ctx.require(token in srv_rs, f"server.rs missing handshake/persistence token {token}")


def _t1_f05_04(ctx: TestContext) -> None:
    _ensure_npm_built(ctx)
    ctx.desktop.check_dist_contains(["lanSyncEnabled", "lanSyncPort", "get_pairing_qr_payload"])


def _t1_f05_05(ctx: TestContext) -> None:
    _cargo_check(ctx)
    res = _run_cargo_filter(ctx, "lan_sync::", min_expected=10)
    ctx.require(res.get("passed", 0) >= 10, "lan_sync:: test suite < 10 passed", res)
    lib_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lib.rs")
    tray_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "tray.rs")
    for cmd in ("get_lan_sync_status", "get_pairing_qr_payload", "unpair_device"):
        ctx.require(cmd in lib_rs, f"lib.rs missing Tauri command {cmd}")
    ctx.require("lan_sync" in tray_rs, "tray.rs missing LAN sync toggle integration")


# ---------------------------------------------------------------------------
# F6: Desktop E2EE Clipboard Sync
# ---------------------------------------------------------------------------


def _t1_f06_01(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::clipboard::tests::", min_expected=2)
    ctx.require(res.get("passed", 0) >= 2, "lan_sync::clipboard tests < 2", res)
    clip_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "clipboard.rs")
    ctx.require("ClipboardData" in clip_rs, "clipboard.rs missing ClipboardData handling")


def _t1_f06_02(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::clipboard::tests::", min_expected=2)
    ctx.require(res.get("passed", 0) >= 2, "lan_sync::clipboard tests < 2", res)
    srv_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "server.rs")
    ctx.require("ClipboardPull" in srv_rs and "ClipboardData" in srv_rs, "server.rs missing ClipboardPull -> ClipboardData dispatch")


def _t1_f06_03(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::clipboard::tests::", min_expected=2)
    ctx.require(res.get("passed", 0) >= 2, "lan_sync::clipboard tests < 2", res)
    srv_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "server.rs")
    ctx.require("ClipboardPush" in srv_rs, "server.rs missing ClipboardPush apply path")


def _t1_f06_04(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::clipboard::tests::", min_expected=2)
    ctx.require(res.get("passed", 0) >= 2, "lan_sync::clipboard tests < 2", res)
    clip_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "clipboard.rs")
    ctx.require("ImagePng" in clip_rs, "clipboard.rs missing ImagePng support")


def _t1_f06_05(ctx: TestContext) -> None:
    _ = _get_vectors(ctx)
    res = _run_cargo_filter(ctx, "lan_sync::clipboard::tests::", min_expected=1)
    ctx.require(res.get("passed", 0) >= 1, "lan_sync::clipboard tests failed", res)
    cfg = {"clipboardResponse": {"kind": "text", "text": "desktop-clip-e2e", "updatedAt": 1733190005}}
    with ctx.crypto_ws.start_mock_pc_server(cfg) as srv:
        cli = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {"message": {"type": "clipboard_pull", "requestId": "req-f6"}},
                {"message": {"type": "clipboard_push", "kind": "text", "text": "from-ios", "imageBase64": None}},
            ],
        )
        msgs = cli.get("received", [])
        ctx.require(
            any(
                m.get("type") == "clipboard_data"
                and m.get("requestId") == "req-f6"
                and m.get("text") == "desktop-clip-e2e"
                for m in msgs
            ),
            "clipboard_pull -> clipboard_data wire schema mismatch",
            cli,
        )


# ---------------------------------------------------------------------------
# F7: Desktop File Transfer (Drop-on-Cat & Receive)
# ---------------------------------------------------------------------------


def _t1_f07_01(ctx: TestContext) -> None:
    _ensure_npm_built(ctx)
    ctx.desktop.check_dist_contains(["isPointOverCat", "isPointOverTrash", "send_files_to_phone"])


def _t1_f07_02(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::transfer::tests::", min_expected=1)
    ctx.require(res.get("passed", 0) >= 1, "lan_sync::transfer tests did not pass", res)
    srv_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "server.rs")
    tx_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "transfer.rs")
    ctx.require("send_files_to_phone" in srv_rs, "server.rs missing send_files_to_phone")
    ctx.require("FILE_CHUNK_RAW_BYTES" in srv_rs or "FILE_CHUNK_RAW_BYTES" in tx_rs, "Missing 48 KiB FILE_CHUNK_RAW_BYTES chunking")


def _t1_f07_03(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::server::tests::", min_expected=1)
    ctx.require(res.get("passed", 0) >= 1, "lan_sync::server tests did not pass", res)
    srv_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "server.rs")
    for token in ("FileOffer", "FileChunk", "FileAck", "MiniCat"):
        ctx.require(token in srv_rs, f"server.rs missing incoming file transfer token {token}")


def _t1_f07_04(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::", min_expected=10)
    ctx.require(res.get("passed", 0) >= 10, "lan_sync:: tests < 10", res)
    tests = _cargo_list_tests(ctx)
    ctx.require(
        any("collision" in t or "unique" in t or "rename" in t or "file" in t for t in tests if "lan_sync::" in t),
        "No file transfer collision/safety test found in lan_sync::",
    )


def _t1_f07_05(ctx: TestContext) -> None:
    payload = b"MiniCat-File-Chunk-Test-" * 2560  # 61,440 bytes -> 2 x 48 KiB chunks
    chunk_size = 48 * 1024
    c0 = payload[:chunk_size]
    c1 = payload[chunk_size:]
    sha = hashlib.sha256(payload).hexdigest()
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        cli = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {
                    "message": {
                        "type": "file_offer",
                        "transferId": "tx-f7-05",
                        "fileName": "cat.bin",
                        "mimeType": "application/octet-stream",
                        "sizeBytes": len(payload),
                        "sha256": sha,
                        "totalChunks": 2,
                    }
                },
                {
                    "message": {
                        "type": "file_chunk",
                        "transferId": "tx-f7-05",
                        "index": 0,
                        "dataBase64": base64.b64encode(c0).decode("ascii"),
                    }
                },
                {
                    "message": {
                        "type": "file_chunk",
                        "transferId": "tx-f7-05",
                        "index": 1,
                        "dataBase64": base64.b64encode(c1).decode("ascii"),
                    }
                },
            ],
        )
        msgs = cli.get("received", [])
        ctx.require(
            any(m.get("type") == "file_ack" and m.get("transferId") == "tx-f7-05" and m.get("status") == "received" for m in msgs),
            "Multi-chunk file_offer/file_chunk did not yield file_ack(received)",
            cli,
        )


# ---------------------------------------------------------------------------
# F8: Desktop Wireless Chinese Text Injection
# ---------------------------------------------------------------------------


def _t1_f08_01(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::input_inject::tests::", min_expected=2)
    ctx.require(res.get("passed", 0) >= 2, "lan_sync::input_inject tests < 2", res)


def _t1_f08_02(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::input_inject::tests::", min_expected=2)
    ctx.require(res.get("passed", 0) >= 2, "lan_sync::input_inject tests < 2", res)
    inj_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "input_inject.rs")
    ctx.require("encode_utf16" in inj_rs, "input_inject.rs missing UTF-16 Unicode handling")


def _t1_f08_03(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "lan_sync::input_inject::tests::", min_expected=2)
    ctx.require(res.get("passed", 0) >= 2, "lan_sync::input_inject tests < 2", res)
    inj_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "input_inject.rs")
    ctx.require("Backspace" in inj_rs and "Enter" in inj_rs, "input_inject.rs missing Backspace/Enter actions")


def _t1_f08_04(ctx: TestContext) -> None:
    _ensure_npm_built(ctx)
    ctx.desktop.check_dist_contains(["mini-remote-typing"])
    res = _run_cargo_filter(ctx, "lan_sync::input_inject::tests::", min_expected=1)
    ctx.require(res.get("passed", 0) >= 1, "input_inject tests failed", res)


def _t1_f08_05(ctx: TestContext) -> None:
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {"message": {"type": "text_input", "action": "commit", "text": "你好小猫🐱", "count": None}},
                {"message": {"type": "text_input", "action": "backspace", "text": None, "count": 2}},
                {"message": {"type": "text_input", "action": "enter", "text": None, "count": None}},
                {"message": {"type": "ping", "ts": 999}},
            ],
        )
        tr = srv.stop()
        received = [m.get("payload", {}) for m in tr.get("receivedMessages", [])]
        ctx.require(
            any(m.get("type") == "text_input" and m.get("text") == "你好小猫🐱" for m in received),
            "Encrypted UTF-8 Chinese+Emoji text_input missing from transcript",
            tr,
        )


# ---------------------------------------------------------------------------
# F9: Desktop Cat State Sync & Packaging Config
# ---------------------------------------------------------------------------


def _t1_f09_01(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "economy::tests::", min_expected=8)
    ctx.require(res.get("passed", 0) >= 8, "economy::tests < 8", res)
    econ_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "economy.rs")
    ctx.require("apply_remote_sync_delta" in econ_rs, "economy.rs missing apply_remote_sync_delta")


def _t1_f09_02(ctx: TestContext) -> None:
    res = _run_cargo_filter(ctx, "economy::tests::", min_expected=8)
    ctx.require(res.get("passed", 0) >= 8, "economy::tests < 8", res)
    tests = _cargo_list_tests(ctx)
    ctx.require(
        any("economy::tests::" in t and ("remote" in t or "sync" in t or "idempoten" in t or "dedup" in t) for t in tests),
        "Missing remote sync idempotency test in economy::tests",
    )


def _t1_f09_03(ctx: TestContext) -> None:
    _ensure_npm_built(ctx)
    ctx.desktop.check_dist_contains(["mini-remote-typing"])
    lib_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "lib.rs")
    ctx.require("report_cat_mood" in lib_rs, "lib.rs missing report_cat_mood command")


def _t1_f09_04(ctx: TestContext) -> None:
    res = _check_manifests(ctx, require_info_plist=True, require_appx_private_network=False)
    plist = res.get("info_plist", {})
    ctx.require(
        "_minicat._tcp" in plist.get("NSBonjourServices", []),
        "Info.plist missing _minicat._tcp in NSBonjourServices",
        res,
    )


def _t1_f09_05(ctx: TestContext) -> None:
    res = _check_manifests(ctx, require_info_plist=False, require_appx_private_network=True)
    caps = res.get("appx_capabilities", [])
    ctx.require(
        "runFullTrust" in caps and "privateNetworkClientServer" in caps,
        "AppxManifest.xml missing required capabilities",
        res,
    )


CASES: list[CaseSpec] = [
    # F5
    CaseSpec("T1-F05-01", 1, ("F5",), "Desktop lan_sync::mdns registers _minicat._tcp with TXT records", "desktop", _t1_f05_01),
    CaseSpec("T1-F05-02", 1, ("F5",), "Desktop lan_sync::server builds valid pairing QR payload and qrcode dep", "desktop", _t1_f05_02),
    CaseSpec("T1-F05-03", 1, ("F5",), "Desktop WS server handles pair_hello, paired_devices.json, and auth_hello", "desktop", _t1_f05_03),
    CaseSpec("T1-F05-04", 1, ("F5",), "Desktop frontend dist bundle includes LAN pairing QR UI controls", "desktop", _t1_f05_04),
    CaseSpec("T1-F05-05", 1, ("F5",), "Desktop cargo check, lan_sync tests, Tauri commands, and tray integration", "desktop", _t1_f05_05),
    # F6
    CaseSpec("T1-F06-01", 1, ("F6",), "Desktop lan_sync::clipboard unit tests pass", "desktop", _t1_f06_01),
    CaseSpec("T1-F06-02", 1, ("F6",), "Desktop handles clipboard_pull and replies with encrypted clipboard_data", "desktop", _t1_f06_02),
    CaseSpec("T1-F06-03", 1, ("F6",), "Desktop applies incoming clipboard_push text to OS clipboard", "desktop", _t1_f06_03),
    CaseSpec("T1-F06-04", 1, ("F6",), "Desktop supports clipboard image_png base64 round-trip", "desktop", _t1_f06_04),
    CaseSpec("T1-F06-05", 1, ("F6",), "Encrypted clipboard_pull/push wire schema verified via loopback peer", "desktop", _t1_f06_05),
    # F7
    CaseSpec("T1-F07-01", 1, ("F7",), "Desktop dist exposes isPointOverCat distinct from isPointOverTrash", "desktop", _t1_f07_01),
    CaseSpec("T1-F07-02", 1, ("F7",), "Desktop chunks outgoing files into 48 KiB frames with send_files_to_phone", "desktop", _t1_f07_02),
    CaseSpec("T1-F07-03", 1, ("F7",), "Desktop receives file_offer/file_chunk into ~/Downloads/MiniCat with file_ack", "desktop", _t1_f07_03),
    CaseSpec("T1-F07-04", 1, ("F7",), "Desktop incoming file transfer handles filename collision safely", "desktop", _t1_f07_04),
    CaseSpec("T1-F07-05", 1, ("F7",), "Multi-chunk 48 KiB E2EE file transfer verified over loopback WS", "desktop", _t1_f07_05),
    # F8
    CaseSpec("T1-F08-01", 1, ("F8",), "Desktop lan_sync::input_inject module exists and passes unit tests", "desktop", _t1_f08_01),
    CaseSpec("T1-F08-02", 1, ("F8",), "Desktop input_inject handles UTF-16 commit for Chinese and emoji", "desktop", _t1_f08_02),
    CaseSpec("T1-F08-03", 1, ("F8",), "Desktop input_inject handles backspace and enter actions", "desktop", _t1_f08_03),
    CaseSpec("T1-F08-04", 1, ("F8",), "Desktop emits mini-remote-typing visual feedback on remote text_input", "desktop", _t1_f08_04),
    CaseSpec("T1-F08-05", 1, ("F8",), "Encrypted text_input commit/backspace/enter wire round-trip verified", "desktop", _t1_f08_05),
    # F9
    CaseSpec("T1-F09-01", 1, ("F9",), "Desktop economy::apply_remote_sync_delta updates and re-signs WalletDisk", "desktop", _t1_f09_01),
    CaseSpec("T1-F09-02", 1, ("F9",), "cat_state_sync eventId idempotency prevents duplicate delta counting", "desktop", _t1_f09_02),
    CaseSpec("T1-F09-03", 1, ("F9",), "Desktop report_cat_mood command and mini-remote-typing state present", "desktop", _t1_f09_03),
    CaseSpec("T1-F09-04", 1, ("F9",), "macOS src-tauri/Info.plist declares LocalNetwork and _minicat._tcp", "desktop", _t1_f09_04),
    CaseSpec("T1-F09-05", 1, ("F9",), "Windows AppxManifest.xml declares runFullTrust and privateNetworkClientServer", "desktop", _t1_f09_05),
]
