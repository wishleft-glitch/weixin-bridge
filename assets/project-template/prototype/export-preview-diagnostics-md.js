const fs = require("fs");
const path = require("path");

const baseDir = __dirname;
const outputPath = process.argv[2] || path.join(baseDir, "preview-diagnostics.md");

const files = {
  app: path.join(baseDir, "generated-live-app-report.json"),
  live: path.join(baseDir, "generated-live-report.json"),
  generated: path.join(baseDir, "generated-report.json"),
  sample: path.join(baseDir, "sample-report.json")
};

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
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

function summarizeReport(name, report) {
  if (!report) return { name, exists: false };
  const rows = (report.sections || []).reduce((sum, section) => sum + (Array.isArray(section?.data?.rows) ? section.data.rows.length : 0), 0);
  return {
    name,
    exists: true,
    meaningful: hasMeaningfulData(report),
    score: scoreReport(report, name),
    rows,
    warnings: Array.isArray(report.meta?.source_warnings) ? report.meta.source_warnings.length : 0,
    sourceHealth: report.meta?.source_health || null,
    requestSummary: report.meta?.request_summary || null
  };
}

function main() {
  const reports = Object.fromEntries(
    Object.entries(files).map(([key, filePath]) => [key, readJson(filePath)])
  );

  const candidates = [
    summarizeReport("generated-live-report.json", reports.live),
    summarizeReport("generated-live-app-report.json", reports.app),
    summarizeReport("generated-report.json", reports.generated),
    summarizeReport("sample-report.json", reports.sample)
  ];

  const chosen = candidates
    .filter((item) => item.exists && (item.meaningful || item.name === "sample-report.json"))
    .sort((a, b) => b.score - a.score)[0];

  const lines = [];
  lines.push("# Preview Diagnostics");
  lines.push("");
  lines.push(`- Chosen source: \`${chosen?.name || "-"}\``);
  lines.push("");
  lines.push("## Candidates");
  lines.push("");
  lines.push("| source | meaningful | score | rows | warnings | healthy/total |");
  lines.push("| --- | --- | --- | --- | --- | --- |");
  candidates.forEach((item) => {
    const health = item.sourceHealth ? `${item.sourceHealth.healthy_sources}/${item.sourceHealth.total_sources}` : "-";
    lines.push(`| ${item.name} | ${item.meaningful ? "yes" : "no"} | ${item.score ?? "-"} | ${item.rows ?? "-"} | ${item.warnings ?? "-"} | ${health} |`);
  });

  lines.push("");
  lines.push("## App Snapshot");
  lines.push("");
  if (reports.app?.meta) {
    const health = reports.app.meta.source_health || {};
    const request = reports.app.meta.request_summary || {};
    lines.push(`- Healthy sources: \`${health.healthy_sources ?? "-"} / ${health.total_sources ?? "-"}\``);
    lines.push(`- Final rate-limited requests: \`${request.final_rate_limited_requests ?? "-"}\``);
    lines.push(`- Total retries: \`${request.total_retries ?? "-"}\``);
  } else {
    lines.push("- Missing `generated-live-app-report.json`");
  }

  lines.push("");
  lines.push("## Live Snapshot");
  lines.push("");
  if (reports.live?.meta) {
    const health = reports.live.meta.source_health || {};
    const request = reports.live.meta.request_summary || {};
    lines.push(`- Healthy sources: \`${health.healthy_sources ?? "-"} / ${health.total_sources ?? "-"}\``);
    lines.push(`- Final rate-limited requests: \`${request.final_rate_limited_requests ?? "-"}\``);
    lines.push(`- Total retries: \`${request.total_retries ?? "-"}\``);
  } else {
    lines.push("- Missing `generated-live-report.json`");
  }

  fs.writeFileSync(outputPath, lines.join("\n") + "\n", "utf8");
  console.log(`Saved preview diagnostics to ${outputPath}`);
}

main();
