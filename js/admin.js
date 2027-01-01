"use strict";
const app = $("#app"),
  modal = $("#modal"),
  view = () => $("#view");
const S = { events: null, evAt: 0 };
let rid = 0,
  charts = [],
  V = null,
  sel = new Set(),
  CUR = null;
const err = (e) => {
  if (!e.silent) toast(e.message, "error");
};
const css = (n) =>
  getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const li = (t) =>
  t
    ? new Date(t - new Date(t).getTimezoneOffset() * 6e4)
        .toISOString()
        .slice(0, 16)
    : "";
const dt = (v) => (v ? new Date(v).getTime() : null);
const link = (tk) => `${location.origin}/?token=${encodeURIComponent(tk)}`;
const clip = async (t, m = "Copied") => {
  try {
    await navigator.clipboard.writeText(t);
    toast(m, "success");
  } catch {
    toast("Copy failed", "error");
  }
};
const csv = (rows) => Papa.unparse(rows, { escapeFormulae: true });
const cut = (s, n) => (s.length > n ? s.slice(0, n) + "..." : s);
// same question copied into many events = one row in the bank
const qsig = (q) =>
  JSON.stringify([
    q.text.trim().toLowerCase(),
    q.options.map((o) => [(o.text || "").trim().toLowerCase(), !!o.correct]),
    q.type === "written" ? q.answers : 0,
  ]);
function group(qs) {
  const m = new Map();
  qs.forEach((q) => {
    const k = qsig(q);
    let g = m.get(k);
    if (!g) m.set(k, (g = { ...q, copies: [] }));
    g.copies.push(q);
  });
  return [...m.values()];
}
const usedIn = (g) =>
  html`${g.copies
    .filter((c) => c.eventId)
    .map(
      (c) =>
        html`<span class="badge"
          >${evName(c.eventId)}<button
            type="button"
            class="x"
            data-act="unassign"
            data-id="${c.id}"
            aria-label="Remove from ${evName(c.eventId)}"
            title="Remove from this event"
          >
            ×
          </button></span
        > `,
    )}`;
let lastField = null;
function prevQ(f) {
  const el = $("#qprev");
  if (!el || !f) return;
  put(
    el,
    html`<div class="msg">${val(f, "text")}</div>
      ${$$("[name=opt]", f)
        .filter((o) => o.value)
        .map(
          (o, i) =>
            html`<div class="ropt">
              ${String.fromCharCode(65 + i)}. ${o.value}
            </div>`,
        )}${val(f, "explanation")
        ? html`<div class="expl">${val(f, "explanation")}</div>`
        : ""}`,
  );
  math(el);
}

const READS = [
  "dashboard",
  "events.list",
  "questions.list",
  "participants.list",
  "results.list",
  "results.detail",
  "integrity.summary",
  "integrity.event",
];
const PLAIN = ["me", "login", "logout"];
const cache = new Map(),
  used = new Set();
let seen = null,
  syncedAt = 0,
  shown = null,
  dirty = false;

async function requestRaw(action, body = {}) {
  try {
    return await api("admin", { action, ...body });
  } catch (e) {
    if (e.status === 401 && action !== "login") {
      e.silent = true;
      showLogin();
    }
    throw e;
  }
}
const fresh = async (k) => {
  const v = await requestRaw(...JSON.parse(k));
  cache.set(k, { v });
  return v;
};
async function reload() {
  cache.forEach((e) => (e.old = true));
  await Promise.all(
    [...used].map((k) =>
      fresh(k).catch(() => {
        cache.delete(k);
        used.delete(k);
      }),
    ),
  );
}
async function call(action, body = {}) {
  if (PLAIN.includes(action)) return requestRaw(action, body);
  if (!READS.includes(action)) {
    try {
      return await requestRaw(action, body);
    } finally {
      await reload();
    }
  }
  const k = JSON.stringify([action, body]),
    hit = cache.get(k);
  used.add(k);
  if (!hit) return fresh(k);
  if (hit.old) {
    hit.old = false;
    fresh(k)
      .then(() => modal.open || route())
      .catch(err);
  }
  return hit.v;
}
// optimistic update, repaint now
function patch(list, fn) {
  cache.forEach((e) => {
    if (e.v[list]) e.v = { ...e.v, [list]: e.v[list].map(fn).filter(Boolean) };
  });
  route();
}
// pull other admins' and students' changes
async function poll() {
  if (
    document.hidden ||
    !$("#view") ||
    modal.open ||
    document.activeElement?.closest("#view form")
  )
    return;
  const r = await requestRaw("rev");
  if (seen) {
    if (r.a === seen.a && (r.s === seen.s || Date.now() - syncedAt < 20000))
      return;
    await reload();
    if (!modal.open) await route();
  }
  seen = r;
  syncedAt = Date.now();
}
setInterval(() => poll().catch(() => {}), 10000);

async function events() {
  return (S.events = (await call("events.list")).events);
}
const evName = (id) =>
  (S.events && (S.events.find((e) => e.id === id) || {}).name) || "-";
const evState = (e) => {
  if (e.endDate && Date.now() > e.endDate) return ["bad", "Ended"];
  if (!e.isActive) return ["", "Inactive"];
  return e.startDate > Date.now() ? ["warn", "Scheduled"] : ["ok", "Active"];
};

// ---------- shell + routing ----------
const NAV = [
  ["", "Dashboard"],
  ["events", "Events"],
  ["bank", "Question bank"],
  ["participants", "Participants"],
  ["integrity", "Integrity"],
  ["settings", "Settings"],
];
function showLogin() {
  cache.clear();
  used.clear();
  shown = seen = null;
  mountTop();
  put(
    app,
    html`<main class="center">
      <form class="card narrow" data-form="login">
        <h1>Admin sign in</h1>
        <label class="field"
          >Password<input
            class="in"
            type="password"
            name="password"
            required
            autocomplete="current-password"
            autofocus
        /></label>
        <button class="btn primary">Sign in</button>
        <p class="muted" style="margin-top:1rem">
          First time or forgot it? <a href="admin-setup.html">Set up access</a>
        </p>
      </form>
    </main>`,
  );
}
function shell() {
  mountTop(html`<span class="muted">Admin</span>`);
  put(
    app,
    html`<div class="shell">
      <nav class="side">
        ${NAV.map(
          ([h, t]) => html`<a href="#/${h}" data-nav="${h}">${t}</a>`,
        )}<span class="grow"></span
        ><button class="btn ghost sm" data-act="logout">Sign out</button>
      </nav>
      <main class="main" id="view"></main>
    </div>`,
  );
}
const skeleton = html`<div class="sk" style="width:35%;height:28px"></div>
  <div class="sk"></div>
  <div class="sk" style="width:85%"></div>
  <div class="sk" style="width:60%"></div>`;

