"use strict";
const app = $("#app");
const qs = new URLSearchParams(location.search);
let token = (
  qs.get("token") ||
  sessionStorage.getItem("edu:token") ||
  ""
).trim();
if (qs.get("token")) {
  sessionStorage.setItem("edu:token", token);
  history.replaceState(null, "", "/");
}

// seeded shuffle: same order after refresh, different per participant
function xmur3(s) {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rngFor = (s) => mulberry32(xmur3(s)());
const shuffle = (a, r) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

let Q = [],
  answers = {},
  flags = new Set(),
  idx = 0,
  endAt = 0,
  total = 1,
  offset = 0,
  lsKey = "",
  tm = 0,
  saveT = 0,
  submitting = false,
  first = true;
const warned = new Set();
const has = (id) => String(answers[id] ?? "").trim() !== "";
const WARN = [
  [300, "5 minutes left."],
  [60, "1 minute left."],
  [30, "30 seconds left. Auto-submit soon."],
];

function viewEntry(err) {
  put(
    app,
    html`<main class="center">
      <form class="card narrow" id="entry">
        <h1>Enter your access code</h1>
        ${err ? html`<p style="color:var(--bad)">${err}</p>` : ""}
        <label class="field"
          >Access code<input
            class="in"
            name="code"
            required
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            autofocus
        /></label>
        <button class="btn primary">Continue</button>
      </form>
    </main>`,
  );
  $("#entry").addEventListener("submit", (e) => {
    e.preventDefault();
    token = new FormData(e.target).get("code").trim();
    boot();
  });
}

async function boot() {
  mountTop();
  if (!token) return viewEntry();
  put(
    app,
    html`<section class="welcome">
      <div class="sk" style="width:55%;height:34px"></div>
      <div class="sk"></div>
      <div class="sk" style="width:80%"></div>
    </section>`,
  );
  try {
    const info = await api("quiz", { action: "enter", token });
    sessionStorage.setItem("edu:token", token);
    if (info.status === "submitted") return location.replace("result.html");
    welcome(info);
  } catch (e) {
    if (e.status) {
      token = "";
      sessionStorage.removeItem("edu:token");
      viewEntry(e.message);
    } else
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
}

function welcome(i) {
  const ev = i.event,
    resume = i.status === "in_progress",
    early = i.status === "early";
  const over =
    resume && i.endAt - (Date.now() + (i.serverNow - Date.now())) <= 0;
  put(
    app,
    html`<section class="welcome">
      <h1>${ev.name}</h1>
      ${i.name ? html`<p class="muted">Signed in as ${i.name}</p>` : ""}
      ${url(ev.image) ? html`<img src="${ev.image}" alt="" />` : ""}
      ${ev.message || ev.instructions
        ? html`<p class="msg">${ev.message || ev.instructions}</p>`
        : ""}
      <div class="facts">
        <div><b>${ev.duration}</b><span>minutes</span></div>
        <div><b>${ev.questions}</b><span>questions</span></div>
      </div>
      <ul class="rules">
        <li>
          The timer runs on our server. Closing this page does not pause it.
        </li>
        <li>
          Answers save as you go. If your connection drops, keep working. We
          retry.
        </li>
        <li>
          Tab switches, leaving fullscreen and copy attempts are logged and
          shown to your organiser.
        </li>
        <li>One attempt. It submits itself at zero.</li>
      </ul>
      ${early
        ? html`<div class="note">
            Opens ${fmt.date(i.opensAt)}. Reload this page then.
          </div>`
        : over
          ? html`<div class="note">
                Time ran out. Resuming submits your saved answers.
              </div>
              <button class="btn primary bigbtn" data-act="go">
                Submit saved answers
              </button>`
          : html`<button class="btn primary bigbtn" data-act="go">
              ${resume ? "Resume quiz" : "Start quiz"}
            </button>`}
    </section>`,
  );
}

async function go() {
  const b = $("[data-act=go]");
  b.disabled = true;
  try {
    AC.enterFS(); // must run inside the click gesture
    await api("quiz", { action: "start", token });
    await run();
  } catch (e) {
    b.disabled = false;
    toast(e.message, "error");
  }
}

async function run() {
  const d = await api("quiz", { action: "questions", token });
  offset = d.serverNow - Date.now();
  endAt = d.endAt;
  total = Math.max(d.endAt - d.startedAt, 1);
  let list = d.questions;
  if (d.shuffleQuestions) list = shuffle(list, rngFor(token));
  Q = list.map((x) => {
    let o = (x.options || []).map((op, i) => ({ ...op, i }));
    if (d.shuffleOptions) o = shuffle(o, rngFor(token + x.id));
    return { ...x, opts: o };
  });
  if (!Q.length)
    throw new Error("This quiz has no questions yet. Contact your organiser.");
  lsKey = `edu:ans:${token}:${d.startedAt}`;
  let local = {};
  try {
    local = JSON.parse(localStorage.getItem(lsKey) || "{}");
  } catch {}
  answers = { ...d.draft, ...(local.answers || {}) };
  flags = new Set([...(d.flags || []), ...(local.flags || [])]);
  AC.start(token);
  put(
    app,
    html`<div class="exam">
      <div class="exam-bar">
        <strong id="prog"></strong><span class="muted" id="saved"></span
        ><span class="grow"></span>
        <div class="timer" id="timer" role="timer">--:--</div>
        <button class="btn primary sm" data-act="submit">Submit</button>
      </div>
      <div class="meter"><i id="meter" style="width:0"></i></div>
      <div class="exam-body">
        <main id="qbox"></main>
        <aside>
          <div class="card">
            <h2 class="h-sm">Questions</h2>
            <div class="palette" id="pal"></div>
            <p class="legend">
              Filled = answered. Underline = flagged. Keys: left/right to move,
              1-9 to pick.
            </p>
          </div>
        </aside>
      </div>
    </div>`,
  );
  if (!$("#dlg")) {
    const dl = document.createElement("dialog");
    dl.id = "dlg";
    dl.className = "modal";
    document.body.appendChild(dl);
  }
  renderQ();
  warmAll();
  clearInterval(tm);
  tm = setInterval(tick, 500);
  tick();
  addEventListener("beforeunload", guard);
  document.addEventListener("keydown", keys);
}

function renderQ() {
  const x = Q[idx],
    a = answers[x.id];
  AC.view(x.id);
  put(
    $("#qbox"),
    html`<article class="card">
      <div class="q-meta">
        <span>Question ${idx + 1} of ${Q.length}</span
        ><span>${x.marks} mark${x.marks > 1 ? "s" : ""}</span>
      </div>
      <h1 class="q-text">${x.question}</h1>
      ${url(x.image) ? html`<img class="q-img" src="${x.image}" alt="" />` : ""}
      ${x.type === "written"
        ? html`<textarea
            class="in"
            id="written"
            maxlength="500"
            placeholder="Type your answer"
            aria-label="Your answer"
          >
${a ?? ""}</textarea
          >`
        : html`<div class="opts" role="radiogroup">
            ${x.opts.map(
              (o, n) =>
                html`<button
                  type="button"
                  class="opt ${a === o.i ? "sel" : ""}"
                  role="radio"
                  aria-checked="${a === o.i}"
                  data-act="pick"
                  data-i="${o.i}"
                >
                  <kbd>${n + 1}</kbd><span>${o.text}</span>${url(o.image)
                    ? html`<img src="${o.image}" alt="" />`
                    : ""}
                </button>`,
            )}
          </div>`}
      <div class="q-nav">
        <button class="btn" data-act="prev" ${idx === 0 ? "disabled" : ""}>
          Previous
        </button>
        <button
          class="btn ghost ${flags.has(x.id) ? "on" : ""}"
          data-act="flag"
        >
          ${flags.has(x.id) ? "Unflag" : "Flag for review"}
        </button>
        <button class="btn primary" data-act="next">
          ${idx === Q.length - 1 ? "Review and submit" : "Next"}
        </button>
      </div>
    </article>`,
  );
  setProg();
  math($("#qbox"));
  prefetch();
}
// Preload images: next 5 questions first, then everything else in the background.
const seen = new Set();
const imgs = (q) =>
  [q.image, ...q.opts.map((o) => o.image)].filter(
    (u) => url(u) && !seen.has(u),
  );
function load1(u, done) {
  seen.add(u);
  const im = new Image();
  im.decoding = "async";
  if (done) im.onload = im.onerror = done;
  im.src = u;
}
function prefetch() {
  for (let k = 1; k <= 5; k++) {
    const q = Q[idx + k];
    if (!q) break;
    imgs(q).forEach((u) => load1(u));
  }
}
function warmAll() {
  const urls = [];
  Q.forEach((q) => imgs(q).forEach((u) => urls.push(u)));
  let i = 0;
  const next = () => {
    while (i < urls.length && seen.has(urls[i])) i++;
    if (submitting || i >= urls.length) return;
    load1(urls[i++], () => setTimeout(next, 150));
  };
  (window.requestIdleCallback || setTimeout)(next);
}
function setProg() {
  const n = Q.filter((q) => has(q.id)).length,
    pal = $("#pal");
  $("#prog").textContent = `${n} / ${Q.length} answered`;
  const cls = (q, i) =>
    `${has(q.id) ? "done" : ""} ${flags.has(q.id) ? "flag" : ""} ${i === idx ? "cur" : ""}`;
  if (pal.children.length !== Q.length)
    put(
      pal,
      html`${Q.map(
        (q, i) =>
          html`<button
            type="button"
            data-act="nav"
            data-n="${i}"
            class="${cls(q, i)}"
            aria-label="Question ${i + 1}"
          >
            ${i + 1}
          </button>`,
      )}`,
    );
  else [...pal.children].forEach((b, i) => (b.className = cls(Q[i], i))); // 100+ questions: toggle classes, no rebuild
}

function persist() {
  try {
    localStorage.setItem(lsKey, JSON.stringify({ answers, flags: [...flags] }));
  } catch {}
  clearTimeout(saveT);
  saveT = setTimeout(sync, 1500);
  $("#saved").textContent = "Saving...";
}
async function sync() {
  try {
    await api("quiz", { action: "save", token, answers, flags: [...flags] });
    const s = $("#saved");
    if (s) s.textContent = "Saved";
  } catch (e) {
    if (e.status && e.status < 500) return;
    const s = $("#saved");
    if (s) s.textContent = "Offline. Retrying...";
    saveT = setTimeout(sync, 5000);
  }
}

function tick() {
  const left = endAt - (Date.now() + offset),
    t = $("#timer");
  if (!t) return;
  t.textContent = fmt.clock(left);
  t.classList.toggle("low", left <= 300000);
  $("#meter").style.width =
    Math.min(100, Math.max(0, 100 * (1 - left / total))) + "%";
  for (const [s, m] of WARN)
    if (left <= s * 1000 && !warned.has(s)) {
      warned.add(s);
      if (!first) toast(m, s <= 60 ? "error" : "warning", 6000);
    }
  first = false;
  if (left <= 0) submit(true);
}

function openSubmit() {
  const n = Q.filter((q) => has(q.id)).length,
    un = Q.length - n,
    d = $("#dlg");
  put(
    d,
    html`<div class="mhead"><h2>Submit quiz?</h2></div>
      <div class="mbody">
        <p>
          ${n} of ${Q.length}
          answered.${un ? ` ${un} unanswered.` : ""}${flags.size
            ? ` ${flags.size} flagged.`
            : ""}
        </p>
        <p class="muted">You cannot change answers after submitting.</p>
        <div class="row">
          <button class="btn" data-act="close">Keep working</button
          ><button class="btn primary" data-act="confirm">Submit now</button>
        </div>
      </div>`,
  );
  d.showModal();
}

function overlay(msg, actions) {
  let o = $("#ov");
  if (!o) {
    o = document.createElement("div");
    o.id = "ov";
    o.className = "overlay";
    document.body.appendChild(o);
  }
  put(
    o,
    html`<div>
      ${actions ? "" : html`<div class="spin"></div>`}
      <p><strong>${msg}</strong></p>
      ${actions || ""}
    </div>`,
  );
}

async function submit(auto) {
  if (submitting) return;
  submitting = true;
  clearInterval(tm);
  removeEventListener("beforeunload", guard);
  const d = $("#dlg");
  if (d && d.open) d.close();
  overlay(auto ? "Time is up. Submitting..." : "Submitting...");
  for (let n = 0; ; n++) {
    try {
      await api("quiz", {
        action: "submit",
        token,
        answers,
        autoSubmitted: !!auto,
        antiCheat: AC.snapshot(),
      });
      break;
    } catch (e) {
      if (e.status === 409) break;
      if (e.status && e.status < 500 && e.status !== 429) {
        overlay(
          e.message,
          html`<button class="btn" data-act="reload">Reload</button>`,
        );
        return;
      }
      overlay(`Connection problem. Retrying (${n + 1})...`);
      await sleep(Math.min(2000 * (n + 1), 10000));
    }
  }
  try {
    localStorage.removeItem(lsKey);
    sessionStorage.removeItem(`edu:ac:${token}`);
  } catch {}
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  location.replace("result.html");
}
const guard = (e) => {
  e.preventDefault();
  e.returnValue = "";
};

function keys(e) {
  if (e.target.matches("textarea")) return;
  const d = $("#dlg");
  if ((d && d.open) || submitting) return;
  if (e.key === "ArrowRight" && idx < Q.length - 1) {
    idx++;
    renderQ();
  } else if (e.key === "ArrowLeft" && idx > 0) {
    idx--;
    renderQ();
  } else if (/^[1-9]$/.test(e.key)) {
    const o = Q[idx].opts[+e.key - 1];
    if (o) act("pick", { dataset: { i: o.i } });
  }
}

function act(name, el) {
  const x = Q[idx];
  switch (name) {
    case "reload":
      location.reload();
      break;
    case "go":
      go();
      break;
    case "pick":
      answers[x.id] = +el.dataset.i;
      AC.track(x.id);
      persist();
      renderQ();
      break;
    case "prev":
      if (idx > 0) {
        idx--;
        renderQ();
      }
      break;
    case "next":
      if (idx < Q.length - 1) {
        idx++;
        renderQ();
      } else openSubmit();
      break;
    case "nav":
      idx = +el.dataset.n;
      renderQ();
      break;
    case "flag":
      flags.has(x.id) ? flags.delete(x.id) : flags.add(x.id);
      persist();
      renderQ();
      break;
    case "submit":
      openSubmit();
      break;
    case "close":
      $("#dlg").close();
      break;
    case "confirm":
      submit(false);
      break;
  }
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (el) act(el.dataset.act, el);
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "written") return;
  answers[Q[idx].id] = e.target.value;
  persist();
  setProg();
});

document.addEventListener("change", (e) => {
  if (e.target.id === "written") AC.track(Q[idx].id);
});

boot();
boot();
