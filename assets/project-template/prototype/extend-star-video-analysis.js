const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");
const { MKT_PYTHON_EXE, MKT_ANALYZE_DIR } = require("./mkt-env.js");

const reportPath = process.argv[2] || path.join(__dirname, "generated-live-app-report.json");
const DEFAULT_MKT_DEPT_NAMES = splitList(process.env.MKT_DEPT_NAMES || process.env.MKT_DEPT_NAME || "");
const CACHE_DIR = path.join(__dirname, ".cache", "star-video-analysis");
const TODAY_CACHE_TTL_MS = 10 * 60 * 1000;
const HISTORICAL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const requestCache = new Map();

const SECTION_ID = "oe_star_video_analysis";
const MATERIAL_TYPE_CODE = "star_video";
const UNKNOWN_AGENT = "未识别代理商";
const UNKNOWN_INFLUENCER = "未识别达人";

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, "utf8"));
const writeJson = (filePath, value) => fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");

function splitList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
  return String(value || "").split(/[,，]/).map((item) => item.trim()).filter(Boolean);
}

function ensureCacheDir() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function cacheFilePath(namespace, payload) {
  ensureCacheDir();
  const digest = crypto
    .createHash("sha1")
    .update(`${namespace}:${JSON.stringify(payload)}`)
    .digest("hex");
  return path.join(CACHE_DIR, `${namespace}-${digest}.json`);
}

function loadCache(namespace, payload, ttlMs) {
  const filePath = cacheFilePath(namespace, payload);
  if (!fs.existsSync(filePath)) return null;
  const ageMs = Date.now() - fs.statSync(filePath).mtimeMs;
  if (ageMs > ttlMs) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function saveCache(namespace, payload, data) {
  const filePath = cacheFilePath(namespace, payload);
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  } catch {}
}

