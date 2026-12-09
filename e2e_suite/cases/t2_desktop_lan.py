"""Tier 2 (Boundary / Corner / Negative) E2E cases for Desktop LAN Linkage (F5–F9)."""

from __future__ import annotations

import base64
import hashlib
from typing import Any

from lib.schema import CaseSpec, TestContext, TestFailure

# ---------------------------------------------------------------------------
# Process-local memoization helpers (no fake passes; failures re-raised)
# ---------------------------------------------------------------------------

_NPM_BUILD_CACHE: dict[str, Any] = {}
_CARGO_CHECK_CACHE: dict[str, Any] = {}
_CARGO_LIST_CACHE: dict[str, Any] = {}
_CARGO_TEST_CACHE: dict[tuple[str, str, int], Any] = {}
_MANIFEST_CACHE: dict[tuple[str, bool, bool], Any] = {}


def _memo_npm_build(ctx: TestContext) -> dict[str, Any]:
    key = str(ctx.desktop_root)
    if key in _NPM_BUILD_CACHE:
        val = _NPM_BUILD_CACHE[key]
        if isinstance(val, BaseException):
            raise val
        return val
    try:
        res = ctx.desktop.npm_build()
        _NPM_BUILD_CACHE[key] = res
        return res
    except TestFailure as tf:
        _NPM_BUILD_CACHE[key] = tf
        raise


def _memo_cargo_check(ctx: TestContext) -> None:
    key = str(ctx.desktop_root)
    if key in _CARGO_CHECK_CACHE:
        val = _CARGO_CHECK_CACHE[key]
        if isinstance(val, BaseException):
            raise val
        return
    try:
        ctx.desktop.cargo_check()
        _CARGO_CHECK_CACHE[key] = True
    except TestFailure as tf:
        _CARGO_CHECK_CACHE[key] = tf
        raise


def _memo_cargo_list_tests(ctx: TestContext) -> list[str]:
    key = str(ctx.desktop_root)
    if key in _CARGO_LIST_CACHE:
        val = _CARGO_LIST_CACHE[key]
        if isinstance(val, BaseException):
            raise val
        return val
    try:
        res = ctx.desktop.cargo_list_tests()
        _CARGO_LIST_CACHE[key] = res
        return res
    except TestFailure as tf:
        _CARGO_LIST_CACHE[key] = tf
        raise


def _memo_cargo_test(
    ctx: TestContext, filter_str: str, min_expected: int = 1
) -> dict[str, Any]:
    key = (str(ctx.desktop_root), filter_str, min_expected)
    if key in _CARGO_TEST_CACHE:
        val = _CARGO_TEST_CACHE[key]
        if isinstance(val, BaseException):
            raise val
        return val
    try:
        res = ctx.desktop.cargo_test(filter_str=filter_str, min_expected=min_expected)
        _CARGO_TEST_CACHE[key] = res
        return res
    except TestFailure as tf:
        _CARGO_TEST_CACHE[key] = tf
        raise


def _memo_manifests(
    ctx: TestContext,
    *,
    require_info_plist: bool,
    require_appx_private_network: bool,
) -> dict[str, Any]:
    key = (str(ctx.desktop_root), require_info_plist, require_appx_private_network)
    if key in _MANIFEST_CACHE:
        val = _MANIFEST_CACHE[key]
        if isinstance(val, BaseException):
            raise val
        return val
    try:
        res = ctx.desktop.check_packaging_manifests(
            require_info_plist=require_info_plist,
            require_appx_private_network=require_appx_private_network,
        )
        _MANIFEST_CACHE[key] = res
        return res
    except TestFailure as tf:
        _MANIFEST_CACHE[key] = tf
        raise


def _find_exact_rust_tests(
    ctx: TestContext,
    module_prefix: str,
    keywords: tuple[str, ...],
) -> list[str]:
    all_tests = _memo_cargo_list_tests(ctx)
    return [
        t
        for t in all_tests
        if t.startswith(module_prefix) and any(kw in t for kw in keywords)
    ]


# ---------------------------------------------------------------------------
# F5: Desktop LAN mDNS + WS + Pairing QR UI (T2-F05-01 .. T2-F05-05)
# ---------------------------------------------------------------------------


