/**
 * KPI TASK & PENALTY SYNC — bound to the BACKOFFICE spreadsheet (the one with the INFO tab).
 *
 * Both the TASK block (INFO A4:A17, manager B8/C8 spill) and the PENALTY block
 * (INFO A26:A32, manager B27/C27 spill) now use the SAME pattern: one IMPORTRANGE
 * formula in the anchor cell (B8/C8 for tasks, B27/C27 for penalties) that spills
 * down to fill the whole block. So both blocks are synced with the same logic:
 *   1. Count rows in INFO (stop at the next section's merge label in column A).
 *   2. Insert/remove matching rows in the manager file just before the block's
 *      "Total ..." row, so the spill has room to grow into.
 *   3. Rewrite the anchor cell's IMPORTRANGE range (e.g. INFO!B4:B17 -> INFO!B4:B18)
 *      so the spill actually pulls in the new row.
 *   4. Rewrite the SUMPRODUCT range in the "Total ..." row to cover the new last row.
 *   5. Copy down the G/H helper formulas into newly inserted rows.
 *
 * Row REMOVAL is ENABLED for both blocks: if a task or penalty is deleted from INFO,
 * the corresponding row is deleted from every manager file — INCLUDING any manager-
 * entered Month 1/2/3 data in that row. There is no undo from this script; only Google
 * Sheets' built-in version history can recover a deleted row's prior content.
 */

const BACKOFFICE_INFO_TAB = 'INFO';
const INFO_TASK_FIRST_ROW = 4;   // INFO!B4 is the first task
const INFO_PENALTY_NAME_COL = 2; // column B (also used for tasks)
const INFO_WEIGHT_COL = 3;       // column C (also used for tasks)

const MGR_TASK_FIRST_ROW = 8;
const MGR_TOTAL_COEFFICIENT_LABEL = 'Total Coefficient';
const MGR_PENALTY_HEADER_LABEL = 'Penalty';
const MGR_TOTAL_PENALTY_LABEL = 'Total Penalty Coefficient';

// ─── CONFIGURE THESE TWO LINES ───
const MANAGER_FILES_FOLDER_ID = '1jv7n0djs4FVqvY3y81Geb6U_3ChzjmQ5';
const MANAGER_FILE_NAME_FILTER = null;

const LOG_SHEET_NAME = 'Sync Log';

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('KPI Sync')
    .addItem('Dry run (preview changes)', 'runDryRun')
    .addItem('Run sync (apply changes)', 'runRealSync')
    .addToUi();
}

function runDryRun() {
  syncAllManagerFiles(true);
}

function runRealSync() {
  const ui = SpreadsheetApp.getUi();
  const confirm = ui.alert(
    'Run KPI Sync',
    'This will insert/remove rows for TASKS and PENALTIES in every manager file found in ' +
      'the configured Drive folder to match the current INFO lists. Continue?',
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) return;
  syncAllManagerFiles(false);
}

function syncAllManagerFiles(dryRun) {
  const backoffice = SpreadsheetApp.getActiveSpreadsheet();
  const infoSheet = backoffice.getSheetByName(BACKOFFICE_INFO_TAB);
  if (!infoSheet) {
    throw new Error('Could not find a tab named "' + BACKOFFICE_INFO_TAB + '" in this spreadsheet.');
  }

  const currentTaskCount = countInfoTasks(infoSheet);
  const infoPenaltyStartRow = getInfoPenaltyRow(infoSheet);
  const infoPenaltyCount = countInfoPenalties(infoSheet, infoPenaltyStartRow);

  const log = [];
  log.push(['Timestamp', new Date().toISOString()]);
  log.push(['Mode', dryRun ? 'DRY RUN (no changes applied)' : 'REAL SYNC (changes applied)']);
  log.push(['INFO Tasks detected', currentTaskCount]);
  log.push(['INFO Penalties detected', infoPenaltyCount + ' (starting at row ' + infoPenaltyStartRow + ')']);
  log.push(['']);
  log.push(['Manager', 'Status', 'Details']);

  const folder = DriveApp.getFolderById(MANAGER_FILES_FOLDER_ID);
  const files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);

  let processedAny = false;
  while (files.hasNext()) {
    const file = files.next();
    const fileName = file.getName();

    if (MANAGER_FILE_NAME_FILTER && fileName.indexOf(MANAGER_FILE_NAME_FILTER) === -1) continue;
    if (file.getId() === backoffice.getId()) continue;

    processedAny = true;
    try {
      const result = syncOneManagerFile(file.getId(), currentTaskCount, infoPenaltyStartRow, infoPenaltyCount, dryRun);
      log.push([fileName, result.status, result.details]);
    } catch (e) {
      log.push([fileName, 'ERROR', e.message]);
    }
  }

  if (!processedAny) {
    log.push(['(none)', 'WARNING', 'No matching files found.']);
  }

  writeLog(backoffice, log);
  SpreadsheetApp.getUi().alert(
    (dryRun ? 'Dry run' : 'Sync') + ' complete. See the "' + LOG_SHEET_NAME + '" tab for details.'
  );
}

