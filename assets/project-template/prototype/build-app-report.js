const fs = require("fs");
const path = require("path");

const rawPath = process.argv[2] || path.join(__dirname, "raw-live-app.json");
const outputPath = process.argv[3] || path.join(__dirname, "generated-live-app-report.json");

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, "utf8"));
const writeJson = (filePath, value) => fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");

function splitList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
  return String(value || "").split(/[,，]/).map((item) => item.trim()).filter(Boolean);
}

function applyRawEnvironment(raw) {
  const mktDeptNames = splitList(raw?.inputs?.mkt_dept_names || raw?.inputs?.mkt_dept_name || "");
  if (mktDeptNames.length && !process.env.MKT_DEPT_NAMES) {
    process.env.MKT_DEPT_NAMES = mktDeptNames.join(",");
  }
}

function validateMktRetentionFields(raw) {
  const missing = [];
  Object.entries(raw?.mkt || {}).forEach(([key, payload]) => {
    (payload?.data || []).forEach((row, index) => {
      if (!row || typeof row !== "object") return;
      if (Number(row.total_device || 0) > 0 && !Object.prototype.hasOwnProperty.call(row, "total_retain_num_2")) {
        missing.push(`${key}[${index}]`);
      }
    });
  });
  if (missing.length) {
    throw new Error(`M+ rows are missing total_retain_num_2; do not fall back to retain_num_2. Examples: ${missing.slice(0, 8).join(", ")}`);
  }
}

async function timed(label, fn) {
  const startedAt = Date.now();
  const result = await fn();
  const elapsedMs = Date.now() - startedAt;
  console.log(`${label}: elapsed_ms=${elapsedMs}`);
  return result;
}

async function main() {
  const raw = readJson(rawPath);
  applyRawEnvironment(raw);
  const { normalizeReport } = require("./normalize.js");
  const { applyChannelPages } = require("./extend-channel-pages.js");
  const { applyMaterialSummary } = require("./extend-material-summary.js");
  const { applyMaterialTopTable } = require("./extend-material-top-table.js");
  const { applyStarVideoAnalysis } = require("./extend-star-video-analysis.js");
  const { applyAgencyAnalysis } = require("./extend-agency-analysis.js");
  const { applyConversionShareColumn } = require("./apply-conversion-share-column.js");
  validateMktRetentionFields(raw);
  if (raw.source_format !== "shark_raw_bundle") {
    throw new Error(`Unsupported source_format: ${raw.source_format || "missing"}`);
  }

  const report = await timed("normalize", async () => normalizeReport(raw));
  const channelSections = await timed("extend_channel_pages", async () => applyChannelPages(report, raw));
  await timed("extend_material_summary_and_top_table", async () => Promise.all([
    applyMaterialSummary(report, raw),
    applyMaterialTopTable(report, raw)
  ]));
  const starVideoResult = await timed("extend_star_video_analysis", async () => applyStarVideoAnalysis(report));
  const agencySections = await timed("extend_agency_analysis", async () => applyAgencyAnalysis(report, raw));
  const conversionShareState = applyConversionShareColumn(report);

  writeJson(outputPath, report);
  console.log(`Generated report JSON: ${outputPath}`);
  console.log(`Extended channel pages: ${channelSections.map((section) => `${section.section_id}=${section.data.rows.length}`).join(", ")}`);
  console.log(`Extended material summary: oe, tx, ks, bilibili, tapad`);
  console.log("Extended material top table: oe_top_homepage_carousel_materials, oe_top_homepage_video_materials, oe_regular_video_analysis, tx_regular_video_analysis, ks_regular_video_analysis, bilibili_submission_materials, bilibili_image_materials, bilibili_video_materials, tapad_image_materials, tapad_video_materials");
  console.log(`Extended star video analysis: agents=${starVideoResult.agentCount} groups=${starVideoResult.groupCount}`);
  console.log(`Extended agency analysis: ${agencySections.map((section) => `${section.section_id}:${section.data?.rows?.length || 0}`).join(", ")}`);
  console.log(`Applied conversion share columns: ${conversionShareState.updated}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
