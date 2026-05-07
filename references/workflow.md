# Workflow

Use this reference for the `two-date-channel-report` two-period marketing report workflow.

## Contents

- End-to-end flow
- Layer map
- Decision rules
- Data rules
- Performance rules
- Export rules

## End-to-End Flow

1. Normalize inputs into `project`, optional `shark_depts`, optional `mkt_dept_names`, `report_range`, `compare_range`, and `client_types`.
2. Choose the workspace: the user's real report repo/worktree when available, otherwise the bundled `assets/project-template/prototype`.
3. Fetch fresh Shark/M+ source data for report runs; do not ask whether to reuse existing raw/generated files.
4. Build all modules by default.
5. Build the base report JSON.
6. Extend channel pages, material analysis, and agency analysis.
7. Validate generated JSON.
8. Export standalone HTML when the user is reviewing the final report.
9. Inspect the rendered HTML when the issue is visual or export-specific.

## Layer Map

### Fetch

Primary files:

- `prototype/fetch-shark-bundle.js`
- `prototype/fetch-mkt-channel-pages.js`

Use this layer for raw Shark/M+ data issues, stale data, API timeouts, or channel-page source gaps.

### Build

Primary file:

- `prototype/normalize.js`

Use this layer for base report contracts, top-level navigation, and delivery-analysis sections.

### Extend

Primary files:

- `prototype/extend-channel-pages.js`
- `prototype/extend-material-summary.js`
- `prototype/extend-material-top-table.js`
- `prototype/extend-star-video-analysis.js`
- `prototype/extend-agency-analysis.js`

Use this layer for channel pages, material-analysis sections, agency-analysis sections, and derived tables.

### Render

Primary files:

- `prototype/index.html`
- `prototype/render.js`

Use this layer when generated JSON is correct but the browser output, navigation, notes, annotations, or table rendering is wrong.

### Export and Validate

Primary files:

- `prototype/check-report.js`
- `prototype/export-standalone-html.js`

Use this layer for structure checks, standalone export, UTF-8 safety, and live/export mismatches.

## Decision Rules

- Fresh data request: start with fetch or sync commands.
- Changed metrics, filters, or dimensions: inspect normalize and extension scripts first.
- Missing or wrong numbers: verify raw JSON and generated JSON before touching UI.
- If page dates are correct but a report-period aggregate looks short by one day, inspect `raw-live-app.json` `request_debug.overall_report` first to see whether the Shark raw bundle already contains the missing day.
- Correct JSON but wrong page: inspect `render.js` and shared CSS.
- Exported HTML mismatch: inspect export flow and verify the actual rendered `standalone-report.html`.
- If the requested date window was rebuilt successfully in JSON but the browser still shows the old window, inspect the inline payload embedded in `standalone-report.html` before blaming fetch/build.
- For "date range label is right but totals look like only through yesterday" cases, trace the same metric through three layers in order: `raw-live-app.json` `request_debug.overall_report`, `generated-live-app-report.json`, then the first inline payload assignment in `standalone-report.html`.
- For navigation/TOC requests, verify two separate outcomes in the rendered page: the numbering text and the visual hierarchy. A correct label with the wrong `nav-link`/`nav-link-child` class is still a failed navigation change.
- Single-channel M+ timeout: rerun that channel before widening to full fetch.
- Presentation-only issue: skip fetch; prefer render/style/export changes.
- Performance complaint: identify the slowest phase before rerunning the whole chain.

## Source Scope

- `shark_depts` is a Shark department-group filter. When present, add the Shark department dimension (`STAT_GROUP_BY_DEPT`, returned as `dept`) to every Shark request, filter rows to the selected groups, then aggregate away the temporary department dimension unless the table explicitly needs it.
- Allowed Shark department group labels are `媒介效果1组`, `媒介效果2组`, and `媒介效果3组`; allow one or many.
- `mkt_dept_names` is an M+ team-space filter passed as `dept_names` and tied to the M+ `STAT_GROUP_BY_DEPT_ID` team-space dimension; allow one or many.
- Allowed M+ team-space labels are `效果1组`, `效果2组-自投`, `效果2组-代投`, and `效果3组`.
- Apply selected Shark/M+ scope filters consistently to all source requests of that source family. Do not filter only one module.

## Data Rules

- Row-based two-period tables should use the union of report-period and compare-period row keys. If one side is missing, render the missing side as zero-valued rows rather than dropping the row.
- Period comparison display should remain continuous: compare period, report period, then comparison rows when the table design uses that pattern.
- When adding a new table column, update the data contract and then inspect downstream display readers. Rendered tables can stay correct while cards, summaries, notes, or spotlight text drift if they use hard-coded row indexes.
- Prefer header-based metric reads for presentation summaries: derive indexes from `section.data.columns` and fall back only for legacy payloads.
- Retention rate must be computed only as `total_retain_num_2 / total_device` for both Shark and M+. Do not map, alias, or fall back from `retain_num_2`; if M+ lacks `total_retain_num_2`, treat it as a source/request-field failure.
- When fixing a retention issue, search source code for forbidden fallback patterns. Example forbidden patterns include `total_retain_num_2 || row.retain_num_2` and assignments from `retain_num_2` into `total_retain_num_2`; remove any code matches, then rebuild and validate.
- Potential-material tables must screen from the full filtered channel/material-type material pool, not from already truncated cost Top10 display rows.
- Potential-material ranking should sort by report-period cost descending unless the user explicitly requests another ranking.
- Keep compare-period cost and cost delta as context/display fields, not hidden ranking drivers.
- In material analysis, apply "exclude advertiser accounts whose name contains live/直播" only where it is meaningful, currently `oe` and `ks`. Do not add advertiser breakdowns to other channels only for that filter.
- When M+ returns `advertiser_id` but not `advertiser_name`, use raw channel-page rows to build an `advertiser_id -> advertiser_name` map before applying advertiser-name filters.

