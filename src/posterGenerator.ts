import { MiniCatEngine, type KeyboardOrientation } from './catEngine';
import { DEFAULT_BUILTIN_CATS, type CatPattern, type CatSkinConfig } from './catSkins';
import { findShopItemMeta, type WalletSnapshot } from './shopCatalog';
import { OFFICIAL_SITE_ORIGIN } from './siteConfig';

export type PosterThemeId = 'cream' | 'cyber' | 'sunset' | 'mint';

export type PosterActionId =
  | 'gift'
  | 'boba'
  | 'groove'
  | 'juggle'
  | 'box-peek'
  | 'box-jump'
  | 'stretch'
  | 'strike'
  | 'typing';

// Backward-compatible alias for mobile pill helpers
export type PosterPoseId = PosterActionId;

export type PosterStampId =
  | 'ontime'
  | 'clockout'
  | 'no-ot'
  | 'runaway'
  | 'slacking'
  | 'offline'
  | 'peace'
  | 'tomorrow'
  | 'fishfull'
  | 'strike';

export interface PosterThemeOption {
  id: PosterThemeId;
  name: string;
  swatch: string;
}

export interface PosterActionOption {
  id: PosterActionId;
  name: string;
  shortName: string;
}

export interface PosterStampOption {
  id: PosterStampId;
  mainText: string;
  subText: string;
  serial: string;
  shape: 'circle' | 'rect' | 'oct';
  color: string;
  headline: string;
}

export const POSTER_THEMES: PosterThemeOption[] = [
  { id: 'cream', name: '复古考勤卡', swatch: '#f6ead7' },
  { id: 'sunset', name: '落日下班路', swatch: '#fed7aa' },
  { id: 'cyber', name: '霓虹夜归人', swatch: '#1e1b4b' },
  { id: 'mint', name: '准点溜溜球', swatch: '#d1fae5' },
];

export const POSTER_ACTIONS: PosterActionOption[] = [
  { id: 'gift', name: '叼鱼干献宝', shortName: '献鱼干' },
  { id: 'boba', name: '猛吸波霸奶茶', shortName: '吸奶茶' },
  { id: 'groove', name: '墨镜摸鱼蹦迪', shortName: '墨镜迪' },
  { id: 'juggle', name: '颠毛线球杂耍', shortName: '颠毛球' },
  { id: 'box-peek', name: '纸箱探头观察', shortName: '躲纸箱' },
  { id: 'box-jump', name: '破箱举爪欢呼', shortName: '蹦出箱' },
  { id: 'stretch', name: '伸懒腰准备溜', shortName: '伸懒腰' },
  { id: 'strike', name: '举木牌反内卷', shortName: '举木牌' },
  { id: 'typing', name: '残影冲刺收工', shortName: '冲刺拍' },
];

export const POSTER_POSES = POSTER_ACTIONS;

export const POSTER_STAMPS: PosterStampOption[] = [
  {
    id: 'ontime',
    mainText: '准点下班',
    subText: '弹射起步 · 绝不拖堂',
    serial: 'OFF-DUTY · NO.01',
    shape: 'circle',
    color: '#dc2626',
    headline: '咔嚓盖章！本喵准点下班绝不恋战',
  },
  {
    id: 'clockout',
    mainText: '到点下班',
    subText: '考勤已结 · 光速撤离',
    serial: 'CLOCKED OUT · OK',
    shape: 'rect',
    color: '#e11d48',
    headline: '叮咚打卡成功，今日份搬砖到此为止',
  },
  {
    id: 'no-ot',
    mainText: '拒绝加班',
    subText: '喵星劳动法 · 严禁内卷',
    serial: 'ZERO OVERTIME',
    shape: 'oct',
    color: '#ef4444',
    headline: '谁也别提需求，本喵正式拒绝加班！',
  },
  {
    id: 'runaway',
    mainText: '光速跑路',
    subText: '电脑一合 · 勿扰模式',
    serial: 'ESCAPE · 100%',
    shape: 'rect',
    color: '#ea580c',
    headline: '键盘一推电脑一关，本喵先溜为敬！',
  },
  {
    id: 'slacking',
    mainText: '带薪摸鱼',
    subText: '摸鱼合格 · 鱼干照发',
    serial: 'SLACKING PASS',
    shape: 'circle',
    color: '#d97706',
    headline: '带薪摸鱼圆满收工，小鱼干稳稳落袋',
  },
  {
    id: 'offline',
    mainText: '灵魂下线',
    subText: '已读不回 · 明日再议',
    serial: 'SOUL OFFLINE',
    shape: 'rect',
    color: '#9333ea',
    headline: '工作群已静音，本喵灵魂正式下线',
  },
  {
    id: 'peace',
    mainText: '情绪稳定',
    subText: '表面微笑 · 内心下班',
    serial: 'ZEN WORKER · A+',
    shape: 'circle',
    color: '#059669',
    headline: '今日情绪稳定，毕竟马上就下班',
  },
  {
    id: 'tomorrow',
    mainText: '明日再战',
    subText: '天塌下来 · 明天再顶',
    serial: 'SEE U TOMORROW',
    shape: 'oct',
    color: '#2563eb',
    headline: '今日事今日毕？不，留给明天的本喵！',
  },
  {
    id: 'fishfull',
    mainText: '鱼干挣够',
    subText: '口粮满仓 · 功成身退',
    serial: 'FISH QUOTA MET',
    shape: 'rect',
    color: '#b45309',
    headline: '今日份小鱼干已挣够，揣兜开心回家',
  },
  {
    id: 'strike',
    mainText: '准点罢工',
    subText: '满额停工 · 明日请早',
    serial: 'STRIKE APPROVED',
    shape: 'oct',
    color: '#be123c',
    headline: '触发喵星罢工线，本喵准点收工休假！',
  },
];

export interface PosterStampAnimState {
  mode: 'live' | 'slam' | 'settled';
  /** 0..1 progress across the 0.55s slam + impact shake + shutter flash sequence */
  slamProgress?: number;
}

