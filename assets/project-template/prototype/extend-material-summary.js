const fs = require("fs");
const path = require("path");
const { runSharedMaterialAnalyzeRows, shouldApplyLiveFilter } = require("./shared-material-analyze.js");

const reportPath = process.argv[2] || path.join(__dirname, "generated-live-app-report.json");
const CHANNEL_KEYS = ["oe", "tx", "ks", "bilibili", "tapad"];
const MATERIAL_SUMMARY_CONCURRENCY = Math.max(1, Number(process.env.MATERIAL_SUMMARY_CONCURRENCY || 3) || 3);

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, "utf8"));
const writeJson = (filePath, value) => fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      if (currentIndex >= items.length) return;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), items.length || 1);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function safeDivide(a, b) {
  return b ? a / b : null;
}

function formatCost(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  if (Math.abs(value) >= 20000) return `${(value / 10000).toFixed(1)}万`;
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

function formatCount(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  if (Math.abs(value) >= 10000) return `${(value / 10000).toFixed(1)}万`;
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

function formatNumber(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "-";
  return Number(value).toFixed(digits);
}

function formatPercent(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${(value * 100).toFixed(digits)}%`;
}

function isLiveAdvertiser(name) {
  const text = String(name || "");
  return ["直播", "ֱ"].some((fragment) => text.includes(fragment));
}

function buildAdvertiserNameMap(raw, channelKey) {
  const map = new Map();
  if (!raw?.mkt || !channelKey) return map;
  const prefix = `${channelKey}_`;
  Object.entries(raw.mkt).forEach(([key, payload]) => {
    if (!key.startsWith(prefix)) return;
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    rows.forEach((row) => {
      const advertiserId = String(row?.advertiser_id || "").trim();
      const advertiserName = String(row?.advertiser_name || "").trim();
      if (advertiserId && advertiserName && !map.has(advertiserId)) {
        map.set(advertiserId, advertiserName);
      }
    });
  });
  return map;
}

async function runAnalyzeMaterialRows(project, since, until, extraFilters = {}, channelKey = "oe") {
  return runSharedMaterialAnalyzeRows(project, since, until, extraFilters, channelKey);
}

async function runQueryNewMaterialStats(project, since, until, channelKey) {
  return runAnalyzeMaterialRows(project, since, until, {
    material_create_time: { between: [since, until] }
  }, channelKey);
}

function normalizeAnalyzeRows(rows) {
  return (rows || [])
    .map((row) => ({
      material_id: String(row.material_id || "").trim(),
      material_name: String(row.material_name || "").trim(),
      advertiser_id: String(row.advertiser_id || "").trim(),
      advertiser_name: String(row.advertiser_name || "").trim(),
      cost: Number(row.cost || 0),
      total_device: Number(row.total_device || 0),
      total_pay_amount_1: Number(row.total_pay_amount_1 || 0),
      rt_new_device: Number(row.rt_new_device || 0)
    }))
    .filter((row) => row.material_id);
}

function attachAdvertiserNames(rows, advertiserNameMap) {
  return (rows || []).map((row) => ({
    ...row,
    advertiser_name: row.advertiser_name || advertiserNameMap?.get(String(row.advertiser_id || "").trim()) || ""
  }));
}

function excludeLiveAdvertiserRows(rows, channelKey) {
  if (!shouldApplyLiveFilter(channelKey)) return rows || [];
  return (rows || []).filter((row) => !isLiveAdvertiser(row.advertiser_name));
}

function mergeRowsByMaterial(rows) {
  const merged = new Map();
  (rows || []).forEach((row) => {
    const key = String(row.material_id || "").trim();
    if (!key) return;
    const current = merged.get(key) || {
      material_id: key,
      material_name: String(row.material_name || "").trim(),
      cost: 0,
      total_device: 0,
      total_pay_amount_1: 0,
      rt_new_device: 0
    };
    current.material_name = current.material_name || String(row.material_name || "").trim();
    current.cost += Number(row.cost || 0);
    current.total_device += Number(row.total_device || 0);
    current.total_pay_amount_1 += Number(row.total_pay_amount_1 || 0);
    current.rt_new_device += Number(row.rt_new_device || 0);
    merged.set(key, current);
  });
  return [...merged.values()];
}

function buildMaterialSummary(project, since, until, statsRows, newLiveMaterialRows, channelKey) {
  const totalCost = statsRows.reduce((sum, row) => sum + row.cost, 0);
  const totalDevice = statsRows.reduce((sum, row) => sum + row.total_device, 0);
  const totalPayAmount1 = statsRows.reduce((sum, row) => sum + row.total_pay_amount_1, 0);
  const totalNewDevice = statsRows.reduce((sum, row) => sum + row.rt_new_device, 0);
  const liveMaterialCount = new Set(statsRows.filter((row) => row.cost > 0).map((row) => row.material_id)).size;
  const materialAvgCost = safeDivide(totalCost, liveMaterialCount);
  const newLiveMaterialRowsFiltered = newLiveMaterialRows.filter((row) => row.cost > 0);
  const newLiveMaterialCount = new Set(newLiveMaterialRowsFiltered.map((row) => row.material_id)).size;
  const newLiveMaterialTotalCost = newLiveMaterialRowsFiltered.reduce((sum, row) => sum + row.cost, 0);

  return {
    project,
    channel: channelKey,
    since,
    until,
    total_cost: { raw: totalCost, display: formatCost(totalCost) },
    total_device: { raw: totalDevice, display: formatCount(totalDevice) },
    cpa: { raw: safeDivide(totalCost, totalDevice), display: formatNumber(safeDivide(totalCost, totalDevice), 1) },
    roi1: { raw: safeDivide(totalPayAmount1, totalCost), display: formatPercent(safeDivide(totalPayAmount1, totalCost), 1) },
    new_rate: { raw: safeDivide(totalNewDevice, totalDevice), display: formatPercent(safeDivide(totalNewDevice, totalDevice), 1) },
    live_material_count: { raw: liveMaterialCount, display: formatCount(liveMaterialCount) },
    material_avg_cost: { raw: materialAvgCost, display: formatCost(materialAvgCost) },
    new_live_material_count: { raw: newLiveMaterialCount, display: formatCount(newLiveMaterialCount) },
    new_live_material_avg_cost: {
      raw: safeDivide(newLiveMaterialTotalCost, newLiveMaterialCount),
      display: formatCost(safeDivide(newLiveMaterialTotalCost, newLiveMaterialCount))
    }
  };
}

async function buildChannelSummary(project, since, until, compareSince, compareUntil, channelKey, raw) {
  const statsRowsRaw = await runAnalyzeMaterialRows(project, since, until, {}, channelKey);
  const compareRowsRaw = compareSince && compareUntil
    ? await runAnalyzeMaterialRows(project, compareSince, compareUntil, {}, channelKey)
    : [];
  const newRowsRaw = await runQueryNewMaterialStats(project, since, until, channelKey);
  const advertiserNameMap = buildAdvertiserNameMap(raw, channelKey);

  const statsRows = mergeRowsByMaterial(
    excludeLiveAdvertiserRows(
      attachAdvertiserNames(normalizeAnalyzeRows(statsRowsRaw), advertiserNameMap),
      channelKey
    )
  );
  const compareStatsRows = mergeRowsByMaterial(
    excludeLiveAdvertiserRows(
      attachAdvertiserNames(normalizeAnalyzeRows(compareRowsRaw), advertiserNameMap),
      channelKey
    )
  );
  const newLiveMaterialRows = mergeRowsByMaterial(
    excludeLiveAdvertiserRows(
      attachAdvertiserNames(normalizeAnalyzeRows(newRowsRaw), advertiserNameMap),
      channelKey
    )
  );

  const summary = buildMaterialSummary(project, since, until, statsRows, newLiveMaterialRows, channelKey);
  const compareSummary = compareStatsRows.length
    ? buildMaterialSummary(project, compareSince, compareUntil, compareStatsRows, [], channelKey)
    : null;

  return {
    ...summary,
    compare_live_material_count: compareSummary?.live_material_count || null,
    compare_material_avg_cost: compareSummary?.material_avg_cost || null
  };
}

async function applyMaterialSummary(report, raw) {
  const project = report.inputs?.project;
  const since = report.inputs?.report_range?.since;
  const until = report.inputs?.report_range?.until;
  const compareSince = report.inputs?.compare_range?.since;
  const compareUntil = report.inputs?.compare_range?.until;
  if (!project || !since || !until) throw new Error("Missing report inputs for material summary.");

  report.meta = report.meta || {};
  report.meta.material_summary = report.meta.material_summary || {};

  const summaries = await mapWithConcurrency(CHANNEL_KEYS, MATERIAL_SUMMARY_CONCURRENCY, async (channelKey) => {
    const summary = await buildChannelSummary(project, since, until, compareSince, compareUntil, channelKey, raw);
    return [channelKey, summary];
  });
  summaries.forEach(([channelKey, summary]) => {
    report.meta.material_summary[channelKey] = summary;
  });
}

async function main() {
  const report = readJson(reportPath);
  await applyMaterialSummary(report);
  writeJson(reportPath, report);
  console.log(`Extended material summary: ${CHANNEL_KEYS.join(", ")}`);
}

module.exports = { applyMaterialSummary };
if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
