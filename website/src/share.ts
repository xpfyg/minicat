import {
  POSTER_STAMPS,
  POSTER_THEMES,
  buildXiaohongshuNote,
  decodePosterSharePayload,
  renderSharePoster,
  type PosterStampId,
  type PosterThemeId,
} from '../../src/posterGenerator';
import { BUILTIN_WEB_CATS } from './builtinCats';

const ua = navigator.userAgent || '';
const isWeChat = /MicroMessenger/i.test(ua);

const params = new URLSearchParams(window.location.search);
const state = decodePosterSharePayload(params.get('p'), BUILTIN_WEB_CATS);

const offscreenCanvas = document.createElement('canvas');
const posterImg = document.getElementById('mobile-poster-img') as HTMLImageElement | null;
const titleEl = document.getElementById('mobile-note-title');
const bodyEl = document.getElementById('mobile-note-body');
const heroBtn = document.getElementById('btn-xhs-oneclick');
const heroBtnText = document.getElementById('btn-xhs-hero-text');
const dockSubEl = document.getElementById('xhs-dock-sub');
const wxBanner = document.getElementById('wx-guide-banner');
const poseRow = document.getElementById('mobile-pose-row');

let currentDataUrl = '';
let currentPosterFile: File | null = null;
let toastTimer: number | null = null;

function showToast(msg: string, duration = 3400): void {
  const el = document.getElementById('mobile-toast');
  if (!el) return;
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  el.textContent = msg;
  el.classList.remove('hidden');
  toastTimer = window.setTimeout(() => {
    el.classList.add('hidden');
  }, duration);
}

function copyTextSyncFirst(text: string): boolean {
  let ok = false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    ok = document.execCommand('copy');
    ta.remove();
  } catch {
    ok = false;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    void navigator.clipboard.writeText(text).catch(() => {});
    ok = true;
  }
  return ok;
}

function dataUrlToFile(dataUrl: string, fileName: string): File | null {
  try {
    const parts = dataUrl.split(',');
    const bstr = atob(parts[1] || '');
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new File([u8arr], fileName, { type: 'image/png' });
  } catch {
    return null;
  }
}