def _t2_f05_01(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::server::tests::ws_pairing_e2ee_roundtrip_security_rejections_and_kill_switch",
        min_expected=1,
    )
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        probe = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            options={"badPairToken": True, "expectClose": True},
        )
        closed = probe.get("closedEvent") or {}
        ctx.require(
            closed.get("code") == 1008,
            f"Expected WS close 1008 on invalid pairToken, got {probe}",
        )
        tr = srv.stop()
        ctx.require(
            any(ev.get("reason") == "bad_pair_proof" for ev in tr.get("rejectedEvents", [])),
            f"Expected bad_pair_proof in server transcript: {tr}",
        )

    vectors = ctx.crypto_ws.get_deterministic_vectors()
    bad_qr_cases = [
        {
            "v": 1,
            "deviceId": "pc-1",
            "name": "PC",
            "hosts": ["127.0.0.1"],
            "port": 48721,
            "pubKey": vectors["pcStaticPubBase64"],
            "pairToken": vectors["pairTokenBase64"],
            "fp": "0000000000000000",
        },
        {
            "v": 1,
            "deviceId": "pc-1",
            "name": "PC",
            "hosts": ["127.0.0.1"],
            "port": 0,
            "pubKey": vectors["pcStaticPubBase64"],
            "pairToken": vectors["pairTokenBase64"],
            "fp": vectors["fp"],
        },
        {
            "v": 1,
            "deviceId": "pc-1",
            "name": "PC",
            "hosts": ["127.0.0.1"],
            "port": 48721,
            "pubKey": "AAAA",
            "pairToken": vectors["pairTokenBase64"],
            "fp": vectors["fp"],
        },
    ]
    for bad in bad_qr_cases:
        rejected = False
        try:
            ctx.desktop.validate_qr_payload(bad)
        except TestFailure:
            rejected = True
        ctx.require(rejected, f"Invalid QR payload unexpectedly accepted: {bad}")


def _t2_f05_02(ctx: TestContext) -> None:
    vectors = ctx.crypto_ws.get_deterministic_vectors()
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        unpaired_probe = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            options={
                "handshakeMode": "auth_hello",
                "iosDeviceId": "ios-unknown-unpaired",
                "iosStaticPrivBase64": vectors["iosStaticPrivBase64"],
                "expectClose": True,
            },
        )
        ctx.require(
            (unpaired_probe.get("closedEvent") or {}).get("code") == 1008,
            f"Expected 1008 for unknown auth_hello: {unpaired_probe}",
        )
        paired = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[{"message": {"type": "unpair", "reason": "user_unpaired"}}],
            options={
                "iosDeviceId": "ios-retest-unpair",
                "iosStaticPrivBase64": vectors["iosStaticPrivBase64"],
                "waitForResponses": 0,
                "expectClose": True,
            },
        )
        post_unpair = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            options={
                "handshakeMode": "auth_hello",
                "iosDeviceId": "ios-retest-unpair",
                "iosStaticPrivBase64": vectors["iosStaticPrivBase64"],
                "expectClose": True,
            },
        )
        ctx.require(
            (post_unpair.get("closedEvent") or {}).get("code") == 1008,
            f"Expected 1008 for post-unpair auth_hello: {post_unpair} (paired={paired})",
        )

    matches = _find_exact_rust_tests(
        ctx,
        "lan_sync::server::tests::",
        ("unpair", "unpaired", "unknown_paired", "auth_hello_reject"),
    )
    ctx.require(
        len(matches) >= 1,
        "Missing dedicated Rust test for unknown/unpaired auth_hello & post-unpair reconnect in lan_sync::server",
        {"server_tests": _find_exact_rust_tests(ctx, "lan_sync::server::tests::", ("",))},
    )
    for test_name in matches:
        _memo_cargo_test(ctx, test_name, min_expected=1)


