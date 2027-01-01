"use strict";
const admin = require("firebase-admin");
const crypto = require("crypto");

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: (process.env.FIREBASE_PRIVATE_KEY || "").replace(
        /\\n/g,
        "\n",
      ),
    }),
  });
}
const db = admin.firestore();
db.settings({ preferRest: true }); // faster cold starts
const FV = admin.firestore.FieldValue;
const TS = admin.firestore.Timestamp;

const send = (code, obj, headers = {}) => ({
  statusCode: code,
  headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    ...headers,
  },
  body: JSON.stringify(obj),
});
const fail = (code, error) => send(code, { success: false, error });
const E = (status, message) => Object.assign(new Error(message), { status });
const parse = (e) => {
  try {
    return JSON.parse(e.body || "{}") || {};
  } catch {
    return {};
  }
};
const rnd = (n) => crypto.randomBytes(n).toString("hex");
const code = () => crypto.randomBytes(9).toString("base64url");
const ms = (t) =>
  t && t.toMillis ? t.toMillis() : t ? new Date(t).getTime() : null;
const ser = (d) => {
  const o = { id: d.id, ...d.data() };
  for (const k in o) if (o[k] && o[k].toMillis) o[k] = o[k].toMillis();
  return o;
};
const cnt = async (q) => (await q.count().get()).data().count;
async function delRefs(refs) {
  for (let i = 0; i < refs.length; i += 400) {
    const b = db.batch();
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
}
const delWhere = async (q) => {
  const s = await q.select().get();
  await delRefs(s.docs.map((d) => d.ref));
  return s.size;
};
async function writeAll(pairs) {
  for (let i = 0; i < pairs.length; i += 400) {
    const b = db.batch();
    pairs.slice(i, i + 400).forEach(([ref, data]) => b.set(ref, data));
    await b.commit();
  }
}

// ---- passwords (scrypt; legacy base64 accepted once, then upgraded) ----
const hashPw = (pw) => {
  const s = crypto.randomBytes(16).toString("hex");
  return `scrypt$${s}$${crypto.scryptSync(pw, s, 64).toString("hex")}`;
};
const checkPw = (pw, stored = "") => {
  let a, b;
  if (stored.startsWith("scrypt$")) {
    const [, s, h] = stored.split("$");
    a = Buffer.from(h, "hex");
    b = crypto.scryptSync(pw, s, 64);
  } else {
    a = Buffer.from(Buffer.from(pw).toString("base64"));
    b = Buffer.from(stored);
  }
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// ---- admin session (cookie, cached 60s per warm instance) ----
const sessions = new Map();
const cookie = (e, n) => {
  const m = (e.headers.cookie || "")
    .split(/;\s*/)
    .find((c) => c.startsWith(n + "="));
  return m ? m.slice(n.length + 1) : "";
};
async function isAdmin(sid) {
  if (!/^[a-f0-9]{64}$/.test(sid)) return false;
  const c = sessions.get(sid);
  if (c && c > Date.now()) return true;
  const d = await db.collection("admin_sessions").doc(sid).get();
  if (!d.exists) return false;
  const exp = d.data().expiresAt;
  if (exp < Date.now()) {
    d.ref.delete().catch(() => {});
    return false;
  }
  sessions.set(sid, Math.min(exp, Date.now() + 60000));
  return true;
}

// ---- anti-cheat log sanitising + server-side risk score ----
const num = (v, max = 9999) => Math.min(Math.max(Math.floor(+v) || 0, 0), max);
const CTR = [
  "tabSwitches",
  "fullscreenExits",
  "copyAttempts",
  "pasteAttempts",
  "blurEvents",
  "rapidAnswers",
  "excessiveChanges",
  "duplicateTabs",
  "blockedKeys",
];
function cleanLog(l) {
  l = l && typeof l === "object" ? l : {};
  const o = {};
  CTR.forEach((k) => (o[k] = num(l[k])));
  o.patterns = (Array.isArray(l.patterns) ? l.patterns : [])
    .slice(-60)
    .map((p) => ({
      type: String((p && p.type) || "").slice(0, 30),
      at: num(p && p.at, 9e15),
    }));
  const d = l.device && typeof l.device === "object" ? l.device : {};
  o.device = {};
  ["userAgent", "platform", "language", "screen", "timezone"].forEach(
    (k) => (o.device[k] = String(d[k] || "").slice(0, 200)),
  );
  o.device.cores = num(d.cores, 512);
  o.device.memory = num(d.memory, 512);
  o.timings = {};
  Object.entries(l.timings && typeof l.timings === "object" ? l.timings : {})
    .slice(0, 500)
    .forEach(([k, v]) => (o.timings[k.slice(0, 40)] = num(v, 36e5)));
  return o;
}
const risk = (l, loads = 1) =>
  Math.min(
    100,
    l.tabSwitches * 10 +
      l.fullscreenExits * 12 +
      Math.max(loads - 1, 0) * 15 +
      l.copyAttempts * 5 +
      l.pasteAttempts * 5 +
      l.blurEvents * 2 +
      l.rapidAnswers * 3 +
      l.excessiveChanges * 5 +
      l.duplicateTabs * 25,
  );
const norm = (s) =>
  String(s ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
// true = right, false = wrong, null = awaiting review
const judge = (q, a) => {
  if (q.type !== "written") return q.options[a]?.correct === true;
  if ((q.answers || []).some((x) => norm(x) === norm(a))) return true;
  return q.manual ? null : false;
};
const answered = (q, a) =>
  q.type === "written"
    ? typeof a === "string" && a.trim() !== ""
    : Number.isInteger(a) && a < q.options.length;
const points = (ok, m, neg) => (ok === true ? m : ok === false ? -neg * m : 0);
const negOf = (e) => Math.min(Math.max(+e.negativeMarking || 0, 0), 1);
const tally = (raw, max, passPercent, detailed) => {
  const score = Math.max(0, Math.round(raw * 100) / 100);
  const percentage = max ? Math.round((score / max) * 100) : 0;
  const pending = Object.values(detailed).includes(null);
  return {
    score,
    percentage,
    passed: passPercent && !pending ? percentage >= passPercent : null,
  };
};
// shortcut: one doc, ~1 write/s; shard if exams outgrow
const bump = (k) =>
  db
    .doc("meta/rev")
    .set({ [k]: Date.now() + Math.random() }, { merge: true })
    .catch(() => {});
module.exports = {
  admin,
  db,
  FV,
  TS,
  send,
  fail,
  E,
  parse,
  rnd,
  code,
  ms,
  ser,
  cnt,
  delRefs,
  delWhere,
  writeAll,
  hashPw,
  checkPw,
  sessions,
  cookie,
  isAdmin,
  cleanLog,
  risk,
  judge,
  answered,
  points,
  negOf,
  tally,
  bump,
};
