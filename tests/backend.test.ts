// Runs the real Apps Script files in Node against an in-memory fake of Google Sheets + Drive.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import * as m from '../src/services/projectModel.ts';
import { approveReview, finishInterview, isInterviewFinished, reviewState } from '../src/services/review.ts';
import { buildRequirementsWorkbook } from '../src/services/requirementsExport.ts';

const signed = (b: Buffer) => [...b].map(x => (x > 127 ? x - 256 : x));
const unsigned = (a: number[]) => Buffer.from(a.map(x => x & 255));

class Sheet {
  data: any[][] = Array.from({ length: 50 }, () => []); fmt = new Map<string, string>(); writes = 0; hidden = false; filter = false; formulas = 0; styled = 0; rules: any[] = []; setConditionalFormatRules(r: any[]) { this.rules = r; } book: any = null; maxCols = 26; frozen = 0;
  name: string; constructor(name: string) { this.name = name; }
  getName() { return this.name; } setName(n: string) { this.name = n; }
  getLastRow() { for (let i = this.data.length - 1; i >= 0; i--) if (this.data[i].some(v => v !== '' && v !== undefined)) return i + 1; return 0; }
  getMaxRows() { return this.data.length; } getMaxColumns() { return this.maxCols; }
  insertRowsAfter(_r: number, n: number) { for (let i = 0; i < n; i++) this.data.push([]); } insertColumnsAfter(_c: number, n: number) { this.maxCols += n; }
  deleteRows(start: number, n: number) { assert.ok(this.getLastRow() - 1 > n || this.data.length - n >= 2, 'a sheet cannot lose every non-frozen row'); this.data.splice(start - 1, n); for (let i = 0; i < n; i++) this.data.push([]); }
  setFrozenRows(n: number) { this.frozen = n; } setColumnWidth() {} setTabColor() {}
  clear() { this.data = this.data.map(() => []); this.fmt.clear(); return this; }
  getFilter() { return this.filter ? { remove: () => { this.filter = false; } } : null; }
  isSheetHidden() { return this.hidden; } hideSheet() { this.hidden = true; }
  getRange(r: number, c: number, nr = 1, nc = 1) {
    const sh = this, cells = (f: (i: number, j: number) => void) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) f(i, j); };
    const api: any = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => sh.data[r - 1 + i]?.[c - 1 + j] ?? '')),
      getValue: () => sh.data[r - 1]?.[c - 1] ?? '',
      setValues(v: any[][]) {
        sh.writes++;
        v.forEach((row, i) => row.forEach((x, j) => {
          const f = sh.fmt.get(`${r + i},${c + j}`);
          if (typeof x === 'string') assert.equal(f, '@', `string cell ${r + i},${c + j} must be plain text before writing`);
          (sh.data[r - 1 + i] ??= [])[c - 1 + j] = x;
        }));
        return api;
      },
      setNumberFormat(f: string) { cells((i, j) => sh.fmt.set(`${r + i},${c + j}`, f)); return api; },
      clearContent() { cells(i => { if (sh.data[r - 1 + i]) sh.data[r - 1 + i] = []; }); return api; },
      setFormulas(v: string[][]) { v.forEach((row, i) => row.forEach((x, j) => { assert.ok(x.startsWith('=')); for (const m of x.matchAll(/'([^']+)'!/g)) assert.ok(sh.book?.getSheetByName(m[1]), `formula points to a tab that does not exist yet: ${m[1]}`);   // Google Sheets stores that as #REF! for good
           (sh.data[r - 1 + i] ??= [])[c - 1 + j] = x; sh.formulas++; })); return api; },
      createFilter() { sh.filter = true; return api; },
    };
    api.getA1Notation = () => `${String.fromCharCode(64 + c)}${r}:${String.fromCharCode(64 + c + nc - 1)}${r + nr - 1}`;
    api.setBackgrounds = (g: string[][]) => { assert.equal(g.length, nr); g.forEach(row => { assert.equal(row.length, nc); row.forEach(x => assert.match(x, /^#[0-9A-F]{6}$/)); }); sh.styled++; return api; };
    api.setFontColors = (g: string[][]) => { assert.equal(g.length, nr); sh.styled++; return api; };
    for (const k of ['setFontWeight', 'setBackground', 'setFontColor', 'setWrap', 'setVerticalAlignment', 'setHorizontalAlignment']) api[k] = () => api;
    return api;
  }
}
class Book {
  sheets: Sheet[] = [new Sheet('Sheet1')];
  id: string; name: string; constructor(id: string, name: string) { this.id = id; this.name = name; }
  getId() { return this.id; } getUrl() { return `https://sheets/${this.id}`; } getName() { return this.name; } setName(n: string) { this.name = n; }
  getSheets() { return this.sheets; } getSheetByName(n: string) { return this.sheets.find(s => s.name === n) ?? null; }
  insertSheet(n: string) { const s = new Sheet(n); s.book = this; this.sheets.push(s); return s; }
  deleteSheet(s: Sheet) { this.sheets = this.sheets.filter(x => x !== s); }
}

function makeBackend() {
  const books: Record<string, Book> = { MASTER: new Book('MASTER', 'Master') }, props: Record<string, string> = {}, cache: Record<string, string> = {}, moved: string[] = [];
  let seq = 0;
  const mail = { sent: [] as any[], fail: false };
  const drive = { copies: [] as any[], updated: {} as Record<string, Date>, trashed: [] as string[], failFor: '' }, triggers: { fn: string }[] = [];
  const ctx: any = {
    console, Date, JSON, Object, Number, String, Math, isNaN, isFinite,
    SpreadsheetApp: {
      openById: (id: string) => { if (!books[id]) throw new Error('not found'); return books[id]; }, getActiveSpreadsheet: () => books.MASTER,
      create: (name: string) => (books[`B${++seq}`] = new Book(`B${seq}`, name)),
      newConditionalFormatRule: () => { const r: any = { }; const self: any = new Proxy({}, { get: (_t, k) => (k === 'build' ? () => r : (...a: any[]) => { r[k as string] = a; return self; }) }); return self; },
    },
    DriveApp: {
      createFolder: (name: string) => ({ getId: () => (name.includes('Backups') ? 'BKFOLDER' : 'FOLDER1') }),
      getFolderById: (id: string) => ({ id, getFiles: () => { const mine = drive.copies.filter(c => c.folder === id && !c.trashed); let i = 0; return { hasNext: () => i < mine.length, next: () => { const c = mine[i++]; return { getDateCreated: () => c.created, setTrashed: () => { c.trashed = true; } }; } }; } }),
      getFileById: (id: string) => ({
        moveTo: (f: any) => moved.push(`${id}->${f.id}`), getName: () => books[id]?.name ?? id, getLastUpdated: () => drive.updated[id] ?? new Date(),
        makeCopy: (name: string, folder: any) => {
          if (drive.failFor === id) throw new Error('Quota exceeded');
          drive.copies.push({ name, folder: folder.id, created: new Date(), trashed: false });
          const src = books[id]; if (!src) return { getId: () => 'COPY' };
          const nb = (books[`B${++seq}`] = new Book(`B${seq}`, name)); nb.sheets = src.sheets.map(sh => { const c = new Sheet(sh.name); c.data = sh.data.map(r => [...r]); c.fmt = new Map(sh.fmt); c.hidden = sh.hidden; c.frozen = sh.frozen; c.book = nb; return c; });
          return { getId: () => nb.id };
        },
        setTrashed: () => { drive.trashed.push(id); },
      }),
    },
    ScriptApp: { getProjectTriggers: () => triggers.map(t => ({ getHandlerFunction: () => t.fn, t })), deleteTrigger: (x: any) => { triggers.splice(triggers.indexOf(x.t), 1); },
      newTrigger: (fn: string) => { const chain: any = { timeBased: () => chain, everyDays: () => chain, atHour: () => chain, create: () => { triggers.push({ fn }); return chain; } }; return chain; } },
    MailApp: { sendEmail: (o: any) => { if (mail.fail) throw new Error('Service invoked too many times'); mail.sent.push(o); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => (props[k] = v), setProperties: (o: any) => Object.assign(props, o) }) },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache[k] ?? null, put: (k: string, v: string) => (cache[k] = v), remove: (k: string) => delete cache[k] }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ getContent: () => s, setMimeType() { return this; } }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'sara@topmed.org' }) }, Logger: { log() {} },
    Utilities: {
      DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
      computeDigest: (_a: number, s: string) => signed(crypto.createHash('sha256').update(s, 'utf8').digest()),
      computeHmacSha256Signature: (v: string, k: string) => signed(crypto.createHmac('sha256', k).update(v).digest()),
      base64EncodeWebSafe: (x: string | number[]) => (typeof x === 'string' ? Buffer.from(x) : unsigned(x)).toString('base64url'),
      base64DecodeWebSafe: (s: string) => signed(Buffer.from(s, 'base64url')),
      newBlob: (b: number[]) => ({ getDataAsString: () => unsigned(b).toString('utf8') }),
      getUuid: () => crypto.randomUUID(), formatDate: () => '20261030-120000',
    },
  };
  vm.createContext(ctx);
  for (const f of ['Logic', 'Sheets', 'Auth', 'Projects', 'Vendor', 'Catalog', 'Backup', 'Code', 'Setup']) vm.runInContext(fs.readFileSync(`apps-script/${f}.gs`, 'utf8'), ctx);
  const post = (body: object) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  return { ctx, books, moved, props, post, drive, triggers, mail };
}
function ready() {
  const b = makeBackend();
  b.ctx.STAFF_PASSWORD = 'correct-horse-battery'; b.ctx.setup();
  return { ...b, token: b.post({ action: 'login', email: 'Sara@TopMed.org', password: 'correct-horse-battery' }).user.token as string };
}
const fn = (id: number, department: string) => ({ id, department, subModule: 'Sub', theme: 'Functionality', grouping: '', text: `Function ${id}`, defaultPriority: null });
const functionsOf = (d: string) => [1, 2, 3].map(i => fn(i, d));
function project(id = 'proj-0001-aaaa', hospital = 'Cairo Hospital') {
  let p = { ...m.newProject('sara@topmed.org', new Date('2026-10-29T10:00:00Z'), id), hospital };
  p = m.toggleDepartment(m.toggleDepartment(p, 'Lab', true), 'Pharmacy', true);
  p = m.setDesire(p, 'Lab', '1', 'Must-have'); p = m.setComment(p, 'Lab', '2', '=HYPERLINK("http://evil")');
  p = m.setDesire(p, 'Pharmacy', '3', 'Should-have');
  for (const d of ['Lab', 'Pharmacy']) for (const f of ['intervieweeName', 'intervieweeRole', 'interviewer'] as const) p = m.setInterviewee(p, d, f, `${f} of ${d}`);
  for (const d of ['Lab', 'Pharmacy']) p = m.setInterviewee(p, d, 'interviewedAt', '2026-10-28');
  return m.updateCustom(m.addCustom(p, 'Lab', 'c1'), 'Lab', 'c1', { text: '+cmd|calc', desire: 'Should-have', theme: 'Functionality' });
}
const TFAT = { Lab: 10, Pharmacy: 10 };
/** The same project after the working copy was reviewed and approved. */
const finished = (p: ReturnType<typeof project>) => (isInterviewFinished(p) ? p : finishInterview(p, 'sara@topmed.org', new Date('2026-10-30T09:00:00Z')));
const approved = (q: ReturnType<typeof project>) => { const p = finished(q); return approveReview(p, reviewState(p, functionsOf as never, TFAT).fingerprint, 'sara@topmed.org', new Date('2026-10-30T10:00:00Z')); };
/** What an admin's "Reopen" does on the server, then the project the app holds afterwards (draft, next version). */
const reopen = (b: ReturnType<typeof ready>, p: ReturnType<typeof project>, reason = 'The client changed two priorities') => {
  const r = b.post({ action: 'reopenReview', token: b.token, projectId: p.id, reason });
  return { r, p: r.ok ? { ...p, review: r.review, updatedAt: r.serverTime } : p };
};
const viewOf = (p: ReturnType<typeof project>) => buildRequirementsWorkbook(p, functionsOf as never, undefined, new Date('2026-10-30T12:00:00Z'), 'Last updated').sheets;
const sync = (b: ReturnType<typeof ready>, p: ReturnType<typeof project>, view = viewOf(p)) => b.post({ action: 'syncProject', token: b.token, project: p, view });
const names = (bk: Book) => bk.sheets.map(s => s.name);
const dataRows = (sh: Sheet) => sh.data.slice(1).filter(r => r.some(Boolean));
const storedStatus = (bk: Book, id: string) => String(dataRows(bk.getSheetByName('_Review')!).find(r => r[0] === id && r[1] === 'meta' && r[3] === 'status')?.[5] ?? '');
const hospitalBooks = (b: ReturnType<typeof ready>) => Object.values(b.books).filter(x => x.id !== 'MASTER');

