const fs = require("fs");
const path = require("path");

const reportPath = process.argv[2] || path.join(__dirname, "generated-live-app-report.json");
const rawPath = process.argv[3] || path.join(__dirname, "raw-live-app.json");

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, "utf8"));
const writeJson = (filePath, value) => fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
const safeDivide = (a, b) => (b ? a / b : null);
const percentChange = (report, compare) => (report == null || compare == null || compare === 0 ? null : (report - compare) / compare);
const formatWan = (value) => (value == null || !Number.isFinite(value) ? "-" : `${(value / 10000).toFixed(1)}万`);
const formatCount = (value) => (value == null || !Number.isFinite(value) ? "-" : Math.abs(value) >= 10000 ? `${(value / 10000).toFixed(1)}万` : new Intl.NumberFormat("zh-CN").format(Math.round(value)));
const formatNumber = (value, digits = 1) => (value == null || !Number.isFinite(value) ? "-" : Number(value).toFixed(digits));
const formatPercent = (value, digits = 1) => (value == null || !Number.isFinite(value) ? "-" : `${(value * 100).toFixed(digits)}%`);
const formatPercentChange = (value) => (value == null || !Number.isFinite(value) ? "-" : `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`);

const MKT_CHANNELS = [
  { key: "oe", label: "巨量引擎" },
  { key: "tx", label: "广点通" },
  { key: "ks", label: "快手" },
  { key: "bilibili", label: "Bilibili" },
  { key: "tapad", label: "TapTap" }
];
const CHANNELS = [...MKT_CHANNELS, { key: "aplus", label: "A+" }];

const MATERIAL_TYPE_NOTE = '备注：当维度选择"素材类型"时，统计的是“素材维度”数据，其余则是“广告计划维度”数据。由于未上传、归因失败及媒体未回传等原因，素材维度数据与其他的总额可能存在差异，属正常现象。';

const TABLES = [
  { suffix: "os_breakdown", number: "2.1", title: "2.1 分端数据", dimensions: [{ key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] }] },
  {
    suffix: "os_goal_breakdown",
    number: "2.1.1",
    title: "2.1.1 分端分转化目标数据",
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "general_convert_type", label: "综合转化目标", normalize: normalizeText, order: ["ROI7", "ROI1且ROI7", "每次且ROI7", "ROI1", "激活且ROI1", "每次付费", "首次付费", "关键行为", "激活"] }
    ]
  },
  { suffix: "rta_breakdown", number: "2.2", title: "2.2 分RTA数据", dimensions: [{ key: "is_rta", label: "RTA", normalize: normalizeRta, order: ["是", "否"] }] },
  {
    suffix: "os_rta_breakdown",
    number: "2.2.1",
    title: "2.2.1 分端分RTA数据",
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "is_rta", label: "RTA", normalize: normalizeRta, order: ["是", "否"] }
    ]
  },
  {
    suffix: "os_goal_rta_breakdown",
    number: "2.2.2",
    title: "2.2.2 分端分转化目标分RTA数据",
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "general_convert_type", label: "综合转化目标", normalize: normalizeText, order: ["ROI7", "ROI1且ROI7", "每次且ROI7", "ROI1", "激活且ROI1", "每次付费", "首次付费", "关键行为", "激活"] },
      { key: "is_rta", label: "RTA", normalize: normalizeRta, order: ["是", "否"] }
    ]
  },
  { suffix: "inventory_breakdown", number: "2.3", title: "2.3 分广告版位数据", dimensions: [{ key: "inventory", label: "广告版位", normalize: normalizeText }] },
  {
    suffix: "os_inventory_breakdown",
    number: "2.3.1",
    title: "2.3.1 分端分广告版位数据",
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "inventory", label: "广告版位", normalize: normalizeText }
    ]
  },
  {
    suffix: "os_goal_inventory_breakdown",
    number: "2.3.2",
    title: "2.3.2 分端分转化目标分广告版位数据",
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "general_convert_type", label: "综合转化目标", normalize: normalizeText, order: ["ROI7", "ROI1且ROI7", "每次且ROI7", "ROI1", "激活且ROI1", "每次付费", "首次付费", "关键行为", "激活"] },
      { key: "inventory", label: "广告版位", normalize: normalizeText }
    ]
  },
  { suffix: "material_type_breakdown", number: "2.4", title: "2.4 分素材类型数据", note: MATERIAL_TYPE_NOTE, dimensions: [{ key: "material_type", label: "素材类型", normalize: normalizeText }] },
  {
    suffix: "os_material_type_breakdown",
    number: "2.4.1",
    title: "2.4.1 分端分素材类型数据",
    note: MATERIAL_TYPE_NOTE,
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "material_type", label: "素材类型", normalize: normalizeText }
    ]
  },
  {
    suffix: "os_goal_material_type_breakdown",
    number: "2.4.2",
    title: "2.4.2 分端分转化目标分素材类型数据",
    note: MATERIAL_TYPE_NOTE,
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "general_convert_type", label: "综合转化目标", normalize: normalizeText, order: ["ROI7", "ROI1且ROI7", "每次且ROI7", "激活且ROI1", "ROI1", "每次付费", "首次付费", "关键行为", "激活"] },
      { key: "material_type", label: "素材类型", normalize: normalizeText }
    ]
  }
];

