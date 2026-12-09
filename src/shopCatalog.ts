import type { CatSkinConfig } from './catSkins';

export type AccessoryId =
  | 'none'
  | 'acc-egg'
  | 'acc-sprout'
  | 'acc-hairclip-hr'
  | 'acc-headset'
  | 'acc-beret'
  | 'acc-glasses-gold'
  | 'acc-nurse'
  | 'acc-cap'
  | 'acc-grad'
  | 'acc-chef'
  | 'acc-judge'
  | 'acc-aviator'
  | 'acc-crown'
  | 'acc-pilot'
  | 'acc-witch'
  | 'acc-halo'
  | 'acc-battery-low'
  | 'acc-loading';

export type NeckwearId =
  | 'none'
  | 'neck-bell'
  | 'neck-bandana'
  | 'neck-lanyard'
  | 'neck-badge-ali'
  | 'neck-badge-tencent'
  | 'neck-badge-meituan'
  | 'neck-badge-xhs'
  | 'neck-badge-baidu'
  | 'neck-badge-wechat'
  | 'neck-badge-legend'
  | 'neck-whistle'
  | 'neck-bowtie'
  | 'neck-chef-scarf'
  | 'neck-teacher-collar'
  | 'neck-silk-scarf'
  | 'neck-tie'
  | 'neck-mic-lavalier'
  | 'neck-flower'
  | 'neck-pilot-scarf'
  | 'neck-scarf'
  | 'neck-suit-lapel'
  | 'neck-stethoscope'
  | 'neck-camera'
  | 'neck-pearl';

export type DeskPropId =
  | 'none'
  | 'prop-ticker'
  | 'prop-calendar'
  | 'prop-mug'
  | 'prop-sticky'
  | 'prop-coffee'
  | 'prop-offwork'
  | 'prop-thermos'
  | 'prop-resume'
  | 'prop-boba'
  | 'prop-blackboard'
  | 'prop-plant'
  | 'prop-bell'
  | 'prop-books'
  | 'prop-hourglass'
  | 'prop-monitor'
  | 'prop-lamp'
  | 'prop-vinyl'
  | 'prop-trophy';

export type TypingSoundId =
  | 'none'
  | 'snd-blue'
  | 'snd-mahjong'
  | 'snd-wooden-fish';

export type CatBehaviorKey =
  | 'strike'
  | 'wink'
  | 'stretch'
  | 'boba'
  | 'groom'
  | 'box'
  | 'juggle'
  | 'groove'
  | 'gift'
  | 'delivery';

export type ShopItemCategory =
  | 'skin'
  | 'accessory'
  | 'neckwear'
  | 'prop'
  | 'keyboard'
  | 'critter'
  | 'sound'
  | 'action';

export type ShopRarity = 'free' | 'starter' | 'rare' | 'epic' | 'legendary';

export interface ShopItemMeta {
  id: string;
  category: Exclude<ShopItemCategory, 'action'>;
  name: string;
  tag: string;
  rarity: ShopRarity;
  price: number;
  description: string;
  accent: string;
  skinConfig?: CatSkinConfig;
}

export interface ImplicitActionMeta {
  id: string;
  behaviorKey: CatBehaviorKey;
  name: string;
  tag: string;
  rarity: ShopRarity;
  requiredLevel: number;
  description: string;
  accent: string;
}

export interface WalletSnapshot {
  coins: number;
  lifetimeKeys: number;
  lifetimeClicks: number;
  todayDate: string;
  todayInputs: number;
  todayCoinsEarned: number;
  todayWorkCoins: number;
  dailyWorkCoinCap: number;
  dailyCap: number;
  dailyHalfThreshold: number;
  nextCoinProgress: number;
  inputsToNextCoin: number;
  flowMultiplier: number;
  flowMinutes: number;
  petBonusClaimedToday: boolean;
  posterBonusClaimedToday: boolean;
  ownedItems: string[];
  justEarned: number;
  bonusReason: string | null;
  dailyCapJustReached: boolean;
  intimacyXp: number;
  intimacyLevel: number;
  intimacyTitle: string;
  intimacyFloorXp: number;
  intimacyNextXp: number | null;
  justGainedXp: number;
  levelUpTo: number | null;
}

export interface FreeCritterOption {
  id: string;
  name: string;
  description: string;
}