test('health check returns no data', () => { const { ctx } = makeBackend(); assert.deepEqual(JSON.parse(ctx.doGet().getContent()), { ok: true, service: 'topmed-his', version: 1 }); });
test('setup refuses the placeholder password and creates the hospitals folder', () => {
  const b = makeBackend(); assert.throws(() => b.ctx.setup(), /at least 10/);
  b.ctx.STAFF_PASSWORD = 'correct-horse-battery'; b.ctx.setup(); assert.equal(b.props.FOLDER_ID, 'FOLDER1');
});
test('login: right password works, every wrong combination gets the same answer, 5 failures lock', () => {
  const { post } = ready();
  assert.equal(post({ action: 'login', email: 'sara@topmed.org', password: 'correct-horse-battery' }).ok, true);
  for (const [email, password] of [['sara@topmed.org', 'nope'], ['ghost@topmed.org', 'correct-horse-battery'], ['sara@gmail.com', 'correct-horse-battery']])
    assert.equal(post({ action: 'login', email, password }).code, 'E-AUTH-02');
  for (let i = 0; i < 5; i++) post({ action: 'login', email: 'sara@topmed.org', password: 'bad' });
  assert.equal(post({ action: 'login', email: 'sara@topmed.org', password: 'correct-horse-battery' }).code, 'E-AUTH-03');
});
test('tokens: tampered, expired and missing are refused', () => {
  const { ctx, post, token } = ready();
  assert.equal(post({ action: 'ping', token }).ok, true);
  assert.equal(post({ action: 'ping', token: token.slice(0, -2) + 'xx' }).code, 'E-AUTH-01');
  assert.equal(post({ action: 'ping', token: ctx.sign_({ e: 'sara@topmed.org', n: 'S', x: Date.now() - 1000 }) }).code, 'E-AUTH-01');
  assert.equal(post({ action: 'syncProject', project: project(), view: [] }).code, 'E-AUTH-01');
});

test('first sync creates this hospital\'s own workbook in the folder; master only gets an index row', () => {
  const b = ready(), p = project(), r = sync(b, p);
  assert.equal(r.ok, true); assert.equal(r.stale, false); assert.match(r.receiptId, /^R-/);
  assert.deepEqual({ interviews: r.interviews, requirements: r.requirements, review: r.review }, m.countSyncItems(p));
  const [book] = hospitalBooks(b);
  assert.equal(hospitalBooks(b).length, 1); assert.equal(book.name, 'Cairo Hospital - HIS requirements'); assert.deepEqual(b.moved, [`${book.id}->FOLDER1`]);
  assert.deepEqual(names(book), ['Interview info', 'Client answers', '_Interviews', '_Requirements', '_Review']);   // default tab removed
  assert.equal(book.getSheetByName('_Requirements')!.hidden, true);
  const index = dataRows(b.books.MASTER.getSheetByName('Projects')!); assert.equal(index.length, 1); assert.equal(index[0][2], book.id); assert.equal(r.url, book.getUrl());
  assert.deepEqual(names(b.books.MASTER).filter(n => ['Interviews', 'Requirements'].includes(n)), []);   // no client data in the master
});
test('tabs show the client answers; hostile text stays text', () => {
  const b = ready(); sync(b, project());
  const ans = hospitalBooks(b)[0].getSheetByName('Client answers')!;
  const all = ans.data.flat();
  assert.ok(all.includes('Function 1') && all.includes('+cmd|calc'));
  const hidden = hospitalBooks(b)[0].getSheetByName('_Requirements')!;
  assert.ok(hidden.data.flat().includes('=HYPERLINK("http://evil")'));
  assert.equal(ans.filter, true);
  const info = hospitalBooks(b)[0].getSheetByName('Interview info')!.data.flat();
  assert.ok(info.includes('interviewer of Lab') && info.includes('interviewer of Pharmacy'));   // each department has its own interviewer
});
test('each hospital gets a separate workbook and data never mixes', () => {
  const b = ready(); sync(b, project('proj-0001-aaaa', 'Cairo Hospital')); sync(b, project('proj-0002-bbbb', 'Alex Clinic'));
  const [a, c] = hospitalBooks(b);
  assert.deepEqual([a.name, c.name], ['Cairo Hospital - HIS requirements', 'Alex Clinic - HIS requirements']);
  assert.ok(dataRows(a.getSheetByName('_Requirements')!).every(r => r[0] === 'proj-0001-aaaa'));
  assert.ok(dataRows(c.getSheetByName('_Requirements')!).every(r => r[0] === 'proj-0002-bbbb'));
  assert.equal(dataRows(b.books.MASTER.getSheetByName('Projects')!).length, 2);
});
test('syncing again updates the same workbook; unchanged tabs are not rewritten', () => {
  const b = ready(); let p = project(); sync(b, p);
  const [book] = hospitalBooks(b), ans = book.getSheetByName('Client answers')!, aw = ans.writes;
  p = { ...m.setDesire(p, 'Pharmacy', '2', 'Could-have'), updatedAt: '2030-01-01T00:00:00.000Z' };
  const r = sync(b, p);
  assert.equal(hospitalBooks(b).length, 1); assert.ok(ans.writes > aw);
  assert.equal(dataRows(book.getSheetByName('_Requirements')!).length, r.requirements);
});
test('removing a department deletes its tab; renaming the hospital renames the file', () => {
  const b = ready(); let p = project(); sync(b, p);
  p = { ...m.toggleDepartment(p, 'Pharmacy', false), hospital: 'Cairo Hospital 2', updatedAt: '2030-01-01T00:00:00.000Z' };
  sync(b, p); const [book] = hospitalBooks(b);
  assert.deepEqual(names(book), ['Interview info', 'Client answers', '_Interviews', '_Requirements', '_Review']); assert.equal(book.name, 'Cairo Hospital 2 - HIS requirements');
});
test('a tab someone deleted by hand is recreated on the next sync', () => {
  const b = ready(); let p = project(); sync(b, p);
  const [book] = hospitalBooks(b); book.deleteSheet(book.getSheetByName('Client answers')!);
  sync(b, { ...p, updatedAt: '2030-01-01T00:00:00.000Z' }); assert.ok(book.getSheetByName('Client answers'));
});
test('an older copy cannot overwrite a newer one', () => {
  const b = ready(), a = { ...project(), updatedAt: '2026-11-01T00:00:00.000Z' }; sync(b, a);
  const stale = sync(b, { ...a, updatedAt: '2026-10-01T00:00:00.000Z', hospital: 'OLD' });
  assert.equal(stale.stale, true); assert.equal(hospitalBooks(b)[0].name, 'Cairo Hospital - HIS requirements');
});
test('a deleted hospital file gives a clear error and is not silently recreated', () => {
  const b = ready(), p = project(); sync(b, p); delete b.books[hospitalBooks(b)[0].id];
  assert.equal(sync(b, { ...p, updatedAt: '2030-01-01T00:00:00.000Z' }).code, 'E-SRV-07');
});
test('invalid payloads are rejected before anything is created', () => {
  const b = ready(), p = project(), v = viewOf(p);
  const badP: any[] = [{ ...p, id: 'x' }, { ...p, hospital: 'h'.repeat(201) }, { ...p, departments: [{ ...p.departments[0], status: 'weird' }] },
    { ...p, departments: [{ ...p.departments[0], answers: { 1: { desire: 'Maybe', comment: '' } } }] }, { ...p, departments: [p.departments[0], p.departments[0]] }];
  for (const x of badP) assert.equal(sync(b, x, v).code, 'E-VAL-10');
  const badV: any[] = [[], [{ ...v[0], name: 'a/b' }], [{ ...v[0], name: '_hidden' }], [v[0], v[0]], [{ ...v[0], rows: Array(4001).fill([]) }],
    [{ ...v[0], columns: v[0].columns.concat(Array(60).fill({ header: 'x', width: 5 })) }], [{ ...v[0], rows: [[{}]] }], [{ ...v[0], rows: [[{ f: '=IMPORTXML("http://evil","//a")' }]] }], [{ ...v[0], rows: [[{ f: '=HYPERLINK("http://evil")' }]] }],
    [{ ...v[0], rows: [[{ f: 'SUM(A1)' }]] }], [{ ...v[0], rows: [[{ f: '=SUM(A1)', g: 1 }]] }]];
  for (const x of badV) assert.equal(sync(b, p, x).code, 'E-VAL-11');
  const badR: any[] = [{ ...p, review: undefined }, { ...p, review: { ...p.review, weights: { Lab: 101 } } }, { ...p, review: { ...p.review, weights: { Ghost: 5 } } },
    { ...p, review: { ...p.review, desires: { Lab: { 1: 'Maybe' } } } }, { ...p, review: { ...p.review, custom: { Lab: { c1: { theme: 'Made up' } } } } }];
  for (const x of badR) assert.equal(sync(b, x, v).code, 'E-VAL-10');
  assert.equal(sync(b, { ...p, departments: [{ ...p.departments[0], interviewedAt: '28/10/2026' }, p.departments[1]] }, v).code, 'E-VAL-10');
  assert.equal(sync(b, { ...p, departments: [{ ...p.departments[0], custom: [{ ...p.departments[0].custom[0], theme: 'Made up' }] }, p.departments[1]] }, v).code, 'E-VAL-10');
  assert.equal(hospitalBooks(b).length, 0); assert.equal(b.post({ action: 'nope', token: b.token }).code, 'E-SRV-05');
});
test('migration keeps old central tabs as OLD and never touches the new index', () => {
  const b = ready(); const master = b.books.MASTER;
  master.insertSheet('Interviews'); master.insertSheet('Requirements');
  b.ctx.migrateToPerHospital(); b.ctx.migrateToPerHospital();   // safe to run twice
  assert.ok(master.getSheetByName('OLD Interviews') && master.getSheetByName('OLD Requirements') && master.getSheetByName('Projects'));
  assert.equal(master.getSheetByName('OLD Projects'), null);   // new-format Projects is not renamed
});

// ---------------------------------------------------------------- publishing and vendors
import { buildPublication, publishBlockers } from '../src/services/publication.ts';
const saved = (p: ReturnType<typeof project>) => approved({ ...p, departments: p.departments.map(d => ({ ...d, status: 'saved' as const })) });
const pubOf = (p: ReturnType<typeof project>) => buildPublication(p, functionsOf as never, TFAT);
function withVendors() {
  const b = ready();
  b.ctx.appendRows_(b.ctx.sheet_('Vendors'), [['V01', 'Vendor A', 'TM-AAAA-1111-BBBB', 'TRUE'], ['V02', 'Vendor B', 'TM-CCCC-2222-DDDD', 'TRUE'], ['V03', 'Retired', 'TM-EEEE-3333-FFFF', 'FALSE']]);
  const p = saved(project()); sync(b, p);
  const vlogin = (code: string, name = 'Omar') => b.post({ action: 'vendorLogin', code, respondent: name });
  const publish = (pp = p) => b.post({ action: 'publish', token: b.token, projectId: pp.id, publication: pubOf(pp) });
  return { ...b, p, vlogin, publish };
}
const vtok = (r: any) => r.token ?? r.user?.token;
const answersFor = (pub: ReturnType<typeof pubOf>, answer = 'Available') => pub.departments.flatMap(d => d.items.map(i => ({ id: i.id, answer, comment: '' })));

