/* Publishing to vendors, vendor sign-in, drafts and submission. */
var VENDOR_TTL_MS = 12 * 3600 * 1000;
var MIN_CODE = 6;

// ---------- publications: which hospitals are open to vendors, with a code each, and which vendor may answer which hospital ----------
var PUB_COLS = ['projectId', 'code', 'spreadsheetId', 'publicationId', 'publishedAt', 'publishedBy', 'items', 'lastHash', 'lastVisible', 'lastPublicationId', 'live'];
function pubFromRow_(r) { var o = {}; PUB_COLS.forEach(function (c, i) { o[c] = String(r[i] === undefined ? '' : r[i]); }); o.live = o.live.toUpperCase() === 'TRUE'; return o; }
function readPubs_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('pubs');
  if (hit) return JSON.parse(hit);
  var rows = readRows_(sheet_('Publications'), PUB_COLS.length);
  if (!rows.length) rows = migrateControl_();
  var out = rows.map(pubFromRow_);
  cache.put('pubs', JSON.stringify(out), 20);
  return out;
}
/** An installation from before "several hospitals at once": the one open hospital becomes a Publications row and every active vendor keeps access. Runs once. */
function migrateControl_() {
  var o = {};
  readRows_(sheet_('Control'), 2).forEach(function (r) { o[String(r[0])] = String(r[1]); });
  if (!o.projectId && !o.lastProjectId) return [];
  var pid = o.projectId || o.lastProjectId, at = findRows_(sheet_('Projects'), pid);
  if (!at.length) return [];
  var row = [pid, newHospitalCode_([]), o.spreadsheetId || String(sheet_('Projects').getRange(at[0], 3).getValue()), o.publicationId || o.lastPublicationId || '', o.publishedAt || '', o.publishedBy || '', o.items || '0', o.lastHash || '', o.lastVisible || '', o.lastPublicationId || '', o.publicationId ? 'TRUE' : 'FALSE'].map(String);
  appendRows_(sheet_('Publications'), [row]);
  if (o.publicationId) readRows_(sheet_('Vendors'), 4).forEach(function (v) { if (String(v[1]).trim() && String(v[3]).toUpperCase() === 'TRUE') appendRows_(sheet_('Access'), [[String(v[0]), pid, 'open', new Date().toISOString()]]); });
  return [row];
}
function savePub_(pub) {
  var sh = sheet_('Publications'), row = PUB_COLS.map(function (c) { return c === 'live' ? (pub.live ? 'TRUE' : 'FALSE') : String(pub[c] === undefined ? '' : pub[c]); }), at = findRows_(sh, pub.projectId);
  if (at.length) writeText_(sh.getRange(at[0], 1, 1, row.length), [row]); else appendRows_(sh, [row]);
  CacheService.getScriptCache().remove('pubs');
}
function pubOf_(projectId) { var l = readPubs_().filter(function (p) { return p.projectId === String(projectId); }); return l.length ? l[0] : null; }
function newHospitalCode_(pubs) {
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', taken = {};
  pubs.forEach(function (p) { taken[p.code] = 1; });
  for (;;) {
    var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid(), Utilities.Charset.UTF_8), c = 'H-';
    for (var i = 0; i < 4; i++) c += alphabet.charAt((d[i] & 0xff) % alphabet.length);
    if (!taken[c]) return c;
  }
}
function readAccess_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('access');
  if (hit) return JSON.parse(hit);
  var out = readRows_(sheet_('Access'), 4).map(function (r) { return { vendorId: String(r[0]), projectId: String(r[1]), state: String(r[2]), changedAt: String(r[3]) }; });
  cache.put('access', JSON.stringify(out), 20);
  return out;
}
/** state: 'open' (may answer), 'closed' (cut off, answers kept) or 'none' (does not see this hospital at all). */
function setAccessRow_(vendorId, projectId, state) {
  var sh = sheet_('Access'), rows = readRows_(sh, 4), keep = rows.filter(function (r) { return !(String(r[0]) === vendorId && String(r[1]) === projectId); }).map(function (r) { return r.map(String); });
  if (state !== 'none') keep.push([vendorId, projectId, state, new Date().toISOString()]);
  var prevLen = rows.length;
  if (prevLen) sh.getRange(2, 1, prevLen, 4).clearContent();
  appendRows_(sh, keep.slice().map(function (r) { return r.map(String); }));
  CacheService.getScriptCache().remove('access');
}
function accessState_(vendorId, projectId) {
  var l = readAccess_().filter(function (a) { return a.vendorId === vendorId && a.projectId === projectId; });
  return l.length ? l[0].state : 'none';
}
/** The hospitals this vendor may see: published now and given to this vendor. Never reveals more than the code. */
function vendorPubs_(vendorId) {
  return readPubs_().filter(function (p) { return p.live && p.publicationId; }).map(function (p) { return { pub: p, state: accessState_(vendorId, p.projectId) }; })
    .filter(function (x) { return x.state === 'open' || x.state === 'closed'; });
}
/** Finds the hospital the vendor typed or picked. A vendor with exactly one hospital may leave the code out. */
function resolveVendorHospital_(vendorId, rawCode) {
  var list = vendorPubs_(vendorId), code = String(rawCode || '').trim().toUpperCase();
  if (!code) return list.length === 1 ? list[0] : null;
  for (var i = 0; i < list.length; i++) if (safeEqual_(list[i].pub.code, code)) return list[i];
  return null;
}
function openBook_(id) {
  try { return SpreadsheetApp.openById(id); }
  catch (e) { throw apiError_('E-SRV-07', 'This hospital\'s Google Sheet cannot be opened. It may have been deleted or access was removed.'); }
}
function lockOrFail_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw apiError_('E-SRV-03', 'The server is busy. Try again in a moment.');
  return lock;
}

