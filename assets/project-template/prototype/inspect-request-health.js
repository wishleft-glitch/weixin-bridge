const fs = require("fs");
const path = require("path");

const inputPath = process.argv[2] || path.join(__dirname, "raw-live-app.json");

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

function buildRequestsFromShark(raw) {
  return Object.entries(raw.shark || {}).map(([key, response]) => ({
    key,
    started_at: "",
    finished_at: "",
    response: response || {}
  }));
}

function main() {
  const raw = loadJson(inputPath);
  const requests = Array.isArray(raw.request_debug) && raw.request_debug.length > 0
    ? raw.request_debug
    : buildRequestsFromShark(raw);
  const requestSummary = raw.meta?.request_summary || summarizeFromRequests(requests);

  const lines = requests.map((item) => {
    const response = item?.response || {};
    return {
      key: item.key || "-",
      code: response.code ?? null,
      msg: normalizeMessage(response.code, response.msg || ""),
      attempts: response.attempts || 1,
      rate_limited_retries: response.rate_limited_retries || 0,
      rows: Array.isArray(response.data) ? response.data.length : 0,
      started_at: item.started_at || "",
      finished_at: item.finished_at || ""
    };
  });

  console.log(
    JSON.stringify(
      {
        file: path.basename(inputPath),
        project: raw.inputs?.project || "",
        report_range: raw.inputs?.report_range?.label || "",
        compare_range: raw.inputs?.compare_range?.label || "",
        request_rate_limit: raw.meta?.request_rate_limit || null,
        request_summary: requestSummary,
        requests: lines
      },
      null,
      2
    )
  );
}

main();
