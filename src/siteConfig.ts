/**
 * 全局官网地址配置
 * 后续更换域名时只需修改 `RAW_OFFICIAL_SITE_URL` 一处，
 * 客户端打赏入口、下班打卡扫码分享页及官网构建元信息会自动统一生效。
 */
const RAW_OFFICIAL_SITE_URL = 'https://minicat.traesite.cn/';

export const OFFICIAL_SITE_ORIGIN = RAW_OFFICIAL_SITE_URL.replace(/\/+$/, '');

/** 官网首页地址 */
export const OFFICIAL_SITE_URL = `${OFFICIAL_SITE_ORIGIN}/`;

/** 客户端「打赏支持」跳转地址 */
export const OFFICIAL_DONATE_URL = `${OFFICIAL_SITE_ORIGIN}/?buy=cat`;

/**
 * 下班打卡手机扫码分享页地址
 * 使用静态直达路径 `/share.html`，兼容 Trae Site、GitHub Pages、OSS、Netlify 等任意静态托管。
 */
export const OFFICIAL_SHARE_URL = `${OFFICIAL_SITE_ORIGIN}/share.html`;
