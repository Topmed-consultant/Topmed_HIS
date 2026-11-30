/* Pure logic: no Google services in this file, so it is unit-tested in Node (tests/backendLogic.test.ts). */
var DESIRES = ['Must-have', 'Should-have', 'Could-have', 'Nice-to-have', 'Not required'];
var LIMITS = { body: 1500000, short: 200, text: 2000, departments: 30, custom: 200 };
// Master workbook: only an index of hospitals, staff and an audit log. No client data lives there.
var SHEETS = {
  Projects: ['projectId', 'hospital', 'spreadsheetId', 'url', 'createdAt', 'updatedAt', 'status', 'syncedAt', 'syncedBy', 'tabHashes', 'interviewer', 'earlierFiles'],
  Staff: ['email', 'name', 'active', 'role'],
  Vendors: ['vendorId', 'name', 'accessCode', 'active'],
  Control: ['key', 'value'],
  Publications: ['projectId', 'code', 'spreadsheetId', 'publicationId', 'publishedAt', 'publishedBy', 'items', 'lastHash', 'lastVisible', 'lastPublicationId', 'live'],
  Access: ['vendorId', 'projectId', 'state', 'changedAt'],
  Audit: ['time', 'email', 'action', 'detail', 'result']
};
// Machine-readable tabs inside every hospital workbook (hidden).
var DATA_HEADERS = {
  _Interviews: ['projectId', 'department', 'intervieweeName', 'intervieweeRole', 'interviewedAt', 'status', 'savedAt', 'interviewer'],
  _Requirements: ['projectId', 'department', 'itemId', 'kind', 'text', 'desire', 'comment', 'theme'],
  _Review: ['projectId', 'kind', 'department', 'key', 'field', 'value'],
  // The first 5 columns of _Publication are what vendors may see. desire and kind are for TopMed only and are never read by the vendor endpoints.
  _Publication: ['department', 'itemId', 'module', 'theme', 'text', 'desire', 'kind'],
  _Weights: ['department', 'weight'],
  _VendorAnswers: ['vendorId', 'department', 'itemId', 'answer', 'comment', 'updatedAt'],
  _VendorStatus: ['vendorId', 'vendorName', 'respondent', 'status', 'publicationId', 'answered', 'total', 'startedAt', 'updatedAt', 'submittedAt', 'receiptId'],
  // TopMed's corrections of a vendor's answers. The vendor's own answers stay untouched in _VendorAnswers. baseAnswer = the vendor's answer when the correction was made.
  _VendorEdits: ['vendorId', 'itemId', 'answer', 'comment', 'reason', 'editedBy', 'editedAt', 'baseAnswer'],
  // "Reviewed" marks: one row per vendor (submittedAt = the submission that was reviewed), plus one row with vendorId '@comparison' when the comparison was saved.
  _VendorReviews: ['vendorId', 'reviewedBy', 'reviewedAt', 'submittedAt']
};
var THEMES = ['Automation & Workflow', 'Data Analytics and Reporting', 'Implementation and Support', 'Integration Capabilities', 'Functionality', 'User Interface and Usability', 'System Speed and Downtime', 'Compliance and Regulatory Adherence'];
var PRIORITIES = ['Must-have', 'Should-have', 'Could-have', 'Nice-to-have'];
var REVIEW_META = ['status', 'approvedFingerprint', 'approvedAt', 'approvedBy', 'weightsEdited', 'version'];
var REVIEW_EVENTS = ['approved', 'reopened', 'finished', 'interview-reopened'];
var FORMULA_FUNCTIONS = ['SUM', 'SUMIFS', 'SUMIF', 'IFERROR', 'IF', 'VLOOKUP', 'RANK', 'ROUND', 'COUNTIFS', 'COUNTIF', 'INDEX', 'MATCH', 'MAX', 'MIN', 'AND', 'OR', 'ABS', 'SUMPRODUCT'];
var ANSWERS = ['Not Available', 'Partial', 'Almost', 'Available'];
function commentRequired_(answer) { return answer === 'Partial' || answer === 'Almost'; }

function isStr_(v, max) { return typeof v === 'string' && v.length <= max; }
function validDesire_(v) { return v === null || DESIRES.indexOf(v) >= 0; }

