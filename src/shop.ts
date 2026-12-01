import './shop.css';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { MiniCatEngine, type KeyboardOrientation } from './catEngine';
import { catAudio } from './audio';
import { DEFAULT_BUILTIN_CATS, type CatSkinConfig } from './catSkins';
import { DESK_THEMES } from './deskThemes';
import type { KeyboardLayoutId } from './keyboardLayout';
import {
  FREE_CRITTER_OPTIONS,
  IMPLICIT_CAT_ACTIONS,
  SHOP_ITEMS,
  findShopItemMeta,
  type CatBehaviorKey,
  type ShopItemCategory,
  type ShopRarity,
  type WalletSnapshot,
} from './shopCatalog';
import {
  UI_ICONS,
  renderCatPortraitSvg,
  renderDeskThemeSvg,
  renderShopItemSvg,
} from './shopIcons';
import { OFFICIAL_DONATE_URL, OFFICIAL_SHARE_URL } from './siteConfig';
import QRCode from 'qrcode';
import {
  POSTER_STAMPS,
  POSTER_THEMES,
  buildPosterShareUrl,
  buildXiaohongshuNote,
  formatDateTimeLabel,
  pickRandomPosterAction,
  pickRandomPosterStamp,
  renderSharePoster,
  type PosterActionId,
  type PosterRenderInput,
  type PosterStampAnimState,
  type PosterStampId,
  type PosterThemeId,
} from './posterGenerator';

interface AppSettings {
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
  keyboardLayout: KeyboardLayoutId;
  keyboardOrientation: KeyboardOrientation;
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
}

type InputEvent =
  | { kind: 'keyDown'; vk: number; scan: number; repeat: boolean }
  | { kind: 'keyUp'; vk: number; scan: number }
  | { kind: 'mouseDown'; button: string }
  | { kind: 'mouseUp'; button: string }
  | { kind: 'mouseWheel'; delta: number }
  | { kind: 'mouseMove'; x: number; y: number; nx: number; ny: number }
  | { kind: 'privacyTyping' };

type FilterTab = ShopItemCategory | 'owned';

interface UnifiedCardItem {
  id: string;
  category: Exclude<ShopItemCategory, 'action'>;
  name: string;
  artworkSvg: string;
  tag: string;
  rarity: ShopRarity;
  price: number;
  isFree: boolean;
  description: string;
  accent: string;
}

const RARITY_LABEL: Record<ShopRarity, string> = {
  free: '免费内置',
  starter: '新手推荐',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说限定',
};

const TABS: Array<{ id: FilterTab; label: string; icon: string }> = [
  { id: 'skin', label: '角色外观', icon: UI_ICONS.cat },
  { id: 'accessory', label: '头顶配饰', icon: UI_ICONS.hat },
  { id: 'neckwear', label: '围脖颈饰', icon: UI_ICONS.scarf },
  { id: 'prop', label: '桌面摆件', icon: UI_ICONS.prop },
  { id: 'keyboard', label: '键鼠套装', icon: UI_ICONS.keyboard },
  { id: 'critter', label: '逗猫飞虫', icon: UI_ICONS.critter },
  { id: 'sound', label: '键轴音效', icon: UI_ICONS.sound },
  { id: 'action', label: '专属动作', icon: UI_ICONS.sparkles },
  { id: 'owned', label: '已拥有', icon: UI_ICONS.bag },
];

let settings: AppSettings | null = null;
let wallet: WalletSnapshot | null = null;
let cats: CatSkinConfig[] = [...DEFAULT_BUILTIN_CATS];
let activeFilter: FilterTab = 'skin';

let previewSkinOverride: string | null = null;
let previewAccessoryOverride: string | null = null;
let previewNeckwearOverride: string | null = null;
let previewPropOverride: string | null = null;
let previewKeyboardOverride: string | null = null;
let previewCritterOverride: string | null = null;
let previewSoundOverride: string | null = null;
let critterStageForced = false;

let toastTimer: number | null = null;
let demoTypingBusy = false;
let claimingPosterBonus = false;
let posterTheme: PosterThemeId = 'cream';
let posterPose: PosterActionId = 'gift';
let posterStamp: PosterStampId = 'ontime';
let posterPhaseSec = 1.25;
let posterClockHm = formatDateTimeLabel().clockHm;
let posterCeremonyRaf = 0;
let posterLiveInProgress = false;
let triggerManualSnapFn: (() => void) | null = null;
let latestPosterShareUrl = OFFICIAL_SHARE_URL;
let sessionDevPasscode = '';
let lastRenderedOwnedKey = '__init__';
let lastRenderedIntimacyLevel = -1;
let lastPosterBtnClaimed: boolean | null = null;
let lastFlowPillLabel = '';

const canvas = document.getElementById('shop-preview-canvas') as HTMLCanvasElement;
const engine = new MiniCatEngine(canvas, { embedded: true });

function mountStaticIcons(): void {
  const setHtml = (id: string, html: string) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  setHtml('brand-icon', UI_ICONS.brand);
  setHtml('flow-pill', `${UI_ICONS.bolt}<span>心流 1.0x</span>`);
  setHtml('wallet-coin-icon', UI_ICONS.coin);
  setHtml('btn-open-poster', `${UI_ICONS.poster}<span>下班打卡</span><span class="poster-pill-bonus">+200</span>`);
  setHtml('btn-donate', `${UI_ICONS.heart}<span>打赏支持</span>`);
  setHtml('btn-restamp-random', `${UI_ICONS.dice}<span>换个姿势重盖</span>`);
  setHtml('btn-copy-poster-img', `${UI_ICONS.copy}<span>复制图片</span>`);
  setHtml('btn-save-poster-img', `${UI_ICONS.download}<span>保存原图</span>`);
  setHtml('btn-test-type', `${UI_ICONS.play}<span>试敲一下</span>`);
  setHtml('btn-reset-preview', `${UI_ICONS.reset}<span>还原穿戴</span>`);
  setHtml('daily-pet-label', `${UI_ICONS.hand}<span>今日摸摸猫头</span>`);
  setHtml('daily-poster-label', `${UI_ICONS.poster}<span>今日下班打卡</span>`);

  const tabsEl = document.getElementById('filter-tabs');
  if (tabsEl) {
    tabsEl.innerHTML = TABS.map(
      (t) =>
        `<button class="filter-tab${t.id === activeFilter ? ' active' : ''}" data-filter="${t.id}" type="button">${t.icon}<span>${t.label}</span></button>`,
    ).join('');
  }
}

function showShopToast(text: string, isError = false): void {
  const el = document.getElementById('shop-toast');
  if (!el) return;
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }
  el.textContent = text;
  el.classList.toggle('error', isError);
  el.classList.remove('hidden');
  toastTimer = window.setTimeout(() => {
    el.classList.add('hidden');
  }, 3000);
}

