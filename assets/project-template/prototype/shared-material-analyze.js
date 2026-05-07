const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");
const { MKT_PYTHON_EXE, MKT_ANALYZE_DIR } = require("./mkt-env.js");

const CACHE_DIR = path.join(__dirname, ".cache", "material-analyze-shared");
const TODAY_CACHE_TTL_MS = 10 * 60 * 1000;
const HISTORICAL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const LIVE_FILTER_CHANNELS = new Set(["oe", "ks"]);
const DEFAULT_MKT_DEPT_NAMES = splitList(process.env.MKT_DEPT_NAMES || process.env.MKT_DEPT_NAME || "");
const requestCache = new Map();

function splitList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
  return String(value || "").split(/[,，]/).map((item) => item.trim()).filter(Boolean);
}

function execFileAsync(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function ensureCacheDir() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function cacheFilePath(namespace, payload) {
  ensureCacheDir();
  const digest = crypto
    .createHash("sha1")
    .update(`${namespace}:${JSON.stringify(payload)}`)
    .digest("hex");
  return path.join(CACHE_DIR, `${namespace}-${digest}.json`);
}

function loadCache(namespace, payload, ttlMs) {
  const filePath = cacheFilePath(namespace, payload);
  if (!fs.existsSync(filePath)) return null;
  const ageMs = Date.now() - fs.statSync(filePath).mtimeMs;
  if (ageMs > ttlMs) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function saveCache(namespace, payload, data) {
  const filePath = cacheFilePath(namespace, payload);
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  } catch {}
}

function ttlForRange(since, until) {
  const today = new Date().toISOString().slice(0, 10);
  return since === today || until === today ? TODAY_CACHE_TTL_MS : HISTORICAL_CACHE_TTL_MS;
}

function shouldApplyLiveFilter(channelKey) {
  return LIVE_FILTER_CHANNELS.has(String(channelKey || "").trim());
}

async function runSharedMaterialAnalyzeRows(project, since, until, extraFilters = {}, channelKey = "oe") {
  const deptNames = DEFAULT_MKT_DEPT_NAMES;
  const includeAdvertiserBreakdown = shouldApplyLiveFilter(channelKey);
  const cachePayload = {
    project,
    since,
    until,
    extraFilters,
    channelKey,
    deptNames,
    includeAdvertiserBreakdown,
    fields_version: 4
  };
  const memoryKey = JSON.stringify(cachePayload);
  if (requestCache.has(memoryKey)) return requestCache.get(memoryKey);

  const promise = (async () => {
    const cached = loadCache("analyze", cachePayload, ttlForRange(since, until));
    if (cached) return cached;

    const code = [
      "import sys, json",
      `sys.path.insert(0, r'${MKT_ANALYZE_DIR}')`,
      "from common import request",
      `params = ${JSON.stringify({
        game: project,
        since,
        until,
        fields: [
          "cost",
          "total_device",
          "total_pay_amount_1",
          "total_pay_amount_7",
          "rt_new_device",
          "total_retain_num_2",
          "material_id",
          "material_name"
        ],
        // Avoid MATERIAL + MATERIAL_TYPE combo here. Some M+ buckets return 0 rows
        // for that combination, so we classify by material attributes downstream.
        breakdowns: includeAdvertiserBreakdown
          ? ["STAT_GROUP_BY_MATERIAL", "STAT_GROUP_BY_ADVERTISER"]
          : ["STAT_GROUP_BY_MATERIAL"],
        filters: {
          channels: [channelKey],
          ...(deptNames.length ? { dept_names: deptNames } : {}),
          ...extraFilters
        }
      })}`,
      "resp = request('uapi/v1/query/analyze', params)",
      "print(json.dumps(resp, ensure_ascii=False))"
    ].join("\n");

    const { stdout } = await execFileAsync(
      MKT_PYTHON_EXE,
      ["-c", code],
      { env: { ...process.env, PYTHONIOENCODING: "utf-8" }, windowsHide: true, maxBuffer: 100 * 1024 * 1024 }
    );

    const payload = JSON.parse(String(stdout || "{}").trim() || "{}");
    const rows = Array.isArray(payload.data) ? payload.data : [];
    saveCache("analyze", cachePayload, rows);
    return rows;
  })();

  requestCache.set(memoryKey, promise);
  return promise;
}

module.exports = {
  runSharedMaterialAnalyzeRows,
  shouldApplyLiveFilter
};
