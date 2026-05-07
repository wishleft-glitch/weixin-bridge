const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");
const { runSharedMaterialAnalyzeRows, shouldApplyLiveFilter } = require("./shared-material-analyze.js");
const { MKT_PYTHON_EXE, MKT_ANALYZE_DIR } = require("./mkt-env.js");
const DEFAULT_MKT_DEPT_NAMES = splitList(process.env.MKT_DEPT_NAMES || process.env.MKT_DEPT_NAME || "");

const reportPath = process.argv[2] || path.join(__dirname, "generated-live-app-report.json");
const CACHE_DIR = path.join(__dirname, ".cache", "material-top-table");
const TODAY_CACHE_TTL_MS = 10 * 60 * 1000;
const HISTORICAL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MATERIAL_DETAIL_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MATERIAL_DETAIL_FETCH_CONCURRENCY = Math.max(1, Number(process.env.MATERIAL_DETAIL_FETCH_CONCURRENCY || 1) || 1);

const COLUMN_TITLES = [
  "投放日期",
  "素材名称",
  "消耗",
  "转化数",
  "转化成本",
  "ROI-1",
  "ROI-7",
  "LTV-1",
  "LTV-7",
  "新增率",
  "次留率"
];

const TAG_TABLE_COLUMNS = [
  "投放日期",
  "一级标签",
  "二级标签",
  "三级标签",
  "消耗",
  "消耗占比",
  "转化数",
  "转化成本",
  "ROI-1",
  "ROI-7",
  "LTV-1",
  "LTV-7",
  "新增率",
  "次留率"
];

const TAG_TOP_MATERIAL_COLUMNS = [
  "素材名称",
  "消耗",
  "消耗占比",
  "转化数",
  "转化成本",
  "ROI-1",
  "ROI-7",
  "LTV-1",
  "LTV-7",
  "新增率",
  "次留率"
];

const MATERIAL_SUMMARY_ROW_LABELS = {
  oe_top_homepage_carousel_materials: "\u6296\u97f3\u4e3b\u9875\u56fe\u6587",
  oe_top_homepage_video_materials: "\u6296\u97f3\u4e3b\u9875\u89c6\u9891",
  oe_regular_video_analysis: "\u89c6\u9891",
  tx_regular_video_analysis: "\u89c6\u9891",
  ks_regular_video_analysis: "\u89c6\u9891",
  bilibili_submission_materials: "B\u7ad9\u7a3f\u4ef6",
  bilibili_image_materials: "\u56fe\u7247",
  bilibili_video_materials: "\u89c6\u9891",
  tapad_image_materials: "\u56fe\u7247",
  tapad_video_materials: "\u89c6\u9891"
};

const TABLE_CONFIGS = [
  {
    section_id: "oe_top_homepage_carousel_materials",
    section_type: "material_link_table",
    channel: "oe",
    summary_row_label: "抖音主页图文",
    material_type: "抖音主页图文",
    attribute_material_type: "oe_native_carousel",
    title: "2 抖音主页图文",
    overview_title: "2.1 素材概览",
    child_title: "2.2 抖音主页图文消耗Top10",
    potential_title: "2.3 潜力素材"
  },
  {
    section_id: "oe_top_homepage_video_materials",
    section_type: "material_link_table",
    channel: "oe",
    summary_row_label: "抖音主页视频",
    material_type: "抖音主页视频",
    attribute_material_type: "douyin_video",
    title: "4 抖音主页视频",
    overview_title: "4.1 素材概览",
    child_title: "4.2 抖音主页视频消耗Top10",
    potential_title: "4.3 潜力素材"
  },
  {
    section_id: "oe_regular_video_analysis",
    section_type: "regular_video_analysis",
    channel: "oe",
    summary_row_label: "视频",
    material_type: "视频",
    attribute_material_type: "video",
    title: "5 常规视频",
    overview_title: "5.1 素材概览",
    child_title: "5.2 常规视频素材消耗Top10",
    potential_title: "5.3 潜力素材",
    tag_analysis_title: "5.4 素材标签分析"
  },
  {
    section_id: "tx_regular_video_analysis",
    section_type: "regular_video_analysis",
    channel: "tx",
    summary_row_label: "视频",
    material_type: "视频",
    attribute_material_type: "video",
    title: "2 常规视频",
    overview_title: "2.1 素材概览",
    child_title: "2.2 常规视频素材消耗Top10",
    potential_title: "2.3 潜力素材",
    tag_analysis_title: "2.4 素材标签分析"
  },
  {
    section_id: "ks_regular_video_analysis",
    section_type: "regular_video_analysis",
    channel: "ks",
    summary_row_label: "视频",
    material_type: "视频",
    attribute_material_type: "video",
    title: "2 常规视频",
    overview_title: "2.1 素材概览",
    child_title: "2.2 常规视频素材消耗Top10",
    potential_title: "2.3 潜力素材",
    tag_analysis_title: "2.4 素材标签分析"
  },
  {
    section_id: "bilibili_submission_materials",
    section_type: "material_link_table",
    channel: "bilibili",
    summary_row_label: "B站稿件",
    material_type: "B站稿件",
    attribute_material_type: "bilibili_video",
    title: "2 B站稿件",
    overview_title: "2.1 素材概览",
    child_title: "2.2 B站稿件消耗Top10",
    potential_title: "2.3 潜力素材"
  },
  {
    section_id: "bilibili_image_materials",
    section_type: "material_link_table",
    channel: "bilibili",
    summary_row_label: "图片",
    material_type: "图片",
    attribute_material_type: "image",
    title: "3 图片",
    overview_title: "3.1 素材概览",
    child_title: "3.2 图片消耗Top10",
    potential_title: "3.3 潜力素材"
  },
  {
    section_id: "bilibili_video_materials",
    section_type: "material_link_table",
    channel: "bilibili",
    summary_row_label: "视频",
    material_type: "视频",
    attribute_material_type: "video",
    title: "4 视频",
    overview_title: "4.1 素材概览",
    child_title: "4.2 视频消耗Top10",
    potential_title: "4.3 潜力素材"
  },
  {
    section_id: "tapad_image_materials",
    section_type: "material_link_table",
    channel: "tapad",
    summary_row_label: "图片",
    material_type: "图片",
    attribute_material_type: "image",
    title: "2 图片",
    overview_title: "2.1 素材概览",
    child_title: "2.2 图片消耗Top10",
    potential_title: "2.3 潜力素材"
  },
  {
    section_id: "tapad_video_materials",
    section_type: "material_link_table",
    channel: "tapad",
    summary_row_label: "视频",
    material_type: "视频",
    attribute_material_type: "video",
    title: "3 视频",
    overview_title: "3.1 素材概览",
    child_title: "3.2 视频消耗Top10",
    potential_title: "3.3 潜力素材"
  }
];

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, "utf8"));
const writeJson = (filePath, value) => fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function splitList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
  return String(value || "").split(/[,，]/).map((item) => item.trim()).filter(Boolean);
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

