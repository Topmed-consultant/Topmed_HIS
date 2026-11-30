import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faHouse, faXmark } from '@fortawesome/free-solid-svg-icons';
import logo from '../../assets/topmed-logo.svg';
import { paths, useBack } from '../../app/navigation';
import { DeviceCard } from './DeviceCard';
import { errors, type Audience, type Lang } from './errors';
import { guides, type Section } from './guides';
import { HELP_LANG_KEY as KEY, initialLang } from './lang';

const UI = {
  en: { code: 'Code', meaning: 'What it means', action: 'What to do', search: 'Type a code or a word, for example E-NET-01', none: 'No code matches.', contents: 'Contents', back: 'Back', home: 'Home', close: 'Close help' },
  ar: { code: 'الكود', meaning: 'معناه', action: 'ماذا تفعل', search: 'اكتب كودًا أو كلمة، مثل E-NET-01', none: 'لا يوجد كود مطابق.', contents: 'المحتويات', back: 'رجوع', home: 'الرئيسية', close: 'إغلاق المساعدة' },
};

const DOT: Record<string, string> = { green: 'bg-green-600', amber: 'bg-amber-500', red: 'bg-brand', gray: 'bg-muted' };
const COLOUR_NAME: Record<Lang, Record<string, string>> = { en: { green: 'green', amber: 'amber', red: 'red', gray: 'grey' }, ar: { green: 'أخضر', amber: 'أصفر', red: 'أحمر', gray: 'رمادي' } };
/** Text with {green} {amber} {red} {gray} markers: each becomes a coloured dot (with a spoken name for screen readers). */
function Rich({ text, lang }: { text: string; lang: Lang }) {
  return <>{text.split(/(\{(?:green|amber|red|gray)\})/).map((part, i) => {
    const m = /^\{(green|amber|red|gray)\}$/.exec(part);
    return m ? <span key={i} role="img" aria-label={COLOUR_NAME[lang][m[1]]} className={`mx-1 inline-block h-3 w-3 -translate-y-px rounded-full align-middle ${DOT[m[1]]}`} /> : <span key={i}>{part}</span>;
  })}</>;
}

function ErrorTable({ audience, lang }: { audience: Audience; lang: Lang }) {
  const [q, setQ] = useState('');
  const ui = UI[lang];
  const rows = useMemo(() => errors.filter(e => (e.who === 'both' || e.who === audience)
    && (!q.trim() || `${e.code} ${e[lang].meaning} ${e[lang].action}`.toLowerCase().includes(q.trim().toLowerCase()))), [audience, lang, q]);
  return (
    <div>
      <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={ui.search} aria-label={ui.search} className="mb-3 w-full rounded-xl border border-line bg-surface px-3 py-2.5" />
      {rows.length === 0 ? <p className="text-muted">{ui.none}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead><tr className="text-muted"><th className="py-2 pe-4 text-start font-medium">{ui.code}</th><th className="py-2 pe-4 text-start font-medium">{ui.meaning}</th><th className="py-2 text-start font-medium">{ui.action}</th></tr></thead>
            <tbody>{rows.map(e => (
              <tr key={e.code} className="border-t border-line align-top">
                <td className="py-3 pe-4"><code dir="ltr" className="whitespace-nowrap rounded-md bg-surface px-2 py-0.5">{e.code}</code></td>
                <td className="py-3 pe-4">{e[lang].meaning}</td><td className="py-3">{e[lang].action}</td>
              </tr>))}</tbody>
          </table>
        </div>)}
    </div>
  );
}

