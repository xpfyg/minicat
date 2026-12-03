use serde::{Deserialize, Serialize};
use std::collections::{HashSet, VecDeque};
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

pub const DAILY_HALF_THRESHOLD: u64 = 30_000;
pub const DAILY_CAP: u64 = 30_000;
pub const DAILY_WORK_COIN_CAP: u64 = 2_000;
pub const STARTER_COINS: u64 = 300;
pub const PET_DAILY_BONUS_COINS: u64 = 50;
pub const POSTER_DAILY_BONUS_COINS: u64 = 200;
const POINTS_PER_COIN: u32 = 15_000;
const BASE_POINTS_PER_INPUT: u32 = 1_000;
const HALF_POINTS_PER_INPUT: u32 = 500;
const INPUTS_PER_XP: u32 = 50;
const DAILY_INTERACT_XP_CAP: u32 = 120;
const MAX_CPS_LIMIT: u32 = 22;
const WALLET_PEPPER: &str = "minicat-paw-economy-v1";

#[derive(Debug, Clone, Copy)]
pub struct ShopItemRule {
    pub id: &'static str,
    pub kind: &'static str,
    pub price: u64,
}

pub const SHOP_CATALOG: &[ShopItemRule] = &[
    // Head accessories (starter 300-600 | rare 980-1580 | epic 2400-3500 | legendary 5600-6800)
    ShopItemRule { id: "acc-egg", kind: "accessory", price: 300 },
    ShopItemRule { id: "acc-sprout", kind: "accessory", price: 420 },
    ShopItemRule { id: "acc-hairclip-hr", kind: "accessory", price: 520 },
    ShopItemRule { id: "acc-cap", kind: "accessory", price: 600 },
    ShopItemRule { id: "acc-headset", kind: "accessory", price: 980 },
    ShopItemRule { id: "acc-beret", kind: "accessory", price: 1080 },
    ShopItemRule { id: "acc-battery-low", kind: "accessory", price: 1120 },
    ShopItemRule { id: "acc-glasses-gold", kind: "accessory", price: 1180 },
    ShopItemRule { id: "acc-nurse", kind: "accessory", price: 1280 },
    ShopItemRule { id: "acc-grad", kind: "accessory", price: 1380 },
    ShopItemRule { id: "acc-chef", kind: "accessory", price: 1480 },
    ShopItemRule { id: "acc-judge", kind: "accessory", price: 1580 },
    ShopItemRule { id: "acc-aviator", kind: "accessory", price: 2400 },
    ShopItemRule { id: "acc-loading", kind: "accessory", price: 2600 },
    ShopItemRule { id: "acc-pilot", kind: "accessory", price: 2800 },
    ShopItemRule { id: "acc-crown", kind: "accessory", price: 3500 },
    ShopItemRule { id: "acc-witch", kind: "accessory", price: 5600 },
    ShopItemRule { id: "acc-halo", kind: "accessory", price: 6800 },
    // Neckwear (starter 320-580 | rare 960-1580 | epic 2300-3300 | legendary 5200)
    ShopItemRule { id: "neck-bell", kind: "neckwear", price: 320 },
    ShopItemRule { id: "neck-bandana", kind: "neckwear", price: 450 },
    ShopItemRule { id: "neck-lanyard", kind: "neckwear", price: 520 },
    ShopItemRule { id: "neck-badge-ali", kind: "neckwear", price: 560 },
    ShopItemRule { id: "neck-whistle", kind: "neckwear", price: 580 },
    ShopItemRule { id: "neck-bowtie", kind: "neckwear", price: 960 },
    ShopItemRule { id: "neck-badge-tencent", kind: "neckwear", price: 980 },
    ShopItemRule { id: "neck-chef-scarf", kind: "neckwear", price: 1050 },
    ShopItemRule { id: "neck-badge-meituan", kind: "neckwear", price: 1060 },
    ShopItemRule { id: "neck-teacher-collar", kind: "neckwear", price: 1120 },
    ShopItemRule { id: "neck-badge-xhs", kind: "neckwear", price: 1160 },
    ShopItemRule { id: "neck-silk-scarf", kind: "neckwear", price: 1200 },
    ShopItemRule { id: "neck-badge-baidu", kind: "neckwear", price: 1240 },
    ShopItemRule { id: "neck-tie", kind: "neckwear", price: 1280 },
    ShopItemRule { id: "neck-mic-lavalier", kind: "neckwear", price: 1380 },
    ShopItemRule { id: "neck-suit-lapel", kind: "neckwear", price: 1480 },
    ShopItemRule { id: "neck-stethoscope", kind: "neckwear", price: 1580 },
    ShopItemRule { id: "neck-flower", kind: "neckwear", price: 2300 },
    ShopItemRule { id: "neck-badge-wechat", kind: "neckwear", price: 2500 },
    ShopItemRule { id: "neck-scarf", kind: "neckwear", price: 2600 },
    ShopItemRule { id: "neck-pilot-scarf", kind: "neckwear", price: 2900 },
    ShopItemRule { id: "neck-camera", kind: "neckwear", price: 3300 },
    ShopItemRule { id: "neck-pearl", kind: "neckwear", price: 5200 },
    ShopItemRule { id: "neck-badge-legend", kind: "neckwear", price: 5200 },
    // Desk props (starter 280-620 | rare 960-1480 | epic 2400-3200 | legendary 5200-5800)
    ShopItemRule { id: "prop-ticker", kind: "prop", price: 280 },
    ShopItemRule { id: "prop-calendar", kind: "prop", price: 420 },
    ShopItemRule { id: "prop-sticky", kind: "prop", price: 480 },
    ShopItemRule { id: "prop-mug", kind: "prop", price: 560 },
    ShopItemRule { id: "prop-coffee", kind: "prop", price: 620 },
    ShopItemRule { id: "prop-resume", kind: "prop", price: 960 },
    ShopItemRule { id: "prop-offwork", kind: "prop", price: 1020 },
    ShopItemRule { id: "prop-boba", kind: "prop", price: 1080 },
    ShopItemRule { id: "prop-thermos", kind: "prop", price: 1150 },
    ShopItemRule { id: "prop-blackboard", kind: "prop", price: 1180 },
    ShopItemRule { id: "prop-plant", kind: "prop", price: 1280 },
    ShopItemRule { id: "prop-bell", kind: "prop", price: 1380 },
    ShopItemRule { id: "prop-books", kind: "prop", price: 1480 },
    ShopItemRule { id: "prop-hourglass", kind: "prop", price: 2400 },
    ShopItemRule { id: "prop-monitor", kind: "prop", price: 2800 },
    ShopItemRule { id: "prop-lamp", kind: "prop", price: 3200 },
    ShopItemRule { id: "prop-vinyl", kind: "prop", price: 5200 },
    ShopItemRule { id: "prop-trophy", kind: "prop", price: 5800 },
    // Keyboard & mouse themes (rare 1280-1480 | epic 2600-3400 | legendary 5600-6200)
    ShopItemRule { id: "desk-ice", kind: "keyboard", price: 1280 },
    ShopItemRule { id: "desk-wood", kind: "keyboard", price: 1480 },
    ShopItemRule { id: "desk-lavender", kind: "keyboard", price: 2600 },
    ShopItemRule { id: "desk-citrus", kind: "keyboard", price: 2900 },
    ShopItemRule { id: "desk-emerald", kind: "keyboard", price: 3400 },
    ShopItemRule { id: "desk-lava", kind: "keyboard", price: 5600 },
    ShopItemRule { id: "desk-aurora", kind: "keyboard", price: 6200 },
    // Cursor-near flying critter skins (starter 520-650 | rare 1280 | epic 2400-3200 | legendary 5200-5500)
    ShopItemRule { id: "critter-paperplane", kind: "critter", price: 520 },
    ShopItemRule { id: "critter-laser", kind: "critter", price: 650 },
    ShopItemRule { id: "critter-ghost", kind: "critter", price: 1280 },
    ShopItemRule { id: "critter-sword", kind: "critter", price: 2400 },
    ShopItemRule { id: "critter-fish", kind: "critter", price: 3200 },
    ShopItemRule { id: "critter-ufo", kind: "critter", price: 5200 },
    ShopItemRule { id: "critter-star", kind: "critter", price: 5500 },
    // Typing sounds (rare 1180 | epic 2400 | legendary 5000)
    ShopItemRule { id: "snd-blue", kind: "sound", price: 1180 },
    ShopItemRule { id: "snd-mahjong", kind: "sound", price: 2400 },
    ShopItemRule { id: "snd-wooden-fish", kind: "sound", price: 5000 },
];

