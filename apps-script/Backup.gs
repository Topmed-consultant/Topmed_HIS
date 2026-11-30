/* Backup on demand: a copy of the master workbook, plus a copy of every hospital workbook that changed since the last complete backup.
 * Copies go to the Drive folder "TopMed HIS - Backups" and are deleted after 30 days. */
var BACKUP_BUDGET_MS = 270000;     // Apps Script stops a run at 6 minutes: leave the rest for the next run

function ensureBackupFolder_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('BACKUP_FOLDER_ID');
  if (id) { try { DriveApp.getFolderById(id); return id; } catch (e) { /* deleted: make a new one */ } }
  var f = DriveApp.createFolder('TopMed HIS - Backups');
  props.setProperty('BACKUP_FOLDER_ID', f.getId());
  return f.getId();
}

function runBackup_() {
  var started = Date.now(), now = new Date(), folder = DriveApp.getFolderById(ensureBackupFolder_());
  var props = PropertiesService.getScriptProperties(), last = Number(props.getProperty('LAST_BACKUP_MS') || 0), files = 0, failed = [], skipped = 0;
  function copy(file) { file.makeCopy(backupFileName_(file.getName(), now), folder); files++; }

  copy(DriveApp.getFileById(prop_('SHEET_ID')));                                       // the master, every time
  readRows_(sheet_('Projects'), SHEETS.Projects.length).forEach(function (r) {
    if (Date.now() - started > BACKUP_BUDGET_MS) { skipped++; return; }
    try { var f = DriveApp.getFileById(String(r[2])); if (f.getLastUpdated().getTime() > last) copy(f); }
    catch (e) { failed.push(String(r[1]) + ': ' + String(e && e.message || e).slice(0, 80)); }
  });

  var removed = 0, it = folder.getFiles();
  while (it.hasNext()) {
    var old = it.next();
    if (isExpiredBackup_(old.getDateCreated().getTime(), Date.now(), BACKUP_KEEP_DAYS)) { old.setTrashed(true); removed++; }
  }
  var complete = failed.length === 0 && skipped === 0, state = { LAST_BACKUP_AT: now.toISOString(), LAST_BACKUP_INFO: JSON.stringify({ files: files, removed: removed, failed: failed.length, skipped: skipped, details: failed.slice(0, 5) }) };
  if (complete) state.LAST_BACKUP_MS = String(started);                                // only a COMPLETE run moves the "since" mark, so anything missed is retried
  props.setProperties(state);
  audit_('system', 'backup', files + ' copied, ' + removed + ' old removed, ' + failed.length + ' failed, ' + skipped + ' skipped', complete ? 'ok' : 'partial');
  return { files: files, removed: removed, failed: failed.length, skipped: skipped };
}

/** Backup on demand: the "Back up now" button on the Control page. One run at a time. */
function backupOnDemand_(user) {
  var lock = lockOrFail_();
  try {
    var r;
    try { r = runBackup_(); }
    catch (e) {                                                     // shown on the Control page, and the button reports E-BAK-01
      var msg = String(e && e.message || e).slice(0, 200);
      PropertiesService.getScriptProperties().setProperties({ LAST_BACKUP_AT: new Date().toISOString(), LAST_BACKUP_INFO: JSON.stringify({ error: msg }) });
      try { audit_(user.email, 'backup-now', msg, 'failed'); } catch (e2) { /* the audit tab itself is the problem */ }
      throw apiError_('E-BAK-01', 'The backup could not finish (' + msg + '). Nothing was changed. Try again.');
    }
    audit_(user.email, 'backup-now', r.files + ' copied', r.failed || r.skipped ? 'partial' : 'ok');
    return r;
  } finally { lock.releaseLock(); }
}
/** Run from the editor any time to back up right now. */
function backupNow() { Logger.log(JSON.stringify(runBackup_())); }
/** Run ONCE if an older version installed the nightly trigger: it is no longer used. */
function removeDailyBackup() { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyBackup') ScriptApp.deleteTrigger(t); }); }
/** Kept so an old nightly trigger does nothing instead of failing. */
function dailyBackup() { /* backups are on demand now */ }
