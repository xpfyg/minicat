import './style.css';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { MiniCatEngine, type KeyboardOrientation } from './catEngine';
import { catAudio } from './audio';
import { DEFAULT_BUILTIN_CATS, type CatSkinConfig } from './catSkins';
import type { KeyboardLayoutId } from './keyboardLayout';
import type { WalletSnapshot } from './shopCatalog';
import {
  formatLanStatusHint,
  resolveDropTarget,
  shouldActivateFileDrag,
  shouldReportMoodTransition,
  type AppSettings,
  type CatMood,
  type LanSyncStatus,
  type ReceivedFilesDirInfo,
} from './lanLinkage';

interface FileDragInfo {
  active: boolean;
  count: number;
  side: string;
}

type InputEvent =
  | { kind: 'keyDown'; vk: number; scan: number; repeat: boolean }
  | { kind: 'keyUp'; vk: number; scan: number }
  | { kind: 'mouseDown'; button: string }
  | { kind: 'mouseUp'; button: string }
  | { kind: 'mouseWheel'; delta: number }
  | { kind: 'mouseMove'; x: number; y: number; nx: number; ny: number }
  | { kind: 'privacyTyping' };

interface WindowCursorInfo {
  relX: number;
  relY: number;
  insideWindow: boolean;
  overCat: boolean;
  altOverride?: boolean;
}

interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  assetName: string | null;
  downloadUrl: string | null;
  assetSha256: string | null;
  assetSize: number | null;
  installKind: string;
  notesSummary: string;
}

interface UpdateProgressEvent {
  stage: string;
  message: string;
  info: UpdateInfo | null;
}

let appVersion = '5.2.2';
let latestUpdateInfo: UpdateInfo | null = null;
let updateBusy = false;
let dismissedVersion: string | null = null;
let toastAutoHideTimer: number | null = null;
let toastInstallHandler: (() => void) | null = null;
let toastOpenHandler: (() => void) | null = null;
let sliderDragging = false;
let petDragging = false;
let petDragSafetyTimer: number | null = null;
let altOverride = false;
let lastKnownLockState: boolean | null = null;
let syncWin7OverlayFn: ((focusMenu?: boolean) => void) | null = null;
let lastReportedMood: CatMood = 'neutral';
let moodReportTimer: number | null = null;

let lanStatus: LanSyncStatus = {
  enabled: false,
  running: false,
  port: 0,
  deviceId: '',
  deviceName: 'MiniCat Desktop',
  fp: '',
  hosts: [],
  pairedDevices: [],
  connectedDeviceIds: [],
  connectedPeerCount: 0,
  lastError: null,
};

function isLanConnected(): boolean {
  return Boolean(settings.lanSyncEnabled && lanStatus.connectedPeerCount > 0);
}

let settings: AppSettings = {
  x: null,
  y: null,
  scale: 1,
  alwaysOnTop: true,
  clickThroughLocked: false,
  showKeyBubbles: true,
  soundEnabled: true,
  autostart: false,
  catBreed: 'black',
  mcpEnabled: true,
  mcpPort: 27420,
  keyboardLayout: '65',
  keyboardOrientation: 'cat',
  privacyPasswordGuard: true,
  deskTheme: 'classic',
  flyingToys: true,
  trashHelper: true,
  equippedAccessory: 'none',
  equippedNeckwear: 'none',
  equippedDeskProp: 'none',
  critterSkin: 'random',
  typingSound: 'none',
  showCoinPopups: true,
  lanSyncEnabled: false,
  lanSyncPort: 0,
  deviceName: 'MiniCat Desktop',
};

let catList: CatSkinConfig[] = [...DEFAULT_BUILTIN_CATS];
let currentWallet: WalletSnapshot | null = null;
let lastTodayCoinsEarned: number | null = null;
let lastTodayDate: string | null = null;
let lastPetInteractionAt = 0;
let lastCritterInteractionAt = 0;

const canvas = document.getElementById('pet-canvas') as HTMLCanvasElement;
const menuEl = document.getElementById('context-menu') as HTMLDivElement;
const scaleSliderEl = document.getElementById('scale-slider') as HTMLInputElement;
const scaleValueEl = document.getElementById('scale-value') as HTMLButtonElement;
const updateToastEl = document.getElementById('update-toast') as HTMLDivElement;
const updateToastTextEl = document.getElementById('update-toast-text') as HTMLSpanElement;
const btnToastInstallEl = document.getElementById('btn-toast-install') as HTMLButtonElement;
const btnToastOpenEl = document.getElementById('btn-toast-open') as HTMLButtonElement;
const btnToastCloseEl = document.getElementById('btn-toast-close') as HTMLButtonElement;
const deliveryBubbleEl = document.getElementById('delivery-bubble') as HTMLDivElement | null;
const deliveryBubbleTitleEl = document.getElementById('delivery-bubble-title') as HTMLDivElement | null;
const deliveryBubbleNameEl = document.getElementById('delivery-bubble-name') as HTMLDivElement | null;
const deliveryBubbleCloseEl = document.getElementById('delivery-bubble-close') as HTMLButtonElement | null;
const engine = new MiniCatEngine(canvas);

let lastReceivedFilePath = '';
let receivedBatchCount = 0;
let deliveryBubbleHideTimer: number | null = null;
let deliveryBubbleHovered = false;

function syncDeliveryBubbleHitRect(): void {
  if (!deliveryBubbleEl || deliveryBubbleEl.classList.contains('hidden')) {
    void invoke('set_delivery_bubble_rect', { rect: null }).catch(() => {});
    syncWin7OverlayFn?.(false);
    return;
  }
  const r = deliveryBubbleEl.getBoundingClientRect();
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  if (r.width <= 2 || r.height <= 2) {
    void invoke('set_delivery_bubble_rect', { rect: null }).catch(() => {});
    return;
  }
  const pad = 4;
  const rect: [number, number, number, number] = [
    Math.max(0, (r.left - pad) / w),
    Math.max(0, (r.top - pad) / h),
    Math.min(1, (r.right + pad) / w),
    Math.min(1, (r.bottom + pad + 8) / h),
  ];
  void invoke('set_delivery_bubble_rect', { rect }).catch(() => {});
  syncWin7OverlayFn?.(false);
}

function positionDeliveryBubble(): void {
  if (!deliveryBubbleEl || deliveryBubbleEl.classList.contains('hidden')) return;
  const anchor = engine.getHeadAnchorCss();
  const halfW = Math.max(96, deliveryBubbleEl.offsetWidth / 2 || 110);
  const bubbleH = Math.max(66, deliveryBubbleEl.offsetHeight || 72);
  const clampedX = Math.max(halfW + 8, Math.min(window.innerWidth - halfW - 8, anchor.x));
  const clampedY = Math.max(bubbleH + 10, Math.min(window.innerHeight - 16, anchor.y - 6));
  deliveryBubbleEl.style.left = `${clampedX}px`;
  deliveryBubbleEl.style.top = `${clampedY}px`;
  syncDeliveryBubbleHitRect();
}