// ---------- staff ----------
function publish_(user, projectId, publication, vendorIds) {
  var err = validatePublication_(publication);
  if (err) throw apiError_(err.code, err.message);
  var chosen = null;
  if (vendorIds !== undefined && vendorIds !== null) {
    if (!Array.isArray(vendorIds) || vendorIds.length > 200 || vendorIds.some(function (x) { return typeof x !== 'string' || x.length > 20; })) throw apiError_('E-VAL-20', 'The list of vendors is not valid.');
    chosen = vendorIds;
  }
  var lock = lockOrFail_();
  try {
    var at = findRows_(sheet_('Projects'), String(projectId));
    if (!at.length) throw apiError_('E-PUB-01', 'This hospital has not reached the server yet. Wait until the badge says "Saved and synced", then publish.');
    var row = sheet_('Projects').getRange(at[0], 1, 1, SHEETS.Projects.length).getValues()[0].map(String), ss = openBook_(row[2]);
    // Nothing reaches vendors unless the review was approved AND is exactly what is being published. Checked here, not only in the website.
    var stored = storedLock_(readRows_(dataTab_(ss, '_Review'), 6), String(projectId));
    if (!stored || stored.status !== 'approved') throw apiError_('E-PUB-04', 'This review is not approved. Approve it, wait until the badge says "Saved and synced", then publish.');
    var approvedFp = '';
    readRows_(dataTab_(ss, '_Review'), 6).forEach(function (r) { if (String(r[0]) === String(projectId) && String(r[1]) === 'meta' && String(r[3]) === 'approvedFingerprint') approvedFp = String(r[5]); });
    if (!approvedFp || approvedFp !== publicationFingerprint_(publication)) throw apiError_('E-PUB-05', 'What you are publishing is not what was approved. Open Review and weights and approve it again.');
    var rows = [], visible = [];
    publication.departments.forEach(function (d) { d.items.forEach(function (i) { rows.push([d.department, i.id, i.module, i.theme, i.text, i.desire, i.kind]); visible.push(rows[rows.length - 1].slice(0, 5)); }); });
    var weightRows = publication.departments.map(function (d) { return [d.department, String(publication.weights[d.department])]; });
    var hash = sha_(JSON.stringify(publication)), vhash = sha_(JSON.stringify(visible)), now = new Date().toISOString(), all = readPubs_();
    var pub = pubOf_(projectId) || { projectId: String(projectId), code: newHospitalCode_(all), lastHash: '', lastVisible: '', lastPublicationId: '' };
    var same = pub.lastHash === hash && !!pub.lastPublicationId;
    var sameVisible = pub.lastVisible === vhash && !!pub.lastPublicationId;   // only priorities or weights changed: vendors see nothing new
    var pubId = (same || sameVisible) ? pub.lastPublicationId : 'PUB-' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd-HHmmss') + '-' + hash.slice(0, 4).toUpperCase();
    if (!same) {
      writeDataTab_(ss, '_Publication', DATA_HEADERS._Publication, rows);
      writeDataTab_(ss, '_Weights', DATA_HEADERS._Weights, weightRows);
    }
    if (!sameVisible) {
      // The questions changed: vendors keep their answers but must review and submit again.
      var st = dataTab_(ss, '_VendorStatus'), data = readRows_(st, 11);
      data.forEach(function (r, i) { if (r[3] === 'submitted') { r[3] = 'draft'; r[9] = ''; r[10] = ''; writeText_(st.getRange(i + 2, 1, 1, 11), [r.map(String)]); } });
    }
    pub.spreadsheetId = row[2]; pub.publicationId = pubId; pub.publishedAt = now; pub.publishedBy = user.email; pub.items = String(rows.length);
    pub.lastHash = hash; pub.lastVisible = vhash; pub.lastPublicationId = pubId; pub.live = true;
    savePub_(pub);
    // Who may answer this hospital. With a list: exactly those vendors are opened. Without one: the first publication opens every active vendor; a later one changes nobody.
    var hadAny = readAccess_().some(function (a) { return a.projectId === String(projectId); });
    if (chosen === null && !hadAny) chosen = readRows_(sheet_('Vendors'), 4).filter(function (r) { return String(r[1]).trim() && String(r[3]).toUpperCase() === 'TRUE'; }).map(function (r) { return String(r[0]); });
    if (chosen !== null) chosen.forEach(function (id) { if (accessState_(id, String(projectId)) !== 'open') setAccessRow_(id, String(projectId), 'open'); });
    audit_(user.email, 'publish', projectId + ' ' + pubId, same ? 'reused' : 'new');
    return { publicationId: pubId, code: pub.code, items: rows.length, departments: publication.departments.length, reused: same };
  } finally { lock.releaseLock(); }
}
/** Closes the hospital for every vendor at once. Answers stay. The code and the access list are kept for the next publication. */
function unpublish_(user, projectId) {
  var lock = lockOrFail_();
  try {
    var pub = pubOf_(projectId);
    if (!pub) throw apiError_('E-PUB-01', 'This hospital was never published.');
    pub.live = false; savePub_(pub);
    audit_(user.email, 'unpublish', String(projectId), 'ok');
    return {};
  } finally { lock.releaseLock(); }
}
/** Staff: who may answer a hospital. state = open | closed | none. Closing keeps everything the vendor answered. */
function setAccess_(user, projectId, vendorId, state) {
  if (['open', 'closed', 'none'].indexOf(state) < 0) throw apiError_('E-VAL-20', 'The access setting is not valid.');
  var lock = lockOrFail_();
  try {
    var pub = pubOf_(projectId);
    if (!pub) throw apiError_('E-PUB-01', 'Publish this hospital first.');
    if (!findRows_(sheet_('Vendors'), vendorId).length) throw apiError_('E-VND-05', 'This vendor was not found.');
    setAccessRow_(vendorId, String(projectId), state);
    audit_(user.email, 'access', projectId + ' ' + vendorId, state);
    return {};
  } finally { lock.releaseLock(); }
}
function hospitalNameOf_(projectId) {
  var at = findRows_(sheet_('Projects'), String(projectId));
  return at.length ? { name: String(sheet_('Projects').getRange(at[0], 2).getValue()), url: String(sheet_('Projects').getRange(at[0], 4).getValue()), id: String(sheet_('Projects').getRange(at[0], 3).getValue()) } : { name: '', url: '', id: '' };
}
function controlOverview_() {
  var pubs = readPubs_(), access = readAccess_(), hospitals = [], status = {};
  pubs.forEach(function (p) {
    var h = hospitalNameOf_(p.projectId), mine = access.filter(function (a) { return a.projectId === p.projectId; });
    hospitals.push({ projectId: p.projectId, hospital: h.name, code: p.code, live: p.live, publicationId: p.live ? p.publicationId : '', publishedAt: p.publishedAt, publishedBy: p.publishedBy, items: Number(p.items) || 0, url: h.url });
    if (p.live || mine.length) {
      try { readRows_(dataTab_(openBook_(p.spreadsheetId), '_VendorStatus'), 11).forEach(function (r) { status[String(r[0]) + '|' + p.projectId] = r.map(String); }); } catch (e) { /* a missing sheet is reported where it is opened */ }
    }
  });
  var vendors = readRows_(sheet_('Vendors'), 4).filter(function (r) { return String(r[1]).trim(); }).map(function (r) {
    var id = String(r[0]), per = {};
    access.filter(function (a) { return a.vendorId === id; }).forEach(function (a) {
      var s = status[id + '|' + a.projectId], p = pubs.filter(function (x) { return x.projectId === a.projectId; })[0];
      per[a.projectId] = { access: a.state, status: s ? s[3] : 'not-started', respondent: s ? s[2] : '', answered: s ? Number(s[5]) : 0, total: p ? Number(p.items) || 0 : 0, updatedAt: s ? s[8] : '', submittedAt: s ? s[9] : '', receiptId: s ? s[10] : '' };
    });
    return { id: id, name: String(r[1]), code: String(r[2]), active: String(r[3]).toUpperCase() === 'TRUE', hospitals: per };
  });
  var props = PropertiesService.getScriptProperties();
  return { hospitals: hospitals, vendors: vendors, backup: { at: props.getProperty('LAST_BACKUP_AT') || '', info: safeParse_(props.getProperty('LAST_BACKUP_INFO')) } };
}
function reopenVendor_(user, projectId, vendorId) {
  var lock = lockOrFail_();
  try {
    var pub = pubOf_(projectId);
    if (!pub) throw apiError_('E-VND-02', 'This hospital was never published.');
    var st = dataTab_(openBook_(pub.spreadsheetId), '_VendorStatus'), at = findRows_(st, String(vendorId));
    if (!at.length) throw apiError_('E-VND-05', 'This vendor has not started yet.');
    var r = st.getRange(at[0], 1, 1, 11).getValues()[0].map(String); r[3] = 'draft'; r[9] = ''; r[10] = '';
    writeText_(st.getRange(at[0], 1, 1, 11), [r]);
    audit_(user.email, 'reopen', projectId + ' ' + vendorId, 'ok');
    return {};
  } finally { lock.releaseLock(); }
}
/** After "Reopen" made a new Google Sheet: a hospital that vendors answer keeps working, now in the new file. */
function repointPublication_(projectId, spreadsheetId) {
  var pub = pubOf_(projectId);
  if (pub && pub.spreadsheetId !== spreadsheetId) { pub.spreadsheetId = spreadsheetId; savePub_(pub); }
}