function canNativeShareFile(file: File | null): boolean {
  if (!file || isWeChat) return false;
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
  };
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') {
    return false;
  }
  try {
    return nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function refreshMobilePoster(): void {
  renderSharePoster(offscreenCanvas, state);
  currentDataUrl = offscreenCanvas.toDataURL('image/png');
  if (posterImg) {
    posterImg.src = currentDataUrl;
  }
  const cleanDate = (state.dateDot || '打卡').replace(/\./g, '');
  currentPosterFile = dataUrlToFile(currentDataUrl, `MiniCat-下班打卡单-${cleanDate}.png`);

  const note = buildXiaohongshuNote(
    state.wallet,
    state.catSkin.name || '小黑猫',
    state.dateDot,
    state.stampId,
  );
  if (titleEl) titleEl.textContent = note.title;
  if (bodyEl) bodyEl.textContent = note.body;

  if (isWeChat) {
    wxBanner?.classList.remove('hidden');
    if (heroBtnText) heroBtnText.textContent = '复制标题与正文';
    if (dockSubEl) {
      dockSubEl.textContent = '微信内请先长按上图存相册，复制文案后打开小红书粘贴即可';
    }
  } else if (canNativeShareFile(currentPosterFile)) {
    if (heroBtnText) heroBtnText.textContent = '复制文案并带图发小红书';
    if (dockSubEl) {
      dockSubEl.textContent = '在弹出的系统面板里选「小红书」即可带图发布';
    }
  } else {
    if (heroBtnText) heroBtnText.textContent = '复制文案并下载原图';
    if (dockSubEl) {
      dockSubEl.textContent = '保存原图并复制文案后，自动打开小红书选图发布';
    }
  }
}

function triggerDownload(): void {
  if (!currentDataUrl) return;
  const cleanDate = (state.dateDot || '打卡').replace(/\./g, '');
  const a = document.createElement('a');
  a.href = currentDataUrl;
  a.download = `MiniCat-下班打卡单-${cleanDate}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function mountPills(): void {
  const themeHost = document.getElementById('mobile-theme-pills');
  const poseHost = document.getElementById('mobile-pose-pills');
  if (poseRow && state.catSkin.id === 'dafeiyu') {
    poseRow.style.display = 'none';
  }

  if (themeHost) {
    themeHost.innerHTML = POSTER_THEMES.map(
      (th) =>
        `<button class="m-pill-btn${th.id === state.theme ? ' active' : ''}" data-theme="${th.id}" type="button">${th.name}</button>`,
    ).join('');
    themeHost.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-theme]');
      if (!btn?.dataset.theme) return;
      state.theme = btn.dataset.theme as PosterThemeId;
      themeHost.querySelectorAll('.m-pill-btn').forEach((el) => {
        el.classList.toggle('active', (el as HTMLElement).dataset.theme === state.theme);
      });
      refreshMobilePoster();
    });
  }

  if (poseHost) {
    poseHost.innerHTML = POSTER_STAMPS.map(
      (st) =>
        `<button class="m-pill-btn${st.id === state.stampId ? ' active' : ''}" data-stamp="${st.id}" type="button">${st.mainText}</button>`,
    ).join('');
    poseHost.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-stamp]');
      if (!btn?.dataset.stamp) return;
      state.stampId = btn.dataset.stamp as PosterStampId;
      poseHost.querySelectorAll('.m-pill-btn').forEach((el) => {
        el.classList.toggle('active', (el as HTMLElement).dataset.stamp === state.stampId);
      });
      refreshMobilePoster();
    });
  }
}

heroBtn?.addEventListener('click', async () => {
  const note = buildXiaohongshuNote(
    state.wallet,
    state.catSkin.name || '小黑猫',
    state.dateDot,
    state.stampId,
  );
  // Copy synchronously FIRST so transient user activation is preserved for navigator.share!
  copyTextSyncFirst(note.fullText);

  if (currentPosterFile && canNativeShareFile(currentPosterFile)) {
    showToast('✓ 标题与正文已复制！请在菜单点「小红书」带图直发，粘贴文案即可', 4600);
    try {
      await navigator.share({
        files: [currentPosterFile],
        title: note.title,
        text: note.fullText,
      });
    } catch {
      // User dismissed share sheet; caption is already copied
    }
    return;
  }

  if (isWeChat) {
    showToast('✓ 小红书标题与正文已复制！请长按上方海报「保存图片」，再打开小红书发布', 4500);
    return;
  }

  triggerDownload();
  showToast('✓ 文案已复制、海报已开始下载！正在打开小红书…', 4000);
  window.setTimeout(() => {
    window.location.href = 'xhsdiscover://post';
  }, 450);
});

document.getElementById('btn-dl-poster')?.addEventListener('click', () => {
  if (isWeChat) {
    showToast('微信内请直接长按上方海报图片 0.5 秒选择「保存图片」');
    return;
  }
  triggerDownload();
  showToast('已开始下载 1080×1440 高清原图');
});

document.getElementById('btn-m-copy-title')?.addEventListener('click', () => {
  const note = buildXiaohongshuNote(
    state.wallet,
    state.catSkin.name || '小黑猫',
    state.dateDot,
    state.stampId,
  );
  copyTextSyncFirst(note.title);
  showToast('✓ 已复制小红书标题');
});

document.getElementById('btn-m-copy-body')?.addEventListener('click', () => {
  const note = buildXiaohongshuNote(
    state.wallet,
    state.catSkin.name || '小黑猫',
    state.dateDot,
    state.stampId,
  );
  copyTextSyncFirst(note.body);
  showToast('✓ 已复制小红书正文与话题标签');
});

mountPills();
refreshMobilePoster();