function hideDeliveryBubble(): void {
  if (deliveryBubbleHideTimer !== null) {
    window.clearTimeout(deliveryBubbleHideTimer);
    deliveryBubbleHideTimer = null;
  }
  receivedBatchCount = 0;
  if (deliveryBubbleEl && !deliveryBubbleEl.classList.contains('hidden')) {
    deliveryBubbleEl.classList.add('hidden');
  }
  syncDeliveryBubbleHitRect();
}

function scheduleDeliveryBubbleAutoHide(): void {
  if (deliveryBubbleHideTimer !== null) {
    window.clearTimeout(deliveryBubbleHideTimer);
    deliveryBubbleHideTimer = null;
  }
  deliveryBubbleHideTimer = window.setTimeout(() => {
    if (deliveryBubbleHovered) {
      scheduleDeliveryBubbleAutoHide();
      return;
    }
    hideDeliveryBubble();
  }, 18000);
}

function showDeliveryBubble(fileName: string, savedPath: string): void {
  if (!deliveryBubbleEl) return;
  const alreadyVisible = !deliveryBubbleEl.classList.contains('hidden');
  receivedBatchCount = alreadyVisible ? receivedBatchCount + 1 : 1;
  lastReceivedFilePath = savedPath;

  if (deliveryBubbleTitleEl) {
    deliveryBubbleTitleEl.textContent =
      receivedBatchCount > 1
        ? `收到 ${receivedBatchCount} 个快递文件啦！`
        : '有快递文件到啦！';
  }
  if (deliveryBubbleNameEl) {
    deliveryBubbleNameEl.textContent =
      receivedBatchCount > 1 ? `${fileName} 等 ${receivedBatchCount} 个文件` : fileName;
    deliveryBubbleNameEl.title = fileName;
  }
  deliveryBubbleEl.classList.remove('hidden');
  requestAnimationFrame(() => {
    positionDeliveryBubble();
  });
  scheduleDeliveryBubbleAutoHide();
}

function updateScaleSliderVisual(scaleVal: number): void {
  const pctNum = Math.round(Math.max(20, Math.min(150, scaleVal * 100)));
  if (scaleSliderEl) {
    scaleSliderEl.value = String(pctNum);
    const fillPct = ((pctNum - 20) / (150 - 20)) * 100;
    scaleSliderEl.style.setProperty('--pct', `${fillPct.toFixed(1)}%`);
  }
  if (scaleValueEl) {
    scaleValueEl.textContent = `${pctNum}%`;
  }
}

function syncMenuUI(): void {
  const setCheck = (id: string, on: boolean) => {
    const el = document.getElementById(id);
    if (el) el.textContent = on ? '✓' : '';
  };
  setCheck('chk-privacy', settings.privacyPasswordGuard !== false);
  setCheck('chk-bubbles', settings.showKeyBubbles);
  setCheck('chk-coin-popups', settings.showCoinPopups !== false);
  setCheck('chk-lock', settings.clickThroughLocked);
  setCheck('chk-sound', settings.soundEnabled);
  setCheck('chk-top', settings.alwaysOnTop);
  setCheck('chk-autostart', settings.autostart);
  setCheck('chk-mcp', settings.mcpEnabled);
  setCheck('chk-flying', settings.flyingToys !== false);
  setCheck('chk-trash', settings.trashHelper !== false);
  setCheck('chk-lan-sync', Boolean(settings.lanSyncEnabled));

  const lanHintEl = document.getElementById('lan-sync-hint');
  if (lanHintEl) {
    lanHintEl.textContent = formatLanStatusHint({
      enabled: Boolean(settings.lanSyncEnabled),
      running: lanStatus.running,
      connectedPeerCount: lanStatus.connectedPeerCount,
    });
    lanHintEl.classList.toggle('copied', isLanConnected());
  }

  const linkageBannerEl = document.getElementById('menu-linkage-banner');
  const linkageSubEl = document.getElementById('menu-linkage-sub');
  const linkageCtaEl = document.getElementById('menu-linkage-cta');
  if (linkageBannerEl) {
    const lanOn = Boolean(settings.lanSyncEnabled);
    const connected = isLanConnected();
    linkageBannerEl.classList.toggle('enabled', lanOn && !connected);
    linkageBannerEl.classList.toggle('connected', connected);
    if (linkageSubEl) {
      if (connected) {
        linkageSubEl.textContent = `已连接 ${lanStatus.connectedPeerCount} 台手机 · 快递秒传中`;
      } else if (lanOn) {
        linkageSubEl.textContent = '局域网已开启 · 点击扫码配对';
      } else {
        linkageSubEl.textContent = '扫码配对 · 快传文件 / 剪贴板';
      }
    }
    if (linkageCtaEl) {
      linkageCtaEl.textContent = connected ? '已连接' : lanOn ? '配对码 ›' : '去连接 ›';
    }
  }

  const saveDirHintEl = document.getElementById('save-dir-hint');
  if (saveDirHintEl) {
    const hasCustom = Boolean(settings.receivedFilesDir && settings.receivedFilesDir.trim());
    saveDirHintEl.textContent = hasCustom ? '自定义' : '默认';
    saveDirHintEl.classList.toggle('copied', hasCustom);
  }

  if (!sliderDragging) {
    updateScaleSliderVisual(settings.scale);
  }

  const kbLayout: KeyboardLayoutId = settings.keyboardLayout === '108' ? '108' : '65';
  const kbOrient: KeyboardOrientation = settings.keyboardOrientation === 'viewer' ? 'viewer' : 'cat';
  document.querySelectorAll<HTMLButtonElement>('[data-kblayout]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.kblayout === kbLayout);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-kborient]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.kborient === kbOrient);
  });

  const activeCat = catList.find((c) => c.id === settings.catBreed) ?? catList[0];

  const headerEl = document.getElementById('menu-header');
  if (headerEl && activeCat) {
    const emoji = activeCat.emoji || '🐱';
    headerEl.textContent = `${emoji} MiniCat ${activeCat.name}`;
    headerEl.style.color = activeCat.accentColor || '#c8f538';
  }

  engine.showKeyBubbles = settings.showKeyBubbles;
  engine.setCatAppearance(activeCat?.id || 'black', activeCat);
  engine.setKeyboardConfig(kbLayout, kbOrient);
  engine.setDeskTheme(settings.deskTheme || 'classic');
  engine.setEquippedAccessory(settings.equippedAccessory || 'none');
  engine.setEquippedNeckwear(settings.equippedNeckwear || 'none');
  engine.setEquippedDeskProp(settings.equippedDeskProp || 'none');
  engine.setCritterSkin(settings.critterSkin || 'random');
  engine.setTypingSound(settings.typingSound || 'none');
  engine.setFlyingToysEnabled(settings.flyingToys !== false);
  engine.setPhoneDropEligible(isLanConnected());
  if (!shouldActivateFileDrag(settings.trashHelper !== false, isLanConnected())) {
    engine.setFileDrag(false);
  }
  if (!sliderDragging) {
    engine.setRenderScale(settings.scale);
  }
  catAudio.setEnabled(settings.soundEnabled);
  syncWalletUI();
}

