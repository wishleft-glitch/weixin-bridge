const fs = require("fs");
const path = require("path");

const inputPath = process.argv[2] || path.join(__dirname, "raw-live-app.json");
const outputPath = process.argv[3] || path.join(__dirname, "request-health-summary.md");

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function summarizeFromRequests(requests) {
  return requests.reduce(
    (acc, item) => {
      const response = item?.response || {};
      const retries = Number(response.rate_limited_retries || 0);
      acc.total_requests += 1;
      acc.total_retries += retries;
      if (retries > 0) acc.requests_with_retry += 1;
      if (response.code === 4429) acc.final_rate_limited_requests += 1;
      return acc;
    },
    {
      total_requests: 0,
      total_retries: 0,
      requests_with_retry: 0,
      final_rate_limited_requests: 0
    }
  );
}

function normalizeMessage(code, message) {
  if (code === 4429) return "请求频率超限";
  if (!message) return "";
  return message;
}

function buildRequests(raw) {
  if (Array.isArray(raw.request_debug) && raw.request_debug.length > 0) {
    return raw.request_debug;
  }
  return Object.entries(raw.shark || {}).map(([key, response]) => ({
    key,
    started_at: "",
    finished_at: "",
    response: response || {}
  }));
}

function toMarkdown(raw, requests, summary) {
  const lines = [];
  lines.push("# Shark Request Health Summary");
  lines.push("");
  lines.push(`- File: \`${path.basename(inputPath)}\``);
  lines.push(`- Project: \`${raw.inputs?.project || "-"}\``);
  lines.push(`- Report range: \`${raw.inputs?.report_range?.label || "-"}\``);
  lines.push(`- Compare range: \`${raw.inputs?.compare_range?.label || "-"}\``);
  if (raw.meta?.generated_at) {
    lines.push(`- Generated at: \`${raw.meta.generated_at}\``);
  }
  if (raw.meta?.request_rate_limit?.max_requests_per_second) {
    lines.push(`- Request rate limit: \`${raw.meta.request_rate_limit.max_requests_per_second} req/s\``);
  }
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(`- Total requests: \`${summary.total_requests}\``);
  lines.push(`- Requests with retry: \`${summary.requests_with_retry}\``);
  lines.push(`- Total retries: \`${summary.total_retries}\``);
  lines.push(`- Final rate-limited requests: \`${summary.final_rate_limited_requests}\``);
  lines.push("");
  lines.push("## Requests");
  lines.push("");
  lines.push("| key | code | msg | attempts | retries | rows |");
  lines.push("| --- | --- | --- | --- | --- | --- |");

  requests.forEach((item) => {
    const response = item?.response || {};
    lines.push(
      `| ${item.key || "-"} | ${response.code ?? "-"} | ${normalizeMessage(response.code, response.msg || "").replace(/\|/g, "/")} | ${response.attempts || 1} | ${response.rate_limited_retries || 0} | ${Array.isArray(response.data) ? response.data.length : 0} |`
    );
  });

  lines.push("");
  return lines.join("\n");
}

function main() {
  const raw = loadJson(inputPath);
  const requests = buildRequests(raw);
  const summary = raw.meta?.request_summary || summarizeFromRequests(requests);
  const markdown = toMarkdown(raw, requests, summary);
  fs.writeFileSync(outputPath, markdown + "\n", "utf8");
  console.log(`Saved Markdown summary to ${outputPath}`);
}

main();
