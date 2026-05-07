---
name: two-date-channel-report
description: Fetch, aggregate, validate, debug, and present two-period marketing channel comparison reports from Shark and M+ data. Use when Codex needs to work on the `two-date-channel-report` HTML report, including report inputs, raw data fetching, metric aggregation, channel pages, material analysis, agency analysis, validation, live preview, standalone HTML export, stale-output debugging, or report-template fixes.
---

# Two-Date Channel Report

Use this skill to maintain the `two-date-channel-report` two-period marketing report from source data to final HTML.

This skill ships with a bundled starter workspace at `assets/project-template/prototype`. If the user does not provide an existing report repo/worktree, use that bundled prototype by default.

## Preflight

Before fetching or rebuilding data, infer or confirm:

- `project`
- `shark_depts`: optional Shark department groups from `媒介效果1组`, `媒介效果2组`, `媒介效果3组`; apply to all Shark requests through `STAT_GROUP_BY_DEPT`
- `mkt_dept_names`: optional M+ team spaces from `效果1组`, `效果2组-自投`, `效果2组-代投`, `效果3组`; apply to all M+ requests through the M+ team-space dimension/filter for `STAT_GROUP_BY_DEPT_ID`
- `report_range`
- `compare_range`
- `client_types`, or explicitly note no client-type filter
- requested module exclusions, such as hidden agency module

Always fetch fresh Shark/M+ source data for report runs. Ask one concise question only if a missing input cannot be inferred safely.

## Local Environment

- Do not hardcode a user-specific Python executable path in report scripts.
- M+ Python execution resolves from `MKT_PYTHON_EXE`, then `PYTHON`, then `python`.
- Skill script roots resolve from `CODEX_HOME` when present; otherwise they use the current user's home directory.
- Use `MKT_ANALYZE_DIR`, `MKT_AD_MANAGER_DIR`, `MKT_SCRIPT_DIR`, or `MKT_SCRIPT_PATH` only when a teammate's local skill/script layout differs from the default Codex layout.

## Load References

- Read `references/commands.md` before choosing npm/node commands.
- Read `references/workflow.md` when changing fetch/build/extend/export flow or data contracts.
- Read `references/troubleshooting.md` when output looks stale, a visual fix does not appear, metrics show `-`/`0`, navigation hierarchy is wrong, auto-save may be involved, or a table layout issue recurs.

## Workspace Choice

- Prefer the user's existing report workspace when they already have one checked out.
- Otherwise use the bundled workspace at `assets/project-template/prototype`.
- Do not block on a missing external repo path if the bundled workspace is sufficient for the task.

## Execution Path

1. Normalize the request into preflight inputs.
2. Choose the workspace, then fetch fresh Shark/M+ source data for report runs.
3. Build and extend `generated-live-app-report.json` with all requested modules.
4. Validate generated JSON and any changed assumptions.
5. Export standalone HTML when the user is reviewing the final report.
6. For visual/export issues, verify the rendered browser output, not only files or JSON.

## Core Rules

- Treat this as a data-reporting skill first; HTML is the presentation layer.
- Edit source files, not only generated artifacts. Patch generated JSON/HTML only for immediate refresh after fixing the source.
- Do not fetch or rebuild the full chain for presentation-only fixes.
- Run fresh rebuild/finalize steps serially. Do not parallelize build, check, and export when export depends on newly written JSON.
- Keep live preview and standalone HTML consistent.
- Preserve section ids, anchors, storage keys, note editors, annotation behavior, sidebar behavior, and standalone export behavior unless explicitly changing them.
- Prefer shared aggregation/render helpers over one-off patches for one visible table.
- When inserting or removing table columns, audit every renderer/helper that reads rows by numeric index. Prefer header-name lookups (`columns.indexOf(...)`) for cards, summaries, spotlight text, and validation scripts. A table can render correctly while overview cards are shifted by one column.

## Metric Rules

