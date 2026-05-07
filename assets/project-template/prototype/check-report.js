const fs = require("fs");
const path = require("path");

const inputPath = process.argv[2] || path.join(__dirname, "generated-live-app-report.json");
const CHANNELS = ["oe", "tx", "ks", "bilibili", "tapad"];
const CHANNEL_TAGS = [...CHANNELS, "aplus"];
const TABLE_SUFFIXES = [
  "os_breakdown",
  "os_goal_breakdown",
  "rta_breakdown",
  "os_rta_breakdown",
  "os_goal_rta_breakdown",
  "inventory_breakdown",
  "os_inventory_breakdown",
  "os_goal_inventory_breakdown",
  "material_type_breakdown",
  "os_material_type_breakdown",
  "os_goal_material_type_breakdown"
];
const AGENCY_TABLE_SUFFIXES = [
  "os_breakdown",
  "os_goal_breakdown",
  "rta_breakdown",
  "os_rta_breakdown",
  "os_goal_rta_breakdown",
  "optimizer_breakdown",
  "os_optimizer_breakdown",
  "os_goal_optimizer_breakdown",
  "inventory_breakdown",
  "os_inventory_breakdown",
  "os_goal_inventory_breakdown",
  "material_type_breakdown",
  "os_material_type_breakdown",
  "os_goal_material_type_breakdown"
];

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const loadJson = (filePath) => JSON.parse(fs.readFileSync(filePath, "utf8"));
const getSection = (report, sectionId) => (report.sections || []).find((section) => section.section_id === sectionId);
const expect = (condition, message) => {
  if (!condition) fail(message);
};

function isTotalRow(row) {
  return Array.isArray(row) && row.includes("合计");
}

function parseDisplayNumber(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw || raw === "-") return null;
  if (raw.includes("万")) {
    const num = Number.parseFloat(raw.replace(/,/g, "").replace("万", ""));
    return Number.isFinite(num) ? num * 10000 : null;
  }
  const num = Number.parseFloat(raw.replace(/,/g, "").replace(/%/g, ""));
  return Number.isFinite(num) ? num : null;
}

function getAgencyRisk(section) {
  const columns = section?.data?.columns || [];
  const rows = section?.data?.rows || [];
  const agentIndex = columns.indexOf("代理商");
  const costIndex = columns.indexOf("消耗");
  if (agentIndex === -1 || costIndex === -1) {
    return { totalCost: 0, unidentifiedCost: 0, ratio: 0, agentIndex, costIndex };
  }
  let totalCost = 0;
  let unidentifiedCost = 0;
  rows.forEach((row) => {
    if (!Array.isArray(row) || row[0] !== "统计期" || isTotalRow(row)) return;
    const cost = parseDisplayNumber(row[costIndex]) || 0;
    totalCost += cost;
    if (row[agentIndex] === "未识别代理商") unidentifiedCost += cost;
  });
  return {
    totalCost,
    unidentifiedCost,
    ratio: totalCost ? unidentifiedCost / totalCost : 0,
    agentIndex,
    costIndex,
    identifiedRows: rows.filter((row) => Array.isArray(row) && row[0] === "统计期" && !isTotalRow(row) && row[agentIndex] !== "未识别代理商").length
  };
}

function getOptimizerNameRisk(section) {
  const columns = section?.data?.columns || [];
  const rows = section?.data?.rows || [];
  const optimizerIndex = columns.indexOf("执行优化师");
  if (optimizerIndex === -1) return { optimizerIndex, numericValues: [] };
  const numericValues = [];
  rows.forEach((row) => {
    if (!Array.isArray(row) || isTotalRow(row)) return;
    const value = String(row[optimizerIndex] || "").trim();
    if (/^\d+$/.test(value)) numericValues.push(value);
  });
  return { optimizerIndex, numericValues };
}

