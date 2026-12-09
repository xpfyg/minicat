import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAN_PRIVACY_COPY,
  formatCountdown,
  formatFileSize,
  formatLanStatusHint,
  isPairingQrExpired,
  normalizeLanAppSettings,
  parsePairingQrPayload,
  resolveDropTarget,
  shouldActivateFileDrag,
  shouldReportMoodTransition,
} from '../src/lanLinkage.ts';

test('LAN_PRIVACY_COPY matches required verbatim privacy promise', () => {
  assert.equal(
    LAN_PRIVACY_COPY,
    '默认纯离线；开启跨端功能后仅局域网/端到端加密，可一键关闭',
  );
});

test('parsePairingQrPayload validates schema and rejects malformed payloads', () => {
  const validJson = JSON.stringify({
    v: 1,
    deviceId: 'pc-1234',
    name: 'My MacBook',
    hosts: [' 192.168.1.20 ', ''],
    port: 39876,
    pubKey: '2J47rXlDfb7Z+ENBgwT0YP8Fx/6B/kqVd6gEy5Nn/2Y=',
    pairToken: 'kJGSJ5SVlpeYmZqbnJ2en5yhoqOkpaanqKmqq6ytrq8=',
    fp: '1AEB44C4F0F5C20C',
  });

  const parsed = parsePairingQrPayload(validJson);
  assert.ok(parsed);
  assert.equal(parsed.deviceId, 'pc-1234');
  assert.deepEqual(parsed.hosts, ['192.168.1.20']);
  assert.equal(parsed.fp, '1aeb44c4f0f5c20c');

  // Invalid cases
  assert.equal(parsePairingQrPayload('not-json'), null);
  assert.equal(parsePairingQrPayload(JSON.stringify({ v: 2 })), null);
  assert.equal(
    parsePairingQrPayload(
      JSON.stringify({ ...JSON.parse(validJson), port: 0 }),
    ),
    null,
  );
  assert.equal(
    parsePairingQrPayload(
      JSON.stringify({ ...JSON.parse(validJson), hosts: ['  '] }),
    ),
    null,
  );
  assert.equal(
    parsePairingQrPayload(
      JSON.stringify({ ...JSON.parse(validJson), fp: 'short' }),
    ),
    null,
  );
  assert.equal(
    parsePairingQrPayload(
      JSON.stringify({ ...JSON.parse(validJson), pubKey: 'invalid!' }),
    ),
    null,
  );
  // Short / non-32-byte Base64 values must be rejected
  assert.equal(
    parsePairingQrPayload(
      JSON.stringify({ ...JSON.parse(validJson), pubKey: 'ab==' }),
    ),
    null,
  );
  assert.equal(
    parsePairingQrPayload(
      JSON.stringify({ ...JSON.parse(validJson), pairToken: 'ab==' }),
    ),
    null,
  );
  assert.equal(
    parsePairingQrPayload(
      JSON.stringify({
        ...JSON.parse(validJson),
        pubKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==',
      }),
    ),
    null,
  );
  assert.equal(
    parsePairingQrPayload(
      JSON.stringify({
        ...JSON.parse(validJson),
        pairToken: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      }),
    ),
    null,
  );
  // Valid 32-byte Base64 values pass
  const parsedZeros = parsePairingQrPayload(
    JSON.stringify({
      ...JSON.parse(validJson),
      pubKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      pairToken: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
    }),
  );
  assert.ok(parsedZeros);

  // Malformed host entries must be rejected
  const badHosts = [
    '192.168.1.1:8080',
    'bad host',
    'user@192.168.1.1',
    'http://192.168.1.1',
    '192.168.1.1/evil',
    '::1',
    '192.168.1.1?x=1',
    '192.168.1.1#frag',
    '[gggg::1]',
    '999.999.999.999',
  ];
  for (const badHost of badHosts) {
    assert.equal(
      parsePairingQrPayload(
        JSON.stringify({ ...JSON.parse(validJson), hosts: [badHost] }),
      ),
      null,
      `Expected malformed host '${badHost}' to be rejected`,
    );
    assert.equal(
      parsePairingQrPayload(
        JSON.stringify({
          ...JSON.parse(validJson),
          hosts: ['192.168.1.20', badHost],
        }),
      ),
      null,
      `Expected mixed hosts with '${badHost}' to be rejected`,
    );
  }

  // Valid IPv4, mDNS hostname, and bracketed IPv6 pass
  const parsedValidHosts = parsePairingQrPayload(
    JSON.stringify({
      ...JSON.parse(validJson),
      hosts: ['192.168.1.20', 'macbook.local', '[::1]'],
    }),
  );
  assert.ok(parsedValidHosts);
  assert.deepEqual(parsedValidHosts.hosts, [
    '192.168.1.20',
    'macbook.local',
    '[::1]',
  ]);
});

