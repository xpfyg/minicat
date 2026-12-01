export type NaturalCritterKind =
  | 'butterfly'
  | 'bee'
  | 'bird'
  | 'dragonfly'
  | 'ladybug'
  | 'firefly'
  | 'bat';

export type ShopCritterKind =
  | 'critter-laser'
  | 'critter-paperplane'
  | 'critter-sword'
  | 'critter-ghost'
  | 'critter-star'
  | 'critter-fish'
  | 'critter-ufo';

export type CritterKind = NaturalCritterKind | ShopCritterKind;

export const NATURAL_CRITTER_KINDS: NaturalCritterKind[] = [
  'butterfly',
  'bee',
  'bird',
  'dragonfly',
  'ladybug',
  'firefly',
  'bat',
];

export const CRITTER_KINDS: CritterKind[] = [
  ...NATURAL_CRITTER_KINDS,
  'critter-laser',
  'critter-paperplane',
  'critter-sword',
  'critter-ghost',
  'critter-star',
  'critter-fish',
  'critter-ufo',
];

/** Wing-beat speed (radians per second) per critter. */
export const CRITTER_FLAP_SPEED: Record<CritterKind, number> = {
  butterfly: 13,
  bee: 46,
  bird: 17,
  dragonfly: 40,
  ladybug: 34,
  firefly: 24,
  bat: 15,
  'critter-laser': 22,
  'critter-paperplane': 10,
  'critter-sword': 14,
  'critter-ghost': 9,
  'critter-star': 15,
  'critter-fish': 12,
  'critter-ufo': 11,
};

/**
 * Draws a tiny flying critter centered at the current origin.
 * `flap` is the wing-beat phase, `facing` is +1 (right) / -1 (left), `t` is elapsed seconds.
 */
