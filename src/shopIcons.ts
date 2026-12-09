import type { CatSkinConfig } from './catSkins';
import type { DeskTheme } from './deskThemes';
import type { ShopItemCategory } from './shopCatalog';

export const UI_ICONS = {
  brand: `<svg viewBox="0 0 44 44" width="42" height="42" fill="none">
    <defs>
      <linearGradient id="mc-bg" x1="4" y1="2" x2="40" y2="42" gradientUnits="userSpaceOnUse">
        <stop stop-color="#27304a"/>
        <stop offset="0.55" stop-color="#181d2e"/>
        <stop offset="1" stop-color="#10131e"/>
      </linearGradient>
      <radialGradient id="mc-glow" cx="50%" cy="38%" r="55%">
        <stop stop-color="#c8f538" stop-opacity="0.26"/>
        <stop offset="1" stop-color="#38bdf8" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="mc-fur" x1="10" y1="9" x2="32" y2="36" gradientUnits="userSpaceOnUse">
        <stop stop-color="#262938"/>
        <stop offset="0.5" stop-color="#151722"/>
        <stop offset="1" stop-color="#0b0c12"/>
      </linearGradient>
      <linearGradient id="mc-eye" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#f7fee7"/>
        <stop offset="0.35" stop-color="#d9f99d"/>
        <stop offset="0.75" stop-color="#a3e635"/>
        <stop offset="1" stop-color="#4d7c0f"/>
      </linearGradient>
      <linearGradient id="mc-fish" x1="25" y1="28" x2="41" y2="39" gradientUnits="userSpaceOnUse">
        <stop stop-color="#fef08a"/>
        <stop offset="0.55" stop-color="#fbbf24"/>
        <stop offset="1" stop-color="#d97706"/>
      </linearGradient>
    </defs>
    <rect x="1" y="1" width="42" height="42" rx="12" fill="url(#mc-bg)" stroke="rgba(200,245,56,0.38)" stroke-width="1.2"/>
    <rect x="2" y="2" width="40" height="40" rx="11" fill="url(#mc-glow)"/>
    <path d="M9 4.5h26" stroke="rgba(255,255,255,0.16)" stroke-width="1" stroke-linecap="round"/>
    <!-- Perky plush black cat head -->
    <path d="M10.5 21.5 8.8 9.2l8.4 5.8c2.5-.6 5.1-.6 7.6 0L33.2 9.2l-1.7 12.3c1.8 2.1 2.7 4.7 2.7 7.4 0 5.8-5.6 9.6-13.2 9.6S7.8 34.7 7.8 28.9c0-2.7.9-5.3 2.7-7.4Z" fill="url(#mc-fur)" stroke="rgba(255,255,255,0.22)" stroke-width="1.25" stroke-linejoin="round"/>
    <!-- Sakura inner ears -->
    <path d="M11.6 18.2 10.9 12.4l4.6 3.3Z" fill="#fda4af" opacity="0.82"/>
    <path d="M30.4 18.2 31.1 12.4l-4.6 3.3Z" fill="#fda4af" opacity="0.82"/>
    <!-- Big luminous emerald-lime cat eyes -->
    <ellipse cx="16.2" cy="25.6" rx="3.5" ry="3.3" fill="url(#mc-eye)"/>
    <ellipse cx="25.8" cy="25.6" rx="3.5" ry="3.3" fill="url(#mc-eye)"/>
    <ellipse cx="16.3" cy="25.8" rx="1.35" ry="2.15" fill="#090d16"/>
    <ellipse cx="25.7" cy="25.8" rx="1.35" ry="2.15" fill="#090d16"/>
    <circle cx="15.1" cy="24.3" r="0.95" fill="#ffffff"/>
    <circle cx="24.5" cy="24.3" r="0.95" fill="#ffffff"/>
    <circle cx="17.3" cy="26.9" r="0.45" fill="#ffffff" opacity="0.85"/>
    <circle cx="26.7" cy="26.9" r="0.45" fill="#ffffff" opacity="0.85"/>
    <!-- Cute rosy cheeks & w smile -->
    <ellipse cx="11.8" cy="28.6" rx="1.8" ry="0.95" fill="#fb7185" opacity="0.45"/>
    <ellipse cx="30.2" cy="28.6" rx="1.8" ry="0.95" fill="#fb7185" opacity="0.45"/>
    <path d="M19.3 29.5c.8.9 1.7.7 1.7-.1 0 .8.9 1 1.7.1" stroke="#fbcfe8" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Golden dried-fish boutique badge at bottom-right + tiny starlight -->
    <g transform="translate(32.5 34.2) rotate(-16)">
      <path d="M-4.6 0 -8.2 -3.2 -7 0 -8.2 3.2 -4.6 0Z" fill="#d97706" stroke="#451a03" stroke-width="1" stroke-linejoin="round"/>
      <path d="M-5.1 0c2.6-3.7 7.8-3.7 10.6 0-2.8 3.7-8 3.7-10.6 0Z" fill="url(#mc-fish)" stroke="#451a03" stroke-width="1.1" stroke-linejoin="round"/>
      <circle cx="2.5" cy="-0.6" r="0.85" fill="#451a03"/>
    </g>
    <path d="M36.8 7.2l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7.7-1.9Z" fill="#fde047"/>
  </svg>`,
  shop: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  coin: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none"><defs><linearGradient id="dfg" x1="4" y1="6" x2="21" y2="18" gradientUnits="userSpaceOnUse"><stop stop-color="#fef08a"/><stop offset="0.55" stop-color="#fbbf24"/><stop offset="1" stop-color="#d97706"/></linearGradient></defs><path d="M7.5 12 2.5 7.5 4.2 12l-1.7 4.5L7.5 12Z" fill="#d97706" stroke="#78350f" stroke-width="1.2" stroke-linejoin="round"/><path d="M6.8 12c3.6-5.2 10.8-5.2 14.7 0-3.9 5.2-11.1 5.2-14.7 0Z" fill="url(#dfg)" stroke="#78350f" stroke-width="1.35" stroke-linejoin="round"/><circle cx="17.2" cy="11.2" r="1.15" fill="#451a03"/><path d="M11.5 9.6v4.8M14 9.8v4.4" stroke="#92400e" stroke-width="1.05" stroke-linecap="round"/></svg>`,
  poster: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6a3 3 0 1 1 6 0c0 1.8-1.5 2.6-1.5 4.5h-3C10.5 8.6 9 7.8 9 6Z"/><path d="M5 14h14v3.5H5V14Z"/><path d="M4 20.5h16"/></svg>`,
  dice: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/></svg>`,
  download: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.5 11.5 12 16l4.5-4.5"/><path d="M5 20h14"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z"/><path d="m9.2 12.2 1.9 1.9 3.8-4"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4.5 13h6.5L10 22l9.5-11H13l0-9Z"/></svg>`,
  heart: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-9-8.6C1.6 8.3 3.6 5 6.9 5c1.9 0 3.5 1 5.1 2.7C13.6 6 15.2 5 17.1 5c3.3 0 5.3 3.3 3.9 6.4C19 15.6 12 20 12 20Z"/></svg>`,
  cat: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M5 11V5l4 3h6l4-3v6a7 7 0 0 1-14 0Z"/><circle cx="9.5" cy="11.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="14.5" cy="11.5" r="0.9" fill="currentColor" stroke="none"/></svg>`,
  hat: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="m4 17 2-9 6 4 6-4 2 9H4Z"/><path d="M4 17h16"/></svg>`,
  scarf: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="16" height="6" rx="3"/><path d="M14 12v8l3-1.5 2 1.5v-8"/></svg>`,
  prop: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10h10v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-6Z"/><path d="M15 11.5h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M8 6.5c0-1.2 1-1.6 1-2.8M11.5 6.5c0-1.2 1-1.6 1-2.8"/></svg>`,
  keyboard: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h1M10 10h1M13.5 10h1M17 10h.5M7 14h10"/></svg>`,
  critter: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 12c-2-5-7-6-8-2s3 5 8 2Zm0 0c2-5 7-6 8-2s-3 5-8 2Zm0 0c-1.5 3-5 5-6 3s2-4 6-3Zm0 0c1.5 3 5 5 6 3s-2-4-6-3Z"/><path d="M12 8v9"/></svg>`,
  sound: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6L8 10H4Z"/><path d="M16.5 9.2a4 4 0 0 1 0 5.6"/><path d="M19 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>`,
  sparkles: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  bag: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  phone: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 5.5h3"/><circle cx="12" cy="18" r="0.9" fill="currentColor" stroke="none"/></svg>`,
  play: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  reset: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.2 4.2L19 7"/></svg>`,
  hand: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V7a1.5 1.5 0 0 0-3 0v3M15 10V5.5a1.5 1.5 0 0 0-3 0V10M12 10V6.5a1.5 1.5 0 0 0-3 0V11M9 11V9a1.5 1.5 0 0 0-3 0v5a6 6 0 0 0 12 0v-3Z"/></svg>`,
};