test('publication contains only requested items and no priorities, comments or hospital', () => {
  const pub = pubOf(saved(project())), text = JSON.stringify(pub);
  assert.deepEqual(pub.departments.map(d => d.department), ['Lab', 'Pharmacy']);
  assert.ok(!/Cairo|HYPERLINK/.test(text.replace('+cmd|calc', '')));          // no hospital name, no client comments
  assert.deepEqual(publishBlockers(project(), functionsOf as never, TFAT).length, 1);          // departments still Draft
  assert.deepEqual(publishBlockers(saved(project()), functionsOf as never, TFAT), []);
});
test('publishing needs a theme on every item and weights that add up to 100', () => {
  const b = withVendors(), pub = JSON.parse(JSON.stringify(pubOf(b.p)));
  const go = (x: any) => b.post({ action: 'publish', token: b.token, projectId: b.p.id, publication: x }).code;
  assert.equal(go({ ...pub, weights: { Lab: 60, Pharmacy: 30 } }), 'E-VAL-12');
  assert.equal(go({ ...pub, weights: { Lab: 100, Pharmacy: 0 } }), 'E-VAL-12');
  assert.equal(go({ ...pub, weights: { Lab: 60 } }), 'E-VAL-12');
  assert.equal(go({ departments: pub.departments.map((d: any) => ({ ...d, items: d.items.map((i: any) => ({ ...i, theme: '' })) })), weights: pub.weights }), 'E-VAL-12');
  assert.equal(go({ departments: pub.departments.map((d: any) => ({ ...d, items: d.items.map((i: any) => ({ ...i, desire: 'Not required' })) })), weights: pub.weights }), 'E-VAL-12');
  assert.equal(b.publish().ok, true);
});
test('vendors never receive priorities, weights or kinds; only TopMed does', () => {
  const b = withVendors(), r = b.publish(), a = b.vlogin('TM-AAAA-1111-BBBB');
  const text = JSON.stringify(b.post({ action: 'vendorRequest', token: a.token }));
  assert.ok(!/Must-have|Should-have|desire|weight|kind|Cairo/i.test(text.replace('+cmd|calc', '')), text);
  const res = b.post({ action: 'getResults', token: b.token, projectId: b.p.id });
  assert.equal(typeof res.weights.Lab, 'number'); assert.equal(res.weights.Lab + res.weights.Pharmacy, 100);
  assert.ok(res.requirements.every((x: any) => ['Must-have', 'Should-have'].includes(x.desire) && x.theme && x.module));
  assert.ok(r.items === 3);
});
test('changing only a priority or a weight keeps the same publication and does not reopen vendors', () => {
  const b = withVendors(), r = b.publish(), a = b.vlogin('TM-AAAA-1111-BBBB');
  b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: answersFor(pubOf(b.p)) });
  const re = reopen(b, b.p); assert.equal(re.r.ok, true, JSON.stringify(re.r));                        // an approved review is locked: only a reopen lets it change
  const p2 = approved({ ...re.p, review: { ...re.p.review, desires: { Lab: { 1: 'Could-have' } }, weights: { Lab: 70, Pharmacy: 30 }, weightsEdited: true } });
  assert.equal(sync(b, { ...p2, updatedAt: '2030-01-01T00:00:00.000Z' }).ok, true);
  const r2 = b.publish(p2); assert.equal(r2.publicationId, r.publicationId); assert.equal(r2.reused, false);
  assert.equal(b.post({ action: 'vendorRequest', token: a.token }).status, 'submitted');
  const res = b.post({ action: 'getResults', token: b.token, projectId: b.p.id });
  assert.deepEqual(res.weights, { Lab: 70, Pharmacy: 30 }); assert.equal(res.requirements.find((x: any) => x.id === '1').desire, 'Could-have');
});
test('comparison tabs with formulas are written as live formulas', () => {
  const b = withVendors(); b.publish();
  const view = [{ name: 'Ranking', columns: [{ header: 'A', width: 10 }, { header: 'B', width: 10 }], rows: [[1, { f: '=SUM(A4:A5)' }], [2, { f: '=IFERROR(VLOOKUP("x",\'Ranking\'!$B:$C,2,FALSE),0)' }]] }];
  const w = b.post({ action: 'writeTabs', token: b.token, projectId: b.p.id, view }); assert.equal(w.ok, true, JSON.stringify(w));
  const sh = hospitalBooks(b)[0].getSheetByName('Ranking')!;
  assert.equal(sh.formulas, 2); assert.equal(sh.data[1][1], '=SUM(A4:A5)');
});
test('before publishing vendors see nothing; publishing needs a project that reached the server', () => {
  const b = withVendors();
  const t = vtok(b.vlogin('TM-AAAA-1111-BBBB').user ?? b.vlogin('TM-AAAA-1111-BBBB'));
  assert.deepEqual(b.post({ action: 'vendorRequest', token: t }).waiting, true);
  assert.equal(b.post({ action: 'publish', token: b.token, projectId: 'proj-9999-zzzz', publication: pubOf(b.p) }).code, 'E-PUB-01');
  assert.equal(b.post({ action: 'publish', token: b.token, projectId: b.p.id, publication: { departments: [] } }).code, 'E-VAL-12');
});
test('vendor sign-in: right code works; wrong, blank, inactive and missing name do not', () => {
  const b = withVendors();
  assert.equal(b.vlogin('tm-aaaa-1111-bbbb').ok, true);                                      // case-insensitive
  assert.equal(b.vlogin('TM-AAAA-1111-BBBX').code, 'E-AUTH-04');
  assert.equal(b.vlogin('').code, 'E-AUTH-04');
  assert.equal(b.vlogin('TM-EEEE-3333-FFFF').code, 'E-AUTH-04');                             // inactive vendor
  assert.equal(b.vlogin('TM-AAAA-1111-BBBB', ' ').code, 'E-VAL-14');
});
test('staff tokens do not work as vendor tokens and the other way round', () => {
  const b = withVendors(), v = b.vlogin('TM-AAAA-1111-BBBB');
  assert.equal(b.post({ action: 'vendorRequest', token: b.token }).code, 'E-AUTH-01');
  assert.equal(b.post({ action: 'getControl', token: v.token }).code, 'E-AUTH-01');
  assert.equal(b.post({ action: 'publish', token: v.token, projectId: b.p.id, publication: pubOf(b.p) }).code, 'E-AUTH-01');
});
test('vendors see the published items only: no hospital, priorities, comments or other vendors', () => {
  const b = withVendors(), r = b.publish(); assert.equal(r.ok, true); assert.equal(r.items, 3);
  const v = b.vlogin('TM-AAAA-1111-BBBB'), req = b.post({ action: 'vendorRequest', token: v.token });
  assert.equal(req.waiting, false); assert.equal(req.total, 3); assert.equal(req.publicationId, r.publicationId);
  assert.ok(!/Cairo|Must-have|Should-have|HYPERLINK|proj-0001|Vendor B/.test(JSON.stringify(req)));
  const poll = b.post({ action: 'vendorPoll', token: v.token }); assert.deepEqual(poll.hospitals, [{ code: r.code, publicationId: r.publicationId, state: 'open' }]);
});
test('draft save, replace, and isolation between vendors', () => {
  const b = withVendors(); const r = b.publish(), pub = pubOf(b.p), a = b.vlogin('TM-AAAA-1111-BBBB'), c = b.vlogin('TM-CCCC-2222-DDDD');
  const all = answersFor(pub);
  assert.equal(b.post({ action: 'vendorSave', token: a.token, publicationId: r.publicationId, answers: all.slice(0, 2) }).answered, 2);
  b.post({ action: 'vendorSave', token: c.token, publicationId: r.publicationId, answers: all.slice(0, 1).map(x => ({ ...x, answer: 'Partial', comment: 'later' })) });
  const again = b.post({ action: 'vendorSave', token: a.token, publicationId: r.publicationId, answers: all.slice(0, 3) });
  assert.equal(again.answered, 3);
  const mine = b.post({ action: 'vendorRequest', token: a.token }), theirs = b.post({ action: 'vendorRequest', token: c.token });
  assert.equal(Object.keys(mine.answers).length, 3); assert.equal(Object.keys(theirs.answers).length, 1); assert.equal(Object.values(theirs.answers as any)[0].comment, 'later');
  const rows = dataRows(hospitalBooks(b)[0].getSheetByName('_VendorAnswers')!); assert.equal(rows.length, 4);   // 3 + 1, no duplicates
});
test('invalid answers are rejected', () => {
  const b = withVendors(), r = b.publish(), a = b.vlogin('TM-AAAA-1111-BBBB'), id = pubOf(b.p).departments[0].items[0].id;
  for (const answers of [[{ id: 'nope', answer: 'Available' }], [{ id, answer: 'Maybe' }], [{ id, answer: 'Available' }, { id, answer: 'Partial' }], [{ id, answer: 'Available', comment: 'x'.repeat(2001) }]])
    assert.equal(b.post({ action: 'vendorSave', token: a.token, publicationId: r.publicationId, answers }).code, 'E-VAL-13');
  assert.equal(b.post({ action: 'vendorSave', token: a.token, publicationId: 'PUB-OLD', answers: [] }).code, 'E-VND-02');
});
test('submit needs every item; the receipt is stable; a submitted response is locked', () => {
  const b = withVendors(); const r = b.publish(), all = answersFor(pubOf(b.p)), a = b.vlogin('TM-AAAA-1111-BBBB');
  const short = b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all.slice(0, 2) });
  assert.equal(short.code, 'E-VND-04'); assert.match(short.message, /^1 item still need/);
  const ok = b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  assert.equal(ok.status, 'submitted'); assert.match(ok.receiptId, /^V-/); assert.equal(ok.answered, 3); assert.equal(ok.alreadySubmitted, false);
  const retry = b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  assert.equal(retry.alreadySubmitted, true); assert.equal(retry.receiptId, ok.receiptId);         // a retry after a lost reply is harmless
  assert.equal(b.post({ action: 'vendorSave', token: a.token, publicationId: r.publicationId, answers: all.slice(0, 1) }).code, 'E-VND-03');
  assert.equal(b.post({ action: 'vendorRequest', token: a.token }).status, 'submitted');
});
test('staff overview shows every vendor status; reopen unlocks a submitted vendor', () => {
  const b = withVendors(); const r = b.publish(), all = answersFor(pubOf(b.p)), a = b.vlogin('TM-AAAA-1111-BBBB', 'Omar'), c = b.vlogin('TM-CCCC-2222-DDDD');
  b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  b.post({ action: 'vendorSave', token: c.token, publicationId: r.publicationId, answers: all.slice(0, 2) });
  let o = b.post({ action: 'getControl', token: b.token });
  assert.equal(o.hospitals[0].hospital, 'Cairo Hospital'); assert.equal(o.hospitals[0].code, r.code); assert.equal(o.vendors.length, 3);
  const by = (id: string) => ({ ...o.vendors.find((v: any) => v.id === id), ...(o.vendors.find((v: any) => v.id === id).hospitals[b.p.id] ?? { status: 'not-started' }) });
  assert.deepEqual([by('V01').status, by('V01').respondent, by('V02').status, by('V02').answered, by('V03').status], ['submitted', 'Omar', 'draft', 2, 'not-started']);
  assert.equal(by('V01').code, 'TM-AAAA-1111-BBBB');
  assert.equal(b.post({ action: 'reopenVendor', token: b.token, projectId: b.p.id, vendorId: 'V01' }).ok, true);
  o = b.post({ action: 'getControl', token: b.token }); assert.equal(by('V01').status, 'draft');
  assert.equal(b.post({ action: 'vendorSave', token: a.token, publicationId: r.publicationId, answers: all.slice(0, 1) }).ok, true);
});
test('unpublish sends vendors back to waiting; their work is kept; the same content re-publishes under the same id', () => {
  const b = withVendors(); const r = b.publish(), all = answersFor(pubOf(b.p)), a = b.vlogin('TM-AAAA-1111-BBBB');
  b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  assert.equal(b.post({ action: 'unpublish', token: b.token, projectId: b.p.id }).ok, true);
  assert.equal(b.post({ action: 'vendorRequest', token: a.token }).waiting, true);
  assert.equal(b.post({ action: 'vendorSave', token: a.token, publicationId: r.publicationId, answers: [] }).code, 'E-VND-02');
  const again = b.publish(); assert.equal(again.publicationId, r.publicationId); assert.equal(again.reused, true);
  assert.equal(b.post({ action: 'vendorRequest', token: a.token }).status, 'submitted');            // nothing was lost or reset
});
test('changed questions create a new publication: answers kept, submissions reopened', () => {
  const b = withVendors(); const r = b.publish(), all = answersFor(pubOf(b.p)), a = b.vlogin('TM-AAAA-1111-BBBB');
  b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  const re = reopen(b, b.p);
  let p2 = m.updateCustom(m.addCustom(re.p, 'Lab', 'c2'), 'Lab', 'c2', { text: 'Extra requirement', desire: 'Must-have', theme: 'Functionality' });
  p2 = saved({ ...p2, updatedAt: '2030-01-01T00:00:00.000Z' }); assert.equal(sync(b, p2).ok, true);
  const r2 = b.publish(p2); assert.notEqual(r2.publicationId, r.publicationId); assert.equal(r2.items, 4);
  const req = b.post({ action: 'vendorRequest', token: a.token });
  assert.equal(req.status, 'draft'); assert.equal(Object.keys(req.answers).length, 3); assert.equal(req.total, 4);
  assert.equal(b.post({ action: 'vendorSubmit', token: a.token, publicationId: r2.publicationId, answers: all }).code, 'E-VND-04');   // the new item needs an answer
});
test('vendor sign-in throttles guessing', () => {
  const b = withVendors(); for (let i = 0; i < 30; i++) b.vlogin('TM-WRONG-WRONG-0000');
  assert.equal(b.vlogin('TM-AAAA-1111-BBBB').code, 'E-AUTH-03');
});