pub const INTIMACY_LEVELS: &[(u8, &str, u64)] = &[
    (1, "初识铲屎官", 0),
    (2, "熟悉肉垫", 100),
    (3, "贴心小棉袄", 300),
    (4, "呼噜粘人精", 700),
    (5, "灵魂伴侣", 1300),
    (6, "命定猫主子", 2200),
    (7, "天选纸箱王", 3600),
];

pub fn intimacy_info(xp: u64) -> (u8, &'static str, u64, Option<u64>) {
    let mut idx = 0;
    for (i, &(_, _, req)) in INTIMACY_LEVELS.iter().enumerate() {
        if xp >= req {
            idx = i;
        }
    }
    let (lvl, title, floor) = INTIMACY_LEVELS[idx];
    let next = INTIMACY_LEVELS.get(idx + 1).map(|&(_, _, req)| req);
    (lvl, title, floor, next)
}

pub fn find_shop_item(id: &str) -> Option<&'static ShopItemRule> {
    SHOP_CATALOG.iter().find(|r| r.id == id)
}

pub fn is_shop_skin(id: &str) -> bool {
    find_shop_item(id).is_some_and(|r| r.kind == "skin")
}

pub fn wallet_path() -> PathBuf {
    crate::config::app_data_dir().join("wallet.json")
}

/// Converts UNIX days since 1970-01-01 to (year, month, day) via Howard Hinnant's algorithm.
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    (year, m as u32, d as u32)
}

pub fn today_ymd_utc8() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let days = ((secs + 8 * 3600) / 86_400) as i64;
    let (y, m, d) = civil_from_days(days);
    format!("{:04}-{:02}-{:02}", y, m, d)
}

fn hash_payload(payload: &str) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for &b in payload.as_bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    h ^= h >> 30;
    h = h.wrapping_mul(0xbf58_476d_1ce4_e5b9);
    h ^= h >> 27;
    h = h.wrapping_mul(0x94d0_49bb_1331_11eb);
    h ^= h >> 31;
    format!("{:016x}", h)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WalletDisk {
    coins: u64,
    lifetime_keys: u64,
    lifetime_clicks: u64,
    today_date: String,
    today_inputs: u64,
    today_coins_earned: u64,
    progress_points: u32,
    pet_reward_date: String,
    #[serde(default)]
    poster_reward_date: String,
    #[serde(default)]
    owned_items: Vec<String>,
    #[serde(default)]
    intimacy_xp: u64,
    #[serde(default)]
    input_xp_progress: u32,
    #[serde(default)]
    today_interact_xp: u32,
    #[serde(default)]
    sig: String,
}

impl WalletDisk {
    fn new_default(today: String) -> Self {
        let mut w = Self {
            coins: STARTER_COINS,
            lifetime_keys: 0,
            lifetime_clicks: 0,
            today_date: today,
            today_inputs: 0,
            today_coins_earned: 0,
            progress_points: 0,
            pet_reward_date: String::new(),
            poster_reward_date: String::new(),
            owned_items: Vec::new(),
            intimacy_xp: 0,
            input_xp_progress: 0,
            today_interact_xp: 0,
            sig: String::new(),
        };
        w.sig = w.compute_sig();
        w
    }

    fn canonical_v1_prefix(&self) -> String {
        let mut owned = self.owned_items.clone();
        owned.sort();
        owned.dedup();
        format!(
            "{}|{}|{}|{}|{}|{}|{}|{}|{}|{}",
            WALLET_PEPPER,
            self.coins,
            self.lifetime_keys,
            self.lifetime_clicks,
            self.today_date,
            self.today_inputs,
            self.today_coins_earned,
            self.progress_points,
            self.pet_reward_date,
            owned.join(","),
        )
    }

    fn canonical_v2_prefix(&self) -> String {
        format!(
            "{}|{}|{}|{}",
            self.canonical_v1_prefix(),
            self.intimacy_xp,
            self.input_xp_progress,
            self.today_interact_xp,
        )
    }

    fn compute_sig_v1(&self) -> String {
        hash_payload(&self.canonical_v1_prefix())
    }

    fn compute_sig_v2(&self) -> String {
        hash_payload(&self.canonical_v2_prefix())
    }

    fn compute_sig(&self) -> String {
        let payload = format!("{}|{}", self.canonical_v2_prefix(), self.poster_reward_date);
        hash_payload(&payload)
    }