function formatCost(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  if (Math.abs(value) >= 20000) return `${(value / 10000).toFixed(1)}万`;
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

function formatCount(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  return Math.abs(value) >= 10000
    ? `${(value / 10000).toFixed(1)}万`
    : new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

function formatNumber(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "-";
  return Number(value).toFixed(digits);
}

function formatPercent(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${(value * 100).toFixed(digits)}%`;
}

function formatSignedPercent(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(digits)}%`;
}

function safeDivide(a, b) {
  return b ? a / b : null;
}

function isLiveAdvertiser(name) {
  const text = String(name || "");
  return ["直播", "鐩存挱", "直锟", "ֱ"].some((fragment) => text.includes(fragment));
}

function buildAdvertiserNameMap(raw, channelKey) {
  const map = new Map();
  if (!raw?.mkt || !channelKey) return map;
  const prefix = `${channelKey}_`;
  Object.entries(raw.mkt).forEach(([key, payload]) => {
    if (!key.startsWith(prefix)) return;
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    rows.forEach((row) => {
      const advertiserId = String(row?.advertiser_id || "").trim();
      const advertiserName = String(row?.advertiser_name || "").trim();
      if (advertiserId && advertiserName && !map.has(advertiserId)) {
        map.set(advertiserId, advertiserName);
      }
    });
  });
  return map;
}

function ratioChange(current, previous) {
  if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return (current - previous) / previous;
}

async function runAnalyzeRows(project, since, until, channelKey = "oe") {
  return runSharedMaterialAnalyzeRows(project, since, until, {}, channelKey);
}

async function runMaterialAttributeRowsByIds(project, materialIds, channelKey = "") {
  const uniqueIds = [...new Set((materialIds || []).map((id) => String(id || "").trim()).filter(Boolean))];
  if (!uniqueIds.length) return [];

  const cachedRows = [];
  const missingIds = [];
  uniqueIds.forEach((id) => {
    const cached = loadCache("material-detail", { project, id }, MATERIAL_DETAIL_CACHE_TTL_MS);
    if (cached) cachedRows.push(cached);
    else missingIds.push(id);
  });

  if (missingIds.length) {
    const chunkSize = 30;
    const chunks = [];
    for (let index = 0; index < missingIds.length; index += chunkSize) {
      chunks.push(missingIds.slice(index, index + chunkSize));
    }

    const chunkRows = await mapWithConcurrency(chunks, MATERIAL_DETAIL_FETCH_CONCURRENCY, async (idChunk) => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const code = [
          "import sys, json",
          `sys.path.insert(0, r'${MKT_ANALYZE_DIR}')`,
          "from common import request",
          `project = ${JSON.stringify(project)}`,
          `ids = ${JSON.stringify(idChunk)}`,
          `dept_names = ${JSON.stringify(DEFAULT_MKT_DEPT_NAMES)}`,
        "params = {'game': project, 'keyword_type': 'id', 'keyword': '|'.join(ids), 'fields': ['name', 'url', 'tags', 'labels', 'material_type']}",
          `channel_key = ${JSON.stringify(String(channelKey || "").trim())}`,
          "if dept_names:",
          "    params['dept_names'] = dept_names",
          "if channel_key:",
          "    params['data_sources'] = [channel_key]",
          "resp = request('uapi/v1/material/list', params)",
          "items = resp.get('data') or []",
          "mapped = {}",
          "for item in items:",
          "    item_id = str(item.get('id') or '').strip()",
          "    if not item_id:",
          "        continue",
        "    labels = item.get('labels') or item.get('tags') or []",
          "    tags = [[str(label.get('category_name') or '').strip(), str(label.get('parent_name') or '').strip(), str(label.get('name') or '').strip()] for label in labels]",
          "    mapped[item_id] = {'id': item_id, 'name': str(item.get('name') or '').strip(), 'url': str(item.get('url') or '').strip(), 'tags': tags, 'material_type': str(item.get('material_type') or '').strip()}",
          "rows = [mapped.get(str(mid), {'id': str(mid), 'name': '', 'url': '', 'tags': [], 'material_type': ''}) for mid in ids]",
          "print(json.dumps(rows, ensure_ascii=False))"
        ].join("\n");

        try {
          const { stdout } = await execFileAsync(
            MKT_PYTHON_EXE,
            ["-c", code],
            { env: { ...process.env, PYTHONIOENCODING: "utf-8" }, windowsHide: true, timeout: 300000, maxBuffer: 160 * 1024 * 1024 }
          );
          const fetched = JSON.parse(String(stdout || "[]").trim() || "[]");
          return Array.isArray(fetched) ? fetched : [];
        } catch (error) {
          if (attempt === 2) {
            console.warn(`material-detail degraded: ids=${idChunk.length} reason=${`${error.stdout || ""}${error.stderr || ""}${error.message || ""}`.trim().slice(0, 300)}`);
            return idChunk.map((id) => ({ id: String(id), name: "", url: "", tags: [], material_type: "" }));
          }
          await sleep(1500 * (attempt + 1));
        }
      }
      return [];
    });

    chunkRows.flat().forEach((row) => {
      saveCache("material-detail", { project, id: String(row.id || "").trim() }, row);
      cachedRows.push(row);
    });
  }

  return cachedRows.filter((row) => row && String(row.id || "").trim());
}

