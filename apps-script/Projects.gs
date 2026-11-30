/** Saves one interview into ITS OWN Google Sheet (created on first sync). The master workbook only keeps an index row. */
function syncProject_(user, p, view, viewSame) {
  var err = validateProject_(p) || (viewSame ? null : validateView_(view));
  if (err) throw apiError_(err.code, err.message);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw apiError_('E-SRV-03', 'The server is busy. Try again in a moment.');
  try {
    var index = sheet_('Projects'), at = findRows_(index, p.id), now = new Date().toISOString(), prev = null, ss;
    if (!index.getRange(1, 11).getValue()) writeText_(index.getRange(1, 11), [['interviewer']]);   // older installs: add the new header
    if (at.length) prev = index.getRange(at[0], 1, 1, SHEETS.Projects.length).getValues()[0].map(String);
    var flat = flattenProject_(p, user.email, now), lockHash = sha_(lockContent_(flat)), interviewHash = sha_(interviewContent_(flat)), finished = interviewState_(p.review.history).finished, stored = null;
    if (prev) {
      // Last write wins, but an older copy (e.g. a laptop that was offline for days) never overwrites a newer one.
      if (Date.parse(prev[5]) > Date.parse(p.updatedAt)) return { stale: true, projectId: p.id, serverUpdatedAt: prev[5] };
      try { ss = SpreadsheetApp.openById(prev[2]); }
      catch (e) { throw apiError_('E-SRV-07', 'This hospital\'s Google Sheet cannot be opened. It may have been deleted or access was removed.'); }
      stored = storedLock_(readRows_(dataTab_(ss, '_Review'), 6), p.id);
      var verdict = lockDecision_(stored, p.review, lockHash, interviewHash);
      if (verdict.stale) return { stale: true, projectId: p.id, serverUpdatedAt: prev[5] };       // reopened or approved again somewhere else
      if (verdict.error) { audit_(user.email, 'sync', p.id, 'locked'); throw apiError_(verdict.error.code, verdict.error.message); }
    }
    if (finished && !(stored && stored.finished)) {                                                  // a NEW "interview finished": check it again here
      var notReady = finishProblems_(p);
      if (notReady.length) throw apiError_('E-FIN-01', 'The interview cannot be finished: ' + notReady.join('; ') + '.');
    }
    if (p.review.status === 'approved' && !(stored && stored.status === 'approved')) {                // a NEW approval: check it again here, not only in the website
      var why = approvalProblem_(p);
      if (why) throw apiError_('E-APR-01', why);
    }
    if (viewSame && !prev) throw apiError_('E-SYNC-04', 'The server needs the full sheet layout. Sending it again.');
    if (!prev) ss = createHospitalBook_(p);

    var name = bookName_(p);
    if (ss.getName() !== name) ss.setName(name);
    var oldHashes = prev ? safeParse_(prev[9]) : {}, hashes = {};
    var toWrite = [];
    if (viewSame) Object.keys(oldHashes).forEach(function (n) { hashes[n] = oldHashes[n]; });   // the layout did not change since the last save: keep every tab as it is
    else view.forEach(function (spec) {
      var h = specHash_(spec);
      hashes[spec.name] = h;
      if (oldHashes[spec.name] !== h || !ss.getSheetByName(spec.name)) toWrite.push(spec);   // unchanged tabs are not rewritten
    });
    writeSpecs_(ss, toWrite);
    Object.keys(oldHashes).forEach(function (n) {
      if (n.charAt(0) === '@' || n.charAt(0) === '#' || (n.charAt(0) === '$' && !hashes[n]) || isVersionTab_(n)) { hashes[n] = oldHashes[n]; return; }   // comparison (@), vendor (#) and earlier working-copy versions are kept
      var old = ss.getSheetByName(n);                                                              // a department was removed from the interview
      if (!hashes[n] && old && ss.getSheets().length > 1) ss.deleteSheet(old);
    });
    // The three machine tabs are only rewritten when their content changed (their hashes are kept in the index row under "$name").
    var dataTabs = [['_Interviews', flat.interviews], ['_Requirements', flat.requirements],
      ['_Review', flat.review.concat(finished ? [[p.id, 'ilock', '', 'interviewHash', '', interviewHash]] : [], p.review.status === 'approved' ? [[p.id, 'lock', '', 'lockHash', '', lockHash]] : [])]];
    dataTabs.forEach(function (t) {
      var key = '$' + t[0], h = sha_(WRITER_VERSION + JSON.stringify(t[1]));
      hashes[key] = h;
      if (oldHashes[key] !== h || !ss.getSheetByName(t[0])) writeDataTab_(ss, t[0], DATA_HEADERS[t[0]], t[1]);
    });
    var tmp = ss.getSheetByName('_tmp');
    if (tmp && ss.getSheets().length > 1) ss.deleteSheet(tmp);

    var row = [p.id, p.hospital, ss.getId(), ss.getUrl(), p.createdAt, p.updatedAt, p.status || 'open', now, user.email, JSON.stringify(hashes), p.interviewer].map(String);
    if (at.length) writeText_(index.getRange(at[0], 1, 1, row.length), [row]); else appendRows_(index, [row]);
    audit_(user.email, 'sync', p.id, 'ok');
    return {
      stale: false, projectId: p.id, interviews: flat.interviews.length, requirements: flat.requirements.length, review: flat.review.length, serverTime: now, url: ss.getUrl(),
      receiptId: 'R-' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd-HHmmss') + '-' + p.id.slice(0, 4).toUpperCase()
    };
  } finally { lock.releaseLock(); }
}