    fn verify_sig(&self) -> bool {
        if self.sig.is_empty() {
            return false;
        }
        if self.sig == self.compute_sig() {
            return true;
        }
        if self.poster_reward_date.is_empty() && self.sig == self.compute_sig_v2() {
            return true;
        }
        self.poster_reward_date.is_empty()
            && self.intimacy_xp == 0
            && self.input_xp_progress == 0
            && self.today_interact_xp == 0
            && self.sig == self.compute_sig_v1()
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletSnapshot {
    pub coins: u64,
    pub lifetime_keys: u64,
    pub lifetime_clicks: u64,
    pub today_date: String,
    pub today_inputs: u64,
    pub today_coins_earned: u64,
    pub today_work_coins: u64,
    pub daily_work_coin_cap: u64,
    pub daily_cap: u64,
    pub daily_half_threshold: u64,
    pub next_coin_progress: f64,
    pub inputs_to_next_coin: u32,
    pub flow_multiplier: f64,
    pub flow_minutes: u32,
    pub pet_bonus_claimed_today: bool,
    pub poster_bonus_claimed_today: bool,
    pub owned_items: Vec<String>,
    pub just_earned: u64,
    pub bonus_reason: Option<String>,
    pub daily_cap_just_reached: bool,
    pub intimacy_xp: u64,
    pub intimacy_level: u8,
    pub intimacy_title: String,
    pub intimacy_floor_xp: u64,
    pub intimacy_next_xp: Option<u64>,
    pub just_gained_xp: u32,
    pub level_up_to: Option<u8>,
}

struct EconomyCore {
    wallet: WalletDisk,
    dirty: bool,
    last_save: Instant,
    last_ui_emit: Instant,
    daily_cap_notified: bool,

    // CPS burst filter
    sec_window_start: Instant,
    sec_count: u32,

    // Fixed-interval macro filter
    last_input_at: Option<Instant>,
    recent_intervals_us: VecDeque<u64>,
    macro_cooldown_until: Option<Instant>,

    // Focus flow multiplier tracking
    last_flow_input_at: Option<Instant>,
    flow_active_secs: f64,

    // Interaction XP cooldowns
    last_pet_xp_at: Option<Instant>,
    last_critter_xp_at: Option<Instant>,

    // Bounded idempotency cache for cross-device remote sync events
    remote_seen_ids: VecDeque<String>,
    remote_seen_set: HashSet<String>,
}

impl EconomyCore {
    fn today_work_coins_of(w: &WalletDisk) -> u64 {
        let mut bonus = 0u64;
        if w.pet_reward_date == w.today_date {
            bonus += PET_DAILY_BONUS_COINS;
        }
        if w.poster_reward_date == w.today_date {
            bonus += POSTER_DAILY_BONUS_COINS;
        }
        w.today_coins_earned
            .saturating_sub(bonus)
            .min(DAILY_WORK_COIN_CAP)
    }

    fn today_work_coins(&self) -> u64 {
        Self::today_work_coins_of(&self.wallet)
    }

    fn is_at_daily_cap(&self) -> bool {
        self.today_work_coins() >= DAILY_WORK_COIN_CAP || self.wallet.today_inputs >= DAILY_CAP
    }

    fn new(wallet: WalletDisk, now: Instant) -> Self {
        let cap_reached =
            Self::today_work_coins_of(&wallet) >= DAILY_WORK_COIN_CAP || wallet.today_inputs >= DAILY_CAP;
        Self {
            wallet,
            dirty: false,
            last_save: now,
            last_ui_emit: now - Duration::from_secs(10),
            daily_cap_notified: cap_reached,
            sec_window_start: now,
            sec_count: 0,
            last_input_at: None,
            recent_intervals_us: VecDeque::with_capacity(32),
            macro_cooldown_until: None,
            last_flow_input_at: None,
            flow_active_secs: 0.0,
            last_pet_xp_at: None,
            last_critter_xp_at: None,
            remote_seen_ids: VecDeque::with_capacity(512),
            remote_seen_set: HashSet::with_capacity(512),
        }
    }

    fn ensure_day(&mut self, today: &str) {
        if self.wallet.today_date != today {
            self.wallet.today_date = today.to_string();
            self.wallet.today_inputs = 0;
            self.wallet.today_coins_earned = 0;
            self.wallet.today_interact_xp = 0;
            self.daily_cap_notified = false;
            self.dirty = true;
        }
    }

    fn current_flow_multiplier(&self, now: Instant) -> f64 {
        let active = if self
            .last_flow_input_at
            .is_some_and(|t| now.duration_since(t) <= Duration::from_secs(90))
        {
            self.flow_active_secs
        } else {
            0.0
        };
        if active >= 900.0 {
            1.5
        } else if active >= 300.0 {
            1.2
        } else {
            1.0
        }
    }

    fn current_flow_minutes(&self, now: Instant) -> u32 {
        if self
            .last_flow_input_at
            .is_some_and(|t| now.duration_since(t) <= Duration::from_secs(90))
        {
            (self.flow_active_secs / 60.0).floor() as u32
        } else {
            0
        }
    }

    fn add_xp(&mut self, amount: u32) -> (u32, Option<u8>) {
        if amount == 0 {
            return (0, None);
        }
        let (prev_lvl, _, _, _) = intimacy_info(self.wallet.intimacy_xp);
        self.wallet.intimacy_xp = self.wallet.intimacy_xp.saturating_add(amount as u64);
        let (next_lvl, _, _, _) = intimacy_info(self.wallet.intimacy_xp);
        self.dirty = true;
        let level_up = if next_lvl > prev_lvl {
            Some(next_lvl)
        } else {
            None
        };
        (amount, level_up)
    }

    fn snapshot_with(
        &self,
        now: Instant,
        just_earned: u64,
        bonus_reason: Option<String>,
        daily_cap_just_reached: bool,
        just_gained_xp: u32,
        level_up_to: Option<u8>,
    ) -> WalletSnapshot {
        let mult = self.current_flow_multiplier(now);
        let (intimacy_level, intimacy_title, intimacy_floor_xp, intimacy_next_xp) =
            intimacy_info(self.wallet.intimacy_xp);
        let bond_mult = if intimacy_level >= 6 { 1.2 } else { 1.0 };

        let at_cap = self.is_at_daily_cap();
        let base_pts: u32 = if at_cap {
            0
        } else if self.wallet.today_inputs < DAILY_HALF_THRESHOLD {
            BASE_POINTS_PER_INPUT
        } else if self.wallet.today_inputs < DAILY_CAP {
            HALF_POINTS_PER_INPUT
        } else {
            0
        };
        let inputs_to_next_coin = if base_pts == 0 {
            0
        } else {
            let step = ((base_pts as f64) * mult * bond_mult).round().max(1.0) as u32;
            let rem = POINTS_PER_COIN.saturating_sub(self.wallet.progress_points);
            rem.div_ceil(step).max(1)
        };
        let today_work_coins = if at_cap {
            DAILY_WORK_COIN_CAP
        } else {
            self.today_work_coins()
        };
        WalletSnapshot {
            coins: self.wallet.coins,
            lifetime_keys: self.wallet.lifetime_keys,
            lifetime_clicks: self.wallet.lifetime_clicks,
            today_date: self.wallet.today_date.clone(),
            today_inputs: self.wallet.today_inputs,
            today_coins_earned: self.wallet.today_coins_earned,
            today_work_coins,
            daily_work_coin_cap: DAILY_WORK_COIN_CAP,
            daily_cap: DAILY_CAP,
            daily_half_threshold: DAILY_HALF_THRESHOLD,
            next_coin_progress: if at_cap {
                0.0
            } else {
                (self.wallet.progress_points as f64 / POINTS_PER_COIN as f64).clamp(0.0, 1.0)
            },
            inputs_to_next_coin,
            flow_multiplier: mult,
            flow_minutes: self.current_flow_minutes(now),
            pet_bonus_claimed_today: self.wallet.pet_reward_date == self.wallet.today_date,
            poster_bonus_claimed_today: self.wallet.poster_reward_date == self.wallet.today_date,
            owned_items: self.wallet.owned_items.clone(),
            just_earned,
            bonus_reason,
            daily_cap_just_reached,
            intimacy_xp: self.wallet.intimacy_xp,
            intimacy_level,
            intimacy_title: intimacy_title.to_string(),
            intimacy_floor_xp,
            intimacy_next_xp,
            just_gained_xp,
            level_up_to,
        }
    }

    /// Records a single non-repeat keyboard or mouse input.
    /// Returns `(minted_coins, cap_just_reached, gained_xp, level_up_to, save_now)` or `None` if filtered.
    fn record_input(
        &mut self,
        is_key: bool,
        now: Instant,
        today: &str,
    ) -> Option<(u64, bool, u32, Option<u8>, bool)> {
        self.ensure_day(today);

        // 1) Fixed-interval macro / auto-clicker cooldown
        if let Some(until) = self.macro_cooldown_until {
            if now < until {
                return None;
            }
            self.macro_cooldown_until = None;
        }

        // 2) CPS > 22/sec burst clamp
        if now.duration_since(self.sec_window_start) >= Duration::from_secs(1) {
            self.sec_window_start = now;
            self.sec_count = 0;
        }
        self.sec_count = self.sec_count.saturating_add(1);
        if self.sec_count > MAX_CPS_LIMIT {
            return None;
        }

        // 3) Fixed-interval entropy check
        if let Some(prev) = self.last_input_at {
            let dt_us = now.duration_since(prev).as_micros() as u64;
            if dt_us >= 1_500_000 {
                self.recent_intervals_us.clear();
            } else if dt_us < 500_000 {
                if self.recent_intervals_us.len() >= 32 {
                    self.recent_intervals_us.pop_front();
                }
                self.recent_intervals_us.push_back(dt_us);
                if self.recent_intervals_us.len() == 32 {
                    let n = self.recent_intervals_us.len() as f64;
                    let mean = self.recent_intervals_us.iter().map(|&v| v as f64).sum::<f64>() / n;
                    let var = self
                        .recent_intervals_us
                        .iter()
                        .map(|&v| {
                            let d = v as f64 - mean;
                            d * d
                        })
                        .sum::<f64>()
                        / n;
                    if mean < 250_000.0 && var < 4_000_000.0 {
                        self.macro_cooldown_until = Some(now + Duration::from_secs(60));
                        self.recent_intervals_us.clear();
                        return None;
                    }
                }
            }
        }
        self.last_input_at = Some(now);

        // 4) Focus flow accumulator (continuous work with <= 90s pauses)
        if let Some(prev_flow) = self.last_flow_input_at {
            let gap = now.duration_since(prev_flow).as_secs_f64();
            if gap <= 90.0 {
                self.flow_active_secs += gap;
            } else {
                self.flow_active_secs = 0.0;
            }
        }
        self.last_flow_input_at = Some(now);
        let mult = self.current_flow_multiplier(now);
        let (lvl, _, _, _) = intimacy_info(self.wallet.intimacy_xp);
        let bond_mult = if lvl >= 6 { 1.2 } else { 1.0 };

        // 5) Lifetime & daily counters + tiered coin minting
        if is_key {
            self.wallet.lifetime_keys = self.wallet.lifetime_keys.saturating_add(1);
        } else {
            self.wallet.lifetime_clicks = self.wallet.lifetime_clicks.saturating_add(1);
        }

        let work_before = self.today_work_coins();
        let base_pts: u32 = if work_before >= DAILY_WORK_COIN_CAP {
            0
        } else if self.wallet.today_inputs < DAILY_HALF_THRESHOLD {
            BASE_POINTS_PER_INPUT
        } else if self.wallet.today_inputs < DAILY_CAP {
            HALF_POINTS_PER_INPUT
        } else {
            0
        };
        self.wallet.today_inputs = self.wallet.today_inputs.saturating_add(1);

        let mut minted: u64 = 0;
        if base_pts > 0 {
            let added = ((base_pts as f64) * mult * bond_mult).round() as u32;
            self.wallet.progress_points = self.wallet.progress_points.saturating_add(added);
            let raw_minted = (self.wallet.progress_points / POINTS_PER_COIN) as u64;
            self.wallet.progress_points %= POINTS_PER_COIN;
            let room = DAILY_WORK_COIN_CAP.saturating_sub(work_before);
            minted = raw_minted.min(room);
            if work_before.saturating_add(minted) >= DAILY_WORK_COIN_CAP {
                self.wallet.progress_points = 0;
            }
            if minted > 0 {
                self.wallet.coins = self.wallet.coins.saturating_add(minted);
                self.wallet.today_coins_earned =
                    self.wallet.today_coins_earned.saturating_add(minted);
            }
        }

        // 6) Every 50 valid inputs earns +1 Intimacy XP
        self.wallet.input_xp_progress = self.wallet.input_xp_progress.saturating_add(1);
        let mut gained_xp = 0u32;
        let mut level_up_to = None;
        if self.wallet.input_xp_progress >= INPUTS_PER_XP {
            let earned_xp = self.wallet.input_xp_progress / INPUTS_PER_XP;
            self.wallet.input_xp_progress %= INPUTS_PER_XP;
            let (gx, lu) = self.add_xp(earned_xp);
            gained_xp = gx;
            level_up_to = lu;
        }

        let mut cap_just_reached = false;
        if self.is_at_daily_cap() && !self.daily_cap_notified {
            self.daily_cap_notified = true;
            cap_just_reached = true;
        }

        self.dirty = true;
        let save_now = (minted > 0 && now.duration_since(self.last_save) >= Duration::from_secs(5))
            || cap_just_reached
            || level_up_to.is_some()
            || now.duration_since(self.last_save) >= Duration::from_secs(25);
        Some((minted, cap_just_reached, gained_xp, level_up_to, save_now))
    }

    fn claim_pet_bonus(&mut self, today: &str) -> Option<u64> {
        self.ensure_day(today);
        if self.wallet.pet_reward_date == today {
            return None;
        }
        self.wallet.pet_reward_date = today.to_string();
        self.wallet.coins = self.wallet.coins.saturating_add(PET_DAILY_BONUS_COINS);
        self.wallet.today_coins_earned = self
            .wallet
            .today_coins_earned
            .saturating_add(PET_DAILY_BONUS_COINS);
        self.dirty = true;
        Some(PET_DAILY_BONUS_COINS)
    }

    fn claim_poster_bonus(&mut self, today: &str) -> Option<u64> {
        self.ensure_day(today);
        if self.wallet.poster_reward_date == today {
            return None;
        }
        self.wallet.poster_reward_date = today.to_string();
        self.wallet.coins = self.wallet.coins.saturating_add(POSTER_DAILY_BONUS_COINS);
        self.wallet.today_coins_earned = self
            .wallet
            .today_coins_earned
            .saturating_add(POSTER_DAILY_BONUS_COINS);
        self.dirty = true;
        Some(POSTER_DAILY_BONUS_COINS)
    }

    fn record_interaction(
        &mut self,
        kind: &str,
        now: Instant,
        today: &str,
    ) -> Option<(u64, Option<String>, u32, Option<u8>)> {
        self.ensure_day(today);
        let mut coins_earned = 0u64;
        let mut reason: Option<String> = None;
        let mut xp_delta = 0u32;

        match kind {
            "pet" => {
                if let Some(c) = self.claim_pet_bonus(today) {
                    coins_earned = c;
                    reason = Some(format!("摸头呼噜奖励 +{} 小鱼干", c));
                }
                let cd_ok = self
                    .last_pet_xp_at
                    .is_none_or(|t| now.duration_since(t) >= Duration::from_secs(35));
                if cd_ok && self.wallet.today_interact_xp < DAILY_INTERACT_XP_CAP {
                    self.last_pet_xp_at = Some(now);
                    xp_delta = 5.min(DAILY_INTERACT_XP_CAP - self.wallet.today_interact_xp);
                }
            }
            "critter" => {
                let cd_ok = self
                    .last_critter_xp_at
                    .is_none_or(|t| now.duration_since(t) >= Duration::from_secs(45));
                if cd_ok && self.wallet.today_interact_xp < DAILY_INTERACT_XP_CAP {
                    self.last_critter_xp_at = Some(now);
                    xp_delta = 3.min(DAILY_INTERACT_XP_CAP - self.wallet.today_interact_xp);
                }
            }
            _ => return None,
        }

        if coins_earned == 0 && xp_delta == 0 {
            return None;
        }
        self.wallet.today_interact_xp = self.wallet.today_interact_xp.saturating_add(xp_delta);
        let (gx, lu) = self.add_xp(xp_delta);
        self.dirty = true;
        Some((coins_earned, reason, gx, lu))
    }

    fn purchase_item(
        &mut self,
        item_id: &str,
        today: &str,
    ) -> Result<(&'static ShopItemRule, u32, Option<u8>), String> {
        self.ensure_day(today);
        let rule = find_shop_item(item_id).ok_or_else(|| format!("未知商品: {}", item_id))?;
        if self.wallet.owned_items.iter().any(|x| x == rule.id) {
            return Err("你已经拥有该物品啦".to_string());
        }
        if self.wallet.coins < rule.price {
            return Err(format!(
                "小鱼干不足（当前 {} 条，需要 {} 条）",
                self.wallet.coins, rule.price
            ));
        }
        self.wallet.coins -= rule.price;
        self.wallet.owned_items.push(rule.id.to_string());
        let (gx, lu) = self.add_xp(25);
        self.dirty = true;
        Ok((rule, gx, lu))
    }

    fn apply_remote_delta(
        &mut self,
        source_device: &str,
        event_id: &str,
        keystrokes_delta: u32,
        coins_delta: u32,
        intimacy_xp_delta: u32,
        _now: Instant,
        today: &str,
    ) -> Option<(u64, u32, Option<u8>, bool)> {
        let dev = source_device.trim();
        let ev = event_id.trim();
        if dev.is_empty() || ev.is_empty() {
            return None;
        }
        let dedup_key = format!("{}:{}", dev, ev);
        if self.remote_seen_set.contains(&dedup_key) {
            return None;
        }
        if self.remote_seen_ids.len() >= 512 {
            if let Some(old) = self.remote_seen_ids.pop_front() {
                self.remote_seen_set.remove(&old);
            }
        }
        self.remote_seen_ids.push_back(dedup_key.clone());
        self.remote_seen_set.insert(dedup_key);

        let ks = (keystrokes_delta as u64).min(500);
        let coins_req = (coins_delta as u64).min(100);
        let xp_req = intimacy_xp_delta.min(50);
        if ks == 0 && coins_req == 0 && xp_req == 0 {
            return None;
        }

        self.ensure_day(today);

        self.wallet.lifetime_keys = self.wallet.lifetime_keys.saturating_add(ks);
        self.wallet.today_inputs = self.wallet.today_inputs.saturating_add(ks).min(DAILY_CAP);

        let work_room = DAILY_WORK_COIN_CAP.saturating_sub(self.today_work_coins());
        let minted = coins_req.min(work_room);
        if minted > 0 {
            self.wallet.coins = self.wallet.coins.saturating_add(minted);
            self.wallet.today_coins_earned = self.wallet.today_coins_earned.saturating_add(minted);
        }

        let (gx, lu) = self.add_xp(xp_req);

        let mut cap_just_reached = false;
        if self.is_at_daily_cap() && !self.daily_cap_notified {
            self.daily_cap_notified = true;
            cap_just_reached = true;
        }

        self.dirty = true;
        Some((minted, gx, lu, cap_just_reached))
    }
}

fn load_wallet_from_disk() -> WalletDisk {
    let today = today_ymd_utc8();
    let path = wallet_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut parsed) = serde_json::from_str::<WalletDisk>(&raw) {
            if parsed.verify_sig() {
                parsed.owned_items.retain(|id| find_shop_item(id).is_some());
                parsed.owned_items.sort();
                parsed.owned_items.dedup();
                return parsed;
            }
        }
    }
    let fresh = WalletDisk::new_default(today);
    save_wallet_to_disk(&fresh);
    fresh
}

