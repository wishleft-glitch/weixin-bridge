const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { MKT_PYTHON_EXE, MKT_SCRIPT_DIR, MKT_SCRIPT_PATH } = require("./mkt-env.js");

const DEFAULT_HOST = "https://oapi-mkt.netease.com";
const SHARK_ANALYZE_PATH = "/uapi/v1/shark/analyze/";
const SHARK_FIELDS = [
  "cost",
  "return_cost",
  "total_device",
  "rt_new_device",
  "total_pay_amount_1",
  "total_pay_amount_7",
  "total_retain_num_2"
];
const MIN_REQUEST_INTERVAL_MS = 220;
const RATE_LIMIT_CODE = 4429;
const MAX_RATE_LIMIT_RETRIES = 2;
const RATE_LIMIT_BACKOFF_MS = 1200;

const DEFAULT_MKT_DEPT_NAMES = splitList(process.env.MKT_DEPT_NAMES || process.env.MKT_DEPT_NAME || "");
const DEFAULT_SHARK_DEPTS = splitList(process.env.SHARK_DEPTS || process.env.SHARK_DEPT || "");
const MKT_SECTION_7_INDEXES = [
  "cost",
  "total_device",
  "total_pay_amount_1",
  "total_pay_amount_7",
  "rt_new_device",
  "retain_num_2"
];
const MKT_SECTION_7_BREAKDOWNS = ["STAT_GROUP_BY_PLATFORM", "STAT_GROUP_BY_ADVERTISER"];

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const value = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
    args[key] = value;
  }
  return args;
}