/** Everything the vendor comparison needs, read from this hospital's own workbook. */
function getResults_(projectId) {
  var at = findRows_(sheet_('Projects'), String(projectId));
  if (!at.length) throw apiError_('E-PUB-01', 'This hospital has not reached the server yet.');
  var ss = openBook_(String(sheet_('Projects').getRange(at[0], 3).getValue()));
  // What was PUBLISHED (the approved working copy), so the scores always match what vendors answered.
  var requirements = readRows_(dataTab_(ss, '_Publication'), 7).map(function (r) {
    return { department: String(r[0]), id: String(r[1]), kind: String(r[6]), module: String(r[2]), theme: String(r[3]), text: String(r[4]), desire: String(r[5]) };
  });
  var weights = {};
  readRows_(dataTab_(ss, '_Weights'), 2).forEach(function (r) { weights[String(r[0])] = Number(r[1]); });
  var answers = {}, edits = {};
  readRows_(dataTab_(ss, '_VendorAnswers'), 6).forEach(function (r) {
    var v = String(r[0]); (answers[v] = answers[v] || {})[String(r[2])] = { answer: String(r[3]), comment: String(r[4]) };
  });
  readRows_(dataTab_(ss, '_VendorEdits'), 8).forEach(function (r) { var v = String(r[0]); (edits[v] = edits[v] || []).push(r); });
  var reviews = readRows_(dataTab_(ss, '_VendorReviews'), 4);
  var vendors = readRows_(dataTab_(ss, '_VendorStatus'), 11).map(function (r) {
    var id = String(r[0]), eff = effectiveAnswers_(answers[id] || {}, edits[id] || []);
    // answers = what scores use (the vendor's answers with TopMed's corrections). edits = the corrections, each with the vendor's original beside it.
    return { id: id, name: String(r[1]), respondent: String(r[2]), status: String(r[3]), answered: Number(r[5]), total: Number(r[6]),
      submittedAt: String(r[9]), answers: eff.answers, edits: eff.edits, outdated: eff.outdated, reviewed: validReview_(reviews, id, String(r[9])) };
  });
  var saved = reviews.filter(function (r) { return String(r[0]) === '@comparison'; })[0];
  return { requirements: requirements, weights: weights, vendors: vendors, comparison: saved ? { by: String(saved[1]), at: String(saved[2]) } : null };
}