fn save_wallet_to_disk(wallet: &WalletDisk) {
    let mut signed = wallet.clone();
    signed.sig = signed.compute_sig();
    let path = wallet_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(&signed) {
        let _ = fs::write(path, json);
    }
}

static ECONOMY: OnceLock<Mutex<EconomyCore>> = OnceLock::new();

fn core() -> &'static Mutex<EconomyCore> {
    ECONOMY.get_or_init(|| {
        let wallet = load_wallet_from_disk();
        Mutex::new(EconomyCore::new(wallet, Instant::now()))
    })
}

pub fn init() {
    let _ = core();
}

pub fn flush() {
    if let Some(m) = ECONOMY.get() {
        if let Ok(mut guard) = m.lock() {
            if guard.dirty {
                save_wallet_to_disk(&guard.wallet);
                guard.dirty = false;
                guard.last_save = Instant::now();
            }
        }
    }
}

pub fn is_item_owned(id: &str) -> bool {
    let guard = core().lock().unwrap();
    guard.wallet.owned_items.iter().any(|x| x == id)
}

pub fn get_wallet_snapshot() -> WalletSnapshot {
    let now = Instant::now();
    let today = today_ymd_utc8();
    let mut guard = core().lock().unwrap();
    guard.ensure_day(&today);
    guard.snapshot_with(now, 0, None, false, 0, None)
}

