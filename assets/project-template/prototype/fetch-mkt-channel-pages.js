const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { MKT_PYTHON_EXE, MKT_SCRIPT_DIR, MKT_SCRIPT_PATH } = require("./mkt-env.js");

const inputPath = process.argv[2] || path.join(__dirname, "raw-live-app.json");
const channelFilter = process.argv[3] || "";
const DEFAULT_MKT_DEPT_NAMES = splitList(process.env.MKT_DEPT_NAMES || process.env.MKT_DEPT_NAME || "");
const INDEXES = ["cost", "total_device", "total_pay_amount_1", "total_pay_amount_7", "rt_new_device", "total_retain_num_2"];
const CHANNEL_INDEXES = { tapad: ["cost"] };
const ADVERTISER = { code: "STAT_GROUP_BY_ADVERTISER", key: "advertiser_name" };
const QUERY_TIMEOUT_RETRY_LIMIT = 3;
const QUERY_TIMEOUT_RETRY_DELAY_MS = 2000;
const MKT_FETCH_CONCURRENCY = Math.max(1, Number(process.env.MKT_FETCH_CONCURRENCY || (channelFilter ? 4 : 6)) || 6);

const CHANNELS = [
  { key: "oe", platform: "oe" },
  { key: "tx", platform: "tx" },
  { key: "ks", platform: "ks" },
  { key: "bilibili", platform: "bilibili" },
  { key: "tapad", platform: "tapad" }
];

const TABLES = [
  { suffix: "os_breakdown", dims: [{ code: "STAT_GROUP_BY_PLATFORM", key: "platform" }] },
  { suffix: "os_goal_breakdown", dims: [{ code: "STAT_GROUP_BY_PLATFORM", key: "platform" }, { code: "STAT_GROUP_BY_GENERAL_CONVERT_TYPE", key: "general_convert_type" }] },
  { suffix: "rta_breakdown", dims: [{ code: "STAT_GROUP_BY_IS_RTA", key: "is_rta" }] },
  { suffix: "os_rta_breakdown", dims: [{ code: "STAT_GROUP_BY_PLATFORM", key: "platform" }, { code: "STAT_GROUP_BY_IS_RTA", key: "is_rta" }] },
  { suffix: "os_goal_rta_breakdown", dims: [{ code: "STAT_GROUP_BY_PLATFORM", key: "platform" }, { code: "STAT_GROUP_BY_GENERAL_CONVERT_TYPE", key: "general_convert_type" }, { code: "STAT_GROUP_BY_IS_RTA", key: "is_rta" }] },
  { suffix: "optimizer_breakdown", dims: [{ code: "STAT_GROUP_BY_OPTIMIZER", key: "optimizer" }] },
  { suffix: "os_optimizer_breakdown", dims: [{ code: "STAT_GROUP_BY_OPTIMIZER", key: "optimizer" }, { code: "STAT_GROUP_BY_PLATFORM", key: "platform" }] },
  { suffix: "os_goal_optimizer_breakdown", dims: [{ code: "STAT_GROUP_BY_OPTIMIZER", key: "optimizer" }, { code: "STAT_GROUP_BY_PLATFORM", key: "platform" }, { code: "STAT_GROUP_BY_GENERAL_CONVERT_TYPE", key: "general_convert_type" }] },
  { suffix: "inventory_breakdown", dims: [{ code: "STAT_GROUP_BY_INVENTORY", key: "inventory" }] },
  { suffix: "os_inventory_breakdown", dims: [{ code: "STAT_GROUP_BY_PLATFORM", key: "platform" }, { code: "STAT_GROUP_BY_INVENTORY", key: "inventory" }] },
  { suffix: "os_goal_inventory_breakdown", dims: [{ code: "STAT_GROUP_BY_PLATFORM", key: "platform" }, { code: "STAT_GROUP_BY_GENERAL_CONVERT_TYPE", key: "general_convert_type" }, { code: "STAT_GROUP_BY_INVENTORY", key: "inventory" }] },
  { suffix: "material_type_breakdown", dims: [{ code: "STAT_GROUP_BY_MATERIAL_TYPE", key: "material_type" }] },
  { suffix: "os_material_type_breakdown", dims: [{ code: "STAT_GROUP_BY_PLATFORM", key: "platform" }, { code: "STAT_GROUP_BY_MATERIAL_TYPE", key: "material_type" }] },
  { suffix: "os_goal_material_type_breakdown", dims: [{ code: "STAT_GROUP_BY_PLATFORM", key: "platform" }, { code: "STAT_GROUP_BY_GENERAL_CONVERT_TYPE", key: "general_convert_type" }, { code: "STAT_GROUP_BY_MATERIAL_TYPE", key: "material_type" }] }
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
}

