const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { MKT_PYTHON_EXE, MKT_ANALYZE_DIR } = require("./mkt-env.js");

const reportPath = process.argv[2] || path.join(__dirname, "generated-live-app-report.json");
const rawPath = process.argv[3] || path.join(__dirname, "raw-live-app.json");
const CACHE_DIR = path.join(__dirname, ".cache", "agency-analysis");
const DEFAULT_MKT_DEPT_NAMES = splitList(process.env.MKT_DEPT_NAMES || process.env.MKT_DEPT_NAME || "");

const CHANNELS = [
  { key: "oe", label: "巨量引擎" },
  { key: "tx", label: "广点通" },
  { key: "ks", label: "快手" },
  { key: "bilibili", label: "Bilibili" },
  { key: "tapad", label: "TapTap" }
];

const INDEXES = ["cost", "total_device", "total_pay_amount_1", "total_pay_amount_7", "rt_new_device", "total_retain_num_2"];

const TABLES = [
  { suffix: "os_breakdown", title: "2.1 分端数据", agentFirst: true, dimensions: [{ key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] }] },
  {
    suffix: "os_goal_breakdown",
    title: "2.1.1 分端分转化目标数据",
    agentFirst: true,
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "general_convert_type", label: "综合转化目标", normalize: normalizeText, order: ["ROI7", "ROI1且ROI7", "每次且ROI7", "ROI1", "激活且ROI1", "每次付费", "首次付费", "关键行为", "激活"] }
    ]
  },
  { suffix: "rta_breakdown", title: "2.2 分RTA数据", agentFirst: true, dimensions: [{ key: "is_rta", label: "RTA", normalize: normalizeRta, order: ["是", "否"] }] },
  {
    suffix: "os_rta_breakdown",
    title: "2.2.1 分端分RTA数据",
    agentFirst: true,
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "is_rta", label: "RTA", normalize: normalizeRta, order: ["是", "否"] }
    ]
  },
  {
    suffix: "os_goal_rta_breakdown",
    title: "2.2.2 分端分转化目标分RTA数据",
    agentFirst: true,
    dimensions: [
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "general_convert_type", label: "综合转化目标", normalize: normalizeText, order: ["ROI7", "ROI1且ROI7", "每次且ROI7", "ROI1", "激活且ROI1", "每次付费", "首次付费", "关键行为", "激活"] },
      { key: "is_rta", label: "RTA", normalize: normalizeRta, order: ["是", "否"] }
    ]
  },
  { suffix: "optimizer_breakdown", title: "3 分执行优化师数据", agentFirst: true, dimensions: [{ key: "optimizer", label: "执行优化师", normalize: normalizeText }] },
  {
    suffix: "os_optimizer_breakdown",
    title: "3.1 分端分执行优化师数据",
    agentFirst: true,
    dimensions: [
      { key: "optimizer", label: "执行优化师", normalize: normalizeText },
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] }
    ]
  },
  {
    suffix: "os_goal_optimizer_breakdown",
    title: "3.2 分端分转化目标分执行优化师数据",
    agentFirst: true,
    dimensions: [
      { key: "optimizer", label: "执行优化师", normalize: normalizeText },
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "general_convert_type", label: "综合转化目标", normalize: normalizeText, order: ["ROI7", "ROI1且ROI7", "每次且ROI7", "ROI1", "激活且ROI1", "每次付费", "首次付费", "关键行为", "激活"] }
    ]
  },
  { suffix: "inventory_breakdown", title: "4 分广告版位数据", agentFirst: true, dimensions: [{ key: "inventory", label: "广告版位", normalize: normalizeText }] },
  {
    suffix: "os_inventory_breakdown",
    title: "4.1 分端分广告版位数据",
    agentFirst: true,
    dimensions: [
      { key: "inventory", label: "广告版位", normalize: normalizeText },
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] }
    ]
  },
  {
    suffix: "os_goal_inventory_breakdown",
    title: "4.2 分端分转化目标分广告版位数据",
    agentFirst: true,
    dimensions: [
      { key: "inventory", label: "广告版位", normalize: normalizeText },
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "general_convert_type", label: "综合转化目标", normalize: normalizeText, order: ["ROI7", "ROI1且ROI7", "每次且ROI7", "ROI1", "激活且ROI1", "每次付费", "首次付费", "关键行为", "激活"] }
    ]
  },
  { suffix: "material_type_breakdown", title: "5 分素材类型数据", agentFirst: true, dimensions: [{ key: "material_type", label: "素材类型", normalize: normalizeText }] },
  {
    suffix: "os_material_type_breakdown",
    title: "5.1 分端分素材类型数据",
    agentFirst: true,
    dimensions: [
      { key: "material_type", label: "素材类型", normalize: normalizeText },
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] }
    ]
  },
  {
    suffix: "os_goal_material_type_breakdown",
    title: "5.2 分端分转化目标分素材类型数据",
    agentFirst: true,
    dimensions: [
      { key: "material_type", label: "素材类型", normalize: normalizeText },
      { key: "platform", label: "操作系统", normalize: normalizePlatform, order: ["iOS", "安卓"] },
      { key: "general_convert_type", label: "综合转化目标", normalize: normalizeText, order: ["ROI7", "ROI1且ROI7", "每次且ROI7", "激活且ROI1", "ROI1", "每次付费", "首次付费", "关键行为", "激活"] }
    ]
  }
];

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, "utf8"));
const writeJson = (filePath, value) => fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
const safeDivide = (a, b) => (b ? a / b : null);
const percentChange = (report, compare) => (report == null || compare == null || compare === 0 ? null : (report - compare) / compare);

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function execFileAsync(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function splitList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
  return String(value || "").split(/[,，]/).map((item) => item.trim()).filter(Boolean);
}

