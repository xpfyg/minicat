#!/usr/bin/env node
/**
 * Node v26 opaque-box helper for kurocat:
 * - Validates pairing QR JSON payloads + qrcode encoding via kurocat/node_modules/qrcode
 * - Executes node:test TypeScript/JS suites
 * - Probes live ws://<host>:<port>/ws endpoints
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KUROCAT_ROOT = path.resolve(__dirname, "..", "..");
const require = createRequire(path.join(KUROCAT_ROOT, "package.json"));

function loadQRCode() {
  return require("qrcode");
}

function computeFp(pubKey32) {
  return crypto.createHash("sha256").update(pubKey32).digest("hex").slice(0, 16);
}

function validateQrObject(qr) {
  assert.equal(typeof qr, "object", "QR payload must be object");
  assert.ok(qr !== null, "QR payload must not be null");
  assert.equal(qr.v, 1, `Expected QR v=1, got ${qr.v}`);
  for (const field of ["deviceId", "name", "pubKey", "pairToken", "fp"]) {
    assert.equal(typeof qr[field], "string", `QR '${field}' must be string`);
    assert.ok(qr[field].length > 0, `QR '${field}' must be non-empty`);
  }
  assert.ok(Array.isArray(qr.hosts) && qr.hosts.length > 0, "QR 'hosts' must be non-empty array");
  for (const h of qr.hosts) {
    assert.equal(typeof h, "string");
    assert.ok(h.length > 0);
  }
  assert.ok(Number.isInteger(qr.port) && qr.port >= 1 && qr.port <= 65535, `Invalid QR port ${qr.port}`);

  const pubRaw = Buffer.from(qr.pubKey, "base64");
  assert.equal(pubRaw.length, 32, `QR pubKey must decode to 32 bytes, got ${pubRaw.length}`);
  const pairTokenRaw = Buffer.from(qr.pairToken, "base64");
  assert.equal(pairTokenRaw.length, 32, `QR pairToken must decode to 32 bytes, got ${pairTokenRaw.length}`);
  assert.match(qr.fp, /^[0-9a-f]{16}$/, `QR fp must be 16 lowercase hex chars, got ${qr.fp}`);
  const expectedFp = computeFp(pubRaw);
  assert.equal(qr.fp, expectedFp, `QR fp mismatch: ${qr.fp} !== ${expectedFp}`);
  return { pubRaw, pairTokenRaw };
}

async function runSelfCheck() {
  const QRCode = loadQRCode();
  assert.equal(typeof QRCode.toDataURL, "function", "qrcode.toDataURL missing");
  assert.equal(typeof QRCode.create, "function", "qrcode.create missing");

  const { publicKey } = crypto.generateKeyPairSync("x25519");
  const pubRaw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const sampleQr = {
    v: 1,
    deviceId: "pc-self-check",
    name: "MiniCat-Desktop",
    hosts: ["127.0.0.1"],
    port: 48721,
    pubKey: pubRaw.toString("base64"),
    pairToken: crypto.randomBytes(32).toString("base64"),
    fp: computeFp(pubRaw),
  };
  validateQrObject(sampleQr);
  const dataUrl = await QRCode.toDataURL(JSON.stringify(sampleQr));
  assert.ok(dataUrl.startsWith("data:image/png;base64,"), "QRCode.toDataURL did not return PNG data URL");

  console.log(
    JSON.stringify({
      ok: true,
      node: process.version,
      qrcode: true,
      webSocket: typeof WebSocket === "function",
      fp: sampleQr.fp,
    })
  );
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--self-check")) {
    await runSelfCheck();
    return;
  }

  const cmd = args[0];
  const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
  };

  if (cmd === "validate-qr") {
    const QRCode = loadQRCode();
    const raw = getArg("--json");
    const file = getArg("--file");
    const obj = JSON.parse(file ? fs.readFileSync(file, "utf8") : raw);
    validateQrObject(obj);
    const dataUrl = await QRCode.toDataURL(JSON.stringify(obj));
    assert.ok(dataUrl.startsWith("data:image/png;base64,"));
    console.log(JSON.stringify({ ok: true, fp: obj.fp, dataUrlLength: dataUrl.length }));
    return;
  }

  if (cmd === "probe-ws") {
    const url = getArg("--url");
    assert.ok(url, "--url is required");
    const timeoutMs = Number(getArg("--timeout-ms") || "5000");
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {}
        reject(new Error(`Timeout connecting to ${url}`));
      }, timeoutMs);
      ws.addEventListener("open", () => {
        clearTimeout(timer);
        ws.close();
        resolve();
      });
      ws.addEventListener("error", (ev) => {
        clearTimeout(timer);
        reject(new Error(`WS error on ${url}: ${ev.message || "connect failed"}`));
      });
    });
    console.log(JSON.stringify({ ok: true, url }));
    return;
  }

  console.error("Usage: kurocat_probe.mjs [--self-check | validate-qr | probe-ws]");
  process.exit(2);
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exit(1);
});
