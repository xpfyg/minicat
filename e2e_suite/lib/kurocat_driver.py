"""Opaque-box E2E driver for the kurocat Tauri v2 desktop application."""

from __future__ import annotations

import json
import plistlib
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

CARGO_SUMMARY_RE = re.compile(
    r"test result:\s+(ok|FAILED)\.\s+(\d+)\s+passed;\s+(\d+)\s+failed;\s+(\d+)\s+ignored"
)


class KurocatTestFailure(AssertionError):
    """Raised when a desktop opaque-box verification fails against target behavior."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details: dict[str, Any] = details or {}


class KurocatInfraError(RuntimeError):
    """Raised when desktop test tooling or probe environment is broken."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details: dict[str, Any] = details or {}


class KurocatDriver:
    """Opaque-box harness for kurocat Rust backend, Vite/TS frontend, manifests & QR/WS."""

    def __init__(self, desktop_root: Path, scratch_dir: Path, verbose: bool = False) -> None:
        self.desktop_root = Path(desktop_root)
        self.src_tauri = self.desktop_root / "src-tauri"
        self.scratch_dir = Path(scratch_dir)
        self.verbose = verbose
        self.probe_mjs = Path(__file__).resolve().parent / "kurocat_probe.mjs"

    def require_tool(self, name: str) -> str:
        path = shutil.which(name)
        if not path:
            raise KurocatInfraError(f"Required desktop toolchain command '{name}' not found in PATH")
        return path

    def _run(
        self, cmd: list[str], cwd: Path | None = None, timeout: int = 180
    ) -> subprocess.CompletedProcess[str]:
        try:
            return subprocess.run(
                cmd,
                cwd=str(cwd or self.desktop_root),
                capture_output=True,
                text=True,
                timeout=timeout,
            )
        except FileNotFoundError as exc:
            raise KurocatInfraError(f"Executable not found: {cmd[0]} ({exc})") from exc
        except subprocess.TimeoutExpired as exc:
            raise KurocatTestFailure(
                f"Command timed out after {timeout}s: {' '.join(cmd)}",
                {"cmd": cmd, "stdout": exc.stdout or "", "stderr": exc.stderr or ""},
            ) from exc

    def cargo_check(self, offline: bool = True, timeout: int = 180) -> None:
        self.require_tool("cargo")
        cmd = ["cargo", "check"]
        if offline:
            cmd.append("--offline")
        proc = self._run(cmd, cwd=self.src_tauri, timeout=timeout)
        if proc.returncode != 0:
            raise KurocatTestFailure(
                "cargo check failed in kurocat/src-tauri",
                {
                    "returncode": proc.returncode,
                    "stderr_tail": proc.stderr[-3000:],
                    "stdout_tail": proc.stdout[-1500:],
                },
            )

    def cargo_list_tests(self, offline: bool = True, timeout: int = 180) -> list[str]:
        self.require_tool("cargo")
        cmd = ["cargo", "test"]
        if offline:
            cmd.append("--offline")
        cmd.extend(["--", "--list"])
        proc = self._run(cmd, cwd=self.src_tauri, timeout=timeout)
        if proc.returncode != 0:
            raise KurocatTestFailure(
                "cargo test -- --list failed in kurocat/src-tauri",
                {"returncode": proc.returncode, "stderr_tail": proc.stderr[-3000:]},
            )
        tests: list[str] = []
        for line in proc.stdout.splitlines():
            line = line.strip()
            if line.endswith(": test"):
                tests.append(line[: -len(": test")])
        return tests

    def cargo_test(
        self,
        filter_str: str | None = None,
        offline: bool = True,
        min_expected: int = 1,
        timeout: int = 240,
    ) -> dict[str, Any]:
        self.require_tool("cargo")
        cmd = ["cargo", "test"]
        if offline:
            cmd.append("--offline")
        if filter_str:
            cmd.append(filter_str)
        cmd.extend(["--", "--nocapture"])
        proc = self._run(cmd, cwd=self.src_tauri, timeout=timeout)
        combined = proc.stdout + "\n" + proc.stderr

        passed = 0
        failed = 0
        ignored = 0
        for m in CARGO_SUMMARY_RE.finditer(combined):
            passed += int(m.group(2))
            failed += int(m.group(3))
            ignored += int(m.group(4))

        if proc.returncode != 0 or failed > 0 or passed < min_expected:
            raise KurocatTestFailure(
                f"cargo test failed (filter={filter_str!r}, passed={passed}, failed={failed}, min_expected={min_expected})",
                {
                    "returncode": proc.returncode,
                    "passed": passed,
                    "failed": failed,
                    "ignored": ignored,
                    "output_tail": combined[-3500:],
                },
            )
        return {"passed": passed, "failed": failed, "ignored": ignored, "output_tail": combined[-2000:]}

    def npm_build(self, timeout: int = 120) -> dict[str, Any]:
        self.require_tool("npm")
        proc = self._run(["npm", "run", "build"], cwd=self.desktop_root, timeout=timeout)
        if proc.returncode != 0:
            raise KurocatTestFailure(
                "npm run build failed in kurocat",
                {
                    "returncode": proc.returncode,
                    "stdout_tail": proc.stdout[-2500:],
                    "stderr_tail": proc.stderr[-2500:],
                },
            )
        dist_dir = self.desktop_root / "dist"
        index_html = dist_dir / "index.html"
        if not index_html.exists():
            raise KurocatTestFailure(f"npm run build did not emit {index_html}")
        assets = sorted((dist_dir / "assets").glob("*")) if (dist_dir / "assets").exists() else []
        return {
            "dist_dir": str(dist_dir),
            "html_files": [p.name for p in sorted(dist_dir.glob("*.html"))],
            "asset_count": len(assets),
            "assets": [p.name for p in assets],
        }

    def run_node_tests(self, test_files: list[Path], timeout: int = 60) -> dict[str, Any]:
        self.require_tool("node")
        if not test_files:
            raise KurocatTestFailure("No Node test files provided")
        missing = [str(p) for p in test_files if not Path(p).exists()]
        if missing:
            raise KurocatTestFailure(f"Missing Node test file(s): {missing}")
        proc = self._run(
            ["node", "--test", *[str(p) for p in test_files]],
            cwd=self.desktop_root,
            timeout=timeout,
        )
        if proc.returncode != 0:
            raise KurocatTestFailure(
                "node --test failed",
                {
                    "returncode": proc.returncode,
                    "stdout_tail": proc.stdout[-2500:],
                    "stderr_tail": proc.stderr[-2500:],
                },
            )
        return {"stdout": proc.stdout, "files": [str(p) for p in test_files]}

    def check_dist_contains(self, patterns: list[str], glob_pat: str = "assets/*.js") -> dict[str, bool]:
        dist_dir = self.desktop_root / "dist"
        if not dist_dir.exists():
            self.npm_build()
        files = sorted(dist_dir.glob(glob_pat))
        if not files:
            raise KurocatTestFailure(f"No built files matching dist/{glob_pat}")
        corpus = "\n".join(f.read_text(encoding="utf-8", errors="replace") for f in files)
        missing = [pat for pat in patterns if pat not in corpus]
        if missing:
            raise KurocatTestFailure(
                f"Built dist bundle missing expected symbol/string(s): {missing}",
                {"glob": glob_pat, "missing": missing},
            )
        return {pat: True for pat in patterns}

    def check_attribution(self) -> None:
        lic_path = self.desktop_root / "LICENSE"
        readme_path = self.desktop_root / "README.md"
        if not lic_path.exists():
            raise KurocatTestFailure(f"Missing LICENSE at {lic_path}")
        if not readme_path.exists():
            raise KurocatTestFailure(f"Missing README.md at {readme_path}")
        lic = lic_path.read_text(encoding="utf-8")
        if "MIT License" not in lic and "Permission is hereby granted, free of charge" not in lic:
            raise KurocatTestFailure("kurocat LICENSE missing MIT License text")
        readme = readme_path.read_text(encoding="utf-8")
        missing = [c for c in ("qianyiai/kurocat", "xpfyg/minicat") if c not in readme]
        if missing:
            raise KurocatTestFailure(f"kurocat README.md missing attribution: {missing}")

    def check_packaging_manifests(
        self,
        require_info_plist: bool = True,
        require_appx_private_network: bool = True,
    ) -> dict[str, Any]:
        tauri_conf = json.loads((self.src_tauri / "tauri.conf.json").read_text(encoding="utf-8"))
        cap_path = self.src_tauri / "capabilities" / "default.json"
        if not cap_path.exists():
            raise KurocatTestFailure(f"Missing capabilities/default.json at {cap_path}")
        caps_json = json.loads(cap_path.read_text(encoding="utf-8"))

        appx_path = self.src_tauri / "msix" / "AppxManifest.xml"
        if not appx_path.exists():
            raise KurocatTestFailure(f"Missing AppxManifest.xml at {appx_path}")
        appx_root = ET.fromstring(appx_path.read_text(encoding="utf-8"))
        appx_caps = [
            elem.attrib["Name"]
            for elem in appx_root.iter()
            if elem.tag.split("}", 1)[-1] in ("Capability", "DeviceCapability")
            and "Name" in elem.attrib
        ]
        if require_appx_private_network and "privateNetworkClientServer" not in appx_caps:
            raise KurocatTestFailure(
                "AppxManifest.xml missing privateNetworkClientServer capability",
                {"found_capabilities": appx_caps},
            )

        info_plist: dict[str, Any] = {}
        info_path = self.src_tauri / "Info.plist"
        if require_info_plist:
            if not info_path.exists():
                raise KurocatTestFailure(f"Missing macOS Info.plist at {info_path}")
            with info_path.open("rb") as fh:
                info_plist = plistlib.load(fh)
            if not info_plist.get("NSLocalNetworkUsageDescription"):
                raise KurocatTestFailure("kurocat/src-tauri/Info.plist missing NSLocalNetworkUsageDescription")
            bonjour = info_plist.get("NSBonjourServices")
            if not isinstance(bonjour, list) or "_minicat._tcp" not in bonjour:
                raise KurocatTestFailure(
                    f"kurocat/src-tauri/Info.plist NSBonjourServices must include '_minicat._tcp' (got {bonjour!r})"
                )

        return {
            "identifier": tauri_conf.get("identifier"),
            "windows": [w.get("label") for w in tauri_conf.get("app", {}).get("windows", [])],
            "capability_windows": caps_json.get("windows", []),
            "appx_capabilities": appx_caps,
            "info_plist": info_plist,
        }

    def validate_qr_payload(self, payload: dict[str, Any]) -> dict[str, Any]:
        self.require_tool("node")
        tmp = Path(tempfile.mkdtemp(prefix="kurocat_qr_", dir=str(self.scratch_dir)))
        try:
            p = tmp / "qr.json"
            p.write_text(json.dumps(payload), encoding="utf-8")
            proc = self._run(
                ["node", str(self.probe_mjs), "validate-qr", "--file", str(p)],
                cwd=self.desktop_root,
                timeout=20,
            )
            if proc.returncode != 0:
                raise KurocatTestFailure(
                    f"QR payload validation failed: {proc.stderr.strip() or proc.stdout.strip()}"
                )
            return json.loads(proc.stdout)
        finally:
            import shutil as _shutil

            _shutil.rmtree(tmp, ignore_errors=True)

    def probe_ws_endpoint(self, url: str, timeout_ms: int = 5000) -> dict[str, Any]:
        self.require_tool("node")
        proc = self._run(
            ["node", str(self.probe_mjs), "probe-ws", "--url", url, "--timeout-ms", str(timeout_ms)],
            cwd=self.desktop_root,
            timeout=max(10, timeout_ms // 1000 + 5),
        )
        if proc.returncode != 0:
            raise KurocatTestFailure(
                f"Desktop WS endpoint probe failed for {url}: {proc.stderr.strip()}"
            )
        return json.loads(proc.stdout)

    def self_check(self) -> dict[str, Any]:
        for tool in ("cargo", "rustc", "node", "npm"):
            self.require_tool(tool)
        cargo_toml = self.src_tauri / "Cargo.toml"
        pkg_json = self.desktop_root / "package.json"
        if not cargo_toml.exists() or not pkg_json.exists():
            raise KurocatInfraError(
                f"kurocat manifests missing: {cargo_toml} / {pkg_json}"
            )
        proc = self._run(["node", str(self.probe_mjs), "--self-check"], timeout=20)
        if proc.returncode != 0:
            raise KurocatInfraError(
                f"kurocat_probe.mjs --self-check failed: {proc.stderr.strip() or proc.stdout.strip()}"
            )
        return json.loads(proc.stdout)