function ttlForRange(since, until) {
  const today = new Date().toISOString().slice(0, 10);
  return since === today || until === today ? TODAY_CACHE_TTL_MS : HISTORICAL_CACHE_TTL_MS;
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

function safeDivide(a, b) {
  return b ? a / b : null;
}

function isLiveAdvertiser(name) {
  const text = String(name || "");
  return ["直播", "鐩存挱", "直锟", "ֱ"].some((fragment) => text.includes(fragment));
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

function formatSignedPercent(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(digits)}%`;
}

function formatSignedPoint(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(digits)}pp`;
}

function percentChange(current, previous) {
  if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return (current - previous) / previous;
}

function normalizeMetricRow(row) {
  return {
    agent: String(row.agent || "").trim(),
    material_id: String(row.material_id || "").trim(),
    material_name: String(row.material_name || "").trim(),
    advertiser_name: String(row.advertiser_name || "").trim(),
    cost: Number(row.cost || 0),
    total_device: Number(row.total_device || 0),
    total_pay_amount_1: Number(row.total_pay_amount_1 || 0),
    total_pay_amount_7: Number(row.total_pay_amount_7 || 0),
    rt_new_device: Number(row.rt_new_device || 0),
    retain_num_2: Number(row.total_retain_num_2 || 0)
  };
}

function excludeLiveAdvertiserRows(rows) {
  return (rows || []).filter((row) => !isLiveAdvertiser(row.advertiser_name));
}

function mergeRowsByMaterial(rows) {
  const merged = new Map();
  (rows || []).forEach((row) => {
    const key = String(row.material_id || row.material_name || "").trim();
    if (!key) return;
    const current = merged.get(key) || {
      material_id: String(row.material_id || "").trim(),
      material_name: String(row.material_name || "").trim(),
      advertiser_name: "",
      cost: 0,
      total_device: 0,
      total_pay_amount_1: 0,
      total_pay_amount_7: 0,
      rt_new_device: 0,
      retain_num_2: 0
    };
    current.material_id = current.material_id || String(row.material_id || "").trim();
    current.material_name = current.material_name || String(row.material_name || "").trim();
    current.cost += Number(row.cost || 0);
    current.total_device += Number(row.total_device || 0);
    current.total_pay_amount_1 += Number(row.total_pay_amount_1 || 0);
    current.total_pay_amount_7 += Number(row.total_pay_amount_7 || 0);
    current.rt_new_device += Number(row.rt_new_device || 0);
    current.retain_num_2 += Number(row.retain_num_2 || 0);
    merged.set(key, current);
  });
  return [...merged.values()];
}

function createMetrics() {
  return {
    cost: 0,
    total_device: 0,
    total_pay_amount_1: 0,
    total_pay_amount_7: 0,
    rt_new_device: 0,
    retain_num_2: 0
  };
}

function addMetrics(target, row) {
  target.cost += Number(row.cost || 0);
  target.total_device += Number(row.total_device || 0);
  target.total_pay_amount_1 += Number(row.total_pay_amount_1 || 0);
  target.total_pay_amount_7 += Number(row.total_pay_amount_7 || 0);
  target.rt_new_device += Number(row.rt_new_device || 0);
  target.retain_num_2 += Number(row.retain_num_2 || 0);
  return target;
}

function summarizeMaterialRows(rows) {
  const metrics = createMetrics();
  const liveMaterialIds = new Set();
  rows.forEach((row) => {
    addMetrics(metrics, row);
    if (row.material_id && Number(row.cost || 0) > 0) liveMaterialIds.add(row.material_id);
  });
  metrics.live_material_count = liveMaterialIds.size;
  metrics.material_avg_cost = safeDivide(metrics.cost, metrics.live_material_count);
  metrics.cpa = safeDivide(metrics.cost, metrics.total_device);
  metrics.roi1 = safeDivide(metrics.total_pay_amount_1, metrics.cost);
  metrics.new_rate = safeDivide(metrics.rt_new_device, metrics.total_device);
  return metrics;
}

function buildOverviewCards(reportMetrics, compareMetrics) {
  return [
    {
      label: "总消耗",
      value: formatCost(reportMetrics.cost),
      compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.cost, compareMetrics.cost))}`
    },
    {
      label: "总转化数",
      value: formatCount(reportMetrics.total_device),
      compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.total_device, compareMetrics.total_device))}`
    },
    {
      label: "转化成本",
      value: formatNumber(reportMetrics.cpa, 1),
      compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.cpa, compareMetrics.cpa))}`
    },
    {
      label: "ROI-1",
      value: formatPercent(reportMetrics.roi1, 1),
      compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.roi1, compareMetrics.roi1))}`
    },
    {
      label: "新增率",
      value: formatPercent(reportMetrics.new_rate, 1),
      compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.new_rate, compareMetrics.new_rate))}`
    },
    {
      label: "在投素材数量",
      value: formatCount(reportMetrics.live_material_count),
      compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.live_material_count, compareMetrics.live_material_count))}`
    },
    {
      label: "素材条均消耗",
      value: formatCost(reportMetrics.material_avg_cost),
      compare: `较对比期 ${formatSignedPercent(percentChange(reportMetrics.material_avg_cost, compareMetrics.material_avg_cost))}`
    }
  ];
}

function buildAnalyzeCode(project, since, until, breakdowns) {
  const deptNames = DEFAULT_MKT_DEPT_NAMES;
  return [
    "import sys, json",
    `sys.path.insert(0, r'${MKT_ANALYZE_DIR}')`,
    "from common import request",
    `params = ${JSON.stringify({
      game: project,
      since,
      until,
      fields: [
        "cost",
        "total_device",
        "total_pay_amount_1",
        "total_pay_amount_7",
        "rt_new_device",
        "total_retain_num_2",
        "material_id",
        "material_name"
      ],
      breakdowns: [...breakdowns, "STAT_GROUP_BY_ADVERTISER"],
      filters: {
        channels: ["oe"],
        ...(deptNames.length ? { dept_names: deptNames } : {}),
        material_type: [MATERIAL_TYPE_CODE]
      }
    })}`,
    "resp = request('uapi/v1/query/analyze', params)",
    "print(json.dumps(resp, ensure_ascii=False))"
  ].join("; ");
}

