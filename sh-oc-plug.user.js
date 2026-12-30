// ==UserScript==
// @name         托恩帮派犯罪简化显示 - SH专供
// @namespace    http://tampermonkey.net/
// @version      1.3.7
// @description  SH专供
// @author       ziyee原创 | mingMingMing抄袭魔改
// @match        https://www.torn.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      raw.giteeusercontent.com
// @connect      raw.githubusercontent.com
// @updateURL    https://raw.giteeusercontent.com/xiao_ming007/torn-oc-dafuofan/raw/master/sh-oc-plug.user.js
// @downloadURL  https://raw.giteeusercontent.com/xiao_ming007/torn-oc-dafuofan/raw/master/sh-oc-plug.user.js
// ==/UserScript==

(function () {
  "use strict";

  // 防止 Torn SPA 或脚本镜像导致同一页面重复注入
  if (document.documentElement.dataset.shOcPluginRunning === "1") return;
  document.documentElement.dataset.shOcPluginRunning = "1";

  // ==================== 用户配置 ====================
  const MANAGER_MODE_ENABLED = false; // 管理员模式（true = 显示上传按钮，false = 只读）
  const isDebugMode = false;          // 调试模式（开启后显示更多日志）
  const isShowOverlay = true;         // 是否启用简化覆盖层
  const isUseLevelColor = false;      // 是否使用等级原本颜色（false 则使用自定义固定色）
  const isLocal = false;
  // 自定义颜色（isUseLevelColor = false 时生效）
  const COLOR_CRIME_NAME_BG = "#777777";
  const COLOR_CRIME_NAME_TEXT = "#ffffff";

  // 颜色常量
  const COLORS = {
    CPR: {
      green: "rgba(98, 163, 98, 1)",
      yellow: "rgba(240, 140, 0, 1)",
      red: "rgba(201, 42, 42, 1)",
      default: "rgba(0,0,0,0.75)",
    },
    IDLE: {
      good: "rgba(98, 163, 98, 1)",
      warning: "rgba(240, 140, 0, 1)",
      bad: "rgba(201, 42, 42, 1)",
    },
    SPECIAL: "rgba(201, 42, 42, 1)",
    JOIN_BOX: {
      green: "#62a362",
      warning: "#ff8c00",
      red: "#ff0000",
    },
    STATUS: {
      active:            "#62a362", // 绿色 - 进行中
      paused:            "#b07d2a", // 暗橙色 - 暂停中
      recruiting:        "#4682b4", // 蓝色 - 招募中
      expiring:          "#9b59b6", // 紫色 - 过期中（红色留给不做的OC）
      memberUnavailable: "#757947", // 暗橄榄绿 - 等玩家
      unknown:           "#033649", // 深青色 - 未知
    },
  };

  const formatTime = (num) => String(num).padStart(2, "0");

  // ==================== JSON 数据源配置 ====================
  // TODO: 将下面的 URL 替换为 SH 帮派实际托管的 JSON 文件地址
  // JSON 文件结构如下：
  // {
  //   "INFLUENCE":          { "OC名称": { "岗位名": 权重数值 } },
  //   "CPRRange":           { "OC名称": { "岗位名": { "greenRange": [min,max], "yellowRange": [min,max] } } },
  //   "OC_NOT_DO":          ["黑名单OC1", "黑名单OC2"],
  //   "RESTRICTION_OC_LIST":["动态限制OC1"],
  //   "MANAGER_CARE":       ["管理员关注OC1"]
  // }
  const JSON_CONFIG = {
    // gitee 和 GitHub 镜像内容相同：两路并行拉，哪路先成功用哪路（国内常拉不到 GitHub，海外常拉不到 gitee）
    urls: [
      "https://raw.giteeusercontent.com/xiao_ming007/torn-oc-dafuofan/raw/master/sh-oc-config.example.json",
      "https://raw.githubusercontent.com/xmingming1994-cloud/torn-oc/refs/heads/master/sh-oc-config.example.json",
    ],
    timeoutMs: 10000,             // 每一路的超时
    cacheHours: 1,                // 缓存时间（小时）
  };

  // GM 存储 Key（加 _SH 后缀，与其他帮派脚本隔离，不会互相污染）
  const GM_STORAGE_KEYS = {
    INFLUENCE:          "json_INFLUENCE_SH",
    CPRRange:           "json_CPRRange_SH",
    OC_NOT_DO:          "json_OC_NOT_DO_SH",
    RESTRICTION_OC_LIST:"json_RESTRICTION_OC_LIST_SH",
    MANAGER_CARE:       "json_MANAGER_CARE_SH",
    LAST_UPDATE:        "json_LAST_UPDATE_SH",
    DYNAMIC_RESTRICTION:"json_DYNAMIC_RESTRICTION_SH",
    PLUGIN_INFO:        "json_PLUGIN_INFO_SH",
  };

  // ==================== 运行时数据变量 ====================
  let OC_NOT_DO = new Set([]);
  let RESTRICTION_OC_LIST = new Set([]);
  let MANAGER_CARE = new Set([]);
  let INFLUENCE = {};
  let CPRRange = {};

  let isDynamicRestrictionEnabled = GM_getValue(GM_STORAGE_KEYS.DYNAMIC_RESTRICTION, false);

  // ==================== 兜底默认数据（JSON 拉取失败时使用，同时用于本地调试） ====================
  const DEFAULT_OC_NOT_DO = [
    "No Reserve",
  ];
  const DEFAULT_RESTRICTION_OC_LIST = [];
  const DEFAULT_MANAGER_CARE = [];
  const DEFAULT_PLUGIN_INFO = {
    announcement: "",
    help: {
      howTo: "OC 卡片已按推荐程度自动排序，从上到下、从左到右找空位加入即可。",
      colors: {
        green:  "你的成功率在最佳区间，优先选择。如果有停转的绿色岗位，优先加停转的。",
        yellow: "成功率在可接受范围，绿色没有合适的再考虑黄色。同样优先停转的。",
        red:    "成功率不达标，Join 按钮已禁用，请勿强行加入。",
        black:  "该岗位无成功率配置（1-6 级 OC 常见），可以加入，按成功率高的优先。",
      },
      features: [
        "OC 卡片和卡片内岗位均已自动排序，绿色优先",
        "空转时间：绿色 <1天，橙色 1-2天，红色 >2天",
        "红色横幅【这个OC不做】表示黑名单或高级无配置",
        "点击【已加载】可手动刷新云端数据",
        "点卡片上的【📖 任务描述】可查看 OC 原始任务描述",
      ],
      contact: "有 bug 请联系六神水和3明修复 🙏",
    },
  };
  const DEFAULT_INFLUENCE = {
    "Ship Happens":            { "Hustler": 25.98, "Assassin": 3.29, "Interrogator": 39.45, "Engineer": 15.62, "Spy": 15.66 },
    "Mob Mentality":           { "Looter #1": 33.9665, "Looter #2": 26.4885, "Looter #3": 18.3644, "Looter #4": 21.1805 },
    "Pet Project":             { "Kidnapper": 30.9268, "Muscle": 32.6288, "Picklock": 36.4444 },
    "First Aid and Abet":      { "Picklock": 26.0403, "Decoy": 30.7307, "Pickpocket": 43.229 },
    "Cash Me if You Can":      { "Thief #1": 54.1813, "Thief #2": 28.0422, "Lookout": 17.7764 },
    "Best of the Lot":         { "Picklock": 20.7337, "Car Thief": 19.5329, "Muscle": 43.6766, "Imitator": 16.0569 },
    "Market Forces":           { "Enforcer": 29.4021, "Negotiator": 27.229, "Lookout": 16.3665, "Arsonist": 4.4564, "Muscle": 22.546 },
    "Smoke and Wing Mirrors":  { "Car Thief": 50.8951, "Imitator": 27.1075, "Hustler #1": 9.0004, "Hustler #2": 12.997 },
    "Snow Blind":              { "Hustler": 48.4053, "Imitator": 34.569, "Muscle #1": 8.5129, "Muscle #2": 8.5128 },
    "Leave No Trace":          { "Techie": 29.011, "Negotiator": 34.1307, "Imitator": 36.8583 },
    "Counter Offer":           { "Robber": 35.9451, "Looter": 6.9988, "Hacker": 12.1275, "Picklock": 16.5353, "Engineer": 28.3934 },
    "Guardian Ángels":         { "Enforcer": 27.4044, "Hustler": 42.1025, "Engineer": 30.4931 },
    "Honey Trap":              { "Enforcer": 26.9843, "Muscle #1": 30.8656, "Muscle #2": 42.1502 },
    "Bidding War":             { "Robber #1": 7.101, "Driver": 12.5356, "Robber #2": 22.873, "Robber #3": 31.6705, "Bomber #1": 7.847, "Bomber #2": 17.9729 },
    "Sneaky Git Grab":         { "Imitator": 17.5398, "Pickpocket": 50.8319, "Hacker": 14.4818, "Techie": 17.1465 },
    "Blast from the Past":     { "Picklock #1": 10.8488, "Hacker": 12.0566, "Engineer": 24.0156, "Bomber": 15.6171, "Muscle": 34.5882, "Picklock #2": 2.8738 },
    "Break the Bank":          { "Robber": 12.6969, "Muscle #1": 13.5197, "Muscle #2": 10.1035, "Thief #1": 2.9307, "Muscle #3": 31.6526, "Thief #2": 29.0965 },
    "Stacking the Deck":       { "Cat Burglar": 23.4329, "Driver": 2.9567, "Hacker": 25.4383, "Imitator": 48.1721 },
    "Clinical Precision":      { "Imitator": 43.3153, "Cat Burglar": 18.9391, "Assassin": 16.0582, "Cleaner": 21.6875 },
    "Ace in the Hole":         { "Imitator": 21.0754, "Muscle #1": 18.2983, "Muscle #2": 24.6508, "Hacker": 28.3434, "Driver": 7.632 },
    "Window of Opportunity":   { "Engineer": 14.5534, "Looter #1": 19.5447, "Looter #2": 25.8023, "Muscle #1": 23.0868, "Muscle #2": 17.0128 },
    "Thou Shalt Not Steal":    { "Thief": 12.3966, "Pickpocket": 37.8568, "Picklock": 49.7465 },
    "Dish It Out":             { "Assassin": 37.338, "Engineer": 13.8671, "Muscle": 25.2438, "Saboteur #1": 14.6392, "Saboteur #2": 8.9117 },
    "Cleared for Takeoff":     { "Assassin": 18.1558, "Imitator": 24.939, "Interrogator": 25.1839, "Lookout": 8.3728, "Pickpocket": 12.032, "Techie": 11.3164 },
    "Lock Stock":              { "Muscle #1": 11.942, "Muscle #2": 11.942, "Hacker": 18.4076, "Smuggler": 17.4424, "Assassin": 40.266 },
    "Hostile Takeover":        { "Hacker": 11.1545, "Engineer": 15.2404, "Cat Burglar": 16.003, "Kidnapper": 12.9808, "Negotiator": 23.9526, "Muscle": 20.6687 },
    "Caught in the Crossfire": { "Assassin #1": 20, "Assassin #2": 20, "Sniper #1": 20, "Sniper #2": 20, "Enforcer": 20 },
  };
  const DEFAULT_CPRRange = {
    "Ship Happens": {
      "Hustler":       { greenRange: [70, 100], yellowRange: [65, 69] },
      "Assassin":      { greenRange: [70, 100], yellowRange: [60, 69] },
      "Engineer":      { greenRange: [60, 100], yellowRange: [0, 0] },
      "Interrogator":  { greenRange: [65, 100], yellowRange: [0, 0] },
      "Spy":           { greenRange: [65, 100], yellowRange: [0, 0] },
    },
    "Blast from the Past": {
      "Picklock #1":  { greenRange: [55, 100], yellowRange: [70, 100] },
      "Hacker":       { greenRange: [55, 100], yellowRange: [70, 100] },
      "Engineer":     { greenRange: [70, 100], yellowRange: [0, 0] },
      "Bomber":       { greenRange: [70, 100], yellowRange: [0, 0] },
      "Muscle":       { greenRange: [65, 100], yellowRange: [0, 0] },
      "Picklock #2":  { greenRange: [55, 100], yellowRange: [65, 100] },
    },
    "Break the Bank": {
      "Robber":     { greenRange: [65, 100], yellowRange: [0, 0] },
      "Muscle #1":  { greenRange: [65, 100], yellowRange: [0, 0] },
      "Muscle #2":  { greenRange: [65, 100], yellowRange: [60, 64] },
      "Thief #1":   { greenRange: [65, 100], yellowRange: [60, 64] },
      "Muscle #3":  { greenRange: [70, 100], yellowRange: [65, 69] },
      "Thief #2":   { greenRange: [65, 100], yellowRange: [0, 0] },
    },
    "Clinical Precision": {
      "Imitator":     { greenRange: [65, 100], yellowRange: [0, 0] },
      "Cat Burglar":  { greenRange: [60, 100], yellowRange: [0, 0] },
      "Assassin":     { greenRange: [60, 100], yellowRange: [0, 0] },
      "Cleaner":      { greenRange: [65, 100], yellowRange: [0, 0] },
    },
    "Window of Opportunity": {
      "Engineer":   { greenRange: [60, 100], yellowRange: [65, 100] },
      "Looter #1":  { greenRange: [65, 100], yellowRange: [74, 100] },
      "Looter #2":  { greenRange: [65, 100], yellowRange: [0, 0] },
      "Muscle #1":  { greenRange: [70, 100], yellowRange: [0, 0] },
      "Muscle #2":  { greenRange: [55, 100], yellowRange: [0, 0] },
    },
    "Cleared for Takeoff": {
      "Imitator":      { greenRange: [70, 100], yellowRange: [65, 69] },
      "Techie":        { greenRange: [55, 100], yellowRange: [0, 0] },
      "Pickpocket":    { greenRange: [65, 100], yellowRange: [55, 64] },
      "Lookout":       { greenRange: [55, 100], yellowRange: [65, 100] },
      "Assassin":      { greenRange: [70, 100], yellowRange: [65, 69] },
      "Interrogator":  { greenRange: [65, 100], yellowRange: [0, 0] },
    },
    "Caught in the Crossfire": {
      "Assassin #1":  { greenRange: [65, 100], yellowRange: [0, 0] },
      "Assassin #2":  { greenRange: [55, 100], yellowRange: [0, 0] },
      "Sniper #1":    { greenRange: [60, 100], yellowRange: [0, 0] },
      "Sniper #2":    { greenRange: [65, 100], yellowRange: [0, 0] },
      "Enforcer":     { greenRange: [65, 100], yellowRange: [0, 0] },
    },
  };

  // ==================== 状态显示 ====================

  let msgContainer = null;
  let membershipContainer = null;
  // null=尚未判定；"joined"=已加入；"not-joined"=确定未加入；"unknown"=证据不足（不提示）
  let membershipState = null;
  let syncCooldown = false;

  function getNativeOcIcon(statusList) {
    const list = statusList || document.querySelector('#sidebarroot ul[class*="status-icons_"]');
    if (!list || !isElementVisible(list)) return null;
    // 优先按 aria-label 认：OC 未满/已满、招募/计划/进行中的图标文案都以 Organized Crime 开头。
    // 不要写死冒号：Torn 换分隔符（"Organized Crime: Recruiting" / "Organized Crime Recruiting"）时前缀匹配照样成立
    const byLabel = list.querySelector('[aria-label^="Organized Crime" i]');
    if (byLabel && isElementVisible(byLabel)) return byLabel;
    // 少数布局里图标没有 aria-label，只保留指向 crimes 页签的链接
    return list.querySelector('a[href*="/tab=crimes"]');
  }

  // 飞行/海外时 Torn 会把状态栏整块换成旅行卡，原生 OC 图标的“缺失”不能当作“未加入”
  function isTravelingPage() {
    const data = document.body?.dataset;
    return data?.traveling === "true" || data?.abroad === "true";
  }

  // 隐藏的侧栏（手机布局里常见）不能当成“状态栏存在”，否则会误判成未加入
  function isElementVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function removeSidebarOcReminder() {
    document.getElementById("sh-oc-missing-sidebar")?.remove();
    document.getElementById("sh-oc-missing-headline")?.remove();
    document.getElementById("sh-oc-missing-icon")?.remove();
  }

  // 独立于 TornTools：只锚定 Torn 原生 sidebarroot 和 status-icons_。
  // 原生正在进行 OC 图标不存在时，显示侧栏文字和一个醒目的 O。
  function reconcileSidebarOcReminder() {
    // 飞行途中或身处海外时，Torn 会把 OC 状态改成另一种信息卡，不在原生图标栏里；此时不显示“未加入”避免误报
    if (isTravelingPage()) { removeSidebarOcReminder(); return; }

    const sidebar = document.getElementById("sidebarroot");
    const statusList = sidebar?.querySelector('ul[class*="status-icons_"]');
    if (!statusList) { removeSidebarOcReminder(); return; }
    if (getNativeOcIcon(statusList)) { removeSidebarOcReminder(); return; }

    if (!document.getElementById("sh-oc-missing-style")) {
      const style = document.createElement("style");
      style.id = "sh-oc-missing-style";
      style.textContent = `
        #sh-oc-missing-sidebar { box-sizing:border-box; width:100%; padding:4px 10px; font-size:12px; line-height:18px; border-top:1px solid rgba(128,128,128,.35); }
        #sh-oc-missing-sidebar a { color:#e67700 !important; font-weight:700; text-decoration:none; }
        #sh-oc-missing-headline { display:inline; margin-right:8px; color:#ff922b !important; font-weight:700; text-decoration:none; white-space:nowrap; cursor:pointer; }
        #sh-oc-missing-headline::after { content:" | "; margin-left:8px; color:rgba(160,160,160,.7); }
        #sh-oc-missing-icon > a { display:flex !important; align-items:center; justify-content:center; width:100% !important; height:100% !important; box-sizing:border-box; border-radius:50%; background:#d35400 !important; color:#fff !important; font:900 14px/1 Arial,sans-serif !important; text-align:center; text-decoration:none !important; box-shadow:0 0 4px rgba(211,84,0,.85); }
        @media screen and (max-width:784px) {
          #sh-oc-missing-sidebar { display:none !important; }
        }
      `;
      document.head.appendChild(style);
    }

    const ticker = Array.from(document.querySelectorAll("#topHeaderBanner .scroll-wrap"))
      .find((el) => el.querySelector("a.headline, .headline-content"));
    if (ticker) {
      document.getElementById("sh-oc-missing-sidebar")?.remove();
      if (!document.getElementById("sh-oc-missing-headline")) {
        const content = ticker.querySelector(".headline-content");
        const hint = document.createElement("span");
        hint.id = "sh-oc-missing-headline";
        hint.textContent = "OC: 还未加入";
        hint.title = "打开帮派 OC 页面";
        hint.setAttribute("role", "link");
        hint.tabIndex = 0;
        const openOc = (e) => {
          e.preventDefault();
          e.stopPropagation();
          location.href = "/factions.php?step=your#/tab=crimes";
        };
        hint.addEventListener("click", openOc);
        hint.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") openOc(e);
        });
        content.insertBefore(hint, content.firstChild);
      }
    } else {
      document.getElementById("sh-oc-missing-headline")?.remove();
      if (!document.getElementById("sh-oc-missing-sidebar")) {
        const row = document.createElement("div");
        row.id = "sh-oc-missing-sidebar";
        const link = document.createElement("a");
        link.href = "/factions.php?step=your#/tab=crimes";
        link.textContent = "OC: 还未加入";
        row.appendChild(link);
        statusList.parentElement.insertAdjacentElement("afterend", row);
      }
    }

    if (!document.getElementById("sh-oc-missing-icon")) {
      const item = document.createElement("li");
      item.id = "sh-oc-missing-icon";
      const link = document.createElement("a");
      link.href = "/factions.php?step=your#/tab=crimes";
      link.textContent = "O";
      link.title = "OC: 还未加入";
      link.setAttribute("aria-label", "OC: 还未加入");
      item.appendChild(link);
      statusList.insertBefore(item, statusList.firstChild);
    }
  }

  function startSidebarOcReminder() {
    reconcileSidebarOcReminder();
    // 轻量轮询避免依赖 TornTools，也能应对 React 整个替换 sidebarroot
    setInterval(reconcileSidebarOcReminder, 2000);
  }

  function getStatusContainerParent() {
    const linksWrap = document.querySelector(".links-top-wrap");
    if (linksWrap) return linksWrap;
    const linksList = document.querySelector("#top-page-links-list");
    if (linksList) return linksList;
    const h4 = document.querySelector("#skip-to-content");
    if (h4) {
      const contentTitle = h4.closest(".content-title");
      if (contentTitle) return contentTitle;
    }
    return document.body;
  }

  function createStatusContainer() {
    const existingContainer = document.getElementById("feishu-sync-status");
    if (existingContainer) {
      msgContainer = existingContainer;
      return msgContainer;
    }
    if (msgContainer) return msgContainer;

    msgContainer = document.createElement("div");
    msgContainer.id = "feishu-sync-status";
    Object.assign(msgContainer.style, {
      display: "inline-flex",
      alignItems: "center",
      padding: "3px 8px",
      marginLeft: "60px",
      borderRadius: "4px",
      fontSize: "12px",
      color: "#fff",
      fontFamily: "inherit",
      cursor: "pointer",
      flexShrink: "0",
    });

    if (!document.getElementById("feishu-sync-style")) {
      const style = document.createElement("style");
      style.id = "feishu-sync-style";
      style.textContent = `
        #feishu-sync-status { max-width: 100px; flex-shrink: 0; overflow: hidden; justify-content: center; }
        #feishu-sync-status .feishu-status-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 0; }
        #feishu-sync-status .feishu-status-time { font-size: 10px; opacity: 0.8; margin-left: 4px; white-space: nowrap; flex-shrink: 0; }
      `;
      document.head.appendChild(style);
    }

    const parent = getStatusContainerParent();
    const linksList = parent.querySelector("#top-page-links-list");
    if (linksList) {
      parent.insertBefore(msgContainer, linksList.nextSibling);
    } else {
      parent.insertBefore(msgContainer, parent.firstChild);
    }

    // 帮助按钮，插在状态按钮旁边
    if (!document.getElementById("oc-help-btn")) {
      const helpBtn = document.createElement("div");
      helpBtn.id = "oc-help-btn";
      helpBtn.textContent = "查看插件说明";
      Object.assign(helpBtn.style, {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "3px 8px",
        marginLeft: "6px",
        borderRadius: "4px",
        background: "#4a5568",
        color: "#fff",
        fontSize: "12px",
        fontWeight: "700",
        cursor: "pointer",
        flexShrink: "0",
        userSelect: "none",
      });
      helpBtn.addEventListener("click", showHelpModal);
      msgContainer.parentNode.insertBefore(helpBtn, msgContainer.nextSibling);
    }

    return msgContainer;
  }

  function getCurrentPlayerId() {
    const el = document.getElementById("torn-user");
    if (!el || !el.value) return null;
    try {
      const id = JSON.parse(el.value).id;
      return id == null ? null : String(id);
    } catch (e) {
      return null;
    }
  }

  function cardContainsPlayer(card, playerId) {
    if (!playerId) return false;
    return Array.from(card.querySelectorAll('a[href*="/profiles.php?XID="]')).some((a) => {
      try {
        return new URL(a.getAttribute("href"), location.origin).searchParams.get("XID") === playerId;
      } catch (e) {
        return false;
      }
    });
  }

  function createMembershipContainer() {
    const existing = document.getElementById("oc-membership-status");
    if (existing) { membershipContainer = existing; return existing; }
    if (membershipContainer && document.body.contains(membershipContainer)) return membershipContainer;

    const sync = createStatusContainer();
    membershipContainer = document.createElement("div");
    membershipContainer.id = "oc-membership-status";
    membershipContainer.textContent = "⚠ 还未加入 OC";
    Object.assign(membershipContainer.style, {
      display: "none", alignItems: "center", justifyContent: "center",
      padding: "3px 8px", marginLeft: "6px", borderRadius: "4px",
      background: "#c46a16", color: "#fff", fontSize: "12px",
      fontWeight: "700", flexShrink: "0", whiteSpace: "nowrap",
    });
    const help = document.getElementById("oc-help-btn");
    sync.parentNode.insertBefore(membershipContainer, help || sync.nextSibling);
    return membershipContainer;
  }

  // 是否已加入 OC：只表态能证明的结论，证明不了就返回 unknown（不提示，避免误报）。
  // 返回 { state, reason }，reason 用于控制台日志。
  // 4 种组合：
  //   未满 + 未飞行：未满的 OC 一定出现在 Recruiting 页，卡片里扫到自己的 XID → 已加入；
  //                  桌面侧栏另有原生 OC 图标可作第二证据。
  //   已满 + 未飞行：自己的卡片不在 Recruiting 页（转到 Planning/Active），扫不到自己 ≠ 未加入；
  //                  桌面靠侧栏图标判定，手机没有侧栏 → 无法判定。
  //   未满 + 飞行：  状态栏被旅行卡替换，图标缺失不能当作未加入，只能靠卡片。
  //   已满 + 飞行：  两个信号都没有 → 无法判定。
  function resolveMembershipState(cards) {
    const list = cards ? Array.from(cards) : [];
    const playerId = getCurrentPlayerId();

    // 证据 1：桌面侧栏的原生 OC 图标（OC 未满/已满都在）
    if (getNativeOcIcon()) {
      return { state: "joined", reason: "侧栏有原生 OC 状态图标" };
    }

    // 证据 2：当前页任意卡片里出现自己的 XID
    if (playerId && list.length && list.some((card) => cardContainsPlayer(card, playerId))) {
      return { state: "joined", reason: "当前页卡片里扫到自己的 XID" };
    }

    // 飞行/海外：状态栏不可信，卡片可能还没渲染
    if (isTravelingPage()) {
      return { state: "unknown", reason: "飞行/海外，状态栏被旅行卡替换且卡片里没有自己" };
    }

    // 桌面：状态栏存在却没有 OC 图标 → 确定不在 OC 里
    if (isElementVisible(document.querySelector('#sidebarroot ul[class*="status-icons_"]'))) {
      return { state: "not-joined", reason: "桌面状态栏存在但没有 OC 图标" };
    }

    // 手机布局没有状态栏，而满员的 OC 又不在当前页 → 判定不了，宁可不提示
    return { state: "unknown", reason: "无可视状态栏（手机布局）且卡片里没有自己，满员 OC 可能不在当前页" };
  }

  function updateMembershipStatus(cards) {
    const box = createMembershipContainer();
    const { state, reason } = resolveMembershipState(cards);

    // 首次判定和状态变化时各打一条 info，避免每秒刷屏
    if (membershipState === null || state !== membershipState) {
      const from = membershipState === null ? "首次判定" : membershipState;
      console.info(`[SH OC] 是否已加入 OC：${from} → ${state}（${reason}）`);
      membershipState = state;
    }

    box.style.display = membershipState === "not-joined" ? "inline-flex" : "none";
  }

  /**
   * 检查并展示公告（announcement 不为空时显示，每次数据加载后触发）
   * 同一条公告只展示一次（用 GM 存储记录已读 hash）
   */
  function showAnnouncement() {
    const info = GM_getValue(GM_STORAGE_KEYS.PLUGIN_INFO, null);
    const announcement = info?.announcement || "";
    if (!announcement.trim()) return;

    // 用公告内容的简单 hash 判断是否已读
    const seenKey = "oc_announcement_seen_SH";
    const seenHash = GM_getValue(seenKey, "");
    const currentHash = announcement.length + "_" + announcement.charCodeAt(0);
    if (seenHash === currentHash) return;

    if (document.getElementById("oc-announcement-banner")) return;

    const banner = document.createElement("div");
    banner.id = "oc-announcement-banner";
    Object.assign(banner.style, {
      position: "fixed", top: "0", left: "0", right: "0",
      background: "#2c3e50", color: "#fff",
      zIndex: "99999998",
      padding: "10px 16px",
      display: "flex", alignItems: "center", justifyContent: "space-between",
      fontSize: "13px", lineHeight: "1.5",
      boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
    });

    banner.innerHTML = `
      <span>📢 ${announcement}</span>
      <button id="oc-announcement-close" style="background:rgba(255,255,255,0.2); border:none; color:#fff; padding:4px 10px; border-radius:4px; cursor:pointer; font-size:12px; margin-left:12px; flex-shrink:0;">知道了</button>
    `;

    document.body.appendChild(banner);

    document.getElementById("oc-announcement-close").addEventListener("click", () => {
      GM_setValue(seenKey, currentHash);
      banner.remove();
    });
  }

  function showHelpModal() {
    if (document.getElementById("oc-help-modal")) return;

    // 从存储读取，降级到硬编码默认值
    const info = GM_getValue(GM_STORAGE_KEYS.PLUGIN_INFO, null);
    const help = info?.help || {};
    const colors = help.colors || {};
    const defHelp = DEFAULT_PLUGIN_INFO.help;
    const features = help.features || defHelp.features;
    const howTo   = help.howTo   || defHelp.howTo;
    const contact = help.contact || defHelp.contact;

    const green  = colors.green  || defHelp.colors.green;
    const yellow = colors.yellow || defHelp.colors.yellow;
    const red    = colors.red    || defHelp.colors.red;
    const black  = colors.black  || defHelp.colors.black;

    const featuresHtml = features.map(f => {
      // 特殊处理"这个OC不做"高亮
      const highlighted = f.replace(
        /【这个OC不做】/g,
        `<span style="background:rgba(201,42,42,1); color:#fff; padding:1px 6px; border-radius:3px; font-size:12px;">这个OC不做</span>`
      );
      return `<li>${highlighted}</li>`;
    }).join("");

    const modal = document.createElement("div");
    modal.id = "oc-help-modal";
    Object.assign(modal.style, {
      position: "fixed", top: "0", left: "0", width: "100%", height: "100%",
      background: "rgba(0,0,0,0.6)", zIndex: "99999999",
      display: "flex", justifyContent: "center", alignItems: "center",
    });

    modal.innerHTML = `
      <div style="background:#2c3e50; color:#fff; border-radius:10px; width:90%; max-width:460px; padding:24px; font-family:inherit; box-shadow:0 10px 30px rgba(0,0,0,0.5); font-size:13px; line-height:1.7;">
        <div style="font-size:16px; font-weight:bold; margin-bottom:16px;">📖 大锅饭 OC 插件说明</div>

        <div style="margin-bottom:14px;">
          <div style="font-weight:bold; margin-bottom:6px;">如何找岗位</div>
          <div style="color:#ccc;">${howTo}</div>
        </div>

        <div style="margin-bottom:6px; font-weight:bold;">岗位圆点颜色含义</div>

        <div style="margin-bottom:10px; display:flex; align-items:flex-start; gap:8px;">
          <span style="display:inline-block; width:12px; height:12px; border-radius:50%; background:#62a362; flex-shrink:0; margin-top:3px;"></span>
          <div><span style="color:#62a362; font-weight:bold;">绿色 — 推荐加入</span><br><span style="color:#ccc;">${green}</span></div>
        </div>

        <div style="margin-bottom:10px; display:flex; align-items:flex-start; gap:8px;">
          <span style="display:inline-block; width:12px; height:12px; border-radius:50%; background:rgba(240,140,0,1); flex-shrink:0; margin-top:3px;"></span>
          <div><span style="color:rgba(240,140,0,1); font-weight:bold;">黄色 — 也能加</span><br><span style="color:#ccc;">${yellow}</span></div>
        </div>

        <div style="margin-bottom:10px; display:flex; align-items:flex-start; gap:8px;">
          <span style="display:inline-block; width:12px; height:12px; border-radius:50%; background:rgba(201,42,42,1); flex-shrink:0; margin-top:3px;"></span>
          <div><span style="color:rgba(201,42,42,1); font-weight:bold;">红色 — 别加</span><br><span style="color:#ccc;">${red}</span></div>
        </div>

        <div style="margin-bottom:14px; display:flex; align-items:flex-start; gap:8px;">
          <span style="display:inline-block; width:12px; height:12px; border-radius:50%; background:rgba(0,0,0,0.75); flex-shrink:0; margin-top:3px; box-shadow:0 0 0 1px #666;"></span>
          <div><span style="font-weight:bold;">黑色 — 无数据</span><br><span style="color:#ccc;">${black}</span></div>
        </div>

        <hr style="border-color:#444; margin:16px 0;">

        <div style="font-weight:bold; margin-bottom:8px;">其他功能</div>
        <ul style="color:#ccc; padding-left:18px; margin:0 0 14px 0;">${featuresHtml}</ul>

        <div style="color:#aaa; font-size:12px;">${contact}</div>

        <div style="text-align:right; margin-top:16px;">
          <button id="oc-help-close" style="padding:6px 16px; border:none; background:#62a362; color:#fff; border-radius:6px; cursor:pointer; font-size:13px;">关闭</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    document.getElementById("oc-help-close").addEventListener("click", () => modal.remove());
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
  }

  function showLoadingMessage() {
    const container = createStatusContainer();
    container.style.background = "#4682b4";
    container.innerHTML = `<span class="feishu-status-text">加载中...</span>`;
    container.style.cursor = "default";
    container.onclick = null;
    container.style.display = "flex";
  }

  function showSuccessMessage(showTimestamp = false) {
    const container = createStatusContainer();
    container.style.background = "#62a362";
    let innerHTML = '<span class="feishu-status-text">已加载</span>';
    if (showTimestamp) {
      const lastUpdate = GM_getValue(GM_STORAGE_KEYS.LAST_UPDATE, null);
      const agoStr = lastUpdate ? getTimeAgo(lastUpdate) : "从未更新";
      innerHTML += `<span class="feishu-status-time">${agoStr}</span>`;
    }
    container.innerHTML = innerHTML;
    container.style.cursor = "pointer";
    container.onclick = onManualSyncClick;
    container.style.display = "flex";
  }

  function showErrorMessage(msg) {
    const container = createStatusContainer();
    container.style.background = "#c92a2a";
    container.innerHTML = `<span class="feishu-status-text">失败</span>`;
    container.style.cursor = "pointer";
    container.onclick = onManualSyncClick;
    container.style.display = "flex";
  }

  async function onManualSyncClick() {
    if (syncCooldown) return;
    syncCooldown = true;
    setTimeout(() => { syncCooldown = false; }, 500);

    removeAllMessages();
    showLoadingMessage();

    try {
      await fetchAllDataFromJSON();
      showSuccessMessage(true);
    } catch (error) {
      showErrorMessage(error.message);
    }

    loadDataFromStorage();
    applyOverlays();
  }

  function removeAllMessages() {
    const existingContainer = document.getElementById("feishu-sync-status");
    if (existingContainer) {
      msgContainer = existingContainer;
      msgContainer.style.display = "flex";
      return;
    }
    if (msgContainer) {
      msgContainer.style.display = "none";
    }
  }

  // ==================== JSON 数据拉取（替换飞书） ====================

  /**
   * 拉一路配置：HTTP 200 且 JSON 能解析才算成功
   * 返回 { promise, abort }
   */
  function fetchConfigFromUrl(url) {
    let req = null;
    const promise = new Promise((resolve, reject) => {
      req = GM_xmlhttpRequest({
        method: "GET",
        url: url,
        responseType: "text",
        headers: {
          "Accept": "application/json",
        },
        onload: function (response) {
          if (response.status !== 200) {
            reject(new Error(`HTTP ${response.status}`));
            return;
          }
          try {
            resolve(JSON.parse(response.responseText));
          } catch (e) {
            reject(new Error("JSON 解析失败: " + e.message));
          }
        },
        onerror: function (error) {
          reject(new Error(`网络请求失败: ${error.status || "unknown"}`));
        },
        ontimeout: function () {
          reject(new Error("请求超时"));
        },
        timeout: JSON_CONFIG.timeoutMs,
      });
    });
    return { promise, abort: () => { try { req && req.abort && req.abort(); } catch (e) {} } };
  }

  /**
   * 所有地址并行拉，第一个成功的生效，其余忽略；全部失败才 reject
   */
  function fetchFirstConfig(urls) {
    return new Promise((resolve, reject) => {
      const reqs = urls.map(fetchConfigFromUrl);
      const errors = [];
      let done = false;
      let failed = 0;
      reqs.forEach((r, i) => {
        r.promise.then((data) => {
          if (done) return;
          done = true;
          reqs.forEach((o, j) => { if (j !== i) o.abort(); });
          resolve({ data, url: urls[i] });
        }, (e) => {
          errors[i] = `${urls[i]} -> ${e.message}`;
          if (++failed === urls.length && !done) {
            reject(new Error("全部配置地址拉取失败: " + errors.join(" | ")));
          }
        });
      });
    });
  }

  /**
   * 从远程 JSON URL（gitee / GitHub 并行）拉取全部数据并写入 GM 存储
   */
  function fetchAllDataFromJSON() {
    console.log("[JSON] 开始拉取配置数据...");

    return fetchFirstConfig(JSON_CONFIG.urls).then(({ data, url }) => {
      // 直接使用 JSON 中的数据（无需 transform）
      const influence          = data.INFLUENCE          || {};
      const cprRange           = data.CPRRange           || {};
      const ocNotDo            = data.OC_NOT_DO          || [];
      const restrictionOcList  = data.RESTRICTION_OC_LIST|| [];
      const managerCare        = data.MANAGER_CARE       || [];
      const pluginInfo         = data.PLUGIN_INFO        || null;

      GM_setValue(GM_STORAGE_KEYS.INFLUENCE,           influence);
      GM_setValue(GM_STORAGE_KEYS.CPRRange,            cprRange);
      GM_setValue(GM_STORAGE_KEYS.OC_NOT_DO,           ocNotDo);
      GM_setValue(GM_STORAGE_KEYS.RESTRICTION_OC_LIST, restrictionOcList);
      GM_setValue(GM_STORAGE_KEYS.MANAGER_CARE,        managerCare);
      GM_setValue(GM_STORAGE_KEYS.LAST_UPDATE,         Date.now());
      if (pluginInfo) GM_setValue(GM_STORAGE_KEYS.PLUGIN_INFO, pluginInfo);

      console.log(`[JSON] 数据拉取成功! 来源: ${url}`);
      console.log(`[JSON]   - OC_NOT_DO: ${ocNotDo.length} 条`);
      console.log(`[JSON]   - RESTRICTION_OC_LIST: ${restrictionOcList.length} 条`);
      console.log(`[JSON]   - MANAGER_CARE: ${managerCare.length} 条`);
      console.log(`[JSON]   - INFLUENCE: ${Object.keys(influence).length} 个OC`);
      console.log(`[JSON]   - CPRRange: ${Object.keys(cprRange).length} 个OC`);
      console.log(`[JSON]   - 更新时间: ${new Date().toLocaleString()}`);
    });
  }

  function loadDataFromStorage() {
    const ocNotDoData      = GM_getValue(GM_STORAGE_KEYS.OC_NOT_DO,           null);
    const restrictionData  = GM_getValue(GM_STORAGE_KEYS.RESTRICTION_OC_LIST, null);
    const managerCareData  = GM_getValue(GM_STORAGE_KEYS.MANAGER_CARE,        null);
    const influenceData    = GM_getValue(GM_STORAGE_KEYS.INFLUENCE,           null);
    const cprRangeData     = GM_getValue(GM_STORAGE_KEYS.CPRRange,            null);

    OC_NOT_DO          = new Set(ocNotDoData     || []);
    RESTRICTION_OC_LIST= new Set(restrictionData || []);
    MANAGER_CARE       = new Set(managerCareData || DEFAULT_MANAGER_CARE);
    INFLUENCE          = influenceData || {};
    CPRRange           = cprRangeData  || {};

    applyDefaultData();

    const lastUpdate    = GM_getValue(GM_STORAGE_KEYS.LAST_UPDATE, null);
    const lastUpdateStr = lastUpdate ? new Date(lastUpdate).toLocaleString() : "从未更新";
    const agoStr        = lastUpdate ? getTimeAgo(lastUpdate) : "";

    console.log("[JSON] 从存储加载数据:");
    console.log(`[JSON]   - OC_NOT_DO: ${OC_NOT_DO.size} 条`);
    console.log(`[JSON]   - RESTRICTION_OC_LIST: ${RESTRICTION_OC_LIST.size} 条`);
    console.log(`[JSON]   - INFLUENCE: ${Object.keys(INFLUENCE).length} 个OC`);
    console.log(`[JSON]   - CPRRange: ${Object.keys(CPRRange).length} 个OC`);
    console.log(`[JSON]   - 上次更新: ${lastUpdateStr} (${agoStr})`);
  }

  function applyDefaultData() {
    const influenceKeys = INFLUENCE ? Object.keys(INFLUENCE) : [];
    const cprRangeKeys  = CPRRange  ? Object.keys(CPRRange)  : [];

    if (OC_NOT_DO.size === 0 && influenceKeys.length === 0 && cprRangeKeys.length === 0) {
      if (isDebugMode) console.log("[数据] JSON数据为空，使用脚本内置默认数据");
      OC_NOT_DO           = new Set(DEFAULT_OC_NOT_DO);
      RESTRICTION_OC_LIST = new Set(DEFAULT_RESTRICTION_OC_LIST);
      MANAGER_CARE        = new Set(DEFAULT_MANAGER_CARE);
      INFLUENCE           = DEFAULT_INFLUENCE;
      CPRRange            = DEFAULT_CPRRange;
    }
  }

  function getTimeAgo(timestamp) {
    const diff    = Date.now() - timestamp;
    const days    = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours   = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    if (days > 0)  return `${days}天${hours}小时前`;
    if (hours > 0) return `${hours}小时前`;
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    return `${minutes}分钟前`;
  }

  function shouldRefreshData() {

     if(isLocal){
     return false;
     }
    const lastUpdate = GM_getValue(GM_STORAGE_KEYS.LAST_UPDATE, null);
    const hasData    = GM_getValue(GM_STORAGE_KEYS.INFLUENCE,    null) !== null;

    if (!hasData) {
      console.log("[JSON] 存储中无数据，需要拉取");
      return true;
    }
    if (!lastUpdate) {
      console.log("[JSON] 存储中无时间戳，需要拉取");
      return true;
    }

    const cacheMs   = JSON_CONFIG.cacheHours * 60 * 60 * 1000;
    const isExpired = Date.now() - lastUpdate > cacheMs;

    if (isExpired) {
      console.log(`[JSON] 缓存已过期(超过${JSON_CONFIG.cacheHours}小时)，需要更新`);
      GM_setValue(GM_STORAGE_KEYS.INFLUENCE,           {});
      GM_setValue(GM_STORAGE_KEYS.CPRRange,            {});
      GM_setValue(GM_STORAGE_KEYS.OC_NOT_DO,           []);
      GM_setValue(GM_STORAGE_KEYS.RESTRICTION_OC_LIST, []);
      GM_setValue(GM_STORAGE_KEYS.MANAGER_CARE,        []);
      GM_setValue(GM_STORAGE_KEYS.LAST_UPDATE,         null);
      return true;
    }

    console.log(`[JSON] 缓存有效，无需更新`);
    return false;
  }

  async function initData() {
    window.__jsonSyncClick = onManualSyncClick;
    removeAllMessages();

    // 必须先载入本地/兜底配置，再做第一次卡片渲染；否则 7/8 级会因 CPRRange 暂时为空被误判为“不做”
    loadDataFromStorage();
    startWatchingForCrimesList(applyOverlays);
    watchForCustomControl();

    // isLocal 模式：强制使用本地硬编码数据，跳过GM存储和网络请求
    if (isLocal) {
      OC_NOT_DO           = new Set(DEFAULT_OC_NOT_DO);
      RESTRICTION_OC_LIST = new Set(DEFAULT_RESTRICTION_OC_LIST);
      MANAGER_CARE        = new Set(DEFAULT_MANAGER_CARE);
      INFLUENCE           = DEFAULT_INFLUENCE;
      CPRRange            = DEFAULT_CPRRange;
      showSuccessMessage(false);
      return;
    }

    if (shouldRefreshData()) {
      showLoadingMessage();
      fetchAllDataFromJSON()
        .then(() => {
          showSuccessMessage(true);
          loadDataFromStorage();
          requestAnimationFrame(() => applyOverlays());
          showAnnouncement();
        })
        .catch((error) => {
          showErrorMessage(error.message);
        });
    } else {
      showSuccessMessage(true);
      showAnnouncement();
    }
  }

  // ==================== 辅助工具函数 ====================

  function findMatchingCrimeName(inputName, dataSource) {
    const source = dataSource || INFLUENCE;
    const possibleMatches = Object.keys(source).filter((key) =>
      inputName.includes(key),
    );
    if (possibleMatches.length === 0) {
      if (isDebugMode) console.warn(`No matching crime found for "${inputName}"`);
      return null;
    }
    return possibleMatches.reduce((a, b) => (a.length > b.length ? a : b));
  }

  function getInfluence(crimeName, jobName) {
    const matchedCrime = findMatchingCrimeName(crimeName);
    if (!matchedCrime) return null;
    if (!INFLUENCE[matchedCrime]) {
      if (isDebugMode) console.warn(`Crime "${matchedCrime}" not found`);
      return null;
    }
    if (INFLUENCE[matchedCrime][jobName] === undefined) {
      if (isDebugMode) console.warn(`Job "${jobName}" not found in crime "${matchedCrime}"`);
      return null;
    }
    return INFLUENCE[matchedCrime][jobName];
  }

  function getCPRRange(crimeName, jobName) {
    const matchedCrime = findMatchingCrimeName(crimeName);
    if (!matchedCrime) return null;
    if (!CPRRange[matchedCrime]) {
      if (isDebugMode) console.warn(`CPR Range for crime "${matchedCrime}" not found`);
      return null;
    }
    if (CPRRange[matchedCrime][jobName] === undefined) {
      if (isDebugMode) console.warn(`CPR Range for job "${jobName}" not found in crime "${matchedCrime}"`);
      return null;
    }
    return CPRRange[matchedCrime][jobName];
  }

  // 岗位结构兼容：优先用 BSU 已验证仍稳定的 slotHeader_，旧布局类只作兜底
  function getSlotWrappers(card) {
    const headers = Array.from(card.querySelectorAll('[class*="slotHeader_"]'));
    if (headers.length) {
      return [...new Set(headers.map((header) => {
        let node = header.parentElement;
        while (node && node !== card && !node.querySelector('[class*="slotBody_"]')) node = node.parentElement;
        return node && node !== card ? node : header.parentElement;
      }).filter(Boolean))];
    }
    const oldContainer = card.querySelector('[class*="notOpening_"]');
    if (oldContainer) {
      return Array.from(oldContainer.children).filter((node) => node.querySelector('[class*="slotBody_"]'));
    }
    return [...new Set(Array.from(card.querySelectorAll('[class*="slotBody_"]')).map((body) => {
      let node = body.parentElement;
      while (node && node !== card && !node.querySelector('[class*="slotHeader_"]')) node = node.parentElement;
      return node && node !== card ? node : null;
    }).filter(Boolean))];
  }

  function getSlotsContainer(card) {
    const old = card.querySelector('[class*="notOpening_"]');
    if (old) return old;
    const wrappers = getSlotWrappers(card);
    if (!wrappers.length) return null;
    const parent = wrappers[0].parentElement;
    return parent && wrappers.every((w) => w.parentElement === parent) ? parent : null;
  }

  function getPlayerCPR(card, jobName) {
    const jobElements = getSlotWrappers(card);
    for (const element of jobElements) {
      const jobTitleEl = element.querySelector('[class*="title_"]');
      if (jobTitleEl && jobTitleEl.textContent.trim() === jobName) {
        const successChanceEl = element.querySelector('[class*="successChance_"]');
        if (successChanceEl) {
          return parseInt(successChanceEl.textContent.trim(), 10);
        }
        break;
      }
    }
    return null;
  }

  function checkCPRRangeStatus(card, crimeName, jobName) {
    const cprRanges = getCPRRange(crimeName, jobName);
    if (!cprRanges) return null;

    const playerCPR = getPlayerCPR(card, jobName);
    if (playerCPR === null) return "red";

    const [yellowMin, yellowMax] = cprRanges.yellowRange;
    if (yellowMin <= yellowMax && playerCPR >= yellowMin && playerCPR <= yellowMax) return "yellow";

    const [greenMin, greenMax] = cprRanges.greenRange;
    if (greenMin <= greenMax && playerCPR >= greenMin && playerCPR <= greenMax) return "green";

    return "red";
  }

  function getJobStatusInfo(card, crimeName, jobName) {
    const matchedCrime = findMatchingCrimeName(crimeName);

    if (matchedCrime && OC_NOT_DO.has(matchedCrime)) return "不参与";

    // lv7/lv8 无CPR数据 → 不参与
    const levelVal   = card ? card.querySelector('[class*="levelValue_"]') : null;
    const crimeLevel = levelVal ? parseInt(levelVal.textContent.trim(), 10) : 0;
    if (crimeLevel >= 7 && !findMatchingCrimeName(crimeName, CPRRange)) return "不参与";

    if (matchedCrime && RESTRICTION_OC_LIST.has(matchedCrime)) {
      const notOpening = getSlotsContainer(card);
      if (notOpening) {
        const memberCount = notOpening.querySelectorAll('[class*="slotBody_"][class*="validSlot_"]').length;
        if (memberCount === 0) return "不参与";
      }
    }

    let cprHint = null;
    const cprRanges = getCPRRange(crimeName, jobName);
    if (cprRanges) {
      const playerCPR = getPlayerCPR(card, jobName);
      if (playerCPR !== null) {
        const [yellowMin, yellowMax] = cprRanges.yellowRange;
        const [greenMin, greenMax]   = cprRanges.greenRange;

        // 黄色 = 次优，和 checkCPRRangeStatus 一样先判黄。
        // 黄区可以在绿区上面（CPR 高、留给更重要的岗位），也可以在绿区下面（软门槛：能进但不是最优）
        const inYellow = yellowMin <= yellowMax && playerCPR >= yellowMin && playerCPR <= yellowMax;
        if (inYellow) {
          cprHint = "CPR一般";
        } else if (playerCPR < greenMin) {
          cprHint = "CPR过低";
        } else if (playerCPR > greenMax) {
          cprHint = "CPR过高";
        } else if (greenMin <= greenMax && playerCPR >= greenMin && playerCPR <= greenMax) {
          cprHint = "CPR合适";
        }
      }
    }

    const idleInfo     = getIdleInfo(card, matchedCrime || crimeName);
    const isIdleTooLong= idleInfo && idleInfo.idleDays > 1;

    if (cprHint && isIdleTooLong) return `${cprHint}；空转时间过长`;
    if (cprHint)       return cprHint;
    if (isIdleTooLong) return "空转时间过长";
    return null;
  }

  function getIdleInfo(card, crimeName) {
    // 新 DOM 已移除 recruitRemainingTime_/waiting_/peopleJoined_；统一用主倒计时和空岗位数量
    const timerEl = getSafeTimerElement(card);
    if (!timerEl) return null;
    const remaining = timerEl.textContent.trim();
    const waitingCount = card.querySelectorAll('[class*="waitingJoin_"]').length;
    const idleDays = getIdleDays(remaining, waitingCount);
    return { idleDays, waitingCount };
  }

  function parseTimeToSeconds(timeText) {
    if (!timeText) return 0;
    const parts = timeText.split(":").map(Number);
    if (parts.length !== 4) return 0;
    const [dd, hh, mm, ss] = parts;
    return dd * 86400 + hh * 3600 + mm * 60 + ss;
  }

  function getIdleDays(remaining, waitingCount) {
    const totalSeconds    = parseTimeToSeconds(remaining);
    const occupiedSeconds = waitingCount * 86400;
    let idleSeconds       = totalSeconds - occupiedSeconds;
    if (idleSeconds < 0) idleSeconds = 0;
    return idleSeconds / 86400;
  }

  function calculateIdleTime(timeText, waitingCount) {
    if (!timeText || timeText === "") return "未知";
    const parts = timeText.split(":").map(Number);
    if (parts.length !== 4) return "无效时间";
    const [dd, hh, mm, ss] = parts;
    const totalSeconds    = dd * 86400 + hh * 3600 + mm * 60 + ss;
    const occupiedSeconds = waitingCount * 86400;
    let idleSeconds       = totalSeconds - occupiedSeconds;
    if (idleSeconds < 0) idleSeconds = 0;

    const days    = Math.floor(idleSeconds / 86400);
    const hours   = Math.floor((idleSeconds % 86400) / 3600);
    const minutes = Math.floor((idleSeconds % 3600) / 60);
    const seconds = idleSeconds % 60;
    const format  = (num) => num.toString().padStart(2, "0");
    return `${days}天 ${format(hours)}:${format(minutes)}:${format(seconds)}`;
  }

  function calcLocalTime(text) {
    if (!text || text === "") return "未知";
    const parts = text.split(":").map(Number);
    if (parts.length !== 4) return "无效时间";
    const [dd, hh, mm, ss] = parts;
    const totalSeconds = dd * 86400 + hh * 3600 + mm * 60 + ss;
    const end    = new Date(Date.now() + totalSeconds * 1000);
    const month  = String(end.getMonth() + 1).padStart(2, "0");
    const day    = String(end.getDate()).padStart(2, "0");
    const hour   = String(end.getHours()).padStart(2, "0");
    const minute = String(end.getMinutes()).padStart(2, "0");
    return `${month}-${day} ${hour}:${minute}`;
  }

  function getIdleColor(idleDays) {
    if (idleDays < 1) return COLORS.IDLE.good;
    if (idleDays >= 1 && idleDays <= 2) return COLORS.IDLE.warning;
    return COLORS.IDLE.bad;
  }

  function formatRecruitingTimer(waitingCount) {
    const totalSeconds = waitingCount * 86400;
    const days    = Math.floor(totalSeconds / 86400);
    const hours   = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${formatTime(days)}:${formatTime(hours)}:${formatTime(minutes)}:${formatTime(seconds)}`;
  }

  function getLocalDisplayInfo(crimeName, status, waitingCount, remaining, card) {
    if (OC_NOT_DO.has(crimeName)) {
      return { text: "这个OC不做", title: "该OC被标记为不参与", bgColor: COLORS.SPECIAL };
    }

    // lv7/lv8 无CPR数据 → 不做
    const levelVal   = card ? card.querySelector('[class*="levelValue_"]') : null;
    const crimeLevel = levelVal ? parseInt(levelVal.textContent.trim(), 10) : 0;
    if (crimeLevel >= 7 && !findMatchingCrimeName(crimeName, CPRRange)) {
      return { text: "这个OC不做", title: "高等级OC无CPR配置，不参与", bgColor: COLORS.SPECIAL };
    }

    if (card && RESTRICTION_OC_LIST.has(crimeName)) {
      const notOpening = getSlotsContainer(card);
      if (notOpening) {
        const memberCount = notOpening.querySelectorAll('[class*="validSlot_"]').length;
        if (memberCount === 0) {
          return { text: "这个OC不做", title: "该OC被标记为不参与", bgColor: COLORS.SPECIAL };
        }
      }
    }

    if (status === "paused" || status === "recruiting") {
      return { text: "现在加入立刻开跑！", title: "当前组织犯罪暂停或招募中，加入后立即开始", bgColor: COLORS.IDLE.good };
    }
    if (status === "expiring") {
      return { text: "即将过期！建议加入！", title: "当前组织犯罪即将过期，建议立即加入", bgColor: COLORS.IDLE.good };
    }
    if (status === "active") {
      if (waitingCount === 0) {
        return { text: "结束于 " + calcLocalTime(remaining), title: "本地结束时间", bgColor: statusColor(status) };
      }
      const idleDays = getIdleDays(remaining, waitingCount);
      return {
        text: "空转 " + calculateIdleTime(remaining, waitingCount),
        title: `加入后空转时间 = 倒计时 - 剩余空位数×24小时 (剩余空位: ${waitingCount})`,
        bgColor: getIdleColor(idleDays),
      };
    }
    return { text: "未知", title: "", bgColor: statusColor(status) };
  }

  function getBoxShadowStyle(cprStatus, idleDays) {
    if (cprStatus === "green" || cprStatus === "yellow") {
      if (idleDays < 1 && cprStatus === "green") return `inset 0 0 0 2px ${COLORS.JOIN_BOX.green}`;
      if (idleDays >= 1 && idleDays < 2)          return `inset 0 0 0 2px ${COLORS.JOIN_BOX.warning}`;
      if (idleDays > 2)                            return `inset 0 0 0 2px ${COLORS.JOIN_BOX.red}`;
    } else if (cprStatus === "red") {
      return `inset 0 0 0 2px ${COLORS.JOIN_BOX.red}`;
    }
    return "";
  }

  function applyCustomColorToOverlay(o) {
    // 상태와 타이머는 statusColor()가 설정한 색상을 유지, 이름/레벨만 통일
    o.nameEl.style.backgroundColor   = COLOR_CRIME_NAME_BG;
    o.nameEl.style.color             = COLOR_CRIME_NAME_TEXT;
    o.levelEl.style.backgroundColor  = COLOR_CRIME_NAME_BG;
    o.levelEl.style.color            = COLOR_CRIME_NAME_TEXT;
  }

  function getDisableInfo(isSpecial, cprStatus, playerCPR, cprRange) {
    if (isSpecial) return { shouldDisable: true, disableReason: "特殊OC，不参与" };

    if (cprStatus === "red") return { shouldDisable: true, disableReason: "CPR不合适" };

    return { shouldDisable: false, disableReason: "" };
  }

  // ==================== 状态判断 ====================

  // Torn 的 CSS Module 哈希会随前端构建变化；用语义前缀，并用倒计时文本筛掉岗位标题
  function getSafeTimerElement(card) {
    const phase = card.querySelector('[class*="phase_"]') || card;
    for (const el of phase.querySelectorAll('[class*="title_"]')) {
      if (/^\d{1,3}:\d{2}:\d{2}:\d{2}$/.test(el.textContent.trim())) return el;
    }
    return null;
  }

  function getStatus(card) {
    const phase = card.querySelector('[class*="phase_"]');
    if (!phase) return "";
    const icon = phase.querySelector('[class*="iconContainer_"]');
    if (icon) return icon.getAttribute("aria-label");
    return "";
  }

  function statusIcon(status) {
    if (status === "paused")             return "⏸ 暂停中";
    if (status === "active")             return "▶ 进行中";
    if (status === "recruiting")         return "⏹ 招募中";
    if (status === "expiring")           return "⚠︎ 过期中";
    if (status === "member unavailable") return "⏳︎ 等玩家";
    return "❓ 未知";
  }

  function statusColor(status) {
    if (status === "active")             return COLORS.STATUS.active;
    if (status === "paused")             return COLORS.STATUS.paused;
    if (status === "recruiting")         return COLORS.STATUS.recruiting;
    if (status === "expiring")           return COLORS.STATUS.expiring;
    if (status === "member unavailable") return COLORS.STATUS.memberUnavailable;
    return COLORS.STATUS.unknown;
  }

  // ==================== 核心功能函数 ====================

  let roleActionLockUntil = 0;
  let roleActionUnlockTimer = null;

  function armRoleActionLock(ms = 2500) {
    roleActionLockUntil = Math.max(roleActionLockUntil, Date.now() + ms);
    if (roleActionUnlockTimer) clearTimeout(roleActionUnlockTimer);
    roleActionUnlockTimer = setTimeout(() => scheduleCrimeRefresh(true), ms + 50);
  }

  function isRoleActionUiActive(card) {
    if (Date.now() < roleActionLockUntil) return true;
    const scope = card || document;
    if (scope.querySelector?.('[class*="confirm" i]')) return true;

    const root = card || document.querySelector("#faction-crimes-root, #faction-crimes, .faction-crimes-wrap, .content-wrapper");
    const text = root?.textContent || "";
    if (/Remove this role\?|Leave this role\?/i.test(text)) return true;

    const active = document.activeElement;
    const activeSlot = active?.closest?.('[class*="slotBody_"]');
    return !!(activeSlot && activeSlot.closest("[data-oc-id]") && activeSlot.querySelector('[class*="slotMenu_"]'));
  }

  // 从打开岗位菜单开始冻结；确认/取消节点消失后，定时重扫会恢复正常排序
  document.addEventListener("pointerdown", (e) => {
    const action = e.target.closest?.("[data-oc-id] button, [data-oc-id] a");
    if (!action) return;
    const label = `${action.textContent || ""} ${action.getAttribute("aria-label") || ""}`;
    if (/Leave Role|Remove from Role|Show available actions/i.test(label) || action.closest('[class*="confirm" i]')) {
      armRoleActionLock();
    }
  }, true);

  /**
   * 对卡片内岗位排序：已有人的岗位保持原位，空位按 INFLUENCE 权重从高到低排列
   */
  function sortSlotsInCard(card) {
    if (isRoleActionUiActive(card)) return;
    const notOpening = getSlotsContainer(card);
    if (!notOpening) return;

    const crimeName = card.querySelector('[class*="panelTitle_"]')?.textContent.trim() || "";
    const before = Array.from(notOpening.children);
    const slots = before.slice();

    // CPR状态映射到排序优先级：green=0, yellow=1, red/null=2
    const cprPriority = (status) => {
      if (status === "green")  return 0;
      if (status === "yellow") return 1;
      return 2;
    };

    slots.sort((a, b) => {
      const aIsValid = !!a.querySelector('[class*="slotBody_"][class*="validSlot_"]');
      const bIsValid = !!b.querySelector('[class*="slotBody_"][class*="validSlot_"]');

      // 已有人的岗位置前，保持原相对顺序
      if (aIsValid && !bIsValid) return -1;
      if (!aIsValid && bIsValid) return  1;
      if (aIsValid && bIsValid)  return  0;

      // 空位：先按CPR状态分组（绿→黄→红/null），同组内按规则排序
      const jobA = a.querySelector('[class*="title_"]')?.textContent.trim() || "";
      const jobB = b.querySelector('[class*="title_"]')?.textContent.trim() || "";

      const cprStatusA = checkCPRRangeStatus(card, crimeName, jobA);
      const cprStatusB = checkCPRRangeStatus(card, crimeName, jobB);
      const cprA = cprPriority(cprStatusA);
      const cprB = cprPriority(cprStatusB);
      if (cprA !== cprB) return cprA - cprB;

      const infA = getInfluence(crimeName, jobA) ?? -Infinity;
      const infB = getInfluence(crimeName, jobB) ?? -Infinity;

      // null 状态（无CPRRange数据，即1-4级OC）：按成功率决定排序方向
      if (cprStatusA === null && cprStatusB === null) {
        const playerCprA = getPlayerCPR(card, jobA) ?? 0;
        const playerCprB = getPlayerCPR(card, jobB) ?? 0;
        const aFit = playerCprA >= 60;
        const bFit = playerCprB >= 60;
        // 适合的排前面，不适合的排后面
        if (aFit && !bFit) return -1;
        if (!aFit && bFit) return  1;
        // 同为适合：权重从高到低
        if (aFit && bFit) return infB - infA;
        // 同为不适合：权重从低到高（占影响小的位置）
        return infA - infB;
      }

      // 黄色（次优）：按岗位重要程度（INFLUENCE 权重）从低到高，次优的人先占影响小的位置
      if (cprStatusA === "yellow") return infA - infB;

      // 绿色和红色：同组内按权重降序
      return infB - infA;
    });

    // 顺序没变就不动 DOM。每秒都重新 appendChild 会把岗位节点拆了再装，Torn 的"View Profile / Remove from Role"弹窗一碰就消失
    if (slots.every((slot, i) => slot === before[i])) return;
    slots.forEach((slot) => notOpening.appendChild(slot));
  }

  // ==================== 岗位提示气泡 ====================
  // 移动端浏览器会把原生 title 当成长按弹窗，显示后手指移开也不会消失。
  // 这里改成自绘气泡：鼠标悬停显示；角标还支持点一下显示、再点一下/点别处/4 秒后消失。
  const OC_TIP_ID = "oc-cpr-tip";
  let ocTipAnchor = null;
  let ocTipHideTimer = null;
  let ocTipDismissReady = false;

  function initOcTipDismiss() {
    if (ocTipDismissReady) return;
    ocTipDismissReady = true;
    document.addEventListener("pointerdown", (e) => {
      if (!ocTipAnchor) return;
      // 点在角标上交给角标自己的 click 处理（第二次点击=关闭）
      if (e.target?.closest?.(".oc-corner-index")) return;
      hideOcTip();
    }, true);
    window.addEventListener("scroll", () => hideOcTip(), true);
    window.addEventListener("resize", () => hideOcTip(), { passive: true });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideOcTip(); });
  }

  function getOcTipEl() {
    let el = document.getElementById(OC_TIP_ID);
    if (el) return el;
    el = document.createElement("div");
    el.id = OC_TIP_ID;
    Object.assign(el.style, {
      position: "fixed", left: "0", top: "0", zIndex: "2147483000",
      maxWidth: "220px", padding: "4px 8px", borderRadius: "4px",
      background: "rgba(20,20,20,0.95)", color: "#fff",
      fontSize: "12px", lineHeight: "1.5", textAlign: "left",
      pointerEvents: "none", display: "none",
      boxShadow: "0 2px 8px rgba(0,0,0,0.45)",
    });
    document.body.appendChild(el);
    return el;
  }

  function hideOcTip() {
    if (ocTipHideTimer) { clearTimeout(ocTipHideTimer); ocTipHideTimer = null; }
    ocTipAnchor = null;
    const el = document.getElementById(OC_TIP_ID);
    if (el) el.style.display = "none";
  }

  function showOcTip(anchor, text) {
    if (!anchor || !anchor.isConnected) { hideOcTip(); return; }
    const msg = (text || "").trim();
    if (!msg) { hideOcTip(); return; }

    const tip = getOcTipEl();
    tip.textContent = msg;
    tip.style.display = "block";
    tip.style.visibility = "hidden";

    const margin = 6;
    const a = anchor.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    let left = a.left + a.width / 2 - t.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth  - t.width  - margin));
    let top  = a.top - t.height - 8;
    if (top < margin) top = a.bottom + 8;
    top = Math.max(margin, Math.min(top, window.innerHeight - t.height - margin));

    tip.style.left = `${Math.round(left)}px`;
    tip.style.top  = `${Math.round(top)}px`;
    tip.style.visibility = "visible";
    ocTipAnchor = anchor;
  }

  // 文案放在 data-oc-tip 上，不再写 title。touch=true 允许点按显示（角标）；
  // 真实按钮（Join）只做鼠标悬停，避免触屏点按被气泡截走。
  function bindOcTip(el, options = {}) {
    if (!el || el.dataset.ocTipBound === "1") return;
    el.dataset.ocTipBound = "1";
    initOcTipDismiss();
    const text = () => el.dataset.ocTip || "";

    el.addEventListener("pointerenter", (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      if (text()) showOcTip(el, text());
    });
    el.addEventListener("pointerleave", (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      if (ocTipAnchor === el) hideOcTip();
    });

    if (!options.touch) return;
    el.addEventListener("click", (e) => {
      // 角标只是指示器，点它不要连带触发 Torn 的岗位菜单
      e.stopPropagation();
      if (ocTipAnchor === el) { hideOcTip(); return; }
      if (!text()) return;
      showOcTip(el, text());
      if (ocTipHideTimer) clearTimeout(ocTipHideTimer);
      ocTipHideTimer = setTimeout(() => { if (ocTipAnchor === el) hideOcTip(); }, 4000);
    });
  }

  function applyCornerNumbers(card) {
    const notOpening = getSlotsContainer(card);
    if (!notOpening) return;

    const titleEl   = card.querySelector('[class*="panelTitle_"]');
    const crimeName = titleEl ? titleEl.textContent.trim() : "Unknown";

    notOpening.style.overflow = "visible";

    Array.from(notOpening.children).forEach((child) => {
      const cs = getComputedStyle(child);
      if (cs.position === "static") child.style.position = "relative";
      child.style.overflow = "visible";

      const jobNameEl = child.querySelector('[class*="title_"]');
      const jobName   = jobNameEl ? jobNameEl.textContent.trim() : "Unknown";

      // 复用角标节点：每秒删了重建会让移动端气泡丢锚点，也白白拆装 DOM
      const badges = Array.from(child.children).filter((node) => node.classList?.contains("oc-corner-index"));
      let badge = badges[0];
      badges.slice(1).forEach((node) => node.remove());

      if (!badge) {
        badge = document.createElement("div");
        badge.className = "oc-corner-index";
        Object.assign(badge.style, {
          position: "absolute", right: "-4px", bottom: "-4px", zIndex: "5",
          width: "10px", height: "10px", lineHeight: "1",
          borderRadius: "999px",
          boxShadow: "0 0 0 2px rgba(0,0,0,0.35)", pointerEvents: "auto", userSelect: "none",
        });
        child.appendChild(badge);
        bindOcTip(badge, { touch: true });
      }

      const cprStatus = checkCPRRangeStatus(card, crimeName, jobName);
      let bgColor = COLORS.CPR.default;
      if (cprStatus === "yellow")     bgColor = COLORS.CPR.yellow;
      else if (cprStatus === "green") bgColor = COLORS.CPR.green;
      else if (cprStatus === "red")   bgColor = COLORS.CPR.red;
      badge.style.background = bgColor;

      // 只用自定义气泡；顺手清掉旧版本可能留在节点上的 title
      badge.dataset.ocTip = getJobStatusInfo(card, crimeName, jobName) || "";
      if (badge.hasAttribute("title")) badge.removeAttribute("title");
    });

    // 宿主被 React 换掉后气泡不会自己消失
    if (ocTipAnchor && !ocTipAnchor.isConnected) hideOcTip();
  }

  function ensureOverlay(card) {
    const scenario = card.querySelector('[class*="scenario_"]');
    if (!scenario) return;
    if (scenario.querySelector("[data-oc-overlay]")) return;
    if (scenario.querySelector('[class*="failed_"]')) return;
    if (scenario.querySelector('[class*="success_"]')) return;

    Array.from(scenario.children).forEach((child) => { child.style.display = "none"; });
    // 新 DOM 把任务描述移到了 scenario 外面；简化模式默认隐藏，点“任务描述”再展开副本
    const nativeDescription = card.querySelector('[class*="description_"]');
    if (nativeDescription) nativeDescription.style.display = "none";

    scenario.style.position = "relative";
    const overlay = document.createElement("div");
    overlay.dataset.ocOverlay = "1";
    Object.assign(overlay.style, {
      display: "flex", alignItems: "flex-start", flexWrap: "wrap", gap: "6px",
      padding: "8px 8px", background: "rgba(255, 255, 255, 0.45)",
      fontSize: "12px", color: "#fff", pointerEvents: "none",
      width: "100%", maxWidth: "100%", boxSizing: "border-box",
    });

    const makeBlock = (el, minWidth = "auto", flex = "0 0 auto") => {
      Object.assign(el.style, {
        display: "block", padding: "4px 6px", borderRadius: "4px",
        minWidth, flex, textAlign: "center", whiteSpace: "nowrap",
      });
      return el;
    };

    const statusEl = makeBlock(document.createElement("span"), "60px", "0 0 auto");
    const timerEl  = makeBlock(document.createElement("span"), "70px", "0 0 auto");
    timerEl.style.fontVariantNumeric = "tabular-nums";
    const localEl  = makeBlock(document.createElement("span"), "0", "1 1 auto");
    localEl.style.overflow  = "hidden";
    localEl.style.maxWidth  = "calc(100% - 136px)";
    const nameEl   = makeBlock(document.createElement("span"), "0", "1 1 auto");
    nameEl.style.overflow    = "hidden";
    nameEl.style.textOverflow= "ellipsis";
    nameEl.style.maxWidth    = "calc(100% - 52px)";
    const levelEl  = makeBlock(document.createElement("span"), "40px", "0 0 auto");
    levelEl.style.fontWeight = "700";

    const firstGroup = document.createElement("div");
    Object.assign(firstGroup.style, { display: "flex", alignItems: "center", gap: "6px", flex: "1 1 auto", minWidth: "0" });
    firstGroup.append(statusEl, timerEl, localEl);

    const secondGroup = document.createElement("div");
    Object.assign(secondGroup.style, { display: "flex", alignItems: "center", gap: "6px", flex: "1 1 auto", minWidth: "0" });
    secondGroup.append(nameEl, levelEl);

    // 展开按钮：点击后显示/隐藏原始描述内容
    const toggleBtn = document.createElement("button");
    toggleBtn.textContent = "📖 任务描述";
    Object.assign(toggleBtn.style, {
      padding: "3px 8px", borderRadius: "4px",
      border: "1px solid rgba(255,255,255,0.5)",
      background: "rgba(70,130,180,0.8)", color: "#fff",
      fontSize: "11px", fontWeight: "600",
      cursor: "pointer", flexShrink: "0",
      pointerEvents: "auto",
      letterSpacing: "0.3px",
    });
    toggleBtn.addEventListener("click", () => {
      const card = scenario.closest("[data-oc-id]");
      if (!card) return;

      // 已存在则移除（收起）
      const existingDesc = card.nextElementSibling?.dataset?.ocDesc;
      if (existingDesc) {
        card.nextElementSibling.remove();
        toggleBtn.textContent = "📖 任务描述";
        return;
      }

      // 新 DOM 的任务描述在 scenario 外面的 descriptionText_ 中；旧 DOM 才在 scenario 子元素里
      const descriptionText = card.querySelector('[class*="descriptionText_"]') || card.querySelector('[class*="description_"]');
      const descText = descriptionText
        ? (descriptionText.innerText || descriptionText.textContent).trim()
        : Array.from(scenario.children)
          .filter((el) => !el.dataset.ocOverlay)
          .map((el) => el.innerText || el.textContent)
          .join("\n").trim();
      if (!descText) return;

      // 插入到卡片下方
      const descDiv = document.createElement("div");
      descDiv.dataset.ocDesc = "1";
      Object.assign(descDiv.style, {
        padding: "10px 14px",
        background: "rgba(0,0,0,0.75)",
        color: "#ccc",
        fontSize: "13px",
        lineHeight: "1.7",
        borderRadius: "0 0 6px 6px",
        marginTop: "-4px",
      });
      descDiv.textContent = descText;
      card.parentNode.insertBefore(descDiv, card.nextSibling);
      toggleBtn.textContent = "收起";
    });
    secondGroup.append(nameEl, levelEl, toggleBtn);

    overlay.append(firstGroup, secondGroup);
    scenario.appendChild(overlay);

    scenario._ocOverlay = { statusEl, timerEl, localEl, nameEl, levelEl };
  }

  function updateOverlay(card) {
    const scenario = card.querySelector('[class*="scenario_"]');
    if (!scenario || !scenario._ocOverlay) return;
    const o = scenario._ocOverlay;

    const titleEl  = card.querySelector('[class*="panelTitle_"]');
    const levelVal = card.querySelector('[class*="levelValue_"]');
    const timerSrc = getSafeTimerElement(card);

    const crimeName  = titleEl  ? titleEl.textContent.trim()  : "Unknown";
    const crimeLevel = levelVal ? levelVal.textContent.trim() : "?";
    const status     = getStatus(card);
    const remaining  = timerSrc ? timerSrc.textContent.trim() : "";

    const waitingSlots = card.querySelectorAll('[class*="waitingJoin_"]');
    const waitingCount = waitingSlots.length;

    o.statusEl.textContent       = statusIcon(status);
    o.statusEl.style.backgroundColor = statusColor(status);

    if (status === "recruiting") {
      o.timerEl.textContent = formatRecruitingTimer(waitingCount);
    } else {
      o.timerEl.textContent = remaining;
    }
    o.timerEl.style.backgroundColor = statusColor(status);

    const localInfo = getLocalDisplayInfo(crimeName, status, waitingCount, remaining, card);
    o.localEl.textContent        = localInfo.text;
    o.localEl.title              = localInfo.title;
    o.localEl.style.backgroundColor = localInfo.bgColor;

    if (isUseLevelColor && levelVal) {
      const levelColor = window.getComputedStyle(levelVal).color || "inherit";
      o.nameEl.style.backgroundColor  = levelColor;
      o.nameEl.style.color            = "#fff";
      o.levelEl.style.backgroundColor = levelColor;
      o.levelEl.style.color           = "#fff";
    } else {
      o.nameEl.style.backgroundColor  = COLOR_CRIME_NAME_BG;
      o.nameEl.style.color            = COLOR_CRIME_NAME_TEXT;
      o.levelEl.style.backgroundColor = COLOR_CRIME_NAME_BG;
      o.levelEl.style.color           = COLOR_CRIME_NAME_TEXT;
    }

    o.nameEl.textContent  = crimeName;
    o.levelEl.textContent = `Lv.${crimeLevel}`;

    if (!isUseLevelColor) applyCustomColorToOverlay(o);

    if (timerSrc && o._timerSrc !== timerSrc) {
      if (o._observer) o._observer.disconnect();
      o._timerSrc = timerSrc;
      o._observer = new MutationObserver(() => {
        const currentStatus      = getStatus(card);
        const currentRemaining   = timerSrc.textContent.trim();
        const currentWaitingSlots= card.querySelectorAll('[class*="waitingJoin_"]');
        const currentWaitingCount= currentWaitingSlots.length;

        o.statusEl.textContent           = statusIcon(currentStatus);
        o.statusEl.style.backgroundColor = statusColor(currentStatus);

        if (currentStatus === "recruiting") {
          o.timerEl.textContent = formatRecruitingTimer(currentWaitingCount);
        } else {
          o.timerEl.textContent = currentRemaining;
        }

        const updatedLocalInfo = getLocalDisplayInfo(crimeName, currentStatus, currentWaitingCount, currentRemaining, card);
        o.localEl.textContent        = updatedLocalInfo.text;
        o.localEl.title              = updatedLocalInfo.title;
        o.localEl.style.backgroundColor = updatedLocalInfo.bgColor;

        applyCornerNumbers(card);
        sortSlotsInCard(card);
        disableJoinButtons(card);
        applyJoinButtonHighlights(card);

        if (!isUseLevelColor) applyCustomColorToOverlay(o);
      });
      o._observer.observe(timerSrc, { childList: true, characterData: true, subtree: true });
    }
  }

  function applyJoinButtonHighlights(card) {
    const crimeName  = card.querySelector('[class*="panelTitle_"]')?.textContent.trim() || "";
    const timerEl    = getSafeTimerElement(card);
    const remaining  = timerEl ? timerEl.textContent.trim() : "";
    const waitingSlots = card.querySelectorAll('[class*="waitingJoin_"]');
    const waitingCount = waitingSlots.length;

    if (waitingCount === 0 || !remaining) return;

    const idleDays = getIdleDays(remaining, waitingCount);

    waitingSlots.forEach((slot) => {
      const joinBtn   = slot.querySelector('[class*="joinButton_"]');
      if (!joinBtn) return;
      const jobNameEl = slot.querySelector('[class*="title_"]');
      if (!jobNameEl) return;
      const jobName   = jobNameEl.textContent.trim();
      const cprStatus = checkCPRRangeStatus(card, crimeName, jobName);

      joinBtn.style.boxShadow = "";
      const boxShadow = getBoxShadowStyle(cprStatus, idleDays);
      if (boxShadow) joinBtn.style.boxShadow = boxShadow;
    });
  }

  function applyPlanningIconCheck(card) {
    if (getCurrentTab() === "completed") return;

    getSlotWrappers(card).forEach((wrapper) => {
      wrapper.style.boxShadow = "";
      const titleEl = wrapper.querySelector('[class*="title_"]');
      if (titleEl) titleEl.style.color = "";

      const slotIcon = wrapper.querySelector('[class*="slotIcon_"]');
      const slotBody = wrapper.querySelector('[class*="slotBody_"]');
      if (!slotIcon || !slotBody) return;

      const hasPlanning  = slotIcon.querySelector('[class*="planning_"]') !== null;
      const hasValidSlot = slotBody.className.includes("validSlot_");

      if (!hasPlanning && hasValidSlot && titleEl) {
        titleEl.style.color = "#ff0000";
      }
    });
  }

  function getCurrentTab() {
    // 优先使用语义属性；Torn 没提供时再按 CSS Module 的语义前缀和文字判断
    const candidates = document.querySelectorAll(
      '[role="tab"], [class*="buttonsContainer_"] [class*="button_"], [class*="tabName_"]',
    );
    for (const el of candidates) {
      const btn = el.matches('[role="tab"], [class*="button_"]') ? el : el.closest('[role="tab"], [class*="button_"]');
      const active = btn && (
        btn.getAttribute("aria-selected") === "true" ||
        btn.className.includes("active_")
      );
      if (!active) continue;
      const text = (el.matches('[class*="tabName_"]') ? el : btn.querySelector('[class*="tabName_"]') || btn).textContent.trim().toLowerCase();
      if (text.includes("recruiting")) return "recruiting";
      if (text.includes("planning")) return "planning";
      if (text.includes("completed")) return "completed";
    }
    // 不确定时按招募页处理，避免 unknown 导致主功能整片跳过
    return "recruiting";
  }

  function hasInvalidPlanningSlots(card) {
    if (getCurrentTab() === "recruiting" || getCurrentTab() === "completed") return false;

    const wrappers = getSlotWrappers(card);
    for (const wrapper of wrappers) {
      const slotIcon = wrapper.querySelector('[class*="slotIcon_"]');
      const slotBody = wrapper.querySelector('[class*="slotBody_"]');
      if (!slotIcon || !slotBody) continue;

      const hasPlanning  = slotIcon.querySelector('[class*="planning_"]') !== null;
      const hasValidSlot = slotBody.className.includes("validSlot_");
      if (!hasPlanning && hasValidSlot) return true;
    }
    return false;
  }

  function hasManagerCareLowCPR(card) {
    if (!MANAGER_MODE_ENABLED) return false;

    const crimeName = card.querySelector('[class*="panelTitle_"]')?.textContent.trim() || "";
    if (!MANAGER_CARE.has(crimeName)) return false;

    const wrappers = getSlotWrappers(card);
    for (const wrapper of wrappers) {
      const slotBody = wrapper.querySelector('[class*="slotBody_"]');
      if (!slotBody || !slotBody.className.includes("validSlot_")) continue;

      const jobNameEl = wrapper.querySelector('[class*="title_"]');
      if (!jobNameEl) continue;
      const jobName   = jobNameEl.textContent.trim();

      const cprRange  = getCPRRange(crimeName, jobName);
      if (!cprRange) continue;

      const playerCPR = getPlayerCPR(card, jobName);
      if (playerCPR === null) continue;

      const [yellowMin] = cprRange.yellowRange;
      if (playerCPR < yellowMin) return true;
    }
    return false;
  }

  function disableJoinButtons(card) {
    card.querySelectorAll("[data-oc-force-disabled]").forEach((btn) => {
      // 只恢复插件自己改变的 disabled；Torn 原本禁用的按钮保持禁用
      btn.disabled = btn.dataset.ocWasDisabled === "true";
      delete btn.dataset.ocWasDisabled;
      delete btn.dataset.ocForceDisabled;
      btn.removeAttribute("title");
    });

    const crimeName = card.querySelector('[class*="panelTitle_"]')?.textContent.trim() || "";
    const levelVal  = card.querySelector('[class*="levelValue_"]');
    const crimeLevel= levelVal ? parseInt(levelVal.textContent.trim(), 10) : 0;
    const isSpecial = OC_NOT_DO.has(crimeName) || (crimeLevel >= 7 && !findMatchingCrimeName(crimeName, CPRRange));

    const waitingJoins = card.querySelectorAll('[class*="waitingJoin_"]');

    waitingJoins.forEach((wj) => {
      const joinBtn   = wj.querySelector('[class*="joinButton_"]');
      if (!joinBtn) return;
      // 原生 title 在移动端会长按卡住，统一改用自定义气泡
      joinBtn.removeAttribute("title");

      const jobNameEl = wj.querySelector('[class*="title_"]');
      if (!jobNameEl) return;
      const jobName   = jobNameEl.textContent.trim();

      const { shouldDisable } = getDisableInfo(
        isSpecial,
        checkCPRRangeStatus(card, crimeName, jobName),
        getPlayerCPR(card, jobName),
        getCPRRange(crimeName, jobName),
      );

      joinBtn.dataset.ocTip = getJobStatusInfo(card, crimeName, jobName) || "";
      bindOcTip(joinBtn, { touch: false });

      if (shouldDisable) {
        if (!joinBtn.dataset.ocForceDisabled) joinBtn.dataset.ocWasDisabled = String(joinBtn.disabled);
        joinBtn.disabled = true;
        joinBtn.dataset.ocForceDisabled = "true";
      }
    });
  }

  // ==================== 排序函数 ====================

  function sortCrimeCards() {
    if (isRoleActionUiActive()) return;
    const firstCard = document.querySelector("[data-oc-id]");
    if (!firstCard) return;
    const container = firstCard.parentNode;
    const cards = Array.from(container.children).filter(
      (child) => child.matches && child.matches("[data-oc-id]"),
    );
    if (cards.length <= 1) return;
    const before = cards.slice();

    const myId = getCurrentPlayerId();

    // 过期中 > 停转 > 全新招募（还没人进）> 进行中；前三种各自内部再按下面的价值顺序分先后
    const weight = { "": 0, expiring: 1, paused: 2, recruiting: 3, active: 4 };

    // 价值顺序：6人8 > 5人8 > 4人8 > Cleared for Takeoff > 其他 6人7 > 5人7 > 其余
    const getValueRank = (card) => {
      const levelVal = card.querySelector('[class*="levelValue_"]');
      const level = levelVal ? parseInt(levelVal.textContent.trim(), 10) : 0;
      const size = getSlotWrappers(card).length;
      const name = card.querySelector('[class*="panelTitle_"]')?.textContent.trim() || "";
      if (level >= 8) return size >= 6 ? 0 : size === 5 ? 1 : 2;
      if (level === 7) {
        if (name.includes("Cleared for Takeoff")) return 3;
        return size >= 6 ? 4 : 5;
      }
      return 6;
    };

    const hasGreenSlot = (card) => {
      const crimeName = card.querySelector('[class*="panelTitle_"]')?.textContent.trim() || "";
      return Array.from(card.querySelectorAll('[class*="waitingJoin_"]')).some((slot) => {
        const jobName = slot.querySelector('[class*="title_"]')?.textContent.trim();
        return jobName && checkCPRRangeStatus(card, crimeName, jobName) === "green";
      });
    };

    const getActiveSortValue = (card) => {
      const timerEl      = getSafeTimerElement(card);
      const remaining    = timerEl ? timerEl.textContent.trim() : "";
      const waitingSlots = card.querySelectorAll('[class*="waitingJoin_"]');
      const waitingCount = waitingSlots.length;
      if (waitingCount === 0) return 9999;
      return getIdleDays(remaining, waitingCount);
    };

    const getGroup = (card) => {
      const crimeName = card.querySelector('[class*="panelTitle_"]')?.textContent.trim() || "";
      const levelVal  = card.querySelector('[class*="levelValue_"]');
      const crimeLevel= levelVal ? parseInt(levelVal.textContent.trim(), 10) : 0;

      // 我已加入的OC → 最高优先级置顶
      if (myId && cardContainsPlayer(card, myId)) return -1;

      if (hasInvalidPlanningSlots(card)) return 0;
      if (hasManagerCareLowCPR(card))    return 0;
      if (OC_NOT_DO.has(crimeName))      return 4;

      // lv7/lv8 且该OC在CPRRange中无数据 → 置底（不推荐）
      if (crimeLevel >= 7 && !findMatchingCrimeName(crimeName, CPRRange)) return 4;

      if (RESTRICTION_OC_LIST.has(crimeName)) {
        const notOpening = getSlotsContainer(card);
        if (notOpening) {
          const memberCount = notOpening.querySelectorAll('[class*="validSlot_"]').length;
          if (memberCount === 0) return 5;
        }
      }

      const waitingSlots = card.querySelectorAll('[class*="waitingJoin_"]');
      if (waitingSlots.length === 0) return 2;

      let hasGreenYellow = false;
      let hasRed  = false;
      let hasNull = false;

      for (const slot of waitingSlots) {
        const jobNameEl = slot.querySelector('[class*="title_"]');
        if (!jobNameEl) continue;
        const jobName = jobNameEl.textContent.trim();
        const status  = checkCPRRangeStatus(card, crimeName, jobName);
        if (status === "green" || status === "yellow") { hasGreenYellow = true; break; }
        else if (status === "red") hasRed = true;
        else hasNull = true;
      }

      if (hasGreenYellow)      return 1;
      if (hasRed && !hasNull)  return 3;
      return 2;
    };

    cards.sort((a, b) => {
      const groupA = getGroup(a);
      const groupB = getGroup(b);
      if (groupA !== groupB) return groupA - groupB;

      const statusA  = getStatus(a);
      const statusB  = getStatus(b);
      const weightA  = weight[statusA] || 5;
      const weightB  = weight[statusB] || 5;
      if (weightA !== weightB) return weightA - weightB;

      // 同为过期中、同为停转、同为全新招募：有绿色空位的在前，再按价值顺序
      if (weightA >= 1 && weightA <= 3) {
        const greenA = hasGreenSlot(a) ? 0 : 1;
        const greenB = hasGreenSlot(b) ? 0 : 1;
        if (greenA !== greenB) return greenA - greenB;
        const valueA = getValueRank(a);
        const valueB = getValueRank(b);
        if (valueA !== valueB) return valueA - valueB;
      }

      if (statusA === "active" && statusB === "active") {
        return getActiveSortValue(a) - getActiveSortValue(b);
      }
      return 0;
    });

    // 顺序没变就不动 DOM，原因同 sortSlotsInCard
    if (cards.every((card, i) => card === before[i])) return;
    cards.forEach((card) => container.appendChild(card));
  }

  function applyOverlays() {
    const currentTab     = getCurrentTab();
    const isCompletedPage= currentTab === "completed";

    const cards = document.querySelectorAll("[data-oc-id]");
    cards.forEach((c) => {
      if (isCompletedPage) {
        applyCornerNumbers(c);
      } else {
        sortSlotsInCard(c);
        applyCornerNumbers(c);
        if (isShowOverlay) { ensureOverlay(c); updateOverlay(c); }
        disableJoinButtons(c);
        applyJoinButtonHighlights(c);
        applyPlanningIconCheck(c);
      }
    });
    if (!isCompletedPage) requestAnimationFrame(() => sortCrimeCards());
  }

  // ==================== 卡片列表监听 ====================

  let listAppearObserver = null;
  let listCallback = null;
  let applyTimer = null;

  function getObserverTarget() {
    return document.querySelector("#faction-crimes-root") ||
      document.querySelector("#faction-crimes") ||
      document.querySelector(".faction-crimes-wrap") ||
      document.querySelector(".faction-crimes") ||
      document.querySelector(".content-wrapper") ||
      document.body;
  }

  function observeCrimeChanges() {
    if (!listAppearObserver) return;
    listAppearObserver.observe(getObserverTarget(), {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ["class", "aria-selected"],
    });
  }

  // React 会复用同一个 data-oc-id 节点，只按“新 ID”处理会漏掉页签切换和内部结构重建。
  // 这里在结构稳定后重扫全部当前卡片；执行时先断开 observer，避免插件自己的 DOM 注入触发循环。
  function scheduleCrimeRefresh(immediate = false) {
    if (applyTimer) clearTimeout(applyTimer);
    const run = () => {
      applyTimer = null;
      if (listAppearObserver) listAppearObserver.disconnect();
      try {
        if (listCallback) listCallback();
      } catch (e) {
        console.error("[SH OC] 页面增强失败:", e);
      } finally {
        observeCrimeChanges();
      }
    };
    if (immediate) run();
    else applyTimer = setTimeout(run, 150);
  }

  function startWatchingForCrimesList(callback) {
    listCallback = callback;
    if (listAppearObserver) listAppearObserver.disconnect();
    listAppearObserver = new MutationObserver((mutations) => {
      const isOwnNode = (node) => node && node.nodeType === 1 && (
        node.matches?.(".oc-corner-index, [data-oc-overlay], #oc-membership-status") ||
        node.closest?.("[data-oc-overlay], #oc-membership-status")
      );
      const relevant = mutations.some((m) => {
        if (m.type === "attributes") return true;
        const changed = [...m.addedNodes, ...m.removedNodes];
        return changed.some((node) => !isOwnNode(node));
      });
      if (relevant) scheduleCrimeRefresh();
    });
    observeCrimeChanges();
    scheduleCrimeRefresh(true);
    if (isDebugMode) console.log("🔍 开始监听 OC 页面结构变化");
  }

  function applyOneOverlay(card) {
    const currentTab      = getCurrentTab();
    const isCompletedPage = currentTab === "completed";
    if (isCompletedPage) {
      applyCornerNumbers(card);
    } else {
      sortSlotsInCard(card);
      applyCornerNumbers(card);
      if (isShowOverlay) { ensureOverlay(card); updateOverlay(card); }
      disableJoinButtons(card);
      applyJoinButtonHighlights(card);
      applyPlanningIconCheck(card);
    }
  }

  function onCrimesListAppeared(root, callback) {
    callback(root);
  }

  // ==================== 管理员控制（MANAGER_MODE_ENABLED = true 时生效） ====================

  let customControlContainer = null;
  let uploadButtonElement     = null;

  function createCustomControl() {
    if (!MANAGER_MODE_ENABLED) return null;
    if (customControlContainer) return customControlContainer;

    const difficultyDesc = document.querySelector('[class*="currentDifficultyDescription_"]');
    if (!difficultyDesc) return null;
    const parent = difficultyDesc.parentElement;
    if (!parent) return null;

    difficultyDesc.style.display = "none";

    customControlContainer = document.createElement("div");
    customControlContainer.className = "custom-control-container";
    Object.assign(customControlContainer.style, { display: "flex", alignItems: "center", gap: "8px" });

    const toggleBtn = document.createElement("button");
    toggleBtn.type      = "button";
    toggleBtn.className = "custom-toggle-btn";
    updateToggleButtonText(toggleBtn);
    Object.assign(toggleBtn.style, {
      padding: "4px 8px", fontSize: "12px", borderRadius: "4px",
      border: "1px solid #666",
      background: isDynamicRestrictionEnabled ? "#62a362" : "#757575",
      color: "#fff", cursor: "pointer",
    });
    toggleBtn.onclick = toggleRestrictionMode;

    // TODO: 如需上传功能，替换下方 uploadBtn.onclick 中的逻辑（或接入自定义后端）
    const uploadBtn = document.createElement("button");
    uploadBtn.type      = "button";
    uploadBtn.className = "custom-upload-btn";
    uploadBtn.textContent = "上传";
    Object.assign(uploadBtn.style, {
      padding: "4px 8px", fontSize: "12px", borderRadius: "4px",
      border: "1px solid #666", background: "#4682b4", color: "#fff", cursor: "pointer",
    });
    uploadBtn.onclick    = uploadRestrictionStatus;
    uploadButtonElement  = uploadBtn;

    customControlContainer.appendChild(toggleBtn);
    customControlContainer.appendChild(uploadBtn);
    parent.insertBefore(customControlContainer, difficultyDesc);

    return customControlContainer;
  }

  function updateToggleButtonText(btn) {
    btn.textContent = isDynamicRestrictionEnabled ? "开启动态限制" : "关闭动态限制";
  }

  function toggleRestrictionMode() {
    isDynamicRestrictionEnabled = !isDynamicRestrictionEnabled;
    GM_setValue(GM_STORAGE_KEYS.DYNAMIC_RESTRICTION, isDynamicRestrictionEnabled);

    if (customControlContainer) {
      const toggleBtn = customControlContainer.querySelector(".custom-toggle-btn");
      if (toggleBtn) {
        toggleBtn.style.background = isDynamicRestrictionEnabled ? "#62a362" : "#757575";
        updateToggleButtonText(toggleBtn);
      }
    }

    if (isDebugMode) console.log(`[限制模式] 已切换为: ${isDynamicRestrictionEnabled ? "开启" : "关闭"}`);
  }

  function uploadRestrictionStatus() {
    if (!MANAGER_MODE_ENABLED) {
      console.log("[上传] 非管理员模式，跳过上传");
      return;
    }

    // TODO: JSON 方案无内置上传后端，如需上传功能，在此实现向你的服务端写数据的逻辑
    console.warn("[上传] JSON 模式暂无上传后端，如需此功能请自行实现。");

    if (uploadButtonElement) {
      uploadButtonElement.textContent = "无后端";
      uploadButtonElement.style.background = "#999";
      setTimeout(() => {
        uploadButtonElement.textContent = "上传";
        uploadButtonElement.style.background = "#4682b4";
      }, 2000);
    }
  }

  function watchForCustomControl() {
    if (!MANAGER_MODE_ENABLED) return;
    const checkAndCreate = () => {
      const difficultyDesc = document.querySelector('[class*="currentDifficultyDescription_"]');
      if (difficultyDesc && !customControlContainer) createCustomControl();
    };
    setTimeout(checkAndCreate, 500);
    const observer = new MutationObserver(() => { checkAndCreate(); });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // ==================== 启动 ====================
  const start = () => {
    // "还未加入 OC"提醒已下线（1.3.5）：不再调用 startSidebarOcReminder / updateMembershipStatus

    // 卡片增强和配置网络请求只在 faction 页面运行
    if (location.pathname.toLowerCase() !== "/factions.php") return;
    initData();
    window.addEventListener("hashchange", () => scheduleCrimeRefresh(true));
    window.addEventListener("popstate", () => scheduleCrimeRefresh(true));
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