export interface PosterRenderInput {
  theme: PosterThemeId;
  pose: PosterActionId;
  stampId?: PosterStampId;
  actionPhaseSec?: number;
  clockHm?: string;
  catSkin: CatSkinConfig;
  accessoryId: string;
  neckwearId: string;
  propId: string;
  deskThemeId: string;
  keyboardOrientation: KeyboardOrientation;
  outfitLabels: string[];
  wallet: WalletSnapshot;
  dateDot?: string;
  weekday?: string;
}

export interface XiaohongshuNoteCopy {
  title: string;
  body: string;
  fullText: string;
}

interface ThemePalette {
  bgTop: string;
  bgBot: string;
  gridColor: string;
  blobA: string;
  blobB: string;
  textMain: string;
  textSub: string;
  cardBg: string;
  cardBorder: string;
  stageBgTop: string;
  stageBgBot: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  goldText: string;
  isDark: boolean;
}

const PALETTES: Record<PosterThemeId, ThemePalette> = {
  cream: {
    bgTop: '#fdfaf3',
    bgBot: '#f3e6d0',
    gridColor: 'rgba(180, 150, 115, 0.11)',
    blobA: 'rgba(251, 191, 36, 0.22)',
    blobB: 'rgba(239, 68, 68, 0.12)',
    textMain: '#29221c',
    textSub: '#786b5e',
    cardBg: 'rgba(255, 253, 248, 0.90)',
    cardBorder: 'rgba(175, 138, 96, 0.32)',
    stageBgTop: '#2c3246',
    stageBgBot: '#181b27',
    accent: '#dc2626',
    accentSoft: 'rgba(220, 38, 38, 0.11)',
    accentText: '#b91c1c',
    goldText: '#b45309',
    isDark: false,
  },
  cyber: {
    bgTop: '#0d1021',
    bgBot: '#1a1433',
    gridColor: 'rgba(148, 163, 184, 0.07)',
    blobA: 'rgba(56, 189, 248, 0.22)',
    blobB: 'rgba(244, 63, 94, 0.18)',
    textMain: '#f8fafc',
    textSub: '#94a3b8',
    cardBg: 'rgba(24, 29, 48, 0.88)',
    cardBorder: 'rgba(148, 163, 184, 0.22)',
    stageBgTop: '#252c48',
    stageBgBot: '#121525',
    accent: '#c8f538',
    accentSoft: 'rgba(200, 245, 56, 0.15)',
    accentText: '#c8f538',
    goldText: '#fde047',
    isDark: true,
  },
  sunset: {
    bgTop: '#fff5ec',
    bgBot: '#ffd6ba',
    gridColor: 'rgba(234, 88, 12, 0.08)',
    blobA: 'rgba(251, 113, 133, 0.24)',
    blobB: 'rgba(251, 191, 36, 0.26)',
    textMain: '#3b1d14',
    textSub: '#8c5845',
    cardBg: 'rgba(255, 252, 248, 0.90)',
    cardBorder: 'rgba(249, 115, 22, 0.26)',
    stageBgTop: '#36283c',
    stageBgBot: '#1d1623',
    accent: '#ea580c',
    accentSoft: 'rgba(234, 88, 12, 0.13)',
    accentText: '#c2410c',
    goldText: '#b45309',
    isDark: false,
  },
  mint: {
    bgTop: '#f1faf4',
    bgBot: '#d3ecdd',
    gridColor: 'rgba(22, 101, 52, 0.08)',
    blobA: 'rgba(52, 211, 153, 0.22)',
    blobB: 'rgba(250, 204, 21, 0.18)',
    textMain: '#132e21',
    textSub: '#4d7360',
    cardBg: 'rgba(255, 255, 255, 0.88)',
    cardBorder: 'rgba(16, 185, 129, 0.28)',
    stageBgTop: '#21362f',
    stageBgBot: '#13201b',
    accent: '#059669',
    accentSoft: 'rgba(5, 150, 105, 0.13)',
    accentText: '#047857',
    goldText: '#b45309',
    isDark: false,
  },
};

export function pickRandomPosterStamp(onStrike = false): PosterStampId {
  if (onStrike && Math.random() < 0.45) {
    const strikePool: PosterStampId[] = ['strike', 'no-ot', 'fishfull', 'runaway'];
    return strikePool[Math.floor(Math.random() * strikePool.length)];
  }
  return POSTER_STAMPS[Math.floor(Math.random() * POSTER_STAMPS.length)].id;
}

export function pickRandomPosterAction(onStrike = false): {
  action: PosterActionId;
  startPhaseSec: number;
} {
  const pool: PosterActionId[] = onStrike
    ? ['strike', 'groove', 'box-jump', 'gift', 'boba']
    : ['gift', 'boba', 'groove', 'juggle', 'box-peek', 'box-jump', 'stretch', 'strike', 'typing'];
  const action = pool[Math.floor(Math.random() * pool.length)];
  const startPhaseSec = Math.round((0.2 + Math.random() * 2.4) * 100) / 100;
  return { action, startPhaseSec };
}

export function getStampOption(id: PosterStampId | undefined): PosterStampOption {
  return POSTER_STAMPS.find((s) => s.id === id) || POSTER_STAMPS[0];
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function octRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w - cut, y);
  ctx.lineTo(x + w, y + cut);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x + cut, y + h);
  ctx.lineTo(x, y + h - cut);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

function drawPawSealIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  // Main pad
  ctx.beginPath();
  ctx.ellipse(0, 4, 7.5, 5.8, 0, 0, Math.PI * 2);
  ctx.fill();
  // 4 toe beans
  const toes: Array<[number, number, number]> = [
    [-8.5, -3.5, -0.25],
    [-3.0, -7.2, -0.08],
    [3.0, -7.2, 0.08],
    [8.5, -3.5, 0.25],
  ];
  for (const [tx, ty, rot] of toes) {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.8, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawGoldenFishVector(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.fillStyle = '#d97706';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(-22, -8);
  ctx.lineTo(-18.5, 0);
  ctx.lineTo(-22, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const g = ctx.createLinearGradient(-12, -10, 18, 10);
  g.addColorStop(0, '#fef08a');
  g.addColorStop(0.55, '#fbbf24');
  g.addColorStop(1, '#d97706');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.quadraticCurveTo(-2, -11, 14, -5);
  ctx.quadraticCurveTo(21, 0, 14, 5);
  ctx.quadraticCurveTo(-2, 11, -13, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.arc(11.5, -1.5, 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-1, -4.5);
  ctx.lineTo(-2, 4.5);
  ctx.moveTo(4, -4.2);
  ctx.lineTo(3, 4.2);
  ctx.stroke();

  ctx.restore();
}

function drawCarvedRubberStamp(
  ctx: CanvasRenderingContext2D,
  stamp: PosterStampOption,
  cx: number,
  cy: number,
  scale: number,
  alpha: number,
  isDarkPoster: boolean,
  shadowLift: number,
): void {
  const fontStack = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", system-ui, sans-serif';
  const col = isDarkPoster && stamp.color === '#2563eb' ? '#60a5fa' : stamp.color;
  const paperBg = isDarkPoster ? 'rgba(18, 22, 38, 0.90)' : 'rgba(255, 250, 242, 0.92)';

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(cx, cy);
  ctx.rotate(-0.21);
  ctx.scale(scale, scale);

  if (shadowLift > 0.02) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = 18 + shadowLift * 36;
    ctx.shadowOffsetY = 8 + shadowLift * 28;
  } else {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
  }

  if (stamp.shape === 'circle') {
    const R = 122;
    ctx.fillStyle = paperBg;
    ctx.beginPath();
    ctx.arc(0, 0, R + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Outer heavy seal ring + inner thin hairline ring
    ctx.strokeStyle = col;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, R - 13, 0, Math.PI * 2);
    ctx.stroke();

    // Top cat-paw official emblem + stars
    drawPawSealIcon(ctx, 0, -68, 1.35, col);
    ctx.fillStyle = col;
    ctx.font = `900 18px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★                 ★', 0, -64);

    // Center bold stamp banner
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-R + 18, -28);
    ctx.lineTo(R - 18, -28);
    ctx.moveTo(-R + 18, 30);
    ctx.lineTo(R - 18, 30);
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.font = `900 44px ${fontStack}`;
    ctx.fillText(stamp.mainText, 0, 2);

    ctx.font = `800 16px ${fontStack}`;
    ctx.fillText(stamp.subText, 0, 54);

    ctx.font = `800 12px "Segoe UI", ${fontStack}`;
    ctx.fillText(stamp.serial, 0, 80);
  } else if (stamp.shape === 'rect') {
    const W = 276;
    const H = 166;
    ctx.fillStyle = paperBg;
    roundRectPath(ctx, -W / 2 - 6, -H / 2 - 6, W + 12, H + 12, 18);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.strokeStyle = col;
    ctx.lineWidth = 7.5;
    roundRectPath(ctx, -W / 2, -H / 2, W, H, 14);
    ctx.stroke();

    ctx.lineWidth = 2.4;
    roundRectPath(ctx, -W / 2 + 11, -H / 2 + 11, W - 22, H - 22, 8);
    ctx.stroke();

    // Header serial strip
    ctx.fillStyle = col;
    ctx.fillRect(-W / 2 + 18, -H / 2 + 18, W - 36, 26);
    ctx.fillStyle = isDarkPoster ? '#0f172a' : '#fffbeb';
    ctx.font = `900 14px "Segoe UI", ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`🐾 ${stamp.serial}`, 0, -H / 2 + 31.5);

    ctx.fillStyle = col;
    ctx.font = `900 48px ${fontStack}`;
    ctx.fillText(stamp.mainText, 0, 6);

    ctx.strokeStyle = col;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-W / 2 + 24, 38);
    ctx.lineTo(W / 2 - 24, 38);
    ctx.stroke();

    ctx.font = `800 17px ${fontStack}`;
    ctx.fillText(stamp.subText, 0, 58);
  } else {
    // Octagonal urgent off-work stamp
    const W = 282;
    const H = 168;
    ctx.fillStyle = paperBg;
    octRectPath(ctx, -W / 2 - 6, -H / 2 - 6, W + 12, H + 12, 24);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.strokeStyle = col;
    ctx.lineWidth = 7.5;
    octRectPath(ctx, -W / 2, -H / 2, W, H, 22);
    ctx.stroke();

    ctx.lineWidth = 2.4;
    octRectPath(ctx, -W / 2 + 11, -H / 2 + 11, W - 22, H - 22, 16);
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.font = `900 14px "Segoe UI", ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`★ ${stamp.serial} ★`, 0, -52);

    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-108, -34);
    ctx.lineTo(108, -34);
    ctx.moveTo(-108, 32);
    ctx.lineTo(108, 32);
    ctx.stroke();

    ctx.font = `900 47px ${fontStack}`;
    ctx.fillText(stamp.mainText, 0, 1);

    ctx.font = `800 17px ${fontStack}`;
    ctx.fillText(stamp.subText, 0, 54);
  }

  // Authentic distressed carved-ink grain micro-speckles (subtle paper-through texture)
  ctx.fillStyle = paperBg;
  for (let i = 0; i < 28; i++) {
    const seed = (i * 73 + stamp.id.charCodeAt(0) * 19) % 97;
    const gx = ((seed * 37) % 220) - 110;
    const gy = ((seed * 53) % 130) - 65;
    const gr = 1.2 + (seed % 3) * 0.9;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle outer cinnabar ink-press micro-droplets around seal
  ctx.fillStyle = col;
  ctx.globalAlpha *= 0.65;
  const drops: Array<[number, number, number]> = [
    [-136, -62, 2.6],
    [138, -48, 2.2],
    [126, 74, 3.0],
    [-122, 78, 2.0],
    [98, -86, 1.8],
  ];
  for (const [dx, dy, dr] of drops) {
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function formatDateTimeLabel(): { dateDot: string; weekday: string; clockHm: string } {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const weeks = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return {
    dateDot: `${y}.${m}.${day}`,
    weekday: weeks[d.getDay()] || '',
    clockHm: `${hh}:${mm}`,
  };
}

let stageCanvasCache: HTMLCanvasElement | null = null;
let stageEngineCache: MiniCatEngine | null = null;

function getOffscreenPetStage(): { canvas: HTMLCanvasElement; engine: MiniCatEngine } {
  if (!stageCanvasCache || !stageEngineCache) {
    stageCanvasCache = document.createElement('canvas');
    stageCanvasCache.width = 960;
    stageCanvasCache.height = 800;
    Object.defineProperty(stageCanvasCache, 'clientWidth', { value: 480 });
    Object.defineProperty(stageCanvasCache, 'clientHeight', { value: 400 });
    stageEngineCache = new MiniCatEngine(stageCanvasCache, { embedded: true });
  }
  stageCanvasCache.width = 960;
  stageCanvasCache.height = 800;
  return { canvas: stageCanvasCache, engine: stageEngineCache };
}

export function renderSharePoster(
  targetCanvas: HTMLCanvasElement,
  input: PosterRenderInput,
  animState?: PosterStampAnimState,
): void {
  const W = 1080;
  const H = 1440;
  if (targetCanvas.width !== W) targetCanvas.width = W;
  if (targetCanvas.height !== H) targetCanvas.height = H;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const p = PALETTES[input.theme] || PALETTES.cream;
  const mode = animState?.mode ?? 'settled';
  const slamP = Math.max(0, Math.min(1, animState?.slamProgress ?? 1));
  const fontStack = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", system-ui, sans-serif';

  // Impact screen-shake right after the stamp slams onto the card (slamP in 0.34..0.82)
  let shakeX = 0;
  let shakeY = 0;
  if (mode === 'slam' && slamP >= 0.34 && slamP < 0.84) {
    const sp = (slamP - 0.34) / 0.50;
    const damp = (1 - sp) * (1 - sp);
    shakeX = Math.sin(sp * Math.PI * 9) * 15 * damp;
    shakeY = Math.cos(sp * Math.PI * 11) * 12 * damp;
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);

  // 1) Background gradient + soft ambient glow + punch-card grid
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, p.bgTop);
  bgGrad.addColorStop(1, p.bgBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(-30, -30, W + 60, H + 60);

  const drawBlob = (bx: number, by: number, br: number, col: string) => {
    const rg = ctx.createRadialGradient(bx, by, 10, bx, by, br);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBlob(180, 220, 380, p.blobA);
  drawBlob(920, 1140, 440, p.blobB);

  ctx.strokeStyle = p.gridColor;
  ctx.lineWidth = 1;
  for (let x = 60; x < W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 60; y < H; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Subtle top lanyard punch-slot detail (authentic employee timecard touch!)
  ctx.fillStyle = p.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(40,30,20,0.08)';
  roundRectPath(ctx, W / 2 - 48, 22, 96, 14, 7);
  ctx.fill();

  // 2) Top Timecard Header Bar
  const fallbackDt = formatDateTimeLabel();
  const dateDot = input.dateDot || fallbackDt.dateDot;
  const weekday = input.weekday || fallbackDt.weekday;
  const clockHm = input.clockHm || fallbackDt.clockHm;
  const stampOpt = getStampOption(input.stampId);

  ctx.fillStyle = p.accentSoft;
  roundRectPath(ctx, 64, 56, 250, 44, 22);
  ctx.fill();
  ctx.fillStyle = p.accentText;
  ctx.font = `900 21px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🐾 MINICAT · 下班打卡', 64 + 125, 78.5);

  const dateText = `${dateDot} ${weekday} · ${clockHm} 打卡`;
  ctx.font = `800 21px ${fontStack}`;
  const dateW = ctx.measureText(dateText).width + 46;
  ctx.fillStyle = p.cardBg;
  ctx.strokeStyle = p.cardBorder;
  ctx.lineWidth = 2;
  roundRectPath(ctx, W - 64 - dateW, 56, dateW, 44, 22);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = p.textMain;
  ctx.fillText(dateText, W - 64 - dateW / 2, 78.5);

  // Bold Off-Work Headline
  ctx.fillStyle = p.textMain;
  ctx.font = `900 43px ${fontStack}`;
  ctx.textAlign = 'left';
  ctx.fillText(stampOpt.headline, 64, 148);

  // 3) MASSIVE CAT-HERO CENTERPIECE STAGE (y = 190 .. 1044, height = 854px — 60% of poster!)
  const stageX = 64;
  const stageY = 190;
  const stageW = W - 128; // 952px
  const stageH = 854;

  ctx.save();
  ctx.shadowColor = p.isDark ? 'rgba(0, 0, 0, 0.50)' : 'rgba(40, 30, 20, 0.16)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  const sg = ctx.createRadialGradient(
    stageX + stageW * 0.5,
    stageY + stageH * 0.46,
    50,
    stageX + stageW * 0.5,
    stageY + stageH * 0.5,
    stageW * 0.68,
  );
  sg.addColorStop(0, p.stageBgTop);
  sg.addColorStop(1, p.stageBgBot);
  ctx.fillStyle = sg;
  ctx.strokeStyle = p.cardBorder;
  ctx.lineWidth = 3.5;
  roundRectPath(ctx, stageX, stageY, stageW, stageH, 38);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Soft warm spotlight halo behind the hero cat so black/dark cats pop dramatically!
  const spot = ctx.createRadialGradient(
    stageX + stageW * 0.5,
    stageY + stageH * 0.44,
    20,
    stageX + stageW * 0.5,
    stageY + stageH * 0.44,
    340,
  );
  spot.addColorStop(0, 'rgba(255, 248, 220, 0.11)');
  spot.addColorStop(0.6, 'rgba(56, 189, 248, 0.05)');
  spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.arc(stageX + stageW * 0.5, stageY + stageH * 0.44, 340, 0, Math.PI * 2);
  ctx.fill();

  // Camera viewfinder corner crop marks inside hero stage
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  const cm = 28;
  const cLen = 26;
  const corners: Array<[number, number, number, number]> = [
    [stageX + cm, stageY + cm, 1, 1],
    [stageX + stageW - cm, stageY + cm, -1, 1],
    [stageX + cm, stageY + stageH - cm, 1, -1],
    [stageX + stageW - cm, stageY + stageH - cm, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * cLen, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * cLen);
    ctx.stroke();
  }

  // Top-left Live / Snap Viewfinder Pill
  const isLiveMode = mode === 'live' || (mode === 'slam' && slamP < 0.34);
  const vfText = isLiveMode ? '取景中…' : `打卡时间 ${clockHm}`;
  ctx.font = `800 19px ${fontStack}`;
  const vfW = ctx.measureText(vfText).width + 58;
  ctx.fillStyle = 'rgba(15, 18, 28, 0.76)';
  ctx.strokeStyle = isLiveMode ? 'rgba(248, 113, 113, 0.55)' : 'rgba(200, 245, 56, 0.45)';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, stageX + 34, stageY + 30, vfW, 40, 20);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isLiveMode ? '#ef4444' : '#c8f538';
  ctx.beginPath();
  ctx.arc(stageX + 54, stageY + 50, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.fillText(vfText, stageX + 68, stageY + 50.5);

  // Render HERO-SCALE cat & desk (zoomed 1.24x bigger than old poster to highlight the cat!)
  const { canvas: petCanvas, engine: petEngine } = getOffscreenPetStage();
  petEngine.showKeyBubbles = false;
  petEngine.setKeyboardConfig('65', input.keyboardOrientation);
  petEngine.setDeskTheme(input.deskThemeId);
  petEngine.setCatAppearance(input.catSkin.id, input.catSkin);
  petEngine.setEquippedAccessory(input.accessoryId);
  petEngine.setEquippedNeckwear(input.neckwearId);
  petEngine.setEquippedDeskProp(input.propId);
  petEngine.setTodayCoinsEarned(input.wallet.todayCoinsEarned);
  petEngine.renderPosterActionSnapshot(input.pose || 'gift', input.actionPhaseSec ?? 1.25);

  const drawW = 936;
  const drawH = 780;
  ctx.drawImage(
    petCanvas,
    stageX + (stageW - drawW) * 0.5,
    stageY + 26,
    drawW,
    drawH,
  );

  // Camera shutter flash right at the stamp impact moment!
  if (mode === 'slam' && slamP >= 0.34 && slamP < 0.64) {
    const flashA = (1 - (slamP - 0.34) / 0.30) * 0.45;
    ctx.save();
    roundRectPath(ctx, stageX, stageY, stageW, stageH, 38);
    ctx.clip();
    ctx.fillStyle = `rgba(255, 255, 255, ${flashA.toFixed(3)})`;
    ctx.fillRect(stageX, stageY, stageW, stageH);
    ctx.restore();
  }

  // Equipped desktop outfit badge anchored cleanly at bottom-left of stage
  const outfitSummary = input.outfitLabels.join(' · ');
  ctx.font = `700 20px ${fontStack}`;
  const maxPillW = stageW - 340;
  let displayOutfit = outfitSummary;
  while (displayOutfit.length > 8 && ctx.measureText(displayOutfit).width + 48 > maxPillW) {
    displayOutfit = `${displayOutfit.slice(0, -2)}…`;
  }
  const pillW = ctx.measureText(displayOutfit).width + 48;
  const pillX = stageX + 34;
  const pillY = stageY + stageH - 72;
  ctx.fillStyle = 'rgba(15, 18, 28, 0.80)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, pillX, pillY, pillW, 44, 22);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f1f5f9';
  ctx.textAlign = 'center';
  ctx.fillText(displayOutfit, pillX + pillW * 0.5, pillY + 22.5);

  // 4) Compact Punch-Card Timecard Receipt Strip (y = 1072 .. 1336)
  const workCap = input.wallet.dailyWorkCoinCap || 2_000;
  const workCoins = Math.min(
    workCap,
    input.wallet.todayWorkCoins ?? Math.floor(input.wallet.todayInputs / 15),
  );
  const onStrike = workCoins >= workCap || input.wallet.todayInputs >= input.wallet.dailyCap;

  const recY = 1072;
  const recH = 264;
  ctx.save();
  ctx.fillStyle = p.cardBg;
  ctx.strokeStyle = p.cardBorder;
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, stageX, recY, stageW, recH, 30);
  ctx.fill();
  ctx.stroke();

  // Ticket side notches + dashed punch-receipt tear line
  ctx.strokeStyle = p.cardBorder;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(stageX + 28, recY + 72);
  ctx.lineTo(stageX + stageW - 28, recY + 72);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  ctx.fillStyle = p.textSub;
  ctx.font = `800 20px ${fontStack}`;
  ctx.textAlign = 'left';
  ctx.fillText('今日打卡小票', stageX + 36, recY + 38);

  const statusTag = onStrike
    ? '已满额罢工'
    : `离罢工还差 ${(workCap - workCoins).toLocaleString()} 条`;
  ctx.font = `800 19px ${fontStack}`;
  const stW = ctx.measureText(statusTag).width + 34;
  ctx.fillStyle = onStrike ? 'rgba(239, 68, 68, 0.15)' : p.accentSoft;
  roundRectPath(ctx, stageX + stageW - 36 - stW, recY + 19, stW, 36, 18);
  ctx.fill();
  ctx.fillStyle = onStrike ? '#dc2626' : p.accentText;
  ctx.textAlign = 'center';
  ctx.fillText(statusTag, stageX + stageW - 36 - stW * 0.5, recY + 37.5);

  // 3 Clean Receipt Columns
  const colY = recY + 102;
  const col1X = stageX + 38;
  const col2X = stageX + 342;
  const col3X = stageX + 688;

  // Vertical dividers
  ctx.strokeStyle = p.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(col2X - 24, recY + 92);
  ctx.lineTo(col2X - 24, recY + recH - 64);
  ctx.moveTo(col3X - 24, recY + 92);
  ctx.lineTo(col3X - 24, recY + recH - 64);
  ctx.stroke();

  // Col 1: 今日入账
  ctx.textAlign = 'left';
  ctx.fillStyle = p.textSub;
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText('今日入账', col1X, colY);
  drawGoldenFishVector(ctx, col1X + 24, colY + 52, 1.32);
  ctx.fillStyle = p.goldText;
  ctx.font = `900 48px "Segoe UI", ${fontStack}`;
  ctx.fillText(`+${input.wallet.todayCoinsEarned.toLocaleString()}`, col1X + 60, colY + 55);

  // Col 2: 今日鱼干额度
  ctx.fillStyle = p.textSub;
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText('今日鱼干额度', col2X, colY);
  ctx.fillStyle = p.textMain;
  ctx.font = `900 42px "Segoe UI", ${fontStack}`;
  ctx.fillText(
    `${workCoins.toLocaleString()} / ${workCap.toLocaleString()}`,
    col2X,
    colY + 54,
  );

  // Col 3: 小鱼干余额
  ctx.fillStyle = p.textSub;
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText('小鱼干余额', col3X, colY);
  drawGoldenFishVector(ctx, col3X + 24, colY + 52, 1.32);
  ctx.fillStyle = p.textMain;
  ctx.font = `900 46px "Segoe UI", ${fontStack}`;
  ctx.fillText(input.wallet.coins.toLocaleString(), col3X + 60, colY + 55);

  // Bottom progress bar inside receipt card
  const barX = stageX + 36;
  const barY = recY + recH - 38;
  const barW = stageW - 72;
  const barH = 16;
  ctx.fillStyle = p.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)';
  roundRectPath(ctx, barX, barY, barW, barH, 8);
  ctx.fill();

  const pct = onStrike ? 1 : Math.min(1, workCoins / Math.max(1, workCap));
  if (pct > 0.005) {
    const fillW = Math.max(18, barW * pct);
    const pg = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    if (onStrike) {
      pg.addColorStop(0, '#f97316');
      pg.addColorStop(1, '#ef4444');
    } else {
      pg.addColorStop(0, '#fbbf24');
      pg.addColorStop(1, p.accent);
    }
    ctx.fillStyle = pg;
    roundRectPath(ctx, barX, barY, fillW, barH, 8);
    ctx.fill();
  }

  // 5) Footer
  ctx.fillStyle = p.textSub;
  ctx.font = `700 21px ${fontStack}`;
  ctx.textAlign = 'left';
  ctx.fillText('MiniCat · 桌面打工小猫', 64, 1384);

  ctx.textAlign = 'right';
  ctx.font = `600 19px ${fontStack}`;
  ctx.fillText('每敲 15 下键盘掉 1 条小鱼干', W - 64, 1384);

  // 6) THE GIANT CARVED OFF-WORK RUBBER STAMP WATERMARK (overlapping lower-right of the Hero Cat Stage!)
  if (mode !== 'live') {
    const stampX = stageX + stageW - 186;
    const stampY = stageY + stageH - 118;
    let stampScale = 1.0;
    let stampAlpha = 0.94;
    let shadowLift = 0;

    if (mode === 'slam') {
      if (slamP < 0.34) {
        // Hurtling down from high above the camera!
        const u = slamP / 0.34;
        const easeIn = u * u * u;
        stampScale = 3.4 - 2.4 * easeIn;
        stampAlpha = 0.12 + 0.86 * easeIn;
        shadowLift = 1 - easeIn;
      } else if (slamP < 0.52) {
        // Elastic squash & rebound right on impact!
        const bp = (slamP - 0.34) / 0.18;
        stampScale = 1 - Math.sin(bp * Math.PI) * 0.08;
        stampAlpha = 0.96;
      }

      // Impact shockwave ring & flying cinnabar ink droplets!
      if (slamP >= 0.34 && slamP < 0.92) {
        const ip = (slamP - 0.34) / 0.58;
        const ia = (1 - ip) * 0.72;
        ctx.save();
        ctx.strokeStyle = stampOpt.color;
        ctx.globalAlpha = ia * 0.65;
        ctx.lineWidth = 5 * (1 - ip) + 1;
        ctx.beginPath();
        ctx.arc(stampX, stampY, 120 + ip * 150, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = stampOpt.color;
        ctx.globalAlpha = ia;
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2 + 0.2;
          const dist = 115 + ip * (90 + (i % 3) * 42);
          ctx.beginPath();
          ctx.arc(
            stampX + Math.cos(ang) * dist,
            stampY + Math.sin(ang) * dist,
            (4.5 - ip * 3.2) * (i % 2 === 0 ? 1.2 : 0.8),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.restore();
      }
    }

    drawCarvedRubberStamp(
      ctx,
      stampOpt,
      stampX,
      stampY,
      stampScale,
      stampAlpha,
      p.isDark,
      shadowLift,
    );
  }

  ctx.restore();
}

export function buildXiaohongshuNote(
  wallet: Pick<
    WalletSnapshot,
    'todayInputs' | 'dailyCap' | 'todayCoinsEarned' | 'coins'
  > & {
    todayWorkCoins?: number;
    dailyWorkCoinCap?: number;
  },
  catName: string,
  customDateDot?: string,
  stampId?: PosterStampId,
): XiaohongshuNoteCopy {
  const dateDot = customDateDot || formatDateTimeLabel().dateDot;
  const stamp = getStampOption(stampId);
  const workCap = wallet.dailyWorkCoinCap || 2_000;
  const workCoins = Math.min(
    workCap,
    wallet.todayWorkCoins ?? Math.floor(wallet.todayInputs / 15),
  );
  const onStrike = workCoins >= workCap || wallet.todayInputs >= wallet.dailyCap;
  const title = onStrike
    ? `盖章「${stamp.mainText}」，和小猫准点收工`
    : `下班打卡｜给工位${catName}盖个「${stamp.mainText}」`;

  const strikeLine = onStrike
    ? `今天敲够 ${workCoins.toLocaleString()} 条小鱼干，桌上的${catName}已经举牌罢工了，盖个「${stamp.mainText}」准备溜人。`
    : `下班前给桌上的${catName}盖个「${stamp.mainText}」，今天顺手攒了 ${wallet.todayCoinsEarned.toLocaleString()} 条小鱼干，收工回家。`;

  const body =
    `${dateDot} 下班打卡\n` +
    `${strikeLine}\n` +
    `小鱼干余额：${wallet.coins.toLocaleString()} 条\n\n` +
    `#下班打卡 #准点下班 #MiniCat #桌面宠物 #工位搭子`;

  return {
    title,
    body,
    fullText: `${title}\n\n${body}`,
  };
}

export function buildXiaohongshuCaption(
  wallet: WalletSnapshot,
  catName: string,
  stampId?: PosterStampId,
): string {
  return buildXiaohongshuNote(wallet, catName, undefined, stampId).fullText;
}

const SHARE_THEMES: PosterThemeId[] = ['cream', 'cyber', 'sunset', 'mint'];
const SHARE_ACTIONS: PosterActionId[] = [
  'gift',
  'boba',
  'groove',
  'juggle',
  'box-peek',
  'box-jump',
  'stretch',
  'strike',
  'typing',
];
const SHARE_STAMPS: PosterStampId[] = POSTER_STAMPS.map((s) => s.id);
const SHARE_BUILTIN_SKINS = [
  'black',
  'ragdoll',
  'orange-tabby',
  'calico',
  'tuxedo',
  'siamese',
  'dafeiyu',
] as const;
const SHARE_PATTERNS: CatPattern[] = ['solid', 'bicolor', 'tuxedo', 'tabby', 'calico', 'siamese'];
const SHARE_ACCESSORIES = [
  'none',
  'acc-egg',
  'acc-sprout',
  'acc-hairclip-hr',
  'acc-headset',
  'acc-beret',
  'acc-glasses-gold',
  'acc-nurse',
  'acc-cap',
  'acc-grad',
  'acc-chef',
  'acc-judge',
  'acc-aviator',
  'acc-crown',
  'acc-pilot',
  'acc-witch',
  'acc-halo',
  'acc-battery-low',
  'acc-loading',
] as const;
const SHARE_NECKWEAR = [
  'none',
  'neck-bell',
  'neck-bandana',
  'neck-lanyard',
  'neck-whistle',
  'neck-bowtie',
  'neck-chef-scarf',
  'neck-teacher-collar',
  'neck-silk-scarf',
  'neck-tie',
  'neck-mic-lavalier',
  'neck-flower',
  'neck-pilot-scarf',
  'neck-scarf',
  'neck-suit-lapel',
  'neck-stethoscope',
  'neck-camera',
  'neck-pearl',
  'neck-badge-ali',
  'neck-badge-tencent',
  'neck-badge-meituan',
  'neck-badge-xhs',
  'neck-badge-baidu',
  'neck-badge-wechat',
  'neck-badge-legend',
] as const;
const SHARE_PROPS = [
  'none',
  'prop-ticker',
  'prop-calendar',
  'prop-mug',
  'prop-sticky',
  'prop-coffee',
  'prop-resume',
  'prop-boba',
  'prop-blackboard',
  'prop-plant',
  'prop-bell',
  'prop-books',
  'prop-hourglass',
  'prop-monitor',
  'prop-lamp',
  'prop-vinyl',
  'prop-trophy',
  'prop-offwork',
  'prop-thermos',
] as const;
const SHARE_DESKS = [
  'classic',
  'midnight',
  'sakura',
  'matcha',
  'retro',
  'cyber',
  'ocean',
  'desk-ice',
  'desk-wood',
  'desk-lavender',
  'desk-emerald',
  'desk-citrus',
  'desk-lava',
  'desk-aurora',
] as const;

function stripHashHex(color: string | undefined, fallback: string): string {
  const m = (color || '').trim().match(/^#?([0-9a-fA-F]{6})$/);
  return m ? m[1].toLowerCase() : fallback;
}

export function encodePosterSharePayload(input: PosterRenderInput): string {
  const thIdx = Math.max(0, SHARE_THEMES.indexOf(input.theme));
  const actIdx = Math.max(0, SHARE_ACTIONS.indexOf(input.pose));
  const orIdx = input.keyboardOrientation === 'viewer' ? 1 : 0;
  const stIdx = Math.max(0, SHARE_STAMPS.indexOf(input.stampId || 'ontime'));
  const phaseCentis = Math.max(0, Math.min(9999, Math.round((input.actionPhaseSec ?? 1.25) * 100)));

  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const wk = String(now.getDay());
  const rawHm = (input.clockHm || formatDateTimeLabel().clockHm).replace(':', '');

  const accIdx = Math.max(0, SHARE_ACCESSORIES.indexOf(input.accessoryId as (typeof SHARE_ACCESSORIES)[number]));
  const neckIdx = Math.max(0, SHARE_NECKWEAR.indexOf(input.neckwearId as (typeof SHARE_NECKWEAR)[number]));
  const propIdx = Math.max(0, SHARE_PROPS.indexOf(input.propId as (typeof SHARE_PROPS)[number]));
  const deskIdx = Math.max(0, SHARE_DESKS.indexOf(input.deskThemeId as (typeof SHARE_DESKS)[number]));

  const builtinIdx = SHARE_BUILTIN_SKINS.indexOf(
    input.catSkin.id as (typeof SHARE_BUILTIN_SKINS)[number],
  );
  let skinToken = 'b0';
  if (builtinIdx >= 0) {
    skinToken = `b${builtinIdx}`;
  } else {
    const patIdx = Math.max(0, SHARE_PATTERNS.indexOf(input.catSkin.pattern || 'solid'));
    const fur = stripHashHex(input.catSkin.furColor, '141314');
    const eye = stripHashHex(input.catSkin.eyeColorTop, 'd4f044');
    const acc = stripHashHex(input.catSkin.accentColor, 'd2f244');
    const safeName = encodeURIComponent((input.catSkin.name || '定制猫猫').slice(0, 8));
    skinToken = `u-${fur}-${eye}-${acc}-${patIdx}-${safeName}`;
  }

  const workCoins = Math.max(
    0,
    Math.min(
      2_000,
      Math.round(input.wallet.todayWorkCoins ?? Math.floor(input.wallet.todayInputs / 15)),
    ),
  );

  return [
    `${thIdx}${actIdx}${orIdx}${stIdx.toString(36)}-${phaseCentis.toString(36)}`,
    `${yy}${mm}${dd}${wk}${rawHm}`,
    `${Math.max(0, Math.round(input.wallet.todayCoinsEarned)).toString(36)}-${workCoins.toString(36)}`,
    Math.max(0, Math.round(input.wallet.coins)).toString(36),
    Math.max(0, Math.round(input.wallet.todayInputs)).toString(36),
    Math.max(0, Math.round(input.wallet.lifetimeKeys)).toString(36),
    Math.max(0, Math.round(input.wallet.lifetimeClicks)).toString(36),
    accIdx.toString(36),
    neckIdx.toString(36),
    propIdx.toString(36),
    deskIdx.toString(36),
    skinToken,
  ].join('.');
}

export function buildPosterShareUrl(
  input: PosterRenderInput,
  siteBase = OFFICIAL_SITE_ORIGIN,
): string {
  const payload = encodePosterSharePayload(input);
  return `${siteBase.replace(/\/+$/, '')}/share.html?p=${payload}`;
}

export function decodePosterSharePayload(
  raw: string | null | undefined,
  builtinCats: CatSkinConfig[] = DEFAULT_BUILTIN_CATS,
): PosterRenderInput {
  const weeks = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const parts = (raw || '').trim().split('.');

  const flagSegs = (parts[0] || '0000').split('-');
  const flags = flagSegs[0] || '0000';
  const theme = SHARE_THEMES[Number(flags[0]) || 0] || 'cream';
  const pose = SHARE_ACTIONS[Number(flags[1]) || 0] || 'gift';
  const keyboardOrientation: KeyboardOrientation = flags[2] === '1' ? 'viewer' : 'cat';
  const stampIdx = flags[3] ? parseInt(flags[3], 36) : 0;
  const stampId = SHARE_STAMPS[stampIdx] || 'ontime';
  const actionPhaseSec = flagSegs[1] ? Math.max(0, parseInt(flagSegs[1], 36) / 100) : 1.25;

  let dateDot: string | undefined;
  let weekday: string | undefined;
  let clockHm: string | undefined;
  const dateRaw = parts[1] || '';
  if (/^\d{7}(\d{4})?$/.test(dateRaw)) {
    dateDot = `20${dateRaw.slice(0, 2)}.${dateRaw.slice(2, 4)}.${dateRaw.slice(4, 6)}`;
    weekday = weeks[Number(dateRaw[6]) % 7] || '周一';
    if (dateRaw.length >= 11) {
      clockHm = `${dateRaw.slice(7, 9)}:${dateRaw.slice(9, 11)}`;
    }
  }

  const parse36 = (s: string | undefined, def = 0): number => {
    if (!s) return def;
    const n = parseInt(s, 36);
    return Number.isFinite(n) && n >= 0 ? n : def;
  };

  const earnedSegs = (parts[2] || '').split('-');
  const todayCoinsEarned = parse36(earnedSegs[0], 200);
  const coins = parse36(parts[3], 500);
  const todayInputs = parse36(parts[4], 1500);
  const todayWorkCoins = Math.min(
    2_000,
    earnedSegs[1] !== undefined ? parse36(earnedSegs[1], 0) : Math.floor(todayInputs / 15),
  );
  const lifetimeKeys = parse36(parts[5], todayInputs);
  const lifetimeClicks = parse36(parts[6], 320);

  const accessoryId = SHARE_ACCESSORIES[parse36(parts[7], 0)] || 'none';
  const neckwearId = SHARE_NECKWEAR[parse36(parts[8], 0)] || 'none';
  const propId = SHARE_PROPS[parse36(parts[9], 0)] || 'none';
  const deskThemeId = SHARE_DESKS[parse36(parts[10], 0)] || 'classic';

  const skinToken = parts.slice(11).join('.') || 'b0';
  let catSkin: CatSkinConfig = builtinCats[0] || DEFAULT_BUILTIN_CATS[0];
  if (skinToken.startsWith('b')) {
    const idx = Number(skinToken.slice(1)) || 0;
    const targetId = SHARE_BUILTIN_SKINS[idx] || 'black';
    catSkin = builtinCats.find((c) => c.id === targetId) || catSkin;
  } else if (skinToken.startsWith('u-')) {
    const segs = skinToken.split('-');
    const fur = `#${segs[1] || '141314'}`;
    const eye = `#${segs[2] || 'd4f044'}`;
    const acc = `#${segs[3] || 'd2f244'}`;
    const pat = SHARE_PATTERNS[Number(segs[4]) || 0] || 'solid';
    let cname = '定制猫猫';
    try {
      if (segs[5]) cname = decodeURIComponent(segs.slice(5).join('-'));
    } catch {
      // ignore malformed URI component
    }
    catSkin = {
      id: 'custom-shared',
      name: cname,
      furColor: fur,
      eyeColorTop: eye,
      accentColor: acc,
      pattern: pat,
    };
  }

  const isBigFish = catSkin.id === 'dafeiyu';
  const finalAcc = isBigFish ? 'none' : accessoryId;
  const finalNeck = isBigFish ? 'none' : neckwearId;
  const finalProp = isBigFish ? 'none' : propId;

  const outfitLabels = [catSkin.name || '小黑猫'];
  if (!isBigFish) {
    const accName = findShopItemMeta(finalAcc)?.name;
    const neckName = findShopItemMeta(finalNeck)?.name;
    const propName = findShopItemMeta(finalProp)?.name;
    if (accName) outfitLabels.push(accName);
    if (neckName) outfitLabels.push(neckName);
    if (propName) outfitLabels.push(propName);
  }

  const wallet: WalletSnapshot = {
    coins,
    lifetimeKeys,
    lifetimeClicks,
    todayDate: dateDot ? dateDot.replace(/\./g, '-') : '2026-12-01',
    todayInputs,
    todayCoinsEarned,
    todayWorkCoins,
    dailyWorkCoinCap: 2_000,
    dailyCap: 30_000,
    dailyHalfThreshold: 30_000,
    nextCoinProgress: 0,
    inputsToNextCoin: todayWorkCoins >= 2_000 || todayInputs >= 30_000 ? 0 : 15,
    flowMultiplier: 1,
    flowMinutes: 0,
    petBonusClaimedToday: false,
    posterBonusClaimedToday: true,
    ownedItems: [],
    justEarned: 0,
    bonusReason: null,
    dailyCapJustReached: false,
    intimacyXp: 0,
    intimacyLevel: 1,
    intimacyTitle: '',
    intimacyFloorXp: 0,
    intimacyNextXp: null,
    justGainedXp: 0,
    levelUpTo: null,
  };

  return {
    theme,
    pose: isBigFish ? 'gift' : pose,
    stampId,
    actionPhaseSec,
    clockHm,
    catSkin,
    accessoryId: finalAcc,
    neckwearId: finalNeck,
    propId: finalProp,
    deskThemeId,
    keyboardOrientation,
    outfitLabels,
    wallet,
    dateDot,
    weekday,
  };
}
