/* The function list and scoring weights live in the master workbook (tabs "Catalog" and "ScoringConfig"), never in the website. */
function getCatalog_(ifVersion) {
  var ss = ss_(), cat = ss.getSheetByName('Catalog'), sc = ss.getSheetByName('ScoringConfig');
  if (!cat || !sc) throw apiError_('E-CAT-01', 'The function list has not been uploaded yet. Follow "Function list" in docs/BACKEND_SETUP.md.');
  var functions = readRows_(cat, 7).filter(function (r) { return String(r[0]) !== ''; }).map(function (r) {
    return { id: Number(r[0]), department: String(r[1]), subModule: String(r[2]), theme: String(r[3]), grouping: String(r[4]), text: String(r[5]), defaultPriority: String(r[6]) ? String(r[6]) : null };
  });
  var scoring = { priorityWeights: {}, answerScores: {}, departmentWeights: {} };
  readRows_(sc, 3).forEach(function (r) {
    var t = String(r[0]), k = String(r[1]), v = Number(r[2]);
    if (t === 'priority') scoring.priorityWeights[k] = v; else if (t === 'answer') scoring.answerScores[k] = v; else if (t === 'department') scoring.departmentWeights[k] = v;
  });
  var err = validateCatalog_(functions, scoring);
  if (err) throw apiError_(err.code, err.message);
  var version = sha_(JSON.stringify([functions, scoring]));
  if (ifVersion && ifVersion === version) return { unchanged: true, version: version };
  return { unchanged: false, version: version, functions: functions, scoring: scoring };
}

/** Summaries of every interview on the server, newest first (used to pick up work started on another device). */
function listProjects_() {
  return { projects: readRows_(sheet_('Projects'), SHEETS.Projects.length).map(function (r) {
    return { id: String(r[0]), hospital: String(r[1]), url: String(r[3]), updatedAt: String(r[5]), status: String(r[6]), interviewer: String(r[10] || r[8]) };
  }).sort(function (a, b) { return Date.parse(b.updatedAt) - Date.parse(a.updatedAt); }) };
}
function getProject_(projectId) {
  var at = findRows_(sheet_('Projects'), projectId);
  if (!at.length) throw apiError_('E-SRV-08', 'This interview was not found on the server.');
  var row = sheet_('Projects').getRange(at[0], 1, 1, SHEETS.Projects.length).getValues()[0].map(String), ss = openBook_(row[2]);
  var mine = function (r) { return String(r[0]) === projectId; };
  var p = rebuildProject_(row, readRows_(dataTab_(ss, '_Interviews'), 8).filter(mine), readRows_(dataTab_(ss, '_Requirements'), 8).filter(mine), readRows_(dataTab_(ss, '_Review'), 6).filter(mine));
  var err = validateProject_(p);
  if (err) throw apiError_('E-SRV-09', 'The stored interview could not be read back (' + err.message + ').');
  return { project: p, url: row[3], syncedBy: row[8], syncedAt: row[7] };
}