def _t2_f05_03(ctx: TestContext) -> None:
    test_file = ctx.desktop_root / "tests" / "lanLinkage.test.ts"
    ctx.require(test_file.exists(), f"Missing TypeScript test file: {test_file}")
    ctx.desktop.run_node_tests([test_file])

    matches = _find_exact_rust_tests(
        ctx,
        "lan_sync::server::tests::",
        ("token_expir", "token_rotat", "stale_token", "force_refresh", "pair_token"),
    )
    ctx.require(
        len(matches) >= 1,
        "Missing dedicated Rust test for QR pairToken rotation/expiry invalidating stale token in lan_sync::server",
        {"server_tests": _find_exact_rust_tests(ctx, "lan_sync::server::tests::", ("",))},
    )
    for test_name in matches:
        _memo_cargo_test(ctx, test_name, min_expected=1)


def _t2_f05_04(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "config::tests::legacy_settings_json_deserializes_with_lan_sync_disabled_by_default",
        min_expected=1,
    )
    _memo_cargo_test(
        ctx,
        "lan_sync::server::tests::ws_pairing_e2ee_roundtrip_security_rejections_and_kill_switch",
        min_expected=1,
    )
    mdns_teardown = _find_exact_rust_tests(
        ctx,
        "lan_sync::",
        ("mdns_stop", "mdns_teardown", "mdns_shutdown", "stop_services", "teardown_mdns"),
    )
    ctx.require(
        len(mdns_teardown) >= 1,
        "Missing dedicated Rust test for mDNS / LanSyncManager kill-switch teardown in lan_sync::",
        {"mdns_tests": _find_exact_rust_tests(ctx, "lan_sync::mdns::tests::", ("",))},
    )
    for test_name in mdns_teardown:
        _memo_cargo_test(ctx, test_name, min_expected=1)


def _t2_f05_05(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "config::tests::normalize_device_name_trims_truncates_and_falls_back",
        min_expected=1,
    )
    _memo_cargo_test(
        ctx,
        "config::tests::parse_settings_json_normalizes_device_name_and_scale",
        min_expected=1,
    )
    _memo_cargo_test(
        ctx,
        "lan_sync::mdns::tests::sanitize_instance_name_respects_63_byte_limit_and_fallback",
        min_expected=1,
    )


# ---------------------------------------------------------------------------
# F6: Desktop E2EE Clipboard Sync (T2-F06-01 .. T2-F06-05)
# ---------------------------------------------------------------------------


def _t2_f06_01(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::clipboard::tests::password_privacy_active_suppresses_clipboard_pull_and_clears_cache",
        min_expected=1,
    )
    _memo_cargo_test(
        ctx,
        "lan_sync::clipboard::tests::empty_or_ineligible_state_clears_cached_clipboard",
        min_expected=1,
    )
    clip_rs = ctx.static.read_text(
        ctx.desktop_root / "src-tauri" / "src" / "lan_sync" / "clipboard.rs"
    )
    ctx.require(
        "is_password_privacy_active" in clip_rs,
        "clipboard.rs missing is_password_privacy_active guard",
    )


def _t2_f06_02(ctx: TestContext) -> None:
    matches = _find_exact_rust_tests(
        ctx,
        "lan_sync::clipboard::tests::",
        ("concealed", "transient", "pasteboard_marker", "autogenerated"),
    )
    ctx.require(
        len(matches) >= 1,
        "Missing dedicated Rust unit test for concealed & transient pasteboard marker skipping in lan_sync::clipboard",
        {"clipboard_tests": _find_exact_rust_tests(ctx, "lan_sync::clipboard::tests::", ("",))},
    )
    for test_name in matches:
        _memo_cargo_test(ctx, test_name, min_expected=1)


def _t2_f06_03(ctx: TestContext) -> None:
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        wire = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {"message": {"type": "clipboard_push", "kind": "text", "text": None, "imageBase64": None}},
                {"message": {"type": "clipboard_push", "kind": "image_png", "text": None, "imageBase64": "not-valid-base64!"}},
                {"message": {"type": "ping", "ts": 603}},
            ],
            options={"waitForResponses": 1},
        )
        ctx.require(
            any(m.get("type") == "pong" and m.get("ts") == 603 for m in wire.get("received", [])),
            f"WS peer did not stay alive after malformed clipboard_push wire frames: {wire}",
        )

    matches = _find_exact_rust_tests(
        ctx,
        "lan_sync::",
        ("malformed_clipboard", "apply_remote_push", "invalid_clipboard", "clipboard_push_reject"),
    )
    ctx.require(
        len(matches) >= 1,
        "Missing dedicated Rust unit/integration test for malformed clipboard_push payload handling in lan_sync::clipboard",
        {"clipboard_tests": _find_exact_rust_tests(ctx, "lan_sync::clipboard::tests::", ("",))},
    )
    for test_name in matches:
        _memo_cargo_test(ctx, test_name, min_expected=1)