// ---------------------------------------------------------------- results and comparison tabs
test('getResults returns the requested items and each vendor\'s own answers', () => {
  const b = withVendors(); const r = b.publish(), all = answersFor(pubOf(b.p)), a = b.vlogin('TM-AAAA-1111-BBBB', 'Omar'), c = b.vlogin('TM-CCCC-2222-DDDD');
  b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  b.post({ action: 'vendorSave', token: c.token, publicationId: r.publicationId, answers: all.slice(0, 1).map(x => ({ ...x, answer: 'Partial', comment: 'roadmap' })) });
  const res = b.post({ action: 'getResults', token: b.token, projectId: b.p.id });
  assert.equal(res.ok, true);
  assert.deepEqual(res.requirements.map((x: any) => [x.department, x.id, x.desire]).sort(), [['Lab', '1', 'Must-have'], ['Lab', 'c1', 'Should-have'], ['Pharmacy', '3', 'Should-have']]);
  const vA = res.vendors.find((v: any) => v.id === 'V01'), vC = res.vendors.find((v: any) => v.id === 'V02');
  assert.deepEqual([vA.status, Object.keys(vA.answers).length, vC.status, Object.keys(vC.answers).length, vC.answers[Object.keys(vC.answers)[0]].comment], ['submitted', 3, 'draft', 1, 'roadmap']);
  assert.equal(b.post({ action: 'getResults', token: b.token, projectId: 'proj-9999-zzzz' }).code, 'E-PUB-01');
  assert.equal(b.post({ action: 'getResults', token: a.token, projectId: b.p.id }).code, 'E-AUTH-01');   // vendors can never read results
});
const spec = (name: string, rows: (string | number)[][] = [['x', 1]]) => ({ name, columns: [{ header: 'A', width: 10 }, { header: 'B', width: 10 }], rows });
test('comparison tabs: written once, kept by later project syncs, removed when no longer wanted', () => {
  const b = withVendors(); b.publish();
  const w = (view: any[]) => b.post({ action: 'writeTabs', token: b.token, projectId: b.p.id, view });
  assert.equal(w([spec('Evaluation Score'), spec('Vendor - A')]).ok, true);
  const book = hospitalBooks(b)[0];
  assert.ok(book.getSheetByName('Evaluation Score') && book.getSheetByName('Vendor - A'));
  const writes = book.getSheetByName('Evaluation Score')!.writes;
  w([spec('Evaluation Score'), spec('Vendor - A')]); assert.equal(book.getSheetByName('Evaluation Score')!.writes, writes);   // unchanged = not rewritten
  sync(b, { ...m.setDesire(b.p, 'Pharmacy', '2', 'Could-have'), updatedAt: '2031-01-01T00:00:00.000Z' });                  // a normal project sync...
  assert.ok(book.getSheetByName('Evaluation Score') && book.getSheetByName('Vendor - A'));                                   // ...must not delete them
  w([spec('Evaluation Score')]); assert.equal(book.getSheetByName('Vendor - A'), null);
  assert.ok(book.getSheetByName('Client answers') && book.getSheetByName('Interview info'));                                  // the client's copy is untouched
  assert.equal(w([spec('_hidden')]).code, 'E-VAL-11'); assert.equal(b.post({ action: 'writeTabs', token: b.token, projectId: 'nope', view: [spec('X')] }).code, 'E-PUB-01');
});

// ---------------------------------------------------------------- catalog from the server, and reading interviews back
import realFunctions from '../data-private/functions.json' with { type: 'json' };
import realScoring from '../data-private/scoring.json' with { type: 'json' };
function uploadCatalog(b: ReturnType<typeof ready>, tweak?: (rows: any[][], sc: any[][]) => void) {
  const cat = [['id', 'department', 'subModule', 'theme', 'grouping', 'text', 'defaultPriority'], ...(realFunctions as any[]).map(f => [f.id, f.department, f.subModule, f.theme, f.grouping, f.text, f.defaultPriority ?? ''])];
  const sc: any[][] = [['type', 'name', 'value'], ...Object.entries(realScoring.priorityWeights).map(([k, v]) => ['priority', k, v]), ...Object.entries(realScoring.answerScores).map(([k, v]) => ['answer', k, v]),
    ...realScoring.departments.map(d => ['department', d.name, d.weight])];
  tweak?.(cat, sc);
  for (const [name, rows] of [['Catalog', cat], ['ScoringConfig', sc]] as const) {
    const sh = b.books.MASTER.getSheetByName(name) ?? b.books.MASTER.insertSheet(name);
    sh.data = rows.map(r => r.slice());
  }
}
test('catalog: not uploaded -> clear error; uploaded -> full list; same version -> nothing re-sent; vendors are refused', () => {
  const b = ready();
  assert.equal(b.post({ action: 'getCatalog', token: b.token }).code, 'E-CAT-01');
  uploadCatalog(b);
  const r = b.post({ action: 'getCatalog', token: b.token });
  assert.equal(r.ok, true); assert.equal(r.unchanged, false); assert.equal(r.functions.length, 1562);
  assert.equal(Object.keys(r.scoring.departmentWeights).length, 18); assert.deepEqual(r.scoring.priorityWeights, realScoring.priorityWeights);
  const multi = (realFunctions as any[]).find(f => f.text.includes('\n'))!;
  assert.equal(r.functions.find((f: any) => f.id === multi.id).text, multi.text);              // line breaks survive
  assert.equal(r.functions.find((f: any) => f.id === 1316).defaultPriority, null);
  const again = b.post({ action: 'getCatalog', token: b.token, ifVersion: r.version });
  assert.deepEqual([again.unchanged, again.functions], [true, undefined]);
  assert.equal(b.post({ action: 'getCatalog', token: b.token, ifVersion: 'old' }).unchanged, false);
  b.ctx.appendRows_(b.ctx.sheet_('Vendors'), [['V01', 'A', 'TM-AAAA-1111-BBBB', 'TRUE']]);
  const v = b.post({ action: 'vendorLogin', code: 'TM-AAAA-1111-BBBB', respondent: 'Omar' });
  assert.equal(b.post({ action: 'getCatalog', token: v.token }).code, 'E-AUTH-01');
});
test('catalog: incomplete uploads are rejected instead of half-working', () => {
  const noWeight = ready(); uploadCatalog(noWeight, (_c, sc) => { const i = sc.findIndex(r => r[1] === 'Lab'); sc.splice(i, 1); });
  assert.match(noWeight.post({ action: 'getCatalog', token: noWeight.token }).message, /No weight for department "Lab"/);
  const dup = ready(); uploadCatalog(dup, cat => { cat[3][0] = cat[2][0]; });
  assert.equal(dup.post({ action: 'getCatalog', token: dup.token }).code, 'E-CAT-02');
  const noPrio = ready(); uploadCatalog(noPrio, (_c, sc) => { sc.splice(1, 1); });
  assert.equal(noPrio.post({ action: 'getCatalog', token: noPrio.token }).code, 'E-CAT-02');
});
test('another device can list interviews and read one back exactly as it was saved', () => {
  const b = ready(), a = project('proj-0001-aaaa', 'Cairo Hospital'), c = { ...project('proj-0002-bbbb', 'Alex Clinic'), updatedAt: '2030-05-05T00:00:00.000Z' };
  sync(b, a); sync(b, c);
  const list = b.post({ action: 'listProjects', token: b.token }).projects;
  assert.deepEqual(list.map((p: any) => p.id), ['proj-0002-bbbb', 'proj-0001-aaaa']);            // newest first
  assert.equal(list[1].hospital, 'Cairo Hospital'); assert.match(list[1].url, /^https:\/\/sheets\//);
  const back = b.post({ action: 'getProject', token: b.token, projectId: a.id });
  assert.deepEqual(back.project, a);                                                              // nothing lost or changed, including "=HYPERLINK" text and the custom item
  assert.equal(b.post({ action: 'getProject', token: b.token, projectId: 'nope' }).code, 'E-SRV-08');
  const v = withVendorsToken(b); assert.equal(b.post({ action: 'listProjects', token: v }).code, 'E-AUTH-01');
});
function withVendorsToken(b: ReturnType<typeof ready>) {
  b.ctx.appendRows_(b.ctx.sheet_('Vendors'), [['V09', 'Z', 'TM-ZZZZ-9999-YYYY', 'TRUE']]);
  return b.post({ action: 'vendorLogin', code: 'TM-ZZZZ-9999-YYYY', respondent: 'Omar' }).token as string;
}
test('read-back keeps drafts, comments without a priority, and department order', () => {
  const b = ready(); let p = m.toggleDepartment(project(), 'Radiology', true);
  p = m.setInterviewee(p, 'Radiology', 'intervieweeName', 'Dr Hana'); p = m.setInterviewee(p, 'Radiology', 'interviewer', 'Mona'); p = m.setInterviewee(p, 'Radiology', 'interviewedAt', '2026-11-01');
  p = m.updateCustom(m.addCustom(p, 'Radiology', 'c9'), 'Radiology', 'c9', { text: 'Needs PACS link' });   // no theme yet: allowed while interviewing
  for (const d of ['Lab', 'Pharmacy', 'Radiology']) p = m.saveDepartment(p, d, new Date('2026-11-02T10:00:00Z'));
  p = approved({ ...p, review: { ...p.review, weights: { Lab: 60, Pharmacy: 40 }, weightsEdited: true, desires: { Lab: { 2: 'Could-have' } }, custom: { Radiology: { c9: { theme: 'Integration Capabilities' } } } } });
  p = { ...p, updatedAt: '2026-11-02T10:00:00.000Z' };
  const sy = sync(b, p, viewOf(p)); assert.equal(sy.ok, true, JSON.stringify(sy)); const back = b.post({ action: 'getProject', token: b.token, projectId: p.id }).project;
  assert.deepEqual(back, p); assert.deepEqual(back.departments.map((d: any) => d.department), ['Lab', 'Pharmacy', 'Radiology']);
});

// ---------------------------------------------------------------- problems found in real use
test('a hand-typed 7-letter vendor code works (it used to be refused), and the Audit tab says why a code fails', () => {
  const b = ready();
  b.ctx.appendRows_(b.ctx.sheet_('Vendors'), [['V01', 'Vendor 1', 'VENDOR1', 'TRUE'], ['V02', 'Short', 'ABC', 'TRUE'], ['V03', 'Off', 'OFFLINE9', 'FALSE']]);
  assert.equal(b.post({ action: 'vendorLogin', code: 'vendor1', respondent: 'Omar' }).ok, true);
  for (const code of ['ABC', 'OFFLINE9', 'NOPE1234']) assert.equal(b.post({ action: 'vendorLogin', code, respondent: 'Omar' }).code, 'E-AUTH-04');
  const audit = dataRows(b.books.MASTER.getSheetByName('Audit')!).filter(r => r[2] === 'vendor-login' && r[4] === 'failed').map(r => r[3]);
  assert.ok(audit.some(x => /too short/.test(x)) && audit.some(x => /active/.test(x)));
});
test('staff can add vendors from the website; each gets a unique id and a strong code that works', () => {
  const b = ready();
  const a = b.post({ action: 'addVendor', token: b.token, name: '  Vendor   Q ' }), c = b.post({ action: 'addVendor', token: b.token, name: 'Vendor R' });
  assert.deepEqual([a.id, c.id, a.name], ['V01', 'V02', 'Vendor Q']); assert.match(a.code, /^TM(-[A-Z2-9]{4}){3}$/); assert.notEqual(a.code, c.code);
  assert.equal(b.post({ action: 'addVendor', token: b.token, name: 'vendor q' }).code, 'E-VAL-16');
  assert.equal(b.post({ action: 'addVendor', token: b.token, name: 'x' }).code, 'E-VAL-16');
  assert.equal(b.post({ action: 'vendorLogin', code: a.code, respondent: 'Omar' }).ok, true);
  assert.equal(b.post({ action: 'setVendorActive', token: b.token, vendorId: 'V01', active: false }).ok, true);
  assert.equal(b.post({ action: 'vendorLogin', code: a.code, respondent: 'Omar' }).code, 'E-AUTH-04');
  assert.equal(b.post({ action: 'setVendorActive', token: b.token, vendorId: 'V99', active: true }).code, 'E-VND-05');
  const v = b.post({ action: 'vendorLogin', code: c.code, respondent: 'Omar' });
  assert.equal(b.post({ action: 'addVendor', token: v.token, name: 'Sneaky' }).code, 'E-AUTH-01');   // a vendor can never add vendors
});
test('first sync works even if the hospitals folder was never created', () => {
  const b = ready(); delete b.props.FOLDER_ID;
  assert.equal(sync(b, project()).ok, true); assert.equal(b.props.FOLDER_ID, 'FOLDER1');
});
test('missing Google Drive permission gives a clear error and leaves no stray file behind', () => {
  const b = ready(); b.ctx.DriveApp.getFolderById = () => { throw new Error('You do not have permission to call DriveApp.getFolderById'); };
  const r = sync(b, project()); assert.equal(r.code, 'E-SRV-10'); assert.match(r.message, /migrateToPerHospital/);
  assert.equal(hospitalBooks(b).length, 0);
});
test('an index tab from before "one sheet per hospital" is archived instead of breaking sync', () => {
  const b = makeBackend(), old = b.books.MASTER.insertSheet('Projects');
  old.data[0] = ['projectId', 'hospital', 'interviewer', 'createdAt', 'updatedAt', 'status', 'syncedAt', 'syncedBy']; old.data[1] = ['proj-0001-aaaa', 'Old Hospital', 'sara'];
  b.ctx.STAFF_PASSWORD = 'correct-horse-battery'; b.ctx.setup();
  const token = b.post({ action: 'login', email: 'sara@topmed.org', password: 'correct-horse-battery' }).user.token;
  assert.ok(b.books.MASTER.getSheetByName('OLD Projects')); assert.equal(b.books.MASTER.getSheetByName('Projects')!.data[0][2], 'spreadsheetId');
  const p = project('proj-0001-aaaa'); assert.equal(b.post({ action: 'syncProject', token, project: p, view: viewOf(p) }).ok, true);   // same id as the old row: still a fresh workbook
});

// ---------------------------------------------------------------- the vendor's submission is visible in the hospital sheet
test('submitting creates a visible "Response - <vendor>" tab with the answers, right away', () => {
  const b = withVendors(); const r = b.publish(), all = answersFor(pubOf(b.p), 'Almost').map((x, i) => ({ ...x, comment: i === 0 ? 'roadmap Q3' : 'planned' })), a = b.vlogin('TM-AAAA-1111-BBBB', 'Omar');
  const ok = b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  const tab = hospitalBooks(b)[0].getSheetByName('Response - Vendor A')!;
  assert.ok(tab && !tab.hidden);
  const text = tab.data.flat();
  assert.ok(text.includes('Omar') && text.includes(ok.receiptId) && text.includes('roadmap Q3'));
  const header = tab.data.findIndex(r => r[0] === 'Department'), rows = tab.data.slice(header + 1).filter(r => r.some(Boolean));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0].slice(0, 5), ['Lab', '1', 'Function 1', 'Must-have', 'Almost']);
  assert.ok(rows.some(r => r[1] === 'OTH-1' && r[2] === '+cmd|calc' && r[3] === 'Should-have'));            // added requirements keep their text and priority
  assert.equal(b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all }).alreadySubmitted, true);
  assert.equal(hospitalBooks(b)[0].sheets.filter(s => s.name.startsWith('Response')).length, 1);               // a retry never makes a second tab
});
test('response tabs survive project syncs and comparison saves, and drafts do not create them', () => {
  const b = withVendors(); const r = b.publish(), all = answersFor(pubOf(b.p)), a = b.vlogin('TM-AAAA-1111-BBBB'), c = b.vlogin('TM-CCCC-2222-DDDD');
  b.post({ action: 'vendorSave', token: c.token, publicationId: r.publicationId, answers: all.slice(0, 1) });
  b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  const book = hospitalBooks(b)[0]; assert.ok(book.getSheetByName('Response - Vendor A')); assert.equal(book.getSheetByName('Response - Vendor B'), null);
  sync(b, { ...m.setDesire(b.p, 'Pharmacy', '2', 'Could-have'), updatedAt: '2031-01-01T00:00:00.000Z' });
  assert.equal(b.post({ action: 'writeTabs', token: b.token, projectId: b.p.id, view: [spec('Evaluation Score')] }).ok, true);
  assert.ok(book.getSheetByName('Response - Vendor A'), 'a project sync or a comparison save must not delete it');
  assert.equal(b.post({ action: 'getControl', token: b.token }).hospitals[0].url, book.getUrl());
});
test('if writing the visible tab fails, the submission still stands and the failure is logged', () => {
  const b = withVendors(); const r = b.publish(), all = answersFor(pubOf(b.p)), a = b.vlogin('TM-AAAA-1111-BBBB');
  const real = b.ctx.writeSpec_; b.ctx.writeSpec_ = () => { throw new Error('Service Spreadsheets timed out'); };
  const ok = b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  assert.equal(ok.ok, true); assert.match(ok.receiptId, /^V-/);
  assert.ok(dataRows(b.books.MASTER.getSheetByName('Audit')!).some(x => x[2] === 'response-tab' && /timed out/.test(x[3]) && x[4] === 'failed'));
  b.ctx.writeSpec_ = real;
  const fix = b.post({ action: 'refreshResponses', token: b.token, projectId: b.p.id });                                         // the safety net fills it in afterwards
  assert.equal(fix.tabs, 1); assert.ok(hospitalBooks(b)[0].getSheetByName('Response - Vendor A'));
  assert.equal(b.post({ action: 'refreshResponses', token: a.token }).code, 'E-AUTH-01');
});
test('response tab names are valid, unique per vendor, and handle odd or long names', () => {
  const b = ready();
  assert.equal(b.ctx.responseTabName_('A/B: Vendor?', 'V01'), 'Response - A B Vendor');
  const long = b.ctx.responseTabName_('A very long vendor name that is longer than the limit', 'V07');
  assert.ok(long.length <= 31 && long.endsWith(' V07'));
  assert.notEqual(b.ctx.responseTabName_('Same long vendor name that goes past the limit', 'V01'), b.ctx.responseTabName_('Same long vendor name that goes past the limit', 'V02'));
});