export function renderCatPortraitSvg(cat: CatSkinConfig): string {
  if (cat.id === 'dafeiyu') {
    return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
      <defs>
        <linearGradient id="dfy-g" x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop stop-color="#60a5fa"/><stop offset="1" stop-color="#1e40af"/>
        </linearGradient>
      </defs>
      <path d="M10 29c0-10 6.5-17 15-17 9 0 15 6.5 15 15.5 0 6-4 9.5-10 9.5H17c-4.5 0-7-3-7-8Z" fill="url(#dfy-g)" stroke="#1e293b" stroke-width="1.6"/>
      <path d="M35 28c4-1 7.5-4.5 8.5-7.5 1 3.5-.5 7.5-3.5 10 3 1.2 4.5 3.2 4 5-3.5-.5-6.5-2.5-9-5.5Z" fill="#38bdf8" stroke="#1e293b" stroke-width="1.3"/>
      <ellipse cx="23" cy="30" rx="10" ry="6.5" fill="#fef3f2"/>
      <circle cx="19" cy="26.5" r="2.2" fill="#1e293b"/><circle cx="19.7" cy="25.8" r="0.7" fill="#fff"/>
      <circle cx="28" cy="26.5" r="2.2" fill="#1e293b"/><circle cx="28.7" cy="25.8" r="0.7" fill="#fff"/>
      <ellipse cx="15.5" cy="29.5" rx="2.4" ry="1.2" fill="#fb7185" opacity="0.65"/>
      <ellipse cx="31.5" cy="29.5" rx="2.4" ry="1.2" fill="#fb7185" opacity="0.65"/>
    </svg>`;
  }

  const uid = cat.id.replace(/[^a-z0-9]/gi, '');
  const fur = cat.furColor || '#18181b';
  const fur2 = cat.furSecondaryColor || fur;
  const eyeTop = cat.eyeColorTop || '#c8f538';
  const eyeBot = cat.eyeColorBottom || eyeTop;
  const stroke = cat.outlineColor || 'rgba(255,255,255,0.22)';
  const innerEar = cat.earInnerColor || 'rgba(244,180,192,0.45)';

  return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
    <defs>
      <linearGradient id="cat-${uid}" x1="12" y1="10" x2="36" y2="42" gradientUnits="userSpaceOnUse">
        <stop stop-color="${fur}"/><stop offset="1" stop-color="${fur2}"/>
      </linearGradient>
      <linearGradient id="eye-${uid}" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="${eyeTop}"/><stop offset="1" stop-color="${eyeBot}"/>
      </linearGradient>
    </defs>
    <path d="M12 22 10 9.5l9.5 6.5h9L38 9.5 36 22c2 2.5 3 5.5 3 8.8 0 6.8-6.4 11.2-15 11.2S9 37.6 9 30.8c0-3.3 1-6.3 3-8.8Z" fill="url(#cat-${uid})" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M13 18.5 12.2 12.8l5 3.6Z" fill="${innerEar}"/>
    <path d="M35 18.5 35.8 12.8l-5 3.6Z" fill="${innerEar}"/>
    <ellipse cx="18.2" cy="27.2" rx="3.4" ry="3.1" fill="url(#eye-${uid})"/>
    <ellipse cx="29.8" cy="27.2" rx="3.4" ry="3.1" fill="url(#eye-${uid})"/>
    <ellipse cx="18.2" cy="27.4" rx="1.4" ry="2" fill="#0f172a"/>
    <ellipse cx="29.8" cy="27.4" rx="1.4" ry="2" fill="#0f172a"/>
    <circle cx="17.2" cy="26.1" r="0.8" fill="#fff"/>
    <circle cx="28.8" cy="26.1" r="0.8" fill="#fff"/>
    <path d="M22.2 31.8c.9 1.1 1.8.8 1.8 0 0 .8.9 1.1 1.8 0" stroke="${cat.mouthColor || '#94a3b8'}" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`;
}

export function renderDeskThemeSvg(theme: DeskTheme): string {
  const isAurora = theme.id === 'desk-aurora';
  const isLava = theme.id === 'desk-lava';
  const uid = theme.id.replace(/[^a-z0-9]/gi, '');
  const defs = isAurora
    ? `<defs><linearGradient id="dg-${uid}" x1="4" y1="14" x2="34" y2="32" gradientUnits="userSpaceOnUse"><stop stop-color="#22d3ee"/><stop offset="0.5" stop-color="#c084fc"/><stop offset="1" stop-color="#f472b6"/></linearGradient></defs>`
    : isLava
      ? `<defs><linearGradient id="dg-${uid}" x1="4" y1="14" x2="34" y2="32" gradientUnits="userSpaceOnUse"><stop stop-color="#fde047"/><stop offset="0.5" stop-color="#f97316"/><stop offset="1" stop-color="#f43f5e"/></linearGradient></defs>`
      : '';
  const glow =
    isAurora || isLava
      ? `<rect x="3.5" y="13" width="30" height="20.5" rx="5" fill="url(#dg-${uid})" opacity="0.45"/>`
      : theme.underglow
        ? `<rect x="4" y="13" width="29" height="19" rx="4" fill="${theme.underglow}" opacity="0.55"/>`
        : '';
  const plate =
    isAurora || isLava
      ? `<rect x="6.5" y="16.8" width="24" height="13.8" rx="2.2" fill="url(#dg-${uid})" opacity="0.72"/>
         <rect x="12" y="15.6" width="13" height="1.1" rx="0.55" fill="url(#dg-${uid})"/>`
      : '';
  return `<svg viewBox="0 0 48 48" width="42" height="42" fill="none">
    ${defs}
    ${glow}
    <rect x="5" y="15" width="27" height="17" rx="3.5" fill="${theme.caseFill}" stroke="${theme.caseStroke}" stroke-width="1.4"/>
    ${plate}
    <rect x="7.5" y="17.5" width="4" height="3.2" rx="0.8" fill="${theme.accentTop}"/>
    <rect x="12.5" y="17.5" width="4" height="3.2" rx="0.8" fill="${theme.keyTop}"/>
    <rect x="17.5" y="17.5" width="4" height="3.2" rx="0.8" fill="${theme.keyTop}"/>
    <rect x="22.5" y="17.5" width="7" height="3.2" rx="0.8" fill="${theme.modTop}"/>
    <rect x="7.5" y="22" width="5" height="3.2" rx="0.8" fill="${theme.modTop}"/>
    <rect x="13.5" y="22" width="4" height="3.2" rx="0.8" fill="${theme.keyTop}"/>
    <rect x="18.5" y="22" width="4" height="3.2" rx="0.8" fill="${theme.keyTop}"/>
    <rect x="23.5" y="22" width="6" height="3.2" rx="0.8" fill="${theme.accentTop}"/>
    <rect x="11" y="26.5" width="14" height="3.2" rx="0.8" fill="${theme.keyTop}"/>
    <rect x="35" y="17" width="9" height="14" rx="4.5" fill="${theme.mouseShellTop}" stroke="${theme.mouseOutline}" stroke-width="1.3"/>
    <line x1="39.5" y1="17.5" x2="39.5" y2="23" stroke="${theme.mouseSeam}" stroke-width="1"/>
    <rect x="38.5" y="19.5" width="2" height="3.2" rx="1" fill="${isAurora || isLava ? `url(#dg-${uid})` : theme.mouseWheel}"/>
  </svg>`;
}

export function renderShopItemSvg(category: ShopItemCategory, id: string): string {
  switch (id) {
    // Head accessories
    case 'acc-egg':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M9 26c-2-7 6-13 14-12 9-3 18 3 16 11 2 7-7 12-16 10-9 2-16-2-14-9Z" fill="#fffdf7" stroke="#78716c" stroke-width="1.5"/>
        <circle cx="24" cy="24" r="7.5" fill="url(#eg)" stroke="#d97706" stroke-width="1"/>
        <circle cx="21.5" cy="21.5" r="2.1" fill="#fff" opacity="0.85"/>
        <defs><radialGradient id="eg" cx="35%" cy="35%" r="65%"><stop stop-color="#fde047"/><stop offset="1" stop-color="#f59e0b"/></radialGradient></defs>
      </svg>`;
    case 'acc-sprout':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M24 39V22" stroke="#4d7c0f" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M24 23c-2-9-11-11-14-6-2 4 3 10 14 6Z" fill="#84cc16" stroke="#365314" stroke-width="1.4"/>
        <path d="M24 23c2-10 12-12 15-6 2 4-3 10-15 6Z" fill="#a3e635" stroke="#365314" stroke-width="1.4"/>
      </svg>`;
    case 'acc-beret':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <defs><linearGradient id="brg" x1="10" y1="14" x2="36" y2="34" gradientUnits="userSpaceOnUse"><stop stop-color="#f43f5e"/><stop offset="1" stop-color="#9f1239"/></linearGradient></defs>
        <path d="M23 14.5c-.5-2.8 1-4.5 2.5-4" stroke="#881337" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M7 27c2-9.5 10-14 20-12.5 9 1.3 14.5 7 13 13.5-1.5 5.5-9 7-17.5 6.2C13 33.4 6 31.5 7 27Z" fill="url(#brg)" stroke="#4c0519" stroke-width="1.6"/>
        <path d="M12 31.5c7 2.5 18 2.2 25-.5" stroke="#4c0519" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
    case 'acc-cap':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M11 29c0-8.5 5.8-14 13-14s13 5.5 13 14H11Z" fill="#1e293b" stroke="#0f172a" stroke-width="1.6"/>
        <path d="M24 15v14" stroke="#475569" stroke-width="1.3"/>
        <path d="M10 29h28c2.5 0 4.5 2.4 2.8 4.2-2.2 2.2-10 2.5-17.8 2.5H10c-1.5 0-2-2.5 0-6.7Z" fill="#c8f538" stroke="#365314" stroke-width="1.5"/>
        <circle cx="24" cy="14" r="2" fill="#c8f538"/>
      </svg>`;
    case 'acc-chef':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M14 27c-4-1.5-5.5-6-3-9.5 2-3 6-3.2 8-1.5 1.5-4.5 8.5-4.5 10 0 2-1.7 6-1.5 8 1.5 2.5 3.5 1 8-3 9.5v8H14v-8Z" fill="#ffffff" stroke="#64748b" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M14 31h20" stroke="#94a3b8" stroke-width="1.4"/>
        <path d="M19 20v7M24 18v9M29 20v7" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round"/>
      </svg>`;
    case 'acc-crown':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <defs><linearGradient id="crg" x1="24" y1="10" x2="24" y2="36" gradientUnits="userSpaceOnUse"><stop stop-color="#fef08a"/><stop offset="1" stop-color="#d97706"/></linearGradient></defs>
        <path d="M9 34 7 16l10 7 7-12 7 12 10-7-2 18H9Z" fill="url(#crg)" stroke="#78350f" stroke-width="1.6" stroke-linejoin="round"/>
        <circle cx="24" cy="27" r="2.6" fill="#ef4444"/><circle cx="15" cy="28" r="1.8" fill="#38bdf8"/><circle cx="33" cy="28" r="1.8" fill="#38bdf8"/>
      </svg>`;
    case 'acc-witch':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <defs><linearGradient id="wtg" x1="24" y1="7" x2="24" y2="35" gradientUnits="userSpaceOnUse"><stop stop-color="#7c3aed"/><stop offset="1" stop-color="#31104f"/></linearGradient></defs>
        <ellipse cx="24" cy="34" rx="17" ry="4.5" fill="#4c1d95" stroke="#1e1b4b" stroke-width="1.5"/>
        <path d="M13 33 21 9l8 4 6 20H13Z" fill="url(#wtg)" stroke="#1e1b4b" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M14.2 29.2c6 1.8 13.6 1.8 19.6 0" stroke="#fbbf24" stroke-width="3.2" stroke-linecap="round"/>
        <rect x="21.5" y="27.5" width="5" height="4.2" rx="0.8" fill="#fef08a" stroke="#92400e" stroke-width="1"/>
        <circle cx="33" cy="14" r="2.2" fill="#fde047"/>
      </svg>`;
    case 'acc-headset':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M11 25a13 13 0 0 1 26 0" stroke="#94a3b8" stroke-width="2.6" stroke-linecap="round"/>
        <rect x="8" y="21" width="6.5" height="11" rx="3" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
        <path d="M11 32c1 4.5 6 6.5 12 6" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
        <circle cx="24" cy="38" r="2.2" fill="#38bdf8"/>
      </svg>`;
    case 'acc-nurse':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M9 32 13 16c6-3 16-3 22 0l4 16H9Z" fill="#ffffff" stroke="#64748b" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M24 19v9M19.5 23.5h9" stroke="#e11d48" stroke-width="3" stroke-linecap="round"/>
      </svg>`;
    case 'acc-grad':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M24 12 6 20l18 8 18-8-18-8Z" fill="#1e293b" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M14 24v7c4 3 16 3 20 0v-7" fill="#0f172a" stroke="#334155" stroke-width="1.4"/>
        <path d="M36 22v11" stroke="#fbbf24" stroke-width="2" stroke-linecap="round"/>
        <circle cx="36" cy="34.5" r="2.2" fill="#fde047"/>
      </svg>`;
    case 'acc-aviator':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M10 31c0-10 6-17 14-17s14 7 14 17v4H10v-4Z" fill="#92400e" stroke="#451a03" stroke-width="1.6"/>
        <circle cx="17.5" cy="24" r="5.5" fill="#bae6fd" stroke="#f59e0b" stroke-width="2.2"/>
        <circle cx="30.5" cy="24" r="5.5" fill="#bae6fd" stroke="#f59e0b" stroke-width="2.2"/>
        <path d="M23 24h2" stroke="#f59e0b" stroke-width="2"/>
      </svg>`;
    case 'acc-pilot':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M8 23c3-8 10-10 16-10s13 2 16 10l-3 7H11l-3-7Z" fill="#1e3a8a" stroke="#0f172a" stroke-width="1.5"/>
        <path d="M11 29h26l2 4.5c-8 3-22 3-30 0L11 29Z" fill="#0f172a"/>
        <path d="M11 28.5h26" stroke="#fbbf24" stroke-width="2.4"/>
        <path d="M19 21h10l-5 3.5L19 21Z" fill="#fde047"/>
      </svg>`;
    case 'acc-hairclip-hr':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="8" y="20" width="32" height="8" rx="4" fill="#92400e" stroke="#451a03" stroke-width="1.5"/>
        <circle cx="16" cy="24" r="3.4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
        <circle cx="24" cy="24" r="4" fill="#fffbeb" stroke="#fbbf24" stroke-width="1.1"/>
        <circle cx="32" cy="24" r="3.4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
      </svg>`;
    case 'acc-glasses-gold':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <circle cx="16.5" cy="24" r="7.5" fill="#bae6fd" fill-opacity="0.22" stroke="#fbbf24" stroke-width="2"/>
        <circle cx="31.5" cy="24" r="7.5" fill="#bae6fd" fill-opacity="0.22" stroke="#fbbf24" stroke-width="2"/>
        <path d="M24 23.5c0-1 0-1 0 0" stroke="#fbbf24" stroke-width="2"/><path d="M23.5 23.5h1" stroke="#fbbf24" stroke-width="2"/>
        <path d="m13 21 3-2M28 21l3-2" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>
      </svg>`;
    case 'acc-judge':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 22c0-7 5-11 12-11s12 4 12 11c3 2 4 7 1 11-2 2.5-5 2-7 0v-6c-4 1-8 1-12 0v6c-2 2-5 2.5-7 0-3-4-2-9 1-11Z" fill="#f1f5f9" stroke="#64748b" stroke-width="1.5"/>
        <path d="M16 17c5 2 11 2 16 0M15 22c6 2 12 2 18 0" stroke="#94a3b8" stroke-width="1.3" stroke-linecap="round"/>
      </svg>`;
    case 'acc-halo':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <ellipse cx="24" cy="24" rx="16" ry="6.2" stroke="#2dd4bf" stroke-width="5" opacity="0.35"/>
        <ellipse cx="24" cy="24" rx="16" ry="6.2" stroke="#fde047" stroke-width="3"/>
        <ellipse cx="24" cy="23.5" rx="16" ry="5.5" stroke="#ecfeff" stroke-width="1.1"/>
        <circle cx="9" cy="18" r="2" fill="#5eead4"/><circle cx="39" cy="29" r="1.8" fill="#fde047"/>
      </svg>`;
    case 'acc-battery-low':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="9" y="17" width="27" height="14" rx="4" fill="#181b26" stroke="#94a3b8" stroke-width="1.8"/>
        <rect x="36" y="21" width="3.2" height="6" rx="1.2" fill="#94a3b8"/>
        <rect x="12" y="20" width="5" height="8" rx="1.5" fill="#ef4444"/>
        <text x="25.5" y="26.8" text-anchor="middle" fill="#fca5a5" font-size="8.2" font-weight="800" font-family="system-ui">1%</text>
      </svg>`;
    case 'acc-loading':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <circle cx="24" cy="24" r="11" stroke="#334155" stroke-width="3.6"/>
        <path d="M24 13a11 11 0 0 1 10.4 14.5" stroke="#38bdf8" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M14.5 18.5A11 11 0 0 1 24 13" stroke="#c8f538" stroke-width="3.6" stroke-linecap="round"/>
        <circle cx="35.5" cy="14" r="2" fill="#fde047"/>
      </svg>`;

    // Neckwear
    case 'neck-bell':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M7 18c9 8 25 8 34 0" stroke="#7f1d1d" stroke-width="6.5" stroke-linecap="round"/>
        <path d="M8 18c9 8 23 8 32 0" stroke="#ef4444" stroke-width="3.6" stroke-linecap="round"/>
        <circle cx="24" cy="30" r="8.5" fill="url(#blg)" stroke="#78350f" stroke-width="1.5"/>
        <line x1="19" y1="31" x2="29" y2="31" stroke="#78350f" stroke-width="1.6" stroke-linecap="round"/>
        <circle cx="24" cy="33.5" r="1.6" fill="#78350f"/>
        <circle cx="21" cy="27" r="1.8" fill="#fff" opacity="0.7"/>
        <defs><radialGradient id="blg" cx="35%" cy="30%" r="70%"><stop stop-color="#fef08a"/><stop offset="1" stop-color="#d97706"/></radialGradient></defs>
      </svg>`;
    case 'neck-bandana':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M7 16c10 4 24 4 34 0L24 38 7 16Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M12 19c7.5 3 16.5 3 24 0" stroke="#fecaca" stroke-width="1.4" stroke-dasharray="2.5 3"/>
        <circle cx="24" cy="27" r="2.2" fill="#fef2f2"/><circle cx="18" cy="23.5" r="1.4" fill="#fef2f2"/><circle cx="30" cy="23.5" r="1.4" fill="#fef2f2"/>
      </svg>`;
    case 'neck-bowtie':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M24 24 9 15c-2 6-2 12 0 18l15-9Z" fill="#e11d48" stroke="#4c0519" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M24 24l15-9c2 6 2 12 0 18l-15-9Z" fill="#f43f5e" stroke="#4c0519" stroke-width="1.5" stroke-linejoin="round"/>
        <rect x="19.5" y="19.5" width="9" height="9" rx="2.5" fill="#fbbf24" stroke="#78350f" stroke-width="1.4"/>
      </svg>`;
    case 'neck-tie':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M10 14h28l-5 6H15l-5-6Z" fill="#f8fafc" stroke="#475569" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M20.5 16h7l-1.5 5h-4l-1.5-5Z" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1.3"/>
        <path d="M22 21h4l3 14-5 5-5-5 3-14Z" fill="#2563eb" stroke="#1e3a8a" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M21 26l6-2.5M20 31.5l7.5-3" stroke="#fde047" stroke-width="1.5"/>
      </svg>`;
    case 'neck-flower':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <circle cx="14" cy="21" r="5" fill="#fffbeb" stroke="#d97706" stroke-width="1.2"/>
        <circle cx="34" cy="21" r="5" fill="#fffbeb" stroke="#d97706" stroke-width="1.2"/>
        <circle cx="19" cy="29" r="5.5" fill="#fffbeb" stroke="#d97706" stroke-width="1.2"/>
        <circle cx="29" cy="29" r="5.5" fill="#fffbeb" stroke="#d97706" stroke-width="1.2"/>
        <circle cx="24" cy="23" r="6" fill="#fef08a" stroke="#ca8a04" stroke-width="1.4"/>
        <circle cx="24" cy="23" r="2.6" fill="#f59e0b"/>
      </svg>`;
    case 'neck-scarf':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M26 23h10l2 16-10 1-2-17Z" fill="#b91c1c" stroke="#7f1d1d" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M27.5 34.5h9.5" stroke="#fecaca" stroke-width="1.6"/>
        <rect x="8" y="13" width="32" height="12" rx="6" fill="url(#scg)" stroke="#7f1d1d" stroke-width="1.5"/>
        <path d="M15 15v8M24 15v8M33 15v8" stroke="rgba(254,202,202,0.45)" stroke-width="1.4"/>
        <defs><linearGradient id="scg" x1="8" y1="13" x2="8" y2="25" gradientUnits="userSpaceOnUse"><stop stop-color="#f87171"/><stop offset="1" stop-color="#dc2626"/></linearGradient></defs>
      </svg>`;
    case 'neck-lanyard':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 9 24 22" stroke="#1664ff" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M36 9 24 22" stroke="#00d6b9" stroke-width="3.4" stroke-linecap="round"/>
        <rect x="15.5" y="22" width="17" height="19" rx="2.5" fill="#ffffff" stroke="#334155" stroke-width="1.4"/>
        <path d="M16 25h8l-2 3.5h-6V25Z" fill="#1664ff"/>
        <path d="M24 25h8v3.5h-9.5L24 25Z" fill="#00d6b9"/>
        <circle cx="24" cy="33" r="2.6" fill="#0f172a"/>
        <path d="M20 38h8" stroke="#64748b" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`;
    case 'neck-badge-ali':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 9 24 22 36 9" stroke="#ff6a00" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="15.5" y="22" width="17" height="19" rx="3" fill="#fff7ed" stroke="#c2410c" stroke-width="1.4"/>
        <rect x="15.5" y="22" width="17" height="5.5" rx="2" fill="#ff6a00"/>
        <circle cx="21" cy="33" r="2.5" fill="#ea580c"/>
        <text x="27.8" y="35" text-anchor="middle" fill="#c2410c" font-size="6.2" font-weight="900" font-family="system-ui">3.75</text>
      </svg>`;
    case 'neck-badge-tencent':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 9 24 22 36 9" stroke="#0052d9" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="15" y="22" width="18" height="19" rx="3" fill="#f8fafc" stroke="#facc15" stroke-width="1.8"/>
        <rect x="16" y="23" width="16" height="4.5" rx="1.5" fill="#0052d9"/>
        <circle cx="24" cy="32.5" r="3" fill="#0f172a"/>
        <path d="M20.5 34.5h7" stroke="#ef4444" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    case 'neck-badge-meituan':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 9 24 22 36 9" stroke="#eab308" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="19" cy="21.5" rx="2.3" ry="3.8" fill="#ffd100" stroke="#1c1917" stroke-width="1.3"/>
        <ellipse cx="29" cy="21.5" rx="2.3" ry="3.8" fill="#ffd100" stroke="#1c1917" stroke-width="1.3"/>
        <rect x="15" y="22.5" width="18" height="18.5" rx="3.5" fill="#ffd100" stroke="#1c1917" stroke-width="1.5"/>
        <rect x="17.5" y="25.5" width="13" height="12.5" rx="2" fill="#ffffff"/>
        <circle cx="24" cy="31" r="2.4" fill="#1c1917"/>
      </svg>`;
    case 'neck-badge-xhs':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 9 24 22 36 9" stroke="#ff2442" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="15.5" y="22" width="17" height="19" rx="3" fill="#ffffff" stroke="#ff2442" stroke-width="1.6"/>
        <rect x="18" y="25" width="12" height="5.5" rx="2.5" fill="#ff2442"/>
        <text x="24" y="29.3" text-anchor="middle" fill="#ffffff" font-size="5.2" font-weight="900" font-family="system-ui">RED</text>
        <path d="M19.5 34.5h9M20.5 37.5h7" stroke="#94a3b8" stroke-width="1.4" stroke-linecap="round"/>
      </svg>`;
    case 'neck-badge-baidu':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 9 24 22" stroke="#e1251b" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M36 9 24 22" stroke="#2932e1" stroke-width="3.4" stroke-linecap="round"/>
        <rect x="15.5" y="22" width="17" height="19" rx="2.5" fill="#ffffff" stroke="#2932e1" stroke-width="1.5"/>
        <ellipse cx="24" cy="33.5" rx="3.2" ry="2.6" fill="#2932e1"/>
        <circle cx="20.5" cy="29.5" r="1.2" fill="#2932e1"/><circle cx="23" cy="28.5" r="1.2" fill="#2932e1"/><circle cx="25.5" cy="28.5" r="1.2" fill="#2932e1"/><circle cx="27.8" cy="29.8" r="1.2" fill="#2932e1"/>
      </svg>`;
    case 'neck-badge-wechat':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 9 24 22 36 9" stroke="#07c160" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="15.5" y="22" width="17" height="19" rx="3" fill="#111827" stroke="#07c160" stroke-width="1.6"/>
        <ellipse cx="22.5" cy="30.5" rx="4" ry="3.2" fill="#07c160"/>
        <ellipse cx="26.5" cy="33" rx="3.2" ry="2.6" fill="#86efac"/>
        <circle cx="36" cy="24" r="1.6" fill="#4ade80"/>
      </svg>`;
    case 'neck-badge-legend':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 9 24 22 36 9" stroke="#fbbf24" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="15" y="21.5" width="18" height="19.5" rx="3" fill="#0f172a" stroke="#fde047" stroke-width="1.8"/>
        <path d="M17 24.5h14" stroke="#f472b6" stroke-width="1.4" opacity="0.8"/>
        <path d="M24 27.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6L24 35.7l-3.2 1.7.6-3.6-2.6-2.5 3.6-.5L24 27.5Z" fill="#fde047"/>
        <circle cx="11" cy="27" r="1.6" fill="#fde047"/><circle cx="37" cy="34" r="1.6" fill="#38bdf8"/>
      </svg>`;
    case 'neck-chef-scarf':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M8 16c10 5 22 5 32 0L24 35 8 16Z" fill="#1e3a8a" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M12 18c8 4 16 4 24 0" stroke="#ffffff" stroke-width="1.6"/>
        <circle cx="24" cy="24" r="3.6" fill="#2563eb" stroke="#ffffff" stroke-width="1.2"/>
      </svg>`;
    case 'neck-pilot-scarf':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M27 22h10l3 16-10 1-3-17Z" fill="#e2e8f0" stroke="#64748b" stroke-width="1.4" stroke-linejoin="round"/>
        <rect x="8" y="13" width="32" height="11" rx="5.5" fill="#ffffff" stroke="#64748b" stroke-width="1.5"/>
        <path d="M12 18.5h24" stroke="#fbbf24" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`;
    case 'neck-stethoscope':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 12v10c0 6.6 5.4 12 12 12s12-5.4 12-12V12" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="12" cy="11" r="2.2" fill="#cbd5e1"/><circle cx="36" cy="11" r="2.2" fill="#cbd5e1"/>
        <circle cx="24" cy="36" r="5" fill="#e2e8f0" stroke="#475569" stroke-width="1.5"/>
        <circle cx="24" cy="36" r="2" fill="#2dd4bf"/>
      </svg>`;
    case 'neck-camera':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M14 11 19 22M34 11 29 22" stroke="#92400e" stroke-width="2.2" stroke-linecap="round"/>
        <rect x="11" y="21" width="26" height="17" rx="3" fill="#1e293b" stroke="#94a3b8" stroke-width="1.4"/>
        <rect x="11" y="21" width="26" height="5" rx="2" fill="#cbd5e1"/>
        <circle cx="24" cy="30.5" r="5.2" fill="#0f172a" stroke="#e2e8f0" stroke-width="1.5"/>
        <circle cx="24" cy="30.5" r="2.4" fill="#38bdf8"/>
      </svg>`;
    case 'neck-whistle':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M13 10 24 23 35 10" stroke="#ef4444" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M17 27h14a6 6 0 1 1-6 6h-3l-5-3v-3Z" fill="#e2e8f0" stroke="#475569" stroke-width="1.5" stroke-linejoin="round"/>
        <circle cx="25" cy="31" r="2.2" fill="#94a3b8"/>
      </svg>`;
    case 'neck-teacher-collar':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M9 17c4 0 10 2 15 8-5 4-12 4-15-2v-6Z" fill="#ffffff" stroke="#475569" stroke-width="1.4"/>
        <path d="M39 17c-4 0-10 2-15 8 5 4 12 4 15-2v-6Z" fill="#ffffff" stroke="#475569" stroke-width="1.4"/>
        <path d="M24 25 18 22v6l6-3Zm0 0 6-3v6l-6-3Z" fill="#1e3a8a"/>
        <path d="M24 26l-3 9M24 26l3 9" stroke="#1e3a8a" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case 'neck-silk-scarf':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M8 18c10 7 22 7 32 0" stroke="#fb923c" stroke-width="6" stroke-linecap="round"/>
        <path d="M27 23l10-3c1 5-1 9-5 11l-5-8Z" fill="#fdba74" stroke="#9a3412" stroke-width="1.3"/>
        <path d="M27 24l-2 13 7-3-3-10Z" fill="#1e3a8a" stroke="#0f172a" stroke-width="1.2"/>
        <circle cx="27" cy="23.5" r="3" fill="#f97316" stroke="#7c2d12" stroke-width="1.2"/>
      </svg>`;
    case 'neck-mic-lavalier':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M10 17c9 8 19 8 28 0" stroke="#334155" stroke-width="3.5" stroke-linecap="round"/>
        <rect x="19" y="21" width="10" height="16" rx="3" fill="#1e293b" stroke="#64748b" stroke-width="1.5"/>
        <circle cx="24" cy="26" r="2.2" fill="#10b981"/>
        <path d="M21.5 31.5h5M21.5 34h5" stroke="#94a3b8" stroke-width="1.3" stroke-linecap="round"/>
      </svg>`;
    case 'neck-suit-lapel':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M9 14h30l-4 24H13L9 14Z" fill="#1e293b" stroke="#0f172a" stroke-width="1.5"/>
        <path d="M16 14h16l-8 17-8-17Z" fill="#f8fafc"/>
        <path d="M16 14 11 23l5 2-2 4 10 3" stroke="#64748b" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M32 14l5 9-5 2 2 4-10 3" stroke="#64748b" stroke-width="1.4" stroke-linejoin="round"/>
        <circle cx="32" cy="21" r="1.8" fill="#fbbf24"/>
      </svg>`;
    case 'neck-pearl':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M9 17c7 11 23 11 30 0" stroke="#cbd5e1" stroke-width="1.4"/>
        <circle cx="11" cy="19" r="3" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.9"/>
        <circle cx="17" cy="24" r="3.3" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.9"/>
        <circle cx="24" cy="26" r="3.6" fill="#ffffff" stroke="#94a3b8" stroke-width="0.9"/>
        <circle cx="31" cy="24" r="3.3" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.9"/>
        <circle cx="37" cy="19" r="3" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.9"/>
        <path d="M24 29.5 28.5 35 24 41 19.5 35 24 29.5Z" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.2"/>
      </svg>`;

    // Desk props
    case 'prop-ticker':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="8" y="13" width="32" height="24" rx="4" fill="#181b26" stroke="#fbbf24" stroke-width="1.6"/>
        <rect x="11.5" y="16.5" width="25" height="17" rx="2" fill="#0f1118"/>
        <path d="M14.5 25l-2.2-2.2.8 2.2-.8 2.2 2.2-2.2Zm-.3 0c1.8-2.6 5.2-2.6 7 0-1.8 2.6-5.2 2.6-7 0Z" fill="#fbbf24"/>
        <text x="29.5" y="28.2" text-anchor="middle" fill="#fde047" font-size="9.8" font-weight="800" font-family="system-ui">+800</text>
      </svg>`;
    case 'prop-calendar':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="10" y="13" width="28" height="25" rx="3.5" fill="#ffffff" stroke="#475569" stroke-width="1.5"/>
        <path d="M10 16.5a3.5 3.5 0 0 1 3.5-3.5h21a3.5 3.5 0 0 1 3.5 3.5V21H10v-4.5Z" fill="#ef4444"/>
        <path d="M17 10v5M31 10v5" stroke="#1e293b" stroke-width="2.4" stroke-linecap="round"/>
        <text x="24" y="33" text-anchor="middle" fill="#0f172a" font-size="11.5" font-weight="800" font-family="system-ui">28</text>
      </svg>`;
    case 'prop-mug':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 18h18v15a5 5 0 0 1-5 5h-8a5 5 0 0 1-5-5V18Z" fill="#84cc16" stroke="#365314" stroke-width="1.5"/>
        <path d="M30 21h4a4 4 0 0 1 0 8h-4" stroke="#365314" stroke-width="2.2"/>
        <circle cx="21" cy="28" r="2.6" fill="#ecfccb"/>
        <path d="M18 13c0-2 1.5-2.5 1.5-4.5M24 13c0-2 1.5-2.5 1.5-4.5" stroke="#cbd5e1" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`;
    case 'prop-coffee':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <ellipse cx="22" cy="36.5" rx="14" ry="3.2" fill="#e2e8f0" stroke="#64748b" stroke-width="1.2"/>
        <path d="M12 19h20v11a7 7 0 0 1-7 7h-6a7 7 0 0 1-7-7V19Z" fill="#fffbeb" stroke="#78350f" stroke-width="1.5"/>
        <path d="M32 21.5h3.5a3.5 3.5 0 0 1 0 7H32" stroke="#78350f" stroke-width="2.1"/>
        <ellipse cx="22" cy="19.5" rx="9.5" ry="2.6" fill="#92400e"/>
        <path d="M18 13c0-2 1.5-2.5 1.5-4.5M24 12.5c0-2 1.5-2.5 1.5-4.5" stroke="#fde68a" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`;
    case 'prop-boba':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M27 8l-3 13" stroke="#f43f5e" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M14 19h20l-2.5 19h-15L14 19Z" fill="#fcd34d" stroke="#92400e" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M13 19a11 7 0 0 1 22 0" fill="#fffbeb" fill-opacity="0.55" stroke="#94a3b8" stroke-width="1.3"/>
        <circle cx="19" cy="34" r="2" fill="#29160a"/><circle cx="24" cy="35" r="2" fill="#29160a"/><circle cx="28.5" cy="33.5" r="2" fill="#29160a"/>
      </svg>`;
    case 'prop-plant':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M15 26h18l-2.5 12h-13L15 26Z" fill="#d97706" stroke="#78350f" stroke-width="1.5" stroke-linejoin="round"/>
        <ellipse cx="24" cy="21" rx="4.5" ry="7.5" fill="#22c55e" stroke="#14532d" stroke-width="1.3"/>
        <ellipse cx="17.5" cy="22.5" rx="4" ry="6.5" transform="rotate(-32 17.5 22.5)" fill="#4ade80" stroke="#14532d" stroke-width="1.3"/>
        <ellipse cx="30.5" cy="22.5" rx="4" ry="6.5" transform="rotate(32 30.5 22.5)" fill="#4ade80" stroke="#14532d" stroke-width="1.3"/>
      </svg>`;
    case 'prop-books':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="9" y="29" width="30" height="7" rx="1.5" fill="#2563eb" stroke="#1e3a8a" stroke-width="1.4"/>
        <rect x="11" y="22" width="26" height="7" rx="1.5" fill="#e11d48" stroke="#881337" stroke-width="1.4"/>
        <rect x="13" y="15" width="22" height="7" rx="1.5" fill="#10b981" stroke="#065f46" stroke-width="1.4"/>
        <path d="M29 22v9l2-1.5 2 1.5v-9" fill="#fde047"/>
      </svg>`;
    case 'prop-hourglass':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M14 11h20M14 37h20" stroke="#d97706" stroke-width="3" stroke-linecap="round"/>
        <path d="M17 12c0 6 4 9 7 12-3 3-7 6-7 12h14c0-6-4-9-7-12 3-3 7-6 7-12H17Z" fill="#e0f2fe" fill-opacity="0.35" stroke="#94a3b8" stroke-width="1.4"/>
        <path d="M20 35l4-6 4 6H20Z" fill="#fbbf24"/>
        <path d="M20 15h8l-4 5-4-5Z" fill="#fde047"/>
      </svg>`;
    case 'prop-lamp':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M13 21c0-6 5-9 11-9s11 3 11 9H13Z" fill="#10b981" stroke="#064e3b" stroke-width="1.5"/>
        <path d="M24 21v14" stroke="#d97706" stroke-width="2.8" stroke-linecap="round"/>
        <ellipse cx="24" cy="36" rx="10" ry="3" fill="#f59e0b" stroke="#78350f" stroke-width="1.4"/>
        <path d="M17 21h14l4 8H13l4-8Z" fill="#fde047" opacity="0.22"/>
      </svg>`;
    case 'prop-vinyl':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="8" y="13" width="32" height="24" rx="3.5" fill="#78350f" stroke="#451a03" stroke-width="1.5"/>
        <circle cx="21" cy="25" r="9" fill="#0f172a" stroke="#334155" stroke-width="1.2"/>
        <circle cx="21" cy="25" r="3" fill="#f472b6"/>
        <path d="M35 17v10l-4 3" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case 'prop-sticky':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="12" y="16" width="22" height="22" rx="2" fill="#86efac" stroke="#15803d" stroke-width="1.3"/>
        <rect x="15" y="12" width="22" height="22" rx="2" fill="#fef08a" stroke="#ca8a04" stroke-width="1.4"/>
        <path d="M19 18h12M19 23h9M19 28h11" stroke="#854d0e" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`;
    case 'prop-resume':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="11" y="12" width="26" height="28" rx="3" fill="#92400e" stroke="#451a03" stroke-width="1.4"/>
        <rect x="14" y="15" width="20" height="22" rx="1.5" fill="#ffffff"/>
        <rect x="19" y="10" width="10" height="5" rx="1.5" fill="#cbd5e1" stroke="#475569" stroke-width="1.2"/>
        <path d="M17 21h10M17 25h14M17 29h8" stroke="#64748b" stroke-width="1.4" stroke-linecap="round"/>
        <rect x="23" y="28" width="10" height="6" rx="1" transform="rotate(-14 23 28)" stroke="#ef4444" stroke-width="1.4"/>
      </svg>`;
    case 'prop-offwork':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M14 13h20l4 25H10l4-25Z" fill="#facc15" stroke="#78350f" stroke-width="1.6" stroke-linejoin="round"/>
        <rect x="14" y="19" width="20" height="9" rx="1.5" fill="#18181b"/>
        <text x="24" y="25.6" text-anchor="middle" fill="#fde047" font-size="6.8" font-weight="900" font-family="system-ui">拒大饼</text>
      </svg>`;
    case 'prop-thermos':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="15" y="16" width="18" height="24" rx="4" fill="#1e293b" stroke="#fbbf24" stroke-width="1.5"/>
        <ellipse cx="24" cy="16.5" rx="8.5" ry="2.8" fill="#fef3c7" stroke="#78350f" stroke-width="1.2"/>
        <circle cx="21.5" cy="16.5" r="1.5" fill="#ef4444"/><circle cx="25.5" cy="16.8" r="1.5" fill="#ef4444"/><circle cx="23.5" cy="15.8" r="1.3" fill="#dc2626"/>
        <path d="M21 11c0-2 1.2-2.5 1.2-4.2M26 11c0-2 1.2-2.5 1.2-4.2" stroke="#cbd5e1" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`;
    case 'prop-blackboard':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="8" y="12" width="32" height="22" rx="2.5" fill="#14532d" stroke="#b45309" stroke-width="2.4"/>
        <path d="M14 34v5M34 34v5" stroke="#92400e" stroke-width="2.2" stroke-linecap="round"/>
        <text x="24" y="26.5" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="800" font-family="system-ui">A+</text>
      </svg>`;
    case 'prop-bell':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="9" y="32" width="30" height="5" rx="2" fill="#78350f" stroke="#451a03" stroke-width="1.3"/>
        <path d="M12 32a12 12 0 0 1 24 0H12Z" fill="#fbbf24" stroke="#92400e" stroke-width="1.5"/>
        <path d="M24 20v-4M20 16h8" stroke="#d97706" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
    case 'prop-monitor':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="8" y="12" width="32" height="21" rx="3" fill="#0f172a" stroke="#475569" stroke-width="1.6"/>
        <path d="M19 33h10l2 5H17l2-5Z" fill="#64748b"/>
        <path d="M13 27v-5M18 27v-8M23 27v-4M28 27v-10M33 27v-7" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
    case 'prop-trophy':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M15 12h18v9a9 9 0 0 1-18 0v-9Z" fill="#fbbf24" stroke="#92400e" stroke-width="1.5"/>
        <path d="M15 15h-4a4 4 0 0 0 4 6M33 15h4a4 4 0 0 1-4 6" stroke="#d97706" stroke-width="2"/>
        <path d="M24 30v5M17 37h14" stroke="#b45309" stroke-width="2.8" stroke-linecap="round"/>
      </svg>`;

    // Sounds
    case 'snd-blue':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="11" y="20" width="26" height="17" rx="3" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
        <path d="M21 12h6v8h-6z" fill="#38bdf8"/><path d="M18 14.5h12v3H18z" fill="#7dd3fc"/>
        <path d="M9 14c-2 2-2 5 0 7M39 14c2 2 2 5 0 7" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`;
    case 'snd-mahjong':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="12" y="13" width="24" height="24" rx="5" fill="#1e293b" stroke="#c8f538" stroke-width="1.6"/>
        <rect x="15.5" y="16" width="17" height="15" rx="3" fill="#2a3245"/>
        <path d="M19 23.5c1.5-3 3.5-3 5 0s3.5 3 5 0" stroke="#c8f538" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    case 'snd-wooden-fish':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M10 27c0-8 6.5-13 14.5-13S39 19 39 27c0 6-5.5 10-14.5 10S10 33 10 27Z" fill="url(#wfg)" stroke="#78350f" stroke-width="1.6"/>
        <path d="M15 27h16" stroke="#451a03" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="32" cy="27" r="2.2" fill="#451a03"/>
        <path d="m28 11 10-3" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="27" cy="11.5" r="2.6" fill="#fbbf24"/>
        <defs><linearGradient id="wfg" x1="12" y1="14" x2="36" y2="37" gradientUnits="userSpaceOnUse"><stop stop-color="#f59e0b"/><stop offset="1" stop-color="#92400e"/></linearGradient></defs>
      </svg>`;
    case 'none':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M13 19v10h6l8 6V13l-8 6h-6Z" fill="#334155" stroke="#94a3b8" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="m32 20 7 8M39 20l-7 8" stroke="#94a3b8" stroke-width="2" stroke-linecap="round"/>
      </svg>`;

    // Critters
    case 'critter-laser':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <circle cx="24" cy="24" r="14" fill="#f43f5e" opacity="0.24"/>
        <circle cx="24" cy="24" r="7.5" fill="#f43f5e"/>
        <circle cx="24" cy="24" r="3.4" fill="#fff1f2"/>
        <path d="M11 24h26M24 13v22" stroke="#fda4af" stroke-width="1.4" stroke-linecap="round"/>
      </svg>`;
    case 'critter-paperplane':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M39 14 9 25l10 4 20-15Z" fill="#ffffff" stroke="#3b82f6" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M39 14 19 29l2 8 6-6 12-17Z" fill="#dbeafe" stroke="#3b82f6" stroke-width="1.5" stroke-linejoin="round"/>
      </svg>`;
    case 'critter-sword':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 36 35 13l4-4-1 5-23 23-3-1Z" fill="#bae6fd" stroke="#0284c7" stroke-width="1.5"/>
        <path d="m14 27 7 7" stroke="#fbbf24" stroke-width="3" stroke-linecap="round"/>
        <path d="m10 38 5-5" stroke="#334155" stroke-width="2.6" stroke-linecap="round"/>
      </svg>`;
    case 'critter-ghost':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M13 36V22a11 11 0 0 1 22 0v14l-3.7-2.6L27.5 36 24 33.4 20.5 36l-3.8-2.6L13 36Z" fill="#f8fafc" stroke="#818cf8" stroke-width="1.6" stroke-linejoin="round"/>
        <circle cx="20" cy="22" r="1.8" fill="#1e1b4b"/><circle cx="28" cy="22" r="1.8" fill="#1e1b4b"/>
        <ellipse cx="17" cy="25.5" rx="2" ry="1.1" fill="#f472b6" opacity="0.65"/>
        <ellipse cx="31" cy="25.5" rx="2" ry="1.1" fill="#f472b6" opacity="0.65"/>
      </svg>`;
    case 'critter-star':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <defs><linearGradient id="csw" x1="34" y1="24" x2="6" y2="28" gradientUnits="userSpaceOnUse"><stop stop-color="#fde047" stop-opacity="0.85"/><stop offset="0.5" stop-color="#f472b6" stop-opacity="0.55"/><stop offset="1" stop-color="#38bdf8" stop-opacity="0"/></linearGradient></defs>
        <path d="M27 19C18 19 12 24 6 22c5 6 12 9 22 7l-1-10Z" fill="url(#csw)"/>
        <ellipse cx="28" cy="24" rx="14" ry="5" transform="rotate(-18 28 24)" stroke="#fde047" stroke-width="1.2" opacity="0.75"/>
        <path d="M28 11l3.6 7.8 8.4 1.1-6.2 5.8 1.5 8.3-7.3-4-7.3 4 1.5-8.3-6.2-5.8 8.4-1.1L28 11Z" fill="#fde047" stroke="#b45309" stroke-width="1.4" stroke-linejoin="round"/>
        <circle cx="25.8" cy="23.2" r="1.1" fill="#451a03"/><circle cx="30.2" cy="23.2" r="1.1" fill="#451a03"/>
        <circle cx="11" cy="17" r="1.6" fill="#7dd3fc"/><circle cx="15" cy="33" r="1.4" fill="#f9a8d4"/>
      </svg>`;
    case 'critter-fish':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M17 24 8 16c2 5 2 11 0 16l9-8Z" fill="#fb923c" stroke="#9a3412" stroke-width="1.3"/>
        <ellipse cx="26" cy="24" rx="11" ry="7.5" fill="#fdba74" stroke="#c2410c" stroke-width="1.5"/>
        <circle cx="32" cy="22.5" r="2" fill="#0f172a"/><circle cx="32.6" cy="22" r="0.6" fill="#fff"/>
        <circle cx="40" cy="17" r="2" stroke="#7dd3fc" stroke-width="1.3"/>
      </svg>`;
    case 'critter-ufo':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M18 28h12l5 10H13l5-10Z" fill="#22d3ee" opacity="0.22"/>
        <path d="M16 23a8 8 0 0 1 16 0" fill="#a5f3fc" stroke="#0891b2" stroke-width="1.4"/>
        <ellipse cx="24" cy="24.5" rx="16" ry="5" fill="#cbd5e1" stroke="#334155" stroke-width="1.5"/>
        <circle cx="16" cy="25" r="1.6" fill="#c8f538"/><circle cx="24" cy="26" r="1.6" fill="#f472b6"/><circle cx="32" cy="25" r="1.6" fill="#38bdf8"/>
      </svg>`;

    // Implicit Cat Actions
    case 'act-strike':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="12" y="9" width="24" height="15" rx="2.5" fill="#fef08a" stroke="#92400e" stroke-width="1.5"/>
        <path d="M24 24v15" stroke="#92400e" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M17 16.5h14" stroke="#dc2626" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="31" cy="33" r="5" fill="#1e293b" stroke="#f87171" stroke-width="1.4"/>
      </svg>`;
    case 'act-wink':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 22 10 11l9 6h10l9-6-2 11c2 2.2 3 5 3 8.2 0 6.2-6 10.3-15 10.3S9 36.4 9 30.2c0-3.2 1-6 3-8.2Z" fill="#1e293b" stroke="#bef264" stroke-width="1.5"/>
        <circle cx="18" cy="26.5" r="2.8" fill="#bef264"/><circle cx="18" cy="26.5" r="1.2" fill="#0f172a"/>
        <path d="M26.5 27c1.8-2.4 4.5-2.4 6.2 0" stroke="#bef264" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
    case 'act-stretch':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M14 20c0-5 4-9 10-9s10 4 10 9" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>
        <ellipse cx="24" cy="29" rx="11" ry="8.5" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
        <ellipse cx="24" cy="31" rx="3.4" ry="4.2" fill="#f43f5e"/>
        <ellipse cx="24" cy="33" rx="2.2" ry="1.4" fill="#fda4af"/>
        <path d="M12 16l4 7M36 16l-4 7" stroke="#7dd3fc" stroke-width="2.6" stroke-linecap="round"/>
      </svg>`;
    case 'act-groom':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <circle cx="24" cy="25" r="12" fill="#1e293b" stroke="#f472b6" stroke-width="1.5"/>
        <path d="M32 16c4 3 4 9 0 12" stroke="#f472b6" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="3 3"/>
        <ellipse cx="29" cy="28" rx="4.5" ry="3.8" fill="#fbcfe8" stroke="#be185d" stroke-width="1.3"/>
        <path d="M17 24c1.2-1.5 2.8-1.5 4 0" stroke="#f472b6" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case 'act-boba':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M27 7 23 23" stroke="#f43f5e" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M15 18h18l-2.2 20a3 3 0 0 1-3 2.6h-7.6a3 3 0 0 1-3-2.6L15 18Z" fill="#fde68a" stroke="#b45309" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M15 18a9 6.5 0 0 1 18 0H15Z" fill="#e0f2fe" fill-opacity="0.7" stroke="#b45309" stroke-width="1.4"/>
        <circle cx="20.5" cy="35.5" r="2" fill="#451a03"/><circle cx="25" cy="36.2" r="2" fill="#451a03"/><circle cx="28.2" cy="33.5" r="1.9" fill="#451a03"/><circle cx="22.2" cy="32" r="1.8" fill="#451a03"/>
        <path d="M36 13l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" fill="#fbbf24"/>
      </svg>`;
    case 'act-box':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M14 23 12.5 13l6.5 4.5h10L35.5 13 34 23Z" fill="#1e293b" stroke="#fb923c" stroke-width="1.4" stroke-linejoin="round"/>
        <circle cx="19.5" cy="20" r="2.1" fill="#c8f538"/><circle cx="28.5" cy="20" r="2.1" fill="#c8f538"/>
        <rect x="9" y="23" width="30" height="17" rx="2.5" fill="#d97706" stroke="#78350f" stroke-width="1.5"/>
        <path d="M9 23 5 18.5h10L19 23M39 23l4-4.5H33L29 23" fill="#f59e0b" stroke="#78350f" stroke-width="1.3" stroke-linejoin="round"/>
        <rect x="21" y="23" width="6" height="8" rx="1" fill="#fef3c7" opacity="0.85"/>
      </svg>`;
    case 'act-juggle':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M11 32c3-13 23-13 26 0" stroke="#fda4af" stroke-width="1.6" stroke-dasharray="3 3" stroke-linecap="round"/>
        <circle cx="24" cy="16" r="7.5" fill="#fb7185" stroke="#9f1239" stroke-width="1.5"/>
        <path d="M18.5 13.5c3.5 1 7.5 1 11 0M17.5 17c4 1.5 9 1.5 13 0M21 9.5c1 4.5 1 8.5 0 13" stroke="#ffe4e6" stroke-width="1.2" stroke-linecap="round"/>
        <ellipse cx="13" cy="36" rx="4.5" ry="3.2" fill="#1e293b" stroke="#fb7185" stroke-width="1.4"/>
        <ellipse cx="35" cy="36" rx="4.5" ry="3.2" fill="#1e293b" stroke="#fb7185" stroke-width="1.4"/>
      </svg>`;
    case 'act-groove':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M12 23 10 12l8.5 5.5h11L38 12l-2 11c1.8 2 2.8 4.6 2.8 7.6 0 5.8-5.8 9.8-14.8 9.8S9.2 36.4 9.2 30.6c0-3 1-5.6 2.8-7.6Z" fill="#1e293b" stroke="#c084fc" stroke-width="1.5"/>
        <rect x="11.5" y="23" width="10.5" height="6.5" rx="2" fill="#090d16" stroke="#22d3ee" stroke-width="1.4"/>
        <rect x="26" y="23" width="10.5" height="6.5" rx="2" fill="#090d16" stroke="#f472b6" stroke-width="1.4"/>
        <path d="M22 25.5h4" stroke="#e2e8f0" stroke-width="1.5"/><path d="M14 24.8l2.5 3M28.5 24.8l2.5 3" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round"/>
        <path d="M39 10v7a2.2 2.2 0 1 1-1.5-2V11l4-1v5.5a2.2 2.2 0 1 1-1.5-2V9l-1 1Z" fill="#c8f538"/>
      </svg>`;
    case 'act-delivery':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <rect x="9" y="16" width="30" height="23" rx="4" fill="#d99a5b" stroke="#6b3e17" stroke-width="1.6"/>
        <path d="M9 22.5h30" stroke="#9a5c22" stroke-width="1.4"/>
        <rect x="20.5" y="16" width="7" height="10" fill="#fde68a" stroke="#92400e" stroke-width="1.1"/>
        <rect x="13.5" y="26.5" width="11" height="7" rx="1.5" fill="#fff7ed" stroke="#b45309" stroke-width="1"/>
        <circle cx="34" cy="14" r="7" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.4"/>
        <path d="M31 14l2.1 2.2 4.1-4.3" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    case 'act-gift':
      return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
        <path d="M15 25 7.5 18.5l2.2 6.5-2.2 6.5L15 25Z" fill="#d97706" stroke="#78350f" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M14 25c6-8.2 18.5-8.2 25.5 0-7 8.2-19.5 8.2-25.5 0Z" fill="#fbbf24" stroke="#78350f" stroke-width="1.5" stroke-linejoin="round"/>
        <circle cx="32.5" cy="23.8" r="1.5" fill="#1c1917"/>
        <path d="M23 21v8M27 21.5v7" stroke="#92400e" stroke-width="1.25" stroke-linecap="round"/>
        <path d="M15.5 25l-3.5-4.5 3.8 1.2L19 19l-1.5 4.8L15.5 25Zm0 0l-3 4.8 3.6-1.5 2.9 2.5-1.4-4.6L15.5 25Z" fill="#f43f5e" stroke="#881337" stroke-width="1" stroke-linejoin="round"/>
        <path d="M36 11l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5Z" fill="#fde047"/>
        <path d="M24 14c-1.5-2-4.2-1.8-4.5.4-.3 2 4.5 4.8 4.5 4.8s4.8-2.8 4.5-4.8c-.3-2.2-3-2.4-4.5-.4Z" fill="#fb7185"/>
      </svg>`;

    default:
      if (category === 'critter') {
        return `<svg viewBox="0 0 48 48" width="40" height="40" fill="none">
          <path d="M24 24c-4-9-13-11-15-4s5 9 15 4Zm0 0c4-9 13-11 15-4s-5 9-15 4Zm0 0c-3 6-9 9-11 5s4-7 11-5Zm0 0c3 6 9 9 11 5s-4-7-11-5Z" fill="#a3e635" fill-opacity="0.28" stroke="#84cc16" stroke-width="1.5"/>
          <line x1="24" y1="15" x2="24" y2="33" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round"/>
        </svg>`;
      }
      return UI_ICONS.brand;
  }
}