def _t2_f06_04(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::clipboard::tests::png_rgba_roundtrip_and_bounds_checks",
        min_expected=1,
    )
    oversized_text = "X" * (512 * 1024 + 64)
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        wire = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {"message": {"type": "clipboard_push", "kind": "text", "text": "", "imageBase64": None}},
                {"message": {"type": "clipboard_push", "kind": "text", "text": oversized_text, "imageBase64": None}},
                {"message": {"type": "ping", "ts": 604}},
            ],
            options={"waitForResponses": 1},
        )
        ctx.require(
            any(m.get("type") == "pong" and m.get("ts") == 604 for m in wire.get("received", [])),
            f"Expected pong after empty/oversized clipboard_push wire probes: {wire}",
        )


def _t2_f06_05(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::server::tests::ws_pairing_e2ee_roundtrip_security_rejections_and_kill_switch",
        min_expected=1,
    )
    with ctx.crypto_ws.start_mock_pc_server(
        {"clipboardResponse": {"kind": "text", "text": "中文剪贴板🐱", "updatedAt": 1733190123}}
    ) as srv:
        res = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {"message": {"type": "clipboard_pull", "requestId": "req-t2-f06"}},
                {"message": {"type": "clipboard_push", "kind": "text", "text": "push-back", "imageBase64": None}},
            ],
            options={"waitForResponses": 1},
        )
        recv = res.get("received", [])
        ctx.require(
            len(recv) >= 1
            and recv[0].get("type") == "clipboard_data"
            and recv[0].get("requestId") == "req-t2-f06"
            and recv[0].get("text") == "中文剪贴板🐱",
            f"Unexpected clipboard_data wire response: {res}",
        )


# ---------------------------------------------------------------------------
# F7: Desktop File Transfer — Drop-on-Cat & Receive (T2-F07-01 .. T2-F07-05)
# ---------------------------------------------------------------------------


def _t2_f07_01(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::transfer::tests::sanitize_file_name_blocks_traversal_and_windows_reserved_names",
        min_expected=1,
    )
    evil_payload = b"traversal-check"
    evil_sha = hashlib.sha256(evil_payload).hexdigest()
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        res = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {
                    "message": {
                        "type": "file_offer",
                        "transferId": "tx-traversal-1",
                        "fileName": "../../etc/passwd",
                        "mimeType": "text/plain",
                        "sizeBytes": len(evil_payload),
                        "sha256": evil_sha,
                        "totalChunks": 1,
                    }
                },
                {
                    "message": {
                        "type": "file_chunk",
                        "transferId": "tx-traversal-1",
                        "index": 0,
                        "dataBase64": base64.b64encode(evil_payload).decode("ascii"),
                    }
                },
            ],
            options={"waitForResponses": 1},
        )
        tr = srv.stop()
        offers = [
            m.get("payload", {})
            for m in tr.get("receivedMessages", [])
            if m.get("payload", {}).get("type") == "file_offer"
        ]
        ctx.require(
            len(offers) == 1 and offers[0].get("fileName") == "../../etc/passwd",
            f"Traversal wire probe failed: res={res}, tr={tr}",
        )


def _t2_f07_02(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::transfer::tests::receiver_assembles_chunks_handles_collisions_and_cleans_part_on_corruption",
        min_expected=1,
    )
    payload = b"hello-corrupt-sha"
    wrong_sha = "0" * 64
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        res = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {
                    "message": {
                        "type": "file_offer",
                        "transferId": "tx-bad-sha",
                        "fileName": "bad.bin",
                        "mimeType": "application/octet-stream",
                        "sizeBytes": len(payload),
                        "sha256": wrong_sha,
                        "totalChunks": 1,
                    }
                },
                {
                    "message": {
                        "type": "file_chunk",
                        "transferId": "tx-bad-sha",
                        "index": 0,
                        "dataBase64": base64.b64encode(payload).decode("ascii"),
                    }
                },
            ],
            options={"waitForResponses": 1},
        )
        ack = (res.get("received") or [{}])[0]
        ctx.require(
            ack.get("type") == "file_ack" and ack.get("status") in ("error", "rejected"),
            f"Expected file_ack error/rejected on SHA mismatch, got {ack}",
        )