pub fn on_valid_input(app: &AppHandle, is_key: bool) {
    let now = Instant::now();
    let today = today_ymd_utc8();
    let snap_opt = {
        let mut guard = core().lock().unwrap();
        let Some((minted, cap_just_reached, gained_xp, level_up_to, save_now)) =
            guard.record_input(is_key, now, &today)
        else {
            return;
        };
        if save_now {
            save_wallet_to_disk(&guard.wallet);
            guard.dirty = false;
            guard.last_save = now;
        }
        let shop_open = app.get_webview_window("shop").is_some();
        let throttle_ok = now.duration_since(guard.last_ui_emit) >= Duration::from_millis(350);
        if minted > 0 || cap_just_reached || level_up_to.is_some() || (shop_open && throttle_ok) {
            guard.last_ui_emit = now;
            Some(guard.snapshot_with(
                now,
                minted,
                None,
                cap_just_reached,
                gained_xp,
                level_up_to,
            ))
        } else {
            None
        }
    };
    if let Some(snap) = snap_opt {
        let _ = app.emit("mini-wallet", snap);
    }
}

pub fn claim_pet_bonus() -> Option<WalletSnapshot> {
    let now = Instant::now();
    let today = today_ymd_utc8();
    let mut guard = core().lock().unwrap();
    let earned = guard.claim_pet_bonus(&today)?;
    save_wallet_to_disk(&guard.wallet);
    guard.dirty = false;
    guard.last_save = now;
    Some(guard.snapshot_with(
        now,
        earned,
        Some(format!("摸头呼噜奖励 +{} 小鱼干", earned)),
        false,
        0,
        None,
    ))
}