function Block({ sec, audience, lang }: { sec: Section; audience: Audience; lang: Lang }) {
  return (
    <section id={sec.id} className={`mb-5 scroll-mt-24 rounded-card border p-7 ${sec.tone === 'safety' ? 'border-brand/40 bg-brand-soft' : 'border-line bg-white'}`}>
      <h2 className="text-xl font-semibold">{sec.title}</h2>
      <div className="mb-4 mt-2 h-1 w-12 rounded bg-brand" />
      {sec.steps && <ol className="list-decimal space-y-2 ps-6">{sec.steps.map(s => <li key={s}><Rich text={s} lang={lang} /></li>)}</ol>}
      {sec.bullets && <ul className="list-disc space-y-2 ps-6">{sec.bullets.map(s => <li key={s}><Rich text={s} lang={lang} /></li>)}</ul>}
      {sec.table && (
        <div className="overflow-x-auto"><table className="w-full min-w-[480px] border-collapse text-sm">
          <thead><tr className="text-muted">{sec.table.head.map(h => <th key={h} className="py-2 pe-4 text-start font-medium"><Rich text={h} lang={lang} /></th>)}</tr></thead>
          <tbody>{sec.table.rows.map(r => <tr key={r[0]} className="border-t border-line align-top">{r.map((c, i) => <td key={i} className={`py-3 pe-4 ${i === 0 ? 'font-medium' : ''}`}><Rich text={c} lang={lang} /></td>)}</tr>)}</tbody>
        </table></div>)}
      {sec.special === 'errors' && <ErrorTable audience={audience} lang={lang} />}
      {sec.special === 'device' && <DeviceCard audience={audience} lang={lang} />}
    </section>
  );
}

/** `standalone`: draws its own header (used when signed out, and for vendors). Inside the staff app the normal header is already there. */
export default function HelpPage({ audience, standalone = true }: { audience: Audience; standalone?: boolean }) {
  const [lang, setLang] = useState<Lang>(() => initialLang(audience));
  const g = guides[audience][lang], ui = UI[lang];
  const home = audience === 'staff' ? paths.projects() : '/vendor';
  const back = useBack(home);
  const pick = (l: Lang) => { setLang(l); try { localStorage.setItem(KEY, l); } catch { /* ignore */ } };
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <>
      {standalone && (
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-white px-7 py-3">
          <Link to={home} aria-label="Home"><img src={logo} alt="TopMed" className="h-9" /></Link>
          <span className="flex-1 font-medium">{audience === 'staff' ? 'HIS Selection Tool' : 'Vendor portal'}</span>
          <button type="button" onClick={back} className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-surface"><FontAwesomeIcon icon={faArrowLeft} className="me-2" />{ui.back}</button>
          <Link to={home} className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-surface"><FontAwesomeIcon icon={faHouse} className="me-2" />{ui.home}</Link>
        </header>)}
      <div className="mx-auto grid max-w-[1200px] gap-6 px-7 py-6 lg:grid-cols-[240px_1fr]" dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
        <aside className="hidden self-start lg:sticky lg:top-24 lg:block">
          <p className="mb-2 px-3 text-sm font-medium text-muted">{ui.contents}</p>
          {g.sections.map(s => <button key={s.id} type="button" onClick={() => jump(s.id)} className="block w-full rounded-xl px-3 py-2 text-start text-sm hover:bg-white">{s.title}</button>)}
        </aside>
        <main>
          <section className="mb-5 rounded-card border border-line bg-white p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-3xl font-semibold">{g.title}</h1>
              <div className="flex items-center gap-3">
                <div role="group" aria-label="Language" className="flex overflow-hidden rounded-xl border border-line" dir="ltr">
                  {(['en', 'ar'] as const).map(l => <button key={l} type="button" aria-pressed={lang === l} onClick={() => pick(l)}
                    className={`px-4 py-2 text-sm font-medium ${lang === l ? 'bg-brand text-white' : 'bg-white hover:bg-surface'}`}>{l === 'en' ? 'English' : 'العربية'}</button>)}
                </div>
                <button type="button" onClick={back} aria-label={ui.close} title={ui.close} className="flex h-10 w-10 items-center justify-center rounded-xl border border-line text-lg hover:bg-surface"><FontAwesomeIcon icon={faXmark} /></button>
              </div>
            </div>
            <div className="mb-3 mt-2 h-1 w-16 rounded bg-brand" />
            <p className="text-muted"><Rich text={g.intro} lang={lang} /></p>
          </section>
          {g.sections.map(s => <Block key={s.id} sec={s} audience={audience} lang={lang} />)}
        </main>
      </div>
    </>
  );
}