## Performance Rules

- Do not pay fetch cost for presentation-only fixes.
- Prefer single-channel fetch over full multi-channel fetch when only one channel is stale or timed out.
- Treat `build:app` as potentially external-I/O-bound because extension scripts may call M+ or spawn subprocesses.
- Use bounded concurrency for slow network or subprocess phases; do not hard-code aggressive parallelism.
- For full M+ channel-page fetches, a task concurrency of 6 materially reduces wall time versus 3, but it can surface transient frequency-limit or SSL EOF failures; retry those transient errors before falling back to degraded partial rows.
- For advertiser-breakdown M+ channel pages, request `advertiser_id` and `advertiser_name` in the same `query/analyze` call. Splitting into a CSV name query plus an analyze ID query doubles subprocess/API cost and should be avoided unless compatibility requires it.
- For M+ channel-page fetches, prefer querying only the finest table in each dimension family and deriving coarser tables in-process instead of calling all 14 tables directly. This reduces request count from 14 tables per channel-period to 4 while preserving the same downstream raw keys.
- Current recommended family plan:
  - `os_goal_rta_breakdown` -> derive `os_breakdown`, `os_goal_breakdown`, `rta_breakdown`, `os_rta_breakdown`
  - `os_goal_optimizer_breakdown` -> derive `optimizer_breakdown`, `os_optimizer_breakdown`
  - `os_goal_inventory_breakdown` -> derive `inventory_breakdown`, `os_inventory_breakdown`
  - `os_goal_material_type_breakdown` -> derive `material_type_breakdown`, `os_material_type_breakdown`
- When validating the derived fast path against the legacy direct path, compare row content with a small numeric tolerance on M+ `cost`. A few rows may drift by around `0.05` cost units due to upstream precision/aggregation differences, which does not affect current displayed report rounding.
- Keep material enrichment concurrency lower than raw M+ fetch concurrency to avoid secondary rate-limit pressure.
- Use cache keys that distinguish query shape, date range, channel, and advertiser-breakdown requirements.
- Prefer a unified in-memory build path over repeated full-file read/write chains when optimizing build time.
- For material-analysis build phases, share one in-memory/disk-backed material analyze layer between `extend-material-summary` and `extend-material-top-table` so identical channel/date requests are executed once per build.
- After shared material analyze dedupe is in place, it is beneficial to dispatch `extend-material-summary` and `extend-material-top-table` together; before dedupe, parallelizing them can backfire.
- In `extend-material-top-table`, pre-dispatch per-section attribute requests and then assemble sections, instead of awaiting every attribute fetch inside the main section loop.
- Keep regular-video tag analysis on per-channel type scans where full tag coverage is needed, but switch non-regular material link tables to batched `material_id` detail fetches to avoid whole-type scans for Top10/potential rows.
- Do not parallelize `build:app`, `check:app`, and `export:standalone` in the same fresh rebuild path. `export:standalone` should run only after `build:app` has fully written the new JSON.
- When raw Shark data is confirmed correct but generated/exported totals are not, prefer rerunning the serial finalize path instead of rerunning fetch blindly.

## Export Rules

- `standalone-report.html` should remain UTF-8 safe when double-click opened on Windows.
- If JSON looks correct but the user still says the page is wrong, open the exported HTML and inspect the rendered navigation, headings, anchors, and first visible sections.
- When debugging stale standalone output, parse the first inline `window.__REPORT_PAYLOAD__` assignment from `standalone-report.html` and compare its `inputs.report_range` / `inputs.compare_range` against the rebuilt JSON.
- When copying edits from another standalone report, parse and merge `window.__EXPORT_STATE__` rather than copying rendered HTML. Include `annotationKeys`, `sectionNotes`, `summaryTexts`, `channelNotes`, `materialRowNotes`, title, active tabs/channels, and sidebar state.
- If the target report schema differs from the source report schema, translate annotation column indexes by comparing source/target `section.data.columns` before export.
- For channel-page regressions, inspect both `normalize.js` navigation output and `render.js` navigation rendering.
- If `channel_tabs` or another synthetic navigation entry changes, update `check-report.js` so validation matches the current navigation contract.
- If a channel heading does not match the left nav, check for old seeded base sections or legacy titles before blaming the extension script.
- If a navigation hierarchy change seems to apply to the wrong rows, inspect the hierarchy matcher for broad suffix logic such as `endsWith(...)`; exact suffix extraction is safer for distinguishing top-level sections from nested sections.
- If a change in `render.js` does not appear in the browser, search for duplicate later overrides of the same render/helper function and patch the last effective definition before rerunning export.
- Preserve local note editors, annotation styling, sidebar state, and back-to-top behavior when changing export logic.
