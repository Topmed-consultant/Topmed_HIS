/* Run setup() ONCE from the Apps Script editor (see docs/BACKEND_SETUP.md).
 * 1) Put the shared staff password below, 2) Run > setup, 3) put the placeholder back and save. */
var STAFF_PASSWORD = 'CHANGE-ME-BEFORE-RUNNING';
var ALLOWED_DOMAIN = 'topmed.org';

function setup() {
  if (STAFF_PASSWORD === 'CHANGE-ME-BEFORE-RUNNING' || STAFF_PASSWORD.length < 10) throw new Error('Choose a staff password of at least 10 characters first.');
  var props = PropertiesService.getScriptProperties();
  var salt = Utilities.getUuid();
  props.setProperties({
    SHEET_ID: SpreadsheetApp.getActiveSpreadsheet().getId(),
    PW_SALT: salt, PW_HASH: hashPassword_(salt, STAFF_PASSWORD),
    TOKEN_SECRET: Utilities.getUuid() + Utilities.getUuid(), ALLOWED_DOMAIN: ALLOWED_DOMAIN
  });
  ensureFolder_();
  Object.keys(SHEETS).forEach(function (n) { sheet_(n); });
  var me = Session.getActiveUser().getEmail();
  if (me && me.toLowerCase().slice(-(ALLOWED_DOMAIN.length + 1)) === '@' + ALLOWED_DOMAIN && sheet_('Staff').getLastRow() < 2)
    appendRows_(sheet_('Staff'), [[me.toLowerCase(), me, 'TRUE', 'admin']]);
  Logger.log('Setup done. Now add the staff emails to the "Staff" sheet, then deploy as a web app.');
}
/** Signs every staff member out (use if a device is lost). */
function signEveryoneOut() { PropertiesService.getScriptProperties().setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid()); }
/** Changes the shared password: edit STAFF_PASSWORD above, run this, restore the placeholder. Also signs everyone out. */
function changePassword() {
  if (STAFF_PASSWORD === 'CHANGE-ME-BEFORE-RUNNING' || STAFF_PASSWORD.length < 10) throw new Error('Choose a staff password of at least 10 characters first.');
  var salt = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperties({ PW_SALT: salt, PW_HASH: hashPassword_(salt, STAFF_PASSWORD) });
  signEveryoneOut();
}

/** Creates (once) the Drive folder that holds one Google Sheet per hospital. Share THIS folder with the team. */
function ensureFolder_() {
  var id = prop_('FOLDER_ID');
  if (id) { try { DriveApp.getFolderById(id); return id; } catch (e) { /* folder was deleted: make a new one */ } }
  var f = DriveApp.createFolder('TopMed HIS - Hospitals');
  PropertiesService.getScriptProperties().setProperty('FOLDER_ID', f.getId());
  return f.getId();
}
/** For installations created before "one sheet per hospital": run ONCE. Keeps the old tabs as "OLD ..." and creates the hospitals folder. */
function migrateToPerHospital() {
  ensureFolder_();
  var ss = ss_();
  ['Interviews', 'Requirements'].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && !ss.getSheetByName('OLD ' + n)) sh.setName('OLD ' + n);
  });
  var pr = ss.getSheetByName('Projects');
  if (pr && String(pr.getRange(1, 3).getValue()) !== 'spreadsheetId' && !ss.getSheetByName('OLD Projects')) pr.setName('OLD Projects');
  sheet_('Projects');
  Logger.log('Done. Share the Drive folder "TopMed HIS - Hospitals" with the team, then Deploy > New version.');
}

/** Fills in missing vendor ids / access codes. Type the vendor names in column B of the "Vendors" tab first, then run this. */
function generateVendorCodes() {
  var sh = sheet_('Vendors'), n = sh.getLastRow();
  if (n < 2) { Logger.log('Type the vendor names in column B of the Vendors tab first.'); return; }
  var rows = sh.getRange(2, 1, n - 1, 4).getValues();
  rows.forEach(function (r, i) {
    if (!String(r[1]).trim()) return;
    if (!r[0]) r[0] = 'V' + ('0' + (i + 1)).slice(-2);
    if (!r[2]) r[2] = randomCode_();
    if (!r[3]) r[3] = 'TRUE';
  });
  writeText_(sh.getRange(2, 1, n - 1, 4), rows.map(function (r) { return r.map(String); }));
}

/** Removes the archived tabs "OLD Projects", "OLD Interviews", "OLD Requirements" left by migrateToPerHospital. Nothing else is touched. */
function removeOldTabs() {
  var ss = ss_(), removed = [];
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (/^OLD (Projects|Interviews|Requirements)/.test(n) && ss.getSheets().length > 1) { ss.deleteSheet(sh); removed.push(n); }
  });
  Logger.log(removed.length ? 'Removed: ' + removed.join(', ') : 'There were no OLD tabs to remove.');
}
