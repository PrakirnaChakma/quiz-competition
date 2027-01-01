"use strict";
const {
  db,
  FV,
  TS,
  send,
  fail,
  parse,
  ms,
  cleanLog,
  risk,
  judge,
  answered,
  points,
  negOf,
  tally,
  bump,
} = require("../lib/core");

const GRACE = 20000;
const col = (n) => db.collection(n);
const sorted = (snap) =>
  snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter(
      (q) =>
        q.type === "written" ||
        (Array.isArray(q.options) && q.options.length >= 2),
    )
    .sort((a, b) => (a.order || 0) - (b.order || 0));
const strip = (q) => ({
  id: q.id,
  question: q.text,
  image: q.image || "",
  marks: q.marks || 1,
  type: q.type || "mcq",
  options: (q.options || []).map((o) => ({
    text: o.text || "",
    image: o.image || "",
  })),
});
const cleanAnswers = (a) => {
  const o = {};
  if (a && typeof a === "object")
    for (const [k, v] of Object.entries(a).slice(0, 500)) {
      if (k.length > 40) continue;
      else if (Number.isInteger(v) && v >= 0 && v < 10) o[k] = v;
      else if (typeof v === "string" && v.trim()) o[k] = v.slice(0, 500);
    }
  return o;
};
const cleanFlags = (f) =>
  Array.isArray(f) ? f.slice(0, 500).map((x) => String(x).slice(0, 40)) : [];

// Per-instance question cache (20s). Saves Firestore reads when many students load at once.
const qc = new Map();
async function qsOf(eid) {
  const c = qc.get(eid);
  if (c && c.t > Date.now()) return c.v;
  const v = sorted(await col("questions").where("eventId", "==", eid).get());
  qc.set(eid, { t: Date.now() + 20000, v });
  return v;
}

async function load(token) {
  if (typeof token !== "string" || token.length < 4 || token.length > 64)
    return null;
  const s = await col("participants")
    .where("token", "==", token)
    .limit(1)
    .get();
  if (s.empty) return null;
  const p = s.docs[0].data();
  const ev = await col("events").doc(p.eventId).get();
  if (!ev.exists) return null;
  const e = ev.data();
  return {
    ref: s.docs[0].ref,
    p,
    e,
    eventId: p.eventId,
    dur: (e.duration || 30) * 60000,
  };
}
const gate = (e) => {
  const now = Date.now(),
    a = ms(e.startDate),
    z = ms(e.endDate);
  if (!e.isActive) return "This quiz is not active.";
  if (z && now > z) return "This quiz has closed.";
  return a && now < a ? { opensAt: a } : null;
};
const denied = () => fail(403, "Invalid access code");