function effectiveSkinId(): string {
  return previewSkinOverride ?? settings?.catBreed ?? 'black';
}
function effectiveAccessory(): string {
  return previewAccessoryOverride ?? settings?.equippedAccessory ?? 'none';
}
function effectiveNeckwear(): string {
  return previewNeckwearOverride ?? settings?.equippedNeckwear ?? 'none';
}
function effectiveProp(): string {
  return previewPropOverride ?? settings?.equippedDeskProp ?? 'none';
}
function effectiveKeyboard(): string {
  return previewKeyboardOverride ?? settings?.deskTheme ?? 'classic';
}
function effectiveCritter(): string {
  return previewCritterOverride ?? settings?.critterSkin ?? 'random';
}
function effectiveSound(): string {
  return previewSoundOverride ?? settings?.typingSound ?? 'none';
}

function isOwned(item: UnifiedCardItem): boolean {
  if (item.isFree) return true;
  return Boolean(wallet?.ownedItems.includes(item.id));
}

function isEquipped(item: UnifiedCardItem): boolean {
  if (!settings) return false;
  switch (item.category) {
    case 'skin':
      return settings.catBreed === item.id;
    case 'accessory':
      return settings.equippedAccessory === item.id;
    case 'neckwear':
      return settings.equippedNeckwear === item.id;
    case 'prop':
      return (settings.equippedDeskProp || 'none') === item.id;
    case 'keyboard':
      return (settings.deskTheme || 'classic') === item.id;
    case 'critter':
      return (settings.critterSkin || 'random') === item.id;
    case 'sound':
      return (settings.typingSound || 'none') === item.id;
  }
}

function isTrying(item: UnifiedCardItem): boolean {
  switch (item.category) {
    case 'skin':
      return previewSkinOverride === item.id;
    case 'accessory':
      return previewAccessoryOverride === item.id;
    case 'neckwear':
      return previewNeckwearOverride === item.id;
    case 'prop':
      return previewPropOverride === item.id;
    case 'keyboard':
      return previewKeyboardOverride === item.id;
    case 'critter':
      return previewCritterOverride === item.id;
    case 'sound':
      return previewSoundOverride === item.id;
  }
}

function buildUnifiedCatalog(): UnifiedCardItem[] {
  const list: UnifiedCardItem[] = [];

  // 1) Character Skins: original built-ins + custom cats
  for (const c of cats) {
    if (c.id === 'skin-aurora' || c.id === 'skin-starry') continue;
    const isBigFish = c.id === 'dafeiyu';
    list.push({
      id: c.id,
      category: 'skin',
      name: c.name,
      artworkSvg: renderCatPortraitSvg(c),
      tag: isBigFish ? '独立角色' : c.builtin ? '内置小猫' : '自定花色',
      rarity: 'free',
      price: 0,
      isFree: true,
      description: isBigFish
        ? '圆滚滚的独立角色，左手握鼠、右手敲键、尾巴拍大键（不穿猫咪服饰）。'
        : c.builtin
          ? `桌面小猫「${c.name}」，头饰、工牌、桌搭都能随便配。`
          : '自己调出来的专属花色小猫。',
      accent: c.accentColor || '#c8f538',
    });
  }

  // 2) Head accessories, Neckwear & Desk Props (cat-only)
  for (const m of SHOP_ITEMS.filter(
    (s) => s.category === 'accessory' || s.category === 'neckwear' || s.category === 'prop',
  )) {
    list.push({
      id: m.id,
      category: m.category,
      name: m.name,
      artworkSvg: renderShopItemSvg(m.category, m.id),
      tag: m.tag,
      rarity: m.rarity,
      price: m.price,
      isFree: false,
      description: m.description,
      accent: m.accent,
    });
  }

  // 3) Keyboards: built-in 7 + shop 6
  for (const th of DESK_THEMES) {
    const shopMeta = th.shopItemId ? findShopItemMeta(th.shopItemId) : undefined;
    list.push({
      id: th.id,
      category: 'keyboard',
      name: shopMeta ? shopMeta.name : th.name,
      artworkSvg: renderDeskThemeSvg(th),
      tag: shopMeta ? shopMeta.tag : '免费键鼠',
      rarity: shopMeta ? shopMeta.rarity : 'free',
      price: shopMeta ? shopMeta.price : 0,
      isFree: !shopMeta,
      description: shopMeta
        ? shopMeta.description
        : `内置「${th.name}」配色键鼠，免费换装。`,
      accent: th.swatch,
    });
  }

  // 4) Critters: free random + 7 natural + 7 shop fantasy critters
  for (const fc of FREE_CRITTER_OPTIONS) {
    list.push({
      id: fc.id,
      category: 'critter',
      name: fc.name,
      artworkSvg: renderShopItemSvg('critter', fc.id),
      tag: fc.id === 'random' ? '默认模式' : '自然飞虫',
      rarity: 'free',
      price: 0,
      isFree: true,
      description: fc.description,
      accent: '#84cc16',
    });
  }
  for (const m of SHOP_ITEMS.filter((s) => s.category === 'critter')) {
    list.push({
      id: m.id,
      category: 'critter',
      name: m.name,
      artworkSvg: renderShopItemSvg('critter', m.id),
      tag: m.tag,
      rarity: m.rarity,
      price: m.price,
      isFree: false,
      description: m.description,
      accent: m.accent,
    });
  }

  // 5) Sounds: free mute + 3 shop packs
  list.push({
    id: 'none',
    category: 'sound',
    name: '静音模式',
    artworkSvg: renderShopItemSvg('sound', 'none'),
    tag: '默认',
    rarity: 'free',
    price: 0,
    isFree: true,
    description: '关闭打字声，只保留摸头时的呼噜声。',
    accent: '#94a3b8',
  });
  for (const m of SHOP_ITEMS.filter((s) => s.category === 'sound')) {
    list.push({
      id: m.id,
      category: 'sound',
      name: m.name,
      artworkSvg: renderShopItemSvg('sound', m.id),
      tag: m.tag,
      rarity: m.rarity,
      price: m.price,
      isFree: false,
      description: m.description,
      accent: m.accent,
    });
  }

  return list;
}