export const FREE_CRITTER_OPTIONS: FreeCritterOption[] = [
  { id: 'random', name: '自然随机飞虫', description: '鼠标靠近时，7 种小飞虫随机出来串门。' },
  { id: 'butterfly', name: '幻彩蝴蝶', description: '粉橘双色小蝴蝶，扇着翅膀绕猫飞。' },
  { id: 'bee', name: '小蜜蜂', description: '圆滚滚的黑黄条纹小蜜蜂，嗡嗡振翅转圈。' },
  { id: 'bird', name: '蓝羽小雀', description: '扑棱着翅膀在桌面上空盘旋的小蓝鸟。' },
  { id: 'dragonfly', name: '碧蓝蜻蜓', description: '透明四翼轻轻滑翔的青绿蜻蜓。' },
  { id: 'ladybug', name: '七星瓢虫', description: '张开红壳出来遛弯的小瓢虫。' },
  { id: 'firefly', name: '萤火虫', description: '尾巴一明一暗闪着暖光的夏夜萤火虫。' },
  { id: 'bat', name: '迷你小蝙蝠', description: '长着小尖牙和黄眼睛的紫夜小蝙蝠。' },
];

export const IMPLICIT_CAT_ACTIONS: ImplicitActionMeta[] = [
  {
    id: 'act-delivery',
    behaviorKey: 'delivery',
    name: '签收快递包裹',
    tag: '跨端动作',
    rarity: 'free',
    requiredLevel: 1,
    description: '手机发来文件时戴上快递小帽，双手抱住喵星速递包裹并啪嗒盖上「已签收」红章。',
    accent: '#fbbf24',
  },
  {
    id: 'act-strike',
    behaviorKey: 'strike',
    name: '准点罢工抗议',
    tag: '自带动作',
    rarity: 'free',
    requiredLevel: 1,
    description: '今日挣满 2,000 条小鱼干就罢工，不敲键盘，轮流举牌抗议加班、揣手扭头。',
    accent: '#f87171',
  },
  {
    id: 'act-wink',
    behaviorKey: 'wink',
    name: '歪头眨眼',
    tag: '日常动作',
    rarity: 'starter',
    requiredLevel: 2,
    description: '歇手的时候歪歪脑袋，冲你眨一只眼，耳尖跟着抖一下。',
    accent: '#bef264',
  },
  {
    id: 'act-stretch',
    behaviorKey: 'stretch',
    name: '舒展大哈欠',
    tag: '日常动作',
    rarity: 'rare',
    requiredLevel: 3,
    description: '高举两只前爪伸个大懒腰，张嘴打哈欠露出粉红小舌头。',
    accent: '#38bdf8',
  },
  {
    id: 'act-boba',
    behaviorKey: 'boba',
    name: '偷吸波霸奶茶',
    tag: '摸鱼动作',
    rarity: 'rare',
    requiredLevel: 3,
    description: '抱起冰黑糖波霸埋头猛吸，珍珠顺着吸管咕噜往上跑，耳朵开心轻晃。',
    accent: '#f59e0b',
  },
  {
    id: 'act-groom',
    behaviorKey: 'groom',
    name: '舔爪洗脸',
    tag: '日常动作',
    rarity: 'rare',
    requiredLevel: 4,
    description: '低头舔舔肉垫再抬爪搓脸，同侧耳朵被爪子带得一压一弹。',
    accent: '#f472b6',
  },
  {
    id: 'act-juggle',
    behaviorKey: 'juggle',
    name: '颠毛线球杂耍',
    tag: '拿手绝活',
    rarity: 'epic',
    requiredLevel: 5,
    description: '左右爪轮流抛接粉色毛线球，耳朵和眼神紧盯球影，长尾巴左右摆着找平衡。',
    accent: '#fb7185',
  },
  {
    id: 'act-groove',
    behaviorKey: 'groove',
    name: '墨镜摸鱼蹦迪',
    tag: '工位气氛组',
    rarity: 'epic',
    requiredLevel: 5,
    description: '架上反光墨镜，耳朵和尾巴踩着鼓点摇摆，两只爪子打拍子原地蹦迪。',
    accent: '#c084fc',
  },
  {
    id: 'act-gift',
    behaviorKey: 'gift',
    name: '叼小鱼干献宝',
    tag: '讨好献宝',
    rarity: 'legendary',
    requiredLevel: 6,
    description: '钻进桌底翻出系红丝带的烤鱼干，先叼着摇尾巴显摆，再捧到胸前递给你。',
    accent: '#fbbf24',
  },
  {
    id: 'act-box',
    behaviorKey: 'box',
    name: '钻纸箱躲猫猫',
    tag: '隐藏彩蛋',
    rarity: 'legendary',
    requiredLevel: 7,
    description: '桌上掉下个快递箱，小猫高高跃起扎进箱底藏好，过会儿探头东张西望，再猛地蹦出来。',
    accent: '#fb923c',
  },
];