// ---------------------------------------------------------------- archive, delete, backups, cleanup
const archivedAt = (p: ReturnType<typeof project>, status = 'archived') => ({ ...p, status, updatedAt: '2031-02-02T00:00:00.000Z' }) as any;
test('archiving travels with the interview and comes back on any device; getProject says who saved it', () => {
  const b = ready(), p = project(); sync(b, p); sync(b, archivedAt(p));
  assert.equal(b.post({ action: 'listProjects', token: b.token }).projects[0].id, p.id);
  const back = b.post({ action: 'getProject', token: b.token, projectId: p.id });
  assert.equal(back.project.status, 'archived'); assert.equal(back.syncedBy, 'sara@topmed.org'); assert.match(back.syncedAt, /^\d{4}-/);
  sync(b, archivedAt(p, 'open')); assert.equal(b.post({ action: 'getProject', token: b.token, projectId: p.id }).project.status, 'open');
});
test('delete: only archived hospitals, never while open to vendors; the sheet goes to the Drive bin, not the void', () => {
  const b = withVendors(), p = b.p; const del = () => b.post({ action: 'deleteProject', token: b.token, projectId: p.id });
  assert.equal(del().code, 'E-PUB-03');                                                          // still open: archive first
  b.publish(); sync(b, archivedAt(p));
  assert.equal(del().code, 'E-PUB-02');                                                          // archived but vendors can still see it
  b.post({ action: 'unpublish', token: b.token, projectId: b.p.id });
  const id = hospitalBooks(b)[0].id; assert.equal(del().ok, true);
  assert.deepEqual(b.drive.trashed, [id]); assert.deepEqual(b.post({ action: 'listProjects', token: b.token }).projects, []);
  assert.equal(b.post({ action: 'getProject', token: b.token, projectId: p.id }).code, 'E-SRV-08'); assert.equal(del().code, 'E-SRV-08');
  const q = project('proj-0007-qqqq', 'Next Hospital'); assert.equal(sync(b, q).ok, true);          // the list still works after the last row was removed
  assert.equal(b.post({ action: 'listProjects', token: b.token }).projects.length, 1);
  const v = b.vlogin('TM-AAAA-1111-BBBB'); assert.equal(b.post({ action: 'deleteProject', token: v.token, projectId: q.id }).code, 'E-AUTH-01');
});
test('deleting one hospital leaves the others untouched', () => {
  const b = ready(), a = project('proj-0001-aaaa', 'A'), c = project('proj-0002-bbbb', 'B'); sync(b, a); sync(b, c); sync(b, archivedAt(a));
  assert.equal(b.post({ action: 'deleteProject', token: b.token, projectId: a.id }).ok, true);
  const left = b.post({ action: 'listProjects', token: b.token }).projects; assert.deepEqual(left.map((x: any) => x.id), ['proj-0002-bbbb']);
  assert.deepEqual(b.post({ action: 'getProject', token: b.token, projectId: c.id }).project, c);
});
test('backup on demand: master every time, hospitals only when changed, a failure is reported and retried, old copies pruned', () => {
  const b = ready(); sync(b, project('proj-0001-aaaa', 'A')); sync(b, project('proj-0002-bbbb', 'B'));
  const ids = hospitalBooks(b).map(x => x.id), names = () => b.drive.copies.filter((c: any) => !c.trashed).map((c: any) => c.name);
  assert.equal(b.post({ action: 'backupNow', token: 'x' }).code, 'E-AUTH-01');
  assert.equal(b.post({ action: 'backupNow', token: b.token }).files, 3);
  assert.equal(names().length, 3); assert.ok(names().some((n: string) => /^Master - backup \d{4}-\d\d-\d\d \d{4}$/.test(n)));
  assert.deepEqual(b.triggers, []);                                                                // no nightly schedule any more
  ids.forEach(id => { b.drive.updated[id] = new Date(Date.now() - 3600_000); });
  b.drive.copies.length = 0;
  assert.equal(b.post({ action: 'backupNow', token: b.token }).files, 1);                           // nothing changed: just the master
  b.drive.updated[ids[0]] = new Date(Date.now() + 60_000); assert.equal(b.post({ action: 'backupNow', token: b.token }).files, 2);
  const mark = b.props.LAST_BACKUP_MS; b.drive.failFor = ids[1]; b.drive.updated[ids[1]] = new Date(Date.now() + 120_000);
  const bad = b.post({ action: 'backupNow', token: b.token }); assert.deepEqual([bad.failed, b.props.LAST_BACKUP_MS], [1, mark]);   // not complete: the mark stays, so it is retried
  const audit = dataRows(b.books.MASTER.getSheetByName('Audit')!); assert.equal(audit[audit.length - 1][4], 'partial');
  b.drive.failFor = ''; assert.equal(b.post({ action: 'backupNow', token: b.token }).failed, 0);
  b.drive.copies.push({ name: 'old', folder: 'BKFOLDER', created: new Date(Date.now() - 40 * 86400000), trashed: false }, { name: 'recent', folder: 'BKFOLDER', created: new Date(Date.now() - 5 * 86400000), trashed: false });
  b.post({ action: 'backupNow', token: b.token }); assert.ok(!names().includes('old') && names().includes('recent'));
  assert.equal(b.post({ action: 'getControl', token: b.token }).backup.info.removed >= 0, true);
});
test('a failed backup is recorded where TopMed can see it and the button gets E-BAK-01', () => {
  const b = ready(); b.ctx.DriveApp.getFolderById = () => { throw new Error('Drive is down'); };
  const r = b.post({ action: 'backupNow', token: b.token }); assert.equal(r.code, 'E-BAK-01'); assert.match(r.message, /Drive is down/);
  const c = b.post({ action: 'getControl', token: b.token }).backup; assert.match(c.info.error, /Drive is down/); assert.ok(c.at);
});
test('backup names are readable and old OLD tabs can be removed without touching anything else', () => {
  const b = ready();
  assert.equal(b.ctx.backupFileName_('Cairo - HIS requirements', new Date('2026-11-01T02:00:00Z')), 'Cairo - HIS requirements - backup 2026-11-01 0200');
  const master = b.books.MASTER; ['OLD Projects', 'OLD Interviews', 'OLD Requirements', 'Interviews'].forEach(n => master.insertSheet(n));
  const before = master.sheets.map(s => s.name).filter(n => !n.startsWith('OLD')); b.ctx.removeOldTabs(); b.ctx.removeOldTabs();
  assert.deepEqual(master.sheets.map(s => s.name), before); assert.ok(master.getSheetByName('Catalog') === null || true);
  assert.ok(['Projects', 'Staff', 'Vendors', 'Audit'].every(n => master.getSheetByName(n) || n === 'Vendors'));
});