export function drawCritter(
  ctx: CanvasRenderingContext2D,
  kind: CritterKind,
  flap: number,
  facing: number,
  t: number,
): void {
  ctx.save();
  ctx.scale(facing < 0 ? -1 : 1, 1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (kind) {
    case 'butterfly':
      drawButterfly(ctx, flap);
      break;
    case 'bee':
      drawBee(ctx, flap);
      break;
    case 'bird':
      drawBird(ctx, flap);
      break;
    case 'dragonfly':
      drawDragonfly(ctx, flap);
      break;
    case 'ladybug':
      drawLadybug(ctx, flap);
      break;
    case 'firefly':
      drawFirefly(ctx, flap, t);
      break;
    case 'bat':
      drawBat(ctx, flap);
      break;
    case 'critter-laser':
      drawLaserDot(ctx, flap, t);
      break;
    case 'critter-paperplane':
      drawPaperPlane(ctx, flap);
      break;
    case 'critter-sword':
      drawFlyingSword(ctx, flap, t);
      break;
    case 'critter-ghost':
      drawMiniGhost(ctx, flap, t);
      break;
    case 'critter-star':
      drawWishStar(ctx, flap, t);
      break;
    case 'critter-fish':
      drawMagicGoldfish(ctx, flap, t);
      break;
    case 'critter-ufo':
      drawMiniUfo(ctx, flap, t);
      break;
  }
  ctx.restore();
}

function drawButterfly(ctx: CanvasRenderingContext2D, flap: number): void {
  // Wings fold toward the body (x-scale) as they beat
  const open = 0.25 + 0.75 * Math.abs(Math.cos(flap));
  const outline = '#3b2a4a';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side * open, 1);
    // Upper wing
    const g = ctx.createRadialGradient(4, -5, 1, 7, -6, 12);
    g.addColorStop(0, '#fff3a8');
    g.addColorStop(0.45, '#ffb347');
    g.addColorStop(1, '#ff6fa8');
    ctx.fillStyle = g;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0.5, -1);
    ctx.bezierCurveTo(3, -13, 15, -14, 13, -4);
    ctx.bezierCurveTo(12, 0, 6, 1, 0.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Lower wing
    ctx.fillStyle = '#ff8fc0';
    ctx.beginPath();
    ctx.moveTo(0.5, 0.5);
    ctx.bezierCurveTo(7, 1, 11, 7, 7, 10);
    ctx.bezierCurveTo(4, 12, 1, 6, 0.5, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Wing spots
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(9, -7, 1.6, 0, Math.PI * 2);
    ctx.arc(5.5, 5.5, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Body & antennae
  ctx.fillStyle = outline;
  ctx.beginPath();
  ctx.ellipse(0, 0, 1.5, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.quadraticCurveTo(2, -10, 4.5, -11);
  ctx.moveTo(0, -5.5);
  ctx.quadraticCurveTo(-2, -10, -4.5, -11);
  ctx.stroke();
  ctx.fillStyle = outline;
  ctx.beginPath();
  ctx.arc(4.5, -11, 1, 0, Math.PI * 2);
  ctx.arc(-4.5, -11, 1, 0, Math.PI * 2);
  ctx.fill();
}

function drawBee(ctx: CanvasRenderingContext2D, flap: number): void {
  const wingLift = Math.sin(flap) * 0.5;
  // Wings (behind body, translucent)
  ctx.fillStyle = 'rgba(214, 240, 255, 0.78)';
  ctx.strokeStyle = 'rgba(70, 110, 140, 0.7)';
  ctx.lineWidth = 0.9;
  for (const [ox, rot] of [
    [-2, -0.5 - wingLift],
    [2.5, 0.2 - wingLift * 0.8],
  ] as Array<[number, number]>) {
    ctx.save();
    ctx.translate(ox, -4);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, -5, 3.6, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Fuzzy striped body
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, 8.5, 6.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd23f';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#2b2422';
  for (const x of [-4.8, 0, 4.8]) {
    ctx.fillRect(x - 1.3, -7, 2.6, 14);
  }
  ctx.restore();
  ctx.strokeStyle = '#2b2422';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8.5, 6.2, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Stinger
  ctx.fillStyle = '#2b2422';
  ctx.beginPath();
  ctx.moveTo(-8.2, -1);
  ctx.lineTo(-11.5, 0);
  ctx.lineTo(-8.2, 1.2);
  ctx.fill();
  // Face
  ctx.fillStyle = '#2b2422';
  ctx.beginPath();
  ctx.arc(5.4, -1.2, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 140, 140, 0.7)';
  ctx.beginPath();
  ctx.arc(6.2, 2, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2b2422';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(6, -5);
  ctx.quadraticCurveTo(8, -9, 10, -9);
  ctx.stroke();
}

function drawBird(ctx: CanvasRenderingContext2D, flap: number): void {
  const wing = Math.sin(flap);
  const outline = '#2c4a6e';
  // Tail
  ctx.fillStyle = '#3f86c9';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.lineTo(-13, -3.5);
  ctx.lineTo(-12, 1);
  ctx.lineTo(-13, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Round body
  const g = ctx.createRadialGradient(2, -2, 1, 0, 0, 9);
  g.addColorStop(0, '#9fd8ff');
  g.addColorStop(1, '#4a9be0');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Belly
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.ellipse(2, 2.6, 4.6, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Beak
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(7.4, -1.6);
  ctx.lineTo(11.5, -0.2);
  ctx.lineTo(7.4, 1.2);
  ctx.closePath();
  ctx.fill();
  // Eye
  ctx.fillStyle = '#1b2433';
  ctx.beginPath();
  ctx.arc(4.4, -2.2, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(4.8, -2.6, 0.45, 0, Math.PI * 2);
  ctx.fill();
  // Flapping wing
  ctx.save();
  ctx.translate(-1, -1.5);
  ctx.scale(1, wing);
  ctx.fillStyle = '#2f74b8';
  ctx.beginPath();
  ctx.moveTo(3, 0);
  ctx.quadraticCurveTo(-1, -12, -8, -9);
  ctx.quadraticCurveTo(-5, -3, -4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 1 / Math.max(0.25, Math.abs(wing));
  ctx.stroke();
  ctx.restore();
}

function drawDragonfly(ctx: CanvasRenderingContext2D, flap: number): void {
  const beat = Math.sin(flap) * 0.35;
  ctx.fillStyle = 'rgba(200, 245, 255, 0.55)';
  ctx.strokeStyle = 'rgba(60, 140, 160, 0.75)';
  ctx.lineWidth = 0.8;
  for (const [ox, len, a] of [
    [1.5, 13, -1.25 + beat],
    [1.5, 13, 1.25 - beat],
    [-1.5, 11, -1.85 - beat],
    [-1.5, 11, 1.85 + beat],
  ] as Array<[number, number, number]>) {
    ctx.save();
    ctx.translate(ox, 0);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(len * 0.5, 0, len * 0.5, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Long segmented abdomen
  const g = ctx.createLinearGradient(-16, 0, 6, 0);
  g.addColorStop(0, '#2fb8a4');
  g.addColorStop(1, '#3fd6ff');
  ctx.strokeStyle = g;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(2, 0);
  ctx.lineTo(-16, 0.6);
  ctx.stroke();
  ctx.fillStyle = '#25a28f';
  ctx.beginPath();
  ctx.ellipse(3.5, 0, 3.2, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Big compound eyes
  ctx.fillStyle = '#1d6f87';
  ctx.beginPath();
  ctx.arc(7, -1.6, 2, 0, Math.PI * 2);
  ctx.arc(7, 1.6, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.arc(7.6, -2.2, 0.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawLadybug(ctx: CanvasRenderingContext2D, flap: number): void {
  const beat = Math.sin(flap) * 0.4;
  // Thin flight wings
  ctx.fillStyle = 'rgba(230, 240, 255, 0.7)';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * (0.9 + beat));
    ctx.beginPath();
    ctx.ellipse(-4, side * -7, 6, 2.4, side * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Shell (slightly open elytra)
  ctx.strokeStyle = '#2a1414';
  ctx.lineWidth = 1.1;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * 0.18);
    ctx.fillStyle = '#e8332f';
    ctx.beginPath();
    ctx.ellipse(-1, side * 2.4, 7, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2a1414';
    ctx.beginPath();
    ctx.arc(-3, side * 3, 1.4, 0, Math.PI * 2);
    ctx.arc(1.5, side * 4, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Head
  ctx.fillStyle = '#2a1414';
  ctx.beginPath();
  ctx.arc(6.5, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(7.6, -1.3, 0.8, 0, Math.PI * 2);
  ctx.arc(7.6, 1.3, 0.8, 0, Math.PI * 2);
  ctx.fill();
}

function drawFirefly(ctx: CanvasRenderingContext2D, flap: number, t: number): void {
  const glow = 0.55 + 0.45 * Math.sin(t * 5.5);
  // Soft glowing aura
  const aura = ctx.createRadialGradient(-5, 1, 0, -5, 1, 16);
  aura.addColorStop(0, `rgba(240, 255, 120, ${(0.75 * glow).toFixed(3)})`);
  aura.addColorStop(1, 'rgba(240, 255, 120, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(-5, 1, 16, 0, Math.PI * 2);
  ctx.fill();
  // Wings
  const beat = Math.sin(flap) * 0.45;
  ctx.fillStyle = 'rgba(220, 235, 255, 0.7)';
  ctx.save();
  ctx.rotate(-0.6 - beat);
  ctx.beginPath();
  ctx.ellipse(-1, -5, 2.6, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Body + glowing tail lamp
  ctx.fillStyle = '#3a3226';
  ctx.beginPath();
  ctx.ellipse(1, 0, 4, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(232, 255, 90, ${(0.7 + 0.3 * glow).toFixed(3)})`;
  ctx.shadowColor = '#eaff5a';
  ctx.shadowBlur = 8 * glow;
  ctx.beginPath();
  ctx.ellipse(-4.5, 0.6, 3.6, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(4, -0.8, 0.8, 0, Math.PI * 2);
  ctx.fill();
}

function drawBat(ctx: CanvasRenderingContext2D, flap: number): void {
  const wing = Math.sin(flap);
  const outline = '#1e1830';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 0.35 + 0.65 * Math.abs(wing));
    ctx.fillStyle = '#5a4b86';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(2, -1);
    ctx.quadraticCurveTo(8, -9, 16, -5);
    ctx.quadraticCurveTo(13, -2, 13, 1);
    ctx.quadraticCurveTo(10, -1, 8, 2);
    ctx.quadraticCurveTo(6, 0, 3, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#4a3d72';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 4.2, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Ears
  ctx.beginPath();
  ctx.moveTo(-3, -3);
  ctx.lineTo(-2.4, -7.5);
  ctx.lineTo(-0.6, -4);
  ctx.moveTo(3, -3);
  ctx.lineTo(2.4, -7.5);
  ctx.lineTo(0.6, -4);
  ctx.fill();
  // Eyes & tiny fangs
  ctx.fillStyle = '#ffe066';
  ctx.beginPath();
  ctx.arc(-1.5, -0.6, 1.1, 0, Math.PI * 2);
  ctx.arc(1.5, -0.6, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-1, 2.2);
  ctx.lineTo(-0.5, 3.6);
  ctx.lineTo(0, 2.2);
  ctx.moveTo(0.4, 2.2);
  ctx.lineTo(0.9, 3.6);
  ctx.lineTo(1.4, 2.2);
  ctx.fill();
}

function drawCritterSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha = 1,
): void {
  if (alpha <= 0.02 || r <= 0.2) return;
  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(0, 0, r * 0.9, 0);
  ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r * 0.9, 0);
  ctx.quadraticCurveTo(0, 0, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFlyingSword(ctx: CanvasRenderingContext2D, flap: number, t: number): void {
  const bob = Math.sin(flap) * 1.1;
  ctx.translate(0, bob);

  // [EPIC] Dual cyan sword-qi spiritual trail + protective crescent arcs
  const aura = ctx.createLinearGradient(-22, 0, 14, 0);
  aura.addColorStop(0, 'rgba(56, 189, 248, 0)');
  aura.addColorStop(0.6, 'rgba(56, 189, 248, 0.45)');
  aura.addColorStop(1, 'rgba(186, 230, 253, 0.85)');
  ctx.strokeStyle = aura;
  ctx.lineWidth = 5.2;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.lineTo(10, 0);
  ctx.stroke();

  // Protective twin sword-qi crescent arcs
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
  ctx.lineWidth = 1.2;
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-10, sgn * 6.5);
    ctx.quadraticCurveTo(3, sgn * 3.2, 13.5, sgn * 1.2);
    ctx.stroke();
  }

  // Trailing spiritual sword-sparks
  for (let i = 0; i < 3; i++) {
    const sx = -10 - i * 4.5;
    const sy = Math.sin(t * 8 + i * 2.1) * 3.8;
    drawCritterSparkle(ctx, sx, sy, 2.4 - i * 0.4, i === 0 ? '#fef08a' : '#7dd3fc', 0.9 - i * 0.2);
  }

  // Luminous spirit blade
  ctx.save();
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 8;
  const bladeGrad = ctx.createLinearGradient(-5, -3, 14, 3);
  bladeGrad.addColorStop(0, '#e0f2fe');
  bladeGrad.addColorStop(0.5, '#ffffff');
  bladeGrad.addColorStop(1, '#38bdf8');
  ctx.fillStyle = bladeGrad;
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-5, -2.5);
  ctx.lineTo(9.5, -2.2);
  ctx.lineTo(15.5, 0);
  ctx.lineTo(9.5, 2.2);
  ctx.lineTo(-5, 2.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Crossguard & hilt
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#78350f';
  ctx.beginPath();
  ctx.roundRect(-6.8, -5.4, 2.5, 10.8, 1);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-7.2, 0);
  ctx.lineTo(-11.8, 0);
  ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(-12.5, 0, 1.6 + Math.sin(t * 6) * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

function drawMiniGhost(ctx: CanvasRenderingContext2D, flap: number, t: number): void {
  const floatY = Math.sin(flap) * 1.4;
  ctx.translate(0, floatY);

  ctx.save();
  ctx.shadowColor = 'rgba(167, 139, 250, 0.5)';
  ctx.shadowBlur = 7;
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-7.5, 5);
  ctx.lineTo(-7.5, -2);
  ctx.arc(0, -2, 7.5, Math.PI, 0, false);
  ctx.lineTo(7.5, 5);
  const wave = Math.sin(t * 7) * 1.2;
  ctx.quadraticCurveTo(5, 8 + wave, 2.5, 5);
  ctx.quadraticCurveTo(0, 8 - wave, -2.5, 5);
  ctx.quadraticCurveTo(-5, 8 + wave, -7.5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Cute blushing face
  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.arc(-2.5, -2.2, 1.3, 0, Math.PI * 2);
  ctx.arc(2.8, -2.2, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(244, 114, 182, 0.72)';
  ctx.beginPath();
  ctx.ellipse(-4.6, 0.3, 1.6, 0.9, 0, 0, Math.PI * 2);
  ctx.ellipse(4.8, 0.3, 1.6, 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawMagicGoldfish(ctx: CanvasRenderingContext2D, flap: number, t = 0): void {
  const tailWag = Math.sin(flap) * 0.38;

  // [EPIC] Auspicious golden water-halo ring
  ctx.save();
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.5)';
  ctx.shadowColor = '#fb923c';
  ctx.shadowBlur = 7;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 11.5, 7.8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Flowing veil tail
  ctx.save();
  ctx.translate(-5.5, 0);
  ctx.rotate(tailWag);
  const tg = ctx.createLinearGradient(0, 0, -13, 0);
  tg.addColorStop(0, '#fb923c');
  tg.addColorStop(0.6, '#fde047');
  tg.addColorStop(1, 'rgba(254, 240, 138, 0.35)');
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-9, -8, -13, -3.5);
  ctx.quadraticCurveTo(-8, 0, -13, 4.5);
  ctx.quadraticCurveTo(-8, 8, 0, 1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Plump body with warm auspicious glow
  ctx.save();
  ctx.shadowColor = 'rgba(251, 146, 60, 0.6)';
  ctx.shadowBlur = 6;
  const bg = ctx.createRadialGradient(2, -1.5, 1, 0, 0, 9);
  bg.addColorStop(0, '#fef08a');
  bg.addColorStop(0.55, '#fb923c');
  bg.addColorStop(1, '#ea580c');
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#9a3412';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(1, 0, 7.4, 5.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Eye & iridescent rainbow bubbles + golden sparkle
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(4.8, -1.2, 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(5.1, -1.2, 0.9, 0, Math.PI * 2);
  ctx.fill();

  for (let b = 0; b < 2; b++) {
    const bp = (t * 0.9 + b * 0.5) % 1;
    ctx.strokeStyle = b === 0 ? 'rgba(125, 211, 252, 0.9)' : 'rgba(244, 114, 182, 0.85)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(9.8 + bp * 4, -2.5 - bp * 4.5, 1.6 - b * 0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawCritterSparkle(ctx, -13.5, Math.sin(t * 5) * 3, 2.3, '#fef08a', 0.85);
}

function drawMiniUfo(ctx: CanvasRenderingContext2D, flap: number, t: number): void {
  const hover = Math.sin(flap) * 1.3;
  ctx.translate(0, hover);

  // [LEGENDARY] Holographic tractor beam with descending abduction wave rings
  const beam = ctx.createLinearGradient(0, 2, 0, 17);
  beam.addColorStop(0, 'rgba(34, 211, 238, 0.58)');
  beam.addColorStop(0.6, 'rgba(192, 132, 252, 0.28)');
  beam.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(-4.5, 2);
  ctx.lineTo(4.5, 2);
  ctx.lineTo(10, 17);
  ctx.lineTo(-10, 17);
  ctx.closePath();
  ctx.fill();

  for (let r = 0; r < 2; r++) {
    const rp = (t * 1.4 + r * 0.5) % 1;
    const ry = 4 + rp * 11;
    const rx = 4.2 + rp * 4.5;
    ctx.strokeStyle = `rgba(103, 232, 249, ${((1 - rp) * 0.85).toFixed(2)})`;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.ellipse(0, ry, rx, 1.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Outer rotating neon plasma ring
  ctx.save();
  ctx.strokeStyle = '#f472b6';
  ctx.shadowColor = '#22d3ee';
  ctx.shadowBlur = 9;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([8, 6]);
  ctx.lineDashOffset = -t * 28;
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 14.2, 4.8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Glass cockpit dome + cute tiny lime alien pilot inside!
  ctx.fillStyle = 'rgba(165, 243, 252, 0.48)';
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, -1.8, 5.6, Math.PI, 0);
  ctx.fill();
  ctx.stroke();

  // Mini alien head & antenna inside dome
  ctx.fillStyle = '#bef264';
  ctx.beginPath();
  ctx.arc(0, -3.2, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-0.9, -3.3, 0.55, 0, Math.PI * 2);
  ctx.arc(0.9, -3.3, 0.55, 0, Math.PI * 2);
  ctx.fill();

  // Metallic saucer disc
  const dg = ctx.createLinearGradient(-11.5, 0, 11.5, 0);
  dg.addColorStop(0, '#475569');
  dg.addColorStop(0.5, '#f8fafc');
  dg.addColorStop(1, '#475569');
  ctx.fillStyle = dg;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 11.5, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Blinking neon rim lights
  const lights = ['#c8f538', '#f472b6', '#38bdf8', '#fde047'];
  for (let i = -1; i <= 1; i++) {
    const idx = (i + 2 + Math.floor(t * 6)) % lights.length;
    ctx.fillStyle = lights[idx];
    ctx.beginPath();
    ctx.arc(i * 5.2, 1.1, 1.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Trailing cosmic star-sparks
  drawCritterSparkle(ctx, -15, -3 + Math.sin(t * 5) * 2, 2.5, '#fde047', 0.9);
  drawCritterSparkle(ctx, 14.5, -4 + Math.cos(t * 4.5) * 2, 2.1, '#67e8f9', 0.85);
}

function drawLaserDot(ctx: CanvasRenderingContext2D, flap: number, t: number): void {
  const pulse = 0.86 + 0.14 * Math.sin(flap);
  // Motion shimmer tail
  const trail = ctx.createLinearGradient(-15, 0, 2, 0);
  trail.addColorStop(0, 'rgba(244, 63, 94, 0)');
  trail.addColorStop(1, 'rgba(244, 63, 94, 0.45)');
  ctx.strokeStyle = trail;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(-15, 0);
  ctx.lineTo(0, 0);
  ctx.stroke();

  // Outer crimson laser halo
  const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 14 * pulse);
  halo.addColorStop(0, 'rgba(255, 45, 85, 0.92)');
  halo.addColorStop(0.4, 'rgba(244, 63, 94, 0.42)');
  halo.addColorStop(1, 'rgba(244, 63, 94, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 14 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Crisp lens cross flare
  ctx.strokeStyle = 'rgba(255, 228, 230, 0.85)';
  ctx.lineWidth = 1.0;
  const fLen = 6.5 + Math.sin(t * 14) * 1.4;
  ctx.beginPath();
  ctx.moveTo(-fLen, 0);
  ctx.lineTo(fLen, 0);
  ctx.moveTo(0, -fLen * 0.7);
  ctx.lineTo(0, fLen * 0.7);
  ctx.stroke();

  // Hot white-red core
  ctx.fillStyle = '#ff2d55';
  ctx.beginPath();
  ctx.arc(0, 0, 4.2 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff1f2';
  ctx.beginPath();
  ctx.arc(0, 0, 2.0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPaperPlane(ctx: CanvasRenderingContext2D, flap: number): void {
  const bank = Math.sin(flap) * 0.08;
  ctx.rotate(bank);

  // Subtle wind streak
  ctx.strokeStyle = 'rgba(147, 197, 253, 0.65)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-16, -2.5);
  ctx.lineTo(-9, -2.5);
  ctx.moveTo(-13, 3.2);
  ctx.lineTo(-7, 3.2);
  ctx.stroke();

  // Upper wing
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-9, -7.5);
  ctx.lineTo(-5.5, -0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Lower wing
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-5.5, -0.4);
  ctx.lineTo(-7.5, 6.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Fold crease shadow
  ctx.fillStyle = '#93c5fd';
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-5.5, -0.4);
  ctx.lineTo(-4.2, 3.0);
  ctx.closePath();
  ctx.fill();
}

function drawWishStar(ctx: CanvasRenderingContext2D, flap: number, t: number): void {
  const bob = Math.sin(flap) * 1.3;
  ctx.translate(0, bob);

  // [LEGENDARY] Flowing sinusoidal gossamer aurora comet veil (Your-Name style multi-hue silk wake)
  const segs = 12;
  const tailLen = 28;
  const upperPts: Array<[number, number]> = [];
  const lowerPts: Array<[number, number]> = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs; // 0 near star -> 1 tail tip
    const px = -2 - u * tailLen;
    const wave = Math.sin(t * 7.5 - u * 4.2) * (1.2 + u * 2.8);
    const halfThick = (1 - u) * 4.8 + 0.3;
    upperPts.push([px, wave - halfThick]);
    lowerPts.push([px, wave + halfThick]);
  }

  // Outer aurora silk veil (sakura-rose -> violet -> ice-cyan)
  const veilG = ctx.createLinearGradient(-2, 0, -tailLen, 0);
  veilG.addColorStop(0, 'rgba(254, 240, 138, 0.78)');
  veilG.addColorStop(0.42, 'rgba(244, 114, 182, 0.48)');
  veilG.addColorStop(0.78, 'rgba(56, 189, 248, 0.28)');
  veilG.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = veilG;
  ctx.beginPath();
  ctx.moveTo(upperPts[0][0], upperPts[0][1]);
  for (let i = 1; i <= segs; i++) ctx.lineTo(upperPts[i][0], upperPts[i][1]);
  for (let i = segs; i >= 0; i--) ctx.lineTo(lowerPts[i][0], lowerPts[i][1]);
  ctx.closePath();
  ctx.fill();

  // Inner luminous golden-ivory core stream
  const coreG = ctx.createLinearGradient(0, 0, -tailLen * 0.78, 0);
  coreG.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  coreG.addColorStop(0.45, 'rgba(253, 224, 71, 0.72)');
  coreG.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.strokeStyle = coreG;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const px = -1 - u * tailLen * 0.78;
    const py = Math.sin(t * 7.5 - u * 4.2) * (0.9 + u * 2.0);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Crisp 4-point diamond starlight flares dancing along the sinusoidal wake
  for (let i = 0; i < 5; i++) {
    const u = (i + 0.5) / 5;
    const sx = -5 - u * 23;
    const sy = Math.sin(t * 7.5 - u * 4.2) * 2.5 + Math.cos(t * 5 + i * 1.9) * 3.2;
    const col = i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#7dd3fc' : '#f9a8d4';
    drawCritterSparkle(ctx, sx, sy, 3.1 - u * 1.4, col, 0.96 - u * 0.35);
  }

  // Dual counter-rotating celestial astrolabe halo rings
  ctx.save();
  ctx.rotate(t * 1.5);
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.68)';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.ellipse(0, 0, 12.6, 4.2, 0.32, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(12.2, 1.2, 1.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.rotate(-t * 1.2);
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.52)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.ellipse(0, 0, 11.4, 3.8, -0.45, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Radiant 5-point plump crystal-gold star
  ctx.save();
  ctx.rotate(Math.sin(t * 3.2) * 0.16);
  ctx.shadowColor = 'rgba(251, 191, 36, 0.92)';
  ctx.shadowBlur = 12;
  const sg = ctx.createRadialGradient(-1.5, -2, 1, 0, 0, 9.5);
  sg.addColorStop(0, '#ffffff');
  sg.addColorStop(0.42, '#fef08a');
  sg.addColorStop(0.82, '#fbbf24');
  sg.addColorStop(1, '#d97706');
  ctx.fillStyle = sg;
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 8.8 : 4.3;
    const x = Math.cos(ang) * r;
    const y = Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Expressive cute eyes & rosy cheeks
  ctx.fillStyle = 'rgba(244, 114, 182, 0.65)';
  ctx.beginPath();
  ctx.ellipse(-2.9, 1.0, 1.2, 0.7, 0, 0, Math.PI * 2);
  ctx.ellipse(3.1, 1.0, 1.2, 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.arc(-1.6, -0.4, 0.95, 0, Math.PI * 2);
  ctx.arc(1.8, -0.4, 0.95, 0, Math.PI * 2);
  ctx.fill();
}