function normalizeText(value) {
  const text = String(value || "").trim();
  return text || "未知";
}

function normalizePlatform(value) {
  const text = normalizeText(value);
  const lower = text.toLowerCase();
  if (lower === "ios") return "iOS";
  if (["android", "安卓", "瀹夊崜", "锟斤拷卓", "��׿"].includes(text) || lower === "android") return "安卓";
  return text;
}

function normalizeRta(value) {
  const text = normalizeText(value);
  const lower = text.toLowerCase();
  if (["1", "true", "yes", "y", "是"].includes(lower) || text === "是") return "是";
  if (["0", "false", "no", "n", "否"].includes(lower) || text === "否") return "否";
  return text;
}

function normalizeAplusInventory(value) {
  const text = normalizeText(value);
  return text.replace(/^A\+(?:回流|新增)-/, "A+-");
}

function isLiveAdvertiser(name) {
  const text = String(name || "");
  return ["直播", "鐩存挱", "直锟", "ֱ"].some((fragment) => text.includes(fragment));
}

function rawKey(channel, table, period) {
  return `${channel.key}_${table.suffix}_${period}`;
}

function sectionId(channel, table) {
  return `${channel.key}_${table.suffix}`;
}

function getRows(raw, key, channel) {
  const rows = raw?.mkt?.[key]?.data;
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => !isLiveAdvertiser(row.advertiser_name));
}

function getSharkAplusRows(raw, period) {
  const key = period === "report" ? "channel_platform_report" : "channel_platform_compare";
  const rows = raw?.shark?.[key]?.data;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => String(row.channel || "").includes("A+"))
    .map((row) => ({
      ...row,
      platform: normalizePlatform(row.delivery_platform)
    }));
}

function getSharkAplusInventoryRows(raw, period, withPlatform = false) {
  const key = withPlatform
    ? (period === "report" ? "channel_platform_ad_channel_report" : "channel_platform_ad_channel_compare")
    : (period === "report" ? "channel_ad_channel_report" : "channel_ad_channel_compare");
  const rows = raw?.shark?.[key]?.data;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => String(row.channel || "").includes("A+"))
    .map((row) => ({
      ...row,
      platform: normalizePlatform(row.delivery_platform),
      inventory: normalizeAplusInventory(row.ad_channel)
    }));
}

function buildSharkNotice(raw, periodLabel, key, predicate = null) {
  const payload = raw?.shark?.[key];
  if (!payload) return `${periodLabel}当前未接入`;
  if (payload.code && payload.code !== 0) return `${periodLabel}取数异常：${payload.msg || "unknown error"} (code=${payload.code})`;
  if (!Array.isArray(payload.data) || payload.data.length === 0) return `${periodLabel}当前未返回数据`;
  if (predicate && !payload.data.some(predicate)) return `${periodLabel}未返回A+数据`;
  return null;
}