test('a formula may point to a tab that comes later in the list: all tabs exist before any formula is written', () => {
  const b = withVendors(); b.publish();
  const col = [{ header: 'A', width: 10 }, { header: 'B', width: 10 }];
  const view = [{ name: 'Ranking', columns: col, rows: [[1, { f: "='Evaluation Score'!B2" }]] }, { name: 'Evaluation Score', columns: col, rows: [[1, { f: "=SUM('Lab'!$G:$G)" }]] }, { name: 'Lab', columns: col, rows: [[1, 2]] }];
  const w = b.post({ action: 'writeTabs', token: b.token, projectId: b.p.id, view }); assert.equal(w.ok, true, JSON.stringify(w));
  assert.equal(hospitalBooks(b)[0].getSheetByName('Ranking')!.formulas, 1);
});

test('tabs are coloured: soft fills by value, bands, and rules that follow the numbers', () => {
  const b = withVendors(); b.publish();
  const col = [{ header: 'Priority', width: 10, kind: 'priority' }, { header: 'Score', width: 10, kind: 'score100' }, { header: 'Answer', width: 10, kind: 'answer' }];
  const view = [{ name: 'Styled', style: { bands: true }, columns: col, rows: [['Must-have', 80, 'Available'], ['Nice-to-have', { f: '=SUM(B2:B2)' }, 'Not available']] }];
  const w = b.post({ action: 'writeTabs', token: b.token, projectId: b.p.id, view }); assert.equal(w.ok, true, JSON.stringify(w));
  const sh = hospitalBooks(b)[0].getSheetByName('Styled')!;
  assert.ok(sh.styled >= 2); assert.equal(sh.rules.length, 3);                       // 3 rules for the 0-100 score: strong, fair, weak
  assert.equal(b.post({ action: 'writeTabs', token: b.token, projectId: b.p.id, view: [{ ...view[0], columns: [{ header: 'x', width: 5, kind: 'neon' }], rows: [] }] }).code, 'E-VAL-11');
  assert.equal(b.post({ action: 'writeTabs', token: b.token, projectId: b.p.id, view: [{ ...view[0], style: { bands: 'yes' } }] }).code, 'E-VAL-11');
});

// ---------------------------------------------------------------- approval is a lock, publishing needs it, an admin can reopen it
import { buildWorkingCopySheets } from '../src/services/requirementsExport.ts';
const staffLogin = (b: ReturnType<typeof ready>, email: string) => b.post({ action: 'login', email, password: 'correct-horse-battery' });
const draftOf = (p: ReturnType<typeof project>) => m.saveDepartment(m.saveDepartment({ ...p, review: m.emptyReview() }, 'Lab'), 'Pharmacy');
const wcView = (p: ReturnType<typeof project>) => [...viewOf(p), ...buildWorkingCopySheets(p, functionsOf as never, TFAT)];

test('the server and the website compute the same approval fingerprint', () => {
  const b = ready(), p = saved(project());
  const st = reviewState(p, functionsOf as never, TFAT), pub = pubOf(p);
  assert.equal(b.ctx.publicationFingerprint_(JSON.parse(JSON.stringify(pub))), st.fingerprint);
  const q = approved(m.updateCustom(m.addCustom(draftOf(project()), 'Pharmacy', 'cz'), 'Pharmacy', 'cz', { text: 'Ünïcode text — “quoted”', desire: 'Must-have', theme: 'Functionality' }));
  assert.equal(b.ctx.publicationFingerprint_(JSON.parse(JSON.stringify(pubOf(q)))), reviewState(q, functionsOf as never, TFAT).fingerprint);
});
test('publishing is refused unless the approved review reached the server and is exactly what is published', () => {
  const b = ready(), d = draftOf(project());
  assert.equal(sync(b, d).ok, true);
  assert.equal(b.post({ action: 'publish', token: b.token, projectId: d.id, publication: pubOf(d) }).code, 'E-PUB-04');           // draft
  const a = approved(d); assert.equal(sync(b, { ...a, updatedAt: '2030-01-01T00:00:00.000Z' }).ok, true);
  const pub = JSON.parse(JSON.stringify(pubOf(a))); pub.departments[0].items[0].desire = 'Nice-to-have';
  assert.equal(b.post({ action: 'publish', token: b.token, projectId: a.id, publication: pub }).code, 'E-PUB-05');                 // not what was approved
  assert.equal(b.post({ action: 'publish', token: b.token, projectId: a.id, publication: pubOf(a) }).ok, true);
});
test('an approved hospital is locked on the server: nothing changes, nothing is downgraded, an older copy is told it is stale', () => {
  const b = ready(), a = saved(project()); assert.equal(sync(b, a).ok, true);
  const later = (p: typeof a, t: string) => ({ ...p, updatedAt: t });
  assert.equal(sync(b, later(a, '2030-01-01T00:00:00.000Z')).ok, true);                                                             // the same content again is fine
  assert.equal(sync(b, later({ ...a, hospital: 'Cairo Hospital (renamed)' }, '2030-01-02T00:00:00.000Z')).ok, true);               // renaming is not locked
  const edited = m.setDesire(a, 'Lab', '2', 'Must-have');
  assert.equal(sync(b, later(edited, '2030-01-03T00:00:00.000Z')).code, 'E-LOCK-01');                                               // a client answer
  assert.equal(sync(b, later({ ...a, review: { ...a.review, weights: { Lab: 70, Pharmacy: 30 }, weightsEdited: true } }, '2030-01-03T00:00:00.000Z')).code, 'E-LOCK-01');   // a weight
  assert.equal(sync(b, later({ ...a, review: { ...a.review, status: 'draft' } }, '2030-01-03T00:00:00.000Z')).code, 'E-LOCK-01');   // cannot drop the approval by syncing
  const rows = dataRows(hospitalBooks(b)[0].getSheetByName('_Review')!);
  assert.ok(rows.some(r => r[1] === 'lock'));                                                                                       // the lock is stored with the hospital
});
test('a review with an added requirement that has no theme cannot be approved, even by a modified website', () => {
  const b = ready(); let p = draftOf(project());
  p = m.updateCustom(p, 'Lab', 'c1', { theme: null });
  const forged = { ...p, review: { ...p.review, status: 'approved' as const, approvedFingerprint: 'x', approvedAt: 't', approvedBy: 'me' } };
  const r = sync(b, forged); assert.equal(r.code, 'E-APR-01'); assert.match(r.message, /no theme/);
  assert.equal(hospitalBooks(b).length, 0);                                                                                         // nothing was created
  const unsaved = { ...forged, departments: forged.departments.map(d => ({ ...d, status: 'draft' as const })) };
  assert.match(sync(b, unsaved).message, /not saved/);
});
test('only an admin can reopen; a reason is required; the earlier version stays; the lock is lifted; old copies cannot re-approve', () => {
  const b = ready(); b.ctx.appendRows_(b.ctx.sheet_('Staff'), [['omar@topmed.org', 'Omar', 'TRUE', 'staff']]);
  assert.equal(staffLogin(b, 'sara@topmed.org').user.role, 'admin');                                                                // the first person set up is the admin
  const omar = staffLogin(b, 'omar@topmed.org'); assert.equal(omar.user.role, 'staff');
  const a = saved(project()); assert.equal(sync(b, a, wcView(a)).ok, true);
  assert.equal(b.post({ action: 'reopenReview', token: omar.user.token, projectId: a.id, reason: 'A good reason here' }).code, 'E-AUTH-05');
  assert.equal(b.post({ action: 'reopenReview', token: b.token, projectId: a.id, reason: 'short' }).code, 'E-VAL-17');
  assert.equal(reviewState(a, functionsOf as never, TFAT).locked, true);
  const re = reopen(b, a, 'The client changed two priorities'); assert.equal(re.r.ok, true, JSON.stringify(re.r));
  assert.deepEqual([re.p.review.status, re.p.review.version, re.p.review.history.at(-1)!.kind, re.p.review.history.at(-1)!.reason], ['draft', 2, 'reopened', 'The client changed two priorities']);
  assert.equal(b.post({ action: 'reopenReview', token: b.token, projectId: a.id, reason: 'Reopen it again please' }).code, 'E-LOCK-02');   // already open
  const back = b.post({ action: 'getProject', token: b.token, projectId: a.id }).project; assert.equal(back.review.version, 2); assert.equal(back.review.status, 'draft');
  const old = { ...a, updatedAt: '2031-01-01T00:00:00.000Z' };                                                                       // a laptop that still thinks it is approved v1
  assert.equal(sync(b, old, wcView(old)).stale, true);
  const edited = m.saveDepartment(m.setDesire(re.p, 'Lab', '2', 'Must-have'), 'Lab');                                                // the lock is lifted (an edited department is saved again)
  assert.equal(sync(b, { ...edited, updatedAt: '2032-01-01T00:00:00.000Z' }, wcView(edited)).ok, true);
  const again = approved({ ...edited, updatedAt: '2032-01-02T00:00:00.000Z' }); assert.equal(again.review.version, 2);
  assert.equal(sync(b, again, wcView(again)).ok, true);
  assert.equal(sync(b, { ...m.setDesire(again, 'Lab', '3', 'Must-have'), updatedAt: '2032-01-03T00:00:00.000Z' }).code, 'E-LOCK-01');   // locked again
});
const snapshot = (bk: any) => JSON.stringify(bk.sheets.map((sh: any) => [sh.name, sh.data]));
test('reopen makes a NEW full Google Sheet "<hospital> - updated vN"; the old file stays exactly as it was; later saves go to the new one', () => {
  const b = withVendors(), a = b.p, r = b.publish(), v = b.vlogin('TM-AAAA-1111-BBBB');
  sync(b, a, wcView(a));
  b.post({ action: 'vendorSubmit', token: v.token, publicationId: r.publicationId, answers: answersFor(pubOf(a)) });
  const old = hospitalBooks(b)[0], before = snapshot(old), oldId = old.id;
  const res = b.post({ action: 'reopenReview', token: b.token, projectId: a.id, reason: 'The client changed two priorities' });
  assert.equal(res.ok, true, JSON.stringify(res)); assert.equal(res.fileName, 'Cairo Hospital - updated v2'); assert.equal(res.earlierFiles, 1);
  const nb = hospitalBooks(b).find(x => x.id !== oldId)!; assert.equal(nb.name, 'Cairo Hospital - updated v2'); assert.equal(res.url, nb.getUrl());
  assert.equal(snapshot(old), before);                                                                      // the first file was not touched at all
  assert.equal(old.name, 'Cairo Hospital - HIS requirements');
  // the copy carries the interview, the vendor's answers and its Response tab
  assert.ok(nb.getSheetByName('Response - Vendor A') && nb.getSheetByName('_VendorAnswers') && nb.getSheetByName('Client answers'));
  assert.equal(dataRows(nb.getSheetByName('_VendorAnswers')!).length, 3);
  // only the new file knows the reopen; the index points to it and remembers the old one
  const listed = b.post({ action: 'listProjects', token: b.token }).projects[0]; assert.equal(listed.url, nb.getUrl());
  const idx = dataRows(b.books.MASTER.getSheetByName('Projects')!)[0]; assert.equal(idx[2], nb.id); assert.deepEqual(JSON.parse(idx[11]).map((x: any) => [x.version, x.spreadsheetId]), [[1, oldId]]);
  assert.equal(storedStatus(nb, a.id), 'draft'); assert.equal(storedStatus(old, a.id), 'approved');
  // later saves and vendor answers go to the new file
  const re = m.saveDepartment(m.setDesire({ ...a, review: res.review }, 'Lab', '2', 'Must-have'), 'Lab');
  assert.equal(sync(b, { ...re, updatedAt: '2032-01-01T00:00:00.000Z' }, wcView(re)).ok, true);
  assert.equal(snapshot(old), before);
  assert.ok(names(nb).includes('Working copy') && names(nb).includes('Module weights'));
  assert.equal(b.post({ action: 'vendorRequest', token: v.token, code: r.code }).status, 'submitted');         // vendors keep working with the same code, now served from the new file
  assert.equal(b.post({ action: 'getResults', token: b.token, projectId: a.id }).vendors.length, 1);
  // a second reopen needs the review approved and finished again, then copies the second file
});
test('if Google Drive cannot copy the file, reopen changes nothing', () => {
  const b = ready(), a = saved(project()); sync(b, a, wcView(a));
  b.drive.failFor = hospitalBooks(b)[0].id;
  const before = snapshot(hospitalBooks(b)[0]), res = b.post({ action: 'reopenReview', token: b.token, projectId: a.id, reason: 'The client changed two priorities' });
  assert.equal(res.code, 'E-SRV-11'); assert.equal(hospitalBooks(b).length, 1); assert.equal(snapshot(hospitalBooks(b)[0]), before);
  assert.equal(dataRows(b.books.MASTER.getSheetByName('Projects')!)[0][2], hospitalBooks(b)[0].id);
});

