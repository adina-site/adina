'use strict';

/* ============ НАСТРОЙКИ ============ */
const CONFIG = {
  // Вставь сюда Access Key, полученный на https://web3forms.com/
  // Ключ Web3Forms предназначен для использования на клиентской стороне.
  WEB3FORMS_KEY: '1f888ecb-8cab-47da-9cf5-cf7f5b3887ca',
  PHOTO_SECONDS: 3
};

/* ============ УТИЛИТЫ ============ */
const EMOJI_CDN = 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.0.1/img/apple/64/';
// Apple Emoji картинкой (если не загрузилась — обычный эмодзи)
const em = (code, ch, cls = '') =>
  `<img class="aemoji ${cls}" src="${EMOJI_CDN}${code}.png" alt="${ch}" draggable="false" onerror="this.replaceWith(document.createTextNode('${ch}'))">`;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/* ============ СОСТОЯНИЕ (сохраняется в браузере) ============ */
const KEY = 'adina-state-v1', QKEY = 'adina-web3forms-queue-v1';
const fresh = () => ({
  stack: ['intro'],
  a: { like: '', film: { where: '', what: '' }, cafe: '', talk: '', flirt: '', songs: [], why: '' },
  done: { film: false, cafe: false, talk: false, flirt: false },
  lastSent: '', lastFinalSent: '', introSeen: false, photoViewed: false, letterOpened: false
});
let S;
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null') || {};
  const base = fresh();
  S = { ...base, ...saved,
    a: { ...base.a, ...(saved.a || {}), film: { ...base.a.film, ...((saved.a || {}).film || {}) } },
    done: { ...base.done, ...(saved.done || {}) }
  };
  if (!Array.isArray(S.stack) || !S.stack.length) S.stack = ['intro'];
  if (!Array.isArray(S.a.songs)) S.a.songs = [];
} catch { S = fresh(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const getPath = (o, p) => p.split('.').reduce((c, k) => c?.[k], o);
const setPath = (o, p, v) => { const k = p.split('.'); let c = o; while (k.length > 1) c = c[k.shift()]; c[k[0]] = v; };

/* ============ ОТПРАВКА ОТВЕТОВ В WEB3FORMS ============ */
const readQ = () => {
  try {
    const q = JSON.parse(localStorage.getItem(QKEY) || 'null');
    if (Array.isArray(q)) return q;
    // Переносим неотправленные текстовые сообщения из старой очереди Telegram/Worker.
    const legacy = JSON.parse(localStorage.getItem('adina-queue-v1') || '[]');
    if (Array.isArray(legacy) && legacy.length) {
      const migrated = legacy.filter(value => typeof value === 'string' && value.trim()).map((message, index) => ({
        id: `legacy-${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
        subject: 'Сохранённые ответы — сайт для Адины',
        fields: { message }
      }));
      localStorage.setItem(QKEY, JSON.stringify(migrated));
      localStorage.removeItem('adina-queue-v1');
      return migrated;
    }
    return [];
  } catch { return []; }
};
const writeQ = q => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch {} };
const hasWeb3FormsKey = () => typeof CONFIG.WEB3FORMS_KEY === 'string' &&
  CONFIG.WEB3FORMS_KEY.trim().length > 12 && !CONFIG.WEB3FORMS_KEY.includes('PASTE_YOUR_');
let flushing = false;
async function flush() {
  if (flushing) return { sent: 0, reason: 'busy' };
  if (!hasWeb3FormsKey()) return { sent: 0, reason: 'no-key' };
  if (navigator.onLine === false) return { sent: 0, reason: 'offline' };
  flushing = true;
  let sent = 0;
  try {
    while (true) {
      const queue = readQ();
      if (!queue.length) break;
      const item = queue[0];
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          ...item.fields,
          botcheck: '',
          access_key: CONFIG.WEB3FORMS_KEY.trim(),
          from_name: 'Сайт для Адины',
          subject: item.subject || 'Новые ответы — сайт для Адины'
        })
      });
      let result = {};
      try { result = await response.json(); } catch {}
      if (!response.ok || result.success !== true) {
        console.warn('Web3Forms не принял отправку:', result.message || response.status);
        return { sent, reason: 'api-error', message: result.message || `HTTP ${response.status}` };
      }
      const current = readQ();
      const index = current.findIndex(entry => entry.id === item.id);
      if (index !== -1) current.splice(index, 1);
      writeQ(current);
      sent++;
    }
    return { sent, reason: 'ok' };
  } catch (error) {
    console.warn('Не удалось отправить ответы в Web3Forms:', error);
    return { sent, reason: 'network-error' };
  } finally { flushing = false; }
}
function sendSubmission(subject, fields) {
  const item = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    subject,
    fields: { ...fields },
    createdAt: new Date().toISOString()
  };
  const queue = readQ();
  queue.push(item);
  writeQ(queue);
  void flush().then(result => {
    if (result.sent > 0) showToast('Ответы отправлены 💌');
    else if (result.reason === 'no-key') showToast('Ответы сохранены. Подключи ключ Web3Forms перед публикацией.');
    else if (result.reason === 'offline') showToast('Нет интернета — ответы отправятся позже.');
    else if (result.reason === 'api-error' || result.reason === 'network-error') showToast('Не удалось отправить — ответы сохранены для повтора.');
  });
}
addEventListener('online', () => { void flush(); });

const ACT = { film: '🎬 Фильм', cafe: '☕ Кафе', talk: '🥺 Разговор в подъезде', flirt: '😏 Подурачиться и пофлиртовать' };
function summary() {
  const a = S.a, d = S.done, t = v => (v || '').trim();
  const picked = Object.keys(ACT).filter(k => d[k]).map(k => ACT[k]);
  const L = ['💌 Адина прошла опрос', '',
    '❓ «Я тебе сильно нравлюсь?»', t(a.like), '',
    '📅 Воскресенье, 17:30 — выбрала: ' + (picked.join(', ') || '—')];
  if (d.film) L.push('', '🎬 Где посмотреть: ' + t(a.film.where), '🎬 Что смотреть: ' + t(a.film.what));
  if (d.cafe) L.push('', '☕ Куда пойти: ' + t(a.cafe));
  if (d.talk) L.push('', '🥺 О чём поговорить: ' + t(a.talk));
  if (d.flirt) L.push('', '😏 Ответ на странице флирта: Да ' + a.flirt);
  L.push('', '🎵 Под какую песню целовать:', ...a.songs.map(s => '• ' + s), '',
    '🤍 «Чем я тебе нравлюсь?»', t(a.why));
  return L.join('\n');
}
function finalText() {
  return ['🎁 Финальный выбор Адины', '',
    '😛 Фото: ' + (S.photoViewed ? 'посмотрела' : 'ещё не открывала'),
    '💌 Письмо: ' + (S.letterOpened ? 'открыла' : 'ещё не открывала')].join('\n');
}

/* ============ НАВИГАЦИЯ ============ */
const app = $('#app');
let cleanup = null, currentScreen = null;
const cur = () => S.stack[S.stack.length - 1];
function go(name) { S.stack.push(name); save(); show(name, 'fwd'); }
function back() { if (S.stack.length > 1) { S.stack.pop(); save(); show(cur(), 'back'); } }
function backToChoose(toast) {
  const i = S.stack.lastIndexOf('choose');
  S.stack = S.stack.slice(0, i + 1); save(); show('choose', 'back'); if (toast) showToast(toast);
}
function showToast(t) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), 3300); }

function show(name, dir = 'fwd') {
  if (cleanup) { cleanup(); cleanup = null; }
  const def = SCREENS[name]();
  const el = document.createElement('section');
  el.className = 'screen ' + (dir === 'back' ? 'enter-back' : 'enter');
  el.innerHTML = `
    <div class="top">
      ${name !== 'intro' ? '<button class="back" aria-label="Назад">‹</button>' : ''}
      <img class="chibi" src="assets/chibi.webp" alt="" draggable="false">
    </div>
    <main class="content">${def.html}</main>`;
  const old = currentScreen;
  if (old) {
    old.classList.remove('enter', 'enter-back');
    old.classList.add('leaving');
    setTimeout(() => old.remove(), 380);
  }
  currentScreen = el;
  app.appendChild(el);
  scrollTo(0, 0);
  const b = $('.back', el); if (b) b.addEventListener('click', back);
  if (def.mount) cleanup = def.mount(el) || null;
}

/* ============ ФОРМЫ ============ */
function bindForm(root, paths, doneKey) {
  const btn = $('.next', root);
  const upd = () => {
    const ok = paths.every(p => String(getPath(S.a, p)).trim() !== '');
    btn.disabled = !ok;
    if (doneKey && !ok) S.done[doneKey] = false;
    save();
  };
  $$('[data-bind]', root).forEach(el => {
    el.value = getPath(S.a, el.dataset.bind);
    el.addEventListener('input', () => { setPath(S.a, el.dataset.bind, el.value); upd(); });
  });
  upd();
}
const field = (path, label, ph, extra = '') =>
  `<div class="field-wrap">${label ? `<label>${label}</label>` : ''}<textarea class="field ${extra}" data-bind="${path}" rows="${extra ? 6 : 2}" placeholder="${ph}"></textarea></div>`;
const rise = (i, html, tag = 'div', cls = '') => `<${tag} class="rise ${cls}" style="--i:${i}">${html}</${tag}>`;

/* ============ ЭКРАНЫ ============ */
const SCREENS = {

  /* --- 2. Анимация: лебедь приносит и роняет письмо --- */
  intro() {
    return {
      html: `
        <div class="stage">
          <div class="env-shadow"></div>
          <div class="env">${em('1f48c', '💌')}</div>
          <div class="fly"><span class="bird">${em('1f9a2', '🦢')}</span><span class="carry">${em('1f48c', '💌')}</span></div>
        </div>
        <div class="open-btn"><button class="btn primary">Открыть письмо</button></div>`,
      mount(root) {
        const stage = $('.stage', root), fly = $('.fly', root), env = $('.env', root),
              shadow = $('.env-shadow', root), carry = $('.carry', root), btn = $('.open-btn', root);
        const showBtn = () => btn.classList.add('show');
        $('.btn', btn).addEventListener('click', () => go('letter'));
        const rest = () => { env.style.opacity = 1; env.style.top = (stage.clientHeight * 0.56) + 'px'; shadow.style.opacity = .9; shadow.style.top = (stage.clientHeight * 0.56 + 104) + 'px'; };
        if (S.introSeen || reduced) { fly.remove(); rest(); showBtn(); S.introSeen = true; save(); return; }

        const timers = [], anims = [];
        const keep = animation => { if (animation) anims.push(animation); return animation; };
        const W = stage.clientWidth, H = stage.clientHeight, size = 104;
        fly.style.width = size + 'px'; fly.style.height = size + 'px';
        const startX = W + 30, endX = -size - 60, y0 = H * 0.14, dur = 5200;
        // птица летит справа налево по мягкой волне
        const kf = [];
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          kf.push({
            offset: t,
            transform: `translate(${startX + (endX - startX) * t}px, ${y0 + Math.sin(t * Math.PI * 2.4) * 16 - t * 10}px) rotate(${Math.sin(t * Math.PI * 2.4 + 1.2) * 4}deg)`
          });
        }
        const dropX = W / 2 - size / 2 + 6;
        const tDrop = (startX - dropX) / (startX - endX);
        const final = H * 0.56;

        fly.style.opacity = 0;
        keep(fly.animate(kf, { duration: dur, easing: 'linear', fill: 'forwards' }));
        keep(fly.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, fill: 'forwards' }));

        timers.push(setTimeout(() => {
          const s = stage.getBoundingClientRect(), c = carry.getBoundingClientRect();
          const cx = c.left + c.width / 2 - s.left, cy = c.top + c.height / 2 - s.top;
          carry.style.visibility = 'hidden';
          env.style.top = final + 'px'; env.style.opacity = 1;
          const dx = cx - W / 2, dy = cy - (final + 50);
          const a = keep(env.animate([
            { transform: `translate(${dx}px,${dy}px) rotate(-26deg) scale(.4)`, offset: 0, easing: 'cubic-bezier(.45,.05,.9,.6)' },
            { transform: `translate(${dx * .25}px,${dy * .15}px) rotate(14deg) scale(.85)`, offset: .5, easing: 'cubic-bezier(.5,0,.9,.55)' },
            { transform: 'translate(0,0) rotate(-6deg) scale(1)', offset: .66, easing: 'cubic-bezier(.2,.7,.4,1)' },
            { transform: 'translate(0,-34px) rotate(5deg) scale(1)', offset: .78, easing: 'cubic-bezier(.5,0,.8,.5)' },
            { transform: 'translate(0,0) rotate(-2deg)', offset: .88, easing: 'cubic-bezier(.2,.7,.4,1)' },
            { transform: 'translate(0,-9px) rotate(1deg)', offset: .94, easing: 'ease-in' },
            { transform: 'translate(0,0) rotate(0)', offset: 1 }
          ], { duration: 2000, fill: 'forwards' }));
          shadow.style.top = (final + size + 4) + 'px';
          keep(shadow.animate([
            { opacity: 0, transform: 'scale(.3)', offset: 0 }, { opacity: 0, transform: 'scale(.3)', offset: .55 },
            { opacity: .95, transform: 'scale(1)', offset: .66 }, { opacity: .5, transform: 'scale(.7)', offset: .78 },
            { opacity: .9, transform: 'scale(1)', offset: .88 }, { opacity: .8, transform: 'scale(.95)', offset: .94 },
            { opacity: .9, transform: 'scale(1)', offset: 1 }
          ], { duration: 2000, fill: 'forwards' }));
          S.introSeen = true; save();
          timers.push(setTimeout(showBtn, 2100));
        }, tDrop * dur));
        return () => {
          timers.forEach(clearTimeout);
          anims.forEach(animation => { try { animation.cancel(); } catch {} });
        };
      }
    };
  },

  /* --- 3. Первое письмо --- */
  letter() {
    return {
      html: `
        <div class="paper unfold" style="margin-top:10px">
          <p class="note">Адиночка, ради общего блага тебе надо пройти этот опрос ❤️</p>
          <div class="btnrow">
            <button class="btn primary yes">Да ❤️</button>
            <span class="no-slot"><button class="btn no">Нет 🥺</button></span>
          </div>
        </div>`,
      mount(root) {
        const yes = $('.yes', root), no = $('.no', root), slot = $('.no-slot', root), note = $('.note', root);
        yes.addEventListener('click', () => go('q1'));
        let fled = false;
        function flee(e) {
          if (e) { e.preventDefault(); e.stopPropagation(); }
          const r = no.getBoundingClientRect();
          const vw = document.documentElement.clientWidth;
          const vh = window.visualViewport?.height || window.innerHeight;
          const w = r.width, h = r.height;
          if (!fled) {
            fled = true; slot.style.width = w + 'px'; slot.style.height = h + 'px';
            no.style.left = r.left + 'px'; no.style.top = r.top + 'px'; no.classList.add('fleeing');
            no.style.touchAction = 'none';
            no.offsetHeight;
          }
          const backRect = $('.back', root)?.getBoundingClientRect();
          const avoid = [yes.getBoundingClientRect(), note.getBoundingClientRect(), no.getBoundingClientRect()];
          if (backRect) avoid.push(backRect);
          const pad = 14, hit = (x, y, b) => x < b.right + pad && x + w > b.left - pad && y < b.bottom + pad && y + h > b.top - pad;
          const mx = 12, minY = 72;
          let best = null;
          for (let i = 0; i < 100; i++) {
            const x = mx + Math.random() * Math.max(0, vw - w - mx * 2);
            const y = minY + Math.random() * Math.max(0, vh - h - minY - 24);
            if (!avoid.some(b => hit(x, y, b))) { best = [x, y]; break; }
          }
          if (!best) best = [Math.random() < .5 ? mx : Math.max(mx, vw - w - mx), Math.max(minY, vh - h - 24)];
          no.style.left = best[0] + 'px'; no.style.top = best[1] + 'px';
        }
        no.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') flee(e); });
        no.addEventListener('pointerdown', flee, { passive: false });
        no.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') flee(e); });
      }
    };
  },

  /* --- 4. Первый вопрос --- */
  q1() {
    return {
      html: rise(0, '<h1>Я тебе сильно нравлюсь?</h1>') +
        rise(1, field('like', '', 'Напиши ответ своими словами…', 'big')) +
        rise(2, '<button class="btn primary wide next">Далее</button>', 'div', 'next-wrap'),
      mount(root) { bindForm(root, ['like']); $('.next', root).addEventListener('click', () => go('pick')); }
    };
  },

  /* --- 5. Выбор занятий --- */
  pick() {
    const opts = [
      ['film', '🎬', 'Посмотреть где-нибудь вместе фильм'],
      ['cafe', '☕', 'Пойти в кафе'],
      ['talk', '🥺', 'Сидеть в подъезде в обнимку и общаться'],
      ['flirt', '😏', 'Немного подурачиться и пофлиртовать']
    ];
    const n = Object.values(S.done).filter(Boolean).length;
    return {
      html: rise(0, '<h1>Куда бы ты хотела пойти в воскресенье в 17:30?</h1>') +
        rise(1, `<p class="sub">Выбери минимум три варианта — в любом порядке. После каждого будет вопрос.</p>`) +
        rise(2, `<div class="cards">${opts.map(([k, e, t]) => `
          <button class="opt ${S.done[k] ? 'done' : ''}" data-k="${k}">
            <span class="e">${e}</span><span>${t}${S.done[k] ? '<small>ответ сохранён · можно изменить</small>' : ''}</span>
            <span class="tick">${S.done[k] ? '✓' : ''}</span>
          </button>`).join('')}</div>`) +
        rise(3, `<div class="dots">${[0, 1, 2].map(i => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`) +
        rise(3, `<p class="sub">Выбрано: ${Math.min(n, 3)} из 3${n > 3 ? ` (+${n - 3})` : ''}</p>`) +
        rise(4, '<button class="btn primary wide next">Далее</button>'),
      mount(root) {
        $$('.opt', root).forEach(b => b.addEventListener('click', () => go(b.dataset.k)));
        const nx = $('.next', root); nx.disabled = n < 3;
        nx.addEventListener('click', () => go('music'));
      }
    };
  },

  film() {
    return {
      html: rise(0, '<h1>Фильм 🎬</h1>') +
        rise(1, field('film.where', 'Где бы ты хотела посмотреть фильм?', 'Например: у меня дома, в кинотеатре…')) +
        rise(2, field('film.what', 'Что бы ты хотела посмотреть?', 'Название или жанр…')) +
        rise(3, '<button class="btn primary wide next">Далее</button>'),
      mount(root) {
        bindForm(root, ['film.where', 'film.what'], 'film');
        $('.next', root).addEventListener('click', () => { S.done.film = true; save(); back(); });
      }
    };
  },
  cafe() {
    return {
      html: rise(0, '<h1>Кафе ☕</h1>') +
        rise(1, field('cafe', 'Куда бы ты хотела пойти?', 'Название места или район…')) +
        rise(2, '<button class="btn primary wide next">Далее</button>'),
      mount(root) {
        bindForm(root, ['cafe'], 'cafe');
        $('.next', root).addEventListener('click', () => { S.done.cafe = true; save(); back(); });
      }
    };
  },
  talk() {
    return {
      html: rise(0, '<h1>Подъезд 🥺</h1>') +
        rise(1, field('talk', 'О чём бы ты хотела поговорить?', 'Расскажи…')) +
        rise(2, '<button class="btn primary wide next">Далее</button>'),
      mount(root) {
        bindForm(root, ['talk'], 'talk');
        $('.next', root).addEventListener('click', () => { S.done.talk = true; save(); back(); });
      }
    };
  },
  flirt() {
    return {
      html: rise(0, `<div class="bigemoji">${em('1f60f', '😏')}</div>`) +
        rise(1, `<div class="btnrow"><button class="btn primary" data-v="❤️">Да ❤️</button><button class="btn pink" data-v="💗">Да 💗</button></div>`),
      mount(root) {
        $$('[data-v]', root).forEach(b => b.addEventListener('click', () => {
          S.a.flirt = b.dataset.v; S.done.flirt = true; save(); back();
        }));
      }
    };
  },

  /* --- 8. Музыка --- */
  music() {
    const songs = ['PHARAOH — Бойсбэнд', 'Полка — Знаю', 'Yung Lean, Bladee — Hennessy & Sailor Moon', '3g0th2002 — Когда я вырасту', 'Yang Trappa — Одна ночь'];
    return {
      html: rise(0, '<h1>Под какую песню ты бы хотела меня целовать? 🎵</h1>') +
        rise(1, '<p class="sub">Можно выбрать несколько</p>') +
        rise(2, `<div class="cards">${songs.map((s, i) => `
          <button class="opt ${S.a.songs.includes(s) ? 'done' : ''}" data-s="${i}" style="grid-template-columns:1fr 28px">
            <span>${s}</span><span class="tick">${S.a.songs.includes(s) ? '✓' : ''}</span></button>`).join('')}</div>`) +
        rise(3, '<button class="btn primary wide next">Далее</button>'),
      mount(root) {
        const nx = $('.next', root), upd = () => { nx.disabled = S.a.songs.length === 0; save(); };
        $$('.opt', root).forEach(b => b.addEventListener('click', () => {
          const s = songs[b.dataset.s], i = S.a.songs.indexOf(s);
          if (i >= 0) S.a.songs.splice(i, 1); else S.a.songs.push(s);
          S.a.songs.sort((x, y) => songs.indexOf(x) - songs.indexOf(y));
          const on = S.a.songs.includes(s);
          b.classList.toggle('done', on); $('.tick', b).textContent = on ? '✓' : ''; upd();
        }));
        upd(); nx.addEventListener('click', () => go('why'));
      }
    };
  },

  /* --- 9. Последний вопрос --- */
  why() {
    return {
      html: rise(0, '<h1>Скажи честно, чем я тебе нравлюсь? 🤍</h1>') +
        rise(1, field('why', '', 'Напиши как есть…', 'big')) +
        rise(2, '<button class="btn primary wide next">Далее</button>'),
      mount(root) {
        bindForm(root, ['why']);
        $('.next', root).addEventListener('click', () => {
          const txt = summary();
          if (txt !== S.lastSent) {
            sendSubmission('Адина прошла опрос', {
              answer_like: S.a.like,
              selected_plans: Object.keys(ACT).filter(k => S.done[k]).map(k => ACT[k]).join(', '),
              film_where: S.done.film ? S.a.film.where : '',
              film_what: S.done.film ? S.a.film.what : '',
              cafe: S.done.cafe ? S.a.cafe : '',
              conversation: S.done.talk ? S.a.talk : '',
              flirt_answer: S.done.flirt ? S.a.flirt : '',
              songs: S.a.songs.join(', '),
              why_like: S.a.why,
              message: txt
            });
            S.lastSent = txt; save();
          }
          go('congrats');
        });
      }
    };
  },

  /* --- 10. Поздравление --- */
  congrats() {
    return {
      html: `<div class="hearts"></div>` +
        rise(0, `<div class="glowcard"><h1>Урааа! Ты большая молодец! ❤️</h1><p class="sub" style="color:var(--ink)">Ты успешно прошла этот небольшой опрос. Спасибо, что ответила на все вопросы!</p></div>`) +
        rise(2, '<button class="btn primary wide next" style="margin-top:12px">Дальше</button>'),
      mount(root) {
        const box = $('.hearts', root), set = ['❤️', '💗', '💖', '🩷', '💕'];
        const spawn = () => {
          const s = document.createElement('span');
          s.textContent = set[Math.random() * set.length | 0];
          s.style.left = Math.random() * 100 + 'vw'; s.style.fontSize = (18 + Math.random() * 26) + 'px';
          s.style.setProperty('--dx', (Math.random() * 80 - 40) + 'px');
          s.style.animationDuration = (5 + Math.random() * 4) + 's';
          box.appendChild(s); setTimeout(() => s.remove(), 9500);
        };
        const spawnTimers = [];
        for (let i = 0; i < 10; i++) spawnTimers.push(setTimeout(spawn, i * 160));
        const iv = setInterval(spawn, 420);
        $('.next', root).addEventListener('click', () => go('choose'));
        return () => { spawnTimers.forEach(clearTimeout); clearInterval(iv); };
      }
    };
  },

  /* --- 11. Последний выбор --- */
  choose() {
    return {
      html: rise(0, '<h1>А теперь выбери кое-что из этого 💗</h1>') +
        rise(1, `<div class="cards">
          <button class="opt ${S.photoViewed ? 'gone' : ''}" data-k="photoGate" style="grid-template-columns:44px 1fr"><span class="e">😛</span><span>Моя фотка${S.photoViewed ? '<small>фото исчезло ✨</small>' : ''}</span></button>
          <button class="opt ${S.letterOpened ? 'done' : ''}" data-k="loveLetter" style="grid-template-columns:44px 1fr"><span class="e">💌</span><span>Моё письмо тебе</span></button>
        </div>`),
      mount(root) { $$('.opt', root).forEach(b => b.addEventListener('click', () => go(b.dataset.k))); }
    };
  },

  photoGate() {
    return {
      html: rise(0, '<h1>Фото исчезнет через 3 секунды 😛</h1>') +
        rise(1, '<p class="sub">Посмотреть можно только один раз — приготовься.</p>') +
        rise(2, '<button class="btn primary wide next">Показать</button>'),
      mount(root) { new Image().src = 'assets/photo.jpg'; $('.next', root).addEventListener('click', () => go('photo')); }
    };
  },

  photo() {
    const sec = CONFIG.PHOTO_SECONDS;
    return {
      html: `<figure class="polaroid" style="--sec:${sec}s"><img src="assets/photo.jpg" alt="" draggable="false"><div class="bar"><i style="animation-play-state:paused"></i></div></figure>
             <p class="sub">Исчезнет через <b class="cnt">${sec}</b></p>`,
      mount(root) {
        const img = $('img', root), bar = $('.bar i', root), cnt = $('.cnt', root), card = $('.polaroid', root);
        root.addEventListener('contextmenu', e => e.preventDefault());
        let timers = [], iv, started = false;
        const start = () => {
          if (started) return; started = true;
          bar.style.animationPlayState = 'running';
          S.photoViewed = true; save();
          const txt = finalText();
          if (txt !== S.lastFinalSent) {
            sendSubmission('Финальный выбор Адины', { photo_viewed: 'Да', letter_opened: S.letterOpened ? 'Да' : 'Нет', message: txt });
            S.lastFinalSent = txt; save();
          }
          let left = sec; iv = setInterval(() => { left--; if (left >= 0) cnt.textContent = left; }, 1000);
          timers.push(setTimeout(() => {
            clearInterval(iv); card.classList.add('vanish');
            timers.push(setTimeout(() => backToChoose('Фото исчезло ✨'), 650));
          }, sec * 1000));
        };
        if (img.complete) start(); else { img.addEventListener('load', start); img.addEventListener('error', start); }
        return () => { timers.forEach(clearTimeout); clearInterval(iv); };
      }
    };
  },

  loveLetter() {
    const P = [
      ['Адина, знаешь, ты очень милая и красивая. Мне нравится с тобой общаться, я обожаю запах твоих волос. Ты — моя первая мысль с самого утра.', .9],
      ['Сегодня мне было очень грустно, особенно когда ты написала, что хочешь уехать и что тебе настолько тяжело, что ты не хочешь продолжать так жить. Я очень переживал за тебя.', 3.4],
      ['Мне бы очень хотелось, чтобы в твоей жизни больше не было таких тяжёлых моментов. Пожалуйста, не оставайся со своей грустью одна. Я очень хочу, чтобы ты чаще улыбалась, ведь тебе так идёт улыбка.', 7.2],
      ['Я хочу быть рядом, поддерживать тебя и делать всё возможное, чтобы тебе становилось легче. 🤍', 11]
    ];
    return {
      html: `<div class="paper loveletter unfold">${P.map(([t, d]) => `<p class="reveal" style="--d:${d + .9}">${t}</p>`).join('')}</div>`,
      mount() {
        if (!S.letterOpened) {
          S.letterOpened = true; save();
          const txt = finalText();
          if (txt !== S.lastFinalSent) {
            sendSubmission('Финальный выбор Адины', { photo_viewed: S.photoViewed ? 'Да' : 'Нет', letter_opened: 'Да', message: txt });
            S.lastFinalSent = txt; save();
          }
        }
      }
    };
  }
};

/* ============ СТАРТ ============ */
if (cur()==='photo') { S.stack.pop(); }
flush();
show(SCREENS[cur()] ? cur() : 'intro', 'fwd');