def _t2_f07_03(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::transfer::tests::receiver_assembles_chunks_handles_collisions_and_cleans_part_on_corruption",
        min_expected=1,
    )
    c0 = b"chunk-zero"
    c1 = b"chunk-one"
    full_sha = hashlib.sha256(c0 + c1).hexdigest()
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        res = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {
                    "message": {
                        "type": "file_chunk",
                        "transferId": "unknown-tx-99",
                        "index": 0,
                        "dataBase64": base64.b64encode(b"abc").decode("ascii"),
                    }
                },
                {
                    "message": {
                        "type": "file_offer",
                        "transferId": "tx-ooo-1",
                        "fileName": "ooo.bin",
                        "mimeType": "application/octet-stream",
                        "sizeBytes": len(c0) + len(c1),
                        "sha256": full_sha,
                        "totalChunks": 2,
                    }
                },
                {
                    "message": {
                        "type": "file_chunk",
                        "transferId": "tx-ooo-1",
                        "index": 1,
                        "dataBase64": base64.b64encode(c1).decode("ascii"),
                    }
                },
                {
                    "message": {
                        "type": "file_chunk",
                        "transferId": "tx-ooo-1",
                        "index": 1,
                        "dataBase64": base64.b64encode(c1).decode("ascii"),
                    }
                },
            ],
            options={"waitForResponses": 1},
        )
        ack = (res.get("received") or [{}])[0]
        ctx.require(
            ack.get("type") == "file_ack" and ack.get("status") == "error",
            f"Expected file_ack error on unknown transferId, got {ack}",
        )


def _t2_f07_04(ctx: TestContext) -> None:
    empty_sha = hashlib.sha256(b"").hexdigest()
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        wire = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {
                    "message": {
                        "type": "file_offer",
                        "transferId": "tx-zero-byte",
                        "fileName": "empty.txt",
                        "mimeType": "text/plain",
                        "sizeBytes": 0,
                        "sha256": empty_sha,
                        "totalChunks": 0,
                    }
                },
                {"message": {"type": "ping", "ts": 704}},
            ],
            options={"waitForResponses": 1},
        )
        ctx.require(
            any(m.get("type") == "pong" and m.get("ts") == 704 for m in wire.get("received", [])),
            f"Zero-byte file_offer wire probe failed: {wire}",
        )

    matches = _find_exact_rust_tests(
        ctx,
        "lan_sync::",
        ("zero_byte", "empty_file", "max_file", "100mib", "size_limit", "exceeds"),
    )
    ctx.require(
        len(matches) >= 1,
        "Missing dedicated Rust unit/integration test for zero-byte & >100 MiB file transfer size limits in lan_sync::transfer",
        {"transfer_tests": _find_exact_rust_tests(ctx, "lan_sync::transfer::tests::", ("",))},
    )
    for test_name in matches:
        _memo_cargo_test(ctx, test_name, min_expected=1)


def _t2_f07_05(ctx: TestContext) -> None:
    _memo_npm_build(ctx)
    ctx.desktop.check_dist_contains(["isPointOverCat", "isPointOverTrash", "send_files_to_phone"])
    test_file = ctx.desktop_root / "tests" / "lanLinkage.test.ts"
    ctx.require(test_file.exists(), f"Missing TypeScript test file: {test_file}")
    ctx.desktop.run_node_tests([test_file])
    _memo_cargo_test(
        ctx,
        "lan_sync::transfer::tests::sanitize_file_name_blocks_traversal_and_windows_reserved_names",
        min_expected=1,
    )


# ---------------------------------------------------------------------------
# F8: Desktop Wireless Chinese Text Injection (T2-F08-01 .. T2-F08-05)
# ---------------------------------------------------------------------------


def _t2_f08_01(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::input_inject::tests::inject_text_input_rejects_when_password_privacy_active",
        min_expected=1,
    )


