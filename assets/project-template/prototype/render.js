async function loadReport() {
  if (window.__REPORT_PAYLOAD__) return { data: window.__REPORT_PAYLOAD__ };
  const files = [
    "./generated-live-app-report.json",
    "./generated-live-report.json",
    "./generated-report.json",
    "./sample-report.json"
  ];
  const loaded = [];
  for (const file of files) {
    const response = await fetch(file);
    if (response.ok) loaded.push({ data: await response.json(), source: file });
  }
  if (!loaded.length) throw new Error("Failed to load report JSON.");
  const meaningful = loaded.filter(({ data, source }) => hasMeaningfulData(data) || source.includes("sample-report.json"));
  meaningful.sort((a, b) => scoreReport(b.data, b.source) - scoreReport(a.data, a.source));
  return { data: meaningful[0].data };
}

function hasMeaningfulData(report) {
  return (report.sections || []).some((section) => {
    if (Array.isArray(section?.data?.rows)) return section.data.rows.length > 0;
    return Array.isArray(section?.data?.tabs) || Array.isArray(section?.data?.panels_by_tab);
  });
}

function scoreReport(report, source) {
  const warningPenalty = (report.meta?.source_warnings || []).length;
  const sectionScore = (report.sections || []).reduce((sum, section) => {
    return sum + (section.data?.rows?.length || 0) + ((section.data?.tabs?.length || 0) * 10) + ((section.data?.panels_by_tab?.length || 0) * 10);
  }, 0);
  const sourceBonus = source.includes("generated-live-app-report.json") ? 1000 : source.includes("generated-live-report.json") ? 500 : 0;
  const samplePenalty = source.includes("sample-report.json") ? 1000 : 0;
  return sectionScore + sourceBonus - warningPenalty - samplePenalty;
}

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const AUTOSAVE_SCHEMA_VERSION = "2026-04-24-autosave-v8";
const GROUPED_COMPARISON_SECTION_IDS = new Set(["channel_breakdown", "channel_os_breakdown"]);
const MATERIAL_TYPE_NOTE_SECTION_SUFFIXES = [
  "material_type_breakdown",
  "os_material_type_breakdown",
  "os_goal_material_type_breakdown"
];
const EMPTY_TEXT = "当前无可展示数据";

function getPeriodLabel() {
  const report = state.report?.inputs?.report_range?.label || state.report?.inputs?.report_range?.since || "统计期";
  const compare = state.report?.inputs?.compare_range?.label || state.report?.inputs?.compare_range?.since || "对比期";
  return `${report} vs ${compare}`;
}

function findSectionById(sectionId) {
  return (state.report?.sections || []).find((section) => section.section_id === sectionId) || null;
}

function blankSpaceAnalysis(context = {}) {
  const period = getPeriodLabel();
  const title = context.title || findSectionById(context.sectionId)?.title || context.sectionId || "当前区域";
  if (context.kind === "channel-note") {
    return `分析：${title} 重点信息区暂无人工补充。当前 HTML 已自动补齐该空白，建议结合本渠道各分端、版位、素材类型和代理商表，优先关注消耗变化、转化成本、ROI-1/ROI-7、新增率和次留率的异常项。`;
  }
  if (context.kind === "section-note") {
    return `分析：${title} 备注区暂无人工补充。当前空白不代表无问题，需以 ${period} 的表格数据为准，重点看消耗占比是否转移、转化成本是否抬升、ROI 和留存是否同步恶化。`;
  }
  if (context.kind === "row-note") {
    const name = context.name ? `「${context.name}」` : "该素材";
    return `分析：${name} 备注为空。需结合该行消耗、转化成本、ROI、LTV、新增率和次留率判断：高消耗且 ROI/留存走弱应复盘创意与定向，低消耗但效率较好可进入放量观察。`;
  }
  return `分析：${title} 在 ${period} 口径下当前未返回可展示明细。该空白通常意味着对应来源或维度在本日期窗口无数据、被过滤规则隐藏，或该渠道/素材类型当日未投放；后续判断应转向同渠道其他维度、M+渠道页、素材表和代理商表交叉验证。`;
}

function emptySectionText(sectionOrId) {
  const section = typeof sectionOrId === "string" ? findSectionById(sectionOrId) : sectionOrId;
  const notice = String(section?.data?.notice || "").trim();
  const note = String(section?.data?.note || "").trim();
  const base = blankSpaceAnalysis({ sectionId: section?.section_id, title: section?.title });
  return [base, notice && `来源提示：${notice}`, note && `口径说明：${note}`].filter(Boolean).join(" ");
}

function channelLabel(channelKey) {
  return (state.report?.ui?.channel_tags || []).find((item) => item.key === channelKey)?.label
    || MATERIAL_CHANNELS.find((item) => item.key === channelKey)?.label
    || channelKey
    || "当前渠道";
}

const MODULES = [
  { key: "delivery", label: "投放分析" },
  { key: "material", label: "素材分析" },
  { key: "agency", label: "代理分析" }
];
const MATERIAL_CHANNELS = [
  { key: "oe", label: "巨量引擎" },
  { key: "tx", label: "广点通" },
  { key: "ks", label: "快手" },
  { key: "bilibili", label: "Bilibili" },
  { key: "tapad", label: "TapTap" }
];
const MATERIAL_SECTION_CONFIG = [
  { id: "oe_material_type_breakdown", title: "1.2 分素材类型数据", navLabel: "1.2 分素材类型数据" },
  { id: "oe_top_homepage_carousel_materials", title: "2 抖音主页图文", navLabel: "2 抖音主页图文" },
  { id: "oe_star_video_analysis", title: "3 抖音星广视频", navLabel: "3 抖音星广视频" },
  { id: "oe_top_homepage_video_materials", title: "4 抖音主页视频", navLabel: "4 抖音主页视频" },
  { id: "oe_regular_video_analysis", title: "5 常规视频", navLabel: "5 常规视频" }
];
const MATERIAL_CHILD_NAV_ITEMS = {
  oe_top_homepage_carousel_materials: [
    { section_id: "oe_top_homepage_carousel_materials_overview", label: "2.1 素材概览" },
    { section_id: "oe_top_homepage_carousel_materials_top", label: "2.2 抖音主页图文消耗Top10" },
    { section_id: "oe_top_homepage_carousel_materials_potential", label: "2.3 潜力素材" }
  ],
  oe_star_video_analysis: [
    { section_id: "oe_star_video_analysis_overview", label: "3.1 素材概览" },
    { section_id: "oe_star_video_analysis_agent", label: "3.2 分星广代理商数据" },
    { section_id: "oe_star_video_analysis_influencer", label: "3.3 分星广代理商分达人数据" },
    { section_id: "oe_star_video_analysis_top_material", label: "3.4 星广视频素材消耗Top10" },
    { section_id: "oe_star_video_analysis_potential", label: "3.5 潜力素材" }
  ],
  oe_top_homepage_video_materials: [
    { section_id: "oe_top_homepage_video_materials_overview", label: "4.1 素材概览" },
    { section_id: "oe_top_homepage_video_materials_top", label: "4.2 抖音主页视频消耗Top10" },
    { section_id: "oe_top_homepage_video_materials_potential", label: "4.3 潜力素材" }
  ],
  oe_regular_video_analysis: [
    { section_id: "oe_regular_video_analysis_overview", label: "5.1 素材概览" },
    { section_id: "oe_regular_video_analysis_top_material", label: "5.2 常规视频素材消耗Top10" },
    { section_id: "oe_regular_video_analysis_potential", label: "5.3 潜力素材" },
    { section_id: "oe_regular_video_analysis_tag_analysis", label: "5.4 素材标签分析" }
  ],
  tx_regular_video_analysis: [
    { section_id: "tx_regular_video_analysis_overview", label: "2.1 素材概览" },
    { section_id: "tx_regular_video_analysis_top_material", label: "2.2 常规视频素材消耗Top10" },
    { section_id: "tx_regular_video_analysis_potential", label: "2.3 潜力素材" },
    { section_id: "tx_regular_video_analysis_tag_analysis", label: "2.4 素材标签分析" }
  ],
  ks_regular_video_analysis: [
    { section_id: "ks_regular_video_analysis_overview", label: "2.1 素材概览" },
    { section_id: "ks_regular_video_analysis_top_material", label: "2.2 常规视频素材消耗Top10" },
    { section_id: "ks_regular_video_analysis_potential", label: "2.3 潜力素材" },
    { section_id: "ks_regular_video_analysis_tag_analysis", label: "2.4 素材标签分析" }
  ],
  bilibili_submission_materials: [
    { section_id: "bilibili_submission_materials_overview", label: "2.1 素材概览" },
    { section_id: "bilibili_submission_materials_top", label: "2.2 B站稿件消耗Top10" },
    { section_id: "bilibili_submission_materials_potential", label: "2.3 潜力素材" }
  ],
  bilibili_image_materials: [
    { section_id: "bilibili_image_materials_overview", label: "3.1 素材概览" },
    { section_id: "bilibili_image_materials_top", label: "3.2 图片消耗Top10" },
    { section_id: "bilibili_image_materials_potential", label: "3.3 潜力素材" }
  ],
  bilibili_video_materials: [
    { section_id: "bilibili_video_materials_overview", label: "4.1 素材概览" },
    { section_id: "bilibili_video_materials_top", label: "4.2 视频消耗Top10" },
    { section_id: "bilibili_video_materials_potential", label: "4.3 潜力素材" }
  ],
  tapad_image_materials: [
    { section_id: "tapad_image_materials_overview", label: "2.1 素材概览" },
    { section_id: "tapad_image_materials_top", label: "2.2 图片消耗Top10" },
    { section_id: "tapad_image_materials_potential", label: "2.3 潜力素材" }
  ],
  tapad_video_materials: [
    { section_id: "tapad_video_materials_overview", label: "3.1 素材概览" },
    { section_id: "tapad_video_materials_top", label: "3.2 视频消耗Top10" },
    { section_id: "tapad_video_materials_potential", label: "3.3 潜力素材" }
  ]
};

const MATERIAL_GENERIC_SECTION_CONFIG = [
  { suffix: "material_type_breakdown", title: "1.2 分素材类型数据", navLabel: "1.2 分素材类型数据" }
];
const AGENCY_CHANNELS = [
  { key: "oe", label: "巨量引擎" },
  { key: "tx", label: "广点通" },
  { key: "ks", label: "快手" },
  { key: "bilibili", label: "Bilibili" },
  { key: "tapad", label: "TapTap" }
];
const AGENCY_SECTION_CONFIG = [
  { suffix: "overview", title: "1.1 投放概览", navLabel: "1.1 投放概览" },
  { suffix: "breakdown", title: "1.2 分代理投放数据", navLabel: "1.2 分代理投放数据" },
  { suffix: "os_breakdown", title: "2.1 分端数据", navLabel: "2.1 分端数据" },
  { suffix: "os_goal_breakdown", title: "2.1.1 分端分转化目标数据", navLabel: "2.1.1 分端分转化目标数据" },
  { suffix: "rta_breakdown", title: "2.2 分RTA数据", navLabel: "2.2 分RTA数据" },
  { suffix: "os_rta_breakdown", title: "2.2.1 分端分RTA数据", navLabel: "2.2.1 分端分RTA数据" },
  { suffix: "os_goal_rta_breakdown", title: "2.2.2 分端分转化目标分RTA数据", navLabel: "2.2.2 分端分转化目标分RTA数据" },
  { suffix: "optimizer_breakdown", title: "3 分执行优化师数据", navLabel: "3 分执行优化师数据" },
  { suffix: "os_optimizer_breakdown", title: "3.1 分端分执行优化师数据", navLabel: "3.1 分端分执行优化师数据" },
  { suffix: "os_goal_optimizer_breakdown", title: "3.2 分端分转化目标分执行优化师数据", navLabel: "3.2 分端分转化目标分执行优化师数据" },
  { suffix: "inventory_breakdown", title: "4 分广告版位数据", navLabel: "4 分广告版位数据" },
  { suffix: "os_inventory_breakdown", title: "4.1 分端分广告版位数据", navLabel: "4.1 分端分广告版位数据" },
  { suffix: "os_goal_inventory_breakdown", title: "4.2 分端分转化目标分广告版位数据", navLabel: "4.2 分端分转化目标分广告版位数据" },
  { suffix: "material_type_breakdown", title: "5 分素材类型数据", navLabel: "5 分素材类型数据" },
  { suffix: "os_material_type_breakdown", title: "5.1 分端分素材类型数据", navLabel: "5.1 分端分素材类型数据" },
  { suffix: "os_goal_material_type_breakdown", title: "5.2 分端分转化目标分素材类型数据", navLabel: "5.2 分端分转化目标分素材类型数据" }
];
const MODULE_INTROS = {
  delivery: {
    kicker: "Delivery Overview",
    title: "投放分析主报表",
    desc: "当前模块已覆盖总览、分端、分渠道、分渠道分端和渠道页，支持重点标注、本地持久化和单文件导出。"
  },
  material: {
    kicker: "Creative Workspace",
    title: "素材分析首版",
    desc: "当前先接入巨量引擎素材分析，全部数据口径来自 M+。这一版先聚焦素材概览和分素材类型数据，后续再逐步扩到其他渠道。"
  },
  agency: {
    kicker: "Agency Workspace",
    title: "代理分析独立页面",
    desc: "这里将承接代理维度的独立报表和复盘逻辑，与投放分析分开展示，后续可单独接入代理表现、结构占比和协同分析。"
  }
};

