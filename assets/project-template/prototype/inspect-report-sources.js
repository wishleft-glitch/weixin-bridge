const fs = require("fs");
const path = require("path");

const CANDIDATES = [
  "generated-live-report.json",
  "generated-live-app-report.json",
  "generated-report.json",
  "sample-report.json"
];

function loadJson(filePath) {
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
  const warningPenalty = Array.isArray(report.meta?.source_warnings) ? report.meta.source_warnings.length * 50 : 0;
  const sectionScore = (report.sections || []).reduce((sum, section) => {
    if (Array.isArray(section?.data?.rows)) return sum + Math.min(section.data.rows.length, 100);
    if (Array.isArray(section?.data?.tabs)) return sum + section.data.tabs.length * 10;
    if (Array.isArray(section?.data?.panels_by_tab)) return sum + section.data.panels_by_tab.length * 10;
    return sum;
  }, 0);
  const sourceBonus = source === "generated-live-app-report.json" ? 10 : source === "generated-live-report.json" ? 5 : 0;
  const samplePenalty = source === "sample-report.json" ? 1000 : 0;
  return sectionScore + sourceBonus - warningPenalty - samplePenalty;
}

function summarize(report, source) {
  const sections = Array.isArray(report.sections) ? report.sections : [];
  const rowCount = sections.reduce((sum, section) => sum + (Array.isArray(section?.data?.rows) ? section.data.rows.length : 0), 0);
  return {
    source,
    exists: true,
    meaningful: hasMeaningfulData(report),
    score: scoreReport(report, source),
    row_count: rowCount,
    warning_count: Array.isArray(report.meta?.source_warnings) ? report.meta.source_warnings.length : 0,
    healthy_sources: report.meta?.source_health?.healthy_sources ?? null,
    total_sources: report.meta?.source_health?.total_sources ?? null
  };
}

function main() {
  const baseDir = __dirname;
  const results = [];

  CANDIDATES.forEach((name) => {
    const filePath = path.join(baseDir, name);
    if (!fs.existsSync(filePath)) {
      results.push({ source: name, exists: false });
      return;
    }
    try {
      results.push(summarize(loadJson(filePath), name));
    } catch (error) {
      results.push({ source: name, exists: true, error: error.message });
    }
  });

  const meaningful = results.filter((item) => item.exists && !item.error && (item.meaningful || item.source === "sample-report.json"));
  meaningful.sort((a, b) => b.score - a.score);

  console.log(
    JSON.stringify(
      {
        chosen_source: meaningful[0]?.source || null,
        candidates: results
      },
      null,
      2
    )
  );
}

main();