def _t2_f08_02(ctx: TestContext) -> None:
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        wire = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {"message": {"type": "text_input", "action": "commit", "text": None, "count": None}},
                {"message": {"type": "text_input", "action": "commit", "text": "", "count": None}},
                {"message": {"type": "ping", "ts": 802}},
            ],
            options={"waitForResponses": 1},
        )
        ctx.require(
            any(m.get("type") == "pong" and m.get("ts") == 802 for m in wire.get("received", [])),
            f"Empty/None commit wire probe failed: {wire}",
        )

    matches = _find_exact_rust_tests(
        ctx,
        "lan_sync::input_inject::tests::",
        ("empty_commit", "commit_empty", "empty_text", "noop"),
    )
    ctx.require(
        len(matches) >= 1,
        "Missing dedicated Rust unit test for empty/None text_input commit no-op in lan_sync::input_inject",
        {"input_inject_tests": _find_exact_rust_tests(ctx, "lan_sync::input_inject::tests::", ("",))},
    )
    for test_name in matches:
        _memo_cargo_test(ctx, test_name, min_expected=1)


def _t2_f08_03(ctx: TestContext) -> None:
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        wire = ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {"message": {"type": "text_input", "action": "backspace", "text": None, "count": 0}},
                {"message": {"type": "text_input", "action": "backspace", "text": None, "count": None}},
                {"message": {"type": "text_input", "action": "backspace", "text": None, "count": 4294967295}},
                {"message": {"type": "ping", "ts": 803}},
            ],
            options={"waitForResponses": 1},
        )
        ctx.require(
            any(m.get("type") == "pong" and m.get("ts") == 803 for m in wire.get("received", [])),
            f"Backspace boundary wire probe failed: {wire}",
        )

    matches = _find_exact_rust_tests(
        ctx,
        "lan_sync::input_inject::tests::",
        ("backspace", "clamp", "count_bounds"),
    )
    ctx.require(
        len(matches) >= 1,
        "Missing dedicated Rust unit test for backspace count=0/None/u32::MAX clamping in lan_sync::input_inject",
        {"input_inject_tests": _find_exact_rust_tests(ctx, "lan_sync::input_inject::tests::", ("",))},
    )
    for test_name in matches:
        _memo_cargo_test(ctx, test_name, min_expected=1)


def _t2_f08_04(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::input_inject::tests::chunk_utf16_surrogate_safe_keeps_emoji_pairs_intact",
        min_expected=1,
    )


def _t2_f08_05(ctx: TestContext) -> None:
    matches = _find_exact_rust_tests(
        ctx,
        "lan_sync::",
        ("text_input_ignored", "text_input_disabled", "text_input_paused", "paused_ignores_text"),
    )
    ctx.require(
        len(matches) >= 1,
        "Missing dedicated Rust test verifying remote text_input is ignored when lan_sync_enabled=false or paused",
        {
            "server_tests": _find_exact_rust_tests(ctx, "lan_sync::server::tests::", ("",)),
            "input_inject_tests": _find_exact_rust_tests(ctx, "lan_sync::input_inject::tests::", ("",)),
        },
    )
    for test_name in matches:
        _memo_cargo_test(ctx, test_name, min_expected=1)


# ---------------------------------------------------------------------------
# F9: Desktop Cat State Sync & Packaging Config (T2-F09-01 .. T2-F09-05)
# ---------------------------------------------------------------------------


def _t2_f09_01(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "economy::tests::starter_wallet_signature_and_v1_v2_migration",
        min_expected=1,
    )
    _memo_cargo_test(
        ctx,
        "economy::tests::remote_sync_delta_is_idempotent_bounded_and_resigns_wallet",
        min_expected=1,
    )
    econ_rs = ctx.static.read_text(ctx.desktop_root / "src-tauri" / "src" / "economy.rs")
    ctx.require(
        "!w.verify_sig()" in econ_rs and "compute_sig()" in econ_rs,
        "economy.rs missing WalletDisk tamper verification or re-signing",
    )


