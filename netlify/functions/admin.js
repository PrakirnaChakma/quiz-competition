"use strict";
const crypto = require("crypto");
const {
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
  points,
  negOf,
  tally,
  bump,
} = require("../lib/core");

const col = (n) => db.collection(n);
const str = (v, n) =>
  String(v == null ? "" : v)
    .trim()
    .slice(0, n);
const int = (v) => parseInt(v, 10) || 0;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const same = (a, b) => {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const setCookie = (sid) =>
  `sid=${sid}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${sid ? 43200 : 0}`;
const dateTS = (v) => (v ? TS.fromMillis(+v) : null);
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
const sig = (d) =>
  JSON.stringify([
    String(d.text || "")
      .trim()
      .toLowerCase(),
    (d.options || []).map((o) => [
      String(o.text || "")
        .trim()
        .toLowerCase(),
      !!o.correct,
    ]),
    d.type === "written" ? d.answers : 0,
  ]);
const TOKEN_RE = /^[A-Za-z0-9_-]{4,64}$/;
const tokenTaken = async (t) =>
  !(await col("participants").where("token", "==", t).limit(1).get()).empty;
const READS = [
  "me",
  "rev",
  "dashboard",
  "events.list",
  "questions.list",
  "participants.list",
  "results.list",
  "results.detail",
  "integrity.summary",
  "integrity.event",
];
const inEvent = async (eid) =>
  (await col("questions").where("eventId", "==", eid).get()).docs;
// leaving event keeps last copy in bank
async function release(docs) {
  if (!docs.length) return;
  const going = new Set(docs.map((d) => d.id));
  const all = await col("questions")
    .select("text", "options", "type", "answers")
    .get();
  const kept = new Set(
    all.docs.filter((d) => !going.has(d.id)).map((d) => sig(d.data())),
  );
  for (let i = 0; i < docs.length; i += 400) {
    const bt = db.batch();
    docs.slice(i, i + 400).forEach((d) => {
      const k = sig(d.data());
      if (kept.has(k)) return bt.delete(d.ref);
      kept.add(k);
      bt.update(d.ref, { eventId: null, isGlobal: true });
    });
    await bt.commit();
  }
}

// ---- whitelists (no mass assignment) ----
const EV = (d) => {
  const o = {
    name: str(d.name, 120),
    description: str(d.description, 2000),
    instructions: str(d.instructions, 4000),
    duration: clamp(int(d.duration) || 30, 1, 600),
    maxParticipants: clamp(int(d.maxParticipants) || 100, 1, 100000),
    isActive: !!d.isActive,
    resultVisible: !!d.resultVisible,
    welcomeImage: str(d.welcomeImage, 500),
    welcomeMessage: str(d.welcomeMessage, 4000),
    resultsHiddenImage: str(d.resultsHiddenImage, 500),
    resultsHiddenMessage: str(d.resultsHiddenMessage, 2000),
    shuffleQuestions: d.shuffleQuestions !== false,
    shuffleOptions: d.shuffleOptions !== false,
    showCorrectAnswers: d.showCorrectAnswers !== false,
    passPercent: clamp(+d.passPercent || 0, 0, 100),
    negativeMarking: clamp(+d.negativeMarking || 0, 0, 1),
    startDate: dateTS(d.startDate),
    endDate: dateTS(d.endDate),
  };
  if (!o.name) throw E(400, "Event name required");
  return o;
};
const QS = (d) => {
  const written = d.type === "written";
  const options = (!written && Array.isArray(d.options) ? d.options : [])
    .map((o) => ({
      text: str(o && o.text, 1000),
      image: str(o && o.image, 500),
      correct: !!(o && o.correct === true),
    }))
    .filter((o) => o.text || o.image);

  if (!written && (options.length < 2 || options.length > 8))
    throw E(400, "Need 2 to 8 options");

  if (!written && options.filter((o) => o.correct).length !== 1)
    throw E(400, "Mark exactly 1 correct option");

  // shortcut: "|" splits answers, so answers cannot contain it
  const answers = written
    ? (Array.isArray(d.answers)
        ? d.answers
        : String(d.answers || "").split("|")
      )
        .map((a) => str(a, 500))
        .filter(Boolean)
        .slice(0, 20)
    : [];

  const text = str(d.text, 3000);
  if (!text) throw E(400, "Question text required");

  return {
    type: written ? "written" : "mcq",
    answers,
    manual: written && (!!d.manual || !answers.length),
    text,
    options,
    category: str(d.category, 60) || "General",
    difficulty: ["easy", "medium", "hard"].includes(d.difficulty)
      ? d.difficulty
      : "medium",
    order: int(d.order),
    marks: clamp(int(d.marks) || 1, 1, 100),
    image: str(d.image, 500),
    explanation: str(d.explanation, 2000),
  };
};
const META = (m) => {
  m = m || {};
  return {
    name: str(m.name, 120),
    institution: str(m.institution, 160),
    className: str(m.className || m.class, 60),
    contact: str(m.contact, 40),
    studentId: str(m.studentId, 40),
    picture: str(m.picture, 500),
  };
};

// ---- public (no session) ----
const PUBLIC = {
  async login(b, e) {
    await sleep(300);
    const ref = col("admin").doc("settings"),
      d = await ref.get();
    if (!d.exists) throw E(404, "Admin not set up. Open /admin-setup.html");
    const a = d.data();
    if (a.lockedUntil && ms(a.lockedUntil) > Date.now())
      throw E(
        423,
        `Locked. Retry in ${Math.ceil((ms(a.lockedUntil) - Date.now()) / 60000)} min`,
      );
    const pw = String(b.password || "");
    if (!pw || !checkPw(pw, a.passwordHash)) {
      const n = (a.loginAttempts || 0) + 1;
      await ref.update(
        n >= 5
          ? {
              loginAttempts: 0,
              lockedUntil: TS.fromMillis(Date.now() + 30 * 60000),
            }
          : { loginAttempts: n },
      );
      throw E(401, "Wrong password");
    }
    const upd = {
      lastLogin: FV.serverTimestamp(),
      loginAttempts: 0,
      lockedUntil: null,
    };
    if (!String(a.passwordHash).startsWith("scrypt$")) {
      upd.passwordHash = hashPw(pw);
      upd.salt = "scrypt";
    }
    await ref.update(upd);
    const sid = rnd(32);
    await col("admin_sessions")
      .doc(sid)
      .set({
        createdAt: FV.serverTimestamp(),
        expiresAt: Date.now() + 12 * 3600e3,
        ua: str(e.headers["user-agent"], 200),
      });
    return send(200, { success: true }, { "Set-Cookie": setCookie(sid) });
  },
  async logout(b, e) {
    const sid = cookie(e, "sid");
    if (/^[a-f0-9]{64}$/.test(sid)) {
      sessions.delete(sid);
      await col("admin_sessions")
        .doc(sid)
        .delete()
        .catch(() => {});
    }
    return send(200, { success: true }, { "Set-Cookie": setCookie("") });
  },
  // Setup / forgotten password. Needs ADMIN_SETUP_KEY env var.
  async initialize(b) {
    await sleep(500);
    const key = process.env.ADMIN_SETUP_KEY;
    if (!key) throw E(403, "Set ADMIN_SETUP_KEY in Netlify env vars first");
    if (!same(b.setupKey || "", key)) throw E(403, "Wrong setup key");
    const pw = String(b.newPassword || "");
    if (pw.length < 8) throw E(400, "Password needs 8+ characters");
    await col("admin")
      .doc("settings")
      .set(
        {
          passwordHash: hashPw(pw),
          salt: "scrypt",
          loginAttempts: 0,
          lockedUntil: null,
          lastUpdated: FV.serverTimestamp(),
        },
        { merge: true },
      );
    await delWhere(col("admin_sessions"));
    sessions.clear();
    return send(200, { success: true });
  },
};

// ---- authed ----
const A = {
  async me() {
    return {};
  },
  async rev() {
    const r = (await db.doc("meta/rev").get()).data() || {};
    return { a: r.a || 0, s: r.s || 0 };
  },
  async "questions.remove"(b) {
    const ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 2000);
    if (ids.length)
      await release(
        (
          await db.getAll(...ids.map((i) => col("questions").doc(str(i, 80))))
        ).filter((s) => s.exists),
      );
    return {};
  },
  async "results.remove"(b) {
    const refs = (Array.isArray(b.ids) ? b.ids : [])
      .slice(0, 400)
      .map((i) => col("submissions").doc(str(i, 80)));
    if (!refs.length) return {};
    const bt = db.batch();
    for (const s of await db.getAll(...refs)) {
      if (!s.exists) continue;
      const p = await col("participants")
        .where("token", "==", s.id)
        .limit(1)
        .get();
      // orphan: delete. Else hide, blocks resubmission.
      p.empty ? bt.delete(s.ref) : bt.update(s.ref, { hidden: true });
    }
    await bt.commit();
    return {};
  },
  async "results.restore"(b) {
    const s = await col("submissions")
      .where("eventId", "==", str(b.eventId, 80))
      .where("hidden", "==", true)
      .limit(400)
      .get();
    const bt = db.batch();
    s.docs.forEach((d) => bt.update(d.ref, { hidden: FV.delete() }));
    await bt.commit();
    return {};
  },

  async changePassword(b, sid) {
    const ref = col("admin").doc("settings"),
      a = (await ref.get()).data() || {};
    if (!checkPw(String(b.currentPassword || ""), a.passwordHash))
      throw E(401, "Current password wrong");
    const pw = String(b.newPassword || "");
    if (pw.length < 8) throw E(400, "Password needs 8+ characters");
    await ref.update({
      passwordHash: hashPw(pw),
      salt: "scrypt",
      lastUpdated: FV.serverTimestamp(),
    });
    const s = await col("admin_sessions").get();
    await delRefs(s.docs.filter((d) => d.id !== sid).map((d) => d.ref));
    sessions.clear();
    return {};
  },
  async signOutAll(b, sid) {
    const s = await col("admin_sessions").get();
    await delRefs(s.docs.filter((d) => d.id !== sid).map((d) => d.ref));
    sessions.clear();
    return {};
  },

  async dashboard() {
    const wk = TS.fromMillis(Date.now() - 7 * 864e5),
      day = Date.now() - 864e5;
    const [qs, events, participants, submissions, gone, recent, evs, week] =
      await Promise.all([
        col("questions").select("text", "options", "type", "answers").get(),
        cnt(col("events")),
        cnt(col("participants")),
        cnt(col("submissions")),
        cnt(col("submissions").where("hidden", "==", true)),
        col("submissions")
          .orderBy("submittedAt", "desc")
          .limit(20)
          .select(
            "eventId",
            "token",
            "score",
            "maxScore",
            "percentage",
            "submittedAt",
            "hidden",
          )
          .get(),
        col("events").select("name", "isActive", "startDate", "endDate").get(),
        col("submissions")
          .where("submittedAt", ">", wk)
          .select("submittedAt", "hidden")
          .get(),
      ]);
    const names = {};
    evs.forEach((d) => (names[d.id] = d.data().name));
    const live = week.docs.map((d) => d.data()).filter((d) => !d.hidden);
    const daily = {};
    live.forEach((d) => {
      const k = new Date(ms(d.submittedAt)).toISOString().slice(0, 10);
      daily[k] = (daily[k] || 0) + 1;
    });
    const days = Array.from({ length: 7 }, (_, i) =>
      new Date(Date.now() - (6 - i) * 864e5).toISOString().slice(0, 10),
    );
    return {
      counts: {
        events,
        questions: new Set(qs.docs.map((d) => sig(d.data()))).size,
        participants,
        submissions: submissions - gone,
        last24: live.filter((d) => ms(d.submittedAt) > day).length,
      },
      active: evs.docs
        .map((d) => d.data())
        .filter(
          (e) =>
            e.isActive &&
            !(e.endDate && ms(e.endDate) < Date.now()) &&
            !(ms(e.startDate) > Date.now()),
        ).length,
      recent: recent.docs
        .map(ser)
        .filter((r) => !r.hidden)
        .slice(0, 8)
        .map((r) => ({ ...r, eventName: names[r.eventId] || "-" })),
      daily: days.map((k) => ({ day: k, n: daily[k] || 0 })),
    };
  },

  // ---------- events ----------
  async "events.list"() {
    const s = await col("events").get();
    const evs = s.docs
      .map(ser)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    await Promise.all(
      evs.map(async (ev) => {
        [ev.nQuestions, ev.nParticipants, ev.nSubmissions] = await Promise.all(
          ["questions", "participants", "submissions"].map((c) =>
            cnt(col(c).where("eventId", "==", ev.id)),
          ),
        );
      }),
    );
    const gone = await col("submissions")
      .where("hidden", "==", true)
      .select("eventId")
      .get();
    gone.forEach((d) => {
      const ev = evs.find((e) => e.id === d.data().eventId);
      if (ev) ev.nSubmissions--;
    });
    return { events: evs };
  },
  async "events.save"(b) {
    const d = EV(b.data || {});
    if (b.id) {
      const r = col("events").doc(str(b.id, 80));
      if (!(await r.get()).exists) throw E(404, "Event not found");
      await r.update({ ...d, updatedAt: FV.serverTimestamp() });
      return { id: r.id };
    }
    const r = await col("events").add({
      ...d,
      createdAt: FV.serverTimestamp(),
      updatedAt: FV.serverTimestamp(),
    });
    return { id: r.id };
  },
  async "events.toggle"(b) {
    if (!["isActive", "resultVisible"].includes(b.field))
      throw E(400, "Bad field");
    await col("events")
      .doc(str(b.id, 80))
      .update({ [b.field]: !!b.value, updatedAt: FV.serverTimestamp() });
    return {};
  },
  async "events.delete"(b) {
    const id = str(b.id, 80);
    if (!id) throw E(400, "Event required");
    await release(await inEvent(id));
    await Promise.all(
      ["participants", "submissions"].map((c) =>
        delWhere(col(c).where("eventId", "==", id)),
      ),
    );
    await col("events").doc(id).delete();
    return {};
  },
  async "events.duplicate"(b) {
    const s = await col("events").doc(str(b.id, 80)).get();
    if (!s.exists) throw E(404, "Event not found");
    const d = s.data(),
      ref = col("events").doc();
    await ref.set({
      ...d,
      name: `${d.name} (copy)`,
      isActive: false,
      createdAt: FV.serverTimestamp(),
      updatedAt: FV.serverTimestamp(),
    });
    const qs = await col("questions").where("eventId", "==", s.id).get();
    await writeAll(
      qs.docs.map((q) => [
        col("questions").doc(),
        { ...q.data(), eventId: ref.id, createdAt: FV.serverTimestamp() },
      ]),
    );
    return { id: ref.id };
  },

  // ---------- questions ----------
  async "questions.list"(b) {
    const eid = str(b.eventId, 80);
    const q =
      eid === "bank"
        ? col("questions").where("eventId", "==", null)
        : eid
          ? col("questions").where("eventId", "==", eid)
          : col("questions");
    const s = await q.get();
    return { questions: s.docs.map(ser).sort(byOrder) };
  },
  async "questions.save"(b) {
    const d = QS(b.data || {});
    if (Array.isArray(b.ids) && b.ids.length) {
      // edit every copy of one question at once
      const refs = b.ids
        .slice(0, 500)
        .map((i) => col("questions").doc(str(i, 80)));
      for (let i = 0; i < refs.length; i += 400) {
        const bt = db.batch();
        refs
          .slice(i, i + 400)
          .forEach((r) =>
            bt.update(r, { ...d, updatedAt: FV.serverTimestamp() }),
          );
        await bt.commit();
      }
      return { updated: refs.length };
    }
    if (b.id) {
      const r = col("questions").doc(str(b.id, 80));
      if (!(await r.get()).exists) throw E(404, "Question not found");
      await r.update({ ...d, updatedAt: FV.serverTimestamp() });
      return { id: r.id };
    }
    const eid = str(b.eventId, 80);
    if (eid && eid !== "bank" && !(await col("events").doc(eid).get()).exists)
      throw E(404, "Event not found");
    const isBank = !eid || eid === "bank";
    const r = await col("questions").add({
      ...d,
      eventId: isBank ? null : eid,
      isGlobal: isBank,
      createdAt: FV.serverTimestamp(),
    });
    return { id: r.id };
  },
  async "questions.delete"(b) {
    const ids = (Array.isArray(b.ids) ? b.ids : [])
      .slice(0, 2000)
      .map((i) => col("questions").doc(str(i, 80)));
    await delRefs(ids);
    return { deleted: ids.length };
  },
  async "questions.assign"(b) {
    const ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 1000),
      eids = (Array.isArray(b.eventIds) ? b.eventIds : []).slice(0, 50);
    if (!ids.length || !eids.length) throw E(400, "Pick questions and events");
    const src = (
      await db.getAll(...ids.map((i) => col("questions").doc(str(i, 80))))
    )
      .filter((s) => s.exists)
      .map((s) => s.data());
    const seen = new Set(),
      uniq = src.filter((d) => {
        const k = sig(d);
        return seen.has(k) ? false : (seen.add(k), true);
      });
    let n = 0,
      skipped = 0;
    for (const eid of eids) {
      if (b.replace) await release(await inEvent(eid));
      const have = new Set(
        b.replace
          ? []
          : (
              await col("questions")
                .where("eventId", "==", eid)
                .select("text", "options", "type", "answers")
                .get()
            ).docs.map((x) => sig(x.data())),
      );
      const fresh = uniq.filter((d) => !have.has(sig(d)));
      skipped += uniq.length - fresh.length;
      const pairs = fresh.map((d) => [
        col("questions").doc(),
        {
          ...d,
          eventId: eid,
          isGlobal: false,
          createdAt: FV.serverTimestamp(),
        },
      ]);
      await writeAll(pairs);
      n += pairs.length;
    }
    return { assigned: n, skipped };
  },
  async "questions.import"(b) {
    const eid = str(b.eventId, 80),
      isBank = !eid || eid === "bank";
    if (!isBank && !(await col("events").doc(eid).get()).exists)
      throw E(404, "Event not found");
    if (b.replace && !isBank) await release(await inEvent(eid));
    const pairs = [],
      errors = [];
    (Array.isArray(b.items) ? b.items : []).slice(0, 2000).forEach((it, i) => {
      try {
        pairs.push([
          col("questions").doc(),
          {
            ...QS(it),
            order: int(it.order) || i,
            eventId: isBank ? null : eid,
            isGlobal: isBank,
            createdAt: FV.serverTimestamp(),
          },
        ]);
      } catch (e) {
        errors.push(`Row ${i + 1}: ${e.message}`);
      }
    });
    await writeAll(pairs);
    return {
      imported: pairs.length,
      failed: errors.length,
      errors: errors.slice(0, 8),
    };
  },

  // ---------- participants ----------
  async "participants.list"(b) {
    const eid = str(b.eventId, 80);
    const pq = eid
      ? col("participants").where("eventId", "==", eid)
      : col("participants");
    const sq = eid
      ? col("submissions").where("eventId", "==", eid)
      : col("submissions");
    const [ps, ss, es] = await Promise.all([
      pq
        .select(
          "eventId",
          "email",
          "token",
          "used",
          "startedAt",
          "createdAt",
          "metadata",
          "loads",
        )
        .get(),
      sq.select("score", "maxScore").get(),
      col("events").select("name", "duration").get(),
    ]);
    const sub = {},
      en = {};
    ss.forEach((d) => (sub[d.id] = d.data()));
    es.forEach((d) => (en[d.id] = d.data()));
    const rows = ps.docs
      .map(ser)
      .map((p) => ({
        ...p,
        eventName: (en[p.eventId] && en[p.eventId].name) || "Unknown",
        duration: en[p.eventId] && en[p.eventId].duration,
        status: sub[p.token]
          ? "submitted"
          : p.startedAt
            ? "in_progress"
            : "not_started",
        score: sub[p.token]
          ? `${sub[p.token].score}/${sub[p.token].maxScore}`
          : null,
      }))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return { participants: rows };
  },
  async "participants.generate"(b) {
    const eid = str(b.eventId, 80),
      ev = await col("events").doc(eid).get();
    if (!ev.exists) throw E(404, "Event not found");
    const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 2000);
    for (let i = clamp(int(b.count), 0, 2000); i > 0; i--) rows.push({});
    if (!rows.length) throw E(400, "Nothing to create");
    const ex = await col("participants")
      .where("eventId", "==", eid)
      .select("email")
      .get();
    const have = new Set(ex.docs.map((d) => d.data().email).filter(Boolean));
    const out = [],
      skipped = [],
      pairs = [],
      used = new Set();
    for (const r of rows) {
      const email = str(r.email, 200).toLowerCase();
      if (email) {
        if (have.has(email)) {
          skipped.push(email);
          continue;
        }
        have.add(email);
      }
      const custom = str(r.token, 64);
      if (
        custom &&
        (!TOKEN_RE.test(custom) ||
          used.has(custom) ||
          (await tokenTaken(custom)))
      )
        throw E(
          400,
          `Code "${custom}" is invalid or already used. Use 4-64 letters, digits, - or _`,
        );
      const token = custom || code();
      used.add(token);
      const metadata = {
        ...META(r),
        generatedBy: "admin",
        generatedAt: new Date().toISOString(),
      };
      pairs.push([
        col("participants").doc(),
        {
          eventId: eid,
          email,
          token,
          used: false,
          startedAt: null,
          createdAt: FV.serverTimestamp(),
          metadata,
        },
      ]);
      out.push({ email, token, name: metadata.name });
    }
    const max = ev.data().maxParticipants || 1e9;
    if (ex.size + out.length > max)
      throw E(
        400,
        `Would exceed max participants (${max}). Raise it in event settings.`,
      );
    await writeAll(pairs);
    return { created: out, skipped };
  },
  async "participants.save"(b) {
    const r = col("participants").doc(str(b.id, 80)),
      d = await r.get();
    if (!d.exists) throw E(404, "Participant not found");
    const upd = {
      metadata: {
        ...(d.data().metadata || {}),
        ...META(b.metadata),
        lastUpdated: new Date().toISOString(),
      },
    };
    if (b.email !== undefined) upd.email = str(b.email, 200).toLowerCase();
    const old = d.data().token,
      t = b.token === undefined ? old : str(b.token, 64);
    if (t !== old) {
      // custom code: submission doc id is the token, so move it too
      if (!TOKEN_RE.test(t))
        throw E(400, "Code needs 4-64 letters, digits, - or _");
      if (await tokenTaken(t)) throw E(409, "Code already in use");
      upd.token = t;
      const sref = col("submissions").doc(old),
        s = await sref.get();
      if (s.exists)
        await col("submissions")
          .doc(t)
          .set({ ...s.data(), token: t });
      await r.update(upd);
      if (s.exists) await sref.delete();
      return {};
    }
    await r.update(upd);
    return {};
  },
  // copy participants into other events (new code per event, duplicate emails skipped)
  async "participants.assign"(b) {
    const ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 1000),
      eids = (Array.isArray(b.eventIds) ? b.eventIds : []).slice(0, 50);
    if (!ids.length || !eids.length)
      throw E(400, "Pick participants and events");
    const src = (
      await db.getAll(...ids.map((i) => col("participants").doc(str(i, 80))))
    )
      .filter((s) => s.exists)
      .map((s) => s.data());
    const created = [],
      skipped = [],
      pairs = [];
    for (const eid of eids) {
      const ev = await col("events").doc(eid).get();
      if (!ev.exists) throw E(404, "Event not found");
      const ex = await col("participants")
        .where("eventId", "==", eid)
        .select("email")
        .get();
      const have = new Set(ex.docs.map((d) => d.data().email).filter(Boolean));
      let add = 0;
      for (const p of src) {
        const email = p.email || "";
        if (email && have.has(email)) {
          skipped.push(email);
          continue;
        }
        if (email) have.add(email);
        const token = code(),
          metadata = {
            ...(p.metadata || {}),
            generatedBy: "assign",
            generatedAt: new Date().toISOString(),
          };
        pairs.push([
          col("participants").doc(),
          {
            eventId: eid,
            email,
            token,
            used: false,
            startedAt: null,
            createdAt: FV.serverTimestamp(),
            metadata,
          },
        ]);
        created.push({ email, token, name: metadata.name || "", eventId: eid });
        add++;
      }
      if (ex.size + add > (ev.data().maxParticipants || 1e9))
        throw E(
          400,
          `Would exceed max participants in "${ev.data().name}". Raise it in event settings.`,
        );
    }
    await writeAll(pairs);
    return { created, skipped };
  },
  async "participants.delete"(b) {
    const refs = (Array.isArray(b.ids) ? b.ids : [])
      .slice(0, 2000)
      .map((i) => col("participants").doc(str(i, 80)));
    if (!refs.length) return {};
    const subs = (await db.getAll(...refs))
      .map((s) => s.data()?.token)
      .filter(Boolean)
      .map((t) => col("submissions").doc(t));
    await delRefs([...subs, ...refs]);
    return {};
  },
  async "participants.deleteUnused"(b) {
    const n = await delWhere(
      col("participants")
        .where("eventId", "==", str(b.eventId, 80))
        .where("used", "==", false),
    );
    return { deleted: n };
  },
  // retake: wipe submission + clock + draft
  async "participants.reset"(b) {
    const r = col("participants").doc(str(b.id, 80)),
      d = await r.get();
    if (!d.exists) throw E(404, "Participant not found");
    await col("submissions").doc(d.data().token).delete();
    await r.update({
      startedAt: null,
      used: false,
      draft: FV.delete(),
      flags: FV.delete(),
      loads: 0,
      submittedAt: FV.delete(),
    });
    return {};
  },
  async "participants.extend"(b) {
    const r = col("participants").doc(str(b.id, 80)),
      d = await r.get();
    if (!d.exists) throw E(404, "Participant not found");
    const p = d.data(),
      min = clamp(int(b.minutes), 1, 240);
    if (!p.startedAt) throw E(400, "Not started yet");
    if ((await col("submissions").doc(p.token).get()).exists)
      throw E(400, "Already submitted. Use retake.");
    await r.update({ startedAt: TS.fromMillis(ms(p.startedAt) + min * 60000) });
    return {};
  },

  // ---------- results ----------
  async "results.list"(b) {
    const eid = str(b.eventId, 80);
    if (!eid) throw E(400, "eventId required");
    const [subs, parts, qs, ev] = await Promise.all([
      col("submissions").where("eventId", "==", eid).get(),
      col("participants")
        .where("eventId", "==", eid)
        .select("token", "email", "metadata")
        .get(),
      col("questions")
        .where("eventId", "==", eid)
        .select("text", "category", "difficulty", "order")
        .get(),
      col("events").doc(eid).get(),
    ]);
    const pm = {};
    parts.forEach((d) => {
      const p = d.data();
      pm[p.token] = p;
    });
    const qstat = {};
    qs.forEach(
      (d) =>
        (qstat[d.id] = {
          id: d.id,
          text: d.data().text,
          category: d.data().category,
          difficulty: d.data().difficulty,
          order: d.data().order || 0,
          tSum: 0,
          tN: 0,
          correct: 0,
          wrong: 0,
        }),
    );
    const live = subs.docs.filter((d) => !d.data().hidden);
    const rows = live
      .map((d) => {
        const s = d.data(),
          p = pm[s.token] || {},
          m = p.metadata || {};
        Object.entries(s.detailedResults || {}).forEach(([qid, ok]) => {
          const q = qstat[qid];
          if (q && ok !== null && qid in (s.answers || {}))
            ok ? q.correct++ : q.wrong++;
        });
        Object.entries(
          (s.antiCheatLog && s.antiCheatLog.timings) || {},
        ).forEach(([qid, t]) => {
          const q = qstat[qid];
          if (q && t > 0) {
            q.tSum += t;
            q.tN++;
          }
        });
        const sa = ms(s.submittedAt),
          st = ms(s.startedAt);
        return {
          id: d.id,
          token: s.token || d.id,
          name: m.name || "",
          email: p.email || "",
          pending: Object.values(s.detailedResults || {}).filter(
            (v) => v === null,
          ).length,
          institution: m.institution || "",
          className: m.className || "",
          score: s.score || 0,
          maxScore: s.maxScore || 0,
          percentage:
            s.percentage != null
              ? s.percentage
              : s.maxScore
                ? Math.round((s.score / s.maxScore) * 100)
                : 0,
          submittedAt: sa,
          timeMs:
            s.timeSpentMs != null ? s.timeSpentMs : sa && st ? sa - st : null,
          autoSubmitted: !!s.autoSubmitted,
          late: !!s.late,
          risk: (s.antiCheatLog && s.antiCheatLog.riskScore) || 0,
          passed: s.passed != null ? s.passed : null,
        };
      })
      .sort(
        (a, b) => b.score - a.score || (a.timeMs || 1e12) - (b.timeMs || 1e12),
      );
    rows.forEach((r, i) => (r.rank = i + 1));
    const pcts = rows.map((r) => r.percentage).sort((a, b) => a - b);
    const dist = Array(10).fill(0);
    pcts.forEach((p) => dist[Math.min(Math.floor(p / 10), 9)]++);
    const pass = (ev.exists && ev.data().passPercent) || 0;
    const dur = (ev.exists && ev.data().duration) || 30,
      step = dur / 10;
    const tdist = Array(10).fill(0);
    rows.forEach((r) => {
      if (r.timeMs != null)
        tdist[Math.min(Math.floor(r.timeMs / 60000 / step), 9)]++;
    });
    const times = rows.map((r) => r.timeMs).filter((t) => t != null);
    const qTimes = Object.values(qstat)
      .sort((a, b) => a.order - b.order)
      .map((q, i) => ({
        id: q.id,
        n: i + 1,
        text: q.text,
        avgSec: q.tN ? Math.round(q.tSum / q.tN / 100) / 10 : 0,
        count: q.tN,
      }));
    return {
      removed: subs.size - live.length,
      rows,
      qTimes,
      timeDist: {
        labels: tdist.map(
          (_, i) => `${+(i * step).toFixed(1)}-${+((i + 1) * step).toFixed(1)}`,
        ),
        data: tdist,
      },
      stats: {
        count: rows.length,
        avg: pcts.length
          ? Math.round(pcts.reduce((a, c) => a + c, 0) / pcts.length)
          : 0,
        median: pcts.length ? pcts[Math.floor(pcts.length / 2)] : 0,
        high: pcts.length ? pcts[pcts.length - 1] : 0,
        low: pcts[0] || 0,
        dist,
        auto: rows.filter((r) => r.autoSubmitted).length,
        passPercent: pass,
        avgTime: times.length
          ? Math.round(times.reduce((a, c) => a + c, 0) / times.length)
          : null,
        passRate:
          pass && rows.length
            ? Math.round(
                (rows.filter((r) => r.percentage >= pass).length /
                  rows.length) *
                  100,
              )
            : null,
      },
      questions: Object.values(qstat)
        .map((q) => ({
          ...q,
          pct:
            q.correct + q.wrong
              ? Math.round((q.correct / (q.correct + q.wrong)) * 100)
              : null,
        }))
        .sort(
          (a, b) =>
            (a.pct == null ? 101 : a.pct) - (b.pct == null ? 101 : b.pct),
        ),
      event: ev.exists
        ? {
            id: eid,
            name: ev.data().name,
            resultVisible: !!ev.data().resultVisible,
          }
        : null,
    };
  },
  async "results.detail"(b) {
    const s = await col("submissions").doc(str(b.id, 80)).get();
    if (!s.exists) throw E(404, "Submission not found");
    const d = s.data();
    const [qs, p] = await Promise.all([
      col("questions").where("eventId", "==", d.eventId).get(),
      col("participants").where("token", "==", d.token).limit(1).get(),
    ]);
    return {
      submission: ser(s),
      questions: qs.docs.map(ser).sort(byOrder),
      participant: p.empty ? null : ser(p.docs[0]),
    };
  },
  async "results.grade"(b) {
    const ref = col("submissions").doc(str(b.id, 80)),
      qid = str(b.qid, 80);
    const q = (await col("questions").doc(qid).get()).data();

    await db.runTransaction(async (t) => {
      const s = (await t.get(ref)).data();

      if (
        !s ||
        !q ||
        q.type !== "written" ||
        q.eventId !== s.eventId ||
        !(qid in (s.answers || {}))
      )
        throw E(400, "Cannot grade this");

      const ev = (await t.get(col("events").doc(s.eventId))).data() || {};
      const ok = b.ok === true,
        m = q.marks || 1,
        neg = negOf(ev);

      const detailed = { ...s.detailedResults, [qid]: ok };

      const raw =
        (s.rawScore ?? s.score) +
        points(ok, m, neg) -
        points(s.detailedResults[qid], m, neg);

      t.update(ref, {
        detailedResults: detailed,
        rawScore: raw,
        ...tally(raw, s.maxScore, ev.passPercent, detailed),
      });
    });

    return {};
  },

  // ---------- integrity ----------
  async "integrity.summary"() {
    const [s, es] = await Promise.all([
      col("submissions")
        .select("eventId", "antiCheatLog.riskScore", "hidden")
        .get(),
      col("events").select("name").get(),
    ]);
    const m = {};
    es.forEach(
      (d) =>
        (m[d.id] = {
          eventId: d.id,
          eventName: d.data().name,
          total: 0,
          high: 0,
          medium: 0,
        }),
    );
    s.forEach((d) => {
      const x = d.data(),
        r = (x.antiCheatLog && x.antiCheatLog.riskScore) || 0,
        e = m[x.eventId];
      if (!e || x.hidden) return;
      e.total++;
      if (r >= 70) e.high++;
      else if (r >= 40) e.medium++;
    });
    return { events: Object.values(m).filter((e) => e.total) };
  },
  async "integrity.event"(b) {
    const eid = str(b.eventId, 80);
    const [s, ps] = await Promise.all([
      col("submissions")
        .where("eventId", "==", eid)
        .select("token", "answers", "score", "antiCheatLog", "hidden")
        .get(),
      col("participants")
        .where("eventId", "==", eid)
        .select("token", "metadata")
        .get(),
    ]);
    const nm = {};
    ps.forEach(
      (d) => (nm[d.data().token] = (d.data().metadata || {}).name || ""),
    );
    const subs = s.docs
      .map((d) => d.data())
      .filter((x) => !x.hidden)
      .slice(0, 400);
    const people = subs
      .map((x) => {
        const l = x.antiCheatLog || {};
        return {
          token: x.token,
          name: nm[x.token] || "",
          score: x.score || 0,
          risk: l.riskScore || 0,
          tabSwitches: l.tabSwitches || 0,
          fullscreenExits: l.fullscreenExits || 0,
          copy: (l.copyAttempts || 0) + (l.pasteAttempts || 0),
          reloads: Math.max((l.loads || 1) - 1, 0),
          rapid: l.rapidAnswers || 0,
          dupTabs: l.duplicateTabs || 0,
        };
      })
      .sort((a, b) => b.risk - a.risk);
    const pairs = [];
    for (let i = 0; i < subs.length; i++)
      for (let j = i + 1; j < subs.length; j++) {
        const a = subs[i].answers || {},
          c = subs[j].answers || {};
        const keys = Object.keys(a).filter((k) => k in c);
        if (keys.length < 8) continue;
        const eq = keys.filter((k) => a[k] === c[k]).length,
          sim = Math.round((eq / keys.length) * 100);
        if (sim >= 85)
          pairs.push({
            a: subs[i].token,
            b: subs[j].token,
            an: nm[subs[i].token] || "",
            bn: nm[subs[j].token] || "",
            sim,
            common: keys.length,
          });
      }
    pairs.sort((x, y) => y.sim - x.sim);
    const dev = {};
    subs.forEach((x) => {
      const d = (x.antiCheatLog || {}).device || {};
      const k = [
        d.userAgent,
        d.platform,
        d.screen,
        d.timezone,
        d.cores,
        d.memory,
      ].join("|");
      (dev[k] = dev[k] || {
        label: `${d.platform || "?"} ${d.screen || ""}`,
        tokens: [],
      }).tokens.push(x.token);
    });
    return {
      people,
      pairs: pairs.slice(0, 30),
      devices: Object.values(dev).filter((g) => g.tokens.length > 1),
    };
  },
};

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return fail(405, "POST only");
  if (event.headers["x-edu"] !== "1") return fail(403, "Bad request"); // CSRF: custom header forces CORS preflight
  try {
    const b = parse(event);
    if (PUBLIC[b.action]) return await PUBLIC[b.action](b, event);
    const sid = cookie(event, "sid");
    if (!(await isAdmin(sid))) return fail(401, "Not signed in");
    const fn = A[b.action];
    if (!fn) return fail(400, "Unknown action");
    const out = await fn(b, sid);
    if (!READS.includes(b.action)) await bump("a");
    return send(200, { success: true, ...out });
  } catch (err) {
    if (err.status) return fail(err.status, err.message);
    console.error("admin", err);
    return fail(500, "Server error");
  }
};