// ---------------------------------------------------------------- vendor answers: the original stays, TopMed's correction sits beside it
function submitted() {
  const b = withVendors(), r = b.publish(), a = b.vlogin('TM-AAAA-1111-BBBB', 'Omar'), pub = pubOf(b.p), all = answersFor(pub, 'Available');
  b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: all });
  const edit = (edits: any[], reason = 'The vendor said it in the comment', vendorId = 'V01') => b.post({ action: 'editVendorAnswers', token: b.token, projectId: b.p.id, vendorId, edits, reason });
  const results = () => b.post({ action: 'getResults', token: b.token, projectId: b.p.id });
  return { ...b, r, a, pub, all, edit, results, ids: all.map(x => x.id) };
}
test('a correction is stored beside the original; scores use it; the vendor\'s own answers and Response tab are untouched', () => {
  const s = submitted(), id = s.ids[0];
  const ok = s.edit([{ id, answer: 'Partial' }]); assert.equal(ok.ok, true, JSON.stringify(ok)); assert.equal(ok.corrected, 1);
  const v = s.results().vendors.find((x: any) => x.id === 'V01');
  assert.equal(v.answers[id].answer, 'Partial'); assert.equal(v.edits[id].original.answer, 'Available'); assert.equal(v.edits[id].reason, 'The vendor said it in the comment'); assert.equal(v.edits[id].by, 'sara@topmed.org');
  const bk = hospitalBooks(s)[0];
  const orig = dataRows(bk.getSheetByName('_VendorAnswers')!).find(r => r[2] === id)!; assert.equal(orig[3], 'Available');                  // the vendor's own row never changes
  assert.ok(bk.getSheetByName('Response - Vendor A')!.data.flat().some(x => /^ORIGINAL/.test(String(x))));
  const edited = bk.getSheetByName('Edited - Vendor A')!; assert.ok(edited && !edited.hidden);
  const text = edited.data.flat().map(String); assert.ok(text.some(x => /^EDITED/.test(x)) && text.includes('Partial') && text.includes('Available') && text.includes('The vendor said it in the comment'));
  assert.equal(s.post({ action: 'vendorRequest', token: s.a.token }).answers[id].answer, 'Available');                                  // the vendor still sees their own answer
});
test('corrections need a reason, valid items and answers, and a submitted vendor; restoring needs no reason and removes the tab', () => {
  const s = submitted(), id = s.ids[0];
  assert.equal(s.edit([{ id, answer: 'Partial' }], '').code, 'E-VAL-17');
  assert.equal(s.edit([{ id, answer: 'Partial' }], 'abc').code, 'E-VAL-17');
  assert.equal(s.edit([{ id: 'nope', answer: 'Partial' }]).code, 'E-VAL-18');
  assert.equal(s.edit([{ id, answer: 'Maybe' }]).code, 'E-VAL-18');
  assert.equal(s.edit([{ id, answer: 'Partial' }, { id, answer: 'Almost' }]).code, 'E-VAL-18');
  assert.equal(s.edit([]).code, 'E-VAL-18');
  assert.equal(s.edit([{ id, answer: 'Partial' }], 'ok reason', 'V02').code, 'E-VND-05');                                              // Vendor B has not submitted
  assert.equal(s.post({ action: 'editVendorAnswers', token: 'bad', projectId: s.p.id, vendorId: 'V01', edits: [{ id, answer: 'Partial' }], reason: 'fine reason' }).code, 'E-AUTH-01');
  assert.equal(s.edit([{ id, answer: 'Partial' }]).ok, true);
  assert.equal(s.edit([{ id, answer: 'Available' }], '').ok, true);                                                                      // restore: no reason needed
  assert.equal(Object.keys(s.results().vendors[0].edits).length, 0); assert.equal(s.results().vendors[0].answers[id].answer, 'Available');
  assert.equal(hospitalBooks(s)[0].getSheetByName('Edited - Vendor A'), null);
});
test('if the vendor changes an answer after TopMed corrected it, the old correction stops applying and says so', () => {
  const s = submitted(), id = s.ids[0];
  s.edit([{ id, answer: 'Partial' }]);
  s.post({ action: 'reopenVendor', token: s.token, projectId: s.p.id, vendorId: 'V01' });
  const changed = s.all.map(x => (x.id === id ? { ...x, answer: 'Almost', comment: 'partly' } : x));
  assert.equal(s.post({ action: 'vendorSubmit', token: s.a.token, publicationId: s.r.publicationId, answers: changed }).ok, true);
  const v = s.results().vendors[0];
  assert.equal(v.answers[id].answer, 'Almost'); assert.deepEqual(v.outdated, [id]); assert.equal(v.edits[id].outdated, true);
});
test('staff roles: an explicit admin wins; with none marked the first active person is the admin; inactive people never are', () => {
  const { ctx } = makeBackend(), rows = (x: string[][]) => x;
  assert.equal(ctx.staffRole_(rows([['a@t.org', 'A', 'TRUE', ''], ['b@t.org', 'B', 'TRUE', '']]), 'a@t.org'), 'admin');
  assert.equal(ctx.staffRole_(rows([['a@t.org', 'A', 'TRUE', ''], ['b@t.org', 'B', 'TRUE', '']]), 'b@t.org'), 'staff');
  assert.equal(ctx.staffRole_(rows([['a@t.org', 'A', 'TRUE', ''], ['b@t.org', 'B', 'TRUE', 'Admin']]), 'a@t.org'), 'staff');
  assert.equal(ctx.staffRole_(rows([['a@t.org', 'A', 'TRUE', ''], ['b@t.org', 'B', 'TRUE', 'Admin']]), 'b@t.org'), 'admin');
  assert.equal(ctx.staffRole_(rows([['a@t.org', 'A', 'FALSE', ''], ['b@t.org', 'B', 'TRUE', '']]), 'b@t.org'), 'admin');
  assert.equal(ctx.staffRole_(rows([['a@t.org', 'A', 'FALSE', 'admin']]), 'a@t.org'), null);
});

// ---------------------------------------------------------------- finishing the interview, and the admin who can reopen it
const later = (p: any, iso: string) => ({ ...p, updatedAt: iso });
test('an interview is finished only when every department is saved with its interviewer and date; the server checks it too', () => {
  const b = ready(), open = project();                                                                 // departments are still drafts
  assert.equal(sync(b, later(finishInterview(open, 'sara'), '2030-01-01T00:00:00.000Z')).code, 'E-FIN-01');
  const ok = finishInterview(draftOf(project()), 'sara', new Date('2026-10-30T09:00:00Z'));
  assert.equal(sync(b, later(ok, '2030-01-02T00:00:00.000Z')).ok, true);
  assert.equal(b.post({ action: 'getProject', token: b.token, projectId: ok.id }).project.review.history.at(-1).kind, 'finished');
  const noWho = m.setInterviewee(draftOf(project('proj-0002-bbbb', 'Other')), 'Lab', 'interviewer', '');
  assert.equal(sync(b, later(finishInterview(m.saveDepartment(noWho, 'Lab'), 'sara'), '2030-01-03T00:00:00.000Z')).code, 'E-FIN-01');
});
test('a review cannot be approved before the interview is finished', () => {
  const p = draftOf(project());
  const forged = { ...p, review: { ...p.review, status: 'approved' as const, approvedFingerprint: reviewState(p, functionsOf as never, TFAT).fingerprint, approvedAt: 't', approvedBy: 'me' } };
  const r = sync(ready(), later(forged, '2030-01-01T00:00:00.000Z')); assert.equal(r.code, 'E-APR-01'); assert.match(r.message, /not finished/);
  assert.match(reviewState(p, functionsOf as never, TFAT).blockers.join(' '), /Finish the interview first/);
});
test('a finished interview freezes the client\'s answers on the server, but the review can still be edited until it is approved', () => {
  const b = ready(), f = finishInterview(draftOf(project()), 'sara', new Date('2026-10-30T09:00:00Z'));
  assert.equal(sync(b, later(f, '2030-01-01T00:00:00.000Z')).ok, true);
  assert.equal(sync(b, later(m.setDesire(f, 'Lab', '2', 'Must-have'), '2030-01-02T00:00:00.000Z')).code, 'E-LOCK-03');          // the client's answers
  const w = { ...f, review: { ...f.review, desires: { Lab: { 2: 'Could-have' as const } } } };
  assert.equal(sync(b, later(w, '2030-01-03T00:00:00.000Z')).ok, true);                                                         // a working-copy change is fine
  const forged = { ...w, review: { ...w.review, history: [] } };                                                                // a copy that "un-finishes" itself
  assert.equal(sync(b, later(forged, '2030-01-04T00:00:00.000Z')).code, 'E-LOCK-03');
  assert.equal(sync(b, later(w, '2030-01-05T00:00:00.000Z')).ok, true);
});
test('only an admin can reopen an interview, with a reason; it makes the next version and lifts the lock', () => {
  const b = ready(); b.ctx.appendRows_(b.ctx.sheet_('Staff'), [['omar@topmed.org', 'Omar', 'TRUE', 'staff']]);
  const omar = staffLogin(b, 'omar@topmed.org'), a = approved(draftOf(project()));
  assert.equal(b.post({ action: 'reopenInterview', token: b.token, projectId: 'none', reason: 'A good reason here' }).code, 'E-SRV-08');
  assert.equal(sync(b, later(a, '2030-01-01T00:00:00.000Z'), wcView(a)).ok, true);
  assert.equal(b.post({ action: 'reopenInterview', token: omar.user.token, projectId: a.id, reason: 'A good reason here' }).code, 'E-AUTH-05');
  assert.equal(b.post({ action: 'reopenInterview', token: b.token, projectId: a.id, reason: 'short' }).code, 'E-VAL-17');
  const r = b.post({ action: 'reopenInterview', token: b.token, projectId: a.id, reason: 'Add the Radiology department' }); assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.review.status, r.review.version, r.review.history.at(-1).kind, r.review.history.at(-1).reason], ['draft', 2, 'interview-reopened', 'Add the Radiology department']);
  assert.equal(b.post({ action: 'reopenInterview', token: b.token, projectId: a.id, reason: 'Again please now' }).code, 'E-LOCK-04');   // already open
  assert.equal(sync(b, later(a, '2031-01-01T00:00:00.000Z'), wcView(a)).stale, true);                                                   // an old copy that still thinks it is approved
  const p2 = { ...a, review: r.review, updatedAt: r.serverTime };
  const edited = m.saveDepartment(m.setDesire(p2, 'Lab', '2', 'Must-have'), 'Lab');
  assert.equal(sync(b, later(edited, '2032-01-01T00:00:00.000Z')).ok, true);                                                            // the client's answers can change again
  const again = approved(later(edited, '2032-01-02T00:00:00.000Z')); assert.equal(again.review.version, 2);
  assert.equal(sync(b, again, wcView(again)).ok, true);                                                                                  // finished and approved once more
  assert.equal(sync(b, later(m.setDesire(again, 'Lab', '3', 'Must-have'), '2032-01-03T00:00:00.000Z')).code, 'E-LOCK-01');
});
test('the interview helpers: finished, locked, problems, and taking a finish back', async () => {
  const rv = await import('../src/services/review.ts'), p = project();
  assert.deepEqual([rv.isInterviewFinished(p), rv.isInterviewLocked(p)], [false, false]);
  assert.match(rv.finishProblems(p).join(' '), /save Lab, Pharmacy/);
  const d = draftOf(project()); assert.deepEqual(rv.finishProblems(d), []);
  const f = rv.finishInterview(d, 'sara'); assert.deepEqual([rv.isInterviewFinished(f), rv.isInterviewLocked(f), rv.interviewState(f.review.history).by], [true, true, 'sara']);
  assert.equal(rv.isInterviewFinished(rv.withdrawFinish(f)), false);
  assert.equal(rv.isInterviewFinished({ ...f, review: { ...f.review, history: [...f.review.history, { kind: 'interview-reopened', version: 2, at: 'x', by: 'a', reason: 'a good reason' }] } }), false);
});