function normalizeText(value) {
  const text = String(value || "").trim();
  return text || "未知";
}

function normalizePlatform(value) {
  const text = normalizeText(value);
  const lower = text.toLowerCase();
  if (lower === "ios") return "iOS";
  if (lower === "android" || text === "安卓") return "安卓";
  return text;
}

function normalizeRta(value) {
  const text = normalizeText(value);
  const lower = text.toLowerCase();
  if (["1", "true", "yes", "y", "是"].includes(lower) || text === "是") return "是";
  if (["0", "false", "no", "n", "否"].includes(lower) || text === "否") return "否";
  return text;
}

function normalizeOptimizer(row) {
  const name = normalizeText(row?.optimizer_name);
  if (name !== "未知") return name;
  return "默认优化师";
}

function normalizeAgent(value) {
  const text = String(value || "").trim();
  return !text || text === "-" ? "未识别代理商" : text;
}

function isLiveAdvertiser(name) {
  const text = String(name || "");
  return ["直播", "鐩存挱", "直锟", "ֱ"].some((fragment) => text.includes(fragment));
}

function parseError(output) {
  const text = String(output || "").trim();
  if (!text) return "M+ request failed";
  if (!text.startsWith("{")) return text;
  try {
    const payload = JSON.parse(text);
    return payload.message || payload.msg || text;
  } catch {
    return text;
  }
}

function buildAnalyzeCode(project, since, until, channelKey) {
  const deptNames = DEFAULT_MKT_DEPT_NAMES;
  return [
    "import sys, json",
    `sys.path.insert(0, r'${MKT_ANALYZE_DIR}')`,
    "from common import request",
    `params = ${JSON.stringify({
      game: project,
      since,
      until,
      fields: INDEXES,
      breakdowns: ["STAT_GROUP_BY_AGENT", "STAT_GROUP_BY_ADVERTISER"],
      filters: {
        channels: [channelKey],
        ...(deptNames.length ? { dept_names: deptNames } : {})
      }
    })}`,
    "resp = request('uapi/v1/query/analyze', params)",
    "print(json.dumps(resp, ensure_ascii=False))"
  ].join("; ");
}