// ---------- vendor ----------
function loginVendor_(rawCode, rawName) {
  var cache = CacheService.getScriptCache(), fails = Number(cache.get('vfail') || 0);
  if (fails >= 30) throw apiError_('E-AUTH-03', 'Too many attempts. Wait 15 minutes and try again.');
  var code = String(rawCode || '').trim().toUpperCase(), name = String(rawName || '').trim();
  if (name.length < 2 || name.length > 100) throw apiError_('E-VAL-14', 'Enter your name (2 to 100 characters).');
  var match = null, why = '';
  readRows_(sheet_('Vendors'), 4).forEach(function (r) {            // no early exit: every row is compared
    var c = String(r[2]).trim().toUpperCase(), active = String(r[3]).toUpperCase() === 'TRUE';
    if (c.length >= MIN_CODE && active && safeEqual_(c, code)) match = r;
    else if (c && safeEqual_(c, code)) why = c.length < MIN_CODE ? 'matches a code that is too short (minimum ' + MIN_CODE + ' characters)' : 'matches a vendor whose "active" column is not TRUE';
  });
  // The reason goes to the Audit tab for TopMed only; the vendor always sees the same message.
  if (!match) { cache.put('vfail', String(fails + 1), LOCK_SECONDS); audit_('vendor?', 'vendor-login', why, 'failed'); throw apiError_('E-AUTH-04', 'The access code is not correct.'); }
  audit_('vendor:' + match[1], 'vendor-login', name, 'ok');
  var exp = Date.now() + VENDOR_TTL_MS;
  return { token: sign_({ k: 'v', v: String(match[0]), n: String(match[1]), r: name, x: exp }), vendor: { id: String(match[0]), name: String(match[1]) }, respondent: name };
}
/** Cheap check (master sheet only): the codes this vendor can open, their current request id, and whether each is still open. No hospital names. */
function vendorPoll_(v) {
  return { hospitals: vendorPubs_(v.vendorId).map(function (x) { return { code: x.pub.code, publicationId: x.pub.publicationId, state: x.state }; }) };
}
/** The vendor's list of hospital codes with their own progress in each. */
function vendorHospitals_(v) {
  return { hospitals: vendorPubs_(v.vendorId).map(function (x) {
    var st = null;
    try { var sh = dataTab_(openBook_(x.pub.spreadsheetId), '_VendorStatus'), at = findRows_(sh, v.vendorId); st = at.length ? sh.getRange(at[0], 1, 1, 11).getValues()[0].map(String) : null; } catch (e) { /* shown as not started */ }
    return { code: x.pub.code, publicationId: x.pub.publicationId, state: x.state, items: Number(x.pub.items) || 0, status: st ? st[3] : 'not-started', answered: st ? Number(st[5]) : 0, submittedAt: st ? st[9] : '' };
  }) };
}

