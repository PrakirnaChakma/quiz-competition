"use strict";
// Shared helpers. Loaded in <head> so the theme applies before paint.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
class Raw {
  constructor(v) {
    this.v = v;
  }
}
const raw = (v) => new Raw(v);
const cv = (x) =>
  x instanceof Raw ? x.v : Array.isArray(x) ? x.map(cv).join("") : esc(x);
// html`` auto-escapes every ${value}. Nested html`` and raw() pass through.
const html = (s, ...v) =>
  new Raw(s.reduce((a, x, i) => a + x + (i < v.length ? cv(v[i]) : ""), ""));
const put = (el, r) => {
  el.innerHTML = r instanceof Raw ? r.v : esc(r);
};
const url = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
const MATH = [
  { left: "$$", right: "$$", display: true },
  { left: "\\[", right: "\\]", display: true },
  { left: "\\(", right: "\\)", display: false },
  { left: "$", right: "$", display: false },
];
// Typeset $x^2$, $$...$$, \(..\) inside el. Safe no-op if KaTeX did not load.
const math = (el) => {
  try {
    if (el && window.renderMathInElement)
      renderMathInElement(el, {
        delimiters: MATH,
        throwOnError: false,
        ignoredTags: ["script", "style", "textarea", "code", "pre"],
      });
  } catch {}
};
const sleep = (t) => new Promise((r) => setTimeout(r, t));

const BRAND = { name: "Edu Refiners", url: "https://tinyurl.com/rghsrefiners" };

async function api(fn, body) {
  let r;
  try {
    r = await fetch(`/api/${fn}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "x-edu": "1" },
      body: JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error("Network error. Check your connection."), {
      offline: true,
    });
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.success === false)
    throw Object.assign(new Error(d.error || `Error ${r.status}`), {
      status: r.status,
    });
  return d;
}

function toast(msg, type = "info", t = 3500) {
  let c = $(".toasts");
  if (!c) {
    c = document.createElement("div");
    c.className = "toasts";
    c.setAttribute("role", "status");
    document.body.appendChild(c);
  }
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  c.appendChild(el);
  setTimeout(() => el.remove(), t);
}

const theme = {
  init() {
    const t = localStorage.getItem("edu:theme");
    if (t) document.documentElement.dataset.theme = t;
  },
  toggle() {
    const cur =
      document.documentElement.dataset.theme ||
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const n = cur === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = n;
    localStorage.setItem("edu:theme", n);
  },
};
theme.init();

function mountTop(extra) {
  const el = $("#top");
  if (!el) return;
  put(
    el,
    html`<a class="brand" href="/"
        ><span class="mark">E</span><span>${BRAND.name}</span></a
      ><span class="grow"></span>${extra instanceof Raw
        ? extra
        : raw(extra || "")}<button
        class="btn ghost sm"
        data-theme-toggle
        type="button"
      >
        Theme
      </button>`,
  );
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-theme-toggle]")) theme.toggle();
});

const fmt = {
  date: (t) =>
    t
      ? new Date(t).toLocaleString([], {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : "-",
  dur: (t) => {
    if (t == null) return "-";
    const s = Math.round(t / 1000),
      m = Math.floor(s / 60);
    return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m ${s % 60}s`;
  },
  clock: (t) => {
    const s = Math.max(0, Math.ceil(t / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  },
};
const download = (name, text, type = "text/csv") => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