async function queryAgentAdvertiser(project, since, until, channelKey) {
  ensureDir(CACHE_DIR);
  const deptKey = DEFAULT_MKT_DEPT_NAMES.length ? DEFAULT_MKT_DEPT_NAMES.join("+") : "all-depts";
  const cachePath = path.join(CACHE_DIR, `${project}-${channelKey}-${deptKey}-agent-advertiser-v2-${since}-${until}.json`);
  if (fs.existsSync(cachePath)) {
    const cached = readJson(cachePath);
    if (Number(cached?.code || 0) === 0) return cached;
    fs.unlinkSync(cachePath);
  }
  let lastPayload = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const { stdout } = await execFileAsync(
        MKT_PYTHON_EXE,
        ["-c", buildAnalyzeCode(project, since, until, channelKey)],
        { env: { ...process.env, PYTHONIOENCODING: "utf-8" }, windowsHide: true, maxBuffer: 100 * 1024 * 1024 }
      );
      const responsePayload = JSON.parse(String(stdout || "{}").trim() || "{}");
      const payload = {
        code: Number(responsePayload.code || 0),
        msg: responsePayload.msg || responsePayload.message || "success",
        data: Array.isArray(responsePayload.data) ? responsePayload.data : []
      };
      lastPayload = payload;
      if (payload.code !== 4429) {
        if (payload.code === 0) writeJson(cachePath, payload);
        return payload;
      }
    } catch (error) {
      lastPayload = { code: -1, msg: parseError(error.stdout || error.stderr || error.message), data: [] };
      if (attempt === 2) {
        return lastPayload;
      }
    }
    await sleep(2000 * (attempt + 1));
  }
  return lastPayload || { code: -1, msg: "unknown error", data: [] };
}

function normalizeAgentRows(rows) {
  return (rows || []).map((row) => ({
    agent: normalizeAgent(row.agent),
    advertiser_id: String(row.advertiser_id || "").trim(),
    cost: Number(row.cost || 0),
    total_device: Number(row.total_device || 0),
    total_pay_amount_1: Number(row.total_pay_amount_1 || 0),
    total_pay_amount_7: Number(row.total_pay_amount_7 || 0),
    rt_new_device: Number(row.rt_new_device || 0),
    retain_num_2: Number(row.total_retain_num_2 || 0)
  }));
}

function buildAgentLookup(rows) {
  const lookup = new Map();
  rows.forEach((row) => {
    const advertiserId = String(row.advertiser_id || "").trim();
    if (!advertiserId) return;
    const current = lookup.get(advertiserId);
    if (!current || row.cost > current.cost) lookup.set(advertiserId, { agent: row.agent, cost: row.cost });
  });
  return new Map([...lookup.entries()].map(([advertiserId, value]) => [advertiserId, value.agent]));
}

function buildAdvertiserIdByName(raw, channelKey) {
  const lookup = new Map();
  Object.entries(raw?.mkt || {}).forEach(([key, payload]) => {
    if (!key.startsWith(`${channelKey}_`)) return;
    if (!Array.isArray(payload?.data)) return;
    payload.data.forEach((row) => {
      const advertiserName = String(row.advertiser_name || "").trim();
      const advertiserId = String(row.advertiser_id || "").trim();
      if (!advertiserName || !advertiserId) return;
      if (!lookup.has(advertiserName)) lookup.set(advertiserName, advertiserId);
    });
  });
  return lookup;
}

function sumRows(rows) {
  return rows.reduce(
    (acc, row) => {
      acc.cost += Number(row.cost || 0);
      acc.total_device += Number(row.total_device || 0);
      acc.total_pay_amount_1 += Number(row.total_pay_amount_1 || 0);
      acc.total_pay_amount_7 += Number(row.total_pay_amount_7 || 0);
      acc.rt_new_device += Number(row.rt_new_device || 0);
      acc.retain_num_2 += Number(row.retain_num_2 || 0);
      return acc;
    },
    { cost: 0, total_device: 0, total_pay_amount_1: 0, total_pay_amount_7: 0, rt_new_device: 0, retain_num_2: 0 }
  );
}