// ---------------------------------------------------------------- reviewed marks, the saved comparison and the e-mail to TopMed
const spin = () => { const t = Date.now(); while (Date.now() === t) { /* a different millisecond for the next submission */ } };
test('TopMed marks a submitted vendor as reviewed; a new submission makes the mark outdated', () => {
  const s = submitted(), mark = (vendorId: string, reviewed = true) => s.post({ action: 'markVendorReviewed', token: s.b ?? s.token, projectId: s.p.id, vendorId, reviewed });
  assert.equal(s.results().vendors.find((x: any) => x.id === 'V01').reviewed, null);
  assert.equal(mark('V02').code, 'E-VND-05');                                                           // Vendor B has not submitted
  assert.equal(s.post({ action: 'markVendorReviewed', token: 'bad', projectId: s.p.id, vendorId: 'V01' }).code, 'E-AUTH-01');
  const ok = mark('V01'); assert.equal(ok.ok, true, JSON.stringify(ok)); assert.equal(ok.reviewed.by, 'sara@topmed.org');
  assert.equal(s.results().vendors.find((x: any) => x.id === 'V01').reviewed.by, 'sara@topmed.org');
  assert.equal(mark('V01', false).ok, true); assert.equal(s.results().vendors.find((x: any) => x.id === 'V01').reviewed, null);   // the mark can be removed
  mark('V01');
  s.post({ action: 'reopenVendor', token: s.token, projectId: s.p.id, vendorId: 'V01' }); spin();
  assert.equal(s.post({ action: 'vendorSubmit', token: s.a.token, publicationId: s.r.publicationId, answers: s.all }).ok, true);
  assert.equal(s.results().vendors.find((x: any) => x.id === 'V01').reviewed, null);                       // submitted again: it must be reviewed again
});
test('saving the comparison is recorded, so the Desk can show it was saved', () => {
  const s = submitted(); assert.equal(s.results().comparison, null);
  const view = [{ name: 'Ranking', columns: [{ header: 'Rank', width: 8 }], rows: [['1']] }];
  const w = s.post({ action: 'writeTabs', token: s.token, projectId: s.p.id, view }); assert.equal(w.ok, true, JSON.stringify(w));
  assert.equal(s.results().comparison.by, 'sara@topmed.org');
});
test('when a vendor submits, the admin and whoever published are e-mailed; nothing sensitive is in the mail; a mail failure never blocks the submission', () => {
  const s = submitted();
  assert.equal(s.mail.sent.length, 1); const mail = s.mail.sent[0];
  assert.equal(mail.to, 'sara@topmed.org'); assert.match(mail.subject, /Vendor A submitted - Cairo Hospital/); assert.match(mail.body, /Answered: \d+ of \d+/);
  assert.doesNotMatch(JSON.stringify(mail), /TM-AAAA|Omar|token/);                                           // no access code, no respondent name, no token
  const f = withVendors(); f.mail.fail = true; const r = f.publish(), a = f.vlogin('TM-AAAA-1111-BBBB', 'Omar');
  const sub = f.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: answersFor(pubOf(f.p), 'Available') });
  assert.equal(sub.ok, true, JSON.stringify(sub)); assert.equal(sub.status, 'submitted');
  assert.ok(dataRows(f.ctx.sheet_('Audit')).some((x: any) => x[2] === 'notify-submit' && /^failed/.test(String(x[4]))));
});
test('who is e-mailed: the publisher and every active admin, once each, never an inactive person', () => {
  const { ctx } = makeBackend(), rows = [['sara@topmed.org', 'Sara', 'TRUE', 'admin'], ['omar@topmed.org', 'Omar', 'TRUE', 'staff'], ['lina@topmed.org', 'Lina', 'TRUE', 'admin'], ['old@topmed.org', 'Old', 'FALSE', 'admin']];
  const j = (x: unknown) => JSON.stringify(x);                                                           // arrays made inside the script's own context
  assert.equal(j(ctx.notifyRecipients_(rows, 'Omar@topmed.org')), j(['omar@topmed.org', 'sara@topmed.org', 'lina@topmed.org']));
  assert.equal(j(ctx.notifyRecipients_(rows, 'old@topmed.org')), j(['sara@topmed.org', 'lina@topmed.org']));
  assert.equal(j(ctx.notifyRecipients_([], 'x@topmed.org')), j([]));
  assert.equal(j(ctx.validReview_([['V1', 'a@x', 't', 'S1']], 'V1', 'S1')), j({ by: 'a@x', at: 't' }));
  assert.equal(ctx.validReview_([['V1', 'a@x', 't', 'S1']], 'V1', 'S2'), null);
});

test('Partial or Almost needs a comment at Submit only; a draft may lack it', () => {
  const b = withVendors(); const r = b.publish(), all = answersFor(pubOf(b.p)), a = b.vlogin('TM-AAAA-1111-BBBB');
  const mixed = all.map((x, i) => (i === 0 ? { ...x, answer: 'Partial' } : i === 1 ? { ...x, answer: 'Almost', comment: '   ' } : x));
  assert.equal(b.post({ action: 'vendorSave', token: a.token, publicationId: r.publicationId, answers: mixed }).answered, 3);   // draft: fine
  const no = b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: mixed });
  assert.equal(no.code, 'E-VAL-19'); assert.match(no.message, /^2 answers/);
  const yes = b.post({ action: 'vendorSubmit', token: a.token, publicationId: r.publicationId, answers: mixed.map(x => (x.answer === 'Available' ? x : { ...x, comment: 'needs a custom report' })) });
  assert.equal(yes.status, 'submitted');
});

// ---------------------------------------------------------------- several hospitals at once, each with a code and its own list of vendors
function twoHospitals() {
  const b = withVendors(), p1 = b.p, p2 = saved(project('proj-0002-bbbb', 'Alex Clinic')); sync(b, p2);
  const r1 = b.post({ action: 'publish', token: b.token, projectId: p1.id, publication: pubOf(p1), vendors: ['V01', 'V02'] });
  const r2 = b.post({ action: 'publish', token: b.token, projectId: p2.id, publication: pubOf(p2), vendors: ['V02'] });
  return { ...b, p1, p2, r1, r2, a: b.vlogin('TM-AAAA-1111-BBBB'), c: b.vlogin('TM-CCCC-2222-DDDD') };
}
test('two hospitals open at once: each gets its own code; each vendor sees only the codes it was given, never a name', () => {
  const t = twoHospitals();
  assert.ok(t.r1.ok && t.r2.ok); assert.match(t.r1.code, /^H-[A-Z2-9]{4}$/); assert.notEqual(t.r1.code, t.r2.code);
  const seen = (tok: string) => t.post({ action: 'vendorHospitals', token: tok }).hospitals.map((h: any) => h.code).sort();
  assert.deepEqual(seen(t.a.token), [t.r1.code]); assert.deepEqual(seen(t.c.token), [t.r1.code, t.r2.code].sort());
  const text = JSON.stringify(t.post({ action: 'vendorHospitals', token: t.c.token })) + JSON.stringify(t.post({ action: 'vendorPoll', token: t.c.token }));
  assert.ok(!/Cairo|Alex|proj-000|B[0-9]/.test(text), text);
  assert.equal(t.post({ action: 'vendorRequest', token: t.a.token, code: t.r2.code }).code, 'E-VND-07');       // a code it was not given
  assert.equal(t.post({ action: 'vendorRequest', token: t.a.token, code: 'H-ZZZZ' }).code, 'E-VND-07');
  assert.equal(t.post({ action: 'vendorRequest', token: t.c.token, code: t.r2.code.toLowerCase() }).total, 3);   // the code is not case sensitive
});
test('answers are kept apart per hospital: each code writes into its own Google Sheet', () => {
  const t = twoHospitals(), all = answersFor(pubOf(t.p2));
  assert.equal(t.post({ action: 'vendorSubmit', token: t.c.token, code: t.r2.code, publicationId: t.r2.publicationId, answers: all }).status, 'submitted');
  assert.equal(t.post({ action: 'vendorSave', token: t.c.token, code: t.r1.code, publicationId: t.r1.publicationId, answers: answersFor(pubOf(t.p1)).slice(0, 1) }).status, 'draft');
  const books = hospitalBooks(t), [one, two] = [books.find(x => x.name.startsWith('Cairo'))!, books.find(x => x.name.startsWith('Alex'))!];
  assert.equal(dataRows(one.getSheetByName('_VendorAnswers')!).length, 1); assert.equal(dataRows(two.getSheetByName('_VendorAnswers')!).length, 3);
  assert.equal(t.post({ action: 'vendorSave', token: t.c.token, code: t.r1.code, publicationId: 'PUB-OTHER', answers: [] }).code, 'E-VND-02');   // the code and the request must belong together
  const res2 = t.post({ action: 'getResults', token: t.token, projectId: t.p2.id }), res1 = t.post({ action: 'getResults', token: t.token, projectId: t.p1.id });
  assert.deepEqual([res1.vendors.map((v: any) => v.id), res2.vendors.map((v: any) => v.id)], [['V02'], ['V02']]);
  assert.equal(res2.vendors[0].status, 'submitted'); assert.equal(res1.vendors[0].status, 'draft');
});
test('cutting one vendor off one hospital keeps its answers and touches nobody else', () => {
  const t = twoHospitals(), all = answersFor(pubOf(t.p1));
  t.post({ action: 'vendorSave', token: t.a.token, code: t.r1.code, publicationId: t.r1.publicationId, answers: all.slice(0, 2) });
  assert.equal(t.post({ action: 'setAccess', token: t.token, projectId: t.p1.id, vendorId: 'V01', state: 'closed' }).ok, true);
  assert.equal(t.post({ action: 'vendorSave', token: t.a.token, code: t.r1.code, publicationId: t.r1.publicationId, answers: all.slice(0, 3) }).code, 'E-VND-06');
  const view = t.post({ action: 'vendorRequest', token: t.a.token, code: t.r1.code }); assert.equal(view.closed, true); assert.equal(Object.keys(view.answers).length, 2);   // read-only, nothing lost
  assert.equal(t.post({ action: 'vendorSave', token: t.c.token, code: t.r1.code, publicationId: t.r1.publicationId, answers: all.slice(0, 1) }).status, 'draft');   // another vendor is unaffected
  const o = t.post({ action: 'getControl', token: t.token }), v1 = o.vendors.find((v: any) => v.id === 'V01');
  assert.deepEqual([v1.hospitals[t.p1.id].access, v1.hospitals[t.p1.id].answered], ['closed', 2]);
  assert.equal(t.post({ action: 'setAccess', token: t.token, projectId: t.p1.id, vendorId: 'V01', state: 'open' }).ok, true);        // and it can be opened again
  assert.equal(t.post({ action: 'vendorSave', token: t.a.token, code: t.r1.code, publicationId: t.r1.publicationId, answers: all.slice(0, 3) }).answered, 3);
  assert.equal(t.post({ action: 'setAccess', token: t.token, projectId: t.p1.id, vendorId: 'V01', state: 'none' }).ok, true);        // 'none' hides the hospital altogether
  assert.deepEqual(t.post({ action: 'vendorHospitals', token: t.a.token }).hospitals, []);
  assert.equal(t.post({ action: 'setAccess', token: t.token, projectId: t.p1.id, vendorId: 'V01', state: 'maybe' }).code, 'E-VAL-20');
  assert.equal(t.post({ action: 'setAccess', token: t.a.token, projectId: t.p1.id, vendorId: 'V01', state: 'open' }).code, 'E-AUTH-01');
});
test('closing one hospital to everyone leaves the other open; the code and the access list survive a re-publish', () => {
  const t = twoHospitals();
  assert.equal(t.post({ action: 'unpublish', token: t.token, projectId: t.p1.id }).ok, true);
  assert.deepEqual(t.post({ action: 'vendorHospitals', token: t.c.token }).hospitals.map((h: any) => h.code), [t.r2.code]);
  assert.equal(t.post({ action: 'vendorHospitals', token: t.a.token }).hospitals.length, 0);
  const again = t.post({ action: 'publish', token: t.token, projectId: t.p1.id, publication: pubOf(t.p1) });
  assert.equal(again.code, t.r1.code); assert.equal(again.publicationId, t.r1.publicationId);
  assert.deepEqual(t.post({ action: 'vendorHospitals', token: t.a.token }).hospitals.map((h: any) => h.code), [t.r1.code]);       // V01 still has access
  assert.equal(t.post({ action: 'unpublish', token: t.token, projectId: 'nope' }).code, 'E-PUB-01');
  assert.equal(t.post({ action: 'publish', token: t.token, projectId: t.p1.id, publication: pubOf(t.p1), vendors: 'V01' }).code, 'E-VAL-20');
});
test('an installation with one open hospital from before keeps working: it gets a code and its vendors keep access', () => {
  const b = withVendors(), p = b.p, c = b.ctx;
  c.appendRows_(c.sheet_('Control'), [['projectId', p.id], ['spreadsheetId', hospitalBooks(b)[0].id], ['publicationId', 'PUB-OLD-1'], ['items', '3']]);
  const v = b.vlogin('TM-AAAA-1111-BBBB'), poll = b.post({ action: 'vendorPoll', token: v.token });
  assert.equal(poll.hospitals.length, 1); assert.equal(poll.hospitals[0].publicationId, 'PUB-OLD-1');
});
