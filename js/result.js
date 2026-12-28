"use strict";
const app = $("#app");
const token =
  new URLSearchParams(location.search).get("token") ||
  sessionStorage.getItem("edu:token") ||
  "";
const MSG = [
  [
    90,
    "Outstanding! আপনি বিষয়বস্তু সম্পর্কে চমৎকার বোঝাপড়া প্রদর্শন করেছেন। আমাদের সাথে যুক্ত থাকুন — Edu Refiners।",
  ],
  [
    80,
    "Great work! আপনার Concept/ধারণাগুলোর ওপর দৃঢ় দখল রয়েছে। আরও উন্নতির জন্য আমাদের সাথে যুক্ত থাকুন — Edu Refiners",
  ],
  [
    70,
    "Good job! আপনি সঠিক পথে এগোচ্ছেন। উন্নতির জন্য ভুল উত্তরগুলো পর্যালোচনা করুন। সহায়তার জন্য আমাদের সাথে যোগাযোগ করুন — Edu Refiners",
  ],
  [
    60,
    "Fair performance. বিষয়বস্তু পুনরায় পর্যালোচনা করা এবং আরও অনুশীলন করার কথা বিবেচনা করুন। সহায়তার জন্য আমাদের সাথে যোগাযোগ করুন — Edu Refiners",
  ],
  [
    50,
    "You passed. আপনি উত্তীর্ণ হয়েছেন, তবে উন্নতির সুযোগ রয়েছে। যেসব অংশে আপনি সমস্যায় পড়েছেন সেগুলোর ওপর মনোযোগ দিন এবং সহায়তার জন্য আমাদের সাথে যোগাযোগ করতে দ্বিধা করবেন না — Edu Refiners",
  ],
  [
    0,
    "Practice more! অনুশীলন চালিয়ে যান! বিষয়বস্তু ভালোভাবে পর্যালোচনা করুন এবং সহায়তা চাইতে দ্বিধা করবেন না। সহায়তার জন্য আমাদের সাথে যোগাযোগ করুন — Edu Refiners",
  ],
];
let D = null,
  filter = "all";

async function load() {
  mountTop(`<button class="btn sm no-print" data-act="print">Print</button>`);
  if (!token)
    return put(
      app,
      html`<main class="center">
        <div class="card narrow">
          <p>No access code found.</p>
          <a class="btn" href="/">Enter code</a>
        </div>
      </main>`,
    );
  put(
    app,
    html`<div class="res">
      <div class="sk" style="height:132px"></div>
      <div class="sk"></div>
      <div class="sk"></div>
    </div>`,
  );
  try {
    D = await api("quiz", { action: "result", token });
    D.hidden ? hidden() : view();
  } catch (e) {
    put(
      app,
      html`<main class="center">
        <div class="card narrow">
          <p>${e.message}</p>
          <button class="btn" data-act="reload">Retry</button>
          <a class="btn" href="/">Back</a>
        </div>
      </main>`,
    );
  }
}

function hidden() {
  put(
    app,
    html`<div class="res">
      <div class="card" style="text-align:center;padding:2rem">
        <h1>Submission received</h1>
        <p class="muted">${D.eventName}</p>
        ${url(D.image)
          ? html`<img
              src="${D.image}"
              alt=""
              style="max-width:100%;max-height:300px;border-radius:6px"
            />`
          : ""}
        <p class="msg" style="margin-top:1rem">${D.message}</p>
        <button class="btn" data-act="reload">Check again</button>
      </div>
    </div>`,
  );
}