function computeMetrics(record) {
  const cost = Number(record.cost || 0);
  const totalDevice = Number(record.total_device || 0);
  const pay1 = Number(record.total_pay_amount_1 || 0);
  const pay7 = Number(record.total_pay_amount_7 || 0);
  return {
    total_cost: cost,
    total_device: totalDevice,
    cpa: safeDivide(cost, totalDevice),
    roi1: safeDivide(pay1, cost),
    roi7: safeDivide(pay7, cost),
    ltv1: safeDivide(pay1, totalDevice),
    ltv7: safeDivide(pay7, totalDevice),
    new_rate: safeDivide(Number(record.rt_new_device || 0), totalDevice),
    retain2_rate: safeDivide(Number(record.retain_num_2 || 0), totalDevice)
  };
}

function summarizeAgentRows(rows) {
  const liveAgents = new Set();
  const totals = (rows || []).reduce((sum, row) => {
    sum.cost += Number(row.cost || 0);
    sum.total_device += Number(row.total_device || 0);
    sum.total_pay_amount_1 += Number(row.total_pay_amount_1 || 0);
    sum.total_pay_amount_7 += Number(row.total_pay_amount_7 || 0);
    sum.rt_new_device += Number(row.rt_new_device || 0);
    sum.retain_num_2 += Number(row.retain_num_2 || 0);
    if (Number(row.cost || 0) > 0) liveAgents.add(row.agent);
    return sum;
  }, { cost: 0, total_device: 0, total_pay_amount_1: 0, total_pay_amount_7: 0, rt_new_device: 0, retain_num_2: 0 });
  totals.live_agent_count = liveAgents.size;
  totals.cpa = safeDivide(totals.cost, totals.total_device);
  totals.roi1 = safeDivide(totals.total_pay_amount_1, totals.cost);
  totals.roi7 = safeDivide(totals.total_pay_amount_7, totals.cost);
  totals.ltv1 = safeDivide(totals.total_pay_amount_1, totals.total_device);
  totals.ltv7 = safeDivide(totals.total_pay_amount_7, totals.total_device);
  totals.new_rate = safeDivide(totals.rt_new_device, totals.total_device);
  totals.retain2_rate = safeDivide(totals.retain_num_2, totals.total_device);
  return totals;
}

function agentSortValue(agent) {
  return agent === "未识别代理商" ? Number.NEGATIVE_INFINITY : null;
}

function formatCost(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  if (Math.abs(value) >= 20000) return `${(value / 10000).toFixed(1)}万`;
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

function formatCount(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  return Math.abs(value) >= 10000
    ? `${(value / 10000).toFixed(1)}万`
    : new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

function formatNumber(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "-";
  return Number(value).toFixed(digits);
}

function formatPercent(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${(value * 100).toFixed(digits)}%`;
}

function formatPercentChange(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
}

function formatSignedPercent(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "对比期为0";
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(digits)}%`;
}

function buildOverviewCards(reportMetrics, compareMetrics) {
  return [
    { label: "总消耗", value: formatCost(reportMetrics.cost), compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.cost, compareMetrics.cost))}` },
    { label: "总转化数", value: formatCount(reportMetrics.total_device), compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.total_device, compareMetrics.total_device))}` },
    { label: "转化成本", value: formatNumber(reportMetrics.cpa, 1), compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.cpa, compareMetrics.cpa))}` },
    { label: "ROI-1", value: formatPercent(reportMetrics.roi1, 1), compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.roi1, compareMetrics.roi1))}` },
    { label: "新增率", value: formatPercent(reportMetrics.new_rate, 1), compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.new_rate, compareMetrics.new_rate))}` },
    { label: "在投代理数量", value: formatCount(reportMetrics.live_agent_count), compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.live_agent_count, compareMetrics.live_agent_count))}` }
  ];
}