test('resolveDropTarget prioritizes trash when trashHelper active, else routes cat drops to phone', () => {
  assert.equal(
    resolveDropTarget({
      overCat: true,
      overTrash: true,
      trashHelperEnabled: true,
      lanConnected: true,
      fileCount: 2,
    }),
    'trash',
  );
  assert.equal(
    resolveDropTarget({
      overCat: true,
      overTrash: true,
      trashHelperEnabled: false,
      lanConnected: true,
      fileCount: 2,
    }),
    'phone',
  );
  assert.equal(
    resolveDropTarget({
      overCat: true,
      overTrash: false,
      trashHelperEnabled: true,
      lanConnected: false,
      fileCount: 1,
    }),
    'none',
  );
  assert.equal(
    resolveDropTarget({
      overCat: true,
      overTrash: false,
      trashHelperEnabled: false,
      lanConnected: true,
      fileCount: 0,
    }),
    'none',
  );
});

test('shouldActivateFileDrag activates when either trashHelper or lanConnected is true', () => {
  assert.equal(shouldActivateFileDrag(false, false), false);
  assert.equal(shouldActivateFileDrag(true, false), true);
  assert.equal(shouldActivateFileDrag(false, true), true);
  assert.equal(shouldActivateFileDrag(true, true), true);
});

test('normalizeLanAppSettings defaults lanSyncEnabled to false and clamps deviceName', () => {
  const defaults = normalizeLanAppSettings({});
  assert.equal(defaults.lanSyncEnabled, false);
  assert.equal(defaults.lanSyncPort, 0);
  assert.equal(defaults.deviceName, 'MiniCat Desktop');
  assert.equal(defaults.receivedFilesDir, '');

  const trimmed = normalizeLanAppSettings({
    lanSyncEnabled: true,
    lanSyncPort: 70000,
    deviceName: `   ${'X'.repeat(80)}   `,
    receivedFilesDir: '  /Users/test/Desktop/Drops\n ',
  });
  assert.equal(trimmed.lanSyncEnabled, true);
  assert.equal(trimmed.lanSyncPort, 0);
  assert.equal(trimmed.deviceName.length, 64);
  assert.equal(trimmed.receivedFilesDir, '/Users/test/Desktop/Drops');
});

test('countdown, expiration, status hints, file sizes & mood transition helpers', () => {
  assert.equal(formatCountdown(299_001), '05:00');
  assert.equal(formatCountdown(65_000), '01:05');
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(formatCountdown(-500), '00:00');

  assert.equal(isPairingQrExpired(1000, 999), false);
  assert.equal(isPairingQrExpired(1000, 1000), true);

  assert.equal(
    formatLanStatusHint({ enabled: false, running: false, connectedPeerCount: 0 }),
    '未开启',
  );
  assert.equal(
    formatLanStatusHint({ enabled: true, running: true, connectedPeerCount: 0 }),
    '等待配对',
  );
  assert.equal(
    formatLanStatusHint({ enabled: true, running: true, connectedPeerCount: 1 }),
    '已连 1 台',
  );

  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatFileSize(3 * 1024 * 1024 * 1024), '3.00 GB');

  assert.equal(shouldReportMoodTransition('neutral', 'neutral'), false);
  assert.equal(shouldReportMoodTransition('neutral', 'happy'), true);
});