function syncPreviewEngine(): void {
  const rawSkinId = effectiveSkinId();
  const browsingCatOnly =
    activeFilter === 'accessory' ||
    activeFilter === 'neckwear' ||
    activeFilter === 'prop' ||
    activeFilter === 'action' ||
    previewAccessoryOverride !== null ||
    previewNeckwearOverride !== null ||
    previewPropOverride !== null;

  // BigFish is an independent character: when browsing cat-only accessories/neckwear/props/actions,
  // temporarily showcase them on the classic cat so users can see the exact look cleanly.
  const catOnlyFallback = rawSkinId === 'dafeiyu' && browsingCatOnly;
  const skinId = catOnlyFallback ? 'black' : rawSkinId;

  const skinObj = cats.find((c) => c.id === skinId) ?? cats[0];

  engine.showKeyBubbles = settings?.showKeyBubbles ?? true;
  engine.setKeyboardConfig('65', settings?.keyboardOrientation ?? 'cat');
  engine.setDeskTheme(effectiveKeyboard());
  engine.setCatAppearance(skinObj?.id || 'black', skinObj);
  engine.setEquippedAccessory(effectiveAccessory());
  engine.setEquippedNeckwear(effectiveNeckwear());
  engine.setEquippedDeskProp(effectiveProp());
  engine.setCritterSkin(effectiveCritter());
  engine.setForcedCritterPreview(critterStageForced || activeFilter === 'critter');
  engine.setTypingSound(effectiveSound());
  engine.setIntimacyLevel(wallet?.intimacyLevel ?? 1);

  const badgeEl = document.getElementById('preview-status-badge');
  const comboEl = document.getElementById('preview-combo-label');
  const trying =
    catOnlyFallback ||
    previewSkinOverride !== null ||
    previewAccessoryOverride !== null ||
    previewNeckwearOverride !== null ||
    previewPropOverride !== null ||
    previewKeyboardOverride !== null ||
    previewCritterOverride !== null ||
    previewSoundOverride !== null;
  if (badgeEl) {
    badgeEl.textContent = catOnlyFallback
      ? activeFilter === 'action'
        ? '猫咪动作预览'
        : activeFilter === 'prop'
          ? '猫咪桌搭预览'
          : '猫咪饰品预览'
      : trying
        ? '正在试穿'
        : '当前穿戴';
    badgeEl.classList.toggle('trying', trying);
  }
  if (comboEl) {
    if (catOnlyFallback) {
      comboEl.textContent = '大肥鱼为独立角色，此项仅猫咪生效';
    } else if (skinObj?.id === 'dafeiyu') {
      comboEl.textContent = '大肥鱼 · 独立专属外观';
    } else {
      const parts = [skinObj?.name || '经典小黑猫'];
      const accName = findShopItemMeta(effectiveAccessory())?.name;
      const neckName = findShopItemMeta(effectiveNeckwear())?.name;
      const propName = findShopItemMeta(effectiveProp())?.name;
      if (accName) parts.push(accName);
      if (neckName) parts.push(neckName);
      if (propName) parts.push(propName);
      comboEl.textContent = parts.join(' · ');
    }
  }
}

function syncWalletUI(): void {
  if (!wallet) return;
  const coinsEl = document.getElementById('wallet-coins');
  const flowEl = document.getElementById('flow-pill');
  const nextTextEl = document.getElementById('next-coin-text');
  const nextBarEl = document.getElementById('next-coin-bar') as HTMLDivElement | null;
  const capTextEl = document.getElementById('daily-cap-text');
  const capBarEl = document.getElementById('daily-cap-bar') as HTMLDivElement | null;
  const todayCoinsEl = document.getElementById('stat-today-coins');
  const keysEl = document.getElementById('stat-lifetime-keys');
  const clicksEl = document.getElementById('stat-lifetime-clicks');
  const petBadgeEl = document.getElementById('daily-pet-badge');
  const posterBadgeEl = document.getElementById('daily-poster-badge');
  const openPosterBtn = document.getElementById('btn-open-poster');
  const modalPosterPill = document.getElementById('poster-bonus-pill');

  if (coinsEl) coinsEl.textContent = wallet.coins.toLocaleString();
  if (flowEl) {
    const mult = wallet.flowMultiplier;
    const label = mult > 1.05 ? `心流 ${mult}x · ${wallet.flowMinutes}m` : '心流 1.0x';
    if (label !== lastFlowPillLabel) {
      lastFlowPillLabel = label;
      flowEl.innerHTML = `${UI_ICONS.bolt}<span>${label}</span>`;
    }
    flowEl.classList.toggle('active', mult > 1.05);
  }
  const workCap = wallet.dailyWorkCoinCap || 2_000;
  const workCoins = Math.min(
    workCap,
    wallet.todayWorkCoins ?? Math.floor(wallet.todayInputs / 15),
  );
  const onStrike = workCoins >= workCap || wallet.todayInputs >= wallet.dailyCap;

  if (nextTextEl) {
    nextTextEl.textContent =
      onStrike || wallet.inputsToNextCoin === 0
        ? '已挣满 · 罢工中'
        : `差 ${wallet.inputsToNextCoin} 拍 +1`;
  }
  if (nextBarEl) {
    nextBarEl.style.width = `${Math.round(wallet.nextCoinProgress * 100)}%`;
  }
  if (capTextEl) {
    capTextEl.textContent = `${workCoins.toLocaleString()} / ${workCap.toLocaleString()} 条`;
  }
  if (capBarEl) {
    const pct = onStrike
      ? 100
      : Math.min(100, ((workCoins + wallet.nextCoinProgress) / Math.max(1, workCap)) * 100);
    capBarEl.style.width = `${pct.toFixed(1)}%`;
  }
  if (todayCoinsEl) todayCoinsEl.textContent = `+${wallet.todayCoinsEarned.toLocaleString()}`;
  if (keysEl) keysEl.textContent = wallet.lifetimeKeys.toLocaleString();
  if (clicksEl) clicksEl.textContent = wallet.lifetimeClicks.toLocaleString();
  if (petBadgeEl) {
    petBadgeEl.textContent = wallet.petBonusClaimedToday ? '今日已领' : '可领 +50';
    petBadgeEl.classList.toggle('done', wallet.petBonusClaimedToday);
  }
  if (posterBadgeEl) {
    posterBadgeEl.textContent = wallet.posterBonusClaimedToday ? '今日已领' : '可领 +200';
    posterBadgeEl.classList.toggle('done', wallet.posterBonusClaimedToday);
  }
  if (openPosterBtn && lastPosterBtnClaimed !== wallet.posterBonusClaimedToday) {
    lastPosterBtnClaimed = wallet.posterBonusClaimedToday;
    openPosterBtn.innerHTML = wallet.posterBonusClaimedToday
      ? `${UI_ICONS.poster}<span>下班打卡</span>`
      : `${UI_ICONS.poster}<span>下班打卡</span><span class="poster-pill-bonus">+200</span>`;
  }
  if (modalPosterPill) {
    modalPosterPill.textContent = wallet.posterBonusClaimedToday
      ? '今日 +200 已领'
      : '今日首次 +200 小鱼干';
    modalPosterPill.classList.toggle('claimed', wallet.posterBonusClaimedToday);
  }
  engine.setIntimacyLevel(wallet.intimacyLevel);
  engine.setTodayCoinsEarned(wallet.todayCoinsEarned);
}

