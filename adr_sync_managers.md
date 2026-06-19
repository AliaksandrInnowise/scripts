# ADR: KPI Sync for Manager Files

**Status:** Accepted  
**Date:** 2026-06-19  
**Script:** `sync_all_managers.js`

## Summary

In the context of maintaining a shared task/weight and penalty/weight list across 15+ manager KPI files, facing the burden and error risk of manually editing every manager file whenever the list changes, we decided for an Apps Script-based sync (folder scan + label-based row matching + automatic IMPORTRANGE/formula rewriting) to achieve a single-action update across all files — accepting that row removal is destructive: deleted tasks/penalties take any manager-entered data with them, with no in-script undo.

## Context

The backoffice spreadsheet's **INFO** tab holds the master list of tasks and penalties (name + weight) used by every manager's KPI file. Each manager file pulls this list via IMPORTRANGE, anchored at one cell per block (B8/C8 for tasks; the row below the `Penalty` header for penalties) that spills down into the rows below it.

Previously, adding or removing a task or penalty in INFO required manually editing every manager file: inserting/deleting rows, fixing the SUMPRODUCT totals, and widening or narrowing the IMPORTRANGE range. With 15+ manager files, this was slow, repetitive, and error-prone — a missed file would silently drift out of sync with INFO with no visible signal that it had happened.

INFO's layout adds complexity: the task block, a label-only block, and the penalty block sit back-to-back with no blank row between them, so a naive "count until first blank cell" overcounts into the next section. Manager files also vary in row count as tasks/penalties are added over time, so automation must detect block boundaries by label rather than assume fixed total-row numbers — while still relying on a fixed spill anchor row for each block.

## Decision

Build an Apps Script bound to the **backoffice spreadsheet** (the one with the INFO tab) that:

1. **Counts INFO rows using block-specific logic:**
   - **Tasks:** walk column A from the row after the first task until the next non-blank cell — that cell is the following section's merge label (e.g. "Зона ответственности"). Rows inside a merged label read as blank via `getValue()`, so this terminates at the section boundary without needing the Merged Ranges API.
   - **Penalties:** locate the **`Штрафы`** label in column A, then count penalty rows by walking column B downward until the first blank name cell.

2. **Scans every Google Sheet in a designated Drive folder** (via `MANAGER_FILES_FOLDER_ID`) rather than maintaining a manual file registry, so newly added managers are picked up automatically. The backoffice spreadsheet itself is excluded even if it sits in the same folder. An optional `MANAGER_FILE_NAME_FILTER` can limit sync to matching filenames.

3. **Locates structure inside each manager file by label-matching** in column B:
   - `Total Coefficient` — end of task block; also used to identify the correct tab when a spreadsheet has multiple sheets
   - `Penalty` — penalty section header
   - `Total Penalty Coefficient` — end of penalty block

   Block **size** and **total rows** are dynamic; spill **anchor rows** are not fully dynamic — tasks always start at row 8 (B8/C8 IMPORTRANGE anchor). Penalty data starts on the row immediately below the `Penalty` header.

4. **Inserts or removes rows** in each manager file to match INFO's current count:
   - Rows are inserted directly before the block's **Total …** row so the IMPORTRANGE spill has room to grow.
   - Rows are **removed from the bottom** of the block (not the top) so remaining rows stay aligned with INFO's first N entries.
   - On insert: copy formatting from the last existing row and write **G/H helper formulas** into new rows. Columns B/C are left alone — they auto-populate once the IMPORTRANGE range is widened.

5. **Rewrites formulas after structural changes:**
   - **IMPORTRANGE anchor** (columns B and C): replace **both** the start and end row of the range to match INFO's current block — not just the end. This deliberately fixes manually broken or off-by-one ranges rather than preserving them.
   - **SUMPRODUCT totals** in the `Total Coefficient` and `Total Penalty Coefficient` rows: rewrite to span the block's first-to-last data row.

6. **Uses the same spill-block pattern for tasks and penalties** — one IMPORTRANGE anchor per block, identical insert/remove/formula-rewrite logic.

7. **Exposes a custom menu ("KPI Sync")** with separate **Dry Run** and **Run Sync** actions, plus a confirmation dialog on real sync, so changes can be previewed before being applied.

8. **Logs every run** per file to a **Sync Log** tab in the backoffice spreadsheet (created automatically if missing).

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Manual registry of manager file IDs | Doesn't scale; every new manager requires a script edit |
| Fully fixed row numbers in manager files | Breaks when task/penalty count changes; files already differ in row count |
| Non-destructive removal (leave orphan rows) | Orphan rows drift from INFO, totals misalign, and Month data sits on dead tasks |
| Only patch the end row of IMPORTRANGE ranges | Preserves silently wrong start rows; caused real off-by-one bugs in penalty ranges |
| Blank-cell walk for all INFO counting | Overcounts across adjacent sections with no blank separator |
| Sync bound to each manager file individually | N installations, N runs, no single backoffice action |

## Consequences

**Positive**

- Adding or removing a task or penalty in INFO becomes a single action (run sync) instead of N manual edits. This scales cleanly as more manager files are added.
- Structural drift in manager files surfaces as **SKIPPED** or **ERROR** log entries instead of silent miscalculation.
- Formula self-healing corrects stale IMPORTRANGE and SUMPRODUCT ranges (e.g. a long-standing off-by-one in the penalty range).

**Negative / tradeoffs**

- **Row deletion is destructive:** if INFO removes a task or penalty, the corresponding row — including any manager-entered Month 1/2/3 data — is deleted in every manager file. Recovery relies on Google Sheets version history only.
- **Partial sync is possible:** if a file is missing the `Penalty` header or `Total Penalty Coefficient` label, task sync may succeed while penalty sync is skipped. The log records this, but the file is not fully synced.
- **Self-healing can change totals without INFO edits:** rewriting formulas from INFO's current state may shift calculated numbers even when the task/penalty list hasn't changed. Managers should be told an unexplained shift may be formula repair, not bad data.
- **Layout assumptions remain:** files that deviate from the expected spill pattern or labels are skipped rather than guessed at. Over time this creates pressure to keep manager files structurally uniform.
- **Folder-scoped only:** the script does not recurse into Drive subfolders and only processes Google Sheets files directly in the configured folder.

## Out of scope

This ADR and script do **not** cover:

- **Monthly close / formula freezing** — handled separately by `freeze_month.js`
- Subfolder scanning or non–Google Sheets file types
- Editing INFO itself (the script reads INFO; humans edit it)
- Backoffice spreadsheet KPI display data (the backoffice file is excluded from sync)
