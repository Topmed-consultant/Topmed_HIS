import type { Audience, Lang } from './errors';

export interface Section {
  id: string; title: string; tone?: 'safety'; steps?: string[]; bullets?: string[];
  table?: { head: string[]; rows: string[][] }; special?: 'errors' | 'device';
}
export interface Guide { title: string; intro: string; sections: Section[] }

const staffEn: Guide = {
  title: "How to use the HIS Selection Tool", intro: "Everything you need during a client meeting, without calling IT. Your work is always saved on your device first, so a problem never costs you the interview.",
  sections: [
    { id: "before", title: "Before the meeting (1 minute)", bullets: [
      "Use Chrome or Edge on your own work laptop.",
      "Sign in with your @topmed.org email and the shared password.",
      "Check the badge at the top: it should say {green} “Saved and synced”.",
      "Open the interview in advance if the hospital is already created (Home).",
    ] },
    { id: "interview", title: "Run the interview", steps: [
      "On Home press “New interview”.",
      "Type the hospital name, tick every department the hospital needs, then press “Start with the first department”.",
      "In each department type, by hand, the interviewee’s name and role, your own name as interviewer and the interview date. They are never filled in for you and they stay exactly as typed, so each department can have its own interviewer and date.",
      "For every function press one answer: Must, Should, Could, Nice or Not required. Use the search box and filters to go faster.",
      "Anything the client needs that is not in the list: press “Add a requirement” at the bottom and, if you can, choose its theme. A theme is needed before it can be published, and you get a reminder when you save.",
      "Press “Save department”, wait for the {green} box, then “Continue to…” the next department.",
      "After the last department open Summary and press “Finish interview”. A list tells you what is missing. Once finished, the client’s answers are frozen: later corrections go through Review & Approve in the Evaluation Desk.",
    ] },
    { id: "review", title: "Review, weights and approval", steps: [
      "The client’s answers are the {green} ORIGINAL copy. They are never changed. All your edits happen in the working copy, the EDITED copy. The Google Sheet labels both clearly.",
      "Opening a hospital shows two cards: “Interview” and “Evaluation Desk” (you can switch between them at the top). The Desk is ONE page: a progress bar and five stages (Review & Approve, Publish, Vendor answers, Compare, Save comparison). Open any stage in any order. Weights, Priorities and Others are tabs inside Review & Approve, with a checklist beside them.",
      "Module weights: the 100 points are shared between the modules this hospital chose. They start as the TFAT weights scaled to 100. Type your own numbers; the total must be exactly 100. “Auto-balance” goes back to the start.",
      "Working priorities: open a department and change any priority you want to clean. A highlighted row has been changed from the client’s answer. “Undo my changes here” restores that department.",
      "Added requirements (Others): choose a theme for each one. “Approve and lock” stays off, and says why, while one has no theme.",
      "When the {red} list of problems at the top is empty, press “Approve and lock”. After that nothing can be changed: not the client’s answers, not the priorities, not the weights.",
      "Something must change after approval? Only an admin can press “Reopen” (on the lock banner), and must write the reason. A new department or big change to the client’s answers? Only an admin can press “Reopen interview”, also with a reason. It becomes an “updated” version: the system makes a NEW Google Sheet file named “<hospital> - updated v2” (a full copy, with the vendors’ answers and the saved comparison), and the work continues there. The first file stays exactly as it was. The new version must be approved and published again.",
    ] },
    { id: "priorities", title: "What the priorities mean", table: { head: ["Button", "Meaning"], rows: [
      ["Must", "Essential. The hospital cannot go live without it."],
      ["Should", "Important. Expected to be there."],
      ["Could", "Useful if available."],
      ["Nice", "A bonus."],
      ["Not required", "The client does not want it. It is left out of the score and vendors never see it."],
    ] } },
    { id: "status", title: "The status badge", table: { head: ["You see", "It means", "What to do"], rows: [
      ["{green} Saved and synced", "Everything is on the server.", "Nothing."],
      ["{amber} Saving… / syncing", "Being saved or sent.", "Wait a few seconds."],
      ["{red} Offline – saved on this device", "No internet. Your work is safe.", "Keep working. It is sent when the internet returns."],
      ["{red} Sync problem (or a warning message at the top)", "The server did not accept it.", "Press “Retry now”. Look up the code below."],
      ["{amber} Sign in to sync", "Your session ended.", "Press “Sign in again”. Nothing is lost."],
    ] } },
    { id: "arrived", title: "Make sure your work arrived", steps: [
      "Wait for the {green} “Saved and synced” badge.",
      "On Summary press “Open this hospital’s Google Sheet” and look at the tabs “Interview info” and “Client answers”.",
      "As a copy for yourself press “Download clean copy (Excel)”. A “File created” box confirms it.",
      "Before leaving the meeting room: {green} badge, or the Excel file downloaded.",
    ] },
    { id: "trouble", title: "If something goes wrong in the meeting", table: { head: ["What happens", "What to do"], rows: [
      ["The internet drops", "Keep working. Nothing is lost. Check the badge later."],
      ["Message: “Your work is not reaching the server”", "Press “Retry now”. If it still fails, carry on and finish later on the same laptop."],
      ["“Not saved – storage is blocked”", "Do not close the tab. On Summary press “Download clean copy (Excel)” as a backup, then use a normal (not private) window."],
      ["You closed the page by mistake", "Open the site again. The interview is on Home."],
      ["A department has a mistake in the client’s answers", "Before you finish the interview: on Summary press “Open”, fix it, press Save department again. After it is finished: fix it in Review & Approve (Priorities or Others tab). New departments need an admin to “Reopen interview”."],
      ["You are on a different laptop", "Home, then “Refresh from server”."],
      ["Message: “An interview changed on another device”", "On Home press “Resolve” and choose. “Keep both” is the safest: nothing is lost."],
      ["You see a code like E-…", "Look it up in “Error codes” below. It tells you exactly what to do."],
    ] } },
    { id: "vendors", title: "Publish to vendors and compare", steps: [
      "On the Evaluation Desk: all departments Saved, the review approved and the badge {green}, then “Publish to vendors”. The server refuses anything that is not approved. Vendors see only the requested functions: never the hospital name, your priorities or the weights. Several hospitals can be open at the same time: each one has a CODE (for example H-4F7K) and vendors know the hospital only by that code.",
      "On the Publish stage choose, vendor by vendor, who can answer this hospital (Open / Closed / No access). Open “Vendors”: add each vendor (name), copy its access code and send it with the portal link. The same page lets you cut one vendor off one hospital at any time: its answers are kept.",
      "Watch each vendor’s status there. When a vendor submits you also get an e-mail (to whoever published and to the admins). A “Response - <vendor>” tab appears by itself in the hospital’s Google Sheet: the vendor’s ORIGINAL answers, never changed. “Reopen” lets a vendor edit after submitting. “Close to vendors” (on the Publish stage) sends vendors back to “Waiting”; the answers already submitted stay and the later stages keep working.",
      "Open the “Vendor answers” stage to check each submitted vendor, correct an answer when needed (you must write the reason) and press “Mark as reviewed”. The vendor’s own answer stays; your correction is saved beside it (tab “Edited - <vendor>”) and the scores use the EDITED answer.",
      "Open “Compare” to review the ranking, then “Save comparison” to write it in the hospital’s Google Sheet. A warning appears if a vendor is not reviewed yet. The same stage gives the final report (Excel, or Print / Save as PDF).",
    ] },
    { id: "manage", title: "Archive, delete and fix conflicts", bullets: [
      "Archive hides a hospital from Home and deletes nothing. Open the “Archived” tab and press Restore any time.",
      "Delete is only for archived hospitals, and not while they are open to vendors. Its Google Sheet moves to the Drive bin and can be recovered for 30 days.",
      "Two laptops changed the same hospital? Press “Resolve” on it. “Keep both” is the safest: nothing is lost.",
      "Backups are on demand: open “Vendors” and press “Back up now” (for example before important changes). Copies are kept 30 days.",
    ] },
    { id: "safety", title: "Staying safe", tone: "safety", bullets: [
      "Never type patient names, IDs or any patient information. Record requirements only.",
      "On a shared computer: press Sign out when you finish, and never let the browser save the password.",
      "After everything is synced, use “Clear data on this device” below when the laptop is shared.",
      "Do not share the shared password or vendor access codes outside TopMed.",
      "Avoid public Wi-Fi. Lock your screen when you leave the room.",
    ] },
    { id: "errors", title: "Error codes", special: "errors" },
    { id: "device", title: "Clear data on this device", special: "device" },
  ],
};
const staffAr: Guide = {
  title: "دليل استخدام أداة اختيار الـ HIS", intro: "كل ما تحتاجه أثناء اجتماع العميل دون الحاجة إلى IT. شغلك يُحفظ على جهازك أولًا، فلا تضيع المقابلة بسبب أي مشكلة.",
  sections: [
    { id: "before", title: "قبل الاجتماع (دقيقة واحدة)", bullets: [
      "استخدم Chrome أو Edge على لابتوب العمل الخاص بك.",
      "سجّل الدخول ببريد @topmed.org وكلمة السر المشتركة.",
      "تأكد أن الشريط بالأعلى يقول {green} “Saved and synced”.",
      "افتح المقابلة مسبقًا لو المستشفى منشأة بالفعل (Home).",
    ] },
    { id: "interview", title: "إجراء المقابلة", steps: [
      "من Home اضغط “New interview”.",
      "اكتب اسم المستشفى، واختر كل الأقسام المطلوبة، ثم اضغط “Start with the first department”.",
      "في كل قسم اكتب بيدك اسم ووظيفة الشخص الذي تجلس معه، واسمك كـ interviewer، وتاريخ المقابلة. لا يُملأ شيء تلقائيًا ويبقى كما كتبته، فيمكن لكل قسم أن يكون له interviewer وتاريخ مختلفان.",
      "لكل function اضغط إجابة واحدة: Must أو Should أو Could أو Nice أو Not required. استخدم البحث والفلاتر للسرعة.",
      "أي طلب للعميل غير موجود في القائمة: اضغط “Add a requirement” في الأسفل، واختر الـ theme الخاص به إن أمكن. الـ theme مطلوب قبل النشر، وستظهر لك رسالة تذكير عند الحفظ.",
      "اضغط “Save department”، انتظر المربع {green}، ثم “Continue to…” للقسم التالي.",
      "بعد آخر قسم افتح Summary واضغط “Finish interview”. قائمة تخبرك بما ينقص. بعد الإنهاء تُجمَّد إجابات العميل: أي تصحيح لاحق يتم من Review & Approve في Evaluation Desk.",
    ] },
    { id: "review", title: "المراجعة والأوزان والاعتماد", steps: [
      "إجابات العميل هي النسخة الأصلية ORIGINAL {green}. لا تتغير أبدًا. كل تعديلاتك تتم في نسخة العمل، وهي النسخة المعدّلة EDITED. وGoogle Sheet يكتب بوضوح أيهما أيهما.",
      "عند فتح أي مستشفى تظهر بطاقتان: “Interview” و“Evaluation Desk” (وتنتقل بينهما من أعلى الصفحة). الـ Desk صفحة واحدة: شريط تقدم وخمس مراحل (Review & Approve وPublish وVendor answers وCompare وSave comparison). افتح أي مرحلة بأي ترتيب. Weights وPriorities وOthers تابات داخل Review & Approve ومعها checklist.",
      "أوزان الـ modules: الـ 100 نقطة تُوزّع على الـ modules التي اختارها المستشفى. تبدأ بأوزان TFAT بعد ضبطها لتساوي 100. اكتب أرقامك؛ والمجموع يجب أن يكون 100 بالضبط. “Auto-balance” يعيدها للبداية.",
      "أولويات العمل: افتح قسمًا وغيّر أي أولوية تريد تنظيفها. الصف الملوّن تم تغييره عن إجابة العميل. “Undo my changes here” يعيد القسم كما كان.",
      "المتطلبات المضافة (Others): اختر theme لكل واحد. زر “Approve and lock” يبقى مغلقًا ويذكر السبب ما دام أحدها بدون theme.",
      "عندما تختفي قائمة {red} المشاكل بالأعلى اضغط “Approve and lock”. بعد ذلك لا يمكن تغيير أي شيء: لا إجابات العميل ولا الأولويات ولا الأوزان.",
      "تحتاج تغيير شيء بعد الاعتماد؟ الأدمن فقط يستطيع الضغط على “Reopen” (من شريط القفل) وعليه كتابة السبب. قسم جديد أو تغيير كبير في إجابات العميل؟ الأدمن فقط يضغط “Reopen interview” أيضًا مع سبب. تصبح نسخة “updated”: النسخة المعتمدة تبقى في تاب مستقل داخل Google Sheet، والجديدة تحتاج اعتمادًا ونشرًا من جديد.",
    ] },
    { id: "priorities", title: "معنى الأولويات", table: { head: ["الزر", "المعنى"], rows: [
      ["Must", "أساسي. لا يمكن تشغيل المستشفى بدونه."],
      ["Should", "مهم. متوقع وجوده."],
      ["Could", "مفيد إن وُجد."],
      ["Nice", "إضافة جيدة."],
      ["Not required", "العميل لا يريده. يُستبعد من التقييم ولا يراه الـ vendors."],
    ] } },
    { id: "status", title: "شريط الحالة", table: { head: ["ما تراه", "معناه", "ماذا تفعل"], rows: [
      ["{green} Saved and synced", "كل شيء على السيرفر.", "لا شيء."],
      ["{amber} Saving… / syncing", "جارٍ الحفظ أو الإرسال.", "انتظر ثوانٍ."],
      ["{red} Offline – saved on this device", "لا يوجد إنترنت. شغلك آمن.", "أكمل الشغل. يُرسل عند عودة الإنترنت."],
      ["{red} Sync problem (أو رسالة تحذير بالأعلى)", "السيرفر لم يقبل الإرسال.", "اضغط “Retry now” وابحث عن الكود بالأسفل."],
      ["{amber} Sign in to sync", "انتهت جلستك.", "اضغط “Sign in again”. لا شيء يضيع."],
    ] } },
    { id: "arrived", title: "تأكد أن شغلك وصل", steps: [
      "انتظر الشريط {green} “Saved and synced”.",
      "من Summary اضغط “Open this hospital’s Google Sheet” وراجع التابين “Interview info” و“Client answers”.",
      "كنسخة لك اضغط “Download clean copy (Excel)”. صندوق “File created” يؤكد ذلك.",
      "قبل مغادرة غرفة الاجتماع: شريط {green}، أو ملف Excel تم تحميله.",
    ] },
    { id: "trouble", title: "لو حدثت مشكلة أثناء الاجتماع", table: { head: ["ما يحدث", "ماذا تفعل"], rows: [
      ["انقطع الإنترنت", "أكمل الشغل. لا شيء يضيع. راجع الشريط لاحقًا."],
      ["رسالة: “Your work is not reaching the server”", "اضغط “Retry now”. إن استمرت أكمل وانتهِ لاحقًا على نفس اللابتوب."],
      ["“Not saved – storage is blocked”", "لا تغلق التبويب. من Summary اضغط “Download clean copy (Excel)” كنسخة احتياطية، ثم استخدم نافذة عادية (ليست Private)."],
      ["أغلقت الصفحة بالخطأ", "افتح الموقع من جديد. المقابلة موجودة في Home."],
      ["خطأ في إجابات العميل بقسم", "قبل إنهاء الـ interview: من Summary اضغط “Open”، صحّح، ثم Save department مجددًا. بعد الإنهاء: صحّح من Review & Approve (تاب Priorities أو Others). الأقسام الجديدة تحتاج أدمن يضغط “Reopen interview”."],
      ["تعمل من لابتوب مختلف", "Home ثم “Refresh from server”."],
      ["رسالة: “An interview changed on another device”", "من Home اضغط “Resolve” واختر. “Keep both” هو الأسلم: لا يضيع شيء."],
      ["ظهر كود مثل E-…", "ابحث عنه في “أكواد الأخطاء” بالأسفل. سيخبرك بالضبط ماذا تفعل."],
    ] } },
    { id: "vendors", title: "النشر للـ vendors والمقارنة", steps: [
      "من Evaluation Desk: كل الأقسام Saved والمراجعة معتمدة والشريط {green}، ثم “Publish to vendors”. السيرفر يرفض أي شيء غير معتمد. الـ vendors يرون الـ functions المطلوبة فقط: لا اسم المستشفى ولا أولوياتك ولا الأوزان. يمكن فتح عدة مستشفيات في نفس الوقت: لكل مستشفى كود (مثل H-4F7K) والـ vendor يعرف المستشفى بالكود فقط.",
      "في مرحلة Publish اختر لكل vendor هل يستطيع الإجابة على هذه المستشفى (Open / Closed / No access). افتح “Vendors”: أضف كل vendor (الاسم)، انسخ كود الدخول وأرسله مع رابط البوابة.",
      "تابع حالة كل vendor هناك. عندما يسلّم أي vendor يصلك أيضًا إيميل (لمن نشر وللأدمن). ويظهر تلقائيًا تاب “Response - <vendor>” في Google Sheet المستشفى: إجابات الـ vendor الأصلية ORIGINAL ولا تتغير أبدًا. “Reopen” يتيح له التعديل بعد التسليم. “Close to vendors” (في مرحلة Publish) يعيد الـ vendors إلى “Waiting”؛ والإجابات المسلَّمة تبقى والمراحل التالية تعمل.",
      "افتح مرحلة “Vendor answers” لمراجعة كل vendor سلّم وتصحيح أي إجابة عند الحاجة (يجب كتابة السبب) ثم اضغط “Mark as reviewed”. إجابة الـ vendor تبقى كما هي، وتصحيحك يُحفظ بجانبها (تاب “Edited - <vendor>”) والدرجات تُحسب من الإجابة المعدّلة EDITED.",
      "افتح “Compare” لمراجعة الترتيب، ثم “Save comparison” لكتابته في Google Sheet المستشفى. يظهر تحذير إن كان vendor لم يُراجَع بعد. ومن نفس المرحلة تحصل على التقرير النهائي (Excel أو Print / Save as PDF).",
    ] },
    { id: "manage", title: "الأرشفة والحذف وحل التعارض", bullets: [
      "الأرشفة تخفي المستشفى من Home ولا تحذف شيئًا. افتح تبويب “Archived” واضغط Restore في أي وقت.",
      "الحذف للمستشفيات المؤرشفة فقط، وليس أثناء فتحها للـ vendors. ملف Google Sheet الخاص بها ينتقل إلى سلة Drive ويمكن استرجاعه 30 يومًا.",
      "لابتوبان عدّلا نفس المستشفى؟ اضغط “Resolve” عليها. “Keep both” هو الأسلم: لا يضيع شيء.",
      "النسخ الاحتياطي عند الطلب: افتح “Vendors” واضغط “Back up now” (مثلًا قبل تغييرات مهمة). النسخ تُحفظ 30 يومًا.",
    ] },
    { id: "safety", title: "للحفاظ على الأمان", tone: "safety", bullets: [
      "لا تكتب أبدًا أسماء مرضى أو أرقامهم أو أي بيانات مرضى. سجّل المتطلبات فقط.",
      "على جهاز مشترك: اضغط Sign out عند الانتهاء، ولا تسمح للمتصفح بحفظ كلمة السر.",
      "بعد اكتمال المزامنة استخدم “Clear data on this device” بالأسفل إذا كان الجهاز مشتركًا.",
      "لا تشارك كلمة السر المشتركة أو أكواد الـ vendors خارج TopMed.",
      "تجنب الـ Wi-Fi العام. اقفل الشاشة عند مغادرة الغرفة.",
    ] },
    { id: "errors", title: "أكواد الأخطاء", special: "errors" },
    { id: "device", title: "مسح البيانات من هذا الجهاز", special: "device" },
  ],
};
const vendorEn: Guide = {
  title: "How to use the Vendor portal", intro: "Tell TopMed how your product covers each requirement. Your answers save automatically, and you get a receipt when TopMed has received your submission.",
  sections: [
    { id: "start", title: "Getting started", steps: [
      "Open the portal link TopMed sent you.",
      "Enter your access code and your name, then press Continue.",
      "You see a list of hospital CODES (for example H-4F7K): these are the requests TopMed gave you. Open one, or type a code you were sent. You never see the hospital’s name.",
      "If you see “Waiting for the next request”, leave the page open. A code appears by itself when TopMed publishes one for you.",
    ] },
    { id: "answer", title: "Answering", steps: [
      "Choose a department on the left.",
      "For every requirement press one answer, and add a comment if useful (for example a version, a roadmap date or a partner product).",
      "Use “Unanswered only” to see what is left. A {red} bar marks an unanswered item.",
      "A “Partial” or “Almost” answer needs a short comment saying what is missing. You can save a draft without it, but Submit asks for it.",
    ] },
    { id: "meanings", title: "What the four answers mean", table: { head: ["Answer", "Choose it when"], rows: [
      ["Available", "Your product does this today."],
      ["Almost", "Nearly there: a small configuration or change remains."],
      ["Partial", "It covers only part of the requirement."],
      ["Not available", "Your product does not do this."],
    ] } },
    { id: "saved", title: "Your answers are saved automatically", bullets: [
      "On your device immediately, and to TopMed within a few seconds (the status says “Draft saved”).",
      "You can close the page and return later with the same code.",
      "If the internet drops, keep answering: it is sent when the connection returns.",
    ] },
    { id: "submit", title: "Submit, and make sure it arrived", steps: [
      "Answer every item, then press “Submit response” and confirm.",
      "Wait for “Submission confirmed” with a receipt number. Keep it or take a screenshot.",
      "No receipt means TopMed has not received it. You will see a {red} box “Your response was NOT submitted yet”: check the internet and press Submit again. It is safe to press it more than once.",
      "After submitting you cannot edit. Ask TopMed to reopen your response if something must change.",
      "Each code is a separate request with its own answers and its own Submit. If TopMed closes a code for you, your answers stay but cannot be changed.",
    ] },
    { id: "trouble", title: "If something goes wrong", table: { head: ["What happens", "What to do"], rows: [
      ["“The access code is not correct”", "Copy the code exactly as sent. If it still fails, contact your TopMed contact."],
      ["You see “Waiting for the next request”", "Nothing is open for you right now. Leave the page open."],
      ["You are offline", "Keep answering. Everything is saved on your device."],
      ["“This request was closed or replaced”", "Your answers are saved. Wait: the next request opens by itself."],
      ["You lost the receipt", "Ask TopMed. They can see it on their side."],
    ] } },
    { id: "safety", title: "Staying safe", tone: "safety", bullets: [
      "Do not share your access code.",
      "On a shared computer press Sign out, then use “Clear data on this device” below.",
      "Do not put confidential or patient information in comments.",
    ] },
    { id: "errors", title: "Error codes", special: "errors" },
    { id: "device", title: "Clear data on this device", special: "device" },
  ],
};
const vendorAr: Guide = {
  title: "دليل استخدام بوابة الـ Vendor", intro: "أخبر TopMed كيف يغطي منتجك كل متطلب. إجاباتك تُحفظ تلقائيًا، وتحصل على إيصال عندما تستلم TopMed تسليمك.",
  sections: [
    { id: "start", title: "البدء", steps: [
      "افتح رابط البوابة الذي أرسلته TopMed.",
      "اكتب كود الدخول واسمك ثم اضغط Continue.",
      "ستجد قائمة بأكواد المستشفيات (مثل H-4F7K): هذه هي الطلبات التي منحتك إياها TopMed. افتح أحدها أو اكتب كودًا أُرسل إليك. لن ترى اسم المستشفى أبدًا.",
      "إذا ظهرت “Waiting for the next request” اترك الصفحة مفتوحة. سيظهر كود تلقائيًا عندما تنشر TopMed طلبًا لك.",
    ] },
    { id: "answer", title: "الإجابة", steps: [
      "اختر القسم من القائمة على الجانب.",
      "لكل متطلب اضغط إجابة واحدة، وأضف تعليقًا إن لزم (مثل رقم نسخة أو موعد في الـ roadmap أو منتج شريك).",
      "استخدم “Unanswered only” لرؤية المتبقي. الشريط {red} يعني عنصرًا بلا إجابة.",
      "إجابة “Partial” أو “Almost” تحتاج تعليقًا قصيرًا يوضح ما الناقص. يمكنك حفظ مسودة بدونه لكن Submit يطلبه.",
    ] },
    { id: "meanings", title: "معنى الإجابات الأربع", table: { head: ["الإجابة", "اخترها عندما"], rows: [
      ["Available", "منتجك يفعل ذلك اليوم."],
      ["Almost", "قريب جدًا: يتبقى إعداد أو تغيير بسيط."],
      ["Partial", "يغطي جزءًا فقط من المتطلب."],
      ["Not available", "منتجك لا يفعل ذلك."],
    ] } },
    { id: "saved", title: "إجاباتك تُحفظ تلقائيًا", bullets: [
      "على جهازك فورًا، وإلى TopMed خلال ثوانٍ (تظهر “Draft saved”).",
      "يمكنك إغلاق الصفحة والعودة لاحقًا بنفس الكود.",
      "إذا انقطع الإنترنت واصل الإجابة: تُرسل عند عودة الاتصال.",
    ] },
    { id: "submit", title: "التسليم والتأكد من الوصول", steps: [
      "أجب عن كل العناصر، ثم اضغط “Submit response” وأكّد.",
      "انتظر “Submission confirmed” ومعها رقم الإيصال. احتفظ به أو التقط لقطة شاشة.",
      "عدم ظهور إيصال يعني أن TopMed لم تستلم. سيظهر صندوق {red} “Your response was NOT submitted yet”: افحص الإنترنت واضغط Submit مجددًا. لا مشكلة في الضغط أكثر من مرة.",
      "بعد التسليم لا يمكن التعديل. اطلب من TopMed إعادة فتح ردك إن لزم تغيير.",
      "كل كود طلب منفصل بإجاباته وتسليمه. إذا أغلقت TopMed كودًا لحسابك تبقى إجاباتك لكن لا يمكن تعديلها.",
    ] },
    { id: "trouble", title: "لو حدثت مشكلة", table: { head: ["ما يحدث", "ماذا تفعل"], rows: [
      ["“The access code is not correct”", "انسخ الكود كما أُرسل بالضبط. إن استمر الخطأ تواصل مع مسؤول TopMed."],
      ["تظهر “Waiting for the next request”", "لا يوجد طلب مفتوح لك الآن. اترك الصفحة مفتوحة."],
      ["أنت بلا إنترنت", "واصل الإجابة. كل شيء محفوظ على جهازك."],
      ["“This request was closed or replaced”", "إجاباتك محفوظة. انتظر: الطلب التالي يفتح تلقائيًا."],
      ["فقدت الإيصال", "اسأل TopMed. يمكنهم رؤيته من جانبهم."],
    ] } },
    { id: "safety", title: "للحفاظ على الأمان", tone: "safety", bullets: [
      "لا تشارك كود الدخول.",
      "على جهاز مشترك اضغط Sign out ثم استخدم “Clear data on this device” بالأسفل.",
      "لا تكتب معلومات سرية أو بيانات مرضى في التعليقات.",
    ] },
    { id: "errors", title: "أكواد الأخطاء", special: "errors" },
    { id: "device", title: "مسح البيانات من هذا الجهاز", special: "device" },
  ],
};

export const guides: Record<Audience, Record<Lang, Guide>> = { staff: { en: staffEn, ar: staffAr }, vendor: { en: vendorEn, ar: vendorAr } };