function renderActionCatalog(grid: HTMLElement): void {
  const level = wallet?.intimacyLevel ?? 1;

  for (const act of IMPLICIT_CAT_ACTIONS) {
    const unlocked = level >= act.requiredLevel;
    const card = document.createElement('div');
    card.className = `item-card${unlocked ? ' equipped' : ' action-locked'}`;

    const footerHtml = unlocked
      ? `<button class="btn-try" data-action-preview="${act.behaviorKey}" type="button">看动作</button>
         <button class="btn-primary btn-equipped" type="button" disabled>${UI_ICONS.check}<span>已学会</span></button>`
      : `<button class="btn-try" data-action-preview="${act.behaviorKey}" type="button">看动作</button>
         <button class="btn-primary btn-action-locked" type="button" disabled>${UI_ICONS.lock}<span>陪伴解锁</span></button>`;

    const rarityClass = unlocked
      ? 'rarity-free'
      : act.rarity === 'legendary'
        ? 'rarity-legendary'
        : act.rarity === 'epic'
          ? 'rarity-epic'
          : 'rarity-rare';
    const statusLabel =
      act.requiredLevel <= 1
        ? '自带动作'
        : unlocked
          ? '已学会'
          : act.requiredLevel >= 7
            ? '隐藏彩蛋'
            : '未解锁';

    card.innerHTML = `
      <div>
        <div class="item-card-head">
          <div class="item-icon" style="border-color: ${act.accent}44;">${renderShopItemSvg('action', act.id)}</div>
          <div class="item-badges">
            <span class="item-tag">${act.tag}</span>
            <span class="rarity-badge ${rarityClass}">${statusLabel}</span>
          </div>
        </div>
        <h3 class="item-name">${act.name}</h3>
        <p class="item-desc">${act.description}</p>
      </div>
      <div class="item-footer">
        ${footerHtml}
      </div>
    `;
    grid.appendChild(card);
  }
}

function syncCatalogAffordability(): void {
  const coins = wallet?.coins ?? 0;
  document.querySelectorAll<HTMLButtonElement>('#catalog-grid .btn-buy[data-price]').forEach((btn) => {
    const price = Number(btn.dataset.price || '0');
    btn.disabled = coins < price;
  });
}

function renderCatalog(): void {
  const grid = document.getElementById('catalog-grid');
  if (!grid) return;
  if (wallet) {
    lastRenderedOwnedKey = [...wallet.ownedItems].sort().join(',');
    lastRenderedIntimacyLevel = wallet.intimacyLevel;
  }
  grid.innerHTML = '';

  if (activeFilter === 'action') {
    renderActionCatalog(grid);
    return;
  }

  const allItems = buildUnifiedCatalog();
  const filtered = allItems.filter((item) => {
    if (activeFilter === 'owned') {
      return !item.isFree && isOwned(item);
    }
    return item.category === activeFilter;
  });

  if (filtered.length === 0) {
    grid.innerHTML =
      '<div class="empty-state">还没有兑换付费物品，快去各个分类挑挑看吧。</div>';
    return;
  }

  for (const item of filtered) {
    const owned = isOwned(item);
    const equipped = isEquipped(item);
    const tryingThis = isTrying(item);
    const canAfford = (wallet?.coins ?? 0) >= item.price;

    const card = document.createElement('div');
    card.className = `item-card${equipped ? ' equipped' : ''}`;
    card.dataset.rarity = item.rarity;

    const tryLabel =
      item.category === 'sound'
        ? '试听'
        : item.category === 'critter'
          ? '试玩'
          : item.category === 'prop'
            ? '试摆'
            : '试穿';

    let primaryBtnHtml = '';
    if (!owned) {
      primaryBtnHtml = `<button class="btn-primary btn-buy" type="button" data-buy="${item.id}" data-price="${item.price}" ${
        canAfford ? '' : 'disabled'
      }>${UI_ICONS.coin}<span>${item.price.toLocaleString()} 兑换</span></button>`;
    } else if (equipped) {
      const canUnequip =
        item.category === 'accessory' || item.category === 'neckwear' || item.category === 'prop';
      primaryBtnHtml = canUnequip
        ? `<button class="btn-primary btn-equipped" type="button" data-unequip="${item.id}">${UI_ICONS.check}<span>${
            item.category === 'prop' ? '摆放中 · 收起' : '穿戴中 · 卸下'
          }</span></button>`
        : `<button class="btn-primary btn-equipped" type="button" disabled>${UI_ICONS.check}<span>使用中</span></button>`;
    } else {
      primaryBtnHtml = `<button class="btn-primary btn-equip" type="button" data-equip="${item.id}">立即使用</button>`;
    }

    card.innerHTML = `
      <div>
        <div class="item-card-head">
          <div class="item-icon" style="border-color: ${item.accent}44;">${item.artworkSvg}</div>
          <div class="item-badges">
            <span class="item-tag">${item.tag}</span>
            <span class="rarity-badge rarity-${item.rarity}">${RARITY_LABEL[item.rarity]}</span>
          </div>
        </div>
        <h3 class="item-name">${item.name}</h3>
        <p class="item-desc">${item.description}</p>
      </div>
      <div class="item-footer">
        <button class="btn-try${tryingThis ? ' active' : ''}" data-try="${item.id}" type="button">${
          tryingThis ? '预览中' : tryLabel
        }</button>
        ${primaryBtnHtml}
      </div>
    `;
    grid.appendChild(card);
  }
}

async function applySettingPatch(patch: Partial<AppSettings>): Promise<void> {
  if (!settings) return;
  const next = { ...settings, ...patch };
  settings = await invoke<AppSettings>('update_settings', { patch: next });
  syncPreviewEngine();
  renderCatalog();
}

async function equipItem(item: UnifiedCardItem): Promise<void> {
  switch (item.category) {
    case 'skin':
      previewSkinOverride = null;
      await applySettingPatch({ catBreed: item.id });
      break;
    case 'accessory':
      previewAccessoryOverride = null;
      await applySettingPatch({ equippedAccessory: item.id });
      break;
    case 'neckwear':
      previewNeckwearOverride = null;
      await applySettingPatch({ equippedNeckwear: item.id });
      break;
    case 'prop':
      previewPropOverride = null;
      await applySettingPatch({ equippedDeskProp: item.id });
      break;
    case 'keyboard':
      previewKeyboardOverride = null;
      await applySettingPatch({ deskTheme: item.id });
      break;
    case 'critter':
      previewCritterOverride = null;
      await applySettingPatch({ critterSkin: item.id });
      break;
    case 'sound':
      previewSoundOverride = null;
      await applySettingPatch({ typingSound: item.id });
      break;
  }
}

async function unequipItem(item: UnifiedCardItem): Promise<void> {
  if (item.category === 'accessory') {
    await applySettingPatch({ equippedAccessory: 'none' });
  } else if (item.category === 'neckwear') {
    await applySettingPatch({ equippedNeckwear: 'none' });
  } else if (item.category === 'prop') {
    await applySettingPatch({ equippedDeskProp: 'none' });
  }
}