function syncWalletUI(): void {
  if (!currentWallet) return;
  const coinsNumEl = document.getElementById('menu-wallet-coins-num');
  const subEl = document.getElementById('menu-wallet-sub');
  if (coinsNumEl) {
    coinsNumEl.textContent = currentWallet.coins.toLocaleString();
  }
  const workCap = currentWallet.dailyWorkCoinCap || 2_000;
  const workCoins =
    currentWallet.todayWorkCoins ?? Math.floor(currentWallet.todayInputs / 15);
  const onStrike = workCoins >= workCap || currentWallet.todayInputs >= currentWallet.dailyCap;
  if (subEl) {
    if (onStrike) {
      subEl.textContent = `今日 +${currentWallet.todayCoinsEarned} · 挣满${workCap.toLocaleString()}条已罢工`;
    } else {
      const flowTxt =
        currentWallet.flowMultiplier > 1.05 ? ` · 心流 ${currentWallet.flowMultiplier}x` : '';
      subEl.textContent = `今日 +${currentWallet.todayCoinsEarned} · 差${currentWallet.inputsToNextCoin}拍+1鱼干${flowTxt}`;
    }
  }
  engine.setIntimacyLevel(currentWallet.intimacyLevel);
  engine.setTodayCoinsEarned(currentWallet.todayCoinsEarned);
  engine.setStrikeMode(onStrike);
}

function computeMenuNormalizedRect(): [number, number, number, number] | null {
  if (menuEl.classList.contains('hidden')) return null;
  const r = menuEl.getBoundingClientRect();
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  if (r.width <= 2 || r.height <= 2) return null;
  const pad = 4;
  return [
    Math.max(0, (r.left - pad) / w),
    Math.max(0, (r.top - pad) / h),
    Math.min(1, (r.right + pad) / w),
    Math.min(1, (r.bottom + pad) / h),
  ];
}

function closeContextMenu(): void {
  if (!menuEl.classList.contains('hidden')) {
    menuEl.classList.add('hidden');
    void invoke('set_menu_open', { open: false, rect: null });
    syncWin7OverlayFn?.(false);
  }
}

function openContextMenu(clientX: number, clientY: number): void {
  syncMenuUI();
  menuEl.classList.remove('hidden');

  const rect = menuEl.getBoundingClientRect();
  const maxX = Math.max(8, window.innerWidth - rect.width - 8);
  const maxY = Math.max(8, window.innerHeight - rect.height - 8);
  menuEl.style.left = `${Math.max(8, Math.min(clientX, maxX))}px`;
  menuEl.style.top = `${Math.max(8, Math.min(clientY, maxY))}px`;

  const normRect = computeMenuNormalizedRect();
  void invoke('set_menu_open', { open: true, rect: normRect });
  syncWin7OverlayFn?.(true);
}

async function applySettingsPatch(patch: Partial<AppSettings>): Promise<void> {
  settings = { ...settings, ...patch };
  syncMenuUI();
  settings = await invoke<AppSettings>('update_settings', { patch: settings });
  syncMenuUI();
}

async function copyMcpConfig(): Promise<void> {
  const hint = document.getElementById('mcp-copy-hint');
  try {
    const jsonText = await invoke<string>('get_mcp_config');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(jsonText);
    } else {
      const ta = document.createElement('textarea');
      ta.value = jsonText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (hint) {
      hint.textContent = '✓ 已复制';
      hint.classList.add('copied');
      setTimeout(() => {
        hint.textContent = 'AI 捏猫';
        hint.classList.remove('copied');
      }, 1800);
    }
  } catch (err) {
    console.error('Failed to copy MCP config:', err);
  }
}

async function createDesktopShortcut(): Promise<void> {
  const hint = document.getElementById('shortcut-hint');
  try {
    await invoke<string>('create_desktop_shortcut');
    if (hint) {
      hint.textContent = '✓ 已创建';
      hint.classList.add('copied');
      setTimeout(() => {
        hint.textContent = 'MiniCat';
        hint.classList.remove('copied');
      }, 1800);
    }
  } catch (err) {
    console.error('Failed to create desktop shortcut:', err);
  }
}

function setUpdateHint(text: string, mode: 'default' | 'ready' | 'error' = 'default'): void {
  const hint = document.getElementById('update-hint');
  if (!hint) return;
  hint.textContent = text;
  hint.classList.remove('update-ready', 'update-error');
  if (mode === 'ready') hint.classList.add('update-ready');
  else if (mode === 'error') hint.classList.add('update-error');
}

function hideUpdateToast(): void {
  if (toastAutoHideTimer !== null) {
    window.clearTimeout(toastAutoHideTimer);
    toastAutoHideTimer = null;
  }
  if (!updateToastEl.classList.contains('hidden')) {
    updateToastEl.classList.add('hidden');
    void invoke('set_update_banner_open', { open: false });
    syncWin7OverlayFn?.(false);
  }
}

function showUpdateToast(
  text: string,
  options: {
    showInstall?: boolean;
    showOpen?: boolean;
    openLabel?: string;
    onInstall?: (() => void) | null;
    onOpen?: (() => void) | null;
    autoHideMs?: number;
    busy?: boolean;
  } = {},
): void {
  if (toastAutoHideTimer !== null) {
    window.clearTimeout(toastAutoHideTimer);
    toastAutoHideTimer = null;
  }
  toastInstallHandler = options.onInstall ?? null;
  toastOpenHandler = options.onOpen ?? null;
  updateToastTextEl.textContent = text;
  btnToastInstallEl.classList.toggle('hidden', !options.showInstall);
  btnToastInstallEl.disabled = Boolean(options.busy);
  btnToastOpenEl.textContent = options.openLabel ?? '发布页';
  btnToastOpenEl.classList.toggle('hidden', !options.showOpen);
  updateToastEl.classList.remove('hidden');
  void invoke('set_update_banner_open', { open: true });
  requestAnimationFrame(() => syncWin7OverlayFn?.(false));

  if (options.autoHideMs && options.autoHideMs > 0) {
    toastAutoHideTimer = window.setTimeout(() => {
      hideUpdateToast();
    }, options.autoHideMs);
  }
}

