export const LAN_PRIVACY_COPY =
  '默认纯离线；开启跨端功能后仅局域网/端到端加密，可一键关闭';

export const PAIRING_QR_TTL_MS = 5 * 60 * 1000;
export const MAX_LAN_FILE_BYTES = 100 * 1024 * 1024;

export type CatMood =
  | 'neutral'
  | 'curious'
  | 'happy'
  | 'relaxed'
  | 'annoyed'
  | 'sleepy';

export type DropTarget = 'trash' | 'phone' | 'none';

export interface LanPairingQRPayload {
  v: number;
  deviceId: string;
  name: string;
  hosts: string[];
  port: number;
  pubKey: string;
  pairToken: string;
  fp: string;
}

export interface LanPairingQrResult {
  payload: LanPairingQRPayload;
  qrJson: string;
  expiresAtMs: number;
}

export interface PairedDeviceInfo {
  deviceId: string;
  deviceName: string;
  pairedAt: number;
  connected: boolean;
}

export interface LanSyncStatus {
  enabled: boolean;
  running: boolean;
  port: number;
  deviceId: string;
  deviceName: string;
  fp: string;
  hosts: string[];
  pairedDevices: PairedDeviceInfo[];
  connectedDeviceIds: string[];
  connectedPeerCount: number;
  lastError: string | null;
}

export interface AppSettings {
  x: number | null;
  y: number | null;
  scale: number;
  alwaysOnTop: boolean;
  clickThroughLocked: boolean;
  showKeyBubbles: boolean;
  soundEnabled: boolean;
  autostart: boolean;
  catBreed: string;
  mcpEnabled: boolean;
  mcpPort: number;
  keyboardLayout: '65' | '108';
  keyboardOrientation: 'cat' | 'viewer';
  privacyPasswordGuard: boolean;
  deskTheme: string;
  flyingToys: boolean;
  trashHelper: boolean;
  equippedAccessory: string;
  equippedNeckwear: string;
  equippedDeskProp: string;
  critterSkin: string;
  typingSound: string;
  showCoinPopups: boolean;
  lanSyncEnabled: boolean;
  lanSyncPort: number;
  deviceName: string;
  receivedFilesDir?: string;
}

export interface ReceivedFilesDirInfo {
  customDir: string;
  resolvedDir: string;
  defaultDir: string;
  isDefault: boolean;
}

function isValid32ByteBase64(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return /^[A-Za-z0-9+/]{43}=$/.test(trimmed);
}