function buildEquippedPosterInput(): PosterRenderInput | null {
  if (!wallet) return null;
  // Always showcase the user's actually equipped desktop outfit, never temporary shop try-ons
  const equippedSkinId = settings?.catBreed || 'black';
  const equippedAccId = settings?.equippedAccessory || 'none';
  const equippedNeckId = settings?.equippedNeckwear || 'none';
  const equippedPropId = settings?.equippedDeskProp || 'none';
  const equippedDeskId = settings?.deskTheme || 'classic';

  const skinObj = cats.find((c) => c.id === equippedSkinId) ?? cats[0];
  const isBigFish = skinObj?.id === 'dafeiyu';

  const outfitLabels = [skinObj?.name || '经典小黑猫'];
  if (!isBigFish) {
    const accName = findShopItemMeta(equippedAccId)?.name;
    const neckName = findShopItemMeta(equippedNeckId)?.name;
    const propName = findShopItemMeta(equippedPropId)?.name;
    if (accName) outfitLabels.push(accName);
    if (neckName) outfitLabels.push(neckName);
    if (propName) outfitLabels.push(propName);
  }

  return {
    theme: posterTheme,
    pose: posterPose,
    stampId: posterStamp,
    actionPhaseSec: posterPhaseSec,
    clockHm: posterClockHm,
    catSkin: skinObj,
    accessoryId: isBigFish ? 'none' : equippedAccId,
    neckwearId: isBigFish ? 'none' : equippedNeckId,
    propId: isBigFish ? 'none' : equippedPropId,
    deskThemeId: equippedDeskId,
    keyboardOrientation: settings?.keyboardOrientation ?? 'cat',
    outfitLabels,
    wallet,
  };
}

function syncStampChipSelection(): void {
  document.querySelectorAll<HTMLElement>('[data-poster-stamp]').forEach((el) => {
    el.classList.toggle('active', el.dataset.posterStamp === posterStamp);
  });
}

function updatePosterMetadataUI(posterInput: PosterRenderInput): void {
  latestPosterShareUrl = buildPosterShareUrl(posterInput);
  const qrCanvas = document.getElementById('poster-qr-canvas') as HTMLCanvasElement | null;
  if (qrCanvas) {
    void QRCode.toCanvas(qrCanvas, latestPosterShareUrl, {
      width: 108,
      margin: 1,
      errorCorrectionLevel: 'L',
      color: { dark: '#111214', light: '#ffffff' },
    }).catch(() => {});
  }

  const note = buildXiaohongshuNote(
    posterInput.wallet,
    posterInput.catSkin?.name || '小黑猫',
    undefined,
    posterInput.stampId,
  );
  const captionEl = document.getElementById('poster-caption-preview');
  if (captionEl) {
    captionEl.textContent = note.fullText;
  }
}

function stopPosterCeremony(): void {
  if (posterCeremonyRaf) {
    cancelAnimationFrame(posterCeremonyRaf);
    posterCeremonyRaf = 0;
  }
  posterLiveInProgress = false;
  triggerManualSnapFn = null;
  document.getElementById('btn-snap-now')?.classList.add('hidden');
}

function ensurePosterSettledNow(): void {
  if (posterCeremonyRaf) {
    if (posterLiveInProgress) {
      catAudio.playStampSlamSound();
    }
    stopPosterCeremony();
  }
  refreshPosterModal();
}

function refreshPosterModal(animState?: PosterStampAnimState): void {
  const modal = document.getElementById('poster-modal');
  const posterCanvas = document.getElementById('poster-canvas') as HTMLCanvasElement | null;
  if (!modal || modal.classList.contains('hidden') || !posterCanvas) return;
  const posterInput = buildEquippedPosterInput();
  if (!posterInput) return;

  renderSharePoster(posterCanvas, posterInput, animState);
  if (!animState || animState.mode === 'settled') {
    updatePosterMetadataUI(posterInput);
  }
}

function startStampCeremony(opts: {
  randomizeAction?: boolean;
  randomizeStamp?: boolean;
  fixedStampId?: PosterStampId;
  skipLiveWindup?: boolean;
} = {}): void {
  stopPosterCeremony();
  const modal = document.getElementById('poster-modal');
  const posterCanvas = document.getElementById('poster-canvas') as HTMLCanvasElement | null;
  const snapBtn = document.getElementById('btn-snap-now');
  const hintEl = document.getElementById('poster-canvas-hint');
  if (!modal || modal.classList.contains('hidden') || !posterCanvas || !wallet) return;

  const onStrike =
    (wallet.todayWorkCoins ?? Math.floor(wallet.todayInputs / 15)) >=
      (wallet.dailyWorkCoinCap || 2_000) || wallet.todayInputs >= wallet.dailyCap;

  if (opts.randomizeAction) {
    const prevAct = posterPose;
    let pick = pickRandomPosterAction(onStrike);
    for (let i = 0; i < 4 && pick.action === prevAct; i++) {
      pick = pickRandomPosterAction(onStrike);
    }
    posterPose = pick.action;
    posterPhaseSec = pick.startPhaseSec;
  }

  if (opts.fixedStampId) {
    posterStamp = opts.fixedStampId;
  } else if (opts.randomizeStamp) {
    const prevStamp = posterStamp;
    let s = pickRandomPosterStamp(onStrike);
    for (let i = 0; i < 4 && s === prevStamp; i++) {
      s = pickRandomPosterStamp(onStrike);
    }
    posterStamp = s;
  }

  posterClockHm = formatDateTimeLabel().clockHm;
  syncStampChipSelection();

  const LIVE_DUR = opts.skipLiveWindup ? 0.0 : 1.06;
  const SLAM_DUR = 0.54;
  let elapsed = 0;
  let slamStarted = opts.skipLiveWindup === true;
  let slamElapsed = 0;
  let lastTickSoundAt = -1;
  let lastFrameAt = performance.now();

  posterLiveInProgress = !slamStarted;
  if (snapBtn) snapBtn.classList.toggle('hidden', slamStarted);
  if (hintEl) {
    hintEl.textContent = slamStarted
      ? '盖章中…'
      : '正在抓拍动作，点一下海报立刻盖章';
  }

  // Pre-update QR & note copy right away so text buttons are always ready
  const initInput = buildEquippedPosterInput();
  if (initInput) updatePosterMetadataUI(initInput);

  const beginSlamNow = () => {
    if (slamStarted) return;
    slamStarted = true;
    posterLiveInProgress = false;
    slamElapsed = 0;
    snapBtn?.classList.add('hidden');
    if (hintEl) {
      hintEl.textContent = '已盖章，点海报可重拍一张';
    }
  };
  triggerManualSnapFn = beginSlamNow;

  let impactSoundPlayed = false;

  const step = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameAt) / 1000));
    lastFrameAt = now;

    if (!slamStarted) {
      elapsed += dt;
      posterPhaseSec = Math.round((posterPhaseSec + dt * 1.15) * 1000) / 1000;
      if (elapsed - lastTickSoundAt >= 0.24) {
        lastTickSoundAt = elapsed;
        catAudio.playReelTickSound();
      }
      if (elapsed >= LIVE_DUR) {
        beginSlamNow();
      } else {
        refreshPosterModal({ mode: 'live' });
        posterCeremonyRaf = requestAnimationFrame(step);
        return;
      }
    }

    slamElapsed += dt;
    const slamP = Math.min(1, slamElapsed / SLAM_DUR);
    // Play the heavy wooden stamp + punch-clock latch sound right at the surface impact moment (slamP >= 0.34)!
    if (!impactSoundPlayed && slamP >= 0.32) {
      impactSoundPlayed = true;
      catAudio.playStampSlamSound();
    }

    if (slamP < 1) {
      refreshPosterModal({ mode: 'slam', slamProgress: slamP });
      posterCeremonyRaf = requestAnimationFrame(step);
    } else {
      stopPosterCeremony();
      if (hintEl) {
        hintEl.textContent = '已盖章，点海报可重拍一张';
      }
      refreshPosterModal({ mode: 'settled' });
    }
  };

  posterCeremonyRaf = requestAnimationFrame(step);
}

