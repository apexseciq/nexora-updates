/** منطق الإدارة بلا واجهة: الأكواد والتوقيع والتشفير ومستودع GitHub. */
export const OWNER = 'apexseciq', UPDATES = 'nexora-updates', ADMIN = 'nexora-admin';
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const enc = new TextEncoder(), dec = new TextDecoder();
export const toB64 = (bytes) => { let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); };
export const fromB64 = (s) => Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0));
const url64 = (bytes) => toB64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const unurl64 = (s) => fromB64(s.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (s.length % 4)) % 4));

const clean = (s) => String(s ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const crockford = (s) => s.replaceAll('O', '0').replace(/[IL]/g, '1');
export const cleanDevice = (s) => { const d = crockford(clean(s)); return /^[0-9A-HJKMNP-TV-Z]{10}$/.test(d) ? d : null; };
export const showDevice = (d) => `${d.slice(0, 5)}-${d.slice(5)}`;
export const newCode = () => { const c = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => ALPHABET[b & 31]).join(''); return `NX-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`; };
/** نفس تنظيف الكود في النظام (license.service.ts)، وإلا لن يجد الملف. */
export async function codePath(code) {
  const bare = crockford(clean(code).replace(/^NX(?=.{12}$)/, ''));
  return `licenses/${[...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(bare)))].map((b) => b.toString(16).padStart(2, '0')).join('')}.json`;
}

async function sign(key, value) {
  const p = JSON.stringify(value);
  return { p, s: toB64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(p))) };
}
export const licenseFor = (key, r) => sign(key, { v: 1, n: String(r.n), d: r.device, t: Date.now() });
export const longCode = ({ p, s }) => `NXL1.${url64(enc.encode(p))}.${url64(fromB64(s))}`;

/** طلب التفعيل كما يصل بالواتساب. يُقرأ السطر الآلي، وإن ضاع فالأسطر المكتوبة. */
export function parseRequest(text) {
  const m = /NXREQ:([\w-]+)/.exec(text ?? '');
  if (m) { try { const v = JSON.parse(dec.decode(unurl64(m[1]))); if (v && typeof v === 'object') return Object.fromEntries(['shop', 'owner', 'phone', 'city', 'field', 'device', 'version'].map((k) => [k, typeof v[k] === 'string' ? v[k].slice(0, 120) : ''])); } catch { /* نجرب الأسطر */ } }
  const line = (l) => new RegExp(`${l}:\\s*(.+)`).exec(text ?? '')?.[1]?.trim().slice(0, 120) ?? '';
  const v = { shop: line('المحل'), owner: line('صاحب المحل'), phone: line('الهاتف'), city: line('المدينة'), field: line('النشاط'), device: line('رقم الجهاز'), version: '' };
  return v.device || v.shop ? v : null;
}

