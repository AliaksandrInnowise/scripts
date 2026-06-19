# User Guide: Monthly KPI Close Script

## Who this is for

Anyone setting up a new manager KPI sheet or maintaining the monthly close process on the master (backoffice) spreadsheet.

## What the script does

Once a month, open the master spreadsheet and choose **Month freeze → Close last month** from the menu. The script scans every Google Sheet in a designated Drive folder, finds the previous calendar month in each manager file, and shows a preview of the exact values it is about to lock in.

If you confirm, it replaces live formulas with fixed numbers and applies a light green background to those cells so closed values are easy to spot. This ensures that changing tasks, penalties, or weights in later months cannot alter already-finalized results.

The script runs in two passes:

1. **Preview** — reads all manager files and lists what would change. Nothing is written yet.
2. **Apply** — only after you click **Yes**, formulas are replaced with values and the fill color is applied.

## Critical prerequisites

Before you start, ensure your files meet these requirements. If they are not met, the script will skip the file or report missing labels.

**Identical structure.** Every manager spreadsheet must follow the same layout — task block, penalty block, and bonus summary. The number of task or penalty rows may differ between managers; row numbers do not need to match.

**Required labels in column B.** The script finds rows dynamically by exact text in column B. Each manager file must contain these labels (spelling and capitalization must match exactly):

- Total Coefficient
- Total Penalty Coefficient
- Task Bonus
- Penalty Amount
- Monthly Bonus

**Month formatting.** Month names must be plain text in **row 7** of the task header (e.g. `May` in column D, `Month 2` in column E). Do not use years or abbreviations for calendar months. The previous month name must exactly match the full JavaScript month name (e.g. `May`, `June`). The script reads row 7 to determine which column to close.

**Correct KPI tab.** If a spreadsheet has multiple tabs, the script automatically selects the tab that contains `Total Coefficient` in column B. Other tabs are ignored.

**Dedicated folder.** All manager spreadsheet files must live in one Google Drive folder. The script processes every Google Sheet it finds there — do not store unrelated spreadsheets in that folder.

## Setup instructions

### 1. Build or copy the manager template

Create the manager spreadsheet using the same structure as existing managers. The simplest approach is to duplicate an existing manager file (Drive → right-click → Make a copy) and clear personal data, rather than building from scratch.

### 2. Place the file in the shared folder

Move or save the new manager spreadsheet into the same Google Drive folder as all other manager files.

### 3. Get the folder ID (new master sheet only)

Open the folder in a browser. The URL will look like:

```
https://drive.google.com/drive/folders/1aBcD2EfGhIjKlMnOpQrStUvWxYz
```

The string after `/folders/` is the folder ID. Paste it into `MANAGER_FILES_FOLDER_ID` at the top of the script. If you are maintaining an existing setup, this is already configured.

### 4. Confirm the script is on the master sheet

The script must be attached to the master (backoffice) spreadsheet, not to individual manager files. Open the master sheet → **Extensions → Apps Script** and confirm the `freeze_month` script is saved there. The entry point function is `closeMonthForAllManagers`.

### 5. Authorize the script (first time only)

The first time you run the script, Google will show a permissions prompt. Click **Advanced → Go to [project name] (unsafe) → Allow**. This is standard for custom Apps Script projects.

## How to run the monthly close

1. Run anytime after the start of a new month. The script always targets the **previous calendar month** — you do not need to wait for a specific day.
2. Open the master spreadsheet and choose **Month freeze → Close last month**.
3. A preview popup lists each manager file and the exact values about to be frozen (e.g. `Total Coefficient=2.75, Task Bonus=214.6`).
4. Read the list carefully:
   - If everything looks correct, click **Yes**. The script will overwrite those formulas with fixed numbers and apply the green fill.
   - If anything looks wrong, click **No**. Nothing will be changed.

Cells that were already closed (plain value, no formula) are left unchanged.

## What gets frozen

For the previous month column only, the script replaces formulas with values in the row identified by each label:

| Label | Section |
|---|---|
| Total Coefficient | End of the task block |
| Total Penalty Coefficient | End of the penalty block |
| Task Bonus | Bonus summary |
| Penalty Amount | Bonus summary |
| Monthly Bonus | Final monthly total |

Row numbers do not need to match across files. The script locates each row by its column B label, so files with different numbers of tasks or penalties are supported as long as the labels exist.

## Troubleshooting

### File skipped: "no valid manager layout found"

None of the spreadsheet tabs contain `Total Coefficient` in column B. Open the file and confirm it uses the standard KPI template on at least one tab.

### File skipped: month not found

Check row 7 of the manager file. The previous month name must appear as plain text and match exactly (e.g. `May`, not `may` or `May 2026`).

### Warning: "labels not found"

One or more required labels are missing from column B. Compare the file against the label list above. Common causes: an outdated template, a renamed label, or a typo.

### "Already fully closed"

All target cells for that month already contain plain values (no formulas). The script skips them. This is normal if you run the close twice for the same month.

### Cell still shows a formula after running

The cell may not be in the freeze list (wrong label in column B), may belong to a different month column, or the file was not included in the preview list you confirmed. Re-run and check whether that file appeared in the preview.

## Built-in safeguards

The script will never:

- Touch the current (unfinished) month — it only targets the previous calendar month.
- Freeze anything without first showing the full preview list and waiting for your explicit confirmation.
- Modify files outside the designated Google Drive folder.
- Re-freeze cells that are already closed (no formula present).

It will report per-file warnings for missing labels rather than failing silently.