def _t2_f09_02(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "economy::tests::remote_sync_delta_is_idempotent_bounded_and_resigns_wallet",
        min_expected=1,
    )
    u32_max = 4294967295
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[
                {
                    "message": {
                        "type": "cat_state_sync",
                        "deviceId": "ios-u32max",
                        "eventId": "ev-u32max",
                        "mood": "happy",
                        "keystrokesDelta": u32_max,
                        "coinsDelta": u32_max,
                        "intimacyXpDelta": u32_max,
                    }
                },
                {"message": {"type": "ping", "ts": 902}},
            ],
            options={"waitForResponses": 1},
        )
        tr = srv.stop()
        sync_msgs = [
            m.get("payload", {})
            for m in tr.get("receivedMessages", [])
            if m.get("payload", {}).get("type") == "cat_state_sync"
        ]
        ctx.require(
            len(sync_msgs) == 1
            and sync_msgs[0].get("keystrokesDelta") == u32_max
            and sync_msgs[0].get("coinsDelta") == u32_max,
            f"u32::MAX cat_state_sync wire round-trip failed: {tr}",
        )


def _t2_f09_03(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "economy::tests::remote_sync_delta_is_idempotent_bounded_and_resigns_wallet",
        min_expected=1,
    )
    matches = _find_exact_rust_tests(
        ctx,
        "economy::tests::",
        ("empty_event", "empty_id", "blank_event", "rejects_empty"),
    )
    ctx.require(
        len(matches) >= 1,
        "Missing dedicated Rust unit test for empty eventId rejection in economy::tests",
        {"economy_tests": _find_exact_rust_tests(ctx, "economy::tests::", ("",))},
    )
    for test_name in matches:
        _memo_cargo_test(ctx, test_name, min_expected=1)


def _t2_f09_04(ctx: TestContext) -> None:
    _memo_cargo_test(
        ctx,
        "lan_sync::protocol::tests::lan_message_roundtrip_all_eleven_variants",
        min_expected=1,
    )
    _memo_cargo_test(
        ctx,
        "lan_sync::protocol::tests::golden_plaintext_json_matches_expected_wire_bytes",
        min_expected=1,
    )
    msg = {
        "type": "cat_state_sync",
        "deviceId": "ios-t2-01",
        "eventId": "ev-t2-09",
        "mood": "happy",
        "keystrokesDelta": 10,
        "coinsDelta": 2,
        "intimacyXpDelta": 5,
        "totalCoins": 42,
        "intimacyLevel": 2,
        "intimacyXp": 55,
    }
    with ctx.crypto_ws.start_mock_pc_server() as srv:
        ctx.crypto_ws.run_client_probe(
            srv.url,
            srv.qr,
            actions=[{"message": msg}, {"message": {"type": "ping", "ts": 1}}],
            options={"waitForResponses": 1},
        )
        t = srv.stop()
        sync_msgs = [
            m.get("payload", {})
            for m in t.get("receivedMessages", [])
            if m.get("payload", {}).get("type") == "cat_state_sync"
        ]
        ctx.require(len(sync_msgs) == 1, f"Expected 1 cat_state_sync message, got {t}")
        allowed = {
            "type",
            "deviceId",
            "eventId",
            "mood",
            "keystrokesDelta",
            "coinsDelta",
            "intimacyXpDelta",
            "totalCoins",
            "intimacyLevel",
            "intimacyXp",
        }
        keys = set(sync_msgs[0].keys())
        ctx.require(
            keys.issubset(allowed)
            and not any(k in keys for k in ("text", "typedText", "clipboard", "content")),
            f"Unexpected keys in cat_state_sync payload: {keys}",
        )


def _t2_f09_05(ctx: TestContext) -> None:
    _memo_cargo_check(ctx)
    info = _memo_manifests(
        ctx, require_info_plist=True, require_appx_private_network=True
    )
    windows = info.get("windows", [])
    cap_windows = info.get("capability_windows", [])
    ctx.require(
        "main" in windows,
        f"tauri.conf.json must define 'main' window, got {windows}",
    )
    ctx.require(
        "main" in cap_windows and "shop" in cap_windows,
        f"capabilities/default.json must cover 'main' and 'shop', got {cap_windows}",
    )