const derive = async (pass, salt, iterations) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
export async function seal(pass, text) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iterations = 600_000;
  return { v: 1, iterations, salt: toB64(salt), iv: toB64(iv), data: toB64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derive(pass, salt, iterations), enc.encode(text))) };
}
export async function unseal(pass, box) {
  try { return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, await derive(pass, fromB64(box.salt), box.iterations), fromB64(box.data))); } catch { throw new Error('كلمة السر غير صحيحة.'); }
}
export const importKey = (jwk) => crypto.subtle.importKey('jwk', JSON.parse(jwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);

export class GitHub {
  constructor(token) { this.token = token; }
  async call(path, { method = 'GET', body } = {}) {
    let res;
    try { res = await fetch(`https://api.github.com${path}`, { method, cache: 'no-store', headers: { authorization: `Bearer ${this.token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' }, body: body && JSON.stringify(body) }); } catch { throw new Error('لا يوجد اتصال بالنت.'); }
    const data = await res.json().catch(() => null);
    if (res.ok) return data;
    const e = new Error(res.status === 401 ? 'مفتاح GitHub غير صحيح أو منتهي.' : res.status === 403 ? 'مفتاح GitHub لا يملك صلاحية الكتابة على المستودعين.' : `GitHub: ${data?.message ?? res.status}`);
    e.status = res.status;
    throw e;
  }
  async read(repo, path) {
    try {
      const f = await this.call(`/repos/${OWNER}/${repo}/contents/${path}`);
      // الملفات الأكبر من 1MB تُقرأ من الـ blob
      const content = f.content || (await this.call(`/repos/${OWNER}/${repo}/git/blobs/${f.sha}`)).content;
      return { sha: f.sha, value: JSON.parse(dec.decode(fromB64(content))) };
    } catch (e) { if (e.status === 404) return null; throw e; }
  }
  write(repo, path, value, message, sha) { return this.call(`/repos/${OWNER}/${repo}/contents/${path}`, { method: 'PUT', body: { message, content: toB64(enc.encode(JSON.stringify(value, null, repo === ADMIN ? 1 : 0))), ...(sha && { sha }) } }); }
  remove(repo, path, sha, message) { return this.call(`/repos/${OWNER}/${repo}/contents/${path}`, { method: 'DELETE', body: { message, sha } }); }
}

export const EMPTY = { next: 1, subscribers: [], dead: [], notice: null };
/** قاعدة المشتركين: ملف واحد بالمستودع الخاص. إذا عدّله مبرمج آخر بنفس اللحظة يُعاد التعديل على نسخته. */
export class Store {
  constructor(github, key, me) { Object.assign(this, { github, key, me, data: structuredClone(EMPTY), sha: undefined }); }
  async load() {
    const f = await this.github.read(ADMIN, 'data.json');
    this.data = { ...structuredClone(EMPTY), ...f?.value }; this.sha = f?.sha;
  }
  async change(message, mutate) {
    for (let attempt = 0; ; attempt++) {
      const next = structuredClone(this.data), result = mutate(next);
      try {
        const r = await this.github.write(ADMIN, 'data.json', next, message, this.sha);
        this.data = next; this.sha = r.content.sha;
        return result;
      } catch (e) {
        if (![409, 422].includes(e.status) || attempt === 3) throw e;
        await this.load();
      }
    }
  }
  entry(what) { return { t: Date.now(), by: this.me, what }; }
  find(d, n) { const r = d.subscribers.find((s) => s.n === n); if (!r) throw new Error('المشترك حذفه مبرمج آخر. حدّث الصفحة.'); return r; }

  /** المشترك يُحفظ أولاً ثم يُنشر كوده، فلا يخرج كود بلا صاحب. */
  async issue(v) {
    const code = newCode();
    const n = await this.change(`مشترك ${v.shop}`, (d) => {
      const same = d.subscribers.find((s) => s.device === v.device);
      if (same) throw Object.assign(new Error(`هذا الجهاز مسجل باسم "${same.shop}".`), { existing: same.n });
      const id = d.next++;
      d.subscribers.push({ ...v, n: id, code, status: 'active', published: false, createdAt: Date.now(), by: this.me, log: [this.entry('إصدار الكود')] });
      return id;
    });
    await this.publish(n);
    return n;
  }
  async publish(n) {
    const r = this.find(this.data, n), path = await codePath(r.code), old = await this.github.read(UPDATES, path);
    await this.github.write(UPDATES, path, await licenseFor(this.key, r), `license ${n}`, old?.sha);
    if (!r.published) await this.change(`نشر ${n}`, (d) => { this.find(d, n).published = true; });
  }
  update(n, v) { return this.change(`تعديل ${n}`, (d) => { Object.assign(this.find(d, n), v); }); }
  async setStatus(n, status) {
    await this.change(`${status === 'active' ? 'تشغيل' : 'إيقاف'} ${n}`, (d) => { const r = this.find(d, n); r.status = status; r.log.push(this.entry(status === 'active' ? 'إعادة التشغيل' : 'إيقاف التفعيل')); });
    await this.publishStatus();
  }
  async transfer(n, device) {
    const old = this.find(this.data, n).code, code = newCode();
    const id = await this.change(`نقل ${n}`, (d) => {
      const same = d.subscribers.find((s) => s.device === device);
      if (same) throw new Error(`هذا الجهاز مسجل باسم "${same.shop}".`);
      const r = this.find(d, n), next = d.next++;
      d.dead.push(String(r.n));
      r.log.push(this.entry(`نقل من ${showDevice(r.device)} إلى ${showDevice(device)}`));
      Object.assign(r, { n: next, device, code, status: 'active', published: false });
      return next;
    });
    await this.withdraw(old); await this.publish(id); await this.publishStatus();
    return id;
  }
  async remove(n) {
    const { code } = this.find(this.data, n);
    await this.change(`حذف ${n}`, (d) => { this.find(d, n); d.subscribers = d.subscribers.filter((s) => s.n !== n); d.dead.push(String(n)); });
    await this.withdraw(code); await this.publishStatus();
  }
  async withdraw(code) { const path = await codePath(code), f = await this.github.read(UPDATES, path); if (f) await this.github.remove(UPDATES, path, f.sha, 'license withdrawn'); }
  async setNotice(text) { await this.change('إعلان', (d) => { d.notice = text ? { id: String(Date.now()), text } : null; }); await this.publishStatus(); }
  /** ملف عام موقّع يقرؤه كل نظام: أرقام التراخيص المتوقفة والإعلان، بلا أي اسم أو هاتف. */
  async publishStatus() {
    const { subscribers, dead, notice } = this.data;
    const old = await this.github.read(UPDATES, 'status.json');
    const revoked = [...dead, ...subscribers.filter((s) => s.status !== 'active').map((s) => String(s.n))];
    await this.github.write(UPDATES, 'status.json', await sign(this.key, { t: Date.now(), revoked, notice }), 'status', old?.sha);
  }
  /** الأجهزة تتجاهل الملف الأقدم، فيكفي أن يطابق آخر حالة. */
  async releases() { return (await this.github.call(`/repos/${OWNER}/${UPDATES}/releases?per_page=30`)).filter((r) => !r.draft); }
}

export function csv(rows) {
  const cols = [['n', 'الرقم'], ['shop', 'المحل'], ['owner', 'صاحب المحل'], ['phone', 'الهاتف'], ['city', 'المدينة'], ['field', 'النشاط'], ['device', 'الجهاز'], ['code', 'الكود'], ['price', 'المبلغ'], ['status', 'الحالة'], ['date', 'التاريخ'], ['note', 'ملاحظة']];
  const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };
  return `\uFEFF${[cols.map((c) => cell(c[1])), ...rows.map((r) => cols.map(([k]) => cell(k === 'date' ? new Date(r.createdAt).toISOString().slice(0, 10) : k === 'status' ? (r.status === 'active' ? 'فعّال' : 'متوقف') : r[k])))].map((r) => r.join(',')).join('\r\n')}`;
}