function showNotificationToast(
  text: string,
  options: { autoHideMs?: number; actionLabel?: string; onAction?: () => void } = {},
): void {
  showUpdateToast(text, {
    showInstall: false,
    showOpen: Boolean(options.actionLabel && options.onAction),
    openLabel: options.actionLabel,
    onInstall: null,
    onOpen: options.onAction ?? null,
    autoHideMs: options.autoHideMs,
  });
}

function scheduleReportMood(mood: CatMood): void {
  if (moodReportTimer !== null) {
    window.clearTimeout(moodReportTimer);
  }
  moodReportTimer = window.setTimeout(() => {
    moodReportTimer = null;
    if (!shouldReportMoodTransition(lastReportedMood, mood)) return;
    lastReportedMood = mood;
    if (isLanConnected()) {
      void invoke('report_cat_mood', { mood }).catch(() => {});
    }
  }, 500);
}

function handleUpdateProgressEvent(ev: UpdateProgressEvent, fromManual = false): void {
  if (ev.info) {
    latestUpdateInfo = ev.info;
    appVersion = ev.info.currentVersion || appVersion;
  }

  switch (ev.stage) {
    case 'checking':
      updateBusy = true;
      setUpdateHint('检测中...');
      showUpdateToast('🔍 正在检查新版本...', { busy: true });
      break;
    case 'available':
      updateBusy = false;
      if (latestUpdateInfo?.hasUpdate) {
        const ver = latestUpdateInfo.latestVersion;
        const isMsix = latestUpdateInfo.installKind === 'windows-msix';
        setUpdateHint(`⬆ v${ver}`, 'ready');
        if (fromManual || dismissedVersion !== ver) {
          const releaseUrl =
            latestUpdateInfo?.releaseUrl || 'https://github.com/xpfyg/minicat/releases/latest';
          showUpdateToast(
            isMsix ? `✨ 远端最新 v${ver}（商店版请点右侧进微软商店更新）` : `✨ 发现新版本 v${ver}`,
            {
              showInstall: !isMsix && Boolean(latestUpdateInfo.downloadUrl),
              showOpen: isMsix || !latestUpdateInfo.downloadUrl,
              openLabel: isMsix ? '微软商店' : '发布页',
              onInstall: () => void triggerInstallUpdate(),
              onOpen: () => void invoke('open_release_page', { url: releaseUrl }),
            },
          );
        }
      }
      break;
    case 'up_to_date': {
      updateBusy = false;
      const isMsix = latestUpdateInfo?.installKind === 'windows-msix';
      setUpdateHint(`✓ v${appVersion}`);
      showUpdateToast(
        isMsix ? `✓ 当前 v${appVersion}（商店版由微软商店推送更新）` : `✓ 已是最新版本 v${appVersion}`,
        { autoHideMs: 3000 },
      );
      break;
    }
    case 'downloading':
    case 'verifying':
    case 'installing':
      updateBusy = true;
      setUpdateHint('更新中...', 'ready');
      showUpdateToast(`⏳ ${ev.message}`, { busy: true });
      break;
    case 'error':
      updateBusy = false;
      setUpdateHint('检查失败', 'error');
      {
        const releaseUrl =
          latestUpdateInfo?.releaseUrl || 'https://github.com/xpfyg/minicat/releases/latest';
        showUpdateToast(`⚠ ${ev.message}`, {
          showOpen: true,
          openLabel: '发布页',
          onOpen: () => void invoke('open_release_page', { url: releaseUrl }),
          autoHideMs: 5200,
        });
      }
      break;
  }
}

async function triggerInstallUpdate(): Promise<void> {
  if (updateBusy || !latestUpdateInfo || !latestUpdateInfo.hasUpdate) return;
  updateBusy = true;
  closeContextMenu();
  showUpdateToast(`⏳ 正在下载 v${latestUpdateInfo.latestVersion}...`, { busy: true });
  setUpdateHint('下载中...', 'ready');
  try {
    await invoke('install_update', { info: latestUpdateInfo });
  } catch (err) {
    updateBusy = false;
    const msg = typeof err === 'string' ? err : String(err);
    setUpdateHint('更新失败', 'error');
    const releaseUrl =
      latestUpdateInfo?.releaseUrl || 'https://github.com/xpfyg/minicat/releases/latest';
    showUpdateToast(`⚠ ${msg}`, {
      showOpen: true,
      openLabel: '发布页',
      onOpen: () => void invoke('open_release_page', { url: releaseUrl }),
      autoHideMs: 6500,
    });
  }
}

async function triggerManualUpdateCheck(): Promise<void> {
  if (updateBusy) return;
  // If we already know an update is ready, clicking the menu item immediately starts installing it!
  if (latestUpdateInfo?.hasUpdate && latestUpdateInfo.downloadUrl) {
    await triggerInstallUpdate();
    return;
  }
  updateBusy = true;
  setUpdateHint('检测中...');
  closeContextMenu();
  showUpdateToast('🔍 正在检查新版本...', { busy: true });
  try {
    const info = await invoke<UpdateInfo>('check_for_update');
    handleUpdateProgressEvent(
      {
        stage: info.hasUpdate ? 'available' : 'up_to_date',
        message: info.hasUpdate
          ? `发现新版本 v${info.latestVersion}`
          : `已是最新版本 v${info.currentVersion}`,
        info,
      },
      true,
    );
  } catch (err) {
    const msg = typeof err === 'string' ? err : String(err);
    handleUpdateProgressEvent({ stage: 'error', message: msg, info: null }, true);
  }
}

