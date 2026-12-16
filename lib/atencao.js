/* atencao.js — counts how long each part of a site is used, as daily sums.
 * Source: pedalhidro/atencao (client/atencao.js). Sites carry a copy: change it there.
 *
 * Sends only the site, seconds per activity, details such as map layer names,
 * and which activities a session reached. No cookie, no identifier. What it
 * keeps in this browser (when the session began, what it reached) never leaves.
 *
 *   const counter = Atencao.start({
 *     site: "CAMERATOPO",
 *     hosts: ["cameratopo.pedalhidrografi.co"],  // counts nowhere else
 *     activity: (idle) => "BROWSE",              // what the person is doing now; idle = seconds since the last touch
 *     idle: { READ: 180, WAIT: null },           // seconds; default 60; null = no limit
 *     details: () => ({ LAYER: ["ptl"] }),       // optional: what is showing now
 *   });
 *   counter.select("LAYER", "ptl");              // optional: the person chose it
 *
 * activity() may return null: the time isn't counted (an editor's own screens).
 * Where each success counts, not each attempt, list the activity in `manual` and call
 * counter.done("POST") when it succeeds: only that adds to its number of starts.
 *
 * Same-origin iframes are part of the page: touching them counts, and a page
 * inside one must not start its own counter.
 *
 * Open a site with ?atencao=eu to stop counting this browser (?atencao=todos undoes it),
 * or offer a switch: any <input type="checkbox" data-atencao-contar> on the page works by
 * itself; Atencao.counted() and Atencao.setCounted(true | false) do the same from code.
 */