/** Returns null when the project is acceptable, otherwise {code, message}. Never trust the client. */
function validateProject_(p) {
  function bad(m) { return { code: 'E-VAL-10', message: m }; }
  if (!p || typeof p !== 'object') return bad('Project is missing.');
  if (!isStr_(p.id, 64) || !/^[A-Za-z0-9-]{8,64}$/.test(p.id)) return bad('Invalid project id.');
  if (!isStr_(p.hospital, LIMITS.short) || !isStr_(p.interviewer, LIMITS.short)) return bad('Hospital or interviewer text is invalid.');
  if (typeof p.createdAt !== 'string' || isNaN(Date.parse(p.createdAt)) || typeof p.updatedAt !== 'string' || isNaN(Date.parse(p.updatedAt))) return bad('Invalid dates.');
  if (!Array.isArray(p.departments) || p.departments.length > LIMITS.departments) return bad('Invalid departments.');
  var seen = {};
  for (var i = 0; i < p.departments.length; i++) {
    var d = p.departments[i];
    if (!d || !isStr_(d.department, 100) || !d.department) return bad('Invalid department name.');
    if (seen[d.department]) return bad('Duplicate department.');
    seen[d.department] = 1;
    if (!isStr_(d.intervieweeName, LIMITS.short) || !isStr_(d.intervieweeRole, LIMITS.short) || !isStr_(d.interviewer, LIMITS.short)) return bad('Invalid interviewee.');
    if (d.interviewedAt !== null && !(isStr_(d.interviewedAt, 10) && /^\d{4}-\d{2}-\d{2}$/.test(d.interviewedAt))) return bad('Invalid interview date.');
    if (d.status !== 'draft' && d.status !== 'saved') return bad('Invalid department status.');
    if (!d.answers || typeof d.answers !== 'object' || Array.isArray(d.answers)) return bad('Invalid answers.');
    var keys = Object.keys(d.answers);
    for (var k = 0; k < keys.length; k++) {
      var a = d.answers[keys[k]];
      if (!/^\d{1,6}$/.test(keys[k]) || !a || !validDesire_(a.desire) || !isStr_(a.comment, LIMITS.text)) return bad('Invalid answer.');
    }
    if (!Array.isArray(d.custom) || d.custom.length > LIMITS.custom) return bad('Invalid added requirements.');
    for (var c = 0; c < d.custom.length; c++) {
      var x = d.custom[c];
      if (!x || !isStr_(x.id, 64) || !isStr_(x.text, LIMITS.text) || !validDesire_(x.desire) || !isStr_(x.comment, LIMITS.text)) return bad('Invalid added requirement.');
      if (!(x.theme === null || THEMES.indexOf(x.theme) >= 0)) return bad('Invalid theme.');
    }
  }
  var rv = validateReview_(p.review, seen);
  return rv ? bad(rv) : null;
}

/** The review is the working copy: only the changes TopMed made. Returns an error text or null. */
function validateReview_(r, depts) {
  if (!r || typeof r !== 'object') return 'Review is missing.';
  if (r.status !== 'draft' && r.status !== 'approved') return 'Invalid review status.';
  if (!isStr_(r.approvedFingerprint, 64) || !isStr_(r.approvedAt, 40) || !isStr_(r.approvedBy, LIMITS.short) || typeof r.weightsEdited !== 'boolean') return 'Invalid review.';
  var isMap = function (m) { return m && typeof m === 'object' && !Array.isArray(m); };
  if (!isMap(r.weights) || !isMap(r.desires) || !isMap(r.custom)) return 'Invalid review.';
  if (!(r.version === undefined || (typeof r.version === 'number' && r.version >= 1 && r.version <= 1000 && Math.floor(r.version) === r.version))) return 'Invalid review version.';
  if (!(r.history === undefined || (Array.isArray(r.history) && r.history.length <= 200))) return 'Invalid review history.';
  for (var h = 0; h < (r.history || []).length; h++) {
    var ev = r.history[h];
    if (!isMap(ev) || REVIEW_EVENTS.indexOf(ev.kind) < 0 || typeof ev.version !== 'number' || !isStr_(ev.at, 40) || !isStr_(ev.by, LIMITS.short) || !isStr_(ev.reason, 600)) return 'Invalid review history.';
  }
  var k, d;
  for (d in r.weights) { if (!depts[d] || typeof r.weights[d] !== 'number' || !(r.weights[d] >= 0 && r.weights[d] <= 100)) return 'Invalid module weight.'; }
  for (d in r.desires) {
    if (!depts[d] || !isMap(r.desires[d])) return 'Invalid review priorities.';
    for (k in r.desires[d]) { if (!/^\d{1,6}$/.test(k) || DESIRES.indexOf(r.desires[d][k]) < 0) return 'Invalid review priority.'; }
  }
  for (d in r.custom) {
    if (!depts[d] || !isMap(r.custom[d])) return 'Invalid review changes.';
    for (k in r.custom[d]) {
      var o = r.custom[d][k];
      if (!isStr_(k, 64) || !isMap(o) || !(o.text === undefined || isStr_(o.text, LIMITS.text)) || !(o.theme === undefined || THEMES.indexOf(o.theme) >= 0) || !(o.desire === undefined || DESIRES.indexOf(o.desire) >= 0)) return 'Invalid review change.';
    }
  }
  return null;
}

/** Sheet rows for one project. Every cell is a string: the sheets are formatted as plain text, so "=..." is never run as a formula. */
function flattenProject_(p, by, nowIso) {
  var s = function (v) { return v === null || v === undefined ? '' : String(v); };
  var out = {
    project: [p.id, p.hospital, p.interviewer, p.createdAt, p.updatedAt, s(p.status || 'open'), nowIso, by].map(s),
    interviews: [], requirements: [], review: []
  };
  p.departments.forEach(function (d) {
    out.interviews.push([p.id, d.department, d.intervieweeName, d.intervieweeRole, s(d.interviewedAt), d.status, s(d.savedAt), d.interviewer].map(s));
    Object.keys(d.answers).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (id) {
      var a = d.answers[id];
      if (a.desire || a.comment) out.requirements.push([p.id, d.department, id, 'catalog', '', s(a.desire), a.comment, ''].map(s));
    });
    d.custom.forEach(function (c) { out.requirements.push([p.id, d.department, c.id, 'custom', c.text, s(c.desire), c.comment, s(c.theme)].map(s)); });
  });
  var r = p.review;
  REVIEW_META.forEach(function (k) { out.review.push([p.id, 'meta', '', k, '', s(k === 'version' ? (r.version || 1) : r[k])].map(s)); });
  (r.history || []).forEach(function (ev, i) { out.review.push([p.id, 'event', '', String(i), '', JSON.stringify({ kind: ev.kind, version: ev.version, at: ev.at, by: ev.by, reason: ev.reason })]); });
  Object.keys(r.weights).forEach(function (d) { out.review.push([p.id, 'weight', d, '', '', s(r.weights[d])]); });
  Object.keys(r.desires).forEach(function (d) { Object.keys(r.desires[d]).forEach(function (k) { out.review.push([p.id, 'desire', d, k, '', s(r.desires[d][k])]); }); });
  Object.keys(r.custom).forEach(function (d) { Object.keys(r.custom[d]).forEach(function (k) { ['text', 'theme', 'desire'].forEach(function (f) { if (r.custom[d][k][f] !== undefined) out.review.push([p.id, 'custom', d, k, f, s(r.custom[d][k][f])]); }); }); });
  return out;
}