export const SHOP_ITEMS: ShopItemMeta[] = [
  // Head accessories (starter 300-600 | rare 980-1580 | epic 2400-3500 | legendary 5600-6800)
  {
    id: 'acc-egg',
    category: 'accessory',
    name: '元气荷包蛋',
    tag: '头顶挂件',
    rarity: 'starter',
    price: 300,
    description: '刚出锅的溏心荷包蛋，敲字快的时候蛋黄会跟着晃。',
    accent: '#fbbf24',
  },
  {
    id: 'acc-sprout',
    category: 'accessory',
    name: '摸鱼小嫩芽',
    tag: '头顶挂件',
    rarity: 'starter',
    price: 420,
    description: '脑门上冒出两片嫩绿小叶，随敲键盘的节奏一晃一晃。',
    accent: '#84cc16',
  },
  {
    id: 'acc-hairclip-hr',
    category: 'accessory',
    name: 'HR 职场珍珠发夹',
    tag: '职场发饰',
    rarity: 'starter',
    price: 520,
    description: '玳瑁底夹配三颗小珍珠，别在耳边干净利落。',
    accent: '#f472b6',
  },
  {
    id: 'acc-cap',
    category: 'accessory',
    name: '街头鸭舌帽',
    tag: '头顶小帽',
    rarity: 'starter',
    price: 600,
    description: '炭黑帽身配荧光青帽檐，两只猫耳刚好从帽侧露出来。',
    accent: '#c8f538',
  },
  {
    id: 'acc-headset',
    category: 'accessory',
    name: '白领商务耳麦',
    tag: '办公装扮',
    rarity: 'rare',
    price: 980,
    description: '单耳无线办公耳麦，麦克风杆尽头亮着小绿灯，随时准备进会。',
    accent: '#38bdf8',
  },
  {
    id: 'acc-beret',
    category: 'accessory',
    name: '法式红贝雷帽',
    tag: '职业装扮',
    rarity: 'rare',
    price: 1080,
    description: '斜戴在两耳之间的酒红羊毛贝雷帽，画图改稿很有感觉。',
    accent: '#e11d48',
  },
  {
    id: 'acc-glasses-gold',
    category: 'accessory',
    name: '知性金丝圆眼镜',
    tag: '斯文眼镜',
    rarity: 'rare',
    price: 1180,
    description: '复古细框金丝圆眼镜，输密码闭眼时会轻轻往上抬一下。',
    accent: '#fbbf24',
  },
  {
    id: 'acc-battery-low',
    category: 'accessory',
    name: '电量告急 1%',
    tag: '打工人状态',
    rarity: 'rare',
    price: 1120,
    description: '头顶悬着只剩一格红电的「1%」图标，周五下午的精神状态。',
    accent: '#ef4444',
  },
  {
    id: 'acc-nurse',
    category: 'accessory',
    name: '天使护士小帽',
    tag: '职业装扮',
    rarity: 'rare',
    price: 1280,
    description: '挺括的白色燕尾护士帽，配听诊器正好凑成一套。',
    accent: '#f43f5e',
  },
  {
    id: 'acc-grad',
    category: 'accessory',
    name: '名校学士学位帽',
    tag: '职业装扮',
    rarity: 'rare',
    price: 1380,
    description: '方顶黑绒学士帽，金色帽穗会跟着打字轻轻摆动，赶论文好搭子。',
    accent: '#fbbf24',
  },
  {
    id: 'acc-chef',
    category: 'accessory',
    name: '米其林小厨师帽',
    tag: '职业装扮',
    rarity: 'rare',
    price: 1480,
    description: '蓬松百褶高厨帽，打字快了会跟着一颠一颠，配主厨领巾更好看。',
    accent: '#e2e8f0',
  },
  {
    id: 'acc-judge',
    category: 'accessory',
    name: '法务律师卷发',
    tag: '职业装扮',
    rarity: 'rare',
    price: 1580,
    description: '银白双层波浪假发，审合同、改条款的时候气势很足。',
    accent: '#e2e8f0',
  },
  {
    id: 'acc-aviator',
    category: 'accessory',
    name: '云端流光护目帽',
    tag: '飞行皮帽',
    rarity: 'epic',
    price: 2400,
    description: '焦糖色真皮飞行帽配黄铜护目镜，镜片上会扫过天青色反光。',
    accent: '#38bdf8',
  },
  {
    id: 'acc-loading',
    category: 'accessory',
    name: 'CPU 干烧转圈中',
    tag: '打工人状态',
    rarity: 'epic',
    price: 2600,
    description: '头顶一直转着加载小菊花，开会听不懂、需求又重来时的无声替身。',
    accent: '#38bdf8',
  },
  {
    id: 'acc-pilot',
    category: 'accessory',
    name: '王牌机长鎏金帽',
    tag: '机长大檐帽',
    rarity: 'epic',
    price: 2800,
    description: '深海蓝大檐帽配金色飞翼徽章，帽檐不时闪过一抹金光。',
    accent: '#60a5fa',
  },
  {
    id: 'acc-crown',
    category: 'accessory',
    name: '皇家璀璨宝石冠',
    tag: '黄金小皇冠',
    rarity: 'epic',
    price: 3500,
    description: '镶着红蓝绿三颗宝石的纯金小皇冠，周围浮着淡淡暖金星点。',
    accent: '#f59e0b',
  },
  {
    id: 'acc-witch',
    category: 'accessory',
    name: '星月秘法大巫师帽',
    tag: '星月巫师帽',
    rarity: 'legendary',
    price: 5600,
    description: '深紫尖顶巫师帽外围转着一圈金色星月轨道，帽尖慢慢飘起紫金细尘。',
    accent: '#a855f7',
  },
  {
    id: 'acc-halo',
    category: 'accessory',
    name: '赛博圣光天使环',
    tag: '悬浮光环',
    rarity: 'legendary',
    price: 6800,
    description: '悬在头顶的双层青金光环，四颗十字小星绕圈慢转，还会落下细小光羽。',
    accent: '#2dd4bf',
  },

  // Neckwear (starter 320-580 | rare 960-1580 | epic 2300-3300 | legendary 5200)
  {
    id: 'neck-bell',
    category: 'neckwear',
    name: '招财赤绳金铃铛',
    tag: '红绳铃铛',
    rarity: 'starter',
    price: 320,
    description: '朱红编织项圈挂着颗圆金铃铛，敲字时会跟着轻轻晃。',
    accent: '#f59e0b',
  },
  {
    id: 'neck-bandana',
    category: 'neckwear',
    name: '西部牛仔三角巾',
    tag: '波点方巾',
    rarity: 'starter',
    price: 450,
    description: '红底白波点的小三角巾，系在胸前精神利索。',
    accent: '#ef4444',
  },
  {
    id: 'neck-lanyard',
    category: 'neckwear',
    name: '字喵跳动 · 蓝青工牌',
    tag: '大厂工牌',
    rarity: 'starter',
    price: 520,
    description: '熟悉的深蓝薄荷双拼挂绳配「Always Day 1」竖版白卡，今天也在写文档对齐颗粒度。',
    accent: '#00d6b9',
  },
  {
    id: 'neck-badge-ali',
    category: 'neckwear',
    name: '阿狸橙厂 · 花名工牌',
    tag: '大厂工牌',
    rarity: 'starter',
    price: 560,
    description: '亮眼的橙色宽挂绳配猫咪花名工卡，周报写得好，年底稳拿 3.75 满额鱼干。',
    accent: '#ff6a00',
  },
  {
    id: 'neck-whistle',
    category: 'neckwear',
    name: '教导主任银哨',
    tag: '金属哨子',
    rarity: 'starter',
    price: 580,
    description: '红白挂绳配拉丝银哨子，管课堂纪律、催站会进度都好使。',
    accent: '#f43f5e',
  },
  {
    id: 'neck-bowtie',
    category: 'neckwear',
    name: '皇家丝绒领结',
    tag: '丝绒领结',
    rarity: 'rare',
    price: 960,
    description: '酒红丝绒双层领结配金扣，戴上秒变体面的桌面小管家。',
    accent: '#fb7185',
  },
  {
    id: 'neck-badge-tencent',
    category: 'neckwear',
    name: '企鹅南山 · 深蓝工牌',
    tag: '大厂工牌',
    rarity: 'rare',
    price: 980,
    description: '深海蓝宽织带配黄边卡套和红围巾小企鹅扣，弹性打卡，每年最盼开工利是。',
    accent: '#0052d9',
  },
  {
    id: 'neck-chef-scarf',
    category: 'neckwear',
    name: '主厨三角领巾',
    tag: '职业装扮',
    rarity: 'rare',
    price: 1050,
    description: '深蓝滚白边的主厨领巾，打成方结，配小厨师帽刚好一套。',
    accent: '#60a5fa',
  },
  {
    id: 'neck-badge-meituan',
    category: 'neckwear',
    name: '袋鼠黄厂 · 萌耳工牌',
    tag: '大厂工牌',
    rarity: 'rare',
    price: 1060,
    description: '明黄黑字挂绳配长着袋鼠耳朵的硅胶卡套，帮大家吃得更好，顺便多攒鱼干。',
    accent: '#ffd100',
  },
  {
    id: 'neck-teacher-collar',
    category: 'neckwear',
    name: '老师学院彼得潘领',
    tag: '学院衣领',
    rarity: 'rare',
    price: 1120,
    description: '白色圆角衬衫领配藏青细蝴蝶结，斯文秀气的讲台穿搭。',
    accent: '#93c5fd',
  },
  {
    id: 'neck-badge-xhs',
    category: 'neckwear',
    name: '红薯喵厂 · 种草红牌',
    tag: '大厂工牌',
    rarity: 'rare',
    price: 1160,
    description: '正红织带配红底白字横卡，工位穿搭不能输，下班顺手去复兴中路遛弯。',
    accent: '#ff2442',
  },
  {
    id: 'neck-silk-scarf',
    category: 'neckwear',
    name: 'HR 职场法式小丝巾',
    tag: '职场丝巾',
    rarity: 'rare',
    price: 1200,
    description: '香槟色拼藏蓝暗纹小方巾，斜系在颈侧，温和又干练。',
    accent: '#fb923c',
  },
  {
    id: 'neck-badge-baidu',
    category: 'neckwear',
    name: '百喵熊掌 · 蓝白工牌',
    tag: '大厂工牌',
    rarity: 'rare',
    price: 1240,
    description: '西二旗经典红蓝双拼挂绳配蓝色熊掌印工卡，找 Bug 千百度，猫在敲键盘处。',
    accent: '#2932e1',
  },
  {
    id: 'neck-tie',
    category: 'neckwear',
    name: '职场条纹小领带',
    tag: '商务领带',
    rarity: 'rare',
    price: 1280,
    description: '蓝金斜纹小领带配白衬衫领，陪你一起准点上下班。',
    accent: '#3b82f6',
  },
  {
    id: 'neck-mic-lavalier',
    category: 'neckwear',
    name: '讲师无线领夹麦',
    tag: '无线领夹麦',
    rarity: 'rare',
    price: 1380,
    description: '哑光黑小蜜蜂领夹麦，亮着绿色收音小灯，录课开会都清楚。',
    accent: '#10b981',
  },
  {
    id: 'neck-suit-lapel',
    category: 'neckwear',
    name: '精英西装翻领徽章',
    tag: '西装翻领',
    rarity: 'rare',
    price: 1480,
    description: '炭灰西装翻领配白衬衫和金色小领针，适合今天要见客户的小猫。',
    accent: '#94a3b8',
  },
  {
    id: 'neck-stethoscope',
    category: 'neckwear',
    name: '医生听诊器',
    tag: '职业装扮',
    rarity: 'rare',
    price: 1580,
    description: '深蓝医用软管挂在脖子上，胸前垂着银色金属听诊头。',
    accent: '#2dd4bf',
  },
  {
    id: 'neck-flower',
    category: 'neckwear',
    name: '暖阳花仙雏菊领',
    tag: '小雏菊花环',
    rarity: 'epic',
    price: 2300,
    description: '一圈白瓣黄蕊的小雏菊围在颈间，花蕊泛着暖光，偶尔飘起几点金粉。',
    accent: '#fde047',
  },
  {
    id: 'neck-badge-wechat',
    category: 'neckwear',
    name: '绿厂小龙 · 极简绿牌',
    tag: '大厂工牌',
    rarity: 'epic',
    price: 2500,
    description: '极简绿织带配暗色磨砂卡，亮着「在线中」绿灯，偶尔冒出两个小气泡。',
    accent: '#07c160',
  },
  {
    id: 'neck-scarf',
    category: 'neckwear',
    name: '暖冬星绒红围巾',
    tag: '针织围巾',
    rarity: 'epic',
    price: 2600,
    description: '厚实的针织红围巾带小流苏，周围会轻轻落下几片细碎雪花。',
    accent: '#ef4444',
  },
  {
    id: 'neck-pilot-scarf',
    category: 'neckwear',
    name: '御风流光白围巾',
    tag: '飞行围巾',
    rarity: 'epic',
    price: 2900,
    description: '白色长围巾随敲字速度迎风飘起，尾端带着淡淡的金色风痕。',
    accent: '#e2e8f0',
  },
  {
    id: 'neck-camera',
    category: 'neckwear',
    name: '徕卡虹彩旁轴相机',
    tag: '复古相机',
    rarity: 'epic',
    price: 3300,
    description: '挂在胸前的银黑旁轴相机，镀膜镜头泛着彩光，打字快了还会闪一下快门。',
    accent: '#fb923c',
  },
  {
    id: 'neck-pearl',
    category: 'neckwear',
    name: '星月瀚海蓝宝链',
    tag: '宝石珍珠链',
    rarity: 'legendary',
    price: 5200,
    description: '珠光圆润的珍珠项链坠着一颗蓝宝石星月吊坠，周围绕着细碎星点。',
    accent: '#38bdf8',
  },
  {
    id: 'neck-badge-legend',
    category: 'neckwear',
    name: '大厂十年 · 黑金终身牌',
    tag: '十年陈工牌',
    rarity: 'legendary',
    price: 5200,
    description: '黑金编织绳配纯金镶边的十年陈工卡，卡面带彩虹防伪光泽与小金星。',
    accent: '#fbbf24',
  },

  // Desk props (starter 280-620 | rare 960-1480 | epic 2400-3200 | legendary 5200-5800)
  {
    id: 'prop-ticker',
    category: 'prop',
    name: '今日鱼干记账牌',
    tag: '记账立牌',
    rarity: 'starter',
    price: 280,
    description: '摆在手边的迷你记账牌，同步显示今天挣了多少条小鱼干。',
    accent: '#fbbf24',
  },
  {
    id: 'prop-calendar',
    category: 'prop',
    name: '实时翻页日历',
    tag: '桌面日历',
    rarity: 'starter',
    price: 420,
    description: '跟着电脑日期自动翻页的桌面小日历，抬头就能算算离周末还有几天。',
    accent: '#f43f5e',
  },
  {
    id: 'prop-sticky',
    category: 'prop',
    name: '白领待办便利贴座',
    tag: '桌面便签',
    rarity: 'starter',
    price: 480,
    description: '鹅黄和薄荷绿两叠待办便利贴，做完一件划掉一件。',
    accent: '#fde047',
  },
  {
    id: 'prop-mug',
    category: 'prop',
    name: '猫爪保温马克杯',
    tag: '热饮杯',
    rarity: 'starter',
    price: 560,
    description: '抹茶绿磨砂陶瓷杯，印着小猫爪，杯口慢悠悠冒着热气。',
    accent: '#84cc16',
  },
  {
    id: 'prop-coffee',
    category: 'prop',
    name: '现磨拉花热拿铁',
    tag: '咖啡杯碟',
    rarity: 'starter',
    price: 620,
    description: '带瓷碟的热拿铁，奶泡上拉了个小爱心，打工早八刚需。',
    accent: '#d97706',
  },
  {
    id: 'prop-resume',
    category: 'prop',
    name: 'HR 简历 Offer 夹',
    tag: '办公夹板',
    rarity: 'rare',
    price: 960,
    description: '胡桃木夹板上夹着简历，红章已经盖好「OFFER」，招人求职都顺顺利利。',
    accent: '#ef4444',
  },
  {
    id: 'prop-offwork',
    category: 'prop',
    name: '婉拒画饼警示牌',
    tag: '工位立牌',
    rarity: 'rare',
    price: 1020,
    description: '黄黑配色的迷你折叠警示牌，正面大字写着「拒吃画饼」。',
    accent: '#facc15',
  },
  {
    id: 'prop-boba',
    category: 'prop',
    name: '黑糖珍珠奶茶',
    tag: '下午茶',
    rarity: 'rare',
    price: 1080,
    description: '满杯黑糖珍珠配焦糖鲜奶，宽吸管已经插好，下午三点续命专用。',
    accent: '#f59e0b',
  },
  {
    id: 'prop-thermos',
    category: 'prop',
    name: '朋克养生枸杞杯',
    tag: '保温杯',
    rarity: 'rare',
    price: 1150,
    description: '黑金保温杯敞着盖，茶汤里飘着几颗红枸杞，熬最晚的夜泡最浓的枸杞。',
    accent: '#ef4444',
  },
  {
    id: 'prop-blackboard',
    category: 'prop',
    name: '老师迷你小黑板',
    tag: '迷你黑板',
    rarity: 'rare',
    price: 1180,
    description: '木框墨绿小黑板配粉笔和板擦，上面端正写着「A+」。',
    accent: '#22c55e',
  },
  {
    id: 'prop-plant',
    category: 'prop',
    name: '桌面招财多肉',
    tag: '桌面绿植',
    rarity: 'rare',
    price: 1280,
    description: '红陶小盆里种着胖乎乎的玉露多肉，盯屏幕累了瞄一眼很养眼。',
    accent: '#22c55e',
  },
  {
    id: 'prop-bell',
    category: 'prop',
    name: '下课/会议黄铜铃',
    tag: '桌面按铃',
    rarity: 'rare',
    price: 1380,
    description: '胡桃木底座配亮面黄铜按铃，叮一声准时散会。',
    accent: '#fbbf24',
  },
  {
    id: 'prop-books',
    category: 'prop',
    name: '精装摸鱼书叠',
    tag: '桌面书叠',
    rarity: 'rare',
    price: 1480,
    description: '三本撞色硬壳书摞在一起，书页间垂下一条小黄丝带书签。',
    accent: '#60a5fa',
  },
  {
    id: 'prop-hourglass',
    category: 'prop',
    name: '时空星砂鎏金漏',
    tag: '黄铜沙漏',
    rarity: 'epic',
    price: 2400,
    description: '黄铜立柱沙漏里落着细金沙，周围浮着一圈暖金光晕与微亮沙粒。',
    accent: '#fbbf24',
  },
  {
    id: 'prop-monitor',
    category: 'prop',
    name: '全息赛博数据副屏',
    tag: '迷你副屏',
    rarity: 'epic',
    price: 2800,
    description: '泛着青色荧光的透明小副屏，带细密扫描线与往上飘的光点。',
    accent: '#38bdf8',
  },
  {
    id: 'prop-lamp',
    category: 'prop',
    name: '流光翡翠银行家灯',
    tag: '复古台灯',
    rarity: 'epic',
    price: 3200,
    description: '祖母绿玻璃灯罩洒下一束暖黄灯光，光束里浮着细小的亮尘。',
    accent: '#10b981',
  },
  {
    id: 'prop-vinyl',
    category: 'prop',
    name: '霓虹星胶唱片机',
    tag: '黑胶唱机',
    rarity: 'legendary',
    price: 5200,
    description: '转动的黑胶唱盘底下亮着粉青双色灯圈，空中不断飘起彩色小音符。',
    accent: '#f472b6',
  },
  {
    id: 'prop-trophy',
    category: 'prop',
    name: '传说摸鱼至尊金杯',
    tag: '冠军金杯',
    rarity: 'legendary',
    price: 5800,
    description: '亮闪闪的纯金摸鱼奖杯，杯顶悬着小皇冠，四周不断冒出金色礼花星点。',
    accent: '#fde047',
  },

  // Keyboard & mouse desk themes (rare 1280-1480 | epic 2600-3400 | legendary 5600)
  {
    id: 'desk-ice',
    category: 'keyboard',
    name: '冰晶琉璃键鼠',
    tag: '冰蓝键鼠',
    rarity: 'rare',
    price: 1280,
    description: '半透冰蓝底壳配雾白键帽，桌底泛着干净的浅青冷光。',
    accent: '#7ef9ff',
  },
  {
    id: 'desk-wood',
    category: 'keyboard',
    name: '胡桃木摩卡套装',
    tag: '木壳键鼠',
    rarity: 'rare',
    price: 1480,
    description: '深胡桃木外壳配焦糖色大键和燕麦白键帽，暖调木质手感。',
    accent: '#d48c46',
  },
  {
    id: 'desk-lavender',
    category: 'keyboard',
    name: '薰衣草星梦套装',
    tag: '背光键鼠',
    rarity: 'epic',
    price: 2600,
    description: '雾紫机身配淡紫呼吸轴下灯，桌面上映出一圈柔和紫光。',
    accent: '#c084fc',
  },
  {
    id: 'desk-citrus',
    category: 'keyboard',
    name: '蜜橘汽水套装',
    tag: '背光键鼠',
    rarity: 'epic',
    price: 2900,
    description: '奶白外壳撞色橘子橙大键，键缝与桌底透出暖洋洋的橙色呼吸灯。',
    accent: '#fb923c',
  },
  {
    id: 'desk-emerald',
    category: 'keyboard',
    name: '翡翠鎏金套装',
    tag: '背光键鼠',
    rarity: 'epic',
    price: 3400,
    description: '祖母绿金属外壳配香槟金大键，键帽缝隙透出绿金双色微光。',
    accent: '#34d399',
  },
  {
    id: 'desk-lava',
    category: 'keyboard',
    name: '曜黑鎏金 · 炽焰客制化',
    tag: '铝坨坨客制化',
    rarity: 'legendary',
    price: 5600,
    description: '阳极黑金铝壳嵌着顶部灯带，键缝透出暖金渐变灯浪，按下按键还会荡开一圈光纹。',
    accent: '#f59e0b',
  },
  {
    id: 'desk-aurora',
    category: 'keyboard',
    name: '星穹极光 · 冰透客制化',
    tag: '冰透客制化',
    rarity: 'legendary',
    price: 6200,
    description: '雾透冰晶外壳配果冻键帽，整把键盘和鼠标一起跑极光幻彩灯效，敲键自带彩色涟漪。',
    accent: '#38bdf8',
  },

  // Critter skins (starter 520-650 | rare 1280 | epic 2400-3200 | legendary 5200-5500)
  {
    id: 'critter-paperplane',
    category: 'critter',
    name: '折纸小飞机',
    tag: '逗猫玩具',
    rarity: 'starter',
    price: 520,
    description: '慢悠悠滑翔的白色纸飞机，身后留下一道浅浅风痕。',
    accent: '#60a5fa',
  },
  {
    id: 'critter-laser',
    category: 'critter',
    name: '红外逗猫激光点',
    tag: '逗猫玩具',
    rarity: 'starter',
    price: 650,
    description: '鼠标一靠近就变成乱窜的小红点，没有小猫忍得住不扑。',
    accent: '#f43f5e',
  },
  {
    id: 'critter-ghost',
    category: 'critter',
    name: '软萌小幽灵',
    tag: '逗猫飞虫',
    rarity: 'rare',
    price: 1280,
    description: '晃着波浪小裙摆飘来飘去的淡紫色害羞幽灵。',
    accent: '#a78bfa',
  },
  {
    id: 'critter-sword',
    category: 'critter',
    name: '御剑术 · 青锋灵剑',
    tag: '迷你飞剑',
    rarity: 'epic',
    price: 2400,
    description: '绕着青色剑气弧光的小飞剑，飞过的地方留下一串冰蓝星点。',
    accent: '#38bdf8',
  },
  {
    id: 'critter-fish',
    category: 'critter',
    name: '浮空瑞气锦鲤',
    tag: '小锦鲤',
    rarity: 'epic',
    price: 3200,
    description: '在空中游动的红金小锦鲤，甩着薄纱长尾，一路吐着彩色泡泡。',
    accent: '#fb923c',
  },
  {
    id: 'critter-ufo',
    category: 'critter',
    name: '星际母舰小飞碟',
    tag: '迷你飞碟',
    rarity: 'legendary',
    price: 5200,
    description: '透明舱盖里坐着只小外星人，碟身亮着霓虹灯圈，底下照出牵引光波。',
    accent: '#22d3ee',
  },
  {
    id: 'critter-star',
    category: 'critter',
    name: '许愿流星精灵',
    tag: '许愿流星',
    rarity: 'legendary',
    price: 5500,
    description: '外圈转着金色双层星环，身后飘着渐变极光长尾，一路撒下小星星。',
    accent: '#fde047',
  },

  // Typing sounds (rare 1180 | epic 2400 | legendary 5000)
  {
    id: 'snd-blue',
    category: 'sound',
    name: '清脆青轴音效',
    tag: '机械轴音',
    rarity: 'rare',
    price: 1180,
    description: '咔哒清脆的两段式青轴打字声，笔记本键盘也能敲出机械手感。',
    accent: '#38bdf8',
  },
  {
    id: 'snd-mahjong',
    category: 'sound',
    name: 'Hifi 麻将音轴',
    tag: '客制化轴音',
    rarity: 'epic',
    price: 2400,
    description: '圆润闷实的客制化麻将音，每次敲键还会在键帽上泛起一圈柔白波纹。',
    accent: '#c8f538',
  },
  {
    id: 'snd-wooden-fish',
    category: 'sound',
    name: '鎏金梵音功德木鱼',
    tag: '电子木鱼',
    rarity: 'legendary',
    price: 5000,
    description: '敲一下键盘响一声木鱼，猫头顶亮起金圈并飘出「功德 +1」，改 Bug 时敲着很静心。',
    accent: '#f59e0b',
  },
];

export function findShopItemMeta(id: string): ShopItemMeta | undefined {
  return SHOP_ITEMS.find((item) => item.id === id);
}