async function runMaterialAttributeRows(project, since, until, materialTypeCode, channelKey = "oe") {
  const deptNames = DEFAULT_MKT_DEPT_NAMES;
  const cachePayload = { project, since, until, materialTypeCode, channelKey, deptNames };
  const cached = loadCache("material-attribute-scan", cachePayload, ttlForRange(since, until));
  if (cached) return cached;
  const code = [
    "import sys, json",
    `sys.path.insert(0, r'${MKT_ANALYZE_DIR}')`,
    "from common import request",
    `params = ${JSON.stringify({
      game: project,
      since,
      until,
      fields: ["name", "url", "tags", "labels", "material_type"],
      material_type: [materialTypeCode],
      data_sources: [channelKey],
      ...(deptNames.length ? { dept_names: deptNames } : {})
    })}`,
    "resp = request('uapi/v1/material/list', params)",
    "items = resp.get('data') or []",
    "rows = []",
    "for item in items:\n    labels = item.get('labels') or item.get('tags') or []\n    tags = [[str(label.get('category_name') or '').strip(), str(label.get('parent_name') or '').strip(), str(label.get('name') or '').strip()] for label in labels]\n    rows.append({'id': str(item.get('id') or '').strip(), 'name': str(item.get('name') or '').strip(), 'url': str(item.get('url') or '').strip(), 'tags': tags, 'material_type': str(item.get('material_type') or '').strip()})",
    "print(json.dumps(rows, ensure_ascii=False))"
  ].join("\n");

  try {
    const { stdout } = await execFileAsync(
      MKT_PYTHON_EXE,
      ["-c", code],
      { env: { ...process.env, PYTHONIOENCODING: "utf-8" }, windowsHide: true, timeout: 180000, maxBuffer: 160 * 1024 * 1024 }
    );

    const payload = JSON.parse(String(stdout || "[]").trim() || "[]");
    const rows = Array.isArray(payload) ? payload : [];
    saveCache("material-attribute-scan", cachePayload, rows);
    return rows;
  } catch (error) {
    const message = `${error.stdout || ""}${error.stderr || ""}${error.message || ""}`;
    console.warn(`material-attribute-scan degraded: channel=${channelKey} type=${materialTypeCode} reason=${message.trim().slice(0, 300)}`);
    saveCache("material-attribute-scan", cachePayload, []);
    return [];
  }
}

async function loadRegularVideoAttributeRows(project, since, until, config, rows, potentialCandidates) {
  const scannedRows = await runMaterialAttributeRows(
    project,
    since,
    until,
    config.attribute_material_type || config.material_type,
    config.channel
  );
  if (Array.isArray(scannedRows) && scannedRows.length > 0) return scannedRows;

  // Fallback: scan-by-type may time out for large buckets, so fetch only the
  // materials that actually appear in the current report payload.
  return runMaterialAttributeRowsByIds(
    project,
    [...rows, ...potentialCandidates].map((row) => row.material_id),
    config.channel
  );
}

function buildAllowedMaterialIdSet(attributeRows, config) {
  const expectedCode = String(config.attribute_material_type || "").trim();
  const expectedLabel = String(config.material_type || "").trim();
  const ids = new Set();
  (attributeRows || []).forEach((row) => {
    const id = String(row?.id || "").trim();
    if (!id) return;
    const materialType = String(row?.material_type || "").trim();
    if (!expectedCode && !expectedLabel) {
      ids.add(id);
      return;
    }
    if (materialType === expectedCode || materialType === expectedLabel) {
      ids.add(id);
    }
  });
  return ids;
}

async function loadMaterialAttributesForConfig(project, since, until, config, candidateRows) {
  const scannedRows = await runMaterialAttributeRows(
    project,
    since,
    until,
    config.attribute_material_type || config.material_type,
    config.channel
  );

  if (Array.isArray(scannedRows) && scannedRows.length > 0) {
    return {
      attributeRows: scannedRows,
      allowedIds: new Set(scannedRows.map((row) => String(row?.id || "").trim()).filter(Boolean))
    };
  }

  const fallbackRows = await runMaterialAttributeRowsByIds(
    project,
    (candidateRows || []).map((row) => row.material_id),
    config.channel
  );

  return {
    attributeRows: fallbackRows,
    allowedIds: buildAllowedMaterialIdSet(fallbackRows, config)
  };
}

function normalizeRows(rows) {
  return rows
    .map((row) => ({
      material_id: String(row.material_id || "").trim(),
      material_name: String(row.material_name || "").trim(),
      material_type: String(row.material_type || "").trim(),
      advertiser_id: String(row.advertiser_id || "").trim(),
      advertiser_name: String(row.advertiser_name || "").trim(),
      cost: Number(row.cost || 0),
      total_device: Number(row.total_device || 0),
      total_pay_amount_1: Number(row.total_pay_amount_1 || 0),
      total_pay_amount_7: Number(row.total_pay_amount_7 || 0),
      rt_new_device: Number(row.rt_new_device || 0),
      retain_num_2: Number(row.total_retain_num_2 || 0)
    }))
    .filter((row) => row.material_id && row.material_name && row.material_name !== "汇总");
}

function attachAdvertiserNames(rows, advertiserNameMap) {
  return (rows || []).map((row) => ({
    ...row,
    advertiser_name: row.advertiser_name || advertiserNameMap?.get(String(row.advertiser_id || "").trim()) || ""
  }));
}

function excludeLiveAdvertiserRows(rows, channelKey) {
  if (!shouldApplyLiveFilter(channelKey)) return rows || [];
  return (rows || []).filter((row) => !isLiveAdvertiser(row.advertiser_name));
}

function mergeRowsByMaterial(rows) {
  const merged = new Map();
  (rows || []).forEach((row) => {
    const key = String(row.material_id || row.material_name || "").trim();
    if (!key) return;
    const current = merged.get(key) || {
      material_id: String(row.material_id || "").trim(),
      material_name: String(row.material_name || "").trim(),
      cost: 0,
      total_device: 0,
      total_pay_amount_1: 0,
      total_pay_amount_7: 0,
      rt_new_device: 0,
      retain_num_2: 0
    };
    current.material_id = current.material_id || String(row.material_id || "").trim();
    current.material_name = current.material_name || String(row.material_name || "").trim();
    current.cost += Number(row.cost || 0);
    current.total_device += Number(row.total_device || 0);
    current.total_pay_amount_1 += Number(row.total_pay_amount_1 || 0);
    current.total_pay_amount_7 += Number(row.total_pay_amount_7 || 0);
    current.rt_new_device += Number(row.rt_new_device || 0);
    current.retain_num_2 += Number(row.retain_num_2 || 0);
    merged.set(key, current);
  });
  return [...merged.values()];
}