/**
 * Counts task rows in INFO by walking column A from the row right after the task
 * anchor (row 5) until it hits the next non-blank cell — that next non-blank cell is
 * the top-left of the FOLLOWING section's merge (e.g. "Зона ответственности" at A18),
 * since every other row inside a merge reads as blank via getValue(). This avoids
 * needing the Merged Ranges API and terminates deterministically.
 */
function countInfoTasks(infoSheet) {
  let row = INFO_TASK_FIRST_ROW + 1;
  while (infoSheet.getRange(row, 1).getValue() === '') {
    row++;
    if (row > 200) throw new Error('Could not find the end of the task block in column A.');
  }
  return row - INFO_TASK_FIRST_ROW;
}

/**
 * Finds the row where the "Штрафы" (Penalty) section label appears in column A.
 */
function getInfoPenaltyRow(infoSheet) {
  const values = infoSheet.getRange(1, 1, 200, 1).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).indexOf('Штрафы') !== -1) return i + 1;
  }
  throw new Error('Could not find "Штрафы" in column A of INFO tab.');
}

/**
 * Counts penalty rows starting at startRow by walking column B until the first blank
 * cell. This assumes every row in the penalty block — including the custom-penalty
 * note row — now has a real weight in column C, making it structurally identical to
 * a normal penalty row (per user confirmation).
 */
function countInfoPenalties(infoSheet, startRow) {
  let row = startRow;
  while (infoSheet.getRange(row, INFO_PENALTY_NAME_COL).getValue() !== '') {
    row++;
    if (row > 300) break;
  }
  return row - startRow;
}