function splitList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
  return String(value || "").split(/[,，]/).map((item) => item.trim()).filter(Boolean);
}

function resolveDeptNames(rawInputs = {}) {
  if (DEFAULT_MKT_DEPT_NAMES.length) return DEFAULT_MKT_DEPT_NAMES;
  const inputDeptNames = splitList(rawInputs.mkt_dept_names || rawInputs.mkt_dept_name || "");
  return inputDeptNames;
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      if (currentIndex >= items.length) return;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), items.length || 1);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function parseCsvLine(line) {
  const cells = [];
  let current = "";
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

function buildCsvPythonArgs(project, since, until, table, platform, indexes, deptNames = DEFAULT_MKT_DEPT_NAMES) {
  const breakdowns = [...table.dims.map((dim) => dim.code), ADVERTISER.code];
  const argv = [
    MKT_SCRIPT_PATH,
    "--project",
    project,
    "--indexes",
    indexes.join(","),
    "--platforms",
    platform,
    "--since",
    since,
    "--until",
    until,
    "--breakdowns",
    breakdowns.join(",")
  ];
  if (deptNames.length) {
    argv.push("--dept", deptNames.join(","));
  }
  const code = [
    "import sys, runpy",
    `sys.path.insert(0, r'${MKT_SCRIPT_DIR}')`,
    `sys.argv=${JSON.stringify(argv)}`,
    `runpy.run_path(r'${MKT_SCRIPT_PATH}', run_name='__main__')`
  ].join("; ");
  return ["-c", code];
}

function buildAnalyzeCode(project, since, until, table, platform, indexes, deptNames = DEFAULT_MKT_DEPT_NAMES) {
  const fields = [...indexes, "advertiser_name", "advertiser_id"];
  if (table.dims.some((dim) => dim.key === "optimizer")) fields.push("optimizer_name");
  return [
    "import sys, json",
    `sys.path.insert(0, r'${MKT_SCRIPT_DIR}')`,
    "from common import request",
    `params = ${JSON.stringify({
      game: project,
      since,
      until,
      fields,
      breakdowns: [...table.dims.map((dim) => dim.code), ADVERTISER.code],
      filters: {
        channels: [platform],
        ...(deptNames.length ? { dept_names: deptNames } : {})
      }
    })}`,
    "resp = request('uapi/v1/query/analyze', params)",
    "print(json.dumps(resp, ensure_ascii=False))"
  ].join("; ");
}

function parseCsvRows(stdout, dims, indexes) {
  const lines = String(stdout || "").trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  return lines.slice(1).map((line) => {
    const columns = parseCsvLine(line);
    const row = {};
    dims.forEach((dim, index) => {
      row[dim.key] = normalizeDimensionValue(dim.key, columns[index] || "");
    });
    const offset = dims.length;
    row.advertiser_name = columns[offset] || "";
    indexes.forEach((metric, metricIndex) => {
      row[metric] = Number(columns[offset + 1 + metricIndex] || 0);
    });
    INDEXES.forEach((metric) => {
      if (typeof row[metric] === "undefined") row[metric] = 0;
    });
    return row;
  });
}

function parseAnalyzeRows(payloadRows, dims, indexes) {
  return (payloadRows || [])
    .filter((row) => {
      const hasDimension = dims.some((dim) => String(row?.[dim.key] || "").trim());
      const hasAdvertiser = String(row?.advertiser_id || row?.advertiser_name || "").trim();
      return hasDimension || hasAdvertiser;
    })
    .map((row) => {
    const next = {};
    dims.forEach((dim) => {
      next[dim.key] = normalizeDimensionValue(dim.key, Object.prototype.hasOwnProperty.call(row, dim.key) ? row[dim.key] : "");
    });
    if (Object.prototype.hasOwnProperty.call(row, "optimizer_name")) {
      next.optimizer_name = normalizeDimensionValue("optimizer_name", row.optimizer_name);
    }
    next.advertiser_id = String(row.advertiser_id || "");
    next.advertiser_name = String(row.advertiser_name || "");
    indexes.forEach((metric) => {
      next[metric] = Number(row[metric] || 0);
    });
    INDEXES.forEach((metric) => {
      if (typeof next[metric] === "undefined") next[metric] = 0;
    });
    return next;
  });
}

function normalizeDimensionValue(key, value) {
  const text = String(value ?? "").trim();
  if (key === "is_rta") {
    const lower = text.toLowerCase();
    if (["1", "true", "yes", "y", "是"].includes(lower) || text === "是") return "是";
    if (["0", "false", "no", "n", "否"].includes(lower) || text === "否") return "否";
  }
  if (key === "platform") {
    const lower = text.toLowerCase();
    if (lower === "ios") return "iOS";
    if (lower === "android" || text === "安卓") return "安卓";
  }
  return text;
}

function dimensionSignature(row, dims, indexes) {
  return JSON.stringify([
    ...dims.map((dim) => String(row[dim.key] || "")),
    ...indexes.map((metric) => Number(row[metric] || 0))
  ]);
}

function mergeNameAndIdRows(nameRows, idRows, dims, indexes) {
  const idBuckets = new Map();
  (idRows || []).forEach((row) => {
    const key = dimensionSignature(row, dims, indexes);
    const bucket = idBuckets.get(key) || [];
    bucket.push(row);
    idBuckets.set(key, bucket);
  });

  return (nameRows || []).map((row) => {
    const key = dimensionSignature(row, dims, indexes);
    const bucket = idBuckets.get(key) || [];
    const matched = bucket.shift();
    if (bucket.length) idBuckets.set(key, bucket);
    else idBuckets.delete(key);
    return {
      ...row,
      advertiser_id: matched?.advertiser_id || ""
    };
  });
}

function parseError(output) {
  const text = String(output || "").trim();
  if (!text) return "M+ request failed";
  if (!text.startsWith("{")) return text;
  try {
    const payload = JSON.parse(text);
    return payload.message || payload.msg || text;
  } catch {
    return text;
  }
}

function isRetryableTransientMessage(message) {
  const text = String(message || "").toLowerCase();
  return [
    "timed out",
    "timeout",
    "etimedout",
    "time out",
    "请求频率超限",
    "rate limit",
    "too many requests",
    "429",
    "unexpected_eof_while_reading",
    "eof occurred",
    "connection reset",
    "econnreset",
    "ssl"
  ].some((fragment) => text.includes(fragment));
}

async function runWithTransientRetries(run) {
  let lastResult = null;
  for (let attempt = 1; attempt <= QUERY_TIMEOUT_RETRY_LIMIT; attempt += 1) {
    const result = await run();
    lastResult = { ...result, attempts: attempt, timeout_retries: attempt - 1 };
    if (result.code === 0 || !isRetryableTransientMessage(result.msg) || attempt === QUERY_TIMEOUT_RETRY_LIMIT) {
      return lastResult;
    }
    await sleep(QUERY_TIMEOUT_RETRY_DELAY_MS * attempt);
  }
  return lastResult || { code: -1, msg: "M+ request failed", data: [], attempts: QUERY_TIMEOUT_RETRY_LIMIT, timeout_retries: QUERY_TIMEOUT_RETRY_LIMIT - 1 };
}

async function queryNames(project, since, until, table, platform, deptNames = DEFAULT_MKT_DEPT_NAMES) {
  const indexes = CHANNEL_INDEXES[platform] || INDEXES;
  try {
    const { stdout } = await execFileAsync(MKT_PYTHON_EXE, buildCsvPythonArgs(project, since, until, table, platform, indexes, deptNames), {
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      windowsHide: true,
      maxBuffer: 80 * 1024 * 1024
    });
    return { code: 0, msg: "success", data: parseCsvRows(stdout, table.dims, indexes) };
  } catch (error) {
    return { code: -1, msg: parseError(error.stdout || error.stderr || error.message), data: [] };
  }
}

async function queryAnalyze(project, since, until, table, platform, deptNames = DEFAULT_MKT_DEPT_NAMES) {
  const indexes = CHANNEL_INDEXES[platform] || INDEXES;
  try {
    const { stdout } = await execFileAsync(MKT_PYTHON_EXE, ["-c", buildAnalyzeCode(project, since, until, table, platform, indexes, deptNames)], {
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      windowsHide: true,
      maxBuffer: 80 * 1024 * 1024
    });
    const payload = JSON.parse(String(stdout || "{}").trim() || "{}");
    return {
      code: Number(payload.code || 0),
      msg: payload.msg || "success",
      data: parseAnalyzeRows(payload.data, table.dims, indexes)
    };
  } catch (error) {
    return { code: -1, msg: parseError(error.stdout || error.stderr || error.message), data: [] };
  }
}

async function query(project, since, until, table, platform, deptNames = DEFAULT_MKT_DEPT_NAMES) {
  const indexes = CHANNEL_INDEXES[platform] || INDEXES;
  const response = await runWithTransientRetries(() => queryAnalyze(project, since, until, table, platform, deptNames));
  const attempts = Number(response.attempts || 1);
  const timeoutRetries = Number(response.timeout_retries || 0);
  if (response.code !== 0) return response;

  return {
    code: 0,
    msg: indexes.length === INDEXES.length ? "success" : `success (degraded indexes: ${indexes.join(",")})`,
    data: response.data,
    attempts,
    timeout_retries: timeoutRetries
  };
}

async function main() {
  const raw = readJson(inputPath);
  raw.mkt = raw.mkt || {};
  raw.mkt_request_debug = raw.mkt_request_debug || [];
  const { project, report_range: reportRange, compare_range: compareRange } = raw.inputs;
  const deptNames = resolveDeptNames(raw.inputs || {});

  const channels = channelFilter ? CHANNELS.filter((channel) => channel.key === channelFilter) : CHANNELS;
  if (!channels.length) throw new Error(`Unknown channel filter: ${channelFilter}`);

  const tasks = [];
  const periods = [
    { suffix: "report", since: reportRange.since, until: reportRange.until },
    { suffix: "compare", since: compareRange.since, until: compareRange.until }
  ];
  channels.forEach((channel) => {
    TABLES.forEach((table) => {
      periods.forEach((period) => {
        tasks.push({ channel, table, period });
      });
    });
  });

  const debugEntries = await mapWithConcurrency(tasks, MKT_FETCH_CONCURRENCY, async ({ channel, table, period }) => {
    const key = `${channel.key}_${table.suffix}_${period.suffix}`;
    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    const response = await query(project, period.since, period.until, table, channel.platform, deptNames);
    const finishedAt = new Date().toISOString();
    raw.mkt[key] = response;
    console.log(`${key}: code=${response.code}, rows=${response.data.length}, elapsed_ms=${Date.now() - startedAtMs}`);
    return {
      key,
      channel: channel.key,
      table: table.suffix,
      started_at: startedAt,
      finished_at: finishedAt,
      response
    };
  });

  raw.mkt_request_debug.push(...debugEntries.filter(Boolean));

  writeJson(inputPath, raw);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