/** Checks the human-readable tabs the app wants written into the hospital workbook. */
/* Calm palette for every tab. The same values are in src/services/sheetStyle.ts (a test keeps them identical). Tone = [background, text]. */
var STYLE = {
  header: ['#3B4F63', '#FFFFFF'], band: '#F5F7F9', group: '#E9EEF3', line: '#DDE2E7',
  tags: {
    'Must-have': ['#F2D9D7', '#7A2F2B'], 'Should-have': ['#F7E6CF', '#7A4E17'], 'Could-have': ['#DFE9F4', '#2F4D72'], 'Nice-to-have': ['#E9ECEF', '#4B535C'], 'Not required': ['#F3F4F5', '#6B727B'],
    'Available': ['#DCEBDD', '#255B38'], 'Almost': ['#E8F0D5', '#4D6120'], 'Partial': ['#F8EBC9', '#7A5C12'], 'Not available': ['#F3D9D6', '#8A2F2A'], '(no answer)': ['#F3F4F5', '#6B727B'],
    'Strong (75 to 100)': ['#DCEBDD', '#255B38'], 'Fair (50 to 75)': ['#F8EBC9', '#7A5C12'], 'Weak (below 50)': ['#F3D9D6', '#8A2F2A'],
    'Full (1)': ['#DCEBDD', '#255B38'], 'Almost (0.8)': ['#E8F0D5', '#4D6120'], 'Half (0.5)': ['#F8EBC9', '#7A5C12'], 'None (0)': ['#F3D9D6', '#8A2F2A']
  },
  rules: {
    score100: [{ from: 75, to: null, tone: ['#DCEBDD', '#255B38'] }, { from: 50, to: 75, tone: ['#F8EBC9', '#7A5C12'] }, { from: null, to: 50, tone: ['#F3D9D6', '#8A2F2A'] }],
    ratio: [{ from: 0.95, to: null, tone: ['#DCEBDD', '#255B38'] }, { from: 0.65, to: 0.95, tone: ['#E8F0D5', '#4D6120'] }, { from: 0.3, to: 0.65, tone: ['#F8EBC9', '#7A5C12'] }, { from: null, to: 0.3, tone: ['#F3D9D6', '#8A2F2A'] }]
  }
};
var COLUMN_KINDS = ['priority', 'answer', 'tag', 'score100', 'ratio'];

/** Background and text colours for the data rows of a tab (null = leave as is). Pure, so it is tested in Node. */
function styleGrid_(spec) {
  var bg = [], fc = [], st = spec.style || {};
  spec.rows.forEach(function (row, ri) {
    var rb = [], rf = [], groupStart = st.groupRows && row[0] !== undefined && row[0] !== '';
    for (var ci = 0; ci < spec.columns.length; ci++) {
      var kind = spec.columns[ci].kind, cell = row[ci], tone = (kind === 'priority' || kind === 'answer' || kind === 'tag') && typeof cell === 'string' ? STYLE.tags[cell] : null;
      rb.push(tone ? tone[0] : groupStart ? STYLE.group : (st.bands && ri % 2 === 1 ? STYLE.band : null));
      rf.push(tone ? tone[1] : null);
    }
    bg.push(rb); fc.push(rf);
  });
  return { bg: bg, fc: fc };
}