function buildSimpleValueRow(periodLabel, agent, metrics, totalCost) {
  return [
    periodLabel,
    agent,
    formatCost(metrics.cost),
    formatPercent(safeDivide(metrics.cost, totalCost), 1),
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

function buildSimpleCompareRow(agent, reportMetrics, compareMetrics, reportTotalCost, compareTotalCost) {
  return [
    "对比",
    agent,
    formatPercentChange(percentChange(reportMetrics.cost, compareMetrics.cost)),
    formatPercentChange(percentChange(safeDivide(reportMetrics.cost, reportTotalCost), safeDivide(compareMetrics.cost, compareTotalCost))),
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

function buildAgentMetricsMap(rows) {
  const map = new Map();
  (rows || []).forEach((row) => {
    const bucket = map.get(row.agent) || [];
    bucket.push(row);
    map.set(row.agent, bucket);
  });
  return new Map([...map.entries()].map(([agent, agentRows]) => [agent, summarizeAgentRows(agentRows)]));
}

function buildBreakdownRows(reportRows, compareRows) {
  const reportMetrics = summarizeAgentRows(reportRows);
  const compareMetrics = summarizeAgentRows(compareRows);
  const reportMap = buildAgentMetricsMap(reportRows);
  const compareMap = buildAgentMetricsMap(compareRows);
  const agents = [...new Set([...reportMap.keys(), ...compareMap.keys()])]
    .sort((a, b) => {
      const aSpecial = agentSortValue(a);
      const bSpecial = agentSortValue(b);
      if (aSpecial !== bSpecial) return (bSpecial ?? 0) - (aSpecial ?? 0);
      return (reportMap.get(b)?.cost || 0) - (reportMap.get(a)?.cost || 0) || String(a).localeCompare(String(b), "zh-CN");
    });
  const rows = [];
  const zeroMetrics = summarizeAgentRows([]);

  agents.forEach((agent) => {
    rows.push(buildSimpleValueRow("对比期", agent, compareMap.get(agent) || zeroMetrics, compareMetrics.cost));
  });
  if (compareRows.length || reportRows.length) rows.push(buildSimpleValueRow("对比期", "合计", compareMetrics, compareMetrics.cost));

  agents.forEach((agent) => {
    rows.push(buildSimpleValueRow("统计期", agent, reportMap.get(agent) || zeroMetrics, reportMetrics.cost));
  });
  if (reportRows.length || compareRows.length) rows.push(buildSimpleValueRow("统计期", "合计", reportMetrics, reportMetrics.cost));

  agents.forEach((agent) => {
    rows.push(buildSimpleCompareRow(agent, reportMap.get(agent) || zeroMetrics, compareMap.get(agent) || zeroMetrics, reportMetrics.cost, compareMetrics.cost));
  });
  if (reportRows.length && compareRows.length) rows.push(buildSimpleCompareRow("合计", reportMetrics, compareMetrics, reportMetrics.cost, compareMetrics.cost));
  return rows;

  agents.forEach((agent) => {
    if (compareMap.has(agent)) rows.push(buildSimpleValueRow("对比期", agent, compareMap.get(agent), compareMetrics.cost));
  });
  if (compareRows.length) rows.push(buildSimpleValueRow("对比期", "合计", compareMetrics, compareMetrics.cost));

  agents.forEach((agent) => {
    if (reportMap.has(agent)) rows.push(buildSimpleValueRow("统计期", agent, reportMap.get(agent), reportMetrics.cost));
  });
  if (reportRows.length) rows.push(buildSimpleValueRow("统计期", "合计", reportMetrics, reportMetrics.cost));

  agents.forEach((agent) => {
    if (reportMap.has(agent) && compareMap.has(agent)) {
      rows.push(buildSimpleCompareRow(agent, reportMap.get(agent), compareMap.get(agent), reportMetrics.cost, compareMetrics.cost));
    }
  });
  if (reportRows.length && compareRows.length) rows.push(buildSimpleCompareRow("合计", reportMetrics, compareMetrics, reportMetrics.cost, compareMetrics.cost));
  return rows;
}

function getRows(raw, key, lookup, advertiserIdByName, table) {
  const rows = raw?.mkt?.[key]?.data;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => !isLiveAdvertiser(row.advertiser_name))
    .map((row) => {
      const advertiserName = String(row.advertiser_name || "").trim();
      const advertiserId = String(row.advertiser_id || "").trim() || advertiserIdByName.get(advertiserName) || "";
      const next = {
        advertiser_name: advertiserName,
        advertiser_id: advertiserId,
        agent: lookup.get(advertiserId) || "未识别代理商",
        cost: Number(row.cost || 0),
        total_device: Number(row.total_device || 0),
        total_pay_amount_1: Number(row.total_pay_amount_1 || 0),
        total_pay_amount_7: Number(row.total_pay_amount_7 || 0),
        rt_new_device: Number(row.rt_new_device || 0),
        retain_num_2: Number(row.total_retain_num_2 || 0)
      };
      (table?.dimensions || []).forEach((dim) => {
        next[dim.key] = dim.key === "optimizer" ? normalizeOptimizer(row) : dim.normalize(row[dim.key]);
      });
      return next;
    });
}

function groupByDimensions(rows, table) {
  const map = new Map();
  rows.forEach((row) => {
    const dimValues = table.dimensions.map((dim) => row[dim.key]);
    const values = table.agentFirst ? [row.agent, ...dimValues] : [...dimValues, row.agent];
    const key = values.join("\u0001");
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

function agentReportTotals(reportRows, compareRows) {
  const totals = new Map();
  [...reportRows, ...compareRows].forEach((row) => {
    if (!totals.has(row.agent)) totals.set(row.agent, { report: 0, compare: 0 });
  });
  reportRows.forEach((row) => totals.get(row.agent).report += Number(row.cost || 0));
  compareRows.forEach((row) => totals.get(row.agent).compare += Number(row.cost || 0));
  return totals;
}

function sortKeys(table, reportRows, compareRows, reportMap, compareMap) {
  const union = new Map([...compareMap, ...reportMap]);
  const agentTotals = agentReportTotals(reportRows, compareRows);
  const agentIndex = table.agentFirst ? 0 : table.dimensions.length;
  return [...union.values()]
    .sort((a, b) => {
      if (table.agentFirst) {
        const aAgent = a.values[agentIndex];
        const bAgent = b.values[agentIndex];
        if (aAgent !== bAgent) {
          if (aAgent === "未识别代理商") return 1;
          if (bAgent === "未识别代理商") return -1;
          const agentDelta = (agentTotals.get(bAgent)?.report || 0) - (agentTotals.get(aAgent)?.report || 0);
          if (agentDelta !== 0) return agentDelta;
          return String(aAgent).localeCompare(String(bAgent), "zh-CN");
        }
      }
      for (let index = 0; index < table.dimensions.length; index += 1) {
        const dim = table.dimensions[index];
        const valueIndex = table.agentFirst ? index + 1 : index;
        const ai = orderIndex(dim, a.values[valueIndex]);
        const bi = orderIndex(dim, b.values[valueIndex]);
        if (ai !== bi) return ai - bi;
        if (ai === Number.POSITIVE_INFINITY && a.values[valueIndex] !== b.values[valueIndex]) {
          return String(a.values[valueIndex]).localeCompare(String(b.values[valueIndex]), "zh-CN");
        }
      }
      const aAgent = a.values[agentIndex];
      const bAgent = b.values[agentIndex];
      const agentDelta = (agentTotals.get(b.values[agentIndex])?.report || 0) - (agentTotals.get(a.values[agentIndex])?.report || 0);
      if (!table.agentFirst && aAgent !== bAgent) {
        if (aAgent === "未识别代理商") return 1;
        if (bAgent === "未识别代理商") return -1;
      }
      if (agentDelta !== 0) return agentDelta;
      const groupCostDelta = reportCostFor(b.values.join("\u0001"), reportMap, compareMap) - reportCostFor(a.values.join("\u0001"), reportMap, compareMap);
      if (groupCostDelta !== 0) return groupCostDelta;
      return String(a.values[agentIndex]).localeCompare(String(b.values[agentIndex]), "zh-CN");
    })
    .map((item) => item.values.join("\u0001"));
}

function buildValueRow(periodLabel, values, metrics, periodTotalMetrics) {
  return [
    periodLabel,
    ...values,
    formatCost(metrics.total_cost),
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

function buildNotice(reportPayload, comparePayload, fallback = null) {
  const notices = [];
  if (fallback) notices.push(fallback);
  [["统计期", reportPayload], ["对比期", comparePayload]].forEach(([label, payload]) => {
    if (!payload) notices.push(`${label}当前未接入`);
    else if (payload.code && payload.code !== 0) notices.push(`${label}取数异常：${payload.msg || "unknown error"} (code=${payload.code})`);
    else if (!Array.isArray(payload.data) || payload.data.length === 0) notices.push(`${label}当前未返回数据`);
  });
  return notices.length ? notices.join("；") : null;
}

function buildAgencySection(channelKey, raw, table, reportLookup, compareLookup, advertiserIdByName, agentReportPayload, agentComparePayload) {
  const reportRows = getRows(raw, `${channelKey}_${table.suffix}_report`, reportLookup, advertiserIdByName, table);
  const compareRows = getRows(raw, `${channelKey}_${table.suffix}_compare`, compareLookup, advertiserIdByName, table);
  const reportMap = groupByDimensions(reportRows, table);
  const compareMap = groupByDimensions(compareRows, table);
  const orderedKeys = sortKeys(table, reportRows, compareRows, reportMap, compareMap);
  const reportTotalMetrics = computeMetrics(sumRows(reportRows));
  const compareTotalMetrics = computeMetrics(sumRows(compareRows));
  const rows = [];
  const totalValues = table.agentFirst ? ["合计", ...table.dimensions.map(() => "合计")] : [...table.dimensions.map(() => "合计"), "合计"];
  const zeroMetrics = computeMetrics(sumRows([]));

  orderedKeys.forEach((key) => {
    const group = compareMap.get(key) || reportMap.get(key);
    const compareMetrics = compareMap.has(key) ? computeMetrics(sumRows(compareMap.get(key).rows)) : zeroMetrics;
    if (group) rows.push(buildValueRow("对比期", group.values, compareMetrics, compareTotalMetrics));
  });
  if (compareRows.length > 0 || reportRows.length > 0) rows.push(buildValueRow("对比期", totalValues, compareTotalMetrics, compareTotalMetrics));

  orderedKeys.forEach((key) => {
    const group = reportMap.get(key) || compareMap.get(key);
    const reportMetrics = reportMap.has(key) ? computeMetrics(sumRows(reportMap.get(key).rows)) : zeroMetrics;
    if (group) rows.push(buildValueRow("统计期", group.values, reportMetrics, reportTotalMetrics));
  });
  if (reportRows.length > 0 || compareRows.length > 0) rows.push(buildValueRow("统计期", totalValues, reportTotalMetrics, reportTotalMetrics));

  orderedKeys.forEach((key) => {
    const group = reportMap.get(key) || compareMap.get(key);
    const reportMetrics = reportMap.has(key) ? computeMetrics(sumRows(reportMap.get(key).rows)) : zeroMetrics;
    const compareMetrics = compareMap.has(key) ? computeMetrics(sumRows(compareMap.get(key).rows)) : zeroMetrics;
    if (group) rows.push(buildCompareRow(group.values, reportMetrics, compareMetrics, reportTotalMetrics, compareTotalMetrics));
  });
  if (reportRows.length > 0 && compareRows.length > 0) rows.push(buildCompareRow(totalValues, reportTotalMetrics, compareTotalMetrics, reportTotalMetrics, compareTotalMetrics));

  return {
    section_id: `agency_${channelKey}_${table.suffix}`,
    section_type: "table",
    title: table.title,
    follow_global_tab: false,
    follow_channel_tag: false,
    visible: true,
    module_key: "agency",
    channel_key: channelKey,
    data: {
      notice: buildNotice(agentReportPayload, agentComparePayload),
      columns: table.agentFirst
        ? ["投放日期", "代理商", ...table.dimensions.map((dim) => dim.label), "消耗", "消耗占比", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"]
        : ["投放日期", ...table.dimensions.map((dim) => dim.label), "代理商", "消耗", "消耗占比", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"],
      rows
    }
  };
}

function buildChannelSections(channel, raw, report, reportLookup, compareLookup, advertiserIdByName, agentReportPayload, agentComparePayload) {
  const baseReportRows = getRows(raw, `${channel.key}_os_breakdown_report`, reportLookup, advertiserIdByName, TABLES[0]);
  const baseCompareRows = getRows(raw, `${channel.key}_os_breakdown_compare`, compareLookup, advertiserIdByName, TABLES[0]);

  return [
    {
      section_id: `agency_${channel.key}_overview`,
      section_type: "agency_overview",
      title: "1.1 投放概览",
      follow_global_tab: false,
      follow_channel_tag: false,
      visible: true,
      module_key: "agency",
      channel_key: channel.key,
      data: {
        cards: buildOverviewCards(summarizeAgentRows(baseReportRows), summarizeAgentRows(baseCompareRows))
      }
    },
    {
      section_id: `agency_${channel.key}_breakdown`,
      section_type: "table",
      title: "1.2 分代理投放数据",
      follow_global_tab: false,
      follow_channel_tag: false,
      visible: true,
      module_key: "agency",
      channel_key: channel.key,
      data: {
        notice: buildNotice(agentReportPayload, agentComparePayload),
        columns: ["投放日期", "代理商", "消耗", "消耗占比", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"],
        rows: buildBreakdownRows(baseReportRows, baseCompareRows)
      }
    },
    ...TABLES.map((table) => buildAgencySection(channel.key, raw, table, reportLookup, compareLookup, advertiserIdByName, agentReportPayload, agentComparePayload))
  ];
}

async function applyAgencyAnalysis(report, raw) {
  const project = report.inputs?.project;
  const since = report.inputs?.report_range?.since;
  const until = report.inputs?.report_range?.until;
  const compareSince = report.inputs?.compare_range?.since;
  const compareUntil = report.inputs?.compare_range?.until;
  if (!project || !since || !until || !compareSince || !compareUntil) throw new Error("Missing report inputs for agency analysis.");

  const payloads = await Promise.all(CHANNELS.map(async (channel) => {
    const [agentReportPayload, agentComparePayload] = await Promise.all([
      queryAgentAdvertiser(project, since, until, channel.key),
      queryAgentAdvertiser(project, compareSince, compareUntil, channel.key)
    ]);
    return { channel, agentReportPayload, agentComparePayload };
  }));

  const sections = payloads.flatMap(({ channel, agentReportPayload, agentComparePayload }) => {
    const agentReportRows = normalizeAgentRows(agentReportPayload.data);
    const agentCompareRows = normalizeAgentRows(agentComparePayload.data);
    const reportLookup = buildAgentLookup(agentReportRows);
    const compareLookup = buildAgentLookup(agentCompareRows);
    const advertiserIdByName = buildAdvertiserIdByName(raw, channel.key);
    return buildChannelSections(channel, raw, report, reportLookup, compareLookup, advertiserIdByName, agentReportPayload, agentComparePayload);
  });

  const removableIds = new Set(CHANNELS.flatMap((channel) => [
    `agency_${channel.key}_overview`,
    `agency_${channel.key}_breakdown`,
    ...TABLES.map((table) => `agency_${channel.key}_${table.suffix}`)
  ]));

  report.sections = (report.sections || []).filter((section) => !removableIds.has(section.section_id)).concat(sections);
  return sections;
}

async function main() {
  const report = readJson(reportPath);
  const raw = readJson(rawPath);
  const sections = await applyAgencyAnalysis(report, raw);
  writeJson(reportPath, report);
  console.log(`Extended agency analysis: ${sections.map((section) => `${section.section_id}:${section.data?.rows?.length || 0}`).join(", ")}`);
}

module.exports = { applyAgencyAnalysis };
if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