function syncOneManagerFile(fileId, targetTaskCount, infoPenaltyStartRow, infoPenaltyCount, dryRun) {
  const ss = SpreadsheetApp.openById(fileId);
  const sheet = findManagerTab(ss);
  if (!sheet) return { status: 'SKIPPED', details: 'No valid layout found.' };

  // ─── 1. TASK SYNC ───
  const totalCoeffRow = findRowByLabel(sheet, MGR_TOTAL_COEFFICIENT_LABEL, MGR_TASK_FIRST_ROW, MGR_TASK_FIRST_ROW + 50);
  if (totalCoeffRow === -1) return { status: 'SKIPPED', details: 'Could not find "Total Coefficient" label.' };

  const currentTaskCount = totalCoeffRow - MGR_TASK_FIRST_ROW;
  const lastTaskRow = MGR_TASK_FIRST_ROW + currentTaskCount - 1;
  const taskDiff = targetTaskCount - currentTaskCount;

  let taskDetails = 'Tasks match. ';
  if (dryRun) {
    if (taskDiff !== 0) {
      taskDetails = (taskDiff > 0 ? 'Would insert ' + taskDiff : 'Would remove ' + Math.abs(taskDiff)) + ' task row(s). ';
    }
  } else {
    if (taskDiff > 0) {
      insertSpillRows(sheet, lastTaskRow, totalCoeffRow, taskDiff);
      taskDetails = 'Inserted ' + taskDiff + ' task row(s). ';
    } else if (taskDiff < 0) {
      deleteRowsFromBottom(sheet, lastTaskRow, Math.abs(taskDiff));
      taskDetails = 'Removed ' + Math.abs(taskDiff) + ' task row(s) (including any manager-entered data in them). ';
    }
  }

  const newTotalCoeffRow = totalCoeffRow + (dryRun ? 0 : taskDiff);
  const newLastTaskRow = newTotalCoeffRow - 1;

  if (!dryRun && taskDiff !== 0) {
    fixTotalFormulas(sheet, newTotalCoeffRow, MGR_TASK_FIRST_ROW, newLastTaskRow);
    updateAnchorImportRange(sheet, MGR_TASK_FIRST_ROW, INFO_TASK_FIRST_ROW, targetTaskCount);
  }

  // ─── 2. PENALTY SYNC ───
  // Penalty header sits below the (possibly shifted) Total Coefficient row.
  const penaltyHeaderRow = findRowByLabel(sheet, MGR_PENALTY_HEADER_LABEL, newTotalCoeffRow, newTotalCoeffRow + 20);
  let penaltyDetails = 'Penalties match. ';

  if (penaltyHeaderRow === -1) {
    penaltyDetails = 'Could not find "Penalty" header — skipped penalty sync. ';
    return { status: dryRun ? 'WOULD CHANGE' : 'SYNCED', details: taskDetails + penaltyDetails };
  }

  const mgrPenaltyFirstRow = penaltyHeaderRow + 1; // e.g. row 27 if header is row 26
  const totalPenaltyRow = findRowByLabel(sheet, MGR_TOTAL_PENALTY_LABEL, mgrPenaltyFirstRow, mgrPenaltyFirstRow + 50);

  if (totalPenaltyRow === -1) {
    penaltyDetails = 'Could not find "Total Penalty Coefficient" label — skipped penalty sync. ';
    return { status: dryRun ? 'WOULD CHANGE' : 'SYNCED', details: taskDetails + penaltyDetails };
  }

  const currentPenaltyCount = totalPenaltyRow - mgrPenaltyFirstRow;
  const lastPenaltyRow = mgrPenaltyFirstRow + currentPenaltyCount - 1;
  const penaltyDiff = infoPenaltyCount - currentPenaltyCount;

  if (dryRun) {
    if (penaltyDiff !== 0) {
      penaltyDetails = (penaltyDiff > 0 ? 'Would insert ' + penaltyDiff : 'Would remove ' + Math.abs(penaltyDiff)) + ' penalty row(s) and update IMPORTRANGE range.';
    }
  } else {
    if (penaltyDiff > 0) {
      insertSpillRows(sheet, lastPenaltyRow, totalPenaltyRow, penaltyDiff);
      penaltyDetails = 'Inserted ' + penaltyDiff + ' penalty row(s). ';
    } else if (penaltyDiff < 0) {
      deleteRowsFromBottom(sheet, lastPenaltyRow, Math.abs(penaltyDiff));
      penaltyDetails = 'Removed ' + Math.abs(penaltyDiff) + ' penalty row(s) (including any manager-entered data in them). ';
    }

    const newTotalPenaltyRow = totalPenaltyRow + penaltyDiff; // shifts up on removal too
    const newLastPenaltyRow = mgrPenaltyFirstRow + infoPenaltyCount - 1;

    updateAnchorImportRange(sheet, mgrPenaltyFirstRow, infoPenaltyStartRow, infoPenaltyCount);
    fixTotalFormulas(sheet, newTotalPenaltyRow, mgrPenaltyFirstRow, newLastPenaltyRow);
  }

  return {
    status: dryRun ? 'WOULD CHANGE' : 'SYNCED',
    details: taskDetails + penaltyDetails
  };
}

function findManagerTab(ss) {
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    if (findRowByLabel(sheets[i], MGR_TOTAL_COEFFICIENT_LABEL, MGR_TASK_FIRST_ROW, MGR_TASK_FIRST_ROW + 50) !== -1) return sheets[i];
  }
  return null;
}

function findRowByLabel(sheet, label, searchFrom, searchTo) {
  const values = sheet.getRange(searchFrom, 2, searchTo - searchFrom + 1, 1).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() === label) return searchFrom + i;
  }
  return -1;
}

/**
 * Deletes the LAST numRows rows of a block (i.e. the rows that fall outside INFO's
 * new, smaller count) — e.g. if a block shrinks from 6 rows to 5, this deletes row 6,
 * not row 1, so the remaining rows stay aligned with INFO's first N entries. Deletes
 * unconditionally, including any manager-entered D/E/F data in those rows — there is
 * no recovery from this script itself; only Google Sheets version history.
 */