async function bootstrap(): Promise<void> {
  engine.start();
  engine.onMoodChange = (mood) => {
    scheduleReportMood(mood);
  };

  // Hide Windows-only desktop shortcut button on macOS
  if (/Mac/i.test(navigator.platform) || /Macintosh/i.test(navigator.userAgent)) {
    const shortcutBtn = document.getElementById('btn-desktop-shortcut');
    if (shortcutBtn) shortcutBtn.style.display = 'none';
  }

  try {
    const [loadedSettings, loadedCats, loadedVer, loadedWallet, loadedLanStatus] =
      await Promise.all([
        invoke<AppSettings>('get_settings'),
        invoke<CatSkinConfig[]>('get_cats'),
        invoke<string>('get_app_version'),
        invoke<WalletSnapshot>('get_wallet'),
        invoke<LanSyncStatus>('get_lan_sync_status').catch(() => lanStatus),
      ]);
    settings = loadedSettings;
    currentWallet = loadedWallet;
    lanStatus = loadedLanStatus;
    lastTodayCoinsEarned = loadedWallet.todayCoinsEarned;
    lastTodayDate = loadedWallet.todayDate;
    lastKnownLockState = settings.clickThroughLocked;
    if (Array.isArray(loadedCats) && loadedCats.length > 0) {
      catList = loadedCats;
    }
    if (loadedVer) {
      appVersion = loadedVer;
      setUpdateHint(`v${appVersion}`);
    }
    syncMenuUI();
  } catch (err) {
    console.error('Failed to load settings or cats:', err);
  }

  await listen<UpdateProgressEvent>('mini-update-status', (ev) => {
    handleUpdateProgressEvent(ev.payload, false);
  });

  await listen('mini-instance-wake', () => {
    showUpdateToast('🐾 MiniCat 已在桌面运行中', { autoHideMs: 2200 });
  });

  btnToastInstallEl.addEventListener('click', (e) => {
    e.stopPropagation();
    toastInstallHandler?.();
  });

  btnToastOpenEl.addEventListener('click', (e) => {
    e.stopPropagation();
    toastOpenHandler?.();
  });

  btnToastCloseEl.addEventListener('click', (e) => {
    e.stopPropagation();
    if (latestUpdateInfo?.hasUpdate) {
      dismissedVersion = latestUpdateInfo.latestVersion;
    }
    hideUpdateToast();
  });

  if (scaleSliderEl) {
    scaleSliderEl.addEventListener('pointerdown', () => {
      sliderDragging = true;
    });
    scaleSliderEl.addEventListener('input', () => {
      sliderDragging = true;
      const nextScale = Math.max(0.2, Math.min(1.5, Number(scaleSliderEl.value) / 100));
      updateScaleSliderVisual(nextScale);
      engine.setRenderScale(nextScale);
    });
    const commitSliderScale = () => {
      sliderDragging = false;
      const nextScale = Math.max(0.2, Math.min(1.5, Number(scaleSliderEl.value) / 100));
      void applySettingsPatch({ scale: nextScale });
    };
    scaleSliderEl.addEventListener('change', commitSliderScale);
    scaleSliderEl.addEventListener('pointerup', () => {
      sliderDragging = false;
    });
  }

  if (scaleValueEl) {
    scaleValueEl.addEventListener('click', (e) => {
      e.stopPropagation();
      sliderDragging = false;
      updateScaleSliderVisual(1.0);
      void applySettingsPatch({ scale: 1.0 });
    });
  }

  await listen<AppSettings>('mini-settings', (ev) => {
    const prevLock = lastKnownLockState;
    settings = ev.payload;
    lastKnownLockState = settings.clickThroughLocked;
    syncMenuUI();
    if (prevLock !== null && prevLock !== settings.clickThroughLocked) {
      if (settings.clickThroughLocked) {
        showUpdateToast('🔒 已锁定穿透（按住 Alt 点击或 ^ 托盘解锁）', { autoHideMs: 4200 });
      } else {
        showUpdateToast('🔓 已解除穿透，可直接拖动或右键', { autoHideMs: 2200 });
      }
    }
  });

  await listen<CatSkinConfig[]>('mini-cats', (ev) => {
    if (Array.isArray(ev.payload) && ev.payload.length > 0) {
      catList = ev.payload;
      syncMenuUI();
    }
  });

  await listen<WalletSnapshot>('mini-wallet', (ev) => {
    const w = ev.payload;
    const sameDay = lastTodayDate === w.todayDate;
    const prevEarned = sameDay ? (lastTodayCoinsEarned ?? w.todayCoinsEarned) : 0;
    lastTodayDate = w.todayDate;
    lastTodayCoinsEarned = w.todayCoinsEarned;

    currentWallet = w;
    syncWalletUI();

    if (settings.showCoinPopups !== false) {
      if (w.justEarned > 0 && w.bonusReason) {
        engine.spawnCoinPop(w.justEarned, w.bonusReason);
      } else {
        const prevHundred = Math.floor(prevEarned / 100);
        const curHundred = Math.floor(w.todayCoinsEarned / 100);
        if (curHundred > prevHundred) {
          const gainedHundreds = (curHundred - prevHundred) * 100;
          engine.spawnCoinPop(gainedHundreds, `今日已挣 ${curHundred * 100} 小鱼干`);
        }
      }
    }
    if (w.dailyCapJustReached) {
      showUpdateToast('今日已挣满 2,000 条小鱼干！触发喵星劳动法，本喵正式罢工拒绝加班！', {
        autoHideMs: 5600,
      });
    }
  });

  await listen<InputEvent>('mini-input', (ev) => {
    const p = ev.payload;
    switch (p.kind) {
      case 'keyDown':
        if (p.vk === 0x1b && !menuEl.classList.contains('hidden')) {
          closeContextMenu();
        }
        engine.onKeyDown(p.vk, p.repeat);
        if (!p.repeat && settings.typingSound && settings.typingSound !== 'none') {
          catAudio.playTypingSound(settings.typingSound, p.vk, engine.privacyMode);
        }
        break;
      case 'keyUp':
        engine.onKeyUp(p.vk);
        break;
      case 'mouseMove':
        engine.onGlobalMouseMove(p.nx, p.ny);
        break;
      case 'mouseDown':
        engine.onMouseDown(p.button);
        if (settings.typingSound && settings.typingSound !== 'none') {
          catAudio.playTypingSound(settings.typingSound, 0x20, engine.privacyMode);
        }
        break;
      case 'mouseUp':
        engine.onMouseUp(p.button);
        break;
      case 'mouseWheel':
        engine.onMouseWheel();
        break;
      case 'privacyTyping':
        engine.onPrivacyTyping();
        if (settings.typingSound && settings.typingSound !== 'none') {
          catAudio.playTypingSound(settings.typingSound, 0x41, true);
        }
        break;
    }
  });

  await listen<boolean>('mini-privacy', (ev) => {
    engine.setPrivacyMode(Boolean(ev.payload));
  });

  await listen<boolean>('mini-media', (ev) => {
    engine.setMusicPlaying(Boolean(ev.payload));
  });

  await listen<LanSyncStatus>('mini-lan-status', (ev) => {
    lanStatus = ev.payload;
    engine.setPhoneDropEligible(isLanConnected());
    syncMenuUI();
  });

  await listen<{ action: 'commit' | 'backspace' | 'enter'; count: number }>(
    'mini-remote-typing',
    (ev) => {
      engine.onRemoteTyping(ev.payload.action);
    },
  );

  await listen<{
    transferId: string;
    direction: string;
    fileName: string;
    sentBytes: number;
    totalBytes: number;
    status: string;
  }>('mini-file-transfer-progress', (ev) => {
    const p = ev.payload;
    if (p.direction === 'inbound' && p.status === 'receiving') {
      const ratio = p.totalBytes > 0 ? p.sentBytes / p.totalBytes : 0;
      engine.onFileIncomingProgress(p.fileName, ratio);
    }
  });

  await listen<{ transferId: string; fileName: string; savedPath: string; sizeBytes: number }>(
    'mini-file-received',
    (ev) => {
      const { fileName, savedPath } = ev.payload;
      engine.onFileReceivedFromPhone(fileName);
      showDeliveryBubble(fileName, savedPath);
    },
  );

  if (deliveryBubbleEl) {
    const openDeliveredFile = () => {
      const targetPath = lastReceivedFilePath;
      hideDeliveryBubble();
      if (targetPath) {
        void invoke('reveal_received_file', { path: targetPath }).catch(() => {
          void invoke('open_received_folder').catch(() => {});
        });
      } else {
        void invoke('open_received_folder').catch(() => {});
      }
    };
    deliveryBubbleEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    deliveryBubbleEl.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });
    deliveryBubbleEl.addEventListener('mouseenter', () => {
      deliveryBubbleHovered = true;
    });
    deliveryBubbleEl.addEventListener('mouseleave', () => {
      deliveryBubbleHovered = false;
    });
    deliveryBubbleEl.addEventListener('click', (e) => {
      e.stopPropagation();
      openDeliveredFile();
    });
    deliveryBubbleEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDeliveredFile();
      }
    });
  }

  deliveryBubbleCloseEl?.addEventListener('click', (e) => {
    e.stopPropagation();
    hideDeliveryBubble();
  });

  window.addEventListener('resize', () => {
    positionDeliveryBubble();
    if (!menuEl.classList.contains('hidden')) {
      void invoke('set_menu_open', { open: true, rect: computeMenuNormalizedRect() });
    }
  });

  await listen('mini-close-menu', () => {
    closeContextMenu();
  });

  await listen<{ kind: 'text' | 'image_png'; updatedAt: number; byteLen: number }>(
    'mini-clipboard-received',
    () => {
      engine.onClipboardSynced();
      showNotificationToast('📋 已从手机同步剪贴板', { autoHideMs: 2400 });
    },
  );

  // While the cursor is "transformed" into a flying critter, hide the real system pointer.
  // Rust restores it automatically if these keepalives stop (watchdog) or the app exits.
  let cursorHidden = false;
  let lastCursorKeepalive = 0;
  window.setInterval(() => {
    const want =
      !petDragging &&
      settings.flyingToys !== false &&
      menuEl.classList.contains('hidden') &&
      engine.isCritterActive();
    const now = performance.now();
    if (want !== cursorHidden || (want && now - lastCursorKeepalive > 500)) {
      cursorHidden = want;
      lastCursorKeepalive = now;
      void invoke('set_cursor_hidden', { hidden: want });
    }
    if (want && now - lastCritterInteractionAt > 46000) {
      lastCritterInteractionAt = now;
      void invoke<WalletSnapshot | null>('record_intimacy_interaction', { kind: 'critter' }).catch(() => {});
    }
  }, 100);

  // Drag files anywhere -> the cat pulls a trash can from behind its back; drop on it -> recycle bin.
  let watcherDragActive = false;
  let webviewDragInside = false;
  const fallbackTrashSide = (): 'left' | 'right' =>
    window.screenX + window.innerWidth / 2 < window.screen.width / 2 ? 'right' : 'left';

  await listen<FileDragInfo>('mini-file-drag', (ev) => {
    const p = ev.payload;
    watcherDragActive = Boolean(p.active);
    const trashOn = settings.trashHelper !== false;
    const phoneOn = isLanConnected();
    if (!shouldActivateFileDrag(trashOn, phoneOn)) return;
    if (p.active) {
      engine.setFileDrag(true, p.count, p.side === 'right' ? 'right' : 'left', {
        showTrash: trashOn,
        allowPhoneDrop: phoneOn,
      });
    } else if (!webviewDragInside) {
      engine.setFileDrag(false);
    }
  });

  try {
    await getCurrentWebview().onDragDropEvent(async (event) => {
      const trashOn = settings.trashHelper !== false;
      const phoneOn = isLanConnected();
      if (!shouldActivateFileDrag(trashOn, phoneOn)) return;
      const payload = event.payload;
      if (payload.type === 'enter') {
        webviewDragInside = true;
        void invoke('set_file_drop_active', { active: true });
        engine.setFileDrag(
          true,
          payload.paths.length,
          watcherDragActive ? undefined : fallbackTrashSide(),
          { showTrash: trashOn, allowPhoneDrop: phoneOn },
        );
        engine.setFileDragCount(payload.paths.length);
        const dpr = Math.max(window.devicePixelRatio || 1, 1);
        const pt = engine.clientToLogical(payload.position.x / dpr, payload.position.y / dpr);
        engine.updateDragHover(pt.x, pt.y);
      } else if (payload.type === 'over') {
        const dpr = Math.max(window.devicePixelRatio || 1, 1);
        const pt = engine.clientToLogical(payload.position.x / dpr, payload.position.y / dpr);
        engine.updateDragHover(pt.x, pt.y);
      } else if (payload.type === 'leave') {
        webviewDragInside = false;
        void invoke('set_file_drop_active', { active: false });
        if (!watcherDragActive) engine.setFileDrag(false);
      } else if (payload.type === 'drop') {
        webviewDragInside = false;
        void invoke('set_file_drop_active', { active: false });
        const dpr = Math.max(window.devicePixelRatio || 1, 1);
        const pt = engine.clientToLogical(payload.position.x / dpr, payload.position.y / dpr);
        const overTrash = engine.isPointOverTrash(pt.x, pt.y) || engine.isCursorOverTrash();
        const overCat = engine.isPointOverCat(pt.x, pt.y) || engine.isCatDropHovered();
        const target = resolveDropTarget({
          overCat,
          overTrash,
          trashHelperEnabled: trashOn,
          lanConnected: phoneOn,
          fileCount: payload.paths.length,
        });
        if (target === 'trash') {
          try {
            const moved = await invoke<number>('trash_files', { paths: payload.paths });
            if (moved > 0) {
              engine.onTrashSwallowed(moved);
            }
          } catch (err) {
            console.error('Failed to move files to recycle bin:', err);
            showNotificationToast(`⚠ ${typeof err === 'string' ? err : '无法移到回收站'}`, {
              autoHideMs: 3200,
            });
          }
        } else if (target === 'phone') {
          try {
            await invoke<string[]>('send_files_to_phone', { paths: payload.paths });
            engine.onFilesSentToPhone(payload.paths.length);
            showNotificationToast(`📱 已发送 ${payload.paths.length} 个文件到手机`, {
              autoHideMs: 3200,
            });
          } catch (err) {
            console.error('Failed to send files to phone:', err);
            showNotificationToast(`⚠ ${typeof err === 'string' ? err : '发送文件到手机失败'}`, {
              autoHideMs: 3600,
            });
          }
        }
        engine.setFileDrag(false);
      }
    });
  } catch (err) {
    console.error('Drag & drop listener unavailable:', err);
  }

  await listen<WindowCursorInfo>('mini-cursor', (ev) => {
    const c = ev.payload;
    altOverride = Boolean(c.altOverride);
    engine.onWindowCursor(c.relX, c.relY, c.overCat);
    const interactive = !settings.clickThroughLocked || altOverride;
    canvas.classList.toggle('pet-hover', c.overCat && interactive);

    const now = performance.now();
    if (engine.getPetEnergy() > 0.68 && now - lastPetInteractionAt > 36000) {
      lastPetInteractionAt = now;
      void invoke<WalletSnapshot | null>('record_intimacy_interaction', { kind: 'pet' }).catch(() => {});
    }
  });

  // Clicking anywhere outside #context-menu inside the pet window immediately dismisses it
  // without accidentally starting a window drag or reopening the menu on empty space.
  window.addEventListener(
    'mousedown',
    (e) => {
      if (menuEl.classList.contains('hidden')) return;
      if (menuEl.contains(e.target as Node)) return;
      if (e.button === 2) {
        const pt = engine.clientToLogical(e.clientX, e.clientY);
        if (engine.isPointOverCat(pt.x, pt.y)) {
          return;
        }
      }
      e.preventDefault();
      e.stopPropagation();
      closeContextMenu();
    },
    true,
  );

  const finishPetDragVisual = () => {
    petDragging = false;
    if (petDragSafetyTimer !== null) {
      window.clearTimeout(petDragSafetyTimer);
      petDragSafetyTimer = null;
    }
    canvas.classList.remove('pet-dragging');
  };

  await listen('mini-drag-end', () => {
    finishPetDragVisual();
  });

  canvas.addEventListener('dragstart', (e) => {
    e.preventDefault();
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0 && petDragging) {
      void invoke('end_window_drag').catch(() => {});
    }
  });

  // Left-click drag to reposition transparent window via native Rust cursor tracking
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    closeContextMenu();
    if (settings.clickThroughLocked && !altOverride && !e.altKey) return;
    e.preventDefault();
    petDragging = true;
    canvas.classList.add('pet-dragging');
    if (cursorHidden) {
      cursorHidden = false;
      void invoke('set_cursor_hidden', { hidden: false }).catch(() => {});
    }
    if (petDragSafetyTimer !== null) {
      window.clearTimeout(petDragSafetyTimer);
    }
    petDragSafetyTimer = window.setTimeout(() => {
      finishPetDragVisual();
    }, 15000);

    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const grabRx = Math.max(0.02, Math.min(0.98, e.clientX / vw));
    const grabRy = Math.max(0.02, Math.min(0.98, e.clientY / vh));
    void invoke('begin_window_drag', { grabRx, grabRy }).catch(() => {
      finishPetDragVisual();
    });
  });

  // Right-click opens sleek dark glass settings menu
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (settings.clickThroughLocked && !altOverride && !e.altKey) return;
    if (!menuEl.classList.contains('hidden')) {
      const pt = engine.clientToLogical(e.clientX, e.clientY);
      if (!engine.isPointOverCat(pt.x, pt.y)) {
        closeContextMenu();
        return;
      }
    }
    openContextMenu(e.clientX, e.clientY);
  });

  window.addEventListener('blur', () => {
    closeContextMenu();
    if (petDragging) {
      void invoke('end_window_drag').catch(() => {});
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeContextMenu();
  });

  menuEl.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>(
      '[data-action], [data-scale], [data-kblayout], [data-kborient]',
    );
    if (!target) return;

    const kbLayoutAttr = target.dataset.kblayout;
    if (kbLayoutAttr === '65' || kbLayoutAttr === '108') {
      void applySettingsPatch({ keyboardLayout: kbLayoutAttr });
      closeContextMenu();
      return;
    }

    const kbOrientAttr = target.dataset.kborient;
    if (kbOrientAttr === 'cat' || kbOrientAttr === 'viewer') {
      void applySettingsPatch({ keyboardOrientation: kbOrientAttr });
      closeContextMenu();
      return;
    }

    const scaleAttr = target.dataset.scale;
    if (scaleAttr) {
      void applySettingsPatch({ scale: Number(scaleAttr) });
      closeContextMenu();
      return;
    }

    switch (target.dataset.action) {
      case 'open-shop':
        void invoke('open_shop_window').catch((err) => {
          showUpdateToast(`⚠ ${typeof err === 'string' ? err : String(err)}`, { autoHideMs: 3600 });
        });
        closeContextMenu();
        break;
      case 'toggle-privacy':
        void applySettingsPatch({ privacyPasswordGuard: !(settings.privacyPasswordGuard !== false) });
        break;
      case 'toggle-bubbles':
        void applySettingsPatch({ showKeyBubbles: !settings.showKeyBubbles });
        break;
      case 'toggle-coin-popups':
        void applySettingsPatch({ showCoinPopups: !(settings.showCoinPopups !== false) });
        break;
      case 'toggle-lock':
        void applySettingsPatch({ clickThroughLocked: !settings.clickThroughLocked });
        closeContextMenu();
        break;
      case 'toggle-sound':
        void applySettingsPatch({ soundEnabled: !settings.soundEnabled });
        break;
      case 'toggle-top':
        void applySettingsPatch({ alwaysOnTop: !settings.alwaysOnTop });
        break;
      case 'toggle-autostart':
        void applySettingsPatch({ autostart: !settings.autostart });
        break;
      case 'toggle-flying':
        void applySettingsPatch({ flyingToys: !(settings.flyingToys !== false) });
        break;
      case 'toggle-trash':
        void applySettingsPatch({ trashHelper: !(settings.trashHelper !== false) });
        break;
      case 'toggle-mcp':
        void applySettingsPatch({ mcpEnabled: !settings.mcpEnabled });
        break;
      case 'copy-mcp':
        void copyMcpConfig();
        break;
      case 'toggle-lan-sync':
        void invoke<LanSyncStatus>('set_lan_sync_enabled', {
          enabled: !settings.lanSyncEnabled,
        })
          .then((st) => {
            lanStatus = st;
            settings.lanSyncEnabled = st.enabled;
            syncMenuUI();
          })
          .catch((err) => {
            showNotificationToast(`⚠ ${typeof err === 'string' ? err : String(err)}`, {
              autoHideMs: 3600,
            });
          });
        break;
      case 'open-lan-pairing':
        void invoke('open_shop_window', { tab: 'linkage' }).catch((err) => {
          showNotificationToast(`⚠ ${typeof err === 'string' ? err : String(err)}`, {
            autoHideMs: 3600,
          });
        });
        closeContextMenu();
        break;
      case 'pick-save-dir':
        closeContextMenu();
        void invoke<ReceivedFilesDirInfo | null>('pick_received_files_dir')
          .then((info) => {
            if (info) {
              settings.receivedFilesDir = info.customDir;
              syncMenuUI();
              showNotificationToast(`📁 文件保存位置已设为: ${info.resolvedDir}`, {
                autoHideMs: 3600,
              });
            }
          })
          .catch((err) => {
            showNotificationToast(`⚠ 设置保存位置失败: ${typeof err === 'string' ? err : String(err)}`, {
              autoHideMs: 3600,
            });
          });
        break;
      case 'desktop-shortcut':
        void createDesktopShortcut();
        break;
      case 'check-update':
        void triggerManualUpdateCheck();
        break;
      case 'reset-pos':
        void invoke('reset_position');
        closeContextMenu();
        break;
      case 'quit':
        void invoke('quit_app');
        break;
    }
  });

  // On Windows 7/8 (where Microsoft WebView2 does not support DirectComposition alpha),
  // stream the live 2D Canvas RGBA pixels via zero-copy binary IPC to a native Win32
  // UpdateLayeredWindow(ULW_ALPHA) presenter window for true 256-level per-pixel anti-aliased
  // transparency (zero white box, zero jagged edges) on both Aero and Win7 Basic desktops.
  try {
    const useWin7Ulw = await invoke<boolean>('is_win7_ulw_mode');
    if (useWin7Ulw) {
      document.documentElement.classList.add('win7-ulw-mode');
      const petCtx = canvas.getContext('2d');
      let win7Visible = true;
      let frameBusy = false;
      let lastPresentMs = 0;
      let lastFrameKey = '';
      let lastOverlayKey = '';

      const syncWin7Overlay = (focusMenu = false) => {
        const dpr = Math.max(window.devicePixelRatio || 1, 1);
        const physW = Math.max(1, Math.round(window.innerWidth * dpr));
        const physH = Math.max(1, Math.round(window.innerHeight * dpr));
        const rects: number[] = [];

        if (menuEl && !menuEl.classList.contains('hidden')) {
          const r = menuEl.getBoundingClientRect();
          if (r.width > 2 && r.height > 2) {
            rects.push(
              Math.max(0, Math.floor(r.left * dpr)),
              Math.max(0, Math.floor(r.top * dpr)),
              Math.min(physW, Math.ceil(r.right * dpr)),
              Math.min(physH, Math.ceil(r.bottom * dpr)),
              Math.round(12 * dpr),
            );
          }
        }
        if (updateToastEl && !updateToastEl.classList.contains('hidden')) {
          const r = updateToastEl.getBoundingClientRect();
          if (r.width > 2 && r.height > 2) {
            const top = Math.max(0, Math.floor(r.top * dpr));
            const bot = Math.min(physH, Math.ceil(r.bottom * dpr));
            rects.push(
              Math.max(0, Math.floor(r.left * dpr)),
              top,
              Math.min(physW, Math.ceil(r.right * dpr)),
              bot,
              Math.max(8, Math.round((bot - top) / 2)),
            );
          }
        }
        if (deliveryBubbleEl && !deliveryBubbleEl.classList.contains('hidden')) {
          const r = deliveryBubbleEl.getBoundingClientRect();
          if (r.width > 2 && r.height > 2) {
            rects.push(
              Math.max(0, Math.floor(r.left * dpr)),
              Math.max(0, Math.floor(r.top * dpr)),
              Math.min(physW, Math.ceil(r.right * dpr)),
              Math.min(physH, Math.ceil((r.bottom + 8) * dpr)),
              Math.round(14 * dpr),
            );
          }
        }

        const key = rects.join(',');
        if (!focusMenu && key === lastOverlayKey) return;
        lastOverlayKey = key;
        void invoke('win7_sync_overlay', { rects, focusMenu });
      };
      syncWin7OverlayFn = syncWin7Overlay;

      await listen<{ x: number; y: number }>('mini-win7-contextmenu', (ev) => {
        openContextMenu(ev.payload.x, ev.payload.y);
      });
      await listen('mini-win7-close-menu', () => {
        closeContextMenu();
      });
      await listen<boolean>('mini-win7-visibility', (ev) => {
        win7Visible = Boolean(ev.payload);
        if (win7Visible) {
          lastFrameKey = '';
        }
      });

      const presentWin7Frame = () => {
        if (!win7Visible || frameBusy || !petCtx) return;
        const now = performance.now();
        if (now - lastPresentMs < 28) return;
        const w = canvas.width;
        const h = canvas.height;
        if (w < 8 || h < 8) return;

        const imgData = petCtx.getImageData(0, 0, w, h);
        const u32 = new Uint32Array(
          imgData.data.buffer,
          imgData.data.byteOffset,
          imgData.data.byteLength >>> 2,
        );
        let hash = 2166136261 >>> 0;
        hash = Math.imul(hash ^ w, 16777619) >>> 0;
        hash = Math.imul(hash ^ h, 16777619) >>> 0;
        for (let i = 0; i < u32.length; i++) {
          hash = Math.imul(hash ^ u32[i], 16777619) >>> 0;
        }
        const key = `${w}x${h}:${hash}`;
        if (key === lastFrameKey) return;

        lastFrameKey = key;
        lastPresentMs = now;
        frameBusy = true;
        const payload = new Uint8Array(
          imgData.data.buffer,
          imgData.data.byteOffset,
          imgData.data.byteLength,
        );
        void invoke('win7_present_frame', payload, {
          headers: { 'x-w': String(w), 'x-h': String(h) },
        }).finally(() => {
          frameBusy = false;
        });
      };

      engine.onAfterRender = presentWin7Frame;
      // Kick initial presentation immediately & keep overlay bounds in sync if toast/menu resizes
      setTimeout(presentWin7Frame, 30);
      setInterval(() => syncWin7Overlay(false), 200);
    }
  } catch {
    // Non-Win7 or unsupported: keep native transparency untouched
  }
}

void bootstrap();