function validateView_(view) {
  function bad(m) { return { code: 'E-VAL-11', message: m }; }
  if (!Array.isArray(view) || view.length < 1 || view.length > 60) return bad('Invalid sheet list.');
  var seen = {};
  for (var i = 0; i < view.length; i++) {
    var sh = view[i];
    if (!sh || !isStr_(sh.name, 31) || !sh.name || /[\[\]:*?\/\\]/.test(sh.name) || sh.name.charAt(0) === '_') return bad('Invalid tab name.');
    if (seen[sh.name.toLowerCase()]) return bad('Duplicate tab name.');
    seen[sh.name.toLowerCase()] = 1;
    if (!Array.isArray(sh.columns) || sh.columns.length < 1 || sh.columns.length > 60) return bad('Invalid columns.');
    for (var c = 0; c < sh.columns.length; c++) {
      var col = sh.columns[c];
      if (!col || !isStr_(col.header, 100) || typeof col.width !== 'number' || !(col.width > 0 && col.width <= 200)) return bad('Invalid column.');
      if (col.kind !== undefined && COLUMN_KINDS.indexOf(col.kind) < 0) return bad('Invalid column kind.');
    }
    if (sh.notes !== undefined && (!Array.isArray(sh.notes) || sh.notes.length > 10)) return bad('Invalid notes.');
    if (sh.style !== undefined && (!sh.style || typeof sh.style !== 'object' || (sh.style.bands !== undefined && typeof sh.style.bands !== 'boolean') || (sh.style.groupRows !== undefined && typeof sh.style.groupRows !== 'boolean'))) return bad('Invalid style.');
    for (var n = 0; n < (sh.notes || []).length; n++) {
      if (!Array.isArray(sh.notes[n]) || !isStr_(sh.notes[n][0], 500) || !isStr_(sh.notes[n][1], 500)) return bad('Invalid note.');
    }
    if (!Array.isArray(sh.rows) || sh.rows.length > 4000) return bad('Too many rows.');
    for (var r = 0; r < sh.rows.length; r++) {
      var row = sh.rows[r];
      if (!Array.isArray(row) || row.length > sh.columns.length) return bad('Invalid row.');
      for (var k = 0; k < row.length; k++) {
        var cell = row[k];
        if (isStr_(cell, 5000) || (typeof cell === 'number' && isFinite(cell))) continue;
        if (cell && typeof cell === 'object' && !Array.isArray(cell) && Object.keys(cell).length === 1 && formulaProblem_(cell.f)) return bad(formulaProblem_(cell.f));
        if (cell && typeof cell === 'object' && !Array.isArray(cell) && Object.keys(cell).length === 1 && typeof cell.f === 'string') continue;
        return bad('Invalid cell.');
      }
    }
  }
  return null;
}
/** A formula may only use a short list of calculation functions. No IMPORT*, HYPERLINK, scripts or other files, so a formula can never reach outside this workbook. Returns an error text or ''. */
function formulaProblem_(f) {
  if (typeof f !== 'string' || f.length < 2 || f.length > 1000 || f.charAt(0) !== '=') return 'Invalid formula.';
  var withoutText = f.replace(/"(?:[^"]|"")*"/g, '""').replace(/'(?:[^']|'')*'/g, "'x'");   // text and quoted tab names are not function calls
  if (/https?:|\[|\]/i.test(withoutText)) return 'Invalid formula.';
  var names = withoutText.match(/[A-Za-z_][A-Za-z0-9_.]*\s*\(/g) || [];
  for (var i = 0; i < names.length; i++) {
    if (FORMULA_FUNCTIONS.indexOf(names[i].replace(/\s*\($/, '').toUpperCase()) < 0) return 'Formula uses a function that is not allowed.';
  }
  return '';
}

/** Runs of formula cells in the data area, one entry per column run: {row, col, formulas:[[f],...]}. Pure, so it is tested in Node. */
function formulaRuns_(spec, dataStart) {
  var runs = [], open = {};
  spec.rows.forEach(function (row, ri) {
    for (var ci = 0; ci < spec.columns.length; ci++) {
      var cell = row[ci], isF = !!cell && typeof cell === 'object';
      if (isF) {
        var run = open[ci];
        if (run && run.row + run.formulas.length === dataStart + ri) run.formulas.push([cell.f]);
        else { run = { row: dataStart + ri, col: ci + 1, formulas: [[cell.f]] }; runs.push(run); open[ci] = run; }
      }
    }
  });
  return runs;
}

/** The 2-D block to write for one tab: notes, blank line, header, rows. Formula cells are left empty here and written by formulaRuns_. */
function buildGrid_(spec) {
  var notes = spec.notes || [], cols = spec.columns.length, width = Math.max(cols, 2), grid = [];
  function pad(row) { var o = row.slice(); while (o.length < width) o.push(''); return o; }
  notes.forEach(function (n) { grid.push(pad([n[0], n[1]])); });
  if (notes.length) grid.push(pad([]));
  var headerRow = grid.length + 1;
  grid.push(pad(spec.columns.map(function (c) { return c.header; })));
  spec.rows.forEach(function (row) { grid.push(pad(row.map(function (c) { return c && typeof c === 'object' ? '' : c; }))); });
  return {
    grid: grid, headerRow: headerRow, dataStart: headerRow + 1, width: width, notes: notes.length,
    numericCols: spec.columns.map(function (_, i) { return spec.rows.length > 0 && spec.rows.every(function (r) { return typeof r[i] === 'number'; }); })
  };
}

/** What is published. Vendors only ever receive id, module, theme and text; `desire` (priority) and `weights` are kept for TopMed's scoring. */
function validatePublication_(pub) {
  function bad(m) { return { code: 'E-VAL-12', message: m }; }
  if (!pub || !Array.isArray(pub.departments) || pub.departments.length < 1 || pub.departments.length > 40) return bad('Nothing to publish.');
  var seenDept = {}, seenId = {}, total = 0;
  for (var i = 0; i < pub.departments.length; i++) {
    var d = pub.departments[i];
    if (!d || !isStr_(d.department, 100) || !d.department || seenDept[d.department]) return bad('Invalid department.');
    seenDept[d.department] = 1;
    if (!Array.isArray(d.items) || d.items.length < 1 || d.items.length > 2000) return bad('Invalid items.');
    for (var k = 0; k < d.items.length; k++) {
      var it = d.items[k];
      if (!it || !isStr_(it.id, 64) || !/^[A-Za-z0-9-]{1,64}$/.test(it.id) || seenId[it.id]) return bad('Invalid item id.');
      if (!isStr_(it.module, 100) || !isStr_(it.text, 5000) || !it.text) return bad('Invalid item.');
      if (THEMES.indexOf(it.theme) < 0) return bad('Every published requirement needs a theme.');
      if (PRIORITIES.indexOf(it.desire) < 0) return bad('Invalid priority.');
      if (it.kind !== 'catalog' && it.kind !== 'custom') return bad('Invalid item kind.');
      seenId[it.id] = 1; total++;
    }
  }
  if (total > 4000) return bad('Too many items.');
  var w = pub.weights, sum = 0;
  if (!w || typeof w !== 'object' || Array.isArray(w)) return bad('Module weights are missing.');
  for (var n in seenDept) {
    if (typeof w[n] !== 'number' || !(w[n] > 0 && w[n] <= 100)) return bad('Module "' + n + '" needs a weight above 0.');
    sum += w[n];
  }
  if (Object.keys(w).length !== pub.departments.length) return bad('Weights do not match the departments.');
  if (Math.abs(sum - 100) > 0.011) return bad('Module weights must add up to 100 (they add up to ' + Math.round(sum * 100) / 100 + ').');
  return null;
}
/** Rows of _Publication -> {departments:[{department,items}], map:{itemId:department}, total}. Keeps the original order. */
function groupPublication_(rows) {
  var out = { departments: [], map: {}, total: 0 }, idx = {};
  rows.forEach(function (r) {
    var dep = String(r[0]);
    if (idx[dep] === undefined) { idx[dep] = out.departments.length; out.departments.push({ department: dep, items: [] }); }
    out.departments[idx[dep]].items.push({ id: String(r[1]), module: String(r[2]), theme: String(r[3]), text: String(r[4]) });
    out.map[String(r[1])] = dep; out.total++;
  });
  return out;
}
function validateAnswers_(list, itemMap) {
  function bad(m) { return { code: 'E-VAL-13', message: m }; }
  if (!Array.isArray(list) || list.length > 4000) return bad('Invalid answers.');
  var seen = {};
  for (var i = 0; i < list.length; i++) {
    var a = list[i];
    if (!a || !isStr_(a.id, 64) || itemMap[a.id] === undefined || seen[a.id]) return bad('Unknown or repeated item.');
    if (ANSWERS.indexOf(a.answer) < 0 || !(a.comment === undefined || isStr_(a.comment, LIMITS.text))) return bad('Invalid answer.');
    seen[a.id] = 1;
  }
  return null;
}

/** Rebuilds a project from the rows stored in its hospital workbook (the reverse of flattenProject_). */
function rebuildProject_(row, interviews, reqs, reviewRows) {
  var departments = interviews.map(function (r) {
    return { department: String(r[1]), intervieweeName: String(r[2]), intervieweeRole: String(r[3]), interviewer: String(r[7] || ''), interviewedAt: r[4] ? String(r[4]).slice(0, 10) : null,
      status: String(r[5]), savedAt: r[6] ? String(r[6]) : null, answers: {}, custom: [] };
  });
  var at = {};
  departments.forEach(function (d, i) { at[d.department] = i; });
  reqs.forEach(function (r) {
    var d = departments[at[String(r[1])]];
    if (!d) return;
    var desire = r[5] ? String(r[5]) : null;
    if (String(r[3]) === 'custom') d.custom.push({ id: String(r[2]), text: String(r[4]), desire: desire, comment: String(r[6]), theme: r[7] ? String(r[7]) : null });
    else d.answers[String(r[2])] = { desire: desire, comment: String(r[6]) };
  });
  var review = { status: 'draft', approvedFingerprint: '', approvedAt: '', approvedBy: '', weightsEdited: false, version: 1, history: [], weights: {}, desires: {}, custom: {} };
  (reviewRows || []).forEach(function (r) {
    var kind = String(r[1]), dep = String(r[2]), key = String(r[3]), field = String(r[4]), val = String(r[5]);
    if (kind === 'meta') { review[key] = key === 'weightsEdited' ? val === 'true' : key === 'version' ? (Number(val) || 1) : val; }
    else if (kind === 'event') { var ev = safeParse_(val); if (ev && ev.kind) review.history[Number(key)] = ev; }
    else if (kind === 'weight') review.weights[dep] = Number(val);
    else if (kind === 'desire') (review.desires[dep] = review.desires[dep] || {})[key] = val;
    else if (kind === 'custom') ((review.custom[dep] = review.custom[dep] || {})[key] = review.custom[dep][key] || {})[field] = val;
  });
  review.history = review.history.filter(function (e) { return !!e; });
  return { id: String(row[0]), hospital: String(row[1]), interviewer: String(row[10] || row[8] || ''), createdAt: String(row[4]), updatedAt: String(row[5]),
    status: String(row[6] || 'open'), departments: departments, review: review };
}

/** Checks the function list and weights uploaded to the master workbook. */
function validateCatalog_(functions, scoring) {
  function bad(m) { return { code: 'E-CAT-02', message: m }; }
  if (!functions.length) return bad('The function list is empty.');
  var seen = {};
  for (var i = 0; i < functions.length; i++) {
    var f = functions[i];
    if (!isFinite(f.id) || seen[f.id] || !f.department || !f.text) return bad('Row ' + (i + 2) + ' of the Catalog tab is incomplete or repeated.');
    seen[f.id] = 1;
    if (scoring.departmentWeights[f.department] === undefined) return bad('No weight for department "' + f.department + '" in the ScoringConfig tab.');
  }
  if (Object.keys(scoring.priorityWeights).length !== 4 || Object.keys(scoring.answerScores).length !== 4) return bad('ScoringConfig needs 4 priority weights and 4 answer scores.');
  return null;
}

/** Name of the visible tab that shows what one vendor submitted. */
function responseTabName_(vendorName, vendorId) {
  var base = ('Response - ' + String(vendorName).replace(/[\[\]:*?\/\\]/g, ' ')).replace(/\s+/g, ' ').trim();
  if (base.length <= 31) return base;
  var tail = ' ' + vendorId;
  return base.slice(0, 31 - tail.length).trim() + tail;
}
/** The visible tab for one submitted response: every requested item with the vendor's answer. Pure, so it is tested in Node. */
function buildResponseSpec_(v, receipt, submittedAt, pub, answers, reqInfo) {
  var rows = [], custom = {};
  pub.departments.forEach(function (d) {
    d.items.forEach(function (it) {
      var info = reqInfo[it.id] || {}, a = answers[it.id] || {};
      var label = info.kind === 'custom' ? 'OTH-' + (custom[d.department] = (custom[d.department] || 0) + 1) : it.id;
      rows.push([d.department, label, it.text, info.desire || '', a.answer || '(no answer)', a.comment || '']);
    });
  });
  return {
    name: responseTabName_(v.name, v.vendorId),
    notes: [['Vendor', v.name], ['Copy', 'ORIGINAL - exactly as the vendor submitted it. Never changed.'], ['Answered by', v.respondent], ['Status', 'Submitted ' + String(submittedAt).slice(0, 16).replace('T', ' ') + ' UTC'], ['Receipt', receipt]],
    columns: [{ header: 'Department', width: 24 }, { header: 'ID', width: 9 }, { header: 'Function', width: 70 }, { header: 'Priority', width: 14, kind: 'priority' }, { header: 'Vendor answer', width: 16, kind: 'answer' }, { header: 'Vendor comment', width: 40 }],
    rows: rows, style: { bands: true }
  };
}

/** Backup helpers (pure). */
var BACKUP_KEEP_DAYS = 30;
function backupFileName_(name, now) { return String(name).slice(0, 120) + ' - backup ' + now.toISOString().slice(0, 16).replace('T', ' ').replace(':', ''); }
function isExpiredBackup_(createdMs, nowMs, keepDays) { return nowMs - createdMs > keepDays * 86400000; }

// ---------- admins ----------
/** Role of a staff member from the rows of the Staff tab ([email, name, active, role]). If nobody is marked "admin", the first active person is the admin, so a new install always has one. */
function staffRole_(rows, email) {
  var active = function (r) { return String(r[2]).toUpperCase() === 'TRUE'; };
  var anyAdmin = rows.some(function (r) { return active(r) && String(r[3] || '').trim().toLowerCase() === 'admin'; });
  var firstActive = -1;
  rows.forEach(function (r, i) { if (firstActive < 0 && active(r)) firstActive = i; });
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() !== email || !active(rows[i])) continue;
    return (String(rows[i][3] || '').trim().toLowerCase() === 'admin' || (!anyAdmin && i === firstActive)) ? 'admin' : 'staff';
  }
  return null;
}