function vendorRequest_(v, rawCode) {
  var hit = resolveVendorHospital_(v.vendorId, rawCode);
  if (!hit) {
    if (String(rawCode || '').trim()) throw apiError_('E-VND-07', 'This code is not open to you. Check it with TopMed.');
    return { waiting: true };
  }
  var pub = hit.pub, ss = openBook_(pub.spreadsheetId), pubData = groupPublication_(readRows_(dataTab_(ss, '_Publication'), 5)), answers = {};
  readRows_(dataTab_(ss, '_VendorAnswers'), 6).forEach(function (r) { if (String(r[0]) === v.vendorId) answers[String(r[2])] = { answer: String(r[3]), comment: String(r[4]) }; });
  var at = findRows_(dataTab_(ss, '_VendorStatus'), v.vendorId), st = at.length ? dataTab_(ss, '_VendorStatus').getRange(at[0], 1, 1, 11).getValues()[0].map(String) : null;
  return { waiting: false, code: pub.code, closed: hit.state === 'closed', publicationId: pub.publicationId, departments: pubData.departments, total: pubData.total, answers: answers,
    status: st ? st[3] : 'draft', receiptId: st ? st[10] : '', submittedAt: st ? st[9] : '' };
}

/** Saves a draft, or submits when `submit` is true. Always sends the vendor's full answer list, so retries are harmless. */
function vendorSave_(v, req, submit) {
  var lock = lockOrFail_();
  try {
    var hit = resolveVendorHospital_(v.vendorId, req.code), pub = hit && hit.pub;
    if (!hit || !pub.publicationId || pub.publicationId !== req.publicationId)
      throw apiError_('E-VND-02', 'This request was closed or replaced by TopMed. Your answers are saved on this device.');
    if (hit.state === 'closed') throw apiError_('E-VND-06', 'TopMed has closed this request for you. Your answers are kept and cannot be changed now.');
    var ss = openBook_(pub.spreadsheetId), pubData = groupPublication_(readRows_(dataTab_(ss, '_Publication'), 5)), ctl = pub;
    var err = validateAnswers_(req.answers, pubData.map);
    if (err) throw apiError_(err.code, err.message);
    var st = dataTab_(ss, '_VendorStatus'), at = findRows_(st, v.vendorId), cur = at.length ? st.getRange(at[0], 1, 1, 11).getValues()[0].map(String) : null;
    if (cur && cur[3] === 'submitted') {
      if (submit) return { status: 'submitted', alreadySubmitted: true, answered: Number(cur[5]), total: Number(cur[6]), receiptId: cur[10], submittedAt: cur[9] };
      throw apiError_('E-VND-03', 'This response was already submitted. Ask TopMed to reopen it if you need to change something.');
    }
    var answered = req.answers.length, now = new Date().toISOString();
    if (submit && answered < pubData.total) throw apiError_('E-VND-04', (pubData.total - answered) + ' item' + (pubData.total - answered > 1 ? 's' : '') + ' still need an answer.');
    if (submit) {                                  // a draft may lack comments; a submission may not
      var noNote = req.answers.filter(function (a) { return commentRequired_(a.answer) && !String(a.comment || '').trim(); }).length;
      if (noNote) throw apiError_('E-VAL-19', noNote + ' answer' + (noNote > 1 ? 's' : '') + ' marked Partial or Almost still need a comment.');
    }
    replaceRowsByKey_(dataTab_(ss, '_VendorAnswers'), v.vendorId, req.answers.map(function (a) { return [v.vendorId, pubData.map[a.id], a.id, a.answer, a.comment || '', now].map(String); }));
    var receipt = submit ? 'V-' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd-HHmmss') + '-' + v.vendorId.toUpperCase().slice(0, 3) : '';
    var row = [v.vendorId, v.name, v.respondent, submit ? 'submitted' : 'draft', pub.publicationId, answered, pubData.total, cur ? cur[7] : now, now, submit ? now : '', receipt].map(String);
    if (at.length) writeText_(st.getRange(at[0], 1, 1, 11), [row]); else appendRows_(st, [row]);
    if (submit) {                                  // the visible tab is a convenience: if it fails the submission still stands (the data is in the hidden tabs)
      try { writeResponseTab_(ss, ctl, v, receipt, now, pubData, req.answers); }
      catch (e) { audit_('vendor:' + v.name, 'response-tab', String(e && e.message || e).slice(0, 200), 'failed'); }
    }
    audit_('vendor:' + v.name, submit ? 'vendor-submit' : 'vendor-draft', pub.code + ' ' + pub.publicationId, 'ok');
    if (submit) notifySubmission_(ctl, ss, v, answered, pubData.total, receipt);
    return { status: row[3], alreadySubmitted: false, answered: answered, total: pubData.total, receiptId: receipt, submittedAt: submit ? now : '' };
  } finally { lock.releaseLock(); }
}