- Use `new_rate = rt_new_device / total_device`.
- Use `retain2_rate = total_retain_num_2 / total_device`.
- Treat `retain_num_2` and `total_retain_num_2` as different metrics. Do not silently fall back from `total_retain_num_2` to `retain_num_2`.
- If code contains fallback from `retain_num_2` into `total_retain_num_2`, remove it and fail fast on missing M+ `total_retain_num_2`.
- If a retention-field mismatch is found for one M+ channel-page family, refresh and validate all five channel families (`oe`, `tx`, `ks`, `bilibili`, `tapad`) for the same report window before declaring it fixed.
- For reports with the agency module enabled, every non-material-Top table that has `转化数` but lacks `转化数占比` must insert `转化数占比` immediately to the right of `转化数`.
- Compute `转化数占比` from the current table and period: row `转化数` divided by the same table's same-period total `转化数`. If the table has an explicit `合计` row, use that row as the denominator; otherwise use the visible rows for that period.
- For `对比` rows, format `转化数占比` changes consistently with the same table's existing share/rate change style. If the table's comparable share column uses `pp`, use `pp`; if it uses percentage change, use percentage change.
- In the material module, do not add `转化数占比` to material Top, potential-material, image/video/submission Top, or tag Top material tables. Only add it to `1.1 分素材类型数据`, `3.2 分星广代理商数据`, and `5.4 素材标签分析`.
- For agency aggregation, compute every displayed derived metric from aggregated totals: `cpa`, `roi1`, `roi7`, `ltv1`, `ltv7`, `new_rate`, and `retain2_rate`.
- For agency optimizer reports, request and display M+ `optimizer_name`; never display numeric `optimizer` ids as the execution optimizer name. If M+ returns blank optimizer names for a channel, display `默认优化师` instead of falling back to the numeric id.

## Report-State Transfer Rules

- When copying user edits from one standalone HTML into a rebuilt/final report, extract `window.__EXPORT_STATE__` from the source HTML and merge all saved state buckets, not only visible DOM text.
- Preserve and transfer all of these buckets when present: `annotationKeys`, `sectionNotes`, `summaryTexts`, `channelNotes`, `materialRowNotes`, `title`, `activeModuleKey`, `activeTabKey`, `activeChannelKey`, `activeMaterialChannelKey`, `activeAgencyChannelKey`, and `sidebarCollapsed`.
- If the target report added or removed columns after the source report was annotated, translate annotation column indexes by comparing source and target `section.data.columns`. Do not blindly copy annotation keys across a changed table schema.
- After state transfer, open the exported HTML and verify representative content from every transferred bucket: a summary banner, a section note, annotated cells, channel/material notes if present, and requested hidden modules.

## Data And Build Guardrails

- Missing or wrong numbers: trace `raw-live-app.json` -> `generated-live-app-report.json` -> inline `window.__REPORT_PAYLOAD__` in standalone HTML.
- If page labels are correct but totals look like the wrong date window, inspect raw request debug first before changing render logic.
- If M+ material rows only have `advertiser_id`, use raw channel-page rows to build `advertiser_id -> advertiser_name` before applying account-name filters.
- For full M+ channel-page fetches, use bounded concurrency around 6 and retry transient failures such as frequency-limit, 429, SSL EOF, connection reset, and timeout before accepting degraded data.
- When fetching M+ channel pages by advertiser breakdown, prefer one `query/analyze` request containing both `advertiser_id` and `advertiser_name`.
- Prefer fetching the finest M+ channel-page breakdown per dimension family, then aggregating coarser tables locally:
  - fetch `os_goal_rta_breakdown`, derive `os_breakdown`, `os_goal_breakdown`, `rta_breakdown`, and `os_rta_breakdown`
  - fetch `os_goal_optimizer_breakdown`, derive `optimizer_breakdown` and `os_optimizer_breakdown`
  - fetch `os_goal_inventory_breakdown`, derive `inventory_breakdown` and `os_inventory_breakdown`
  - fetch `os_goal_material_type_breakdown`, derive `material_type_breakdown` and `os_material_type_breakdown`