function main() {
  const report = loadJson(inputPath);
  expect(report.meta?.report_name, "Missing report meta.report_name");
  expect(report.meta?.source_health, "Missing report meta.source_health");
  expect(report.meta?.request_summary, "Missing report meta.request_summary");
  expect(Array.isArray(report.sections) && report.sections.length >= 50, "Report sections look incomplete");

  const section1 = getSection(report, "overall_summary");
  const section2 = getSection(report, "buying_vs_aplus");
  const section3 = getSection(report, "performance_buying_by_os");
  const section4 = getSection(report, "channel_breakdown");
  const section5 = getSection(report, "channel_os_breakdown");
  const section6 = getSection(report, "channel_tabs");
  const channelPageSectionIds = CHANNELS.flatMap((channel) => TABLE_SUFFIXES.map((suffix) => `${channel}_${suffix}`));
  const sharkChannelPageSectionIds = ["aplus_os_breakdown", "aplus_inventory_breakdown", "aplus_os_inventory_breakdown"];
  const allChannelPageSectionIds = [...channelPageSectionIds, ...sharkChannelPageSectionIds];
  const agencySectionIds = CHANNELS.flatMap((channel) => AGENCY_TABLE_SUFFIXES.map((suffix) => `agency_${channel}_${suffix}`));

  expect(section1?.data?.tabs?.length === 2, "Section 1 tabs are missing");
  expect(section2?.data?.panels_by_tab?.length === 2, "Section 2 tab panels are missing");
  expect(Array.isArray(section3?.data?.rows), "Section 3 rows are missing");
  expect(Array.isArray(section4?.data?.rows), "Section 4 rows are missing");
  expect(Array.isArray(section5?.data?.rows), "Section 5 rows are missing");
  expect(section6?.data?.channels?.length === 6, "Section 6 channels are missing");
  expect(section6.data.channels.some((channel) => channel.key === "aplus"), "Section 6 A+ channel is missing");
  const channelTabsNavItems = (report.navigation || []).flatMap((group) => group.items || []).filter((item) => item.section_id === "channel_tabs");
  expect(channelTabsNavItems.length === 1, "Section 6 should appear exactly once in navigation");

  allChannelPageSectionIds.forEach((sectionId) => {
    const section = getSection(report, sectionId);
    expect(Array.isArray(section?.data?.rows), `${sectionId} rows are missing`);
    expect(section.follow_channel_tag === true, `${sectionId} should follow channel tag`);
    expect(section.channel_key && CHANNEL_TAGS.includes(section.channel_key), `${sectionId} channel_key is invalid`);
    expect(section.data.rows.some(isTotalRow) || section.data.rows.length === 0, `${sectionId} total row is missing`);
  });

  agencySectionIds.forEach((sectionId) => {
    const section = getSection(report, sectionId);
    expect(Array.isArray(section?.data?.rows), `${sectionId} rows are missing`);
    const notice = String(section?.data?.notice || "");
    expect(!/取数异常|频率超限/.test(notice), `${sectionId} has source warning: ${notice}`);
    const risk = getAgencyRisk(section);
    expect(risk.agentIndex >= 0, `${sectionId} is missing 代理商 column`);
    expect(risk.agentIndex === 1, `${sectionId} 代理商 column should be immediately after 投放日期`);
    expect(risk.costIndex > risk.agentIndex, `${sectionId} 消耗 column should be after 代理商 and dimensions`);
    if (risk.identifiedRows > 0) {
      expect(risk.ratio <= 0.2, `${sectionId} unidentified agent cost ratio is too high: ${(risk.ratio * 100).toFixed(1)}%`);
    }
    if (sectionId.includes("_optimizer_breakdown")) {
      const optimizerRisk = getOptimizerNameRisk(section);
      expect(optimizerRisk.optimizerIndex >= 0, `${sectionId} is missing 执行优化师 column`);
      expect(
        optimizerRisk.numericValues.length === 0,
        `${sectionId} 执行优化师 column contains numeric ids: ${optimizerRisk.numericValues.slice(0, 5).join(", ")}`
      );
    }
  });

  expect((section1.data?.summary_block?.text || "").length > 0, "Section 1 summary text is empty");
  expect(section3.data.rows.some(isTotalRow) || section3.data.rows.length === 0, "Section 3 total row is missing");
  expect(section4.data.rows.some(isTotalRow) || section4.data.rows.length === 0, "Section 4 total row is missing");
  expect(section5.data.rows.some(isTotalRow) || section5.data.rows.length === 0, "Section 5 total row is missing");

  const sourceHealth = report.meta.source_health;
  const warnings = Array.isArray(report.meta?.source_warnings) ? report.meta.source_warnings : [];
  const requestSummary = report.meta.request_summary;
  expect(sourceHealth.total_sources >= sourceHealth.healthy_sources, "source_health is inconsistent");
  expect(sourceHealth.warning_sources === warnings.length, "source warning count does not match source_health.warning_sources");
  expect(requestSummary.total_requests === sourceHealth.total_sources, "request_summary.total_requests should match source count");
  expect(requestSummary.requests_with_retry <= requestSummary.total_requests, "request_summary.requests_with_retry is inconsistent");
  expect(requestSummary.final_rate_limited_requests <= requestSummary.total_requests, "request_summary.final_rate_limited_requests is inconsistent");

  const channel_page_rows = Object.fromEntries(allChannelPageSectionIds.map((sectionId) => [sectionId, getSection(report, sectionId).data.rows.length]));
  const agency_risk = Object.fromEntries(agencySectionIds.map((sectionId) => {
    const risk = getAgencyRisk(getSection(report, sectionId));
    return [sectionId, {
      rows: getSection(report, sectionId).data.rows.length,
      unidentified_ratio: `${(risk.ratio * 100).toFixed(1)}%`
    }];
  }));

  console.log(JSON.stringify({
    ok: true,
    file: path.basename(inputPath),
    section3_rows: section3.data.rows.length,
    section4_rows: section4.data.rows.length,
    section5_rows: section5.data.rows.length,
    channel_page_rows,
    agency_risk,
    request_summary: requestSummary,
    source_health: sourceHealth,
    source_warnings: warnings.length
  }, null, 2));
}

main();