function sumRows(rows) {
  return rows.reduce(
    (acc, row) => {
      acc.cost += Number(row.cost || 0);
      acc.total_device += Number(row.total_device || 0);
      acc.total_pay_amount_1 += Number(row.total_pay_amount_1 || 0);
      acc.total_pay_amount_7 += Number(row.total_pay_amount_7 || 0);
      acc.rt_new_device += Number(row.rt_new_device || 0);
      acc.total_retain_num_2 += Number(row.total_retain_num_2 || 0);
      return acc;
    },
    { cost: 0, total_device: 0, total_pay_amount_1: 0, total_pay_amount_7: 0, rt_new_device: 0, total_retain_num_2: 0 }
  );
}

function computeMetrics(record) {
  const cost = Number(record.cost || 0);
  const totalDevice = Number(record.total_device || 0);
  const pay1 = Number(record.total_pay_amount_1 || 0);
  const pay7 = Number(record.total_pay_amount_7 || 0);
  const retain2 = Number(record.total_retain_num_2 || 0);
  return {
    total_cost: cost,
    total_device: totalDevice,
    cpa: safeDivide(cost, totalDevice),
    roi1: safeDivide(pay1, cost),
    roi7: safeDivide(pay7, cost),
    ltv1: safeDivide(pay1, totalDevice),
    ltv7: safeDivide(pay7, totalDevice),
    new_rate: safeDivide(Number(record.rt_new_device || 0), totalDevice),
    retain2_rate: safeDivide(retain2, totalDevice)
  };
}

function shouldHideLowVolumeRow(reportMetrics, compareMetrics) {
  return Number(reportMetrics?.total_cost || 0) < 5000
    && Number(compareMetrics?.total_cost || 0) < 5000
    && Number(reportMetrics?.total_device || 0) < 100
    && Number(compareMetrics?.total_device || 0) < 100;
}

function dimensionValues(row, table) {
  return table.dimensions.map((dim) => dim.normalize(row[dim.key]));
}

function keyOf(values) {
  return values.join("\u0001");
}

function groupByDimensions(rows, table) {
  const map = new Map();
  rows.forEach((row) => {
    const values = dimensionValues(row, table);
    const key = keyOf(values);
    const bucket = map.get(key) || { values, rows: [] };
    bucket.rows.push(row);
    map.set(key, bucket);
  });
  return map;
}

function orderIndex(dimension, value) {
  if (!dimension.order) return Number.POSITIVE_INFINITY;
  const index = dimension.order.indexOf(value);
  return index === -1 ? Number.POSITIVE_INFINITY : index;
}

function reportCostFor(key, reportMap, compareMap) {
  return sumRows((reportMap.get(key) || compareMap.get(key) || { rows: [] }).rows).cost;
}

function sortKeys(table, reportMap, compareMap) {
  const union = new Map([...compareMap, ...reportMap]);
  return [...union.values()]
    .sort((a, b) => {
      for (let index = 0; index < table.dimensions.length; index += 1) {
        const dim = table.dimensions[index];
        const ai = orderIndex(dim, a.values[index]);
        const bi = orderIndex(dim, b.values[index]);
        if (ai !== bi) return ai - bi;
        if (ai === Number.POSITIVE_INFINITY && a.values[index] !== b.values[index]) {
          const costDelta = reportCostFor(keyOf(b.values), reportMap, compareMap) - reportCostFor(keyOf(a.values), reportMap, compareMap);
          if (costDelta !== 0) return costDelta;
          return String(a.values[index]).localeCompare(String(b.values[index]), "zh-CN");
        }
      }
      return 0;
    })
    .map((item) => keyOf(item.values));
}