async function fetchMaterialUrl(project, materialId) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const { stdout } = await execFileAsync(
        MKT_PYTHON_EXE,
        [
          MATERIAL_QUERY_SCRIPT,
          "--project",
          project,
          "--keyword_attr",
          "id",
          "--keyword",
          String(materialId),
          "--fields",
          "name,url"
        ],
        { env: { ...process.env, PYTHONIOENCODING: "utf-8" }, windowsHide: true, timeout: 60000, maxBuffer: 8 * 1024 * 1024 }
      );

      const lines = String(stdout || "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      const dataLine = lines[1];
      const lastComma = dataLine.lastIndexOf(",");
      if (lastComma === -1) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      const url = dataLine.slice(lastComma + 1).trim();
      if (url) return url;
      await sleep(1500 * (attempt + 1));
    } catch (error) {
      const message = `${error.stderr || ""}${error.stdout || ""}${error.message || ""}`;
      if ((message.includes("请求频率超限") || message.includes("查询数据为空")) && attempt < 5) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      return "";
    }
  }
  return "";
}

async function fetchMaterialUrls(project, rows) {
  const uniqueIds = [...new Set((rows || []).map((row) => String(row.material_id || "").trim()).filter(Boolean))];
  const pairs = await mapWithConcurrency(uniqueIds, MATERIAL_URL_FETCH_CONCURRENCY, async (materialId) => {
    const url = await fetchMaterialUrl(project, materialId);
    if (MATERIAL_URL_FETCH_DELAY_MS > 0) await sleep(MATERIAL_URL_FETCH_DELAY_MS);
    return [materialId, url];
  });
  return new Map(pairs);
}

function buildDisplayRow(row, urlMap) {
  return {
    period_label: "统计期",
    material_name: row.material_name,
    material_url: urlMap.get(row.material_id) || "",
    cost: formatCost(row.cost),
    total_device: formatCount(row.total_device),
    cpa: formatNumber(safeDivide(row.cost, row.total_device), 1),
    roi1: formatPercent(safeDivide(row.total_pay_amount_1, row.cost), 1),
    roi7: formatPercent(safeDivide(row.total_pay_amount_7, row.cost), 1),
    ltv1: formatNumber(safeDivide(row.total_pay_amount_1, row.total_device), 1),
    ltv7: formatNumber(safeDivide(row.total_pay_amount_7, row.total_device), 1),
    new_rate: formatPercent(safeDivide(row.rt_new_device, row.total_device), 1),
    retain2_rate: formatPercent(safeDivide(row.retain_num_2, row.total_device), 1)
  };
}

function buildMetricsFromRow(row) {
  return {
    total_device: Number(row.total_device || 0),
    cpa: safeDivide(row.cost, row.total_device),
    roi1: safeDivide(row.total_pay_amount_1, row.cost),
    roi7: safeDivide(row.total_pay_amount_7, row.cost),
    ltv1: safeDivide(row.total_pay_amount_1, row.total_device),
    ltv7: safeDivide(row.total_pay_amount_7, row.total_device),
    new_rate: safeDivide(row.rt_new_device, row.total_device),
    retain2_rate: safeDivide(row.retain_num_2, row.total_device)
  };
}

function buildPotentialDisplayRow(row, compareCost, urlMap) {
  const metrics = buildMetricsFromRow(row);
  return {
    material_name: row.material_name,
    material_url: urlMap.get(row.material_id) || "",
    cost: formatCost(row.cost),
    report_cost: formatCost(row.cost),
    compare_cost: formatCost(compareCost),
    cost_diff: formatCost(row.cost - compareCost),
    total_device: formatCount(metrics.total_device),
    cpa: formatNumber(metrics.cpa, 1),
    roi1: formatPercent(metrics.roi1, 1),
    roi7: formatPercent(metrics.roi7, 1),
    ltv1: formatNumber(metrics.ltv1, 1),
    ltv7: formatNumber(metrics.ltv7, 1),
    new_rate: formatPercent(metrics.new_rate, 1),
    retain2_rate: formatPercent(metrics.retain2_rate, 1)
  };
}

function materialKey(row) {
  return row.material_id || row.material_name;
}

function buildCompareCostMap(rows) {
  const map = new Map();
  rows.forEach((row) => {
    const key = materialKey(row);
    map.set(key, (map.get(key) || 0) + Number(row.cost || 0));
  });
  return map;
}

function buildPotentialTable(config, reportRows, compareRows, urlMap) {
  const reportMetrics = summarizeRows(reportRows);
  const avgRoi1 = reportMetrics.roi1;
  const compareCostMap = buildCompareCostMap(compareRows);
  const candidates = reportRows
    .map((row) => ({
      row,
      compareCost: compareCostMap.get(materialKey(row)) || 0,
      roi1: safeDivide(row.total_pay_amount_1, row.cost)
    }))
    .filter((item) => item.row.cost > 0 && item.roi1 != null && avgRoi1 != null && item.roi1 > avgRoi1)
    .sort((a, b) => b.row.cost - a.row.cost);
  const rows = candidates.slice(0, 10);
  const ruleNote = `\u7b5b\u9009\u89c4\u5219\uff1a\u7edf\u8ba1\u671f ROI-1 \u9ad8\u4e8e\u672c\u7d20\u6750\u7c7b\u578b\u5747\u503c ${formatPercent(avgRoi1, 1)}\uff0c\u6309\u7edf\u8ba1\u671f\u6d88\u8017\u5012\u5e8f\u53d6\u524d 10\uff1b\u5f53\u524d\u7b26\u5408\u6761\u4ef6\u7d20\u6750 ${candidates.length} \u6761\u3002`;

  return {
    title: config.potential_title,
    meta: "",
    note: ruleNote,
    columns: ["\u7d20\u6750\u540d\u79f0", "\u6d88\u8017", "\u8f6c\u5316\u6570", "\u8f6c\u5316\u6210\u672c", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "\u65b0\u589e\u7387", "\u6b21\u7559\u7387"],
    rows: rows.map((item) => buildPotentialDisplayRow(item.row, item.compareCost, urlMap))
  };
}