/** Writes the comparison tabs (ranking, department scores, one tab per vendor) into the hospital workbook. */
function writeTabs_(user, projectId, view) {
  var err = validateView_(view);
  if (err) throw apiError_(err.code, err.message);
  var lock = lockOrFail_();
  try {
    var index = sheet_('Projects'), at = findRows_(index, String(projectId));
    if (!at.length) throw apiError_('E-PUB-01', 'This hospital has not reached the server yet.');
    var row = index.getRange(at[0], 1, 1, SHEETS.Projects.length).getValues()[0].map(String), ss = openBook_(row[2]);
    var old = safeParse_(row[9]), hashes = {}, wanted = {};
    Object.keys(old).forEach(function (k) { if (k.charAt(0) !== '@') hashes[k] = old[k]; });
    var toWrite = [];
    view.forEach(function (spec) {
      var key = '@' + spec.name, h = specHash_(spec);
      wanted[key] = 1; hashes[key] = h;
      if (old[key] !== h || !ss.getSheetByName(spec.name)) toWrite.push(spec);
    });
    writeSpecs_(ss, toWrite);
    Object.keys(old).forEach(function (k) {                                                        // a vendor tab that is no longer part of the comparison
      if (k.charAt(0) === '@' && !wanted[k]) { var t = ss.getSheetByName(k.slice(1)); if (t && ss.getSheets().length > 1) ss.deleteSheet(t); }
    });
    writeText_(index.getRange(at[0], 10, 1, 1), [[JSON.stringify(hashes)]]);
    replaceRowsByKey_(dataTab_(ss, '_VendorReviews'), '@comparison', [['@comparison', user.email, new Date().toISOString(), ''].map(String)]);
    audit_(user.email, 'write-comparison', projectId, 'ok');
    return { tabs: view.length, url: ss.getUrl() };
  } finally { lock.releaseLock(); }
}

/** Permanently removes a hospital from the list. Its Google Sheet goes to the Drive bin (recoverable for 30 days). */
function deleteProject_(user, projectId) {
  var lock = lockOrFail_();
  try {
    var index = sheet_('Projects'), at = findRows_(index, projectId);
    if (!at.length) throw apiError_('E-SRV-08', 'This interview was not found on the server.');
    var row = index.getRange(at[0], 1, 1, SHEETS.Projects.length).getValues()[0].map(String);
    if (row[6] !== 'archived') throw apiError_('E-PUB-03', 'Archive this interview first. Only archived interviews can be deleted.');
    var pubRec = pubOf_(projectId);
    if (pubRec && pubRec.live) throw apiError_('E-PUB-02', 'This hospital is open to vendors. Unpublish it first.');
    try { DriveApp.getFileById(row[2]).setTrashed(true); } catch (e) { /* already gone: still remove it from the list */ }
    deleteRowSafe_(index, at[0]);
    audit_(user.email, 'delete-project', projectId + ' ' + row[1], 'ok');
    return {};
  } finally { lock.releaseLock(); }
}

/**
 * "Reopen" never touches the existing Google Sheet. The whole file is copied into a NEW Google Sheet ("<hospital> - updated vN"):
 * interview, review, vendor answers and the saved comparison come with it. The index row then points to the new file, so every later
 * save (and every vendor answer) goes there. The old file stays exactly as it was; it is listed in the index row (column 12) so it can be found.
 * Done BEFORE anything is changed: if Drive refuses, nothing has moved.
 */
