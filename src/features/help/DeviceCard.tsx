import { useEffect, useState } from 'react';
import { ask } from '../../lib/confirm';
import { wipeDevice } from '../../lib/wipeDevice';
import { API_URL } from '../../services/api';
import { db } from '../../services/db';
import type { Audience, Lang } from './errors';

const T = {
  en: { body: "Removes interviews, drafts and your saved sign-in from this browser. Use it on a shared or borrowed computer once everything has reached TopMed. The button stays off until that is true.",
    button: "Clear data on this device", blocked: (n: number) => `${n} item${n > 1 ? 's have' : ' has'} not reached TopMed yet. Wait for “Saved and synced” (or the draft status) first.`,
    title: "Clear everything on this device?", confirm: "Clear data", localOnly: " There is no server copy in this setup, so this deletes the interviews for good.",
    message: "This signs you out and deletes the interviews, drafts and function list stored in this browser." },
  ar: { body: "يحذف المقابلات والمسودات وتسجيل الدخول المحفوظ من هذا المتصفح. استخدمه على جهاز مشترك أو مستعار بعد وصول كل شيء إلى TopMed. الزر يبقى مغلقًا إلى أن يتحقق ذلك.",
    button: "مسح البيانات من هذا الجهاز", blocked: (n: number) => `${n} عنصر لم يصل إلى TopMed بعد. انتظر “Saved and synced” (أو حالة المسودة) أولًا.`,
    title: "مسح كل شيء على هذا الجهاز؟", confirm: "مسح البيانات", localOnly: " لا توجد نسخة على السيرفر في هذا الإعداد، لذلك سيُحذف كل شيء نهائيًا.",
    message: "سيتم تسجيل خروجك وحذف المقابلات والمسودات وقائمة الـ functions المخزنة في هذا المتصفح." },
};

export function DeviceCard({ audience, lang }: { audience: Audience; lang: Lang }) {
  const t = T[lang];
  const [unsent, setUnsent] = useState<number | null>(null);
  useEffect(() => {                                           // read the real database, not screen state, so this is right even right after a reload
    let on = true;
    const read = async () => {
      try { const n = audience === 'staff' ? await db.outbox.count() : await db.vendorDrafts.filter(d => d.dirty && d.status !== 'submitted').count(); if (on) setUnsent(n); }
      catch { if (on) setUnsent(0); }
    };
    void read(); const every = setInterval(read, 3000);
    return () => { on = false; clearInterval(every); };
  }, [audience]);
  const blocked = unsent === null || unsent > 0;
  const click = async () => {
    const local = audience === 'staff' && !API_URL;
    if (await ask({ title: t.title, message: t.message + (local ? t.localOnly : ''), danger: true, confirmLabel: t.confirm })) await wipeDevice();
  };
  return (
    <div>
      <p className="text-muted">{t.body}</p>
      {unsent !== null && unsent > 0 && <p className="mt-3 rounded-xl bg-surface p-3 text-sm">{t.blocked(unsent)}</p>}
      <button type="button" disabled={blocked && !(audience === 'staff' && !API_URL && unsent === 0)} onClick={() => void click()}
        className="mt-4 rounded-xl border border-line px-5 py-2.5 font-medium hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50">{t.button}</button>
    </div>
  );
}