const A = {
  // Welcome data. Never starts the clock.
  async enter(b) {
    const c = await load(b.token);
    if (!c) return denied();
    const [sub, qn] = await Promise.all([
      col("submissions").doc(b.token).get(),
      col("questions").where("eventId", "==", c.eventId).count().get(),
    ]);
    const e = c.e;
    const base = {
      success: true,
      serverNow: Date.now(),
      name: (c.p.metadata && c.p.metadata.name) || "",
      event: {
        name: e.name || "Quiz",
        duration: e.duration || 30,
        questions: qn.data().count,
        image: e.welcomeImage || "",
        message: e.welcomeMessage || "",
        instructions: e.instructions || "",
      },
    };
    if (sub.exists) return send(200, { ...base, status: "submitted" });
    if (c.p.startedAt)
      return send(200, {
        ...base,
        status: "in_progress",
        endAt: ms(c.p.startedAt) + c.dur,
      });
    const g = gate(e);
    if (typeof g === "string") return fail(403, g);
    if (g) return send(200, { ...base, status: "early", opensAt: g.opensAt });
    return send(200, { ...base, status: "ready" });
  },

  // Clock starts here, once, server time.
  async start(b) {
    const c = await load(b.token);
    if (!c) return denied();
    if ((await col("submissions").doc(b.token).get()).exists)
      return fail(409, "Already submitted");
    if (!c.p.startedAt) {
      const g = gate(c.e);
      if (typeof g === "string") return fail(403, g);
      if (g) return fail(403, "This quiz has not opened yet.");
    }
    const now = Date.now();
    const startedAt = await db.runTransaction(async (t) => {
      const d = await t.get(c.ref);
      if (d.data().startedAt) return ms(d.data().startedAt);
      t.update(c.ref, { startedAt: TS.fromMillis(now), used: true, loads: 0 });
      return now;
    });
    await bump("s");
    return send(200, {
      success: true,
      startedAt,
      endAt: startedAt + c.dur,
      serverNow: Date.now(),
    });
  },

  // Questions only after start. No answers leave the server.
  async questions(b) {
    const c = await load(b.token);
    if (!c) return denied();
    if (!c.p.startedAt) return fail(403, "Quiz not started");
    const [sub, qs] = await Promise.all([
      col("submissions").doc(b.token).get(),
      qsOf(c.eventId),
    ]);
    if (sub.exists) return fail(409, "Already submitted");
    await c.ref.update({ loads: FV.increment(1) });
    const startedAt = ms(c.p.startedAt);
    return send(200, {
      success: true,
      questions: qs.map(strip),
      draft: c.p.draft || {},
      flags: c.p.flags || [],
      startedAt,
      endAt: startedAt + c.dur,
      serverNow: Date.now(),
      name: (c.p.metadata && c.p.metadata.name) || "",
      shuffleQuestions: c.e.shuffleQuestions !== false,
      shuffleOptions: c.e.shuffleOptions !== false,
      instructions: c.e.instructions || "",
    });
  },

  async save(b) {
    const c = await load(b.token);
    if (!c) return denied();
    if (!c.p.startedAt) return fail(403, "Quiz not started");
    if (Date.now() > ms(c.p.startedAt) + c.dur + GRACE)
      return fail(403, "Time is over");
    await c.ref.update({
      draft: cleanAnswers(b.answers),
      flags: cleanFlags(b.flags),
      draftAt: TS.now(),
    });
    return send(200, { success: true, serverNow: Date.now() });
  },

  async submit(b) {
    const c = await load(b.token);
    if (!c) return denied();
    if (!c.p.startedAt) return fail(403, "Quiz not started");
    const now = Date.now(),
      started = ms(c.p.startedAt);
    const late = now > started + c.dur + GRACE;
    const answers = late ? cleanAnswers(c.p.draft) : cleanAnswers(b.answers); // late = trust last saved draft only
    const qs = await qsOf(c.eventId);
    const neg = negOf(c.e);
    let raw = 0,
      max = 0;
    const detailed = {},
      kept = {};
    for (const q of qs) {
      const m = q.marks || 1;
      max += m;
      const a = answers[q.id];
      if (!answered(q, a)) {
        detailed[q.id] = false;
        continue;
      }
      kept[q.id] = a;
      detailed[q.id] = judge(q, a);
      raw += points(detailed[q.id], m, neg);
    }
    const log = cleanLog(b.antiCheat),
      loads = c.p.loads || 1;
    log.riskScore = risk(log, loads);
    log.loads = loads;
    const data = {
      eventId: c.eventId,
      participantId: c.ref.id,
      token: b.token,
      answers: kept,
      ...tally(raw, max, c.e.passPercent, detailed),
      rawScore: raw,
      maxScore: max,
      detailedResults: detailed,
      antiCheatLog: log,
      startedAt: c.p.startedAt,
      submittedAt: FV.serverTimestamp(),
      timeSpentMs: Math.min(now - started, c.dur + GRACE),
      autoSubmitted: !!b.autoSubmitted,
      late,
    };
    try {
      await col("submissions").doc(b.token).create(data);
    } catch (err) {
      if (err.code === 6) return fail(409, "Already submitted");
      throw err;
    }
    await Promise.all([
      c.ref.update({ used: true, submittedAt: FV.serverTimestamp() }),
      bump("s"),
    ]);
    return send(200, { success: true });
  },

  async result(b) {
    const c = await load(b.token);
    if (!c) return denied();
    const sub = await col("submissions").doc(b.token).get();
    if (!sub.exists) return fail(404, "No submission yet");
    const e = c.e,
      s = sub.data(),
      name = (c.p.metadata && c.p.metadata.name) || "";
    if (!e.resultVisible)
      return send(200, {
        success: true,
        hidden: true,
        eventName: e.name || "Quiz",
        name,
        message:
          e.resultsHiddenMessage ||
          "Results are not published yet. Check back later.",
        image: e.resultsHiddenImage || "",
      });
    const [qs, all] = await Promise.all([
      col("questions").where("eventId", "==", c.eventId).get(),
      col("submissions")
        .where("eventId", "==", c.eventId)
        .select("score", "hidden")
        .get(),
    ]);
    const live = all.docs.filter((d) => !d.data().hidden);
    const rank = live.filter((d) => (d.data().score || 0) > s.score).length + 1;
    const show = e.showCorrectAnswers !== false;
    return send(200, {
      success: true,
      hidden: false,
      eventName: e.name || "Quiz",
      name,
      score: s.score,
      maxScore: s.maxScore,
      percentage:
        s.percentage != null
          ? s.percentage
          : s.maxScore
            ? Math.round((s.score / s.maxScore) * 100)
            : 0,
      passed: s.passed != null ? s.passed : null,
      passPercent: e.passPercent || 0,
      rank,
      total: live.length + (s.hidden ? 1 : 0),
      timeMs: s.timeSpentMs || null,
      answers: s.answers || {},
      detailed: s.detailedResults || {},
      questions: sorted(qs).map((q) => ({
        ...strip(q),
        correctIndex: show
          ? (q.options || []).findIndex((o) => o.correct)
          : null,
        accepted: show ? q.answers || [] : [],
        explanation: show ? q.explanation || "" : "",
      })),
    });
  },
};

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return fail(405, "POST only");
  try {
    const b = parse(event),
      fn = A[b.action];
    if (!fn) return fail(400, "Unknown action");
    return await fn(b);
  } catch (err) {
    console.error("quiz", err);
    return fail(500, "Server error");
  }
};
