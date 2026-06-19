const MGR_TASK_FIRST_ROW = 8;
const MGR_MONTH_HEADER_ROW = 7;
const MGR_LABEL_SEARCH_FROM = 1;
const MGR_LABEL_SEARCH_TO = 300;
const MGR_TAB_ANCHOR_LABEL = 'Total Coefficient';

const MANAGER_FILES_FOLDER_ID = '1jv7n0djs4FVqvY3y81Geb6U_3ChzjmQ5';
const FROZEN_CELL_BACKGROUND = '#d8ead3';

const FREEZE_LABELS = [
  MGR_TAB_ANCHOR_LABEL,
  'Total Penalty Coefficient',
  'Task Bonus',
  'Penalty Amount',
  'Monthly Bonus'
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Month freeze')
    .addItem('Close last month', 'closeMonthForAllManagers')
    .addToUi();
}

function closeMonthForAllManagers() {
  const targetMonthName = getPreviousMonthName();
  const folder = DriveApp.getFolderById(MANAGER_FILES_FOLDER_ID);
  const ui = SpreadsheetApp.getUi();
  const { plan, previewLines } = buildFreezePlan(folder, targetMonthName);

  if (plan.length === 0) {
    ui.alert('Nothing to close.\n\n' + previewLines.join('\n'));
    return;
  }

  const response = ui.alert(
    'Confirm closing ' + targetMonthName + ' for ' + plan.length + ' manager(s)',
    previewLines.join('\n') + '\n\nProceed with freezing the values above?',
    ui.ButtonSet.YES_NO
  );
  if (response !== ui.Button.YES) {
    ui.alert('Cancelled. Nothing was changed.');
    return;
  }

  ui.alert('Done.\n\n' + applyFreezePlan(plan).join('\n'));
}

function getPreviousMonthName() {
  const today = new Date();
  const previousMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return Utilities.formatDate(previousMonthDate, Session.getScriptTimeZone(), 'MMMM');
}

function buildFreezePlan(folder, targetMonthName) {
  const plan = [];
  const previewLines = [];
  const files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);

  while (files.hasNext()) {
    const result = previewFileFreeze(files.next(), targetMonthName);
    previewLines.push.apply(previewLines, result.lines);
    if (result.planEntry) plan.push(result.planEntry);
  }

  return { plan: plan, previewLines: previewLines };
}

function previewFileFreeze(file, targetMonthName) {
  const lines = [];
  const ss = SpreadsheetApp.open(file);
  const sheet = findManagerTab(ss);
  if (!sheet) {
    lines.push(file.getName() + ': no valid manager layout found — will skip.');
    return { lines: lines, planEntry: null };
  }

  const targetCol = findTargetMonthColumn(sheet, targetMonthName);
  if (targetCol === -1) {
    lines.push(file.getName() + ': month "' + targetMonthName + '" not found — will skip.');
    return { lines: lines, planEntry: null };
  }

  const collected = collectCellsToFreeze(sheet, targetCol);
  if (collected.missingLabels.length > 0) {
    lines.push(file.getName() + ': labels not found — ' + collected.missingLabels.join(', ') + '.');
  }

  if (collected.cellsToFreeze.length === 0) {
    if (collected.missingLabels.length < FREEZE_LABELS.length) {
      lines.push(file.getName() + ': already fully closed for ' + targetMonthName + '.');
    }
    return { lines: lines, planEntry: null };
  }

  const details = collected.cellsToFreeze.map(function (c) {
    return c.label + '=' + c.value;
  }).join(', ');
  lines.push(file.getName() + ': will close ' + targetMonthName + ' (' + details + ')');

  return {
    lines: lines,
    planEntry: {
      file: file,
      sheetName: sheet.getName(),
      targetCol: targetCol,
      cellsToFreeze: collected.cellsToFreeze
    }
  };
}

function findTargetMonthColumn(sheet, monthName) {
  const labels = sheet.getRange(MGR_MONTH_HEADER_ROW, 1, 1, sheet.getMaxColumns()).getValues()[0];
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] === monthName) return i + 1;
  }
  return -1;
}

function collectCellsToFreeze(sheet, targetCol) {
  const colB = sheet.getRange(MGR_LABEL_SEARCH_FROM, 2, MGR_LABEL_SEARCH_TO - MGR_LABEL_SEARCH_FROM + 1, 1).getValues();
  const labelToRow = {};
  for (let i = 0; i < colB.length; i++) {
    const label = String(colB[i][0]).trim();
    if (label) labelToRow[label] = MGR_LABEL_SEARCH_FROM + i;
  }

  const cellsToFreeze = [];
  const missingLabels = [];
  for (let i = 0; i < FREEZE_LABELS.length; i++) {
    const label = FREEZE_LABELS[i];
    const row = labelToRow[label];
    if (row === undefined) {
      missingLabels.push(label);
      continue;
    }

    const cell = sheet.getRange(row, targetCol);
    if (cell.getFormula() === '') continue;

    cellsToFreeze.push({ row: row, label: label, value: cell.getValue() });
  }

  return { cellsToFreeze: cellsToFreeze, missingLabels: missingLabels };
}

function applyFreezePlan(plan) {
  return plan.map(function (item) {
    const ss = SpreadsheetApp.open(item.file);
    const sheet = ss.getSheetByName(item.sheetName);
    if (!sheet) {
      return item.file.getName() + ': skipped (sheet not found).';
    }

    item.cellsToFreeze.forEach(function (c) {
      const cell = sheet.getRange(c.row, item.targetCol);
      cell.setValue(c.value);
      cell.setBackground(FROZEN_CELL_BACKGROUND);
    });

    return item.file.getName() + ': closed.';
  });
}

function findManagerTab(ss) {
  const sheets = ss.getSheets();
  const searchTo = MGR_TASK_FIRST_ROW + 50;
  for (let i = 0; i < sheets.length; i++) {
    if (findRowByLabel(sheets[i], MGR_TAB_ANCHOR_LABEL, MGR_TASK_FIRST_ROW, searchTo) !== -1) {
      return sheets[i];
    }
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