const MATERIAL_SECTION_META_OVERRIDES = {
  oe_material_type_breakdown: { title: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e", navLabel: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e" },
  tx_material_type_breakdown: { title: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e", navLabel: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e" },
  ks_material_type_breakdown: { title: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e", navLabel: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e" },
  bilibili_material_type_breakdown: { title: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e", navLabel: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e" },
  tapad_material_type_breakdown: { title: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e", navLabel: "1.1 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e" }
};

const MATERIAL_SUBSECTION_LABEL_OVERRIDES = {
  oe_top_homepage_carousel_materials_overview: "2.1 \u7d20\u6750\u6982\u89c8",
  oe_top_homepage_carousel_materials_top: "2.2 \u6296\u97f3\u4e3b\u9875\u56fe\u6587\u6d88\u8017Top10",
  oe_top_homepage_carousel_materials_potential: "2.3 \u6f5c\u529b\u7d20\u6750",
  oe_star_video_analysis_overview: "3.1 \u7d20\u6750\u6982\u89c8",
  oe_star_video_analysis_agent: "3.2 \u5206\u661f\u5e7f\u4ee3\u7406\u5546\u6570\u636e",
  oe_star_video_analysis_influencer: "3.3 \u5206\u661f\u5e7f\u4ee3\u7406\u5546\u5206\u8fbe\u4eba\u6570\u636e",
  oe_star_video_analysis_top_material: "3.4 \u661f\u5e7f\u89c6\u9891\u7d20\u6750\u6d88\u8017Top10",
  oe_star_video_analysis_potential: "3.5 \u6f5c\u529b\u7d20\u6750",
  oe_top_homepage_video_materials_overview: "4.1 \u7d20\u6750\u6982\u89c8",
  oe_top_homepage_video_materials_top: "4.2 \u6296\u97f3\u4e3b\u9875\u89c6\u9891\u6d88\u8017Top10",
  oe_top_homepage_video_materials_potential: "4.3 \u6f5c\u529b\u7d20\u6750",
  oe_regular_video_analysis_overview: "5.1 \u7d20\u6750\u6982\u89c8",
  oe_regular_video_analysis_top_material: "5.2 \u5e38\u89c4\u89c6\u9891\u7d20\u6750\u6d88\u8017Top10",
  oe_regular_video_analysis_potential: "5.3 \u6f5c\u529b\u7d20\u6750",
  oe_regular_video_analysis_tag_analysis: "5.4 \u7d20\u6750\u6807\u7b7e\u5206\u6790",
  tx_regular_video_analysis_overview: "2.1 \u7d20\u6750\u6982\u89c8",
  tx_regular_video_analysis_top_material: "2.2 \u5e38\u89c4\u89c6\u9891\u7d20\u6750\u6d88\u8017Top10",
  tx_regular_video_analysis_potential: "2.3 \u6f5c\u529b\u7d20\u6750",
  tx_regular_video_analysis_tag_analysis: "2.4 \u7d20\u6750\u6807\u7b7e\u5206\u6790",
  ks_regular_video_analysis_overview: "2.1 \u7d20\u6750\u6982\u89c8",
  ks_regular_video_analysis_top_material: "2.2 \u5e38\u89c4\u89c6\u9891\u7d20\u6750\u6d88\u8017Top10",
  ks_regular_video_analysis_potential: "2.3 \u6f5c\u529b\u7d20\u6750",
  ks_regular_video_analysis_tag_analysis: "2.4 \u7d20\u6750\u6807\u7b7e\u5206\u6790",
  bilibili_submission_materials_overview: "2.1 \u7d20\u6750\u6982\u89c8",
  bilibili_submission_materials_top: "2.2 B\u7ad9\u7a3f\u4ef6\u6d88\u8017Top10",
  bilibili_submission_materials_potential: "2.3 \u6f5c\u529b\u7d20\u6750",
  bilibili_image_materials_overview: "3.1 \u7d20\u6750\u6982\u89c8",
  bilibili_image_materials_top: "3.2 \u56fe\u7247\u6d88\u8017Top10",
  bilibili_image_materials_potential: "3.3 \u6f5c\u529b\u7d20\u6750",
  bilibili_video_materials_overview: "4.1 \u7d20\u6750\u6982\u89c8",
  bilibili_video_materials_top: "4.2 \u89c6\u9891\u6d88\u8017Top10",
  bilibili_video_materials_potential: "4.3 \u6f5c\u529b\u7d20\u6750",
  tapad_image_materials_overview: "2.1 \u7d20\u6750\u6982\u89c8",
  tapad_image_materials_top: "2.2 \u56fe\u7247\u6d88\u8017Top10",
  tapad_image_materials_potential: "2.3 \u6f5c\u529b\u7d20\u6750",
  tapad_video_materials_overview: "3.1 \u7d20\u6750\u6982\u89c8",
  tapad_video_materials_top: "3.2 \u89c6\u9891\u6d88\u8017Top10",
  tapad_video_materials_potential: "3.3 \u6f5c\u529b\u7d20\u6750"
};

const AGENCY_SECTION_META_OVERRIDES = {
  overview: { title: "1 投放概览", navLabel: "1 投放概览" },
  breakdown: { title: "1.1 分代理投放数据", navLabel: "1.1 分代理投放数据" },
  os_breakdown: { title: "2 分端数据", navLabel: "2 分端数据" },
  os_goal_breakdown: { title: "2.1 分端分转化目标数据", navLabel: "2.1 分端分转化目标数据" },
  rta_breakdown: { title: "2.2 分RTA数据", navLabel: "2.2 分RTA数据" },
  os_rta_breakdown: { title: "2.2.1 分端分RTA数据", navLabel: "2.2.1 分端分RTA数据" },
  os_goal_rta_breakdown: { title: "2.2.2 分端分转化目标分RTA数据", navLabel: "2.2.2 分端分转化目标分RTA数据" },
  optimizer_breakdown: { title: "3 分执行优化师数据", navLabel: "3 分执行优化师数据" },
  os_optimizer_breakdown: { title: "3.1 分端分执行优化师数据", navLabel: "3.1 分端分执行优化师数据" },
  os_goal_optimizer_breakdown: { title: "3.2 分端分转化目标分执行优化师数据", navLabel: "3.2 分端分转化目标分执行优化师数据" },
  inventory_breakdown: { title: "4 分广告版位数据", navLabel: "4 分广告版位数据" },
  os_inventory_breakdown: { title: "4.1 分端分广告版位数据", navLabel: "4.1 分端分广告版位数据" },
  os_goal_inventory_breakdown: { title: "4.2 分端分转化目标分广告版位数据", navLabel: "4.2 分端分转化目标分广告版位数据" },
  material_type_breakdown: { title: "5 分素材类型数据", navLabel: "5 分素材类型数据" },
  os_material_type_breakdown: { title: "5.1 分端分素材类型数据", navLabel: "5.1 分端分素材类型数据" },
  os_goal_material_type_breakdown: { title: "5.2 分端分转化目标分素材类型数据", navLabel: "5.2 分端分转化目标分素材类型数据" }
};

function getMaterialSectionMeta(sectionId, fallbackTitle, fallbackNavLabel) {
  const override = MATERIAL_SECTION_META_OVERRIDES[sectionId];
  if (!override) return { title: fallbackTitle, navLabel: fallbackNavLabel };
  return {
    title: override.title || fallbackTitle,
    navLabel: override.navLabel || fallbackNavLabel || override.title || fallbackTitle
  };
}

function getAgencySectionMeta(suffix, fallbackTitle, fallbackNavLabel) {
  const override = AGENCY_SECTION_META_OVERRIDES[suffix];
  if (!override) return { title: fallbackTitle, navLabel: fallbackNavLabel };
  return {
    title: override.title || fallbackTitle,
    navLabel: override.navLabel || fallbackNavLabel || override.title || fallbackTitle
  };
}

function getMaterialSubsectionLabel(sectionId, kind, fallbackLabel) {
  return MATERIAL_SUBSECTION_LABEL_OVERRIDES[`${sectionId}_${kind}`] || fallbackLabel;
}

const state = {
  report: null,
  activeModuleKey: "delivery",
  activeTabKey: null,
  activeChannelKey: null,
  activeMaterialChannelKey: "oe",
  activeAgencyChannelKey: "oe",
  annotationMode: false,
  titleStorageKey: "",
  annotationStorageKey: "",
  moduleStorageKey: "",
  channelNotesStorageKey: "",
  summaryTextsStorageKey: "",
  sectionNotesStorageKey: "",
  materialRowNotesStorageKey: "",
  sidebarCollapsedStorageKey: "report-sidebar-collapsed",
  navTrackingCleanup: null,
  annotationSet: new Set(),
  channelNotes: {},
  summaryTexts: {},
  sectionNotes: {},
  materialRowNotes: {},
  sidebarCollapsed: false,
  autoSaveEnabled: false,
  autoSaveStorageKey: "",
  autoSaveHandleDbKey: "",
  autoSaveHandle: null,
  autoSaveTimer: null,
  autoSaveDebounceTimer: null,
  autoSaveInFlight: false,
  autoSaveDirty: false,
  autoSaveLastSavedAt: null,
  autoSaveStatusTimer: null,
  autoSaveLifecycleBound: false,
  renderScriptTextCache: ""
};

function updateBackToTopVisibility() {
  const button = document.getElementById("back-to-top-button");
  if (!button) return;
  button.classList.toggle("visible", window.scrollY > 240);
}

function isTotalRow(row) {
  return Array.isArray(row) && row.includes("合计");
}

function buildMetaNode(text) {
  if (!text) return null;
  const raw = String(text);
  const isWarning = ["异常", "回退", "超限", "未返回", "code=", "ENOENT", "429"].some((keyword) => raw.includes(keyword));
  return el("div", isWarning ? "table-meta warning-meta" : "table-meta", raw);
}

function buildTableNoteNode(text) {
  if (!text) return null;
  return el("div", "table-note", `备注：${String(text)}`);
}

function shouldHideTableNote(sectionId) {
  return MATERIAL_TYPE_NOTE_SECTION_SUFFIXES.some((suffix) => sectionId === suffix || sectionId.endsWith(`_${suffix}`));
}

function shouldShowTableNoteAbove(sectionId) {
  return false;
}

function getTitleStorageKey(report) {
  return `report-title:${report.meta?.report_id || report.inputs?.project || "default"}`;
}

function getAnnotationStorageKey(report) {
  return `report-annotations:${report.meta?.report_id || report.inputs?.project || "default"}`;
}

function getModuleStorageKey(report) {
  return `report-module:${report.meta?.report_id || report.inputs?.project || "default"}`;
}

function getChannelNotesStorageKey(report) {
  return `report-channel-notes:${report.meta?.report_id || report.inputs?.project || "default"}`;
}

function getSummaryTextsStorageKey(report) {
  return `report-summary-texts:${report.meta?.report_id || report.inputs?.project || "default"}`;
}

function getSectionNotesStorageKey(report) {
  return `report-section-notes:${report.meta?.report_id || report.inputs?.project || "default"}`;
}

function getMaterialRowNotesStorageKey(report) {
  return `report-material-row-notes:${report.meta?.report_id || report.inputs?.project || "default"}`;
}

function shouldUseLocalStorage() {
  return window.__EXPORT_STATE__?.disableLocalStorage !== true;
}

function isStandaloneShareExport() {
  return window.__EXPORT_STATE__?.disableLocalStorage === true;
}

function shouldUseAutoSave() {
  return shouldUseLocalStorage() && (canUseServerAutoSave() || (typeof window.showSaveFilePicker === "function" && typeof indexedDB !== "undefined"));
}

function canUseServerAutoSave() {
  return /^https?:$/.test(window.location.protocol)
    && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
}

function getAutoSaveStorageKey(report) {
  return `report-auto-save:${report.meta?.report_id || report.inputs?.project || "default"}`;
}

function getAutoSaveHandleDbKey(report) {
  return `report-auto-save-handle:${report.meta?.report_id || report.inputs?.project || "default"}`;
}

function loadAnnotationSet(report) {
  if (!shouldUseLocalStorage()) return new Set();
  const raw = window.localStorage.getItem(getAnnotationStorageKey(report));
  if (!raw) return new Set();
  try {
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function loadChannelNotes(report) {
  if (!shouldUseLocalStorage()) return {};
  const raw = window.localStorage.getItem(getChannelNotesStorageKey(report));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function loadSummaryTexts(report) {
  if (!shouldUseLocalStorage()) return {};
  const raw = window.localStorage.getItem(getSummaryTextsStorageKey(report));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function loadSectionNotes(report) {
  if (!shouldUseLocalStorage()) return {};
  const raw = window.localStorage.getItem(getSectionNotesStorageKey(report));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function loadMaterialRowNotes(report) {
  if (!shouldUseLocalStorage()) return {};
  const raw = window.localStorage.getItem(getMaterialRowNotesStorageKey(report));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function persistAnnotations() {
  if (shouldUseLocalStorage()) {
    window.localStorage.setItem(state.annotationStorageKey, JSON.stringify([...state.annotationSet]));
  }
  markAutoSaveDirty();
}

function persistActiveModule() {
  if (shouldUseLocalStorage()) {
    window.localStorage.setItem(state.moduleStorageKey, state.activeModuleKey);
  }
  markAutoSaveDirty();
}

function persistChannelNotes() {
  if (shouldUseLocalStorage()) {
    window.localStorage.setItem(state.channelNotesStorageKey, JSON.stringify(state.channelNotes));
  }
  markAutoSaveDirty();
}

function persistSummaryTexts() {
  if (shouldUseLocalStorage()) {
    window.localStorage.setItem(state.summaryTextsStorageKey, JSON.stringify(state.summaryTexts));
  }
  markAutoSaveDirty();
}

function persistSectionNotes() {
  if (shouldUseLocalStorage()) {
    window.localStorage.setItem(state.sectionNotesStorageKey, JSON.stringify(state.sectionNotes));
  }
  markAutoSaveDirty();
}

function persistMaterialRowNotes() {
  if (shouldUseLocalStorage()) {
    window.localStorage.setItem(state.materialRowNotesStorageKey, JSON.stringify(state.materialRowNotes));
  }
  markAutoSaveDirty();
}

function persistSidebarCollapsed() {
  if (shouldUseLocalStorage()) {
    window.localStorage.setItem(state.sidebarCollapsedStorageKey, state.sidebarCollapsed ? "1" : "0");
  }
  markAutoSaveDirty();
}

function persistAutoSaveEnabled() {
  if (!shouldUseLocalStorage() || !state.autoSaveStorageKey) return;
  window.localStorage.setItem(state.autoSaveStorageKey, state.autoSaveEnabled ? "1" : "0");
}

function formatAutoSaveTime(date) {
  if (!date) return "";
  return date.toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function openAutoSaveDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("two-date-channel-report", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("fileHandles")) {
        request.result.createObjectStore("fileHandles");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Failed to open auto-save database."));
  });
}

async function setStoredAutoSaveHandle(key, handle) {
  if (!key || !shouldUseAutoSave()) return;
  const db = await openAutoSaveDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("fileHandles", "readwrite");
    tx.objectStore("fileHandles").put(handle, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Failed to store auto-save handle."));
  });
  db.close();
}

async function getStoredAutoSaveHandle(key) {
  if (!key || !shouldUseAutoSave()) return null;
  const db = await openAutoSaveDb();
  const result = await new Promise((resolve, reject) => {
    const tx = db.transaction("fileHandles", "readonly");
    const request = tx.objectStore("fileHandles").get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("Failed to load auto-save handle."));
  });
  db.close();
  return result;
}

async function clearStoredAutoSaveHandle(key) {
  if (!key || !shouldUseAutoSave()) return;
  const db = await openAutoSaveDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("fileHandles", "readwrite");
    tx.objectStore("fileHandles").delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Failed to clear auto-save handle."));
  });
  db.close();
}

async function ensureHandlePermission(handle, writable = false) {
  if (!handle || typeof handle.queryPermission !== "function") return false;
  const options = writable ? { mode: "readwrite" } : {};
  let permission = await handle.queryPermission(options);
  if (permission === "granted") return true;
  if (typeof handle.requestPermission !== "function") return false;
  permission = await handle.requestPermission(options);
  return permission === "granted";
}

function escapeInlineScriptJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function escapeInlineScriptText(value) {
  return String(value || "").replace(/<\/script/gi, "<\\/script");
}

function autoResizeTextarea(textarea) {
  if (!textarea) return;
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function runSoon(task) {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(task, { timeout: 300 });
    return;
  }
  window.setTimeout(task, 0);
}

function isSafeEditorHref(href) {
  if (!href) return false;
  const raw = String(href).trim();
  return /^(https?:|mailto:|#)/i.test(raw);
}

function normalizeEditorLinks(root) {
  if (!root) return;
  root.querySelectorAll("a[href]").forEach((anchor) => {
    const href = (anchor.getAttribute("href") || "").trim();
    if (!isSafeEditorHref(href)) {
      anchor.replaceWith(document.createTextNode(anchor.textContent || ""));
      return;
    }
    anchor.setAttribute("href", href);
    if (!href.startsWith("#")) {
      anchor.setAttribute("target", "_blank");
      anchor.setAttribute("rel", "noopener noreferrer");
    }
  });
}

function escapeEditorText(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function linkifyEditorText(text) {
  const escaped = escapeEditorText(text);
  const urlPattern = /((?:https?:\/\/|www\.)[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+|mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/gi;
  return escaped.replace(urlPattern, (match) => {
    const trailing = (match.match(/[),.;:!?，。；：！？）]+$/) || [""])[0];
    const body = trailing ? match.slice(0, -trailing.length) : match;
    let href = body;
    if (/^www\./i.test(href)) href = `https://${href}`;
    if (/^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/i.test(href)) href = `mailto:${href}`;
    return `<a href="${escapeEditorText(href)}" target="_blank" rel="noopener noreferrer">${body}</a>${trailing}`;
  }).replace(/\r?\n/g, "<br>");
}

function sanitizeEditorHtml(html) {
  if (!html) return "";
  const template = document.createElement("template");
  template.innerHTML = html;
  template.content.querySelectorAll("script,style,meta,link,title").forEach((node) => node.remove());
  template.content.querySelectorAll("*").forEach((node) => {
    [...node.attributes].forEach((attr) => {
      if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
    });
  });
  normalizeEditorLinks(template.content);
  return template.innerHTML;
}

function bindRichEditor(editor, onChange) {
  if (!editor || editor.dataset.richBound === "true") return;
  editor.dataset.richBound = "true";
  normalizeEditorLinks(editor);
  let timer = null;
  const commit = (immediate = false) => {
    if (timer) {
      window.clearTimeout(timer);
      timer = null;
    }
    const run = () => {
      if (typeof onChange === "function") onChange();
    };
    if (immediate) {
      run();
      return;
    }
    timer = window.setTimeout(() => {
      timer = null;
      runSoon(run);
    }, 240);
  };
  editor.addEventListener("input", () => commit(false));
  editor.addEventListener("blur", () => commit(true));
  editor.addEventListener("paste", (event) => {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const html = clipboard.getData("text/html");
    const text = clipboard.getData("text/plain");
    if (!html && !text) return;
    event.preventDefault();
    const payload = html ? sanitizeEditorHtml(html) : linkifyEditorText(text);
    insertHtmlAtCursor(editor, payload);
    normalizeEditorLinks(editor);
    commit(false);
  });
  editor.addEventListener("click", (event) => {
    const anchor = event.target.closest("a[href]");
    if (!anchor || !editor.contains(anchor)) return;
    const href = anchor.getAttribute("href") || "";
    if (href.startsWith("#")) return;
    event.preventDefault();
    window.open(anchor.href, "_blank", "noopener,noreferrer");
  });
}

async function getRenderScriptText() {
  if (state.renderScriptTextCache) return state.renderScriptTextCache;
  const scripts = [...document.scripts].reverse();
  const scriptNode = scripts.find((node) => {
    if (node.src) return /render\.js(?:\?|$)/.test(node.src);
    return node.textContent && node.textContent.includes("async function loadReport()");
  });
  if (!scriptNode) throw new Error("Failed to locate render.js for export.");
  if (scriptNode.src) {
    const response = await fetch(scriptNode.src);
    if (!response.ok) throw new Error("Failed to load render.js for export.");
    state.renderScriptTextCache = await response.text();
    return state.renderScriptTextCache;
  }
  state.renderScriptTextCache = scriptNode.textContent || "";
  return state.renderScriptTextCache;
}

async function buildCurrentHtml() {
  const titleInput = document.getElementById("report-title-input");
  const exportTitle = (titleInput?.value || document.title || "report").trim() || "report";
  const renderScript = await getRenderScriptText();
  const clonedDoc = document.documentElement.cloneNode(true);
  clonedDoc.querySelectorAll("script").forEach((script) => script.remove());
  const titleNode = clonedDoc.querySelector("title");
  if (titleNode) titleNode.textContent = exportTitle;
  clonedDoc.querySelector("body")?.classList?.remove("annotation-mode");
  const exportState = {
    activeModuleKey: state.activeModuleKey,
    activeTabKey: state.activeTabKey,
    activeChannelKey: state.activeChannelKey,
    activeMaterialChannelKey: state.activeMaterialChannelKey,
    activeAgencyChannelKey: state.activeAgencyChannelKey,
    annotationKeys: [...state.annotationSet],
    channelNotes: state.channelNotes,
    summaryTexts: state.summaryTexts,
    sectionNotes: state.sectionNotes,
    materialRowNotes: state.materialRowNotes,
    title: exportTitle,
    sidebarCollapsed: state.sidebarCollapsed,
    disableLocalStorage: true
  };
  const preloadScript = [
    "<script>",
    `window.__REPORT_PAYLOAD__ = ${escapeInlineScriptJson(state.report)};`,
    `window.__EXPORT_STATE__ = ${escapeInlineScriptJson(exportState)};`,
    "<\/script>",
    "<script>",
    escapeInlineScriptText(renderScript),
    "<\/script>"
  ].join("\n");
  clonedDoc.querySelector("body")?.insertAdjacentHTML("beforeend", preloadScript);
  return {
    exportTitle,
    html: `<!doctype html>\n${clonedDoc.outerHTML}`
  };
}

function makeCellKey(sectionId, rowIndex, colIndex) {
  return `${sectionId}::${rowIndex}::${colIndex}`;
}

function applyCellAnnotation(td, cellKey) {
  td.dataset.annotationKey = cellKey;
  td.classList.toggle("annotated-cell", state.annotationSet.has(cellKey));
}

function toggleAnnotation(cellKey) {
  if (state.annotationSet.has(cellKey)) state.annotationSet.delete(cellKey);
  else state.annotationSet.add(cellKey);
  persistAnnotations();
  const cell = document.querySelector(`[data-annotation-key="${CSS.escape(cellKey)}"]`);
  if (cell) cell.classList.toggle("annotated-cell", state.annotationSet.has(cellKey));
}

function bindCellAnnotation(td, cellKey) {
  applyCellAnnotation(td, cellKey);
  td.addEventListener("click", () => {
    if (!state.annotationMode) return;
    toggleAnnotation(cellKey);
  });
}

function setAnnotationMode(enabled) {
  state.annotationMode = enabled;
  document.body.classList.toggle("annotation-mode", enabled);
  const button = document.getElementById("annotation-mode-button");
  if (button) {
    button.classList.toggle("active", enabled);
    button.textContent = enabled ? "标注模式：开" : "标注模式：关";
  }
}

async function exportCurrentHtml() {
  const { exportTitle, html } = await buildCurrentHtml();
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${exportTitle.replace(/[\\/:*?"<>|]/g, "_") || "report"}.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

function updateAutoSaveButton() {
  const button = document.getElementById("auto-save-html-button");
  if (!button) return;
  if (isStandaloneShareExport()) {
    button.hidden = true;
    button.classList.remove("active");
    button.textContent = "自动保存：关闭";
    button.title = "最终交付版不启用自动保存；如需保存编辑，请使用“导出当前HTML”。";
    return;
  }
  if (!shouldUseAutoSave()) {
    button.hidden = false;
    button.classList.remove("active");
    button.textContent = "自动保存：不可用";
    button.title = "当前 file:// 页面不能自动写本地文件，请使用 localhost 打开后再开启。";
    return;
  }
  button.hidden = false;
  button.classList.toggle("active", state.autoSaveEnabled);
  const savedAt = state.autoSaveLastSavedAt ? `（${formatAutoSaveTime(state.autoSaveLastSavedAt)}）` : "";
  button.textContent = state.autoSaveEnabled ? `自动保存：开${savedAt}` : "自动保存：关";
  button.title = canUseServerAutoSave()
    ? "编辑后约 2 秒自动写回当前 standalone-report.html，并保留每分钟兜底保存"
    : (state.autoSaveEnabled ? "编辑后约 2 秒自动覆盖保存当前 HTML，并保留每分钟兜底保存" : "选择文件后，编辑内容会自动覆盖保存当前 HTML");
}

function ensureAutoSaveStatusNode() {
  let node = document.getElementById("auto-save-status");
  if (node) return node;
  node = el("div", "auto-save-status");
  node.id = "auto-save-status";
  node.setAttribute("role", "status");
  node.setAttribute("aria-live", "polite");
  document.body.appendChild(node);
  return node;
}

function showAutoSaveStatus(message, type = "ok") {
  const node = ensureAutoSaveStatusNode();
  if (!node) return;
  node.textContent = message;
  node.className = `auto-save-status visible ${type === "error" ? "error" : "ok"}`;
  if (state.autoSaveStatusTimer) window.clearTimeout(state.autoSaveStatusTimer);
  state.autoSaveStatusTimer = window.setTimeout(() => {
    node.classList.remove("visible");
  }, 3600);
}

function ensureAutoSaveButton() {
  let button = document.getElementById("auto-save-html-button");
  if (button) return button;
  const toolbar = document.querySelector(".hero-toolbar");
  if (!toolbar) return null;
  button = el("button", "toolbar-button", "自动保存：关");
  button.type = "button";
  button.id = "auto-save-html-button";
  const exportButton = document.getElementById("export-annotated-html-button");
  if (exportButton) toolbar.insertBefore(button, exportButton);
  else toolbar.appendChild(button);
  return button;
}

async function writeCurrentHtmlToHandle(handle) {
  const { html } = await buildCurrentHtml();
  if (handle?.server) {
    const response = await fetch("/__autosave-html", {
      method: "POST",
      headers: {
        "Content-Type": "text/html;charset=utf-8",
        "X-Autosave-File": "standalone-report.html"
      },
      body: html
    });
    if (!response.ok) throw new Error(`Server auto-save failed: ${response.status}`);
    return;
  }
  const writable = await handle.createWritable();
  await writable.write(html);
  await writable.close();
}

function stopAutoSave() {
  if (state.autoSaveTimer) {
    window.clearInterval(state.autoSaveTimer);
    state.autoSaveTimer = null;
  }
  if (state.autoSaveDebounceTimer) {
    window.clearTimeout(state.autoSaveDebounceTimer);
    state.autoSaveDebounceTimer = null;
  }
}

function scheduleAutoSaveSoon(delay = 1500) {
  if (state.autoSaveDebounceTimer) {
    window.clearTimeout(state.autoSaveDebounceTimer);
    state.autoSaveDebounceTimer = null;
  }
  if (!state.autoSaveEnabled || !state.autoSaveHandle) return;
  state.autoSaveDebounceTimer = window.setTimeout(() => {
    state.autoSaveDebounceTimer = null;
    runAutoSave().catch((error) => console.error(error));
  }, delay);
}

function markAutoSaveDirty() {
  state.autoSaveDirty = true;
  scheduleAutoSaveSoon();
}

function bindAutoSaveLifecycle() {
  if (state.autoSaveLifecycleBound) return;
  state.autoSaveLifecycleBound = true;
  const flush = () => {
    if (!state.autoSaveDirty || !state.autoSaveEnabled || !state.autoSaveHandle) return;
    scheduleAutoSaveSoon(0);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  window.addEventListener("pagehide", flush);
}

async function runAutoSave() {
  if (!state.autoSaveEnabled || state.autoSaveInFlight || !state.autoSaveHandle) return;
  if (state.autoSaveDebounceTimer) {
    window.clearTimeout(state.autoSaveDebounceTimer);
    state.autoSaveDebounceTimer = null;
  }
  state.autoSaveInFlight = true;
  state.autoSaveDirty = false;
  try {
    if (!state.autoSaveHandle.server) {
      const allowed = await ensureHandlePermission(state.autoSaveHandle, true);
      if (!allowed) throw new Error("Auto-save permission denied.");
    }
    await writeCurrentHtmlToHandle(state.autoSaveHandle);
    state.autoSaveLastSavedAt = new Date();
    updateAutoSaveButton();
    showAutoSaveStatus(`已自动保存 ${formatAutoSaveTime(state.autoSaveLastSavedAt)}`);
  } catch (error) {
    console.error(error);
    state.autoSaveEnabled = false;
    persistAutoSaveEnabled();
    updateAutoSaveButton();
    stopAutoSave();
    await clearStoredAutoSaveHandle(state.autoSaveHandleDbKey);
    state.autoSaveHandle = null;
    showAutoSaveStatus("自动保存已停止，请重新选择保存位置。", "error");
  } finally {
    state.autoSaveInFlight = false;
    if (state.autoSaveDirty && state.autoSaveEnabled && state.autoSaveHandle) {
      scheduleAutoSaveSoon(800);
    }
  }
}

function startAutoSaveTimer() {
  stopAutoSave();
  if (!state.autoSaveEnabled || !state.autoSaveHandle) return;
  state.autoSaveTimer = window.setInterval(() => {
    runAutoSave().catch((error) => console.error(error));
  }, 60 * 1000);
}

async function enableAutoSave() {
  if (isStandaloneShareExport()) {
    showAutoSaveStatus("最终交付版不启用自动保存，请使用“导出当前HTML”保存编辑。");
    return;
  }
  if (!shouldUseAutoSave()) {
    showAutoSaveStatus("当前浏览器不支持自动保存到本地文件，请使用最新版 Chrome 或 Edge 并通过 localhost 打开页面。", "error");
    return;
  }
  const titleInput = document.getElementById("report-title-input");
  const exportTitle = (titleInput?.value || document.title || "report").trim() || "report";
  let handle = state.autoSaveHandle;
  if (canUseServerAutoSave()) {
    handle = { server: true };
  }
  if (!handle) {
    handle = await window.showSaveFilePicker({
      suggestedName: `${exportTitle.replace(/[\\/:*?"<>|]/g, "_") || "report"}.html`,
      types: [
        {
          description: "HTML 文件",
          accept: { "text/html": [".html"] }
        }
      ]
    });
  }
  if (!handle.server) {
    const allowed = await ensureHandlePermission(handle, true);
    if (!allowed) throw new Error("Auto-save permission denied.");
  }
  state.autoSaveHandle = handle;
  if (!handle.server) await setStoredAutoSaveHandle(state.autoSaveHandleDbKey, handle);
  state.autoSaveEnabled = true;
  persistAutoSaveEnabled();
  updateAutoSaveButton();
  await runAutoSave();
  startAutoSaveTimer();
}

async function toggleAutoSave() {
  if (state.autoSaveEnabled) {
    state.autoSaveEnabled = false;
    persistAutoSaveEnabled();
    updateAutoSaveButton();
    stopAutoSave();
    showAutoSaveStatus("自动保存已关闭");
    return;
  }
  try {
    await enableAutoSave();
  } catch (error) {
    if (error?.name !== "AbortError") {
      console.error(error);
      showAutoSaveStatus("开启自动保存失败，请重试。", "error");
    }
    state.autoSaveEnabled = false;
    persistAutoSaveEnabled();
    updateAutoSaveButton();
    stopAutoSave();
  }
}

async function restoreAutoSaveHandle() {
  if (canUseServerAutoSave()) {
    state.autoSaveHandle = { server: true };
    return;
  }
  if (!shouldUseAutoSave() || !state.autoSaveHandleDbKey) return;
  try {
    const handle = await getStoredAutoSaveHandle(state.autoSaveHandleDbKey);
    if (!handle) return;
    const allowed = await ensureHandlePermission(handle, true);
    if (!allowed) return;
    state.autoSaveHandle = handle;
  } catch (error) {
    console.error(error);
    state.autoSaveHandle = null;
  }
}

function bindBackToTopButton() {
  const button = document.getElementById("back-to-top-button");
  if (!button || button.dataset.bound === "true") return;
  button.dataset.bound = "true";
  button.addEventListener("click", () => {
    const root = document.scrollingElement || document.documentElement || document.body;
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      window.scrollTo(0, 0);
    }
    if (root && typeof root.scrollTo === "function") {
      try {
        root.scrollTo({ top: 0, behavior: "smooth" });
      } catch {
        root.scrollTop = 0;
      }
    }
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  });
  window.addEventListener("scroll", updateBackToTopVisibility, { passive: true });
  updateBackToTopVisibility();
}

function applySidebarCollapsed() {
  document.body.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
  const button = document.getElementById("sidebar-toggle-button");
  if (button) {
    button.classList.toggle("collapsed", state.sidebarCollapsed);
    button.classList.toggle("expanded", !state.sidebarCollapsed);
    button.setAttribute("aria-label", state.sidebarCollapsed ? "展开目录" : "收起目录");
    button.setAttribute("data-tooltip", state.sidebarCollapsed ? "展开目录" : "收起目录");
    if (!button.querySelector(".sidebar-toggle-icon")) {
      button.innerHTML = '<span class="sidebar-toggle-icon"><span></span></span>';
    }
  }
}

function bindSidebarToggleButton() {
  const button = document.getElementById("sidebar-toggle-button");
  if (!button || button.dataset.bound === "true") return;
  button.dataset.bound = "true";
  button.addEventListener("click", () => {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    persistSidebarCollapsed();
    applySidebarCollapsed();
  });
  applySidebarCollapsed();
}

function setActiveNavLink(sectionId) {
  const links = [...document.querySelectorAll("#nav-groups a[href^='#']")];
  links.forEach((link) => {
    const targetId = decodeURIComponent((link.getAttribute("href") || "").replace(/^#/, ""));
    link.classList.toggle("is-active", !!sectionId && targetId === sectionId);
  });
}

function bindNavigationTracking() {
  if (typeof state.navTrackingCleanup === "function") {
    state.navTrackingCleanup();
    state.navTrackingCleanup = null;
  }
  const links = [...document.querySelectorAll("#nav-groups a[href^='#']")];
  if (!links.length) return;

  const entries = links
    .map((link) => {
      const sectionId = decodeURIComponent((link.getAttribute("href") || "").replace(/^#/, ""));
      const target = sectionId ? document.getElementById(sectionId) : null;
      return target ? { link, sectionId, target } : null;
    })
    .filter(Boolean);
  if (!entries.length) return;

  let ticking = false;
  const updateActive = () => {
    ticking = false;
    const viewportMarker = 180;
    let current = entries[0];
    for (const entry of entries) {
      const top = entry.target.getBoundingClientRect().top;
      if (top <= viewportMarker) current = entry;
      else break;
    }
    setActiveNavLink(current?.sectionId || entries[0]?.sectionId || "");
  };

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(updateActive);
  };

  links.forEach((link) => {
    link.addEventListener("click", () => {
      const sectionId = decodeURIComponent((link.getAttribute("href") || "").replace(/^#/, ""));
      setActiveNavLink(sectionId);
    });
  });

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  updateActive();

  state.navTrackingCleanup = () => {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onScroll);
  };
}

function renderModuleSwitcher() {
  const container = document.getElementById("module-switcher");
  if (!container) return;
  container.innerHTML = "";
  MODULES.forEach((module) => {
    const button = el("button", state.activeModuleKey === module.key ? "module-chip active" : "module-chip", module.label);
    button.type = "button";
    button.addEventListener("click", () => {
      state.activeModuleKey = module.key;
      persistActiveModule();
      repaint();
    });
    container.appendChild(button);
  });
}

function getMaterialSectionConfig(channelKey) {
  if (channelKey === "oe") return MATERIAL_SECTION_CONFIG;
  if (channelKey === "tx") {
    return [
      { id: "tx_material_type_breakdown", title: "1.2 分素材类型数据", navLabel: "1.2 分素材类型数据" },
      { id: "tx_regular_video_analysis", title: "2 常规视频", navLabel: "2 常规视频" }
    ];
  }
  if (channelKey === "ks") {
    return [
      { id: "ks_material_type_breakdown", title: "1.2 分素材类型数据", navLabel: "1.2 分素材类型数据" },
      { id: "ks_regular_video_analysis", title: "2 常规视频", navLabel: "2 常规视频" }
    ];
  }
  if (channelKey === "bilibili") {
    return [
      { id: "bilibili_material_type_breakdown", title: "1.2 分素材类型数据", navLabel: "1.2 分素材类型数据" },
      { id: "bilibili_submission_materials", title: "2 B站稿件", navLabel: "2 B站稿件" },
      { id: "bilibili_image_materials", title: "3 图片", navLabel: "3 图片" },
      { id: "bilibili_video_materials", title: "4 视频", navLabel: "4 视频" }
    ];
  }
  if (channelKey === "tapad") {
    return [
      { id: "tapad_material_type_breakdown", title: "1.2 分素材类型数据", navLabel: "1.2 分素材类型数据" },
      { id: "tapad_image_materials", title: "2 图片", navLabel: "2 图片" },
      { id: "tapad_video_materials", title: "3 视频", navLabel: "3 视频" }
    ];
  }
  return [];
}

function getMaterialSections(channelKey = state.activeMaterialChannelKey) {
  const sectionMap = new Map((state.report.sections || []).map((section) => [section.section_id, section]));
  return getMaterialSectionConfig(channelKey)
    .map((item) => {
      const section = sectionMap.get(item.id);
      if (!section) return null;
      const meta = getMaterialSectionMeta(item.id, item.title, item.navLabel);
      return { ...section, title: meta.title, navLabel: meta.navLabel };
    })
    .filter(Boolean);
}

function getAgencySections(channelKey = state.activeAgencyChannelKey) {
  const sectionMap = new Map((state.report.sections || []).map((section) => [section.section_id, section]));
  return AGENCY_SECTION_CONFIG
    .map((item) => {
      const section = sectionMap.get(`agency_${channelKey}_${item.suffix}`);
      if (!section) return null;
      const meta = getAgencySectionMeta(item.suffix, item.title, item.navLabel);
      return { ...section, title: meta.title, navLabel: meta.navLabel };
    })
    .filter(Boolean);
}

function parseDisplayNumber(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw || raw === "-") return null;
  const normalized = raw.replace(/,/g, "").replace(/%/g, "");
  const base = Number.parseFloat(normalized.replace(/万/g, ""));
  if (!Number.isFinite(base)) return null;
  if (raw.includes("%")) return base / 100;
  if (raw.includes("万")) return base * 10000;
  return base;
}

function formatCompactCount(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  if (Math.abs(value) >= 10000) return `${(value / 10000).toFixed(1)}万`;
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

function formatSignedPercent(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
}

function ratioChange(current, previous) {
  if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return (current - previous) / previous;
}

function buildCompareDisplay(current, previous) {
  if (previous === 0) return "对比期为0";
  if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous)) return "-";
  return `较对比期 ${formatSignedPercent((current - previous) / previous)}`;
}

function getMaterialSummaryData(channelKey = state.activeMaterialChannelKey) {
  const sections = getMaterialSections(channelKey);
  const baseSection = sections.find((section) => section.section_id === `${channelKey}_material_type_breakdown`);
  if (!baseSection) return null;
  const summaryMeta = state.report.meta?.material_summary?.[channelKey] || null;
  const alignedSummaryMeta = state.report.meta?.material_aligned_summary?.[channelKey] || null;

  const rows = baseSection.data?.rows || [];
  const reportRows = rows.filter((row) => Array.isArray(row) && row[0] === "统计期" && row[1] !== "合计");
  const compareRows = rows.filter((row) => Array.isArray(row) && row[0] === "对比期" && row[1] !== "合计");
  const reportTotalRow = rows.find((row) => Array.isArray(row) && row[0] === "统计期" && row[1] === "合计");
  const compareTotalRow = rows.find((row) => Array.isArray(row) && row[0] === "对比期" && row[1] === "合计");
  if (!reportTotalRow) return null;

  const reportTotalCost = parseDisplayNumber(reportTotalRow[2]);
  const compareTotalCost = parseDisplayNumber(compareTotalRow?.[2]);
  const reportTotalDevice = parseDisplayNumber(reportTotalRow[4]);
  const compareTotalDevice = parseDisplayNumber(compareTotalRow?.[4]);
  const reportCpa = parseDisplayNumber(reportTotalRow[5]);
  const compareCpa = parseDisplayNumber(compareTotalRow?.[5]);
  const reportRoi1 = parseDisplayNumber(reportTotalRow[6]);
  const compareRoi1 = parseDisplayNumber(compareTotalRow?.[6]);
  const reportNewRate = parseDisplayNumber(summaryMeta?.new_rate?.display || reportTotalRow[10]);
  const compareNewRate = parseDisplayNumber(compareTotalRow?.[10]);
  const overviewLiveMaterialCountDisplay = alignedSummaryMeta?.live_material_count?.display || summaryMeta?.live_material_count?.display || "-";
  const overviewLiveMaterialCountCompare = alignedSummaryMeta?.compare_live_material_count?.raw != null
    ? `较对比期 ${formatSignedPercent(ratioChange(alignedSummaryMeta?.live_material_count?.raw, alignedSummaryMeta?.compare_live_material_count?.raw))}`
    : summaryMeta?.compare_live_material_count?.raw != null
    ? `较对比期 ${formatSignedPercent(ratioChange(summaryMeta?.live_material_count?.raw, summaryMeta?.compare_live_material_count?.raw))}`
    : "统计期消耗 > 0，按 material_id 去重";
  const overviewMaterialAvgCostDisplay = alignedSummaryMeta?.material_avg_cost?.display || summaryMeta?.material_avg_cost?.display || "-";
  const overviewMaterialAvgCostCompare = alignedSummaryMeta?.compare_material_avg_cost?.raw != null
    ? `较对比期 ${formatSignedPercent(ratioChange(alignedSummaryMeta?.material_avg_cost?.raw, alignedSummaryMeta?.compare_material_avg_cost?.raw))}`
    : summaryMeta?.compare_material_avg_cost?.raw != null
    ? `较对比期 ${formatSignedPercent(ratioChange(summaryMeta?.material_avg_cost?.raw, summaryMeta?.compare_material_avg_cost?.raw))}`
    : "总消耗 / 在投素材数量";

  const reportByName = new Map(reportRows.map((row) => [row[1], row]));
  const compareByName = new Map(compareRows.map((row) => [row[1], row]));
  const topMaterials = [...reportRows]
    .sort((a, b) => (parseDisplayNumber(b[2]) || 0) - (parseDisplayNumber(a[2]) || 0))
    .slice(0, 3)
    .map((row) => {
      const compareRow = compareByName.get(row[1]);
      const reportCost = parseDisplayNumber(row[2]);
      const compareCost = parseDisplayNumber(compareRow?.[2]);
      return {
        name: row[1],
        cost: row[2],
        costShare: row[3],
        conversions: row[4],
        roi1: row[6],
        cpa: row[5],
        costChange: compareCost ? formatSignedPercent((reportCost - compareCost) / compareCost) : "-"
      };
    });

  const candidates = reportRows.filter((row) => (parseDisplayNumber(row[2]) || 0) >= 50000);
  const bestRoiRow = [...candidates].sort((a, b) => (parseDisplayNumber(b[6]) || -Infinity) - (parseDisplayNumber(a[6]) || -Infinity))[0] || null;
  const bestCpaRow = [...candidates].sort((a, b) => (parseDisplayNumber(a[5]) || Infinity) - (parseDisplayNumber(b[5]) || Infinity))[0] || null;

  const summaryCards = [
    {
      label: "总消耗",
      value: reportTotalRow[2],
      compare: buildCompareDisplay(reportTotalCost, compareTotalCost)
    },
    {
      label: "总转化数",
      value: formatCompactCount(reportTotalDevice),
      compare: buildCompareDisplay(reportTotalDevice, compareTotalDevice)
    },
    {
      label: "转化成本",
      value: reportTotalRow[5],
      compare: buildCompareDisplay(reportCpa, compareCpa)
    },
    {
      label: "ROI-1",
      value: reportTotalRow[6],
      compare: buildCompareDisplay(reportRoi1, compareRoi1)
    },
    {
      label: "新增率",
      value: reportTotalRow[10],
      compare: buildCompareDisplay(reportNewRate, compareNewRate)
    },
    {
      label: "在投素材数量",
      value: overviewLiveMaterialCountDisplay,
      compare: overviewLiveMaterialCountCompare
        ? `较对比期 ${formatSignedPercent(ratioChange(summaryMeta?.live_material_count?.raw, summaryMeta?.compare_live_material_count?.raw))}`
        : "统计期消耗 > 0，按 material_id 去重"
    },
    {
      label: "素材条均消耗",
      value: summaryMeta?.material_avg_cost?.display || "-",
      compare: summaryMeta?.compare_material_avg_cost?.raw != null
        ? `较对比期 ${formatSignedPercent(ratioChange(summaryMeta?.material_avg_cost?.raw, summaryMeta?.compare_material_avg_cost?.raw))}`
        : "总消耗 / 在投素材数量"
    }
  ];

  const spotlightItems = [];
  if (topMaterials[0]) {
    spotlightItems.push(`当前消耗最高的素材类型是 ${topMaterials[0].name}，统计期消耗 ${topMaterials[0].cost}，占比 ${topMaterials[0].costShare}。`);
  }
  if (bestRoiRow) {
    spotlightItems.push(`在统计期消耗超过 5 万的素材类型里，ROI-1 最优的是 ${bestRoiRow[1]}，ROI-1 Ϊ ${bestRoiRow[6]}。`);
  }
  if (bestCpaRow) {
    spotlightItems.push(`在统计期消耗超过 5 万的素材类型里，转化成本最低的是 ${bestCpaRow[1]}，CPA Ϊ ${bestCpaRow[5]}。`);
  }

  return { channelKey, summaryCards, topMaterials, spotlightItems, sections };
}

function getMaterialSummaryDataAligned(channelKey = state.activeMaterialChannelKey) {
  const reportPeriodLabel = "\u7edf\u8ba1\u671f";
  const comparePeriodLabel = "\u5bf9\u6bd4\u671f";
  const totalLabel = "\u5408\u8ba1";
  const sections = getMaterialSections(channelKey);
  const baseSection = sections.find((section) => section.section_id === `${channelKey}_material_type_breakdown`);
  if (!baseSection) return null;

  const summaryMeta = state.report.meta?.material_summary?.[channelKey] || null;
  const alignedSummaryMeta = state.report.meta?.material_aligned_summary?.[channelKey] || null;
  const rows = baseSection.data?.rows || [];
  const reportRows = rows.filter((row) => Array.isArray(row) && row[0] === reportPeriodLabel && row[1] !== totalLabel);
  const compareRows = rows.filter((row) => Array.isArray(row) && row[0] === comparePeriodLabel && row[1] !== totalLabel);
  const reportTotalRow = rows.find((row) => Array.isArray(row) && row[0] === reportPeriodLabel && row[1] === totalLabel);
  const compareTotalRow = rows.find((row) => Array.isArray(row) && row[0] === comparePeriodLabel && row[1] === totalLabel);
  if (!reportTotalRow) return null;

  const columns = baseSection.data?.columns || [];
  const columnIndex = (label, fallback) => {
    const index = columns.indexOf(label);
    return index >= 0 ? index : fallback;
  };
  const costIndex = columnIndex("\u6d88\u8017", 2);
  const costShareIndex = columnIndex("\u6d88\u8017\u5360\u6bd4", 3);
  const conversionIndex = columnIndex("\u8f6c\u5316\u6570", 4);
  const cpaIndex = columnIndex("\u8f6c\u5316\u6210\u672c", 5);
  const roi1Index = columnIndex("ROI-1", 6);
  const newRateIndex = columnIndex("\u65b0\u589e\u7387", 10);

  const reportTotalCost = parseDisplayNumber(reportTotalRow[costIndex]);
  const compareTotalCost = parseDisplayNumber(compareTotalRow?.[costIndex]);
  const reportTotalDevice = parseDisplayNumber(reportTotalRow[conversionIndex]);
  const compareTotalDevice = parseDisplayNumber(compareTotalRow?.[conversionIndex]);
  const reportCpa = parseDisplayNumber(reportTotalRow[cpaIndex]);
  const compareCpa = parseDisplayNumber(compareTotalRow?.[cpaIndex]);
  const reportRoi1 = parseDisplayNumber(reportTotalRow[roi1Index]);
  const compareRoi1 = parseDisplayNumber(compareTotalRow?.[roi1Index]);
  const reportNewRate = parseDisplayNumber(reportTotalRow[newRateIndex]);
  const compareNewRate = parseDisplayNumber(compareTotalRow?.[newRateIndex]);

  const overviewLiveMaterialCountDisplay = alignedSummaryMeta?.live_material_count?.display || summaryMeta?.live_material_count?.display || "-";
  const overviewLiveMaterialCountCompare = alignedSummaryMeta?.compare_live_material_count?.raw != null
    ? `\u8f83\u5bf9\u6bd4\u671f ${formatSignedPercent(ratioChange(alignedSummaryMeta?.live_material_count?.raw, alignedSummaryMeta?.compare_live_material_count?.raw))}`
    : summaryMeta?.compare_live_material_count?.raw != null
    ? `\u8f83\u5bf9\u6bd4\u671f ${formatSignedPercent(ratioChange(summaryMeta?.live_material_count?.raw, summaryMeta?.compare_live_material_count?.raw))}`
    : "\u7edf\u8ba1\u671f\u6d88\u8017 > 0\uff0c\u6309 material_id \u53bb\u91cd";
  const overviewMaterialAvgCostDisplay = alignedSummaryMeta?.material_avg_cost?.display || summaryMeta?.material_avg_cost?.display || "-";
  const overviewMaterialAvgCostCompare = alignedSummaryMeta?.compare_material_avg_cost?.raw != null
    ? `\u8f83\u5bf9\u6bd4\u671f ${formatSignedPercent(ratioChange(alignedSummaryMeta?.material_avg_cost?.raw, alignedSummaryMeta?.compare_material_avg_cost?.raw))}`
    : summaryMeta?.compare_material_avg_cost?.raw != null
    ? `\u8f83\u5bf9\u6bd4\u671f ${formatSignedPercent(ratioChange(summaryMeta?.material_avg_cost?.raw, summaryMeta?.compare_material_avg_cost?.raw))}`
    : "\u603b\u6d88\u8017 / \u5728\u6295\u7d20\u6750\u6570\u91cf";

  const compareByName = new Map(compareRows.map((row) => [row[1], row]));
  const topMaterials = [...reportRows]
    .sort((a, b) => (parseDisplayNumber(b[costIndex]) || 0) - (parseDisplayNumber(a[costIndex]) || 0))
    .slice(0, 3)
    .map((row) => {
      const compareRow = compareByName.get(row[1]);
      const reportCost = parseDisplayNumber(row[costIndex]);
      const compareCost = parseDisplayNumber(compareRow?.[costIndex]);
      return {
        name: row[1],
        cost: row[costIndex],
        costShare: row[costShareIndex],
        conversions: row[conversionIndex],
        roi1: row[roi1Index],
        cpa: row[cpaIndex],
        costChange: compareCost ? formatSignedPercent((reportCost - compareCost) / compareCost) : "-"
      };
    });

  const candidates = reportRows.filter((row) => (parseDisplayNumber(row[costIndex]) || 0) >= 50000);
  const bestRoiRow = [...candidates].sort((a, b) => (parseDisplayNumber(b[roi1Index]) || -Infinity) - (parseDisplayNumber(a[roi1Index]) || -Infinity))[0] || null;
  const bestCpaRow = [...candidates].sort((a, b) => (parseDisplayNumber(a[cpaIndex]) || Infinity) - (parseDisplayNumber(b[cpaIndex]) || Infinity))[0] || null;

  const summaryCards = [
    { label: "\u603b\u6d88\u8017", value: reportTotalRow[costIndex], compare: buildCompareDisplay(reportTotalCost, compareTotalCost) },
    { label: "\u603b\u8f6c\u5316\u6570", value: formatCompactCount(reportTotalDevice), compare: buildCompareDisplay(reportTotalDevice, compareTotalDevice) },
    { label: "\u8f6c\u5316\u6210\u672c", value: reportTotalRow[cpaIndex], compare: buildCompareDisplay(reportCpa, compareCpa) },
    { label: "ROI-1", value: reportTotalRow[roi1Index], compare: buildCompareDisplay(reportRoi1, compareRoi1) },
    { label: "\u65b0\u589e\u7387", value: reportTotalRow[newRateIndex], compare: buildCompareDisplay(reportNewRate, compareNewRate) },
    { label: "\u5728\u6295\u7d20\u6750\u6570\u91cf", value: overviewLiveMaterialCountDisplay, compare: overviewLiveMaterialCountCompare },
    { label: "\u7d20\u6750\u6761\u5747\u6d88\u8017", value: overviewMaterialAvgCostDisplay, compare: overviewMaterialAvgCostCompare }
  ];

  const spotlightItems = [];
  if (topMaterials[0]) {
    spotlightItems.push(`\u5f53\u524d\u6d88\u8017\u6700\u9ad8\u7684\u7d20\u6750\u7c7b\u578b\u662f ${topMaterials[0].name}\uff0c\u7edf\u8ba1\u671f\u6d88\u8017 ${topMaterials[0].cost}\uff0c\u5360\u6bd4 ${topMaterials[0].costShare}\u3002`);
  }
  if (bestRoiRow) {
    spotlightItems.push(`\u5728\u7edf\u8ba1\u671f\u6d88\u8017\u8d85\u8fc7 5 \u4e07\u7684\u7d20\u6750\u7c7b\u578b\u91cc\uff0cROI-1 \u6700\u4f18\u7684\u662f ${bestRoiRow[1]}\uff0cROI-1 \u4e3a ${bestRoiRow[roi1Index]}\u3002`);
  }
  if (bestCpaRow) {
    spotlightItems.push(`\u5728\u7edf\u8ba1\u671f\u6d88\u8017\u8d85\u8fc7 5 \u4e07\u7684\u7d20\u6750\u7c7b\u578b\u91cc\uff0c\u8f6c\u5316\u6210\u672c\u6700\u4f4e\u7684\u662f ${bestCpaRow[1]}\uff0cCPA \u4e3a ${bestCpaRow[cpaIndex]}\u3002`);
  }

  return { channelKey, summaryCards, topMaterials, spotlightItems, sections };
}

function renderNavigation(report, activeChannelKey) {
  const container = document.getElementById("nav-groups");
  container.innerHTML = "";

  if (state.activeModuleKey === "material") {
    const materialSections = getMaterialSections(state.activeMaterialChannelKey);
    const materialItems = [];
    if (materialSections.length) {
      materialItems.push({
        section_id: "material_channel_tabs",
        label: MATERIAL_CHANNELS.find((item) => item.key === state.activeMaterialChannelKey)?.label || "素材分析"
      });
    }
    if (state.activeMaterialChannelKey === "oe") {
      materialItems.push({ section_id: "material_overview", label: "1.1 素材概览", level: 1 });
    } else if (materialSections.length) {
      materialItems.push({ section_id: "material_overview", label: "1.1 素材概览", level: 1 });
    }
    materialSections.forEach((section) => {
      materialItems.push({
        section_id: section.section_id,
        label: section.navLabel || section.title,
        level: section.section_id.endsWith("material_type_breakdown") ? 1 : 0
      });
      (MATERIAL_CHILD_NAV_ITEMS[section.section_id] || []).forEach((item) => materialItems.push({ ...item, level: 1 }));
    });
    if (!materialItems.length) return;
    const wrap = el("div", "nav-group");
    materialItems.forEach((item) => {
      const link = el("a", item.level ? "nav-link nav-link-child" : "nav-link nav-link-major", item.label);
      link.href = "#" + item.section_id;
      link.dataset.sectionId = item.section_id;
      wrap.appendChild(link);
    });
    container.appendChild(wrap);
    return;
  }

  if (state.activeModuleKey === "agency") {
    const agencyItems = getAgencySections().map((section) => ({
      suffix: String(section.section_id || "").replace(/^agency_[^_]+_/, ""),
      section_id: section.section_id,
      label: section.navLabel || section.title,
      level: ["overview", "os_breakdown", "rta_breakdown", "optimizer_breakdown", "inventory_breakdown", "material_type_breakdown"].includes(
        String(section.section_id || "").replace(/^agency_[^_]+_/, "")
      )
        ? 0
        : 1
    }));
    const wrap = el("div", "nav-group");
    agencyItems.forEach((item) => {
      const link = el("a", item.level ? "nav-link nav-link-child" : "nav-link nav-link-major", item.label);
      link.href = "#" + item.section_id;
      link.dataset.sectionId = item.section_id;
      wrap.appendChild(link);
    });
    container.appendChild(wrap);
    return;
  }

  if (state.activeModuleKey !== "delivery") {
    const wrap = el("div", "nav-group");
    const label = MODULES.find((item) => item.key === state.activeModuleKey)?.label || "";
    wrap.appendChild(el("div", "nav-link", label));
    container.appendChild(wrap);
    return;
  }

  (report.navigation || []).forEach((group) => {
    const items = (group.items || []).filter((item) => !item.channel_key || item.channel_key === activeChannelKey);
    if (!items.length) return;
    const wrap = el("div", "nav-group");
    const hideGroupTitle = group.group_id === "overview" || group.group_id === "channel_pages";
    const titleNode = !hideGroupTitle ? el("div", "nav-group-title", group.group_label) : null;
    if (titleNode) {
      titleNode.textContent = group.group_label;
    }
    if (!hideGroupTitle) {
      wrap.appendChild(titleNode);
    }
    items.forEach((item) => {
      const link = el("a", isChildNavLabel(item.label) ? "nav-link nav-link-child" : "nav-link", item.label);
      link.href = "#" + item.section_id;
      link.dataset.sectionId = item.section_id;
      wrap.appendChild(link);
    });
    container.appendChild(wrap);
  });
}

function isChildNavLabel(label) {
  return /^\d+\.\d/.test(String(label || "").trim());
}

function renderHero(report) {
  const hero = document.querySelector(".hero");
  if (hero) hero.hidden = state.activeModuleKey !== "delivery";

  const titleInput = document.getElementById("report-title-input");
  const defaultTitle = `${report.inputs.project || "P00X"}月报`;
  const savedTitle = window.__EXPORT_STATE__?.title
    || (shouldUseLocalStorage() ? window.localStorage.getItem(state.titleStorageKey) : "");
  if (titleInput) {
    titleInput.value = savedTitle || defaultTitle;
    document.title = titleInput.value;
    autoResizeTextarea(titleInput);
    titleInput.oninput = () => {
      autoResizeTextarea(titleInput);
      if (shouldUseLocalStorage()) {
        window.localStorage.setItem(state.titleStorageKey, titleInput.value);
      }
      document.title = titleInput.value || defaultTitle;
      markAutoSaveDirty();
    };
  }

  const annotationButton = document.getElementById("annotation-mode-button");
  if (annotationButton) annotationButton.onclick = () => setAnnotationMode(!state.annotationMode);
  ensureAutoSaveButton();
  const exportButton = document.getElementById("export-annotated-html-button");
  if (exportButton) exportButton.onclick = exportCurrentHtml;
  const autoSaveButton = document.getElementById("auto-save-html-button");
  if (autoSaveButton) autoSaveButton.onclick = () => toggleAutoSave();
  updateAutoSaveButton();
  setAnnotationMode(state.annotationMode);

  const container = document.getElementById("hero-meta");
  container.innerHTML = "";
  [
    { label: "产品代号", value: report.inputs.project || "-" },
    { label: "对比期日期", value: report.inputs.compare_range?.label || "-" },
    { label: "统计期日期", value: report.inputs.report_range?.label || "-" }
  ].forEach((item) => {
    const card = el("div", "hero-meta-card");
    card.appendChild(el("div", "hero-meta-label", item.label));
    card.appendChild(el("div", "hero-meta-value", item.value));
    container.appendChild(card);
  });
}

function renderButtons(container, items, activeKey, onClick) {
  container.innerHTML = "";
  items.forEach((item) => {
    const button = el("button", activeKey === item.key ? "chip active" : "chip", item.label);
    button.type = "button";
    button.addEventListener("click", () => onClick(item.key));
    container.appendChild(button);
  });
}

function getCurrentChannelPageItems(channelKey) {
  return (state.report.navigation || [])
    .find((group) => group.group_id === "channel_pages")
    ?.items?.filter((item) => item.channel_key === channelKey) || [];
}

function saveCurrentChannelNote(editor, channelKey) {
  state.channelNotes[channelKey] = editor.innerHTML;
  persistChannelNotes();
}

function focusEditorEnd(editor) {
  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function insertHtmlAtCursor(editor, html) {
  editor.focus();
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || !editor.contains(selection.anchorNode)) {
    focusEditorEnd(editor);
  }
  const activeSelection = window.getSelection();
  const range = activeSelection.getRangeAt(0);
  range.deleteContents();
  const fragment = range.createContextualFragment(html);
  const lastNode = fragment.lastChild;
  range.insertNode(fragment);
  if (lastNode) {
    const newRange = document.createRange();
    newRange.setStartAfter(lastNode);
    newRange.collapse(true);
    activeSelection.removeAllRanges();
    activeSelection.addRange(newRange);
  }
}

function insertShortcutLink(editor, item) {
  const html = `<a href="#${item.section_id}">${item.label}</a>&nbsp;`;
  insertHtmlAtCursor(editor, html);
}

function applyEditorCommand(editor, command, value = null) {
  editor.focus();
  document.execCommand(command, false, value);
  saveCurrentChannelNote(editor, state.activeChannelKey);
}

function createSectionNoteEditor(noteKey) {
  const editor = el("div", "section-note-editor");
  editor.contentEditable = "true";
  editor.innerHTML = state.sectionNotes[noteKey] || blankSpaceAnalysis({ kind: "section-note", sectionId: String(noteKey).split("::")[0] });
  bindRichEditor(editor, () => {
    state.sectionNotes[noteKey] = editor.innerHTML;
    persistSectionNotes();
  });
  return editor;
}

function renderChannelNoteEditor(channelKey) {
  const card = el("div", "channel-note-card");
  const header = el("div", "note-card-header");
  header.appendChild(el("h3", "note-card-title", "重点信息"));
  card.appendChild(header);

  const editor = el("div", "note-editor");
  editor.contentEditable = "true";
  editor.innerHTML = state.channelNotes[channelKey] || blankSpaceAnalysis({ kind: "channel-note", title: channelLabel(channelKey) });
  editor.addEventListener("click", (event) => {
    const anchor = event.target.closest("a[href^='#']");
    if (!anchor) return;
    if (editor.isContentEditable) {
      event.preventDefault();
      const target = document.querySelector(anchor.getAttribute("href"));
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  bindRichEditor(editor, () => saveCurrentChannelNote(editor, channelKey));
  card.appendChild(editor);

  const channelItems = getCurrentChannelPageItems(channelKey);
  if (channelItems.length) {
    const shortcutWrap = el("div", "shortcut-wrap");
    shortcutWrap.appendChild(el("div", "shortcut-label", "插入当前渠道表快捷方式"));
    const shortcutList = el("div", "shortcut-list");

    const insertAllButton = el("button", "shortcut-button", "插入全部");
    insertAllButton.type = "button";
    insertAllButton.addEventListener("click", () => {
      const html = channelItems.map((item) => `<a href="#${item.section_id}">${item.label}</a>`).join(" / ") + "<br />";
      insertHtmlAtCursor(editor, html);
      saveCurrentChannelNote(editor, channelKey);
    });
    shortcutList.appendChild(insertAllButton);

    channelItems.forEach((item) => {
      const button = el("button", "shortcut-button", item.label);
      button.type = "button";
      button.addEventListener("click", () => {
        insertShortcutLink(editor, item);
        saveCurrentChannelNote(editor, channelKey);
      });
      shortcutList.appendChild(button);
    });

    shortcutWrap.appendChild(shortcutList);
    card.appendChild(shortcutWrap);
  }

  return card;
}

function renderSummaryCards(section, activeTabKey, onTabChange) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title));
  const tabs = el("div", "local-tabs");
  renderButtons(tabs, section.data.tabs, activeTabKey, onTabChange);
  wrapper.appendChild(tabs);
  const noticeText = String(section.data.notice || "").includes("首屏总览已按当前报表口径汇总") ? "" : section.data.notice;
  const noticeNode = buildMetaNode(noticeText);
  if (noticeNode) wrapper.appendChild(noticeNode);
  const summaryEditor = el("div", "summary-banner summary-editor");
  summaryEditor.contentEditable = "true";
  summaryEditor.innerHTML = state.summaryTexts[section.section_id] ?? section.data.summary_block.text ?? "";
  bindRichEditor(summaryEditor, () => {
    state.summaryTexts[section.section_id] = summaryEditor.innerHTML;
    persistSummaryTexts();
  });
  wrapper.appendChild(summaryEditor);
  const activeTab = section.data.tabs.find((tab) => tab.key === activeTabKey) || section.data.tabs[0];
  const grid = el("div", "card-grid");
  activeTab.cards.forEach((card) => {
    const node = el("div", "metric-card");
    node.appendChild(el("div", "metric-value", card.display_value));
    node.appendChild(el("div", "metric-label", card.label));
    const compareText = card.compare_display && card.compare_display !== "-"
      ? `较对比期 ${card.compare_display}`
      : (card.compare_display || "-");
    node.appendChild(el("div", "metric-compare", compareText));
    grid.appendChild(node);
  });
  wrapper.appendChild(grid);
  return wrapper;
}

function renderDualPanelTable(section, activeTabKey) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title));
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::title`));
  const noticeNode = buildMetaNode(section.data.notice);
  if (noticeNode) wrapper.appendChild(noticeNode);
  const tabData = section.data.panels_by_tab.find((item) => item.tab_key === activeTabKey) || section.data.panels_by_tab[0];
  const panelGrid = el("div", "panel-grid");
  tabData.panels.forEach((panel, panelIndex) => {
    const panelNode = el("div", "panel");
    const titleRow = el("div", "panel-title-row");
    titleRow.appendChild(el("h3", "panel-title", panel.title));
    titleRow.appendChild(el("div", "panel-meta", `统计期占总消耗：${panel.cost_share_display}`));
    panelNode.appendChild(titleRow);

    const table = el("table", "data-table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    ["投放日期", "消耗", "转化数", "转化成本", "ROI-1", "LTV-1", "新增率", "次留率"].forEach((label) => {
      headRow.appendChild(el("th", "", label));
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    panel.rows.forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      const firstCell = el("td", "row-label", row.label || row.date_label || "-");
      bindCellAnnotation(firstCell, makeCellKey(section.section_id, panelIndex * 100 + rowIndex, 0));
      tr.appendChild(firstCell);
      ["cost", "total_device", "cpa", "roi1", "ltv1", "new_rate", "retain2_rate"].forEach((key, keyIndex) => {
        const td = el("td", "", row.metrics[key] || "-");
        bindCellAnnotation(td, makeCellKey(section.section_id, panelIndex * 100 + rowIndex, keyIndex + 1));
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    panelNode.appendChild(table);
    panelGrid.appendChild(panelNode);
  });
  wrapper.appendChild(panelGrid);
  return wrapper;
}

function renderGroupedComparisonTable(section) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title));
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::title`));
  const noticeNode = buildMetaNode(section.data.notice);
  if (noticeNode) wrapper.appendChild(noticeNode);

  const labelCount = section.section_id === "channel_os_breakdown" ? 3 : 2;
  const compareStartIndex = section.section_id === "channel_os_breakdown" ? 14 : 13;
  const displayColumns = section.data.columns.slice(0, compareStartIndex);
  const rawRows = section.data.rows || [];
  const compareRows = [];
  const reportRows = [];
  const deltaRows = [];

  rawRows.forEach((row) => {
    if (!Array.isArray(row) || !row.length) return;
    const trimmedRow = row.slice(0, compareStartIndex);
    if (row[0] === "对比期") compareRows.push(trimmedRow);
    if (row[0] === "统计期") {
      reportRows.push(trimmedRow);
      deltaRows.push(["对比", ...row.slice(1, labelCount), ...row.slice(compareStartIndex)]);
    }
  });

  const rows = [...compareRows, ...reportRows, ...deltaRows];
  const scroll = el("div", "table-scroll");
  const table = el("table", "data-table wide grouped-comparison-table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  displayColumns.forEach((column) => headRow.appendChild(el("th", "", column)));
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = el("td", "", emptySectionText(section));
    td.colSpan = displayColumns.length;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  let previousPeriod = null;
  let compareRowIndex = 0;
  rows.forEach((row, rowIndex) => {
    const periodLabel = row[0];
    const tr = document.createElement("tr");
    if (periodLabel !== previousPeriod) tr.classList.add("group-start");
    if (isTotalRow(row)) tr.classList.add("total-row");
    if (periodLabel === "对比") {
      tr.classList.add("compare-row", compareRowIndex % 2 === 0 ? "compare-row-odd" : "compare-row-even");
      compareRowIndex += 1;
    }
    row.forEach((cell, colIndex) => {
      const td = el("td", colIndex === 0 ? "row-label" : "", cell);
      bindCellAnnotation(td, makeCellKey(section.section_id, rowIndex, colIndex));
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
    previousPeriod = periodLabel;
  });

  table.appendChild(tbody);
  scroll.appendChild(table);
  wrapper.appendChild(scroll);
  const noteNode = shouldHideTableNote(section.section_id) ? null : buildTableNoteNode(section.data.note);
  if (noteNode) wrapper.appendChild(noteNode);
  return wrapper;
}

function renderTableSection(section) {
  if (GROUPED_COMPARISON_SECTION_IDS.has(section.section_id)) return renderGroupedComparisonTable(section);

  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title));
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::title`));
  const noticeNode = buildMetaNode(section.data.notice);
  if (noticeNode) wrapper.appendChild(noticeNode);
  if (shouldShowTableNoteAbove(section.section_id)) {
    const topNoteNode = buildTableNoteNode(section.data.note);
    if (topNoteNode) wrapper.appendChild(topNoteNode.cloneNode(true));
  }
  const scroll = el("div", "table-scroll");
  const table = el("table", "data-table wide");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  section.data.columns.forEach((column) => headRow.appendChild(el("th", "", column)));
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  if (!section.data.rows || !section.data.rows.length) {
    const tr = document.createElement("tr");
    const td = el("td", "", emptySectionText(section));
    td.colSpan = section.data.columns.length;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  (section.data.rows || []).forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    if (isTotalRow(row)) tr.className = "total-row";
    row.forEach((cell, colIndex) => {
      const td = el("td", colIndex === 0 ? "row-label" : "", cell);
      bindCellAnnotation(td, makeCellKey(section.section_id, rowIndex, colIndex));
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  scroll.appendChild(table);
  wrapper.appendChild(scroll);
  const noteNode = shouldHideTableNote(section.section_id) ? null : buildTableNoteNode(section.data.note);
  if (noteNode) wrapper.appendChild(noteNode);
  return wrapper;
}

function renderMaterialSubOverview(section) {
  const cards = section.data?.overview_cards || [];
  if (!cards.length) return null;

  const wrapper = el("div", "material-sub-overview");
  wrapper.id = `${section.section_id}_overview`;
  wrapper.appendChild(el("h3", "subsection-title", section.data.overview_title || "素材概览"));
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::overview`));

  const grid = el("div", "card-grid");
  cards.forEach((card) => {
    const node = el("div", "metric-card");
    node.appendChild(el("div", "metric-value", card.value || "-"));
    node.appendChild(el("div", "metric-label", card.label || "-"));
    node.appendChild(el("div", "metric-compare", card.compare || "-"));
    grid.appendChild(node);
  });
  wrapper.appendChild(grid);
  return wrapper;
}

function renderMaterialLinkTableSection(section) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title));

  const overviewNode = renderMaterialSubOverview(section);
  if (overviewNode) wrapper.appendChild(overviewNode);

  const titleRow = el("div", "section-title-row");
  titleRow.appendChild(el("h3", "subsection-title", section.data.top_title || "素材消耗Top10"));
  if (section.data.meta) titleRow.appendChild(el("div", "section-title-meta", section.data.meta));
  const topTableId = MATERIAL_CHILD_NAV_ITEMS[section.section_id]?.[0]?.section_id;
  if (topTableId) {
    titleRow.id = MATERIAL_CHILD_NAV_ITEMS[section.section_id]?.find((item) => item.label.includes("Top10"))?.section_id || topTableId;
  }
  wrapper.appendChild(titleRow);
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::top`));
  if (section.data.note) wrapper.appendChild(el("div", "table-meta", section.data.note));
  const noticeNode = buildMetaNode(section.data.notice);
  if (noticeNode) wrapper.appendChild(noticeNode);

  const scroll = el("div", "table-scroll");
  const table = el("table", "data-table material-link-table");
  applyMaterialTableColumns(table, "period-material-note", section.data.columns.length + 1);
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  [...section.data.columns, "备注"].forEach((column) => headRow.appendChild(el("th", "", column)));
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  (section.data.rows || []).forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    const values = [
      row.period_label || "-",
      row.material_name || "-",
      row.cost || "-",
      row.total_device || "-",
      row.cpa || "-",
      row.roi1 || "-",
      row.roi7 || "-",
      row.ltv1 || "-",
      row.ltv7 || "-",
      row.new_rate || "-",
      row.retain2_rate || "-"
    ];

    values.forEach((value, colIndex) => {
      let td;
      if (colIndex === 1) {
        td = el("td", "material-name-cell");
        if (row.material_url) {
          const link = el("a", "material-name-link", value);
          link.href = row.material_url;
          link.target = "_blank";
          link.rel = "noreferrer noopener";
          td.appendChild(link);
        } else {
          td.textContent = value;
        }
      } else {
        td = el("td", colIndex === 0 ? "row-label" : "", value);
      }
      bindCellAnnotation(td, makeCellKey(section.section_id, rowIndex, colIndex));
      tr.appendChild(td);
    });

    const noteKey = `${section.section_id}::${row.material_name || rowIndex}`;
    const noteCell = el("td", "material-row-note-cell");
    const noteEditor = el("div", "material-row-note");
    noteEditor.contentEditable = "true";
    noteEditor.innerHTML = state.materialRowNotes[noteKey] || blankSpaceAnalysis({ kind: "row-note", name: row.material_name });
    bindRichEditor(noteEditor, () => {
      state.materialRowNotes[noteKey] = noteEditor.innerHTML;
      persistMaterialRowNotes();
    });
    noteCell.appendChild(noteEditor);
    tr.appendChild(noteCell);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  scroll.appendChild(table);
  wrapper.appendChild(scroll);

  const potentialTable = section.data.potential_material_table;
  if (potentialTable) {
    const potentialTitleRow = el("div", "section-title-row");
    potentialTitleRow.id = `${section.section_id}_potential`;
    potentialTitleRow.appendChild(el("h3", "subsection-title", potentialTable.title || "潜力素材"));
    if (potentialTable.meta) potentialTitleRow.appendChild(el("div", "section-title-meta", potentialTable.meta));
    wrapper.appendChild(potentialTitleRow);
    wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::potential`));
    wrapper.appendChild(
      renderPotentialMaterialTable(
        `${section.section_id}::potential`,
        potentialTable.columns || [],
        potentialTable.rows || [],
        "potential",
        potentialTable.note || ""
      )
    );
  }
  return wrapper;
}

