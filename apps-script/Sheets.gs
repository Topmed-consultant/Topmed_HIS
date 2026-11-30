/* Google Sheets access. Strings are always written as plain text, so "=..." is never run as a formula. */
function apiError_(code, message) { var e = new Error(message); e.apiCode = code; return e; }
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }

function ss_() {
  var id = prop_('SHEET_ID');
  if (!id) throw apiError_('E-SRV-04', 'The backend is not set up yet. Run setup() once from the Apps Script editor.');
  return SpreadsheetApp.openById(id);
}
/** Tabs of the MASTER workbook (index, staff, audit). */
var projectsChecked_ = false;
function sheet_(name) {
  var ss = ss_(), sh = ss.getSheetByName(name);
  if (sh && name === 'Projects' && !projectsChecked_) {            // an index from before "one sheet per hospital" has other columns: archive it, start a new one
    projectsChecked_ = true;
    if (String(sh.getRange(1, 3).getValue()) !== 'spreadsheetId') {
      sh.setName(ss.getSheetByName('OLD Projects') ? 'OLD Projects ' + new Date().toISOString().slice(0, 10) : 'OLD Projects');
      sh = null;
    }
  }
  if (!sh) {
    sh = ss.insertSheet(name);
    var h = SHEETS[name];
    sh.getRange(1, 1, 1, h.length).setNumberFormat('@').setValues([h]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function writeText_(range, values) { range.setNumberFormat('@'); range.setValues(values); }
function findRows_(sh, key) {
  var n = sh.getLastRow();
  if (n < 2) return [];
  var vals = sh.getRange(2, 1, n - 1, 1).getValues(), out = [];
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0]) === key) out.push(i + 2);
  return out;
}
function appendRows_(sh, rows) {
  if (!rows.length) return;
  var start = sh.getLastRow() + 1, need = start + rows.length - 1;
  if (need > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  writeText_(sh.getRange(start, 1, rows.length, rows[0].length), rows);
}
function audit_(email, action, detail, result) {
  appendRows_(sheet_('Audit'), [[new Date().toISOString(), email || '', action, detail || '', result].map(String)]);
}
function sha_(str) { return toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8)); }
function safeParse_(s) { try { return JSON.parse(s) || {}; } catch (e) { return {}; } }

/** Hospital workbooks ------------------------------------------------------------------------------------ */
function bookName_(p) {
  var h = (p.hospital || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 150) || 'Untitled hospital', v = p.review && p.review.version || 1;
  return v > 1 ? updatedBookName_(h, v) : h + ' - HIS requirements';
}
function updatedBookName_(hospital, version) { return ((hospital || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 150) || 'Untitled hospital') + ' - updated v' + version; }

function createHospitalBook_(p) {
  var folder;
  try { folder = DriveApp.getFolderById(prop_('FOLDER_ID') || ensureFolder_()); }       // checked BEFORE creating anything, so a failure leaves no stray file
  catch (e) { throw apiError_('E-SRV-10', 'Google Drive is not available to the backend. In the Apps Script editor run migrateToPerHospital once and approve the permissions, then Deploy > Manage deployments > New version.'); }
  var ss = SpreadsheetApp.create(bookName_(p));
  DriveApp.getFileById(ss.getId()).moveTo(folder);
  ss.getSheets()[0].setName('_tmp');        // the empty default tab; removed once real tabs exist
  return ss;
}

/** Bump when the way tabs are written changes: every tab is then written again the next time, which repairs old ones. */
var WRITER_VERSION = 'w3';
function specHash_(spec) { return sha_(WRITER_VERSION + JSON.stringify(spec)); }
/**
 * Writes several tabs. Every tab is created BEFORE any formula is set: a formula that points to a tab that does not exist yet
 * is stored by Google Sheets as #REF! and never repairs itself (this is what broke Ranking and Evaluation Score).
 */
function writeSpecs_(ss, specs) {
  specs.forEach(function (spec) { if (!ss.getSheetByName(spec.name)) ss.insertSheet(spec.name); });
  specs.forEach(function (spec) { writeSpec_(ss, spec); });
}

