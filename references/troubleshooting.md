# Troubleshooting

Use this reference when a `two-date-channel-report` output looks wrong after a change, a visual fix does not appear, metrics show `-`/`0`, navigation hierarchy is wrong, or auto-save/stale HTML may be involved.

## Contents

- Stale output
- Duplicate render definitions
- Visual table layout
- Generated notes and banners
- Agency blank metrics
- Navigation hierarchy
- Retention and source data
- Validation checklist

## Stale Output

- Verify the served `standalone-report.html` timestamp and size.
- Inspect the first inline `window.__REPORT_PAYLOAD__` in `standalone-report.html`, not only `generated-live-app-report.json`.
- If auto-save is enabled, check whether an older browser tab can POST stale HTML back to the server. Use an autosave schema/version marker and reject stale payloads during template changes.
- If the user still sees old output, add a cache-busting query string and hard-refresh once.

## Duplicate Render Definitions

- `prototype/render.js` can contain later function definitions that override earlier ones.
- If a change has no visible effect, search for the function name globally and patch the last active definition.
- Verify the rendered browser DOM/class/columns after export, not only the edited source.

## Visual Table Layout

- Material-analysis tables have multiple shapes:
- `period + material_name + metrics + note`
- `material_name + metrics + note`
- tag drilldown `material_name + metrics`
- Prefer a shared `colgroup` helper or header-based width detection over `nth-child` CSS.
- If a newly inserted metric column makes cards or summaries show impossible values, suspect render/helper column-index drift before blaming the source data. The table body may be correct because it renders arrays in order, while overview cards still read fixed indexes like `row[5]`.
- For any table-schema change, search `render.js` and extension scripts for numeric row reads (`row[5]`, `TotalRow[10]`, etc.) and convert user-facing summary/card reads to header-based indexes.
- For Top material tables, the `material_name` column should be intentionally wide and metric columns compact.
- Browser-verify all relevant module/channel tabs. A table can look fixed in one channel while another family remains broken.
- Clean up any temporary Playwright tests, screenshots, `node_modules`, or test-results after verification.
- If Chinese text appears as mojibake, inspect source strings first, then exported inline scripts. Fix the source and re-export instead of patching only `standalone-report.html`.
- Editable summary/note boxes should render empty when they have no saved content. Do not set visible placeholders such as `输入备注` or `在这里编辑本段摘要说明`.

## Generated Notes And Banners

- Unwanted banners often come from generated JSON fields such as `section.data.notice` or `section.data.note`.
- Fix the generator (`normalize.js` or an extension script) first.
- Update current generated JSON only when the user needs an immediate refresh.
- Add a render guard only as defense against stale payloads, not as the primary fix.

## Standalone Export And Saved State

- If a standalone `file://` export renders blank, inspect console first, then check whether render attempted to restore auto-save/localStorage state while `window.__EXPORT_STATE__.disableLocalStorage` is true. Auto-save restore should be gated by `shouldUseLocalStorage()`.
- When merging user edits from an older/forked standalone HTML, parse `window.__EXPORT_STATE__`; do not scrape only the current DOM. User edits can live in `summaryTexts`, `sectionNotes`, `channelNotes`, `materialRowNotes`, and `annotationKeys`.
- After copying annotations across a report whose table columns changed, compare source and target `section.data.columns` and adjust annotation column indexes where needed.
- Verify state transfer by checking counts and rendered examples: annotation key count, section note count, summary text count, material row note count, visible annotated cells, and at least one copied text snippet.

## Agency Blank Metrics

- If agency tables show `-` for `ROI-7`, `LTV-1`, `LTV-7`, or retention while raw totals exist, inspect the generated section rows before blaming source data.
- If many agency rows show `未识别代理商`, inspect `.cache/agency-analysis/*.json` for stale failed M+ responses such as `code: 4400/4403` with empty `data`. Failed API payloads must not be reused as valid lookup cache; delete those cache files and refetch after token/permission changes.
- Aggregators such as `summarizeAgentRows()` must compute every displayed metric from aggregated totals:
- `cpa = cost / total_device`
- `roi1 = total_pay_amount_1 / cost`
- `roi7 = total_pay_amount_7 / cost`
- `ltv1 = total_pay_amount_1 / total_device`
- `ltv7 = total_pay_amount_7 / total_device`
- `new_rate = rt_new_device / total_device`
- `retain2_rate = total_retain_num_2 / total_device`
- After changing aggregation, rebuild JSON, spot-check `agency_<channel>_breakdown`, spot-check at least one detailed agency table, run `npm run check:app`, then export.

## Navigation Hierarchy

- Treat numbering/text and visual hierarchy as separate checks.
- Updating `title` or `navLabel` is not enough if the rendered link class is still wrong.
- Avoid broad suffix logic like `endsWith("_rta_breakdown")`; it can promote child sections such as `os_rta_breakdown`.
- Extract exact intended suffixes and verify the left nav in the browser.
- If navigation contracts change, update `check-report.js` in the same change.

## Retention And Source Data

- Use `total_retain_num_2` for retention rate; do not substitute `retain_num_2`.
- If a live query shows `total_retain_num_2` but HTML shows `0.0%`, suspect pipeline/stale payload before source data.
- If Shark report-period `total_retain_num_2` is all `null` or `0` while compare period is normal, check the fetch timestamp against the report end date. D2 retention can be incomplete when pulled too early; refetch the same date range after the metric has settled before changing formulas.
- M+ D2 retention must also come from `total_retain_num_2`. If an M+ response lacks `total_retain_num_2`, treat it as a missing-field/source issue and refetch or fix the request fields; do not map or fall back to `retain_num_2`.
- Material overview cards are generated in `extend-material-top-table.js`; `summarizeRows()` must compute `retain2_rate = total_retain_num_2 / total_device` through the normalized `retain_num_2` field, and `buildOverviewCards()` must include the `次留率` card. Do not only fix table rows.
- After refreshing M+ channel pages, validate all five channel families and both periods.
- If a channel truly returns zero retention after fresh refetch, state it as a source-return fact.
- M+ requests must not silently hardcode a default `dept_names` filter. Only pass `dept_names` when the user explicitly provided team spaces or the input payload already carries `mkt_dept_names`/`mkt_dept_name`.
- Shark department filtering is source-level: if `shark_depts` is present, every Shark request must include/filter by the `STAT_GROUP_BY_DEPT` department group dimension before aggregation.
- Shared material analyze requests should avoid `STAT_GROUP_BY_MATERIAL + STAT_GROUP_BY_MATERIAL_TYPE`. Fetch by material first, then classify/filter by material-list attributes or type-scoped scans downstream.
- Star-video analysis should import M+ `common.request` from `MKT_ANALYZE_DIR`; avoid depending on `MKT_AD_MANAGER_DIR` for `material/list`, because teammate skill layouts may not include the same helper modules there.

## Validation Checklist

- Presentation-only change: export standalone, inspect browser.
- Data-logic change: rebuild JSON, run `npm run check:app`, export.
- Fresh data change: run the safe serial finalize command from `commands.md`.
- Stale-output complaint: compare raw JSON, generated JSON, inline payload, and served HTML timestamp.
- Visual table complaint: measure rendered browser widths across every relevant tab/channel.
- Table-schema change: audit row/header length, inserted column placement, formulas for any new share column, and all cards/summaries that read table rows by index.
- Material overview complaint: switch through every material channel tab and compare cards against the channel's material type breakdown by header name.
- `spawn ... python.exe ENOENT` means the local Python executable path is wrong. Configure `MKT_PYTHON_EXE` or ensure `python` is on PATH; do not patch a user-specific absolute Python path into the template.