CASES: list[CaseSpec] = [
    # F5
    CaseSpec("T2-F05-01", 2, ("F5",), "Desktop WS rejects invalid pairToken & malformed QR payloads", "desktop", _t2_f05_01),
    CaseSpec("T2-F05-02", 2, ("F5",), "Desktop WS rejects unknown/unpaired auth_hello & post-unpair reconnect", "desktop", _t2_f05_02),
    CaseSpec("T2-F05-03", 2, ("F5",), "Desktop QR pairToken rotation/expiry invalidates stale token", "desktop", _t2_f05_03),
    CaseSpec("T2-F05-04", 2, ("F5",), "Desktop kill switch tears down WS/mDNS cleanly and port=0 binds safely", "desktop", _t2_f05_04),
    CaseSpec("T2-F05-05", 2, ("F5",), "Desktop device name & mDNS 63-byte UTF-8 boundary sanitization", "desktop", _t2_f05_05),
    # F6
    CaseSpec("T2-F06-01", 2, ("F6",), "PASSWORD_PRIVACY_ACTIVE=true suppresses desktop clipboard push/pull", "desktop", _t2_f06_01),
    CaseSpec("T2-F06-02", 2, ("F6",), "Concealed & transient pasteboard markers skipped on desktop", "desktop", _t2_f06_02),
    CaseSpec("T2-F06-03", 2, ("F6",), "Malformed clipboard_push text/image payload handled without panic", "desktop", _t2_f06_03),
    CaseSpec("T2-F06-04", 2, ("F6",), "Empty and oversized clipboard payload bounds enforced", "desktop", _t2_f06_04),
    CaseSpec("T2-F06-05", 2, ("F6",), "Encrypted clipboard_pull/data/push wire round-trip & server dispatch", "desktop", _t2_f06_05),
    # F7
    CaseSpec("T2-F07-01", 2, ("F7",), "Desktop file receive rejects path-traversal filenames", "desktop", _t2_f07_01),
    CaseSpec("T2-F07-02", 2, ("F7",), "Desktop file receive rejects SHA-256 & sizeBytes mismatch", "desktop", _t2_f07_02),
    CaseSpec("T2-F07-03", 2, ("F7",), "Out-of-order, duplicate, or unknown transferId file_chunk rejected", "desktop", _t2_f07_03),
    CaseSpec("T2-F07-04", 2, ("F7",), "Zero-byte and excessive file transfer size limits enforced", "desktop", _t2_f07_04),
    CaseSpec("T2-F07-05", 2, ("F7",), "trashHelper=false preserves drop-on-cat routing without deleting files", "desktop", _t2_f07_05),
    # F8
    CaseSpec("T2-F08-01", 2, ("F8",), "PASSWORD_PRIVACY_ACTIVE=true blocks remote text_input injection", "desktop", _t2_f08_01),
    CaseSpec("T2-F08-02", 2, ("F8",), "Remote text_input commit with None or empty string is safe no-op", "desktop", _t2_f08_02),
    CaseSpec("T2-F08-03", 2, ("F8",), "Remote backspace count=0, None & u32::MAX clamped safely", "desktop", _t2_f08_03),
    CaseSpec("T2-F08-04", 2, ("F8",), "UTF-16 surrogate-safe chunking preserves multi-byte Emoji boundaries", "desktop", _t2_f08_04),
    CaseSpec("T2-F08-05", 2, ("F8",), "Remote text_input ignored when lan_sync_enabled=false or paused", "desktop", _t2_f08_05),
    # F9
    CaseSpec("T2-F09-01", 2, ("F9",), "Signed WalletDisk rejects tamper & re-signs across remote sync delta", "desktop", _t2_f09_01),
    CaseSpec("T2-F09-02", 2, ("F9",), "Extreme cat_state_sync deltas saturate/clamp without overflow", "desktop", _t2_f09_02),
    CaseSpec("T2-F09-03", 2, ("F9",), "cat_state_sync eventId dedup cache rejects empty & bounds >1000 IDs", "desktop", _t2_f09_03),
    CaseSpec("T2-F09-04", 2, ("F9",), "cat_state_sync JSON wire payload contains zero typed text fields", "desktop", _t2_f09_04),
    CaseSpec("T2-F09-05", 2, ("F9",), "tauri.conf.json, capabilities, Info.plist & AppxManifest.xml valid", "desktop", _t2_f09_05),
]
