/* Staff sign-in: TopMed email on the Staff sheet + one shared password. Sessions are signed tokens (HMAC), no server storage. */
var TOKEN_TTL_MS = 14 * 3600 * 1000;   // one working day
var MAX_FAILS = 5, LOCK_SECONDS = 900;

function toHex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join(''); }
function hashPassword_(salt, pw) { return toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pw, Utilities.Charset.UTF_8)); }
function safeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function sign_(payload) {
  var body = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  return body + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, prop_('TOKEN_SECRET')));
}
function openToken_(token) {
  if (typeof token !== 'string' || token.length > 2000) return null;
  var parts = token.split('.');
  if (parts.length !== 2) return null;
  var expect = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], prop_('TOKEN_SECRET')));
  if (!safeEqual_(parts[1], expect)) return null;
  try {
    var p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
    return p.x > Date.now() ? p : null;
  } catch (err) { return null; }
}
function verify_(token) { var p = openToken_(token); return p && !p.k ? { email: p.e, name: p.n } : null; }          // staff tokens have no "k"
function verifyVendor_(token) { var p = openToken_(token); return p && p.k === 'v' ? { vendorId: p.v, name: p.n, respondent: p.r } : null; }
function requireVendor_(token) {
  var v = verifyVendor_(token);
  if (!v) throw apiError_('E-AUTH-01', 'Your session has ended. Sign in again. Your answers are safe on this device.');
  return v;
}
function requireStaff_(token) {
  var u = verify_(token);
  if (!u) throw apiError_('E-AUTH-01', 'Your session has ended. Sign in again. Your work is safe on this device.');
  return u;
}
/** Admin-only actions (reopening an approved review). The role is read from the Staff tab every time, so removing someone's "admin" takes effect at once. */
function requireAdmin_(token) {
  var u = requireStaff_(token), s = lookupStaff_(u.email);
  if (!s) throw apiError_('E-AUTH-01', 'Your session has ended. Sign in again. Your work is safe on this device.');
  if (s.role !== 'admin') { audit_(u.email, 'admin-only', '', 'refused'); throw apiError_('E-AUTH-05', 'Only an admin can do this. Ask an admin to do it, or to mark you as admin in the Staff tab.'); }
  return u;
}
function lookupStaff_(email) {
  var domain = '@' + (prop_('ALLOWED_DOMAIN') || 'topmed.org');
  if (email.slice(-domain.length) !== domain) return null;
  var sh = sheet_('Staff');
  if (sh.getLastRow() < 2) return null;
  if (!String(sh.getRange(1, 4).getValue())) writeText_(sh.getRange(1, 4), [['role']]);     // older installs: add the new "role" header
  var rows = readRows_(sh, 4), role = staffRole_(rows, email);
  if (!role) return null;
  var me = rows.filter(function (r) { return String(r[0]).trim().toLowerCase() === email; })[0];
  return { name: String(me[1] || email), role: role };
}
function loginStaff_(rawEmail, password) {
  var email = String(rawEmail || '').trim().toLowerCase().slice(0, 200);
  var cache = CacheService.getScriptCache(), key = 'fail:' + email, fails = Number(cache.get(key) || 0);
  if (fails >= MAX_FAILS) { audit_(email, 'login', '', 'locked'); throw apiError_('E-AUTH-03', 'Too many attempts. Wait 15 minutes and try again.'); }
  var staff = lookupStaff_(email);
  var okPw = safeEqual_(hashPassword_(prop_('PW_SALT') || '', String(password || '')), prop_('PW_HASH') || '-');
  if (!staff || !okPw) {            // same answer for "unknown email" and "wrong password"
    cache.put(key, String(fails + 1), LOCK_SECONDS);
    audit_(email, 'login', '', 'failed');
    throw apiError_('E-AUTH-02', 'The email or password is not correct.');
  }
  cache.remove(key);
  var exp = Date.now() + TOKEN_TTL_MS;
  audit_(email, 'login', '', 'ok');
  return { token: sign_({ e: email, n: staff.name, x: exp }), email: email, name: staff.name, role: staff.role, expiresAt: new Date(exp).toISOString() };
}
