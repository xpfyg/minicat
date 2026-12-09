import {
  KEYBOARD_KEYS_65,
  KEYBOARD_KEYS_108,
  getKeyboardLayout,
  type KeySpec,
  type KeyboardLayoutId,
  formatBubbleForVk,
  resolveKeyByVk,
} from './keyboardLayout';
import { catAudio } from './audio';
import { resolveCustomSkin, type CatSkinConfig, type ResolvedSkin } from './catSkins';
import { DaFeiYuRenderer, type DaFeiYuLayout } from './dafeiyuRenderer';
import { getDeskTheme, type DeskTheme } from './deskThemes';
import {
  CRITTER_FLAP_SPEED,
  CRITTER_KINDS,
  NATURAL_CRITTER_KINDS,
  drawCritter,
  type CritterKind,
} from './critters';

export const LOGICAL_W = 420;
export const LOGICAL_H = 440;
export type CatBreed = 'black' | 'ragdoll' | 'dafeiyu';
export type KeyboardOrientation = 'cat' | 'viewer';

interface Vec2 {
  x: number;
  y: number;
}

interface SmearFrame {
  sx: number;
  sy: number;
  px: number;
  py: number;
  alpha: number;
}

type PawMode = 'idle' | 'curled' | 'poke' | 'mouse' | 'swat' | 'hold';

interface PawState {
  side: 'left' | 'right';
  shoulderNormY: number; // vertical fraction along spine (0=ear tips, 1=base)
  shoulderHalfX: number;
  pos: Vec2;
  vel: Vec2;
  target: Vec2;
  mode: PawMode;
  idleWeight: number;
  curlWeight: number;
  pokeTime: number;
  impactSquash: number;
  lastActiveAt: number;
  smears: SmearFrame[];
}

interface KeyBubble {
  id: number;
  label: string;
  isSpace: boolean;
  x: number;
  targetX: number;
  y: number;
  targetY: number;
  rot: number;
  createdAt: number;
  lifetime: number;
}

interface KeyAnim {
  pressed: boolean;
  pressAmount: number;
  lastHitAt: number;
}

export type CatMood = 'neutral' | 'curious' | 'happy' | 'relaxed' | 'annoyed' | 'sleepy';

interface MusicNoteParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  rot: number;
  rotVel: number;
  size: number;
  glyph: string;
  color: string;
}

interface TypingSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
}

// Continuous-typing mood tuning: short thinking pauses keep the streak alive,
// but a real break resets it.
const WORK_ANNOY_SECONDS = 16;
const WORK_TYPING_GAP_MS = 1200;
const WORK_STREAK_BREAK_MS = 4200;

// Extra moods: a nearby cursor makes the cat curious, petting makes it happy,
// and a long stretch without any input makes it sleepy.
const MOOD_SLEEP_IDLE_MS = 45000;
const MOOD_CURIOUS_RADIUS = 120;
const MOOD_CURIOUS_HOLD_MS = 2600;
const MOOD_MIN_DWELL_MS = 350;
const MOOD_ENTER_THRESHOLD = 0.6;
const MOOD_EXIT_THRESHOLD = 0.35;

// Exact measured pixel silhouette half-width profile from original video 0.3s (compact chubby sitting cat!)
// t = 0.0 (ear tips) -> t = 1.0 (bottom base flush on keyboard)
const BODY_SLICES: Array<{ t: number; hw: number }> = [
  { t: 0.12, hw: 49 }, // forehead / ear base
  { t: 0.21, hw: 56 }, // eye line
  { t: 0.30, hw: 60 }, // chubby cheeks widest
  { t: 0.38, hw: 52 }, // gentle neck indent
  { t: 0.47, hw: 54 }, // upper chest
  { t: 0.57, hw: 62 }, // mid chest
  { t: 0.68, hw: 70 }, // plump belly
  { t: 0.79, hw: 73 }, // widest soft thighs!
  { t: 0.90, hw: 69 }, // lower thigh curve
  { t: 0.97, hw: 58 }, // tapers softly inward at base!
  { t: 1.00, hw: 46 }, // cozy bottom rest
];

export class MiniCatEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;

  public showKeyBubbles = true;
  public privacyMode = false;
  public onAfterRender: (() => void) | null = null;
  public catBreed: CatBreed = 'black';
  public customSkin: ResolvedSkin | null = null;
  public keyboardLayout: KeyboardLayoutId = '65';
  public keyboardOrientation: KeyboardOrientation = 'cat';
  private renderScale = 1.0;
  private embedded = false;
  private dafeiyu = new DaFeiYuRenderer();
  private privacyClose = 0;
  private privacyTypingAt = -10000;
  private lastMouseNX = 0.5;
  private lastDt = 1 / 60;
  private lastDtForFx = 1 / 60;

  // Mood system: music relaxes the cat, endless typing makes it grumpy, petting makes it
  // happy, a nearby cursor sparks curiosity, and a long idle stretch makes it sleepy.
  public mood: CatMood = 'neutral';
  private musicPlaying = false;
  private workTypingSec = 0;
  private relaxAmount = 0;
  private annoyAmount = 0;
  private headphoneAmount = 0;
  private tailWagPhase = 0;
  // Idle tail swish (a decaying traveling wave every few seconds)
  private tailFlick = 0;
  private tailFlickSign = 1;
  private nextTailFlickAt = 2.5;

  // Keyboard + mouse look
  private deskTheme: DeskTheme = getDeskTheme('classic');

  // Flying critter cursor toy: near the cat the cursor turns into a little flier the cat hunts
  public flyingToysEnabled = true;
  private cursorPresent = true;
  private critterActive = false;
  private critterAmount = 0;
  private critterHunt = 0;
  private critterKind: CritterKind = 'butterfly';
  private critterKindIdx = Math.floor(Math.random() * CRITTER_KINDS.length);
  private critterX = 0;
  private critterY = 0;
  private critterVX = 0;
  private critterVY = 0;
  private critterFacing = 1;
  private critterFlap = 0;
  private critterDodgeX = 0;
  private critterDodgeY = 0;
  private critterLastMoveAt = -10000;
  private lastCursorLX = -9999;
  private lastCursorLY = -9999;
  private nextSwatAt = 0;
  private critterFx: Array<{ x: number; y: number; vx: number; vy: number; age: number; life: number; color: string }> = [];

  // Trash can helper: appears while files are dragged; drop to send them to the recycle bin
  private trashWanted = false;
  private trashSide: 1 | -1 = -1;
  private trashCount = 1;
  private trashAmount = 0;
  private trashReach = 0;
  private trashAimY = 0;
  private trashScale = 1;
  private trashLid = 0;
  private trashHover = false;
  private trashGulpT = -1;
  private trashGulpCount = 0;
  private trashWobble = 0;
  private trashHoldUntil = 0;
  private trashPapers: Array<{ x: number; y: number; vx: number; vy: number; rot: number; age: number }> = [];
  private trashFx: Array<{ x: number; y: number; age: number; text: string }> = [];
  private phoneDropEligible = false;
  private trashDragAllowed = true;
  private catDropHover = false;
  private transferFx: Array<{ x: number; y: number; age: number; text: string; color: string }> = [];
  private remoteTypingBubbleAt = -10000;
  public onMoodChange: ((mood: CatMood) => void) | null = null;
  private lastEmittedMood: CatMood = 'neutral';
  private happyAmount = 0;
  private curiousAmount = 0;
  private sleepyAmount = 0;
  private moodPreview: CatMood | null = null;
  private moodChangedAt = -10000;
  private breathPhase = 0;
  private musicNotes: MusicNoteParticle[] = [];
  private moodGlyphs: MusicNoteParticle[] = [];
  private typingSparks: TypingSpark[] = [];
  private nextMusicNoteAt = 0;
  private nextMoodGlyphAt = 0;

  // Shop cosmetics & floating reward popups
  private equippedAccessory = 'none';
  private equippedNeckwear = 'none';
  private critterSkin = 'random';
  private forcedCritterPreview = false;
  private typingSound = 'none';
  private intimacyLevel = 1;
  private coinPops: Array<{
    x: number;
    y: number;
    vy: number;
    age: number;
    life: number;
    text: string;
    sub?: string;
  }> = [];
  private meritPops: Array<{
    x: number;
    y: number;
    vy: number;
    age: number;
    life: number;
    text: string;
  }> = [];
  private kbPlateRipples: Array<{
    x: number;
    y: number;
    age: number;
    life: number;
    keyId: string;
  }> = [];

  // Implicit intimacy-unlocked cat-only behaviors (Lv.2..Lv.6)
  private winkTimer = 0;
  private nextWinkAt = 16;
  private stretchTimer = 0;
  private groomTimer = 0;
  private groomSide: -1 | 1 = -1;
  private groomEarFold = 0;
  private bobaTimer = 0;
  private boxTimer = 0;
  private boxHideAmount = 0;
  private juggleTimer = 0;
  private grooveTimer = 0;
  private giftTimer = 0;
  private deliveryTimer = 0;
  private readonly deliveryDuration = 5.2;
  private deliveryFileName = '';
  private incomingTransferTimer = 0;
  private incomingTransferProgress = 0;
  private incomingTransferName = '';
  private giftDuck = 0;
  private nextIdleActAt = 28;

  public setEquippedAccessory(id: string): void {
    this.equippedAccessory = id || 'none';
  }

  public setEquippedNeckwear(id: string): void {
    this.equippedNeckwear = id || 'none';
  }

  private equippedDeskProp = 'none';
  private todayCoinsEarned = 0;
  private tickerFlash = 0;
  private onStrike = false;
  private strikePreviewTimer = 0;
  private posterStrikeOverride: 0 | 1 | 2 | null = null;

  public setEquippedDeskProp(id: string): void {
    this.equippedDeskProp = id || 'none';
  }

  public setTodayCoinsEarned(amount: number): void {
    const next = Math.max(0, Math.floor(amount || 0));
    if (next > this.todayCoinsEarned) {
      this.tickerFlash = 1;
    }
    this.todayCoinsEarned = next;
  }

  public setStrikeMode(active: boolean): void {
    if (this.onStrike === active) return;
    this.onStrike = active;
    if (active && this.catBreed !== 'dafeiyu') {
      this.bubbles.length = 0;
      this.mouseBadges.length = 0;
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      this.mouseMiddleDown = false;
      this.mouseTargetOffsetX = 0;
      this.mouseTargetOffsetY = 0;
      this.leftPaw.mode = 'idle';
      this.rightPaw.mode = 'idle';
      for (const anim of this.keyAnims.values()) {
        anim.pressed = false;
        anim.pressAmount = 0;
      }
    }
  }

  private isStriking(): boolean {
    return !this.privacyMode && this.catBreed !== 'dafeiyu' && (this.onStrike || this.strikePreviewTimer > 0);
  }

  private currentStrikeVariant(): 0 | 1 | 2 {
    if (this.posterStrikeOverride !== null) return this.posterStrikeOverride;
    if (this.strikePreviewTimer > 0) {
      return (Math.floor(Math.max(0, 7.5 - this.strikePreviewTimer) / 2.5) % 3) as 0 | 1 | 2;
    }
    return (Math.floor(this.elapsed / 8.5) % 3) as 0 | 1 | 2;
  }

  public setCritterSkin(skin: string): void {
    const next = skin || 'random';
    if (this.critterSkin !== next) {
      this.critterSkin = next;
      if (next !== 'random' && (CRITTER_KINDS as string[]).includes(next)) {
        this.critterKind = next as CritterKind;
      }
    }
  }

  public setForcedCritterPreview(active: boolean): void {
    this.forcedCritterPreview = active;
    if (!active && !this.flyingToysEnabled) {
      this.critterActive = false;
    }
  }

  public setIntimacyLevel(level: number): void {
    this.intimacyLevel = Math.max(1, Math.min(7, Math.floor(level || 1)));
  }

  public setTypingSound(id: string): void {
    this.typingSound = id || 'none';
  }

  public getPetEnergy(): number {
    return this.petEnergy;
  }

  public spawnCoinPop(amount: number, subText?: string): void {
    if (this.privacyMode || amount <= 0) return;
    const head = this.spinePoint(0.08, 0);
    if (this.coinPops.length >= 4) this.coinPops.shift();
    this.coinPops.push({
      x: head.x + (Math.random() - 0.5) * 32,
      y: head.y - 26,
      vy: -26,
      age: 0,
      life: 1.75,
      text: `+${amount}`,
      sub: subText,
    });
  }

  private spawnMeritPop(x: number, y: number): void {
    if (this.privacyMode) return;
    if (this.meritPops.length >= 6) this.meritPops.shift();
    this.meritPops.push({
      x: x + (Math.random() - 0.5) * 26,
      y: y - 24,
      vy: -32,
      age: 0,
      life: 1.15,
      text: '功德 +1',
    });
  }

  public setMusicPlaying(active: boolean): void {
    if (active && !this.musicPlaying) {
      this.workTypingSec = 0;
    }
    this.musicPlaying = active;
  }

  public setMoodPreview(mood: CatMood | null): void {
    // The whale has its own expression tiers; keep the preview API inert for it.
    this.moodPreview = this.catBreed === 'dafeiyu' ? null : mood;
  }

  public previewAction(
    kind:
      | 'strike'
      | 'wink'
      | 'stretch'
      | 'boba'
      | 'groom'
      | 'box'
      | 'juggle'
      | 'groove'
      | 'gift'
      | 'delivery',
  ): void {
    if (this.catBreed === 'dafeiyu' || this.privacyMode) return;
    this.strikePreviewTimer = 0;
    this.winkTimer = 0;
    this.stretchTimer = 0;
    this.bobaTimer = 0;
    this.groomTimer = 0;
    this.boxTimer = 0;
    this.juggleTimer = 0;
    this.grooveTimer = 0;
    this.giftTimer = 0;
    this.deliveryTimer = 0;
    this.incomingTransferTimer = 0;
    this.deliveryTimer = 0;
    this.leftPaw.mode = 'idle';
    this.rightPaw.mode = 'idle';
    switch (kind) {
      case 'strike':
        this.strikePreviewTimer = 7.5;
        break;
      case 'wink':
        this.winkTimer = 1.6;
        this.earTwitchRight = 0.85;
        break;
      case 'stretch':
        this.stretchTimer = 2.3;
        break;
      case 'boba':
        this.bobaTimer = 3.8;
        break;
      case 'groom':
        this.groomSide = Math.random() < 0.5 ? -1 : 1;
        this.groomTimer = 3.2;
        break;
      case 'box':
        this.boxTimer = 6.4;
        break;
      case 'juggle':
        this.juggleTimer = 4.0;
        break;
      case 'groove':
        this.grooveTimer = 4.2;
        break;
      case 'gift':
        this.giftTimer = 4.2;
        break;
      case 'delivery':
        this.onFileReceivedFromPhone('喵星速递.zip');
        break;
    }
  }

  public setDeskTheme(id: string): void {
    this.deskTheme = getDeskTheme(id);
  }

  public getDeskThemeId(): string {
    return this.deskTheme.id;
  }

  /** Hosts can report that the pointer left the stage entirely (web playground). */
  public setCursorPresent(present: boolean): void {
    this.cursorPresent = present;
    if (!present) this.critterActive = false;
  }

  public setFlyingToysEnabled(enabled: boolean): void {
    this.flyingToysEnabled = enabled;
    if (!enabled) this.critterActive = false;
  }

  /** True while the cursor is showing as a flying critter (lets hosts hide the real pointer). */
  public isCritterActive(): boolean {
    return this.critterActive && this.critterAmount > 0.3;
  }

  /**
   * Files are being dragged somewhere on screen: pull the trash can out from behind the cat.
   * `side` = which way to hand it ('right' when the cat sits on the left half of the screen).
   */
  public setFileDrag(
    active: boolean,
    count = 0,
    side?: 'left' | 'right',
    opts?: { showTrash?: boolean; allowPhoneDrop?: boolean },
  ): void {
    this.trashDragAllowed = opts?.showTrash ?? true;
    if (opts?.allowPhoneDrop !== undefined) {
      this.phoneDropEligible = opts.allowPhoneDrop;
    }
    if (active) {
      // Hand-off side follows the cursor (left / right of the cat) — see updateTrash().
      void side;
      if (this.trashDragAllowed) {
        this.trashWanted = true;
      }
      if (count > 0) this.trashCount = count;
    } else {
      if (this.trashWanted) {
        this.trashWanted = false;
        // Short grace period so a drop event arriving right after mouse-up still lands in the can
        this.trashHoldUntil = Math.max(this.trashHoldUntil, performance.now() + 450);
      }
      this.catDropHover = false;
    }
  }

  public setPhoneDropEligible(eligible: boolean): void {
    this.phoneDropEligible = eligible;
    if (!eligible) this.catDropHover = false;
  }

  public isPointOverCat(lx: number, ly: number): boolean {
    if (this.catBreed === 'dafeiyu') {
      const cx = this.keyboardLayout === '108' ? 268 : 192;
      const cy = 200;
      const rx = 95;
      const ry = 115;
      if (ly > this.kbCenterY - this.kbHeight * 0.34) return false;
      return ((lx - cx) / rx) ** 2 + ((ly - cy) / ry) ** 2 <= 1;
    }
    const mid = this.spinePoint(0.55, 0);
    const rx = 82;
    const ry = 118;
    return ((lx - mid.x) / rx) ** 2 + ((ly - mid.y) / ry) ** 2 <= 1;
  }

  public updateDragHover(lx: number, ly: number): void {
    this.cursorRelX = Math.max(0, Math.min(1, lx / Math.max(1, this.logicalW)));
    this.cursorRelY = Math.max(0, Math.min(1, ly / Math.max(1, this.logicalH)));
    this.trashHover = this.trashDragAllowed && this.isPointOverTrash(lx, ly);
    this.catDropHover =
      this.phoneDropEligible && !this.trashHover && this.isPointOverCat(lx, ly);
  }

  public isCatDropHovered(): boolean {
    return this.catDropHover;
  }

  public onFilesSentToPhone(count: number): void {
    const head = this.spinePoint(0.08, 0);
    this.transferFx.push({
      x: head.x,
      y: head.y - 26,
      age: 0,
      text: `📱 已发送 ${count} 个文件`,
      color: '#38bdf8',
    });
    this.earTwitchLeft = 0.9;
    this.earTwitchRight = 0.9;
    this.spawnMoodGlyph('happy');
  }

  public onFileIncomingProgress(fileName: string, progress: number): void {
    this.incomingTransferTimer = 2.0;
    this.incomingTransferProgress = Math.max(0, Math.min(1, progress));
    this.incomingTransferName = fileName || '文件';
    this.earTwitchLeft = Math.max(this.earTwitchLeft, 0.35);
    this.earTwitchRight = Math.max(this.earTwitchRight, 0.35);
  }

  public onFileReceivedFromPhone(fileName: string): void {
    this.incomingTransferTimer = 0;
    this.deliveryFileName = fileName || '新文件';
    this.deliveryTimer = this.deliveryDuration;
    this.isBlinking = false;
    this.blinkProgress = 0;
    this.sleepyAmount = 0;
    this.annoyAmount = 0;
    this.earTwitchLeft = 1.0;
    this.earTwitchRight = 1.0;
    this.spawnMoodGlyph('happy');
    this.spawnMoodGlyph('happy');
  }

  public getHeadAnchorCss(): { x: number; y: number } {
    const vt = this.getViewTransform();
    const cssW = Math.max(1, window.innerWidth);
    const dpr = Math.max(1, this.canvas.width / cssW);
    const head =
      this.catBreed === 'dafeiyu'
        ? { x: this.keyboardLayout === '108' ? 268 : 192, y: 112 }
        : this.spinePoint(0.06, 0);
    return {
      x: (vt.ox + head.x * vt.s) / dpr,
      y: (vt.oy + (head.y - 40) * vt.s) / dpr,
    };
  }

  public onClipboardSynced(): void {
    const head = this.spinePoint(0.08, 0);
    this.transferFx.push({
      x: head.x,
      y: head.y - 24,
      age: 0,
      text: '📋 剪贴板已同步',
      color: '#38bdf8',
    });
    this.earTwitchRight = 0.7;
  }

  public onRemoteTyping(action: 'commit' | 'backspace' | 'enter'): void {
    if (this.isStriking()) return;
    const now = performance.now();
    this.bodyBob = Math.min(0.85, this.bodyBob + (action === 'enter' ? 0.55 : 0.35));
    this.earTwitchRight = 0.65;
    this.lastAnyKeyAt = now;
    if (!this.privacyMode && now - this.remoteTypingBubbleAt >= 800) {
      this.remoteTypingBubbleAt = now;
      const head = this.spinePoint(0.12, 0);
      this.transferFx.push({
        x: head.x + 28,
        y: head.y - 18,
        age: 0,
        text: '📱',
        color: '#c8f538',
      });
    }
  }

  public setFileDragCount(count: number): void {
    if (count > 0) this.trashCount = count;
  }

  public isTrashOut(): boolean {
    return this.trashAmount > 0.55;
  }

  public isPointOverTrash(lx: number, ly: number): boolean {
    if (this.trashAmount < 0.55) return false;
    const g = this.getTrashGeom();
    if (g.behind) return false;
    const halfW = g.w * 0.5 + 18;
    const top = g.y - g.h * 0.5 - 30 * g.s;
    const bottom = g.y + g.h * 0.5 + 16;
    return Math.abs(lx - g.x) <= halfW && ly >= top && ly <= bottom;
  }

  /** Whether the live cursor currently hovers the trash can opening. */
  public isCursorOverTrash(): boolean {
    return this.trashHover;
  }

  /** Files were moved to the recycle bin: gulp animation + little "recycled" badge. */
  public onTrashSwallowed(count: number): void {
    const g = this.getTrashGeom();
    this.trashGulpT = 0;
    this.trashGulpCount = count;
    this.trashWobble = 1;
    this.trashHoldUntil = performance.now() + 1250;
    const n = Math.max(1, Math.min(5, count));
    for (let i = 0; i < n; i++) {
      this.trashPapers.push({
        x: g.x + (Math.random() - 0.5) * g.w * 0.6,
        y: g.y - g.h * 0.5 - 34 - i * 12,
        vx: (Math.random() - 0.5) * 30,
        vy: -40 - Math.random() * 40,
        rot: (Math.random() - 0.5) * 1.2,
        age: 0,
      });
    }
    this.trashFx.push({ x: g.x, y: g.y - g.h * 0.5 - 18, age: 0, text: `♻ +${count}` });
    this.earTwitchLeft = 1;
    this.earTwitchRight = 0.8;
    this.spawnMoodGlyph('happy');
  }

  /** Maps CSS pixel coordinates (relative to the canvas) to the engine's logical space. */
  public clientToLogical(cssX: number, cssY: number): { x: number; y: number } {
    const cssW = Math.max(1, this.embedded ? this.canvas.clientWidth || 420 : window.innerWidth);
    const dpr = this.canvas.width / cssW;
    const vt = this.getViewTransform();
    return {
      x: (cssX * dpr - vt.ox) / vt.s,
      y: (cssY * dpr - vt.oy) / vt.s,
    };
  }

  private getViewTransform(): { ox: number; oy: number; s: number } {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (this.embedded) {
      const baseFit = Math.min((cw * 0.86) / this.logicalW, (ch * 0.86) / this.logicalH);
      const effectiveMul = this.renderScale <= 1.0 ? this.renderScale : 1.0 + (this.renderScale - 1.0) * 0.30;
      const s = baseFit * effectiveMul;
      return { ox: (cw - this.logicalW * s) * 0.5, oy: (ch - this.logicalH * s) * 0.52, s };
    }
    const cssW = Math.max(1, window.innerWidth);
    const dpr = cw / cssW;
    const fitScale = Math.min(cw / this.logicalW, ch / this.logicalH);
    const s = Math.min(fitScale, this.renderScale * dpr);
    return { ox: cw - this.logicalW * s, oy: ch - this.logicalH * s, s };
  }

  public setPrivacyMode(active: boolean): void {
    this.privacyMode = active;
    this.dafeiyu.onPrivacyModeChanged(active);
    if (active) {
      this.bubbles.length = 0;
      this.moodGlyphs.length = 0;
      for (const anim of this.keyAnims.values()) {
        anim.pressed = false;
        anim.pressAmount = 0;
      }
    }
  }

  public onPrivacyTyping(): void {
    this.privacyTypingAt = performance.now();
    if (this.catBreed === 'dafeiyu') {
      this.dafeiyu.onPrivacyTyping();
    }
  }

  public setRenderScale(scale: number): void {
    this.renderScale = Math.max(0.2, Math.min(1.5, scale));
  }

  public getLogicalSize(): { w: number; h: number } {
    return { w: this.logicalW, h: this.logicalH };
  }

  private syncLayoutPositions(): void {
    const isBigFish = this.catBreed === 'dafeiyu';
    if (this.keyboardLayout === '108') {
      this.logicalW = 540;
      this.logicalH = 456;
      this.catCenterX = 278;
      this.catTopY = 66;
      this.catBaseY = 292;
      this.kbCenterX = 290;
      this.kbCenterY = 356;
      this.kbWidth = 398;
      this.kbHeight = 96;
      this.kbTiltRad = (2.4 * Math.PI) / 180;
      this.mouseBaseX = isBigFish ? 54 : 46;
      this.mouseBaseY = isBigFish ? 332 : 342;
    } else {
      this.logicalW = 420;
      this.logicalH = 440;
      this.catCenterX = 196;
      this.catTopY = 82;
      this.catBaseY = 308;
      this.kbCenterX = isBigFish ? 234 : 214;
      this.kbCenterY = 353;
      this.kbWidth = 266;
      this.kbHeight = 74;
      this.kbTiltRad = (3.4 * Math.PI) / 180;
      this.mouseBaseX = isBigFish ? 72 : 46;
      this.mouseBaseY = isBigFish ? 322 : 338;
    }
  }

  public setCatAppearance(breedId: string, skin?: CatSkinConfig | null): void {
    if (breedId === 'dafeiyu') {
      this.catBreed = 'dafeiyu';
      this.customSkin = null;
    } else if ((breedId === 'black' || breedId === 'ragdoll') && (!skin || skin.builtin)) {
      this.catBreed = breedId;
      this.customSkin = null;
    } else if (skin) {
      this.catBreed = 'black';
      this.customSkin = resolveCustomSkin(skin);
    } else {
      this.catBreed = 'black';
      this.customSkin = null;
    }
    this.syncLayoutPositions();
  }

  public setKeyboardConfig(layout: KeyboardLayoutId, orientation: KeyboardOrientation): void {
    const nextLayout: KeyboardLayoutId = layout === '108' ? '108' : '65';
    const nextOrientation: KeyboardOrientation = orientation === 'viewer' ? 'viewer' : 'cat';
    const layoutChanged = this.keyboardLayout !== nextLayout;
    this.keyboardLayout = nextLayout;
    this.keyboardOrientation = nextOrientation;

    this.syncLayoutPositions();

    if (layoutChanged) {
      this.leftPaw.pos = { x: this.catCenterX - 18, y: this.catBaseY };
      this.leftPaw.target = { x: this.catCenterX - 18, y: this.catBaseY };
      this.rightPaw.pos = { x: this.catCenterX + 18, y: this.catBaseY };
      this.rightPaw.target = { x: this.catCenterX + 18, y: this.catBaseY };
    }
  }

  private buildDaFeiYuLayout(): DaFeiYuLayout {
    const mx = this.mouseBaseX + this.mouseOffsetX;
    const my = this.mouseBaseY + this.mouseOffsetY;
    const isCatFacing = this.keyboardOrientation === 'cat';
    const localBtnX = this.mouseLeftDown ? -6.5 : this.mouseRightDown ? 6.5 : 0;
    const localBtnY = -10.5;
    const ang = this.kbTiltRad + (isCatFacing ? Math.PI : 0);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    return {
      logicalW: this.logicalW,
      kbCenterX: this.kbCenterX,
      kbCenterY: this.kbCenterY,
      kbWidth: this.kbWidth,
      kbHeight: this.kbHeight,
      kbTiltRad: this.kbTiltRad,
      mouseBtnX: mx + localBtnX * c - localBtnY * s,
      mouseBtnY: my + localBtnX * s + localBtnY * c,
      mouseNX: this.lastMouseNX,
      mouseLeft: this.mouseLeftDown,
      mouseRight: this.mouseRightDown,
      mouseActiveAt: this.lastMouseMoveAt,
      petEnergy: this.petEnergy,
      privacyMode: this.privacyMode,
      privacyTypingAt: this.privacyTypingAt,
      is108: this.keyboardLayout === '108',
    };
  }

  // Dynamic logical proportions (65% compact = 420x440; 108-key full-size = 540x456)
  private logicalW = 420;
  private logicalH = 440;
  private catCenterX = 196;
  private catTopY = 82;
  private catBaseY = 308;
  private readonly catHeight = 226;

  // Mechanical keyboard deck below the sitting cat
  private kbCenterX = 214;
  private kbCenterY = 353;
  private kbWidth = 266;
  private kbHeight = 74;
  private kbTiltRad = (3.4 * Math.PI) / 180;

  // True-scale white oval mouse to the left of keyboard
  private mouseBaseX = 46;
  private mouseBaseY = 338;
  private mouseOffsetX = 0;
  private mouseOffsetY = 0;
  private mouseTargetOffsetX = 0;
  private mouseTargetOffsetY = 0;
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private mouseMiddleDown = false;
  private mouseLeftPress = 0;
  private mouseRightPress = 0;
  private mouseMiddlePress = 0;
  private mouseScrollFlash = 0;
  private lastMouseMoveAt = -10000;
  private mouseBadges: Array<{
    id: number;
    label: string;
    color: string;
    x: number;
    y: number;
    createdAt: number;
    lifetime: number;
  }> = [];

  // Cursor & 100% live eye tracking + 2.5D head turn
  private cursorRelX = 0.5;
  private cursorRelY = 0.5;
  private cursorOverCat = false;
  private eyeLookX = 0;
  private eyeLookY = 0;
  private faceTurnX = 0;

  // Spine-shear deformation state (exact measured flexible cat spine + playful typing body/head sway!)
  private spineLean = 0;    // -1 (mouse lean: head shifts -46px left while hips stay anchored!) .. +1
  private headTilt = 0;
  private typingHunch = 0;  // 0..1 lowers head & rounds posture slightly when typing
  private typingSway = 0;   // -1..+1 lively left-right torso & head sway while typing!
  private typingSwayVel = 0;
  private typingGroovePhase = 0;
  private lastKeyBias = 0;
  private strikeRock = 0;
  private strikeRockVel = 0;
  private bodyBob = 0;
  private kbBounce = 0;

  // Blinking, petting, ear micro-twitch, typing rhythm
  private nextBlinkAt = 2.8;
  private blinkProgress = 0;
  private isBlinking = false;

  private lastPetCursorX: number | null = null;
  private lastPetCursorY: number | null = null;
  private petEnergy = 0;
  private squintAmount = 0;
  private earTwitchLeft = 0;
  private earTwitchRight = 0;
  private nextEarFlickAt = 1.8;
  private recentKeyTimes: number[] = [];
  private typingEnergy = 0;
  private lastAnyKeyAt = -10000;

  // Paws
  private leftPaw: PawState;
  private rightPaw: PawState;
  private lastSpacePaw: 'left' | 'right' = 'left';

  // Keys & bubbles
  private keyAnims = new Map<string, KeyAnim>();
  private bubbles: KeyBubble[] = [];
  private nextBubbleId = 1;
  private kbCacheCanvas: HTMLCanvasElement | null = null;
  private kbCacheKey = '';
  private kbCacheLogW = 0;
  private kbCacheLogH = 0;

  constructor(canvas: HTMLCanvasElement, options?: { embedded?: boolean }) {
    this.canvas = canvas;
    this.embedded = Boolean(options?.embedded);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;

    for (const k of KEYBOARD_KEYS_65) {
      this.keyAnims.set(k.id, { pressed: false, pressAmount: 0, lastHitAt: -10000 });
    }
    for (const k of KEYBOARD_KEYS_108) {
      if (!this.keyAnims.has(k.id)) {
        this.keyAnims.set(k.id, { pressed: false, pressAmount: 0, lastHitAt: -10000 });
      }
    }

    this.leftPaw = {
      side: 'left',
      shoulderNormY: 0.50,
      shoulderHalfX: -32,
      pos: { x: this.catCenterX - 18, y: this.catBaseY },
      vel: { x: 0, y: 0 },
      target: { x: this.catCenterX - 18, y: this.catBaseY },
      mode: 'idle',
      idleWeight: 1,
      curlWeight: 0,
      pokeTime: 1,
      impactSquash: 0,
      lastActiveAt: -10000,
      smears: [],
    };

    this.rightPaw = {
      side: 'right',
      shoulderNormY: 0.50,
      shoulderHalfX: 32,
      pos: { x: this.catCenterX + 18, y: this.catBaseY },
      vel: { x: 0, y: 0 },
      target: { x: this.catCenterX + 18, y: this.catBaseY },
      mode: 'idle',
      idleWeight: 1,
      curlWeight: 0,
      pokeTime: 1,
      impactSquash: 0,
      lastActiveAt: -10000,
      smears: [],
    };

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  public resize(): void {
    const dpr = Math.max(window.devicePixelRatio || 1, 1);
    const cssW = Math.max(1, this.embedded ? (this.canvas.clientWidth || 420) : window.innerWidth);
    const cssH = Math.max(1, this.embedded ? (this.canvas.clientHeight || 440) : window.innerHeight);
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
  }

  private isRenderActive(now: number): boolean {
    return (
      now - this.lastAnyKeyAt < 1800 ||
      now - this.lastMouseMoveAt < 1200 ||
      now - this.privacyTypingAt < 1500 ||
      this.cursorOverCat ||
      this.isBlinking ||
      this.bubbles.length > 0 ||
      this.mouseBadges.length > 0 ||
      this.typingSparks.length > 0 ||
      this.typingEnergy > 0.04 ||
      this.petEnergy > 0.04 ||
      this.annoyAmount > 0.04 ||
      this.relaxAmount > 0.04 ||
      this.earTwitchLeft > 0.01 ||
      this.earTwitchRight > 0.01 ||
      (this.headphoneAmount > 0.01 && this.headphoneAmount < 0.99) ||
      this.musicNotes.length > 0 ||
      this.tailFlick > 0.01 ||
      this.happyAmount > 0.04 ||
      this.curiousAmount > 0.04 ||
      this.critterAmount > 0.01 ||
      this.critterFx.length > 0 ||
      this.trashWanted ||
      this.trashAmount > 0.001 ||
      this.trashPapers.length > 0 ||
      this.trashFx.length > 0 ||
      this.transferFx.length > 0 ||
      this.catDropHover ||
      this.coinPops.length > 0 ||
      this.meritPops.length > 0 ||
      this.forcedCritterPreview ||
      this.isStriking() ||
      this.winkTimer > 0 ||
      this.stretchTimer > 0 ||
      this.bobaTimer > 0 ||
      this.groomTimer > 0 ||
      this.boxTimer > 0 ||
      this.boxHideAmount > 0.01 ||
      this.juggleTimer > 0 ||
      this.grooveTimer > 0 ||
      this.giftTimer > 0 ||
      this.deliveryTimer > 0 ||
      this.incomingTransferTimer > 0 ||
      this.leftPaw.mode !== 'idle' ||
      this.rightPaw.mode !== 'idle' ||
      this.leftPaw.smears.length > 0 ||
      this.rightPaw.smears.length > 0
    );
  }

  private hasAmbientVfxEquipped(): boolean {
    const acc = this.equippedAccessory;
    const neck = this.equippedNeckwear;
    const prop = this.equippedDeskProp;
    const desk = this.deskTheme.id;
    return (
      acc === 'acc-halo' ||
      acc === 'acc-witch' ||
      acc === 'acc-crown' ||
      acc === 'acc-pilot' ||
      acc === 'acc-aviator' ||
      acc === 'acc-loading' ||
      acc === 'acc-battery-low' ||
      neck === 'neck-pearl' ||
      neck === 'neck-badge-legend' ||
      neck === 'neck-badge-wechat' ||
      neck === 'neck-flower' ||
      neck === 'neck-scarf' ||
      neck === 'neck-pilot-scarf' ||
      neck === 'neck-camera' ||
      prop === 'prop-vinyl' ||
      prop === 'prop-trophy' ||
      prop === 'prop-hourglass' ||
      prop === 'prop-monitor' ||
      prop === 'prop-lamp' ||
      desk === 'desk-lava' ||
      desk === 'desk-aurora' ||
      desk === 'desk-emerald' ||
      desk === 'desk-citrus' ||
      desk === 'desk-lavender'
    );
  }

  public start(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      if (document.hidden) {
        this.lastTime = now;
        return;
      }
      // Adaptive FPS cap: ~60fps when actively typing/moving/animating (prevents 120/144/240Hz
      // oversampling CPU/GPU burn), ~36fps when ambient Epic/Legendary VFX are equipped, ~20fps calm idle.
      const minFrameMs = this.isRenderActive(now) ? 15.5 : this.hasAmbientVfxEquipped() ? 27 : 48;
      const elapsedMs = now - this.lastTime;
      if (elapsedMs < minFrameMs) {
        return;
      }
      const dt = Math.min(0.08, Math.max(0.001, elapsedMs / 1000));
      this.lastTime = now;
      this.update(dt, now);
      this.render();
      if (this.onAfterRender) {
        this.onAfterRender();
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    cancelAnimationFrame(this.rafId);
  }

  // ---- Flexible spine coordinate system (exact match to measured 0.3s -> 2.2s shear!) ----

  private getBoxAnimState(): {
    eg: number;
    wholeY: number;
    crouchY: number;
    shiftX: number;
    clipBottomY: number | null;
  } | null {
    if (this.boxTimer <= 0 || this.privacyMode || this.catBreed === 'dafeiyu') return null;
    const eg = 6.4 - this.boxTimer;
    const boxBottomY = this.catTopY + this.catHeight + 10;
    let wholeY = 0;
    let crouchY = 0;
    let shiftX = 0;
    let clipBottomY: number | null = null;

    if (eg < 0.52) {
      // Stage 1a: Box lands onto desk, cat sits watching it alertly
      wholeY = 0;
    } else if (eg < 0.90) {
      // Stage 1b: Pre-jump anticipation crouch & butt-wiggle!
      const p = (eg - 0.52) / 0.38;
      crouchY = Math.sin(p * Math.PI * 0.5) * 12;
      shiftX = Math.sin(eg * 42) * 2.2 * p;
    } else if (eg < 1.62) {
      // Stage 2: High parabolic leap (-58px) & head-in plunge (+158px) completely inside the box!
      const u = (eg - 0.90) / 0.72;
      if (u < 0.34) {
        const upP = u / 0.34;
        const easeOut = 1 - (1 - upP) * (1 - upP);
        crouchY = (1 - upP) * 12;
        wholeY = -58 * easeOut;
      } else {
        const downP = (u - 0.34) / 0.66;
        const easeIn = downP * downP;
        wholeY = -58 + (158 - -58) * easeIn;
      }
      if (eg >= 1.18) clipBottomY = boxBottomY - 3;
    } else if (eg < 2.65) {
      // Stage 3: 100% hidden deep inside the box (rustling!)
      wholeY = 158;
      clipBottomY = boxBottomY - 3;
    } else if (eg < 3.25) {
      // Stage 4a: Ear tips & big glowing eyes slowly peek up over the box rim (+158 -> +76)
      const p = (eg - 2.65) / 0.60;
      const ease = 1 - Math.pow(1 - p, 3);
      wholeY = 158 + (76 - 158) * ease;
      clipBottomY = boxBottomY - 3;
    } else if (eg < 4.78) {
      // Stage 4b: Looking around left & right ("东张西望")!
      wholeY = 76 + Math.sin((eg - 3.25) * 3.5) * 1.6;
      if (eg < 3.85) {
        const lp = Math.sin(((eg - 3.25) / 0.60) * Math.PI);
        shiftX = -9.5 * lp;
      } else if (eg < 4.45) {
        const rp = Math.sin(((eg - 3.85) / 0.60) * Math.PI);
        shiftX = 9.5 * rp;
      }
      clipBottomY = boxBottomY - 3;
    } else if (eg < 5.05) {
      // Stage 4c: Pre-launch dip & rapid wiggle inside box
      const p = (eg - 4.78) / 0.27;
      wholeY = 76 + Math.sin(p * Math.PI * 0.5) * 14;
      shiftX = Math.sin(eg * 48) * 2.4;
      clipBottomY = boxBottomY - 3;
    } else if (eg < 5.75) {
      // Stage 5a: Big celebratory leap out of the box (-48px peak -> 0px desk landing)!
      const u = (eg - 5.05) / 0.70;
      if (u < 0.44) {
        const upP = u / 0.44;
        const easeOut = 1 - (1 - upP) * (1 - upP);
        wholeY = 90 + (-48 - 90) * easeOut;
      } else {
        const landP = (u - 0.44) / 0.56;
        wholeY = -48 * (1 - landP * landP);
      }
      if (eg < 5.26) clipBottomY = boxBottomY - 3;
    } else {
      // Stage 5b: Cushioned landing bounce back at seat
      const p = Math.min(1, (eg - 5.75) / 0.45);
      crouchY = Math.sin(p * Math.PI) * 5.5 * (1 - p);
    }

    return { eg, wholeY, crouchY, shiftX, clipBottomY };
  }

  private spinePoint(t: number, breath: number): Vec2 {
    // t in [0..1]: 0 = ear tips, 1 = seated base on desk
    const u = Math.max(0, Math.min(1, 1 - t)); // 0 at hips, 1 at head
    const shearCurve = u * u * (3 - 2 * u); // smoothstep from hips up to head!
    // Measured mouse-lean shift (-46px at head) + lively typing left-right body/head sway (+-25px)!
    const leanAmp = this.keyboardLayout === '108' ? 76 : 46;
    const grooveBeat = (4.2 - this.grooveTimer) * Math.PI * 4.5;
    const grooveSwayX = this.grooveTimer > 0 ? Math.sin(grooveBeat) * 14 : 0;
    const jugglePhase = ((4.0 - this.juggleTimer - 0.2) / 0.7);
    const juggleSwayX =
      this.juggleTimer > 0 && 4.0 - this.juggleTimer >= 0.2 && 4.0 - this.juggleTimer <= 3.7
        ? Math.sin(jugglePhase * Math.PI) * ((Math.floor(jugglePhase) % 2 === 0 ? 1 : -1) * 7)
        : 0;
    const boxState = this.getBoxAnimState();
    const boxShiftX = boxState ? boxState.shiftX * shearCurve : 0;
    const deliveryEg = this.deliveryDuration - this.deliveryTimer;
    const deliverySwayX =
      this.deliveryTimer > 0 && deliveryEg >= 0.55 && deliveryEg < 4.65
        ? Math.sin((deliveryEg - 0.55) * 6.5) * 9.5
        : this.incomingTransferTimer > 0 && this.deliveryTimer <= 0
          ? Math.sin(this.elapsed * 5.5) * 3.5
          : 0;
    const leanX =
      (this.spineLean * leanAmp +
        this.typingSway * 25 +
        this.strikeRock * 10 +
        grooveSwayX +
        juggleSwayX +
        deliverySwayX) *
        shearCurve +
      boxShiftX;
    // Gentle music sway when relaxed, tiny frustrated tremble when typing too long.
    const moodSwayX =
      (this.relaxAmount * Math.sin(this.elapsed * 2.2) * 4.5 +
        this.annoyAmount * Math.sin(this.elapsed * 15) * 1.3) *
      shearCurve;
    const swayDipY = Math.abs(this.typingSway) * 4.0 * shearCurve;
    const hunchY = (this.typingHunch * 13 + this.bodyBob * 4.8 + breath) * shearCurve + swayDipY;
    const bobaHunchY = this.bobaTimer > 0 ? 5.5 * shearCurve : 0;
    const boxDropY = boxState ? boxState.wholeY + boxState.crouchY * shearCurve : 0;
    const grooveBobY =
      this.grooveTimer > 0 ? Math.abs(Math.cos(grooveBeat)) * 5.5 * shearCurve : 0;
    const stretchLiftY =
      this.stretchTimer > 0
        ? -Math.sin(Math.min(1, this.stretchTimer / 2.3) * Math.PI) * 11 * shearCurve
        : 0;
    const giftEg = 4.2 - this.giftTimer;
    const giftSpringY =
      this.giftTimer > 0 && giftEg >= 0.65 && giftEg < 1.15
        ? -Math.sin(((giftEg - 0.65) / 0.5) * Math.PI) * 8.5 * shearCurve
        : this.giftTimer > 0 && giftEg >= 2.05
          ? -Math.abs(Math.sin((giftEg - 2.05) * 5.2)) * 3.2 * shearCurve
          : 0;
    const giftDuckY = this.giftDuck * 24 * shearCurve + giftSpringY;
    const deliveryJumpY =
      this.deliveryTimer > 0
        ? deliveryEg < 0.55
          ? -Math.sin((deliveryEg / 0.55) * Math.PI) * 14 * shearCurve
          : deliveryEg < 4.65
            ? -Math.abs(Math.sin((deliveryEg - 0.55) * 6.5)) * 5.2 * shearCurve
            : 0
        : this.incomingTransferTimer > 0
          ? -3.5 * shearCurve
          : 0;
    // Slight forward drop when leaning deeply to the mouse
    const leanDropY = Math.abs(this.spineLean) * 6 * shearCurve;
    return {
      x: this.catCenterX + leanX + moodSwayX,
      y:
        this.catTopY +
        t * this.catHeight +
        hunchY +
        leanDropY +
        bobaHunchY +
        boxDropY +
        grooveBobY +
        stretchLiftY +
        giftDuckY +
        deliveryJumpY,
    };
  }

  private getLiveShoulder(paw: PawState, breath: number): Vec2 {
    const sp = this.spinePoint(paw.shoulderNormY, breath);
    return {
      x: sp.x + paw.shoulderHalfX,
      y: sp.y,
    };
  }

  private getLiveCurledPawPos(paw: PawState, breath: number): Vec2 {
    // Bent forearm elbow -> cute curled paw sitting near lower belly (matches 8.3s / 10.6s!)
    const sp = this.spinePoint(0.84, breath);
    const bob = Math.sin(this.elapsed * 12 + (paw.side === 'left' ? 0 : Math.PI)) * (1.5 + this.typingEnergy * 2.0);
    const xOff = paw.side === 'left' ? -24 : 24;
    return {
      x: sp.x + xOff,
      y: sp.y + bob,
    };
  }

  // ---- Input event handlers ----

  public onKeyDown(vk: number, repeat: boolean): void {
    if (this.isStriking()) return;
    if (this.privacyMode) {
      if (!repeat) this.onPrivacyTyping();
      return;
    }
    const now = performance.now();
    const spec = resolveKeyByVk(vk, this.keyboardLayout);
    if (!spec) return;

    const anim = this.keyAnims.get(spec.id);
    if (anim) {
      anim.pressed = true;
      anim.pressAmount = 1;
      anim.lastHitAt = now;
    }

    if (repeat) return;

    this.lastAnyKeyAt = now;
    this.recentKeyTimes.push(now);
    if (this.recentKeyTimes.length > 26) this.recentKeyTimes.shift();

    this.bodyBob = Math.min(1.15, this.bodyBob + 0.65 * (1 + this.annoyAmount * 0.4));
    this.kbBounce = Math.min(1, this.kbBounce + 0.45 * (1 + this.annoyAmount * 0.55));

    if (this.catBreed === 'dafeiyu') {
      const pt = this.getKeyWorldCenter(spec);
      this.dafeiyu.onKeyDown(vk, pt, this.buildDaFeiYuLayout(), repeat);
      if (this.showKeyBubbles) {
        const label = formatBubbleForVk(vk, spec);
        if (label) {
          this.spawnBubble(label, spec.id === 'space', pt.x, now);
        }
      }
      if (this.typingSound === 'snd-wooden-fish') {
        this.spawnMeritPop(this.catCenterX, this.catTopY + 34);
      }
      return;
    }

    if (Math.random() < 0.24) {
      if (Math.random() < 0.5) this.earTwitchLeft = Math.max(this.earTwitchLeft, 0.85);
      else this.earTwitchRight = Math.max(this.earTwitchRight, 0.85);
    }

    const layout = getKeyboardLayout(this.keyboardLayout);
    const isCatFacing = this.keyboardOrientation === 'cat';
    const keyColCenter = spec.uStart + spec.uWidth * 0.5;
    const screenKeyCol = isCatFacing ? layout.totalUnits - keyColCenter : keyColCenter;
    const midCol = layout.totalUnits * 0.5;
    const keyBias = Math.max(-1, Math.min(1, (screenKeyCol - midCol) / (layout.totalUnits * 0.34)));
    this.lastKeyBias = keyBias;
    this.typingGroovePhase += 1.22;

    let targetPoint = this.getKeyWorldCenter(spec);
    let chosen: PawState;

    const activelyMousing = this.mouseLeftDown || this.mouseRightDown || now - this.lastMouseMoveAt < 320;
    const splitCol =
      this.keyboardLayout === '108'
        ? isCatFacing
          ? 12.2
          : 8.4
        : 7.5;

    if (spec.id === 'space') {
      if (activelyMousing) {
        chosen = this.rightPaw;
      } else {
        this.lastSpacePaw = this.lastSpacePaw === 'left' ? 'right' : 'left';
        chosen = this.lastSpacePaw === 'left' ? this.leftPaw : this.rightPaw;
      }
      const spaceU = isCatFacing
        ? chosen.side === 'left'
          ? spec.uStart + spec.uWidth * 0.68
          : spec.uStart + spec.uWidth * 0.32
        : chosen.side === 'left'
          ? spec.uStart + spec.uWidth * 0.32
          : spec.uStart + spec.uWidth * 0.68;
      const rY = spec.rowY ?? spec.row;
      targetPoint = this.projectKeyboardPoint(spaceU, rY + 0.50);
    } else if (activelyMousing) {
      chosen = this.rightPaw;
    } else if (screenKeyCol < splitCol) {
      chosen = this.leftPaw;
    } else {
      chosen = this.rightPaw;
    }

    if (chosen.mode === 'hold') {
      chosen = chosen.side === 'left' ? this.rightPaw : this.leftPaw;
    }
    const sideSign = chosen.side === 'left' ? -1 : 1;
    this.strikeRockVel +=
      sideSign * (1.75 + this.typingEnergy * 1.25) * (1 + this.annoyAmount * 0.5);
    if (!activelyMousing) {
      // Lively groove impulse: rocks head & upper body back and forth as the cat types!
      this.typingSwayVel += (keyBias * 2.1 + Math.cos(this.typingGroovePhase) * 1.65) * (0.9 + this.typingEnergy * 0.45);
    }

    const prevShoulder = this.getLiveShoulder(chosen, 0);
    if (chosen.mode === 'poke' && Math.hypot(targetPoint.x - chosen.pos.x, targetPoint.y - chosen.pos.y) > 22) {
      chosen.smears.push({
        sx: prevShoulder.x,
        sy: prevShoulder.y,
        px: chosen.pos.x,
        py: chosen.pos.y,
        alpha: 0.28,
      });
      if (chosen.smears.length > 3) chosen.smears.shift();
    }

    if (chosen.mode === 'curled' || chosen.mode === 'idle') {
      const startPt = this.getLiveCurledPawPos(chosen, 0);
      chosen.pos = { x: startPt.x, y: startPt.y };
      chosen.vel = { x: 0, y: 0 };
    }
    chosen.mode = 'poke';
    chosen.target = this.clampToKeyboardSurface(targetPoint);
    chosen.pokeTime = 0;
    chosen.impactSquash = 0.85;
    chosen.lastActiveAt = now;

    const other = chosen.side === 'left' ? this.rightPaw : this.leftPaw;
    if (other.mode === 'idle' && !activelyMousing) {
      other.mode = 'curled';
      other.lastActiveAt = now;
    }

    if (this.showKeyBubbles) {
      const label = formatBubbleForVk(vk, spec);
      if (label) {
        this.spawnBubble(label, spec.id === 'space', targetPoint.x, now);
      }
    }
    // Frustrated fast typing throws tiny sparks off the struck keycap.
    if (this.annoyAmount > 0.35) {
      this.spawnTypingSparks(targetPoint.x, targetPoint.y);
    }
    if (this.typingSound === 'snd-wooden-fish') {
      const head = this.spinePoint(0.12, 0);
      this.spawnMeritPop(head.x, head.y - 12);
    }
  }

  public onKeyUp(vk: number): void {
    this.dafeiyu.onKeyUp(vk);
    if (this.isStriking() || this.privacyMode) return;
    const spec = resolveKeyByVk(vk, this.keyboardLayout);
    if (!spec) return;
    const anim = this.keyAnims.get(spec.id);
    if (anim) anim.pressed = false;
  }

  public onGlobalMouseMove(nx: number, ny: number): void {
    if (this.isStriking()) return;
    const now = performance.now();
    this.lastMouseNX = nx;
    this.mouseTargetOffsetX = (nx - 0.5) * (this.catBreed === 'dafeiyu' ? 14 : 28);
    this.mouseTargetOffsetY = (ny - 0.5) * (this.catBreed === 'dafeiyu' ? 11 : 20);
    this.lastMouseMoveAt = now;

    // While hunting a flying critter or holding the trash can, the left paw stays busy.
    if (this.critterActive || this.leftPaw.mode === 'hold') return;
    this.leftPaw.mode = 'mouse';
    this.leftPaw.lastActiveAt = now;
  }

  private getMouseButtonColors(): { left: string; right: string; middle: string } {
    const primary = this.customSkin
      ? this.customSkin.accentColor
      : this.catBreed === 'dafeiyu'
        ? '#5cc8ff'
        : this.catBreed === 'ragdoll'
          ? '#7ac7ff'
          : '#d4f044';
    const scroll = this.customSkin
      ? this.customSkin.accentSideColor
      : this.catBreed === 'dafeiyu'
        ? '#2563eb'
        : this.catBreed === 'ragdoll'
          ? '#4690d8'
          : '#92ba12';

    // Pick a high-contrast complementary color for RMB so Left vs Right click are unmistakable on every skin
    const isWarmAccent = /^#(f[a-f0-9][89a-c]|ff[789a-c]|e[89a-f][789a])/i.test(primary);
    const rightColor = isWarmAccent ? '#58c7ff' : '#ff7b3b';
    return { left: primary, right: rightColor, middle: scroll };
  }

  private spawnMouseBadge(button: 'left' | 'right' | 'middle', now: number): void {
    if (!this.showKeyBubbles) return;
    const colors = this.getMouseButtonColors();
    const label = button === 'left' ? 'LMB' : button === 'right' ? 'RMB' : 'MMB';
    const color = button === 'left' ? colors.left : button === 'right' ? colors.right : colors.middle;
    const mx = this.mouseBaseX + this.mouseOffsetX;
    const my = this.mouseBaseY + this.mouseOffsetY;
    const isCatFacing = this.keyboardOrientation === 'cat';
    const sideShift =
      button === 'left'
        ? isCatFacing
          ? 10
          : -10
        : button === 'right'
          ? isCatFacing
            ? -10
            : 10
          : 0;

    if (this.mouseBadges.length >= 2) {
      this.mouseBadges.shift();
    }
    this.mouseBadges.push({
      id: this.nextBubbleId++,
      label,
      color,
      x: Math.max(24, mx + sideShift),
      y: my - 30,
      createdAt: now,
      lifetime: 560,
    });
  }

  public onMouseDown(button: string): void {
    if (this.isStriking()) return;
    const now = performance.now();
    if (button === 'left') {
      this.mouseLeftDown = true;
      this.mouseLeftPress = 1;
      this.spawnMouseBadge('left', now);
    } else if (button === 'right') {
      this.mouseRightDown = true;
      this.mouseRightPress = 1;
      this.spawnMouseBadge('right', now);
    } else if (button === 'middle') {
      this.mouseMiddleDown = true;
      this.mouseMiddlePress = 1;
      this.spawnMouseBadge('middle', now);
    }

    this.lastMouseMoveAt = now;
    if (this.typingSound === 'snd-wooden-fish') {
      const head = this.spinePoint(0.12, 0);
      this.spawnMeritPop(head.x, head.y - 12);
    }
    this.dafeiyu.resetLeftHandForMouse();
    if (this.leftPaw.mode === 'hold') return;
    this.leftPaw.mode = 'mouse';
    this.leftPaw.impactSquash = 0.72;
    this.leftPaw.lastActiveAt = now;
  }

  public onMouseUp(button: string): void {
    if (button === 'left') this.mouseLeftDown = false;
    else if (button === 'right') this.mouseRightDown = false;
    else if (button === 'middle') this.mouseMiddleDown = false;
  }

  public onMouseWheel(): void {
    if (this.isStriking()) return;
    const now = performance.now();
    this.mouseScrollFlash = 1;
    this.lastMouseMoveAt = now;
    if (this.typingSound === 'snd-wooden-fish') {
      const head = this.spinePoint(0.12, 0);
      this.spawnMeritPop(head.x, head.y - 12);
    }
    this.dafeiyu.resetLeftHandForMouse();
    if (this.leftPaw.mode === 'hold') return;
    this.leftPaw.mode = 'mouse';
    this.leftPaw.lastActiveAt = now;
  }

  public onWindowCursor(relX: number, relY: number, overCat: boolean): void {
    this.cursorRelX = relX;
    this.cursorRelY = relY;
    this.cursorOverCat = overCat;

    if (overCat && !this.mouseLeftDown && !this.mouseRightDown) {
      const px = relX * this.logicalW;
      const py = relY * this.logicalH;
      if (this.lastPetCursorX !== null && this.lastPetCursorY !== null) {
        const dist = Math.hypot(px - this.lastPetCursorX, py - this.lastPetCursorY);
        if (dist > 1.5 && dist < 80) {
          this.petEnergy = Math.min(1, this.petEnergy + dist * 0.011);
        }
      }
      this.lastPetCursorX = px;
      this.lastPetCursorY = py;
    } else {
      this.lastPetCursorX = null;
      this.lastPetCursorY = null;
    }
  }

  // ---- Keyboard projection ----

  private projectKeyboardPoint(uCol: number, rowPos: number): Vec2 {
    const layout = getKeyboardLayout(this.keyboardLayout);
    const isCatFacing = this.keyboardOrientation === 'cat';
    const screenU = isCatFacing ? layout.totalUnits - uCol : uCol;
    const screenRow = isCatFacing ? layout.totalRows - rowPos : rowPos;

    const padX = 7;
    const padY = 6;
    const innerW = this.kbWidth - padX * 2;
    const innerH = this.kbHeight - padY * 2;
    const localX = -innerW / 2 + (screenU / layout.totalUnits) * innerW;
    const localY = -innerH / 2 + (screenRow / layout.totalRows) * innerH;

    const depthFactor = 0.94 + (screenRow / layout.totalRows) * 0.09;
    const px = localX * depthFactor;
    const py = localY;

    const cos = Math.cos(this.kbTiltRad);
    const sin = Math.sin(this.kbTiltRad);
    return {
      x: this.kbCenterX + px * cos - py * sin,
      y: this.kbCenterY + px * sin + py * cos,
    };
  }

  private getKeyWorldCenter(spec: KeySpec): Vec2 {
    const layout = getKeyboardLayout(this.keyboardLayout);
    const isCatFacing = this.keyboardOrientation === 'cat';
    const uClamped = Math.max(0.65, Math.min(layout.totalUnits - 0.65, spec.uStart + spec.uWidth * 0.5));
    const rY = spec.rowY ?? spec.row;
    const rSpan = spec.rowSpan ?? 1;
    let rowPos = rY + rSpan * 0.5;
    if (isCatFacing && rY <= 0.1) {
      rowPos = rY + 0.68;
    } else if (!isCatFacing && rY + rSpan >= layout.totalRows - 0.1) {
      rowPos = rY + rSpan - 0.68;
    }
    return this.projectKeyboardPoint(uClamped, rowPos);
  }

  private clampToKeyboardSurface(pt: Vec2): Vec2 {
    // Transform into keyboard-local space and clamp so the plump paw pad NEVER extends past the keyboard bezel!
    const dx = pt.x - this.kbCenterX;
    const dy = pt.y - this.kbCenterY;
    const cos = Math.cos(-this.kbTiltRad);
    const sin = Math.sin(-this.kbTiltRad);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;

    const maxX = this.kbWidth * 0.5 - 15;
    const minY = -this.kbHeight * 0.5 + 8;
    const maxY = this.kbHeight * 0.5 - 14;
    const cx = Math.max(-maxX, Math.min(maxX, lx));
    const cy = Math.max(minY, Math.min(maxY, ly));

    const rcos = Math.cos(this.kbTiltRad);
    const rsin = Math.sin(this.kbTiltRad);
    return {
      x: this.kbCenterX + cx * rcos - cy * rsin,
      y: this.kbCenterY + cx * rsin + cy * rcos,
    };
  }

  private spawnBubble(label: string, isSpace: boolean, keyX: number, now: number): void {
    if (this.bubbles.length >= 6) {
      this.bubbles.shift();
    }
    const minX = this.keyboardLayout === '108' ? 145 : 125;
    const maxX = this.logicalW - 105;
    const baseX = Math.max(minX, Math.min(maxX, keyX * 0.45 + this.kbCenterX * 0.55));
    const staggerY = 258 + ((this.nextBubbleId % 3) - 1) * 10 + (Math.random() - 0.5) * 6;
    this.bubbles.push({
      id: this.nextBubbleId++,
      label,
      isSpace,
      x: baseX,
      targetX: baseX,
      y: 292,
      targetY: staggerY,
      rot: ((Math.random() - 0.5) * 4.5 * Math.PI) / 180,
      createdAt: now,
      lifetime: 940 * (1 - this.annoyAmount * 0.26),
    });
    this.layoutBubbles();
  }

  private layoutBubbles(): void {
    const count = this.bubbles.length;
    if (count === 0) return;

    const widths = this.bubbles.map((b) => (b.isSpace ? 40 : Math.max(25, b.label.length * 7.5 + 14)));
    const gap = 3.5;
    const totalW = widths.reduce((a, b) => a + b, 0) + gap * (count - 1);
    const anchor = this.kbCenterX + 12;
    const leftBound = this.keyboardLayout === '108' ? 140 : 126;
    const rightBound = this.logicalW - 82;
    let cursor = Math.max(leftBound, Math.min(rightBound - totalW, anchor - totalW * 0.5));

    for (let i = 0; i < count; i++) {
      const w = widths[i];
      this.bubbles[i].targetX = cursor + w * 0.5;
      cursor += w + gap;
    }
  }

  // ---- Mood particles & overlays (music notes / anger mark / typing sparks) ----

  private spawnMusicNote(): void {
    const head = this.spinePoint(0.10, 0);
    const glyphs = ['♪', '♫', '♬'];
    const colors = ['#ff9fc6', '#bfa4ff', '#ffc0d9'];
    this.musicNotes.push({
      x: head.x + (Math.random() - 0.5) * 62,
      y: head.y - 4 - Math.random() * 12,
      vx: (Math.random() - 0.5) * 10,
      vy: -16 - Math.random() * 10,
      age: 0,
      life: 2.1 + Math.random() * 1.0,
      rot: (Math.random() - 0.5) * 0.5,
      rotVel: (Math.random() - 0.5) * 1.4,
      size: 14 + Math.random() * 6,
      glyph: glyphs[Math.floor(Math.random() * glyphs.length)],
      color: colors[Math.floor(Math.random() * colors.length)],
    });
    if (this.musicNotes.length > 12) this.musicNotes.shift();
  }

  private spawnMoodGlyph(kind: 'sleepy' | 'happy' | 'curious'): void {
    const head = this.spinePoint(0.10, 0);
    const base = {
      age: 0,
      rot: (Math.random() - 0.5) * 0.35,
      rotVel: (Math.random() - 0.5) * 1.1,
      size: 11 + Math.random() * 5,
    };
    if (kind === 'sleepy') {
      this.moodGlyphs.push({
        ...base,
        x: head.x + 30 + Math.random() * 26,
        y: head.y - 18 - Math.random() * 10,
        vx: 4 + Math.random() * 6,
        vy: -12 - Math.random() * 6,
        life: 2.4 + Math.random() * 0.8,
        glyph: Math.random() < 0.5 ? 'z' : 'Z',
        color: '#a9c5dd',
      });
    } else if (kind === 'happy') {
      this.moodGlyphs.push({
        ...base,
        x: head.x + (Math.random() - 0.5) * 54,
        y: head.y - 22 - Math.random() * 10,
        vx: (Math.random() - 0.5) * 8,
        vy: -18 - Math.random() * 8,
        life: 1.8 + Math.random() * 0.8,
        glyph: Math.random() < 0.7 ? '♥' : '♡',
        color: '#ff8fab',
      });
    } else {
      this.moodGlyphs.push({
        ...base,
        x: head.x + 46 + Math.random() * 8,
        y: head.y - 26 - Math.random() * 6,
        vx: 5 + Math.random() * 5,
        vy: -8 - Math.random() * 4,
        life: 1.7 + Math.random() * 0.6,
        glyph: '?',
        color: '#7fb3ff',
      });
    }
    if (this.moodGlyphs.length > 10) this.moodGlyphs.shift();
  }

  private spawnTypingSparks(x: number, y: number): void {
    const count = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const speed = 55 + Math.random() * 80;
      this.typingSparks.push({
        x,
        y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        age: 0,
        life: 0.24 + Math.random() * 0.18,
        size: 0.75 + Math.random() * 0.5,
        color: Math.random() < 0.5 ? '#ffb36b' : '#ff7d6a',
      });
    }
    if (this.typingSparks.length > 28) {
      this.typingSparks.splice(0, this.typingSparks.length - 28);
    }
  }

  private updateMoodParticles(dt: number): void {
    for (const n of this.musicNotes) {
      n.age += dt;
      n.x += (n.vx + Math.sin(n.age * 2.6) * 9) * dt;
      n.y += n.vy * dt;
      n.rot += n.rotVel * dt;
    }
    this.musicNotes = this.musicNotes.filter((n) => n.age < n.life);

    for (const n of this.moodGlyphs) {
      n.age += dt;
      n.x += (n.vx + Math.sin(n.age * 2.2) * 7) * dt;
      n.y += n.vy * dt;
      n.rot += n.rotVel * dt;
    }
    this.moodGlyphs = this.moodGlyphs.filter((n) => n.age < n.life);

    for (const s of this.typingSparks) {
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 160 * dt;
    }
    this.typingSparks = this.typingSparks.filter((s) => s.age < s.life);

    for (const c of this.coinPops) {
      c.age += dt;
      c.y += c.vy * dt;
      c.vy *= 1 - 1.2 * dt;
    }
    this.coinPops = this.coinPops.filter((c) => c.age < c.life);

    for (const m of this.meritPops) {
      m.age += dt;
      m.y += m.vy * dt;
      m.vy *= 1 - 1.4 * dt;
    }
    this.meritPops = this.meritPops.filter((m) => m.age < m.life);
  }

  private drawMusicNotes(ctx: CanvasRenderingContext2D): void {
    this.drawFloatingGlyphs(ctx, this.musicNotes, 'rgba(255, 255, 255, 0.85)', 6);
  }

  private drawMoodGlyphs(ctx: CanvasRenderingContext2D): void {
    this.drawFloatingGlyphs(ctx, this.moodGlyphs, 'rgba(255, 255, 255, 0.4)', 4);
  }

  private drawFloatingGlyphs(
    ctx: CanvasRenderingContext2D,
    glyphs: MusicNoteParticle[],
    shadowColor: string,
    shadowBlur: number,
  ): void {
    for (const n of glyphs) {
      const t = n.age / n.life;
      const alpha = t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.5) / 0.5);
      if (alpha <= 0.01) continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(n.x, n.y);
      ctx.rotate(n.rot);
      ctx.font = `700 ${n.size.toFixed(1)}px "Apple Symbols", "Segoe UI Symbol", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = n.color;
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = shadowBlur;
      ctx.fillText(n.glyph, 0, 0);
      ctx.restore();
    }
  }

  private drawTypingSparks(ctx: CanvasRenderingContext2D): void {
    for (const s of this.typingSparks) {
      const alpha = Math.max(0, 1 - s.age / s.life);
      if (alpha <= 0.02) continue;
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.6 * s.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x - s.vx * 0.016, s.y - s.vy * 0.016);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawAngerMark(ctx: CanvasRenderingContext2D, breath: number): void {
    const a = this.annoyAmount;
    if (a < 0.12) return;
    const head = this.spinePoint(0.18, breath);
    const pulse = 0.92 + Math.sin(this.elapsed * 9) * 0.1;
    const s = (0.72 + a * 0.55) * pulse;
    const x = head.x + 48 + Math.sin(this.elapsed * 2.8) * 1.4;
    const y = head.y - 26;
    ctx.save();
    ctx.globalAlpha = Math.min(1, a * 1.15);
    ctx.strokeStyle = '#ff5f4d';
    ctx.lineWidth = 2.6 * s;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255, 74, 58, 0.6)';
    ctx.shadowBlur = 5;
    for (const [dx, dy] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x + dx * 3.4 * s, y + dy * 3.4 * s);
      ctx.quadraticCurveTo(
        x + (dx * 7.4 + dy * 1.3) * s,
        y + (dy * 7.4 - dx * 1.3) * s,
        x + dx * 10.6 * s,
        y + dy * 10.6 * s,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawMoodEffects(ctx: CanvasRenderingContext2D, breath: number): void {
    if (this.privacyMode) return;
    this.drawTypingSparks(ctx);
    this.drawMusicNotes(ctx);
    this.drawMoodGlyphs(ctx);
    this.drawAngerMark(ctx, breath);
  }

  private drawMoodBlush(ctx: CanvasRenderingContext2D, cx: number, color: string): void {
    const a = Math.max(0, this.relaxAmount * (1 - this.annoyAmount));
    if (a < 0.03) return;
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 7;
    ctx.globalAlpha = Math.min(1, a) * 0.48;
    ctx.beginPath();
    ctx.ellipse(cx - 30, 13.5, 11, 5.8, -0.08, 0, Math.PI * 2);
    ctx.ellipse(cx + 30, 13.5, 11, 5.8, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = Math.min(1, a) * 0.32;
    ctx.beginPath();
    ctx.ellipse(cx - 30, 13.5, 7, 3.6, -0.08, 0, Math.PI * 2);
    ctx.ellipse(cx + 30, 13.5, 7, 3.6, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawAngryBrows(ctx: CanvasRenderingContext2D, cx: number, ink: string): void {
    const a = this.annoyAmount;
    if (a < 0.12) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, a * 1.1);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 35, -25.5);
    ctx.lineTo(cx - 11, -18.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 35, -25.5);
    ctx.lineTo(cx + 11, -18.5);
    ctx.stroke();
    ctx.globalAlpha *= 0.6;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 3.5, -27.5);
    ctx.lineTo(cx - 2.5, -22.5);
    ctx.moveTo(cx + 3.5, -27.5);
    ctx.lineTo(cx + 2.5, -22.5);
    ctx.stroke();
    ctx.restore();
  }

  private getEarPose(sideSign: -1 | 1): {
    x: number;
    y: number;
    rot: number;
    scaleX: number;
    scaleY: number;
    tipBend: number;
  } {
    const rawTwitch = sideSign === -1 ? this.earTwitchLeft : this.earTwitchRight;
    // Snappy organic feline ear flick (fast whip with a subtle secondary flutter)
    const flick =
      rawTwitch > 0.001
        ? Math.sin(rawTwitch * Math.PI) * (1 + 0.34 * Math.sin(rawTwitch * Math.PI * 2.5))
        : 0;

    // Headphones press the ears down and fold them cleanly outward under the headband!
    const hp = this.headphoneAmount;
    const hpEase = 1 - Math.pow(1 - hp, 2.5);
    const freeFactor = 1 - hpEase * 0.85;

    // Subtle radar-ear tracking toward the cursor (the ear on the cursor's side perks slightly)
    const lookBias = Math.max(-1, Math.min(1, this.eyeLookX / 6.5));
    const radarPerk = Math.max(0, lookBias * sideSign) * freeFactor;

    // Soft elastic secondary motion from typing bounce, head sway inertia, and gentle idle breathing
    const idleFloat = Math.sin(this.elapsed * 1.9 + sideSign * 0.8) * 0.022 * freeFactor;
    const swayInertia = Math.max(-0.14, Math.min(0.14, -this.typingSwayVel * 0.015)) * freeFactor;
    const bobFlatten = this.bodyBob * 0.075 * freeFactor;
    const petFold =
      (this.squintAmount * 0.22 +
        Math.sin(this.elapsed * 14 + sideSign) * 0.022 * this.squintAmount) *
      freeFactor;
    const annoyFold =
      (this.annoyAmount * 0.42 +
        Math.sin(this.elapsed * 26 + sideSign) * 0.024 * this.annoyAmount) *
      freeFactor;
    const sleepyDroop = this.sleepyAmount * 0.24 * freeFactor;
    const curiousPerk = (this.curiousAmount * 0.14 + this.critterHunt * 0.12) * freeFactor;
    const groomPress =
      this.groomTimer > 0 && sideSign === this.groomSide ? this.groomEarFold * freeFactor : 0;

    // Context-aware ear choreography across all exclusive actions!
    let actRot = 0; // positive = fold outward/down, negative = perk tall & alert
    let actY = 0;
    let actTip = 0;
    if (!this.privacyMode && this.catBreed !== 'dafeiyu') {
      if (this.isStriking()) {
        // Sassy airplane-ears + rhythmic protest flicks
        actRot += 0.24 + Math.sin(this.elapsed * 7.5 + sideSign * 1.2) * 0.08;
        actY += 3.2;
        actTip += 2.6;
      } else if (this.winkTimer > 0) {
        const wp = 1 - Math.min(1, this.winkTimer / 1.6);
        if (sideSign === 1) {
          // Winking right ear dips & flutters playfully
          actRot += Math.sin(wp * Math.PI) * 0.34 + Math.sin(wp * Math.PI * 5) * 0.08;
          actY += Math.sin(wp * Math.PI) * 3.5;
          actTip += Math.sin(wp * Math.PI * 4) * 4.5;
        } else {
          // Left ear perks up toward viewer
          actRot -= Math.sin(wp * Math.PI) * 0.14;
          actY -= Math.sin(wp * Math.PI) * 2.2;
        }
      } else if (this.stretchTimer > 0) {
        const sp = 1 - this.stretchTimer / 2.3;
        if (sp < 0.76) {
          // Big yawn folds both ears wide out like airplane wings!
          const fold = Math.sin((sp / 0.76) * Math.PI);
          actRot += fold * 0.42;
          actY += fold * 5.2;
          actTip += fold * 4.2;
        } else {
          // Post-stretch brisk ear-shake wakeup!
          const shake = Math.sin(((sp - 0.76) / 0.24) * Math.PI * 5) * (1 - (sp - 0.76) / 0.24);
          actRot += shake * 0.22 * sideSign;
          actTip += shake * 5.0 * sideSign;
        }
      } else if (this.bobaTimer > 0) {
        // Happy alternating ear-flutters synced to every boba slurp!
        const beg = 3.8 - this.bobaTimer;
        const gulp = Math.sin(beg * 14 + (sideSign === -1 ? 0 : Math.PI));
        actRot += gulp * 0.13;
        actY -= 1.2 - gulp * 1.4;
        actTip += gulp * 3.4;
      } else if (this.groomTimer > 0 && sideSign !== this.groomSide) {
        // Opposite ear twitches gently for balance while washing face
        actRot += Math.sin((3.2 - this.groomTimer) * 9) * 0.07;
        actTip += Math.sin((3.2 - this.groomTimer) * 9) * 2.2;
      } else if (this.juggleTimer > 0) {
        // Live radar ears swiveling dynamically toward the flying yarn ball!
        const js = this.getJuggleBallState();
        if (js) {
          const ballSide = (js.x - this.catCenterX) / 36;
          const sameSide = Math.max(0, ballSide * sideSign);
          const hitSnap = js.u < 0.14 ? 1 - js.u / 0.14 : 0;
          actRot -= sameSide * 0.18 - hitSnap * 0.12;
          actY -= sameSide * 3.0;
          actTip += (sameSide * 3.2 + Math.sin((4.0 - this.juggleTimer) * 16) * 2.0);
        }
      } else if (this.grooveTimer > 0) {
        // On-beat DJ alternating ear-bops!
        const beat = (4.2 - this.grooveTimer) * Math.PI * 4.5;
        const bop = Math.sin(beat + (sideSign === -1 ? 0 : Math.PI));
        actRot += bop * 0.22;
        actY += bop * 2.4;
        actTip += bop * 5.2;
      } else if (this.giftTimer > 0) {
        const geg = 4.2 - this.giftTimer;
        if (geg < 0.65) {
          // Flattened rummaging ears digging behind keyboard
          actRot += 0.32 + Math.sin(geg * 28 + sideSign) * 0.1;
          actY += 4.5;
        } else if (geg < 2.05) {
          // Tall, proud ears with excited happy flutter while holding ribbon fish in mouth!
          actRot -= 0.16 - Math.sin(geg * 15 + sideSign * 1.4) * 0.09;
          actY -= 3.2;
          actTip += Math.sin(geg * 15 + sideSign) * 3.8;
        } else {
          // Sweet affectionate soft ear tilt while offering fish with both paws!
          actRot += 0.12 + Math.sin(geg * 11 + sideSign) * 0.08;
          actY += 1.2;
          actTip += Math.sin(geg * 11) * 3.0;
        }
      } else if (this.deliveryTimer > 0) {
        const deg = this.deliveryDuration - this.deliveryTimer;
        if (deg < 0.85) {
          // Startled surprise "！" — both ears shoot upright with rapid double-twitch!
          actRot -= 0.24 - Math.sin(deg * 26) * 0.12;
          actY -= 4.8;
          actTip += Math.sin(deg * 26 + sideSign) * 5.2;
        } else if (deg < 3.1) {
          // Ecstatic alternating happy ear-wiggles while hugging & stamping parcel!
          const wig = Math.sin(deg * 15 + (sideSign === -1 ? 0 : Math.PI));
          actRot += wig * 0.21;
          actY -= 2.4;
          actTip += wig * 5.2;
        } else {
          // Sweet happy ear flutter while admiring the signed parcel
          actRot += 0.08 + Math.sin(deg * 9.5 + sideSign) * 0.10;
          actY -= 1.0;
          actTip += Math.sin(deg * 9.5) * 3.2;
        }
      } else if (this.incomingTransferTimer > 0) {
        // Eager radar ears swiveling while parcel is on the way!
        actRot -= 0.14 + Math.sin(this.elapsed * 12 + sideSign) * 0.13;
        actY -= 2.8;
        actTip += Math.sin(this.elapsed * 12) * 3.5;
      } else if (this.boxTimer > 0) {
        const beg = 6.4 - this.boxTimer;
        if (beg < 0.90) {
          // Spot the box: both ears perk bolt-upright with excited micro-quiver!
          actRot -= 0.20;
          actY -= 3.6;
          actTip += Math.sin(beg * 24) * 2.5;
        } else if (beg < 1.62) {
          // Aerodynamic leap-and-dive sweep
          actRot += 0.28;
          actY += 3.0;
        } else if (beg >= 2.65 && beg < 5.05) {
          // Periscope scouting ears! Swivel sharply toward whichever side the cat is scouting!
          const scoutDir = beg >= 3.25 && beg < 3.85 ? -1 : beg >= 3.85 && beg < 4.45 ? 1 : 0;
          if (scoutDir !== 0 && sideSign === scoutDir) {
            actRot += 0.22 + Math.sin(beg * 18) * 0.08; // Swivel outward like a radar dish!
            actY -= 2.0;
            actTip += 4.2;
          } else {
            actRot -= 0.16;
            actY -= 2.8;
            actTip += Math.sin(beg * 14 + sideSign) * 2.8;
          }
        } else if (beg >= 5.05) {
          // Celebratory jump-out ear perk & joyful flutter!
          actRot -= 0.18 - Math.sin(beg * 18 + sideSign) * 0.1;
          actY -= 3.0;
          actTip += Math.sin(beg * 18) * 4.0;
        }
      }
    }
    actRot *= freeFactor;
    actY *= freeFactor;
    actTip *= freeFactor;

    const x =
      sideSign * (33 + hpEase * 5.2 + this.annoyAmount * 2.2 * freeFactor) +
      this.faceTurnX * 0.18;
    const y =
      -28 +
      hpEase * 12.8 +
      groomPress * 8.5 +
      actY +
      this.annoyAmount * 6.0 * freeFactor +
      this.sleepyAmount * 2.8 * freeFactor +
      this.squintAmount * 2.2 * freeFactor -
      this.curiousAmount * 3.2 * freeFactor -
      radarPerk * 1.8 -
      flick * 1.4 * freeFactor +
      this.bodyBob * 1.2 * freeFactor;

    const rot =
      sideSign *
        (0.08 +
          hpEase * 0.58 +
          groomPress * 0.45 +
          actRot +
          flick * 0.24 * freeFactor +
          annoyFold +
          petFold +
          sleepyDroop +
          bobFlatten -
          curiousPerk -
          radarPerk * 0.08 +
          idleFloat) +
      swayInertia;

    const scaleX = 1 + hpEase * 0.08 + this.bodyBob * 0.025 * freeFactor;
    const scaleY =
      1 -
      hpEase * 0.36 +
      this.curiousAmount * 0.07 * freeFactor +
      radarPerk * 0.03 -
      this.bodyBob * 0.045 * freeFactor -
      this.annoyAmount * 0.06 * freeFactor;

    // Flexible ear-tip bend so the tip itself curls/whips smoothly instead of rotating like a rigid triangle
    const tipBend =
      sideSign * (flick * 4.8 * freeFactor + hpEase * 3.8 + annoyFold * 3.0 + actTip) +
      swayInertia * 16;

    return { x, y, rot, scaleX, scaleY, tipBend };
  }

  private drawHeadphones(
    ctx: CanvasRenderingContext2D,
    isDarkBase: boolean,
    accentColor: string,
  ): void {
    const hp = this.headphoneAmount;
    if (hp < 0.01) return;

    const ease = 1 - Math.pow(1 - hp, 3);
    const dropY = -(1 - ease) * 20;
    const scale = 0.88 + 0.12 * ease;
    const shiftX = this.faceTurnX * 0.28;
    const beatPulse =
      this.relaxAmount > 0.1
        ? Math.pow(Math.max(0, Math.sin(this.elapsed * 4.4)), 4) * this.relaxAmount
        : 0;

    const bandOutline = isDarkBase ? '#0d0e12' : '#4a433e';
    const bandMain = isDarkBase ? '#2e3340' : '#f4f1ea';
    const bandHighlight = isDarkBase ? 'rgba(225, 232, 245, 0.42)' : 'rgba(255, 255, 255, 0.88)';
    const cushionColor = isDarkBase ? '#414756' : '#6c635c';
    const shellTop = isDarkBase ? '#3b4150' : '#fbf9f5';
    const shellBot = isDarkBase ? '#1f232c' : '#d6d0c6';
    const rimStroke = isDarkBase ? 'rgba(226, 234, 246, 0.55)' : '#4a433e';

    ctx.save();
    ctx.globalAlpha = Math.min(1, hp * 1.45);
    ctx.translate(shiftX, dropY);
    ctx.scale(scale, scale);

    // 1) Over-head arch band (sits cleanly over the crown while cute cat ear tips poke above!)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.save();
    ctx.shadowColor = 'rgba(12, 14, 20, 0.28)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1.5;
    ctx.strokeStyle = bandOutline;
    ctx.lineWidth = 10.6;
    ctx.beginPath();
    ctx.moveTo(-55, -8);
    ctx.bezierCurveTo(-52, -48, 52, -48, 55, -8);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = bandMain;
    ctx.lineWidth = 7.4;
    ctx.beginPath();
    ctx.moveTo(-55, -8);
    ctx.bezierCurveTo(-52, -48, 52, -48, 55, -8);
    ctx.stroke();

    // Soft colored inner cushion pad at top center of headband
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-21, -34.2);
    ctx.quadraticCurveTo(0, -37.2, 21, -34.2);
    ctx.stroke();

    // Specular sheen along top crest of headband
    ctx.strokeStyle = bandHighlight;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-36, -32.2);
    ctx.bezierCurveTo(-20, -41.5, 20, -41.5, 36, -32.2);
    ctx.stroke();

    // 2) Left & right plush over-ear studio cups
    for (const side of [-1, 1] as const) {
      const foreshorten = 1 + -side * Math.max(-0.14, Math.min(0.14, this.faceTurnX * 0.011));
      ctx.save();
      ctx.translate(side * 56, 1);
      ctx.rotate(side * -0.08);
      ctx.scale(foreshorten, 1);

      // Metallic yoke hinge joining headband to cup
      ctx.fillStyle = isDarkBase ? '#5a6275' : '#9c948b';
      ctx.strokeStyle = bandOutline;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-3.2, -17.5, 6.4, 6.5, 2.2);
      ctx.fill();
      ctx.stroke();

      // Plush inner ear cushion hugging the cat's cheek
      ctx.fillStyle = cushionColor;
      ctx.strokeStyle = bandOutline;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(side * -3.6, 0, 6.0, 15.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Outer rounded earcup housing with subtle 3D gradient
      const shellGrad = ctx.createLinearGradient(0, -14, 0, 14);
      shellGrad.addColorStop(0.0, shellTop);
      shellGrad.addColorStop(1.0, shellBot);
      ctx.save();
      ctx.shadowColor = 'rgba(12, 14, 20, 0.30)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = shellGrad;
      ctx.beginPath();
      ctx.ellipse(side * 1.4, 0, 7.6, 14.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = rimStroke;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(side * 1.4, 0, 7.6, 14.4, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Signature glowing accent ring / LED stripe on outer shell (pulses gently with music!)
      ctx.save();
      if (beatPulse > 0.05) {
        ctx.shadowColor = accentColor;
        ctx.shadowBlur = 6 + beatPulse * 7;
      }
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 2.4 + beatPulse * 0.6;
      ctx.beginPath();
      ctx.ellipse(side * 3.0, 0, 3.0, 8.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Crisp upper glossy highlight on outer shell
      ctx.fillStyle = isDarkBase ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(side * 0.4, -7.2, 2.2, 4.2, side * -0.22, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    ctx.restore();
  }

  // ---- Idle tail swish ----

  private updateTailFlick(): void {
    this.tailFlick = Math.max(0, this.tailFlick - this.lastDtForFx * 1.45);
    if (this.elapsed >= this.nextTailFlickAt) {
      if (!this.privacyMode && this.annoyAmount < 0.3) {
        this.tailFlick = 1;
        this.tailFlickSign = Math.random() < 0.5 ? -1 : 1;
      }
      this.nextTailFlickAt =
        this.elapsed + (this.sleepyAmount > 0.5 ? 7 + Math.random() * 6 : 2.6 + Math.random() * 4.4);
    }
  }

  // ---- Trash can helper ----

  private getTrashGeom(): {
    x: number;
    y: number;
    w: number;
    h: number;
    s: number;
    rot: number;
    behind: boolean;
    side: 1 | -1;
  } {
    const side = this.trashSide;
    const s = this.trashScale;
    const w = 34 * s;
    const h = 40 * s;
    const cx = this.catCenterX;
    const reach = this.trashReach;
    // Closest hand-off sits beside the chest; the furthest is capped so the can never leaves the window.
    const minDX = 86;
    const maxDX = this.keyboardLayout === '108' ? 176 : 158;
    const margin = w * 0.5 + 10;
    const finalX = Math.max(margin, Math.min(this.logicalW - margin, cx + side * (minDX + (maxDX - minDX) * reach)));
    const finalY = this.trashAimY || this.catTopY + 140;
    const peekX = cx + side * 50;
    const peekY = this.catTopY + 46;
    const hideX = cx + side * 12;
    const hideY = this.catTopY + 150;
    const e = Math.max(0, Math.min(1, this.trashAmount));
    if (e < 0.5) {
      const k0 = e / 0.5;
      const k = k0 * k0 * (3 - 2 * k0);
      return {
        x: hideX + (peekX - hideX) * k,
        y: hideY + (peekY - hideY) * k,
        w,
        h,
        s,
        rot: side * -0.35 * k,
        behind: true,
        side,
      };
    }
    const k0 = (e - 0.5) / 0.5;
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const k = 1 + c3 * Math.pow(k0 - 1, 3) + c1 * Math.pow(k0 - 1, 2); // easeOutBack
    return {
      x: peekX + (finalX - peekX) * k,
      y: peekY + (finalY - peekY) * k,
      w,
      h,
      s,
      rot: side * -0.35 * (1 - Math.min(1, k)),
      behind: false,
      side,
    };
  }

  private updateTrash(dt: number, now: number): void {
    const gulping = this.trashGulpT >= 0;
    const want =
      !this.privacyMode && (this.trashWanted || gulping || now < this.trashHoldUntil);

    // Like the eyes following the cursor: the can is offered on the cursor's side of the cat
    // (left or right only), and slides toward the cursor within the paw's comfortable reach.
    const cx = this.cursorRelX * this.logicalW;
    const cy = this.cursorRelY * this.logicalH;
    const catX = this.catCenterX;
    const desiredSide: 1 | -1 =
      cx < catX - 22 ? -1 : cx > catX + 22 ? 1 : this.trashSide;
    const switching = desiredSide !== this.trashSide && !gulping;
    if (switching && this.trashAmount <= 0.5) {
      // Can is tucked behind the head: swap paws and bring it out on the other side
      this.trashSide = desiredSide;
    }

    if (switching && this.trashAmount > 0.5) {
      this.trashAmount = Math.max(0.5, this.trashAmount - dt / 0.16);
    } else {
      this.trashAmount = want
        ? Math.min(1, this.trashAmount + dt / (this.trashAmount > 0.45 ? 0.32 : 0.5))
        : Math.max(0, this.trashAmount - dt / 0.42);
    }

    // More files -> a (slightly) bigger can, capped so it never gets silly.
    const targetScale = 1 + Math.min(0.42, Math.log2(Math.max(1, this.trashCount)) * 0.12);
    this.trashScale += (targetScale - this.trashScale) * (1 - Math.exp(-6 * dt));

    if (!gulping) {
      const minDX = 86;
      const maxDX = this.keyboardLayout === '108' ? 176 : 158;
      const dx = (cx - catX) * this.trashSide;
      const reachTarget = Math.max(0, Math.min(1, (dx - minDX) / (maxDX - minDX)));
      const aimTarget = Math.max(this.catTopY + 82, Math.min(this.catTopY + 165, cy));
      if (!this.trashAimY) this.trashAimY = aimTarget;
      const k = 1 - Math.exp(-7 * dt);
      this.trashReach += (reachTarget - this.trashReach) * k;
      this.trashAimY += (aimTarget - this.trashAimY) * k;
    }

    this.trashHover = this.trashWanted && this.isPointOverTrash(cx, cy);
    const lidTarget = gulping
      ? this.trashGulpT < 0.32
        ? 1
        : 0
      : this.trashHover
        ? 1
        : this.trashWanted
          ? 0.3
          : 0;
    this.trashLid += (lidTarget - this.trashLid) * (1 - Math.exp(-(gulping && this.trashGulpT >= 0.32 ? 26 : 12) * dt));

    if (gulping) {
      const prev = this.trashGulpT;
      this.trashGulpT += dt;
      if (prev < 0.32 && this.trashGulpT >= 0.32) this.trashWobble = 1;
      if (this.trashGulpT > 1.05) this.trashGulpT = -1;
    }
    this.trashWobble = Math.max(0, this.trashWobble - dt * 2.6);

    const g = this.getTrashGeom();
    const openingY = g.y - g.h * 0.5;
    for (const p of this.trashPapers) {
      p.age += dt;
      p.vy += 620 * dt;
      p.x += (g.x - p.x) * (1 - Math.exp(-5 * dt)) + p.vx * dt;
      p.y += p.vy * dt;
      p.rot += dt * 4;
    }
    this.trashPapers = this.trashPapers.filter((p) => !(p.vy > 0 && p.y > openingY + 2) && p.age < 2);
    for (const f of this.trashFx) f.age += dt;
    this.trashFx = this.trashFx.filter((f) => f.age < 1.6);
    for (const f of this.transferFx) f.age += dt;
    this.transferFx = this.transferFx.filter((f) => f.age < 1.8);

    // Paw on the hand-off side grips the can's rim while it's out front.
    const holdPaw = this.trashSide > 0 ? this.rightPaw : this.leftPaw;
    const otherPaw = holdPaw === this.rightPaw ? this.leftPaw : this.rightPaw;
    if (otherPaw.mode === 'hold') otherPaw.mode = 'idle';
    if (this.catBreed !== 'dafeiyu' && this.trashAmount > 0.45 && !g.behind) {
      holdPaw.mode = 'hold';
      holdPaw.target = { x: g.x - this.trashSide * g.w * 0.34, y: g.y - g.h * 0.5 + 4 * g.s };
      holdPaw.lastActiveAt = now;
    } else if (holdPaw.mode === 'hold') {
      holdPaw.mode = 'idle';
    }

    if (this.trashAmount <= 0 && !want) {
      this.trashCount = 1;
      this.trashReach = 0;
      this.trashAimY = 0;
    }
  }

  private drawTrashLayer(ctx: CanvasRenderingContext2D, front: boolean): void {
    if (this.trashAmount <= 0.001) return;
    const g = this.getTrashGeom();
    if (g.behind === front) return;
    this.drawTrashCan(ctx, g);
  }

  private drawTrashCan(
    ctx: CanvasRenderingContext2D,
    g: { x: number; y: number; w: number; h: number; s: number; rot: number; behind: boolean; side: 1 | -1 },
  ): void {
    const accent = this.getMouseButtonColors().left;
    const wob = this.trashWobble * Math.sin(this.elapsed * 28) * 0.13;
    const topHW = 17;
    const botHW = 13.2;
    const top = -20;
    const bot = 20;
    const outline = '#39404a';

    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.rot + wob);
    ctx.scale(g.s, g.s);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Soft drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(10, 12, 18, 0.35)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#9aa4ae';
    ctx.beginPath();
    ctx.moveTo(-topHW, top);
    ctx.lineTo(topHW, top);
    ctx.lineTo(botHW, bot - 4);
    ctx.quadraticCurveTo(botHW, bot, botHW - 4, bot);
    ctx.lineTo(-botHW + 4, bot);
    ctx.quadraticCurveTo(-botHW, bot, -botHW, bot - 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Body with brushed-metal gradient
    const bodyGrad = ctx.createLinearGradient(-topHW, 0, topHW, 0);
    bodyGrad.addColorStop(0, '#aeb8c2');
    bodyGrad.addColorStop(0.32, '#eef2f5');
    bodyGrad.addColorStop(0.62, '#c9d1d8');
    bodyGrad.addColorStop(1, '#8f9aa5');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-topHW, top);
    ctx.lineTo(topHW, top);
    ctx.lineTo(botHW, bot - 4);
    ctx.quadraticCurveTo(botHW, bot, botHW - 4, bot);
    ctx.lineTo(-botHW + 4, bot);
    ctx.quadraticCurveTo(-botHW, bot, -botHW, bot - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Vertical ribs
    ctx.strokeStyle = 'rgba(58, 66, 78, 0.32)';
    ctx.lineWidth = 1.2;
    for (const f of [-0.55, 0, 0.55]) {
      ctx.beginPath();
      ctx.moveTo(f * topHW, top + 9);
      ctx.lineTo(f * botHW, bot - 4);
      ctx.stroke();
    }

    // Skin-accent band + recycle mark
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-topHW + 0.4, top + 2.5);
    ctx.lineTo(topHW - 0.4, top + 2.5);
    ctx.lineTo(topHW - 0.9, top + 7);
    ctx.lineTo(-topHW + 0.9, top + 7);
    ctx.closePath();
    ctx.fill();
    ctx.font = '700 13px "Apple Symbols", "Segoe UI Symbol", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(40, 46, 56, 0.55)';
    ctx.fillText('♻', 0, 6.5);

    // Count badge
    if (this.trashCount > 1) {
      ctx.fillStyle = accent;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(g.side * (topHW - 2), top + 13, 6.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1a1d22';
      ctx.font = '800 7.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(this.trashCount > 99 ? '99+' : String(this.trashCount), g.side * (topHW - 2), top + 13.4);
    }

    // Rim + dark opening when the lid is up
    ctx.fillStyle = '#d7dee4';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, top, topHW + 1.4, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (this.trashLid > 0.12) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.trashLid * 2);
      ctx.fillStyle = '#262b33';
      ctx.beginPath();
      ctx.ellipse(0, top + 0.3, topHW - 1.2, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Hinged lid (hinge on the cat's side, opens toward the cursor)
    const hingeX = -g.side * (topHW + 1);
    ctx.save();
    ctx.translate(hingeX, top - 1);
    ctx.rotate(-g.side * this.trashLid * 1.65);
    ctx.scale(g.side, 1);
    const lidLen = topHW * 2 + 2;
    const lidGrad = ctx.createLinearGradient(0, -7, 0, 1);
    lidGrad.addColorStop(0, '#f4f7f9');
    lidGrad.addColorStop(1, '#a9b3bd');
    ctx.fillStyle = lidGrad;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-0.8, 1);
    ctx.lineTo(lidLen + 0.8, 1);
    ctx.quadraticCurveTo(lidLen + 0.4, -6.5, lidLen * 0.5, -7);
    ctx.quadraticCurveTo(-0.4, -6.5, -0.8, 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Knob
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.ellipse(lidLen * 0.5, -8.2, 4, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // "Drop here" hint pill while hovering
    if (this.trashHover && this.trashGulpT < 0) {
      const label = '松手丢进回收站';
      ctx.save();
      ctx.font = '700 10.5px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 16;
      const px = Math.max(tw / 2 + 4, Math.min(this.logicalW - tw / 2 - 4, g.x));
      const py = g.y - g.h * 0.5 - 30 * g.s - 4;
      ctx.fillStyle = 'rgba(20, 22, 28, 0.82)';
      this.roundRect(ctx, px - tw / 2, py - 9, tw, 18, 9);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px, py + 0.5);
      ctx.restore();
    }
  }

  private drawTrashFx(ctx: CanvasRenderingContext2D): void {
    for (const p of this.trashPapers) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#8b96a3';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-5, -6.5);
      ctx.lineTo(2.5, -6.5);
      ctx.lineTo(5, -4);
      ctx.lineTo(5, 6.5);
      ctx.lineTo(-5, 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(120, 132, 146, 0.6)';
      ctx.beginPath();
      ctx.moveTo(-3, -1.5);
      ctx.lineTo(3, -1.5);
      ctx.moveTo(-3, 1.5);
      ctx.lineTo(3, 1.5);
      ctx.moveTo(-3, 4);
      ctx.lineTo(1.5, 4);
      ctx.stroke();
      ctx.restore();
    }
    for (const f of this.trashFx) {
      const a = f.age < 0.2 ? f.age / 0.2 : Math.max(0, 1 - (f.age - 0.7) / 0.9);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      ctx.font = '800 13px "Segoe UI", "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#4ade80';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 4;
      ctx.fillText(f.text, f.x, f.y - f.age * 26);
      ctx.restore();
    }
  }

  private drawLanTransferEffects(ctx: CanvasRenderingContext2D): void {
    if (this.catDropHover && !this.privacyMode) {
      const center =
        this.catBreed === 'dafeiyu'
          ? { x: this.keyboardLayout === '108' ? 268 : 192, y: 192 }
          : this.spinePoint(0.5, 0);
      const pulse = 0.72 + 0.28 * Math.sin(this.elapsed * 7.0);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${(0.78 * pulse).toFixed(2)})`;
      ctx.fillStyle = `rgba(56, 189, 248, ${(0.1 * pulse).toFixed(2)})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -this.elapsed * 22;
      ctx.beginPath();
      ctx.ellipse(center.x, center.y, 76, 98, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      const label =
        this.trashCount > 1 ? `松手发给手机 (${this.trashCount})` : '松手发给手机';
      ctx.font = '700 11px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 18;
      const px = Math.max(tw / 2 + 4, Math.min(this.logicalW - tw / 2 - 4, center.x));
      const py = Math.max(20, center.y - 108);
      ctx.fillStyle = 'rgba(16, 20, 28, 0.9)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 1.2;
      this.roundRect(ctx, px - tw / 2, py - 10, tw, 20, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px, py + 0.5);
      ctx.restore();
    }

    if (!this.privacyMode && this.incomingTransferTimer > 0 && this.deliveryTimer <= 0) {
      const head =
        this.catBreed === 'dafeiyu'
          ? { x: this.keyboardLayout === '108' ? 268 : 192, y: 122 }
          : this.spinePoint(0.08, 0);
      const pct = Math.round(this.incomingTransferProgress * 100);
      const shortName =
        this.incomingTransferName.length > 10
          ? `${this.incomingTransferName.slice(0, 9)}…`
          : this.incomingTransferName;
      const label = `📦 派送中 ${pct}% · ${shortName}`;
      ctx.save();
      ctx.font = '700 10.5px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 18;
      const px = Math.max(tw / 2 + 4, Math.min(this.logicalW - tw / 2 - 4, head.x));
      const py = Math.max(18, head.y - 34 + Math.sin(this.elapsed * 6) * 2.5);
      ctx.fillStyle = 'rgba(20, 24, 34, 0.92)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.3;
      this.roundRect(ctx, px - tw / 2, py - 11, tw, 22, 11);
      ctx.fill();
      ctx.stroke();
      // Mini progress underline inside pill
      ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
      this.roundRect(ctx, px - tw / 2 + 5, py + 7, (tw - 10) * this.incomingTransferProgress, 2.4, 1.2);
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px, py - 0.5);
      ctx.restore();
    }

    if (!this.privacyMode && this.deliveryTimer > 0) {
      this.drawExpressDeliveryParcel(ctx);
    }

    if (!this.privacyMode) {
      for (const f of this.transferFx) {
        const a = f.age < 0.18 ? f.age / 0.18 : Math.max(0, 1 - (f.age - 0.85) / 0.95);
        if (a <= 0.01) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, a));
        ctx.font = '800 12px "Segoe UI", "PingFang SC", system-ui, sans-serif';
        const tw = ctx.measureText(f.text).width + 16;
        const px = Math.max(tw / 2 + 4, Math.min(this.logicalW - tw / 2 - 4, f.x));
        const py = f.y - f.age * 24;
        ctx.fillStyle = 'rgba(18, 22, 30, 0.88)';
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 1.1;
        this.roundRect(ctx, px - tw / 2, py - 10, tw, 20, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = f.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(f.text, px, py + 0.5);
        ctx.restore();
      }
    }
  }

  private drawExpressDeliveryParcel(ctx: CanvasRenderingContext2D): void {
    const eg = this.deliveryDuration - this.deliveryTimer;
    const spChest =
      this.catBreed === 'dafeiyu'
        ? { x: this.keyboardLayout === '108' ? 268 : 192, y: 202 }
        : this.spinePoint(0.7, 0);
    const spHead =
      this.catBreed === 'dafeiyu'
        ? { x: this.keyboardLayout === '108' ? 268 : 192, y: 120 }
        : this.spinePoint(0.08, 0);

    let boxYOffset = 0;
    let scaleX = 1;
    let scaleY = 1;
    let alpha = 1;
    const tilt = Math.sin(eg * 5.2) * 0.04;

    if (eg < 0.55) {
      const t = eg / 0.55;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const bounce = Math.sin(t * Math.PI * 2.2) * (1 - t) * 14;
      boxYOffset = -(1 - easeOut) * 68 - Math.abs(bounce) * 0.5;
      scaleX = 0.72 + 0.28 * easeOut + (t > 0.65 ? Math.sin((t - 0.65) * 9) * 0.08 : 0);
      scaleY = 0.72 + 0.28 * easeOut - (t > 0.65 ? Math.sin((t - 0.65) * 9) * 0.07 : 0);
      alpha = Math.min(1, t * 2.5);
    } else if (eg > this.deliveryDuration - 0.65) {
      const t = (eg - (this.deliveryDuration - 0.65)) / 0.65;
      boxYOffset = -t * 18;
      scaleX = 1 - t * 0.35;
      scaleY = 1 - t * 0.35;
      alpha = Math.max(0, 1 - t);
    } else {
      boxYOffset = Math.sin(eg * 6.5) * 2.4;
    }

    // Cute yellow courier visor perched on cat's head during delivery reception
    if (this.catBreed !== 'dafeiyu' && alpha > 0.05) {
      // Comic surprise pop rays ("！") bursting above head right as parcel arrives!
      if (eg < 0.78) {
        const popT = eg / 0.78;
        const popAlpha = (popT < 0.22 ? popT / 0.22 : Math.max(0, 1 - (popT - 0.35) / 0.65)) * alpha;
        if (popAlpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = popAlpha;
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          const rayAngles = [-Math.PI * 0.76, -Math.PI * 0.5, -Math.PI * 0.24];
          for (const ang of rayAngles) {
            const r0 = 24 + popT * 6;
            const r1 = 34 + popT * 11;
            ctx.beginPath();
            ctx.moveTo(spHead.x + Math.cos(ang) * r0, spHead.y - 12 + Math.sin(ang) * r0);
            ctx.lineTo(spHead.x + Math.cos(ang) * r1, spHead.y - 12 + Math.sin(ang) * r1);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(spHead.x, spHead.y - 16);
      ctx.rotate(tilt * 0.6);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 2, 16, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.ellipse(2, 2.5, 19, 4.5, -0.06, 0, Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(0, -4.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Parcel box held in front of chest
    const bx = spChest.x;
    const by = spChest.y + 18 + boxYOffset;
    const bw = 54;
    const bh = 38;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(bx, by);
    ctx.rotate(tilt);
    ctx.scale(scaleX, scaleY);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, bh / 2 + 3, bw * 0.48, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    const boxGrad = ctx.createLinearGradient(-bw / 2, -bh / 2, bw / 2, bh / 2);
    boxGrad.addColorStop(0, '#eab676');
    boxGrad.addColorStop(0.55, '#d69752');
    boxGrad.addColorStop(1, '#b87634');
    ctx.fillStyle = boxGrad;
    ctx.strokeStyle = '#6b3e17';
    ctx.lineWidth = 1.8;
    this.roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 6);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#8b5220';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-bw / 2 + 1, -bh / 2 + 10);
    ctx.lineTo(bw / 2 - 1, -bh / 2 + 10);
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 1.0;
    ctx.fillRect(-6, -bh / 2 + 0.8, 12, 16);
    ctx.strokeRect(-6, -bh / 2 + 0.8, 12, 16);

    ctx.fillStyle = '#fffbeb';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 0.9;
    this.roundRect(ctx, -bw / 2 + 5, -bh / 2 + 14, 21, 16, 2.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#78350f';
    ctx.fillRect(-bw / 2 + 8, -bh / 2 + 17.5, 11, 2);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-bw / 2 + 8, -bh / 2 + 21.5, 15, 1.4);
    ctx.fillRect(-bw / 2 + 8, -bh / 2 + 24.5, 12, 1.4);
    ctx.fillRect(-bw / 2 + 8, -bh / 2 + 27, 9, 1.4);

    if (eg >= 0.85) {
      const st = Math.min(1, (eg - 0.85) / 0.22);
      const stampScale = 1 + (1 - st) * 0.85;
      ctx.save();
      ctx.translate(10, 4);
      ctx.rotate(-0.22);
      ctx.scale(stampScale, stampScale);
      ctx.globalAlpha = alpha * Math.min(1, st * 1.4);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.6;
      this.roundRect(ctx, -18, -8.5, 36, 17, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.font = '900 8.5px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('已签收 ✓', 0, 0.5);
      ctx.restore();

      if (eg < 2.4) {
        const sparkT = (eg - 0.85) / 1.55;
        const sparkAlpha = alpha * (1 - sparkT);
        ctx.save();
        ctx.globalAlpha = Math.max(0, sparkAlpha);
        ctx.fillStyle = '#fde047';
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2 + 0.35;
          const dist = 22 + sparkT * 24;
          const sx = Math.cos(ang) * dist;
          const sy = Math.sin(ang) * dist * 0.72 - 4;
          const r = 2.8 * (1 - sparkT * 0.5);
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // ---- Flying critter cursor toy ----

  private updateCritter(dt: number, now: number): void {
    const lx = this.forcedCritterPreview
      ? this.catCenterX + Math.sin(this.elapsed * 1.8) * 102
      : this.cursorRelX * this.logicalW;
    const ly = this.forcedCritterPreview
      ? this.catTopY + 68 + Math.sin(this.elapsed * 3.6) * 28
      : this.cursorRelY * this.logicalH;
    if (this.lastCursorLX < -9000) {
      this.lastCursorLX = lx;
      this.lastCursorLY = ly;
    } else if (Math.abs(lx - this.lastCursorLX) + Math.abs(ly - this.lastCursorLY) > 0.8) {
      this.critterLastMoveAt = now;
      this.lastCursorLX = lx;
      this.lastCursorLY = ly;
    }
    const center = this.spinePoint(0.42, 0);
    const d = Math.hypot(lx - center.x, ly - center.y);
    const allowed =
      this.forcedCritterPreview ||
      (this.flyingToysEnabled &&
        this.cursorPresent &&
        !this.privacyMode &&
        !this.trashWanted &&
        this.trashAmount < 0.05 &&
        !this.cursorOverCat &&
        now - this.critterLastMoveAt < 9000 &&
        lx > 10 &&
        lx < this.logicalW - 10 &&
        ly > 10 &&
        ly < this.logicalH - 10);

    if (!this.critterActive) {
      if (allowed && (this.forcedCritterPreview || d < 215)) {
        this.critterActive = true;
        if (this.critterSkin !== 'random' && (CRITTER_KINDS as string[]).includes(this.critterSkin)) {
          this.critterKind = this.critterSkin as CritterKind;
        } else {
          this.critterKindIdx =
            (this.critterKindIdx + 1 + Math.floor(Math.random() * (NATURAL_CRITTER_KINDS.length - 1))) %
            NATURAL_CRITTER_KINDS.length;
          this.critterKind = NATURAL_CRITTER_KINDS[this.critterKindIdx];
        }
        if (this.critterAmount < 0.05) {
          this.critterX = lx;
          this.critterY = ly;
        }
        this.critterDodgeX = 0;
        this.critterDodgeY = 0;
        this.nextSwatAt = now + 700;
        if (this.leftPaw.mode === 'mouse') this.leftPaw.mode = 'idle';
      }
    } else if (!allowed || (!this.forcedCritterPreview && d > 255)) {
      this.critterActive = false;
    }

    const on = this.critterActive ? 1 : 0;
    this.critterAmount += (on - this.critterAmount) * (1 - Math.exp(-9 * dt));
    this.critterHunt += (on - this.critterHunt) * (1 - Math.exp(-(on ? 2.6 : 4) * dt));

    for (const f of this.critterFx) {
      f.age += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += 40 * dt;
    }
    this.critterFx = this.critterFx.filter((f) => f.age < f.life);

    if (this.critterAmount < 0.01) return;

    const t = this.elapsed;
    this.critterDodgeX *= Math.exp(-3.2 * dt);
    this.critterDodgeY *= Math.exp(-3.2 * dt);
    const tx = lx + Math.sin(t * 2.3) * 4 + Math.sin(t * 5.1) * 1.5 + this.critterDodgeX;
    const ty = ly + Math.sin(t * 3.1) * 5 + this.critterDodgeY;
    const k = 1 - Math.exp(-13 * dt);
    const nx = this.critterX + (tx - this.critterX) * k;
    const ny = this.critterY + (ty - this.critterY) * k;
    this.critterVX = (nx - this.critterX) / Math.max(0.001, dt);
    this.critterVY = (ny - this.critterY) / Math.max(0.001, dt);
    this.critterX = nx;
    this.critterY = ny;
    if (Math.abs(this.critterVX) > 18) {
      this.critterFacing = this.critterVX > 0 ? 1 : -1;
    }
    const speed = Math.hypot(this.critterVX, this.critterVY);
    this.critterFlap += dt * CRITTER_FLAP_SPEED[this.critterKind] * (1 + Math.min(1, speed / 420) * 0.6);

    // The cat bats at the critter when it flutters within paw range.
    if (
      this.catBreed !== 'dafeiyu' &&
      this.critterActive &&
      this.critterAmount > 0.7 &&
      now >= this.nextSwatAt &&
      now - this.lastAnyKeyAt > 700
    ) {
      let paw = this.critterX > this.catCenterX ? this.rightPaw : this.leftPaw;
      if (paw.mode === 'hold' || paw.mode === 'poke') {
        paw = paw === this.rightPaw ? this.leftPaw : this.rightPaw;
      }
      const sh = this.getLiveShoulder(paw, 0);
      const dx = this.critterX - sh.x;
      const dy = this.critterY - sh.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      if (dist < 180 && paw.mode !== 'hold' && paw.mode !== 'poke') {
        const reach = Math.min(dist, 110);
        paw.mode = 'swat';
        paw.pokeTime = 0;
        paw.target = { x: sh.x + (dx / dist) * reach, y: sh.y + (dy / dist) * reach };
        paw.impactSquash = 0.6;
        paw.lastActiveAt = now;
        if (dist <= 124) {
          // Close call! The critter darts away with a little sparkle.
          this.critterDodgeX = (dx / dist) * 38;
          this.critterDodgeY = (dy / dist) * 28 - 12;
          for (let i = 0; i < 5; i++) {
            const a = Math.random() * Math.PI * 2;
            this.critterFx.push({
              x: paw.target.x,
              y: paw.target.y,
              vx: Math.cos(a) * (40 + Math.random() * 50),
              vy: Math.sin(a) * (40 + Math.random() * 50) - 20,
              age: 0,
              life: 0.45 + Math.random() * 0.25,
              color: Math.random() < 0.5 ? '#fff2a8' : '#ffd1e8',
            });
          }
          if (paw.side === 'left') this.earTwitchLeft = 1;
          else this.earTwitchRight = 1;
        }
        this.nextSwatAt = now + 750 + Math.random() * 950;
      } else {
        this.nextSwatAt = now + 350;
      }
    }
  }

  private drawCritterLayer(ctx: CanvasRenderingContext2D): void {
    for (const f of this.critterFx) {
      const a = Math.max(0, 1 - f.age / f.life);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = f.color;
      ctx.translate(f.x, f.y);
      ctx.rotate(f.age * 6);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        ctx.lineTo(Math.cos(ang) * 3.4, Math.sin(ang) * 3.4);
        ctx.lineTo(Math.cos(ang + Math.PI / 4) * 1.1, Math.sin(ang + Math.PI / 4) * 1.1);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    if (this.critterAmount < 0.02) return;
    const a = this.critterAmount;
    ctx.save();
    ctx.globalAlpha = Math.min(1, a * 1.2);
    ctx.translate(this.critterX, this.critterY);
    const tilt = Math.max(-0.35, Math.min(0.35, this.critterVY / 900));
    ctx.rotate(tilt * this.critterFacing);
    // "Poof" morph: pops in from a small sparkle
    const pop = 0.4 + 0.6 * a + Math.sin(a * Math.PI) * 0.15;
    ctx.scale(pop * 1.45, pop * 1.45);
    drawCritter(ctx, this.critterKind, this.critterFlap, this.critterFacing, this.elapsed);
    ctx.restore();
  }

  // ---- Simulation update ----

  private update(dt: number, now: number): void {
    this.elapsed += dt;
    this.breathPhase += dt * (2.1 - this.sleepyAmount * 0.9);

    const mLerp = 1 - Math.exp(-28 * dt);
    this.mouseOffsetX += (this.mouseTargetOffsetX - this.mouseOffsetX) * mLerp;
    this.mouseOffsetY += (this.mouseTargetOffsetY - this.mouseOffsetY) * mLerp;
    if (!this.mouseLeftDown && this.mouseLeftPress > 0) {
      this.mouseLeftPress = Math.max(0, this.mouseLeftPress - dt * 5.8);
    }
    if (!this.mouseRightDown && this.mouseRightPress > 0) {
      this.mouseRightPress = Math.max(0, this.mouseRightPress - dt * 5.8);
    }
    if (!this.mouseMiddleDown && this.mouseMiddlePress > 0) {
      this.mouseMiddlePress = Math.max(0, this.mouseMiddlePress - dt * 5.8);
    }
    this.mouseScrollFlash = Math.max(0, this.mouseScrollFlash - dt * 4.5);
    this.mouseBadges = this.mouseBadges.filter((b) => now - b.createdAt < b.lifetime);

    while (this.recentKeyTimes.length > 0 && now - this.recentKeyTimes[0] > 950) {
      this.recentKeyTimes.shift();
    }
    const targetTypingEnergy = Math.min(1, this.recentKeyTimes.length / 7);
    this.typingEnergy += (targetTypingEnergy - this.typingEnergy) * (1 - Math.exp(-9 * dt));

    // Mood: accumulate real typing time; short pauses do not break the streak, a real
    // break (>~4s) does. Music keeps the cat relaxed unless it has been typing too long.
    const sinceKey = now - this.lastAnyKeyAt;
    if (sinceKey > WORK_STREAK_BREAK_MS) {
      this.workTypingSec = 0;
    } else if (sinceKey < WORK_TYPING_GAP_MS) {
      this.workTypingSec = Math.min(WORK_ANNOY_SECONDS + 60, this.workTypingSec + dt);
    }
    const moodBlocked = this.privacyMode;
    const keyIdleMs = now - this.lastAnyKeyAt;
    const mouseIdleMs = now - this.lastMouseMoveAt;
    const idleMs = Math.min(keyIdleMs, mouseIdleMs);
    const head = this.spinePoint(0.18, 0);
    const cursorDist = Math.hypot(
      this.cursorRelX * this.logicalW - head.x,
      this.cursorRelY * this.logicalH - head.y,
    );

    let wantAnnoy = !moodBlocked && this.workTypingSec >= WORK_ANNOY_SECONDS ? 1 : 0;
    let wantRelax = !moodBlocked && wantAnnoy === 0 && this.musicPlaying ? 1 : 0;
    let wantHappy = !moodBlocked && wantAnnoy === 0 && this.petEnergy > 0.35 ? 1 : 0;
    let wantSleepy =
      !moodBlocked &&
      !this.musicPlaying &&
      idleMs >= MOOD_SLEEP_IDLE_MS &&
      this.petEnergy < 0.2
        ? 1
        : 0;
    let wantCurious =
      !moodBlocked &&
      !this.musicPlaying &&
      wantSleepy === 0 &&
      !this.cursorOverCat &&
      this.petEnergy < 0.25 &&
      mouseIdleMs < MOOD_CURIOUS_HOLD_MS &&
      keyIdleMs > 800 &&
      cursorDist < MOOD_CURIOUS_RADIUS
        ? 1
        : 0;

    // Demo override from the website: force one mood and mute the automatic ones.
    const preview = !moodBlocked && this.catBreed !== 'dafeiyu' ? this.moodPreview : null;
    if (preview) {
      wantAnnoy = preview === 'annoyed' ? 1 : 0;
      wantRelax = preview === 'relaxed' ? 1 : 0;
      wantHappy = preview === 'happy' ? 1 : 0;
      wantSleepy = preview === 'sleepy' ? 1 : 0;
      wantCurious = preview === 'curious' ? 1 : 0;
    }

    this.relaxAmount += (wantRelax - this.relaxAmount) * (1 - Math.exp(-1.6 * dt));
    this.annoyAmount += (wantAnnoy - this.annoyAmount) * (1 - Math.exp(-2.4 * dt));
    const wantHeadphones = !moodBlocked && (preview ? preview === 'relaxed' : this.musicPlaying) ? 1 : 0;
    this.headphoneAmount += (wantHeadphones - this.headphoneAmount) * (1 - Math.exp(-7.5 * dt));
    if (this.annoyAmount > 0.01) {
      this.tailWagPhase += dt * (6.8 + this.typingEnergy * 2.4 + this.annoyAmount * 1.4);
    }
    this.happyAmount += (wantHappy - this.happyAmount) * (1 - Math.exp(-8 * dt));
    this.curiousAmount += (wantCurious - this.curiousAmount) * (1 - Math.exp(-5 * dt));
    this.sleepyAmount +=
      (wantSleepy - this.sleepyAmount) * (1 - Math.exp(-(wantSleepy ? 4 : 16) * dt));

    if (moodBlocked) {
      this.mood = 'neutral';
    } else if (preview) {
      this.mood = preview;
    } else if (now - this.moodChangedAt >= MOOD_MIN_DWELL_MS) {
      const candidate: CatMood =
        this.annoyAmount > (this.mood === 'annoyed' ? MOOD_EXIT_THRESHOLD : 0.5)
          ? 'annoyed'
          : this.happyAmount > (this.mood === 'happy' ? MOOD_EXIT_THRESHOLD : MOOD_ENTER_THRESHOLD)
            ? 'happy'
            : this.sleepyAmount > (this.mood === 'sleepy' ? MOOD_EXIT_THRESHOLD : MOOD_ENTER_THRESHOLD)
              ? 'sleepy'
              : this.relaxAmount > (this.mood === 'relaxed' ? MOOD_EXIT_THRESHOLD : 0.5)
                ? 'relaxed'
                : this.curiousAmount >
                    (this.mood === 'curious' ? MOOD_EXIT_THRESHOLD : MOOD_ENTER_THRESHOLD)
                  ? 'curious'
                  : 'neutral';
      if (candidate !== this.mood) {
        this.mood = candidate;
        this.moodChangedAt = now;
        this.nextMoodGlyphAt = 0;
      }
    }
    if (this.mood !== this.lastEmittedMood) {
      this.lastEmittedMood = this.mood;
      this.onMoodChange?.(this.mood);
    }

    if (this.mood === 'relaxed' && !this.privacyMode && now >= this.nextMusicNoteAt) {
      this.spawnMusicNote();
      this.nextMusicNoteAt = now + 420 + Math.random() * 420;
    }

    if (!this.privacyMode && now >= this.nextMoodGlyphAt) {
      if (this.sleepyAmount > 0.45) {
        this.spawnMoodGlyph('sleepy');
        this.nextMoodGlyphAt = now + 1200 + Math.random() * 600;
      } else if (this.happyAmount > 0.45) {
        this.spawnMoodGlyph('happy');
        this.nextMoodGlyphAt = now + 700 + Math.random() * 400;
      } else if (this.curiousAmount > 0.5) {
        this.spawnMoodGlyph('curious');
        this.nextMoodGlyphAt = now + 1500 + Math.random() * 900;
      }
    }
    this.updateMoodParticles(dt);
    this.updateTailFlick();
    this.updateTrash(dt, now);
    this.updateCritter(dt, now);

    // Implicit intimacy-unlocked spontaneous cat-only behaviors (Lv.2..Lv.6) + strike timer
    this.strikePreviewTimer = Math.max(0, this.strikePreviewTimer - dt);
    this.winkTimer = Math.max(0, this.winkTimer - dt);
    this.stretchTimer = Math.max(0, this.stretchTimer - dt);
    this.bobaTimer = Math.max(0, this.bobaTimer - dt);
    this.groomTimer = Math.max(0, this.groomTimer - dt);
    this.boxTimer = Math.max(0, this.boxTimer - dt);
    this.juggleTimer = Math.max(0, this.juggleTimer - dt);
    this.grooveTimer = Math.max(0, this.grooveTimer - dt);
    this.giftTimer = Math.max(0, this.giftTimer - dt);
    this.deliveryTimer = Math.max(0, this.deliveryTimer - dt);
    this.incomingTransferTimer = Math.max(0, this.incomingTransferTimer - dt);

    // Cancel calm behaviors immediately when typing resumes (unless on strike!)
    if (!this.isStriking() && keyIdleMs < 400) {
      this.stretchTimer = 0;
      this.bobaTimer = 0;
      this.groomTimer = 0;
      this.boxTimer = 0;
      this.juggleTimer = 0;
      this.grooveTimer = 0;
      this.giftTimer = 0;
    }

    const wantBoxHide =
      !this.privacyMode &&
      this.catBreed !== 'dafeiyu' &&
      this.boxTimer > 0 &&
      6.4 - this.boxTimer >= 1.2 &&
      6.4 - this.boxTimer < 5.15
        ? 1
        : 0;
    this.boxHideAmount += (wantBoxHide - this.boxHideAmount) * (1 - Math.exp(-14 * dt));

    // Boba happy ear wiggle sync
    if (this.bobaTimer > 0 && Math.sin((3.8 - this.bobaTimer) * 9.5) > 0.92) {
      this.earTwitchLeft = Math.max(this.earTwitchLeft, 0.55);
      this.earTwitchRight = Math.max(this.earTwitchRight, 0.55);
    }

    // Grooming ear-fold sync during cheek-wipe arc
    let targetGroomFold = 0;
    if (this.groomTimer > 0) {
      const elapsedGroom = 3.2 - this.groomTimer;
      if (elapsedGroom >= 0.75 && elapsedGroom <= 2.85) {
        const wipeCycle = ((elapsedGroom - 0.75) / 0.7) % 1;
        targetGroomFold = Math.max(0, Math.sin(wipeCycle * Math.PI) - 0.25) / 0.75;
      }
    }
    this.groomEarFold += (targetGroomFold - this.groomEarFold) * (1 - Math.exp(-16 * dt));

    // Gift-offering duck phase (0..0.65s duck down rummaging, then pop up proudly with ribbon dried fish!)
    let targetGiftDuck = 0;
    if (this.giftTimer > 0) {
      const elapsedGift = 4.2 - this.giftTimer;
      if (elapsedGift < 0.65) {
        targetGiftDuck = Math.sin((elapsedGift / 0.65) * Math.PI);
      }
    }
    this.giftDuck += (targetGiftDuck - this.giftDuck) * (1 - Math.exp(-12 * dt));

    const anySpecialActive =
      this.isStriking() ||
      this.winkTimer > 0 ||
      this.stretchTimer > 0 ||
      this.bobaTimer > 0 ||
      this.groomTimer > 0 ||
      this.boxTimer > 0 ||
      this.juggleTimer > 0 ||
      this.grooveTimer > 0 ||
      this.giftTimer > 0 ||
      this.deliveryTimer > 0;

    if (!this.privacyMode && this.catBreed !== 'dafeiyu' && !anySpecialActive) {
      if (this.intimacyLevel >= 2 && this.elapsed >= this.nextWinkAt) {
        if ((this.curiousAmount > 0.25 || keyIdleMs > 1800) && this.squintAmount < 0.3 && this.sleepyAmount < 0.4) {
          this.winkTimer = 1.25;
          this.earTwitchRight = 0.8;
          this.spawnMoodGlyph('happy');
        }
        this.nextWinkAt = this.elapsed + 18 + Math.random() * 14;
      } else if (this.intimacyLevel >= 3 && this.elapsed >= this.nextIdleActAt) {
        if (keyIdleMs > 3600 && this.leftPaw.mode === 'idle' && this.rightPaw.mode === 'idle' && this.sleepyAmount < 0.6) {
          const pool: Array<'stretch' | 'boba' | 'groom' | 'box' | 'juggle' | 'groove' | 'gift'> = [
            'stretch',
            'boba',
          ];
          if (this.intimacyLevel >= 4) pool.push('groom');
          if (this.intimacyLevel >= 5) pool.push('juggle', 'groove');
          if (this.intimacyLevel >= 6) pool.push('gift');
          if (this.intimacyLevel >= 7) pool.push('box', 'box');
          const pick = pool[Math.floor(Math.random() * pool.length)];
          this.previewAction(pick);
        }
        this.nextIdleActAt = this.elapsed + 26 + Math.random() * 20;
      }
    }

    const isTypingRecently = now - this.lastAnyKeyAt < 650;
    const targetHunch = isTypingRecently ? 0.45 + this.typingEnergy * 0.55 : 0;
    this.typingHunch += (targetHunch - this.typingHunch) * (1 - Math.exp(-10 * dt));

    const rockAcc = -this.strikeRock * 140 - this.strikeRockVel * 14;
    this.strikeRockVel += rockAcc * dt;
    this.strikeRock = Math.max(-1, Math.min(1, this.strikeRock + this.strikeRockVel * dt));

    this.bodyBob = Math.max(0, this.bodyBob - dt * 11.5);
    this.kbBounce = Math.max(0, this.kbBounce - dt * 15);

    // Playful left-right body & head groove sway during pure typing (matches original video first half!)
    const pureTypingActive = isTypingRecently && this.leftPaw.mode !== 'mouse';
    if (pureTypingActive) {
      this.typingGroovePhase += dt * (4.8 + this.typingEnergy * 5.2 + this.annoyAmount * 4.2);
    }
    const grooveWave =
      Math.sin(this.typingGroovePhase) * (0.58 + this.typingEnergy * 0.44 + this.annoyAmount * 0.16);
    const targetTypingSway = pureTypingActive
      ? Math.max(-1.1, Math.min(1.1, grooveWave * 0.72 + this.lastKeyBias * 0.55))
      : this.leftPaw.mode === 'mouse' && isTypingRecently
        ? Math.sin(this.typingGroovePhase) * 0.16
        : 0;
    const swayAcc = (targetTypingSway - this.typingSway) * 118 - this.typingSwayVel * 12.5;
    this.typingSwayVel += swayAcc * dt;
    this.typingSway = Math.max(-1.2, Math.min(1.2, this.typingSway + this.typingSwayVel * dt));

    // Measured spine-shear lean: shifts head & chest cleanly forward-left toward mouse while hips stay anchored!
    let targetLean = 0;
    if (this.trashAmount > 0.45) {
      targetLean = this.trashSide * (0.18 + this.trashReach * 0.32);
    } else if (this.leftPaw.mode === 'mouse') {
      const mouseSweepBias = (this.mouseOffsetX / 18) * 0.22;
      targetLean = this.rightPaw.mode === 'poke'
        ? -0.52 + mouseSweepBias
        : -0.96 + mouseSweepBias;
    }
    this.spineLean += (targetLean - this.spineLean) * (1 - Math.exp(-10 * dt));

    const giftElapsed = 4.2 - this.giftTimer;
    const giftHeadTilt =
      this.giftTimer > 0
        ? giftElapsed < 0.65
          ? Math.sin(giftElapsed * 24) * 0.08
          : giftElapsed < 2.05
            ? Math.sin(giftElapsed * 5.8) * 0.11
            : Math.sin(giftElapsed * 3.8) * 0.05
        : 0;
    const grooveHeadTilt =
      this.grooveTimer > 0 ? Math.sin((4.2 - this.grooveTimer) * Math.PI * 4.5) * 0.16 : 0;
    const bobaHeadTilt =
      this.bobaTimer > 0 ? 0.04 + Math.sin((3.8 - this.bobaTimer) * 18) * 0.022 : 0;
    const juggleState = this.getJuggleBallState();
    const juggleHeadTilt = juggleState ? ((juggleState.x - this.catCenterX) / 42) * 0.12 : 0;
    const boxBeg = 6.4 - this.boxTimer;
    const boxHeadTilt =
      this.boxTimer > 0
        ? boxBeg >= 3.25 && boxBeg < 3.85
          ? -0.10
          : boxBeg >= 3.85 && boxBeg < 4.45
            ? 0.10
            : boxBeg >= 5.05 && boxBeg < 5.75
              ? Math.sin((boxBeg - 5.05) * 14) * 0.08
              : 0
        : 0;

    const desiredHeadTilt =
      this.typingSway * 0.18 +
      this.typingHunch * (this.strikeRock * 0.065 - 0.02) +
      this.spineLean * 0.085 +
      (this.winkTimer > 0 ? 0.15 : 0) +
      (this.isStriking() && this.currentStrikeVariant() === 1 ? 0.14 : 0) +
      (this.isStriking() && this.currentStrikeVariant() === 0 ? -0.06 : 0) +
      (this.stretchTimer > 0 ? -0.07 : 0) +
      (this.groomTimer > 0 ? this.groomSide * 0.14 : 0) +
      bobaHeadTilt +
      boxHeadTilt +
      grooveHeadTilt +
      juggleHeadTilt +
      giftHeadTilt +
      this.relaxAmount * Math.sin(this.elapsed * 2.0) * 0.06 +
      this.annoyAmount * Math.sin(this.elapsed * 13) * 0.014 +
      this.sleepyAmount * (0.045 + Math.sin(this.elapsed * 0.9) * 0.012);
    this.headTilt += (desiredHeadTilt - this.headTilt) * (1 - Math.exp(-12 * dt));

    this.petEnergy = Math.max(0, this.petEnergy - dt * (this.cursorOverCat ? 0.22 : 1.15));
    this.lastDt = dt;
    this.lastDtForFx = dt;
    const wantSquint = this.petEnergy > 0.3 ? 1 : 0;
    this.squintAmount += (wantSquint - this.squintAmount) * (1 - Math.exp(-12 * dt));
    const wantPrivacy = this.privacyMode ? 1 : 0;
    this.privacyClose += (wantPrivacy - this.privacyClose) * (1 - Math.exp(-14 * dt));
    catAudio.setPurrIntensity(!this.privacyMode && this.squintAmount > 0.25 ? this.squintAmount : 0);
    if (this.catBreed === 'dafeiyu') {
      this.dafeiyu.update(dt, now, this.buildDaFeiYuLayout());
    }

    this.earTwitchLeft = Math.max(0, this.earTwitchLeft - dt * 5.2);
    this.earTwitchRight = Math.max(0, this.earTwitchRight - dt * 5.2);
    if (
      !this.privacyMode &&
      this.headphoneAmount < 0.35 &&
      this.sleepyAmount < 0.65 &&
      this.elapsed >= this.nextEarFlickAt
    ) {
      const r = Math.random();
      if (r < 0.45) {
        this.earTwitchLeft = 1;
      } else if (r < 0.9) {
        this.earTwitchRight = 1;
      } else {
        // Occasional cute alternating double-ear perk
        this.earTwitchLeft = 1;
        this.earTwitchRight = 0.78;
      }
      this.nextEarFlickAt = this.elapsed + 2.0 + Math.random() * 2.8;
    }

    if (!this.isBlinking && this.elapsed >= this.nextBlinkAt) {
      this.isBlinking = true;
      this.blinkProgress = 0;
    }
    if (this.isBlinking) {
      this.blinkProgress += dt * 12;
      if (this.blinkProgress >= 2) {
        this.isBlinking = false;
        this.blinkProgress = 0;
        this.nextBlinkAt = this.elapsed + 2.8 + Math.random() * 3.6;
      }
    }

    // 100% live eye tracking toward cursor, OR cozy bottom-edge glance at keys during pure typing!
    const eyePos = this.spinePoint(0.24, 0);
    const eyeCenterRelX = eyePos.x / this.logicalW;
    const eyeCenterRelY = eyePos.y / this.logicalH;
    let dx = this.cursorRelX - eyeCenterRelX;
    let dy = this.cursorRelY - eyeCenterRelY;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.001) {
      const mag = Math.min(1, dist * 1.9);
      dx = (dx / dist) * mag;
      dy = (dy / dist) * mag;
    }
    const mouseRecentlyMoved = now - this.lastMouseMoveAt < 2400;
    const pureTypingGlance = mouseRecentlyMoved ? 0 : this.typingHunch;
    let targetEyeX =
      dx * 7.0 * (1 - pureTypingGlance * 0.45) +
      pureTypingGlance * (this.typingSway * 3.8 + this.lastKeyBias * 2.2);
    let targetEyeY = dy * 5.2 * (1 - pureTypingGlance * 0.45) + pureTypingGlance * 5.8;

    // Special action live eye & head-turn choreography
    let boxFaceTurnBias = 0;
    if (this.boxTimer > 0) {
      const beg = 6.4 - this.boxTimer;
      if (beg < 0.90) {
        // Stage 1: Eyes locked down onto the newly arrived parcel box!
        targetEyeX = 0;
        targetEyeY = 4.6;
      } else if (beg < 1.62) {
        // Stage 2: Diving eyes locked into the box opening
        targetEyeX = 0;
        targetEyeY = 5.2;
      } else if (beg >= 2.65 && beg < 3.25) {
        // Stage 4a: Cautiously peeking straight out
        targetEyeX = 0;
        targetEyeY = -1.0;
      } else if (beg >= 3.25 && beg < 3.85) {
        // Stage 4b: Scouting far LEFT ("东张")
        targetEyeX = -7.8;
        targetEyeY = -0.8;
        boxFaceTurnBias = -9.5;
      } else if (beg >= 3.85 && beg < 4.45) {
        // Stage 4b: Scouting far RIGHT ("西望")
        targetEyeX = 7.8;
        targetEyeY = -0.8;
        boxFaceTurnBias = 9.5;
      } else if (beg >= 4.45 && beg < 4.62) {
        // Quick double-check left
        targetEyeX = -4.5;
        targetEyeY = -1.0;
        boxFaceTurnBias = -4.0;
      } else {
        // Lock onto viewer & leap out!
        targetEyeX = 0;
        targetEyeY = -1.2;
      }
    } else if (juggleState) {
      targetEyeX = Math.max(-7.5, Math.min(7.5, (juggleState.x - eyePos.x) * 0.15));
      targetEyeY = Math.max(-5.5, Math.min(5.5, (juggleState.y - eyePos.y) * 0.12));
    } else if (this.bobaTimer > 0) {
      targetEyeX = 0;
      targetEyeY = 3.6;
    }

    const eyeLerp = 1 - Math.exp(-20 * dt);
    this.eyeLookX += (targetEyeX - this.eyeLookX) * eyeLerp;
    this.eyeLookY += (targetEyeY - this.eyeLookY) * eyeLerp;

    const strikeTurnBias = this.isStriking() && this.currentStrikeVariant() === 1 ? 11.5 : 0;
    const targetFaceTurn =
      dx * 4.0 +
      this.spineLean * 8.0 +
      this.typingSway * 8.5 +
      pureTypingGlance * 1.5 +
      strikeTurnBias +
      boxFaceTurnBias;
    this.faceTurnX += (targetFaceTurn - this.faceTurnX) * (1 - Math.exp(-11 * dt));

    for (const anim of this.keyAnims.values()) {
      if (!anim.pressed && anim.pressAmount > 0) {
        anim.pressAmount = Math.max(0, anim.pressAmount - dt * 5.0);
      }
    }

    this.updatePaw(this.leftPaw, dt, now);
    this.updatePaw(this.rightPaw, dt, now);

    const beforeLen = this.bubbles.length;
    this.bubbles = this.bubbles.filter((b) => now - b.createdAt < b.lifetime);
    if (this.bubbles.length !== beforeLen) {
      this.layoutBubbles();
    }
    for (const b of this.bubbles) {
      const age = (now - b.createdAt) / b.lifetime;
      b.x += (b.targetX - b.x) * (1 - Math.exp(-18 * dt));
      const desiredY = b.targetY - age * 10;
      b.y += (desiredY - b.y) * (1 - Math.exp(-16 * dt));
    }
  }

  private updatePaw(paw: PawState, dt: number, now: number): void {
    const liveMouseX = this.mouseBaseX + this.mouseOffsetX;
    const liveMouseY = this.mouseBaseY + this.mouseOffsetY;

    if (paw.mode === 'mouse') {
      const isCatFacing = this.keyboardOrientation === 'cat';
      const lrBias = this.mouseLeftPress - this.mouseRightPress;
      const anyClickPress = Math.max(this.mouseLeftPress, this.mouseRightPress, this.mouseMiddlePress);
      if (isCatFacing) {
        // 180° cat-facing: palm heel at TOP, LMB = inner/+X, RMB = outer/-X
        paw.target = {
          x: liveMouseX + 1.2 + lrBias * 6.4,
          y: liveMouseY - 11.5 + anyClickPress * 3.6,
        };
      } else {
        // 0° viewer-facing: palm heel at BOTTOM, LMB = left/-X, RMB = right/+X
        paw.target = {
          x: liveMouseX + 0.5 - lrBias * 6.4,
          y: liveMouseY + 10.0 - anyClickPress * 3.4,
        };
      }
      const stillHolding =
        this.mouseLeftDown ||
        this.mouseRightDown ||
        this.mouseMiddleDown ||
        now - this.lastMouseMoveAt < 2200;
      if (!stillHolding) {
        paw.mode = 'idle';
      }
    } else if (paw.mode === 'poke') {
      paw.pokeTime += dt;
      if (paw.pokeTime > 0.13) {
        if (paw.side === 'left' && (this.mouseLeftDown || this.mouseRightDown || now - this.lastMouseMoveAt < 450)) {
          paw.mode = 'mouse';
        } else if (now - this.lastAnyKeyAt < 650) {
          paw.mode = 'curled';
        } else {
          paw.mode = 'idle';
        }
      }
    } else if (paw.mode === 'curled') {
      if (now - this.lastAnyKeyAt > 680) {
        paw.mode = 'idle';
      }
    } else if (paw.mode === 'swat') {
      paw.pokeTime += dt;
      if (paw.pokeTime > 0.34) {
        paw.mode = now - this.lastAnyKeyAt < 650 ? 'curled' : 'idle';
      }
    } else if (paw.mode === 'hold') {
      if (this.trashAmount < 0.45) {
        paw.mode = 'idle';
      }
    }

    if (paw.mode === 'curled') {
      paw.target = this.getLiveCurledPawPos(paw, 0);
    } else if (paw.mode === 'idle') {
      const baseSp = this.spinePoint(1.0, 0);
      paw.target = { x: baseSp.x + (paw.side === 'left' ? -19 : 19), y: baseSp.y };
    }

    const isIdleBoth = this.leftPaw.mode === 'idle' && this.rightPaw.mode === 'idle';
    const canCustomAct = !this.privacyMode && this.catBreed !== 'dafeiyu' && isIdleBoth;
    const stretchActive = canCustomAct && this.stretchTimer > 0;
    const bobaActive = canCustomAct && this.bobaTimer > 0;
    const groomActive =
      canCustomAct &&
      this.groomTimer > 0 &&
      ((this.groomSide === -1 && paw.side === 'left') || (this.groomSide === 1 && paw.side === 'right'));
    const boxBegForPaw = 6.4 - this.boxTimer;
    const boxActive =
      canCustomAct &&
      this.boxTimer > 0 &&
      ((boxBegForPaw >= 0.90 && boxBegForPaw < 1.34) ||
        (boxBegForPaw >= 5.05 && boxBegForPaw < 5.75));
    const juggleActive = canCustomAct && this.juggleTimer > 0;
    const grooveActive = canCustomAct && this.grooveTimer > 0;
    const giftNudgeActive = canCustomAct && this.giftTimer > 0 && 4.2 - this.giftTimer >= 0.65;
    const deliveryElapsed = this.deliveryDuration - this.deliveryTimer;
    const deliveryActive =
      !this.privacyMode &&
      this.catBreed !== 'dafeiyu' &&
      this.deliveryTimer > 0 &&
      deliveryElapsed >= 0.35 &&
      deliveryElapsed < this.deliveryDuration - 0.55;

    if (this.isStriking()) {
      paw.mode = 'idle';
      const variant = this.currentStrikeVariant();
      const spHead = this.spinePoint(0.24, 0);
      const spChest = this.spinePoint(0.62, 0);
      if (variant === 0) {
        // Pose A: Right paw holds up protest picket sign, left paw planted on chest!
        if (paw.side === 'right') {
          const wave = Math.sin(this.elapsed * 5.2) * 5.5;
          paw.target = { x: spHead.x + 56, y: spHead.y + 8 + wave };
        } else {
          paw.target = { x: spChest.x - 16, y: spChest.y + 10 };
        }
      } else if (variant === 1) {
        // Pose B: Both paws folded stubbornly across chest ("揣手拒绝加班")
        paw.target = {
          x: spChest.x + (paw.side === 'left' ? -11 : 11),
          y: spChest.y + 7,
        };
      } else {
        // Pose C: Paws pulled completely back onto lap while A-frame standee sits on keyboard
        const baseSp = this.spinePoint(0.92, 0);
        paw.target = { x: baseSp.x + (paw.side === 'left' ? -18 : 18), y: baseSp.y - 4 };
      }
    } else if (stretchActive) {
      const lift = Math.sin(Math.min(1, this.stretchTimer / 2.3) * Math.PI);
      const spHead = this.spinePoint(0.24, 0);
      const sign = paw.side === 'left' ? -1 : 1;
      const tremble = lift > 0.7 ? Math.sin(this.elapsed * 28) * 1.4 : 0;
      paw.target = {
        x: spHead.x + sign * (48 + lift * 12) + tremble,
        y: spHead.y + 18 - lift * 38,
      };
    } else if (bobaActive) {
      // Both paws hug the iced brown-sugar boba cup right in front of chest!
      const spCup = this.spinePoint(0.62, 0);
      const sign = paw.side === 'left' ? -1 : 1;
      const slurpBob = Math.sin((3.8 - this.bobaTimer) * 18) * 1.4;
      paw.target = {
        x: spCup.x + sign * 14.5,
        y: spCup.y + 6 + slurpBob,
      };
    } else if (groomActive) {
      const eg = 3.2 - this.groomTimer;
      const spHead = this.spinePoint(0.24, 0);
      if (eg < 0.75) {
        // Phase 1: dip paw to mouth for quick lick
        const k = Math.sin((eg / 0.75) * Math.PI);
        paw.target = {
          x: spHead.x + this.groomSide * (18 - k * 10),
          y: spHead.y + 24 - k * 4,
        };
      } else if (eg < 2.85) {
        // Phase 2: circular face-wash strokes over cheek & ear
        const ang = ((eg - 0.75) / 0.7) * Math.PI * 2;
        paw.target = {
          x: spHead.x + this.groomSide * (28 + Math.cos(ang) * 14),
          y: spHead.y - 4 + Math.sin(ang) * 20,
        };
      }
    } else if (boxActive) {
      const beg = 6.4 - this.boxTimer;
      const sign = paw.side === 'left' ? -1 : 1;
      if (beg < 1.34) {
        // Stage 2a: Airborne leap paws diving neatly inward toward the box opening!
        const spHead = this.spinePoint(0.30, 0);
        paw.target = {
          x: spHead.x + sign * 28,
          y: spHead.y + 12,
        };
      } else {
        // Stage 5a: Joyful leap out of the box with both paws thrown high!
        const spHead = this.spinePoint(0.24, 0);
        const wave = Math.sin((beg - 5.05) * 16) * 4.5;
        paw.target = {
          x: spHead.x + sign * 48,
          y: spHead.y - 10 + (paw.side === 'left' ? wave : -wave),
        };
      }
    } else if (juggleActive) {
      const js = this.getJuggleBallState();
      const spChest = this.spinePoint(0.68, 0);
      const sign = paw.side === 'left' ? -1 : 1;
      let liftY = 0;
      if (js) {
        const isLeftTurn =
          (js.fromLeft && js.u < 0.24) || (!js.fromLeft && js.u > 0.76);
        const isRightTurn =
          (!js.fromLeft && js.u < 0.24) || (js.fromLeft && js.u > 0.76);
        if ((paw.side === 'left' && isLeftTurn) || (paw.side === 'right' && isRightTurn)) {
          const hitPulse = js.u < 0.24 ? 1 - js.u / 0.24 : (js.u - 0.76) / 0.24;
          liftY = -hitPulse * 24;
        }
      }
      paw.target = {
        x: spChest.x + sign * 33,
        y: spChest.y + 4 + liftY,
      };
    } else if (grooveActive) {
      // Alternating DJ party paws pumping to the beat!
      const beat = (4.2 - this.grooveTimer) * Math.PI * 4.5;
      const spHead = this.spinePoint(0.32, 0);
      const sign = paw.side === 'left' ? -1 : 1;
      const pump = Math.sin(beat + (paw.side === 'left' ? 0 : Math.PI));
      paw.target = {
        x: spHead.x + sign * 44 + Math.cos(beat) * 4,
        y: spHead.y + 8 - Math.max(-6, pump * 20),
      };
    } else if (giftNudgeActive) {
      const geg = 4.2 - this.giftTimer;
      const sign = paw.side === 'left' ? -1 : 1;
      if (geg < 2.05) {
        // Act 2: Happy little excited paws at chest while showing off fish in mouth
        const spChest = this.spinePoint(0.76, 0);
        const pat = Math.sin(geg * 14 + (paw.side === 'left' ? 0 : Math.PI)) * 3;
        paw.target = {
          x: spChest.x + sign * 19,
          y: spChest.y + 8 + pat,
        };
      } else {
        // Act 3: Both paws cupped neatly together in front of chest presenting the ribbon-wrapped dried fish!
        const spChest = this.spinePoint(0.68, 0);
        const offerBob = -Math.abs(Math.sin((geg - 2.05) * 5.2)) * 4.5;
        paw.target = {
          x: spChest.x + sign * 12.5,
          y: spChest.y + 9 + offerBob,
        };
      }
    } else if (deliveryActive) {
      // Both paws reach forward to hug/cradle the express parcel box in front of the chest!
      const spChest = this.spinePoint(0.68, 0);
      const sign = paw.side === 'left' ? -1 : 1;
      const hugBob = Math.sin(deliveryElapsed * 6.5) * 2.4;
      paw.target = {
        x: spChest.x + sign * 25,
        y: spChest.y + 15 + hugBob,
      };
    }

    const customPawActive =
      stretchActive ||
      bobaActive ||
      groomActive ||
      boxActive ||
      juggleActive ||
      grooveActive ||
      giftNudgeActive ||
      deliveryActive;
    const wantIdle = paw.mode === 'idle' && !customPawActive ? 1 : 0;
    const wantCurl = paw.mode === 'curled' && !customPawActive ? 1 : 0;
    const blendRate = 1 - Math.exp(-20 * dt);
    paw.idleWeight += (wantIdle - paw.idleWeight) * blendRate;
    paw.curlWeight += (wantCurl - paw.curlWeight) * blendRate;

    // Unconditionally stable, framerate-independent tracking (ZERO Euler spring overshoot at any FPS!)
    const followRate =
      (paw.mode === 'poke' ? 42 : paw.mode === 'mouse' ? 32 : paw.mode === 'swat' ? 34 : paw.mode === 'hold' ? 26 : 22) *
      (1 + this.annoyAmount * 0.6);
    const follow = 1 - Math.exp(-followRate * dt);
    paw.pos.x += (paw.target.x - paw.pos.x) * follow;
    paw.pos.y += (paw.target.y - paw.pos.y) * follow;
    paw.vel.x = 0;
    paw.vel.y = 0;

    // Hard guarantee: while poking a key, paw tip stays strictly on top of the keyboard surface
    if (paw.mode === 'poke') {
      const clamped = this.clampToKeyboardSurface(paw.pos);
      if (clamped.y < paw.pos.y || Math.abs(clamped.x - paw.pos.x) > 0.01) {
        paw.pos.x = clamped.x;
        paw.pos.y = Math.min(paw.pos.y, clamped.y);
      }
    }

    paw.impactSquash = Math.max(0, paw.impactSquash - dt * 7.5);

    for (const s of paw.smears) {
      s.alpha -= dt * 3.8;
    }
    paw.smears = paw.smears.filter((s) => s.alpha > 0.02);
  }

  // ---- High-fidelity true-scale rendering ----

  private render(): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.clearRect(0, 0, cw, ch);

    ctx.save();
    const vt = this.getViewTransform();
    ctx.translate(vt.ox, vt.oy);
    ctx.scale(vt.s, vt.s);

    const breath = Math.sin(this.breathPhase) * (1 + this.sleepyAmount * 0.25);
    const purrShift = this.squintAmount > 0.4 ? Math.sin(this.elapsed * 22) * 0.45 * this.squintAmount : 0;

    if (this.catBreed === 'dafeiyu') {
      const now = performance.now();
      const layout = this.buildDaFeiYuLayout();
      this.dafeiyu.renderBody(ctx, now, layout);
      this.drawMiniMouse(ctx);
      this.drawKeyboard(ctx);
      this.dafeiyu.renderForeground(ctx, this.lastDt, now, layout);
      if (this.showKeyBubbles && !this.privacyMode) {
        this.drawKeyBubbles(ctx);
        this.drawMouseBadges(ctx);
      }
      this.drawRewardPopups(ctx);
      this.drawTrashLayer(ctx, false);
      this.drawTrashLayer(ctx, true);
      this.drawLanTransferEffects(ctx);
      this.drawCritterLayer(ctx);
      ctx.restore();
      return;
    }

    const boxState = this.getBoxAnimState();
    const boxClip = boxState?.clipBottomY ?? null;
    const boxTopClipY = this.catTopY + this.catHeight + 10 - 88 + 3;
    const boxLeftClipX = this.catCenterX - 74;
    const boxRightClipX = this.catCenterX + 74;
    const applyBoxClip = () => {
      if (boxClip === null) return;
      ctx.beginPath();
      // Full open air above box rim; strictly bounded inside box walls below box rim; zero pixels below box floor!
      ctx.moveTo(-500, -500);
      ctx.lineTo(1600, -500);
      ctx.lineTo(1600, boxTopClipY);
      ctx.lineTo(boxRightClipX, boxTopClipY);
      ctx.lineTo(boxRightClipX, boxClip);
      ctx.lineTo(boxLeftClipX, boxClip);
      ctx.lineTo(boxLeftClipX, boxTopClipY);
      ctx.lineTo(-500, boxTopClipY);
      ctx.closePath();
      ctx.clip();
    };
    const hidePawsInBox =
      boxState !== null && boxState.eg >= 1.32 && boxState.eg < 5.05;

    // Layer 1: Thick plush expressive tail (clipped cleanly inside box walls & floor when in parcel box!)
    if (boxClip !== null) {
      ctx.save();
      applyBoxClip();
      this.drawTail(ctx);
      ctx.restore();
    } else {
      this.drawTail(ctx);
    }

    // Layer 2: Mini mouse, 65% mechanical keyboard & cat's left-hand desk prop
    this.drawMiniMouse(ctx);
    this.drawKeyboard(ctx);
    this.drawDeskProp(ctx);

    // Layer 2.5: trash can still emerging from behind the cat's back
    this.drawTrashLayer(ctx, false);

    // Layer 2.8: Back interior opening of parcel box (behind diving/peeking cat!)
    this.drawActionOverlay(ctx, 'back');

    // Layer 3: Exact measured spine-deformable cat silhouette (clipped cleanly inside box walls & floor!)
    if (boxClip !== null) {
      ctx.save();
      applyBoxClip();
      this.drawCatBody(ctx, breath, purrShift);
      ctx.restore();
    } else {
      this.drawCatBody(ctx, breath, purrShift);
    }

    // Layer 3.5: trash can handed out in front (paw grips its rim next)
    this.drawTrashLayer(ctx, true);

    // Layer 3.8: Strike picket sign & action props held behind paws (boba cup!)
    this.drawStrikeOverlay(ctx, 'behind-paw');
    this.drawActionOverlay(ctx, 'behind-paw');

    // Layer 4: True-scale velvety cat paws (tucked completely inside box while hiding/peeking!)
    if (!hidePawsInBox) {
      if (boxClip !== null) {
        ctx.save();
        applyBoxClip();
        this.drawPaw(ctx, this.leftPaw, breath);
        this.drawPaw(ctx, this.rightPaw, breath);
        ctx.restore();
      } else {
        this.drawPaw(ctx, this.leftPaw, breath);
        this.drawPaw(ctx, this.rightPaw, breath);
      }
    }

    // Layer 4.2: Strike foreground standee & action foreground props (yarn ball, offered ribbon fish, sparkles!)
    this.drawStrikeOverlay(ctx, 'front');
    this.drawActionOverlay(ctx, 'front');

    // Layer 4.5: Mood overlays (floating music notes / anger mark / frustrated typing sparks)
    this.drawMoodEffects(ctx, breath);
    this.drawRewardPopups(ctx);

    // Layer 5: Organic bouncing 3D keycap bubbles & crisp mouse click badges
    if (this.showKeyBubbles && !this.privacyMode) {
      this.drawKeyBubbles(ctx);
      this.drawMouseBadges(ctx);
    }

    // Layer 6: paper sheets falling into the can, LAN transfer effects & the flying critter toy
    this.drawTrashFx(ctx);
    this.drawLanTransferEffects(ctx);
    this.drawCritterLayer(ctx);

    ctx.restore();
  }

  private drawTail(ctx: CanvasRenderingContext2D): void {
    // Exact ORIG 0.3s tail: leaves hip slightly higher, flat horizontal start curving cleanly up into a soft horizontal S-hook!
    // When annoyed/impatient, cats lash their tail in a snappy traveling S-wave from base to tip.
    // Every mood has its own tail language (plus random idle swishes so a still cat never looks frozen).
    const t = this.elapsed;
    const gentleDrift = Math.sin(t * 0.9) * 1.4;
    const annoy = this.annoyAmount;
    const calm = Math.max(0, 1 - annoy);
    const lash = (p: number) => Math.tanh(Math.sin(p) * 1.55) / Math.tanh(1.55);
    const w1 = annoy > 0.01 ? lash(this.tailWagPhase) * annoy : 0;
    const w2 = annoy > 0.01 ? lash(this.tailWagPhase - 0.65) * annoy : 0;
    const w3 = annoy > 0.01 ? lash(this.tailWagPhase - 1.25) * annoy : 0;

    // Happy: tail held high with a fast little tip quiver.
    const happy = this.happyAmount * calm;
    // Relaxed (music): slow, broad, beat-like sway.
    const relax = this.relaxAmount * calm * (1 - happy);
    // Curious: raised question-mark hook with a thoughtful tip twitch.
    const curious = this.curiousAmount * calm;
    // Sleepy: tail lowered and almost still.
    const sleepy = this.sleepyAmount * calm;
    // Hunting a flying critter: low tail with a twitchy, excited tip.
    const hunt = this.critterHunt * calm;
    // Idle swish: a decaying traveling wave triggered every few seconds.
    const fl = this.tailFlick;
    const flickWave = fl > 0.001 ? Math.sin((1 - fl) * Math.PI * 3.2) * fl * this.tailFlickSign * calm : 0;
    const flickWaveLag = fl > 0.001 ? Math.sin((1 - fl) * Math.PI * 3.2 - 0.9) * fl * this.tailFlickSign * calm : 0;

    const relaxSway = Math.sin(t * 2.2);
    const relaxSwayLag = Math.sin(t * 2.2 - 0.7);
    const happyQuiver = Math.sin(t * 19) * 2.4 + Math.sin(t * 3.1) * 3;
    const curiousTwitch = Math.sin(t * 4.6) * Math.max(0, Math.sin(t * 1.3)) * 5;
    const huntTwitch = Math.sin(t * 13) * 4 + Math.sin(t * 5.7) * 3;
    const sleepySway = Math.sin(t * 0.7) * 3;

    // Context-aware tail choreography across all exclusive actions!
    let actMidX = 0;
    let actMidY = 0;
    let actEndX = 0;
    let actEndY = 0;
    if (!this.privacyMode && this.catBreed !== 'dafeiyu') {
      if (this.isStriking()) {
        // Sassy, indignant protest tail thump ("啪嗒、啪嗒")
        const thump = Math.sin(t * 7.2);
        const thumpLag = Math.sin(t * 7.2 - 0.75);
        actMidX += thumpLag * 14;
        actMidY += thumpLag * 22 - 8;
        actEndX += thump * 24 - 8;
        actEndY += thump * 32 - 10;
      } else if (this.winkTimer > 0) {
        // Playful high "?" hook with a double tip-wag!
        const wp = 1 - Math.min(1, this.winkTimer / 1.6);
        const env = Math.sin(wp * Math.PI);
        const wag = Math.sin(wp * Math.PI * 5) * 14 * env;
        actMidY -= 18 * env;
        actEndX += wag - 14 * env;
        actEndY -= 26 * env;
      } else if (this.stretchTimer > 0) {
        // Classic feline stretch: tail rises stiffly skyward & quivers at the peak!
        const sp = Math.sin(Math.min(1, this.stretchTimer / 2.3) * Math.PI);
        const quiver = sp > 0.6 ? Math.sin(t * 32) * 3.5 * sp : 0;
        actMidX -= 8 * sp;
        actMidY -= 26 * sp;
        actEndX += quiver - 18 * sp;
        actEndY -= 38 * sp;
      } else if (this.bobaTimer > 0) {
        // Blissful figure-8 sipping tail sway
        const beg = 3.8 - this.bobaTimer;
        const env = beg < 0.25 ? beg / 0.25 : beg > 3.5 ? (3.8 - beg) / 0.3 : 1;
        actMidX += Math.sin(beg * 5.2 - 0.6) * 11 * env;
        actMidY -= 12 * env;
        actEndX += Math.sin(beg * 5.2) * 20 * env - 6 * env;
        actEndY += (Math.cos(beg * 10.4) * 8 - 18) * env;
      } else if (this.groomTimer > 0) {
        // Calm rhythmic tip curl while washing face
        const geg = 3.2 - this.groomTimer;
        const env = Math.sin(Math.min(1, geg / 3.2) * Math.PI);
        actMidX += Math.sin(geg * 4.2 - 0.5) * 7 * env;
        actEndX += Math.sin(geg * 4.2) * 16 * env;
        actEndY += Math.cos(geg * 4.2) * 10 * env;
      } else if (this.juggleTimer > 0) {
        // Dynamic counterbalance tail swinging with each yarn-ball volley!
        const jeg = 4.0 - this.juggleTimer;
        const env = jeg < 0.25 ? jeg / 0.25 : jeg > 3.7 ? (4.0 - jeg) / 0.3 : 1;
        const swing = Math.sin(((jeg - 0.15) / 0.72) * Math.PI * 2);
        actMidX += swing * 14 * env;
        actMidY -= 14 * env;
        actEndX += swing * 26 * env - 8 * env;
        actEndY += (Math.abs(swing) * 12 - 22) * env;
      } else if (this.grooveTimer > 0) {
        // Big wide-amplitude disco beat tail dance!
        const geg = 4.2 - this.grooveTimer;
        const env = geg < 0.25 ? geg / 0.25 : geg > 3.8 ? (4.2 - geg) / 0.4 : 1;
        const beat = geg * Math.PI * 4.5;
        actMidX += Math.sin(beat - 0.65) * 18 * env;
        actMidY += (Math.cos(beat - 0.65) * 14 - 14) * env;
        actEndX += Math.sin(beat) * 30 * env - 6 * env;
        actEndY += (Math.cos(beat) * 22 - 20) * env;
      } else if (this.giftTimer > 0) {
        // Excited high-held puppy-cat rapid tail wag while offering dried fish!
        const geg = 4.2 - this.giftTimer;
        const env = geg > 3.85 ? (4.2 - geg) / 0.35 : 1;
        const fastWag = Math.sin(geg * 16);
        actMidX += fastWag * 10 * env - 6 * env;
        actMidY -= 22 * env;
        actEndX += fastWag * 22 * env - 14 * env;
        actEndY += (Math.cos(geg * 16) * 8 - 32) * env;
      } else if (this.deliveryTimer > 0) {
        const deg = this.deliveryDuration - this.deliveryTimer;
        if (deg < 0.75) {
          // Surprise exclamation-mark tail pop with electric tip vibration!
          const quiv = Math.sin(deg * 38) * 9;
          actMidX -= 10;
          actMidY -= 30;
          actEndX += quiv - 16;
          actEndY -= 44;
        } else {
          // Big energetic joyful wagging tail while hugging & signing the parcel!
          const env = deg > 4.65 ? Math.max(0, (this.deliveryDuration - deg) / 0.55) : 1;
          const wag = Math.sin(deg * 15.5);
          const wagLag = Math.sin(deg * 15.5 - 0.6);
          actMidX += wagLag * 16 * env - 4 * env;
          actMidY -= 24 * env;
          actEndX += wag * 32 * env - 8 * env;
          actEndY += (Math.cos(deg * 31) * 10 - 34) * env;
        }
      } else if (this.incomingTransferTimer > 0) {
        // High curious "?" tail hook with brisk tip twitch while parcel is arriving
        actMidY -= 18;
        actEndX += Math.sin(t * 18) * 10 - 12;
        actEndY -= 26;
      } else if (this.boxTimer > 0) {
        const beg = 6.4 - this.boxTimer;
        if (beg < 0.90) {
          // Spot box & crouch: high curious hook + rapid pre-pounce tip quiver!
          const quiver = Math.sin(beg * 28) * 6;
          actMidY -= 18;
          actEndX += quiver - 16;
          actEndY -= 26;
        } else if (beg < 1.62) {
          // Diving into box: tail streams sharply upward behind the diving cat!
          actMidX -= 22;
          actMidY -= 36;
          actEndX -= 38;
          actEndY -= 56;
        } else if (beg >= 5.05) {
          // Celebratory leap out of box: joyful rapid tail wag!
          const env = beg > 6.0 ? (6.4 - beg) / 0.4 : 1;
          const wag = Math.sin(beg * 18) * 22 * env;
          actMidY -= 20 * env;
          actEndX += wag - 10 * env;
          actEndY -= 28 * env;
        }
      }
    }

    const hipRight = this.spinePoint(0.84, 0);

    const startX = hipRight.x + 56;
    const startY = hipRight.y - 2;
    const cp1X = startX + 34 - annoy * 4 + w1 * 8 + flickWaveLag * 5 + relaxSwayLag * relax * 5 + actMidX * 0.45;
    const cp1Y =
      startY + 4 + gentleDrift * 0.25 + w1 * 18 - happy * 8 + sleepy * 6 + flickWaveLag * 6 + actMidY * 0.4;
    const cp2X =
      startX + 38 + w2 * 20 + relaxSwayLag * relax * 11 + flickWaveLag * 10 - happy * 6 - curious * 4 + actMidX;
    const cp2Y =
      startY - 34 + gentleDrift * 0.45 - annoy * 10 + w2 * 34 - happy * 22 - curious * 16 + sleepy * 22 +
      hunt * 10 + flickWave * 8 + actMidY;
    const endX =
      startX + 70 + gentleDrift * 0.35 - annoy * 6 + w3 * 26 + relaxSway * relax * 18 + flickWave * 18 +
      happy * (happyQuiver - 10) + curious * (curiousTwitch - 22) + sleepy * (8 + sleepySway) + hunt * (huntTwitch + 6) + actEndX;
    const endY =
      startY - 35 + gentleDrift - annoy * 14 + w3 * 44 + Math.cos(t * 2.2) * relax * 6 - happy * 30 -
      curious * 16 + sleepy * 30 + hunt * 18 + flickWave * 12 + actEndY;
    const tipAngle = Math.atan2(endY - cp2Y, endX - cp2X);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (this.customSkin) {
      const s = this.customSkin;
      const tailW = s.tailFluffy ? 20.0 : 16.0;
      if (s.outlineColor) {
        ctx.shadowColor = 'rgba(30, 32, 40, 0.22)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1.5;
        ctx.strokeStyle = s.outlineColor;
        ctx.lineWidth = tailW + 3.4;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      } else {
        ctx.shadowColor = 'rgba(18, 17, 18, 0.42)';
        ctx.shadowBlur = 1.6;
      }

      const tailGrad = ctx.createLinearGradient(startX, startY, endX, endY);
      if (s.fx === 'aurora') {
        const phase = (Math.sin(this.elapsed * 2.1) + 1) * 0.5;
        tailGrad.addColorStop(0.0, s.tailColor);
        tailGrad.addColorStop(0.25 + phase * 0.4, '#00f5d4');
        tailGrad.addColorStop(1.0, '#ff4dff');
      } else if (s.fx === 'starry') {
        tailGrad.addColorStop(0.0, s.tailColor);
        tailGrad.addColorStop(0.55, '#3b2878');
        tailGrad.addColorStop(1.0, s.tailTipColor);
      } else {
        tailGrad.addColorStop(0.0, s.tailColor);
        tailGrad.addColorStop(1.0, s.tailTipColor);
      }
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = tailW;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
      ctx.stroke();

      if (s.tailFluffy) {
        ctx.fillStyle = s.tailTipColor;
        ctx.beginPath();
        ctx.ellipse(endX + 1, endY, 11.8, 10.2, tipAngle, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cute tabby tail rings when tailStripes is enabled!
      if (s.tailStripes && (s.stripeColor || s.tailTipColor)) {
        const ringColor = s.stripeColor || s.tailTipColor;
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 3.2;
        ctx.shadowBlur = 0;
        for (const t of [0.24, 0.44, 0.64, 0.82]) {
          const mt = 1 - t;
          const bx =
            mt * mt * mt * startX +
            3 * mt * mt * t * cp1X +
            3 * mt * t * t * cp2X +
            t * t * t * endX;
          const by =
            mt * mt * mt * startY +
            3 * mt * mt * t * cp1Y +
            3 * mt * t * t * cp2Y +
            t * t * t * endY;
          const tx =
            3 * mt * mt * (cp1X - startX) +
            6 * mt * t * (cp2X - cp1X) +
            3 * t * t * (endX - cp2X);
          const ty =
            3 * mt * mt * (cp1Y - startY) +
            6 * mt * t * (cp2Y - cp1Y) +
            3 * t * t * (endY - cp2Y);
          const tLen = Math.max(1, Math.hypot(tx, ty));
          const nx = (-ty / tLen) * (tailW * 0.42);
          const ny = (tx / tLen) * (tailW * 0.42);
          ctx.beginPath();
          ctx.moveTo(bx - nx, by - ny);
          ctx.lineTo(bx + nx, by + ny);
          ctx.stroke();
        }
      }

      ctx.restore();
      return;
    }

    if (this.catBreed === 'ragdoll') {
      // Plush bushy warm cocoa-taupe Ragdoll plume tail matching the real cat photo!
      ctx.shadowColor = 'rgba(48, 38, 30, 0.22)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.5;
      ctx.strokeStyle = '#4e4239';
      ctx.lineWidth = 23.5;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      const tailGrad = ctx.createLinearGradient(startX, startY, endX, endY);
      tailGrad.addColorStop(0.0, '#8d7e6f');
      tailGrad.addColorStop(0.5, '#726356');
      tailGrad.addColorStop(1.0, '#584b40');
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = 20.2;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
      ctx.stroke();

      // Bushy warm cocoa-taupe plume tip puff
      ctx.fillStyle = '#584b40';
      ctx.beginPath();
      ctx.ellipse(endX + 1, endY, 12.2, 10.6, tipAngle, 0, Math.PI * 2);
      ctx.fill();

      // Soft warm creamy sheen along upper fluff curve
      ctx.strokeStyle = 'rgba(246, 240, 232, 0.26)';
      ctx.lineWidth = 5.0;
      ctx.beginPath();
      ctx.moveTo(startX + 4, startY - 4);
      ctx.bezierCurveTo(cp1X - 2, cp1Y - 4, cp2X - 3, cp2Y - 4, endX - 3, endY - 4);
      ctx.stroke();
    } else {
      ctx.shadowColor = 'rgba(18, 17, 18, 0.45)';
      ctx.shadowBlur = 1.6;
      ctx.strokeStyle = '#141314';
      ctx.lineWidth = 16.0;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawCatBody(ctx: CanvasRenderingContext2D, breath: number, purrShift: number): void {
    if (this.customSkin) {
      this.drawCustomCatBody(ctx, this.customSkin, breath, purrShift);
      return;
    }
    const isRagdoll = this.catBreed === 'ragdoll';
    const catBlack = '#141314';
    const inkOutline = '#5d5148';

    // Evaluate measured left & right silhouette points deformed by flexible cat spine + unified head tilt!
    const leftPts: Vec2[] = [];
    const rightPts: Vec2[] = [];
    const bellySwell = 1 + this.typingHunch * 0.04;
    const headCenter = this.spinePoint(0.24, breath);
    const hcx = headCenter.x + purrShift;
    const hcy = headCenter.y;

    for (const slice of BODY_SLICES) {
      const sp = this.spinePoint(slice.t, breath);
      const widen = slice.t > 0.45 ? bellySwell : 1;
      const hw = slice.hw * widen;

      if (slice.t <= 0.38) {
        const tiltW = slice.t <= 0.30 ? 1.0 : (0.42 - slice.t) / 0.12;
        const ang = this.headTilt * tiltW;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const relY = sp.y - hcy;
        const lx0 = sp.x + purrShift - hw - hcx;
        const rx0 = sp.x + purrShift + hw - hcx;
        leftPts.push({
          x: hcx + lx0 * cosA - relY * sinA,
          y: hcy + lx0 * sinA + relY * cosA,
        });
        rightPts.push({
          x: hcx + rx0 * cosA - relY * sinA,
          y: hcy + rx0 * sinA + relY * cosA,
        });
      } else {
        leftPts.push({ x: sp.x + purrShift - hw, y: sp.y });
        rightPts.push({ x: sp.x + purrShift + hw, y: sp.y });
      }
    }

    const crownRelY = this.spinePoint(0.11, breath).y - hcy;
    const crownPt = {
      x: hcx - crownRelY * Math.sin(this.headTilt),
      y: hcy + crownRelY * Math.cos(this.headTilt),
    };
    const basePt = this.spinePoint(1.0, breath);

    ctx.save();
    if (isRagdoll) {
      ctx.shadowColor = 'rgba(26, 30, 40, 0.24)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;
    } else {
      ctx.shadowColor = 'rgba(18, 17, 18, 0.42)';
      ctx.shadowBlur = 1.6;
    }

    // 1) Cute rounded grounded hind paws peeking out when front paws lift (matches 8.3s, 10.6s, 13.2s, 31.0s!)
    const anyFrontLifted = this.leftPaw.idleWeight < 0.7 || this.rightPaw.idleWeight < 0.7;
    if (anyFrontLifted) {
      ctx.fillStyle = isRagdoll ? '#f7f5f0' : catBlack;
      ctx.strokeStyle = inkOutline;
      ctx.lineWidth = 1.9;
      for (const [fx, fy, rx, ry] of [
        [basePt.x - 42, basePt.y - 3, 14.5, 11.5],
        [basePt.x + 32, basePt.y - 1, 15.0, 11.5],
      ]) {
        ctx.beginPath();
        ctx.ellipse(fx, fy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        if (isRagdoll) {
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 2) Build exact smooth spline through measured silhouette slices (left top -> right top -> right down -> bottom -> left up)!
    const traceBodyPath = () => {
      ctx.beginPath();
      const crownCos = Math.cos(this.headTilt);
      const crownSin = Math.sin(this.headTilt);
      ctx.moveTo(leftPts[0].x + 14 * crownCos + 6 * crownSin, leftPts[0].y + 14 * crownSin - 6 * crownCos);
      ctx.quadraticCurveTo(crownPt.x, crownPt.y - 2, rightPts[0].x - 14 * crownCos + 6 * crownSin, rightPts[0].y - 14 * crownSin - 6 * crownCos);

      ctx.lineTo(rightPts[0].x, rightPts[0].y);
      for (let i = 0; i < rightPts.length - 1; i++) {
        const p0 = rightPts[i];
        const p1 = rightPts[i + 1];
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5;
        ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
      }
      const lastR = rightPts[rightPts.length - 1];
      ctx.lineTo(lastR.x, lastR.y);

      const lastL = leftPts[leftPts.length - 1];
      ctx.quadraticCurveTo(basePt.x + purrShift, basePt.y + 6, lastL.x, lastL.y);

      for (let i = leftPts.length - 1; i > 0; i--) {
        const p0 = leftPts[i];
        const p1 = leftPts[i - 1];
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5;
        ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
      }
      ctx.lineTo(leftPts[0].x, leftPts[0].y);
      ctx.closePath();
    };

    traceBodyPath();
    if (isRagdoll) {
      // Warm creamy ivory base coat matching the real fluffy Ragdoll photo!
      const furGrad = ctx.createRadialGradient(hcx, hcy + 68, 18, basePt.x, basePt.y - 60, 148);
      furGrad.addColorStop(0.0, '#fbf9f3');
      furGrad.addColorStop(0.68, '#f4f0e6');
      furGrad.addColorStop(1.0, '#e8e2d6');
      ctx.fillStyle = furGrad;
      ctx.fill();

      // Paint custom warm milk-tea taupe Ragdoll markings clipped cleanly inside the body silhouette!
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.clip();

      // 2a) Plush warm taupe-brown lower flanks / hips wrapping around both outer thighs (matches photo!)
      const midTorso = this.spinePoint(0.72, breath);
      for (const sgn of [-1, 1]) {
        const flankGrad = ctx.createRadialGradient(
          midTorso.x + purrShift + sgn * 70,
          midTorso.y + 8,
          14,
          midTorso.x + purrShift + sgn * 50,
          midTorso.y + 10,
          72,
        );
        flankGrad.addColorStop(0.0, 'rgba(130, 115, 100, 0.78)');
        flankGrad.addColorStop(0.50, 'rgba(156, 141, 126, 0.45)');
        flankGrad.addColorStop(0.82, 'rgba(178, 165, 150, 0.14)');
        flankGrad.addColorStop(1.0, 'rgba(190, 178, 164, 0.0)');
        ctx.fillStyle = flankGrad;
        ctx.beginPath();
        ctx.ellipse(midTorso.x + purrShift + sgn * 60, midTorso.y + 8, 52, 84, sgn * -0.14, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2b) Subtle fluffy creamy-white chest lion-mane fur tufts under chin
      const neckSp = this.spinePoint(0.47, breath);
      ctx.strokeStyle = 'rgba(182, 170, 156, 0.36)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(neckSp.x + purrShift, neckSp.y - 2, 34, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(neckSp.x + purrShift - 16, neckSp.y + 18, 14, 0.18 * Math.PI, 0.72 * Math.PI);
      ctx.arc(neckSp.x + purrShift + 16, neckSp.y + 18, 14, 0.28 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();

      // 2c) Custom warm milk-tea taupe crown cap & wide fluffy creamy-white blaze (1:1 match to user's real Ragdoll photos!)
      ctx.save();
      ctx.translate(hcx, hcy);
      ctx.rotate(this.headTilt);

      const maskShift = this.faceTurnX * 0.72;
      // Rich warm latte-taupe head mask covering crown, ears base, temples & outer cheeks
      const capGrad = ctx.createLinearGradient(0, -40, 0, 22);
      capGrad.addColorStop(0.0, '#8d7d6e');
      capGrad.addColorStop(0.42, '#9e8e7f');
      capGrad.addColorStop(0.84, '#b3a495');
      capGrad.addColorStop(1.0, 'rgba(186, 173, 158, 0.14)');

      ctx.fillStyle = capGrad;
      ctx.shadowColor = 'rgba(138, 122, 108, 0.45)';
      ctx.shadowBlur = 4.8;

      // Full warm milk-tea head mask curving around outer eyes & cheeks, opening into a wide soft fluffy white blaze!
      ctx.beginPath();
      ctx.moveTo(-74, -44);
      ctx.lineTo(74, -44);
      ctx.lineTo(70, 20);
      ctx.quadraticCurveTo(maskShift + 42, 18, maskShift + 26, 9);
      ctx.quadraticCurveTo(maskShift + 17, 0, maskShift + 13.5, -13);
      // Soft wide fluffy dome peak of the creamy-white blaze between the brows (warm latte bridge stays connected across forehead!)
      ctx.quadraticCurveTo(maskShift + 7, -21.5, maskShift, -22.5);
      ctx.quadraticCurveTo(maskShift - 7, -21.5, maskShift - 13.5, -13);
      ctx.quadraticCurveTo(maskShift - 17, 0, maskShift - 26, 9);
      ctx.quadraticCurveTo(maskShift - 42, 18, -70, 20);
      ctx.closePath();
      ctx.fill();

      // Lighter warm champagne-beige soft forehead bridge highlight right between the ears (exact match to close-up photo!)
      ctx.shadowBlur = 5.5;
      ctx.fillStyle = 'rgba(208, 194, 176, 0.58)';
      ctx.beginPath();
      ctx.ellipse(maskShift, -32, 18, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deeper warm taupe-brown shading along outer temples below both ears
      ctx.fillStyle = 'rgba(116, 100, 86, 0.40)';
      ctx.beginPath();
      ctx.ellipse(-44 + maskShift * 0.4, -10, 21, 22, -0.18, 0, Math.PI * 2);
      ctx.ellipse(44 + maskShift * 0.4, -10, 21, 22, 0.18, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore(); // end mask head-space
      this.drawNeckwearWrap(ctx, leftPts[3], rightPts[3], leftPts[4], rightPts[4]);
      ctx.restore(); // end body clip

      // Clean refined soft warm-brown body outline so creamy fur pops crisply on BOTH light & dark wallpapers!
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      traceBodyPath();
      ctx.strokeStyle = inkOutline;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = catBlack;
      ctx.fill();
      if (this.equippedNeckwear && this.equippedNeckwear !== 'none') {
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        traceBodyPath();
        ctx.clip();
        this.drawNeckwearWrap(ctx, leftPts[3], rightPts[3], leftPts[4], rightPts[4]);
        ctx.restore();
      }
    }

    // 3) Compact plush rounded cat ears matching ORIG 0.3s exact height (shorter & cuter, no tall rabbit ears!)
    ctx.save();
    ctx.translate(hcx, hcy);
    ctx.rotate(this.headTilt);

    const drawOneEar = (sideSign: -1 | 1) => {
      const ear = this.getEarPose(sideSign);
      ctx.save();
      ctx.translate(ear.x, ear.y);
      ctx.rotate(ear.rot);
      ctx.scale(ear.scaleX, ear.scaleY);
      const tb = ear.tipBend;

      const earPath = () => {
        ctx.beginPath();
        ctx.moveTo(sideSign * 19, 20);
        ctx.bezierCurveTo(sideSign * 19, -8, sideSign * 12 + tb * 0.5, -23, sideSign * 3 + tb, -21);
        ctx.bezierCurveTo(sideSign * -8 + tb * 0.4, -18, sideSign * -16, -6, sideSign * -21, 8);
        ctx.closePath();
      };

      if (isRagdoll) {
        // Rich dark espresso-taupe ear rims fading to soft warm latte base (1:1 match to user's real cat!)
        const earGrad = ctx.createLinearGradient(0, -23, 0, 18);
        earGrad.addColorStop(0.0, '#463b33');
        earGrad.addColorStop(0.42, '#625449');
        earGrad.addColorStop(0.82, '#8b7c6e');
        earGrad.addColorStop(1.0, '#9c8d7e');
        ctx.fillStyle = earGrad;
        earPath();
        ctx.fill();

        // Stroke outer ear rim cleanly (open at bottom skull merge so there is zero seam line!)
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = '#473c34';
        ctx.lineWidth = 1.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sideSign * 19, 17);
        ctx.bezierCurveTo(sideSign * 19, -8, sideSign * 12 + tb * 0.5, -23, sideSign * 3 + tb, -21);
        ctx.bezierCurveTo(sideSign * -8 + tb * 0.4, -18, sideSign * -16, -6, sideSign * -19, 5);
        ctx.stroke();

        // Soft warm dusty-blush cream inner ear
        ctx.fillStyle = '#dec4be';
        ctx.beginPath();
        ctx.moveTo(sideSign * 11, 10);
        ctx.bezierCurveTo(sideSign * 11, -3, sideSign * 7 + tb * 0.35, -13, sideSign * 2 + tb * 0.6, -11);
        ctx.bezierCurveTo(sideSign * -4 + tb * 0.25, -9, sideSign * -9, -1, sideSign * -10, 8);
        ctx.closePath();
        ctx.fill();

        // Fluffy creamy-white Ragdoll ear furnishings
        ctx.strokeStyle = 'rgba(252, 249, 242, 0.90)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sideSign * -7, 6);
        ctx.quadraticCurveTo(sideSign * -1, 3, sideSign * 5, 6);
        ctx.moveTo(sideSign * -4, 10);
        ctx.quadraticCurveTo(sideSign * 2, 7.5, sideSign * 8, 10);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = catBlack;
        earPath();
        ctx.fill();
      }
      ctx.restore();
    };

    drawOneEar(-1);
    drawOneEar(1);

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    const wShift = this.faceTurnX * 0.72;

    // Mood: rosy cheeks when relaxed by music, furrowed brows when stuck typing too long.
    this.drawMoodBlush(ctx, wShift, isRagdoll ? '#f492a6' : '#ff8fa3');

    // 4) Ragdoll rosy petting blush + adorable tiny pink nose & gentle kitten smile!
    if (isRagdoll) {
      if (this.squintAmount > 0.12) {
        ctx.fillStyle = `rgba(244, 146, 166, ${(0.42 * this.squintAmount).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(wShift - 30, 13, 8.5, 4.6, -0.08, 0, Math.PI * 2);
        ctx.ellipse(wShift + 30, 13, 8.5, 4.6, 0.08, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cute rosy-pink Ragdoll nose centered neatly inside the snow-white inverted-V blaze
      ctx.fillStyle = '#ee8e9e';
      ctx.beginPath();
      ctx.moveTo(wShift - 4.1, 9.6);
      ctx.quadraticCurveTo(wShift, 8.5, wShift + 4.1, 9.6);
      ctx.quadraticCurveTo(wShift + 3.2, 13.8, wShift, 14.3);
      ctx.quadraticCurveTo(wShift - 3.2, 13.8, wShift - 4.1, 9.6);
      ctx.closePath();
      ctx.fill();

      // Delicate cute kitten "w" mouth
      ctx.strokeStyle = 'rgba(72, 77, 92, 0.80)';
      ctx.lineWidth = 1.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wShift - 5.8, 16.6);
      ctx.quadraticCurveTo(wShift - 2.9, 19.6, wShift, 16.4);
      ctx.quadraticCurveTo(wShift + 2.9, 19.6, wShift + 5.8, 16.6);
      ctx.stroke();
    }

    // 5) Delicate wispy cheek whiskers adapting to 2.5D head turn
    ctx.strokeStyle = isRagdoll ? 'rgba(98, 86, 76, 0.52)' : 'rgba(205, 208, 214, 0.54)';
    ctx.lineWidth = isRagdoll ? 1.15 : 1.05;
    ctx.lineCap = 'round';
    const leftLen = Math.max(8, 12 - this.faceTurnX * 0.55);
    const rightLen = Math.max(8, 12 + this.faceTurnX * 0.55);
    for (let i = 0; i < 3; i++) {
      const wy = 16 + i * 5.0;
      const slant = 2.0 + i * 1.1;
      ctx.beginPath();
      ctx.moveTo(-34 + wShift, wy);
      ctx.lineTo(-34 + wShift - leftLen, wy + slant);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(34 + wShift, wy);
      ctx.lineTo(34 + wShift + rightLen, wy + slant);
      ctx.stroke();
    }

    // 6) Expressive eyes (lemon-chartreuse for Black Cat / luminous sapphire-blue for Ragdoll!)
    this.drawEyes(ctx, wShift, -1);
    this.drawActionHeadExtras(ctx, wShift, !isRagdoll);
    this.drawAngryBrows(ctx, wShift, isRagdoll ? 'rgba(56, 46, 40, 0.92)' : 'rgba(255, 226, 214, 0.92)');
    this.drawHeadphones(ctx, !isRagdoll, isRagdoll ? '#7ac7ff' : '#d2f244');
    this.drawHeadAccessory(ctx, wShift);

    ctx.restore(); // end head

    this.drawNeckwearPendant(ctx, leftPts[3], rightPts[3], leftPts[4], rightPts[4]);

    ctx.restore();
  }

  private drawEyes(ctx: CanvasRenderingContext2D, cx: number, eyeY: number): void {
    const isRagdoll = this.catBreed === 'ragdoll';
    const blinkVal = this.isBlinking ? 1 - Math.abs(this.blinkProgress - 1) : 0;
    const closedness = Math.max(
      blinkVal,
      this.squintAmount * 0.85,
      this.privacyClose,
      this.sleepyAmount * 0.95,
    );

    // Exact measured eye spacing & size from original 0.3s & 10.6s!
    const eyeXs = [cx - 23.0, cx + 23.0];
    const rx = 14.8 + this.typingHunch * 1.0;
    const ry = 13.4 - this.typingHunch * 0.5;

    for (let idx = 0; idx < 2; idx++) {
      const ex = eyeXs[idx];
      ctx.save();
      ctx.translate(ex, eyeY);

      if (this.privacyClose > 0.45) {
        ctx.strokeStyle = isRagdoll ? '#212533' : '#d4f044';
        ctx.lineWidth = 2.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-13.5, -0.5);
        ctx.quadraticCurveTo(0, 5.2, 13.5, -0.5);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (this.squintAmount > 0.38 && blinkVal < 0.3) {
        if (isRagdoll) {
          // Sleek lazy drooping slits with a subtle crystal-blue underside shimmer!
          ctx.strokeStyle = 'rgba(174, 224, 255, 0.72)';
          ctx.lineWidth = 4.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-12.5, 0.2);
          ctx.quadraticCurveTo(0, 2.2, 12.5, 1.8);
          ctx.stroke();

          ctx.strokeStyle = '#212533';
          ctx.lineWidth = 2.7;
          ctx.beginPath();
          ctx.moveTo(-13.5, -0.5);
          ctx.quadraticCurveTo(0, 1.4, 13.5, 1.2);
          ctx.stroke();
        } else {
          // Exact sleek thin horizontal lazy-slanted lemon-chartreuse slits from user's reference photo (NO grey lid blob!)
          ctx.strokeStyle = '#d4f044';
          ctx.lineWidth = 2.9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-13.5, -0.5);
          ctx.quadraticCurveTo(0, 1.4, 13.5, 1.2);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }

      if (this.winkTimer > 0 && idx === 1 && !this.privacyMode) {
        ctx.strokeStyle = isRagdoll ? '#212533' : '#d4f044';
        ctx.lineWidth = 3.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-12, 2);
        ctx.quadraticCurveTo(0, -8.5, 12, 2);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const deliveryDeg = this.deliveryDuration - this.deliveryTimer;
      const isDeliveryHappyArch =
        this.deliveryTimer > 0 && !this.privacyMode && deliveryDeg >= 1.35 && deliveryDeg < 3.35;
      if (isDeliveryHappyArch) {
        ctx.strokeStyle = isRagdoll ? '#212533' : '#d4f044';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-12.5, 2.2);
        ctx.quadraticCurveTo(0, -10.5, 12.5, 2.2);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const isDeliverySurprise =
        this.deliveryTimer > 0 && !this.privacyMode && deliveryDeg < 1.35;
      const isDeliverySparkle =
        this.deliveryTimer > 0 && !this.privacyMode && deliveryDeg >= 3.35;
      const deliveryWideBonus = isDeliverySurprise
        ? 1.26
        : isDeliverySparkle
          ? 1.14
          : this.incomingTransferTimer > 0 && !this.privacyMode
            ? 1.16
            : 1;
      const effectiveClosedness =
        this.deliveryTimer > 0 && !this.privacyMode ? 0 : closedness;

      const boxBeg = 6.4 - this.boxTimer;
      const boxWideBonus =
        this.boxTimer > 0 && ((boxBeg < 0.90) || (boxBeg >= 2.65 && boxBeg < 5.05)) ? 1.14 : 1;
      const openRy =
        Math.max(1.2, ry * (1 - effectiveClosedness)) *
        (1 - this.relaxAmount * 0.16) *
        (1 - this.annoyAmount * 0.3) *
        (this.groomTimer > 0 ? 0.55 : 1) *
        boxWideBonus *
        deliveryWideBonus *
        (1 + this.curiousAmount * 0.18);
      const curiousTilt = (idx === 0 ? -0.1 : 0.1) * (0.25 + this.typingHunch * 0.75);
      ctx.rotate(curiousTilt);

      if (isRagdoll) {
        // Gentle soulful sky-cerulean Ragdoll eyes (warm & lifelike, matching user's Ragdoll!)
        const irisGrad = ctx.createLinearGradient(0, -openRy, 0, openRy);
        irisGrad.addColorStop(0.0, '#2c5594');
        irisGrad.addColorStop(0.50, '#5a94d6');
        irisGrad.addColorStop(1.0, '#a3d2f2');
        ctx.fillStyle = irisGrad;
      } else {
        ctx.fillStyle = '#d4f044';
      }

      ctx.beginPath();
      ctx.ellipse(0, 0, rx, openRy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.clip();

      if (openRy > 3.2) {
        // Expressive pupil hugging lower rim when looking down at keyboard!
        let px = this.eyeLookX * (1 + this.curiousAmount * 0.35);
        let py = this.eyeLookY * (1 + this.curiousAmount * 0.35);
        if (isDeliverySurprise) {
          // Track the dropping express parcel from above down to chest!
          const dropTrack = Math.min(1, deliveryDeg / 0.55);
          px = 0;
          py = -3.4 + dropTrack * 5.6;
        } else if (isDeliverySparkle) {
          px = Math.sin(deliveryDeg * 5) * 1.4;
          py = 2.0;
        }
        const pupilBoost = isDeliverySurprise ? 1.28 : isDeliverySparkle ? 1.12 : 1;
        const pupilRx = 6.2 * (1 + this.critterHunt * 0.38) * pupilBoost;
        const pupilRy = 8.8 * (1 + this.critterHunt * 0.22) * pupilBoost;

        ctx.fillStyle = isRagdoll ? '#101624' : '#0e0e10';
        ctx.beginPath();
        ctx.ellipse(px, py, pupilRx, pupilRy, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isDeliverySurprise || isDeliverySparkle) {
          // Starry surprised eyes ("✨_✨") with twinkling golden-white 4-point star catchlights!
          const starPulse = 0.85 + 0.25 * Math.sin(this.elapsed * 18 + idx * 1.2);
          this.drawFourPointSparkle(
            ctx,
            px - 2.6,
            py - 2.8,
            4.2 * starPulse,
            '#ffffff',
            0.96,
            '#fde047',
          );
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(px + 3.0, py + 2.8, 1.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (isRagdoll) {
          // Crisp glossy twin starlight catchlights for dreamy Ragdoll doll eyes!
          ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
          ctx.beginPath();
          ctx.arc(px - 3.6, py - 4.0, 2.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.beginPath();
          ctx.arc(px + 3.2, py + 3.2, 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();

      if (isRagdoll && openRy > 2.2) {
        // Delicate velvety eye rim so sapphire iris frames cleanly inside the blue-grey mask
        ctx.strokeStyle = 'rgba(34, 39, 54, 0.85)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, openRy, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private isDynamicBacklitDesk(id: string): boolean {
    return (
      id === 'desk-aurora' ||
      id === 'desk-lava' ||
      id === 'desk-emerald' ||
      id === 'desk-lavender' ||
      id === 'desk-citrus'
    );
  }

  private createFlowingArgbGradient(
    ctx: CanvasRenderingContext2D,
    spanW: number,
    spanH: number,
    themeId: string,
    t: number,
  ): CanvasGradient {
    if (themeId === 'desk-aurora' || themeId === 'desk-lava') {
      // Smooth seamlessly-wrapping diagonal ARGB wave
      const shift = ((t * 0.42) % 1) * spanW * 2;
      const g = ctx.createLinearGradient(-spanW * 1.5 + shift, -spanH, spanW * 0.5 + shift, spanH);
      const stops =
        themeId === 'desk-aurora'
          ? ['#22d3ee', '#818cf8', '#e879f9', '#34d399', '#22d3ee', '#818cf8', '#e879f9', '#34d399', '#22d3ee']
          : ['#fde047', '#f97316', '#f43f5e', '#fbbf24', '#fde047', '#f97316', '#f43f5e', '#fbbf24', '#fde047'];
      for (let i = 0; i < stops.length; i++) {
        g.addColorStop(i / (stops.length - 1), stops[i]);
      }
      return g;
    }
    const breathe = 0.5 + 0.5 * Math.sin(t * 2.2);
    const g = ctx.createLinearGradient(-spanW * 0.5, -spanH * 0.5, spanW * 0.5, spanH * 0.5);
    if (themeId === 'desk-emerald') {
      g.addColorStop(0, '#064e3b');
      g.addColorStop(0.5, breathe > 0.5 ? '#10b981' : '#059669');
      g.addColorStop(1, '#d97706');
    } else if (themeId === 'desk-lavender') {
      g.addColorStop(0, '#3b1d6e');
      g.addColorStop(0.55, '#a855f7');
      g.addColorStop(1, '#f472b6');
    } else {
      g.addColorStop(0, '#fed7aa');
      g.addColorStop(0.5, '#fb923c');
      g.addColorStop(1, '#fde047');
    }
    return g;
  }

  private drawMiniMouse(ctx: CanvasRenderingContext2D): void {
    const mx = this.mouseBaseX + this.mouseOffsetX;
    const my = this.mouseBaseY + this.mouseOffsetY;
    const rx = 18.5;
    const ry = 23.0;
    const lPress = this.mouseLeftPress;
    const rPress = this.mouseRightPress;
    const mPress = Math.max(this.mouseMiddlePress, this.mouseScrollFlash);
    const colors = this.getMouseButtonColors();
    const th = this.deskTheme;
    const isLegendaryDesk = th.id === 'desk-aurora' || th.id === 'desk-lava';
    const isEpicDesk = th.id === 'desk-emerald' || th.id === 'desk-lavender' || th.id === 'desk-citrus';
    const t = this.elapsed;

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-0.06);

    // 1) Soft Multi-Layer Diffused Desk Surface Underglow beneath Mouse (zero dashed lines!)
    if (isLegendaryDesk || isEpicDesk) {
      const argb = this.createFlowingArgbGradient(ctx, rx * 2.4, ry * 2.2, th.id, t);
      const pulse = isLegendaryDesk ? 1.0 : 0.65 + 0.35 * Math.sin(t * 2.2);
      for (const [pad, baseA] of [
        [6.5, 0.11],
        [3.8, 0.19],
        [1.6, 0.28],
      ] as const) {
        ctx.save();
        ctx.globalAlpha *= baseA * pulse;
        ctx.fillStyle = argb;
        ctx.beginPath();
        ctx.ellipse(0, 2.2, rx + pad, ry + pad, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Soft 3D base rim / drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 3.5;
    if (th.underglow && !isLegendaryDesk && !isEpicDesk) {
      ctx.shadowColor = th.underglow;
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
    }
    ctx.fillStyle = th.mouseBase;
    ctx.beginPath();
    ctx.ellipse(0, 1.8, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Main mouse palm shell (rear/palm at TOP closest to cat; split L/R buttons at BOTTOM pointing away from cat)
    const palmGrad = ctx.createLinearGradient(0, -ry, 0, 2);
    palmGrad.addColorStop(0.0, th.mouseShellTop);
    palmGrad.addColorStop(1.0, th.mouseShellBottom);
    ctx.fillStyle = palmGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Clip inside mouse silhouette to render strictly separated Left / Right front button plates!
    const isCatFacing = this.keyboardOrientation === 'cat';
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx - 0.5, ry - 0.5, 0, 0, Math.PI * 2);
    ctx.clip();

    // Orientation-aware button/wheel geometry:
    // - 'cat' (180°): palm at TOP, buttons at BOTTOM, L = +X (inner), R = -X (outer)
    // - 'viewer' (0°): buttons at TOP, palm at BOTTOM, L = -X (left), R = +X (right)
    ctx.save();
    if (!isCatFacing) {
      ctx.scale(-1, -1);
    }

    // Legendary Mouse Recessed Rear-Palm Diffused ARGB Light Strip (like Razer Viper / G Pro X Superlight RGB arc)
    if (isLegendaryDesk) {
      ctx.save();
      ctx.strokeStyle = this.createFlowingArgbGradient(ctx, rx * 2, ry * 2, th.id, t);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.globalAlpha *= 0.85;
      ctx.beginPath();
      ctx.arc(0, -1.5, rx - 3.4, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
      ctx.restore();
    }

    const traceSeam = () => {
      ctx.moveTo(-rx - 2, -0.8);
      ctx.quadraticCurveTo(0, 1.8, rx + 2, -0.8);
    };

    // 1) Left Mouse Button plate (+X half in local coords -> inner-bottom in cat mode, top-left in viewer mode)
    ctx.beginPath();
    ctx.moveTo(0, 0.5);
    ctx.quadraticCurveTo(rx * 0.52, 0.4, rx + 2, -0.8);
    ctx.lineTo(rx + 2, ry + 2);
    ctx.lineTo(0, ry + 2);
    ctx.closePath();
    ctx.fillStyle = lPress > 0.08 ? colors.left : th.mouseButton;
    ctx.fill();
    if (lPress > 0.08) {
      ctx.fillStyle = `rgba(18, 22, 28, ${(0.18 * lPress).toFixed(3)})`;
      ctx.fillRect(0, -1, rx + 2, 3.8);
      ctx.fillRect(0, -1, 2.2, ry + 2);
    }

    // 2) Right Mouse Button plate (-X half in local coords -> outer-bottom in cat mode, top-right in viewer mode)
    ctx.beginPath();
    ctx.moveTo(-rx - 2, -0.8);
    ctx.quadraticCurveTo(-rx * 0.52, 0.4, 0, 0.5);
    ctx.lineTo(0, ry + 2);
    ctx.lineTo(-rx - 2, ry + 2);
    ctx.closePath();
    ctx.fillStyle = rPress > 0.08 ? colors.right : th.mouseButton;
    ctx.fill();
    if (rPress > 0.08) {
      ctx.fillStyle = `rgba(18, 22, 28, ${(0.18 * rPress).toFixed(3)})`;
      ctx.fillRect(-rx - 2, -1, rx + 2, 3.8);
      ctx.fillRect(-2.2, -1, 2.2, ry + 2);
    }

    // Crisp horizontal palm-to-button seam & vertical center L/R split line
    ctx.strokeStyle = th.mouseSeam;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    traceSeam();
    ctx.stroke();

    ctx.strokeStyle = th.mouseSeam;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, 0.6);
    ctx.lineTo(0, ry + 1);
    ctx.stroke();

    // Recessed scroll wheel housing + interactive wheel (Legendary synchronized ARGB scroll wheel!)
    ctx.fillStyle = th.mouseWheelHousing;
    this.roundRect(ctx, -2.5, 4.2, 5.0, 9.4, 2.5);
    ctx.fill();

    ctx.fillStyle =
      mPress > 0.12
        ? colors.middle
        : isLegendaryDesk
          ? this.createFlowingArgbGradient(ctx, 12, 16, th.id, t)
          : th.mouseWheel;
    this.roundRect(ctx, -1.7, 5.0 + this.mouseMiddlePress * 0.8, 3.4, 7.6, 1.7);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-1.0, 8.8 + this.mouseMiddlePress * 0.8);
    ctx.lineTo(1.0, 8.8 + this.mouseMiddlePress * 0.8);
    ctx.stroke();

    ctx.restore(); // end local orientation transform

    // Always draw upright crisp L / R button legends in unobstructed front tips!
    ctx.font = '800 7.6px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lx = isCatFacing ? 7.4 : -7.4;
    const rxLbl = isCatFacing ? -7.4 : 7.4;
    const lyBase = isCatFacing ? 14.0 : -14.0;
    const pressDir = isCatFacing ? 0.9 : -0.9;
    ctx.fillStyle = lPress > 0.12 ? '#14161a' : th.mouseLegend;
    ctx.fillText('L', lx, lyBase + lPress * pressDir);
    ctx.fillStyle = rPress > 0.12 ? '#ffffff' : th.mouseLegend;
    ctx.fillText('R', rxLbl, lyBase + rPress * pressDir);

    ctx.restore(); // end mouse clip

    // Crisp outer silhouette stroke
    ctx.strokeStyle = th.mouseOutline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private ensureKeyboardCache(): HTMLCanvasElement | null {
    const th = this.deskTheme;
    const dynBacklit = this.isDynamicBacklitDesk(th.id);
    const cacheKey = `${this.keyboardLayout}:${this.keyboardOrientation}:${this.kbWidth}x${this.kbHeight}:${th.id}:${dynBacklit ? 'caps' : 'full'}`;
    if (this.kbCacheCanvas && this.kbCacheKey === cacheKey) {
      return this.kbCacheCanvas;
    }

    const layout = getKeyboardLayout(this.keyboardLayout);
    const isCatFacing = this.keyboardOrientation === 'cat';
    const is108 = this.keyboardLayout === '108';
    const padX = 7;
    const padY = 6;
    const innerW = this.kbWidth - padX * 2;
    const innerH = this.kbHeight - padY * 2;
    const topHalfW = (this.kbWidth * 0.955) / 2;
    const botHalfW = (this.kbWidth * 1.035) / 2;
    const halfH = this.kbHeight / 2;

    const margin = 24;
    const logW = Math.ceil(botHalfW * 2) + margin * 2;
    const logH = Math.ceil(this.kbHeight) + margin * 2;
    const supersample = 2.5;

    const offscreen = this.kbCacheCanvas ?? document.createElement('canvas');
    offscreen.width = Math.ceil(logW * supersample);
    offscreen.height = Math.ceil(logH * supersample);
    const octx = offscreen.getContext('2d');
    if (!octx) return null;

    octx.clearRect(0, 0, offscreen.width, offscreen.height);
    octx.save();
    octx.scale(supersample, supersample);
    octx.translate(logW / 2, logH / 2);

    // For non-animated themes, bake chassis + keybed once; for Epic/Legendary backlit themes,
    // bake ONLY the crisp 3D keycaps so the live flowing ARGB switch-plate shines through every seam!
    if (!dynBacklit) {
      octx.save();
      octx.shadowColor = th.underglow ?? 'rgba(0, 0, 0, 0.34)';
      octx.shadowBlur = th.underglow ? 14 : 11;
      octx.shadowOffsetY = th.underglow ? 3 : 5;
      octx.fillStyle = th.caseShadow;
      this.trapezoidPath(octx, topHalfW, botHalfW, -halfH + 3.5, halfH + 5.5, 6.5);
      octx.fill();
      octx.restore();

      octx.fillStyle = th.caseFill;
      octx.strokeStyle = th.caseStroke;
      octx.lineWidth = 1.1;
      this.trapezoidPath(octx, topHalfW, botHalfW, -halfH, halfH, 6.5);
      octx.fill();
      octx.stroke();

      octx.fillStyle = th.keybed;
      this.trapezoidPath(octx, topHalfW - 5, botHalfW - 5, -halfH + 4, halfH - 4, 3.5);
      octx.fill();
    }

    const rowH = innerH / layout.totalRows;
    const unitW = innerW / layout.totalUnits;
    const gap = is108 ? 0.85 : 0.9;

    for (const key of layout.keys) {
      const rY = key.rowY ?? key.row;
      const rSpan = key.rowSpan ?? 1;
      const screenRowTop = isCatFacing ? layout.totalRows - (rY + rSpan) : rY;
      const screenUStart = isCatFacing
        ? layout.totalUnits - (key.uStart + key.uWidth)
        : key.uStart;

      const rowCenterFrac = (screenRowTop + rSpan * 0.5) / layout.totalRows;
      const depthScale = 0.94 + rowCenterFrac * 0.09;

      const rawX = -innerW / 2 + screenUStart * unitW + gap * 0.5;
      const rawW = key.uWidth * unitW - gap;
      const x = rawX * depthScale;
      const w = rawW * depthScale;
      const y = -innerH / 2 + screenRowTop * rowH + gap * 0.5;
      const h = rSpan * rowH - gap - 0.8;

      let topColor = th.keyTop;
      let sideColor = th.keySide;
      if (key.accent === 'orange') {
        topColor = th.accentTop;
        sideColor = th.accentSide;
      } else if (key.accent === 'mod') {
        topColor = th.modTop;
        sideColor = th.modSide;
      }

      octx.fillStyle = sideColor;
      this.roundRect(octx, x, y + 1.4, w, h, 1.8);
      octx.fill();

      octx.fillStyle = topColor;
      this.roundRect(octx, x, y, w, h - 0.9, 1.8);
      octx.fill();

      const legend = key.id === 'space' ? '' : key.id === 'esc' ? 'Esc' : key.label;
      if (legend) {
        const isWideWord = legend.length >= 3;
        const fontSize = is108
          ? isWideWord
            ? 5.0
            : legend.length === 2
              ? 5.8
              : 7.2
          : isWideWord
            ? 5.6
            : legend.length === 2
              ? 6.4
              : 7.8;
        octx.save();
        octx.translate(x + w * 0.5, y + (h - 0.9) * 0.50);
        if (isCatFacing) {
          octx.rotate(Math.PI);
        }
        octx.font = `700 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
        octx.fillStyle = key.accent === 'orange' ? th.accentLegend : th.legend;
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(legend, 0, 0);
        octx.restore();
      }
    }

    octx.restore();
    this.kbCacheCanvas = offscreen;
    this.kbCacheKey = cacheKey;
    this.kbCacheLogW = logW;
    this.kbCacheLogH = logH;
    return offscreen;
  }

  private drawKeyboard(ctx: CanvasRenderingContext2D): void {
    const layout = getKeyboardLayout(this.keyboardLayout);
    const isCatFacing = this.keyboardOrientation === 'cat';
    const is108 = this.keyboardLayout === '108';
    const th = this.deskTheme;
    const padX = 7;
    const padY = 6;
    const innerW = this.kbWidth - padX * 2;
    const innerH = this.kbHeight - padY * 2;

    ctx.save();
    ctx.translate(this.kbCenterX, this.kbCenterY + this.kbBounce * 1.1);
    ctx.rotate(this.kbTiltRad);

    // True 3D desk trapezoid perspective: far edge (top) is narrower, near edge (bottom) is wider,
    // cleanly re-projected for BOTH cat-facing (Spacebar at narrow top) and viewer-facing (Esc/F-row at narrow top)!
    const topHalfW = (this.kbWidth * 0.955) / 2;
    const botHalfW = (this.kbWidth * 1.035) / 2;
    const halfH = this.kbHeight / 2;
    const t = this.elapsed;
    const dynBacklit = this.isDynamicBacklitDesk(th.id);
    const isLegendaryDesk = th.id === 'desk-aurora' || th.id === 'desk-lava';

    // Age & prune switch-plate keystroke light ripples
    if (this.kbPlateRipples.length > 0) {
      for (const r of this.kbPlateRipples) {
        r.age += this.lastDt;
      }
      this.kbPlateRipples = this.kbPlateRipples.filter((r) => r.age < r.life);
    }

    let activePlateFill: string | CanvasGradient = th.keybed;

    if (dynBacklit) {
      const argbGrad = this.createFlowingArgbGradient(ctx, this.kbWidth, this.kbHeight, th.id, t);
      activePlateFill = argbGrad;

      // 1) Soft Multi-Layer Diffused Desk Surface Underglow (smooth optical LED reflection, zero dashed lines!)
      const glowPulse = isLegendaryDesk ? 1.0 : 0.62 + 0.38 * Math.sin(t * 2.2);
      for (const [pad, baseA, yOff] of [
        [9.0, 0.11, 4.5],
        [5.2, 0.19, 3.2],
        [2.2, 0.28, 2.0],
      ] as const) {
        ctx.save();
        ctx.globalAlpha *= baseA * glowPulse;
        ctx.fillStyle = argbGrad;
        this.trapezoidPath(
          ctx,
          topHalfW + pad,
          botHalfW + pad,
          -halfH - pad * 0.45 + yOff,
          halfH + pad * 0.65 + yOff,
          8.5,
        );
        ctx.fill();
        ctx.restore();
      }

      // Grounded 3D case base shadow
      ctx.fillStyle = th.caseShadow;
      this.trapezoidPath(ctx, topHalfW, botHalfW, -halfH + 3.0, halfH + 4.8, 6.5);
      ctx.fill();

      // 2) CNC Anodized / Frosted Polycarbonate Chassis Body
      ctx.fillStyle = th.caseFill;
      ctx.strokeStyle = th.caseStroke;
      ctx.lineWidth = 1.25;
      this.trapezoidPath(ctx, topHalfW, botHalfW, -halfH, halfH, 6.5);
      ctx.fill();
      ctx.stroke();

      // Subtle diamond-cut inner bevel (frosted glass glint on Aurora, champagne gold chamfer on Lava)
      if (isLegendaryDesk) {
        ctx.save();
        ctx.strokeStyle =
          th.id === 'desk-aurora' ? 'rgba(255, 255, 255, 0.78)' : 'rgba(253, 224, 71, 0.36)';
        ctx.lineWidth = 0.9;
        this.trapezoidPath(ctx, topHalfW - 1.6, botHalfW - 1.6, -halfH + 1.2, halfH - 1.2, 5.5);
        ctx.stroke();

        // 3) Cyberboard / Matrix-style Recessed Top Bezel Diffused ARGB Light Bar
        const barW = topHalfW * 0.56;
        ctx.fillStyle = th.id === 'desk-aurora' ? 'rgba(15, 23, 42, 0.22)' : '#090b10';
        this.roundRect(ctx, -barW / 2 - 1, -halfH + 1.2, barW + 2, 2.6, 1.3);
        ctx.fill();
        ctx.fillStyle = argbGrad;
        this.roundRect(ctx, -barW / 2, -halfH + 1.55, barW, 1.9, 1.0);
        ctx.fill();
        ctx.restore();
      }

      // 4) Live Illuminated Switch Plate (shines naturally through every 1px seam between cached keycaps!)
      ctx.save();
      this.trapezoidPath(ctx, topHalfW - 5, botHalfW - 5, -halfH + 4, halfH - 4, 3.5);
      ctx.clip();

      ctx.fillStyle = argbGrad;
      ctx.fillRect(-botHalfW, -halfH, botHalfW * 2, this.kbHeight);

      // Soft keystroke water-wave light ripples expanding underneath surrounding keycaps!
      if (isLegendaryDesk && this.kbPlateRipples.length > 0) {
        for (const rp of this.kbPlateRipples) {
          const prog = rp.age / rp.life;
          const rad = 8 + prog * (this.kbWidth * 0.48);
          const alpha = (1 - prog) * 0.72;
          const rg = ctx.createRadialGradient(rp.x, rp.y, Math.max(1, rad * 0.55), rp.x, rp.y, rad);
          rg.addColorStop(0, 'rgba(255, 255, 255, 0)');
          rg.addColorStop(0.75, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
          rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    const cached = this.ensureKeyboardCache();
    if (cached) {
      ctx.drawImage(
        cached,
        -this.kbCacheLogW / 2,
        -this.kbCacheLogH / 2,
        this.kbCacheLogW,
        this.kbCacheLogH,
      );
    }

    const rowH = innerH / layout.totalRows;
    const unitW = innerW / layout.totalUnits;
    const gap = is108 ? 0.85 : 0.9;

    // Only redraw actively pressed/animating keys over the cached base keyboard!
    for (const key of layout.keys) {
      const anim = this.keyAnims.get(key.id);
      const press = anim ? anim.pressAmount : 0;
      if (cached && press <= 0.01) {
        continue;
      }

      const rY = key.rowY ?? key.row;
      const rSpan = key.rowSpan ?? 1;
      const screenRowTop = isCatFacing ? layout.totalRows - (rY + rSpan) : rY;
      const screenUStart = isCatFacing
        ? layout.totalUnits - (key.uStart + key.uWidth)
        : key.uStart;

      const rowCenterFrac = (screenRowTop + rSpan * 0.5) / layout.totalRows;
      const depthScale = 0.94 + rowCenterFrac * 0.09;

      const rawX = -innerW / 2 + screenUStart * unitW + gap * 0.5;
      const rawW = key.uWidth * unitW - gap;
      const x = rawX * depthScale;
      const w = rawW * depthScale;
      const baseY = -innerH / 2 + screenRowTop * rowH + gap * 0.5;
      const y = baseY + press * 2.0;
      const h = rSpan * rowH - gap - 0.8;

      // Spawn a smooth switch-plate light ripple on fresh key impact for Legendary keyboards
      if (isLegendaryDesk && press > 0.86) {
        const exists = this.kbPlateRipples.some((r) => r.keyId === key.id && r.age < 0.14);
        if (!exists) {
          if (this.kbPlateRipples.length >= 7) this.kbPlateRipples.shift();
          this.kbPlateRipples.push({
            x: x + w * 0.5,
            y: baseY + h * 0.5,
            age: 0,
            life: 0.46,
            keyId: key.id,
          });
        }
      }

      // Clear the unpressed keycap top strip behind the depressed key using the exact live plate fill
      if (cached && press > 0.01) {
        ctx.fillStyle = activePlateFill;
        ctx.fillRect(x - 0.3, baseY - 0.3, w + 0.6, h + 2.0);
      }

      let topColor: string | CanvasGradient = th.keyTop;
      let sideColor = th.keySide;
      if (press > 0.14) {
        if (th.id === 'desk-aurora') {
          const kg = ctx.createLinearGradient(x, y, x + w, y + h);
          kg.addColorStop(0, '#a5f3fc');
          kg.addColorStop(1, '#f5d0fe');
          topColor = kg;
          sideColor = '#38bdf8';
        } else if (th.id === 'desk-lava') {
          const kg = ctx.createLinearGradient(x, y, x + w, y + h);
          kg.addColorStop(0, '#fef08a');
          kg.addColorStop(1, '#f97316');
          topColor = kg;
          sideColor = '#ea580c';
        } else {
          topColor = this.customSkin
            ? this.customSkin.accentColor
            : this.catBreed === 'dafeiyu'
              ? '#5cc8ff'
              : this.catBreed === 'ragdoll'
                ? '#7ac7ff'
                : '#d2f244';
          sideColor = this.customSkin
            ? this.customSkin.accentSideColor
            : this.catBreed === 'dafeiyu'
              ? '#2563eb'
              : this.catBreed === 'ragdoll'
                ? '#4690d8'
                : '#8cb014';
        }
      } else if (key.accent === 'orange') {
        topColor = th.accentTop;
        sideColor = th.accentSide;
      } else if (key.accent === 'mod') {
        topColor = th.modTop;
        sideColor = th.modSide;
      }

      ctx.fillStyle = sideColor;
      this.roundRect(ctx, x, y + 1.4, w, h, 1.8);
      ctx.fill();

      ctx.fillStyle = topColor;
      this.roundRect(ctx, x, y, w, h - 0.9, 1.8);
      ctx.fill();

      // Epic Mahjong jade acoustic keystroke ripple
      if (press > 0.16 && this.typingSound === 'snd-mahjong') {
        ctx.save();
        ctx.strokeStyle = `rgba(200, 245, 56, ${(0.72 * press).toFixed(2)})`;
        ctx.lineWidth = 1.2;
        const pad = (1 - press) * 3.0 + 1.0;
        this.roundRect(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, 2.8);
        ctx.stroke();
        ctx.restore();
      }

      // Keycap legends: rotated 180° in cat-facing mode, upright 0° in viewer-facing mode!
      const legend = key.id === 'space' ? '' : key.id === 'esc' ? 'Esc' : key.label;
      if (legend) {
        const isWideWord = legend.length >= 3;
        const fontSize = is108
          ? isWideWord
            ? 5.0
            : legend.length === 2
              ? 5.8
              : 7.2
          : isWideWord
            ? 5.6
            : legend.length === 2
              ? 6.4
              : 7.8;
        ctx.save();
        ctx.translate(x + w * 0.5, y + (h - 0.9) * 0.50);
        if (isCatFacing) {
          ctx.rotate(Math.PI);
        }
        ctx.font = `700 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = press > 0.14
          ? '#111214'
          : key.accent === 'orange'
            ? th.accentLegend
            : th.legend;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(legend, 0, 0);
        ctx.restore();
      }
    }

    if (this.privacyClose > 0.08) {
      ctx.save();
      ctx.globalAlpha = this.privacyClose;
      ctx.fillStyle = 'rgba(15, 20, 32, 0.74)';
      this.trapezoidPath(ctx, topHalfW - 2, botHalfW - 2, -halfH + 1.5, halfH - 1.5, 5.5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.font = '700 11.5px "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillStyle = '#fbcfe8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const dots = performance.now() - this.privacyTypingAt < 350 ? ' • • •' : '';
      const label = this.catBreed === 'dafeiyu' ? '🔒 非礼勿视 · 已隐藏按键' : '🔒 密码输入中 · 已隐藏按键';
      ctx.fillText(label + dots, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * True-scale plush velvety cat arm & chubby rounded paw ball (1:1 match to reference photo & 8.3s / 13.2s / 31.0s!)
   */
  private drawPlumpCatArm(
    ctx: CanvasRenderingContext2D,
    side: 'left' | 'right',
    sx: number,
    sy: number,
    px: number,
    py: number,
    squash: number,
    withCrease: boolean,
  ): void {
    const dx = px - sx;
    const dy = py - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    const wristDist = Math.max(6, len - 8);
    const wx = sx + ux * wristDist;
    const wy = sy + uy * wristDist;

    // True-scale plush proportions for 248px tall cat!
    const rShoulder = 14.2;
    const rWrist = 9.4;
    const pawRx = 14.5 * (1 + squash * 0.14);
    const pawRy = 11.8 * (1 - squash * 0.12);

    if (this.customSkin) {
      this.drawCustomPlumpArm(ctx, this.customSkin, side, sx, sy, px, py, squash, withCrease);
      return;
    }

    const isRagdoll = this.catBreed === 'ragdoll';
    ctx.save();

    if (isRagdoll) {
      // Seamless pure creamy snow-white Ragdoll mitten arm melting smoothly out of the white chest!
      const armGrad = ctx.createLinearGradient(sx, sy, px, py);
      armGrad.addColorStop(0.0, '#f5f1e8');
      armGrad.addColorStop(0.5, '#f9f6ef');
      armGrad.addColorStop(1.0, '#fcfaf4');

      ctx.fillStyle = armGrad;

      // Tapered snow-white arm silhouette (NO dark shadow smudge over the white chest!)
      const traceArmPath = () => {
        ctx.beginPath();
        ctx.moveTo(sx + nx * rShoulder, sy + ny * rShoulder);
        ctx.quadraticCurveTo(
          (sx + wx) * 0.5 + nx * (rShoulder * 0.84),
          (sy + wy) * 0.5 + ny * (rShoulder * 0.84),
          wx + nx * rWrist,
          wy + ny * rWrist,
        );
        ctx.lineTo(wx - nx * rWrist, wy - ny * rWrist);
        ctx.quadraticCurveTo(
          (sx + wx) * 0.5 - nx * (rShoulder * 0.84),
          (sy + wy) * 0.5 - ny * (rShoulder * 0.84),
          sx - nx * rShoulder,
          sy - ny * rShoulder,
        );
        ctx.closePath();
      };
      traceArmPath();
      ctx.fill();

      // Seamless white shoulder merge (invisible against white chest — ZERO grey shoulder blob!)
      ctx.beginPath();
      ctx.arc(sx, sy, rShoulder, 0, Math.PI * 2);
      ctx.fill();

      // Signature unique marking from user's real Ragdoll photo: adorable warm taupe-brown oval patch on viewer's RIGHT front forearm!
      if (side === 'right' && len > 26) {
        ctx.save();
        traceArmPath();
        ctx.clip();
        const spotX = sx + ux * (len * 0.64) + nx * 2.0;
        const spotY = sy + uy * (len * 0.64) + ny * 2.0;
        const armAngle = Math.atan2(dy, dx);
        ctx.fillStyle = 'rgba(134, 118, 102, 0.84)';
        ctx.shadowColor = 'rgba(134, 118, 102, 0.45)';
        ctx.shadowBlur = 2.5;
        ctx.beginPath();
        ctx.ellipse(spotX, spotY, Math.min(13.5, len * 0.16), 8.2, armAngle, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Soft subtle contact shadow ONLY under the plump round white mitten paw ball
      ctx.save();
      ctx.shadowColor = 'rgba(46, 38, 30, 0.22)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = '#fcfaf4';
      ctx.beginPath();
      ctx.ellipse(px, py, pawRx, pawRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Refined warm-taupe arm side strokes that fade gently out at the shoulder and stay crisp along forearm & paw!
      ctx.lineWidth = 1.65;
      ctx.lineCap = 'round';
      for (const sgn of [-1, 1]) {
        const startFrac = withCrease ? 0.16 : 0.08;
        const esx = sx + ux * (len * startFrac) + nx * sgn * (rShoulder * (1 - startFrac * 0.16));
        const esy = sy + uy * (len * startFrac) + ny * sgn * (rShoulder * (1 - startFrac * 0.16));
        const eex = wx + nx * sgn * rWrist;
        const eey = wy + ny * sgn * rWrist;

        const edgeGrad = ctx.createLinearGradient(esx, esy, eex, eey);
        edgeGrad.addColorStop(0.0, 'rgba(93, 81, 72, 0.0)');
        edgeGrad.addColorStop(0.24, 'rgba(93, 81, 72, 0.78)');
        edgeGrad.addColorStop(1.0, 'rgba(93, 81, 72, 0.92)');

        ctx.strokeStyle = edgeGrad;
        ctx.beginPath();
        ctx.moveTo(esx, esy);
        ctx.quadraticCurveTo(
          (sx + wx) * 0.5 + nx * sgn * (rShoulder * 0.84),
          (sy + wy) * 0.5 + ny * sgn * (rShoulder * 0.84),
          eex,
          eey,
        );
        ctx.stroke();
      }

      // Crisp rounded mitten paw outline arc so the white paw reads clearly against white keyboard keys!
      const pawAng = Math.atan2(dy, dx);
      ctx.strokeStyle = 'rgba(93, 81, 72, 0.92)';
      ctx.beginPath();
      ctx.ellipse(px, py, pawRx, pawRy, 0, pawAng - Math.PI * 0.62, pawAng + Math.PI * 0.62);
      ctx.stroke();

      ctx.restore();
      return;
    }

    ctx.shadowColor = 'rgba(18, 17, 18, 0.42)';
    ctx.shadowBlur = 1.6;
    ctx.fillStyle = '#141314';

    // Arm silhouette tapering gently from shoulder to wrist
    ctx.beginPath();
    ctx.moveTo(sx + nx * rShoulder, sy + ny * rShoulder);
    ctx.quadraticCurveTo(
      (sx + wx) * 0.5 + nx * (rShoulder * 0.84),
      (sy + wy) * 0.5 + ny * (rShoulder * 0.84),
      wx + nx * rWrist,
      wy + ny * rWrist,
    );
    ctx.lineTo(wx - nx * rWrist, wy - ny * rWrist);
    ctx.quadraticCurveTo(
      (sx + wx) * 0.5 - nx * (rShoulder * 0.84),
      (sy + wy) * 0.5 - ny * (rShoulder * 0.84),
      sx - nx * rShoulder,
      sy - ny * rShoulder,
    );
    ctx.closePath();
    ctx.fill();

    // Seamless shoulder merge
    ctx.beginPath();
    ctx.arc(sx, sy, rShoulder, 0, Math.PI * 2);
    ctx.fill();

    // Plump, soft rounded black velvet paw ball pressing firmly onto the key!
    ctx.beginPath();
    ctx.ellipse(px, py, pawRx, pawRy, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;

    // Clean crisp subtle light-grey side separation lines ONLY where the arm crosses the black body (exact 2.2s / 8.3s / 13.2s!)
    if (withCrease && len > 28) {
      const startFrac = 0.18;
      const endFrac = 0.72;
      for (const sgn of [-1, 1]) {
        const csx = sx + ux * (len * startFrac) + nx * sgn * (rShoulder * 0.86);
        const csy = sy + uy * (len * startFrac) + ny * sgn * (rShoulder * 0.86);
        const cex = sx + ux * (len * endFrac) + nx * sgn * (rWrist * 1.02);
        const cey = sy + uy * (len * endFrac) + ny * sgn * (rWrist * 1.02);

        const creaseGrad = ctx.createLinearGradient(csx, csy, cex, cey);
        creaseGrad.addColorStop(0.0, 'rgba(216, 218, 222, 0.0)');
        creaseGrad.addColorStop(0.22, 'rgba(216, 218, 222, 0.65)');
        creaseGrad.addColorStop(0.84, 'rgba(216, 218, 222, 0.56)');
        creaseGrad.addColorStop(1.0, 'rgba(216, 218, 222, 0.0)');

        ctx.strokeStyle = creaseGrad;
        ctx.lineWidth = 1.3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(csx, csy);
        ctx.lineTo(cex, cey);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  /**
   * Real 2-segment articulated bent kitten arm (shoulder -> elbow -> curled plump paw on chest!)
   * Matches original video 8.3s (left paw), 10.6s (both paws), 23.2s, 26.2s!
   */
  private drawBentCurledArm(ctx: CanvasRenderingContext2D, paw: PawState, breath: number, alpha: number): void {
    const sh = this.getLiveShoulder(paw, breath);
    const cp = this.getLiveCurledPawPos(paw, breath);
    const sign = paw.side === 'left' ? -1 : 1;
    // Natural elbow bends slightly outward & down below shoulder before forearm curves inward-up!
    const elbowX = sh.x + sign * 8;
    const elbowY = cp.y + 8;

    if (this.customSkin) {
      this.drawCustomBentArm(ctx, this.customSkin, paw, breath, alpha);
      return;
    }

    const isRagdoll = this.catBreed === 'ragdoll';
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Continuous bent velvety arm + plump curled paw
    ctx.strokeStyle = isRagdoll ? '#f6f2ea' : '#141314';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y);
    ctx.quadraticCurveTo(elbowX, elbowY, cp.x, cp.y);
    ctx.stroke();

    // Signature warm taupe-brown patch on viewer's RIGHT curled forearm too!
    if (isRagdoll && paw.side === 'right') {
      ctx.save();
      ctx.fillStyle = 'rgba(134, 118, 102, 0.78)';
      ctx.beginPath();
      ctx.ellipse((elbowX + cp.x) * 0.5 + 2, (elbowY + cp.y) * 0.5 + 1, 7.5, 5.2, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = isRagdoll ? '#fcfaf4' : '#141314';
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, 12.5, 11.0, sign * 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Clear crisp contour along the bent curled forearm & kitten paw
    const grad = ctx.createLinearGradient(elbowX, elbowY - 12, cp.x, cp.y + 12);
    if (isRagdoll) {
      grad.addColorStop(0.0, 'rgba(93, 81, 72, 0.0)');
      grad.addColorStop(0.28, 'rgba(93, 81, 72, 0.68)');
      grad.addColorStop(0.86, 'rgba(93, 81, 72, 0.78)');
      grad.addColorStop(1.0, 'rgba(93, 81, 72, 0.35)');
    } else {
      grad.addColorStop(0.0, 'rgba(214, 216, 220, 0.0)');
      grad.addColorStop(0.30, 'rgba(214, 216, 220, 0.65)');
      grad.addColorStop(0.85, 'rgba(220, 222, 226, 0.72)');
      grad.addColorStop(1.0, 'rgba(220, 222, 226, 0.25)');
    }

    ctx.strokeStyle = grad;
    ctx.lineWidth = isRagdoll ? 1.65 : 1.4;
    ctx.beginPath();
    ctx.moveTo(elbowX + sign * 8, elbowY - 16);
    ctx.quadraticCurveTo(elbowX + sign * 4, elbowY + 12, cp.x + sign * 2, cp.y + 10);
    ctx.quadraticCurveTo(cp.x - sign * 11, cp.y + 8, cp.x - sign * 12, cp.y - 4);
    ctx.stroke();

    ctx.restore();
  }

  private drawPaw(ctx: CanvasRenderingContext2D, paw: PawState, breath: number): void {
    // 1) Seated idle vertical front legs (EXACT 4 clean lines of ORIG 0.3s!) OR planted diagonal supporting leg (ORIG 2.2s!)
    if (paw.idleWeight > 0.05) {
      ctx.save();
      ctx.globalAlpha = paw.idleWeight;

      if (paw.side === 'right' && this.leftPaw.mode === 'mouse') {
        const sh = this.getLiveShoulder(paw, breath);
        const baseSp = this.spinePoint(1.0, breath);
        this.drawPlumpCatArm(ctx, 'right', sh.x - 4, sh.y + 8, baseSp.x + 28, baseSp.y - 2, 0, true);
      } else {
        // Exact 4-line seated leg silhouette from ORIG 0.3s (outer curved leg line + crisp inner center-gap line!)
        const topSp = this.spinePoint(0.66, breath);
        const midSp = this.spinePoint(0.84, breath);
        const botSp = this.spinePoint(1.0, breath);
        const sign = paw.side === 'left' ? -1 : 1;

        const outerTopX = topSp.x + sign * 41;
        const outerBotX = botSp.x + sign * 35;
        const innerTopX = topSp.x + sign * 6.5;
        const innerBotX = botSp.x + sign * 9.5;

        if (this.customSkin) {
          this.drawCustomIdleLegDetails(ctx, this.customSkin, paw, topSp, midSp, botSp, sign, outerTopX, outerBotX, innerTopX, innerBotX);
          ctx.restore();
          return;
        }

        // Signature warm taupe-brown oval leg patch on viewer's RIGHT seated front leg (1:1 match to user's real Ragdoll!)
        const isRagdoll = this.catBreed === 'ragdoll';
        if (isRagdoll && paw.side === 'right') {
          ctx.save();
          ctx.fillStyle = 'rgba(134, 118, 102, 0.80)';
          ctx.shadowColor = 'rgba(134, 118, 102, 0.40)';
          ctx.shadowBlur = 3.0;
          ctx.beginPath();
          ctx.ellipse(midSp.x + 21, midSp.y + 12, 9.5, 13.5, 0.22, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Crisp subtle outer leg curve & inner leg-gap line (4 total lines across both legs — exact ORIG 0.3s!)
        const lineGrad = ctx.createLinearGradient(topSp.x, topSp.y, botSp.x, botSp.y);
        if (isRagdoll) {
          lineGrad.addColorStop(0.0, 'rgba(93, 81, 72, 0.0)');
          lineGrad.addColorStop(0.18, 'rgba(93, 81, 72, 0.62)');
          lineGrad.addColorStop(0.92, 'rgba(93, 81, 72, 0.68)');
          lineGrad.addColorStop(1.0, 'rgba(93, 81, 72, 0.28)');
        } else {
          lineGrad.addColorStop(0.0, 'rgba(210, 212, 216, 0.0)');
          lineGrad.addColorStop(0.18, 'rgba(210, 212, 216, 0.64)');
          lineGrad.addColorStop(0.92, 'rgba(210, 212, 216, 0.62)');
          lineGrad.addColorStop(1.0, 'rgba(210, 212, 216, 0.25)');
        }

        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = isRagdoll ? 1.55 : 1.4;
        ctx.lineCap = 'round';

        // Outer front-leg separation line (gently curves inward toward paw!)
        ctx.beginPath();
        ctx.moveTo(outerTopX, topSp.y);
        ctx.quadraticCurveTo(midSp.x + sign * 41, midSp.y, outerBotX, botSp.y - 1);
        ctx.stroke();

        // Inner front-leg gap line (tapers slightly outward toward paws, exact inverted narrow V from ORIG 0.3s!)
        ctx.beginPath();
        ctx.moveTo(innerTopX, topSp.y + 10);
        ctx.lineTo(innerBotX, botSp.y - 1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2) Continuous bent articulated curled chest arm (8.3s / 10.6s / 23.2s / 26.2s!)
    if (paw.curlWeight > 0.05) {
      this.drawBentCurledArm(ctx, paw, breath, paw.curlWeight);
    }

    // 3) Plump velvety poking / mouse-holding cat arm!
    const activeArmWeight = Math.max(0, 1 - paw.idleWeight - paw.curlWeight);
    if (activeArmWeight > 0.05) {
      const sh = this.getLiveShoulder(paw, breath);
      const px = paw.pos.x;
      const mouseClickDrop =
        paw.mode === 'mouse'
          ? Math.max(this.mouseLeftPress, this.mouseRightPress, this.mouseMiddlePress) * 1.8
          : 0;
      const py = paw.pos.y + mouseClickDrop;

      ctx.save();
      ctx.globalAlpha = Math.min(1, activeArmWeight * 1.2);

      for (const sm of paw.smears) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sm.alpha * activeArmWeight);
        this.drawPlumpCatArm(ctx, paw.side, sm.sx, sm.sy, sm.px, sm.py, 0, false);
        ctx.restore();
      }

      // Keep mouse-reaching arm pure velvet black in open air (ORIG 2.2s); show subtle separation lines when poking across black torso!
      this.drawPlumpCatArm(ctx, paw.side, sh.x, sh.y, px, py, paw.impactSquash, paw.mode !== 'mouse');
      ctx.restore();
    }
  }

  private drawKeyBubbles(ctx: CanvasRenderingContext2D): void {
    const now = performance.now();

    for (const b of this.bubbles) {
      const age = now - b.createdAt;
      const t = Math.min(1, age / b.lifetime);

      let scale = 1;
      if (t < 0.11) {
        const p = t / 0.11;
        scale = 0.62 + Math.sin(p * Math.PI * 0.65) * 0.44;
      } else if (t > 0.76) {
        scale = 1 - ((t - 0.76) / 0.24) * 0.1;
      }
      const alpha = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.scale(scale, scale);

      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      const textW = ctx.measureText(b.label).width;
      const boxW = b.isSpace ? 40 : Math.max(24, textW + 13);
      const boxH = 24;
      const bx = -boxW / 2;
      const by = -boxH / 2;

      ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;

      ctx.fillStyle = '#c8cac6';
      this.roundRect(ctx, bx, by + 2.2, boxW, boxH, 5.5);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(38, 40, 46, 0.42)';
      ctx.lineWidth = 1.05;
      this.roundRect(ctx, bx, by, boxW, boxH - 1.3, 5.5);
      ctx.fill();
      ctx.stroke();

      if (b.isSpace) {
        ctx.strokeStyle = '#222429';
        ctx.lineWidth = 1.55;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-9, -1);
        ctx.lineTo(-9, 2.0);
        ctx.lineTo(9, 2.0);
        ctx.lineTo(9, -1);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1e2025';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label, 0, -0.5);
      }

      ctx.restore();
    }
  }

  private drawMouseBadges(ctx: CanvasRenderingContext2D): void {
    const now = performance.now();
    for (let i = 0; i < this.mouseBadges.length; i++) {
      const b = this.mouseBadges[i];
      const t = Math.min(1, (now - b.createdAt) / b.lifetime);
      let scale = 1;
      if (t < 0.14) {
        scale = 0.65 + Math.sin((t / 0.14) * Math.PI * 0.65) * 0.42;
      } else if (t > 0.72) {
        scale = 1 - ((t - 0.72) / 0.28) * 0.12;
      }
      const alpha = t < 0.68 ? 1 : Math.max(0, 1 - (t - 0.68) / 0.32);
      const liftY = t * 14 + (this.mouseBadges.length - 1 - i) * 18;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(b.x, b.y - liftY);
      ctx.scale(scale, scale);

      const boxW = 34;
      const boxH = 19;
      const bx = -boxW / 2;
      const by = -boxH / 2;

      ctx.shadowColor = 'rgba(0, 0, 0, 0.24)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.5;

      ctx.fillStyle = '#22242a';
      this.roundRect(ctx, bx, by + 1.6, boxW, boxH, 5);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = b.color;
      ctx.strokeStyle = 'rgba(20, 22, 28, 0.45)';
      ctx.lineWidth = 1.0;
      this.roundRect(ctx, bx, by, boxW, boxH - 1.0, 5);
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = b.label === 'RMB' && b.color === '#ff7b3b' ? '#ffffff' : '#14161a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, 0, -0.3);

      ctx.restore();
    }
  }

  private drawCustomCatBody(
    ctx: CanvasRenderingContext2D,
    s: ResolvedSkin,
    breath: number,
    purrShift: number,
  ): void {
    const leftPts: Vec2[] = [];
    const rightPts: Vec2[] = [];
    const bellySwell = 1 + this.typingHunch * 0.04;
    const headCenter = this.spinePoint(0.24, breath);
    const hcx = headCenter.x + purrShift;
    const hcy = headCenter.y;

    for (const slice of BODY_SLICES) {
      const sp = this.spinePoint(slice.t, breath);
      const widen = slice.t > 0.45 ? bellySwell : 1;
      const hw = slice.hw * widen;

      if (slice.t <= 0.38) {
        const tiltW = slice.t <= 0.30 ? 1.0 : (0.42 - slice.t) / 0.12;
        const ang = this.headTilt * tiltW;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const relY = sp.y - hcy;
        const lx0 = sp.x + purrShift - hw - hcx;
        const rx0 = sp.x + purrShift + hw - hcx;
        leftPts.push({ x: hcx + lx0 * cosA - relY * sinA, y: hcy + lx0 * sinA + relY * cosA });
        rightPts.push({ x: hcx + rx0 * cosA - relY * sinA, y: hcy + rx0 * sinA + relY * cosA });
      } else {
        leftPts.push({ x: sp.x + purrShift - hw, y: sp.y });
        rightPts.push({ x: sp.x + purrShift + hw, y: sp.y });
      }
    }

    const crownRelY = this.spinePoint(0.11, breath).y - hcy;
    const crownPt = {
      x: hcx - crownRelY * Math.sin(this.headTilt),
      y: hcy + crownRelY * Math.cos(this.headTilt),
    };
    const basePt = this.spinePoint(1.0, breath);

    ctx.save();
    ctx.shadowColor = s.isDarkBase ? 'rgba(18, 17, 18, 0.42)' : 'rgba(30, 32, 42, 0.22)';
    ctx.shadowBlur = s.isDarkBase ? 1.6 : 5;
    if (!s.isDarkBase) ctx.shadowOffsetY = 2;

    // 1) Grounded hind paws when front paws lift
    const anyFrontLifted = this.leftPaw.idleWeight < 0.7 || this.rightPaw.idleWeight < 0.7;
    if (anyFrontLifted) {
      ctx.fillStyle = s.pawColor;
      ctx.strokeStyle = s.pawOutlineColor || s.outlineColor || 'transparent';
      ctx.lineWidth = 1.85;
      for (const [fx, fy, rx, ry] of [
        [basePt.x - 42, basePt.y - 3, 14.5, 11.5],
        [basePt.x + 32, basePt.y - 1, 15.0, 11.5],
      ]) {
        ctx.beginPath();
        ctx.ellipse(fx, fy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        if (s.pawOutlineColor || s.outlineColor) {
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 2) Unified flexible body path
    const traceBodyPath = () => {
      ctx.beginPath();
      const crownCos = Math.cos(this.headTilt);
      const crownSin = Math.sin(this.headTilt);
      ctx.moveTo(leftPts[0].x + 14 * crownCos + 6 * crownSin, leftPts[0].y + 14 * crownSin - 6 * crownCos);
      ctx.quadraticCurveTo(crownPt.x, crownPt.y - 2, rightPts[0].x - 14 * crownCos + 6 * crownSin, rightPts[0].y - 14 * crownSin - 6 * crownCos);
      ctx.lineTo(rightPts[0].x, rightPts[0].y);
      for (let i = 0; i < rightPts.length - 1; i++) {
        const p0 = rightPts[i];
        const p1 = rightPts[i + 1];
        ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5);
      }
      ctx.lineTo(rightPts[rightPts.length - 1].x, rightPts[rightPts.length - 1].y);
      ctx.quadraticCurveTo(basePt.x + purrShift, basePt.y + 6, leftPts[leftPts.length - 1].x, leftPts[leftPts.length - 1].y);
      for (let i = leftPts.length - 1; i > 0; i--) {
        const p0 = leftPts[i];
        const p1 = leftPts[i - 1];
        ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5);
      }
      ctx.lineTo(leftPts[0].x, leftPts[0].y);
      ctx.closePath();
    };

    traceBodyPath();
    const furGrad = ctx.createRadialGradient(hcx, hcy + 65, 18, basePt.x, basePt.y - 60, 150);
    furGrad.addColorStop(0.0, s.furColor);
    furGrad.addColorStop(1.0, s.furSecondaryColor);
    ctx.fillStyle = furGrad;
    ctx.fill();

    // 3) Clipped coat pattern markings & custom spots
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.clip();

    const midTorso = this.spinePoint(0.70, breath);
    const chestSp = this.spinePoint(0.56, breath);

    if (s.fx) {
      this.drawSkinBodyFx(ctx, s.fx, hcx, hcy, basePt);
    }

    if (s.flankColor) {
      for (const sgn of [-1, 1]) {
        ctx.save();
        ctx.globalAlpha = 0.62;
        ctx.fillStyle = s.flankColor;
        ctx.shadowColor = s.flankColor;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.ellipse(midTorso.x + purrShift + sgn * 62, midTorso.y + 6, 48, 82, sgn * -0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (s.bellyBibColor) {
      ctx.fillStyle = s.bellyBibColor;
      ctx.beginPath();
      ctx.ellipse(chestSp.x + purrShift, chestSp.y + 38, 36, 62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (s.pattern === 'tabby' && s.stripeColor) {
      ctx.strokeStyle = s.stripeColor;
      ctx.lineCap = 'round';
      ctx.lineWidth = 4.6;
      ctx.globalAlpha = 0.65;
      for (const sgn of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const ty = midTorso.y - 26 + i * 20;
          ctx.beginPath();
          ctx.moveTo(midTorso.x + purrShift + sgn * 74, ty);
          ctx.quadraticCurveTo(midTorso.x + purrShift + sgn * 56, ty + 3, midTorso.x + purrShift + sgn * 42, ty + 7);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    if (s.pattern === 'calico') {
      const orangePatch = s.maskColor || '#ea9446';
      const darkPatch = s.calicoPatchColor || '#3c3634';
      ctx.save();
      ctx.shadowBlur = 4;
      ctx.shadowColor = orangePatch;
      ctx.fillStyle = orangePatch;
      ctx.beginPath();
      ctx.ellipse(midTorso.x + purrShift - 54, midTorso.y + 10, 38, 52, -0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowColor = darkPatch;
      ctx.fillStyle = darkPatch;
      ctx.beginPath();
      ctx.ellipse(midTorso.x + purrShift + 56, midTorso.y - 4, 36, 56, 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Body custom spots
    for (const spot of s.spots) {
      if (spot.part !== 'body') continue;
      ctx.save();
      ctx.globalAlpha = spot.opacity ?? 0.85;
      ctx.fillStyle = spot.color;
      ctx.beginPath();
      ctx.ellipse(
        midTorso.x + purrShift + spot.x * 65,
        midTorso.y + spot.y * 65,
        Math.max(2, spot.rx),
        Math.max(2, spot.ry),
        spot.rotation || 0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    // Head-space patterns (rotate seamlessly with headTilt!)
    ctx.save();
    ctx.translate(hcx, hcy);
    ctx.rotate(this.headTilt);
    const maskShift = this.faceTurnX * 0.72;

    if (s.pattern === 'bicolor' && s.maskColor) {
      ctx.save();
      ctx.fillStyle = s.maskColor;
      ctx.shadowColor = s.maskColor;
      ctx.shadowBlur = 4.5;
      ctx.beginPath();
      ctx.moveTo(-74, -44);
      ctx.lineTo(74, -44);
      ctx.lineTo(70, 20);
      ctx.quadraticCurveTo(maskShift + 42, 18, maskShift + 26, 9);
      ctx.quadraticCurveTo(maskShift + 17, 0, maskShift + 13.5, -13);
      ctx.quadraticCurveTo(maskShift + 7, -21.5, maskShift, -22.5);
      ctx.quadraticCurveTo(maskShift - 7, -21.5, maskShift - 13.5, -13);
      ctx.quadraticCurveTo(maskShift - 17, 0, maskShift - 26, 9);
      ctx.quadraticCurveTo(maskShift - 42, 18, -70, 20);
      ctx.closePath();
      ctx.fill();
      if (s.foreheadBridgeColor) {
        ctx.fillStyle = s.foreheadBridgeColor;
        ctx.shadowBlur = 5.5;
        ctx.beginPath();
        ctx.ellipse(maskShift, -32, 18, 9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (s.pattern === 'tuxedo' && s.bellyBibColor) {
      ctx.fillStyle = s.bellyBibColor;
      ctx.beginPath();
      ctx.ellipse(maskShift, 22, 26, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (s.pattern === 'siamese' && s.maskColor) {
      ctx.save();
      ctx.fillStyle = s.maskColor;
      ctx.shadowColor = s.maskColor;
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.ellipse(maskShift, 3, 42, 27, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (s.pattern === 'calico') {
      const orangePatch = s.maskColor || '#ea9446';
      const darkPatch = s.calicoPatchColor || '#3c3634';
      ctx.save();
      ctx.shadowBlur = 4;
      ctx.fillStyle = orangePatch;
      ctx.shadowColor = orangePatch;
      ctx.beginPath();
      ctx.ellipse(-34 + maskShift * 0.4, -18, 34, 28, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = darkPatch;
      ctx.shadowColor = darkPatch;
      ctx.beginPath();
      ctx.ellipse(36 + maskShift * 0.4, -16, 32, 26, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (s.pattern === 'tabby' && s.stripeColor) {
      // Iconic tabby forehead "M" & cheek stripes!
      ctx.strokeStyle = s.stripeColor;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.78;
      // Center M stripes on forehead
      ctx.beginPath();
      ctx.moveTo(maskShift - 11, -30);
      ctx.lineTo(maskShift - 8, -19);
      ctx.moveTo(maskShift, -32);
      ctx.lineTo(maskShift, -18);
      ctx.moveTo(maskShift + 11, -30);
      ctx.lineTo(maskShift + 8, -19);
      ctx.stroke();
      // Cheek tiger stripes
      ctx.lineWidth = 2.8;
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sgn * 58, 6);
        ctx.lineTo(sgn * 42, 9);
        ctx.moveTo(sgn * 56, 14);
        ctx.lineTo(sgn * 41, 16);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Head custom spots
    for (const spot of s.spots) {
      if (spot.part !== 'head') continue;
      ctx.save();
      ctx.globalAlpha = spot.opacity ?? 0.85;
      ctx.fillStyle = spot.color;
      ctx.beginPath();
      ctx.ellipse(
        maskShift + spot.x * 52,
        spot.y * 36,
        Math.max(2, spot.rx),
        Math.max(2, spot.ry),
        spot.rotation || 0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.restore(); // end head-space patterns
    this.drawNeckwearWrap(ctx, leftPts[3], rightPts[3], leftPts[4], rightPts[4]);
    ctx.restore(); // end body clip

    if (s.outlineColor) {
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      traceBodyPath();
      ctx.strokeStyle = s.outlineColor;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // 4) Ears, face features & eyes in head-space
    ctx.save();
    ctx.translate(hcx, hcy);
    ctx.rotate(this.headTilt);

    const drawCustomEar = (sideSign: -1 | 1) => {
      const ear = this.getEarPose(sideSign);
      ctx.save();
      ctx.translate(ear.x, ear.y);
      ctx.rotate(ear.rot);
      ctx.scale(ear.scaleX, ear.scaleY);
      const tb = ear.tipBend;

      const earPath = () => {
        ctx.beginPath();
        ctx.moveTo(sideSign * 19, 20);
        ctx.bezierCurveTo(sideSign * 19, -8, sideSign * 12 + tb * 0.5, -23, sideSign * 3 + tb, -21);
        ctx.bezierCurveTo(sideSign * -8 + tb * 0.4, -18, sideSign * -16, -6, sideSign * -21, 8);
        ctx.closePath();
      };

      const baseEarCol =
        s.pattern === 'calico' && sideSign === -1
          ? s.maskColor || s.earOuterColor
          : s.earOuterColor;
      const earGrad = ctx.createLinearGradient(0, -23, 0, 18);
      earGrad.addColorStop(0.0, s.earTipColor || baseEarCol);
      earGrad.addColorStop(1.0, baseEarCol);
      ctx.fillStyle = earGrad;
      earPath();
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      if (s.outlineColor) {
        ctx.strokeStyle = s.outlineColor;
        ctx.lineWidth = 1.85;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sideSign * 19, 17);
        ctx.bezierCurveTo(sideSign * 19, -8, sideSign * 12 + tb * 0.5, -23, sideSign * 3 + tb, -21);
        ctx.bezierCurveTo(sideSign * -8 + tb * 0.4, -18, sideSign * -16, -6, sideSign * -19, 5);
        ctx.stroke();
      }

      if (s.earInnerColor) {
        ctx.fillStyle = s.earInnerColor;
        ctx.beginPath();
        ctx.moveTo(sideSign * 11, 10);
        ctx.bezierCurveTo(sideSign * 11, -3, sideSign * 7 + tb * 0.35, -13, sideSign * 2 + tb * 0.6, -11);
        ctx.bezierCurveTo(sideSign * -4 + tb * 0.25, -9, sideSign * -9, -1, sideSign * -10, 8);
        ctx.closePath();
        ctx.fill();
      }

      if (s.earTuftColor) {
        ctx.strokeStyle = s.earTuftColor;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sideSign * -6, 6);
        ctx.quadraticCurveTo(sideSign * -1, 3, sideSign * 5, 6);
        ctx.moveTo(sideSign * -3, 10);
        ctx.quadraticCurveTo(sideSign * 2, 7.5, sideSign * 7, 10);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawCustomEar(-1);
    drawCustomEar(1);

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    const wShift = this.faceTurnX * 0.72;

    // Mood: rosy cheeks when relaxed by music, furrowed brows when stuck typing too long.
    this.drawMoodBlush(ctx, wShift, s.blushColor || '#ff8fa3');

    // Blush on petting
    if (s.blushColor && this.squintAmount > 0.12) {
      ctx.save();
      ctx.globalAlpha = 0.42 * this.squintAmount;
      ctx.fillStyle = s.blushColor;
      ctx.beginPath();
      ctx.ellipse(wShift - 30, 13, 8.5, 4.6, -0.08, 0, Math.PI * 2);
      ctx.ellipse(wShift + 30, 13, 8.5, 4.6, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Nose & mouth
    if (s.noseColor) {
      ctx.fillStyle = s.noseColor;
      ctx.beginPath();
      ctx.moveTo(wShift - 4.1, 9.6);
      ctx.quadraticCurveTo(wShift, 8.5, wShift + 4.1, 9.6);
      ctx.quadraticCurveTo(wShift + 3.2, 13.8, wShift, 14.3);
      ctx.quadraticCurveTo(wShift - 3.2, 13.8, wShift - 4.1, 9.6);
      ctx.closePath();
      ctx.fill();
    }
    if (s.mouthColor) {
      ctx.strokeStyle = s.mouthColor;
      ctx.lineWidth = 1.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wShift - 5.8, 16.6);
      ctx.quadraticCurveTo(wShift - 2.9, 19.6, wShift, 16.4);
      ctx.quadraticCurveTo(wShift + 2.9, 19.6, wShift + 5.8, 16.6);
      ctx.stroke();
    }

    // Whiskers
    ctx.strokeStyle = s.whiskerColor;
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    const leftLen = Math.max(8, 12 - this.faceTurnX * 0.55);
    const rightLen = Math.max(8, 12 + this.faceTurnX * 0.55);
    for (let i = 0; i < 3; i++) {
      const wy = 16 + i * 5.0;
      const slant = 2.0 + i * 1.1;
      ctx.beginPath();
      ctx.moveTo(-34 + wShift, wy);
      ctx.lineTo(-34 + wShift - leftLen, wy + slant);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(34 + wShift, wy);
      ctx.lineTo(34 + wShift + rightLen, wy + slant);
      ctx.stroke();
    }

    this.drawCustomEyes(ctx, s, wShift, -1);
    this.drawActionHeadExtras(ctx, wShift, s.isDarkBase);
    this.drawAngryBrows(
      ctx,
      wShift,
      s.outlineColor || (s.isDarkBase ? 'rgba(255, 226, 214, 0.92)' : 'rgba(56, 46, 40, 0.92)'),
    );
    this.drawHeadphones(ctx, s.isDarkBase, s.accentColor);
    this.drawHeadAccessory(ctx, wShift);

    ctx.restore();
    this.drawNeckwearPendant(ctx, leftPts[3], rightPts[3], leftPts[4], rightPts[4]);
    ctx.restore();
  }

  private drawCustomEyes(ctx: CanvasRenderingContext2D, s: ResolvedSkin, cx: number, eyeY: number): void {
    const blinkVal = this.isBlinking ? 1 - Math.abs(this.blinkProgress - 1) : 0;
    const closedness = Math.max(
      blinkVal,
      this.squintAmount * 0.85,
      this.privacyClose,
      this.sleepyAmount * 0.95,
    );
    const eyeXs = [cx - 23.0, cx + 23.0];
    const rx = 14.8 + this.typingHunch * 1.0;
    const ry = 13.4 - this.typingHunch * 0.5;

    for (let idx = 0; idx < 2; idx++) {
      ctx.save();
      ctx.translate(eyeXs[idx], eyeY);

      if (this.privacyClose > 0.45) {
        ctx.strokeStyle = s.squintColor;
        ctx.lineWidth = 2.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-13.5, -0.5);
        ctx.quadraticCurveTo(0, 5.2, 13.5, -0.5);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (this.squintAmount > 0.38 && blinkVal < 0.3) {
        if (s.squintGlowColor) {
          ctx.strokeStyle = s.squintGlowColor;
          ctx.lineWidth = 4.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-12.5, 0.2);
          ctx.quadraticCurveTo(0, 2.2, 12.5, 1.8);
          ctx.stroke();
        }
        ctx.strokeStyle = s.squintColor;
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-13.5, -0.5);
        ctx.quadraticCurveTo(0, 1.4, 13.5, 1.2);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (this.winkTimer > 0 && idx === 1 && !this.privacyMode) {
        ctx.strokeStyle = s.squintColor;
        ctx.lineWidth = 3.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-12, 2);
        ctx.quadraticCurveTo(0, -8.5, 12, 2);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const deliveryDeg = this.deliveryDuration - this.deliveryTimer;
      const isDeliveryHappyArch =
        this.deliveryTimer > 0 && !this.privacyMode && deliveryDeg >= 1.35 && deliveryDeg < 3.35;
      if (isDeliveryHappyArch) {
        if (s.squintGlowColor) {
          ctx.strokeStyle = s.squintGlowColor;
          ctx.lineWidth = 4.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-12.5, 2.2);
          ctx.quadraticCurveTo(0, -10.5, 12.5, 2.2);
          ctx.stroke();
        }
        ctx.strokeStyle = s.squintColor;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-12.5, 2.2);
        ctx.quadraticCurveTo(0, -10.5, 12.5, 2.2);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const isDeliverySurprise =
        this.deliveryTimer > 0 && !this.privacyMode && deliveryDeg < 1.35;
      const isDeliverySparkle =
        this.deliveryTimer > 0 && !this.privacyMode && deliveryDeg >= 3.35;
      const deliveryWideBonus = isDeliverySurprise
        ? 1.26
        : isDeliverySparkle
          ? 1.14
          : this.incomingTransferTimer > 0 && !this.privacyMode
            ? 1.16
            : 1;
      const effectiveClosedness =
        this.deliveryTimer > 0 && !this.privacyMode ? 0 : closedness;

      const boxBeg = 6.4 - this.boxTimer;
      const boxWideBonus =
        this.boxTimer > 0 && ((boxBeg < 0.90) || (boxBeg >= 2.65 && boxBeg < 5.05)) ? 1.14 : 1;
      const openRy =
        Math.max(1.2, ry * (1 - effectiveClosedness)) *
        (1 - this.relaxAmount * 0.16) *
        (1 - this.annoyAmount * 0.3) *
        (this.groomTimer > 0 ? 0.55 : 1) *
        boxWideBonus *
        deliveryWideBonus *
        (1 + this.curiousAmount * 0.18);
      const curiousTilt = (idx === 0 ? -0.1 : 0.1) * (0.25 + this.typingHunch * 0.75);
      ctx.rotate(curiousTilt);

      const irisGrad = ctx.createLinearGradient(0, -openRy, 0, openRy);
      irisGrad.addColorStop(0.0, s.eyeColorTop);
      irisGrad.addColorStop(1.0, s.eyeColorBottom);
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, openRy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.clip();
      if (openRy > 3.2) {
        let px = this.eyeLookX * (1 + this.curiousAmount * 0.35);
        let py = this.eyeLookY * (1 + this.curiousAmount * 0.35);
        if (isDeliverySurprise) {
          const dropTrack = Math.min(1, deliveryDeg / 0.55);
          px = 0;
          py = -3.4 + dropTrack * 5.6;
        } else if (isDeliverySparkle) {
          px = Math.sin(deliveryDeg * 5) * 1.4;
          py = 2.0;
        }
        const pupilBoost = isDeliverySurprise ? 1.28 : isDeliverySparkle ? 1.12 : 1;
        ctx.fillStyle = s.pupilColor;
        ctx.beginPath();
        ctx.ellipse(
          px,
          py,
          6.2 * (1 + this.critterHunt * 0.38) * pupilBoost,
          8.8 * (1 + this.critterHunt * 0.22) * pupilBoost,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();

        if (isDeliverySurprise || isDeliverySparkle) {
          const starPulse = 0.85 + 0.25 * Math.sin(this.elapsed * 18 + idx * 1.2);
          this.drawFourPointSparkle(
            ctx,
            px - 2.6,
            py - 2.8,
            4.2 * starPulse,
            '#ffffff',
            0.96,
            '#fde047',
          );
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(px + 3.0, py + 2.8, 1.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (s.eyeCatchlight) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
          ctx.beginPath();
          ctx.arc(px - 3.6, py - 4.0, 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.beginPath();
          ctx.arc(px + 3.2, py + 3.2, 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      if (s.eyeRimColor && openRy > 2.2) {
        ctx.strokeStyle = s.eyeRimColor;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, openRy, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawCustomPlumpArm(
    ctx: CanvasRenderingContext2D,
    s: ResolvedSkin,
    side: 'left' | 'right',
    sx: number,
    sy: number,
    px: number,
    py: number,
    squash: number,
    withCrease: boolean,
  ): void {
    const dx = px - sx;
    const dy = py - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const wristDist = Math.max(6, len - 8);
    const wx = sx + ux * wristDist;
    const wy = sy + uy * wristDist;
    const rShoulder = 14.2;
    const rWrist = 9.4;
    const pawRx = 14.5 * (1 + squash * 0.14);
    const pawRy = 11.8 * (1 - squash * 0.12);

    ctx.save();
    const traceArmPath = () => {
      ctx.beginPath();
      ctx.moveTo(sx + nx * rShoulder, sy + ny * rShoulder);
      ctx.quadraticCurveTo(
        (sx + wx) * 0.5 + nx * (rShoulder * 0.84),
        (sy + wy) * 0.5 + ny * (rShoulder * 0.84),
        wx + nx * rWrist,
        wy + ny * rWrist,
      );
      ctx.lineTo(wx - nx * rWrist, wy - ny * rWrist);
      ctx.quadraticCurveTo(
        (sx + wx) * 0.5 - nx * (rShoulder * 0.84),
        (sy + wy) * 0.5 - ny * (rShoulder * 0.84),
        sx - nx * rShoulder,
        sy - ny * rShoulder,
      );
      ctx.closePath();
    };

    ctx.fillStyle = s.armColor;
    traceArmPath();
    ctx.fill();

    ctx.beginPath();
    ctx.arc(sx, sy, rShoulder, 0, Math.PI * 2);
    ctx.fill();

    // Custom arm spots
    const armPart = side === 'left' ? 'leftArm' : 'rightArm';
    const armSpots = s.spots.filter((sp) => sp.part === armPart);
    if (armSpots.length > 0 && len > 24) {
      const armAng = Math.atan2(dy, dx);
      ctx.save();
      traceArmPath();
      ctx.clip();
      for (const sp of armSpots) {
        const frac = Math.max(0.1, Math.min(0.9, sp.x));
        ctx.globalAlpha = sp.opacity ?? 0.85;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.ellipse(
          sx + ux * (len * frac) + nx * sp.y,
          sy + uy * (len * frac) + ny * sp.y,
          Math.max(2, sp.rx),
          Math.max(2, sp.ry),
          armAng + (sp.rotation || 0),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.restore();
    }

    // Mitten paw ball
    ctx.save();
    if (!s.isDarkBase) {
      ctx.shadowColor = 'rgba(36, 32, 30, 0.22)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.5;
    }
    ctx.fillStyle = s.pawColor;
    ctx.beginPath();
    ctx.ellipse(px, py, pawRx, pawRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const edgeColor = s.pawOutlineColor || s.outlineColor;
    if (edgeColor) {
      ctx.lineWidth = 1.65;
      ctx.lineCap = 'round';
      for (const sgn of [-1, 1]) {
        const startFrac = withCrease ? 0.16 : 0.08;
        const esx = sx + ux * (len * startFrac) + nx * sgn * (rShoulder * (1 - startFrac * 0.16));
        const esy = sy + uy * (len * startFrac) + ny * sgn * (rShoulder * (1 - startFrac * 0.16));
        ctx.strokeStyle = edgeColor;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.moveTo(esx, esy);
        ctx.quadraticCurveTo(
          (sx + wx) * 0.5 + nx * sgn * (rShoulder * 0.84),
          (sy + wy) * 0.5 + ny * sgn * (rShoulder * 0.84),
          wx + nx * sgn * rWrist,
          wy + ny * sgn * rWrist,
        );
        ctx.stroke();
      }
      const pawAng = Math.atan2(dy, dx);
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = edgeColor;
      ctx.beginPath();
      ctx.ellipse(px, py, pawRx, pawRy, 0, pawAng - Math.PI * 0.62, pawAng + Math.PI * 0.62);
      ctx.stroke();
    } else if (s.armCreaseColor && withCrease && len > 28) {
      for (const sgn of [-1, 1]) {
        const csx = sx + ux * (len * 0.18) + nx * sgn * (rShoulder * 0.86);
        const csy = sy + uy * (len * 0.18) + ny * sgn * (rShoulder * 0.86);
        const cex = sx + ux * (len * 0.72) + nx * sgn * (rWrist * 1.02);
        const cey = sy + uy * (len * 0.72) + ny * sgn * (rWrist * 1.02);
        ctx.strokeStyle = s.armCreaseColor;
        ctx.lineWidth = 1.3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(csx, csy);
        ctx.lineTo(cex, cey);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawCustomBentArm(
    ctx: CanvasRenderingContext2D,
    s: ResolvedSkin,
    paw: PawState,
    breath: number,
    alpha: number,
  ): void {
    const sh = this.getLiveShoulder(paw, breath);
    const cp = this.getLiveCurledPawPos(paw, breath);
    const sign = paw.side === 'left' ? -1 : 1;
    const elbowX = sh.x + sign * 8;
    const elbowY = cp.y + 8;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = s.armColor;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y);
    ctx.quadraticCurveTo(elbowX, elbowY, cp.x, cp.y);
    ctx.stroke();

    const armPart = paw.side === 'left' ? 'leftArm' : 'rightArm';
    for (const sp of s.spots) {
      if (sp.part !== armPart) continue;
      ctx.save();
      ctx.globalAlpha = alpha * (sp.opacity ?? 0.82);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.ellipse((elbowX + cp.x) * 0.5, (elbowY + cp.y) * 0.5, Math.min(8, sp.rx), Math.min(6, sp.ry), -0.3 * sign, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = s.pawColor;
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, 12.5, 11.0, sign * 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = s.pawOutlineColor || s.legLineColor;
    ctx.lineWidth = 1.55;
    ctx.beginPath();
    ctx.moveTo(elbowX + sign * 8, elbowY - 16);
    ctx.quadraticCurveTo(elbowX + sign * 4, elbowY + 12, cp.x + sign * 2, cp.y + 10);
    ctx.quadraticCurveTo(cp.x - sign * 11, cp.y + 8, cp.x - sign * 12, cp.y - 4);
    ctx.stroke();
    ctx.restore();
  }

  private drawCustomIdleLegDetails(
    ctx: CanvasRenderingContext2D,
    s: ResolvedSkin,
    paw: PawState,
    topSp: Vec2,
    midSp: Vec2,
    botSp: Vec2,
    sign: -1 | 1,
    outerTopX: number,
    outerBotX: number,
    innerTopX: number,
    innerBotX: number,
  ): void {
    const armPart = paw.side === 'left' ? 'leftArm' : 'rightArm';
    for (const sp of s.spots) {
      if (sp.part !== armPart) continue;
      ctx.save();
      ctx.globalAlpha = sp.opacity ?? 0.82;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.ellipse(midSp.x + sign * 21, midSp.y + (sp.x - 0.5) * 28, Math.max(3, sp.rx * 0.8), Math.max(3, sp.ry * 1.1), 0.2 * sign, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Optional cute white mittens at the bottom of idle seated legs when pawColor differs from furColor!
    if (s.pawColor !== s.furColor) {
      ctx.save();
      ctx.fillStyle = s.pawColor;
      ctx.beginPath();
      ctx.ellipse(botSp.x + sign * 22, botSp.y - 4, 13.5, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = s.legLineColor;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(outerTopX, topSp.y);
    ctx.quadraticCurveTo(midSp.x + sign * 41, midSp.y, outerBotX, botSp.y - 1);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(innerTopX, topSp.y + 10);
    ctx.lineTo(innerBotX, botSp.y - 1);
    ctx.stroke();
  }

  private drawSkinBodyFx(
    ctx: CanvasRenderingContext2D,
    fx: 'starry' | 'aurora',
    hcx: number,
    hcy: number,
    basePt: Vec2,
  ): void {
    const t = this.elapsed;
    ctx.save();
    if (fx === 'aurora') {
      const shift = Math.sin(t * 1.45) * 32;
      const g = ctx.createLinearGradient(
        hcx - 80 + shift,
        hcy - 50,
        basePt.x + 85 - shift,
        basePt.y + 10,
      );
      g.addColorStop(0.0, 'rgba(0, 245, 212, 0.36)');
      g.addColorStop(0.38, 'rgba(56, 189, 248, 0.24)');
      g.addColorStop(0.7, 'rgba(255, 77, 255, 0.34)');
      g.addColorStop(1.0, 'rgba(184, 255, 59, 0.28)');
      ctx.fillStyle = g;
      ctx.fillRect(hcx - 120, hcy - 70, 240, 280);

      // Flowing aurora ribbons
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.35)';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hcx - 72, hcy + 36 + Math.sin(t * 2.0) * 8);
      ctx.bezierCurveTo(
        hcx - 20,
        hcy + 14 + Math.cos(t * 1.8) * 10,
        hcx + 25,
        hcy + 68 + Math.sin(t * 2.2) * 10,
        hcx + 76,
        hcy + 46 + Math.cos(t * 1.7) * 8,
      );
      ctx.stroke();
    } else if (fx === 'starry') {
      // Nebula radial glow
      const neb = ctx.createRadialGradient(
        hcx + Math.sin(t * 0.8) * 18,
        hcy + 66 + Math.cos(t * 0.7) * 14,
        12,
        hcx,
        hcy + 70,
        120,
      );
      neb.addColorStop(0.0, 'rgba(128, 90, 213, 0.44)');
      neb.addColorStop(0.55, 'rgba(56, 189, 248, 0.22)');
      neb.addColorStop(1.0, 'rgba(14, 19, 41, 0)');
      ctx.fillStyle = neb;
      ctx.fillRect(hcx - 120, hcy - 70, 240, 280);

      // Deterministic twinkling star sparkles
      for (let i = 0; i < 18; i++) {
        const sx = hcx + Math.sin(i * 12.9898 + 1.3) * 58;
        const sy = hcy + 58 + Math.cos(i * 78.233 + 0.7) * 88;
        const twinkle = 0.25 + 0.75 * Math.pow(Math.max(0, Math.sin(t * (2.2 + (i % 5) * 0.45) + i * 1.7)), 2);
        const r = (i % 3 === 0 ? 3.2 : 2.1) * twinkle;
        ctx.fillStyle = i % 4 === 0 ? '#ffd166' : i % 3 === 0 ? '#72efdd' : '#ffffff';
        ctx.globalAlpha = 0.25 + 0.72 * twinkle;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.6, r * 0.45), 0, Math.PI * 2);
        ctx.fill();
        if (i % 3 === 0 && r > 1.3) {
          ctx.beginPath();
          ctx.moveTo(sx - r * 1.6, sy);
          ctx.lineTo(sx + r * 1.6, sy);
          ctx.moveTo(sx, sy - r * 1.6);
          ctx.lineTo(sx, sy + r * 1.6);
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  private drawFourPointSparkle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    color: string,
    alpha = 1,
    glowColor?: string,
  ): void {
    if (alpha <= 0.02 || r <= 0.2) return;
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
    ctx.translate(x, y);
    if (glowColor) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = r * 2.2;
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(0, 0, r * 0.92, 0);
    ctx.quadraticCurveTo(0, 0, 0, r);
    ctx.quadraticCurveTo(0, 0, -r * 0.92, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(0.55, r * 0.24), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawHeadAccessory(ctx: CanvasRenderingContext2D, wShift: number): void {
    const acc = this.equippedAccessory;
    if (!acc || acc === 'none') return;

    const t = this.elapsed;
    const bounce = this.bodyBob * 2.2;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (acc === 'acc-egg') {
      const x = wShift * 0.35;
      const y = -35 - bounce * 0.6;
      const wobbleX = Math.sin(t * 7.2) * (0.4 + this.typingEnergy * 1.4);
      const wobbleY = Math.cos(t * 6.5) * (0.3 + this.bodyBob * 1.2);
      ctx.translate(x, y);

      // Soft drop shadow
      ctx.save();
      ctx.shadowColor = 'rgba(20, 18, 16, 0.28)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.8;
      // Wavy fried egg white
      ctx.fillStyle = '#fffdf7';
      ctx.strokeStyle = '#5d4e3c';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-16, 1);
      ctx.bezierCurveTo(-18, -6, -8, -9, 0, -7);
      ctx.bezierCurveTo(9, -10, 19, -5, 16, 2);
      ctx.bezierCurveTo(18, 8, 7, 10, -2, 8);
      ctx.bezierCurveTo(-11, 10, -18, 6, -16, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Golden yolk
      const yg = ctx.createRadialGradient(-2 + wobbleX, -2 + wobbleY, 1, wobbleX, wobbleY, 8);
      yg.addColorStop(0.0, '#ffe45e');
      yg.addColorStop(0.65, '#f59e0b');
      yg.addColorStop(1.0, '#d97706');
      ctx.fillStyle = yg;
      ctx.beginPath();
      ctx.ellipse(wobbleX, wobbleY - 0.5, 7.6, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(wobbleX - 2.4, wobbleY - 2.3, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (acc === 'acc-sprout') {
      const sway = Math.max(-0.38, Math.min(0.38, -this.typingSwayVel * 0.024 + Math.sin(t * 2.8) * 0.09));
      ctx.translate(wShift * 0.3, -34);
      ctx.rotate(sway);

      // Stem
      ctx.strokeStyle = '#4d7c0f';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.quadraticCurveTo(2, -10, 0, -20);
      ctx.stroke();

      // Twin fresh leaves
      for (const side of [-1, 1] as const) {
        ctx.save();
        ctx.translate(0, -19);
        ctx.rotate(side * 0.55);
        ctx.fillStyle = side === -1 ? '#84cc16' : '#a3e635';
        ctx.strokeStyle = '#365314';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(side * 6, -7, side * 15, -5, side * 14, 1);
        ctx.bezierCurveTo(side * 10, 6, side * 4, 4, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else if (acc === 'acc-beret') {
      // Classic tilted French burgundy wool beret sitting snugly between ears
      ctx.translate(wShift * 0.35 + 4, -36 - bounce * 0.5);
      ctx.rotate(0.16);

      // Tiny top beret stem
      ctx.strokeStyle = '#4c0519';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(1, -13);
      ctx.quadraticCurveTo(2.5, -17.5, 5.5, -17);
      ctx.stroke();

      ctx.save();
      ctx.shadowColor = 'rgba(20, 8, 12, 0.34)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;
      const bg = ctx.createLinearGradient(-18, -14, 18, 6);
      bg.addColorStop(0.0, '#fb7185');
      bg.addColorStop(0.45, '#be123c');
      bg.addColorStop(1.0, '#881337');
      ctx.fillStyle = bg;
      ctx.strokeStyle = '#4c0519';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(-21, 1);
      ctx.bezierCurveTo(-24, -10, -10, -16, 4, -14);
      ctx.bezierCurveTo(18, -12.5, 25, -5, 21, 3);
      ctx.bezierCurveTo(16, 7.5, -15, 7.5, -21, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Soft wool fold & ribbed headband rim
      ctx.strokeStyle = 'rgba(255, 228, 230, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-12, -7.5);
      ctx.quadraticCurveTo(0, -10.5, 13, -6);
      ctx.stroke();

      ctx.strokeStyle = '#4c0519';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-17.5, 3.2);
      ctx.quadraticCurveTo(0, 6.8, 18.5, 3.5);
      ctx.stroke();
    } else if (acc === 'acc-cap') {
      // Trendy streetwear baseball cap with slate crown & lime curved visor
      ctx.translate(wShift * 0.35, -34 - bounce * 0.45);
      ctx.rotate(-0.06);

      ctx.save();
      ctx.shadowColor = 'rgba(12, 16, 24, 0.36)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;
      // Structured crown
      const cg = ctx.createLinearGradient(0, -17, 0, 3);
      cg.addColorStop(0, '#334155');
      cg.addColorStop(1, '#0f172a');
      ctx.fillStyle = cg;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-18, 2);
      ctx.bezierCurveTo(-18, -15, 18, -15, 18, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Curved lime brim
      ctx.fillStyle = '#c8f538';
      ctx.strokeStyle = '#365314';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(-19, 1.5);
      ctx.quadraticCurveTo(2, -1.5, 25, 3.5);
      ctx.quadraticCurveTo(27, 6.2, 20, 7.2);
      ctx.quadraticCurveTo(0, 5.8, -19, 4.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Panel seam & top button
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(0, 1);
      ctx.stroke();
      ctx.fillStyle = '#c8f538';
      ctx.beginPath();
      ctx.arc(0, -12.2, 2.0, 0, Math.PI * 2);
      ctx.fill();
    } else if (acc === 'acc-chef') {
      // Puffy pleated Michelin chef toque hat that bounces softly with typing
      const squish = 1 + this.bodyBob * 0.08;
      ctx.translate(wShift * 0.35, -34 - bounce * 0.65);
      ctx.scale(1 / Math.sqrt(squish), squish);

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;
      const tg = ctx.createLinearGradient(0, -28, 0, 4);
      tg.addColorStop(0, '#ffffff');
      tg.addColorStop(1, '#e2e8f0');
      ctx.fillStyle = tg;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-14, 2);
      ctx.lineTo(-14, -8);
      ctx.bezierCurveTo(-22, -10, -22, -22, -11, -21);
      ctx.bezierCurveTo(-8, -29, 8, -29, 11, -21);
      ctx.bezierCurveTo(22, -22, 22, -10, 14, -8);
      ctx.lineTo(14, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Hat band & vertical pleats
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-14, -4);
      ctx.quadraticCurveTo(0, -2.5, 14, -4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
      ctx.lineWidth = 1.1;
      for (const px of [-6.5, 0, 6.5]) {
        ctx.beginPath();
        ctx.moveTo(px, -18);
        ctx.lineTo(px * 0.85, -7);
        ctx.stroke();
      }
    } else if (acc === 'acc-witch') {
      // [LEGENDARY] Arcane Astral Wizard Hat with 3D depth-sorted golden star-orbit, crescent moon & rising stardust
      const tipSway = Math.max(-0.25, Math.min(0.25, -this.typingSwayVel * 0.018 + Math.sin(t * 2.5) * 0.05));
      ctx.translate(wShift * 0.35, -34 - bounce * 0.5);

      const orbitTilt = -0.18;
      const orbitRx = 26;
      const orbitRy = 6.8;
      const orbitCy = -14;

      // 1) Floating arcane stardust motes rising around brim (back layer)
      for (let i = 0; i < 5; i++) {
        const phase = (t * 0.48 + i * 0.21) % 1;
        const fade = Math.sin(phase * Math.PI);
        const mx = Math.sin(i * 2.3 + t * 1.4) * (20 + (i % 2) * 5);
        const my = 2 - phase * 32;
        this.drawFourPointSparkle(
          ctx,
          mx,
          my,
          2.2 + (i % 2) * 0.9,
          i % 2 === 0 ? '#fde047' : '#d8b4fe',
          fade * 0.88,
          '#a855f7',
        );
      }

      // 2) Back half of 3D Arcane Star-Orbit (behind hat cone: sin(a) < 0)
      ctx.save();
      ctx.translate(0, orbitCy);
      ctx.rotate(orbitTilt);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.38)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, orbitRx, orbitRy, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const ang = t * 2.1 + (k * Math.PI * 2) / 3;
        if (Math.sin(ang) < 0) {
          const ox = Math.cos(ang) * orbitRx;
          const oy = Math.sin(ang) * orbitRy;
          this.drawFourPointSparkle(ctx, ox, oy, 2.8, k === 0 ? '#fde047' : '#c084fc', 0.65, '#a855f7');
        }
      }
      ctx.restore();

      // 3) Hat brim & sculpted pointed wizard cone with arcane violet bloom
      ctx.save();
      ctx.shadowColor = 'rgba(168, 85, 247, 0.58)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 1;
      const brimG = ctx.createLinearGradient(-27, 0, 27, 0);
      brimG.addColorStop(0, '#3b0764');
      brimG.addColorStop(0.5, '#6d28d9');
      brimG.addColorStop(1, '#3b0764');
      ctx.fillStyle = brimG;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.ellipse(0, 1.5, 27.5, 6.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const wg = ctx.createLinearGradient(0, -35, 0, 2);
      wg.addColorStop(0, '#9333ea');
      wg.addColorStop(0.5, '#5b21b6');
      wg.addColorStop(1, '#2e1065');
      ctx.fillStyle = wg;
      ctx.strokeStyle = '#1e1b4b';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(-15.5, 0.5);
      ctx.quadraticCurveTo(-8, -22, 6 + tipSway * 16, -34);
      ctx.quadraticCurveTo(10 + tipSway * 12, -20, 15.5, 0.5);
      ctx.quadraticCurveTo(0, 4.5, -15.5, 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Gold ribbon band & arcane gem buckle
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-14.2, -2.5);
      ctx.quadraticCurveTo(0, 1.2, 14.2, -2.5);
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(-3.8, -4.4, 7.6, 5.8, 1.2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a855f7';
      ctx.beginPath();
      ctx.arc(0, -1.5, 1.6, 0, Math.PI * 2);
      ctx.fill();

      // 4) Front half of 3D Arcane Star-Orbit (in front of hat cone: sin(a) >= 0) + orbiting crescent moon!
      ctx.save();
      ctx.translate(0, orbitCy);
      ctx.rotate(orbitTilt);
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 8;
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, orbitRx, orbitRy, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(0, orbitCy);
      ctx.rotate(orbitTilt);
      for (let k = 0; k < 3; k++) {
        const ang = t * 2.1 + (k * Math.PI * 2) / 3;
        if (Math.sin(ang) >= 0) {
          const ox = Math.cos(ang) * orbitRx;
          const oy = Math.sin(ang) * orbitRy;
          if (k === 0) {
            // Glowing golden crescent moon sprite
            ctx.save();
            ctx.translate(ox, oy);
            ctx.shadowColor = '#fde047';
            ctx.shadowBlur = 8;
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.arc(0, 0, 3.8, 0.25 * Math.PI, 1.75 * Math.PI, false);
            ctx.arc(1.5, -0.5, 3.0, 1.65 * Math.PI, 0.35 * Math.PI, true);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          } else {
            this.drawFourPointSparkle(ctx, ox, oy, 3.8, k === 1 ? '#fde047' : '#e9d5ff', 0.98, '#fde047');
          }
        }
      }
      ctx.restore();

      // 5) Luminous 4-point star dangling on fine gold thread from crooked tip
      const tipX = 6 + tipSway * 16;
      const sx = 12.5 + tipSway * 17;
      const sy = -25.5 + Math.sin(t * 4.2) * 1.6;
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(tipX, -33.5);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      this.drawFourPointSparkle(ctx, sx, sy, 4.6, '#fde047', 1, '#f59e0b');
    } else if (acc === 'acc-crown') {
      // [EPIC] Royal Jeweled Golden Crown with warm golden halo & 3 floating diamond starlights
      ctx.translate(wShift * 0.35 + 7, -38 - bounce * 0.5);
      ctx.rotate(0.14);

      const pulse = 0.75 + 0.25 * Math.sin(t * 3.4);
      ctx.save();
      ctx.shadowColor = `rgba(251, 191, 36, ${(0.72 * pulse).toFixed(2)})`;
      ctx.shadowBlur = 11;
      const cg = ctx.createLinearGradient(-12, -16, 12, 6);
      cg.addColorStop(0.0, '#fef9c3');
      cg.addColorStop(0.45, '#fbbf24');
      cg.addColorStop(1.0, '#b45309');
      ctx.fillStyle = cg;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-13.5, 5);
      ctx.lineTo(-15.5, -10.5);
      ctx.lineTo(-6.2, -3);
      ctx.lineTo(0, -16);
      ctx.lineTo(6.2, -3);
      ctx.lineTo(15.5, -10.5);
      ctx.lineTo(13.5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Crown spire pearls
      ctx.fillStyle = '#fef9c3';
      for (const [px, py] of [
        [-15.5, -11.2],
        [0, -16.8],
        [15.5, -11.2],
      ] as const) {
        ctx.beginPath();
        ctx.arc(px, py, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Three royal faceted gems (center ruby, left sapphire, right emerald)
      for (const [gx, gy, gr, col] of [
        [0, 0.2, 2.5, '#ef4444'],
        [-8.2, 1.2, 1.8, '#38bdf8'],
        [8.2, 1.2, 1.8, '#10b981'],
      ] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(gx - gr * 0.3, gy - gr * 0.3, gr * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // Epic VFX: Twinkling diamond starlights hovering near the spires
      for (const [idx, sx, sy] of [
        [0, -18, -14],
        [1, 0, -21.5],
        [2, 18, -14],
      ] as const) {
        const tw = Math.max(0, Math.sin(t * 3.8 + idx * 2.1));
        this.drawFourPointSparkle(ctx, sx, sy - tw * 1.8, 3.4 * tw + 0.8, '#fef08a', tw * 0.95, '#fbbf24');
      }
    } else if (acc === 'acc-headset') {
      // Sleek single-ear wireless office headset with slim boom mic
      ctx.translate(wShift * 0.35, -16 - bounce * 0.3);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(-40, 12);
      ctx.bezierCurveTo(-40, -24, 38, -24, 38, 10);
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-34, -4);
      ctx.bezierCurveTo(-22, -21, 22, -21, 34, -4);
      ctx.stroke();

      // Left earcup with cyan status LED
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-47, 4, 11, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-43, 13, 2.0, 0, Math.PI * 2);
      ctx.fill();

      // Slim boom mic curving toward cheek
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-41, 21);
      ctx.quadraticCurveTo(-36, 33, -17, 34);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(-15, 34, 3.6, 2.2, 0.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (acc === 'acc-nurse') {
      // Crisp pleated white nurse cap with crimson cross emblem
      ctx.translate(wShift * 0.35, -34 - bounce * 0.5);
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.8;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-22, 3);
      ctx.lineTo(-17, -14);
      ctx.quadraticCurveTo(0, -19, 17, -14);
      ctx.lineTo(22, 3);
      ctx.quadraticCurveTo(0, 6.5, -22, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Folded cuff & red cross
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-18, -1.5);
      ctx.quadraticCurveTo(0, 1.5, 18, -1.5);
      ctx.stroke();

      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, -11.5);
      ctx.lineTo(0, -3.5);
      ctx.moveTo(-4, -7.5);
      ctx.lineTo(4, -7.5);
      ctx.stroke();
    } else if (acc === 'acc-grad') {
      // Black mortarboard graduation cap with swinging gold tassel
      const tasselSway = Math.max(-7, Math.min(7, -this.typingSwayVel * 0.45 + Math.sin(t * 2.6) * 1.4));
      ctx.translate(wShift * 0.35, -35 - bounce * 0.5);

      ctx.save();
      ctx.shadowColor = 'rgba(10, 12, 18, 0.42)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;
      // Skullcap base
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-13, -3);
      ctx.lineTo(-13, 4);
      ctx.quadraticCurveTo(0, 8, 13, 4);
      ctx.lineTo(13, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Flat diamond mortarboard
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(26, -5);
      ctx.lineTo(0, 4);
      ctx.lineTo(-26, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Gold button & dangling tassel
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(0, -5.5);
      ctx.quadraticCurveTo(14, -5.5, 21, -2.5);
      ctx.quadraticCurveTo(22 + tasselSway * 0.4, 5, 20 + tasselSway, 12);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, -5.5, 2.0, 0, Math.PI * 2);
      ctx.arc(20 + tasselSway, 13, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (acc === 'acc-aviator') {
      // [EPIC] Sky-Stream Aviator Cap with dynamic HUD lens shimmer & slipstream wind-sparks
      ctx.translate(wShift * 0.35, -33 - bounce * 0.45);

      // Epic slipstream wind trails on both sides
      const streamBoost = 0.45 + Math.min(0.55, this.typingEnergy * 0.7);
      for (const sgn of [-1, 1] as const) {
        const phase = (t * 1.4 + (sgn > 0 ? 0.5 : 0)) % 1;
        const alpha = Math.sin(phase * Math.PI) * streamBoost;
        ctx.strokeStyle = `rgba(125, 211, 252, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sgn * 20, -3);
        ctx.quadraticCurveTo(sgn * (26 + phase * 8), -6 - phase * 4, sgn * (30 + phase * 11), -2 - phase * 5);
        ctx.stroke();
      }

      ctx.save();
      ctx.shadowColor = 'rgba(56, 189, 248, 0.34)';
      ctx.shadowBlur = 7;
      const lg = ctx.createLinearGradient(0, -18, 0, 5);
      lg.addColorStop(0, '#b45309');
      lg.addColorStop(1, '#78350f');
      ctx.fillStyle = lg;
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(-22, 3);
      ctx.bezierCurveTo(-22, -18, 22, -18, 22, 3);
      ctx.quadraticCurveTo(0, 7, -22, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Goggle strap & twin brass goggles with animated sky-cyan sheen sweep
      ctx.strokeStyle = '#29160a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-21, -2);
      ctx.lineTo(21, -2);
      ctx.stroke();

      const sweepX = ((t * 1.15) % 2.2) * 18 - 16;
      for (const gx of [-9.5, 9.5]) {
        ctx.save();
        const lens = ctx.createRadialGradient(gx - 2, -4, 1, gx, -2, 7.5);
        lens.addColorStop(0, '#e0f2fe');
        lens.addColorStop(0.55, '#38bdf8');
        lens.addColorStop(1, '#0369a1');
        ctx.fillStyle = lens;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(gx, -2.5, 7.5, 6.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(gx, -2.5, 6.6, 5.3, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(gx + sweepX - 5, -9);
        ctx.lineTo(gx + sweepX + 3, 5);
        ctx.stroke();
        ctx.restore();
      }
      const glintAlpha = Math.max(0, Math.sin(t * 3.6));
      this.drawFourPointSparkle(ctx, 15.5, -6.5, 2.8, '#bae6fd', glintAlpha * 0.9, '#38bdf8');
    } else if (acc === 'acc-pilot') {
      // [EPIC] Ace Captain Cap with radiant golden wing emblem & sweeping starlight sheen
      ctx.translate(wShift * 0.35, -35 - bounce * 0.5);
      ctx.save();
      ctx.shadowColor = 'rgba(96, 165, 250, 0.45)';
      ctx.shadowBlur = 9;
      const pg = ctx.createLinearGradient(0, -18, 0, 3);
      pg.addColorStop(0, '#3b82f6');
      pg.addColorStop(0.45, '#1e3a8a');
      pg.addColorStop(1, '#172554');
      ctx.fillStyle = pg;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(-17, 1);
      ctx.lineTo(-24, -10);
      ctx.quadraticCurveTo(0, -19, 24, -10);
      ctx.lineTo(17, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glossy black visor
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.moveTo(-18, 1);
      ctx.quadraticCurveTo(0, 9.5, 18, 1);
      ctx.quadraticCurveTo(0, 3.5, -18, 1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Gold chin braid & glowing winged emblem
      ctx.save();
      ctx.shadowColor = 'rgba(253, 224, 71, 0.72)';
      ctx.shadowBlur = 7;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-16.5, 0.5);
      ctx.quadraticCurveTo(0, 3.8, 16.5, 0.5);
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(-10, -7);
      ctx.lineTo(10, -7);
      ctx.lineTo(5, -3.5);
      ctx.lineTo(0, -1.5);
      ctx.lineTo(-5, -3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, -5.5, 2.0, 0, Math.PI * 2);
      ctx.fill();

      // Epic VFX: Twin alternating starlight glints on badge & visor
      const g1 = Math.max(0, Math.sin(t * 3.5));
      const g2 = Math.max(0, Math.sin(t * 3.5 + 2.2));
      this.drawFourPointSparkle(ctx, -9.5, -7.2, 3.2 * g1 + 0.6, '#fef08a', g1 * 0.95, '#fbbf24');
      this.drawFourPointSparkle(ctx, 11, 3.2, 2.8 * g2 + 0.5, '#bae6fd', g2 * 0.85, '#60a5fa');
    } else if (acc === 'acc-hairclip-hr') {
      // Refined tortoiseshell & pearl side hairclip perched neatly by the ear
      ctx.translate(wShift * 0.35 - 22, -26 - bounce * 0.4);
      ctx.rotate(-0.32);

      ctx.save();
      ctx.shadowColor = 'rgba(20, 12, 8, 0.32)';
      ctx.shadowBlur = 3.5;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = '#92400e';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-12, -3.5, 24, 7, 3.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      for (const [px, r] of [
        [-6.5, 2.5],
        [0, 3.0],
        [6.5, 2.5],
      ] as const) {
        const pg = ctx.createRadialGradient(px - 0.8, -0.8, 0.3, px, 0, r);
        pg.addColorStop(0, '#ffffff');
        pg.addColorStop(0.65, '#fef3c7');
        pg.addColorStop(1, '#cbd5e1');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, 0, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (acc === 'acc-glasses-gold') {
      // Refined thin gold wire-frame round intellectual glasses (lifts in privacy mode)
      const lift = this.privacyClose > 0.35 ? -20 * this.privacyClose : 0;
      ctx.translate(wShift, -1 + lift);

      // Subtle glass lens fill + gold circular frames
      for (const gx of [-18.5, 18.5]) {
        ctx.fillStyle = 'rgba(186, 230, 253, 0.14)';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(gx, 0, 13.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Delicate specular lens glint
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(gx, 0, 9.5, -Math.PI * 0.78, -Math.PI * 0.55);
        ctx.stroke();
      }
      // Arch bridge & slim temples
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-5, -1);
      ctx.quadraticCurveTo(0, -4.5, 5, -1);
      ctx.moveTo(-32, -1);
      ctx.lineTo(-39, -3);
      ctx.moveTo(32, -1);
      ctx.lineTo(39, -3);
      ctx.stroke();
    } else if (acc === 'acc-judge') {
      // Classic silver-white curled barrister/legal wig perched neatly on crown
      ctx.translate(wShift * 0.35, -30 - bounce * 0.45);
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.32)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;
      const wg = ctx.createLinearGradient(0, -18, 0, 18);
      wg.addColorStop(0, '#ffffff');
      wg.addColorStop(1, '#cbd5e1');
      ctx.fillStyle = wg;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.35;

      // Top curled crown dome
      ctx.beginPath();
      ctx.ellipse(0, -7, 21, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Side stacked barrister curls
      for (const sgn of [-1, 1] as const) {
        for (const [cx, cy, rx, ry] of [
          [sgn * 22, -1, 7, 5],
          [sgn * 24, 6, 7.2, 5],
          [sgn * 22, 13, 6.5, 4.5],
        ] as const) {
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, sgn * 0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
      // Horizontal hair ridges across crown
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-14, -9);
      ctx.quadraticCurveTo(0, -5, 14, -9);
      ctx.moveTo(-15, -4);
      ctx.quadraticCurveTo(0, 0, 15, -4);
      ctx.stroke();
    } else if (acc === 'acc-halo') {
      // [LEGENDARY] Cyber Sacred Neon Halo with double luminous ring, feather motes & 4-star orbit
      const floatY = -50 + Math.sin(t * 3.2) * 2.6;
      ctx.translate(wShift * 0.3, floatY);

      // Gentle rising sacred light motes
      for (let m = 0; m < 4; m++) {
        const mp = (t * 0.52 + m * 0.25) % 1;
        const ma = Math.sin(mp * Math.PI) * 0.72;
        const mx = Math.sin(m * 1.9 + t * 1.6) * 20;
        const my = 5 - mp * 18;
        ctx.fillStyle = m % 2 === 0 ? `rgba(94, 234, 212, ${ma.toFixed(2)})` : `rgba(254, 240, 138, ${ma.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(mx, my, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft outer sacred cyan-gold aura ring
      ctx.save();
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.32)';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 24.5, 7.6, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.shadowColor = '#2dd4bf';
      ctx.shadowBlur = 14;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 23, 6.8, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ecfeff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, -0.4, 23, 6.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 4 orbiting 4-point starlight sprites with perspective depth scaling
      for (let k = 0; k < 4; k++) {
        const ang = t * 2.3 + (k * Math.PI) / 2;
        const ox = Math.cos(ang) * 28;
        const oy = Math.sin(ang) * 8.2;
        const depth = 0.75 + 0.35 * ((Math.sin(ang) + 1) * 0.5);
        const isCyan = k % 2 === 0;
        this.drawFourPointSparkle(
          ctx,
          ox,
          oy,
          3.5 * depth,
          isCyan ? '#5eead4' : '#fde047',
          0.55 + 0.45 * depth,
          isCyan ? '#2dd4bf' : '#f59e0b',
        );
      }
    } else if (acc === 'acc-battery-low') {
      // Floating 1% Low-Battery Capsule above head (pulses faster when typing frantically)
      const floatY = -49 + Math.sin(t * 2.8) * 2.2;
      const blinkSpeed = 4.2 + this.typingEnergy * 6.5;
      const redPulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * blinkSpeed));
      ctx.translate(wShift * 0.3, floatY);

      ctx.save();
      ctx.shadowColor = `rgba(239, 68, 68, ${(0.55 * redPulse).toFixed(2)})`;
      ctx.shadowBlur = 9;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-16, -7.5, 30, 15, 4);
      ctx.fill();
      ctx.stroke();

      // Positive battery terminal nub
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.roundRect(14.5, -3.2, 2.8, 6.4, 1.2);
      ctx.fill();

      // Blinking critical 1% red bar
      ctx.fillStyle = `rgba(239, 68, 68, ${redPulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.roundRect(-13.2, -4.8, 4.8, 9.6, 1.5);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#fca5a5';
      ctx.font = '800 8.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('1%', 2.5, 0.5);
    } else if (acc === 'acc-loading') {
      // [EPIC] Spinning Brain-Overload Buffering Ring above head
      const floatY = -51 + Math.sin(t * 3.0) * 2.2;
      ctx.translate(wShift * 0.3, floatY);

      // Faint track circle
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
      ctx.stroke();

      // Smoothly spinning dual-arc neon buffering spinner
      ctx.save();
      ctx.rotate(t * (4.2 + this.typingEnergy * 3.5));
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 9;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 11.5, 0, Math.PI * 1.15);
      ctx.stroke();

      ctx.strokeStyle = '#c8f538';
      ctx.beginPath();
      ctx.arc(0, 0, 11.5, Math.PI * 1.35, Math.PI * 1.72);
      ctx.stroke();
      ctx.restore();

      // Floating mini overload sparkles
      const sp = Math.max(0, Math.sin(t * 3.8));
      this.drawFourPointSparkle(ctx, 16.5, -7, 2.8 * sp + 0.5, '#fde047', sp * 0.9, '#38bdf8');
      this.drawFourPointSparkle(ctx, -16, 6, 2.4 * (1 - sp) + 0.5, '#7dd3fc', (1 - sp) * 0.85, '#38bdf8');
    }

    ctx.restore();
  }

  private drawRewardPopups(ctx: CanvasRenderingContext2D): void {
    if (this.privacyMode) return;

    for (const m of this.meritPops) {
      const t = m.age / m.life;
      const alpha = t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.45) / 0.55);
      if (alpha <= 0.01) continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(m.x, m.y);

      // [LEGENDARY] Expanding golden Zen lotus halo ripple + twin astral Zen sparks
      const ringR = 10 + t * 24;
      const ringAlpha = Math.max(0, (1 - t) * 0.68);
      ctx.strokeStyle = `rgba(253, 224, 71, ${ringAlpha.toFixed(2)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, ringR, ringR * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();

      this.drawFourPointSparkle(ctx, -24 - t * 6, -3 - t * 6, 2.6, '#fef08a', alpha * 0.85, '#f59e0b');
      this.drawFourPointSparkle(ctx, 24 + t * 6, -1 - t * 8, 2.2, '#fde047', alpha * 0.8, '#f59e0b');

      ctx.shadowColor = 'rgba(245, 158, 11, 0.85)';
      ctx.shadowBlur = 8;
      ctx.font = '800 13.5px "Segoe UI", "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(24, 16, 6, 0.9)';
      ctx.lineWidth = 3.4;
      ctx.strokeText(m.text, 0, 0);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(m.text, 0, 0);
      ctx.restore();
    }

    for (const c of this.coinPops) {
      const t = c.age / c.life;
      const alpha = t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.58) / 0.42);
      if (alpha <= 0.01) continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(c.x, c.y);

      const label = c.sub ? c.sub : `${c.text} 小鱼干`;
      ctx.font = '800 12px "Segoe UI", "PingFang SC", system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      const bw = tw + 30;
      const bh = 23;

      ctx.fillStyle = 'rgba(20, 22, 30, 0.9)';
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 1.3;
      this.roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 999);
      ctx.fill();
      ctx.stroke();

      // Crisp vector golden dried-fish icon on left of pill
      const fx = -bw / 2 + 12.5;
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(fx - 3.5, 0);
      ctx.lineTo(fx - 6.8, -3);
      ctx.lineTo(fx - 5.6, 0);
      ctx.lineTo(fx - 6.8, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(fx + 0.8, 0, 4.8, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.arc(fx + 3.2, -0.5, 0.75, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, fx + 8.5, 0.5);
      ctx.restore();
    }
  }

  private drawYawnMouth(ctx: CanvasRenderingContext2D, wShift: number): void {
    const p = 1 - this.stretchTimer / 2.3;
    const open = p < 0.16 ? p / 0.16 : p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
    if (open <= 0.05) return;
    ctx.save();
    ctx.fillStyle = '#e11d48';
    ctx.strokeStyle = '#3f1d28';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.ellipse(wShift, 20.5, 4.8 * open + 1.4, 6.4 * open + 1.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Little curled pink tongue inside yawn
    ctx.fillStyle = '#fda4af';
    ctx.beginPath();
    ctx.ellipse(wShift, 23.0, 3.2 * open, 2.2 * open, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawGroomTongue(ctx: CanvasRenderingContext2D, wShift: number): void {
    const eg = 3.2 - this.groomTimer;
    const peek = Math.sin((eg / 0.75) * Math.PI);
    if (peek <= 0.05) return;
    ctx.save();
    ctx.fillStyle = '#fb7185';
    ctx.strokeStyle = '#881337';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(wShift + this.groomSide * 2, 20.2 + peek * 2.5, 3.4, 3.8 * peek + 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawRibbonDriedFish(
    ctx: CanvasRenderingContext2D,
    scale: number,
    tailWag: number,
  ): void {
    ctx.save();
    ctx.scale(scale, scale);

    ctx.shadowColor = 'rgba(20, 14, 8, 0.36)';
    ctx.shadowBlur = 4.5;
    ctx.shadowOffsetY = 1.6;

    // Lively wagging forked fish tail on left
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-11.5, 0);
    ctx.lineTo(-20, -6.2 + tailWag);
    ctx.lineTo(-17.2, tailWag * 0.45);
    ctx.lineTo(-20, 6.2 + tailWag);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Plump savory golden dried-fish body
    const fg = ctx.createLinearGradient(0, -7, 0, 7);
    fg.addColorStop(0, '#fef9c3');
    fg.addColorStop(0.45, '#fbbf24');
    fg.addColorStop(1, '#b45309');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-12.5, 0);
    ctx.quadraticCurveTo(-2, -8.2, 12, -4.0);
    ctx.quadraticCurveTo(18, 0, 12, 4.0);
    ctx.quadraticCurveTo(-2, 8.2, -12.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Specular belly sheen, gill & grill stripes
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-6, -2.8);
    ctx.quadraticCurveTo(2, -4.6, 9, -2.2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(120, 53, 15, 0.68)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.arc(7.2, 0, 3.6, Math.PI * 0.68, Math.PI * 1.32);
    ctx.moveTo(-0.8, -3.6);
    ctx.lineTo(-1.8, 3.6);
    ctx.moveTo(-4.8, -3.1);
    ctx.lineTo(-5.6, 3.1);
    ctx.stroke();

    // Sparkling fish eye
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.arc(11.0, -1.1, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(11.4, -1.4, 0.5, 0, Math.PI * 2);
    ctx.fill();

    // Cute crimson-rose silk gift ribbon bow tied near tail peduncle!
    ctx.fillStyle = '#f43f5e';
    ctx.strokeStyle = '#881337';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-9.5, 0);
    ctx.lineTo(-13.5, -5.2);
    ctx.lineTo(-7.8, -4.2);
    ctx.closePath();
    ctx.moveTo(-9.5, 0);
    ctx.lineTo(-13.2, 5.4);
    ctx.lineTo(-7.6, 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Ribbon tails & center knot
    ctx.beginPath();
    ctx.moveTo(-9.8, 1.2);
    ctx.lineTo(-11.8, 7.6);
    ctx.moveTo(-8.8, 1.2);
    ctx.lineTo(-6.8, 7.4);
    ctx.stroke();
    ctx.fillStyle = '#fda4af';
    ctx.beginPath();
    ctx.arc(-9.5, 0, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawMouthGift(ctx: CanvasRenderingContext2D, wShift: number): void {
    const eg = 4.2 - this.giftTimer;
    if (eg < 0.65) return;

    // Rosy proud cheeks during both Act 2 & Act 3
    ctx.save();
    ctx.fillStyle = 'rgba(251, 113, 133, 0.42)';
    ctx.beginPath();
    ctx.ellipse(wShift - 29, 13, 8.2, 4.4, -0.08, 0, Math.PI * 2);
    ctx.ellipse(wShift + 29, 13, 8.2, 4.4, 0.08, 0, Math.PI * 2);
    ctx.fill();

    if (eg >= 2.05) {
      // Act 3: Paws hold the fish in front, while face beams a proud "w" smile!
      const smileAlpha = eg > 3.85 ? Math.max(0, (4.2 - eg) / 0.35) : 1;
      ctx.globalAlpha = smileAlpha;
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wShift - 6.8, 16.5);
      ctx.quadraticCurveTo(wShift - 3.4, 20.6, wShift, 16.5);
      ctx.quadraticCurveTo(wShift + 3.4, 20.6, wShift + 6.8, 16.5);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Act 2 (0.65..2.05s): Proudly holding the ribbon-wrapped golden dried fish in mouth!
    const appear =
      eg < 0.88 ? Math.max(0, (eg - 0.65) / 0.23) : eg > 1.88 ? Math.max(0, (2.05 - eg) / 0.17) : 1;
    if (appear <= 0.02) {
      ctx.restore();
      return;
    }
    const sway = Math.sin(this.elapsed * 6.8) * 0.11;
    const wag = Math.sin(this.elapsed * 16) * 2.2;

    ctx.globalAlpha = appear;
    ctx.translate(wShift, 21.8);
    ctx.rotate(0.1 + sway);
    this.drawRibbonDriedFish(ctx, 0.96 + appear * 0.14, wag);

    // Twinkling golden sparkles around the prized catch
    this.drawFourPointSparkle(ctx, 21, -7, 3.2, '#fef08a', appear * 0.9, '#f59e0b');
    this.drawFourPointSparkle(ctx, -22, -8, 2.5, '#fde047', appear * 0.75, '#f59e0b');
    ctx.restore();
  }

  private drawActionHeadExtras(
    ctx: CanvasRenderingContext2D,
    wShift: number,
    isDarkFur: boolean,
  ): void {
    if (this.privacyMode) return;
    if (this.stretchTimer > 0) {
      this.drawYawnMouth(ctx, wShift);
    } else if (this.groomTimer > 0 && 3.2 - this.groomTimer < 0.75) {
      this.drawGroomTongue(ctx, wShift);
    } else if (this.bobaTimer > 0) {
      const beg = 3.8 - this.bobaTimer;
      const env = beg < 0.25 ? beg / 0.25 : beg > 3.5 ? Math.max(0, (3.8 - beg) / 0.3) : 1;
      const slurp = 0.5 + 0.5 * Math.sin(beg * 20);
      ctx.save();
      ctx.globalAlpha = env;
      // Puffy rosy slurping cheeks
      ctx.fillStyle = 'rgba(251, 113, 133, 0.44)';
      ctx.beginPath();
      ctx.ellipse(wShift - 29, 13.5, 7.8 + slurp * 1.6, 4.4 + slurp * 0.8, 0, 0, Math.PI * 2);
      ctx.ellipse(wShift + 29, 13.5, 7.8 + slurp * 1.6, 4.4 + slurp * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      // Cute pursed "o" sipping mouth
      ctx.fillStyle = '#e11d48';
      ctx.strokeStyle = '#4c0519';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(wShift, 19.2, 2.4 + (1 - slurp) * 0.9, 2.9 + slurp * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (this.boxTimer > 0 && 6.4 - this.boxTimer >= 5.05 && 6.4 - this.boxTimer < 6.0) {
      const beg = 6.4 - this.boxTimer;
      const env = beg > 5.7 ? Math.max(0, (6.0 - beg) / 0.3) : 1;
      ctx.save();
      ctx.globalAlpha = env;
      ctx.fillStyle = '#fb7185';
      ctx.strokeStyle = '#881337';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(wShift - 5.2, 16.5);
      ctx.quadraticCurveTo(wShift, 15.6, wShift + 5.2, 16.5);
      ctx.quadraticCurveTo(wShift + 3.2, 23.2, wShift, 23.6);
      ctx.quadraticCurveTo(wShift - 3.2, 23.2, wShift - 5.2, 16.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (this.giftTimer > 0) {
      this.drawMouthGift(ctx, wShift);
    } else if (this.deliveryTimer > 0) {
      const deg = this.deliveryDuration - this.deliveryTimer;
      const env = deg > this.deliveryDuration - 0.55 ? Math.max(0, (this.deliveryDuration - deg) / 0.55) : 1;
      ctx.save();
      ctx.globalAlpha = env;
      // Warm excited rosy blush cheeks
      ctx.fillStyle = 'rgba(251, 113, 133, 0.48)';
      ctx.beginPath();
      ctx.ellipse(wShift - 29, 13, 8.6, 4.6, -0.08, 0, Math.PI * 2);
      ctx.ellipse(wShift + 29, 13, 8.6, 4.6, 0.08, 0, Math.PI * 2);
      ctx.fill();
      if (deg < 1.35) {
        // Surprised "哇！" gasping round pink mouth
        const gasp = 0.85 + 0.2 * Math.sin(deg * 14);
        ctx.fillStyle = '#f43f5e';
        ctx.strokeStyle = '#881337';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(wShift, 19.0, 3.0 * gasp, 3.7 * gasp, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Beaming happy open smile ("ω" + joyful pink mouth)
        ctx.fillStyle = '#fb7185';
        ctx.strokeStyle = '#881337';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(wShift - 5.4, 16.8);
        ctx.quadraticCurveTo(wShift, 15.8, wShift + 5.4, 16.8);
        ctx.quadraticCurveTo(wShift + 3.2, 23.4, wShift, 23.8);
        ctx.quadraticCurveTo(wShift - 3.2, 23.4, wShift - 5.4, 16.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Cool neon-rimmed sunglasses during groove mode!
    if (this.grooveTimer > 0) {
      const geg = 4.2 - this.grooveTimer;
      const fadeOut = geg > 3.85 ? Math.max(0, (4.2 - geg) / 0.35) : 1;
      const slideT = Math.min(1, geg / 0.32);
      const easeOut = 1 - Math.pow(1 - slideT, 3);
      const dropY = (1 - easeOut) * -22;

      ctx.save();
      ctx.globalAlpha = fadeOut;
      // Cool smug cat grin
      ctx.strokeStyle = isDarkFur ? '#fbcfe8' : '#334155';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wShift - 6.5, 17.5);
      ctx.quadraticCurveTo(wShift, 20.8, wShift + 7.5, 16.2);
      ctx.stroke();

      ctx.translate(wShift, -1.5 + dropY);
      ctx.shadowColor = 'rgba(15, 23, 42, 0.48)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;

      const frameGrad = ctx.createLinearGradient(-38, -8, 38, 8);
      frameGrad.addColorStop(0, '#22d3ee');
      frameGrad.addColorStop(0.5, '#e879f9');
      frameGrad.addColorStop(1, '#facc15');

      // Temples & bridge
      ctx.strokeStyle = frameGrad;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-42, -3);
      ctx.lineTo(42, -3);
      ctx.stroke();

      // Left & right angular cyber-shades lenses
      for (const side of [-1, 1]) {
        const lx = side * 22.5;
        const lg = ctx.createLinearGradient(lx - 15, -9, lx + 15, 9);
        lg.addColorStop(0, '#090d16');
        lg.addColorStop(0.65, '#1e1b4b');
        lg.addColorStop(1, '#312e81');
        ctx.fillStyle = lg;
        ctx.strokeStyle = frameGrad;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(lx - 16.5, -7.5);
        ctx.lineTo(lx + 16.5, -7.5);
        ctx.lineTo(lx + 14.0, 7.5);
        ctx.quadraticCurveTo(lx, 9.5, lx - 14.0, 7.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Animated diagonal lens glint sweep
        const sweep = ((geg * 1.35) % 1.4) - 0.2;
        const gx = lx - 12 + sweep * 24;
        if (gx > lx - 13 && gx < lx + 13) {
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(gx - 2.5, -5.5);
          ctx.lineTo(gx + 2.5, 5.5);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  /**
   * Computes exact anatomical neck anchor from live deformed BODY_SLICES[3..4]
   * so neckwear tracks extreme mouse-lean, typing sway, melt & stretch with zero clipping.
   */
  private getNeckCoords(
    neckL: Vec2,
    neckR: Vec2,
    chestL: Vec2,
    chestR: Vec2,
  ): {
    lx: number;
    ly: number;
    rx: number;
    ry: number;
    cx: number;
    cy: number;
    frontX: number;
    frontY: number;
    angle: number;
    halfW: number;
  } {
    // Interpolate slightly below neck indent (t ≈ 0.405) where a real collar rests
    const lx = neckL.x * 0.72 + chestL.x * 0.28;
    const ly = neckL.y * 0.72 + chestL.y * 0.28;
    const rx = neckR.x * 0.72 + chestR.x * 0.28;
    const ry = neckR.y * 0.72 + chestR.y * 0.28;
    const cx = (lx + rx) * 0.5;
    const cy = (ly + ry) * 0.5;
    const angle = Math.atan2(ry - ly, rx - lx);
    const halfW = Math.hypot(rx - lx, ry - ly) * 0.5;
    const shift = Math.max(-halfW * 0.34, Math.min(halfW * 0.34, this.faceTurnX * 0.52));
    const frontX = cx + Math.cos(angle) * shift - Math.sin(angle) * 9.5;
    const frontY = cy + Math.sin(angle) * shift + Math.cos(angle) * 9.5;
    return { lx, ly, rx, ry, cx, cy, frontX, frontY, angle, halfW };
  }

  /**
   * Layer A (drawn INSIDE body silhouette clip): wrap-around collar/scarf/pearl strand.
   * Guaranteed mathematically incapable of poking outside the cat's neck edges!
   */
  private drawNeckwearWrap(
    ctx: CanvasRenderingContext2D,
    neckL: Vec2,
    neckR: Vec2,
    chestL: Vec2,
    chestR: Vec2,
  ): void {
    const item = this.equippedNeckwear;
    if (!item || item === 'none') return;
    const g = this.getNeckCoords(neckL, neckR, chestL, chestR);
    const hw = g.halfW + 6; // Extend slightly past clip boundary so clip cuts edges razor-clean

    ctx.save();
    ctx.translate(g.cx, g.cy);
    ctx.rotate(g.angle);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (item === 'neck-bell') {
      // Soft contact shadow cast onto fur beneath collar
      ctx.strokeStyle = 'rgba(15, 10, 12, 0.36)';
      ctx.lineWidth = 9.5;
      ctx.beginPath();
      ctx.moveTo(-hw, -2.5);
      ctx.quadraticCurveTo(0, 14.5, hw, -2.5);
      ctx.stroke();

      // Deep crimson braided leather collar base
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 7.8;
      ctx.beginPath();
      ctx.moveTo(-hw, -4);
      ctx.quadraticCurveTo(0, 12.5, hw, -4);
      ctx.stroke();

      const cg = ctx.createLinearGradient(0, -4, 0, 13);
      cg.addColorStop(0, '#f87171');
      cg.addColorStop(0.5, '#dc2626');
      cg.addColorStop(1, '#991b1b');
      ctx.strokeStyle = cg;
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.moveTo(-hw, -4);
      ctx.quadraticCurveTo(0, 12.5, hw, -4);
      ctx.stroke();

      // Delicate woven gold stitch dashed accent
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3.5, 4.5]);
      ctx.beginPath();
      ctx.moveTo(-hw + 4, -4);
      ctx.quadraticCurveTo(0, 12.2, hw - 4, -4);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (item === 'neck-bowtie') {
      // Sleek velvet ribbon collar
      ctx.strokeStyle = 'rgba(15, 8, 14, 0.34)';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(-hw, -2.5);
      ctx.quadraticCurveTo(0, 12.5, hw, -2.5);
      ctx.stroke();

      ctx.strokeStyle = '#881337';
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      ctx.moveTo(-hw, -3.5);
      ctx.quadraticCurveTo(0, 11.2, hw, -3.5);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-hw, -5);
      ctx.quadraticCurveTo(0, 9.6, hw, -5);
      ctx.stroke();
    } else if (item === 'neck-scarf') {
      // Plush knit cashmere winter wrap with shadow on fur
      ctx.save();
      ctx.shadowColor = 'rgba(18, 10, 10, 0.42)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      const sg = ctx.createLinearGradient(0, -10, 0, 21);
      sg.addColorStop(0, '#f87171');
      sg.addColorStop(0.35, '#dc2626');
      sg.addColorStop(1, '#991b1b');
      ctx.fillStyle = sg;
      ctx.strokeStyle = '#691212';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-hw, -8);
      ctx.quadraticCurveTo(0, 8, hw, -8);
      ctx.lineTo(hw, 7);
      ctx.quadraticCurveTo(0, 24, -hw, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Cozy ribbed knit texture + subtle cream plaid stripe
      ctx.strokeStyle = 'rgba(254, 226, 226, 0.36)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-hw + 4, -1.5);
      ctx.quadraticCurveTo(0, 15, hw - 4, -1.5);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(105, 18, 18, 0.35)';
      ctx.lineWidth = 1.3;
      for (let x = -42; x <= 42; x += 12) {
        const yOff = (1 - (x / hw) * (x / hw)) * 12;
        ctx.beginPath();
        ctx.moveTo(x - 1.5, -5 + yOff);
        ctx.lineTo(x + 1.5, 9 + yOff);
        ctx.stroke();
      }
    } else if (item === 'neck-bandana') {
      // Crimson bandana neck wrap
      ctx.strokeStyle = 'rgba(18, 8, 8, 0.34)';
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-hw, -3);
      ctx.quadraticCurveTo(0, 14, hw, -3);
      ctx.stroke();

      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(-hw, -4);
      ctx.quadraticCurveTo(0, 12.5, hw, -4);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 226, 226, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([2.8, 3.8]);
      ctx.beginPath();
      ctx.moveTo(-hw + 4, -4);
      ctx.quadraticCurveTo(0, 12.2, hw - 4, -4);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (item === 'neck-tie') {
      // Crisp white folded shirt collar wrapping the neck
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.32)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-hw, -6);
      ctx.quadraticCurveTo(0, 7, hw, -6);
      ctx.lineTo(hw, 2);
      ctx.quadraticCurveTo(0, 17, -hw, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (item === 'neck-flower') {
      // Soft green stem band + pastel cream daisy petals hugging the neck curve
      ctx.strokeStyle = '#4d7c0f';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(-hw, -3.5);
      ctx.quadraticCurveTo(0, 13, hw, -3.5);
      ctx.stroke();

      const petals = 9;
      for (let i = 0; i < petals; i++) {
        const u = i / (petals - 1);
        const px = -g.halfW * 0.9 + u * (g.halfW * 1.8);
        const arch = Math.sin(u * Math.PI);
        const py = -2 + arch * 12.5;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate((u - 0.5) * 0.8);
        ctx.fillStyle = '#fffbeb';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.ellipse(0, 4.5, 4.4, 6.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else if (
      item === 'neck-lanyard' ||
      item === 'neck-badge-ali' ||
      item === 'neck-badge-tencent' ||
      item === 'neck-badge-meituan' ||
      item === 'neck-badge-xhs' ||
      item === 'neck-badge-baidu' ||
      item === 'neck-badge-wechat' ||
      item === 'neck-badge-legend'
    ) {
      // Big-Tech Corporate Lanyard Straps (each company's unmistakable signature strap color!)
      ctx.strokeStyle = 'rgba(12, 16, 28, 0.36)';
      ctx.lineWidth = 5.8;
      ctx.beginPath();
      ctx.moveTo(-hw, -4);
      ctx.quadraticCurveTo(0, 14.2, hw, -4);
      ctx.stroke();

      if (item === 'neck-lanyard') {
        // ByteDance signature Deep-Blue -> Mint-Teal gradient lanyard
        const bg = ctx.createLinearGradient(-hw, 0, hw, 0);
        bg.addColorStop(0, '#1664ff');
        bg.addColorStop(0.55, '#1e80ff');
        bg.addColorStop(1, '#00d6b9');
        ctx.strokeStyle = bg;
      } else if (item === 'neck-badge-ali') {
        ctx.strokeStyle = '#ff6a00';
      } else if (item === 'neck-badge-tencent') {
        ctx.strokeStyle = '#0052d9';
      } else if (item === 'neck-badge-meituan') {
        ctx.strokeStyle = '#ffd100';
      } else if (item === 'neck-badge-xhs') {
        ctx.strokeStyle = '#ff2442';
      } else if (item === 'neck-badge-baidu') {
        const bdg = ctx.createLinearGradient(-hw, 0, hw, 0);
        bdg.addColorStop(0, '#e1251b');
        bdg.addColorStop(0.5, '#2932e1');
        bdg.addColorStop(1, '#2932e1');
        ctx.strokeStyle = bdg;
      } else if (item === 'neck-badge-wechat') {
        ctx.strokeStyle = '#07c160';
      } else {
        // Legendary Obsidian & Gold lanyard
        ctx.strokeStyle = '#18181b';
      }
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.moveTo(-hw, -4.8);
      ctx.quadraticCurveTo(0, 13.0, hw, -4.8);
      ctx.stroke();

      // Meituan black ticks or Legendary woven 24K gold thread along strap
      if (item === 'neck-badge-meituan' || item === 'neck-badge-legend') {
        ctx.strokeStyle = item === 'neck-badge-legend' ? '#fde047' : '#1c1917';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([3.5, 4.5]);
        ctx.beginPath();
        ctx.moveTo(-hw + 4, -4.8);
        ctx.quadraticCurveTo(0, 12.8, hw - 4, -4.8);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (item === 'neck-chef-scarf') {
      // Crisp navy chef neckerchief band with white trim
      ctx.strokeStyle = '#172554';
      ctx.lineWidth = 7.2;
      ctx.beginPath();
      ctx.moveTo(-hw, -4);
      ctx.quadraticCurveTo(0, 12.5, hw, -4);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-hw + 3, -4);
      ctx.quadraticCurveTo(0, 12.2, hw - 3, -4);
      ctx.stroke();
    } else if (item === 'neck-pilot-scarf') {
      // Ivory silk aviator scarf wrapped cleanly around neck with gold trim
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.32)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2.5;
      const sg = ctx.createLinearGradient(0, -9, 0, 19);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(1, '#e2e8f0');
      ctx.fillStyle = sg;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(-hw, -7);
      ctx.quadraticCurveTo(0, 8, hw, -7);
      ctx.lineTo(hw, 6);
      ctx.quadraticCurveTo(0, 22, -hw, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-hw + 4, 0.5);
      ctx.quadraticCurveTo(0, 15.5, hw - 4, 0.5);
      ctx.stroke();
    } else if (item === 'neck-stethoscope') {
      // Matte dark medical stethoscope tubing resting around the neck
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(-hw, -4);
      ctx.quadraticCurveTo(0, 14, hw, -4);
      ctx.stroke();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-hw, -4.8);
      ctx.quadraticCurveTo(0, 13, hw, -4.8);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-hw + 4, -5.8);
      ctx.quadraticCurveTo(0, 11.8, hw - 4, -5.8);
      ctx.stroke();
    } else if (item === 'neck-camera') {
      // Caramel leather camera strap wrapping neck
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.moveTo(-hw, -4.5);
      ctx.quadraticCurveTo(0, 13.5, hw, -4.5);
      ctx.stroke();
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-hw, -4.5);
      ctx.quadraticCurveTo(0, 13.5, hw, -4.5);
      ctx.stroke();
    } else if (item === 'neck-whistle') {
      // Crimson-white braided coach/teacher lanyard
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(-hw, -4.5);
      ctx.quadraticCurveTo(0, 13, hw, -4.5);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(-hw + 3, -4.5);
      ctx.quadraticCurveTo(0, 12.8, hw - 3, -4.5);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (item === 'neck-teacher-collar') {
      // Crisp white rounded Peter Pan shirt collar wrapping neck cleanly inside clip
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-hw, -6);
      ctx.quadraticCurveTo(0, 8, hw, -6);
      ctx.lineTo(hw, 5);
      ctx.quadraticCurveTo(18, 22, 0, 13);
      ctx.quadraticCurveTo(-18, 22, -hw, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (item === 'neck-silk-scarf') {
      // Champagne-apricot & navy patterned HR silk neckerchief
      ctx.save();
      ctx.shadowColor = 'rgba(20, 12, 8, 0.3)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      const sg = ctx.createLinearGradient(-hw, 0, hw, 14);
      sg.addColorStop(0, '#fed7aa');
      sg.addColorStop(0.5, '#fb923c');
      sg.addColorStop(1, '#fdba74');
      ctx.strokeStyle = sg;
      ctx.lineWidth = 7.4;
      ctx.beginPath();
      ctx.moveTo(-hw, -4);
      ctx.quadraticCurveTo(0, 12.5, hw, -4);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(-hw + 3, -4);
      ctx.quadraticCurveTo(0, 12.2, hw - 3, -4);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (item === 'neck-mic-lavalier') {
      // Matte slate slim collar wire for wireless lavalier mic
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-hw, -4.5);
      ctx.quadraticCurveTo(0, 13, hw, -4.5);
      ctx.stroke();
    } else if (item === 'neck-suit-lapel') {
      // Crisp white dress shirt V-neck + charcoal tailored blazer collar inside body clip
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(-hw, -5);
      ctx.quadraticCurveTo(0, 8, hw, -5);
      ctx.lineTo(hw, 24);
      ctx.lineTo(-hw, 24);
      ctx.closePath();
      ctx.fill();

      // Charcoal blazer shoulders & lapels framing V-neck
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.3;
      for (const sgn of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(sgn * hw, -5);
        ctx.lineTo(sgn * 14, 1);
        ctx.lineTo(0, 22);
        ctx.lineTo(sgn * hw, 24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (item === 'neck-pearl') {
      // [LEGENDARY] Silken silver cord + 11 aurora pearls with traveling lustre wave
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.68)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-hw, -4);
      ctx.quadraticCurveTo(0, 14, hw, -4);
      ctx.stroke();

      const count = 11;
      const wavePos = ((this.elapsed * 0.55) % 1.4) - 0.2;
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        const px = -g.halfW * 0.92 + u * (g.halfW * 1.84);
        const arch = Math.sin(u * Math.PI);
        const py = -3.5 + arch * 12.5;
        const shimmer = Math.max(0, 1 - Math.abs(u - wavePos) * 4.2);
        const r = 3.2 + arch * 1.35 + shimmer * 0.45;

        ctx.save();
        ctx.shadowColor = shimmer > 0.2 ? 'rgba(56, 189, 248, 0.78)' : 'rgba(15, 23, 42, 0.35)';
        ctx.shadowBlur = shimmer > 0.2 ? 6 : 2.5;
        ctx.shadowOffsetY = 1.0;
        const pg = ctx.createRadialGradient(px - r * 0.35, py - r * 0.35, 0.4, px, py, r * 1.1);
        pg.addColorStop(0, '#ffffff');
        pg.addColorStop(0.5, shimmer > 0.3 ? '#e0f2fe' : '#f8fafc');
        pg.addColorStop(1, '#7dd3fc');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  /**
   * Layer B (drawn over chest, BEFORE paws): 3D bell, sculpted velvet bow, scarf tail drape, sapphire pendant.
   */
  private drawNeckwearPendant(
    ctx: CanvasRenderingContext2D,
    neckL: Vec2,
    neckR: Vec2,
    chestL: Vec2,
    chestR: Vec2,
  ): void {
    const item = this.equippedNeckwear;
    if (!item || item === 'none') return;
    const g = this.getNeckCoords(neckL, neckR, chestL, chestR);
    const t = this.elapsed;

    ctx.save();
    ctx.translate(g.frontX, g.frontY);
    ctx.rotate(g.angle * 0.5);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (item === 'neck-bell') {
      const swing = Math.max(-0.35, Math.min(0.35, -this.typingSwayVel * 0.03 + Math.sin(t * 4.2) * (0.04 + this.typingEnergy * 0.1)));
      ctx.rotate(swing);

      // Gold clasp loop
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -2.5, 2.6, 0, Math.PI * 2);
      ctx.stroke();

      // 3D metallic gold tiger-bell with cast shadow
      ctx.save();
      ctx.shadowColor = 'rgba(15, 10, 6, 0.42)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      const bg = ctx.createRadialGradient(-2.5, 2.5, 1, 0, 5.5, 8.8);
      bg.addColorStop(0, '#fef9c3');
      bg.addColorStop(0.35, '#fbbf24');
      bg.addColorStop(0.82, '#d97706');
      bg.addColorStop(1, '#92400e');
      ctx.fillStyle = bg;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 5.8, 7.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Embossed equator ridge & acoustic slit
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 5.8, 6.2, -0.35, Math.PI + 0.35, true);
      ctx.stroke();

      ctx.strokeStyle = '#5c2808';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4.4, 7.2);
      ctx.lineTo(4.4, 7.2);
      ctx.stroke();
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.arc(0, 9.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (item === 'neck-bowtie') {
      // Draped satin ribbon tails behind bow
      ctx.fillStyle = '#9f1239';
      ctx.strokeStyle = '#4c0519';
      ctx.lineWidth = 1.2;
      for (const sgn of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(sgn * 2, 2);
        ctx.lineTo(sgn * 10, 16);
        ctx.lineTo(sgn * 5.5, 14);
        ctx.lineTo(sgn * 3, 17);
        ctx.lineTo(0, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Sculpted double-pleated velvet bow wings
      ctx.save();
      ctx.shadowColor = 'rgba(15, 8, 12, 0.38)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.8;
      for (const sgn of [-1, 1] as const) {
        const wg = ctx.createLinearGradient(0, -8, sgn * 18, 8);
        wg.addColorStop(0, '#be123c');
        wg.addColorStop(0.55, '#f43f5e');
        wg.addColorStop(1, '#9f1239');
        ctx.fillStyle = wg;
        ctx.strokeStyle = '#4c0519';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(sgn * 8, -9.5, sgn * 19, -9.5, sgn * 18, 0);
        ctx.bezierCurveTo(sgn * 19, 9.5, sgn * 8, 9.5, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Inner velvet pleat fold line
        ctx.strokeStyle = 'rgba(76, 5, 25, 0.55)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sgn * 4, 0);
        ctx.lineTo(sgn * 11, -2.2);
        ctx.moveTo(sgn * 4, 0.5);
        ctx.lineTo(sgn * 11, 2.4);
        ctx.stroke();
      }
      ctx.restore();

      // Faceted gold knot centerpiece
      const kg = ctx.createLinearGradient(-4, -4, 4, 4);
      kg.addColorStop(0, '#fef08a');
      kg.addColorStop(1, '#d97706');
      ctx.fillStyle = kg;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(-4.4, -4.4, 8.8, 8.8, 2.8);
      ctx.fill();
      ctx.stroke();
    } else if (item === 'neck-scarf') {
      // Softly draped knitted scarf knot + swaying fringed tail on viewer's right side of chest
      const sway = Math.max(-7, Math.min(7, -this.typingSwayVel * 0.45 + Math.sin(t * 2.4) * 1.6));
      ctx.translate(15, 0);

      // Under-layer tail
      ctx.save();
      ctx.shadowColor = 'rgba(18, 8, 8, 0.36)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#991b1b';
      ctx.strokeStyle = '#691212';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-4, 2);
      ctx.quadraticCurveTo(2 + sway * 0.4, 15, -1 + sway * 0.85, 26);
      ctx.lineTo(9 + sway * 0.85, 24);
      ctx.quadraticCurveTo(10 + sway * 0.4, 13, 6, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Top-layer pleated drape
      const tg = ctx.createLinearGradient(-4, 0, 12, 34);
      tg.addColorStop(0, '#ef4444');
      tg.addColorStop(1, '#b91c1c');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.quadraticCurveTo(-1 + sway * 0.5, 18, 1 + sway, 32);
      ctx.lineTo(13 + sway, 30);
      ctx.quadraticCurveTo(13 + sway * 0.5, 15, 7, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Cream stripe & fine individual tassels
      ctx.strokeStyle = 'rgba(254, 226, 226, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(1.2 + sway * 0.88, 25);
      ctx.lineTo(12.2 + sway * 0.88, 23.4);
      ctx.stroke();

      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 1.25;
      for (let i = 0; i < 4; i++) {
        const fx = 2.2 + i * 3.1 + sway;
        const fy = 31.6 - i * 0.45;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + sway * 0.18, fy + 4.8);
        ctx.stroke();
      }

      // Cozy round scarf knot at collar
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#691212';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.ellipse(0, 1, 8.2, 6.2, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // [EPIC] Twinkling winter snow-star crystals drifting gently beside the cashmere scarf
      for (let k = 0; k < 3; k++) {
        const sp = (t * 0.42 + k * 0.33) % 1;
        const alpha = Math.sin(sp * Math.PI) * 0.9;
        const sx = (k === 1 ? -28 : 14 + k * 5) + Math.sin(t * 2 + k) * 3;
        const sy = -4 + sp * 28;
        this.drawFourPointSparkle(ctx, sx, sy, 2.8, '#e0f2fe', alpha, '#7dd3fc');
      }
    } else if (item === 'neck-bandana') {
      // Draped triangular western kerchief resting smoothly on chest
      const sway = Math.max(-3.5, Math.min(3.5, -this.typingSwayVel * 0.25));
      ctx.save();
      ctx.shadowColor = 'rgba(20, 8, 8, 0.36)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      const dg = ctx.createLinearGradient(0, -4, 0, 22);
      dg.addColorStop(0, '#ef4444');
      dg.addColorStop(1, '#b91c1c');
      ctx.fillStyle = dg;
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-22, -3);
      ctx.quadraticCurveTo(0, 2, 22, -3);
      ctx.quadraticCurveTo(10, 12, sway, 21);
      ctx.quadraticCurveTo(-10, 12, -22, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Paisley dots & dashed trim
      ctx.strokeStyle = 'rgba(254, 226, 226, 0.65)';
      ctx.lineWidth = 1.05;
      ctx.setLineDash([2.5, 3]);
      ctx.beginPath();
      ctx.moveTo(-16, 0.5);
      ctx.lineTo(sway, 16.5);
      ctx.lineTo(16, 0.5);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#fef2f2';
      for (const [dx, dy, r] of [
        [sway * 0.5, 8.2, 1.8],
        [-7, 4.5, 1.2],
        [7, 4.5, 1.2],
      ] as const) {
        ctx.beginPath();
        ctx.arc(dx, dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (item === 'neck-tie') {
      // Business diagonal-striped navy & gold tie swinging lightly on chest
      const swing = Math.max(-0.26, Math.min(0.26, -this.typingSwayVel * 0.024 + Math.sin(t * 3.1) * 0.03));
      ctx.rotate(swing);

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.36)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      // Tie blade
      const tg = ctx.createLinearGradient(0, 2, 0, 28);
      tg.addColorStop(0, '#2563eb');
      tg.addColorStop(1, '#1e3a8a');
      ctx.fillStyle = tg;
      ctx.strokeStyle = '#172554';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-2.6, 3);
      ctx.lineTo(2.6, 3);
      ctx.lineTo(5.6, 22);
      ctx.lineTo(0, 28);
      ctx.lineTo(-5.6, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Diagonal gold stripes clipped inside tie
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.7;
      for (let sy = 6; sy <= 24; sy += 6) {
        ctx.beginPath();
        ctx.moveTo(-7, sy + 2.5);
        ctx.lineTo(7, sy - 2.5);
        ctx.stroke();
      }
      ctx.restore();

      // Windsor knot
      ctx.fillStyle = '#1d4ed8';
      ctx.strokeStyle = '#172554';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-4.8, -2.5);
      ctx.lineTo(4.8, -2.5);
      ctx.lineTo(3.0, 4.2);
      ctx.lineTo(-3.0, 4.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (item === 'neck-flower') {
      // [EPIC] Sunlit Daisy Blossom with warm breathing pollen aura & floating golden pollen motes
      const pulse = 0.72 + 0.28 * Math.sin(t * 3.0);
      ctx.save();
      ctx.shadowColor = `rgba(253, 224, 71, ${(0.78 * pulse).toFixed(2)})`;
      ctx.shadowBlur = 9;
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + t * 0.35;
        ctx.fillStyle = '#fffbeb';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.ellipse(Math.cos(ang) * 5.4, 4 + Math.sin(ang) * 5.4, 3.8, 2.5, ang, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 4, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      for (let k = 0; k < 4; k++) {
        const fp = (t * 0.45 + k * 0.25) % 1;
        const fa = Math.sin(fp * Math.PI) * 0.92;
        const fx = (k - 1.5) * 14 + Math.sin(t * 2.2 + k) * 3;
        const fy = 8 - fp * 20;
        this.drawFourPointSparkle(ctx, fx, fy, 2.5, '#fef08a', fa, '#fbbf24');
      }
    } else if (
      item === 'neck-lanyard' ||
      item === 'neck-badge-ali' ||
      item === 'neck-badge-tencent' ||
      item === 'neck-badge-meituan' ||
      item === 'neck-badge-xhs' ||
      item === 'neck-badge-baidu' ||
      item === 'neck-badge-wechat' ||
      item === 'neck-badge-legend'
    ) {
      // Swinging Big-Tech Employee ID Badges on metal lobster clasp
      const swing = Math.max(-0.28, Math.min(0.28, -this.typingSwayVel * 0.026 + Math.sin(t * 3.4) * 0.035));
      ctx.rotate(swing);

      // Metal clasp
      ctx.strokeStyle = item === 'neck-badge-legend' ? '#fde047' : '#cbd5e1';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-2.4, -2, 4.8, 5, 1.5);
      ctx.stroke();

      if (item === 'neck-lanyard') {
        // ByteDance ("字喵跳动"): Crisp white vertical card + iconic blue-teal twin diagonal bars
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.36)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-9.5, 3, 19, 23, 2.6);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        const hdr = ctx.createLinearGradient(-9, 3, 9, 9);
        hdr.addColorStop(0, '#1664ff');
        hdr.addColorStop(1, '#00d6b9');
        ctx.fillStyle = hdr;
        ctx.fillRect(-8.8, 3.8, 17.6, 5.0);

        // Mini Byte-bars & avatar
        ctx.fillStyle = '#1664ff';
        ctx.fillRect(-6.5, 11.2, 2.2, 6.5);
        ctx.fillStyle = '#00d6b9';
        ctx.fillRect(-3.2, 12.8, 2.2, 5.0);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(1.2, 13);
        ctx.lineTo(6.8, 13);
        ctx.moveTo(1.2, 16.5);
        ctx.lineTo(5.8, 16.5);
        ctx.moveTo(-6.2, 21.8);
        ctx.lineTo(6.2, 21.8);
        ctx.stroke();
      } else if (item === 'neck-badge-ali') {
        // Alibaba ("阿狸橙厂"): Warm cream card + vibrant #ff6a00 header + flower-name & 3.75 gold stamp
        ctx.save();
        ctx.shadowColor = 'rgba(234, 88, 12, 0.34)';
        ctx.shadowBlur = 4.5;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = '#fff7ed';
        ctx.strokeStyle = '#ea580c';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(-9.8, 3, 19.6, 23, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#ff6a00';
        ctx.beginPath();
        ctx.roundRect(-9.2, 3.6, 18.4, 6.0, [2.2, 2.2, 0, 0]);
        ctx.fill();

        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(-4.2, 15, 2.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#c2410c';
        ctx.font = '900 6.2px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('3.75', 3.4, 16.8);
        ctx.strokeStyle = '#fdba74';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-6.2, 21.8);
        ctx.lineTo(6.2, 21.8);
        ctx.stroke();
      } else if (item === 'neck-badge-tencent') {
        // Tencent ("企鹅南山"): Yellow outer frame + Tencent blue header + cute penguin with red scarf!
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.38)';
        ctx.shadowBlur = 4.5;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.roundRect(-10, 3, 20, 23, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#0052d9';
        ctx.fillRect(-8.8, 4.2, 17.6, 4.8);

        // Mini penguin head + iconic red scarf
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(0, 15.2, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.ellipse(0, 15.8, 1.4, 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-4.5, 18.6);
        ctx.lineTo(4.5, 18.6);
        ctx.lineTo(3.2, 22);
        ctx.stroke();
      } else if (item === 'neck-badge-meituan') {
        // Meituan ("袋鼠黄厂"): Bright yellow silicone sleeve WITH two cute kangaroo ears on top!
        ctx.save();
        ctx.shadowColor = 'rgba(20, 16, 8, 0.38)';
        ctx.shadowBlur = 4.5;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = '#ffd100';
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 1.35;
        // Twin kangaroo ears
        for (const ex of [-5.8, 5.8]) {
          ctx.beginPath();
          ctx.ellipse(ex, 2.2, 2.4, 4.2, ex < 0 ? -0.15 : 0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.roundRect(-10.2, 3.5, 20.4, 22.5, 3.6);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // White inner ID window
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(-7.5, 7, 15, 15.5, 2);
        ctx.fill();
        ctx.fillStyle = '#1c1917';
        ctx.beginPath();
        ctx.arc(0, 13, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ca8a04';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-4.8, 18.8);
        ctx.lineTo(4.8, 18.8);
        ctx.stroke();
      } else if (item === 'neck-badge-xhs') {
        // Xiaohongshu ("红薯喵厂"): Crisp white OOTD card with crimson border + bold RED capsule pill
        ctx.save();
        ctx.shadowColor = 'rgba(255, 36, 66, 0.34)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ff2442';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-9.6, 3, 19.2, 23, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#ff2442';
        ctx.beginPath();
        ctx.roundRect(-6.8, 6.8, 13.6, 6.6, 3.2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 5.6px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('RED', 0, 10.3);

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-5.8, 17.5);
        ctx.lineTo(5.8, 17.5);
        ctx.moveTo(-4.2, 21.2);
        ctx.lineTo(4.2, 21.2);
        ctx.stroke();
      } else if (item === 'neck-badge-baidu') {
        // Baidu ("百喵熊掌"): Crisp white card with #2932e1 electric-blue paw/bear-pad emblem
        ctx.save();
        ctx.shadowColor = 'rgba(37, 99, 235, 0.34)';
        ctx.shadowBlur = 4.5;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#2932e1';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-9.6, 3, 19.2, 23, 2.8);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#e1251b';
        ctx.fillRect(-8.8, 3.8, 17.6, 3.6);

        // Signature blue bear/cat paw pad + 4 toes
        ctx.fillStyle = '#2932e1';
        ctx.beginPath();
        ctx.ellipse(0, 17.8, 3.8, 3.0, 0, 0, Math.PI * 2);
        ctx.fill();
        for (const [tx, ty] of [
          [-4.2, 13.2],
          [-1.5, 11.8],
          [1.5, 11.8],
          [4.2, 13.2],
        ] as const) {
          ctx.beginPath();
          ctx.arc(tx, ty, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (item === 'neck-badge-wechat') {
        // [EPIC] WeChat WXG ("绿厂小龙"): Minimalist obsidian card + emerald breathing glow & rising bubble motes
        const pulse = 0.68 + 0.32 * Math.sin(t * 3.0);
        ctx.save();
        ctx.shadowColor = `rgba(7, 193, 96, ${(0.85 * pulse).toFixed(2)})`;
        ctx.shadowBlur = 10;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#07c160';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-9.8, 3, 19.6, 23, 3.2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Twin minimalist green chat bubbles
        ctx.fillStyle = '#07c160';
        ctx.beginPath();
        ctx.ellipse(-1.8, 13.5, 4.4, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#86efac';
        ctx.beginPath();
        ctx.ellipse(2.6, 16.5, 3.5, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Floating green "online" bubble motes
        for (let b = 0; b < 3; b++) {
          const bp = (t * 0.48 + b * 0.33) % 1;
          const ba = Math.sin(bp * Math.PI) * 0.85;
          const bx = (b - 1) * 12 + Math.sin(t * 2.4 + b) * 2.5;
          const by = 18 - bp * 20;
          ctx.fillStyle = `rgba(74, 222, 128, ${ba.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(bx, by, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // [LEGENDARY] 10-Year Black-Gold Lifetime Honor Badge with holographic laser sweep & orbiting gold stars
        ctx.save();
        ctx.shadowColor = 'rgba(251, 191, 36, 0.85)';
        ctx.shadowBlur = 13;
        const bg = ctx.createLinearGradient(-10, 3, 10, 27);
        bg.addColorStop(0, '#1e293b');
        bg.addColorStop(0.5, '#090d16');
        bg.addColorStop(1, '#291d09');
        ctx.fillStyle = bg;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.roundRect(-10.2, 3, 20.4, 24, 3.2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Animated Rainbow Holographic Laser Security Sweep clipped inside card
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(-9.2, 4, 18.4, 22, 2.4);
        ctx.clip();
        const sweepY = -12 + ((t * 22) % 44);
        const holo = ctx.createLinearGradient(-10, sweepY - 6, 10, sweepY + 8);
        holo.addColorStop(0, 'rgba(56, 189, 248, 0)');
        holo.addColorStop(0.35, 'rgba(56, 189, 248, 0.38)');
        holo.addColorStop(0.65, 'rgba(244, 114, 182, 0.42)');
        holo.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = holo;
        ctx.fillRect(-12, sweepY - 8, 24, 16);
        ctx.restore();

        // Embossed 24K golden 5-point honor star in center
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const ang = -Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 === 0 ? 5.2 : 2.3;
          const sx = Math.cos(ang) * r;
          const sy = 15 + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fill();

        // Orbiting Legendary 4-point golden starlight sparkles
        for (let k = 0; k < 3; k++) {
          const ang = t * 2.2 + (k * Math.PI * 2) / 3;
          const ox = Math.cos(ang) * 15.5;
          const oy = 15 + Math.sin(ang) * 8.5;
          this.drawFourPointSparkle(
            ctx,
            ox,
            oy,
            k === 0 ? 3.4 : 2.6,
            k === 1 ? '#7dd3fc' : '#fef08a',
            0.88,
            '#fbbf24',
          );
        }
      }
    } else if (item === 'neck-chef-scarf') {
      // Neat folded navy chef neckerchief knot + two crisp tails
      ctx.save();
      ctx.shadowColor = 'rgba(12, 18, 36, 0.36)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#1e3a8a';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      for (const sgn of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(sgn * 1.5, 1);
        ctx.lineTo(sgn * 12, 15);
        ctx.lineTo(sgn * 4, 16.5);
        ctx.lineTo(0, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#2563eb';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-5, -3.5, 10, 7.5, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (item === 'neck-pilot-scarf') {
      // Wind-swept white silk aviator scarf tail fluttering off to the side
      const sway = Math.max(-8, Math.min(8, -this.typingSwayVel * 0.5 + Math.sin(t * 3.1) * 2.4));
      ctx.translate(14, 0);
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.3)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      const wg = ctx.createLinearGradient(-4, 0, 14, 32);
      wg.addColorStop(0, '#ffffff');
      wg.addColorStop(1, '#cbd5e1');
      ctx.fillStyle = wg;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.quadraticCurveTo(2 + sway * 0.5, 15, 4 + sway, 29);
      ctx.lineTo(15 + sway, 27);
      ctx.quadraticCurveTo(13 + sway * 0.5, 13, 6, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(3.5 + sway * 0.85, 23);
      ctx.lineTo(14 + sway * 0.85, 21.5);
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(0, 1, 7.8, 5.5, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // [EPIC] Golden aero-slipstream ribbons & wind sparkles trailing off scarf tail
      for (let w = 0; w < 2; w++) {
        const wp = (t * 0.95 + w * 0.5) % 1;
        const wa = Math.sin(wp * Math.PI) * 0.78;
        ctx.strokeStyle = `rgba(253, 224, 71, ${wa.toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(8 + sway * 0.8, 20 + w * 5);
        ctx.quadraticCurveTo(16 + sway + wp * 9, 22 + w * 4, 21 + sway + wp * 13, 17 + w * 6);
        ctx.stroke();
      }
      this.drawFourPointSparkle(
        ctx,
        15 + sway,
        24 + Math.sin(t * 4) * 2,
        2.8,
        '#fef08a',
        0.5 + 0.45 * Math.sin(t * 4.2),
        '#fbbf24',
      );
    } else if (item === 'neck-stethoscope') {
      // Hanging acoustic chestpiece & silver binaural tip
      const swing = Math.max(-0.24, Math.min(0.24, -this.typingSwayVel * 0.022));
      ctx.rotate(swing);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(0, 13);
      ctx.stroke();

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.42)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      const mg = ctx.createRadialGradient(-2, 13, 1, 0, 15.5, 7);
      mg.addColorStop(0, '#f8fafc');
      mg.addColorStop(0.6, '#94a3b8');
      mg.addColorStop(1, '#475569');
      ctx.fillStyle = mg;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 15.5, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.arc(0, 15.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (item === 'neck-camera') {
      // Miniature retro rangefinder camera resting cleanly on chest
      const swing = Math.max(-0.2, Math.min(0.2, -this.typingSwayVel * 0.02));
      ctx.rotate(swing);
      ctx.save();
      ctx.shadowColor = 'rgba(12, 14, 22, 0.44)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-13, 3, 26, 17, 3);
      ctx.fill();
      ctx.stroke();
      // Brushed silver top plate & shutter button
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.roundRect(-12.5, 3.5, 25, 5.2, 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(8.5, 2.4, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Iridescent multi-coated lens + [EPIC] prism flare & shutter starlight glint
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 12.8, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const lg = ctx.createRadialGradient(-1.5, 11.5, 0.5, 0, 12.8, 4.4);
      lg.addColorStop(0, '#f5d0fe');
      lg.addColorStop(0.45, '#38bdf8');
      lg.addColorStop(1, '#0f172a');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(0, 12.8, 3.8, 0, Math.PI * 2);
      ctx.fill();

      const flash = Math.max(this.typingEnergy * 0.85, Math.max(0, Math.sin(t * 2.8) - 0.35) * 1.4);
      if (flash > 0.05) {
        this.drawFourPointSparkle(ctx, -2.5, 10.2, 3.2 + flash * 2.4, '#ffffff', Math.min(1, flash), '#38bdf8');
      }
    } else if (item === 'neck-whistle') {
      // Gleaming brushed-silver whistle swinging on chest
      const swing = Math.max(-0.26, Math.min(0.26, -this.typingSwayVel * 0.024 + Math.sin(t * 3.5) * 0.03));
      ctx.rotate(swing);
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.36)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      const wg = ctx.createLinearGradient(-8, 2, 8, 16);
      wg.addColorStop(0, '#f8fafc');
      wg.addColorStop(0.55, '#cbd5e1');
      wg.addColorStop(1, '#64748b');
      ctx.fillStyle = wg;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-10, 4);
      ctx.lineTo(2, 4);
      ctx.arc(2, 10, 6, -Math.PI / 2, Math.PI * 0.72, false);
      ctx.lineTo(-10, 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(2, 10, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (item === 'neck-teacher-collar') {
      // Delicate navy velvet ribbon bow at center of Peter Pan collar
      ctx.save();
      ctx.shadowColor = 'rgba(12, 18, 36, 0.3)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = '#1e3a8a';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      for (const sgn of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(0, 1);
        ctx.lineTo(sgn * 10, -4);
        ctx.lineTo(sgn * 9, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Slim ribbon tails
        ctx.beginPath();
        ctx.moveTo(0, 2);
        ctx.lineTo(sgn * 6, 15);
        ctx.lineTo(sgn * 2.5, 15.5);
        ctx.lineTo(0, 4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(0, 1.2, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (item === 'neck-silk-scarf') {
      // Asymmetric French silk side bow + flowing navy/apricot tail (HR signature)
      const sway = Math.max(-4, Math.min(4, -this.typingSwayVel * 0.28 + Math.sin(t * 2.6) * 1.2));
      ctx.translate(12, 1);
      ctx.save();
      ctx.shadowColor = 'rgba(20, 10, 6, 0.32)';
      ctx.shadowBlur = 3.5;
      ctx.shadowOffsetY = 1.8;
      // Navy contrast tail
      ctx.fillStyle = '#1e3a8a';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(-2, 1);
      ctx.quadraticCurveTo(0 + sway * 0.5, 11, -3 + sway, 20);
      ctx.lineTo(4 + sway, 17);
      ctx.lineTo(3, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Apricot silk loop
      ctx.fillStyle = '#fdba74';
      ctx.strokeStyle = '#9a3412';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(10, -7, 16, 1, 11, 8);
      ctx.bezierCurveTo(6, 11, 2, 5, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Knot
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(0, 0.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (item === 'neck-mic-lavalier') {
      // Sleek matte-black wireless lavalier mic with pulsing emerald ON-AIR LED
      const pulse = 0.65 + 0.35 * Math.sin(t * 4.5);
      ctx.save();
      ctx.shadowColor = 'rgba(10, 14, 24, 0.42)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-6.5, -1, 13, 18, 3.2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // Mic grille lines
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.1;
      for (const gy of [9.5, 12.2, 14.8]) {
        ctx.beginPath();
        ctx.moveTo(-3.5, gy);
        ctx.lineTo(3.5, gy);
        ctx.stroke();
      }
      // Glowing emerald status LED
      ctx.fillStyle = `rgba(16, 185, 129, ${pulse.toFixed(2)})`;
      ctx.shadowColor = '#10b981';
      ctx.shadowBlur = 6 * pulse;
      ctx.beginPath();
      ctx.arc(0, 4.2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (item === 'neck-suit-lapel') {
      // Gold executive lapel pin & crisp tie-knot accent
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(-3, -2);
      ctx.lineTo(3, -2);
      ctx.lineTo(2, 7);
      ctx.lineTo(0, 10);
      ctx.lineTo(-2, 7);
      ctx.closePath();
      ctx.fill();
      // Gleaming gold lapel badge on left lapel
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(14, 4, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (item === 'neck-pearl') {
      // [LEGENDARY] Astral Deep-Sea Sapphire & Crescent Moon Pendant with orbiting stardust arc
      const glow = 0.72 + 0.28 * Math.sin(t * 3.2);
      ctx.translate(0, 5.5);

      // Luminous stardust arc & orbiting astral sparkles around chest
      ctx.save();
      ctx.strokeStyle = `rgba(125, 211, 252, ${(0.42 * glow).toFixed(2)})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(0, 3, 18, 7.5, 0, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.stroke();
      ctx.restore();

      for (let k = 0; k < 4; k++) {
        const ang = t * 1.9 + (k * Math.PI) / 2;
        const ox = Math.cos(ang) * 16.5;
        const oy = 3 + Math.sin(ang) * 6.5;
        this.drawFourPointSparkle(
          ctx,
          ox,
          oy,
          k % 2 === 0 ? 3.2 : 2.4,
          k % 2 === 0 ? '#7dd3fc' : '#fef08a',
          0.65 + 0.35 * Math.sin(t * 4 + k),
          '#38bdf8',
        );
      }

      ctx.save();
      ctx.shadowColor = `rgba(56, 189, 248, ${(0.95 * glow).toFixed(2)})`;
      ctx.shadowBlur = 14;
      // Sculpted golden crescent cradle
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 3, 7.2, 0.2 * Math.PI, 0.98 * Math.PI);
      ctx.stroke();

      // Faceted sapphire gem
      const gemG = ctx.createLinearGradient(-5, -3, 5, 10);
      gemG.addColorStop(0, '#f0f9ff');
      gemG.addColorStop(0.45, '#38bdf8');
      gemG.addColorStop(1, '#0284c7');
      ctx.fillStyle = gemG;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(0, -3.8);
      ctx.lineTo(5.2, 2.5);
      ctx.lineTo(0, 9.2);
      ctx.lineTo(-5.2, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner specular facet highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.moveTo(0, -2.0);
      ctx.lineTo(2.1, 1.9);
      ctx.lineTo(0, 3.1);
      ctx.lineTo(-2.1, 1.9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawDeskProp(ctx: CanvasRenderingContext2D): void {
    const prop = this.equippedDeskProp;
    if (!prop || prop === 'none' || this.catBreed === 'dafeiyu') return;

    const is108 = this.keyboardLayout === '108';
    const px = is108 ? 513 : 378;
    const py = (is108 ? 348 : 344) + this.kbBounce * 1.4;
    const scale = is108 ? 0.84 : 1.0;
    const t = this.elapsed;

    ctx.save();
    ctx.translate(px, py);
    ctx.scale(scale, scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Soft grounded desk contact shadow
    ctx.fillStyle = 'rgba(12, 14, 22, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 22, 22, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();

    if (prop === 'prop-ticker') {
      // Sleek miniature desktop LED revenue board showing live today's Cat Coin earnings
      this.tickerFlash = Math.max(0, this.tickerFlash - this.lastDt * 2.4);
      const pulse = this.tickerFlash;

      // Stand base
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(-14, 15, 28, 5, 2);
      ctx.fill();

      // Matte obsidian & brushed gold housing
      ctx.save();
      if (pulse > 0.02) {
        ctx.shadowColor = `rgba(251, 191, 36, ${(0.55 * pulse).toFixed(2)})`;
        ctx.shadowBlur = 10;
      }
      ctx.fillStyle = '#141722';
      ctx.strokeStyle = pulse > 0.05 ? '#fde047' : '#d97706';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-21, -15, 42, 32, 4.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Recessed dark display screen
      ctx.fillStyle = '#090b12';
      ctx.beginPath();
      ctx.roundRect(-17.5, -11.5, 35, 25, 2.5);
      ctx.fill();

      // Top header: mini golden dried fish + "今日鱼干"
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(-13.5, -6.5);
      ctx.lineTo(-15.8, -8.5);
      ctx.lineTo(-15.8, -4.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-11.2, -6.5, 3.2, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 6.5px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('今日鱼干', -6.8, -6.3);

      // Live glowing revenue number
      const valText = `+${this.todayCoinsEarned}`;
      const fontSize = valText.length >= 5 ? 10.5 : valText.length >= 4 ? 12 : 13.5;
      ctx.fillStyle = pulse > 0.1 ? '#fef9c3' : '#fde047';
      ctx.font = `800 ${fontSize}px "Segoe UI", ui-monospace, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(valText, 0, 5.5);
    } else if (prop === 'prop-calendar') {
      // Real-time desk flip calendar displaying today's month & day
      const nowDate = new Date();
      const monthStr = `${nowDate.getMonth() + 1}月`;
      const dayStr = String(nowDate.getDate());

      // Back easel stand
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(-16, 18);
      ctx.lineTo(-10, -14);
      ctx.lineTo(18, -12);
      ctx.lineTo(22, 18);
      ctx.closePath();
      ctx.fill();

      // Crisp white paper body
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-18, -16, 36, 36, 4.5);
      ctx.fill();
      ctx.stroke();

      // Crimson header bar
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect(-18, -16, 36, 12.5, [4.5, 4.5, 0, 0]);
      ctx.fill();

      // Twin binder rings
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-9, -20);
      ctx.lineTo(-9, -12.5);
      ctx.moveTo(9, -20);
      ctx.lineTo(9, -12.5);
      ctx.stroke();

      // Month & date text
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 8.5px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(monthStr, 0, -9.2);

      ctx.fillStyle = '#0f172a';
      ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(dayStr, 0, 8.5);
    } else if (prop === 'prop-mug') {
      // Matte sage ceramic mug with cat-paw emblem & gentle rising steam
      for (const sx of [-5, 4]) {
        const phase = (t * 0.9 + (sx > 0 ? 0.5 : 0)) % 1;
        ctx.strokeStyle = `rgba(226, 232, 240, ${(Math.sin(phase * Math.PI) * 0.55).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, -14 - phase * 14);
        ctx.quadraticCurveTo(sx + Math.sin(t * 3 + sx) * 3, -20 - phase * 14, sx, -26 - phase * 14);
        ctx.stroke();
      }
      // Handle
      ctx.strokeStyle = '#365314';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(14, 4, 6.2, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      // Mug body
      const mg = ctx.createLinearGradient(-15, -10, 15, 20);
      mg.addColorStop(0, '#a3e635');
      mg.addColorStop(1, '#4d7c0f');
      ctx.fillStyle = mg;
      ctx.strokeStyle = '#365314';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-15, -10, 29, 30, [3, 3, 9, 9]);
      ctx.fill();
      ctx.stroke();
      // Rim & warm tea surface
      ctx.fillStyle = '#3f2e1e';
      ctx.beginPath();
      ctx.ellipse(-0.5, -10, 13.5, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      // Cute paw print badge
      ctx.fillStyle = '#ecfccb';
      ctx.beginPath();
      ctx.ellipse(-0.5, 8.5, 4.2, 3.2, 0, 0, Math.PI * 2);
      ctx.arc(-4.5, 3.5, 1.5, 0, Math.PI * 2);
      ctx.arc(-0.5, 2.2, 1.5, 0, Math.PI * 2);
      ctx.arc(3.5, 3.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop === 'prop-coffee') {
      // Ceramic latte cup on saucer with crema heart & rising aroma steam
      for (const sx of [-6, 1, 7]) {
        const phase = (t * 0.8 + sx * 0.17 + 10) % 1;
        ctx.strokeStyle = `rgba(254, 243, 199, ${(Math.sin(phase * Math.PI) * 0.58).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, -10 - phase * 15);
        ctx.quadraticCurveTo(sx + Math.sin(t * 2.8 + sx) * 2.8, -16 - phase * 15, sx, -22 - phase * 15);
        ctx.stroke();
      }
      // Saucer
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(0, 18.5, 21, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Handle
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(14.5, 5, 5.5, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      // Cup
      const cg = ctx.createLinearGradient(-15, -7, 15, 18);
      cg.addColorStop(0, '#fffbeb');
      cg.addColorStop(1, '#e7e5e4');
      ctx.fillStyle = cg;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-15, -6);
      ctx.lineTo(15, -6);
      ctx.quadraticCurveTo(14, 17, 0, 18);
      ctx.quadraticCurveTo(-14, 17, -15, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Espresso crema & foam dot
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.ellipse(0, -6, 13.8, 4.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.ellipse(0, -6, 5.2, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop === 'prop-boba') {
      // Translucent dome-lid milk tea cup with tapioca pearls & wide straw
      // Tilted wide straw
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.moveTo(5.5, -28);
      ctx.lineTo(-1, 14);
      ctx.stroke();

      // Tapered cup body with milk tea gradient
      const bg = ctx.createLinearGradient(0, -10, 0, 20);
      bg.addColorStop(0, '#fef3c7');
      bg.addColorStop(0.5, '#f59e0b');
      bg.addColorStop(1, '#92400e');
      ctx.fillStyle = bg;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-14, -8);
      ctx.lineTo(14, -8);
      ctx.lineTo(10.5, 20);
      ctx.lineTo(-10.5, 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Chewy boba pearls at the bottom
      ctx.fillStyle = '#29160a';
      for (const [bx, by] of [
        [-6, 16.5],
        [-1.5, 17.5],
        [3.2, 16.8],
        [6.8, 15.8],
        [-3.8, 13.2],
        [1.2, 13.6],
        [5.4, 12.8],
      ] as const) {
        ctx.beginPath();
        ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clear dome lid
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(0, -8, 15, 10, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (prop === 'prop-plant') {
      // Terracotta pot with plump breathing succulent rosette
      const sway = Math.sin(t * 1.9) * 0.05;
      // Succulent leaves
      ctx.save();
      ctx.translate(0, 1);
      ctx.rotate(sway);
      for (const [ang, rx, ry, col] of [
        [-0.85, 5.2, 10, '#4ade80'],
        [0.85, 5.2, 10, '#4ade80'],
        [-0.42, 5.6, 12.5, '#22c55e'],
        [0.42, 5.6, 12.5, '#22c55e'],
        [0, 5.5, 13.5, '#16a34a'],
      ] as const) {
        ctx.save();
        ctx.rotate(ang);
        ctx.fillStyle = col;
        ctx.strokeStyle = '#14532d';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, -9, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // Terracotta pot
      const pg = ctx.createLinearGradient(-14, 0, 14, 20);
      pg.addColorStop(0, '#f97316');
      pg.addColorStop(1, '#c2410c');
      ctx.fillStyle = pg;
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-13, 3);
      ctx.lineTo(13, 3);
      ctx.lineTo(9.5, 20);
      ctx.lineTo(-9.5, 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.roundRect(-15, -1, 30, 5.5, 2);
      ctx.fill();
      ctx.stroke();
    } else if (prop === 'prop-books') {
      // Stack of 3 colorful hardcover books with ribbon bookmark
      const books = [
        { y: 11, w: 38, x: -19, fill: '#2563eb', stroke: '#1e3a8a', page: '#f8fafc' },
        { y: 2, w: 34, x: -16, fill: '#e11d48', stroke: '#881337', page: '#fff1f2' },
        { y: -7, w: 30, x: -15, fill: '#10b981', stroke: '#065f46', page: '#ecfdf5' },
      ];
      for (const b of books) {
        ctx.fillStyle = b.fill;
        ctx.strokeStyle = b.stroke;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, 9, 2);
        ctx.fill();
        ctx.stroke();
        // Crisp white page edge
        ctx.fillStyle = b.page;
        ctx.fillRect(b.x + 4, b.y + 2.2, b.w - 8, 4.5);
      }
      // Hanging yellow bookmark ribbon
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(6, -1);
      ctx.lineTo(11, -1);
      ctx.lineTo(11, 13);
      ctx.lineTo(8.5, 10.5);
      ctx.lineTo(6, 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (prop === 'prop-hourglass') {
      // [EPIC] Chronos Star-Sand Hourglass with golden orbit ring & rising star-sand motes
      const cycle = (t * 0.14) % 1;

      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.48)';
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 7;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(0, 1, 18.5, 5.2, Math.sin(t * 1.4) * 0.18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Glass bulbs with warm chronos glow
      ctx.save();
      ctx.shadowColor = 'rgba(251, 191, 36, 0.42)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = 'rgba(224, 242, 254, 0.36)';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(-11, -18);
      ctx.lineTo(11, -18);
      ctx.bezierCurveTo(11, -6, 2, -2, 2, 1);
      ctx.bezierCurveTo(2, 4, 11, 8, 11, 19);
      ctx.lineTo(-11, 19);
      ctx.bezierCurveTo(-11, 8, -2, 4, -2, 1);
      ctx.bezierCurveTo(-2, -2, -11, -6, -11, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Top & bottom golden sand mounds
      const topH = Math.max(1.5, (1 - cycle) * 10);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(-topH * 0.85, -2 - topH);
      ctx.lineTo(topH * 0.85, -2 - topH);
      ctx.lineTo(0, -1);
      ctx.closePath();
      ctx.fill();

      const botH = 2 + cycle * 10;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(-9.5, 18.2);
      ctx.lineTo(0, 18.2 - botH);
      ctx.lineTo(9.5, 18.2);
      ctx.closePath();
      ctx.fill();

      // Falling sand stream
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 18 - botH);
      ctx.stroke();

      // Brass caps & side pillars
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-12.5, -18);
      ctx.lineTo(-12.5, 19);
      ctx.moveTo(12.5, -18);
      ctx.lineTo(12.5, 19);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-15, -21, 30, 3.8, 1.5);
      ctx.roundRect(-15, 18.5, 30, 3.8, 1.5);
      ctx.fill();
      ctx.stroke();

      // Rising reverse-gravity star-sand sparkles
      for (let k = 0; k < 3; k++) {
        const sp = (t * 0.46 + k * 0.33) % 1;
        const sa = Math.sin(sp * Math.PI) * 0.9;
        const sx = (k === 1 ? -17 : 16) + Math.sin(t * 2.4 + k) * 2.5;
        const sy = 15 - sp * 34;
        this.drawFourPointSparkle(ctx, sx, sy, 2.5, '#fef08a', sa, '#fbbf24');
      }
    } else if (prop === 'prop-lamp') {
      // [EPIC] Luminous Emerald Banker Lamp with Tyndall beam & dancing warm firefly motes
      const glow = 0.82 + 0.18 * Math.sin(t * 2.2);
      const cone = ctx.createLinearGradient(0, -10, 0, 24);
      cone.addColorStop(0, `rgba(254, 240, 138, ${(0.52 * glow).toFixed(2)})`);
      cone.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(-14, -8);
      ctx.lineTo(14, -8);
      ctx.lineTo(27, 23);
      ctx.lineTo(-27, 23);
      ctx.closePath();
      ctx.fill();

      // Dancing warm dust/firefly motes inside the light beam
      for (let m = 0; m < 4; m++) {
        const mp = (t * 0.4 + m * 0.25) % 1;
        const ma = Math.sin(mp * Math.PI) * 0.85;
        const mx = Math.sin(t * 1.9 + m * 2.1) * 14;
        const my = 18 - mp * 22;
        ctx.fillStyle = `rgba(254, 249, 195, ${ma.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(mx, my, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Brass stem & base
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(0, 18);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(0, 19, 12.5, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing emerald glass shade
      ctx.save();
      ctx.shadowColor = 'rgba(52, 211, 153, 0.65)';
      ctx.shadowBlur = 10;
      const lg = ctx.createLinearGradient(0, -23, 0, -7);
      lg.addColorStop(0, '#6ee7b7');
      lg.addColorStop(0.45, '#10b981');
      lg.addColorStop(1, '#047857');
      ctx.fillStyle = lg;
      ctx.strokeStyle = '#064e3b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-16, -8);
      ctx.bezierCurveTo(-16, -24, 16, -24, 16, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (prop === 'prop-vinyl') {
      // [LEGENDARY] Cyber Neon Vinyl Turntable with glowing platter halo, soundwave ripples & floating notes
      ctx.save();
      ctx.shadowColor = 'rgba(244, 114, 182, 0.55)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#4c1d95';
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-20, -10, 40, 30, 4.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Neon platter underglow ring
      ctx.save();
      ctx.translate(-3.5, 5);
      ctx.strokeStyle = '#22d3ee';
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 8;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, 13.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Spinning vinyl record
      const spin = t * (this.musicPlaying ? 4.2 : 1.8);
      ctx.save();
      ctx.translate(-3.5, 5);
      ctx.rotate(spin);
      ctx.fillStyle = '#090d16';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, 12.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0.2, 1.2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, Math.PI + 0.2, Math.PI + 1.2);
      ctx.stroke();
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Metallic tonearm
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(14.5, -4.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(14.5, -4.5);
      ctx.lineTo(13.5, 6.5);
      ctx.lineTo(7.2, 9.8);
      ctx.stroke();

      // Expanding neon soundwave ripple + 3 floating luminous musical notes
      const rp = (t * 0.75) % 1;
      ctx.strokeStyle = `rgba(34, 211, 238, ${((1 - rp) * 0.55).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(-3, -6 - rp * 12, 8 + rp * 11, 2.8 + rp * 3, 0, 0, Math.PI * 2);
      ctx.stroke();

      const noteGlyphs = ['♪', '♫', '♪'];
      const noteCols = ['#f472b6', '#22d3ee', '#fde047'];
      for (let n = 0; n < 3; n++) {
        const np = (t * 0.52 + n * 0.33) % 1;
        const na = Math.sin(np * Math.PI) * 0.95;
        const nx = (n - 1) * 11 + Math.sin(t * 2.6 + n * 2) * 3.5;
        const ny = -6 - np * 24;
        ctx.save();
        ctx.globalAlpha *= na;
        ctx.shadowColor = noteCols[n];
        ctx.shadowBlur = 6;
        ctx.fillStyle = noteCols[n];
        ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(noteGlyphs[n], nx, ny);
        ctx.restore();
      }
    } else if (prop === 'prop-sticky') {
      // Pastel yellow & mint to-do sticky notes pad with tiny checkmarks
      ctx.fillStyle = '#86efac';
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(-18, -6, 28, 26, 2.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#ca8a04';
      ctx.beginPath();
      ctx.roundRect(-12, -13, 28, 28, 2.5);
      ctx.fill();
      ctx.stroke();

      // Checkmarks & lines
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 1.5;
      for (const ly of [-5, 1.5, 8]) {
        ctx.beginPath();
        ctx.moveTo(-8, ly);
        ctx.lineTo(-6, ly + 2);
        ctx.lineTo(-3, ly - 1.5);
        ctx.stroke();
      }
      ctx.strokeStyle = '#854d0e';
      ctx.lineWidth = 1.3;
      for (const ly of [-5, 1.5, 8]) {
        ctx.beginPath();
        ctx.moveTo(0, ly + 0.5);
        ctx.lineTo(12, ly + 0.5);
        ctx.stroke();
      }
    } else if (prop === 'prop-offwork') {
      // Yellow & black folding workplace warning standee ("拒吃画饼")
      // Back support flap
      ctx.fillStyle = '#ca8a04';
      ctx.beginPath();
      ctx.moveTo(-12, -15);
      ctx.lineTo(14, -15);
      ctx.lineTo(20, 19);
      ctx.lineTo(-6, 19);
      ctx.closePath();
      ctx.fill();

      // Front warning yellow board
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-14, -16);
      ctx.lineTo(14, -16);
      ctx.lineTo(18, 20);
      ctx.lineTo(-18, 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Top cutout handle
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-5, -13, 10, 2.8, 1.4);
      ctx.fill();

      // Bold black & crimson "拒吃画饼" badge
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.roundRect(-14, -5.5, 28, 13, 2);
      ctx.fill();

      ctx.fillStyle = '#fde047';
      ctx.font = '900 7.2px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('拒吃画饼', 0, 1.2);

      // Bottom hazard stripes
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 2.0;
      for (let sx = -12; sx <= 12; sx += 6) {
        ctx.beginPath();
        ctx.moveTo(sx - 2, 16.5);
        ctx.lineTo(sx + 1, 12.5);
        ctx.stroke();
      }
    } else if (prop === 'prop-thermos') {
      // Punk-wellness matte black & gold thermos mug with floating red goji berries & warm steam
      for (const sx of [-4, 4]) {
        const phase = (t * 0.85 + (sx > 0 ? 0.5 : 0)) % 1;
        ctx.strokeStyle = `rgba(254, 226, 226, ${(Math.sin(phase * Math.PI) * 0.58).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, -15 - phase * 14);
        ctx.quadraticCurveTo(sx + Math.sin(t * 2.8 + sx) * 2.8, -21 - phase * 14, sx, -26 - phase * 14);
        ctx.stroke();
      }

      // Cylindrical matte obsidian thermos body with gold trim ring
      const tg = ctx.createLinearGradient(-13, -12, 13, 20);
      tg.addColorStop(0, '#334155');
      tg.addColorStop(0.45, '#1e293b');
      tg.addColorStop(1, '#0f172a');
      ctx.fillStyle = tg;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.roundRect(-13, -12, 26, 33, [3, 3, 6, 6]);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-12.5, -4);
      ctx.lineTo(12.5, -4);
      ctx.stroke();

      // Open stainless rim & warm amber wolfberry tea
      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, -12, 12.2, 4.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bobbing bright crimson goji berries (红枸杞)
      const bob = Math.sin(t * 2.6) * 0.5;
      ctx.fillStyle = '#ef4444';
      for (const [gx, gy] of [
        [-4.5, -12.2 + bob],
        [3.8, -11.6 - bob],
        [-0.5, -13.0 - bob * 0.6],
        [1.2, -10.8 + bob * 0.7],
      ] as const) {
        ctx.beginPath();
        ctx.ellipse(gx, gy, 2.1, 1.3, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (prop === 'prop-resume') {
      // HR walnut clipboard with candidate resume + crisp red PASS/OFFER stamp
      ctx.fillStyle = '#92400e';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-17, -18, 34, 38, 3.5);
      ctx.fill();
      ctx.stroke();

      // Paper sheet
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-13.5, -13, 27, 29, 1.5);
      ctx.fill();

      // Metal clip at top
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-7, -21, 14, 6.5, 2);
      ctx.fill();
      ctx.stroke();

      // Avatar circle & resume text lines
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(-7, -6.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-1, -8);
      ctx.lineTo(10, -8);
      ctx.moveTo(-1, -4.5);
      ctx.lineTo(8, -4.5);
      ctx.moveTo(-10, 1);
      ctx.lineTo(10, 1);
      ctx.moveTo(-10, 5.5);
      ctx.lineTo(5, 5.5);
      ctx.stroke();

      // Crimson OFFER stamp tilted cleanly
      ctx.save();
      ctx.translate(3, 9.5);
      ctx.rotate(-0.22);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(-9, -4.2, 18, 8.4);
      ctx.fillStyle = '#ef4444';
      ctx.font = '800 6px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OFFER', 0, 0.3);
      ctx.restore();
    } else if (prop === 'prop-blackboard') {
      // Teacher wooden tabletop chalkboard with A+ chalk marks & eraser
      // Wooden easel legs
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-14, 10);
      ctx.lineTo(-16, 20);
      ctx.moveTo(14, 10);
      ctx.lineTo(16, 20);
      ctx.stroke();

      // Dark green chalkboard & oak frame
      ctx.fillStyle = '#14532d';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-20, -16, 40, 27, 2.5);
      ctx.fill();
      ctx.stroke();

      // Chalk A+ writing
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('A+', -3, -2);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(8, -6);
      ctx.lineTo(15, -6);
      ctx.moveTo(8, -1.5);
      ctx.lineTo(13, -1.5);
      ctx.stroke();

      // Little chalk & yellow eraser on bottom ledge
      ctx.fillStyle = '#fde047';
      ctx.fillRect(6, 7.5, 8, 3.2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-13, 8.8, 6, 1.8);
    } else if (prop === 'prop-bell') {
      // Polished brass service/class desk bell on mahogany base
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(-18, 13, 36, 7, 2.5);
      ctx.fill();
      ctx.stroke();

      // Brass dome
      const bg = ctx.createRadialGradient(-4, 2, 2, 0, 10, 17);
      bg.addColorStop(0, '#fef9c3');
      bg.addColorStop(0.5, '#fbbf24');
      bg.addColorStop(1, '#b45309');
      ctx.fillStyle = bg;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 13, 14.5, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Top plunger button
      ctx.fillStyle = '#d97706';
      ctx.fillRect(-2, -6, 4, 4.5);
      ctx.beginPath();
      ctx.roundRect(-5.5, -8.5, 11, 3.2, 1.5);
      ctx.fill();
      ctx.stroke();
    } else if (prop === 'prop-monitor') {
      // [EPIC] Holographic Cyber Secondary Monitor with neon bezel, scanline & floating data nodes
      ctx.fillStyle = '#475569';
      ctx.fillRect(-3, 9, 6, 9);
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.roundRect(-11, 16.5, 22, 3.8, 1.8);
      ctx.fill();

      ctx.save();
      ctx.shadowColor = 'rgba(56, 189, 248, 0.65)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#090d16';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-20, -15, 40, 25, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Live animated data bars
      const colors = ['#38bdf8', '#c8f538', '#38bdf8', '#fbbf24', '#34d399'];
      for (let i = 0; i < 5; i++) {
        const h = 5 + Math.abs(Math.sin(t * 1.6 + i * 1.25)) * 12;
        ctx.fillStyle = colors[i];
        ctx.fillRect(-15 + i * 6.5, 6 - h, 4, h);
      }

      // Sweeping holographic scanline
      const scanY = -13 + ((t * 14) % 21);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-18, scanY);
      ctx.lineTo(18, scanY);
      ctx.stroke();

      // Floating holographic data pixels above bezel
      for (let d = 0; d < 3; d++) {
        const dp = (t * 0.55 + d * 0.33) % 1;
        const da = Math.sin(dp * Math.PI) * 0.85;
        ctx.fillStyle = d % 2 === 0 ? `rgba(56, 189, 248, ${da.toFixed(2)})` : `rgba(200, 245, 56, ${da.toFixed(2)})`;
        ctx.fillRect((d - 1) * 11 - 1.2, -17 - dp * 12, 2.4, 2.4);
      }
    } else if (prop === 'prop-trophy') {
      // [LEGENDARY] Supreme Golden Champion Trophy with sacred halo, floating crown & rising starlight rain
      const pulse = 0.72 + 0.28 * Math.sin(t * 3.0);

      // Sacred champion halo ring behind trophy
      ctx.save();
      ctx.strokeStyle = `rgba(253, 224, 71, ${(0.58 * pulse).toFixed(2)})`;
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, -4, 17.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Pedestal
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(-11, 14, 22, 7.5, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-5.5, 16.5, 11, 2.5);

      // Handles
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-11, -5, 5.2, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(11, -5, 5.2, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();

      // Stem & Cup with golden bloom
      ctx.save();
      ctx.shadowColor = 'rgba(251, 191, 36, 0.65)';
      ctx.shadowBlur = 10;
      const tg = ctx.createLinearGradient(-12, -16, 12, 14);
      tg.addColorStop(0, '#fef9c3');
      tg.addColorStop(0.5, '#fbbf24');
      tg.addColorStop(1, '#b45309');
      ctx.fillStyle = tg;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.35;
      ctx.fillRect(-2.8, 5, 5.6, 9);
      ctx.strokeRect(-2.8, 5, 5.6, 9);
      ctx.beginPath();
      ctx.moveTo(-12.5, -14);
      ctx.lineTo(12.5, -14);
      ctx.quadraticCurveTo(11, 6, 0, 7.5);
      ctx.quadraticCurveTo(-11, 6, -12.5, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Levitating mini golden star-crown above rim
      const crownY = -20.5 + Math.sin(t * 3.4) * 1.8;
      ctx.save();
      ctx.translate(0, crownY);
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 7;
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-5.5, 2);
      ctx.lineTo(-6.5, -3.5);
      ctx.lineTo(-2.5, -0.5);
      ctx.lineTo(0, -5);
      ctx.lineTo(2.5, -0.5);
      ctx.lineTo(6.5, -3.5);
      ctx.lineTo(5.5, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Rising celebratory golden starlight sparkles
      for (let k = 0; k < 4; k++) {
        const sp = (t * 0.55 + k * 0.25) % 1;
        const sa = Math.sin(sp * Math.PI) * 0.95;
        const sx = (k - 1.5) * 11 + Math.sin(t * 2.5 + k) * 2.5;
        const sy = 4 - sp * 28;
        this.drawFourPointSparkle(ctx, sx, sy, 3.0, '#fef08a', sa, '#fbbf24');
      }
    }

    ctx.restore();
  }

  private getJuggleBallState(): {
    x: number;
    y: number;
    u: number;
    fromLeft: boolean;
    env: number;
  } | null {
    if (this.juggleTimer <= 0 || this.privacyMode || this.catBreed === 'dafeiyu') return null;
    const eg = 4.0 - this.juggleTimer;
    if (eg < 0.15 || eg > 3.75) return null;
    const env = eg < 0.3 ? (eg - 0.15) / 0.15 : eg > 3.55 ? (3.75 - eg) / 0.2 : 1;
    const volleyIdx = Math.floor((eg - 0.15) / 0.72);
    const u = Math.min(1, Math.max(0, ((eg - 0.15) % 0.72) / 0.72));
    const fromLeft = volleyIdx % 2 === 0;
    const spChest = this.spinePoint(0.68, 0);
    const leftX = spChest.x - 33;
    const rightX = spChest.x + 33;
    const startX = fromLeft ? leftX : rightX;
    const endX = fromLeft ? rightX : leftX;
    const x = startX + (endX - startX) * u;
    const baseY = spChest.y - 12;
    const arcLift = Math.sin(u * Math.PI) * 58;
    const y = baseY - arcLift;
    return { x, y, u, fromLeft, env };
  }

  private drawActionOverlay(
    ctx: CanvasRenderingContext2D,
    layer: 'back' | 'behind-paw' | 'front',
  ): void {
    if (this.privacyMode || this.catBreed === 'dafeiyu') return;
    const t = this.elapsed;

    // 1) Iced Brown-Sugar Boba Milk Tea ("偷吸波霸奶茶")
    if (this.bobaTimer > 0 && layer !== 'back') {
      const eg = 3.8 - this.bobaTimer;
      const env = eg < 0.25 ? eg / 0.25 : eg > 3.45 ? Math.max(0, (3.8 - eg) / 0.35) : 1;
      const spCup = this.spinePoint(0.62, 0);
      const spHead = this.spinePoint(0.24, 0);
      const slurpBob = Math.sin(eg * 18) * 1.4;
      const cupX = spCup.x;
      const cupY = spCup.y + 6 + slurpBob;
      const mouthX = spHead.x + this.faceTurnX * 0.72;
      const mouthY = spHead.y + 19.5;

      if (layer === 'behind-paw') {
        ctx.save();
        ctx.globalAlpha = env;

        // Wide boba straw reaching from inside cup right into cat's mouth!
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 5.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cupX + 1.5, cupY + 10);
        ctx.lineTo(mouthX, mouthY);
        ctx.stroke();
        ctx.strokeStyle = '#fda4af';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(cupX + 1.5, cupY + 10);
        ctx.lineTo(mouthX, mouthY);
        ctx.stroke();

        // Tapioca pearls shooting UP the straw as the cat slurps!
        for (let k = 0; k < 2; k++) {
          const pu = (eg * 1.9 + k * 0.5) % 1;
          const px = cupX + 1.5 + (mouthX - (cupX + 1.5)) * pu;
          const py = cupY + 8 + (mouthY - (cupY + 8)) * pu;
          ctx.fillStyle = '#291005';
          ctx.beginPath();
          ctx.arc(px, py, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Cup body (creamy amber milk tea + brown-sugar tiger stripes)
        ctx.shadowColor = 'rgba(12, 10, 14, 0.35)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 2;
        const tg = ctx.createLinearGradient(cupX, cupY - 14, cupX, cupY + 17);
        tg.addColorStop(0, '#fef3c7');
        tg.addColorStop(0.55, '#f59e0b');
        tg.addColorStop(1, '#78350f');
        ctx.fillStyle = tg;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cupX - 13.5, cupY - 12);
        ctx.lineTo(cupX + 13.5, cupY - 12);
        ctx.lineTo(cupX + 10.5, cupY + 16);
        ctx.quadraticCurveTo(cupX, cupY + 18.5, cupX - 10.5, cupY + 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Floating ice cubes & glossy brown-sugar tapioca pearls inside cup
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        ctx.roundRect(cupX - 8, cupY - 7, 6, 5, 1.2);
        ctx.roundRect(cupX + 2, cupY - 6, 6, 5, 1.2);
        ctx.fill();

        const pearls: Array<[number, number]> = [
          [-6, 12],
          [-1.5, 13.5],
          [3.2, 12.8],
          [6.8, 11.5],
          [-3.8, 8.8],
          [1.8, 9.2],
        ];
        ctx.fillStyle = '#291005';
        for (const [dx, dy] of pearls) {
          ctx.beginPath();
          ctx.arc(cupX + dx, cupY + dy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Translucent dome lid + rim
        ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(cupX, cupY - 12, 13.5, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.restore();
      } else {
        // Sweet tea bliss sparkles floating up
        for (let i = 0; i < 3; i++) {
          const sp = (eg * 0.75 + i * 0.33) % 1;
          const sa = Math.sin(sp * Math.PI) * env * 0.9;
          this.drawFourPointSparkle(
            ctx,
            spHead.x + (i - 1) * 28,
            spHead.y - 16 - sp * 18,
            2.8,
            '#fef08a',
            sa,
            '#fb7185',
          );
        }
      }
    }

    // 2) 5-Stage Corrugated Parcel Box Peek-a-Boo ("钻纸箱躲猫猫" — Lv.7 Ultimate Action!)
    if (this.boxTimer > 0) {
      const eg = 6.4 - this.boxTimer;
      // Box exists from 0.00s until 5.88s (fades/pops away cleanly while the cat is airborne jumping out!)
      if (eg <= 5.88) {
        const dropOffsetY =
          eg < 0.28 ? -56 * (1 - eg / 0.28) * (1 - eg / 0.28) : 0;
        const fadeAlpha =
          eg < 0.14
            ? eg / 0.14
            : eg > 5.42
              ? Math.max(0, 1 - (eg - 5.42) / 0.46)
              : 1;

        // Squash-and-stretch on box landing (0.28..0.44s), cat dive-in impact (1.46..1.84s), and launch kick (5.05..5.35s)!
        let boxScaleX = 1;
        let boxScaleY = 1;
        if (eg >= 0.28 && eg < 0.44) {
          const s = Math.sin(((eg - 0.28) / 0.16) * Math.PI);
          boxScaleX = 1 + s * 0.11;
          boxScaleY = 1 - s * 0.11;
        } else if (eg >= 1.46 && eg < 1.86) {
          const p = (eg - 1.46) / 0.40;
          const s = Math.sin(p * Math.PI * 2) * (1 - p);
          boxScaleX = 1 + Math.abs(s) * 0.13;
          boxScaleY = 1 - Math.abs(s) * 0.12;
        } else if (eg >= 5.05 && eg < 5.42) {
          const s = Math.sin(((eg - 5.05) / 0.37) * Math.PI);
          boxScaleX = 1 + s * 0.10;
          boxScaleY = 1 - s * 0.10;
        } else if (eg >= 5.42) {
          const shrink = (eg - 5.42) / 0.46;
          boxScaleX = 1 - shrink * 0.15;
          boxScaleY = 1 - shrink * 0.15;
        }

        // Rustle & jiggle while cat is hidden inside (1.92..2.42s) or winding up to jump out (4.78..5.05s)
        let jiggleX = 0;
        let jiggleRot = 0;
        if (eg >= 1.92 && eg < 2.42) {
          const envR = Math.sin(((eg - 1.92) / 0.50) * Math.PI);
          jiggleX = Math.sin(eg * 38) * 3.2 * envR;
          jiggleRot = Math.sin(eg * 32) * 0.032 * envR;
        } else if (eg >= 4.78 && eg < 5.05) {
          jiggleX = Math.sin(eg * 52) * 2.6;
          jiggleRot = Math.sin(eg * 46) * 0.024;
        }

        const bx = this.catCenterX + jiggleX;
        const boxBottomY = this.catTopY + this.catHeight + 10 + dropOffsetY;
        const boxH = 88;
        const boxHW = 78;

        // Always render the front wall of the parcel box in 'front' (in front of both body and paws)
        // so sitting behind the box, diving in, hiding, and peeking never allow arms/paws to bleed onto the box front!
        const frontWallTargetLayer: 'behind-paw' | 'front' = 'front';

        if (layer === 'back') {
          // Dark kraft interior opening behind the cat so jumping into the box has true 3D pocket depth!
          ctx.save();
          ctx.globalAlpha = fadeAlpha;
          ctx.translate(bx, boxBottomY);
          ctx.rotate(jiggleRot);
          ctx.scale(boxScaleX, boxScaleY);

          ctx.fillStyle = '#451a03';
          ctx.strokeStyle = '#290f02';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(-boxHW, -boxH - 10, boxHW * 2, 22, 3);
          ctx.fill();
          ctx.stroke();

          // Back flap peeking behind opening
          const backFlapLift = eg < 0.35 ? (1 - eg / 0.35) * 8 : 0;
          ctx.fillStyle = '#92400e';
          ctx.beginPath();
          ctx.moveTo(-boxHW + 4, -boxH - 8);
          ctx.lineTo(-boxHW + 14, -boxH - 20 + backFlapLift);
          ctx.lineTo(boxHW - 14, -boxH - 20 + backFlapLift);
          ctx.lineTo(boxHW - 4, -boxH - 8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (layer === frontWallTargetLayer) {
          ctx.save();
          ctx.globalAlpha = fadeAlpha;
          ctx.translate(bx, boxBottomY);
          ctx.rotate(jiggleRot);
          ctx.scale(boxScaleX, boxScaleY);

          // Main corrugated kraft front wall
          ctx.shadowColor = 'rgba(10, 8, 6, 0.44)';
          ctx.shadowBlur = 9;
          ctx.shadowOffsetY = 3.5;
          const kg = ctx.createLinearGradient(0, -boxH, 0, 0);
          kg.addColorStop(0, '#d97706');
          kg.addColorStop(0.55, '#b45309');
          kg.addColorStop(1, '#7c2d12');
          ctx.fillStyle = kg;
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(-boxHW, -boxH, boxHW * 2, boxH, [3, 3, 8, 8]);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;

          // Subtle vertical cardboard corrugation lines
          ctx.strokeStyle = 'rgba(69, 26, 3, 0.16)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          for (let lx = -boxHW + 18; lx < boxHW; lx += 24) {
            ctx.moveTo(lx, -boxH + 6);
            ctx.lineTo(lx, -6);
          }
          ctx.stroke();

          // Dynamic side flaps (unfold on arrival, bounce up slightly when cat hides inside, fling wide open on jump-out!)
          let flapDrop = 13;
          if (eg < 0.42) {
            flapDrop = 3 + (eg / 0.42) * 10;
          } else if (eg >= 1.50 && eg < 2.75) {
            flapDrop = 7 + Math.sin(eg * 20) * 1.2;
          } else if (eg >= 5.05) {
            flapDrop = 20;
          }
          ctx.fillStyle = '#f59e0b';
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 1.5;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(side * boxHW, -boxH + 1);
            ctx.lineTo(side * (boxHW + 15), -boxH + flapDrop);
            ctx.lineTo(side * (boxHW - 24), -boxH + flapDrop + 4);
            ctx.lineTo(side * (boxHW - 34), -boxH + 1);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }

          // Center kraft packing tape + "喵星特快 · 易碎猫猫" parcel sticker
          ctx.fillStyle = 'rgba(254, 243, 199, 0.86)';
          ctx.fillRect(-11, -boxH + 1, 22, 28);

          ctx.fillStyle = '#fffbeb';
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(-38, -boxH + 35, 76, 32, 5);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#dc2626';
          ctx.font = '900 10.5px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('喵星特快专递', 0, -boxH + 46);
          ctx.fillStyle = '#78350f';
          ctx.font = '700 8px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
          ctx.fillText('内有液体猫 · 勿压', 0, -boxH + 59);

          ctx.restore();
        }

        // Foreground FX: dive-in impact puffs (1.46..1.90s), rustle "?" mark (1.95..2.48s), and jump-out confetti (5.05..6.10s)!
        if (layer === 'front') {
          const topY = boxBottomY - boxH;
          if (eg >= 1.46 && eg < 1.92) {
            const p = (eg - 1.46) / 0.46;
            const pa = Math.sin(p * Math.PI);
            for (let i = 0; i < 4; i++) {
              const side = i < 2 ? -1 : 1;
              const spread = (i % 2 === 0 ? 22 : 44) + p * 22;
              const px = bx + side * spread;
              const py = topY - 4 - p * (16 + (i % 2) * 10);
              ctx.save();
              ctx.globalAlpha = pa * 0.82;
              ctx.fillStyle = '#fef3c7';
              ctx.beginPath();
              ctx.arc(px, py, 5.5 * (1 - p * 0.4), 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          } else if (eg >= 1.95 && eg < 2.52) {
            // Cute floating "?" rustle indicator while cat is completely hidden inside!
            const p = (eg - 1.95) / 0.57;
            const qa = Math.sin(p * Math.PI);
            ctx.save();
            ctx.globalAlpha = qa;
            ctx.translate(bx + Math.sin(eg * 14) * 6, topY - 18 - p * 8);
            ctx.fillStyle = '#fde047';
            ctx.strokeStyle = '#451a03';
            ctx.lineWidth = 2.4;
            ctx.font = '900 18px "Segoe UI", system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeText('?', 0, 0);
            ctx.fillText('?', 0, 0);
            ctx.restore();
          } else if (eg >= 5.05 && eg <= 6.15) {
            const popP = (eg - 5.05) / 1.10;
            const sa = Math.sin(popP * Math.PI);
            const spHead = this.spinePoint(0.18, 0);
            const cols = ['#fde047', '#fb7185', '#38bdf8', '#c8f538'];
            for (let i = 0; i < 4; i++) {
              const ang = -Math.PI * 0.84 + (i / 3) * Math.PI * 0.68;
              const rad = 42 + popP * 28;
              this.drawFourPointSparkle(
                ctx,
                spHead.x + Math.cos(ang) * rad,
                spHead.y + Math.sin(ang) * rad - 6,
                3.8,
                cols[i],
                sa,
                '#ffffff',
              );
            }
          }
        }
      }
    }

    // 3) Yarn Ball Juggle ("颠毛线球杂耍")
    if (layer === 'front' && this.juggleTimer > 0) {
      const js = this.getJuggleBallState();
      if (js) {
        const bounceSquash =
          js.u < 0.1 ? 1 - js.u / 0.1 : js.u > 0.9 ? (js.u - 0.9) / 0.1 : 0;
        const sx = 1 + bounceSquash * 0.22;
        const sy = 1 - bounceSquash * 0.18;
        const spin = (4.0 - this.juggleTimer) * (js.fromLeft ? 8.5 : -8.5);

        ctx.save();
        ctx.globalAlpha = js.env;

        // Trailing wavy loose yarn thread
        const dir = js.fromLeft ? -1 : 1;
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(js.x, js.y);
        ctx.quadraticCurveTo(
          js.x + dir * 14,
          js.y + 8 + Math.sin(t * 18) * 4,
          js.x + dir * 24,
          js.y + 16,
        );
        ctx.stroke();

        // Wound coral-pink yarn ball
        ctx.translate(js.x, js.y);
        ctx.scale(sx, sy);
        ctx.rotate(spin);

        ctx.shadowColor = 'rgba(24, 10, 18, 0.35)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 2;
        const yg = ctx.createRadialGradient(-3, -3, 1.5, 0, 0, 11);
        yg.addColorStop(0, '#fecdd3');
        yg.addColorStop(0.55, '#fb7185');
        yg.addColorStop(1, '#be123c');
        ctx.fillStyle = yg;
        ctx.strokeStyle = '#881337';
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Criss-cross wound yarn seams
        ctx.strokeStyle = 'rgba(255, 228, 230, 0.78)';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(-2, 0, 7.8, -0.9, 0.9);
        ctx.moveTo(-7.5, -4);
        ctx.quadraticCurveTo(0, -1, 7.5, -4);
        ctx.moveTo(-7.5, 4);
        ctx.quadraticCurveTo(0, 1, 7.5, 4);
        ctx.stroke();
        ctx.restore();

        // Impact star spark when paw bats the yarn ball!
        if (bounceSquash > 0.15) {
          this.drawFourPointSparkle(
            ctx,
            js.x,
            js.y + 9,
            3.6,
            '#fde047',
            bounceSquash * js.env,
            '#fb7185',
          );
        }
      }
    }

    // 4) Neon Groove Party Notes ("墨镜摸鱼蹦迪")
    if (layer === 'front' && this.grooveTimer > 0) {
      const eg = 4.2 - this.grooveTimer;
      const env = eg < 0.25 ? eg / 0.25 : eg > 3.8 ? Math.max(0, (4.2 - eg) / 0.4) : 1;
      const spHead = this.spinePoint(0.18, 0);
      const colors = ['#22d3ee', '#c8f538', '#f472b6', '#facc15'];
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const np = (eg * 0.85 + i * 0.25) % 1;
        const na = Math.sin(np * Math.PI) * env;
        const side = i % 2 === 0 ? -1 : 1;
        const nx = spHead.x + side * (46 + (i % 2) * 14) + Math.sin(eg * 8 + i) * 5;
        const ny = spHead.y + 10 - np * 38;
        ctx.save();
        ctx.globalAlpha = na;
        ctx.translate(nx, ny);
        ctx.rotate(Math.sin(eg * 6 + i) * 0.2);
        ctx.fillStyle = colors[i];
        ctx.strokeStyle = colors[i];
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        // Crisp beamed eighth note
        ctx.beginPath();
        ctx.ellipse(-2.5, 3.5, 3.0, 2.1, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, 3);
        ctx.lineTo(0, -5.5);
        ctx.lineTo(5, -3.5);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 5) Upgraded 3-Act Dried Fish Gift Offering ("叼小鱼干献宝")
    if (layer === 'front' && this.giftTimer > 0) {
      const eg = 4.2 - this.giftTimer;
      if (eg < 0.65) {
        // Act 1: Cute rummaging starlight puffs behind keyboard while searching!
        for (let i = 0; i < 3; i++) {
          const rp = (eg * 2.4 + i * 0.33) % 1;
          const ra = Math.sin(rp * Math.PI) * 0.85;
          this.drawFourPointSparkle(
            ctx,
            this.catCenterX + (i - 1) * 26,
            this.kbCenterY - 26 - rp * 14,
            2.6,
            '#fde047',
            ra,
            '#fbbf24',
          );
        }
      } else if (eg >= 2.05) {
        // Act 3: Both cupped paws hold & offer the ribbon-wrapped golden dried fish right to you!
        const appear =
          eg < 2.28 ? (eg - 2.05) / 0.23 : eg > 3.8 ? Math.max(0, (4.2 - eg) / 0.4) : 1;
        const offerBob = -Math.abs(Math.sin((eg - 2.05) * 5.2)) * 4.5;
        const gx = (this.leftPaw.pos.x + this.rightPaw.pos.x) * 0.5;
        const gy = Math.min(this.leftPaw.pos.y, this.rightPaw.pos.y) - 6 + offerBob * 0.35;

        ctx.save();
        ctx.globalAlpha = appear;
        ctx.translate(gx, gy);

        // Warm golden presentation aura cushion
        const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
        halo.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
        halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();

        this.drawRibbonDriedFish(ctx, 1.18, Math.sin(t * 15) * 2.0);

        // Rising rosy love heart & celebratory starlight above the offered fish
        const heartP = ((eg - 2.05) * 0.75) % 1;
        const heartA = Math.sin(heartP * Math.PI) * appear;
        const hy = -16 - heartP * 18;
        ctx.save();
        ctx.globalAlpha = heartA;
        ctx.translate(0, hy);
        ctx.fillStyle = '#fb7185';
        ctx.strokeStyle = '#9f1239';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(0, 3.5);
        ctx.bezierCurveTo(-6.5, -1, -6.5, -6.5, 0, -3.2);
        ctx.bezierCurveTo(6.5, -6.5, 6.5, -1, 0, 3.5);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        this.drawFourPointSparkle(ctx, -24, -10, 3.2, '#fef08a', appear * 0.9, '#f59e0b');
        this.drawFourPointSparkle(ctx, 24, -12, 3.0, '#fde047', appear * 0.85, '#f59e0b');
        ctx.restore();
      }
    }
  }

  private drawStrikeOverlay(ctx: CanvasRenderingContext2D, layer: 'behind-paw' | 'front'): void {
    if (!this.isStriking()) return;
    const variant = this.currentStrikeVariant();
    const t = this.elapsed;

    if (variant === 0 && layer === 'behind-paw') {
      // Wooden picket sign held in right paw ("拒绝加班 · 罢工中")
      const px = this.rightPaw.pos.x;
      const py = this.rightPaw.pos.y;
      const tilt = Math.sin(t * 5.2) * 0.08 + 0.08;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(tilt);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Wooden stick handle
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(-2.6, -42, 5.2, 58, 2);
      ctx.fill();
      ctx.stroke();

      // Placard board
      ctx.save();
      ctx.shadowColor = 'rgba(12, 10, 8, 0.38)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2.5;
      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-34, -72, 68, 38, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Bold red strike header & text
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.roundRect(-30, -68, 60, 11, 2.5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 7.5px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('喵星劳动法', 0, -62.3);

      ctx.fillStyle = '#1e293b';
      ctx.font = '900 12.5px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.fillText('拒绝加班', 0, -43.5);
      ctx.restore();
    } else if (variant === 1 && layer === 'front') {
      // Aloof speech bubble above head while paws are folded on chest
      const head = this.spinePoint(0.08, 0);
      const floatY = Math.sin(t * 2.8) * 2.2;
      ctx.save();
      ctx.translate(head.x + 22, head.y - 28 + floatY);
      ctx.shadowColor = 'rgba(10, 12, 20, 0.38)';
      ctx.shadowBlur = 6;
      ctx.fillStyle = 'rgba(20, 23, 34, 0.92)';
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 1.4;
      this.roundRect(ctx, -52, -12, 104, 24, 12);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fecaca';
      ctx.font = '800 10.5px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('鱼干挣满 · 准点罢工', 0, 0.5);
      ctx.restore();
    } else if (variant === 2 && layer === 'front') {
      // Yellow-and-black A-frame caution standee sitting right on the keyboard deck!
      ctx.save();
      ctx.translate(this.kbCenterX, this.kbCenterY - 6);
      ctx.rotate(this.kbTiltRad);
      ctx.shadowColor = 'rgba(10, 12, 18, 0.48)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 3;

      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-56, -18, 112, 34, 5);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Top hazard stripe bar
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.roundRect(-53, -15, 106, 8, 2.5);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = '800 6.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OFF DUTY · STRIKE MODE', 0, -10.8);

      ctx.fillStyle = '#18181b';
      ctx.font = '900 11.5px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.fillText('本喵已下班 · 明日请早', 0, 4.5);
      ctx.restore();
    }
  }

  /**
   * Renders a crystal-clear, guaranteed wide-eyed snapshot of the pet for Xiaohongshu share posters.
   */
  public renderPosterPose(pose: 'proud' | 'typing' | 'curious' | 'strike'): void {
    // Guarantee 100% wide-open sparkling eyes (never blinking, squinting, sleepy, or privacy-closed!)
    this.privacyMode = false;
    this.privacyClose = 0;
    this.isBlinking = false;
    this.blinkProgress = 0;
    this.squintAmount = 0;
    this.sleepyAmount = 0;
    this.winkTimer = 0;
    this.stretchTimer = 0;
    this.bobaTimer = 0;
    this.groomTimer = 0;
    this.groomEarFold = 0;
    this.boxTimer = 0;
    this.boxHideAmount = 0;
    this.juggleTimer = 0;
    this.grooveTimer = 0;
    this.giftTimer = 0;
    this.deliveryTimer = 0;
    this.incomingTransferTimer = 0;
    this.giftDuck = 0;
    this.strikePreviewTimer = 0;
    this.posterStrikeOverride = null;
    this.onStrike = false;
    this.breathPhase = 0.4;
    this.elapsed = 2.2;
    this.bubbles.length = 0;
    this.mouseBadges.length = 0;
    for (const anim of this.keyAnims.values()) {
      anim.pressed = false;
      anim.pressAmount = 0;
    }

    const baseSp = this.spinePoint(1.0, 0);
    this.leftPaw.mode = 'idle';
    this.rightPaw.mode = 'idle';
    this.leftPaw.pos = { x: baseSp.x - 19, y: baseSp.y };
    this.rightPaw.pos = { x: baseSp.x + 19, y: baseSp.y };

    if (this.catBreed === 'dafeiyu') {
      this.render();
      return;
    }

    if (pose === 'proud') {
      this.giftTimer = 2.7; // eg = 4.2 - 2.7 = 1.5s -> Act 2 holding ribbon dried fish in mouth!
      this.giftDuck = 0;
      this.happyAmount = 0.2;
      this.curiousAmount = 0.4;
      this.typingHunch = 0;
      this.typingSway = 0;
      this.spineLean = 0;
      this.headTilt = 0.08;
      this.faceTurnX = 0;
      this.eyeLookX = 0;
      this.eyeLookY = -1.2;
      const spChest = this.spinePoint(0.76, 0);
      this.leftPaw.pos = { x: spChest.x - 16, y: spChest.y + 8 };
      this.rightPaw.pos = { x: spChest.x + 16, y: spChest.y + 8 };
    } else if (pose === 'typing') {
      this.typingHunch = 0.42;
      this.typingSway = 0.25;
      this.spineLean = -0.35;
      this.headTilt = 0.07;
      this.faceTurnX = -2.5;
      this.eyeLookX = -1.2;
      this.eyeLookY = 1.6;
      this.leftPaw.mode = 'mouse';
      this.leftPaw.pos = { x: this.mouseBaseX + 1, y: this.mouseBaseY - 10 };
      const spec = resolveKeyByVk(0x46, this.keyboardLayout);
      const keyPt = spec ? this.clampToKeyboardSurface(this.getKeyWorldCenter(spec)) : { x: this.kbCenterX + 18, y: this.kbCenterY };
      if (spec) {
        const ka = this.keyAnims.get(spec.id);
        if (ka) {
          ka.pressed = true;
          ka.pressAmount = 1;
        }
      }
      this.rightPaw.mode = 'poke';
      this.rightPaw.pos = keyPt;
      this.rightPaw.impactSquash = 0.65;
    } else if (pose === 'curious') {
      this.curiousAmount = 0.9;
      this.typingHunch = 0;
      this.typingSway = 0;
      this.spineLean = 0.1;
      this.headTilt = 0.16;
      this.faceTurnX = 4.5;
      this.eyeLookX = 2.4;
      this.eyeLookY = -1.8;
    } else if (pose === 'strike') {
      this.strikePreviewTimer = 6.5;
      this.posterStrikeOverride = 0;
      this.typingHunch = 0;
      this.typingSway = 0;
      this.spineLean = 0;
      this.headTilt = -0.06;
      this.faceTurnX = 0;
      this.eyeLookX = 0;
      this.eyeLookY = -0.6;
      const spHead = this.spinePoint(0.24, 0);
      const spChest = this.spinePoint(0.62, 0);
      this.rightPaw.pos = { x: spHead.x + 56, y: spHead.y + 8 };
      this.leftPaw.pos = { x: spChest.x - 16, y: spChest.y + 10 };
    }

    this.render();
    this.posterStrikeOverride = null;
  }

  /**
   * Deterministically renders ANY live or frozen frame of the cat performing system actions
   * for the interactive "Off-Work Punch-Card Stamp" poster ceremony (100% open eyes guaranteed).
   */
  public renderPosterActionSnapshot(
    action:
      | 'gift'
      | 'boba'
      | 'groove'
      | 'juggle'
      | 'box-peek'
      | 'box-jump'
      | 'stretch'
      | 'strike'
      | 'typing',
    phaseSec: number,
  ): void {
    // Guarantee 100% wide-open sparkling eyes (never blinking, squinting, sleepy, or privacy-closed!)
    this.privacyMode = false;
    this.privacyClose = 0;
    this.isBlinking = false;
    this.blinkProgress = 0;
    this.squintAmount = 0;
    this.sleepyAmount = 0;
    this.annoyAmount = 0;
    this.relaxAmount = 0;
    this.winkTimer = 0;
    this.stretchTimer = 0;
    this.bobaTimer = 0;
    this.groomTimer = 0;
    this.groomEarFold = 0;
    this.boxTimer = 0;
    this.boxHideAmount = 0;
    this.juggleTimer = 0;
    this.grooveTimer = 0;
    this.giftTimer = 0;
    this.deliveryTimer = 0;
    this.incomingTransferTimer = 0;
    this.giftDuck = 0;
    this.strikePreviewTimer = 0;
    this.posterStrikeOverride = null;
    this.onStrike = false;
    this.typingHunch = 0;
    this.typingSway = 0;
    this.spineLean = 0;
    this.headTilt = 0;
    this.faceTurnX = 0;
    this.eyeLookX = 0;
    this.eyeLookY = -0.8;
    this.earTwitchLeft = 0;
    this.earTwitchRight = 0;
    this.happyAmount = 0.25;
    this.curiousAmount = 0.35;

    this.elapsed = 4.0 + phaseSec;
    this.breathPhase = phaseSec * 2.6;
    this.bubbles.length = 0;
    this.mouseBadges.length = 0;
    for (const anim of this.keyAnims.values()) {
      anim.pressed = false;
      anim.pressAmount = 0;
    }

    this.leftPaw.mode = 'idle';
    this.rightPaw.mode = 'idle';
    this.leftPaw.impactSquash = 0;
    this.rightPaw.impactSquash = 0;
    this.leftPaw.smears.length = 0;
    this.rightPaw.smears.length = 0;

    if (this.catBreed === 'dafeiyu') {
      this.dafeiyu.update(1 / 60, phaseSec * 1000 + 2000, this.buildDaFeiYuLayout());
      this.render();
      return;
    }

    switch (action) {
      case 'gift': {
        // Cycles cleanly through Act 2 (mouth ribbon fish 0.90..1.95s) & Act 3 (cupped paws offering 2.15..3.65s)
        const eg = 0.92 + ((phaseSec * 0.95) % 2.68);
        this.giftTimer = Math.max(0.05, 4.2 - eg);
        this.headTilt =
          eg < 2.05 ? Math.sin(eg * 5.8) * 0.11 : Math.sin(eg * 3.8) * 0.05;
        this.eyeLookY = -1.1;
        break;
      }
      case 'boba': {
        const eg = 0.45 + (phaseSec % 2.85);
        this.bobaTimer = Math.max(0.05, 3.8 - eg);
        this.headTilt = 0.04 + Math.sin(eg * 18) * 0.024;
        this.eyeLookX = 0;
        this.eyeLookY = 3.4;
        break;
      }
      case 'groove': {
        const eg = 0.42 + (phaseSec % 3.2);
        this.grooveTimer = Math.max(0.05, 4.2 - eg);
        this.headTilt = Math.sin(eg * Math.PI * 4.5) * 0.16;
        this.faceTurnX = Math.sin(eg * Math.PI * 4.5) * 4.2;
        break;
      }
      case 'juggle': {
        const eg = 0.32 + (phaseSec % 3.15);
        this.juggleTimer = Math.max(0.05, 4.0 - eg);
        const js = this.getJuggleBallState();
        const eyePos = this.spinePoint(0.24, 0);
        if (js) {
          this.headTilt = ((js.x - this.catCenterX) / 42) * 0.13;
          this.faceTurnX = ((js.x - this.catCenterX) / 36) * 5.5;
          this.eyeLookX = Math.max(-7.5, Math.min(7.5, (js.x - eyePos.x) * 0.15));
          this.eyeLookY = Math.max(-5.5, Math.min(5.5, (js.y - eyePos.y) * 0.12));
        }
        break;
      }
      case 'box-peek': {
        // Cycles smoothly across Stage 4b ("东张西望" 3.25..4.72s inside the parcel box!)
        const eg = 3.25 + ((phaseSec * 0.85) % 1.45);
        this.boxTimer = 6.4 - eg;
        this.boxHideAmount = 1;
        this.curiousAmount = 0.85;
        if (eg < 3.85) {
          const lp = Math.sin(((eg - 3.25) / 0.60) * Math.PI);
          this.headTilt = -0.10 * lp;
          this.faceTurnX = -9.5 * lp;
          this.eyeLookX = -7.6 * lp;
          this.eyeLookY = -0.8;
        } else if (eg < 4.45) {
          const rp = Math.sin(((eg - 3.85) / 0.60) * Math.PI);
          this.headTilt = 0.10 * rp;
          this.faceTurnX = 9.5 * rp;
          this.eyeLookX = 7.6 * rp;
          this.eyeLookY = -0.8;
        } else {
          this.headTilt = 0.04;
          this.faceTurnX = 0;
          this.eyeLookX = 0;
          this.eyeLookY = -1.2;
        }
        break;
      }
      case 'box-jump': {
        // Celebratory airborne leap bursting out of the open parcel box (5.14..5.56s)!
        const u = 0.5 + 0.5 * Math.sin(phaseSec * 4.8);
        const eg = 5.16 + u * 0.36;
        this.boxTimer = 6.4 - eg;
        this.boxHideAmount = 0;
        this.happyAmount = 0.6;
        this.headTilt = Math.sin(phaseSec * 9) * 0.08;
        this.eyeLookY = -1.2;
        break;
      }
      case 'stretch': {
        const u = 0.28 + ((phaseSec * 0.55) % 0.44);
        this.stretchTimer = 2.3 * (1 - u);
        this.headTilt = -0.07;
        this.eyeLookY = -1.4;
        break;
      }
      case 'strike': {
        this.strikePreviewTimer = 6.5 - (phaseSec % 2.0);
        this.posterStrikeOverride = 0;
        this.headTilt = -0.06 + Math.sin(phaseSec * 5.2) * 0.05;
        this.eyeLookY = -0.6;
        break;
      }
      case 'typing': {
        const groove = Math.sin(phaseSec * 8.5);
        this.typingHunch = 0.44;
        this.typingSway = groove * 0.52;
        this.spineLean = -0.32;
        this.headTilt = groove * 0.11;
        this.faceTurnX = groove * 4.2 - 1.5;
        this.eyeLookX = groove * 2.4;
        this.eyeLookY = 1.8;
        this.leftPaw.mode = 'mouse';
        this.leftPaw.idleWeight = 0;
        this.leftPaw.curlWeight = 0;
        this.leftPaw.pos = {
          x: this.mouseBaseX + 1 + Math.sin(phaseSec * 6) * 4,
          y: this.mouseBaseY - 10,
        };
        const vks = [0x46, 0x4a, 0x20, 0x44, 0x4b];
        const vk = vks[Math.floor(phaseSec * 6.5) % vks.length];
        const spec = resolveKeyByVk(vk, this.keyboardLayout);
        const keyPt = spec
          ? this.clampToKeyboardSurface(this.getKeyWorldCenter(spec))
          : { x: this.kbCenterX + 18, y: this.kbCenterY };
        if (spec) {
          const ka = this.keyAnims.get(spec.id);
          if (ka) {
            ka.pressed = true;
            ka.pressAmount = 1;
          }
        }
        this.rightPaw.mode = 'poke';
        this.rightPaw.idleWeight = 0;
        this.rightPaw.curlWeight = 0;
        this.rightPaw.pos = keyPt;
        this.rightPaw.impactSquash = 0.65;
        this.render();
        return;
      }
    }

    // Deterministically compute exact target paw weights & positions for this instantaneous frame
    const fakeNow = 50_000;
    this.lastAnyKeyAt = 0;
    this.lastMouseMoveAt = 0;
    this.updatePaw(this.leftPaw, 0.25, fakeNow);
    this.updatePaw(this.rightPaw, 0.25, fakeNow);
    this.leftPaw.pos = { ...this.leftPaw.target };
    this.rightPaw.pos = { ...this.rightPaw.target };
    const usesCustomArm =
      action === 'gift' ||
      action === 'boba' ||
      action === 'groove' ||
      action === 'juggle' ||
      action === 'box-jump' ||
      action === 'stretch' ||
      action === 'strike';
    this.leftPaw.idleWeight = usesCustomArm ? 0 : 1;
    this.rightPaw.idleWeight = usesCustomArm ? 0 : 1;
    this.leftPaw.curlWeight = 0;
    this.rightPaw.curlWeight = 0;

    this.render();
    this.posterStrikeOverride = null;
  }

  private roundRect(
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

  private trapezoidPath(
    ctx: CanvasRenderingContext2D,
    topHalfW: number,
    botHalfW: number,
    topY: number,
    botY: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(-topHalfW + r, topY);
    ctx.lineTo(topHalfW - r, topY);
    ctx.quadraticCurveTo(topHalfW, topY, topHalfW + 1, topY + r);
    ctx.lineTo(botHalfW, botY - r);
    ctx.quadraticCurveTo(botHalfW, botY, botHalfW - r, botY);
    ctx.lineTo(-botHalfW + r, botY);
    ctx.quadraticCurveTo(-botHalfW, botY, -botHalfW, botY - r);
    ctx.lineTo(-topHalfW - 1, topY + r);
    ctx.quadraticCurveTo(-topHalfW, topY, -topHalfW + r, topY);
    ctx.closePath();
  }
}