function buildValueRow(periodLabel, values, metrics, periodTotalMetrics) {
  return [
    periodLabel,
    ...values,
    formatWan(metrics.total_cost),
    formatPercent(safeDivide(metrics.total_cost, periodTotalMetrics.total_cost), 1),
    formatCount(metrics.total_device),
    formatNumber(metrics.cpa, 1),
    formatPercent(metrics.roi1, 1),
    formatPercent(metrics.roi7, 1),
    formatNumber(metrics.ltv1, 1),
    formatNumber(metrics.ltv7, 1),
    formatPercent(metrics.new_rate, 1),
    formatPercent(metrics.retain2_rate, 1)
  ];
}

function buildPlaceholderRow(periodLabel, values) {
  return [
    periodLabel,
    ...values,
    "-",
    "-",
    "-",
    "-",
    "-",
    "-",
    "-",
    "-",
    "-",
    "-"
  ];
}

function buildCompareRow(values, reportMetrics, compareMetrics, reportTotalMetrics, compareTotalMetrics) {
  return [
    "对比",
    ...values,
    formatPercentChange(percentChange(reportMetrics.total_cost, compareMetrics.total_cost)),
    formatPercentChange(percentChange(safeDivide(reportMetrics.total_cost, reportTotalMetrics.total_cost), safeDivide(compareMetrics.total_cost, compareTotalMetrics.total_cost))),
    formatPercentChange(percentChange(reportMetrics.total_device, compareMetrics.total_device)),
    formatPercentChange(percentChange(reportMetrics.cpa, compareMetrics.cpa)),
    formatPercentChange(percentChange(reportMetrics.roi1, compareMetrics.roi1)),
    formatPercentChange(percentChange(reportMetrics.roi7, compareMetrics.roi7)),
    formatPercentChange(percentChange(reportMetrics.ltv1, compareMetrics.ltv1)),
    formatPercentChange(percentChange(reportMetrics.ltv7, compareMetrics.ltv7)),
    formatPercentChange(percentChange(reportMetrics.new_rate, compareMetrics.new_rate)),
    formatPercentChange(percentChange(reportMetrics.retain2_rate, compareMetrics.retain2_rate))
  ];
}

function buildNotice(raw, channel, table) {
  const payloads = [
    ["统计期", raw?.mkt?.[rawKey(channel, table, "report")]],
    ["对比期", raw?.mkt?.[rawKey(channel, table, "compare")]]
  ];
  const notices = payloads
    .map(([label, payload]) => {
      if (!payload) return `${label}当前未接入`;
      if (payload.code && payload.code !== 0) return `${label}取数异常：${payload.msg || "unknown error"} (code=${payload.code})`;
      if (!Array.isArray(payload.data) || payload.data.length === 0) return `${label}当前未返回数据`;
      return null;
    })
    .filter(Boolean);
  return notices.length ? notices.join("；") : null;
}

