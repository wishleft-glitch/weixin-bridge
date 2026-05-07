const CONVERSION_COLUMN = "转化数";
const CONVERSION_SHARE_COLUMN = "转化数占比";
const PERIOD_COMPARE = "对比";
const PERIOD_REPORT = "统计期";
const PERIOD_BASELINE = "对比期";

function parseDisplayNumber(value) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text || text === "-") return null;
  const normalized = text.replace(/,/g, "");
  const match = normalized.match(/^([+-]?\d+(?:\.\d+)?)(万)?$/);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return null;
  return match[2] ? number * 10000 : number;
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return "-";
  return `${(value * 100).toFixed(1)}%`;
}

function formatSignedPercent(value) {
  if (!Number.isFinite(value)) return "-";
  const sign = value > 0 ? "+" : "";
  return `${sign}${(value * 100).toFixed(1)}%`;
}

function formatSignedPp(value) {
  if (!Number.isFinite(value)) return "-";
  const sign = value > 0 ? "+" : "";
  return `${sign}${(value * 100).toFixed(1)}pp`;
}

function percentChange(current, baseline) {
  if (!Number.isFinite(current) || !Number.isFinite(baseline) || baseline === 0) {
    if (current === 0 && baseline === 0) return 0;
    return null;
  }
  return (current - baseline) / Math.abs(baseline);
}

function getDimensionKey(row, costIndex) {
  return row.slice(1, costIndex).join("||");
}

function isTotalRow(row, costIndex) {
  return row.slice(1, costIndex).some((cell) => String(cell || "").trim() === "合计");
}

function inferCompareShareStyle(rows, costShareIndex) {
  const compareRow = rows.find((row) => Array.isArray(row) && row[0] === PERIOD_COMPARE);
  const sample = compareRow ? String(compareRow[costShareIndex] || "") : "";
  if (sample.includes("pp")) return "pp";
  if (sample.includes("%")) return "percent";
  return "percent";
}

function buildPeriodShares(rows, costIndex, conversionIndex) {
  const totals = new Map();
  rows.forEach((row) => {
    if (!Array.isArray(row) || row[0] === PERIOD_COMPARE) return;
    const period = String(row[0] || "");
    const conversion = parseDisplayNumber(row[conversionIndex]);
    if (conversion == null) return;
    if (isTotalRow(row, costIndex)) totals.set(period, conversion);
  });

  rows.forEach((row) => {
    if (!Array.isArray(row) || row[0] === PERIOD_COMPARE) return;
    const period = String(row[0] || "");
    if (totals.has(period)) return;
    const conversion = parseDisplayNumber(row[conversionIndex]);
    if (conversion == null) return;
    totals.set(period, (totals.get(period) || 0) + conversion);
  });

  const sharesByPeriod = new Map();
  rows.forEach((row) => {
    if (!Array.isArray(row) || row[0] === PERIOD_COMPARE) return;
    const period = String(row[0] || "");
    const total = totals.get(period);
    const conversion = parseDisplayNumber(row[conversionIndex]);
    const share = total && conversion != null ? conversion / total : null;
    const key = getDimensionKey(row, costIndex);
    if (!sharesByPeriod.has(period)) sharesByPeriod.set(period, new Map());
    sharesByPeriod.get(period).set(key, share);
  });
  return sharesByPeriod;
}

function addConversionShareToArrayTable(table) {
  const columns = table?.columns;
  const rows = table?.rows;
  if (!Array.isArray(columns) || !Array.isArray(rows)) return false;
  const conversionIndex = columns.indexOf(CONVERSION_COLUMN);
  const hasShareColumn = columns.includes(CONVERSION_SHARE_COLUMN);
  if (conversionIndex < 0) return false;
  if (hasShareColumn && rows.every((row) => !Array.isArray(row) || row.length >= columns.length)) return false;
  const costIndex = columns.indexOf("消耗");
  const costShareIndex = columns.indexOf("消耗占比");
  if (costIndex < 0 || costShareIndex < 0) return false;

  const compareStyle = inferCompareShareStyle(rows, costShareIndex);
  const sharesByPeriod = buildPeriodShares(rows, costIndex, conversionIndex);
  if (!hasShareColumn) columns.splice(conversionIndex + 1, 0, CONVERSION_SHARE_COLUMN);

  rows.forEach((row) => {
    if (!Array.isArray(row)) return;
    const key = getDimensionKey(row, costIndex);
    if (row[0] === PERIOD_COMPARE) {
      const reportShare = sharesByPeriod.get(PERIOD_REPORT)?.get(key);
      const baselineShare = sharesByPeriod.get(PERIOD_BASELINE)?.get(key);
      const value = compareStyle === "pp"
        ? formatSignedPp((reportShare ?? 0) - (baselineShare ?? 0))
        : formatSignedPercent(percentChange(reportShare ?? 0, baselineShare ?? 0));
      if (row.length < columns.length) row.splice(conversionIndex + 1, 0, value);
      return;
    }
    const share = sharesByPeriod.get(String(row[0] || ""))?.get(key);
    if (row.length < columns.length) row.splice(conversionIndex + 1, 0, formatPercent(share));
  });

  return true;
}

function applyConversionShareColumn(report) {
  let updated = 0;
  (report.sections || []).forEach((section) => {
    if (section?.data?.columns && section?.data?.rows && section.section_type !== "material_link_table") {
      if (addConversionShareToArrayTable(section.data)) updated += 1;
    }

    if (section?.section_id === "oe_star_video_analysis" && section.data?.agent_table) {
      if (addConversionShareToArrayTable(section.data.agent_table)) updated += 1;
    }

    if (section?.section_type === "regular_video_analysis" && section.data?.tag_analysis_table) {
      const table = section.data.tag_analysis_table;
      (table.groups || []).forEach((group) => {
        if (addConversionShareToArrayTable({ columns: table.columns, rows: group.rows || [] })) updated += 1;
      });
    }
  });
  return { updated };
}

module.exports = {
  applyConversionShareColumn,
  addConversionShareToArrayTable
};