(() => {
  "use strict";

  const ENDPOINT = "https://atencao.pedalhidrografi.co/v1";
  const TICK_MS = 1000;
  const MAX_GAP_MS = 5000;            // longer = the computer slept or the page froze
  const FLUSH_S = 60;
  const IDLE_S = 60;
  const SESSION_GAP_MS = 30 * 60e3;   // away longer than this = a new session
  const SESSION_MIN_S = 15;           // shorter visits are not sessions, and a shorter
                                      // activity is not part of one (a stray tap on "upload")
  const BOT = /bot|crawl|spider|headless|lighthouse|preview|prerender/i;
  const K_OWN = "atencao:eu";
  let K_SESSION = "atencao:sessao";   // + the site: some share one address, so one storage

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } },
  };
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const round = (v) => Math.round(v * 10) / 10;

  function note(text) {
    const d = document.createElement("div");
    d.setAttribute("role", "status");
    d.textContent = text;
    d.style.cssText = "position:fixed;left:50%;top:20px;transform:translateX(-50%);z-index:99999;" +
      "background:#111;color:#fff;padding:10px 16px;border-radius:8px;font:14px/1.4 system-ui,sans-serif;max-width:90vw";
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 5000);
  }

  // ?atencao=eu | todos — kept per browser and per site, then removed from the address.
  function ownDevice() {
    const q = new URLSearchParams(location.search), v = q.get("atencao");
    if (v === "eu") { store.set(K_OWN, "1"); note("Atenção: este navegador não será contado neste site."); }
    if (v === "todos") { store.del(K_OWN); note("Atenção: este navegador voltou a ser contado neste site."); }
    if (v !== null) {
      q.delete("atencao");
      const rest = q.toString();
      history.replaceState(history.state, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
    }
    return store.get(K_OWN) === "1";
  }

  let own = false;                    // this browser is left out
  function setCounted(yes) {
    own = !yes;
    if (yes) store.del(K_OWN); else { store.set(K_OWN, "1"); store.del(K_SESSION); }
  }
  const SWITCH = "input[data-atencao-contar]";
  function wireSwitch() {
    const sync = () => { for (const el of document.querySelectorAll(SWITCH)) el.checked = !own; };
    document.addEventListener("change", (e) => { if (e.target.matches && e.target.matches(SWITCH)) { setCounted(e.target.checked); sync(); } });
    document.addEventListener("DOMContentLoaded", sync);
    sync();
  }

  function start(o) {
    const off = { select() {}, done() {} };
    const test = window.ATENCAO_TEST || null;    // { endpoint } — set only by the test suite
    try {
      K_SESSION = "atencao:sessao:" + o.site;
      own = ownDevice();
      wireSwitch();
      if (!test && (!o.hosts.includes(location.hostname) || navigator.webdriver || BOT.test(navigator.userAgent))) return off;
    } catch (e) { return off; }
    const endpoint = (test && test.endpoint) || ENDPOINT, manual = o.manual || [];

    let last = Date.now(), lastInput = last, current = null;
    let act = {}, starts = {}, detail = {}, pending = 0;

    // ── Session: survives reloads and tabs through localStorage ──
    let session = null;
    function touchSession(now, code, dt) {
      if (!session) { try { session = JSON.parse(store.get(K_SESSION)); } catch (e) { session = null; } }
      if (!session || !session.by || !(now - session.t < SESSION_GAP_MS)) {
        session = { day: today(), by: {}, sent: null, s: 0, t: now };
      }
      session.t = now;
      session.s += dt;
      session.by[code] = (session.by[code] || 0) + dt;
    }
    // The activities a session reached: 15 s or more of each. A session made only
    // of shorter bits counts as the longest of them. It never shrinks.
    function reached() {
      const set = new Set(session.sent ? session.sent.split("+") : []);
      const by = Object.entries(session.by).sort((a, b) => b[1] - a[1]);
      for (const [code, s] of by) if (s >= SESSION_MIN_S) set.add(code);
      if (!set.size) set.add(by[0][0]);
      return [...set].sort().join("+");
    }

    function pair(code, name) {
      const group = detail[code] || (detail[code] = {});
      return group[name] || (group[name] = [0, 0]);
    }

    function tick() {
      const now = Date.now();
      let dt = now - last;
      last = now;
      if (own) { act = {}; starts = {}; detail = {}; pending = 0; session = null; return; }
      watchFrames(document);
      if (document.visibilityState !== "visible" || dt <= 0) return;
      if (dt > MAX_GAP_MS) dt = TICK_MS;
      const code = o.activity((now - lastInput) / 1000);
      if (!code) { current = null; return; }
      const limit = o.idle && code in o.idle ? o.idle[code] : IDLE_S;
      if (limit !== null && now - lastInput > limit * 1000) return;
      const s = dt / 1000;
      if (code !== current) { if (!manual.includes(code)) starts[code] = (starts[code] || 0) + 1; current = code; }
      act[code] = (act[code] || 0) + s;
      const showing = o.details ? o.details() : {};
      for (const k of Object.keys(showing)) for (const name of new Set(showing[k])) pair(k, name)[0] += s;
      touchSession(now, code, s);
      pending += s;
      if (pending >= FLUSH_S) flush();
    }

    function flush() {
      if (own) return;
      const body = { v: 1, site: o.site };
      const rounded = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, round(v)]));
      if (Object.keys(act).length) body.act = rounded(act);
      if (Object.keys(starts).length) body.starts = starts;
      if (Object.keys(detail).length) {
        body.detail = {};
        for (const [k, g] of Object.entries(detail)) {
          body.detail[k] = Object.fromEntries(Object.entries(g).map(([n, [s, c]]) => [n, [round(s), c]]));
        }
      }
      if (session) {
        const to = session.s >= SESSION_MIN_S ? reached() : session.sent;
        if (to !== session.sent) {
          body.sess = { day: session.day, from: session.sent, to };
          session.sent = to;
        }
        store.set(K_SESSION, JSON.stringify(session));
      }
      act = {}; starts = {}; detail = {}; pending = 0;
      if (!body.act && !body.starts && !body.detail && !body.sess) return;
      const text = JSON.stringify(body);
      // text/plain: no preflight request. Failing to send is fine: the site never notices.
      try {
        if (navigator.sendBeacon && navigator.sendBeacon(endpoint, new Blob([text], { type: "text/plain" }))) return;
        fetch(endpoint, { method: "POST", body: text, keepalive: true, mode: "no-cors" }).catch(() => {});
      } catch (e) { /* offline or blocked */ }
    }

    const safely = (f) => () => { try { f(); } catch (e) { /* never break the site */ } };
    const onInput = (e) => {
      // Browsers fire mouse moves on their own when the page changes under a still cursor.
      if (e.type === "pointermove" && e.pointerType === "mouse" && !e.movementX && !e.movementY) return;
      lastInput = Date.now();
    };
    const listen = (target) => {
      for (const t of ["pointerdown", "pointermove", "touchmove", "wheel", "scroll", "keydown", "input"]) {
        target.addEventListener(t, onInput, { capture: true, passive: true });
      }
    };
    // Input inside an iframe never reaches this window, and each page it loads is a new document.
    const watched = new WeakSet();
    function watchFrames(doc) {
      for (const f of doc.querySelectorAll("iframe")) {
        let inner = null;
        try { inner = f.contentDocument; } catch (e) { /* another origin */ }
        if (!inner) continue;
        if (!watched.has(inner)) { watched.add(inner); listen(inner); }
        watchFrames(inner);
      }
    }
    listen(window);
    document.addEventListener("visibilitychange", safely(() => {
      if (document.visibilityState === "hidden") flush();
      else {
        last = lastInput = Date.now();
        if (store.get(K_SESSION)) session = null;   // reread it: another tab may have moved it on
      }
    }));
    addEventListener("pagehide", safely(flush));
    setInterval(safely(tick), TICK_MS);

    return {
      select(code, name) {
        try { pair(code, name)[1] += 1; } catch (e) { /* never break the site */ }
      },
      done(code) {
        if (own) return;
        starts[code] = (starts[code] || 0) + 1;
        safely(flush)();                // now: the person may close the page right after
      },
    };
  }

  window.Atencao = { start, setCounted, counted: () => store.get(K_OWN) !== "1" };
})();

export const Atencao = window.Atencao; // the only line added here: lets modules import it