// ---------- "Reviewed" marks ----------
/** A review mark only counts for the submission it was made on: if the vendor submitted again, it must be reviewed again. Pure. */
function validReview_(rows, vendorId, submittedAt) {
  var mine = rows.filter(function (r) { return String(r[0]) === vendorId; })[0];
  return mine && String(mine[3]) === String(submittedAt) && submittedAt ? { by: String(mine[1]), at: String(mine[2]) } : null;
}

// ---------- e-mail to TopMed when a vendor submits ----------
/** Who is told: whoever published the request, and every active admin. Lower-case, no duplicates. Pure. */
function notifyRecipients_(staffRows, publishedBy) {
  var out = [], active = function (r) { return String(r[2]).toUpperCase() === 'TRUE'; }, add = function (e) { e = String(e || '').trim().toLowerCase(); if (e && out.indexOf(e) < 0) out.push(e); };
  var by = String(publishedBy || '').trim().toLowerCase();
  staffRows.forEach(function (r) { if (active(r) && String(r[0]).trim().toLowerCase() === by) add(by); });
  staffRows.forEach(function (r) { if (active(r) && staffRole_(staffRows, String(r[0]).trim().toLowerCase()) === 'admin') add(r[0]); });
  return out;
}
/** The message. Staff only: it names the hospital, never any patient data (the app never holds any). Pure. */
function submissionEmail_(info) {
  var lines = [info.vendor + ' submitted its answers for ' + info.hospital + '.', '',
    'Answered: ' + info.answered + ' of ' + info.total, 'Submitted so far: ' + info.submitted + ' of ' + info.vendors + ' vendor' + (info.vendors === 1 ? '' : 's'), 'Receipt: ' + info.receipt, '',
    'Next: open the Evaluation Desk, check the answers (Vendor answers) and compare vendors.'];
  if (info.url) lines.push('', 'Hospital Google Sheet: ' + info.url);
  return { subject: '[TopMed HIS] ' + info.vendor + ' submitted - ' + info.hospital, body: lines.join('\n') };
}