function view() {
  const qs = D.questions,
    ans = D.answers;
  const stOf = (q) =>
    !(q.id in ans)
      ? "skip"
      : D.detailed[q.id] === null
        ? "pend"
        : D.detailed[q.id]
          ? "ok"
          : "bad";
  const count = (s) => qs.filter((q) => stOf(q) === s).length;
  const right = count("ok"),
    skipped = count("skip"),
    wrong = count("bad"),
    pending = count("pend");
  const pct = D.percentage,
    pass = D.passed,
    msg = MSG.find((m) => pct >= m[0])[1];
  const items = qs
    .map((q, i) => ({
      q,
      i,
      st: stOf(q),
    }))
    .filter((x) => filter === "all" || x.st === filter);
  put(
    app,
    html`<div class="res">
      <div class="res-head">
        <div class="ring ${pass === false ? "fail" : ""}" style="--p:${pct}">
          <div>
            <span>${pct}%<small>${D.score} / ${D.maxScore}</small></span>
          </div>
        </div>
        <div>
          <h1>${D.eventName}</h1>
          ${D.name ? html`<p class="muted">${D.name}</p>` : ""}
          <p>
            ${pass === true
              ? html`<span class="badge ok">Passed</span>`
              : pass === false
                ? html`<span class="badge bad"
                    >Below pass mark (${D.passPercent}%)</span
                  >`
                : ""}
            <span class="badge info">Rank ${D.rank} of ${D.total}</span>
            ${D.timeMs
              ? html`<span class="badge">Time ${fmt.dur(D.timeMs)}</span>`
              : ""}
          </p>
        </div>
      </div>
      <div class="stats" style="margin-top:1.2rem">
        <div class="stat"><b>${right}</b><span>Correct</span></div>
        <div class="stat"><b>${wrong}</b><span>Wrong</span></div>
        <div class="stat"><b>${skipped}</b><span>Skipped</span></div>
        ${pending
          ? html`<div class="stat">
              <b>${pending}</b><span>Awaiting review</span>
            </div>`
          : ""}
      </div>
      ${pending
        ? html`<p class="muted">Score and rank provisional until review.</p>`
        : ""}
      <div class="note">${msg}</div>
      <div class="row no-print" style="margin-bottom:1rem">
        ${[
          ["all", "All"],
          ["bad", "Wrong"],
          ["skip", "Skipped"],
          ["ok", "Correct"],
          ["pend", "Pending"],
        ].map(
          ([k, t]) =>
            html`<button
              class="btn sm ${filter === k ? "primary" : ""}"
              data-act="f"
              data-k="${k}"
            >
              ${t}
            </button>`,
        )}
      </div>
      ${items.map(
        ({ q, i, st }) =>
          html`<article class="rq ${st}">
            <h3>Q${i + 1}. ${q.question}</h3>
            ${url(q.image)
              ? html`<img class="q-img" src="${q.image}" alt="" />`
              : ""}
            ${q.type === "written"
              ? html`<div
                    class="ropt ${st === "ok"
                      ? "right"
                      : st === "bad"
                        ? "wrong"
                        : ""}"
                  >
                    Your answer: ${ans[q.id] || "-"}
                  </div>
                  ${(q.accepted || []).length
                    ? html`<div class="ropt right">
                        Accepted: ${q.accepted.join(", ")}
                      </div>`
                    : ""}`
              : q.options.map(
                  (o, n) =>
                    html`<div
                      class="ropt ${q.correctIndex === n
                        ? "right"
                        : ans[q.id] === n
                          ? "wrong"
                          : ""}"
                    >
                      ${q.correctIndex === n
                        ? "Correct: "
                        : ans[q.id] === n
                          ? "Your answer: "
                          : ""}${o.text}${url(o.image)
                        ? html`<br /><img
                              src="${o.image}"
                              alt=""
                              style="max-height:90px"
                            />`
                        : ""}
                    </div>`,
                )}
            ${q.explanation
              ? html`<div class="expl">${q.explanation}</div>`
              : ""}
          </article>`,
      )}
    </div>`,
  );
  math(app);
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const a = el.dataset.act;
  if (a === "reload") load();
  else if (a === "print") print();
  else if (a === "f") {
    filter = el.dataset.k;
    view();
  }
});
load();