async function runAnalyzeRows(project, since, until, breakdowns) {
  const cachePayload = { project, since, until, breakdowns, deptNames: DEFAULT_MKT_DEPT_NAMES, fields_version: 2 };
  const memoryKey = JSON.stringify({ namespace: "analyze", ...cachePayload });
  if (requestCache.has(memoryKey)) return requestCache.get(memoryKey);
  const cached = loadCache("analyze", cachePayload, ttlForRange(since, until));
  if (cached) {
    requestCache.set(memoryKey, cached);
    return cached;
  }
  const { stdout } = await execFileAsync(
    MKT_PYTHON_EXE,
    ["-c", buildAnalyzeCode(project, since, until, breakdowns)],
    { env: { ...process.env, PYTHONIOENCODING: "utf-8" }, windowsHide: true, maxBuffer: 100 * 1024 * 1024 }
  );

  const payload = JSON.parse(String(stdout || "{}").trim() || "{}");
  const rows = Array.isArray(payload.data) ? payload.data.map(normalizeMetricRow) : [];
  saveCache("analyze", cachePayload, rows);
  requestCache.set(memoryKey, rows);
  return rows;
}

function buildMaterialCatalogCode(project) {
  const deptNames = DEFAULT_MKT_DEPT_NAMES;
  return [
    "import sys, json",
    `sys.path.insert(0, r'${MKT_ANALYZE_DIR}')`,
    "from common import request",
    `params = ${JSON.stringify({
      game: project,
      material_type: [MATERIAL_TYPE_CODE],
      data_sources: ["oe"],
      ...(deptNames.length ? { dept_names: deptNames } : {}),
      fields: ["name", "url", "aweme_name", "isv_name"]
    })}`,
    "resp = request('uapi/v1/material/list', params)",
    "print(json.dumps(resp, ensure_ascii=False))"
  ].join("; ");
}

async function runMaterialCatalog(project) {
  const cachePayload = { project, deptNames: DEFAULT_MKT_DEPT_NAMES };
  const memoryKey = JSON.stringify({ namespace: "material-catalog", ...cachePayload });
  if (requestCache.has(memoryKey)) return requestCache.get(memoryKey);
  const cached = loadCache("material-catalog", cachePayload, HISTORICAL_CACHE_TTL_MS);
  if (cached) {
    requestCache.set(memoryKey, cached);
    return cached;
  }
  const { stdout } = await execFileAsync(
    MKT_PYTHON_EXE,
    ["-c", buildMaterialCatalogCode(project)],
    { env: { ...process.env, PYTHONIOENCODING: "utf-8" }, windowsHide: true, maxBuffer: 100 * 1024 * 1024 }
  );

  const payload = JSON.parse(String(stdout || "{}").trim() || "{}");
  const rows = Array.isArray(payload.data) ? payload.data : [];
  saveCache("material-catalog", cachePayload, rows);
  requestCache.set(memoryKey, rows);
  return rows;
}

function buildMaterialAttrMap(items) {
  const byName = new Map();
  items.forEach((item) => {
    const name = String(item.name || "").trim();
    if (!name) return;
    const next = {
      material_url: String(item.url || "").trim(),
      influencer_name: String(item.aweme_name || "").trim(),
      agent_name: String(item.isv_name || "").trim()
    };
    const current = byName.get(name);
    if (!current) {
      byName.set(name, next);
      return;
    }
    byName.set(name, {
      material_url: current.material_url || next.material_url,
      influencer_name: current.influencer_name || next.influencer_name,
      agent_name: current.agent_name || next.agent_name
    });
  });
  return byName;
}

function bucketByAgent(rows, attrsByName) {
  const totals = createMetrics();
  const buckets = new Map();
  rows
    .filter((row) => row.material_name)
    .forEach((row) => {
      const attrs = attrsByName.get(row.material_name) || {};
      const agent = String(attrs.agent_name || "").trim() || UNKNOWN_AGENT;
      addMetrics(totals, row);
      if (!buckets.has(agent)) buckets.set(agent, createMetrics());
      addMetrics(buckets.get(agent), row);
    });
  return { totals, buckets };
}

function bucketByAgentInfluencer(rows, attrsByName) {
  const buckets = new Map();
  rows
    .filter((row) => row.material_name)
    .forEach((row) => {
      const attrs = attrsByName.get(row.material_name) || {};
      const agent = String(attrs.agent_name || "").trim() || UNKNOWN_AGENT;
      const influencer = String(attrs.influencer_name || "").trim() || UNKNOWN_INFLUENCER;
      const key = `${agent}__${influencer}`;
      if (!buckets.has(key)) {
        buckets.set(key, {
          agent_name: agent,
          influencer_name: influencer,
          material_url: String(attrs.material_url || "").trim(),
          top_material_cost: Number(row.cost || 0),
          metrics: createMetrics()
        });
      }
      const bucket = buckets.get(key);
      if (!bucket.material_url && attrs.material_url) bucket.material_url = String(attrs.material_url || "").trim();
      if (Number(row.cost || 0) > bucket.top_material_cost) {
        bucket.top_material_cost = Number(row.cost || 0);
        bucket.material_url = String(attrs.material_url || "").trim() || bucket.material_url;
      }
      addMetrics(bucket.metrics, row);
    });
  return buckets;
}