function deleteRowsFromBottom(sheet, lastExistingRow, numRows) {
  const firstRowToDelete = lastExistingRow - numRows + 1;
  sheet.deleteRows(firstRowToDelete, numRows);
}

/**
 * Inserts numRows blank rows directly before insertBeforeRow (the block's "Total ..."
 * row), copies formatting + G/H helper formulas down from the last existing row of the
 * block. Does NOT touch B/C — those are spill-result cells that will auto-populate once
 * the anchor cell's IMPORTRANGE range is widened (see updateAnchorImportRange).
 */
function insertSpillRows(sheet, lastExistingRow, insertBeforeRow, numRows) {
  sheet.insertRowsBefore(insertBeforeRow, numRows);
  const sourceRowRange = sheet.getRange(lastExistingRow, 1, 1, 8); // A:H of last existing row
  for (let i = 0; i < numRows; i++) {
    const destRow = lastExistingRow + 1 + i;
    sourceRowRange.copyTo(sheet.getRange(destRow, 1, 1, 8), { formatOnly: true });
    sheet.getRange(destRow, 7).setFormula('=IF(COUNT(D' + destRow + ':F' + destRow + ')>0, AVERAGE(D' + destRow + ':F' + destRow + '), 0)'); // G
    sheet.getRange(destRow, 8).setFormula('=IFERROR((C' + destRow + ' * G' + destRow + ') / 3, 0)'); // H
  }
}

/**
 * Rewrites the SUMPRODUCT formula in a "Total ..." row to span firstRow:lastRow.
 * Used for both Total Coefficient (task block) and Total Penalty Coefficient (penalty
 * block) — same shape, different anchor rows.
 */
function fixTotalFormulas(sheet, totalRow, firstRow, lastRow) {
  ['D', 'E', 'F'].forEach(function (col) {
    sheet.getRange(col + totalRow).setFormula(
      '=SUMPRODUCT($C$' + firstRow + ':$C$' + lastRow + ', ' + col + firstRow + ':' + col + lastRow + ')'
    );
  });
}

/**
 * Rewrites the spilling IMPORTRANGE formula in the anchor row's B and C cells so its
 * range covers the new INFO row count. Works for both the task anchor (B8/C8 ->
 * INFO!B4:B{N}) and the penalty anchor (B27/C27 -> INFO!B26:B{N}), since both now use
 * the identical single-spill pattern.
 */
/**
 * Rewrites the spilling IMPORTRANGE formula in the anchor row's B and C cells so its
 * range exactly matches INFO!{col}{infoFirstRow}:{col}{infoFirstRow + infoRowCount - 1}.
 * Rewrites BOTH the start and end row of the range (not just the end) — this matters
 * because a manually-seeded formula can have the wrong start row baked in, and only
 * patching the end would silently preserve that error on every sync.
 */
function updateAnchorImportRange(sheet, mgrAnchorRow, infoFirstRow, infoRowCount) {
  const newInfoLastRow = infoFirstRow + infoRowCount - 1;
  [INFO_PENALTY_NAME_COL, INFO_WEIGHT_COL].forEach(function (col) { // columns B and C
    const cell = sheet.getRange(mgrAnchorRow, col);
    const formula = cell.getFormula();
    if (!formula) return;
    const colLetter = String.fromCharCode(64 + col); // 2 -> 'B', 3 -> 'C'
    // Matches: !<colLetter><digits>:<colLetter><digits>  (e.g. !B27:B33) and replaces
    // BOTH row numbers, regardless of what was there before.
    const rangePattern = new RegExp('(![\\$]?' + colLetter + '[\\$]?)\\d+(:[\\$]?' + colLetter + '[\\$]?)\\d+', 'g');
    const updated = formula.replace(rangePattern, '$1' + infoFirstRow + '$2' + newInfoLastRow);
    if (formula !== updated) cell.setFormula(updated);
  });
}

function writeLog(backoffice, rows) {
  let log = backoffice.getSheetByName(LOG_SHEET_NAME);
  if (!log) log = backoffice.insertSheet(LOG_SHEET_NAME);
  const startRow = log.getLastRow() + 2;
  log.getRange(startRow, 1, rows.length, 3).setValues(
    rows.map(function (r) { return [r[0] || '', r[1] || '', r[2] || '']; })
  );
}