/*
function buildPotentialTableLegacy(config, reportRows, compareRows, urlMap) {
  const reportMetrics = summarizeRows(reportRows);
  const avgRoi1 = reportMetrics.roi1;
  const compareCostMap = buildCompareCostMap(compareRows);
  const candidates = reportRows
    .map((row) => ({
      row,
      compareCost: compareCostMap.get(materialKey(row)) || 0,
      roi1: safeDivide(row.total_pay_amount_1, row.cost)
    }))
    .filter((item) => item.row.cost > 0 && item.roi1 != null && avgRoi1 != null && item.roi1 > avgRoi1)
    .sort((a, b) => b.row.cost - a.row.cost);
  const rows = candidates.slice(0, 10);
  const ruleNote = `筛选规则：统计期 ROI-1 高于本素材类型均值 ${formatPercent(avgRoi1, 1)}，按统计期消耗倒序取前 10；当前符合条件素材 ${candidates.length} 条。`;

  return {
    title: config.potential_title,
    meta: `筛选统计期 ROI-1 高于本素材类型均值 ${formatPercent(avgRoi1, 1)}，按统计期消耗倒序`,
    columns: ["素材名称", "统计期消耗", "对比期消耗", "消耗差", "转化数", "转化成本", "ROI-1", "ROI-7", "LTV-1", "LTV-7", "新增率", "次留率"],
    rows: rows.map((item) => buildPotentialDisplayRow(item.row, item.compareCost, urlMap))
  };
}

*/
function buildTagDisplayRow(periodLabel, level1Name, level2Name, level3Name, row, groupCost) {
  const cost = Number(row?.cost || 0);
  const totalDevice = Number(row?.total_device || 0);
  const rtNewDevice = Number(row?.rt_new_device || 0);
  const retainNum2 = Number(row?.retain_num_2 || 0);
  return [
    periodLabel,
    level1Name || "",
    level2Name || "",
    level3Name || "",
    formatCost(cost),
    formatPercent(safeDivide(cost, groupCost), 1),
    formatCount(totalDevice),
    formatNumber(Number(row?.total_rt_cpr ?? safeDivide(cost, totalDevice)), 1),
    formatPercent(Number(row?.total_roi_1), 1),
    formatPercent(Number(row?.total_roi_7), 1),
    formatNumber(Number(row?.total_ltv_1), 1),
    formatNumber(Number(row?.total_ltv_7), 1),
    formatPercent(safeDivide(rtNewDevice, totalDevice), 1),
    formatPercent(safeDivide(retainNum2, totalDevice), 1)
  ];
}

function buildTagAnalysisTable(labelRows) {
  const periodLabel = "统计期";
  const groups = (labelRows || [])
    .map((level1) => {
      const level1Name = String(level1?.category_name || "").trim();
      if (!level1Name || level1Name === "\u672a\u5206\u7c7b") return null;
      const groupCost = Number(level1?.cost || 0);
      const rows = [];
      rows.push(buildTagDisplayRow(periodLabel, level1Name, "", "", level1, groupCost));

      const level2Rows = (level1?.children || [])
        .slice()
        .sort((a, b) => Number(b?.cost || 0) - Number(a?.cost || 0));
      level2Rows.forEach((level2) => {
        const level2Name = String(level2?.parent_name || "").trim();
        rows.push(buildTagDisplayRow(periodLabel, level1Name, level2Name, "", level2, groupCost));
        (level2?.children || [])
          .slice()
          .sort((a, b) => Number(b?.cost || 0) - Number(a?.cost || 0))
          .forEach((level3) => {
            const level3Name = String(level3?.name || "").trim();
            rows.push(buildTagDisplayRow(periodLabel, level1Name, level2Name, level3Name, level3, groupCost));
          });
      });

      return {
        title: level1Name || "未分类",
        rows
      };
    })
    .filter((group) => group && group.rows.length > 0);

  return {
    title: "5.4 素材标签分析",
    columns: TAG_TABLE_COLUMNS,
    groups
  };
}

function makeTagTopTableId(index) {
  return `regular_video_tag_top_${index}`;
}

function buildAttributeMaps(attributeRows) {
  const byId = new Map();
  const byName = new Map();
  (attributeRows || []).forEach((row) => {
    if (row.id) byId.set(String(row.id), row);
    if (row.name) byName.set(String(row.name), row);
  });
  return { byId, byName };
}

function createTagAggregateNode(level1Name = "", level2Name = "", level3Name = "") {
  return {
    category_name: level1Name,
    parent_name: level2Name,
    name: level3Name,
    cost: 0,
    total_device: 0,
    total_pay_amount_1: 0,
    total_pay_amount_7: 0,
    rt_new_device: 0,
    retain_num_2: 0,
    children: []
  };
}

function addMetricsToTagNode(node, row) {
  node.cost += Number(row.cost || 0);
  node.total_device += Number(row.total_device || 0);
  node.total_pay_amount_1 += Number(row.total_pay_amount_1 || 0);
  node.total_pay_amount_7 += Number(row.total_pay_amount_7 || 0);
  node.rt_new_device += Number(row.rt_new_device || 0);
  node.retain_num_2 += Number(row.retain_num_2 || 0);
}

function finalizeTagNodeMetrics(node) {
  node.total_rt_cpr = safeDivide(node.cost, node.total_device);
  node.total_roi_1 = safeDivide(node.total_pay_amount_1, node.cost);
  node.total_roi_7 = safeDivide(node.total_pay_amount_7, node.cost);
  node.total_ltv_1 = safeDivide(node.total_pay_amount_1, node.total_device);
  node.total_ltv_7 = safeDivide(node.total_pay_amount_7, node.total_device);
  node.children = (node.children || []).map((child) => finalizeTagNodeMetrics(child));
  return node;
}

function buildTagAnalysisRowsFromMaterials(reportRows, attributeRows) {
  const attrMaps = buildAttributeMaps(attributeRows);
  const level1Map = new Map();

  (reportRows || []).forEach((row) => {
    if (!(Number(row.cost || 0) > 0)) return;
    const attr = getMaterialAttr(row, attrMaps);
    if (!attr || !Array.isArray(attr.tags)) return;
    const uniqueTags = new Set(
      attr.tags
        .map((tag) => [String(tag?.[0] || "").trim(), String(tag?.[1] || "").trim(), String(tag?.[2] || "").trim()].join("\u0001"))
        .filter((key) => key && !key.startsWith("未分类"))
    );

    uniqueTags.forEach((tagKey) => {
      const [level1Name, level2Name, level3Name] = tagKey.split("\u0001");
      if (!level1Name) return;
      let level1Node = level1Map.get(level1Name);
      if (!level1Node) {
        level1Node = createTagAggregateNode(level1Name, "", "");
        level1Map.set(level1Name, level1Node);
      }
      addMetricsToTagNode(level1Node, row);

      if (!level2Name) return;
      let level2Node = level1Node.children.find((item) => item.parent_name === level2Name);
      if (!level2Node) {
        level2Node = createTagAggregateNode(level1Name, level2Name, "");
        level1Node.children.push(level2Node);
      }
      addMetricsToTagNode(level2Node, row);

      if (!level3Name) return;
      let level3Node = level2Node.children.find((item) => item.name === level3Name);
      if (!level3Node) {
        level3Node = createTagAggregateNode(level1Name, level2Name, level3Name);
        level2Node.children.push(level3Node);
      }
      addMetricsToTagNode(level3Node, row);
    });
  });

  return [...level1Map.values()]
    .sort((a, b) => b.cost - a.cost)
    .map((node) => finalizeTagNodeMetrics(node));
}