function buildDisplayMetrics(metrics, share) {
  return {
    cost: formatCost(metrics.cost),
    cost_share: formatPercent(share, 1),
    total_device: formatCount(metrics.total_device),
    cpa: formatNumber(safeDivide(metrics.cost, metrics.total_device), 1),
    roi1: formatPercent(safeDivide(metrics.total_pay_amount_1, metrics.cost), 1),
    roi7: formatPercent(safeDivide(metrics.total_pay_amount_7, metrics.cost), 1),
    ltv1: formatNumber(safeDivide(metrics.total_pay_amount_1, metrics.total_device), 1),
    ltv7: formatNumber(safeDivide(metrics.total_pay_amount_7, metrics.total_device), 1),
    new_rate: formatPercent(safeDivide(metrics.rt_new_device, metrics.total_device), 1),
    retain2_rate: formatPercent(safeDivide(metrics.retain_num_2, metrics.total_device), 1)
  };
}

function buildCompareMetrics(reportMetrics, compareMetrics, reportShare, compareShare) {
  return {
    cost: formatSignedPercent(percentChange(reportMetrics.cost, compareMetrics.cost), 1),
    cost_share: formatSignedPoint((reportShare ?? 0) - (compareShare ?? 0), 1),
    total_device: formatSignedPercent(percentChange(reportMetrics.total_device, compareMetrics.total_device), 1),
    cpa: formatSignedPercent(percentChange(safeDivide(reportMetrics.cost, reportMetrics.total_device), safeDivide(compareMetrics.cost, compareMetrics.total_device)), 1),
    roi1: formatSignedPercent(percentChange(safeDivide(reportMetrics.total_pay_amount_1, reportMetrics.cost), safeDivide(compareMetrics.total_pay_amount_1, compareMetrics.cost)), 1),
    roi7: formatSignedPercent(percentChange(safeDivide(reportMetrics.total_pay_amount_7, reportMetrics.cost), safeDivide(compareMetrics.total_pay_amount_7, compareMetrics.cost)), 1),
    ltv1: formatSignedPercent(percentChange(safeDivide(reportMetrics.total_pay_amount_1, reportMetrics.total_device), safeDivide(compareMetrics.total_pay_amount_1, compareMetrics.total_device)), 1),
    ltv7: formatSignedPercent(percentChange(safeDivide(reportMetrics.total_pay_amount_7, reportMetrics.total_device), safeDivide(compareMetrics.total_pay_amount_7, compareMetrics.total_device)), 1),
    new_rate: formatSignedPercent(percentChange(safeDivide(reportMetrics.rt_new_device, reportMetrics.total_device), safeDivide(compareMetrics.rt_new_device, compareMetrics.total_device)), 1),
    retain2_rate: formatSignedPercent(percentChange(safeDivide(reportMetrics.retain_num_2, reportMetrics.total_device), safeDivide(compareMetrics.retain_num_2, compareMetrics.total_device)), 1)
  };
}

function toAgentRow(periodLabel, agentName, metrics) {
  return [
    periodLabel,
    agentName,
    metrics.cost,
    metrics.cost_share,
    metrics.total_device,
    metrics.cpa,
    metrics.roi1,
    metrics.roi7,
    metrics.ltv1,
    metrics.ltv7,
    metrics.new_rate,
    metrics.retain2_rate
  ];
}