/** Tells TopMed by e-mail that a vendor submitted. Best effort: if the mail cannot be sent the submission still stands (it is only a nudge). */
function notifySubmission_(ctl, ss, v, answered, total, receipt) {
  try {
    var staff = readRows_(sheet_('Staff'), 4), to = notifyRecipients_(staff, ctl.publishedBy);
    if (!to.length) return;
    var hospital = '', pr = findRows_(sheet_('Projects'), String(ctl.projectId));
    if (pr.length) hospital = String(sheet_('Projects').getRange(pr[0], 2).getValue());
    var vendorsAll = readRows_(sheet_('Vendors'), 4).filter(function (r) { return String(r[1]).trim() && String(r[3]).toUpperCase() === 'TRUE'; }).length;
    var submitted = readRows_(dataTab_(ss, '_VendorStatus'), 11).filter(function (r) { return String(r[3]) === 'submitted'; }).length;
    var m = submissionEmail_({ vendor: v.name, hospital: hospital || 'a hospital', answered: answered, total: total, submitted: submitted, vendors: Math.max(vendorsAll, submitted), receipt: receipt, url: ss.getUrl() });
    MailApp.sendEmail({ to: to.join(','), subject: m.subject, body: m.body, name: 'TopMed HIS Selection Tool' });
    audit_('system', 'notify-submit', v.name, 'sent');
  } catch (e) { audit_('system', 'notify-submit', v.name, 'failed: ' + String(e && e.message || e).slice(0, 150)); }
}