- Keep a fallback switch for exact-source debugging. If a user needs direct per-table parity instead of the faster derived path, rerun M+ channel-page fetches with `MKT_FETCH_DIRECT_ALL=1`.
- If `shark_depts` are selected, every Shark request must include the Shark department dimension and filter returned rows to those department groups before aggregation.
- If `mkt_dept_names` are selected, every M+ request must pass all selected team spaces through `dept_names`; do not apply the filter to only channel pages or only material/agency tables.

## Render And Export Guardrails

- `prototype/render.js` may contain later definitions of the same function. If a change appears ineffective, search for duplicates and patch the last active definition.
- Standalone/share export must be self-contained and UTF-8 safe. Include `noscript` guidance and verify the exported file carries `window.__REPORT_PAYLOAD__`.
- Do not let exported share-safe HTML depend on browser `localStorage`.
- When `window.__EXPORT_STATE__.disableLocalStorage === true`, render must not try to restore auto-save state from localStorage before the first paint. Guard auto-save restore behind `shouldUseLocalStorage()` or the standalone page can open blank.
- In final share/standalone exports with `disableLocalStorage === true`, hide the auto-save control and keep manual `导出当前HTML` available. Do not show scary "browser unsupported" auto-save errors for final delivery files; that state is intentional to avoid stale-cache contamination.
- Editable text boxes must support safe external links in all saved note buckets (`summaryTexts`, `sectionNotes`, `channelNotes`, `materialRowNotes`). Plain-text paste should auto-link `http(s)://`, `www.`, and email addresses; HTML paste should preserve only safe `href` protocols (`http:`, `https:`, `mailto:`, and `#`), strip event attributes and unsafe links, and add `target="_blank"` plus `rel="noopener noreferrer"` for external links.
- When inlining `render.js` into standalone HTML, use function replacement for the render script tag. Do not pass large script text as a direct `String.replace` replacement because `$` sequences such as `$&` inside JavaScript regexes can be expanded and corrupt the exported page.
- When removing an unwanted note/banner, trace whether it comes from generated JSON (`section.data.notice`, `section.data.note`) or render-only text. Fix the generation source first.
- For visual table fixes, export and inspect the browser-rendered page across all relevant tabs/channels. CSS inspection alone is not enough.

## Final Delivery Checklist

- For final standalone delivery, verify in the browser, not only by file generation.
- Confirm project/date labels match the request, requested modules are hidden/shown, and the browser console has no errors.
- Confirm final standalone exports do not show the auto-save unavailable button/toast; only the manual HTML export control should remain visible.
- If editable text boxes or annotations changed, test the exported HTML by pasting a plain URL, a `www.` URL beside Chinese punctuation, an email address, a safe HTML anchor, and an unsafe `javascript:` anchor. Confirm safe links click/open correctly and unsafe links are rendered as plain text.
- If a table schema changed, run or perform a table audit covering row length vs headers, inserted-column position, share formulas, material Top exclusions, and all overview cards that read from tables.
- For material overview cards, switch through all material channel tabs and compare the displayed `总消耗`, `总转化数`, `转化成本`, `ROI-1`, and `新增率` against the corresponding `*_material_type_breakdown` table by header name.
- When source data and displayed rounded values are compared, avoid false positives from compact formatting such as `万` and one-decimal percentages. Use raw/generated consistency checks for totals and header-based checks for display placement.

## Output Expectations

- State whether the fix was in fetch, build, extend, render, validation, or export.
- Run the smallest meaningful validation: syntax check, `npm run check:app`, browser inspection, or full finalize depending on scope.
- Mention any remaining data-source limitation, partial retry, degraded section, stale-source assumption, or verification gap.