function getMaterialAttr(row, attrMaps) {
  return attrMaps.byId.get(String(row.material_id || "")) || attrMaps.byName.get(String(row.material_name || "")) || null;
}

function materialHasTagPath(attr, pathParts) {
  if (!attr || !Array.isArray(attr.tags)) return false;
  return attr.tags.some((tag) => pathParts.every((part, index) => !part || String(tag[index] || "") === part));
}

function buildUrlMapFromAttributes(rows, attributeRows) {
  const attrMaps = buildAttributeMaps(attributeRows);
  return new Map((rows || []).map((row) => {
    const attr = getMaterialAttr(row, attrMaps);
    return [row.material_id, attr?.url || ""];
  }));
}

function buildTagPathEntries(labelRows) {
  const entries = [];
  (labelRows || []).forEach((level1) => {
    const level1Name = String(level1?.category_name || "").trim();
    if (!level1Name || level1Name === "\u672a\u5206\u7c7b") return;
    entries.push({ path: level1Name, parts: [level1Name], title: level1Name });
    (level1.children || []).forEach((level2) => {
      const level2Name = String(level2?.parent_name || "").trim();
      if (!level2Name) return;
      entries.push({ path: `${level1Name}/${level2Name}`, parts: [level1Name, level2Name], title: `${level1Name} / ${level2Name}` });
      (level2.children || []).forEach((level3) => {
        const level3Name = String(level3?.name || "").trim();
        if (!level3Name) return;
        entries.push({ path: `${level1Name}/${level2Name}/${level3Name}`, parts: [level1Name, level2Name, level3Name], title: `${level1Name} / ${level2Name} / ${level3Name}` });
      });
    });
  });
  return entries;
}

function buildTagTopMaterialTables(labelRows, reportRows, attributeRows) {
  const attrMaps = buildAttributeMaps(attributeRows);
  const linkMap = {};
  const tables = [];

  buildTagPathEntries(labelRows).forEach((entry, index) => {
    const id = makeTagTopTableId(index);
    linkMap[entry.path] = id;
    const matched = reportRows
      .map((row) => ({ row, attr: getMaterialAttr(row, attrMaps) }))
      .filter((item) => item.row.cost > 0 && materialHasTagPath(item.attr, entry.parts));
    const totalCost = matched.reduce((sum, item) => sum + Number(item.row.cost || 0), 0);
    const rows = matched
      .sort((a, b) => Number(b.row.cost || 0) - Number(a.row.cost || 0))
      .slice(0, 10)
      .map((item) => {
        const metrics = buildMetricsFromRow(item.row);
        return {
          material_name: item.row.material_name,
          material_url: item.attr?.url || "",
          cost: formatCost(item.row.cost),
          cost_share: formatPercent(safeDivide(item.row.cost, totalCost), 1),
          total_device: formatCount(metrics.total_device),
          cpa: formatNumber(metrics.cpa, 1),
          roi1: formatPercent(metrics.roi1, 1),
          roi7: formatPercent(metrics.roi7, 1),
          ltv1: formatNumber(metrics.ltv1, 1),
          ltv7: formatNumber(metrics.ltv7, 1),
          new_rate: formatPercent(metrics.new_rate, 1),
          retain2_rate: formatPercent(metrics.retain2_rate, 1)
        };
      });

    tables.push({
      id,
      title: `${entry.title} 素材消耗Top10`,
      columns: TAG_TOP_MATERIAL_COLUMNS,
      rows
    });
  });

  return { linkMap, tables };
}

function summarizeRows(rows) {
  const liveMaterialIds = new Set();
  const metrics = rows.reduce((sum, row) => {
    sum.cost += Number(row.cost || 0);
    sum.total_device += Number(row.total_device || 0);
    sum.total_pay_amount_1 += Number(row.total_pay_amount_1 || 0);
    sum.total_pay_amount_7 += Number(row.total_pay_amount_7 || 0);
    sum.rt_new_device += Number(row.rt_new_device || 0);
    sum.retain_num_2 += Number(row.retain_num_2 || 0);
    if (row.material_id && Number(row.cost || 0) > 0) liveMaterialIds.add(row.material_id);
    return sum;
  }, {
    cost: 0,
    total_device: 0,
    total_pay_amount_1: 0,
    total_pay_amount_7: 0,
    rt_new_device: 0,
    retain_num_2: 0
  });
  metrics.live_material_count = liveMaterialIds.size;
  metrics.material_avg_cost = safeDivide(metrics.cost, metrics.live_material_count);
  metrics.cpa = safeDivide(metrics.cost, metrics.total_device);
  metrics.roi1 = safeDivide(metrics.total_pay_amount_1, metrics.cost);
  metrics.new_rate = safeDivide(metrics.rt_new_device, metrics.total_device);
  metrics.retain2_rate = safeDivide(metrics.retain_num_2, metrics.total_device);
  return metrics;
}