pub fn claim_poster_bonus() -> Option<WalletSnapshot> {
    let now = Instant::now();
    let today = today_ymd_utc8();
    let mut guard = core().lock().unwrap();
    let earned = guard.claim_poster_bonus(&today)?;
    save_wallet_to_disk(&guard.wallet);
    guard.dirty = false;
    guard.last_save = now;
    Some(guard.snapshot_with(
        now,
        earned,
        Some(format!("每日晒鱼干海报奖励 +{} 小鱼干", earned)),
        false,
        0,
        None,
    ))
}

pub fn record_interaction(kind: &str) -> Option<WalletSnapshot> {
    let now = Instant::now();
    let today = today_ymd_utc8();
    let mut guard = core().lock().unwrap();
    let (coins_earned, reason, gx, lu) = guard.record_interaction(kind, now, &today)?;
    save_wallet_to_disk(&guard.wallet);
    guard.dirty = false;
    guard.last_save = now;
    Some(guard.snapshot_with(now, coins_earned, reason, false, gx, lu))
}

pub fn purchase_item(item_id: &str) -> Result<(WalletSnapshot, &'static ShopItemRule), String> {
    let now = Instant::now();
    let today = today_ymd_utc8();
    let mut guard = core().lock().unwrap();
    let (rule, gx, lu) = guard.purchase_item(item_id, &today)?;
    save_wallet_to_disk(&guard.wallet);
    guard.dirty = false;
    guard.last_save = now;
    let snap = guard.snapshot_with(now, 0, None, false, gx, lu);
    Ok((snap, rule))
}

pub fn apply_remote_sync_delta(
    source_device: &str,
    event_id: &str,
    keystrokes_delta: u32,
    coins_delta: u32,
    intimacy_xp_delta: u32,
) -> Option<WalletSnapshot> {
    let now = Instant::now();
    let today = today_ymd_utc8();
    let mut guard = core().lock().unwrap();
    let (minted, gx, lu, cap_just_reached) = guard.apply_remote_delta(
        source_device,
        event_id,
        keystrokes_delta,
        coins_delta,
        intimacy_xp_delta,
        now,
        &today,
    )?;
    save_wallet_to_disk(&guard.wallet);
    guard.dirty = false;
    guard.last_save = now;
    Some(guard.snapshot_with(now, minted, None, cap_just_reached, gx, lu))
}

// ---------------------------------------------------------------------------
// Developer Vault Backdoor (65,536-round salted SHA-256 — zero plaintext in repo)
// ---------------------------------------------------------------------------

const DEV_VAULT_SALT: &[u8] = b"minicat::dev-vault::v1::";
const DEV_VAULT_DIGEST: [u8; 32] = [
    0x62, 0xcb, 0x93, 0x31, 0x46, 0x61, 0x2e, 0xd3,
    0x4f, 0x01, 0xb1, 0x6f, 0xbe, 0x37, 0x89, 0xa5,
    0xfc, 0x33, 0xeb, 0xb1, 0x35, 0xf9, 0xf8, 0x51,
    0x5e, 0x19, 0x4c, 0x48, 0x2a, 0x37, 0x94, 0x9e,
];

fn sha256_bytes(data: &[u8]) -> [u8; 32] {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];

    let bit_len = (data.len() as u64) * 8;
    let mut padded = Vec::with_capacity(((data.len() + 9 + 63) / 64) * 64);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = [0u8; 32];
    for (i, word) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

fn verify_dev_passcode(passcode: &str) -> bool {
    let trimmed = passcode.trim();
    if trimmed.is_empty() || trimmed.len() > 128 {
        return false;
    }
    let mut buf = Vec::with_capacity(DEV_VAULT_SALT.len() + trimmed.len());
    buf.extend_from_slice(DEV_VAULT_SALT);
    buf.extend_from_slice(trimmed.as_bytes());
    let mut digest = sha256_bytes(&buf);

    let mut round_buf = [0u8; DEV_VAULT_SALT.len() + 32];
    round_buf[..DEV_VAULT_SALT.len()].copy_from_slice(DEV_VAULT_SALT);
    for _ in 0..65_536 {
        round_buf[DEV_VAULT_SALT.len()..].copy_from_slice(&digest);
        digest = sha256_bytes(&round_buf);
    }

    let mut diff = 0u8;
    for i in 0..32 {
        diff |= digest[i] ^ DEV_VAULT_DIGEST[i];
    }
    diff == 0
}

fn apply_dev_action(core: &mut EconomyCore, action: &str, amount: u64, today: &str) -> Result<Option<String>, String> {
    core.ensure_day(today);
    match action {
        "verify" => Ok(None),
        "add_coins" => {
            let add = amount.clamp(1, 10_000_000);
            core.wallet.coins = core.wallet.coins.saturating_add(add).min(99_999_999);
            core.dirty = true;
            Ok(Some(format!("已发放 +{} 小鱼干", add)))
        }
        "set_coins" => {
            let target = amount.min(99_999_999);
            core.wallet.coins = target;
            core.dirty = true;
            Ok(Some(format!("小鱼干余额已设为 {}", target)))
        }
        "max_intimacy" => {
            core.wallet.intimacy_xp = 3_800;
            core.dirty = true;
            Ok(Some("已解锁满级默契 Lv.7（全部专属动作可用）".to_string()))
        }
        "reset_intimacy" => {
            core.wallet.intimacy_xp = 0;
            core.wallet.input_xp_progress = 0;
            core.wallet.today_interact_xp = 0;
            core.dirty = true;
            Ok(Some("已重置默契至 Lv.1".to_string()))
        }
        "trigger_strike" => {
            core.wallet.today_inputs = DAILY_CAP;
            if core.wallet.today_coins_earned < DAILY_WORK_COIN_CAP {
                core.wallet.today_coins_earned = DAILY_WORK_COIN_CAP;
            }
            core.wallet.progress_points = 0;
            core.daily_cap_notified = true;
            core.dirty = true;
            Ok(Some("已模拟今日挣满 2,000 条并触发猫咪罢工".to_string()))
        }
        "reset_daily" => {
            core.wallet.today_inputs = 0;
            core.wallet.today_coins_earned = 0;
            core.wallet.progress_points = 0;
            core.wallet.pet_reward_date.clear();
            core.wallet.poster_reward_date.clear();
            core.wallet.today_interact_xp = 0;
            core.daily_cap_notified = false;
            core.dirty = true;
            Ok(Some("已清空今日额度与每日任务领取状态".to_string()))
        }
        _ => Err(format!("未知调试指令: {}", action)),
    }
}