/** (Re)writes one human-readable tab. */
function writeSpec_(ss, spec) {
  var sh = ss.getSheetByName(spec.name) || ss.insertSheet(spec.name);
  var f = sh.getFilter(); if (f) f.remove();
  sh.clear();
  var b = buildGrid_(spec), h = b.grid.length, w = b.width;
  if (sh.getMaxRows() < h) sh.insertRowsAfter(sh.getMaxRows(), h - sh.getMaxRows());
  if (sh.getMaxColumns() < w) sh.insertColumnsAfter(sh.getMaxColumns(), w - sh.getMaxColumns());
  sh.getRange(1, 1, h, w).setNumberFormat('@');
  b.numericCols.forEach(function (isNum, i) { if (isNum) sh.getRange(b.dataStart, i + 1, spec.rows.length, 1).setNumberFormat('0'); });
  sh.getRange(1, 1, h, w).setValues(b.grid);
  formulaRuns_(spec, b.dataStart).forEach(function (run) {              // live formulas (checked by validateView_: calculation functions only)
    var rg = sh.getRange(run.row, run.col, run.formulas.length, 1);
    rg.setNumberFormat('0.0##');
    rg.setFormulas(run.formulas);
  });
  if (b.notes) sh.getRange(1, 1, b.notes, 1).setFontWeight('bold').setFontColor(STYLE.header[0]);
  sh.getRange(b.headerRow, 1, 1, spec.columns.length).setBackground(STYLE.header[0]).setFontColor(STYLE.header[1]).setFontWeight('bold').setVerticalAlignment('middle').setWrap(true);
  if (spec.rows.length) {
    var data = sh.getRange(b.dataStart, 1, spec.rows.length, spec.columns.length), g = styleGrid_(spec);
    data.setWrap(true).setVerticalAlignment('top').setFontColor('#2B323A');
    data.setBackgrounds(g.bg.map(function (r) { return r.map(function (c) { return c || '#FFFFFF'; }); }));
    data.setFontColors(g.fc.map(function (r) { return r.map(function (c) { return c || '#2B323A'; }); }));
    spec.columns.forEach(function (c, i) { if (c.kind) sh.getRange(b.dataStart, i + 1, spec.rows.length, 1).setHorizontalAlignment('center'); });
    var rules = [];
    sh.setConditionalFormatRules([]);                                     // sh.clear() leaves old rules behind
    spec.columns.forEach(function (c, i) {
      if (c.kind !== 'score100' && c.kind !== 'ratio') return;
      var rng = sh.getRange(b.dataStart, i + 1, spec.rows.length, 1);
      STYLE.rules[c.kind].forEach(function (r) {
        var rule = SpreadsheetApp.newConditionalFormatRule();
        if (r.from !== null && r.to !== null) rule = rule.whenFormulaSatisfied('=AND(ISNUMBER(' + rng.getA1Notation().split(':')[0] + '),' + rng.getA1Notation().split(':')[0] + '>=' + r.from + ',' + rng.getA1Notation().split(':')[0] + '<' + r.to + ')');
        else if (r.from !== null) rule = rule.whenNumberGreaterThanOrEqualTo(r.from);
        else rule = rule.whenFormulaSatisfied('=AND(ISNUMBER(' + rng.getA1Notation().split(':')[0] + '),' + rng.getA1Notation().split(':')[0] + '<' + r.to + ')');
        rules.push(rule.setBackground(r.tone[0]).setFontColor(r.tone[1]).setRanges([rng]).build());
      });
    });
    if (rules.length) sh.setConditionalFormatRules(rules);
  }
  spec.columns.forEach(function (c, i) { sh.setColumnWidth(i + 1, Math.round(c.width * 7)); });
  sh.setFrozenRows(b.headerRow);
  sh.getRange(b.headerRow, 1, spec.rows.length + 1, spec.columns.length).createFilter();
  sh.setTabColor('#C98F91');
}
/** Hidden tab with the exact stored data (used later to rebuild the project and publish it to vendors). */
function writeDataTab_(ss, name, header, rows) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  var grid = [header].concat(rows), need = grid.length;
  if (sh.getMaxColumns() < header.length) sh.insertColumnsAfter(sh.getMaxColumns(), header.length - sh.getMaxColumns());
  if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  writeText_(sh.getRange(1, 1, need, header.length), grid);
  sh.setFrozenRows(1);
  if (!sh.isSheetHidden()) sh.hideSheet();
}

/** A hidden machine tab that is appended to / updated in place (created with its header if missing). */
function dataTab_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    var h = DATA_HEADERS[name];
    sh.getRange(1, 1, 1, h.length).setNumberFormat('@').setValues([h]);
    sh.setFrozenRows(1); sh.hideSheet();
  } else {
    var need = DATA_HEADERS[name].length;                                  // a tab from an older version: add the new columns and header
    if (sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());
    if (!String(sh.getRange(1, need).getValue())) writeText_(sh.getRange(1, 1, 1, need), [DATA_HEADERS[name]]);
  }
  return sh;
}
/** Replaces every row whose first column equals key (consecutive rows are removed in one call). */
function replaceRowsByKey_(sh, key, rows) {
  var found = findRows_(sh, key);
  if (found.length) {
    var runs = [], start = found[0], prev = found[0];
    for (var i = 1; i <= found.length; i++) {
      if (i < found.length && found[i] === prev + 1) { prev = found[i]; continue; }
      runs.push([start, prev - start + 1]); start = found[i]; prev = found[i];
    }
    var last = sh.getLastRow();
    for (var r = runs.length - 1; r >= 0; r--) {
      if (runs[r][0] === 2 && runs[r][1] === last - 1) sh.getRange(2, 1, runs[r][1], sh.getMaxColumns()).clearContent();   // a sheet cannot lose all non-frozen rows
      else sh.deleteRows(runs[r][0], runs[r][1]);
    }
  }
  appendRows_(sh, rows);
}
/** Reads `cols` columns. A tab made by an older version may have fewer: the missing ones read as empty. */
function readRows_(sh, cols) {
  var n = sh.getLastRow();
  if (n < 2) return [];
  var have = Math.min(cols, sh.getMaxColumns()), rows = sh.getRange(2, 1, n - 1, have).getValues();
  if (have < cols) rows.forEach(function (r) { while (r.length < cols) r.push(''); });
  return rows;
}

/** Removes one row. A sheet cannot lose every non-frozen row, so the only data row is cleared instead. */
function deleteRowSafe_(sh, row) {
  if (row === 2 && sh.getLastRow() === 2) sh.getRange(2, 1, 1, sh.getMaxColumns()).clearContent();
  else sh.deleteRows(row, 1);
}
