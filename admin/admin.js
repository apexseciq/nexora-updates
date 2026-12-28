import { ADMIN, cleanDevice, csv, GitHub, importKey, licenseFor, longCode, parseRequest, seal, showDevice, Store, unseal } from './core.js';

/** بناء العناصر بالنص فقط: بيانات التجار تُعرض ولا تُنفّذ أبداً. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false).map((c) => (c instanceof Node ? c : String(c))));
  return el;
}
const app = document.getElementById('app'), note = document.getElementById('toast');
const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const day = (t) => new Date(t).toLocaleDateString('ar-IQ-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
let hide;
function toast(text, bad = false) { note.textContent = text; note.className = `on${bad ? ' bad' : ''}`; clearTimeout(hide); hide = setTimeout(() => { note.className = ''; }, 4500); }
const wa = (phone, text) => { const d = String(phone).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/\D/g, '').replace(/^00/, ''); return `https://wa.me/${d.startsWith('0') ? `964${d.slice(1)}` : d.length === 10 && d.startsWith('7') ? `964${d}` : d}${text ? `?text=${encodeURIComponent(text)}` : ''}`; };
const waLink = (phone, text, label, cls = '') => h('a', { className: `btn ${cls}`, href: wa(phone, text), target: '_blank', rel: 'noreferrer' }, label);
const field = (label, input, hint) => { input.id ||= `f${Math.random().toString(36).slice(2)}`; return h('div', { className: 'field' }, h('label', { htmlFor: input.id }, label), input, hint && h('p', { className: 'hint' }, hint)); };
/** زر ينفذ عملاً ويتعطل حتى ينتهي، ويعرض سبب الفشل. */
const act = (label, cls, work) => { const b = h('button', { type: 'button', className: `btn ${cls}` }, label); b.addEventListener('click', async () => { if (b.disabled) return; b.disabled = true; try { await work(); } catch (e) { toast(e.message, true); } b.disabled = false; }); return b; };

const KEY = 'nexora.admin';
/** صفحة GitHub بالصلاحية جاهزة، ويبقى على المبرمج اختيار المستودعين. */
const NEW_TOKEN = 'https://github.com/settings/personal-access-tokens/new?name=NEXORA+Admin&target_name=apexseciq&contents=write';
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
let store = null, tab = 'subscribers', query = '', filter = 'all';

function gate(message = '') {
  store = null;
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  const known = saved();
  const token = h('input', { type: 'password', autocomplete: 'off', dir: 'ltr', required: true }), pass = h('input', { type: 'password', autocomplete: 'current-password', dir: 'ltr', required: true });
  const error = h('p', { className: 'error', role: 'alert', hidden: !message }, message);
  const button = h('button', { className: 'btn main', type: 'submit' }, 'دخول');
  const form = h('form', { className: 'stack' }, h('div', {}, h('h1', {}, 'إدارة NEXORA ERP'), h('p', { className: 'muted' }, 'لفريق البرمجة فقط')), error,
    !known && field('مفتاح GitHub', token, 'Fine-grained token لمستودعي nexora-updates وnexora-admin بصلاحية Contents: Read and write. يُحفظ على هذا الجهاز مشفّراً بكلمة السر.'),
    !known && h('a', { className: 'btn', href: NEW_TOKEN, target: '_blank', rel: 'noreferrer' }, 'أنشئ مفتاحاً من GitHub'),
    field('كلمة السر', pass), h('div', { className: 'row' }, button, known && h('button', { type: 'button', className: 'btn quiet', onclick: () => { localStorage.removeItem(KEY); gate(); } }, 'مفتاح GitHub آخر')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); button.disabled = true; button.textContent = 'جارٍ الفتح'; error.hidden = true;
    try {
      const secret = known ? await unseal(pass.value, known) : token.value.trim();
      const github = new GitHub(secret);
      const box = await github.read(ADMIN, 'key.json');
      if (!box) throw new Error('لم أجد key.json في مستودع nexora-admin، أو المفتاح لا يصل إليه.');
      const key = await importKey(await unseal(pass.value, box.value));
      const next = new Store(github, key, (await github.call('/user')).login);
      await next.load();
      if (!known) localStorage.setItem(KEY, JSON.stringify(await seal(pass.value, secret)));
      store = next; touch(); render();
    } catch (err) { error.textContent = err.message; error.hidden = false; button.disabled = false; button.textContent = 'دخول'; }
  });
  app.replaceChildren(h('div', { className: 'gate' }, form));
  (known ? pass : token).focus();
}
// القفل بعد 30 دقيقة بلا استعمال
let idle;
const touch = () => { clearTimeout(idle); if (store) idle = setTimeout(() => gate('انقفلت الصفحة لعدم الاستعمال.'), 30 * 60_000); };
for (const e of ['pointerdown', 'keydown']) addEventListener(e, touch);