pub fn dev_vault_exec(passcode: &str, action: &str, amount: u64) -> Result<WalletSnapshot, String> {
    if !verify_dev_passcode(passcode) {
        std::thread::sleep(Duration::from_millis(320));
        return Err("开发者口令不正确".to_string());
    }
    let now = Instant::now();
    let today = today_ymd_utc8();
    let mut guard = core().lock().unwrap();
    let reason = apply_dev_action(&mut guard, action, amount, &today)?;
    if guard.dirty {
        save_wallet_to_disk(&guard.wallet);
        guard.dirty = false;
        guard.last_save = now;
    }
    let cap_just = action == "trigger_strike";
    Ok(guard.snapshot_with(now, 0, reason, cap_just, 0, None))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn starter_wallet_signature_and_v1_v2_migration() {
        let mut w = WalletDisk::new_default("2026-11-28".to_string());
        assert_eq!(w.coins, 300);
        assert!(w.verify_sig());

        // Simulate a Phase 1 V1-signed wallet with 10,023 coins and 0 intimacy fields
        let mut v1 = WalletDisk::new_default("2026-11-28".to_string());
        v1.coins = 10_023;
        v1.owned_items = vec!["acc-egg".to_string()];
        v1.sig = v1.compute_sig_v1();
        assert!(v1.verify_sig(), "V1 wallet signature must remain valid on upgrade");

        // Simulate a V2-signed wallet (with intimacy XP, before poster_reward_date)
        let mut v2 = WalletDisk::new_default("2026-11-28".to_string());
        v2.coins = 4_560;
        v2.intimacy_xp = 350;
        v2.owned_items = vec!["acc-pilot".to_string()];
        v2.sig = v2.compute_sig_v2();
        assert!(v2.verify_sig(), "V2 wallet signature must remain valid on upgrade");

        w.coins = 999_999;
        assert!(!w.verify_sig(), "hand-edited coins must fail signature verification");
    }

    #[test]
    fn daily_poster_bonus_grants_200_once_per_day() {
        let t0 = Instant::now();
        let mut core = EconomyCore::new(WalletDisk::new_default("2026-11-28".to_string()), t0);
        assert_eq!(core.wallet.coins, 300);
        assert_eq!(core.wallet.today_coins_earned, 0);

        // First generation on 2026-11-28 grants +200
        assert_eq!(core.claim_poster_bonus("2026-11-28"), Some(200));
        assert_eq!(core.wallet.coins, 500);
        assert_eq!(core.wallet.today_coins_earned, 200);
        assert!(core.snapshot_with(t0, 0, None, false, 0, None).poster_bonus_claimed_today);

        // Repeat generations on the same day return None
        assert_eq!(core.claim_poster_bonus("2026-11-28"), None);
        assert_eq!(core.wallet.coins, 500);

        // Next day resets daily state and grants +200 again
        assert_eq!(core.claim_poster_bonus("2026-11-29"), Some(200));
        assert_eq!(core.wallet.coins, 700);
        assert_eq!(core.wallet.today_coins_earned, 200);
    }

    #[test]
    fn daily_15_per_fish_and_30k_strike_limit() {
        let t0 = Instant::now();
        let mut core = EconomyCore::new(WalletDisk::new_default("2026-11-28".to_string()), t0);
        core.wallet.coins = 0;

        let mut cur = t0;
        for i in 0..150 {
            cur += Duration::from_millis(55 + (i % 7) * 9);
            let res = core.record_input(true, cur, "2026-11-28");
            assert!(res.is_some());
        }
        assert_eq!(core.wallet.coins, 10); // 15 inputs = 1 fish -> 150 inputs = 10 fish
        assert_eq!(core.wallet.today_inputs, 150);
        assert_eq!(core.wallet.intimacy_xp, 3); // 150 inputs / 50 = 3 XP

        core.wallet.today_inputs = 29_999;
        core.daily_cap_notified = false;
        cur += Duration::from_millis(120);
        let (_, cap_hit, _, _, _) = core.record_input(true, cur, "2026-11-28").unwrap();
        assert!(cap_hit);

        let coins_at_cap = core.wallet.coins;
        for i in 0..150 {
            cur += Duration::from_millis(70 + (i % 6) * 8);
            let (minted, cap_again, _, _, _) = core.record_input(true, cur, "2026-11-28").unwrap();
            assert_eq!(minted, 0);
            assert!(!cap_again);
        }
        assert_eq!(core.wallet.coins, coins_at_cap);

        // Claiming extra pet/poster bonuses increases today_coins_earned without eating into work cap
        let mut core2 = EconomyCore::new(WalletDisk::new_default("2026-11-28".to_string()), t0);
        assert_eq!(core2.claim_poster_bonus("2026-11-28"), Some(200));
        assert_eq!(core2.claim_pet_bonus("2026-11-28"), Some(50));
        let snap0 = core2.snapshot_with(t0, 0, None, false, 0, None);
        assert_eq!(snap0.today_coins_earned, 250);
        assert_eq!(snap0.today_work_coins, 0);
        assert_eq!(snap0.daily_work_coin_cap, 2_000);
    }

    #[test]
    fn anti_cheat_blocks_cps_burst_and_fixed_macro() {
        let t0 = Instant::now();
        let mut core = EconomyCore::new(WalletDisk::new_default("2026-11-28".to_string()), t0);

        let mut accepted = 0;
        for i in 0..30 {
            if core
                .record_input(false, t0 + Duration::from_millis(i * 10), "2026-11-28")
                .is_some()
            {
                accepted += 1;
            }
        }
        assert_eq!(accepted, 22);

        let mut cur = t0 + Duration::from_secs(3);
        let mut core2 = EconomyCore::new(WalletDisk::new_default("2026-11-28".to_string()), cur);
        let mut macro_blocked = false;
        for _ in 0..35 {
            cur += Duration::from_millis(100);
            if core2.record_input(false, cur, "2026-11-28").is_none() {
                macro_blocked = true;
                break;
            }
        }
        assert!(macro_blocked, "constant 100ms macro should trigger cooldown");
        assert!(core2.macro_cooldown_until.is_some());
    }

    #[test]
    fn purchase_grants_xp_and_lv6_boosts_coins() {
        let t0 = Instant::now();
        let mut core = EconomyCore::new(WalletDisk::new_default("2026-11-28".to_string()), t0);
        core.wallet.coins = 2000;
        core.wallet.intimacy_xp = 85; // 15 away from Lv.2 (100)

        assert!(core.purchase_item("unknown-item", "2026-11-28").is_err());
        let (rule, gx, lu) = core.purchase_item("neck-bell", "2026-11-28").unwrap();
        assert_eq!(rule.id, "neck-bell");
        assert_eq!(gx, 25);
        assert_eq!(lu, Some(2));
        assert_eq!(core.wallet.intimacy_xp, 110);

        // Lv.6 gives 1.2x multiplier (100 inputs * 1200 pts = 120,000 / 15,000 = 8 fish)
        core.wallet.intimacy_xp = 2200;
        core.wallet.coins = 0;
        core.wallet.progress_points = 0;
        let mut cur = t0 + Duration::from_secs(1);
        for i in 0..100 {
            cur += Duration::from_millis(55 + (i % 5) * 9);
            core.record_input(true, cur, "2026-11-28");
        }
        assert_eq!(core.wallet.coins, 8);
        assert_eq!(core.wallet.progress_points, 0);
    }

    #[test]
    fn interaction_xp_respects_cooldowns_and_daily_cap() {
        let t0 = Instant::now();
        let mut core = EconomyCore::new(WalletDisk::new_default("2026-11-28".to_string()), t0);
        let (coins, _, gx, _) = core.record_interaction("pet", t0, "2026-11-28").unwrap();
        assert_eq!(coins, 50);
        assert_eq!(gx, 5);

        // Within 35s cooldown: returns None
        assert!(core
            .record_interaction("pet", t0 + Duration::from_secs(10), "2026-11-28")
            .is_none());

        // Critter has separate 45s cooldown
        let (c2, _, gx2, _) = core
            .record_interaction("critter", t0 + Duration::from_secs(10), "2026-11-28")
            .unwrap();
        assert_eq!(c2, 0);
        assert_eq!(gx2, 3);
    }

    #[test]
    fn sha256_conformance_and_dev_vault_guard() {
        // FIPS-180-4 standard test vector for "abc"
        let abc = sha256_bytes(b"abc");
        let hex: String = abc.iter().map(|b| format!("{:02x}", b)).collect();
        assert_eq!(
            hex,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert!(!verify_dev_passcode(""));
        assert!(!verify_dev_passcode("wrong-passcode"));

        let t0 = Instant::now();
        let mut core = EconomyCore::new(WalletDisk::new_default("2026-12-01".to_string()), t0);
        apply_dev_action(&mut core, "add_coins", 10_000, "2026-12-01").unwrap();
        assert_eq!(core.wallet.coins, 10_300);
        apply_dev_action(&mut core, "max_intimacy", 0, "2026-12-01").unwrap();
        assert_eq!(intimacy_info(core.wallet.intimacy_xp).0, 7);
        apply_dev_action(&mut core, "trigger_strike", 0, "2026-12-01").unwrap();
        assert_eq!(core.wallet.today_inputs, DAILY_CAP);
        apply_dev_action(&mut core, "reset_daily", 0, "2026-12-01").unwrap();
        assert_eq!(core.wallet.today_inputs, 0);
    }

    #[test]
    fn remote_sync_delta_is_idempotent_bounded_and_resigns_wallet() {
        let t0 = Instant::now();
        let mut core = EconomyCore::new(WalletDisk::new_default("2026-12-03".to_string()), t0);
        assert_eq!(core.wallet.coins, 300);

        // Oversized deltas are clamped (ks <= 500, coins <= 100, xp <= 50)
        let res1 = core
            .apply_remote_delta("ios-1", "ev-1", 9999, 9999, 9999, t0, "2026-12-03")
            .expect("first remote event should apply");
        assert_eq!(res1, (100, 50, None, false));
        assert_eq!(core.wallet.lifetime_keys, 500);
        assert_eq!(core.wallet.today_inputs, 500);
        assert_eq!(core.wallet.coins, 400);
        assert_eq!(core.wallet.intimacy_xp, 50);

        // Duplicate (source_device, event_id) is idempotent
        assert!(core
            .apply_remote_delta("ios-1", "ev-1", 10, 5, 5, t0, "2026-12-03")
            .is_none());
        assert_eq!(core.wallet.coins, 400);

        // Different source_device with same event_id is distinct
        let res2 = core
            .apply_remote_delta("ios-2", "ev-1", 20, 3, 4, t0, "2026-12-03")
            .expect("distinct device should apply");
        assert_eq!(res2, (3, 4, None, false));
        assert_eq!(core.wallet.coins, 403);

        // Respects DAILY_WORK_COIN_CAP (2000)
        core.wallet.today_coins_earned = DAILY_WORK_COIN_CAP - 2;
        let res3 = core
            .apply_remote_delta("ios-1", "ev-2", 50, 50, 0, t0, "2026-12-03")
            .expect("partial room should apply");
        assert_eq!(res3.0, 2);
        assert_eq!(core.today_work_coins(), DAILY_WORK_COIN_CAP);

        // Bounded cache (512 entries): pushing 515 events evicts earliest
        for i in 0..515 {
            let _ = core.apply_remote_delta("ios-3", &format!("ev-{}", i), 1, 0, 0, t0, "2026-12-03");
        }
        assert_eq!(core.remote_seen_ids.len(), 512);

        // Re-signing WalletDisk produces valid signature
        core.wallet.sig = core.wallet.compute_sig();
        assert!(core.wallet.verify_sig());
    }

    #[test]
    fn remote_sync_delta_rejects_empty_event_id_and_bounds_cache_over_1000() {
        let t0 = Instant::now();
        let mut core = EconomyCore::new(WalletDisk::new_default("2026-12-03".to_string()), t0);

        for (dev, ev) in [("", "ev-1"), ("   ", "ev-2"), ("ios-1", ""), ("ios-1", "  \t\n")] {
            assert!(
                core.apply_remote_delta(dev, ev, 50, 10, 5, t0, "2026-12-03")
                    .is_none(),
                "blank dev={:?} or event_id={:?} must be rejected",
                dev,
                ev
            );
        }
        assert_eq!(core.wallet.coins, 300);
        assert_eq!(core.wallet.lifetime_keys, 0);
        assert_eq!(core.wallet.intimacy_xp, 0);
        assert!(core.remote_seen_ids.is_empty());
        assert!(core.remote_seen_set.is_empty());

        for i in 0..1050 {
            let applied = core.apply_remote_delta(
                "ios-bound",
                &format!("ev-{}", i),
                1,
                0,
                0,
                t0,
                "2026-12-03",
            );
            assert!(applied.is_some(), "event ev-{} should apply", i);
        }
        assert_eq!(core.remote_seen_ids.len(), 512);
        assert_eq!(core.remote_seen_set.len(), 512);

        // Most recent event is still deduplicated; earliest event was evicted
        assert!(core
            .apply_remote_delta("ios-bound", "ev-1049", 1, 0, 0, t0, "2026-12-03")
            .is_none());
        assert!(core
            .apply_remote_delta("ios-bound", "ev-0", 1, 0, 0, t0, "2026-12-03")
            .is_some());
        assert_eq!(core.remote_seen_ids.len(), 512);
        assert_eq!(core.remote_seen_set.len(), 512);
    }
}
