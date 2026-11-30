/* Web app entry points. The browser sends JSON as text/plain (a "simple" request, so no CORS preflight). */
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function fail_(code, message) { return json_({ ok: false, code: code, message: message }); }

function doGet() { return json_({ ok: true, service: 'topmed-his', version: 1 }); }   // health check only, returns no data

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length > LIMITS.body) return fail_('E-SRV-02', 'The request is too large.');
    var req = JSON.parse(raw);
    switch (req.action) {
      case 'login': return json_({ ok: true, user: loginStaff_(req.email, req.password) });
      case 'ping': requireStaff_(req.token); return json_({ ok: true, serverTime: new Date().toISOString() });
      case 'syncProject': return json_(Object.assign({ ok: true }, syncProject_(requireStaff_(req.token), req.project, req.view, req.viewSame === true)));
      case 'publish': return json_(Object.assign({ ok: true }, publish_(requireStaff_(req.token), String(req.projectId || ''), req.publication, req.vendors)));
      case 'reopenReview': return json_(Object.assign({ ok: true }, reopenReview_(requireAdmin_(req.token), String(req.projectId || ''), req.reason)));
      case 'reopenInterview': return json_(Object.assign({ ok: true }, reopenInterview_(requireAdmin_(req.token), String(req.projectId || ''), req.reason)));
      case 'editVendorAnswers': return json_(Object.assign({ ok: true }, editVendorAnswers_(requireStaff_(req.token), String(req.projectId || ''), String(req.vendorId || ''), req.edits, req.reason)));
      case 'markVendorReviewed': return json_(Object.assign({ ok: true }, markVendorReviewed_(requireStaff_(req.token), String(req.projectId || ''), String(req.vendorId || ''), req.reviewed !== false)));
      case 'unpublish': return json_(Object.assign({ ok: true }, unpublish_(requireStaff_(req.token), String(req.projectId || ''))));
      case 'setAccess': return json_(Object.assign({ ok: true }, setAccess_(requireStaff_(req.token), String(req.projectId || ''), String(req.vendorId || ''), String(req.state || ''))));
      case 'getControl': requireStaff_(req.token); return json_(Object.assign({ ok: true }, controlOverview_()));
      case 'reopenVendor': return json_(Object.assign({ ok: true }, reopenVendor_(requireStaff_(req.token), String(req.projectId || ''), String(req.vendorId || ''))));
      case 'deleteProject': return json_(Object.assign({ ok: true }, deleteProject_(requireStaff_(req.token), String(req.projectId || ''))));
      case 'refreshResponses': return json_(Object.assign({ ok: true }, refreshResponses_(requireStaff_(req.token), String(req.projectId || ''))));
      case 'getResults': requireStaff_(req.token); return json_(Object.assign({ ok: true }, getResults_(String(req.projectId || ''))));
      case 'writeTabs': return json_(Object.assign({ ok: true }, writeTabs_(requireStaff_(req.token), String(req.projectId || ''), req.view)));
      case 'backupNow': return json_(Object.assign({ ok: true }, backupOnDemand_(requireStaff_(req.token))));
      case 'getCatalog': requireStaff_(req.token); return json_(Object.assign({ ok: true }, getCatalog_(String(req.ifVersion || ''))));
      case 'listProjects': requireStaff_(req.token); return json_(Object.assign({ ok: true }, listProjects_()));
      case 'getProject': requireStaff_(req.token); return json_(Object.assign({ ok: true }, getProject_(String(req.projectId || ''))));
      case 'addVendor': return json_(Object.assign({ ok: true }, addVendor_(requireStaff_(req.token), req.name)));
      case 'setVendorActive': return json_(Object.assign({ ok: true }, setVendorActive_(requireStaff_(req.token), String(req.vendorId || ''), req.active === true)));
      case 'vendorLogin': return json_(Object.assign({ ok: true }, loginVendor_(req.code, req.respondent)));
      case 'vendorPoll': return json_(Object.assign({ ok: true }, vendorPoll_(requireVendor_(req.token))));
      case 'vendorHospitals': return json_(Object.assign({ ok: true }, vendorHospitals_(requireVendor_(req.token))));
      case 'vendorRequest': return json_(Object.assign({ ok: true }, vendorRequest_(requireVendor_(req.token), req.code)));
      case 'vendorSave': return json_(Object.assign({ ok: true }, vendorSave_(requireVendor_(req.token), req, false)));
      case 'vendorSubmit': return json_(Object.assign({ ok: true }, vendorSave_(requireVendor_(req.token), req, true)));
      default: return fail_('E-SRV-05', 'Unknown request.');
    }
  } catch (err) {
    if (err && err.apiCode) return fail_(err.apiCode, err.message);
    console.error(err);
    return fail_('E-SRV-01', 'Unexpected server error. Your work is safe on your device. Try again.');
  }
}