function buildOverviewCards(reportMetrics, compareMetrics) {
  return [
    {
      label: "总消耗",
      value: formatCost(reportMetrics.cost),
      compare: `较对比期 ${formatSignedPercent(ratioChange(reportMetrics.cost, compareMetrics.cost))}`
    },
    {
      label: "总转化数",
      value: formatCount(reportMetrics.total_device),
      compare: `较对比期 ${formatSignedPercent(ratioChange(reportMetrics.total_device, compareMetrics.total_device))}`
    },
    {
      label: "转化成本",
      value: formatNumber(reportMetrics.cpa, 1),
      compare: `较对比期 ${formatSignedPercent(ratioChange(reportMetrics.cpa, compareMetrics.cpa))}`
    },
    {
      label: "ROI-1",
      value: formatPercent(reportMetrics.roi1, 1),
      compare: `较对比期 ${formatSignedPercent(ratioChange(reportMetrics.roi1, compareMetrics.roi1))}`
    },
    {
      label: "新增率",
      value: formatPercent(reportMetrics.new_rate, 1),
      compare: `较对比期 ${formatSignedPercent(ratioChange(reportMetrics.new_rate, compareMetrics.new_rate))}`
    },
    {
      label: "次留率",
      value: formatPercent(reportMetrics.retain2_rate, 1),
      compare: `较对比期 ${formatSignedPercent(ratioChange(reportMetrics.retain2_rate, compareMetrics.retain2_rate))}`
    },
    {
      label: "在投素材数量",
      value: formatCount(reportMetrics.live_material_count),
      compare: `较对比期 ${formatSignedPercent(ratioChange(reportMetrics.live_material_count, compareMetrics.live_material_count))}`
    },
    {
      label: "素材条均消耗",
      value: formatCost(reportMetrics.material_avg_cost),
      compare: `较对比期 ${formatSignedPercent(ratioChange(reportMetrics.material_avg_cost, compareMetrics.material_avg_cost))}`
    }
  ];
}

function buildAlignedChannelSummary(reportRows, compareRows) {
  const reportMetrics = summarizeRows(reportRows || []);
  const compareMetrics = summarizeRows(compareRows || []);
  return {
    live_material_count: {
      raw: reportMetrics.live_material_count,
      display: formatCount(reportMetrics.live_material_count)
    },
    material_avg_cost: {
      raw: reportMetrics.material_avg_cost,
      display: formatCost(reportMetrics.material_avg_cost)
    },
    compare_live_material_count: {
      raw: compareMetrics.live_material_count,
      display: formatCount(compareMetrics.live_material_count)
    },
    compare_material_avg_cost: {
      raw: compareMetrics.material_avg_cost,
      display: formatCost(compareMetrics.material_avg_cost)
    }
  };
}

function alignOverviewCardsToMaterialTypeBreakdown(report, config, overviewCards) {
  const baseSection = (report.sections || []).find((section) => section.section_id === `${config.channel}_material_type_breakdown`);
  const summaryRowLabel = MATERIAL_SUMMARY_ROW_LABELS[config.section_id] || config.summary_row_label;
  if (!baseSection || !summaryRowLabel) return overviewCards;
  const rows = baseSection.data?.rows || [];
  const reportRow = rows.find((row) => Array.isArray(row) && row[0] === "统计期" && row[1] === summaryRowLabel);
  const compareRow = rows.find((row) => Array.isArray(row) && row[0] === "对比" && row[1] === summaryRowLabel);
  if (!reportRow) return overviewCards;

  const nextCards = [...overviewCards];
  const withCompare = (value, fallback) => (value ? `较对比期 ${value}` : fallback);
  if (nextCards[0]) nextCards[0] = { ...nextCards[0], value: reportRow[2], compare: withCompare(compareRow?.[2], nextCards[0].compare) };
  if (nextCards[1]) nextCards[1] = { ...nextCards[1], value: reportRow[4], compare: withCompare(compareRow?.[4], nextCards[1].compare) };
  if (nextCards[2]) nextCards[2] = { ...nextCards[2], value: reportRow[5], compare: withCompare(compareRow?.[5], nextCards[2].compare) };
  if (nextCards[3]) nextCards[3] = { ...nextCards[3], value: reportRow[6], compare: withCompare(compareRow?.[6], nextCards[3].compare) };
  if (nextCards[4]) nextCards[4] = { ...nextCards[4], value: reportRow[10], compare: withCompare(compareRow?.[10], nextCards[4].compare) };
  return nextCards;
}

function buildMaterialLinkTableSection(config, rows, compareRows, urlMap, top10CostShareDisplay, overviewCards, potentialRows = rows) {
  return {
    section_id: config.section_id,
    section_type: "material_link_table",
    title: config.title,
    follow_global_tab: false,
    follow_channel_tag: false,
    visible: true,
    data: {
      notice: null,
      meta: `消耗top10素材占整体消耗的${top10CostShareDisplay}`,
      overview_title: config.overview_title,
      top_title: config.child_title,
      overview_cards: overviewCards,
      columns: COLUMN_TITLES,
      rows: rows.map((row) => buildDisplayRow(row, urlMap)),
      potential_material_table: buildPotentialTable(config, potentialRows, compareRows, urlMap)
    }
  };
}

function buildRegularVideoAnalysisSection(config, rows, compareRows, urlMap, top10CostShareDisplay, overviewCards, potentialRows = rows) {
  return {
    section_id: config.section_id,
    section_type: "regular_video_analysis",
    title: config.title,
    follow_global_tab: false,
    follow_channel_tag: false,
    visible: true,
    data: {
      overview_title: config.overview_title,
      overview_cards: overviewCards,
      top_material_table: {
        title: config.child_title,
        meta: `消耗top10素材占整体消耗的${top10CostShareDisplay}`,
        columns: COLUMN_TITLES,
        rows: rows.map((row) => buildDisplayRow(row, urlMap))
      },
      potential_material_table: buildPotentialTable(config, potentialRows, compareRows, urlMap)
    }
  };
}

function attachRegularVideoTagAnalysis(section, reportRows, attributeRows, title) {
  if (!section || section.section_type !== "regular_video_analysis") return section;
  const labelRows = buildTagAnalysisRowsFromMaterials(reportRows, attributeRows);
  section.data.tag_analysis_table = buildTagAnalysisTable(labelRows);
  if (title) section.data.tag_analysis_table.title = title;
  const tagTopTables = buildTagTopMaterialTables(labelRows, reportRows, attributeRows);
  section.data.tag_analysis_table.link_map = tagTopTables.linkMap;
  section.data.tag_top_material_tables = tagTopTables.tables;
  return section;
}

function buildSection(config, rows, compareRows, urlMap, top10CostShareDisplay, overviewCards, potentialRows = rows) {
  if (config.section_type === "regular_video_analysis") {
    return buildRegularVideoAnalysisSection(config, rows, compareRows, urlMap, top10CostShareDisplay, overviewCards, potentialRows);
  }
  return buildMaterialLinkTableSection(config, rows, compareRows, urlMap, top10CostShareDisplay, overviewCards, potentialRows);
}

