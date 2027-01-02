// creditos — what a site shows about the pool of public credits that keeps Abirutolândia (the
// commons these sites form) in continuous operation: an alert when it runs low,
// and a form to recharge it with Pix or, when the pool takes one (state.card), a card. Sites carry a copy of creditos.js and creditos.css
// (vendor/atencao/); change them here.
//
//   const pool = Creditos.start({ onLevel(level, state) { … } });
//       level: "ok" | "yellow" (below R$ 50) | "red" (below R$ 10) | "empty" (nothing left: zero, or
//       below it, since the pool may owe: then state.balance is negative)
//       onLevel runs when the level is first known and each time it changes: the site decides
//       what to switch off when it is "empty", and switches it back on when it is not.
//       keepsOn, optional: true on a site that switches nothing off, so that the alert says the
//       features that are off are in other sites.
//       onAlert({ level, text }) or onAlert(null), optional: what the alert says, each time it
//       changes, for a site that also shows it somewhere of its own.
//       onState(state), optional: every reading of the pool ({ balance, level, prices, rate, … }),
//       for a site that shows the balance, or prices a visit with the pool's price list
//       (state.prices: reais per unit of use, by line: a request, a counted minute, a read).
//       badge, optional: an element (or a selector for one) of the site's own page where the
//       widget puts the balance, "🪙 restam R$ 4,75" ("🪙 saldo -R$ 4,75" when the pool owes), as a button that opens the recharge
//       dialog. The site says where it goes; it shows once the pool has been read. To leave only
//       the sum where there is little room, hide .creditos-badge-word.
//   pool.open()         opens the recharge dialog
//   pool.refresh(true)  reads the pool again now, past the browser's copy: for a site whose
//                       server has just told the pool what was used (state.live names the sites
//                       that do), so the balance it shows falls as the visit goes
//   pool.state()        the last state read, or null
//   Creditos.link(el)   turns each "Abirutolândia" in the text of an element of the site's own
//                       into a link to its page (not inside a link or a button)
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
  // The balance, in cents, rounded down: one just under a mark never reads as the mark, and a debt
  // of less than a cent never reads as zero. (It comes with four decimals: whole numbers from here on.)
  const exact = (v) => money(Math.floor(Math.round(v * 1e4) / 100) / 100);
  // The least a Pix has to be for an empty pool to have credits again: more than what it owes.
  const lacking = (s) => (Math.floor(Math.round(-Math.min(s.balance, 0) * 1e4) / 100) + 1) / 100;
  const usable = (s) => (s.level === 'empty' && s.pix === false ? { ...s, level: 'red' } : s);
  const cached = () => { const s = store.get(KEY); return s && typeof s.level === 'string' && Date.now() - s.at < DAY ? usable(s) : null; };
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
    el.append(...children.filter((c) => c != null));
    return el;
  }
  // The name of the commons is always a link to its page, wherever a link can go.
  const NAME = 'Abirutolândia', HOME = 'https://abiru.to/landia';
  function link(el) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), found = [];
    while (walk.nextNode()) if (walk.currentNode.data.includes(NAME) && !walk.currentNode.parentElement.closest('a, button')) found.push(walk.currentNode);
    for (const node of found) node.replaceWith(...node.data.split(NAME).flatMap((part, i) => (i ? [h('a', { href: HOME, target: '_blank', rel: 'noopener', class: 'creditos-home' }, NAME), part] : [part])));
    return el;
  }
  // The uses are the ones of WORTH, below: change them together.
  const PAYS = '10 reais de verba são suficientes para 190 usos do amora, 220 do bicibusão e 15 da cameratopo! Tudo que é depositado financia o uso de todos.';
  const TEXT = {
    // One paragraph a line. All three end the same way.
    yellow: (s) => `A verba da Abirutolândia está acabando: restam ${exact(s.balance)}. Faça pix para que nada seja desativado.\n${PAYS}`,
    red: (s) => (s.balance <= 0 ? 'Créditos da Abirutolândia esgotados. A recarga por Pix ainda não está ligada.'
      : `A verba da Abirutolândia está quase no fim: restam ${exact(s.balance)}. Se zerar, algumas funcionalidades param para todo mundo. Faça pix para evitar.\n${PAYS}`),
    // A pool that owes comes back only with a Pix larger than the debt: then it says how far below zero it is.
    empty: (s) => (s.balance < 0 ? `Algumas funcionalidades estão desativadas por falta de verba. O saldo está negativo: faça pix e, quando ficar positivo, elas voltam para todo mundo.\n${PAYS}`
      : `Algumas funcionalidades estão desativadas por falta de verba. Faça pix e elas voltam para todo mundo imediatamente.\n${PAYS}`),
  };

  // What R$ 10 pays for. A use is an average counted visit (December 2026; cameratopo, 23 to 26) at the price list of 2 January 2027
  // (public/prices.json), rounded; the gallery is its 23 GiB of files at twice the storage price. Review them together.
  const WORTH = ['usar o amora 190 vezes', 'usar a cameratopo 15 vezes', 'usar o bicibusãosampa 220 vezes', 'usar o simujaules 80 vezes', 'postar pelo sabiá 30 vezes', 'manter a galeria de fotos do amora no ar por 30 dias'];

  // The suggested amounts, in reais. `month`: what keeping Abirutolândia costs in an average month.
  // `ever`: the sum whose yield pays for that month after month: 87 × 12 = 1044 a year, at the 11,13%
  // a year the maintainer reckons with. A round estimate, not an account. Review them together.
  // `ten`: ten reais on top of what the pool owes, so that they are really there afterwards.
  const owed = (s) => (s ? Math.ceil(Math.round(-Math.min(s.balance, 0) * 1e4) / 100) / 100 : 0);
  const reais = (v) => `R$ ${v.toLocaleString('pt-BR', { useGrouping: 'always', minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  // One line under the buttons says what the chosen amount is.
  const ABOUT = {
    ever: (v) => `${v} reais faz os juros financiarem as coisas como estão`,
    month: (v) => `${reais(v)} é a estimativa do custo mensal médio.`,
    ten: (v, s) => (s ? `${reais(v)} deixa o saldo positivo em ${reais(Math.floor(Math.round((s.balance + v) * 1e4) / 100) / 100)}.` : ''),
  };
  const SUGGEST = [['ever', 9380], ['month', 87], ['ten', 10]], CHOSEN = 87;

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
    const badgeSum = h('b', { class: 'creditos-badge-sum' }), badgeWord = h('span', { class: 'creditos-badge-word' }, 'restam ');
    const badge = h('button', { type: 'button', class: 'creditos-badge', hidden: true, title: 'Créditos públicos da Abirutolândia: recarregar com Pix' },
      h('span', { class: 'creditos-badge-ico', 'aria-hidden': 'true' }, '🪙'), ' ', badgeWord, badgeSum);
    badge.addEventListener('click', () => open());

    // ── The dialog ─────────────────────────────────────────────────────────────────────────
    const balance = h('strong'), missing = h('p', { class: 'creditos-missing', hidden: true }), aim = h('p', { class: 'creditos-hint creditos-aim' });
    const amount = h('input', { type: 'number', name: 'amount', id: 'creditos-amount', inputmode: 'decimal', step: '1', required: true, value: String(CHOSEN) });
    const email = h('input', { type: 'email', name: 'email', id: 'creditos-email', autocomplete: 'email', required: true, maxlength: '254' });
    const thanks = h('input', { type: 'text', name: 'thanks', id: 'creditos-thanks', maxlength: '40', autocomplete: 'off' });
    const message = h('input', { type: 'text', name: 'message', id: 'creditos-message', maxlength: '140', autocomplete: 'off' });
    const quick = h('div', { class: 'creditos-quick', role: 'group', 'aria-label': 'Valores sugeridos' }, ...SUGGEST.map(([kind, v]) => h('button', { type: 'button', 'data-v': v, 'data-kind': kind }, reais(v))));
    const about = h('p', { class: 'creditos-hint creditos-about', 'aria-live': 'polite', hidden: true });
    const pick = () => {
      let on = null;
      for (const b of quick.children) { const is = !b.hidden && Number(b.dataset.v) === Number(amount.value); b.setAttribute('aria-pressed', String(is)); if (is) on = b; }
      const text = on ? ABOUT[on.dataset.kind](Number(on.dataset.v), state) : '';
      if (about.textContent !== text) about.textContent = text;
      about.hidden = !text;
    };
    const submit = h('button', { type: 'submit', class: 'creditos-primary' }, 'Gerar Pix');
    // The card is paid on the provider's page, which wants the holder's CPF.
    const card = h('button', { type: 'submit', class: 'creditos-second', hidden: true }, 'Pagar com cartão');
    const cardHint = h('p', { class: 'creditos-hint creditos-card-hint', hidden: true });
    const formNote = h('p', { class: 'creditos-note', role: 'alert', hidden: true });
    const form = h('form', { class: 'creditos-form', novalidate: true },
      h('label', { for: 'creditos-amount' }, 'Valor (R$)'), quick, about, amount,
      h('label', { for: 'creditos-email' }, 'E-mail'), email,
      h('p', { class: 'creditos-hint' }, 'O Mercado Pago exige um e-mail. Ele não fica guardado aqui.'),
      h('details', {}, h('summary', {}, 'Assinar o agradecimento (opcional)'),
        h('label', { for: 'creditos-thanks' }, 'Agradecer a'), thanks,
        h('label', { for: 'creditos-message' }, 'Mensagem'), message,
        h('p', { class: 'creditos-hint' }, 'Todo pagamento aparece na lista pública, com valor e dia. Sem nome, sai como “Anônima”.')),
      formNote, submit, card, cardHint);
    const qr = h('img', { class: 'creditos-qr', alt: 'Código QR do Pix', width: '220', height: '220' });
    const code = h('textarea', { class: 'creditos-code', readonly: true, rows: '3', 'aria-label': 'Pix copia e cola' });
    const copy = h('button', { type: 'button', class: 'creditos-primary' }, 'Copiar código');
    const waiting = h('p', { class: 'creditos-wait', role: 'status' });
    const again = h('button', { type: 'button', class: 'creditos-link' }, 'Gerar outro Pix');
    const pay = h('div', { class: 'creditos-pay', hidden: true },
      h('p', {}, 'Abra o aplicativo do seu banco e pague com o código QR ou com o Pix copia e cola.'), qr, code, copy, waiting, again);
    const goCard = h('a', { class: 'creditos-primary creditos-go-card', target: '_blank', rel: 'noopener' }, 'Ir para o pagamento');
    const cardWait = h('p', { class: 'creditos-wait', role: 'status' });
    const back = h('button', { type: 'button', class: 'creditos-link' }, 'Voltar');
    const payCard = h('div', { class: 'creditos-pay', hidden: true },
      h('p', {}, 'O pagamento é na página do Mercado Pago, que abre em outra aba.'), goCard, cardWait, back);
    const doneText = h('p', { class: 'creditos-done-text', role: 'status' });
    const done = h('div', { class: 'creditos-done', hidden: true }, doneText);
    // The thanks: every payment, newest first, signed or not. Read when the dialog opens, and again once a Pix is paid.
    const wall = h('ul', { class: 'creditos-wall' });
    const thanked = h('section', { class: 'creditos-thanked', hidden: true, 'aria-labelledby': 'creditos-thanked-title' },
      h('h3', { id: 'creditos-thanked-title' }, 'Agradecimentos'), wall);
    const close = h('button', { type: 'button', class: 'creditos-close', autofocus: true, 'aria-label': 'Fechar' }, '✕');
    const dialog = h('dialog', { class: 'creditos-dialog', 'aria-labelledby': 'creditos-title' },
      h('div', { class: 'creditos-head' }, h('h2', { id: 'creditos-title' }, 'Créditos públicos da Abirutolândia'), close),
      h('p', { class: 'creditos-balance' }, 'Saldo: ', balance), missing,
      h('p', { class: 'creditos-what' }, 'Seu Pix financia a operação de nuvem da Abirutolândia, um maciço de páginas, dados e serviços, todos de código livre e com conteúdo de licença permissiva para o compartilhamento.'),
      h('div', { class: 'creditos-worth' }, h('p', {}, 'R$ 10 são suficientes, tipicamente, para:'), h('ul', {}, ...WORTH.map((line) => h('li', {}, line)))),
      aim, form, pay, payCard, done, thanked);

    function show(next) {
      view = next;
      form.hidden = view !== 'form'; pay.hidden = view !== 'pay'; payCard.hidden = view !== 'card'; done.hidden = view !== 'done';
    }
    function paint() {
      const level = state ? state.level : 'ok', text = TEXT[level];
      const shown = !!text && !(level !== 'empty' && shutAt === level);
      bar.hidden = !shown; bar.dataset.level = level;
      const said = text ? text(state).replace('Algumas funcionalidades estão', options.keepsOn ? 'Algumas funcionalidades de outros sites estão' : '$&') : '';
      if (text) barText.replaceChildren(...said.split('\n').map((line) => link(h('span', {}, line))));
      bar.querySelector('.creditos-shut').hidden = level === 'empty';
      const alert = shown ? `${level}|${said}` : '';
      if (alert !== alerted) { alerted = alert; try { options.onAlert && options.onAlert(shown ? { level, text: said } : null); } catch (e) { console.error(e); } }
      balance.textContent = state ? exact(state.balance) : 'sem leitura';
      badge.hidden = !state;
      if (state) {
        const owes = state.balance < 0;   // "restam -R$ 3,20" would not read
        badge.dataset.level = level; badgeWord.textContent = owes ? 'saldo ' : 'restam '; badgeSum.textContent = exact(state.balance);
        badge.setAttribute('aria-label', `Créditos públicos da Abirutolândia: ${owes ? 'saldo de' : 'restam'} ${exact(state.balance)}. Recarregar com Pix.`);
      }
      const least = state ? state.min || 5 : 5;
      amount.min = String(least); amount.max = String(state ? state.max || 1000 : 1000);
      const empty = !!state && state.level === 'empty';
      missing.hidden = !empty;
      if (empty) missing.textContent = `Para reativar agora: ${money(Math.max(least, lacking(state)))} ou mais.`;
      const ten = quick.querySelector('[data-kind="ten"]'), sum = Math.round((10 + owed(state)) * 100) / 100;
      if (Number(ten.dataset.v) !== sum) {   // what is owed changed: the button follows, and so does the field if it was the choice
        if (ten.getAttribute('aria-pressed') === 'true') amount.value = String(sum);
        ten.dataset.v = String(sum); ten.textContent = reais(sum);
      }
      for (const b of quick.children) b.hidden = Number(b.dataset.v) < least || Number(b.dataset.v) > Number(amount.max);
      pick();
      const off = !!state && state.pix === false;
      submit.disabled = off;
      if (off) note('O Pix ainda não está ligado. Volte em breve.');
      const limits = !off && state ? state.card : null;
      card.hidden = cardHint.hidden = !limits;
      if (limits) cardHint.textContent = `Cartão: até ${reais(limits.max)}, e o Mercado Pago pede o CPF do titular.`;
      const yellow = state && state.yellow ? state.yellow : 50;
      aim.textContent = `O ideal é a ${NAME} ter mais de ${money(yellow)} em caixa. Abaixo disso aparece um aviso. Se zerar, algumas funcionalidades param, para o gasto não passar do que o operador consegue bancar (e ele já doou muito além do custo).`;
      link(aim);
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
    async function thank(fresh) {
      try {
        const res = await fetch(endpoint + '/pool/ledger', fresh === true ? { cache: 'reload' } : undefined);
        if (!res.ok) return;
        const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
        const all = (await res.json()).credits;
        wall.replaceChildren(...all.map((c) => h('li', {},
          h('div', { class: 'creditos-wall-top' }, h('b', {}, c.thanks || 'Anônima'), h('span', {}, money(c.amount))),
          c.message && h('p', {}, c.message),
          h('small', {}, day(c.day) + (c.past ? ' · antes da abertura da caixa' : '')))));
        thanked.hidden = !all.length;
      } catch (e) { /* offline: the list stays as it was */ }
    }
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
      charge = c; store.set(PIX, { ref: c.ref, expires: c.expires, card: !!c.card });
      clearTimeout(asking);
      const name = c.card ? 'pagamento' : 'Pix';
      const ask = async () => {
        let next = ASK;
        if (!charge || charge.ref !== c.ref) return;
        if (Date.now() > c.expires + GRACE) return lost(`Este ${name} venceu.`);
        try {
          const res = await fetch(`${endpoint}/pool/pix/${c.ref}`, { cache: 'no-store' });
          if (res.ok) {
            const r = await res.json();
            if (r.status === 'approved') return paid(r);
            if (r.status === 'cancelled' || r.status === 'expired') return lost(`Este ${name} não foi concluído.`);
            if (r.refused) return lost('O cartão não foi aprovado.');
            if (r.review) {   // it may take days: this page may be closed, the pool counts it all the same
              next = 15e3;
              if (r.expires > c.expires) { c.expires = r.expires; store.set(PIX, { ref: c.ref, expires: c.expires, card: true }); }
              cardWait.textContent = 'O Mercado Pago está analisando o pagamento. Se for aprovado, o crédito entra sozinho.';
            }
          } else if (res.status === 404) return lost('');
        } catch (e) { /* try again */ }
        asking = setTimeout(ask, next);
      };
      asking = setTimeout(ask, ASK);
    }
    function paid(r) {
      charge = null; store.del(PIX); clearTimeout(asking);
      if (r.pool) { floor = { in: r.pool.in, until: Date.now() + 120e3 }; set(r.pool); }
      // A Pix smaller than what the pool owed brings nothing back yet: say how much is still missing.
      const short = state.level === 'empty' ? ` Ainda faltam ${money(lacking(state))} para as funcionalidades voltarem.` : '';
      doneText.textContent = `Pagamento de ${money(r.amount)} confirmado. Obrigado! Saldo: ${exact(state.balance)}.${short}`;
      show('done'); thank(true);
    }
    function lost(text) {
      charge = null; store.del(PIX); clearTimeout(asking);
      if (view === 'pay' || view === 'card') { const wasCard = view === 'card'; show('form'); note(text && `${text} ${wasCard ? 'Tente de novo ou use Pix.' : 'Gere outro para continuar.'}`); }
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); note('');
      const byCard = e.submitter === card, limits = byCard ? state.card : { min: Number(amount.min), max: Number(amount.max) };
      const value = Number(amount.value), least = limits.min, most = limits.max, button = byCard ? card : submit, label = button.textContent;
      if (!(value >= least && value <= most)) { amount.focus(); return note(byCard ? `No cartão, escolha um valor entre ${money(least)} e ${money(most)}. Para outros valores, use Pix.` : `Escolha um valor entre ${money(least)} e ${money(most)}.`); }
      if (!email.value.trim() || !email.checkValidity()) { email.focus(); return note('Informe um e-mail válido.'); }
      submit.disabled = card.disabled = true; button.textContent = byCard ? 'Abrindo…' : 'Gerando…';
      try {
        const res = await fetch(endpoint + '/pool/pix', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount: value, email: email.value.trim(), thanks: thanks.value, message: message.value, ...(byCard && { method: 'card' }) }) });
        if (!res.ok) note(res.status === 429 ? 'Muitos pedidos agora. Tente de novo em alguns minutos.' : res.status === 400 ? 'Confira o valor e o e-mail.' : `Não foi possível ${byCard ? 'abrir o pagamento' : 'gerar o Pix'} agora. Tente de novo em instantes.`);
        else if (byCard) {
          const c = await res.json();
          goCard.href = c.url; cardWait.textContent = `Aguardando o pagamento de ${money(c.amount)}… A página vale 30 minutos.`;
          show('card'); goCard.focus(); follow({ ref: c.ref, expires: c.expires, card: true });
        } else {
          const c = await res.json();
          code.value = c.code; qr.hidden = !c.image; if (c.image) qr.src = c.image;
          waiting.textContent = `Aguardando o pagamento de ${money(c.amount)}… O código vale 30 minutos.`;
          show('pay'); follow(c);
        }
      } catch (err) { note('Sem conexão. Tente de novo.'); }
      submit.disabled = !!state && state.pix === false; card.disabled = false; button.textContent = label;
    });
    quick.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { amount.value = b.dataset.v; pick(); note(''); } });
    amount.addEventListener('input', pick);
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(code.value); } catch (e) { code.select(); document.execCommand && document.execCommand('copy'); }
      copy.textContent = 'Copiado'; setTimeout(() => { copy.textContent = 'Copiar código'; }, 2000);
    });
    for (const b of [again, back]) b.addEventListener('click', () => { charge = null; store.del(PIX); clearTimeout(asking); show('form'); note(''); });
    close.addEventListener('click', () => dialog.close());
    link(dialog);
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });   // a click on the backdrop

    function open() {
      if (view === 'done' || ((view === 'pay' || view === 'card') && !charge)) show('form');
      paint();
      if (Number(amount.value) < Number(amount.min)) amount.value = amount.min;
      if (!dialog.open) dialog.showModal();
      refresh(); thank();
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
      if (left && /^[0-9a-f]{32}$/.test(left.ref) && Date.now() < left.expires + GRACE) follow({ ref: left.ref, expires: left.expires, card: left.card }); else store.del(PIX);
    }
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

    return { open, refresh, state: () => state, stop() { clearInterval(timer); clearTimeout(asking); bar.remove(); dialog.remove(); badge.remove(); } };
  }

  window.Creditos = { start, cached, link };
})();
