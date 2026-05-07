const fs = require("fs");
const path = require("path");

const rawPath = process.argv[2] || path.join(__dirname, "raw-live-app.json");
const reportPath = process.argv[3] || path.join(__dirname, "generated-live-app-report.json");

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function fail(message, context = {}) {
  const error = { ok: false, message, ...context };
  console.error(JSON.stringify(error, null, 2));
  process.exit(1);
}

function expect(condition, message, context = {}) {
  if (!condition) fail(message, context);
}

function parseDisplayNumber(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw || raw === "-") return null;
  const normalized = raw.replace(/,/g, "").replace(/%/g, "");
  if (normalized.includes("万")) {
    const num = Number.parseFloat(normalized.replace("万", ""));
    return Number.isFinite(num) ? num * 10000 : null;
  }
  const num = Number.parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
}

function getRequestPayload(raw, key) {
  return (raw.request_debug || []).find((item) => item.key === key)?.response?.data?.[0] || null;
}

function getSummaryCardMap(report, tabKey) {
  const section = (report.sections || []).find((item) => item.section_id === "overall_summary");
  const tab = section?.data?.tabs?.find((item) => item.key === tabKey);
  const cards = tab?.cards || [];
  return new Map(cards.map((card) => [card.key, card]));
}

function assertClose(label, actual, expected, tolerance) {
  expect(actual != null && expected != null, `${label} is missing`, { actual, expected });
  const delta = Math.abs(actual - expected);
  expect(delta <= tolerance, `${label} mismatch exceeds tolerance`, {
    actual,
    expected,
    delta,
    tolerance
  });
}

function main() {
  const raw = readJson(rawPath);
  const report = readJson(reportPath);

  const overallReport = getRequestPayload(raw, "overall_report");
  const overallCompare = getRequestPayload(raw, "overall_compare");
  expect(overallReport, "Missing raw request_debug.overall_report");
  expect(overallCompare, "Missing raw request_debug.overall_compare");

  const excludeReturnCards = getSummaryCardMap(report, "exclude_return_cost");
  const includeReturnCards = getSummaryCardMap(report, "include_return_cost");
  expect(excludeReturnCards.size > 0, "Missing generated overall_summary exclude_return_cost cards");
  expect(includeReturnCards.size > 0, "Missing generated overall_summary include_return_cost cards");

  const reportCostExclude = parseDisplayNumber(excludeReturnCards.get("total_cost")?.display_value);
  const reportCostInclude = parseDisplayNumber(includeReturnCards.get("total_cost")?.display_value);
  const reportDevice = parseDisplayNumber(excludeReturnCards.get("total_device")?.display_value);
  const reportCpa = parseDisplayNumber(excludeReturnCards.get("cpa")?.display_value);

  const compareCostExclude = parseDisplayNumber(excludeReturnCards.get("total_cost")?.compare_display);
  const compareDevice = parseDisplayNumber(excludeReturnCards.get("total_device")?.compare_display);

  assertClose("report total_cost exclude_return", reportCostExclude, overallReport.cost, 6000);
  assertClose("report total_cost include_return", reportCostInclude, overallReport.cost + (overallReport.return_cost || 0), 6000);
  assertClose("report total_device", reportDevice, overallReport.total_device, 1000);
  assertClose("report cpa", reportCpa, overallReport.total_device ? overallReport.cost / overallReport.total_device : null, 1.5);

  expect(compareCostExclude != null, "Missing total_cost compare_display in generated report");
  expect(compareDevice != null, "Missing total_device compare_display in generated report");

  console.log(JSON.stringify({
    ok: true,
    raw_file: path.basename(rawPath),
    report_file: path.basename(reportPath),
    report_range: raw.inputs?.report_range,
    compare_range: raw.inputs?.compare_range,
    checked: {
      report_total_cost_exclude_return: {
        raw: overallReport.cost,
        generated_display: reportCostExclude
      },
      report_total_cost_include_return: {
        raw: overallReport.cost + (overallReport.return_cost || 0),
        generated_display: reportCostInclude
      },
      report_total_device: {
        raw: overallReport.total_device,
        generated_display: reportDevice
      },
      report_cpa: {
        raw: overallReport.total_device ? overallReport.cost / overallReport.total_device : null,
        generated_display: reportCpa
      }
    }
  }, null, 2));
}

main();
