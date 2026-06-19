# User Guide: KPI Sync Script

## Who this is for

Anyone setting up or maintaining the KPI sync system on the **backoffice spreadsheet** (the one with the INFO tab). This script lives on the backoffice file only — not on individual manager files.

## What the script does

Keeps every manager KPI file in sync with the task and penalty lists maintained in the backoffice spreadsheet's **INFO** tab. When you add or remove a task or penalty in INFO, running a sync updates every manager file to match — no manual row editing required.

For each manager file the script:

1. Counts tasks and penalties in INFO.
2. Inserts or removes rows in the manager file just before each block's **Total …** row.
3. Rewrites the IMPORTRANGE spill formula (columns B and C) to pull the updated INFO range.
4. Rewrites the SUMPRODUCT total formulas in the **Total Coefficient** and **Total Penalty Coefficient** rows.
5. Copies helper formulas into newly inserted rows (columns G and H).

Always run **Dry run** first — it makes no changes and writes a report to the **Sync Log** tab.

## Critical prerequisites

Before installing or running the script, confirm the following.

### Backoffice spreadsheet (INFO tab)

- A tab named **INFO** must exist in the backoffice spreadsheet.
- **Task block:** task names and weights live in columns B and C starting at row 4. The script counts tasks by reading column A until the next section label appears.
- **Penalty block:** the penalty section must be marked by a cell in column A containing **Штрафы**. Penalty names and weights follow in columns B and C from that row downward. Every penalty row must have a name in column B (including any custom-penalty note row).
- Edit INFO by adding/removing rows inside the task or penalty block. Extend merged section labels in column A if needed.

### Manager KPI files

- All manager files must live in **one Google Drive folder** (no subfolders — the script only reads files directly inside the folder).
- Do not put unrelated Google Sheets in that folder; the script processes every spreadsheet it finds there.
- The backoffice spreadsheet itself is **automatically skipped**, even if it happens to be in the same folder.
- Each manager file must use the standard KPI layout with these **exact labels in column B**:
  - `Total Coefficient` — end of the task block (also used to identify the correct tab)
  - `Penalty` — penalty section header
  - `Total Penalty Coefficient` — end of the penalty block
- Task rows start at **row 8**. The first task row (B8/C8) must contain IMPORTRANGE formulas that spill down to fill the block.
- The penalty block uses the same IMPORTRANGE spill pattern in its first data row (the row below the `Penalty` header).
- If a spreadsheet has multiple tabs, the script selects the tab that contains `Total Coefficient` in column B.

### New manager files

The simplest way to onboard a new manager is to duplicate an existing manager file, clear personal data, and place the copy in the shared folder. Do not build a sheet from scratch unless it matches the standard layout and formulas exactly.

## Installation and one-time setup

### 1. Prepare the manager files folder

Collect all manager KPI Google Sheets in a single Drive folder. Remove any unrelated spreadsheets from that folder.

### 2. Open the backoffice spreadsheet

This is the master file that contains the **INFO** tab. The script must be installed here — not on manager files.

### 3. Install the script

1. Open the backoffice spreadsheet.
2. Go to **Extensions → Apps Script**.
3. Paste the contents of `sync_all_managers.js`, replacing any existing code (or add it alongside other scripts such as `freeze_month.js` in the same project).
4. Click the **Save** icon.

### 4. Configure the script

At the top of the script, set these values:

| Setting | What to set |
|---|---|
| `MANAGER_FILES_FOLDER_ID` | The Google Drive folder ID where manager files live |
| `MANAGER_FILE_NAME_FILTER` | Optional. Set to a substring (e.g. `"KPI"`) to sync only matching filenames, or leave as `null` to sync all sheets in the folder |

**Finding the folder ID:** open the folder in a browser. The URL looks like:

```
https://drive.google.com/drive/folders/1aBcD2EfGhIjKlMnOpQrStUvWxYz
```

The string after `/folders/` is the folder ID.

### 5. Reload and authorize

1. Close and reopen the backoffice spreadsheet (or refresh the page). A **KPI Sync** menu should appear in the menu bar.
2. Run **KPI Sync → Dry run (preview changes)** once. Google will ask you to authorize the script — it needs permission to read and write other spreadsheets in Drive.
3. Click through the prompt: choose your account → **Advanced** → **Go to [project name] (unsafe)** → **Allow**. This is normal for custom Apps Script projects.

### 6. Verify the setup

1. Run **KPI Sync → Dry run (preview changes)** again.
2. Open the **Sync Log** tab (created automatically in the backoffice spreadsheet).
3. Confirm every manager file appears with status **WOULD CHANGE** or details showing **Tasks match / Penalties match**. Investigate any **SKIPPED**, **ERROR**, or **WARNING** entries before running a real sync.

## Day-to-day use

1. Edit **INFO** as usual — add or remove task/penalty rows with a name (column B) and numeric weight (column C).
2. Go to **KPI Sync → Dry run (preview changes)**. Review the **Sync Log** tab — no files are modified.
3. If the log looks correct, go to **KPI Sync → Run sync (apply changes)**. Confirm the warning dialog.
4. Check the **Sync Log** again for final results.
5. Spot-check one or two manager files — confirm new rows appeared, totals look right, and existing month data in unaffected rows is untouched.

## Important things to know

- **Removing a task or penalty deletes the corresponding row in every manager file, including any month data already entered in that row.** There is no undo in the script. Use **File → Version history** in the affected manager file to recover data.
- Always run **Dry run** before **Run sync**, especially after any structural change to INFO (not just adding/removing a single row).
- The script also self-heals broken formulas (e.g. an incorrect IMPORTRANGE range) when it detects a mismatch — check the Sync Log if numbers change unexpectedly.
- The **Sync Log** appends a new report block each run; scroll to the bottom for the latest entry.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| **KPI Sync** menu doesn't appear | Script not saved, or spreadsheet not reloaded | Save in Apps Script, then refresh the backoffice spreadsheet |
| "Could not find a tab named INFO" | Script opened/run from the wrong spreadsheet | Install and run the script from the backoffice file that contains the INFO tab |
| "Could not find Штрафы in column A of INFO tab" | Penalty section label missing or renamed in INFO | Restore the **Штрафы** label in column A of the INFO tab |
| "No matching files found" in Sync Log | Wrong folder ID, empty folder, or all files filtered out | Check `MANAGER_FILES_FOLDER_ID` and `MANAGER_FILE_NAME_FILTER`; confirm manager files are Google Sheets directly in that folder |
| A manager file shows **SKIPPED** | Tab missing expected labels or non-standard layout | Open the file and verify column B contains `Total Coefficient`, `Penalty`, and `Total Penalty Coefficient` exactly |
| Penalty sync skipped but tasks synced | `Penalty` header or `Total Penalty Coefficient` label missing | Fix labels in column B of the manager file |
| **ERROR** for a specific file | Unexpected layout, permission issue, or corrupted formulas | Read the error message in Sync Log; open that manager file and compare against a working one |
| Numbers changed with no INFO edits | Script repaired stale IMPORTRANGE or SUMPRODUCT ranges | Review Sync Log details; this is expected self-healing behavior |
| Authorization prompt keeps appearing | Script not fully authorized, or running under a different Google account | Re-authorize via Dry run; confirm you are logged into the correct account |

## Built-in safeguards

The script will never:

- Modify the backoffice spreadsheet's manager-facing KPI data (the backoffice file itself is excluded from sync).
- Change manager files during a dry run.
- Look inside subfolders of the configured Drive folder.
- Silently skip structural problems — skipped or errored files are recorded in the Sync Log with a reason.