// ---------- approval and the lock ----------
/** The same short fingerprint as src/services/review.ts (a test keeps them identical). */
function cyrb53_(str) {
  var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (var i = 0; i < str.length; i++) { var c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
/** Fingerprint of what is being published: priorities, themes, added texts and weights. The app stores the same value when the review is approved. */
function publicationFingerprint_(pub) {
  var items = [];
  pub.departments.forEach(function (d) { d.items.forEach(function (it) { items.push([d.department, it.id, it.desire, it.theme || '', it.kind === 'custom' ? it.text : '']); }); });
  var w = Object.keys(pub.weights).sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; }).map(function (k) { return [k, pub.weights[k]]; });
  return cyrb53_(JSON.stringify([items, w]));
}
/** What the history says about the interview itself: finished (locked for the client's answers) or open. Pure. */
function interviewState_(history) {
  var st = { finished: false, by: '', at: '' };
  (history || []).forEach(function (e) {
    if (e.kind === 'finished') st = { finished: true, by: e.by, at: e.at };
    else if (e.kind === 'interview-reopened') st = { finished: false, by: '', at: '' };
  });
  return st;
}
/** Why the interview cannot be finished yet (a list; empty = it can). Checked again on the server. */
function finishProblems_(p) {
  var probs = [];
  if (!p.departments.length) probs.push('no department has been chosen');
  var unsaved = p.departments.filter(function (d) { return d.status !== 'saved'; }).length;
  if (unsaved) probs.push(unsaved + ' department' + (unsaved > 1 ? 's are' : ' is') + ' not saved');
  var noInterview = p.departments.filter(function (d) { return !String(d.interviewer).trim() || !d.interviewedAt; }).length;
  if (noInterview) probs.push('the interviewer or date is missing in ' + noInterview + ' department' + (noInterview > 1 ? 's' : ''));
  return probs;
}
/** What "finished" freezes: the client's answers (interview rows and requirements), as a string hashed by the caller. */
function interviewContent_(flat) { return JSON.stringify([flat.interviews, flat.requirements]); }
/** Why a review cannot be approved ('' = it can). Checked again on the server, so the website cannot skip it. */
function approvalProblem_(p) {
  var r = p.review, probs = finishProblems_(p), required = {};
  var isReq = function (d) { return PRIORITIES.indexOf(d) >= 0; };
  if (!interviewState_(r.history).finished) probs.unshift('the interview is not finished');
  var noTheme = 0;
  p.departments.forEach(function (d) {
    var ov = r.desires[d.department] || {};
    Object.keys(d.answers).forEach(function (id) { var x = ov[id] !== undefined ? ov[id] : d.answers[id].desire; if (isReq(x)) required[d.department] = 1; });
    Object.keys(ov).forEach(function (id) { if (isReq(ov[id])) required[d.department] = 1; });
    d.custom.forEach(function (c) {
      var o = (r.custom[d.department] || {})[c.id] || {}, text = String(o.text !== undefined ? o.text : c.text).trim(), desire = o.desire !== undefined ? o.desire : c.desire, theme = o.theme !== undefined ? o.theme : c.theme;
      if (text && isReq(desire)) { required[d.department] = 1; if (!theme) noTheme++; }
    });
  });
  if (noTheme) probs.push(noTheme + ' added requirement' + (noTheme > 1 ? 's have' : ' has') + ' no theme');
  if (!Object.keys(required).length) probs.push('nothing is marked as required');
  if (r.weightsEdited) {
    var sum = 0, bad = false;
    Object.keys(required).forEach(function (d) { var w = r.weights[d]; if (typeof w !== 'number' || !(w > 0 && w <= 100)) bad = true; else sum += w; });
    if (bad || Math.abs(sum - 100) > 0.011) probs.push('the module weights must add up to 100');
  }
  return probs.length ? 'The review cannot be approved: ' + probs.join('; ') + '.' : '';
}
/** What an approval locks: the interview rows, the added requirements and the review's changes (not the approval line itself). A string, hashed by the caller. */
function lockContent_(flat) {
  var keep = flat.review.filter(function (r) { return r[1] === 'weight' || r[1] === 'desire' || r[1] === 'custom' || (r[1] === 'meta' && (r[3] === 'weightsEdited' || r[3] === 'approvedFingerprint' || r[3] === 'version')); });
  return JSON.stringify([flat.interviews, flat.requirements, keep]);
}
/** The stored lock state of a hospital, from its _Review rows. null when the hospital has none yet. */
function storedLock_(reviewRows, projectId) {
  var mine = reviewRows.filter(function (r) { return String(r[0]) === projectId; });
  if (!mine.length) return null;
  var o = { status: 'draft', version: 1, lockHash: '', finished: false, interviewHash: '' }, events = [];
  mine.forEach(function (r) {
    if (String(r[1]) === 'meta' && String(r[3]) === 'status') o.status = String(r[5]);
    else if (String(r[1]) === 'meta' && String(r[3]) === 'version') o.version = Number(r[5]) || 1;
    else if (String(r[1]) === 'lock') o.lockHash = String(r[5]);
    else if (String(r[1]) === 'ilock') o.interviewHash = String(r[5]);
    else if (String(r[1]) === 'event') { var ev = safeParse_(String(r[5])); if (ev && ev.kind) events[Number(r[3])] = ev; }
  });
  o.finished = interviewState_(events.filter(function (e) { return !!e; })).finished;
  return o;
}
/** Decides whether a sync may change a hospital. {ok} | {stale} (an older copy: the app shows its "changed elsewhere" screen) | {error}. */
function lockDecision_(prev, review, hash, interviewHash) {
  var v = review.version || 1;
  if (!prev) return { ok: true };
  if (v < prev.version) return { stale: true };
  if (prev.status === 'approved' && prev.lockHash) {
    if (review.status !== 'approved' || v !== prev.version || hash !== prev.lockHash) return { error: { code: 'E-LOCK-01', message: 'This interview is approved and locked. An admin must reopen it before anything can change.' } };
  }
  if (prev.finished && prev.interviewHash) {                                                    // a finished interview: only an admin's "Reopen interview" can open it again
    if (!interviewState_(review.history).finished || interviewHash !== prev.interviewHash) return { error: { code: 'E-LOCK-03', message: 'The interview is finished, so the client\'s answers cannot change. An admin must reopen the interview first.' } };
  }
  return { ok: true };
}
/** What "Reopen" does to a stored review: back to draft, next version, and the reason is written to the history. Pure. */
function reopenedReview_(review, reason, by, nowIso, kind) {
  var next = (review.version || 1) + 1, history = (review.history || []).concat([{ kind: kind || 'reopened', version: next, at: nowIso, by: by, reason: reason }]);
  return Object.assign({}, review, { status: 'draft', approvedFingerprint: '', approvedAt: '', approvedBy: '', version: next, history: history });
}
function validateReason_(raw, min) {
  var t = String(raw === undefined || raw === null ? '' : raw).trim().replace(/\s+/g, ' ');
  if (t.length < min || t.length > 500) return { code: 'E-VAL-17', message: 'Write the reason in your own words (' + min + ' to 500 characters).' };
  return { text: t };
}
/** The copies of the working copy are kept as separate tabs, one per version. They are never deleted by a later sync. */
function isVersionTab_(name) { return /^(Working copy|Module weights) v\d+ \((original|updated)\)$/.test(String(name)); }

