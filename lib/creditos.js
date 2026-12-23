// creditos — what a site shows about the pool of public credits that keeps Abirutolândia (the
// commons these sites form) in continuous operation: an alert when it runs low,
// and a form to recharge it with Pix. Sites carry a copy of creditos.js and creditos.css
// (vendor/atencao/); change them here.
//
//   const pool = Creditos.start({ onLevel(level, state) { … } });
//       level: "ok" | "yellow" (below R$ 50) | "red" (below R$ 10) | "empty" (nothing left: zero or below)
//       onLevel runs when the level is first known and each time it changes: the site decides
//       what to switch off when it is "empty", and switches it back on when it is not.
//       onAlert({ level, text }) or onAlert(null), optional: what the alert says, each time it
//       changes, for a site that also shows it somewhere of its own.
//       onState(state), optional: every reading of the pool ({ balance, level, prices, rate, … }),
//       for a site that shows the balance, or prices a visit with the pool's price list
//       (state.prices: reais per unit of use, by line: a request, a counted minute, a read).
//       badge, optional: an element (or a selector for one) of the site's own page where the
//       widget puts the balance, "🪙 restam R$ 4,7543", as a button that opens the recharge
//       dialog. The site says where it goes; it shows once the pool has been read. To leave only
//       the sum where there is little room, hide .creditos-badge-word.
//   pool.open()         opens the recharge dialog
//   pool.refresh(true)  reads the pool again now, past the browser's copy: for a site whose
//                       server has just told the pool what was used (state.live names the sites
//                       that do), so the balance it shows falls as the visit goes
//   pool.state()        the last state read, or null
//   Creditos.cached()   the last state this browser saw (up to a day old), or null: lets a
//                       site decide at boot, before the network answers
//
// If the pool can't be read, nothing is switched off: the last state seen today stands, and
// without one the site runs as usual. Nothing is switched off either while the Pix is not
// on yet (state.pix false): nobody could bring it back, so an empty pool counts as "red". The e-mail typed in the form goes to the server only to
// be handed to the payment provider, which requires it; it is not kept.
(function () {
  'use strict';
  const REAL = 'https://atencao.pedalhidrografi.co';
  const KEY = 'creditos-publicos-v1', PIX = 'creditos-publicos-pix-v1', SHUT = 'creditos-publicos-fechado';
  const DAY = 864e5, EVERY = 5 * 60e3, ASK = 3000, GRACE = 10 * 60e3;
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } },
  };
  const money = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  // The balance, to four decimals: one request takes less than a cent, and it should show.
  const exact = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const usable = (s) => (s.level === 'empty' && s.pix === false ? { ...s, level: 'red' } : s);
  const cached = () => { const s = store.get(KEY); return s && typeof s.level === 'string' && Date.now() - s.at < DAY ? usable(s) : null; };
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
    el.append(...children.filter((c) => c != null));
    return el;
  }
  const TEXT = {
    yellow: (s) => `Créditos da Abirutolândia acabando: restam ${exact(s.balance)}.`,
    red: (s) => (s.balance <= 0 ? 'Créditos da Abirutolândia esgotados. A recarga por Pix ainda não está ligada.' : `Créditos da Abirutolândia quase no fim: restam ${exact(s.balance)}.`),
    empty: () => 'Créditos da Abirutolândia esgotados. Só o básico funciona até alguém recarregar.',
  };

  function start(options) {
    options = options || {};
    const endpoint = (window.CREDITOS_TEST && window.CREDITOS_TEST.endpoint) || options.endpoint || REAL;   // CREDITOS_TEST: set only by the test suite
    let state = cached(), told = null, timer = null, asking = null, view = 'form', charge = null, floor = null, alerted;
    // A yellow or red alert can be closed until the level changes or the tab is closed; the empty one stays.
    let shutAt = null;
    try { shutAt = sessionStorage.getItem(SHUT); } catch (e) { /* private mode */ }

    // ── The alert ──────────────────────────────────────────────────────────────────────────
    const barText = h('span', { class: 'creditos-text' });
    const bar = h('div', { class: 'creditos-bar', role: 'status', hidden: true },
      h('span', { class: 'creditos-ico', 'aria-hidden': 'true' }, '⚠'), barText,
      h('button', { type: 'button', class: 'creditos-go' }, 'Recarregar com Pix'),
      h('button', { type: 'button', class: 'creditos-shut', 'aria-label': 'Fechar aviso' }, '✕'));
    bar.querySelector('.creditos-go').addEventListener('click', () => open());
    bar.querySelector('.creditos-shut').addEventListener('click', () => {
      shutAt = state ? state.level : null;
      try { sessionStorage.setItem(SHUT, shutAt); } catch (e) { /* private mode */ }
      paint();
    });

    // ── The badge: the balance, where the site wants it ───────────────────────────────────
    const badgeSum = h('b', { class: 'creditos-badge-sum' });
    const badge = h('button', { type: 'button', class: 'creditos-badge', hidden: true, title: 'Créditos públicos da Abirutolândia: recarregar com Pix' },
      h('span', { class: 'creditos-badge-ico', 'aria-hidden': 'true' }, '🪙'), ' ', h('span', { class: 'creditos-badge-word' }, 'restam '), badgeSum);
    badge.addEventListener('click', () => open());

    // ── The dialog ─────────────────────────────────────────────────────────────────────────
    const balance = h('strong'), missing = h('p', { class: 'creditos-missing', hidden: true }), pace = h('p', { class: 'creditos-hint creditos-pace', hidden: true });
    const amount = h('input', { type: 'number', name: 'amount', id: 'creditos-amount', inputmode: 'decimal', step: '1', required: true, value: '20' });
    const email = h('input', { type: 'email', name: 'email', id: 'creditos-email', autocomplete: 'email', required: true, maxlength: '254' });
    const thanks = h('input', { type: 'text', name: 'thanks', id: 'creditos-thanks', maxlength: '40', autocomplete: 'off' });
    const message = h('input', { type: 'text', name: 'message', id: 'creditos-message', maxlength: '140', autocomplete: 'off' });
    const quick = h('div', { class: 'creditos-quick', role: 'group', 'aria-label': 'Valores sugeridos' }, ...[10, 20, 50].map((v) => h('button', { type: 'button', 'data-v': v }, `R$ ${v}`)));
    const submit = h('button', { type: 'submit', class: 'creditos-primary' }, 'Gerar Pix');
    const formNote = h('p', { class: 'creditos-note', role: 'alert', hidden: true });
    const form = h('form', { class: 'creditos-form', novalidate: true },
      h('label', { for: 'creditos-amount' }, 'Valor (R$)'), quick, amount,
      h('label', { for: 'creditos-email' }, 'E-mail'), email,
      h('p', { class: 'creditos-hint' }, 'O Mercado Pago, que processa o Pix, exige um e-mail. Ele vai direto para lá e não fica guardado aqui.'),
      h('details', {}, h('summary', {}, 'Aparecer nos agradecimentos (opcional)'),
        h('label', { for: 'creditos-thanks' }, 'Agradecer a'), thanks,
        h('label', { for: 'creditos-message' }, 'Mensagem'), message,
        h('p', { class: 'creditos-hint' }, 'O nome e a mensagem ficam públicos, ao lado do valor.')),
      formNote, submit);
    const qr = h('img', { class: 'creditos-qr', alt: 'Código QR do Pix', width: '220', height: '220' });
    const code = h('textarea', { class: 'creditos-code', readonly: true, rows: '3', 'aria-label': 'Pix copia e cola' });
    const copy = h('button', { type: 'button', class: 'creditos-primary' }, 'Copiar código');
    const waiting = h('p', { class: 'creditos-wait', role: 'status' });
    const again = h('button', { type: 'button', class: 'creditos-link' }, 'Gerar outro Pix');
    const pay = h('div', { class: 'creditos-pay', hidden: true },
      h('p', {}, 'Abra o aplicativo do seu banco e pague com o código QR ou com o Pix copia e cola.'), qr, code, copy, waiting, again);
    const doneText = h('p', { class: 'creditos-done-text', role: 'status' });
    const done = h('div', { class: 'creditos-done', hidden: true }, doneText);
    const close = h('button', { type: 'button', class: 'creditos-close', 'aria-label': 'Fechar' }, '✕');
    const dialog = h('dialog', { class: 'creditos-dialog', 'aria-labelledby': 'creditos-title' },
      h('div', { class: 'creditos-head' }, h('h2', { id: 'creditos-title' }, 'Créditos públicos da Abirutolândia'), close),
      h('p', { class: 'creditos-balance' }, 'Saldo: ', balance), missing,
      h('p', { class: 'creditos-what' }, 'Os créditos públicos mantêm a Abirutolândia em operação contínua: pagam a nuvem destes sites abertos. Quem pode recarrega; todo mundo usa. Ninguém tem saldo próprio.'),
      pace, form, pay, done);

    // How fast the pool is used (the service's estimate, reais a day), and how long the typed amount keeps it going.
    const lasts = (hours) => (hours < 1.5 ? `${Math.max(1, Math.round(hours * 60))} minutos` : hours < 48 ? `${Math.round(hours)} horas` : `${(hours / 24).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`);
    function pacing() {
      const rate = state && state.rate > 0 ? state.rate : 0, value = Number(amount.value);
      pace.hidden = !rate;
      if (rate) pace.textContent = `Uso estimado de todos os sites: ${money(rate)} por dia, corrigido quando a medida de cada dia chega.` + (value > 0 ? ` ${money(value)} pagam cerca de ${lasts(value / rate * 24)}.` : '');
    }
    function show(next) {
      view = next;
      form.hidden = view !== 'form'; pay.hidden = view !== 'pay'; done.hidden = view !== 'done';
    }
    function paint() {
      const level = state ? state.level : 'ok', text = TEXT[level];
      const shown = !!text && !(level !== 'empty' && shutAt === level);
      bar.hidden = !shown; bar.dataset.level = level;
      if (text) barText.textContent = text(state);
      bar.querySelector('.creditos-shut').hidden = level === 'empty';
      const alert = shown ? `${level}|${barText.textContent}` : '';
      if (alert !== alerted) { alerted = alert; try { options.onAlert && options.onAlert(shown ? { level, text: barText.textContent } : null); } catch (e) { console.error(e); } }
      balance.textContent = state ? exact(state.balance) : 'sem leitura';
      badge.hidden = !state;
      if (state) {
        badge.dataset.level = level; badgeSum.textContent = exact(state.balance);
        badge.setAttribute('aria-label', `Créditos públicos da Abirutolândia: restam ${exact(state.balance)}. Recarregar com Pix.`);
      }
      const least = state ? state.min || 5 : 5;
      amount.min = String(least); amount.max = String(state ? state.max || 1000 : 1000);
      const empty = !!state && state.level === 'empty';
      missing.hidden = !empty;
      if (empty) missing.textContent = `Para reativar agora: ${money(least)} ou mais.`;
      for (const b of quick.children) b.hidden = Number(b.dataset.v) < least;
      const off = !!state && state.pix === false;
      submit.disabled = off;
      if (off) note('O Pix ainda não está ligado. Volte em breve.');
      pacing();
    }
    function note(text) { formNote.textContent = text || ''; formNote.hidden = !text; }
    function set(next) {
      store.set(KEY, { ...next, at: Date.now() });
      state = usable({ ...next, at: Date.now() });
      paint();
      if (state.level !== told) { told = state.level; try { options.onLevel && options.onLevel(told, state); } catch (e) { console.error(e); } }
      seen();
    }
    function seen() { try { options.onState && options.onState(state); } catch (e) { console.error(e); } }
    async function refresh(fresh) {
      try {
        const res = await fetch(endpoint + '/pool', fresh === true ? { cache: 'reload' } : undefined);
        if (!res.ok) return;
        const next = await res.json();
        // Right after a payment is confirmed, a reading taken before it (a cached answer, or one
        // that was already on its way) must not switch things off again: the total paid in never falls.
        if (floor && Date.now() < floor.until && !(next.in >= floor.in)) return;
        set(next);
      } catch (e) { /* offline or the pool is down: what was last seen stands */ }
    }

    // ── Paying ─────────────────────────────────────────────────────────────────────────────
    function follow(c) {
      charge = c; store.set(PIX, { ref: c.ref, expires: c.expires });
      clearTimeout(asking);
      const ask = async () => {
        if (!charge || charge.ref !== c.ref) return;
        if (Date.now() > c.expires + GRACE) return lost('Este Pix venceu sem pagamento.');
        try {
          const res = await fetch(`${endpoint}/pool/pix/${c.ref}`, { cache: 'no-store' });
          if (res.ok) {
            const r = await res.json();
            if (r.status === 'approved') return paid(r);
            if (r.status === 'cancelled' || r.status === 'expired') return lost('Este Pix não foi pago.');
          } else if (res.status === 404) return lost('');
        } catch (e) { /* try again */ }
        asking = setTimeout(ask, ASK);
      };
      asking = setTimeout(ask, ASK);
    }
    function paid(r) {
      charge = null; store.del(PIX); clearTimeout(asking);
      if (r.pool) { floor = { in: r.pool.in, until: Date.now() + 120e3 }; set(r.pool); }
      doneText.textContent = `Pagamento de ${money(r.amount)} confirmado. Obrigado! Saldo: ${exact(state.balance)}.`;
      show('done');
    }
    function lost(text) {
      charge = null; store.del(PIX); clearTimeout(asking);
      if (view === 'pay') { show('form'); note(text && `${text} Gere outro para continuar.`); }
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); note('');
      const value = Number(amount.value), least = Number(amount.min), most = Number(amount.max);
      if (!(value >= least && value <= most)) { amount.focus(); return note(`Escolha um valor entre ${money(least)} e ${money(most)}.`); }
      if (!email.value.trim() || !email.checkValidity()) { email.focus(); return note('Informe um e-mail válido.'); }
      submit.disabled = true; submit.textContent = 'Gerando…';
      try {
        const res = await fetch(endpoint + '/pool/pix', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount: value, email: email.value.trim(), thanks: thanks.value, message: message.value }) });
        if (!res.ok) note(res.status === 429 ? 'Muitos pedidos agora. Tente de novo em alguns minutos.' : res.status === 400 ? 'Confira o valor e o e-mail.' : 'Não foi possível gerar o Pix agora. Tente de novo em instantes.');
        else {
          const c = await res.json();
          code.value = c.code; qr.hidden = !c.image; if (c.image) qr.src = c.image;
          waiting.textContent = `Aguardando o pagamento de ${money(c.amount)}… O código vale 30 minutos.`;
          show('pay'); follow(c);
        }
      } catch (err) { note('Sem conexão. Tente de novo.'); }
      submit.disabled = !!state && state.pix === false; submit.textContent = 'Gerar Pix';
    });
    quick.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { amount.value = b.dataset.v; note(''); pacing(); } });
    amount.addEventListener('input', pacing);
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(code.value); } catch (e) { code.select(); document.execCommand && document.execCommand('copy'); }
      copy.textContent = 'Copiado'; setTimeout(() => { copy.textContent = 'Copiar código'; }, 2000);
    });
    again.addEventListener('click', () => { charge = null; store.del(PIX); clearTimeout(asking); show('form'); note(''); });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });   // a click on the backdrop

    function open() {
      if (view === 'done' || (view === 'pay' && !charge)) show('form');
      paint();
      if (Number(amount.value) < Number(amount.min)) amount.value = amount.min;
      pacing();
      if (!dialog.open) dialog.showModal();
      refresh();
    }

    function mount() {
      document.body.append(bar, dialog);
      const slot = typeof options.badge === 'string' ? document.querySelector(options.badge) : options.badge;
      if (slot) slot.append(badge);
      paint();
      if (state) { told = state.level; try { options.onLevel && options.onLevel(told, state); } catch (e) { console.error(e); } seen(); }
      refresh();
      timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, EVERY);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (!state || Date.now() - state.at > 60e3) refresh();
        if (charge) { clearTimeout(asking); follow(charge); }
      });
      // A Pix opened before a reload is still followed, so paying it still switches things back on.
      const left = store.get(PIX);
      if (left && /^[0-9a-f]{32}$/.test(left.ref) && Date.now() < left.expires + GRACE) follow({ ref: left.ref, expires: left.expires }); else store.del(PIX);
    }
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

    return { open, refresh, state: () => state, stop() { clearInterval(timer); clearTimeout(asking); bar.remove(); dialog.remove(); badge.remove(); } };
  }

  window.Creditos = { start, cached };
})();