function startUpdatedBook_(index, at, row, p, newVersion) {
  var folder;
  try { folder = DriveApp.getFolderById(prop_('FOLDER_ID') || ensureFolder_()); }
  catch (e) { throw apiError_('E-SRV-10', 'Google Drive is not available to the backend. Run migrateToPerHospital once and approve the permissions, then Deploy > Manage deployments > New version.'); }
  var file;
  try { file = DriveApp.getFileById(row[2]).makeCopy(updatedBookName_(p.hospital, newVersion), folder); }
  catch (e) { throw apiError_('E-SRV-11', 'The new Google Sheet could not be created, so nothing was changed. Try again in a moment.'); }
  var ss = openBook_(file.getId()), kept = safeParseList_(row[11]), oldName = '';
  try { oldName = String(DriveApp.getFileById(row[2]).getName()); } catch (e) { /* the name is only a label */ }
  kept.push({ version: p.review.version || 1, spreadsheetId: row[2], url: row[3], name: oldName, closedAt: new Date().toISOString() });
  return { ss: ss, previous: kept };
}
function safeParseList_(s) { try { var v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
/** Points the index row, and a hospital that is open to vendors, at the new file. */
function repointBook_(index, at, ss, previous, stamp) {
  if (!index.getRange(1, 12).getValue()) writeText_(index.getRange(1, 12), [['earlierFiles']]);
  writeText_(index.getRange(at, 3, 1, 2), [[ss.getId(), ss.getUrl()]]);
  writeText_(index.getRange(at, 6, 1, 1), [[stamp]]);
  writeText_(index.getRange(at, 12, 1, 1), [[JSON.stringify(previous)]]);
}

/** Admin only. Opens an approved review again: back to draft, next version, the reason is kept in the history. The work continues in a NEW Google Sheet (a full copy, "updated vN"); the earlier file stays as it was. */
function reopenReview_(user, projectId, rawReason) {
  var why = validateReason_(rawReason, 10);
  if (!why.text) throw apiError_(why.code, why.message);
  var lock = lockOrFail_();
  try {
    var index = sheet_('Projects'), at = findRows_(index, projectId);
    if (!at.length) throw apiError_('E-SRV-08', 'This interview was not found on the server.');
    var row = index.getRange(at[0], 1, 1, SHEETS.Projects.length).getValues()[0].map(String), ss = openBook_(row[2]);
    var mine = function (r) { return String(r[0]) === projectId; };
    var p = rebuildProject_(row, readRows_(dataTab_(ss, '_Interviews'), 8).filter(mine), readRows_(dataTab_(ss, '_Requirements'), 8).filter(mine), readRows_(dataTab_(ss, '_Review'), 6).filter(mine));
    if (p.review.status !== 'approved') throw apiError_('E-LOCK-02', 'This review is not approved, so there is nothing to reopen.');
    var now = new Date().toISOString(), review = reopenedReview_(p.review, why.text, user.email, now), fresh = startUpdatedBook_(index, at[0], row, p, review.version);
    p.review = review;
    writeDataTab_(fresh.ss, '_Review', DATA_HEADERS._Review, flattenProject_(p, user.email, now).review);   // in the NEW file only; no lock row any more
    var stamp = Date.parse(row[5]) >= Date.now() ? new Date(Date.parse(row[5]) + 1).toISOString() : now;       // newer than every copy, so other devices pick the change up
    repointBook_(index, at[0], fresh.ss, fresh.previous, stamp); repointPublication_(projectId, fresh.ss.getId());
    audit_(user.email, 'reopen-review', projectId + ' v' + review.version, why.text.slice(0, 200));
    return { review: review, serverTime: stamp, url: fresh.ss.getUrl(), fileName: fresh.ss.getName(), earlierFiles: fresh.previous.length };
  } finally { lock.releaseLock(); }
}

/** Admin only. Opens a finished interview again (a new department, or a big change). Always makes the next version; if the review was approved it goes back to draft too. */
function reopenInterview_(user, projectId, rawReason) {
  var why = validateReason_(rawReason, 10);
  if (!why.text) throw apiError_(why.code, why.message);
  var lock = lockOrFail_();
  try {
    var index = sheet_('Projects'), at = findRows_(index, projectId);
    if (!at.length) throw apiError_('E-SRV-08', 'This interview was not found on the server.');
    var row = index.getRange(at[0], 1, 1, SHEETS.Projects.length).getValues()[0].map(String), ss = openBook_(row[2]);
    var mine = function (r) { return String(r[0]) === projectId; };
    var p = rebuildProject_(row, readRows_(dataTab_(ss, '_Interviews'), 8).filter(mine), readRows_(dataTab_(ss, '_Requirements'), 8).filter(mine), readRows_(dataTab_(ss, '_Review'), 6).filter(mine));
    if (!interviewState_(p.review.history).finished) throw apiError_('E-LOCK-04', 'This interview is not finished, so there is nothing to reopen.');
    var now = new Date().toISOString(), review = reopenedReview_(p.review, why.text, user.email, now, 'interview-reopened'), fresh = startUpdatedBook_(index, at[0], row, p, review.version);
    p.review = review;
    writeDataTab_(fresh.ss, '_Review', DATA_HEADERS._Review, flattenProject_(p, user.email, now).review);   // in the NEW file only; no lock rows any more
    var stamp = Date.parse(row[5]) >= Date.now() ? new Date(Date.parse(row[5]) + 1).toISOString() : now;
    repointBook_(index, at[0], fresh.ss, fresh.previous, stamp); repointPublication_(projectId, fresh.ss.getId());
    audit_(user.email, 'reopen-interview', projectId + ' v' + review.version, why.text.slice(0, 200));
    return { review: review, serverTime: stamp, url: fresh.ss.getUrl(), fileName: fresh.ss.getName(), earlierFiles: fresh.previous.length };
  } finally { lock.releaseLock(); }
}
