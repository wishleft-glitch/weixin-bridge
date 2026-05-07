const path = require("path");

const homeDir = process.env.USERPROFILE || process.env.HOME || "";

const MKT_PYTHON_EXE = process.env.MKT_PYTHON_EXE || process.env.PYTHON || "python";
const CODEX_HOME = process.env.CODEX_HOME || path.join(homeDir, ".codex");
const MKT_ANALYZE_DIR = process.env.MKT_ANALYZE_DIR || path.join(CODEX_HOME, "skills", "skills-mkt-analyze", "scripts");
const MKT_AD_MANAGER_DIR = process.env.MKT_AD_MANAGER_DIR || path.join(CODEX_HOME, "skills", "mkt-ad-manager", "scripts");
const MKT_SCRIPT_DIR = process.env.MKT_SCRIPT_DIR || MKT_ANALYZE_DIR;
const MKT_SCRIPT_PATH = process.env.MKT_SCRIPT_PATH || path.join(MKT_SCRIPT_DIR, "query_mkt_data.py");

module.exports = {
  MKT_PYTHON_EXE,
  MKT_ANALYZE_DIR,
  MKT_AD_MANAGER_DIR,
  MKT_SCRIPT_DIR,
  MKT_SCRIPT_PATH
};