function applyMaterialTableColumns(table, layout, columnCount) {
  const count = Math.max(Number(columnCount) || 0, 1);
  const colgroup = document.createElement("colgroup");
  const widths = [];
  if (layout === "period-material-note") {
    const metricCount = Math.max(count - 3, 1);
    const metricWidth = 42 / metricCount;
    widths.push(6, 44);
    for (let index = 0; index < metricCount; index += 1) widths.push(metricWidth);
    widths.push(8);
  } else if (layout === "material-note") {
    const metricCount = Math.max(count - 2, 1);
    const metricWidth = 48 / metricCount;
    widths.push(44);
    for (let index = 0; index < metricCount; index += 1) widths.push(metricWidth);
    widths.push(8);
  } else {
    const metricCount = Math.max(count - 1, 1);
    const metricWidth = 54 / metricCount;
    widths.push(46);
    for (let index = 0; index < metricCount; index += 1) widths.push(metricWidth);
  }
  widths.slice(0, count).forEach((width) => {
    const col = document.createElement("col");
    col.style.width = `${width}%`;
    colgroup.appendChild(col);
  });
  table.appendChild(colgroup);
}

function renderEditableLinkRowsTable(sectionId, columns, rows, rowPrefix = "material") {
  const scroll = el("div", "table-scroll");
  const table = el("table", "data-table material-link-table");
  applyMaterialTableColumns(table, "period-material-note", columns.length + 1);
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  [...columns, "备注"].forEach((column) => headRow.appendChild(el("th", "", column)));
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    const values = [
      row.period_label || "-",
      row.material_name || "-",
      row.cost || "-",
      row.total_device || "-",
      row.cpa || "-",
      row.roi1 || "-",
      row.roi7 || "-",
      row.ltv1 || "-",
      row.ltv7 || "-",
      row.new_rate || "-",
      row.retain2_rate || "-"
    ];

    values.forEach((value, colIndex) => {
      let td;
      if (colIndex === 1) {
        td = el("td", "material-name-cell");
        if (row.material_url) {
          const link = el("a", "material-name-link", value);
          link.href = row.material_url;
          link.target = "_blank";
          link.rel = "noreferrer noopener";
          td.appendChild(link);
        } else {
          td.textContent = value;
        }
      } else {
        td = el("td", colIndex === 0 ? "row-label" : "", value);
      }
      bindCellAnnotation(td, makeCellKey(sectionId, rowIndex, colIndex));
      tr.appendChild(td);
    });

    const noteKey = `${sectionId}::${rowPrefix}::${row.material_name || rowIndex}`;
    const noteCell = el("td", "material-row-note-cell");
    const noteEditor = el("div", "material-row-note");
    noteEditor.contentEditable = "true";
    noteEditor.innerHTML = state.materialRowNotes[noteKey] || blankSpaceAnalysis({ kind: "row-note", name: row.material_name });
    bindRichEditor(noteEditor, () => {
      state.materialRowNotes[noteKey] = noteEditor.innerHTML;
      persistMaterialRowNotes();
    });
    noteCell.appendChild(noteEditor);
    tr.appendChild(noteCell);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  scroll.appendChild(table);
  return scroll;
}