function buildAgentTable(reportBuckets, compareBuckets, reportTotals, compareTotals) {
  const agentNames = [...new Set([...reportBuckets.keys(), ...compareBuckets.keys()])].sort(
    (a, b) => (reportBuckets.get(b)?.cost || compareBuckets.get(b)?.cost || 0) - (reportBuckets.get(a)?.cost || compareBuckets.get(a)?.cost || 0)
  );
  const compareRows = [];
  const reportRows = [];
  const deltaRows = [];

  agentNames.forEach((agentName) => {
    const reportMetrics = reportBuckets.get(agentName) || createMetrics();
    const compareMetrics = compareBuckets.get(agentName) || createMetrics();
    const reportShare = safeDivide(reportMetrics.cost, reportTotals.cost);
    const compareShare = safeDivide(compareMetrics.cost, compareTotals.cost);
    compareRows.push(toAgentRow("对比期", agentName, buildDisplayMetrics(compareMetrics, compareShare)));
    reportRows.push(toAgentRow("统计期", agentName, buildDisplayMetrics(reportMetrics, reportShare)));
    deltaRows.push(toAgentRow("对比", agentName, buildCompareMetrics(reportMetrics, compareMetrics, reportShare, compareShare)));
  });

  const totalReportShare = safeDivide(reportTotals.cost, reportTotals.cost);
  const totalCompareShare = safeDivide(compareTotals.cost, compareTotals.cost);
  compareRows.push(toAgentRow("对比期", "合计", buildDisplayMetrics(compareTotals, totalCompareShare)));
  reportRows.push(toAgentRow("统计期", "合计", buildDisplayMetrics(reportTotals, totalReportShare)));
  deltaRows.push(toAgentRow("对比", "合计", buildCompareMetrics(reportTotals, compareTotals, totalReportShare, totalCompareShare)));

  return [...compareRows, ...reportRows, ...deltaRows];
}

function buildInfluencerGroups(agentRows, reportBuckets, reportAgentBuckets, reportTotals) {
  const groups = [];

  agentRows.forEach((agentName) => {
    const agentReportInfluencers = [...reportBuckets.values()]
      .filter((item) => item.agent_name === agentName)
      .sort((a, b) => b.metrics.cost - a.metrics.cost)
      .slice(0, 10);

    if (!agentReportInfluencers.length) return;

    const rows = [];
    const top10Cost = agentReportInfluencers.reduce((sum, item) => sum + item.metrics.cost, 0);
    const agentTotalCost = reportAgentBuckets.get(agentName)?.cost || 0;
    agentReportInfluencers.forEach((reportItem) => {
      const reportDisplay = buildDisplayMetrics(reportItem.metrics, safeDivide(reportItem.metrics.cost, reportTotals.cost));

      rows.push({
        period_label: "统计期",
        agent_name: agentName,
        influencer_name: reportItem.influencer_name,
        influencer_url: reportItem.material_url || "",
        ...reportDisplay
      });
    });

    groups.push({
      agent_name: agentName,
      top10_cost_share_display: formatPercent(safeDivide(top10Cost, agentTotalCost), 1),
      rows
    });
  });

  return groups;
}

function buildTopMaterialTable(reportRows, attrsByName, reportTotals) {
  const ranked = [...reportRows]
    .filter((row) => row.material_name)
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 10);

  const rows = ranked.map((row) => {
    const attrs = attrsByName.get(row.material_name) || {};
    const display = buildDisplayMetrics(row, safeDivide(row.cost, reportTotals.cost));
    return {
      period_label: "统计期",
      material_name: row.material_name,
      material_url: String(attrs.material_url || "").trim(),
      cost: display.cost,
      total_device: display.total_device,
      cpa: display.cpa,
      roi1: display.roi1,
      roi7: display.roi7,
      ltv1: display.ltv1,
      ltv7: display.ltv7,
      new_rate: display.new_rate,
      retain2_rate: display.retain2_rate
    };
  });

  const top10Cost = ranked.reduce((sum, row) => sum + Number(row.cost || 0), 0);
  return {
    meta: `消耗top10素材占整体消耗的${formatPercent(safeDivide(top10Cost, reportTotals.cost), 1)}`,
    rows
  };
}

function materialKey(row) {
  return row.material_id || row.material_name;
}

function buildCompareCostMap(rows) {
  const map = new Map();
  rows.forEach((row) => {
    const key = materialKey(row);
    map.set(key, (map.get(key) || 0) + Number(row.cost || 0));
  });
  return map;
}