function mountPosterControls(): void {
  const themeHost = document.getElementById('poster-theme-list');
  const stampHost = document.getElementById('poster-stamp-list');

  if (themeHost) {
    themeHost.innerHTML = POSTER_THEMES.map(
      (th) =>
        `<button class="poster-opt-btn${th.id === posterTheme ? ' active' : ''}" data-poster-theme="${th.id}" type="button"><span class="poster-swatch" style="background:${th.swatch}"></span><span>${th.name}</span></button>`,
    ).join('');
    themeHost.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-poster-theme]');
      if (!btn?.dataset.posterTheme) return;
      posterTheme = btn.dataset.posterTheme as PosterThemeId;
      themeHost.querySelectorAll('.poster-opt-btn').forEach((el) => {
        el.classList.toggle('active', (el as HTMLElement).dataset.posterTheme === posterTheme);
      });
      if (!posterCeremonyRaf) {
        refreshPosterModal({ mode: 'settled' });
      }
    });
  }

  if (stampHost) {
    stampHost.innerHTML = POSTER_STAMPS.map(
      (st) =>
        `<button class="poster-stamp-chip${st.id === posterStamp ? ' active' : ''}" data-poster-stamp="${st.id}" type="button" title="${st.subText}">${st.mainText}</button>`,
    ).join('');
    stampHost.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-poster-stamp]');
      if (!btn?.dataset.posterStamp) return;
      startStampCeremony({
        fixedStampId: btn.dataset.posterStamp as PosterStampId,
        skipLiveWindup: true,
      });
    });
  }

  document.getElementById('btn-restamp-random')?.addEventListener('click', () => {
    startStampCeremony({ randomizeAction: true, randomizeStamp: true });
  });

  document.getElementById('btn-snap-now')?.addEventListener('click', () => {
    triggerManualSnapFn?.();
  });

  document.querySelector('.poster-preview-pane')?.addEventListener('click', () => {
    if (posterLiveInProgress && triggerManualSnapFn) {
      triggerManualSnapFn();
    } else {
      startStampCeremony({ randomizeAction: true, randomizeStamp: true });
    }
  });
}

async function triggerDemoTyping(): Promise<void> {
  if (demoTypingBusy) return;
  demoTypingBusy = true;
  const sampleVks = [0x46, 0x53, 0x41, 0x45, 0x20, 0x4b];
  const snd = effectiveSound();
  for (let i = 0; i < sampleVks.length; i++) {
    const vk = sampleVks[i];
    engine.onKeyDown(vk, false);
    if (snd && snd !== 'none') {
      catAudio.playTypingSound(snd, vk, false);
    }
    await new Promise((r) => setTimeout(r, 115));
    engine.onKeyUp(vk);
  }
  demoTypingBusy = false;
}

