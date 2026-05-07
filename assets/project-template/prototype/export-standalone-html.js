const fs = require("fs");
const path = require("path");

const baseDir = __dirname;
const outputPath = process.argv[2] || path.join(baseDir, "standalone-report.html");
const explicitInputPath = process.argv[3]
  ? (path.isAbsolute(process.argv[3]) ? process.argv[3] : path.join(baseDir, process.argv[3]))
  : "";

const candidateFiles = [
  "generated-live-app-report.json",
  "generated-live-report.json",
  "generated-report.json",
  "sample-report.json"
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function hasMeaningfulData(report) {
  if (!report || !Array.isArray(report.sections)) return false;
  return report.sections.some((section) => {
    if (Array.isArray(section?.data?.rows) && section.data.rows.length > 0) return true;
    if (Array.isArray(section?.data?.tabs)) {
      return section.data.tabs.some((tab) => Array.isArray(tab.cards) && tab.cards.some((card) => card.display_value && card.display_value !== "-"));
    }
    if (Array.isArray(section?.data?.panels_by_tab)) {
      return section.data.panels_by_tab.some((tab) => (tab.panels || []).some((panel) => (panel.rows || []).some((row) =>
        Object.values(row.metrics || {}).some((value) => value && value !== "-")
      )));
    }
    return false;
  });
}

function scoreReport(report, source) {
  const warningPenalty = Array.isArray(report.meta?.source_warnings) ? report.meta.source_warnings.length : 0;
  const sectionScore = (report.sections || []).reduce((sum, section) => {
    if (Array.isArray(section?.data?.rows)) return sum + Math.min(section.data.rows.length, 100);
    if (Array.isArray(section?.data?.tabs)) return sum + section.data.tabs.length * 10;
    if (Array.isArray(section?.data?.panels_by_tab)) return sum + section.data.panels_by_tab.length * 10;
    return sum;
  }, 0);
  const sourceBonus = source === "generated-live-app-report.json" ? 1000 : source === "generated-live-report.json" ? 500 : 0;
  const samplePenalty = source === "sample-report.json" ? 1000 : 0;
  return sectionScore + sourceBonus - warningPenalty - samplePenalty;
}

function summarizeCandidate(report, source) {
  const rowCount = (report.sections || []).reduce((sum, section) => {
    return sum + (Array.isArray(section?.data?.rows) ? section.data.rows.length : 0);
  }, 0);
  return {
    source,
    meaningful: hasMeaningfulData(report),
    score: scoreReport(report, source),
    row_count: rowCount,
    warning_count: Array.isArray(report.meta?.source_warnings) ? report.meta.source_warnings.length : 0,
    healthy_sources: report.meta?.source_health?.healthy_sources ?? null,
    total_sources: report.meta?.source_health?.total_sources ?? null
  };
}

function chooseBestReport() {
  if (explicitInputPath) {
    if (!fs.existsSync(explicitInputPath)) {
      throw new Error(`Explicit report JSON not found: ${explicitInputPath}`);
    }
    return {
      data: readJson(explicitInputPath),
      source: path.basename(explicitInputPath),
      candidates: [summarizeCandidate(readJson(explicitInputPath), path.basename(explicitInputPath))]
    };
  }

  const loaded = candidateFiles
    .map((name) => {
      const filePath = path.join(baseDir, name);
      if (!fs.existsSync(filePath)) return null;
      return { source: name, data: readJson(filePath) };
    })
    .filter(Boolean);

  const meaningful = loaded.filter(({ data, source }) => hasMeaningfulData(data) || source === "sample-report.json");
  if (meaningful.length === 0) {
    throw new Error("No report JSON available for standalone export.");
  }

  const ranked = meaningful
    .map(({ data, source }) => ({
      data,
      source,
      summary: summarizeCandidate(data, source)
    }))
    .sort((a, b) => b.summary.score - a.summary.score);

  return {
    data: ranked[0].data,
    source: ranked[0].source,
    candidates: ranked.map((item) => item.summary)
  };
}

function escapeInlineScriptJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function escapeInlineScriptText(value) {
  return String(value || "").replace(/<\/script/gi, "<\\/script");
}

function main() {
  const templatePath = path.join(baseDir, "index.html");
  const renderScriptPath = path.join(baseDir, "render.js");
  const template = fs.readFileSync(templatePath, "utf8");
  const renderScript = fs.readFileSync(renderScriptPath, "utf8");
  const renderTag = '<script src="./render.js"></script>';
  if (!template.includes(renderTag)) {
    throw new Error("index.html does not contain the expected render.js script tag.");
  }

  const chosen = chooseBestReport();
  const preloadScript = [
    "<script>",
    `window.__REPORT_PAYLOAD__ = ${escapeInlineScriptJson(chosen.data)};`,
    `window.__EXPORT_STATE__ = ${escapeInlineScriptJson({ disableLocalStorage: true })};`,
    "</script>",
    "<script>",
    escapeInlineScriptText(renderScript),
    "</script>"
  ].join("\n");

  const html = template.replace(renderTag, () => preloadScript);
  // Prefix with a UTF-8 BOM so double-click opening in Windows browsers/editors
  // reliably keeps Chinese text in standalone exports.
  fs.writeFileSync(outputPath, `\uFEFF${html}`, "utf8");
  console.log(`Saved standalone HTML to ${outputPath}`);
}

main();