function buildPotentialMaterialTable(reportRows, compareRows, attrsByName) {
  const avgRoi1 = summarizeMaterialRows(reportRows).roi1;
  const compareCostMap = buildCompareCostMap(compareRows);
  const candidates = [...reportRows]
    .filter((row) => row.material_name)
    .map((row) => ({
      row,
      compareCost: compareCostMap.get(materialKey(row)) || 0,
      roi1: safeDivide(row.total_pay_amount_1, row.cost)
    }))
    .filter((item) => item.row.cost > 0 && item.roi1 != null && avgRoi1 != null && item.roi1 > avgRoi1)
    .sort((a, b) => b.row.cost - a.row.cost);
  const ranked = candidates.slice(0, 10);
  const ruleNote = `\u7b5b\u9009\u89c4\u5219\uff1a\u7edf\u8ba1\u671f ROI-1 \u9ad8\u4e8e\u672c\u7d20\u6750\u7c7b\u578b\u5747\u503c ${formatPercent(avgRoi1, 1)}\uff0c\u6309\u7edf\u8ba1\u671f\u6d88\u8017\u5012\u5e8f\u53d6\u524d 10\uff1b\u5f53\u524d\u7b26\u5408\u6761\u4ef6\u7d20\u6750 ${candidates.length} \u6761\u3002`;

  return {
    title: "3.5 \u6f5c\u529b\u7d20\u6750",
    meta: "",
    note: ruleNote,
    columns: ["\u7d20\u6750\u540d\u79f0", "\u6d88\u8017", "\u8f6c\u5316\u6570", "\u8f6c\u5316\u6210\u672c", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "\u65b0\u589e\u7387", "\u6b21\u7559\u7387"],
    rows: ranked.map((item) => {
      const row = item.row;
      const attrs = attrsByName.get(row.material_name) || {};
      const display = buildDisplayMetrics(row, null);
      return {
        material_name: row.material_name,
        material_url: String(attrs.material_url || "").trim(),
        cost: formatCost(row.cost),
        report_cost: formatCost(row.cost),
        compare_cost: formatCost(item.compareCost),
        cost_diff: formatCost(row.cost - item.compareCost),
        total_device: display.total_device,
        cpa: display.cpa,
        roi1: display.roi1,
        roi7: display.roi7,
        ltv1: display.ltv1,
        ltv7: display.ltv7,
        new_rate: display.new_rate,
        retain2_rate: display.retain2_rate
      };
    })
  };
}

