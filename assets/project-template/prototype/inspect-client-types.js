const DEFAULT_HOST = "https://oapi-mkt.netease.com";
const ANALYZE_PATH = "/uapi/v1/shark/analyze/";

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
  if (!args[key]) throw new Error(`Missing required argument --${key}`);
  return args[key];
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
  const data = JSON.parse(text);
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
  return data;
}

function cleanRows(payload) {
  return Array.isArray(payload?.data) ? payload.data.filter((row) => row && row.date !== "汇总") : [];
}

async function main() {
  const args = parseArgs(process.argv);
  const token = process.env.MKT_TOKEN;
  if (!token) throw new Error("Missing MKT_TOKEN environment variable.");

  const project = required(args, "project");
  const since = required(args, "since");
  const until = required(args, "until");
  const host = (process.env.MKT_HOST || DEFAULT_HOST).replace(/\/$/, "");

  const payload = {
    game: project,
    since,
    until,
    fields: ["cost", "total_device"],
    breakdowns: ["client_type"]
  };

  const result = await postJson(host + ANALYZE_PATH, token, payload);
  const rows = cleanRows(result);
  const summary = rows.map((row) => ({
    client_type: row.client_type ?? null,
    cost: row.cost ?? 0,
    total_device: row.total_device ?? 0
  }));

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