export function isValidLanHost(host: string): boolean {
  if (host.length === 0 || host.length > 255) return false;
  if (/[\s/\\@?#%\x00-\x1f\x7f]/.test(host)) return false;

  if (host.startsWith('[') || host.endsWith(']')) {
    if (!host.startsWith('[') || !host.endsWith(']')) return false;
    const inner = host.slice(1, -1);
    if (!inner.includes(':')) return false;
    try {
      const parsed = new URL(`ws://${host}:39876/ws`);
      return parsed.hostname.startsWith('[') && parsed.hostname.endsWith(']');
    } catch {
      return false;
    }
  }

  if (host.includes(':') || host.includes('[') || host.includes(']')) {
    return false;
  }

  const labels = host.split('.');
  if (labels.length === 0) return false;
  for (const label of labels) {
    if (label.length === 0 || label.length > 63) return false;
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)) {
      return false;
    }
  }

  try {
    const parsed = new URL(`ws://${host}:39876/ws`);
    return parsed.hostname.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function parsePairingQrPayload(rawJson: string): LanPairingQRPayload | null {
  let obj: unknown;
  try {
    obj = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return null;
  }
  const r = obj as Record<string, unknown>;
  if (r.v !== 1) return null;
  if (typeof r.deviceId !== 'string' || r.deviceId.trim().length === 0) return null;
  if (typeof r.name !== 'string' || r.name.trim().length === 0) return null;
  if (!Array.isArray(r.hosts)) return null;
  const hosts: string[] = [];
  for (const rawHost of r.hosts) {
    if (typeof rawHost !== 'string') return null;
    const trimmed = rawHost.trim();
    if (trimmed.length === 0) continue;
    if (!isValidLanHost(trimmed)) return null;
    hosts.push(trimmed);
  }
  if (hosts.length === 0) return null;
  if (
    typeof r.port !== 'number' ||
    !Number.isInteger(r.port) ||
    r.port < 1 ||
    r.port > 65535
  ) {
    return null;
  }
  if (!isValid32ByteBase64(r.pubKey) || !isValid32ByteBase64(r.pairToken)) {
    return null;
  }
  if (typeof r.fp !== 'string' || !/^[0-9a-fA-F]{16}$/.test(r.fp.trim())) {
    return null;
  }

  return {
    v: 1,
    deviceId: r.deviceId.trim(),
    name: r.name.trim(),
    hosts,
    port: r.port,
    pubKey: r.pubKey.trim(),
    pairToken: r.pairToken.trim(),
    fp: r.fp.trim().toLowerCase(),
  };
}

export function resolveDropTarget(input: {
  overCat: boolean;
  overTrash: boolean;
  trashHelperEnabled: boolean;
  lanConnected: boolean;
  fileCount: number;
}): DropTarget {
  if (input.fileCount <= 0) return 'none';
  if (input.overTrash && input.trashHelperEnabled) return 'trash';
  if (input.overCat && input.lanConnected) return 'phone';
  return 'none';
}

export function shouldActivateFileDrag(
  trashHelperEnabled: boolean,
  lanConnected: boolean,
): boolean {
  return Boolean(trashHelperEnabled || lanConnected);
}

export function normalizeLanAppSettings(partial: Partial<AppSettings>): AppSettings {
  const rawName = typeof partial.deviceName === 'string' ? partial.deviceName.trim() : '';
  const deviceName = (rawName || 'MiniCat Desktop').slice(0, 64);
  const rawPort = typeof partial.lanSyncPort === 'number' ? partial.lanSyncPort : 0;
  const lanSyncPort =
    Number.isInteger(rawPort) && rawPort >= 0 && rawPort <= 65535 ? rawPort : 0;

  const rawDir =
    typeof partial.receivedFilesDir === 'string'
      ? partial.receivedFilesDir.replace(/[\x00-\x1f\x7f]/g, '').trim()
      : '';

  return {
    x: partial.x ?? null,
    y: partial.y ?? null,
    scale:
      typeof partial.scale === 'number' && Number.isFinite(partial.scale)
        ? Math.min(1.5, Math.max(0.2, partial.scale))
        : 1,
    alwaysOnTop: partial.alwaysOnTop ?? true,
    clickThroughLocked: partial.clickThroughLocked ?? false,
    showKeyBubbles: partial.showKeyBubbles ?? true,
    soundEnabled: partial.soundEnabled ?? true,
    autostart: partial.autostart ?? false,
    catBreed: partial.catBreed || 'black',
    mcpEnabled: partial.mcpEnabled ?? true,
    mcpPort: partial.mcpPort ?? 27420,
    keyboardLayout: partial.keyboardLayout === '108' ? '108' : '65',
    keyboardOrientation: partial.keyboardOrientation === 'viewer' ? 'viewer' : 'cat',
    privacyPasswordGuard: partial.privacyPasswordGuard ?? true,
    deskTheme: partial.deskTheme || 'classic',
    flyingToys: partial.flyingToys ?? true,
    trashHelper: partial.trashHelper ?? true,
    equippedAccessory: partial.equippedAccessory || 'none',
    equippedNeckwear: partial.equippedNeckwear || 'none',
    equippedDeskProp: partial.equippedDeskProp || 'none',
    critterSkin: partial.critterSkin || 'random',
    typingSound: partial.typingSound || 'none',
    showCoinPopups: partial.showCoinPopups ?? true,
    lanSyncEnabled: Boolean(partial.lanSyncEnabled ?? false),
    lanSyncPort,
    deviceName,
    receivedFilesDir: rawDir,
  };
}

export function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isPairingQrExpired(expiresAtMs: number, nowMs = Date.now()): boolean {
  return !Number.isFinite(expiresAtMs) || nowMs >= expiresAtMs;
}

export function formatLanStatusHint(
  status: Pick<LanSyncStatus, 'enabled' | 'running' | 'connectedPeerCount'>,
): string {
  if (!status.enabled) return '未开启';
  if (status.connectedPeerCount > 0) return `已连 ${status.connectedPeerCount} 台`;
  if (status.running) return '等待配对';
  return '启动中';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function shouldReportMoodTransition(prev: CatMood, next: CatMood): boolean {
  return prev !== next;
}