// ---------- vendor list, managed from the website ----------
function randomCode_() {
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid(), Utilities.Charset.UTF_8), out = 'TM';
  for (var g = 0; g < 3; g++) { out += '-'; for (var i = 0; i < 4; i++) out += alphabet.charAt((bytes[g * 4 + i] & 0xff) % alphabet.length); }
  return out;
}
function addVendor_(user, rawName) {
  var name = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 100) throw apiError_('E-VAL-16', 'Enter the vendor name (2 to 100 characters).');
  var lock = lockOrFail_();
  try {
    var sh = sheet_('Vendors'), rows = readRows_(sh, 4), maxN = 0, codes = {};
    rows.forEach(function (r) {
      if (String(r[1]).trim().toLowerCase() === name.toLowerCase()) throw apiError_('E-VAL-16', 'A vendor with this name already exists.');
      var m = /^V(\d+)$/.exec(String(r[0])); if (m) maxN = Math.max(maxN, Number(m[1]));
      codes[String(r[2]).trim().toUpperCase()] = 1;
    });
    var code = randomCode_(); while (codes[code]) code = randomCode_();
    var id = 'V' + ('0' + (maxN + 1)).slice(-2);
    appendRows_(sh, [[id, name, code, 'TRUE']]);
    audit_(user.email, 'add-vendor', id + ' ' + name, 'ok');
    return { id: id, name: name, code: code };
  } finally { lock.releaseLock(); }
}
function setVendorActive_(user, vendorId, active) {
  var lock = lockOrFail_();
  try {
    var sh = sheet_('Vendors'), at = findRows_(sh, String(vendorId));
    if (!at.length) throw apiError_('E-VND-05', 'This vendor was not found.');
    writeText_(sh.getRange(at[0], 4, 1, 1), [[active ? 'TRUE' : 'FALSE']]);
    audit_(user.email, active ? 'activate-vendor' : 'deactivate-vendor', String(vendorId), 'ok');
    return {};
  } finally { lock.releaseLock(); }
}