/*
function buildPotentialMaterialTableLegacy(reportRows, compareRows, attrsByName) {
  const avgRoi1 = summarizeMaterialRows(reportRows).roi1;
  const compareCostMap = buildCompareCostMap(compareRows);
  const ranked = [...reportRows]
    .filter((row) => row.material_name)
    .map((row) => ({
      row,
      compareCost: compareCostMap.get(materialKey(row)) || 0,
      roi1: safeDivide(row.total_pay_amount_1, row.cost)
    }))
    .filter((item) => item.row.cost > 0 && item.roi1 != null && avgRoi1 != null && item.roi1 > avgRoi1)
    .sort((a, b) => b.row.cost - a.row.cost)
    .slice(0, 10);

  return {
    title: "3.5 潜力素材",
    meta: `筛选统计期 ROI-1 高于本素材类型均值 ${formatPercent(avgRoi1, 1)}，按统计期消耗倒序`,
    columns: ["素材名称", "统计期消耗", "对比期消耗", "消耗差", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"],
    rows: ranked.map((item) => {
      const row = item.row;
      const attrs = attrsByName.get(row.material_name) || {};
      const display = buildDisplayMetrics(row, null);
      return {
        material_name: row.material_name,
        material_url: String(attrs.material_url || "").trim(),
        report_cost: formatCost(row.cost),
        compare_cost: formatCost(item.compareCost),
        cost_diff: formatCost(row.cost - item.compareCost),
        total_device: display.total_device,
        cpa: display.cpa,
        roi1: display.roi1,
        roi7: display.roi7,
        ltv1: display.ltv1,
        ltv7: display.ltv7,
        new_rate: display.new_rate,
        retain2_rate: display.retain2_rate
      };
    })
  };
}

*/
function buildSection(agentRows, influencerGroups, topMaterialTable, potentialMaterialTable, overviewCards) {
  return {
    section_id: SECTION_ID,
    section_type: "star_video_analysis",
    title: "3 抖音星广视频",
    follow_global_tab: false,
    follow_channel_tag: false,
    visible: true,
    data: {
      note: null,
      overview_title: "3.1 素材概览",
      overview_cards: overviewCards,
      agent_table: {
        title: "3.2 分星广代理商数据",
        columns: ["投放日期", "星广代理商", "消耗", "消耗占比", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"],
        rows: agentRows
      },
      influencer_table: {
        title: "3.3 分星广代理商分达人数据",
        columns: ["投放日期", "星广代理商", "达人名称", "消耗", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"],
        groups: influencerGroups
      },
      top_material_table: {
        title: "3.4 星广视频素材消耗Top10",
        columns: ["投放日期", "素材名称", "消耗", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"],
        meta: topMaterialTable.meta,
        rows: topMaterialTable.rows
      },
      potential_material_table: potentialMaterialTable
    }
  };
}

async function applyStarVideoAnalysis(report) {
  const project = report.inputs?.project;
  const since = report.inputs?.report_range?.since;
  const until = report.inputs?.report_range?.until;
  const compareSince = report.inputs?.compare_range?.since;
  const compareUntil = report.inputs?.compare_range?.until;
  if (!project || !since || !until || !compareSince || !compareUntil) {
    throw new Error("Missing report inputs for star video analysis.");
  }

  const [reportMaterialRowsRaw, compareMaterialRowsRaw, materialCatalog] = await Promise.all([
    runAnalyzeRows(project, since, until, ["STAT_GROUP_BY_MATERIAL"]),
    runAnalyzeRows(project, compareSince, compareUntil, ["STAT_GROUP_BY_MATERIAL"]),
    runMaterialCatalog(project)
  ]);
  const reportMaterialRows = mergeRowsByMaterial(excludeLiveAdvertiserRows(reportMaterialRowsRaw));
  const compareMaterialRows = mergeRowsByMaterial(excludeLiveAdvertiserRows(compareMaterialRowsRaw));

  const attrsByName = buildMaterialAttrMap(materialCatalog);
  const reportAgentData = bucketByAgent(reportMaterialRows.filter((row) => row.material_name && row.material_name !== "汇总"), attrsByName);
  const compareAgentData = bucketByAgent(compareMaterialRows.filter((row) => row.material_name && row.material_name !== "汇总"), attrsByName);
  const reportInfluencerBuckets = bucketByAgentInfluencer(reportMaterialRows.filter((row) => row.material_name && row.material_name !== "汇总"), attrsByName);
  const compareInfluencerBuckets = bucketByAgentInfluencer(compareMaterialRows.filter((row) => row.material_name && row.material_name !== "汇总"), attrsByName);
  const filteredReportMaterialRows = reportMaterialRows.filter((row) => row.material_name && row.material_name !== "汇总");
  const filteredCompareMaterialRows = compareMaterialRows.filter((row) => row.material_name && row.material_name !== "汇总");

  const sortedAgentNames = [...reportAgentData.buckets.keys()].sort((a, b) => (reportAgentData.buckets.get(b)?.cost || 0) - (reportAgentData.buckets.get(a)?.cost || 0));
  const agentRows = buildAgentTable(reportAgentData.buckets, compareAgentData.buckets, reportAgentData.totals, compareAgentData.totals);
  const influencerGroups = buildInfluencerGroups(sortedAgentNames, reportInfluencerBuckets, reportAgentData.buckets, reportAgentData.totals);
  const topMaterialTable = buildTopMaterialTable(filteredReportMaterialRows, attrsByName, reportAgentData.totals);
  const potentialMaterialTable = buildPotentialMaterialTable(filteredReportMaterialRows, filteredCompareMaterialRows, attrsByName);
  const overviewCards = buildOverviewCards(summarizeMaterialRows(filteredReportMaterialRows), summarizeMaterialRows(filteredCompareMaterialRows));
  const nextSection = buildSection(agentRows, influencerGroups, topMaterialTable, potentialMaterialTable, overviewCards);

  report.sections = (report.sections || []).filter((section) => section.section_id !== SECTION_ID);
  report.sections.push(nextSection);
  return { agentCount: sortedAgentNames.length, groupCount: influencerGroups.length };
}

async function main() {
  const report = readJson(reportPath);
  const result = await applyStarVideoAnalysis(report);
  writeJson(reportPath, report);
  console.log(`Extended star video analysis: agents=${result.agentCount} groups=${result.groupCount}`);
}

module.exports = { applyStarVideoAnalysis };
if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