function buildSection(raw, channel, table) {
  const reportPayload = raw?.mkt?.[rawKey(channel, table, "report")];
  const comparePayload = raw?.mkt?.[rawKey(channel, table, "compare")];
  const reportRows = getRows(raw, rawKey(channel, table, "report"), channel);
  const compareRows = getRows(raw, rawKey(channel, table, "compare"), channel);
  const reportMap = groupByDimensions(reportRows, table);
  const compareMap = groupByDimensions(compareRows, table);
  const reportTotalMetrics = computeMetrics(sumRows(reportRows));
  const compareTotalMetrics = computeMetrics(sumRows(compareRows));
  const rows = [];
  const zeroMetrics = computeMetrics(sumRows([]));
  const orderedKeys = sortKeys(table, reportMap, compareMap).filter((key) => {
    const reportMetrics = reportMap.has(key) ? computeMetrics(sumRows(reportMap.get(key).rows)) : zeroMetrics;
    const compareMetrics = compareMap.has(key) ? computeMetrics(sumRows(compareMap.get(key).rows)) : zeroMetrics;
    return !shouldHideLowVolumeRow(reportMetrics, compareMetrics);
  });

  orderedKeys.forEach((key) => {
    const group = compareMap.get(key) || reportMap.get(key);
    const compareMetrics = compareMap.has(key) ? computeMetrics(sumRows(compareMap.get(key).rows)) : zeroMetrics;
    if (group) rows.push(buildValueRow("对比期", group.values, compareMetrics, compareTotalMetrics));
  });
  if (compareRows.length > 0 || reportRows.length > 0) rows.push(buildValueRow("对比期", table.dimensions.map(() => "合计"), compareTotalMetrics, compareTotalMetrics));

  orderedKeys.forEach((key) => {
    const group = reportMap.get(key) || compareMap.get(key);
    const reportMetrics = reportMap.has(key) ? computeMetrics(sumRows(reportMap.get(key).rows)) : zeroMetrics;
    if (group) rows.push(buildValueRow("统计期", group.values, reportMetrics, reportTotalMetrics));
  });
  if (reportRows.length > 0 || compareRows.length > 0) rows.push(buildValueRow("统计期", table.dimensions.map(() => "合计"), reportTotalMetrics, reportTotalMetrics));

  orderedKeys.forEach((key) => {
    const group = reportMap.get(key) || compareMap.get(key);
    const reportMetrics = reportMap.has(key) ? computeMetrics(sumRows(reportMap.get(key).rows)) : zeroMetrics;
    const compareMetrics = compareMap.has(key) ? computeMetrics(sumRows(compareMap.get(key).rows)) : zeroMetrics;
    if (group) rows.push(buildCompareRow(group.values, reportMetrics, compareMetrics, reportTotalMetrics, compareTotalMetrics));
  });
  if (reportRows.length > 0 && compareRows.length > 0) rows.push(buildCompareRow(table.dimensions.map(() => "合计"), reportTotalMetrics, compareTotalMetrics, reportTotalMetrics, compareTotalMetrics));

  return {
    section_id: sectionId(channel, table),
    section_type: "table",
    title: table.title,
      follow_global_tab: false,
      follow_channel_tag: true,
      channel_key: channel.key,
      visible: rows.length > 0,
      data: {
      note: table.note || null,
      notice: buildNotice(raw, channel, table),
      columns: ["投放日期", ...table.dimensions.map((dim) => dim.label), "消耗", "消耗占比", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"],
      rows
    }
  };
}

function buildAplusSharkSection(raw, config) {
  const channel = { key: "aplus", label: "A+" };
  const table = config.table;
  const reportRows = config.getRows(raw, "report");
  const compareRows = config.getRows(raw, "compare");
  const reportMap = groupByDimensions(reportRows, table);
  const compareMap = groupByDimensions(compareRows, table);
  const reportTotalMetrics = computeMetrics(sumRows(reportRows));
  const compareTotalMetrics = computeMetrics(sumRows(compareRows));
  const rows = [];
  const zeroMetrics = computeMetrics(sumRows([]));
  const orderedKeys = sortKeys(table, reportMap, compareMap);

  orderedKeys.forEach((key) => {
    const group = compareMap.get(key) || reportMap.get(key);
    const compareMetrics = compareMap.has(key) ? computeMetrics(sumRows(compareMap.get(key).rows)) : zeroMetrics;
    if (group) rows.push(buildValueRow("对比期", group.values, compareMetrics, compareTotalMetrics));
  });
  if (compareRows.length > 0 || reportRows.length > 0) rows.push(buildValueRow("对比期", table.dimensions.map(() => "合计"), compareTotalMetrics, compareTotalMetrics));

  orderedKeys.forEach((key) => {
    const group = reportMap.get(key) || compareMap.get(key);
    const reportMetrics = reportMap.has(key) ? computeMetrics(sumRows(reportMap.get(key).rows)) : zeroMetrics;
    if (group) rows.push(buildValueRow("统计期", group.values, reportMetrics, reportTotalMetrics));
  });
  if (reportRows.length > 0 || compareRows.length > 0) rows.push(buildValueRow("统计期", table.dimensions.map(() => "合计"), reportTotalMetrics, reportTotalMetrics));

  orderedKeys.forEach((key) => {
    const group = reportMap.get(key) || compareMap.get(key);
    const reportMetrics = reportMap.has(key) ? computeMetrics(sumRows(reportMap.get(key).rows)) : zeroMetrics;
    const compareMetrics = compareMap.has(key) ? computeMetrics(sumRows(compareMap.get(key).rows)) : zeroMetrics;
    if (group) rows.push(buildCompareRow(group.values, reportMetrics, compareMetrics, reportTotalMetrics, compareTotalMetrics));
  });
  if (reportRows.length > 0 && compareRows.length > 0) rows.push(buildCompareRow(table.dimensions.map(() => "合计"), reportTotalMetrics, compareTotalMetrics, reportTotalMetrics, compareTotalMetrics));

  return {
    section_id: config.section_id,
    section_type: "table",
    title: config.title,
    follow_global_tab: false,
    follow_channel_tag: true,
    channel_key: channel.key,
    visible: rows.length > 0,
    data: {
      note: config.note,
      notice: config.buildNotice(raw),
      columns: ["投放日期", ...table.dimensions.map((dim) => dim.label), "消耗", "消耗占比", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"],
      rows
    }
  };
}

function buildAplusOsSection(raw) {
  return buildAplusSharkSection(raw, {
    section_id: "aplus_os_breakdown",
    title: "2.1 分端数据",
    table: TABLES[0],
    getRows: getSharkAplusRows,
    note: "A+渠道页数据取自 Shark 手游渠道包含 A+ 的分端数据；Shark 当前未提供RTA、素材类型等M+渠道页维度。",
    buildNotice: (rawPayload) => [
      buildSharkNotice(rawPayload, "A+分端统计期", "channel_platform_report", (row) => String(row.channel || "").includes("A+")),
      buildSharkNotice(rawPayload, "A+分端对比期", "channel_platform_compare", (row) => String(row.channel || "").includes("A+"))
    ].filter(Boolean).join("；") || null
  });
}

function buildAplusInventorySection(raw) {
  return buildAplusSharkSection(raw, {
    section_id: "aplus_inventory_breakdown",
    title: "2.2 分广告版位数据",
    table: { ...TABLES[5], title: "2.2 分广告版位数据" },
    getRows: (rawPayload, period) => getSharkAplusInventoryRows(rawPayload, period, false),
    note: "A+广告版位取自 Shark 的广告渠道（STAT_GROUP_BY_AD_CHANNEL），并筛选手游渠道（STAT_GROUP_BY_CHANNEL）包含 A+；广告版位已将 A+回流- 和 A+新增- 统一合并为 A+-。",
    buildNotice: (rawPayload) => [
      buildSharkNotice(rawPayload, "A+广告版位统计期", "channel_ad_channel_report", (row) => String(row.channel || "").includes("A+")),
      buildSharkNotice(rawPayload, "A+广告版位对比期", "channel_ad_channel_compare", (row) => String(row.channel || "").includes("A+"))
    ].filter(Boolean).join("；") || null
  });
}

function buildAplusOsInventorySection(raw) {
  return buildAplusSharkSection(raw, {
    section_id: "aplus_os_inventory_breakdown",
    title: "2.2.1 分端分广告版位数据",
    table: { ...TABLES[6], title: "2.2.1 分端分广告版位数据" },
    getRows: (rawPayload, period) => getSharkAplusInventoryRows(rawPayload, period, true),
    note: "A+广告版位取自 Shark 的广告渠道（STAT_GROUP_BY_AD_CHANNEL），并筛选手游渠道（STAT_GROUP_BY_CHANNEL）包含 A+；广告版位已将 A+回流- 和 A+新增- 统一合并为 A+-。",
    buildNotice: (rawPayload) => [
      buildSharkNotice(rawPayload, "A+分端分广告版位统计期", "channel_platform_ad_channel_report", (row) => String(row.channel || "").includes("A+")),
      buildSharkNotice(rawPayload, "A+分端分广告版位对比期", "channel_platform_ad_channel_compare", (row) => String(row.channel || "").includes("A+"))
    ].filter(Boolean).join("；") || null
  });
}

function allChannelSections(raw) {
  return [
    ...MKT_CHANNELS.flatMap((channel) => TABLES.map((table) => buildSection(raw, channel, table))),
    buildAplusOsSection(raw),
    buildAplusInventorySection(raw),
    buildAplusOsInventorySection(raw)
  ];
}

function mergeNavigation(report, sections) {
  report.navigation = Array.isArray(report.navigation) ? report.navigation : [];
  let channelGroup = report.navigation.find((group) => group.group_id === "channel_pages");
  if (!channelGroup) {
    channelGroup = { group_id: "channel_pages", group_label: "二、渠道页", items: [] };
    report.navigation.push(channelGroup);
  }
  channelGroup.group_label = "二、渠道页";
  channelGroup.items = [
    { section_id: "channel_tabs", label: "二、渠道页" },
    ...sections.map((section) => ({
      section_id: section.section_id,
      label: section.title,
      channel_key: section.channel_key
    }))
  ];
}

function mergeChannelTabs(report, sections) {
  const tabs = (report.sections || []).find((section) => section.section_id === "channel_tabs");
  if (!tabs?.data?.channels) return;
  if (!tabs.data.channels.some((channel) => channel.key === "aplus")) {
    tabs.data.channels.push({ key: "aplus", label: "A+", sections: [] });
  }
  tabs.data.channels.forEach((channel) => {
    channel.sections = sections.filter((section) => section.channel_key === channel.key).map((section) => section.section_id);
  });
}

function updateSourceWarnings(report) {
  const warningMap = Object.fromEntries(MKT_CHANNELS.flatMap((channel) => TABLES.flatMap((table) => [
    [rawKey(channel, table, "report"), [sectionId(channel, table)]],
    [rawKey(channel, table, "compare"), [sectionId(channel, table)]]
  ])).concat([
    ["category_3rd_delivery_platform_report", ["performance_buying_by_os", "aplus_os_breakdown"]],
    ["category_3rd_delivery_platform_compare", ["performance_buying_by_os", "aplus_os_breakdown"]],
    ["channel_platform_report", ["channel_os_breakdown", "aplus_os_breakdown"]],
    ["channel_platform_compare", ["channel_os_breakdown", "aplus_os_breakdown"]],
    ["channel_ad_channel_report", ["aplus_inventory_breakdown"]],
    ["channel_ad_channel_compare", ["aplus_inventory_breakdown"]],
    ["channel_platform_ad_channel_report", ["aplus_os_inventory_breakdown"]],
    ["channel_platform_ad_channel_compare", ["aplus_os_inventory_breakdown"]]
  ]));
  (report.meta?.source_warnings || []).forEach((warning) => {
    if (warningMap[warning.source_key]) warning.section_ids = warningMap[warning.source_key];
  });
}

function applyChannelPages(report, raw) {
  const sections = allChannelSections(raw);
  const existingIds = new Set(sections.map((section) => section.section_id));
  report.sections = (report.sections || []).filter((section) => !existingIds.has(section.section_id)).concat(sections);
  mergeNavigation(report, sections);
  mergeChannelTabs(report, sections);
  updateSourceWarnings(report);
  report.meta = report.meta || {};
  report.meta.version = "v1.0";
  return sections;
}

function main() {
  const report = readJson(reportPath);
  const raw = readJson(rawPath);
  const sections = applyChannelPages(report, raw);
  writeJson(reportPath, report);
  console.log(`Extended channel pages: ${sections.map((section) => `${section.section_id}=${section.data.rows.length}`).join(", ")}`);
}

module.exports = { applyChannelPages };
if (require.main === module) main();