// ---------- the visible "Response - <vendor>" tab ----------
function writeResponseTab_(ss, ctl, v, receipt, submittedAt, pub, answerList) {
  var answers = {}, reqInfo = {};
  answerList.forEach(function (a) { answers[a.id] = { answer: a.answer, comment: a.comment || '' }; });
  readRows_(dataTab_(ss, '_Publication'), 7).forEach(function (r) { reqInfo[String(r[1])] = { desire: String(r[5]), kind: String(r[6]) }; });
  var spec = buildResponseSpec_(v, receipt, submittedAt, pub, answers, reqInfo);
  writeSpec_(ss, spec);
  var index = sheet_('Projects'), at = findRows_(index, ctl.projectId);          // remember it as ours ("#" keys survive normal syncs and comparison saves)
  if (at.length) {
    var cell = index.getRange(at[0], 10, 1, 1), hashes = safeParse_(String(cell.getValue()));
    hashes['#' + spec.name] = sha_(JSON.stringify(spec));
    writeText_(cell, [[JSON.stringify(hashes)]]);
  }
}
/** Rebuilds the Response tabs of every submitted vendor (a safety net, and a way to fill them for earlier submissions). */
function refreshResponses_(user, projectId) {
  var lock = lockOrFail_();
  try {
    var ctl = pubOf_(projectId);
    if (!ctl || !ctl.publicationId) throw apiError_('E-VND-02', 'This hospital was never published.');
    var ss = openBook_(ctl.spreadsheetId), pub = groupPublication_(readRows_(dataTab_(ss, '_Publication'), 5));
    var all = readRows_(dataTab_(ss, '_VendorAnswers'), 6), n = 0;
    readRows_(dataTab_(ss, '_VendorStatus'), 11).forEach(function (s) {
      if (String(s[3]) !== 'submitted') return;
      var list = all.filter(function (r) { return String(r[0]) === String(s[0]); }).map(function (r) { return { id: String(r[2]), answer: String(r[3]), comment: String(r[4]) }; });
      writeResponseTab_(ss, ctl, { vendorId: String(s[0]), name: String(s[1]), respondent: String(s[2]) }, String(s[10]), String(s[9]), pub, list);
      n++;
    });
    audit_(user.email, 'refresh-responses', ctl.projectId, String(n));
    return { tabs: n, url: ss.getUrl() };
  } finally { lock.releaseLock(); }
}

// ---------- "Reviewed" marks ----------
/** Marks (or unmarks) one submitted vendor as checked by TopMed. The mark belongs to that submission only. */
function markVendorReviewed_(user, projectId, vendorId, reviewed) {
  var lock = lockOrFail_();
  try {
    var index = sheet_('Projects'), at = findRows_(index, projectId);
    if (!at.length) throw apiError_('E-PUB-01', 'This hospital has not reached the server yet.');
    var ss = openBook_(String(index.getRange(at[0], 3).getValue()));
    var st = readRows_(dataTab_(ss, '_VendorStatus'), 11).filter(function (r) { return String(r[0]) === vendorId; })[0];
    if (!st || String(st[3]) !== 'submitted') throw apiError_('E-VND-05', 'This vendor has not submitted, so there is nothing to mark as reviewed.');
    var now = new Date().toISOString();
    replaceRowsByKey_(dataTab_(ss, '_VendorReviews'), vendorId, reviewed ? [[vendorId, user.email, now, String(st[9])].map(String)] : []);
    audit_(user.email, reviewed ? 'vendor-reviewed' : 'vendor-unreviewed', projectId + ' ' + String(st[1]), 'ok');
    return { reviewed: reviewed ? { by: user.email, at: now } : null };
  } finally { lock.releaseLock(); }
}