// ---------- vendor answers: the original stays, TopMed's correction sits beside it ----------
/** originals: {itemId: {answer, comment}}. editRows: rows of _VendorEdits for ONE vendor. Returns what scoring must use. */
function effectiveAnswers_(originals, editRows) {
  var answers = {}, edits = {}, outdated = [];
  Object.keys(originals).forEach(function (id) { answers[id] = { answer: originals[id].answer, comment: originals[id].comment }; });
  editRows.forEach(function (r) {
    var id = String(r[1]), orig = originals[id];
    if (!orig) return;
    var info = { answer: String(r[2]), comment: String(r[3]), reason: String(r[4]), by: String(r[5]), at: String(r[6]), original: { answer: orig.answer, comment: orig.comment } };
    if (String(r[7]) !== orig.answer) { info.outdated = true; outdated.push(id); edits[id] = info; return; }   // the vendor changed this answer after the correction: the correction no longer applies
    answers[id] = { answer: info.answer, comment: info.comment };
    edits[id] = info;
  });
  return { answers: answers, edits: edits, outdated: outdated };
}
/** Checks a list of corrections. A correction equal to the vendor's own answer is a "restore" and needs no reason. Returns {error} or {changes:[{id,answer,comment,restore}], needsReason}. */
function validateEdits_(list, originals) {
  function bad(m) { return { error: { code: 'E-VAL-18', message: m } }; }
  if (!Array.isArray(list) || list.length < 1 || list.length > 4000) return bad('There is nothing to save.');
  var seen = {}, changes = [], needsReason = false;
  for (var i = 0; i < list.length; i++) {
    var e = list[i];
    if (!e || !isStr_(e.id, 64) || !originals[e.id] || seen[e.id]) return bad('An item is unknown or repeated.');
    if (ANSWERS.indexOf(e.answer) < 0 || !(e.comment === undefined || isStr_(e.comment, LIMITS.text))) return bad('An answer is not valid.');
    seen[e.id] = 1;
    var comment = e.comment === undefined ? originals[e.id].comment : e.comment, restore = e.answer === originals[e.id].answer && comment === originals[e.id].comment;
    if (!restore) needsReason = true;
    changes.push({ id: e.id, answer: e.answer, comment: comment, restore: restore });
  }
  return { changes: changes, needsReason: needsReason };
}
function editedTabName_(vendorName, vendorId) {
  var base = ('Edited - ' + String(vendorName).replace(/[\[\]:*?\/\\]/g, ' ')).replace(/\s+/g, ' ').trim();
  if (base.length <= 31) return base;
  var tail = ' ' + vendorId;
  return base.slice(0, 31 - tail.length).trim() + tail;
}
/** The visible tab of ONE vendor's corrected answers (the ones scores use). Only exists while at least one correction applies. */
function buildEditedSpec_(v, pub, reqInfo, eff) {
  var rows = [], custom = {}, n = 0;
  pub.departments.forEach(function (d) {
    d.items.forEach(function (it) {
      var info = reqInfo[it.id] || {}, a = eff.answers[it.id] || {}, e = eff.edits[it.id], applied = e && !e.outdated;
      var label = info.kind === 'custom' ? 'OTH-' + (custom[d.department] = (custom[d.department] || 0) + 1) : it.id;
      if (applied) n++;
      rows.push([d.department, label, it.text, info.desire || '', e ? e.original.answer : (a.answer || '(no answer)'), a.answer || '(no answer)', applied ? 'Edited' : e ? 'Ignored (vendor changed it later)' : '', e ? e.reason : '', e ? e.by : '', e ? String(e.at).slice(0, 16).replace('T', ' ') : '']);
    });
  });
  return {
    name: editedTabName_(v.name, v.vendorId),
    notes: [['Vendor', v.name], ['Copy', 'EDITED - TopMed corrected ' + n + ' answer' + (n === 1 ? '' : 's') + '. Scores use this copy.'], ['Original', 'The tab "' + responseTabName_(v.name, v.vendorId) + '" is exactly what the vendor submitted and is never changed.']],
    columns: [{ header: 'Department', width: 24 }, { header: 'ID', width: 9 }, { header: 'Function', width: 70 }, { header: 'Priority', width: 14, kind: 'priority' }, { header: 'Vendor original', width: 16, kind: 'answer' }, { header: 'Used for scoring', width: 16, kind: 'answer' },
      { header: 'Change', width: 18 }, { header: 'Reason', width: 40 }, { header: 'Edited by', width: 22 }, { header: 'Edited at (UTC)', width: 17 }],
    rows: rows, style: { bands: true }
  };
}