function renderPotentialMaterialTable(sectionId, columns, rows, rowPrefix = "potential-material", note = "") {
  const scroll = el("div", "table-scroll");
  const table = el("table", "data-table material-link-table potential-material-table");
  applyMaterialTableColumns(table, "material-note", columns.length + 1);
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  [...columns, "备注"].forEach((column) => headRow.appendChild(el("th", "", column)));
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = el("td", "", emptySectionText(sectionId));
    td.colSpan = columns.length + 1;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    const values = [
      row.material_name || "-",
      row.cost || row.report_cost || "-",
      row.total_device || "-",
      row.cpa || "-",
      row.roi1 || "-",
      row.roi7 || "-",
      row.ltv1 || "-",
      row.ltv7 || "-",
      row.new_rate || "-",
      row.retain2_rate || "-"
    ];

    values.forEach((value, colIndex) => {
      let td;
      if (colIndex === 0) {
        td = el("td", "material-name-cell");
        if (row.material_url) {
          const link = el("a", "material-name-link", value);
          link.href = row.material_url;
          link.target = "_blank";
          link.rel = "noreferrer noopener";
          td.appendChild(link);
        } else {
          td.textContent = value;
        }
      } else {
        td = el("td", "", value);
      }
      bindCellAnnotation(td, makeCellKey(sectionId, rowIndex, colIndex));
      tr.appendChild(td);
    });

    const noteKey = `${sectionId}::${rowPrefix}::${row.material_name || rowIndex}`;
    const noteCell = el("td", "material-row-note-cell");
    const noteEditor = el("div", "material-row-note");
    noteEditor.contentEditable = "true";
    noteEditor.innerHTML = state.materialRowNotes[noteKey] || blankSpaceAnalysis({ kind: "row-note", name: row.material_name });
    noteEditor.addEventListener("input", () => {
      state.materialRowNotes[noteKey] = noteEditor.innerHTML;
      persistMaterialRowNotes();
    });
    noteCell.appendChild(noteEditor);
    tr.appendChild(noteCell);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  scroll.appendChild(table);
  if (!note) return scroll;
  const wrapper = document.createDocumentFragment();
  wrapper.appendChild(scroll);
  const noteText = String(note).startsWith("备注：") ? String(note) : `备注：${String(note)}`;
  const noteNode = el("div", "table-note", noteText);
  wrapper.appendChild(noteNode);
  return wrapper;
}