// ---------- TopMed's corrections of a vendor's answers ----------
/**
 * Saves corrections for ONE vendor. The vendor's own answers are never touched: a correction sits beside the original with the reason, who and when.
 * A correction equal to the original is a "restore" and removes that correction. The visible tab "Edited - <vendor>" is rebuilt (or removed when nothing is corrected any more).
 */
function editVendorAnswers_(user, projectId, vendorId, edits, rawReason) {
  var lock = lockOrFail_();
  try {
    var index = sheet_('Projects'), at = findRows_(index, projectId);
    if (!at.length) throw apiError_('E-PUB-01', 'This hospital has not reached the server yet.');
    var row = index.getRange(at[0], 1, 1, SHEETS.Projects.length).getValues()[0].map(String), ss = openBook_(row[2]);
    var st = readRows_(dataTab_(ss, '_VendorStatus'), 11).filter(function (r) { return String(r[0]) === vendorId; })[0];
    if (!st || String(st[3]) !== 'submitted') throw apiError_('E-VND-05', 'Only a submitted response can be corrected. This vendor has not submitted.');
    var originals = {};
    readRows_(dataTab_(ss, '_VendorAnswers'), 6).forEach(function (r) { if (String(r[0]) === vendorId) originals[String(r[2])] = { answer: String(r[3]), comment: String(r[4]) }; });
    var checked = validateEdits_(edits, originals);
    if (checked.error) throw apiError_(checked.error.code, checked.error.message);
    var reason = '';
    if (checked.needsReason) { var why = validateReason_(rawReason, 5); if (!why.text) throw apiError_(why.code, why.message); reason = why.text; }
    var now = new Date().toISOString(), touched = {};
    checked.changes.forEach(function (c) { touched[c.id] = c; });
    var kept = readRows_(dataTab_(ss, '_VendorEdits'), 8).filter(function (r) { return !(String(r[0]) === vendorId && touched[String(r[1])]); }).map(function (r) { return r.map(String); });
    checked.changes.forEach(function (c) { if (!c.restore) kept.push([vendorId, c.id, c.answer, c.comment, reason, user.email, now, originals[c.id].answer].map(String)); });
    writeDataTab_(ss, '_VendorEdits', DATA_HEADERS._VendorEdits, kept);
    var mine = kept.filter(function (r) { return String(r[0]) === vendorId; }), eff = effectiveAnswers_(originals, mine);
    var pub = groupPublication_(readRows_(dataTab_(ss, '_Publication'), 5)), reqInfo = {};
    readRows_(dataTab_(ss, '_Publication'), 7).forEach(function (r) { reqInfo[String(r[1])] = { desire: String(r[5]), kind: String(r[6]) }; });
    var v = { vendorId: vendorId, name: String(st[1]), respondent: String(st[2]) }, name = editedTabName_(v.name, vendorId), hashes = safeParse_(row[9]);
    if (mine.length) {
      var spec = buildEditedSpec_(v, pub, reqInfo, eff);
      try { writeSpec_(ss, spec); hashes['#' + spec.name] = sha_(JSON.stringify(spec)); }
      catch (e) { audit_(user.email, 'edited-tab', String(e && e.message || e).slice(0, 200), 'failed'); }   // the visible tab is a convenience: the corrections are already stored
    } else {
      var old = ss.getSheetByName(name);
      if (old && ss.getSheets().length > 1) ss.deleteSheet(old);
      delete hashes['#' + name];
    }
    writeText_(index.getRange(at[0], 10, 1, 1), [[JSON.stringify(hashes)]]);
    audit_(user.email, 'edit-vendor-answers', projectId + ' ' + vendorId + ' x' + checked.changes.length, reason.slice(0, 200) || 'restore');
    return { corrected: Object.keys(eff.edits).length - eff.outdated.length, outdated: eff.outdated.length };
  } finally { lock.releaseLock(); }
}