async function route() {
  if (!$("#view")) return;
  const p = location.hash.replace(/^#\/?/, "").split("/"),
    r = ++rid;
  const same = shown === location.hash,
    y = scrollY,
    typing = document.activeElement?.matches("[data-search]");
  shown = location.hash;
  if (!same) {
    used.clear();
    scrollTo(0, 0);
  }
  charts.forEach((c) => c.destroy());
  charts = [];
  $$("[data-nav]").forEach((a) =>
    a.classList.toggle(
      "on",
      a.dataset.nav === (p[0] === "event" ? "events" : p[0] || ""),
    ),
  );
  const P = (x) => r === rid && put(view(), x);
  P.alive = () => r === rid;
  P.into = (s, x) => r === rid && $(s) && put($(s), x);
  if (!same) P(skeleton);
  try {
    if (!p[0]) await Dash(P);
    else if (p[0] === "events") await Events(P);
    else if (p[0] === "event") await EventPage(P, p[1], p[2] || "overview");
    else if (p[0] === "bank") await Bank(P);
    else if (p[0] === "participants") await AllParticipants(P);
    else if (p[0] === "integrity") await IntegritySummary(P);
    else if (p[0] === "settings") Settings(P);
    else P(html`<div class="card">Not found.</div>`);
  } catch (e) {
    if (!e.silent)
      P(
        html`<div class="card">
          <p>${e.message}</p>
          <button class="btn" data-act="reload">Retry</button>
        </div>`,
      );
  }
  if (!same || r !== rid) return;
  scrollTo(0, y);
  const s = typing && $("[data-search]");
  if (s) {
    s.focus();
    s.setSelectionRange(s.value.length, s.value.length);
  }
}

// ---------- list engine (search, filters, select, paging) ----------
function setList(items, match, pred, row) {
  const old = V && V.key === location.hash ? V : null;
  sel = new Set(old ? items.filter((i) => sel.has(i.id)).map((i) => i.id) : []);
  V = {
    items,
    match,
    pred,
    row,
    key: location.hash,
    f: [],
    q: old ? old.q : "",
    fl: old ? old.fl : {},
    limit: old ? old.limit : 100,
  };
}
function drawRows() {
  if (!V || !$("#rows")) return;
  const box = $("[data-search]");
  if (box) box.value = V.q;
  $$("[data-fl]").forEach((e) => (e.value = V.fl[e.dataset.fl] || ""));
  const q = V.q.toLowerCase();
  V.f = V.items.filter(
    (i) =>
      (!q || V.match(i).toLowerCase().includes(q)) &&
      (!V.pred || V.pred(i, V.fl)),
  );
  const shown = V.f.slice(0, V.limit);
  put(
    $("#rows"),
    shown.length
      ? html`${shown.map(V.row)}`
      : html`<tr>
          <td
            colspan="20"
            class="muted"
            style="padding:1.5rem;text-align:center"
          >
            Nothing here.
          </td>
        </tr>`,
  );
  $("#cnt").textContent = `${shown.length} of ${V.f.length}`;
  const m = $("#more");
  if (m) m.hidden = V.f.length <= V.limit;
  updSel();
  math($("#rows"));
}
function updSel() {
  $$("[data-sel]").forEach((c) => (c.checked = sel.has(c.dataset.sel)));
  const n = $("#selN");
  if (n) n.textContent = sel.size;
  $$(".needs").forEach((b) => (b.disabled = !sel.size));
}
const filterSel = (name, label, opts) =>
  html`<select class="in" data-fl="${name}" aria-label="${label}">
    <option value="">${label}</option>
    ${opts.map(([v, t]) => html`<option value="${v}">${t}</option>`)}
  </select>`;
const listTop = (btns, filters) =>
  html`<div class="filters">
    <input
      class="in"
      data-search
      placeholder="Search"
      aria-label="Search"
    />${filters || ""}<span class="muted" id="cnt"></span
    ><span class="grow"></span>${btns || ""}
  </div>`;
const tableOf = (cols) =>
  html`<div class="tw">
      <table class="tbl">
        <thead>
          <tr>
            ${cols.map((c) =>
              c === "sel"
                ? html`<th style="width:36px">
                    <input
                      type="checkbox"
                      data-selall
                      aria-label="Select all"
                    />
                  </th>`
                : html`<th>${c}</th>`,
            )}
          </tr>
        </thead>
        <tbody id="rows"></tbody>
      </table>
    </div>
    <p class="right">
      <button class="btn sm" id="more" data-act="more" hidden>Show more</button>
    </p>`;
const selBox = (id) =>
  html`<td><input type="checkbox" data-sel="${id}" aria-label="Select" /></td>`;

// ---------- dashboard ----------
const stat = (l, v) =>
  html`<div class="stat"><b>${v}</b><span>${l}</span></div>`;
function bar(sel, labels, data) {
  if (!window.Chart || !$(sel)) return;
  charts.push(
    new Chart($(sel), {
      type: "bar",
      data: {
        labels,
        datasets: [{ data, backgroundColor: css("--accent"), borderRadius: 3 }],
      },
      options: {
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    }),
  );
}
async function Dash(P) {
  const [d, evs] = await Promise.all([call("dashboard"), events()]);
  const c = d.counts;
  P(
    html`<h1>Dashboard</h1>
      <div class="stats">
        ${stat("Events", c.events)}${stat("Active now", d.active)}${stat(
          "Questions",
          c.questions,
        )}${stat("Participants", c.participants)}${stat(
          "Submissions",
          c.submissions,
        )}${stat("Last 24h", c.last24)}
      </div>
      <div class="two">
        <section class="card">
          <h2>Submissions, last 7 days</h2>
          <div style="height:200px"><canvas id="c1"></canvas></div>
        </section>
        <section class="card">
          <h2>Recent submissions</h2>
          ${d.recent.length
            ? html`<div class="tw">
                <table class="tbl">
                  <tbody>
                    ${d.recent.map(
                      (r) =>
                        html`<tr>
                          <td>
                            ${r.eventName}
                            <div class="muted mono">${r.token.slice(0, 8)}</div>
                          </td>
                          <td>${r.score}/${r.maxScore}</td>
                          <td class="muted">${fmt.date(r.submittedAt)}</td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>`
            : html`<p class="muted">No submissions yet.</p>`}
        </section>
      </div>
      <section class="card">
        <div class="row">
          <h2 style="margin:0">Events</h2>
          <span class="grow"></span
          ><button class="btn primary sm" data-act="newEvent">New event</button>
        </div>
        <div style="height:.8rem"></div>
        ${evTable(evs.slice(0, 6))}
      </section>`,
  );
  bar(
    "#c1",
    d.daily.map((x) => x.day.slice(5)),
    d.daily.map((x) => x.n),
  );
}

// ---------- events ----------
const evTable = (evs) =>
  evs.length
    ? html`<div class="tw">
        <table class="tbl">
          <thead>
            <tr>
              <th>Event</th>
              <th>Status</th>
              <th>Questions</th>
              <th>Participants</th>
              <th>Submitted</th>
              <th>Minutes</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${evs.map(
              (e) =>
                html`<tr>
                  <td>
                    <a href="#/event/${e.id}/overview"
                      ><strong>${e.name}</strong></a
                    >
                  </td>
                  <td>
                    <button
                      class="btn sm ${evState(e)[1] === "Active"
                        ? ""
                        : "ghost"}"
                      data-act="toggle"
                      data-id="${e.id}"
                      data-field="isActive"
                      data-value="${!e.isActive}"
                      title="${evState(e)[1] === "Ended"
                        ? "Change close date to reopen"
                        : ""}"
                      ${evState(e)[1] === "Ended" ? "disabled" : ""}
                    >
                      ${evState(e)[1]}
                    </button>
                    <button
                      class="btn sm ${e.resultVisible ? "" : "ghost"}"
                      data-act="toggle"
                      data-id="${e.id}"
                      data-field="resultVisible"
                      data-value="${!e.resultVisible}"
                    >
                      Results ${e.resultVisible ? "visible" : "hidden"}
                    </button>
                  </td>
                  <td>${e.nQuestions}</td>
                  <td>${e.nParticipants}</td>
                  <td>${e.nSubmissions}</td>
                  <td>${e.duration}</td>
                  <td class="right">
                    <a class="btn sm" href="#/event/${e.id}/overview">Open</a>
                    <button
                      class="btn sm"
                      data-act="dupEvent"
                      data-id="${e.id}"
                    >
                      Duplicate
                    </button>
                    <button
                      class="btn sm danger"
                      data-act="delEvent"
                      data-id="${e.id}"
                      data-name="${e.name}"
                    >
                      Delete
                    </button>
                  </td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>`
    : html`<p class="muted">No events yet.</p>`;
async function Events(P) {
  const evs = await events(true);
  P(
    html`<div class="pagehead">
        <h1 style="margin:0">Events</h1>
        <span class="grow"></span
        ><button class="btn primary" data-act="newEvent">New event</button>
      </div>
      ${evTable(evs)}`,
  );
}
function eventForm(e = {}) {
  const chk = (n, t, d) =>
    html`<label class="check"
      ><input
        type="checkbox"
        name="${n}"
        ${(e[n] === undefined ? d : e[n]) ? "checked" : ""}
      />${t}</label
    >`;
  return html`<form data-form="event">
    <input type="hidden" name="id" value="${e.id || ""}" />
    <label class="field"
      >Name<input
        class="in"
        name="name"
        value="${e.name || ""}"
        required
        maxlength="120"
    /></label>
    <label class="field"
      >Instructions<small>Shown on the start screen.</small
      ><textarea class="in" name="instructions">
${e.instructions || ""}</textarea
      >
    </label>
    <div class="grid2">
      <label class="field"
        >Duration (minutes)<input
          class="in"
          type="number"
          name="duration"
          min="1"
          max="600"
          value="${e.duration || 30}"
          required
      /></label>
      <label class="field"
        >Max participants<input
          class="in"
          type="number"
          name="maxParticipants"
          min="1"
          value="${e.maxParticipants || 100}"
          required
      /></label>
      <label class="field"
        >Opens<input
          class="in"
          type="datetime-local"
          name="startDate"
          value="${li(e.startDate)}"
      /></label>
      <label class="field"
        >Closes<input
          class="in"
          type="datetime-local"
          name="endDate"
          value="${li(e.endDate)}"
      /></label>
      <label class="field"
        >Pass mark (%)<small>0 = no pass mark</small
        ><input
          class="in"
          type="number"
          name="passPercent"
          min="0"
          max="100"
          value="${e.passPercent || 0}"
      /></label>
      <label class="field"
        >Negative marking<small>Fraction of marks lost per wrong answer</small
        ><select class="in" name="negativeMarking">
          ${[0, 0.25, 0.33, 0.5, 1].map(
            (v) =>
              html`<option
                value="${v}"
                ${+e.negativeMarking === v ? "selected" : ""}
              >
                ${v}
              </option>`,
          )}
        </select></label
      >
    </div>
    ${chk("isActive", "Active (participants can start)", false)}${chk(
      "resultVisible",
      "Results visible after submit",
      false,
    )}${chk(
      "shuffleQuestions",
      "Shuffle questions per participant",
      true,
    )}${chk("shuffleOptions", "Shuffle options", true)}${chk(
      "showCorrectAnswers",
      "Show correct answers and explanations in results",
      true,
    )}
    <label class="field"
      >Start screen image URL<input
        class="in"
        name="welcomeImage"
        value="${e.welcomeImage || ""}"
    /></label>
    <label class="field"
      >Start screen message<textarea class="in" name="welcomeMessage">
${e.welcomeMessage || ""}</textarea
      >
    </label>
    <label class="field"
      >Hidden-results image URL<input
        class="in"
        name="resultsHiddenImage"
        value="${e.resultsHiddenImage || ""}"
    /></label>
    <label class="field"
      >Hidden-results message<textarea class="in" name="resultsHiddenMessage">
${e.resultsHiddenMessage ||
        "Results are not published yet. Check back later."}</textarea
      >
    </label>
    <div class="row">
      <button class="btn primary">
        ${e.id ? "Save changes" : "Create event"}</button
      ><button type="button" class="btn" data-act="close">Cancel</button>
    </div>
  </form>`;
}
function openModal(title, body, lg) {
  dirty = false;
  modal.className = "modal" + (lg ? " lg" : "");
  put(
    modal,
    html`<div class="mhead">
        <h2>${title}</h2>
        <button class="btn ghost sm" data-act="close">Close</button>
      </div>
      <div class="mbody">${body}</div>`,
  );
  if (!modal.open) modal.showModal();
}
modal.addEventListener("click", (e) => {
  if (e.target === modal && !$("form", modal)) modal.close();
});
modal.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    ACT.close();
  }
});
modal.addEventListener("input", () => (dirty = true));
addEventListener("beforeunload", (e) => {
  if (dirty && modal.open) e.preventDefault();
});

// ---------- event page ----------
const TABS = [
  ["overview", "Overview"],
  ["questions", "Questions"],
  ["participants", "Participants"],
  ["results", "Results"],
  ["integrity", "Integrity"],
];
async function EventPage(P, id, tab) {
  const ev = (await events()).find((e) => e.id === id);
  if (!ev)
    return P(
      html`<div class="card">
        Event not found. <a href="#/events">Back</a>
      </div>`,
    );
  CUR = ev;
  P(
    html`<div class="pagehead">
        <h1 style="margin:0">${ev.name}</h1>
        <span class="badge ${evState(ev)[0]}">${evState(ev)[1]}</span
        ><span class="grow"></span
        ><a class="btn sm" href="#/events">All events</a>
      </div>
      <nav class="tabs">
        ${TABS.map(
          ([k, t]) =>
            html`<a href="#/event/${id}/${k}" class="${k === tab ? "on" : ""}"
              >${t}</a
            >`,
        )}
      </nav>
      <div id="tab">${skeleton}</div>`,
  );
  if (tab === "overview") {
    P.into(
      "#tab",
      html`<div class="stats">
          ${stat("Questions", ev.nQuestions)}${stat(
            "Participants",
            ev.nParticipants,
          )}${stat("Submissions", ev.nSubmissions)}${stat(
            "Minutes",
            ev.duration,
          )}
        </div>
        <section class="card">
          <h2>Settings</h2>
          <dl
            style="display:grid;grid-template-columns:auto 1fr;gap:.3rem 1.2rem;margin:0 0 1rem"
          >
            <dt class="muted">Opens</dt>
            <dd>${fmt.date(ev.startDate)}</dd>
            <dt class="muted">Closes</dt>
            <dd>${fmt.date(ev.endDate)}</dd>
            <dt class="muted">Pass mark</dt>
            <dd>${ev.passPercent ? ev.passPercent + "%" : "None"}</dd>
            <dt class="muted">Negative marking</dt>
            <dd>${ev.negativeMarking || 0}</dd>
            <dt class="muted">Results</dt>
            <dd>${ev.resultVisible ? "Visible" : "Hidden"}</dd>
          </dl>
          <button class="btn primary" data-act="editEvent">
            Edit settings
          </button>
        </section>
        <section class="card">
          <h2>Participant link</h2>
          <p class="muted">
            Generate codes under Participants. Each person gets one link:
          </p>
          <p class="mono">${location.origin}/?token=CODE</p>
        </section>`,
    );
  } else if (tab === "questions") await QView(P, id, "#tab");
  else if (tab === "participants") await PView(P, id, "#tab");
  else if (tab === "results") await RView(P, id);
  else if (tab === "integrity") await IView(P, id);
}

// ---------- questions ----------
const DIFF = { easy: "ok", medium: "warn", hard: "bad" };
async function QView(P, scope, into) {
  const [{ questions }, evs] = await Promise.all([
    call("questions.list", { eventId: scope }),
    events(),
  ]);
  const isEvent = scope !== "bank" && scope !== "";
  const items = isEvent ? questions : group(questions);
  const cats = [...new Set(items.map((q) => q.category))].sort();
  const inEv = (g, id) =>
    (g.copies || [g]).some((c) =>
      id === "bank" ? !c.eventId : c.eventId === id,
    );
  setList(
    items,
    (q) => `${q.text} ${q.category}`,
    (q, f) =>
      (!f.cat || q.category === f.cat) &&
      (!f.diff || q.difficulty === f.diff) &&
      (!f.type || (q.type || "mcq") === f.type) &&
      (!f.ev || inEv(q, f.ev)),
    (q) =>
      html`<tr>
        ${selBox(q.id)}
        <td>
          ${cut(q.text, 110)}
          <div class="muted">
            ${q.type === "written"
              ? "Written"
              : `${q.options.length} options`}${q.explanation
              ? ", has explanation"
              : ""}
          </div>
        </td>
        <td>${q.category}</td>
        <td>
          <span class="badge ${DIFF[q.difficulty] || ""}">${q.difficulty}</span>
        </td>
        <td>${q.marks || 1}</td>
        ${isEvent ? "" : html`<td>${usedIn(q)}</td>`}
        <td class="right">
          <button class="btn sm" data-act="editQ" data-id="${q.id}">
            Edit
          </button>
        </td>
      </tr>`,
  );
  V.grouped = !isEvent;
  V.scope = scope;
  P.into(
    into,
    html`${listTop(
      html`<button class="btn primary sm" data-act="newQ" data-scope="${scope}">
          Add question
        </button>
        ${isEvent
          ? html`<button class="btn sm" data-act="fromBank">
              Add from bank
            </button>`
          : html`<button class="btn sm needs" data-act="assign" disabled>
              Assign selected to events
            </button>`}
        <button class="btn sm" data-act="importQ" data-scope="${scope}">
          Import</button
        ><button class="btn sm" data-act="exportQ">Export JSON</button
        ><button class="btn sm" data-act="exportQCsv">Export CSV</button
        ><button class="btn sm danger needs" data-act="delQ" disabled>
          Delete (<span id="selN">0</span>)
        </button>`,
      html`${filterSel(
        "cat",
        "All categories",
        cats.map((c) => [c, c]),
      )}${filterSel("type", "All types", [
        ["mcq", "Multiple choice"],
        ["written", "Written"],
      ])}${filterSel("diff", "Any difficulty", [
        ["easy", "Easy"],
        ["medium", "Medium"],
        ["hard", "Hard"],
      ])}${isEvent
        ? ""
        : filterSel("ev", "All events", [...evs.map((e) => [e.id, e.name])])}`,
    )}
    ${tableOf([
      "sel",
      "Question",
      "Category",
      "Level",
      "Marks",
      ...(isEvent ? [] : ["Used in"]),
      "",
    ])}`,
  );
  P.alive() && drawRows();
}
async function Bank(P) {
  P(
    html`<div class="pagehead"><h1 style="margin:0">Question bank</h1></div>
      <p class="muted">Every question lives here. Assign copies to events.</p>
      <div id="bk"></div>`,
  );
  await QView(P, "", "#bk");
}
function qForm(q = {}, scope) {
  const opts =
    q.options && q.options.length ? q.options : [{ correct: true }, {}, {}, {}];
  return html`<form data-form="question">
    <input type="hidden" name="id" value="${q.id || ""}" /><input
      type="hidden"
      name="scope"
      value="${scope || ""}"
    /><input
      type="hidden"
      name="ids"
      value="${(q.copies || []).map((c) => c.id).join(",")}"
    />
    ${(q.copies || []).length > 1
      ? html`<p class="note">
          This question exists in ${q.copies.length} places. Saving updates all
          copies.
        </p>`
      : ""}
    <label class="field"
      >Type<select class="in" name="type">
        <option value="mcq">Multiple choice</option>
        <option value="written" ${q.type === "written" ? "selected" : ""}>
          Written answer
        </option>
      </select></label
    >
    <label class="field"
      >Question<small
        >Math: $x^2$ inline, $$...$$ for its own line. Use the buttons to insert
        symbols.</small
      ><textarea class="in" name="text" required>${q.text || ""}</textarea>
    </label>
    <div class="eqbar">
      ${[
        ["x²", "x^{2}"],
        ["a/b", "\\frac{a}{b}"],
        ["√", "\\sqrt{x}"],
        ["Σ", "\\sum_{i=1}^{n}"],
        ["∫", "\\int_{a}^{b}"],
        ["π", "\\pi"],
        ["≤", "\\le"],
        ["≥", "\\ge"],
        ["×", "\\times"],
        ["°", "^{\\circ}"],
      ].map(
        ([l, s]) =>
          html`<button
            type="button"
            class="btn sm"
            data-act="ins"
            data-s="${s}"
          >
            ${l}
          </button>`,
      )}
    </div>
    <div class="prev" id="qprev"></div>
    <label class="field"
      >Image URL<input class="in" name="image" value="${q.image || ""}"
    /></label>
    <div class="grid2">
      <label class="field"
        >Category<input
          class="in"
          name="category"
          value="${q.category || ""}"
          placeholder="Physics"
          required
      /></label>
      <label class="field"
        >Difficulty<select class="in" name="difficulty">
          ${["easy", "medium", "hard"].map(
            (d) =>
              html`<option
                ${(q.difficulty || "medium") === d ? "selected" : ""}
              >
                ${d}
              </option>`,
          )}
        </select></label
      >
      <label class="field"
        >Marks<input
          class="in"
          type="number"
          name="marks"
          min="1"
          value="${q.marks || 1}"
      /></label>
      <label class="field"
        >Order<small>Lower first, when shuffle is off</small
        ><input class="in" type="number" name="order" value="${q.order || 0}"
      /></label>
    </div>
    <div data-when="mcq" ${q.type === "written" ? "hidden" : ""}>
      <p class="h-sm">
        <strong>Options</strong>
        <span class="muted">Select the correct one.</span>
      </p>
      <div id="opts">${opts.map((o) => optRow(o))}</div>
      <p>
        <button type="button" class="btn sm" data-act="addopt">
          Add option
        </button>
      </p>
    </div>
    <div data-when="written" ${q.type === "written" ? "" : "hidden"}>
      <label class="field"
        >Accepted answers<small
          >One per line. Ignores case and extra spaces. Blank = manual
          check.</small
        ><textarea class="in" name="answers">
${(q.answers || []).join("\n")}</textarea
        >
      </label>
      <label class="check"
        ><input
          type="checkbox"
          name="manual"
          ${q.manual ? "checked" : ""}
        />Review unmatched answers manually</label
      >
    </div>
    <label class="field"
      >Explanation<small>Shown in results review.</small
      ><textarea class="in" name="explanation">${q.explanation || ""}</textarea>
    </label>
    <div class="row">
      <button class="btn primary">${q.id ? "Save" : "Add question"}</button
      ><button type="button" class="btn" data-act="close">Cancel</button>
    </div>
  </form>`;
}
const optRow = (o) =>
  html`<div class="optrow">
    <input
      type="radio"
      name="correct"
      ${o.correct ? "checked" : ""}
      aria-label="Correct"
    /><input
      class="in"
      name="opt"
      value="${o.text || ""}"
      placeholder="Option text"
    /><input
      class="in"
      name="optimg"
      value="${o.image || ""}"
      placeholder="Image URL (optional)"
    /><button type="button" class="btn ghost sm" data-act="rmopt">
      Remove
    </button>
  </div>`;
const LETTERS = "ABCDEFGH";
const unq = (v) => String(v ?? "").replace(/^'(?=[=+\-@\t\r])/, "");
const rowToQ = (row) => {
  const r = Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, unq(v)]),
  );
  const ci = LETTERS.indexOf((r.correct || "").trim().toUpperCase() || "-");
  return {
    type: (r.type || "").trim().toLowerCase(),
    text: r.text,
    options: [...LETTERS]
      .map((l, i) => ({
        text: r["option" + l] || "",
        image: r["image" + l] || "",
        correct: i === ci,
      }))
      .filter((o) => o.text || o.image),
    answers: (r.answers || "").split("|"),
    manual: /^(1|true|yes)$/i.test((r.manual || "").trim()),
    category: r.category,
    difficulty: r.difficulty,
    marks: r.marks,
    order: r.order,
    explanation: r.explanation,
    image: r.image,
  };
};
const qRow = (q) => ({
  type: q.type || "mcq",
  text: q.text,
  ...Object.fromEntries(
    [...LETTERS].flatMap((l, i) => [
      ["option" + l, q.options[i]?.text || ""],
      ["image" + l, q.options[i]?.image || ""],
    ]),
  ),
  correct: LETTERS[q.options.findIndex((o) => o.correct)] || "",
  answers: (q.answers || []).join("|"),
  manual: q.manual ? "true" : "",
  category: q.category,
  difficulty: q.difficulty,
  marks: q.marks,
  order: q.order,
  explanation: q.explanation,
  image: q.image,
});

// ---------- participants ----------
const PST = {
  submitted: ["ok", "Submitted"],
  in_progress: ["warn", "In progress"],
  not_started: ["", "Not started"],
};
async function PView(P, eventId, into) {
  const { participants } = await call("participants.list", { eventId });
  const evs = await events(),
    one = !!eventId;
  setList(
    participants,
    (p) =>
      `${p.email} ${p.token} ${(p.metadata || {}).name || ""} ${(p.metadata || {}).institution || ""} ${(p.metadata || {}).className || ""}`,
    (p, f) => (!f.st || p.status === f.st) && (!f.ev || p.eventId === f.ev),
    (p) => {
      const m = p.metadata || {},
        st = PST[p.status];
      return html`<tr>
        ${selBox(p.id)}
        <td>
          <strong>${m.name || p.email || "Anonymous"}</strong>
          <div class="muted">${m.name ? p.email : ""}</div>
        </td>
        <td class="mono">${p.token}</td>
        <td>
          ${m.institution || ""}
          <div class="muted">${m.className || ""}</div>
        </td>
        ${one ? "" : html`<td>${p.eventName}</td>`}
        <td>
          <span class="badge ${st[0]}">${st[1]}</span>${p.loads > 1
            ? html` <span class="badge warn"
                >${p.loads - 1} reload${p.loads > 2 ? "s" : ""}</span
              >`
            : ""}
        </td>
        <td>${p.score || ""}</td>
        <td class="muted">${fmt.date(p.startedAt)}</td>
        <td class="right">
          <button class="btn sm" data-act="copyLink" data-t="${p.token}">
            Link
          </button>
          <button class="btn sm" data-act="editP" data-id="${p.id}">
            Edit
          </button>
          ${p.status === "in_progress"
            ? html`<button class="btn sm" data-act="extend" data-id="${p.id}">
                +Time
              </button>`
            : ""}${p.status !== "not_started"
            ? html` <button class="btn sm" data-act="reset" data-id="${p.id}">
                Retake
              </button>`
            : ""}
        </td>
      </tr>`;
    },
  );
  P.into(
    into,
    html`${listTop(
      html`<button class="btn primary sm" data-act="genP" data-ev="${eventId}">
          Add / import</button
        ><button class="btn sm needs" data-act="assignP" disabled>
          Copy to events</button
        ><button class="btn sm needs" data-act="copyLinks" disabled>
          Copy links</button
        ><button class="btn sm" data-act="exportP">Export CSV</button>
        <button class="btn sm danger needs" data-act="delP" disabled>
          Delete (<span id="selN">0</span>)</button
        >${one
          ? html`<button
              class="btn sm danger"
              data-act="delUnused"
              data-ev="${eventId}"
            >
              Delete unused
            </button>`
          : ""}`,
      html`${filterSel("st", "Any status", [
        ["not_started", "Not started"],
        ["in_progress", "In progress"],
        ["submitted", "Submitted"],
      ])}${one
        ? ""
        : filterSel(
            "ev",
            "All events",
            evs.map((e) => [e.id, e.name]),
          )}`,
    )}
    ${tableOf([
      "sel",
      "Participant",
      "Code",
      "School / class",
      ...(one ? [] : ["Event"]),
      "Status",
      "Score",
      "Started",
      "",
    ])}`,
  );
  P.alive() && drawRows();
}
const AllParticipants = async (P) => {
  P(
    html`<h1>Participants</h1>
      <div id="pp"></div>`,
  );
  await PView(P, "", "#pp");
};
const normRow = (r) => {
  const o = {};
  for (const [k, v] of Object.entries(r))
    o[k.trim().toLowerCase().replace(/[\s_]/g, "")] = v;
  return {
    email: o.email,
    name: o.name,
    institution: o.institution || o.school,
    className: o.class || o.classname || o.grade,
    contact: o.contact || o.phone,
    studentId: o.studentid || o.id,
    token: o.token || o.code,
  };
};

// ---------- results ----------
async function RView(P, id) {
  const d = await call("results.list", { eventId: id }),
    st = d.stats;
  setList(
    d.rows,
    (r) => `${r.name} ${r.email} ${r.token} ${r.institution} ${r.className}`,
    null,
    (r) =>
      html`<tr>
        ${selBox(r.id)}
        <td>${r.rank}</td>
        <td>
          <strong>${r.name || "Anonymous"}</strong>
          <div class="muted">${r.email}</div>
        </td>
        <td>
          ${r.institution}
          <div class="muted">${r.className}</div>
        </td>
        <td><strong>${r.score}</strong> / ${r.maxScore}</td>
        <td>
          <div class="row">
            <span>${r.percentage}%</span>
            <div class="bar" style="width:60px">
              <i style="width:${r.percentage}%"></i>
            </div>
          </div>
        </td>
        <td>
          ${r.pending
            ? html`<span class="badge warn">${r.pending} to review</span>`
            : ""}
          ${r.passed === true
            ? html`<span class="badge ok">Pass</span>`
            : r.passed === false
              ? html`<span class="badge bad">Fail</span>`
              : ""}
        </td>
        <td>${fmt.dur(r.timeMs)}</td>
        <td>
          ${r.late
            ? html`<span class="badge bad">Late</span>`
            : r.autoSubmitted
              ? html`<span class="badge warn">Auto</span>`
              : html`<span class="badge">Manual</span>`}
        </td>
        <td>
          <span
            class="badge ${r.risk >= 70 ? "bad" : r.risk >= 40 ? "warn" : ""}"
            >${r.risk}</span
          >
        </td>
        <td class="right">
          <button class="btn sm" data-act="viewR" data-id="${r.id}">
            Review
          </button>
        </td>
      </tr>`,
  );
  V.rows = d.rows;
  P.into(
    "#tab",
    html`<div class="stats">
        ${stat("Submissions", st.count)}${stat("Average", st.avg + "%")}${stat(
          "Median",
          st.median + "%",
        )}${stat("Highest", st.high + "%")}${stat(
          "Lowest",
          st.low + "%",
        )}${stat("Avg time", fmt.dur(st.avgTime))}${st.passRate != null
          ? stat(`Pass rate (${st.passPercent}%)`, st.passRate + "%")
          : ""}
      </div>
      <div class="two">
        <section class="card">
          <h2>Score distribution</h2>
          <div style="height:200px"><canvas id="c2"></canvas></div>
        </section>
        <section class="card">
          <h2>Hardest questions</h2>
          ${d.questions.length
            ? html`<div class="tw">
                <table class="tbl">
                  <tbody>
                    ${d.questions.slice(0, 6).map(
                      (q) =>
                        html`<tr>
                          <td>${cut(q.text, 70)}</td>
                          <td style="width:90px">
                            ${q.pct == null ? "-" : q.pct + "%"}
                          </td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>`
            : html`<p class="muted">No data.</p>`}
        </section>
      </div>
      <div class="two">
        <section class="card">
          <h2>Time taken (minutes)</h2>
          <div style="height:200px"><canvas id="c3"></canvas></div>
        </section>
        <section class="card">
          <h2>Avg seconds to answer, per question</h2>
          <div style="height:200px"><canvas id="c4"></canvas></div>
          <p class="muted">
            Q numbers follow your question order. Students may see them
            shuffled.
          </p>
        </section>
      </div>
      ${listTop(
        html`<button class="btn sm" data-act="exportR">Export CSV</button>
          <button class="btn sm danger needs" data-act="rmResult" disabled>
            Remove (<span id="selN">0</span>)
          </button>
          ${d.removed
            ? html`<button class="btn sm" data-act="restoreR">
                Restore removed (${d.removed})
              </button>`
            : ""}`,
      )}${tableOf([
        "sel",
        "#",
        "Participant",
        "School / class",
        "Score",
        "Percent",
        "Result",
        "Time",
        "Type",
        "Risk",
        "",
      ])}`,
  );
  P.alive() && drawRows();
  bar(
    "#c2",
    ["0", "10", "20", "30", "40", "50", "60", "70", "80", "90+"],
    st.dist,
  );
  bar("#c3", d.timeDist.labels, d.timeDist.data);
  bar(
    "#c4",
    d.qTimes.map((q) => "Q" + q.n),
    d.qTimes.map((q) => q.avgSec),
  );
}
async function viewResult(id) {
  const d = await call("results.detail", { id }),
    s = d.submission,
    a = s.answers || {},
    p = d.participant || {},
    m = p.metadata || {},
    l = s.antiCheatLog || {};
  openModal(
    `${m.name || "Anonymous"}: ${s.score}/${s.maxScore}`,
    html`<p class="muted">
        ${p.email || ""} ${m.institution || ""} ${m.className || ""}
      </p>
      <p>
        <span class="badge">Time ${fmt.dur(s.timeSpentMs)}</span>
        <span
          class="badge ${l.riskScore >= 70
            ? "bad"
            : l.riskScore >= 40
              ? "warn"
              : ""}"
          >Risk ${l.riskScore || 0}</span
        >
        <span class="badge">Tabs ${l.tabSwitches || 0}</span>
        <span class="badge">Fullscreen exits ${l.fullscreenExits || 0}</span>
        <span class="badge">Reloads ${Math.max((l.loads || 1) - 1, 0)}</span>
      </p>
      ${d.questions.map((q, i) => {
        const r = (s.detailedResults || {})[q.id];
        const st = !(q.id in a)
          ? "skip"
          : r === null
            ? "pend"
            : r
              ? "ok"
              : "bad";
        return html`<article class="rq ${st}">
          <h3>Q${i + 1}. ${q.text}</h3>
          ${q.type === "written"
            ? html`<div class="ropt">Answer: ${a[q.id] || "-"}</div>
                <p class="muted">
                  Accepted: ${(q.answers || []).join(", ") || "manual check"}
                </p>
                ${q.id in a
                  ? html`<div class="row">
                      <button
                        class="btn sm ${r === true ? "primary" : ""}"
                        data-act="grade"
                        data-id="${s.id}"
                        data-qid="${q.id}"
                        data-ok="1"
                      >
                        Correct
                      </button>
                      <button
                        class="btn sm ${r === false ? "danger" : ""}"
                        data-act="grade"
                        data-id="${s.id}"
                        data-qid="${q.id}"
                        data-ok="0"
                      >
                        Wrong
                      </button>
                    </div>`
                  : ""}`
            : q.options.map(
                (o, n) =>
                  html`<div
                    class="ropt ${o.correct
                      ? "right"
                      : a[q.id] === n
                        ? "wrong"
                        : ""}"
                  >
                    ${o.correct
                      ? "Correct: "
                      : a[q.id] === n
                        ? "Chosen: "
                        : ""}${o.text}
                  </div>`,
              )}
        </article>`;
      })}`,
    true,
  );
  math(modal);
}

// ---------- integrity ----------
async function IntegritySummary(P) {
  const { events: es } = await call("integrity.summary");
  P(
    html`<h1>Integrity</h1>
      ${es.length
        ? html`<div class="tw">
            <table class="tbl">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Submissions</th>
                  <th>High risk</th>
                  <th>Medium</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${es.map(
                  (e) =>
                    html`<tr>
                      <td>${e.eventName}</td>
                      <td>${e.total}</td>
                      <td>
                        ${e.high
                          ? html`<span class="badge bad">${e.high}</span>`
                          : 0}
                      </td>
                      <td>
                        ${e.medium
                          ? html`<span class="badge warn">${e.medium}</span>`
                          : 0}
                      </td>
                      <td class="right">
                        <a class="btn sm" href="#/event/${e.eventId}/integrity"
                          >Details</a
                        >
                      </td>
                    </tr>`,
                )}
              </tbody>
            </table>
          </div>`
        : html`<p class="muted">No submissions yet.</p>`}`,
  );
}
async function IView(P, id) {
  const d = await call("integrity.event", { eventId: id });
  P.into(
    "#tab",
    html`<p class="muted">
        Risk is computed on the server from tab switches, fullscreen exits,
        reloads, copy/paste, rapid answers and duplicate tabs. It is a signal,
        not proof. Review before acting.
      </p>
      <h2>Participants by risk</h2>
      <div class="tw">
        <table class="tbl">
          <thead>
            <tr>
              <th>Participant</th>
              <th>Risk</th>
              <th>Tabs</th>
              <th>Fullscreen</th>
              <th>Copy/paste</th>
              <th>Reloads</th>
              <th>Rapid</th>
              <th>Dup tabs</th>
              <th>Score</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${d.people.map(
              (p) =>
                html`<tr>
                  <td>
                    ${p.name || "Anonymous"}
                    <div class="mono muted">${p.token.slice(0, 8)}</div>
                  </td>
                  <td>
                    <span
                      class="badge ${p.risk >= 70
                        ? "bad"
                        : p.risk >= 40
                          ? "warn"
                          : ""}"
                      >${p.risk}</span
                    >
                  </td>
                  <td>${p.tabSwitches}</td>
                  <td>${p.fullscreenExits}</td>
                  <td>${p.copy}</td>
                  <td>${p.reloads}</td>
                  <td>${p.rapid}</td>
                  <td>${p.dupTabs}</td>
                  <td>${p.score}</td>
                  <td>
                    <button
                      class="btn sm danger"
                      data-act="rmResult"
                      data-id="${p.token}"
                    >
                      Remove
                    </button>
                  </td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
      <h2 style="margin-top:1.5rem">Matching answers (85%+)</h2>
      ${d.pairs.length
        ? html`<div class="tw">
            <table class="tbl">
              <tbody>
                ${d.pairs.map(
                  (x) =>
                    html`<tr>
                      <td>${x.an || x.a.slice(0, 8)}</td>
                      <td>${x.bn || x.b.slice(0, 8)}</td>
                      <td>
                        <span class="badge ${x.sim >= 95 ? "bad" : "warn"}"
                          >${x.sim}%</span
                        >
                      </td>
                      <td class="muted">${x.common} shared questions</td>
                    </tr>`,
                )}
              </tbody>
            </table>
          </div>`
        : html`<p class="muted">None.</p>`}
      <h2 style="margin-top:1.5rem">Same device</h2>
      ${d.devices.length
        ? html`<p class="muted">
              Shared school computers can cause this. Check before judging.
            </p>
            ${d.devices.map(
              (g) =>
                html`<div class="card">
                  ${g.label}: ${g.tokens.length} submissions
                  <span class="mono muted"
                    >${g.tokens.map((t) => t.slice(0, 6)).join(", ")}</span
                  >
                </div>`,
            )}`
        : html`<p class="muted">None.</p>`}`,
  );
}

function Settings(P) {
  P(
    html`<h1>Settings</h1>
      <section class="card wide">
        <h2>Change password</h2>
        <form data-form="password">
          <label class="field"
            >Current password<input
              class="in"
              type="password"
              name="currentPassword"
              required
              autocomplete="current-password"
          /></label>
          <label class="field"
            >New password<small>8+ characters</small
            ><input
              class="in"
              type="password"
              name="newPassword"
              minlength="8"
              required
              autocomplete="new-password"
          /></label>
          <button class="btn primary">Change password</button>
        </form>
      </section>
      <section class="card wide">
        <h2>Sessions</h2>
        <p class="muted">Sign out every other device.</p>
        <button class="btn" data-act="signOutAll">
          Sign out other sessions
        </button>
      </section>`,
  );
}

// ---------- actions ----------
const ids = () => [...sel];
const ACT = {
  close: () => {
    if (dirty && !confirm("Discard unsaved changes?")) return;
    dirty = false;
    modal.close();
  },
  reload: () => ($("#view") ? route() : location.reload()),
  more: () => {
    V.limit += 100;
    drawRows();
  },
  async logout() {
    await call("logout").catch(() => {});
    showLogin();
  },
  async signOutAll() {
    await call("signOutAll");
    toast("Other sessions signed out", "success");
  },
  newEvent: () => openModal("New event", eventForm()),
  editEvent: () => openModal("Event settings", eventForm(CUR)),
  async toggle(el) {
    const { id, field } = el.dataset,
      value = el.dataset.value === "true";
    patch("events", (e) => (e.id === id ? { ...e, [field]: value } : e));
    await call("events.toggle", { id, field, value }).finally(route);
  },
  async dupEvent(el) {
    await call("events.duplicate", { id: el.dataset.id });
    toast("Duplicated", "success");
    await events(true);
    route();
  },
  async delEvent(el) {
    if (
      !confirm(
        `Delete "${el.dataset.name}" and its participants and submissions? Bank keeps questions.`,
      )
    )
      return;
    await call("events.delete", { id: el.dataset.id });
    toast("Deleted", "success");
    await events(true);
    route();
  },
  newQ: (el) => {
    openModal("Add question", qForm({}, el.dataset.scope), true);
    prevQ($("[data-form=question]"));
  },
  async editQ(el) {
    const q = V.items.find((x) => x.id === el.dataset.id);
    openModal("Edit question", qForm(q, V.scope), true);
    prevQ($("[data-form=question]"));
  },
  ins: (el) => {
    dirty = true;
    const fresh = !(lastField && lastField.isConnected),
      t = fresh ? $("[name=text]", modal) : lastField,
      s = "$" + el.dataset.s + "$";
    if (fresh) t.selectionStart = t.selectionEnd = t.value.length;
    t.setRangeText(s, t.selectionStart, t.selectionEnd, "end");
    t.focus();
    prevQ(t.closest("form"));
  },
  async unassign(el) {
    if (!confirm("Remove from event? Bank keeps it.")) return;
    const id = el.dataset.id;
    patch("questions", (q) => (q.id === id ? { ...q, eventId: null } : q));
    await call("questions.remove", { ids: [id] }).finally(route);
    toast("Removed", "success");
  },
  addopt: () => {
    const d = document.createElement("div");
    d.innerHTML = optRow({}).v;
    $("#opts").appendChild(d.firstElementChild);
  },
  rmopt: (el) => {
    if ($$(".optrow").length > 2) el.closest(".optrow").remove();
  },
  async delQ() {
    const all = V.grouped
      ? V.items
          .filter((g) => sel.has(g.id))
          .flatMap((g) => g.copies.map((c) => c.id))
      : ids();
    const action = V.grouped ? "questions.delete" : "questions.remove";
    if (
      !confirm(
        V.grouped
          ? `Permanently delete ${sel.size} question(s) everywhere?`
          : `Remove ${sel.size} question(s)? Bank keeps them.`,
      )
    )
      return;
    const gone = new Set(all);
    sel.clear();
    patch("questions", (q) => (gone.has(q.id) ? null : q));
    await call(action, { ids: all }).finally(route);
    toast("Done", "success");
  },
  importQ: (el) =>
    openModal(
      "Import questions",
      html`<form data-form="import">
        <input type="hidden" name="scope" value="${el.dataset.scope}" />
        <p class="muted">
          CSV columns: type (mcq/written), text, optionA-H, imageA-H, correct,
          answers (split with |), manual (true), category, difficulty, marks,
          order, explanation, image. Or JSON array.
        </p>
        <p>
          <button type="button" class="btn sm" data-act="tplQ">
            Download CSV template
          </button>
        </p>
        <label class="field"
          >File<input
            class="in"
            type="file"
            name="file"
            accept=".csv,.json,.txt" /></label
        ><label class="field"
          >Or paste<textarea class="in" name="paste" rows="6"></textarea>
        </label>
        ${el.dataset.scope && el.dataset.scope !== "bank"
          ? html`<label class="check"
              ><input type="checkbox" name="replace" />Replace existing
              questions in this event</label
            >`
          : ""}
        <div class="row">
          <button class="btn primary">Import</button
          ><button type="button" class="btn" data-act="close">Cancel</button>
        </div>
      </form>`,
    ),
  tplQ: () => {
    const base = {
      category: "Math",
      difficulty: "easy",
      marks: 1,
      order: 0,
      explanation: "",
      image: "",
    };
    download(
      "questions-template.csv",
      csv(
        [
          {
            ...base,
            text: "2 + 2 = ?",
            options: [{ text: "3" }, { text: "4", correct: true }],
          },
          {
            ...base,
            type: "written",
            text: "Capital of India?",
            options: [],
            answers: ["New Delhi", "Delhi"],
            manual: true,
          },
        ].map(qRow),
      ),
    );
  },
  exportQ: () =>
    download(
      `questions-${Date.now()}.json`,
      JSON.stringify(
        V.f.map(
          ({ id, eventId, createdAt, updatedAt, isGlobal, copies, ...r }) => r,
        ),
        null,
        2,
      ),
      "application/json",
    ),
  exportQCsv: () =>
    download(`questions-${Date.now()}.csv`, "\ufeff" + csv(V.f.map(qRow))),
  async grade(el) {
    await call("results.grade", {
      id: el.dataset.id,
      qid: el.dataset.qid,
      ok: el.dataset.ok === "1",
    });
    await viewResult(el.dataset.id);
    route();
  },
  async assign() {
    const evs = await events();
    openModal(
      `Assign ${sel.size} question(s)`,
      html`<form data-form="assign">
        <p class="muted">
          Copies are added to each chosen event. Originals stay.
        </p>
        ${evs.map(
          (e) =>
            html`<label class="check"
              ><input
                type="checkbox"
                name="ev"
                value="${e.id}"
              />${e.name}</label
            >`,
        )}
        <label class="check"
          ><input type="checkbox" name="replace" /><strong
            >Replace existing questions in chosen events</strong
          ></label
        >
        <div class="row">
          <button class="btn primary">Assign</button
          ><button type="button" class="btn" data-act="close">Cancel</button>
        </div>
      </form>`,
    );
  },
  async fromBank() {
    const all = (await call("questions.list", { eventId: "" })).questions;
    const questions = group(all).filter(
      (g) => !g.copies.some((c) => c.eventId === CUR.id),
    );
    openModal(
      "Add from bank",
      questions.length
        ? html`<form data-form="frombank">
            ${questions.map(
              (q) =>
                html`<label class="check"
                  ><input type="checkbox" name="q" value="${q.id}" />${cut(
                    q.text,
                    100,
                  )} <span class="badge">${q.category}</span></label
                >`,
            )}
            <div class="row">
              <button class="btn primary">Add selected</button
              ><button type="button" class="btn" data-act="close">
                Cancel
              </button>
            </div>
          </form>`
        : html`<p class="muted">Nothing left to add.</p>`,
      true,
    );
  },
  genP: (el) => {
    const fixed = el.dataset.ev;
    openModal(
      "Add participants",
      html`<form data-form="gen">
        ${fixed
          ? html`<input type="hidden" name="eventId" value="${fixed}" />`
          : html`<label class="field"
              >Event<select class="in" name="eventId" required>
                <option value="">Choose event</option>
                ${(S.events || []).map(
                  (e) => html`<option value="${e.id}">${e.name}</option>`,
                )}
              </select></label
            >`}
        <h3 class="h-sm">Add one person</h3>
        <div class="grid2">
          <label class="field">Name<input class="in" name="name" /></label
          ><label class="field"
            >Email<input class="in" type="email" name="email"
          /></label>
          <label class="field"
            >Institution<input class="in" name="institution" /></label
          ><label class="field"
            >Class<input class="in" name="className"
          /></label>
          <label class="field">Contact<input class="in" name="contact" /></label
          ><label class="field"
            >Student ID<input class="in" name="studentId"
          /></label>
        </div>
        <label class="field"
          >Custom access code<small
            >Optional. 4-64 letters, digits, - or _. Blank = random.</small
          ><input class="in" name="token" autocomplete="off" spellcheck="false"
        /></label>
        <h3 class="h-sm" style="margin-top:1rem">Or in bulk</h3>
        <label class="field"
          >Anonymous codes<small>How many codes with no name</small
          ><input
            class="in"
            type="number"
            name="count"
            min="0"
            max="2000"
            value="0"
        /></label>
        <label class="field"
          >CSV file<small
            >Header: email, name, institution, class, contact, studentId,
            token</small
          ><input class="in" type="file" name="file" accept=".csv,.txt"
        /></label>
        <label class="field"
          >Or paste CSV<textarea
            class="in"
            name="paste"
            rows="4"
            placeholder="email,name,institution,class,token"
          ></textarea>
        </label>
        <div class="row">
          <button class="btn primary">Add</button
          ><button type="button" class="btn" data-act="close">Cancel</button>
        </div>
      </form>`,
    );
  },
  async assignP() {
    const evs = await events();
    openModal(
      `Copy ${sel.size} participant(s) to events`,
      html`<form data-form="passign">
        <p class="muted">
          Each person gets a new access code in every chosen event. Duplicate
          emails are skipped.
        </p>
        ${evs.map(
          (e) =>
            html`<label class="check"
              ><input
                type="checkbox"
                name="ev"
                value="${e.id}"
              />${e.name}</label
            >`,
        )}
        <div class="row">
          <button class="btn primary">Copy</button
          ><button type="button" class="btn" data-act="close">Cancel</button>
        </div>
      </form>`,
    );
  },
  async editP(el) {
    const p = V.items.find((x) => x.id === el.dataset.id),
      m = p.metadata || {};
    openModal(
      "Edit participant",
      html`<form data-form="pedit">
        <input type="hidden" name="id" value="${p.id}" />
        <div class="grid2">
          <label class="field"
            >Name<input class="in" name="name" value="${m.name || ""}" /></label
          ><label class="field"
            >Email<input
              class="in"
              type="email"
              name="email"
              value="${p.email || ""}"
          /></label>
          <label class="field"
            >Institution<input
              class="in"
              name="institution"
              value="${m.institution || ""}" /></label
          ><label class="field"
            >Class<input
              class="in"
              name="className"
              value="${m.className || ""}"
          /></label>
          <label class="field"
            >Contact<input
              class="in"
              name="contact"
              value="${m.contact || ""}" /></label
          ><label class="field"
            >Student ID<input
              class="in"
              name="studentId"
              value="${m.studentId || ""}"
          /></label>
        </div>
        <label class="field"
          >Access code<small>Changing it invalidates the old link.</small
          ><input
            class="in"
            name="token"
            value="${p.token}"
            required
            pattern="[A-Za-z0-9_\\-]{4,64}"
            autocomplete="off"
            spellcheck="false"
        /></label>
        <div class="row">
          <button class="btn primary">Save</button
          ><button type="button" class="btn" data-act="close">Cancel</button>
        </div>
      </form>`,
    );
  },
  copyLink: (el) => clip(link(el.dataset.t), "Link copied"),
  copyLinks: () =>
    clip(
      V.items
        .filter((p) => sel.has(p.id))
        .map(
          (p) =>
            `${(p.metadata || {}).name || p.email || ""}\t${link(p.token)}`,
        )
        .join("\n"),
      "Links copied",
    ),
  async extend(el) {
    const m = prompt("Add how many minutes?", "10");
    if (!m) return;
    await call("participants.extend", { id: el.dataset.id, minutes: +m });
    toast("Time added", "success");
    route();
  },
  async reset(el) {
    if (!confirm("Allow retake? This deletes their submission and answers."))
      return;
    await call("participants.reset", { id: el.dataset.id });
    toast("Reset", "success");
    route();
  },
  async rmResult(el) {
    const list = el.dataset.id ? [el.dataset.id] : ids();
    if (!confirm(`Remove ${list.length} result(s) and integrity data?`)) return;
    await call("results.remove", { ids: list });
    sel.clear();
    route();
  },
  async restoreR() {
    await call("results.restore", { eventId: CUR.id });
    route();
  },
  async delP() {
    if (!confirm(`Delete ${sel.size} participant(s) and their results?`))
      return;
    await call("participants.delete", { ids: ids() });
    toast("Deleted", "success");
    await events(true);
    route();
  },
  async delUnused(el) {
    if (!confirm("Delete all codes that were never used?")) return;
    const d = await call("participants.deleteUnused", {
      eventId: el.dataset.ev,
    });
    toast(`Deleted ${d.deleted}`, "success");
    await events(true);
    route();
  },
  exportP: () =>
    download(
      "participants.csv",
      csv(
        V.f.map((p) => {
          const m = p.metadata || {};
          return {
            name: m.name || "",
            email: p.email,
            institution: m.institution || "",
            class: m.className || "",
            event: p.eventName,
            code: p.token,
            link: link(p.token),
            status: p.status,
            score: p.score || "",
          };
        }),
      ),
    ),
  exportR: () =>
    download(
      "results.csv",
      csv(
        V.rows.map((r) => ({
          rank: r.rank,
          name: r.name,
          email: r.email,
          institution: r.institution,
          class: r.className,
          code: r.token,
          score: r.score,
          max: r.maxScore,
          percent: r.percentage,
          result: r.pending
            ? "Pending"
            : r.passed == null
              ? ""
              : r.passed
                ? "Pass"
                : "Fail",
          time: fmt.dur(r.timeMs),
          submitted: r.submittedAt ? new Date(r.submittedAt).toISOString() : "",
          type: r.late ? "Late" : r.autoSubmitted ? "Auto" : "Manual",
          risk: r.risk,
        })),
      ),
    ),
  viewR: (el) => viewResult(el.dataset.id),
  copyAll: (el) => clip(el.dataset.t.replaceAll("|", "\n"), "Copied"),
  dlCodes: (el) =>
    download(
      "access-codes.csv",
      csv(
        el.dataset.t.split("|").map((x) => {
          const [name, email, token, event] = x.split("\t");
          return { name, email, event, code: token, link: link(token) };
        }),
      ),
    ),
};
function createdModal(r) {
  const flat = r.created
    .map(
      (c) =>
        `${c.name}\t${c.email}\t${c.token}\t${c.eventId ? evName(c.eventId) : ""}`,
    )
    .join("|");
  openModal(
    `${r.created.length} codes created`,
    html`${r.skipped.length
        ? html`<p class="muted">
            Skipped ${r.skipped.length} duplicate email(s).
          </p>`
        : ""}
      <div class="row">
        <button
          class="btn primary"
          data-act="copyAll"
          data-t="${r.created
            .map((c) => `${c.name ? c.name + " " : ""}${link(c.token)}`)
            .join("|")}"
        >
          Copy all links</button
        ><button class="btn" data-act="dlCodes" data-t="${flat}">
          Download CSV</button
        ><button class="btn" data-act="close">Done</button>
      </div>
      <div class="tw" style="margin-top:1rem">
        <table class="tbl">
          <tbody>
            ${r.created.slice(0, 200).map(
              (c) =>
                html`<tr>
                  <td>${c.name || c.email || "Anonymous"}</td>
                  <td class="mono">${c.token}</td>
                  <td class="muted">${c.eventId ? evName(c.eventId) : ""}</td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>`,
    true,
  );
}
const val = (f, n) => f.elements[n].value,
  chk = (f, n) => f.elements[n].checked;
const FORM = {
  async login(f) {
    await call("login", { password: val(f, "password") });
    await start();
  },
  async event(f) {
    const data = {
      name: val(f, "name"),
      instructions: val(f, "instructions"),
      duration: val(f, "duration"),
      maxParticipants: val(f, "maxParticipants"),
      startDate: dt(val(f, "startDate")),
      endDate: dt(val(f, "endDate")),
      passPercent: val(f, "passPercent"),
      negativeMarking: val(f, "negativeMarking"),
      welcomeImage: val(f, "welcomeImage"),
      welcomeMessage: val(f, "welcomeMessage"),
      resultsHiddenImage: val(f, "resultsHiddenImage"),
      resultsHiddenMessage: val(f, "resultsHiddenMessage"),
    };
    [
      "isActive",
      "resultVisible",
      "shuffleQuestions",
      "shuffleOptions",
      "showCorrectAnswers",
    ].forEach((k) => (data[k] = chk(f, k)));
    const r = await call("events.save", { id: val(f, "id"), data });
    modal.close();
    await events(true);
    toast("Saved", "success");
    val(f, "id") ? route() : (location.hash = `#/event/${r.id}/overview`);
  },
  async question(f) {
    const options = $$(".optrow", f).map((r) => ({
      text: $("[name=opt]", r).value,
      image: $("[name=optimg]", r).value,
      correct: $("[type=radio]", r).checked,
    }));
    const data = {
      text: val(f, "text"),
      image: val(f, "image"),
      category: val(f, "category"),
      difficulty: val(f, "difficulty"),
      marks: val(f, "marks"),
      order: val(f, "order"),
      explanation: val(f, "explanation"),
      options,
      type: val(f, "type"),
      answers: val(f, "answers").split("\n"),
      manual: chk(f, "manual"),
    };
    const id = val(f, "id"),
      idl = val(f, "ids").split(",").filter(Boolean);
    const body = {
      id,
      ids: idl.length > 1 ? idl : undefined,
      eventId: val(f, "scope"),
      data,
    };
    dirty = false;
    modal.close();
    if (id) {
      const hit = new Set(idl.length > 1 ? idl : [id]);
      const written = data.type === "written";
      const next = {
        ...data,
        marks: +data.marks || 1,
        order: +data.order || 0,
        options: written ? [] : data.options.filter((o) => o.text || o.image),
        answers: written
          ? data.answers.map((a) => a.trim()).filter(Boolean)
          : [],
      };
      patch("questions", (q) => (hit.has(q.id) ? { ...q, ...next } : q));
    }
    // not awaited: UI stays free
    call("questions.save", body).then(
      () => {
        toast("Saved", "success");
        route();
      },
      (x) => {
        err(x);
        if (!modal.open && f.isConnected) {
          modal.showModal();
          dirty = true;
        }
        route();
      },
    );
  },
  async import(f) {
    const file = f.elements.file.files[0],
      text = (file ? await file.text() : val(f, "paste")).trim();
    if (!text) throw new Error("Choose a file or paste data");
    let items;
    if (/^[\[{]/.test(text)) {
      items = JSON.parse(text);
      if (!Array.isArray(items)) items = items.questions || [];
    } else
      items = Papa.parse(text, { header: true, skipEmptyLines: true }).data.map(
        rowToQ,
      );
    const r = await call("questions.import", {
      eventId: val(f, "scope"),
      items,
      replace: f.elements.replace && f.elements.replace.checked,
    });
    modal.close();
    toast(
      `Imported ${r.imported}, failed ${r.failed}`,
      r.failed ? "warning" : "success",
      6000,
    );
    if (r.errors.length) toast(r.errors[0], "warning", 8000);
    await events(true);
    route();
  },
  async assign(f) {
    const eventIds = $$("[name=ev]:checked", f).map((c) => c.value);
    const r = await call("questions.assign", {
      ids: ids(),
      eventIds,
      replace: chk(f, "replace"),
    });
    modal.close();
    toast(`Assigned ${r.assigned}`, "success");
    await events(true);
    route();
  },
  async frombank(f) {
    const qs = $$("[name=q]:checked", f).map((c) => c.value);
    if (!qs.length) throw new Error("Pick at least one");
    await call("questions.assign", { ids: qs, eventIds: [CUR.id] });
    modal.close();
    toast("Added", "success");
    await events(true);
    route();
  },
  async gen(f) {
    const eventId = val(f, "eventId");
    if (!eventId) throw new Error("Choose an event");
    const file = f.elements.file.files[0],
      text = (file ? await file.text() : val(f, "paste")).trim();
    const rows = text
      ? Papa.parse(text, { header: true, skipEmptyLines: true }).data.map(
          normRow,
        )
      : [];
    const one = {
      name: val(f, "name"),
      email: val(f, "email"),
      institution: val(f, "institution"),
      className: val(f, "className"),
      contact: val(f, "contact"),
      studentId: val(f, "studentId"),
      token: val(f, "token"),
    };
    if (Object.values(one).some((v) => v.trim())) rows.unshift(one);
    createdModal(
      await call("participants.generate", {
        eventId,
        count: val(f, "count"),
        rows,
      }),
    );
    await events(true);
    route();
  },
  async passign(f) {
    const eventIds = $$("[name=ev]:checked", f).map((c) => c.value);
    if (!eventIds.length) throw new Error("Pick at least one event");
    createdModal(await call("participants.assign", { ids: ids(), eventIds }));
    await events(true);
    route();
  },
  async pedit(f) {
    const metadata = {};
    ["name", "institution", "className", "contact", "studentId"].forEach(
      (k) => (metadata[k] = val(f, k)),
    );
    await call("participants.save", {
      id: val(f, "id"),
      email: val(f, "email"),
      token: val(f, "token"),
      metadata,
    });
    modal.close();
    toast("Saved", "success");
    route();
  },
  async password(f) {
    await call("changePassword", {
      currentPassword: val(f, "currentPassword"),
      newPassword: val(f, "newPassword"),
    });
    toast("Password changed. Other sessions signed out.", "success");
    f.reset();
  },
};

// ---------- wiring ----------
document.addEventListener("change", (e) => {
  if (e.target.name === "type")
    $$("[data-when]", e.target.form).forEach(
      (d) => (d.hidden = d.dataset.when !== e.target.value),
    );
});
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || !ACT[el.dataset.act]) return;
  el.disabled === false &&
    el.matches("button") &&
    el.dataset.act !== "close" &&
    (el.disabled = true);
  try {
    await ACT[el.dataset.act](el);
  } catch (x) {
    err(x);
  } finally {
    if (el.isConnected) el.disabled = false;
  }
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest("[data-form]");
  if (!f) return;
  e.preventDefault();
  const b = $("button:not([type=button])", f);
  if (b) b.disabled = true;
  try {
    await FORM[f.dataset.form](f);
  } catch (x) {
    err(x);
  } finally {
    if (b) b.disabled = false;
  }
});
let st = 0;
document.addEventListener("focusin", (e) => {
  if (e.target.matches("#modal textarea, #modal input.in"))
    lastField = e.target;
});
document.addEventListener("input", (e) => {
  const qf = e.target.closest("[data-form=question]");
  if (qf) prevQ(qf);
  if (e.target.matches("[data-search]") && V) {
    clearTimeout(st);
    st = setTimeout(() => {
      V.q = e.target.value;
      V.limit = 100;
      drawRows();
    }, 120);
  }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.matches("[data-fl]") && V) {
    V.fl[t.dataset.fl] = t.value;
    V.limit = 100;
    drawRows();
  } else if (t.matches("[data-sel]")) {
    t.checked ? sel.add(t.dataset.sel) : sel.delete(t.dataset.sel);
    updSel();
  } else if (t.matches("[data-selall]") && V) {
    V.f.forEach((i) => (t.checked ? sel.add(i.id) : sel.delete(i.id)));
    updSel();
  }
});
addEventListener("hashchange", route);

async function start() {
  shell();
  if (!location.hash) location.hash = "#/";
  await route();
  for (const a of ["questions.list", "participants.list"])
    fresh(JSON.stringify([a, { eventId: "" }])).catch(() => {});
}
(async () => {
  mountTop();
  try {
    await call("me");
    await start();
  } catch (e) {
    if (!e.silent)
      put(
        app,
        html`<main class="center">
          <div class="card narrow">
            <p>${e.message}</p>
            <button class="btn" data-act="reload">Retry</button>
          </div>
        </main>`,
      );
  }
})();