function renderSimpleWideTable(columns, rows, sectionId, emptyText = EMPTY_TEXT) {
  const scroll = el("div", "table-scroll");
  const table = el("table", "data-table wide grouped-comparison-table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  columns.forEach((column) => headRow.appendChild(el("th", "", column)));
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = el("td", "", emptyText === EMPTY_TEXT ? emptySectionText(sectionId) : emptyText);
    td.colSpan = columns.length;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  let previousPeriod = null;
  let compareRowIndex = 0;
  rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    const periodLabel = Array.isArray(row) ? row[0] : null;
    if (periodLabel && periodLabel !== previousPeriod) tr.classList.add("group-start");
    if (Array.isArray(row) && row[0] === "对比") {
      tr.classList.add("compare-row", compareRowIndex % 2 === 0 ? "compare-row-odd" : "compare-row-even");
      compareRowIndex += 1;
    }
    if (Array.isArray(row) && row.includes("合计")) tr.classList.add("total-row");
    row.forEach((cell, colIndex) => {
      const td = el("td", colIndex === 0 ? "row-label" : "", cell);
      bindCellAnnotation(td, makeCellKey(sectionId, rowIndex, colIndex));
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
    previousPeriod = periodLabel;
  });

  table.appendChild(tbody);
  scroll.appendChild(table);
  return scroll;
}

function renderMaterialTagAnalysisTable(sectionId, tableData) {
  const groups = tableData?.groups || [];
  const wrapper = el("div", "star-agent-group-wrap");
  if (!groups.length) {
    wrapper.appendChild(el("div", "table-meta", emptySectionText(sectionId)));
    return wrapper;
  }

  groups.forEach((group, groupIndex) => {
    const card = el("div", "star-agent-card");
    const titleRow = el("div", "star-agent-card-title");
    titleRow.appendChild(el("div", "", group.title || "-"));
    titleRow.appendChild(el("div", "star-agent-card-meta", "消耗占比按本一级标签表内消耗计算"));
    card.appendChild(titleRow);
    card.appendChild(
      renderMaterialTagWideTable(
        tableData.columns || [],
        group.rows || [],
        `${sectionId}::tag_analysis::${groupIndex}`,
        tableData.link_map || {}
      )
    );
    wrapper.appendChild(card);
  });

  return wrapper;
}

function renderMaterialTagWideTable(columns, rows, sectionId, linkMap = {}) {
  const scroll = el("div", "table-scroll");
  const table = el("table", "data-table wide grouped-comparison-table material-tag-table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  columns.forEach((column) => headRow.appendChild(el("th", "", column)));
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = el("td", "", emptySectionText(sectionId));
    td.colSpan = columns.length;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    const level2 = String(row?.[2] || "").trim();
    const level3 = String(row?.[3] || "").trim();
    if (!level2 && !level3) tr.classList.add("tag-level-1");
    else if (level2 && !level3) tr.classList.add("tag-level-2");

    row.forEach((cell, colIndex) => {
      const td = el("td", colIndex === 0 ? "row-label" : "", cell);
      const level1 = String(row?.[1] || "").trim();
      const level2 = String(row?.[2] || "").trim();
      const level3 = String(row?.[3] || "").trim();
      let linkPath = "";
      if (colIndex === 1 && level1 && !level2 && !level3) linkPath = level1;
      if (colIndex === 2 && level1 && level2 && !level3) linkPath = `${level1}/${level2}`;
      if (colIndex === 3 && level1 && level2 && level3) linkPath = `${level1}/${level2}/${level3}`;
      if (linkPath && linkMap[linkPath]) {
        td.textContent = "";
        const link = el("a", "tag-summary-link", cell);
        link.href = `#${linkMap[linkPath]}`;
        td.appendChild(link);
      }
      bindCellAnnotation(td, makeCellKey(sectionId, rowIndex, colIndex));
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  scroll.appendChild(table);
  return scroll;
}

function renderTagTopMaterialTables(sectionId, tables) {
  const wrapper = el("div", "star-agent-group-wrap");
  (tables || []).forEach((tableData, tableIndex) => {
    const card = el("div", "star-agent-card");
    card.id = tableData.id;
    const titleRow = el("div", "star-agent-card-title");
    titleRow.appendChild(el("div", "", tableData.title || "-"));
    titleRow.appendChild(el("div", "star-agent-card-meta", "按统计期消耗倒序取前10"));
    card.appendChild(titleRow);

    const scroll = el("div", "table-scroll");
    const table = el("table", "data-table tag-top-material-table");
    const columns = tableData.columns || [];
    applyMaterialTableColumns(table, "material-only", columns.length);
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    columns.forEach((column) => headRow.appendChild(el("th", "", column)));
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    if (!(tableData.rows || []).length) {
      const tr = document.createElement("tr");
      const td = el("td", "", emptySectionText(section.section_id));
      td.colSpan = (tableData.columns || []).length;
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
    (tableData.rows || []).forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      const values = [
        row.material_name || "-",
        row.cost || "-",
        row.cost_share || "-",
        row.total_device || "-",
        row.cpa || "-",
        row.roi1 || "-",
        row.roi7 || "-",
        row.ltv1 || "-",
        row.ltv7 || "-",
        row.new_rate || "-",
        row.retain2_rate || "-"
      ];
      values.forEach((value, colIndex) => {
        let td;
        if (colIndex === 0) {
          td = el("td", "material-name-cell");
          if (row.material_url) {
            const link = el("a", "material-name-link", value);
            link.href = row.material_url;
            link.target = "_blank";
            link.rel = "noreferrer noopener";
            td.appendChild(link);
          } else {
            td.textContent = value;
          }
        } else {
          td = el("td", "", value);
        }
        bindCellAnnotation(td, makeCellKey(`${sectionId}::tag_top::${tableIndex}`, rowIndex, colIndex));
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    scroll.appendChild(table);
    card.appendChild(scroll);
    wrapper.appendChild(card);
  });
  return wrapper;
}

function renderStarVideoAnalysisSection(section) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title));
  const overviewNode = renderMaterialSubOverview(section);
  if (overviewNode) wrapper.appendChild(overviewNode);
  if (section.data.note) wrapper.appendChild(el("div", "table-meta", section.data.note));
  const noticeNode = buildMetaNode(section.data.notice);
  if (noticeNode) wrapper.appendChild(noticeNode);

  const agentTitle = el("h3", "subsection-title", section.data.agent_table?.title || "3.2 分星广代理商数据");
  agentTitle.id = `${section.section_id}_agent`;
  wrapper.appendChild(agentTitle);
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::agent`));
  wrapper.appendChild(
    renderSimpleWideTable(
      section.data.agent_table?.columns || [],
      section.data.agent_table?.rows || [],
      `${section.section_id}::agent`
    )
  );

  const influencerTitle = el("h3", "subsection-title", section.data.influencer_table?.title || "3.3 分星广代理商分达人数据");
  influencerTitle.id = `${section.section_id}_influencer`;
  wrapper.appendChild(influencerTitle);
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::influencer`));

  const groups = section.data.influencer_table?.groups || [];
  if (!groups.length) {
    const empty = el("div", "table-meta", emptySectionText(section.section_id));
    wrapper.appendChild(empty);
    return wrapper;
  }

  const groupWrap = el("div", "star-agent-group-wrap");
  groups.forEach((group, groupIndex) => {
    const groupCard = el("div", "star-agent-card");
    const titleRow = el("div", "star-agent-card-title");
    titleRow.appendChild(el("div", "", group.agent_name || "-"));
    titleRow.appendChild(el("div", "star-agent-card-meta", `消耗top10达人占整体消耗的${group.top10_cost_share_display || "-"} `));
    groupCard.appendChild(titleRow);

    const scroll = el("div", "table-scroll");
    const table = el("table", "data-table wide star-influencer-table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    (section.data.influencer_table?.columns || []).forEach((column) => headRow.appendChild(el("th", "", column)));
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    let compareRowIndex = 0;
    (group.rows || []).forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      if (row.period_label === "对比") {
        tr.classList.add("compare-row", compareRowIndex % 2 === 0 ? "compare-row-odd" : "compare-row-even");
        compareRowIndex += 1;
      }

      const values = [
        row.period_label || "-",
        row.agent_name || "-",
        row.influencer_name || "-",
        row.cost || "-",
        row.total_device || "-",
        row.cpa || "-",
        row.roi1 || "-",
        row.roi7 || "-",
        row.ltv1 || "-",
        row.ltv7 || "-",
        row.new_rate || "-",
        row.retain2_rate || "-"
      ];

      values.forEach((value, colIndex) => {
        let td;
        if (colIndex === 2) {
          td = el("td", "material-name-cell");
          if (row.influencer_url) {
            const link = el("a", "material-name-link", value);
            link.href = row.influencer_url;
            link.target = "_blank";
            link.rel = "noreferrer noopener";
            td.appendChild(link);
          } else {
            td.textContent = value;
          }
        } else {
          td = el("td", colIndex === 0 ? "row-label" : "", value);
        }
        bindCellAnnotation(td, makeCellKey(`${section.section_id}::group${groupIndex}`, rowIndex, colIndex));
        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    scroll.appendChild(table);
    groupCard.appendChild(scroll);
    groupWrap.appendChild(groupCard);
  });

  wrapper.appendChild(groupWrap);

  const topMaterialTitleRow = el("div", "section-title-row");
  const topMaterialTitle = el("h3", "subsection-title", section.data.top_material_table?.title || "3.4 星广视频素材消耗Top10");
  topMaterialTitle.id = `${section.section_id}_top_material`;
  topMaterialTitleRow.appendChild(topMaterialTitle);
  if (section.data.top_material_table?.meta) {
    topMaterialTitleRow.appendChild(el("div", "section-title-meta", section.data.top_material_table.meta));
  }
  wrapper.appendChild(topMaterialTitleRow);
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::top-material`));
  wrapper.appendChild(
    renderEditableLinkRowsTable(
      `${section.section_id}::top_material`,
      section.data.top_material_table?.columns || [],
      section.data.top_material_table?.rows || [],
      "star-top-material"
    )
  );

  const potentialTable = section.data.potential_material_table;
  if (potentialTable) {
    const potentialTitleRow = el("div", "section-title-row");
    potentialTitleRow.id = `${section.section_id}_potential`;
    potentialTitleRow.appendChild(el("h3", "subsection-title", potentialTable.title || "3.5 潜力素材"));
    if (potentialTable.meta) potentialTitleRow.appendChild(el("div", "section-title-meta", potentialTable.meta));
    wrapper.appendChild(potentialTitleRow);
    wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::potential`));
    wrapper.appendChild(
      renderPotentialMaterialTable(
        `${section.section_id}::potential`,
        potentialTable.columns || [],
        potentialTable.rows || [],
        "star-potential-material",
        potentialTable.note || ""
      )
    );
  }
  return wrapper;
}

function renderRegularVideoAnalysisSection(section) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title));
  const noticeNode = buildMetaNode(section.data.notice);
  if (noticeNode) wrapper.appendChild(noticeNode);
  const overviewNode = renderMaterialSubOverview(section);
  if (overviewNode) wrapper.appendChild(overviewNode);

  const topMaterialTitleRow = el("div", "section-title-row");
  const topMaterialTitle = el("h3", "subsection-title", section.data.top_material_table?.title || "5.2 常规视频素材消耗Top10");
  topMaterialTitle.id = `${section.section_id}_top_material`;
  topMaterialTitleRow.appendChild(topMaterialTitle);
  if (section.data.top_material_table?.meta) {
    topMaterialTitleRow.appendChild(el("div", "section-title-meta", section.data.top_material_table.meta));
  }
  wrapper.appendChild(topMaterialTitleRow);
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::top-material`));
  wrapper.appendChild(
    renderEditableLinkRowsTable(
      `${section.section_id}::top_material`,
      section.data.top_material_table?.columns || [],
      section.data.top_material_table?.rows || [],
      "regular-video-top-material"
    )
  );
  const potentialTable = section.data.potential_material_table;
  if (potentialTable) {
    const potentialTitleRow = el("div", "section-title-row");
    potentialTitleRow.id = `${section.section_id}_potential`;
    potentialTitleRow.appendChild(el("h3", "subsection-title", potentialTable.title || "5.3 潜力素材"));
    if (potentialTable.meta) potentialTitleRow.appendChild(el("div", "section-title-meta", potentialTable.meta));
    wrapper.appendChild(potentialTitleRow);
    wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::potential`));
    wrapper.appendChild(
      renderPotentialMaterialTable(
        `${section.section_id}::potential`,
        potentialTable.columns || [],
        potentialTable.rows || [],
        "regular-video-potential-material",
        potentialTable.note || ""
      )
    );
  }

  const tagAnalysisTable = section.data.tag_analysis_table;
  if (tagAnalysisTable) {
    const tagTitleRow = el("div", "section-title-row");
    tagTitleRow.id = `${section.section_id}_tag_analysis`;
    tagTitleRow.appendChild(el("h3", "subsection-title", tagAnalysisTable.title || "5.4 素材标签分析"));
    wrapper.appendChild(tagTitleRow);
    wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::tag-analysis`));
    wrapper.appendChild(renderMaterialTagAnalysisTable(section.section_id, tagAnalysisTable));
    wrapper.appendChild(renderTagTopMaterialTables(section.section_id, section.data.tag_top_material_tables || []));
  }
  return wrapper;
}

function renderChannelTabGroup(section, activeChannelKey, onChannelChange) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", "二、渠道页"));
  const tabs = el("div", "local-tabs");
  section.data.channels.forEach((channel) => {
    const button = el("button", activeChannelKey === channel.key ? "chip active" : "chip", channel.label);
    button.type = "button";
    button.addEventListener("click", () => onChannelChange(channel.key));
    tabs.appendChild(button);
  });
  wrapper.appendChild(tabs);
  wrapper.appendChild(renderChannelNoteEditor(activeChannelKey));
  return wrapper;
}

function renderMaterialOverviewSection(summaryData, channelKey) {
  const wrapper = el("section", "section");
  wrapper.id = "material_overview";
  wrapper.appendChild(el("h2", "section-title", "1.1 素材概览"));
  wrapper.appendChild(createSectionNoteEditor(`${channelKey}_material_overview::title`));

  const grid = el("div", "card-grid");
  summaryData.summaryCards.forEach((card) => {
    const node = el("div", "metric-card");
    node.appendChild(el("div", "metric-value", card.value));
    node.appendChild(el("div", "metric-label", card.label));
    node.appendChild(el("div", "metric-compare", card.compare));
    grid.appendChild(node);
  });
  wrapper.appendChild(grid);
  return wrapper;
}

function renderMaterialChannelHeader(activeChannelKey, onChannelChange) {
  const wrapper = el("section", "section material-channel-header");
  wrapper.id = "material_channel_tabs";
  const tabs = el("div", "local-tabs");
  MATERIAL_CHANNELS.forEach((channel) => {
    const button = el("button", activeChannelKey === channel.key ? "chip active" : "chip", channel.label);
    button.type = "button";
    button.addEventListener("click", () => onChannelChange(channel.key));
    tabs.appendChild(button);
  });
  wrapper.appendChild(tabs);
  return wrapper;
}

function renderAgencyChannelHeader(activeChannelKey, onChannelChange) {
  const wrapper = el("section", "section material-channel-header");
  wrapper.id = "agency_channel_tabs";
  const tabs = el("div", "local-tabs");
  AGENCY_CHANNELS.forEach((channel) => {
    const button = el("button", activeChannelKey === channel.key ? "chip active" : "chip", channel.label);
    button.type = "button";
    button.addEventListener("click", () => onChannelChange(channel.key));
    tabs.appendChild(button);
  });
  wrapper.appendChild(tabs);
  return wrapper;
}

function renderAgencyOverviewSection(section) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title || "1.1 投放概览"));
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::title`));
  const grid = el("div", "card-grid");
  (section.data?.cards || []).forEach((card) => {
    const node = el("div", "metric-card");
    node.appendChild(el("div", "metric-value", card.value || "-"));
    node.appendChild(el("div", "metric-label", card.label || "-"));
    node.appendChild(el("div", "metric-compare", card.compare || "-"));
    grid.appendChild(node);
  });
  wrapper.appendChild(grid);
  return wrapper;
}

