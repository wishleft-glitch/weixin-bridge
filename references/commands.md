# Commands

Run commands from the report project's `prototype` directory.

## Contents

- Fast command selection
- Fetch
- Build
- Validate
- Export
- Notes

Default workspace:

- If the user already has a real report repo/worktree, use its `prototype` directory.
- Otherwise use the bundled starter workspace at `assets/project-template/prototype` inside this skill.

## Fast Command Selection

- Styling or render-only change: `npm run export:standalone`
- Data logic or section structure change: prefer `npm run build:app:finalize`
- Fresh current report data: prefer `npm run sync:current:finalize`
- One M+ channel timed out or is stale: rerun that channel only, then rebuild/check/export

## Fetch

Fetch current source bundle:

```powershell
npm run fetch:current
```

Fetch with source-scope filters:

```powershell
node fetch-shark-bundle.js --project P002 --client-types App --shark-depts "媒介效果1组,媒介效果2组" --mkt-depts "效果1组,效果2组-自投" --report-since 2026-04-14 --report-until 2026-04-20 --compare-since 2026-04-07 --compare-until 2026-04-13 --output raw-live-app.json
node fetch-mkt-channel-pages.js raw-live-app.json
npm run build:app:finalize
```

Fetch and rebuild current report:

```powershell
npm run sync:current
```

Fetch, rebuild, validate, and export current report in the safe serial order:

```powershell
npm run sync:current:finalize
```

Fetch one M+ channel page:

```powershell
node fetch-mkt-channel-pages.js raw-live-app.json bilibili
```

Optional bounded fetch concurrency:

```powershell
$env:MKT_FETCH_CONCURRENCY=4
node fetch-mkt-channel-pages.js raw-live-app.json bilibili
```

Force the legacy direct-all-table M+ fetch path for exact-source debugging:

```powershell
$env:MKT_FETCH_DIRECT_ALL=1
node fetch-mkt-channel-pages.js raw-live-app.json
```

Leave `MKT_FETCH_DIRECT_ALL` unset for the faster derived-family path.

## Build

Build app report JSON:

```powershell
npm run build:app
```

Build, validate, and export app report in the safe serial order:

```powershell
npm run build:app:finalize
```

This path includes a raw-vs-generated overall-summary consistency check before export, so it can fail fast when the raw Shark totals and built report totals diverge.

Legacy build fallback:

```powershell
npm run build:app:legacy
```

Use only when comparing against the old chained script path or debugging the unified builder.

Optional material build concurrency:

```powershell
$env:MATERIAL_SUMMARY_CONCURRENCY=3
$env:MATERIAL_URL_FETCH_CONCURRENCY=3
npm run build:app
```

## Validate

Validate app report:

```powershell
npm run check:app
```

Retention fallback guard:

```powershell
rg -n "total_retain_num_2\\s*=\\s*.*retain_num_2|total_retain_num_2 \\|\\| row\\.retain_num_2|normalizeRetentionAlias" .
```

This should return no code-path fallback from `retain_num_2` to `total_retain_num_2`; M+ retention must come from `total_retain_num_2`.

Local Python path guard:

```powershell
rg -n "Python312|AppData\\\\Local\\\\Programs\\\\Python|C:\\\\Users\\\\mss" .
```

This should not return user-specific Python executable constants in the template. Configure `MKT_PYTHON_EXE` instead.

Visible text guard:

```powershell
rg -n "输入备注|在这里编辑本段|在这里记录当前渠道|在这里记录素材行备注|占位说明" render.js index.html
```

This should return no visible UI fallback strings. Keep editable note boxes blank by default; do not show placeholder copy in exported reports.

Validate live report:

```powershell
npm run check:live
```

## Export

Export standalone HTML:

```powershell
npm run export:standalone
```

Serve exported HTML for browser verification:

```powershell
python -m http.server 8123
```

Open `http://127.0.0.1:8123/standalone-report.html` from the prototype directory.

## Notes

- Repeated builds on the same report window may use `.cache` under `prototype`.
- If measuring cold performance, clear or account for cache effects.
- If only HTML changed, do not fetch or rebuild data.
- If JSON is valid but exported HTML looks wrong, inspect rendered HTML and export behavior before changing the report contract.
- Do not parallelize `build:app`, `check:app`, and `export:standalone` for a fresh rebuild. Use the `*:finalize` scripts to force the correct serial order.
- `build:app:finalize` and `sync:current:finalize` should also catch obvious "raw window is right but generated totals look short by a day" mismatches before HTML export.