async function applyMaterialTopTable(report, raw) {
  const project = report.inputs?.project;
  const since = report.inputs?.report_range?.since;
  const until = report.inputs?.report_range?.until;
  const compareSince = report.inputs?.compare_range?.since;
  const compareUntil = report.inputs?.compare_range?.until;
  if (!project || !since || !until || !compareSince || !compareUntil) throw new Error("Missing report inputs for material top table.");

  report.sections = (report.sections || []).filter((section) => !TABLE_CONFIGS.some((config) => config.section_id === section.section_id));
  const reportRowsByChannel = new Map();
  const compareRowsByChannel = new Map();
  const normalizedRowsByChannel = new Map();
  const normalizedCompareRowsByChannel = new Map();
  const attributeRowsBySection = new Map();
  const sectionContexts = [];

  for (const config of TABLE_CONFIGS) {
    if (!reportRowsByChannel.has(config.channel)) {
      reportRowsByChannel.set(config.channel, runAnalyzeRows(project, since, until, config.channel));
    }
    if (!compareRowsByChannel.has(config.channel)) {
      compareRowsByChannel.set(config.channel, runAnalyzeRows(project, compareSince, compareUntil, config.channel));
    }

    const advertiserNameMap = buildAdvertiserNameMap(raw, config.channel);
    const [reportRowsRaw, compareRowsRaw] = await Promise.all([
      reportRowsByChannel.get(config.channel),
      compareRowsByChannel.get(config.channel)
    ]);
    if (!normalizedRowsByChannel.has(config.channel)) {
      normalizedRowsByChannel.set(
        config.channel,
        mergeRowsByMaterial(
          excludeLiveAdvertiserRows(
            attachAdvertiserNames(normalizeRows(reportRowsRaw), advertiserNameMap),
            config.channel
          )
        ).sort((a, b) => b.cost - a.cost)
      );
    }
    if (!normalizedCompareRowsByChannel.has(config.channel)) {
      normalizedCompareRowsByChannel.set(
        config.channel,
        mergeRowsByMaterial(
          excludeLiveAdvertiserRows(
            attachAdvertiserNames(normalizeRows(compareRowsRaw), advertiserNameMap),
            config.channel
          )
        )
      );
    }
    sectionContexts.push({
      config,
      allReportRows: normalizedRowsByChannel.get(config.channel),
      allCompareRows: normalizedCompareRowsByChannel.get(config.channel)
    });
  }

  sectionContexts.forEach((context) => {
    const { config, allReportRows, allCompareRows } = context;
    const sectionAttributeKey = config.section_id;
    if (attributeRowsBySection.has(sectionAttributeKey)) return;
    attributeRowsBySection.set(
      sectionAttributeKey,
      config.section_type === "regular_video_analysis"
        ? loadRegularVideoAttributeRows(project, since, until, config, allReportRows, [])
        : loadMaterialAttributesForConfig(project, since, until, config, [...allReportRows, ...allCompareRows])
    );
  });

  const alignedOverviewRowsByChannel = new Map();
  for (const context of sectionContexts) {
    const { config, allReportRows, allCompareRows } = context;
    const loadedAttributes = await attributeRowsBySection.get(config.section_id);
    const attributeRows = config.section_type === "regular_video_analysis"
      ? loadedAttributes
      : loadedAttributes.attributeRows;
    const allowedIds = config.section_type === "regular_video_analysis"
      ? new Set((attributeRows || []).map((row) => String(row?.id || "").trim()).filter(Boolean))
      : loadedAttributes.allowedIds;
    const normalizedRows = (allReportRows || []).filter((row) => allowedIds.has(String(row.material_id || "").trim()));
    const compareRows = (allCompareRows || []).filter((row) => allowedIds.has(String(row.material_id || "").trim()));
    const alignedChannelRows = alignedOverviewRowsByChannel.get(config.channel) || { reportRows: [], compareRows: [] };
    alignedChannelRows.reportRows.push(...normalizedRows);
    alignedChannelRows.compareRows.push(...compareRows);
    alignedOverviewRowsByChannel.set(config.channel, alignedChannelRows);
    const totalCost = normalizedRows.reduce((sum, row) => sum + row.cost, 0);
    const rows = normalizedRows.slice(0, 10);
    const top10Cost = rows.reduce((sum, row) => sum + row.cost, 0);
    const top10CostShareDisplay = formatPercent(safeDivide(top10Cost, totalCost), 1);
    const reportSummary = summarizeRows(normalizedRows);
    const compareSummary = summarizeRows(compareRows);
    const overviewCards = alignOverviewCardsToMaterialTypeBreakdown(report, config, buildOverviewCards(reportSummary, compareSummary));
    const avgRoi1 = reportSummary.roi1;
    const compareCostMap = buildCompareCostMap(compareRows);
    const potentialCandidates = normalizedRows
      .map((row) => ({ row, compareCost: compareCostMap.get(materialKey(row)) || 0, roi1: safeDivide(row.total_pay_amount_1, row.cost) }))
      .filter((item) => item.row.cost > 0 && item.roi1 != null && avgRoi1 != null && item.roi1 > avgRoi1)
      .sort((a, b) => b.row.cost - a.row.cost)
      .slice(0, 10)
      .map((item) => item.row);
    const urlMap = buildUrlMapFromAttributes([...rows, ...potentialCandidates], attributeRows);
    const section = buildSection(config, rows, compareRows, urlMap, top10CostShareDisplay, overviewCards, normalizedRows);
    if (config.section_type === "regular_video_analysis") {
      attachRegularVideoTagAnalysis(section, normalizedRows, attributeRows, config.tag_analysis_title);
    }
    report.sections.push(section);
  }

  report.meta = report.meta || {};
  report.meta.material_aligned_summary = report.meta.material_aligned_summary || {};
  alignedOverviewRowsByChannel.forEach((rows, channelKey) => {
    report.meta.material_aligned_summary[channelKey] = buildAlignedChannelSummary(rows.reportRows, rows.compareRows);
  });
}

async function main() {
  const report = readJson(reportPath);
  await applyMaterialTopTable(report);
  writeJson(reportPath, report);
  console.log(`Extended material top table: ${TABLE_CONFIGS.map((config) => config.section_id).join(", ")}`);
}

module.exports = { applyMaterialTopTable };
if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