function renderAgencyModule() {
  const container = document.getElementById("content");
  container.innerHTML = "";
  const channelKey = state.activeAgencyChannelKey;
  const sections = getAgencySections(channelKey);
  container.appendChild(renderAgencyChannelHeader(channelKey, (key) => {
    state.activeAgencyChannelKey = key;
    markAutoSaveDirty();
    repaint();
  }));
  if (!sections.length) {
    container.appendChild(el("div", "error-box", "当前渠道暂未加载到代理分析数据。"));
    return;
  }
  sections.forEach((section) => {
    if (section.section_type === "agency_overview") container.appendChild(renderAgencyOverviewSection(section));
    else container.appendChild(renderTableSection(section));
  });
}

function renderMaterialModule() {
  const container = document.getElementById("content");
  container.innerHTML = "";
  const channelKey = state.activeMaterialChannelKey;
  const summaryData = getMaterialSummaryDataAligned(channelKey);
  if (!summaryData) {
    container.appendChild(renderMaterialChannelHeader(channelKey, (key) => {
      state.activeMaterialChannelKey = key;
      markAutoSaveDirty();
      repaint();
    }));
    container.appendChild(el("div", "error-box", "当前渠道暂未加载到素材分析数据。"));
    return;
  }
  container.appendChild(renderMaterialChannelHeader(channelKey, (key) => {
    state.activeMaterialChannelKey = key;
    markAutoSaveDirty();
    repaint();
  }));
  container.appendChild(renderMaterialOverviewSection(summaryData, channelKey));
  (summaryData.sections || []).forEach((section) => {
    if (section.section_type === "material_link_table") container.appendChild(renderMaterialLinkTableSection(section));
    else if (section.section_type === "star_video_analysis") container.appendChild(renderStarVideoAnalysisSection(section));
    else if (section.section_type === "regular_video_analysis") container.appendChild(renderRegularVideoAnalysisSection(section));
    else container.appendChild(renderTableSection(section));
  });
}

function renderPlaceholderModule() {
  const container = document.getElementById("content");
  container.innerHTML = "";
  const currentModule = MODULES.find((item) => item.key === state.activeModuleKey);
  const wrapper = el("section", "section placeholder-section");
  wrapper.appendChild(el("h2", "section-title", currentModule?.label || "模块"));
  wrapper.appendChild(el("div", "summary-banner", `${currentModule?.label || "该模块"}将作为独立页面展示，后续内容可以单独接入，不会与投放分析混排。`));
  const grid = el("div", "placeholder-grid");
  ["独立导航结构", "独立筛选条件", "独立报表区块"].forEach((title) => {
    const card = el("div", "placeholder-card");
    card.appendChild(el("div", "placeholder-title", title));
    card.appendChild(el("div", "channel-card-meta", "当前先保留框架，等你确认报表结构后再往里填。"));
    grid.appendChild(card);
  });
  wrapper.appendChild(grid);
  container.appendChild(wrapper);
}