function required(args, key) {
  if (!args[key]) {
    throw new Error(`Missing required argument --${key}`);
  }
  return args[key];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postJson(url, token, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON response: ${text.slice(0, 200)}`);
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
  }
  return data;
}

function cleanSharkRows(payload) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  return rows.filter((row) => row && row.date !== "汇总");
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

function parseCsvLine(line) {
  const cells = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === "," && !inQuotes) {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }

  cells.push(current);
  return cells;
}

function normalizeMktRowsFromCsv(stdout) {
  const text = String(stdout || "").trim();
  if (!text) return [];
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  return lines.slice(1).map((line) => {
    const columns = parseCsvLine(line);
    return {
      platform: columns[0] || "",
      advertiser_name: columns[1] || "",
      cost: Number(columns[2] || 0),
      total_device: Number(columns[3] || 0),
      total_pay_amount_1: Number(columns[4] || 0),
      total_pay_amount_7: Number(columns[5] || 0),
      rt_new_device: Number(columns[6] || 0),
      retain_num_2: Number(columns[7] || 0)
    };
  });
}

function buildMktPythonArgs(project, since, until, deptNames = DEFAULT_MKT_DEPT_NAMES) {
  const argv = [
    MKT_SCRIPT_PATH,
    "--project",
    project,
    "--indexes",
    MKT_SECTION_7_INDEXES.join(","),
    "--platforms",
    "oe",
    "--since",
    since,
    "--until",
    until,
    "--breakdowns",
    MKT_SECTION_7_BREAKDOWNS.join(",")
  ];
  if (deptNames.length) {
    argv.push("--dept", deptNames.join(","));
  }

  const pythonCode = [
    "import sys, runpy",
    `sys.path.insert(0, r'${MKT_SCRIPT_DIR}')`,
    `sys.argv=${JSON.stringify(argv)}`,
    `runpy.run_path(r'${MKT_SCRIPT_PATH}', run_name='__main__')`
  ].join("; ");

  return ["-c", pythonCode];
}

function parseMktError(output) {
  const text = String(output || "").trim();
  if (!text) return "M+ request failed";
  if (!text.startsWith("{")) return text;
  try {
    const payload = JSON.parse(text);
    return payload.message || payload.msg || text;
  } catch (error) {
    return text;
  }
}

async function queryMktSection7(project, since, until, deptNames = DEFAULT_MKT_DEPT_NAMES) {
  try {
    const { stdout } = await execFileAsync(MKT_PYTHON_EXE, buildMktPythonArgs(project, since, until, deptNames), {
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      windowsHide: true,
      maxBuffer: 20 * 1024 * 1024
    });
    return {
      code: 0,
      msg: "success",
      data: normalizeMktRowsFromCsv(stdout)
    };
  } catch (error) {
    return {
      code: -1,
      msg: parseMktError(error.stdout || error.stderr || error.message),
      data: []
    };
  }
}

function shouldIncludeEffectBuyingChannel(channelName, allowedChannels = [], matchMode = "") {
  const normalizedChannel = String(channelName || "").trim();
  const normalizedChannels = (allowedChannels || []).map((item) => String(item || "").trim()).filter(Boolean);
  if (String(matchMode || "").trim() === "contains_effect") {
    return normalizedChannel.includes("(效果)");
  }
  if (normalizedChannels.length === 0) return true;
  return normalizedChannels.includes(normalizedChannel);
}

function splitList(value) {
  return String(value || "")
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function filterEffectBuyingRows(rows, allowedChannels = [], matchMode = "") {
  return (rows || []).filter((row) => {
    if (!Object.prototype.hasOwnProperty.call(row || {}, "channel")) return true;
    return shouldIncludeEffectBuyingChannel(row.channel, allowedChannels, matchMode);
  });
}

async function querySharkWithClientTypes(baseUrl, token, game, since, until, breakdowns = [], clientTypes = [], allowedChannels = [], matchMode = "", sharkDepts = DEFAULT_SHARK_DEPTS) {
  const normalizedClientTypes = clientTypes.filter(Boolean).map((item) => item);
  const normalizedSharkDepts = (sharkDepts || []).filter(Boolean).map((item) => String(item).trim()).filter(Boolean);
  const finalBreakdowns = [...breakdowns];
  if (normalizedClientTypes.length > 0 && !finalBreakdowns.includes("client_type")) {
    finalBreakdowns.push("client_type");
  }
  if (normalizedSharkDepts.length > 0 && !finalBreakdowns.includes("dept")) {
    finalBreakdowns.push("dept");
  }

  const payload = {
    game,
    since,
    until,
    fields: SHARK_FIELDS,
    breakdowns: finalBreakdowns
  };

  for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt += 1) {
    const result = await postJson(baseUrl + SHARK_ANALYZE_PATH, token, payload);
    if (result.code === RATE_LIMIT_CODE && attempt < MAX_RATE_LIMIT_RETRIES) {
      await sleep(RATE_LIMIT_BACKOFF_MS * (attempt + 1));
      continue;
    }

    const rows = filterEffectBuyingRows(cleanSharkRows(result), allowedChannels, matchMode)
      .filter((row) => {
        if (normalizedClientTypes.length === 0) return true;
        return normalizedClientTypes.includes(String(row.client_type || ""));
      })
      .filter((row) => {
        if (normalizedSharkDepts.length === 0) return true;
        return normalizedSharkDepts.includes(String(row.dept || "").trim());
      });
    return {
      code: result.code,
      msg: result.msg,
      attempts: attempt + 1,
      rate_limited_retries: attempt,
      data: rows
    };
  }

  return {
    code: RATE_LIMIT_CODE,
    msg: "请求频率超限",
    attempts: MAX_RATE_LIMIT_RETRIES + 1,
    rate_limited_retries: MAX_RATE_LIMIT_RETRIES,
    data: []
  };
}

async function runRateLimited(tasks, minIntervalMs = MIN_REQUEST_INTERVAL_MS) {
  const results = [];
  let lastStartedAt = 0;

  for (const task of tasks) {
    const now = Date.now();
    const waitMs = Math.max(0, minIntervalMs - (now - lastStartedAt));
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    lastStartedAt = Date.now();
    results.push(await task());
  }

  return results;
}

async function runNamedRequest(key, task) {
  const startedAt = new Date().toISOString();
  const response = await task();
  return {
    key,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    response
  };
}

function formatDateLabel(since, until) {
  if (since === until) return since.replace(/-/g, "/");
  return `${since.replace(/-/g, "/")}-${until.replace(/-/g, "/")}`;
}

function collectRateLimitSummary(requests) {
  return requests.reduce(
    (acc, item) => {
      const retries = Number(item.response?.rate_limited_retries || 0);
      acc.total_requests += 1;
      acc.total_retries += retries;
      if (retries > 0) acc.requests_with_retry += 1;
      if (item.response?.code === RATE_LIMIT_CODE) acc.final_rate_limited_requests += 1;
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

async function main() {
  const args = parseArgs(process.argv);
  const project = required(args, "project");
  const reportSince = required(args, "report-since");
  const reportUntil = required(args, "report-until");
  const compareSince = required(args, "compare-since");
  const compareUntil = required(args, "compare-until");
  const clientTypes = args["client-types"] ? args["client-types"].split(",").map((item) => item.trim()).filter(Boolean) : [];
  const effectBuyingChannels = args["effect-buying-channels"] ? args["effect-buying-channels"].split(",").map((item) => item.trim()).filter(Boolean) : [];
  const effectBuyingChannelMatchMode = String(args["effect-buying-channel-match"] || "").trim();
  const sharkDepts = args["shark-depts"] ? splitList(args["shark-depts"]) : DEFAULT_SHARK_DEPTS;
  const mktDeptNames = args["mkt-depts"] ? splitList(args["mkt-depts"]) : (args["mkt-dept"] ? splitList(args["mkt-dept"]) : DEFAULT_MKT_DEPT_NAMES);
  const outputPath = args.output || path.join(__dirname, "raw-live.json");
  const host = (process.env.MKT_HOST || DEFAULT_HOST).replace(/\/$/, "");
  const token = process.env.MKT_TOKEN;

  if (!token) {
    throw new Error("Missing MKT_TOKEN environment variable.");
  }

  const sharkBreakdownSets = {
    overall: [],
    category_3rd: ["category_3rd"],
    category_3rd_delivery_platform: ["category_3rd", "delivery_platform"],
    delivery_platform: ["delivery_platform"],
    channel: ["channel"],
    channel_platform: ["channel", "delivery_platform"],
    channel_ad_channel: ["channel", "ad_channel"],
    channel_platform_ad_channel: ["channel", "delivery_platform", "ad_channel"]
  };

  const sharkPlan = [
    () => runNamedRequest("overall_report", () => querySharkWithClientTypes(host, token, project, reportSince, reportUntil, sharkBreakdownSets.overall, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("overall_compare", () => querySharkWithClientTypes(host, token, project, compareSince, compareUntil, sharkBreakdownSets.overall, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("category_3rd_report", () => querySharkWithClientTypes(host, token, project, reportSince, reportUntil, sharkBreakdownSets.category_3rd, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("category_3rd_compare", () => querySharkWithClientTypes(host, token, project, compareSince, compareUntil, sharkBreakdownSets.category_3rd, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("category_3rd_delivery_platform_report", () => querySharkWithClientTypes(host, token, project, reportSince, reportUntil, sharkBreakdownSets.category_3rd_delivery_platform, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("category_3rd_delivery_platform_compare", () => querySharkWithClientTypes(host, token, project, compareSince, compareUntil, sharkBreakdownSets.category_3rd_delivery_platform, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("delivery_platform_report", () => querySharkWithClientTypes(host, token, project, reportSince, reportUntil, sharkBreakdownSets.delivery_platform, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("delivery_platform_compare", () => querySharkWithClientTypes(host, token, project, compareSince, compareUntil, sharkBreakdownSets.delivery_platform, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("channel_report", () => querySharkWithClientTypes(host, token, project, reportSince, reportUntil, sharkBreakdownSets.channel, clientTypes, effectBuyingChannels, effectBuyingChannelMatchMode, sharkDepts)),
    () => runNamedRequest("channel_compare", () => querySharkWithClientTypes(host, token, project, compareSince, compareUntil, sharkBreakdownSets.channel, clientTypes, effectBuyingChannels, effectBuyingChannelMatchMode, sharkDepts)),
    () => runNamedRequest("channel_platform_report", () => querySharkWithClientTypes(host, token, project, reportSince, reportUntil, sharkBreakdownSets.channel_platform, clientTypes, effectBuyingChannels, effectBuyingChannelMatchMode, sharkDepts)),
    () => runNamedRequest("channel_platform_compare", () => querySharkWithClientTypes(host, token, project, compareSince, compareUntil, sharkBreakdownSets.channel_platform, clientTypes, effectBuyingChannels, effectBuyingChannelMatchMode, sharkDepts)),
    () => runNamedRequest("channel_ad_channel_report", () => querySharkWithClientTypes(host, token, project, reportSince, reportUntil, sharkBreakdownSets.channel_ad_channel, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("channel_ad_channel_compare", () => querySharkWithClientTypes(host, token, project, compareSince, compareUntil, sharkBreakdownSets.channel_ad_channel, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("channel_platform_ad_channel_report", () => querySharkWithClientTypes(host, token, project, reportSince, reportUntil, sharkBreakdownSets.channel_platform_ad_channel, clientTypes, [], "", sharkDepts)),
    () => runNamedRequest("channel_platform_ad_channel_compare", () => querySharkWithClientTypes(host, token, project, compareSince, compareUntil, sharkBreakdownSets.channel_platform_ad_channel, clientTypes, [], "", sharkDepts))
  ];

  const sharkRequests = await runRateLimited(sharkPlan);
  const mktRequests = await runRateLimited(
    [
      () => runNamedRequest("oe_os_breakdown_report", () => queryMktSection7(project, reportSince, reportUntil, mktDeptNames)),
      () => runNamedRequest("oe_os_breakdown_compare", () => queryMktSection7(project, compareSince, compareUntil, mktDeptNames))
    ],
    MIN_REQUEST_INTERVAL_MS
  );

  const rateLimitSummary = collectRateLimitSummary(sharkRequests);

  const shark = Object.fromEntries(sharkRequests.map((item) => [item.key, item.response]));
  const mkt = Object.fromEntries(mktRequests.map((item) => [item.key, item.response]));

  const bundle = {
    source_format: "shark_raw_bundle",
    meta: {
      generated_at: new Date().toISOString(),
      request_rate_limit: {
        max_requests_per_second: 5,
        min_interval_ms: MIN_REQUEST_INTERVAL_MS,
        max_rate_limit_retries: MAX_RATE_LIMIT_RETRIES,
        retry_backoff_ms: RATE_LIMIT_BACKOFF_MS
      },
      request_summary: rateLimitSummary
    },
    inputs: {
      project,
      client_types: clientTypes,
      shark_depts: sharkDepts,
      effect_buying_channels: effectBuyingChannels,
      effect_buying_channel_match_mode: effectBuyingChannelMatchMode,
      mkt_dept_names: mktDeptNames,
      mkt_dept_name: mktDeptNames.join(","),
      report_range: {
        since: reportSince,
        until: reportUntil,
        label: formatDateLabel(reportSince, reportUntil)
      },
      compare_range: {
        since: compareSince,
        until: compareUntil,
        label: formatDateLabel(compareSince, compareUntil)
      }
    },
    request_debug: sharkRequests,
    mkt_request_debug: mktRequests,
    shark,
    mkt
  };

  fs.writeFileSync(outputPath, JSON.stringify(bundle, null, 2) + "\n", "utf8");
  console.log(`Saved Shark raw bundle to ${outputPath}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