const TABS = { subscribers: 'المشتركون', create: 'كود جديد', notice: 'الإعلانات', releases: 'الإصدارات' };
function render() {
  const page = { subscribers, create, notice, releases }[tab]();
  app.replaceChildren(
    h('header', { className: 'top' }, h('div', { className: 'in' }, h('div', { className: 'brand' }, h('b', { dir: 'ltr' }, 'NEXORA'), h('span', { className: 'small' }, 'الإدارة'), h('bdi', { className: 'who small' }, store.me), h('button', { type: 'button', className: 'btn', onclick: () => gate() }, 'قفل')),
      h('nav', { role: 'tablist' }, Object.entries(TABS).map(([k, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; render(); } }, l))))),
    h('main', { className: 'page' }, page));
}

const badge = (r) => (r.status !== 'active' ? h('span', { className: 'tag bad' }, 'متوقف') : !r.published ? h('span', { className: 'tag wait' }, 'الكود غير منشور') : h('span', { className: 'tag' }, 'فعّال'));
function subscribers() {
  const all = store.data.subscribers, now = new Date(), month = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const fresh = all.filter((r) => r.createdAt >= month), sum = (rows) => rows.reduce((s, r) => s + Number(r.price || 0), 0);
  const list = h('div', { className: 'table' });
  const draw = () => {
    const q = query.trim().toLowerCase(), bare = q.replace(/-/g, '');
    const rows = all.filter((r) => (filter === 'all' || (filter === 'active') === (r.status === 'active')) && (!q || [r.shop, r.owner, r.phone, r.city, r.field, r.note, `#${r.n}`].join(' ').toLowerCase().includes(q) || (bare && [r.device, r.code.replace(/-/g, '')].some((x) => x.toLowerCase().includes(bare))))).sort((a, b) => b.createdAt - a.createdAt);
    list.replaceChildren(rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ['المحل', 'الهاتف', 'المدينة', 'الجهاز', 'المبلغ', 'التاريخ', 'الحالة'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, rows.map((r) => h('tr', { tabIndex: 0, onclick: () => details(r.n), onkeydown: (e) => { if (e.key === 'Enter') details(r.n); } },
        h('td', {}, h('strong', {}, h('bdi', {}, r.shop)), h('div', { className: 'small muted' }, h('bdi', {}, r.owner))), h('td', { 'data-l': 'الهاتف' }, h('bdi', { dir: 'ltr' }, r.phone)), h('td', { 'data-l': 'المدينة' }, r.city || '—'), h('td', { 'data-l': 'الجهاز' }, h('bdi', { dir: 'ltr' }, showDevice(r.device))), h('td', { 'data-l': 'المبلغ', className: 'num' }, r.price ? fmt(r.price) : '—'), h('td', { 'data-l': 'التاريخ' }, day(r.createdAt)), h('td', { 'data-l': 'الحالة' }, badge(r))))))
      : h('p', { className: 'empty' }, all.length ? 'لا يوجد مشترك يطابق البحث.' : 'لا يوجد مشتركون بعد. ابدأ من «كود جديد» والصق رسالة التاجر.'));
  };
  draw();
  return h('div', {}, h('dl', { className: 'stats' }, [['المشتركون', fmt(all.length)], ['جدد هذا الشهر', fmt(fresh.length)], ['متوقفون', fmt(all.filter((r) => r.status !== 'active').length)], ['المقبوض هذا الشهر', `${fmt(sum(fresh))} د.ع`], ['المقبوض كله', `${fmt(sum(all))} د.ع`]].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    h('div', { className: 'bar' }, h('input', { type: 'search', 'aria-label': 'بحث', placeholder: 'اسم أو هاتف أو رقم جهاز أو كود', value: query, oninput: (e) => { query = e.target.value; draw(); } }),
      h('select', { 'aria-label': 'الحالة', onchange: (e) => { filter = e.target.value; draw(); } }, [['all', 'الكل'], ['active', 'الفعّالون'], ['stopped', 'المتوقفون']].map(([v, l]) => h('option', { value: v, selected: v === filter }, l))),
      act('تحديث', '', async () => { await store.load(); render(); }), h('button', { type: 'button', className: 'btn', onclick: exportCsv }, 'تنزيل Excel')), list);
}
function exportCsv() {
  const a = h('a', { href: URL.createObjectURL(new Blob([csv(store.data.subscribers)], { type: 'text/csv' })), download: `nexora-subscribers-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const FIELDS = [['shop', 'اسم المحل'], ['owner', 'صاحب المحل'], ['phone', 'الهاتف', { type: 'tel', dir: 'ltr' }], ['city', 'المدينة'], ['field', 'النشاط'], ['price', 'المبلغ المقبوض (د.ع)', { inputMode: 'numeric', dir: 'ltr' }]];
function editor(v = {}) {
  const inputs = Object.fromEntries(FIELDS.map(([k, , p]) => [k, h('input', { ...p, value: v[k] ?? '', maxLength: 120 })]));
  const memo = h('textarea', { value: v.note ?? '', maxLength: 1000 });
  return {
    inputs, view: h('div', { className: 'stack' }, h('div', { className: 'grid2' }, FIELDS.map(([k, l]) => field(l, inputs[k]))), field('ملاحظة', memo)),
    read() {
      const out = { ...Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()])), note: memo.value.trim() };
      if (!out.shop) throw new Error('اكتب اسم المحل.');
      if (!out.phone) throw new Error('اكتب رقم الهاتف.');
      out.price = Number(out.price.replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[,\s]/g, '') || 0);
      if (!Number.isFinite(out.price) || out.price < 0) throw new Error('المبلغ غير صحيح.');
      return out;
    },
  };
}
function create() {
  const paste = h('textarea', { placeholder: 'الصق هنا رسالة طلب التفعيل كاملة' }), device = h('input', { dir: 'ltr', placeholder: '00000-00000', autocomplete: 'off' }), form = editor();
  let version = '';
  paste.addEventListener('input', () => {
    const v = parseRequest(paste.value);
    if (!v) return;
    device.value = v.device ? (cleanDevice(v.device) ? showDevice(cleanDevice(v.device)) : v.device) : ''; version = v.version;
    for (const [k, i] of Object.entries(form.inputs)) if (v[k]) i.value = v[k];
    toast('تعبأت البيانات من الرسالة');
  });
  return h('div', { className: 'panel stack' }, h('div', {}, h('h2', {}, 'إصدار كود تفعيل'), h('p', { className: 'muted' }, 'الكود يعمل على جهاز واحد مدى الحياة. الصق رسالة التاجر من الواتساب وتتعبأ البيانات وحدها.')),
    field('رسالة التاجر', paste), field('رقم الجهاز', device, 'يظهر للتاجر بشاشة التفعيل'), form.view,
    h('div', { className: 'row' }, act('ولّد الكود', 'main', async () => {
      const id = cleanDevice(device.value);
      if (!id) throw new Error('رقم الجهاز من 10 أحرف وأرقام، مثل 7K4P9-2QDM3.');
      try { const n = await store.issue({ ...form.read(), device: id, version }); tab = 'subscribers'; render(); details(n); toast('صدر الكود، أرسله للتاجر'); } catch (e) { if (e.existing) details(e.existing); else if (store.data.subscribers.some((s) => s.device === id)) { tab = 'subscribers'; render(); } throw e; }
    })));
}

const message = (r) => `السلام عليكم ${r.owner || r.shop}\nكود تفعيل NEXORA ERP:\n\n${r.code}\n\nاكتبه بشاشة التفعيل والنت شغال. الكود لهذا الجهاز فقط، ويبقى مدى الحياة.`;
function modal(title, body) {
  const d = h('dialog', { 'aria-label': title }, h('div', { className: 'head' }, h('h2', {}, title), h('button', { type: 'button', className: 'btn quiet', onclick: () => d.close() }, 'إغلاق')), h('div', { className: 'body stack' }, body));
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
const ask = (title, text, label, cls, work) => { const d = modal(title, [h('p', {}, text), h('div', { className: 'row' }, act(label, cls, async () => { await work(); d.close(); }), h('button', { type: 'button', className: 'btn', onclick: () => d.close() }, 'رجوع'))]); };
function details(n) {
  const r = store.data.subscribers.find((s) => s.n === n);
  if (!r) return;
  const again = (id = n) => { d.close(); render(); details(id); };
  const form = editor(r), edit = h('details', {}, h('summary', { className: 'btn' }, 'تعديل البيانات'), h('div', { className: 'stack gap' }, form.view, act('حفظ', 'main', async () => { await store.update(n, form.read()); toast('حُفظت البيانات'); again(); })));
  const d = modal(r.shop, [
    h('div', { className: 'row' }, badge(r), h('span', { className: 'muted' }, `ترخيص رقم ${r.n}`)),
    h('div', {}, h('p', { className: 'muted' }, 'كود التفعيل'), h('p', { className: 'code', dir: 'ltr' }, r.code)),
    h('div', { className: 'row' }, waLink(r.phone, message(r), 'أرسل الكود بالواتساب', 'ok'), act('نسخ الكود', '', async () => { await navigator.clipboard.writeText(r.code); toast('انتسخ الكود'); }),
      act('نسخ الكود الطويل (بلا نت)', '', async () => { await navigator.clipboard.writeText(longCode(await licenseFor(store.key, r))); toast('انتسخ الكود الطويل'); }),
      !r.published && act('انشر الكود', 'main', async () => { await store.publish(n); toast('انتشر الكود'); again(); })),
    h('dl', { className: 'info' }, [['صاحب المحل', r.owner || '—'], ['الهاتف', h('bdi', { dir: 'ltr' }, r.phone)], ['المدينة', r.city || '—'], ['النشاط', r.field || '—'], ['رقم الجهاز', h('bdi', { dir: 'ltr' }, showDevice(r.device))], ['المبلغ', `${fmt(r.price)} د.ع`], ['أصدره', h('bdi', {}, r.by)], ['التاريخ', day(r.createdAt)]].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    r.note && h('p', { className: 'panel' }, r.note), edit,
    h('div', { className: 'row' }, waLink(r.phone, '', 'محادثة واتساب'),
      r.status === 'active' ? h('button', { type: 'button', className: 'btn bad', onclick: () => ask('إيقاف التفعيل؟', `يصير نظام "${r.shop}" للقراءة فقط عند أول اتصال له بالنت. بياناته لا تُحذف، وتقدر ترجعه بأي وقت.`, 'إيقاف', 'bad', async () => { await store.setStatus(n, 'stopped'); toast('توقف التفعيل'); again(); }) }, 'إيقاف') : act('إعادة التشغيل', '', async () => { await store.setStatus(n, 'active'); toast('رجع التفعيل'); again(); }),
      h('button', { type: 'button', className: 'btn', onclick: () => { const to = h('input', { dir: 'ltr', placeholder: '00000-00000' }); const m = modal('نقل لجهاز آخر', [h('p', {}, 'يصدر كود جديد للجهاز الجديد، ويتوقف الجهاز القديم.'), field('رقم الجهاز الجديد', to), act('انقل', 'main', async () => { const id = cleanDevice(to.value); if (!id) throw new Error('رقم الجهاز غير صحيح.'); const next = await store.transfer(n, id); m.close(); toast('صدر كود للجهاز الجديد'); again(next); })]); } }, 'نقل لجهاز آخر'),
      h('button', { type: 'button', className: 'btn bad', onclick: () => ask('حذف المشترك؟', `يُحذف "${r.shop}" من القائمة ويتوقف كوده نهائياً. الإيقاف أفضل إذا احتمال يرجع.`, 'حذف نهائي', 'bad', async () => { await store.remove(n); toast('انحذف المشترك'); d.close(); render(); }) }, 'حذف')),
    h('details', {}, h('summary', { className: 'muted' }, 'السجل'), h('ul', { className: 'log' }, [...r.log].reverse().map((l) => h('li', {}, `${l.what}، ${day(l.t)}، `, h('bdi', {}, l.by))))),
  ]);
}

function notice() {
  const now = store.data.notice, text = h('textarea', { value: now?.text ?? '', maxLength: 400 });
  return h('div', { className: 'panel stack' }, h('div', {}, h('h2', {}, 'إعلان لكل المشتركين'), h('p', { className: 'muted' }, 'يظهر بالصفحة الرئيسية لكل نظام متصل بالنت خلال 6 ساعات. الملف عام، فلا تكتب فيه شيئاً خاصاً.')),
    field('النص', text), h('div', { className: 'row' }, act('نشر الإعلان', 'main', async () => { if (!text.value.trim()) throw new Error('اكتب نص الإعلان.'); await store.setNotice(text.value.trim()); toast('انتشر الإعلان'); render(); }), now && act('إزالة الإعلان', 'bad', async () => { await store.setNotice(''); toast('انزال الإعلان'); render(); })));
}
function releases() {
  const box = h('div', { className: 'panel stack' }, h('h2', {}, 'الإصدارات المنشورة'), h('p', { className: 'muted' }, 'جارٍ التحميل'));
  store.releases().then((rows) => box.replaceChildren(h('h2', {}, 'الإصدارات المنشورة'), h('p', { className: 'muted' }, 'عدد التنزيلات يشمل التثبيت الجديد والتحديث من داخل النظام.'), rows.length ? h('ul', { className: 'log' }, rows.map((r) => h('li', {}, h('strong', {}, h('bdi', {}, r.name || r.tag_name)), `، ${day(r.published_at)}، ${fmt(r.assets.filter((a) => a.name.endsWith('.exe')).reduce((s, a) => s + a.download_count, 0))} تنزيل`, r.body && h('p', { className: 'muted lines' }, r.body)))) : h('p', { className: 'empty' }, 'لا توجد إصدارات منشورة بعد.')), (e) => box.append(h('p', { className: 'error' }, e.message)));
  return box;
}
gate();