async function bootstrapShop(): Promise<void> {
  mountStaticIcons();
  mountPosterControls();
  engine.start();

  try {
    const [loadedSettings, loadedWallet, loadedCats] = await Promise.all([
      invoke<AppSettings>('get_settings'),
      invoke<WalletSnapshot>('get_wallet'),
      invoke<CatSkinConfig[]>('get_cats'),
    ]);
    settings = loadedSettings;
    wallet = loadedWallet;
    if (Array.isArray(loadedCats) && loadedCats.length > 0) {
      cats = loadedCats;
    }
    syncPreviewEngine();
    syncWalletUI();
    renderCatalog();
  } catch (err) {
    showShopToast(`加载商城数据失败: ${String(err)}`, true);
  }

  await listen<WalletSnapshot>('mini-wallet', (ev) => {
    wallet = ev.payload;
    syncWalletUI();
    const nextOwnedKey = [...wallet.ownedItems].sort().join(',');
    if (
      nextOwnedKey !== lastRenderedOwnedKey ||
      wallet.intimacyLevel !== lastRenderedIntimacyLevel
    ) {
      renderCatalog();
    } else {
      syncCatalogAffordability();
    }
  });

  await listen<AppSettings>('mini-settings', (ev) => {
    settings = ev.payload;
    syncPreviewEngine();
    renderCatalog();
  });

  await listen<CatSkinConfig[]>('mini-cats', (ev) => {
    if (Array.isArray(ev.payload) && ev.payload.length > 0) {
      cats = ev.payload;
      syncPreviewEngine();
      renderCatalog();
    }
  });

  await listen<InputEvent>('mini-input', (ev) => {
    const p = ev.payload;
    if (p.kind === 'keyDown') {
      engine.onKeyDown(p.vk, p.repeat);
      const previewSnd = effectiveSound();
      if (!p.repeat && previewSnd !== 'none' && previewSnd !== settings?.typingSound) {
        catAudio.playTypingSound(previewSnd, p.vk, false);
      }
    } else if (p.kind === 'keyUp') {
      engine.onKeyUp(p.vk);
    } else if (p.kind === 'mouseDown') {
      engine.onMouseDown(p.button);
      const previewSnd = effectiveSound();
      if (previewSnd !== 'none' && previewSnd !== settings?.typingSound) {
        catAudio.playTypingSound(previewSnd, 0x20, false);
      }
    } else if (p.kind === 'mouseUp') {
      engine.onMouseUp(p.button);
    }
  });

  document.getElementById('filter-tabs')?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-filter]');
    if (!btn) return;
    const f = btn.dataset.filter as FilterTab;
    if (!f) return;
    activeFilter = f;
    critterStageForced = f === 'critter';
    document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((el) => {
      el.classList.toggle('active', el.dataset.filter === f);
    });
    syncPreviewEngine();
    renderCatalog();
  });

  const openPosterGenerator = async () => {
    const modal = document.getElementById('poster-modal');
    if (!modal) return;
    let justClaimed = false;
    if (!claimingPosterBonus && !wallet?.posterBonusClaimedToday) {
      claimingPosterBonus = true;
      try {
        const claimed = await invoke<WalletSnapshot | null>('claim_poster_bonus');
        if (claimed) {
          wallet = claimed;
          syncWalletUI();
          renderCatalog();
          justClaimed = true;
        }
      } catch {
        // ignore
      } finally {
        claimingPosterBonus = false;
      }
    }
    modal.classList.remove('hidden');
    startStampCeremony({ randomizeAction: true, randomizeStamp: true });
    if (justClaimed) {
      showShopToast('今日首次下班打卡，到账 +200 小鱼干');
    }
  };

  document.getElementById('btn-open-poster')?.addEventListener('click', () => {
    void openPosterGenerator();
  });
  document.getElementById('daily-poster-box')?.addEventListener('click', () => {
    void openPosterGenerator();
  });
  document.getElementById('daily-poster-box')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void openPosterGenerator();
    }
  });

  const closePosterModal = () => {
    stopPosterCeremony();
    document.getElementById('poster-modal')?.classList.add('hidden');
  };
  document.getElementById('btn-close-poster')?.addEventListener('click', closePosterModal);
  document.getElementById('poster-modal')?.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id === 'poster-modal') closePosterModal();
  });

  // Hidden 7-tap developer vault backdoor on top-left brand icon
  const devModal = document.getElementById('dev-vault-modal');
  const devAuthForm = document.getElementById('dev-auth-form') as HTMLFormElement | null;
  const devPassInput = document.getElementById('dev-pass-input') as HTMLInputElement | null;
  const devToolsPane = document.getElementById('dev-tools-pane');
  const devStatusLine = document.getElementById('dev-status-line');
  const devCustomInput = document.getElementById('dev-custom-amount') as HTMLInputElement | null;

  const syncDevModalState = () => {
    const unlocked = sessionDevPasscode.length > 0;
    devAuthForm?.classList.toggle('hidden', unlocked);
    devToolsPane?.classList.toggle('hidden', !unlocked);
    if (devStatusLine) {
      devStatusLine.textContent = unlocked && wallet
        ? `当前余额 ${wallet.coins.toLocaleString()} 条 · 陪伴等级 Lv.${wallet.intimacyLevel}`
        : '验证开发者口令后可发放测试小鱼干与调试状态';
    }
  };

  const closeDevModal = () => {
    devModal?.classList.add('hidden');
  };

  let brandTapCount = 0;
  let lastBrandTapAt = 0;
  const brandEl = document.getElementById('brand-icon');
  brandEl?.addEventListener('click', () => {
    const now = performance.now();
    if (now - lastBrandTapAt > 550) {
      brandTapCount = 0;
    }
    lastBrandTapAt = now;
    brandTapCount += 1;
    if (brandTapCount >= 5 && brandTapCount < 7) {
      brandEl.classList.add('dev-pulse');
      window.setTimeout(() => brandEl.classList.remove('dev-pulse'), 110);
    }
    if (brandTapCount >= 7) {
      brandTapCount = 0;
      syncDevModalState();
      devModal?.classList.remove('hidden');
      if (!sessionDevPasscode) {
        window.setTimeout(() => devPassInput?.focus(), 40);
      }
    }
  });

  document.getElementById('btn-close-dev')?.addEventListener('click', closeDevModal);
  devModal?.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id === 'dev-vault-modal') closeDevModal();
  });

  const runDevVaultAction = async (action: string, amount = 0) => {
    if (!sessionDevPasscode) return;
    try {
      const snap = await invoke<WalletSnapshot>('dev_vault_exec', {
        passcode: sessionDevPasscode,
        action,
        amount: Math.max(0, Math.floor(amount)),
      });
      wallet = snap;
      syncWalletUI();
      syncPreviewEngine();
      renderCatalog();
      syncDevModalState();
      if (snap.bonusReason) {
        showShopToast(snap.bonusReason);
      }
    } catch (err) {
      const msg = typeof err === 'string' ? err : String(err);
      if (msg.includes('口令')) {
        sessionDevPasscode = '';
        syncDevModalState();
      }
      showShopToast(msg, true);
    }
  };

  devAuthForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = (devPassInput?.value || '').trim();
    if (!code) return;
    const btn = document.getElementById('btn-dev-unlock') as HTMLButtonElement | null;
    if (btn) btn.disabled = true;
    try {
      const snap = await invoke<WalletSnapshot>('dev_vault_exec', {
        passcode: code,
        action: 'verify',
        amount: 0,
      });
      sessionDevPasscode = code;
      if (devPassInput) devPassInput.value = '';
      wallet = snap;
      syncDevModalState();
      showShopToast('开发者金库已解锁');
    } catch (err) {
      showShopToast(typeof err === 'string' ? err : String(err), true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  devToolsPane?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-dev-act]');
    if (!btn?.dataset.devAct) return;
    const amt = Number(btn.dataset.devAmt || '0');
    void runDevVaultAction(btn.dataset.devAct, Number.isFinite(amt) ? amt : 0);
  });

  document.getElementById('btn-dev-add-custom')?.addEventListener('click', () => {
    const val = Number(devCustomInput?.value || '0');
    if (!Number.isFinite(val) || val <= 0) {
      showShopToast('请输入大于 0 的数量', true);
      return;
    }
    void runDevVaultAction('add_coins', val);
  });

  document.getElementById('btn-dev-set-custom')?.addEventListener('click', () => {
    const val = Number(devCustomInput?.value || '0');
    if (!Number.isFinite(val) || val < 0) {
      showShopToast('请输入有效的非负整数', true);
      return;
    }
    void runDevVaultAction('set_coins', val);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDevModal();
      closePosterModal();
    }
  });

  const copyTextWithToast = async (text: string, okMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showShopToast(okMsg);
    } catch {
      showShopToast('复制失败，请手动选中复制', true);
    }
  };

  document.getElementById('btn-copy-share-link')?.addEventListener('click', () => {
    void copyTextWithToast(latestPosterShareUrl, '链接已复制，发到手机打开即可');
  });

  const equippedCatName = () => {
    const id = settings?.catBreed || 'black';
    return (cats.find((c) => c.id === id) ?? cats[0])?.name || '小黑猫';
  };

  document.getElementById('btn-copy-xhs-title')?.addEventListener('click', () => {
    if (!wallet) return;
    const note = buildXiaohongshuNote(wallet, equippedCatName(), undefined, posterStamp);
    void copyTextWithToast(note.title, '标题已复制');
  });

  document.getElementById('btn-copy-xhs-body')?.addEventListener('click', () => {
    if (!wallet) return;
    const note = buildXiaohongshuNote(wallet, equippedCatName(), undefined, posterStamp);
    void copyTextWithToast(note.body, '正文已复制');
  });

  document.getElementById('btn-copy-caption')?.addEventListener('click', () => {
    if (!wallet) return;
    const note = buildXiaohongshuNote(wallet, equippedCatName(), undefined, posterStamp);
    void copyTextWithToast(note.fullText, '标题和正文已复制');
  });

  document.getElementById('btn-pc-xhs-web')?.addEventListener('click', async () => {
    const posterCanvas = document.getElementById('poster-canvas') as HTMLCanvasElement | null;
    if (!posterCanvas || !wallet) return;
    ensurePosterSettledNow();
    const note = buildXiaohongshuNote(wallet, equippedCatName(), undefined, posterStamp);
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const fileName = `MiniCat-下班打卡单-${ymd}.png`;
    try {
      await navigator.clipboard.writeText(note.fullText).catch(() => {});
      const dataUrl = posterCanvas.toDataURL('image/png');
      await invoke<string>('save_poster_image', { dataUrl, fileName });
      const xhsWebUrl = 'https://creator.xiaohongshu.com/publish/publish?source=official';
      await invoke('open_release_page', { url: xhsWebUrl }).catch(() => {
        window.open(xhsWebUrl, '_blank', 'noopener,noreferrer');
      });
      showShopToast('图片已存到下载目录，文案已复制');
    } catch (err) {
      showShopToast(`操作失败: ${String(err)}`, true);
    }
  });

  document.getElementById('btn-copy-poster-img')?.addEventListener('click', async () => {
    const posterCanvas = document.getElementById('poster-canvas') as HTMLCanvasElement | null;
    if (!posterCanvas) return;
    ensurePosterSettledNow();
    if (!claimingPosterBonus && !wallet?.posterBonusClaimedToday) {
      claimingPosterBonus = true;
      try {
        const claimed = await invoke<WalletSnapshot | null>('claim_poster_bonus');
        if (claimed) {
          wallet = claimed;
          syncWalletUI();
          renderCatalog();
          refreshPosterModal({ mode: 'settled' });
        }
      } catch {
        // ignore
      } finally {
        claimingPosterBonus = false;
      }
    }
    try {
      const blob = await new Promise<Blob | null>((res) => posterCanvas.toBlob(res, 'image/png'));
      if (!blob || typeof ClipboardItem === 'undefined') {
        throw new Error('ClipboardItem unsupported');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      showShopToast('图片已复制，可直接粘贴发送');
    } catch {
      showShopToast('当前环境不支持直接复制图片，请点「保存原图」', true);
    }
  });

  document.getElementById('btn-save-poster-img')?.addEventListener('click', async () => {
    const posterCanvas = document.getElementById('poster-canvas') as HTMLCanvasElement | null;
    if (!posterCanvas) return;
    ensurePosterSettledNow();
    if (!claimingPosterBonus && !wallet?.posterBonusClaimedToday) {
      claimingPosterBonus = true;
      try {
        const claimed = await invoke<WalletSnapshot | null>('claim_poster_bonus');
        if (claimed) {
          wallet = claimed;
          syncWalletUI();
          renderCatalog();
          refreshPosterModal({ mode: 'settled' });
        }
      } catch {
        // ignore
      } finally {
        claimingPosterBonus = false;
      }
    }
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const fileName = `MiniCat-下班打卡单-${ymd}.png`;
    try {
      const dataUrl = posterCanvas.toDataURL('image/png');
      const savedPath = await invoke<string>('save_poster_image', { dataUrl, fileName });
      showShopToast(`已保存到：${savedPath}`);
    } catch (err) {
      showShopToast(`保存失败: ${String(err)}`, true);
    }
  });

  document.getElementById('btn-donate')?.addEventListener('click', () => {
    void invoke('open_release_page', { url: OFFICIAL_DONATE_URL }).catch(() => {
      window.open(OFFICIAL_DONATE_URL, '_blank', 'noopener,noreferrer');
    });
  });

  document.getElementById('btn-test-type')?.addEventListener('click', () => {
    void triggerDemoTyping();
  });

  document.getElementById('btn-reset-preview')?.addEventListener('click', () => {
    previewSkinOverride = null;
    previewAccessoryOverride = null;
    previewNeckwearOverride = null;
    previewPropOverride = null;
    previewKeyboardOverride = null;
    previewCritterOverride = null;
    previewSoundOverride = null;
    critterStageForced = activeFilter === 'critter';
    syncPreviewEngine();
    renderCatalog();
  });

  document.getElementById('catalog-grid')?.addEventListener('click', async (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!target) return;

    const actionPreviewKey = target.dataset.actionPreview as CatBehaviorKey | undefined;
    if (actionPreviewKey) {
      syncPreviewEngine();
      engine.previewAction(actionPreviewKey);
      return;
    }

    const allItems = buildUnifiedCatalog();

    const tryId = target.dataset.try;
    if (tryId) {
      const item = allItems.find((i) => i.id === tryId);
      if (!item) return;
      switch (item.category) {
        case 'skin':
          previewSkinOverride = previewSkinOverride === item.id ? null : item.id;
          break;
        case 'accessory':
          previewAccessoryOverride = previewAccessoryOverride === item.id ? null : item.id;
          break;
        case 'neckwear':
          previewNeckwearOverride = previewNeckwearOverride === item.id ? null : item.id;
          break;
        case 'prop':
          previewPropOverride = previewPropOverride === item.id ? null : item.id;
          break;
        case 'keyboard':
          previewKeyboardOverride = previewKeyboardOverride === item.id ? null : item.id;
          break;
        case 'critter':
          previewCritterOverride = previewCritterOverride === item.id ? null : item.id;
          critterStageForced = previewCritterOverride !== null || activeFilter === 'critter';
          break;
        case 'sound':
          previewSoundOverride = previewSoundOverride === item.id ? null : item.id;
          syncPreviewEngine();
          renderCatalog();
          void triggerDemoTyping();
          return;
      }
      syncPreviewEngine();
      renderCatalog();
      return;
    }

    const buyId = target.dataset.buy;
    if (buyId) {
      const item = allItems.find((i) => i.id === buyId);
      if (!item) return;
      try {
        wallet = await invoke<WalletSnapshot>('purchase_shop_item', { itemId: buyId });
        await equipItem(item);
        syncWalletUI();
        showShopToast(`兑换成功，已自动穿戴「${item.name}」`);
      } catch (err) {
        showShopToast(typeof err === 'string' ? err : String(err), true);
      }
      return;
    }

    const equipId = target.dataset.equip;
    if (equipId) {
      const item = allItems.find((i) => i.id === equipId);
      if (!item) return;
      await equipItem(item);
      showShopToast(`已切换使用「${item.name}」`);
      return;
    }

    const unequipId = target.dataset.unequip;
    if (unequipId) {
      const item = allItems.find((i) => i.id === unequipId);
      if (!item) return;
      await unequipItem(item);
      showShopToast(`已卸下「${item.name}」`);
    }
  });
}

void bootstrapShop();