function renderSections(report, activeTabKey, activeChannelKey, onTabChange, onChannelChange) {
  const container = document.getElementById("content");
  container.innerHTML = "";
  container.appendChild(renderDirectorAnalysis());
  (report.sections || [])
    .filter((section) => section.visible)
    .forEach((section) => {
      if (section.module_key && section.module_key !== "delivery") return;
      if (section.follow_channel_tag && section.channel_key && section.channel_key !== activeChannelKey) return;
      if (section.section_type === "summary_cards") container.appendChild(renderSummaryCards(section, activeTabKey, onTabChange));
      else if (section.section_type === "dual_panel_table") container.appendChild(renderDualPanelTable(section, activeTabKey));
      else if (section.section_type === "table") container.appendChild(renderTableSection(section));
      else if (section.section_type === "channel_tab_group") container.appendChild(renderChannelTabGroup(section, activeChannelKey, onChannelChange));
    });
}

function parseReportNumber(value) {
  let text = String(value ?? "").trim().replace(/,/g, "");
  if (!text || text === "-") return NaN;
  let sign = 1;
  if (text.startsWith("+")) text = text.slice(1);
  if (text.startsWith("-")) {
    sign = -1;
    text = text.slice(1);
  }
  let multiplier = 1;
  if (text.endsWith("%")) {
    multiplier = 0.01;
    text = text.slice(0, -1);
  }
  if (text.endsWith("万")) {
    multiplier *= 10000;
    text = text.slice(0, -1);
  }
  const number = Number(text);
  return Number.isFinite(number) ? sign * number * multiplier : NaN;
}

function formatDirectorNumber(value, digits = 1) {
  if (!Number.isFinite(value)) return "-";
  if (Math.abs(value) >= 10000) return `${(value / 10000).toFixed(digits)}万`;
  return value.toFixed(digits);
}

function formatDirectorPercent(value, digits = 1) {
  if (!Number.isFinite(value)) return "-";
  const sign = value > 0 ? "+" : "";
  return `${sign}${(value * 100).toFixed(digits)}%`;
}

function sectionRows(section) {
  const columns = section?.data?.columns || [];
  const rows = Array.isArray(section?.data?.rows) ? section.data.rows : [];
  return rows.map((row) => Object.fromEntries(columns.map((column, index) => [column, row[index]])));
}

function totalRowsFor(sectionId, dimensionKeys = ["操作系统", "素材类型", "广告版位", "RTA", "代理商"]) {
  const rows = sectionRows(findSectionById(sectionId));
  const isTotal = (row) => dimensionKeys.some((key) => row[key] === "合计");
  return {
    compare: rows.find((row) => row["投放日期"] === "对比期" && isTotal(row)) || null,
    report: rows.find((row) => row["投放日期"] === "统计期" && isTotal(row)) || null,
    change: rows.find((row) => row["投放日期"] === "对比" && isTotal(row)) || null
  };
}

function changeRowsFor(sectionId, dimensionKey) {
  return sectionRows(findSectionById(sectionId))
    .filter((row) => row["投放日期"] === "对比" && row[dimensionKey] && row[dimensionKey] !== "合计");
}

function materialRowsFor(section) {
  if (!section) return [];
  if (section.section_type === "material_link_table") return section.data?.rows || [];
  if (section.section_type === "regular_video_analysis") return section.data?.top_material_table?.rows || [];
  if (section.section_type === "star_video_analysis") return section.data?.top_material_table?.rows || [];
  return [];
}

function shortMaterialName(name) {
  return String(name || "-").replace(/《[^》]+》/g, "").replace(/\s+/g, " ").trim().slice(0, 34);
}

function appendAnalysisCard(grid, title, paragraphs) {
  const card = el("div", "analysis-card");
  card.appendChild(el("h3", "", title));
  paragraphs.filter(Boolean).forEach((text) => card.appendChild(el("p", "", text)));
  grid.appendChild(card);
}

function buildChannelDirectorLines() {
  return MATERIAL_CHANNELS.map((channel) => {
    const total = totalRowsFor(`${channel.key}_os_breakdown`);
    const report = total.report;
    const change = total.change;
    if (!report) return `${channel.label}：当前渠道页没有合计数据，先不做预算动作。`;
    const cost = report["消耗"] || "-";
    const conversions = report["转化数"] || "-";
    const cpa = report["转化成本"] || "-";
    const roi = report["ROI-1"] || "-";
    const costChange = change?.["消耗"] || "-";
    const convChange = change?.["转化数"] || "-";
    const cpaChange = change?.["转化成本"] || "-";
    const roiChange = change?.["ROI-1"] || "-";
    let action = "维持观察，优先看素材和版位结构。";
    if (parseReportNumber(report["转化数"]) === 0 && parseReportNumber(report["消耗"]) > 0) action = "有消耗无转化，降至最低探索预算或暂停。";
    else if (parseReportNumber(cpaChange) > 0.08 && parseReportNumber(convChange) < 0) action = "成本上升且转化下滑，应降预算并回收低效计划。";
    else if (parseReportNumber(roiChange) > 0.2 && parseReportNumber(cpaChange) <= 0.05) action = "ROI改善且成本可控，可小幅加预算验证。";
    else if (parseReportNumber(costChange) < -0.05 && parseReportNumber(roiChange) < 0) action = "缩量仍低效，不建议加预算。";
    return `${channel.label}：消耗${cost}（${costChange}），转化${conversions}（${convChange}），CPA ${cpa}（${cpaChange}），ROI-1 ${roi}（${roiChange}）。${action}`;
  });
}

function buildDimensionRiskLines() {
  const items = [];
  MATERIAL_CHANNELS.forEach((channel) => {
    [
      [`${channel.key}_inventory_breakdown`, "广告版位"],
      [`${channel.key}_material_type_breakdown`, "素材类型"],
      [`${channel.key}_rta_breakdown`, "RTA"]
    ].forEach(([sectionId, dimension]) => {
      changeRowsFor(sectionId, dimension).forEach((row) => {
        const cpaChange = parseReportNumber(row["转化成本"]);
        const roiChange = parseReportNumber(row["ROI-1"]);
        const costChange = parseReportNumber(row["消耗"]);
        if ((Number.isFinite(cpaChange) && cpaChange > 0.1) || (Number.isFinite(roiChange) && roiChange < -0.2)) {
          items.push({
            score: Math.abs(cpaChange || 0) + Math.abs(roiChange || 0) + Math.max(costChange || 0, 0),
            text: `${channel.label}-${row[dimension]}：消耗${row["消耗"] || "-"}，转化${row["转化数"] || "-"}，CPA${row["转化成本"] || "-"}，ROI-1${row["ROI-1"] || "-"}。`
          });
        }
      });
    });
  });
  return items.sort((a, b) => b.score - a.score).slice(0, 8).map((item) => item.text);
}

function buildMaterialDirectorLines() {
  const rows = [];
  (state.report?.sections || []).forEach((section) => {
    materialRowsFor(section).forEach((row) => {
      const cost = parseReportNumber(row.cost);
      const roi = parseReportNumber(row.roi1);
      const cpa = parseReportNumber(row.cpa);
      if (!Number.isFinite(cost) || cost < 1000) return;
      rows.push({
        name: shortMaterialName(row.material_name),
        cost,
        roi,
        cpa,
        text: `${shortMaterialName(row.material_name)}：消耗${row.cost || "-"}，转化${row.total_device || "-"}，CPA ${row.cpa || "-"}，ROI-1 ${row.roi1 || "-"}，新增率${row.new_rate || "-"}。`
      });
    });
  });
  const good = rows
    .filter((row) => Number.isFinite(row.roi) && row.roi >= 0.01)
    .sort((a, b) => b.roi - a.roi)
    .slice(0, 5)
    .map((row) => `可复制：${row.text}`);
  const bad = rows
    .filter((row) => !Number.isFinite(row.roi) || row.roi < 0.005)
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 5)
    .map((row) => `需止损：${row.text}`);
  return { good, bad };
}

function buildAgencyDirectorLines() {
  const rows = [];
  MATERIAL_CHANNELS.forEach((channel) => {
    changeRowsFor(`agency_${channel.key}_breakdown`, "代理商").forEach((row) => {
      const cpaChange = parseReportNumber(row["转化成本"]);
      const roiChange = parseReportNumber(row["ROI-1"]);
      const costChange = parseReportNumber(row["消耗"]);
      const isRisk = (Number.isFinite(cpaChange) && cpaChange > 0.08) || (Number.isFinite(roiChange) && roiChange < -0.2);
      const isGood = (Number.isFinite(cpaChange) && cpaChange < -0.03) || (Number.isFinite(roiChange) && roiChange > 0.2);
      if (!isRisk && !isGood) return;
      rows.push({
        score: Math.abs(cpaChange || 0) + Math.abs(roiChange || 0) + Math.abs(costChange || 0),
        text: `${channel.label}-${row["代理商"]}：消耗${row["消耗"] || "-"}，转化${row["转化数"] || "-"}，CPA${row["转化成本"] || "-"}，ROI-1${row["ROI-1"] || "-"}。`
      });
    });
  });
  return rows.sort((a, b) => b.score - a.score).slice(0, 8).map((row) => row.text);
}

function renderDirectorAnalysis() {
  const wrapper = el("section", "section director-analysis");
  wrapper.id = "director_analysis";
  const title = `优化总监诊断：${state.report?.inputs?.project || ""} ${getPeriodLabel()}`;
  wrapper.appendChild(el("h2", "section-title", title));

  const channelTotals = MATERIAL_CHANNELS.map((channel) => totalRowsFor(`${channel.key}_os_breakdown`));
  const reportCost = channelTotals.reduce((sum, item) => sum + (parseReportNumber(item.report?.["消耗"]) || 0), 0);
  const compareCost = channelTotals.reduce((sum, item) => sum + (parseReportNumber(item.compare?.["消耗"]) || 0), 0);
  const reportConv = channelTotals.reduce((sum, item) => sum + (parseReportNumber(item.report?.["转化数"]) || 0), 0);
  const compareConv = channelTotals.reduce((sum, item) => sum + (parseReportNumber(item.compare?.["转化数"]) || 0), 0);
  const reportCpa = reportConv > 0 ? reportCost / reportConv : NaN;
  const compareCpa = compareConv > 0 ? compareCost / compareConv : NaN;
  const summary = `结论：M+渠道页合计消耗约${formatDirectorNumber(reportCost)}，较对比期${formatDirectorPercent(reportCost / compareCost - 1)}；转化约${formatDirectorNumber(reportConv, 0)}，较对比期${formatDirectorPercent(reportConv / compareConv - 1)}；整体CPA约${formatDirectorNumber(reportCpa)}，较对比期${formatDirectorPercent(reportCpa / compareCpa - 1)}。${reportCost > compareCost && reportConv < compareConv ? "当前核心问题是预算增加但转化没有跟上，必须先做结构性调优。" : "当前需要按渠道、素材、代理拆分判断，不做全盘平均决策。"}`;
  wrapper.appendChild(el("div", "summary-banner", summary));

  const grid = el("div", "analysis-grid");
  appendAnalysisCard(grid, "1. 全盘预算判断", [
    `问题：${summary}`,
    reportCpa > compareCpa ? "动作：总盘不建议直接扩量，先把预算从高CPA、低ROI单元迁移到已验证素材和稳定代理。" : "动作：如果后续留存不恶化，可小幅提高预算，但仍需按素材和版位分层放量。"
  ]);
  appendAnalysisCard(grid, "2. 渠道结论与预算动作", buildChannelDirectorLines());
  appendAnalysisCard(grid, "3. 版位 / 素材类型 / RTA 风险点", buildDimensionRiskLines().length ? buildDimensionRiskLines() : ["未发现显著的维度级异常；后续重点看素材和代理商。"]);
  const materialLines = buildMaterialDirectorLines();
  appendAnalysisCard(grid, "4. 素材复制与止损", [
    ...materialLines.good,
    ...materialLines.bad,
    "生产方向：优先复制高ROI或低CPA素材的题材、前3秒钩子、利益点和落地承接；高消耗低ROI素材当天止损或降预算复测。"
  ]);
  appendAnalysisCard(grid, "5. 代理商动作", buildAgencyDirectorLines().length ? buildAgencyDirectorLines() : ["代理商层未出现足够显著的可动作异常，先按渠道和素材层执行。"]);
  appendAnalysisCard(grid, "6. 下一步优化方向", [
    "明日先不做全盘扩量；每个渠道按“可放素材、待观察素材、止损素材”三层预算。",
    "所有ROI-1明显下滑且CPA上升的计划，当天先降预算20%-30%；有消耗无转化的渠道或素材降到最低探索预算。",
    "对ROI提升但样本量小的渠道，只做10%-20%小步加预算验证，不能直接放到主力预算。",
    "要求代理商提交TOP消耗计划的素材、版位、出价、转化目标复盘，并给出次日预算迁移表。"
  ]);
  wrapper.appendChild(grid);
  return wrapper;
}

const DIMENSION_HEADERS = new Set([
  "投放日期",
  "手游渠道",
  "操作系统",
  "综合转化目标",
  "RTA",
  "广告版位",
  "素材类型",
  "素材名称",
  "代理商",
  "星广代理商",
  "达人名称",
  "一级标签",
  "二级标签",
  "三级标签",
  "备注"
]);
const METRIC_HEADERS = new Set([
  "消耗",
  "消耗占比",
  "转化数",
  "转化数占比",
  "转化成本",
  "ROI-1",
  "ROI-7",
  "LTV-1",
  "LTV-7",
  "新增率",
  "次留率",
  "消耗变化",
  "消耗占比变化",
  "转化数变化",
  "转化数占比变化",
  "转化成本变化",
  "ROI-1变化",
  "ROI-7变化",
  "LTV-1变化",
  "LTV-7变化",
  "新增率变化",
  "次留率变化"
]);

function normalizeCellText(value) {
  return String(value ?? "").replace(/\s+/g, "").trim();
}

function normalizeTotalDimensionCells(columns, rows) {
  if (!Array.isArray(columns) || !Array.isArray(rows)) return;
  rows.forEach((row) => {
    if (!isTotalRow(row)) return;
    let totalDimensionSeen = false;
    columns.forEach((column, colIndex) => {
      const header = normalizeCellText(column);
      if (colIndex === 0 || header === "备注" || !DIMENSION_HEADERS.has(header)) return;
      const value = normalizeCellText(row[colIndex]);
      if (value === "合计" && !totalDimensionSeen) {
        totalDimensionSeen = true;
        return;
      }
      if (value === "合计" || (!value && totalDimensionSeen)) row[colIndex] = "-";
    });
  });
}

function normalizeTotalDimensionPlaceholders(report) {
  (report.sections || []).forEach((section) => {
    const data = section.data || {};
    normalizeTotalDimensionCells(data.columns, data.rows);
    normalizeTotalDimensionCells(data.agent_table?.columns, data.agent_table?.rows);
    normalizeTotalDimensionCells(data.influencer_table?.columns, data.influencer_table?.rows);
    normalizeTotalDimensionCells(data.top_material_table?.columns, data.top_material_table?.rows);
    normalizeTotalDimensionCells(data.potential_material_table?.columns, data.potential_material_table?.rows);
    normalizeTotalDimensionCells(data.tag_analysis_table?.columns, data.tag_analysis_table?.rows);
    (data.tag_analysis_table?.groups || []).forEach((group) => normalizeTotalDimensionCells(data.tag_analysis_table?.columns, group.rows));
    (data.tag_top_material_tables || []).forEach((table) => normalizeTotalDimensionCells(table.columns, table.rows));
    (data.tables || []).forEach((table) => normalizeTotalDimensionCells(table.columns, table.rows));
    (data.groups || []).forEach((group) => normalizeTotalDimensionCells(group.columns, group.rows));
  });
}

function isMetricHeader(label) {
  const text = normalizeCellText(label);
  return METRIC_HEADERS.has(text);
}

function isDimensionHeader(label) {
  const text = normalizeCellText(label);
  return DIMENSION_HEADERS.has(text);
}

function standardizeNumericAlignment(root = document) {
  root.querySelectorAll(".data-table").forEach((table) => {
    const headers = Array.from(table.querySelectorAll("thead th"));
    const bodyRows = Array.from(table.querySelectorAll("tbody tr"));
    const numericColumns = new Set();

    headers.forEach((header, colIndex) => {
      const headerText = headers[colIndex]?.textContent || "";
      if (isMetricHeader(headerText) && !isDimensionHeader(headerText)) numericColumns.add(colIndex);
    });

    headers.forEach((header, colIndex) => {
      header.classList.toggle("numeric-cell", numericColumns.has(colIndex));
    });
    bodyRows.forEach((row) => {
      Array.from(row.children).forEach((cell, colIndex) => {
        const shouldAlign = numericColumns.has(colIndex);
        const isTextCell = cell.classList.contains("material-name-cell") || cell.classList.contains("material-row-note-cell");
        cell.classList.toggle("numeric-cell", shouldAlign && !isTextCell);
      });
    });
  });
}

function standardizeTableStriping(root = document) {
  root.querySelectorAll(".data-table tbody").forEach((tbody) => {
    let generalRowIndex = 0;
    let compareRowIndex = 0;
    Array.from(tbody.querySelectorAll("tr")).forEach((tr) => {
      tr.classList.remove("row-tone-odd", "row-tone-even", "compare-row-odd", "compare-row-even");
      if (tr.classList.contains("total-row")) return;
      if (tr.classList.contains("compare-row")) {
        tr.classList.add(compareRowIndex % 2 === 0 ? "compare-row-odd" : "compare-row-even");
        compareRowIndex += 1;
        return;
      }
      tr.classList.add(generalRowIndex % 2 === 0 ? "row-tone-odd" : "row-tone-even");
      generalRowIndex += 1;
    });
  });
}

function renderNavigation(report, activeChannelKey) {
  const container = document.getElementById("nav-groups");
  container.innerHTML = "";

  if (state.activeModuleKey === "material") {
    const materialSections = getMaterialSections(state.activeMaterialChannelKey);
    const materialItems = [];
    if (materialSections.length) {
      materialItems.push({
        section_id: "material_channel_tabs",
        label: MATERIAL_CHANNELS.find((item) => item.key === state.activeMaterialChannelKey)?.label || "\u7d20\u6750\u5206\u6790"
      });
      materialItems.push({ section_id: "material_overview", label: "1 \u7d20\u6750\u6982\u89c8", level: 0 });
    }
    materialSections.forEach((section) => {
      const meta = getMaterialSectionMeta(section.section_id, section.title, section.navLabel);
      materialItems.push({
        section_id: section.section_id,
        label: meta.navLabel || meta.title,
        level: section.section_id.endsWith("material_type_breakdown") ? 1 : 0
      });
      (MATERIAL_CHILD_NAV_ITEMS[section.section_id] || []).forEach((item) => {
        const suffix = item.section_id.slice(section.section_id.length + 1);
        materialItems.push({
          ...item,
          label: getMaterialSubsectionLabel(section.section_id, suffix, item.label),
          level: 1
        });
      });
    });
    if (!materialItems.length) return;
    const wrap = el("div", "nav-group");
    materialItems.forEach((item) => {
      const link = el("a", item.level ? "nav-link nav-link-child" : "nav-link nav-link-major", item.label);
      link.href = "#" + item.section_id;
      link.dataset.sectionId = item.section_id;
      wrap.appendChild(link);
    });
    container.appendChild(wrap);
    return;
  }

  if (state.activeModuleKey === "agency") {
    const agencyItems = getAgencySections().map((section) => ({
      section_id: section.section_id,
      label: section.navLabel || section.title,
      level: ["overview", "os_breakdown", "rta_breakdown", "optimizer_breakdown", "inventory_breakdown", "material_type_breakdown"].includes(
        String(section.section_id || "").replace(/^agency_[^_]+_/, "")
      )
        ? 0
        : 1
    }));
    const wrap = el("div", "nav-group");
    agencyItems.forEach((item) => {
      const link = el("a", item.level ? "nav-link nav-link-child" : "nav-link nav-link-major", item.label);
      link.href = "#" + item.section_id;
      link.dataset.sectionId = item.section_id;
      wrap.appendChild(link);
    });
    container.appendChild(wrap);
    return;
  }

  if (state.activeModuleKey !== "delivery") {
    const wrap = el("div", "nav-group");
    const label = MODULES.find((item) => item.key === state.activeModuleKey)?.label || "";
    wrap.appendChild(el("div", "nav-link", label));
    container.appendChild(wrap);
    return;
  }

  (report.navigation || []).forEach((group) => {
    const items = (group.items || []).filter((item) => !item.channel_key || item.channel_key === activeChannelKey);
    if (!items.length) return;
    const wrap = el("div", "nav-group");
    const hideGroupTitle = group.group_id === "overview" || group.group_id === "channel_pages";
    const titleNode = !hideGroupTitle ? el("div", "nav-group-title", group.group_label) : null;
    if (titleNode) {
      titleNode.textContent = group.group_label;
    }
    if (!hideGroupTitle) {
      wrap.appendChild(titleNode);
    }
    items.forEach((item) => {
      const link = el("a", isChildNavLabel(item.label) ? "nav-link nav-link-child" : "nav-link", item.label);
      link.href = "#" + item.section_id;
      link.dataset.sectionId = item.section_id;
      wrap.appendChild(link);
    });
    container.appendChild(wrap);
  });
}

function renderMaterialSubOverview(section) {
  const cards = section.data?.overview_cards || [];
  if (!cards.length) return null;

  const wrapper = el("div", "material-sub-overview");
  wrapper.id = `${section.section_id}_overview`;
  wrapper.appendChild(el("h3", "subsection-title", getMaterialSubsectionLabel(section.section_id, "overview", section.data.overview_title || "\u7d20\u6750\u6982\u89c8")));
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::overview`));

  const grid = el("div", "card-grid");
  cards.forEach((card) => {
    const node = el("div", "metric-card");
    node.appendChild(el("div", "metric-value", card.value || "-"));
    node.appendChild(el("div", "metric-label", card.label || "-"));
    node.appendChild(el("div", "metric-compare", card.compare || "-"));
    grid.appendChild(node);
  });
  wrapper.appendChild(grid);
  return wrapper;
}

function renderMaterialLinkTableSection(section) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title));

  const overviewNode = renderMaterialSubOverview(section);
  if (overviewNode) wrapper.appendChild(overviewNode);

  const titleRow = el("div", "section-title-row");
  titleRow.appendChild(el("h3", "subsection-title", getMaterialSubsectionLabel(section.section_id, "top", section.data.top_title || "\u7d20\u6750\u6d88\u8017Top10")));
  if (section.data.meta) titleRow.appendChild(el("div", "section-title-meta", section.data.meta));
  const topTableId = MATERIAL_CHILD_NAV_ITEMS[section.section_id]?.[0]?.section_id;
  if (topTableId) {
    titleRow.id = MATERIAL_CHILD_NAV_ITEMS[section.section_id]?.find((item) => String(item.label || "").includes("Top10"))?.section_id || topTableId;
  }
  wrapper.appendChild(titleRow);
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::top`));
  if (section.data.note) wrapper.appendChild(el("div", "table-meta", section.data.note));
  const noticeNode = buildMetaNode(section.data.notice);
  if (noticeNode) wrapper.appendChild(noticeNode);

  const scroll = el("div", "table-scroll");
  const table = el("table", "data-table material-link-table");
  applyMaterialTableColumns(table, "period-material-note", section.data.columns.length + 1);
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  [...section.data.columns, "\u5907\u6ce8"].forEach((column) => headRow.appendChild(el("th", "", column)));
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  (section.data.rows || []).forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    const values = [
      row.period_label || "-",
      row.material_name || "-",
      row.cost || "-",
      row.total_device || "-",
      row.cpa || "-",
      row.roi1 || "-",
      row.roi7 || "-",
      row.ltv1 || "-",
      row.ltv7 || "-",
      row.new_rate || "-",
      row.retain2_rate || "-"
    ];

    values.forEach((value, colIndex) => {
      let td;
      if (colIndex === 1) {
        td = el("td", "material-name-cell");
        if (row.material_url) {
          const link = el("a", "material-name-link", value);
          link.href = row.material_url;
          link.target = "_blank";
          link.rel = "noreferrer noopener";
          td.appendChild(link);
        } else {
          td.textContent = value;
        }
      } else {
        td = el("td", colIndex === 0 ? "row-label" : "", value);
      }
      bindCellAnnotation(td, makeCellKey(section.section_id, rowIndex, colIndex));
      tr.appendChild(td);
    });

    const noteKey = `${section.section_id}::${row.material_name || rowIndex}`;
    const noteCell = el("td", "material-row-note-cell");
    const noteEditor = el("div", "material-row-note");
    noteEditor.contentEditable = "true";
    noteEditor.innerHTML = state.materialRowNotes[noteKey] || blankSpaceAnalysis({ kind: "row-note", name: row.material_name });
    bindRichEditor(noteEditor, () => {
      state.materialRowNotes[noteKey] = noteEditor.innerHTML;
      persistMaterialRowNotes();
    });
    noteCell.appendChild(noteEditor);
    tr.appendChild(noteCell);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  scroll.appendChild(table);
  wrapper.appendChild(scroll);

  const potentialTable = section.data.potential_material_table;
  if (potentialTable) {
    const potentialTitleRow = el("div", "section-title-row");
    potentialTitleRow.id = `${section.section_id}_potential`;
    potentialTitleRow.appendChild(el("h3", "subsection-title", getMaterialSubsectionLabel(section.section_id, "potential", potentialTable.title || "\u6f5c\u529b\u7d20\u6750")));
    if (potentialTable.meta) potentialTitleRow.appendChild(el("div", "section-title-meta", potentialTable.meta));
    wrapper.appendChild(potentialTitleRow);
    wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::potential`));
    wrapper.appendChild(
      renderPotentialMaterialTable(
        `${section.section_id}::potential`,
        potentialTable.columns || [],
        potentialTable.rows || [],
        "potential",
        potentialTable.note || ""
      )
    );
  }
  return wrapper;
}

function renderRegularVideoAnalysisSection(section) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title));
  const noticeNode = buildMetaNode(section.data.notice);
  if (noticeNode) wrapper.appendChild(noticeNode);
  const overviewNode = renderMaterialSubOverview(section);
  if (overviewNode) wrapper.appendChild(overviewNode);

  const topMaterialTitleRow = el("div", "section-title-row");
  const topMaterialTitle = el("h3", "subsection-title", getMaterialSubsectionLabel(section.section_id, "top_material", section.data.top_material_table?.title || "\u5e38\u89c4\u89c6\u9891\u7d20\u6750\u6d88\u8017Top10"));
  topMaterialTitle.id = `${section.section_id}_top_material`;
  topMaterialTitleRow.appendChild(topMaterialTitle);
  if (section.data.top_material_table?.meta) {
    topMaterialTitleRow.appendChild(el("div", "section-title-meta", section.data.top_material_table.meta));
  }
  wrapper.appendChild(topMaterialTitleRow);
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::top-material`));
  wrapper.appendChild(
    renderEditableLinkRowsTable(
      `${section.section_id}::top_material`,
      section.data.top_material_table?.columns || [],
      section.data.top_material_table?.rows || [],
      "regular-video-top-material"
    )
  );
  const potentialTable = section.data.potential_material_table;
  if (potentialTable) {
    const potentialTitleRow = el("div", "section-title-row");
    potentialTitleRow.id = `${section.section_id}_potential`;
    potentialTitleRow.appendChild(el("h3", "subsection-title", getMaterialSubsectionLabel(section.section_id, "potential", potentialTable.title || "\u6f5c\u529b\u7d20\u6750")));
    if (potentialTable.meta) potentialTitleRow.appendChild(el("div", "section-title-meta", potentialTable.meta));
    wrapper.appendChild(potentialTitleRow);
    wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::potential`));
    wrapper.appendChild(
      renderPotentialMaterialTable(
        `${section.section_id}::potential`,
        potentialTable.columns || [],
        potentialTable.rows || [],
        "regular-video-potential-material",
        potentialTable.note || ""
      )
    );
  }

  const tagAnalysisTable = section.data.tag_analysis_table;
  if (tagAnalysisTable) {
    const tagTitleRow = el("div", "section-title-row");
    tagTitleRow.id = `${section.section_id}_tag_analysis`;
    tagTitleRow.appendChild(el("h3", "subsection-title", getMaterialSubsectionLabel(section.section_id, "tag_analysis", tagAnalysisTable.title || "\u7d20\u6750\u6807\u7b7e\u5206\u6790")));
    wrapper.appendChild(tagTitleRow);
    wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::tag-analysis`));
    wrapper.appendChild(renderMaterialTagAnalysisTable(section.section_id, tagAnalysisTable));
    wrapper.appendChild(renderTagTopMaterialTables(section.section_id, section.data.tag_top_material_tables || []));
  }
  return wrapper;
}

function renderMaterialOverviewSection(summaryData, channelKey) {
  const wrapper = el("section", "section");
  wrapper.id = "material_overview";
  wrapper.appendChild(el("h2", "section-title", "1 \u7d20\u6750\u6982\u89c8"));
  wrapper.appendChild(createSectionNoteEditor(`${channelKey}_material_overview::title`));

  const grid = el("div", "card-grid");
  summaryData.summaryCards.forEach((card) => {
    const node = el("div", "metric-card");
    node.appendChild(el("div", "metric-value", card.value));
    node.appendChild(el("div", "metric-label", card.label));
    node.appendChild(el("div", "metric-compare", card.compare));
    grid.appendChild(node);
  });
  wrapper.appendChild(grid);
  return wrapper;
}

function renderAgencyOverviewSection(section) {
  const wrapper = el("section", "section");
  wrapper.id = section.section_id;
  wrapper.appendChild(el("h2", "section-title", section.title || "1 \u6295\u653e\u6982\u89c8"));
  wrapper.appendChild(createSectionNoteEditor(`${section.section_id}::title`));
  const grid = el("div", "card-grid");
  (section.data?.cards || []).forEach((card) => {
    const node = el("div", "metric-card");
    node.appendChild(el("div", "metric-value", card.value || "-"));
    node.appendChild(el("div", "metric-label", card.label || "-"));
    node.appendChild(el("div", "metric-compare", card.compare || "-"));
    grid.appendChild(node);
  });
  wrapper.appendChild(grid);
  return wrapper;
}

function getAgencySections(channelKey = state.activeAgencyChannelKey) {
  const sectionMap = new Map((state.report.sections || []).map((section) => [section.section_id, section]));
  const config = [
    { suffix: "overview", title: "1 \u6295\u653e\u6982\u89c8", navLabel: "1 \u6295\u653e\u6982\u89c8" },
    { suffix: "breakdown", title: "1.1 \u5206\u4ee3\u7406\u6295\u653e\u6570\u636e", navLabel: "1.1 \u5206\u4ee3\u7406\u6295\u653e\u6570\u636e" },
    { suffix: "os_breakdown", title: "2 \u5206\u7aef\u6570\u636e", navLabel: "2 \u5206\u7aef\u6570\u636e" },
    { suffix: "os_goal_breakdown", title: "2.1 \u5206\u7aef\u5206\u8f6c\u5316\u76ee\u6807\u6570\u636e", navLabel: "2.1 \u5206\u7aef\u5206\u8f6c\u5316\u76ee\u6807\u6570\u636e" },
    { suffix: "rta_breakdown", title: "2.2 分RTA数据", navLabel: "2.2 分RTA数据" },
    { suffix: "os_rta_breakdown", title: "2.2.1 分端分RTA数据", navLabel: "2.2.1 分端分RTA数据" },
    { suffix: "os_goal_rta_breakdown", title: "2.2.2 分端分转化目标分RTA数据", navLabel: "2.2.2 分端分转化目标分RTA数据" },
    { suffix: "optimizer_breakdown", title: "3 分执行优化师数据", navLabel: "3 分执行优化师数据" },
    { suffix: "os_optimizer_breakdown", title: "3.1 分端分执行优化师数据", navLabel: "3.1 分端分执行优化师数据" },
    { suffix: "os_goal_optimizer_breakdown", title: "3.2 分端分转化目标分执行优化师数据", navLabel: "3.2 分端分转化目标分执行优化师数据" },
    { suffix: "inventory_breakdown", title: "4 分广告版位数据", navLabel: "4 分广告版位数据" },
    { suffix: "os_inventory_breakdown", title: "4.1 \u5206\u7aef\u5206\u5e7f\u544a\u7248\u4f4d\u6570\u636e", navLabel: "4.1 \u5206\u7aef\u5206\u5e7f\u544a\u7248\u4f4d\u6570\u636e" },
    { suffix: "os_goal_inventory_breakdown", title: "4.2 \u5206\u7aef\u5206\u8f6c\u5316\u76ee\u6807\u5206\u5e7f\u544a\u7248\u4f4d\u6570\u636e", navLabel: "4.2 \u5206\u7aef\u5206\u8f6c\u5316\u76ee\u6807\u5206\u5e7f\u544a\u7248\u4f4d\u6570\u636e" },
    { suffix: "material_type_breakdown", title: "5 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e", navLabel: "5 \u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e" },
    { suffix: "os_material_type_breakdown", title: "5.1 \u5206\u7aef\u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e", navLabel: "5.1 \u5206\u7aef\u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e" },
    { suffix: "os_goal_material_type_breakdown", title: "5.2 \u5206\u7aef\u5206\u8f6c\u5316\u76ee\u6807\u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e", navLabel: "5.2 \u5206\u7aef\u5206\u8f6c\u5316\u76ee\u6807\u5206\u7d20\u6750\u7c7b\u578b\u6570\u636e" }
  ];
  return config
    .map((item) => {
      const section = sectionMap.get(`agency_${channelKey}_${item.suffix}`);
      if (!section) return null;
      return { ...section, title: item.title, navLabel: item.navLabel };
    })
    .filter(Boolean);
}

function repaint() {
  document.body.dataset.activeModule = state.activeModuleKey;
  document.body.dataset.activeMaterialChannel = state.activeMaterialChannelKey || "";
  document.body.dataset.activeAgencyChannel = state.activeAgencyChannelKey || "";
  renderModuleSwitcher();
  renderNavigation(state.report, state.activeChannelKey);
  renderHero(state.report);

  if (state.activeModuleKey === "delivery") {
    renderSections(
      state.report,
      state.activeTabKey,
      state.activeChannelKey,
      (key) => {
        state.activeTabKey = key;
        markAutoSaveDirty();
        repaint();
      },
      (key) => {
        state.activeChannelKey = key;
        markAutoSaveDirty();
        repaint();
      }
    );
    standardizeTableStriping();
    standardizeNumericAlignment();
    bindNavigationTracking();
    return;
  }

  if (state.activeModuleKey === "material") {
    renderMaterialModule();
    standardizeTableStriping();
    standardizeNumericAlignment();
    bindNavigationTracking();
    return;
  }

  if (state.activeModuleKey === "agency") {
    renderAgencyModule();
    standardizeTableStriping();
    standardizeNumericAlignment();
    bindNavigationTracking();
    return;
  }

  renderPlaceholderModule();
  standardizeTableStriping();
  standardizeNumericAlignment();
  bindNavigationTracking();
}

async function main() {
  const { data: report } = await loadReport();
  const exportState = window.__EXPORT_STATE__ || {};
  normalizeTotalDimensionPlaceholders(report);
  state.report = report;
  state.activeTabKey = exportState.activeTabKey || report.ui.global_tabs[0].key;
  state.activeChannelKey = exportState.activeChannelKey || report.ui.channel_tags[0].key;
  state.activeMaterialChannelKey = exportState.activeMaterialChannelKey || state.activeMaterialChannelKey;
  state.titleStorageKey = getTitleStorageKey(report);
  state.annotationStorageKey = getAnnotationStorageKey(report);
  state.moduleStorageKey = getModuleStorageKey(report);
  state.channelNotesStorageKey = getChannelNotesStorageKey(report);
  state.summaryTextsStorageKey = getSummaryTextsStorageKey(report);
  state.sectionNotesStorageKey = getSectionNotesStorageKey(report);
  state.materialRowNotesStorageKey = getMaterialRowNotesStorageKey(report);
  state.autoSaveStorageKey = getAutoSaveStorageKey(report);
  state.autoSaveHandleDbKey = getAutoSaveHandleDbKey(report);
  state.annotationSet = exportState.annotationKeys ? new Set(exportState.annotationKeys) : loadAnnotationSet(report);
  state.channelNotes = exportState.channelNotes || loadChannelNotes(report);
  state.summaryTexts = exportState.summaryTexts || loadSummaryTexts(report);
  state.sectionNotes = exportState.sectionNotes || loadSectionNotes(report);
  state.materialRowNotes = exportState.materialRowNotes || loadMaterialRowNotes(report);
  state.activeAgencyChannelKey = exportState.activeAgencyChannelKey || state.activeAgencyChannelKey;
  state.sidebarCollapsed = typeof exportState.sidebarCollapsed === "boolean"
    ? exportState.sidebarCollapsed
    : (shouldUseLocalStorage() ? window.localStorage.getItem(state.sidebarCollapsedStorageKey) === "1" : false);
  const savedModule = exportState.activeModuleKey
    || (shouldUseLocalStorage() ? window.localStorage.getItem(state.moduleStorageKey) : "");
  if (MODULES.some((item) => item.key === savedModule)) state.activeModuleKey = savedModule;
  const savedAutoSaveValue = shouldUseLocalStorage() ? window.localStorage.getItem(state.autoSaveStorageKey) : "";
  state.autoSaveEnabled = canUseServerAutoSave() ? true : savedAutoSaveValue === "1";
  getRenderScriptText().catch((error) => console.error(error));
  bindAutoSaveLifecycle();
  await restoreAutoSaveHandle();
  if (!state.autoSaveHandle) {
    state.autoSaveEnabled = false;
    persistAutoSaveEnabled();
  } else if (state.autoSaveEnabled) {
    startAutoSaveTimer();
  }
  bindBackToTopButton();
  bindSidebarToggleButton();
  repaint();
  if (state.autoSaveEnabled) {
    window.setTimeout(() => {
      runAutoSave().catch((error) => console.error(error));
    }, 2000);
  }
}

main().catch((error) => {
  document.getElementById("content").innerHTML = `<pre class="error-box">${error.message}</pre>`;
});
