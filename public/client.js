/* global io, GameData */
(() => {
  const GD = window.GameData;
  const { BOARD, GROUPS, PLAYER_COLORS, PLAYER_COLOR_NAMES, CURRENCY: C } = GD;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => `${n.toLocaleString('vi-VN')} ${C}`;
  const shortName = (n) => n.replace(/^(Phố|Đường|Ngõ) /, (m, w) => (w === 'Ngõ' ? 'Ngõ ' : ''));
  // Người chơi là hình nộm đơn giản theo màu riêng (không còn chọn quân)
  const pawnIcon = (color, cls = '') => `<svg class="pawn ${cls}" viewBox="0 0 24 32" aria-hidden="true">`
    + `<g fill="${color}" stroke="rgba(0,0,0,.35)" stroke-width="1"><circle cx="12" cy="7.5" r="5.5"/>`
    + '<path d="M7.5 28 L9.5 15 Q12 12.5 14.5 15 L16.5 28 Z"/><rect x="4" y="26.5" width="16" height="5" rx="2.2"/></g>'
    + '<circle cx="10" cy="5.8" r="1.7" fill="#fff" opacity=".45"/></svg>';
  const who = (p) => (p ? `${pawnIcon(p.color, 'sm')} ${esc(p.name)}` : '');
  const shapeIcon = (id) => (GD.PLAYER_SHAPES.find((s) => s.id === id) || { icon: '' }).icon; // biểu tượng hình dáng
  // Pha trắng t phần vào màu (màu pastel cho ô đất), giống tint() trong board3d.js
  const tintColor = (hex, t) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgb(${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * t)).join(', ')})`;
  };

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* bỏ qua */ } },
  };

  const roomMatch = location.pathname.match(/^\/room\/([A-Za-z0-9]+)/);
  const roomId = roomMatch ? roomMatch[1].toUpperCase() : null;
  const tokenKey = `ctp_token_${roomId}`;

  const socket = io();
  let me = null;
  let state = null;
  let modal = null; // { type: 'prop', idx } | { type: 'trade' } | { type: 'confirm' }
  const shownPos = {}; // vị trí đang hiển thị (để chạy animation từng bước)
  const animTimers = {};
  let lastLogLen = 0;
  let seenChat = 0;
  let activeTab = null; // 'log' | 'chat' | null (đang thu gọn)
  let lastChatSeenT = null; // thời điểm tin chat mới nhất đã thấy (để báo tin mới khi chat thu gọn)
  let clockOffset = 0; // giờ server - giờ máy
  let bidDraft = '';
  let lastSettingsKey = '';
  let view3d = store.get('ctp_view') !== '2d'; // mặc định xem bàn 3D

  function show(id) {
    ['landing', 'profile', 'lobby', 'game'].forEach((s) => $(`#${s}`).classList.toggle('hidden', s !== id));
  }

  let toastTimer;
  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 3200);
  }

  function act(msg) {
    socket.emit('action', msg, (res) => { if (res && res.error) toast(res.error); });
  }

  // ---------- Trang chủ ----------
  if (!roomId) {
    show('landing');
    $('#btn-create').onclick = () => {
      socket.emit('createRoom', {}, (res) => { location.href = `/room/${res.roomId}`; });
    };
    return;
  }

  // ---------- Kết nối phòng ----------
  function join() {
    socket.emit('joinRoom', { roomId, token: store.get(tokenKey) }, (res) => {
      if (res.error) {
        show('landing');
        $('.tagline').textContent = res.error;
        $('#btn-create').onclick = () => socket.emit('createRoom', {}, (r) => { location.href = `/room/${r.roomId}`; });
        return;
      }
      me = res.playerId;
      render();
    });
  }
  socket.on('connect', join);
  socket.on('disconnect', () => toast('Mất kết nối, đang thử lại...'));
  socket.on('state', (s) => {
    const events = moneyChanges(state, s);
    state = s;
    clockOffset = s.serverNow - Date.now();
    render();
    showMoneyPops(events);
  });

  // ---------- Chọn tên, màu & hình dáng ----------
  let chosenColor = null;
  let chosenShape = GD.PLAYER_SHAPES.some((s) => s.id === store.get('ctp_shape')) ? store.get('ctp_shape') : GD.PLAYER_SHAPES[0].id;
  function renderProfile() {
    show('profile');
    $('#profile-room').innerHTML = `<span class="room-code">${esc(roomId)}</span>`;
    const taken = state.players.map((p) => p.color);
    if (!chosenColor || taken.includes(chosenColor)) chosenColor = PLAYER_COLORS.find((c) => !taken.includes(c));
    $('#piece-picker').innerHTML = PLAYER_COLORS.map((c, i) => `<button type="button" data-color="${c}" title="${esc(PLAYER_COLOR_NAMES[i] || '')}${taken.includes(c) ? ' (có người chọn)' : ''}" class="${c === chosenColor ? 'sel' : ''}" ${taken.includes(c) ? 'disabled' : ''}>${pawnIcon(c)}</button>`).join('');
    const idx = PLAYER_COLORS.indexOf(chosenColor);
    $('#color-name').textContent = idx >= 0 ? PLAYER_COLOR_NAMES[idx] : '';
    // Hình dáng nhân vật (được trùng với người khác)
    $('#shape-picker').innerHTML = GD.PLAYER_SHAPES.map((s) => `<button type="button" data-shape="${s.id}" title="${esc(s.name)}" class="${s.id === chosenShape ? 'sel' : ''}"><span class="shape-ic">${s.icon}</span><small>${esc(s.name)}</small></button>`).join('');
    const shp = GD.PLAYER_SHAPES.find((s) => s.id === chosenShape);
    $('#shape-name').textContent = shp ? shp.name : '';
    const started = state.phase !== 'lobby';
    const full = state.players.length >= 6;
    $('#profile-note').textContent = started ? 'Ván đang diễn ra. Bạn có thể xem, đợi ván sau để chơi.' : full ? 'Phòng đã đủ 6 người.' : `${state.players.length}/6 người đã vào.`;
    $('#profile-form button[type=submit]').disabled = started || full;
    if (started && !$('#btn-watch')) {
      $('#profile-note').insertAdjacentHTML('afterend', '<button type="button" id="btn-watch" class="btn ghost">👀 Vào xem</button>');
      $('#btn-watch').onclick = () => { watching = true; render(); };
    }
    const saved = store.get('ctp_name');
    if (saved && !$('#in-name').value) $('#in-name').value = saved.slice(0, GD.NAME_MAX);
  }
  let watching = false;
  $('#in-name').maxLength = GD.NAME_MAX;
  $('#piece-picker').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-color]');
    if (!b || b.disabled) return;
    chosenColor = b.dataset.color;
    renderProfile();
  });
  $('#shape-picker').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-shape]');
    if (!b) return;
    chosenShape = b.dataset.shape;
    renderProfile();
  });
  $('#profile-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#in-name').value.trim();
    socket.emit('register', { name, color: chosenColor, shape: chosenShape }, (res) => {
      if (res.error) return toast(res.error);
      store.set(tokenKey, res.token);
      store.set('ctp_name', name);
      store.set('ctp_shape', chosenShape);
      me = res.playerId;
      render();
    });
  });

  // ---------- Link mời ----------
  // Ưu tiên link công khai (đường hầm Cloudflare, ai ở đâu cũng vào được). Chưa có thì dùng địa chỉ mạng nhà
  // (vd 192.168.1.18) thay cho localhost, vì link localhost chỉ chạy trên chính máy này.
  let shareUrl = location.href;
  const BASE_HINT = 'Cần 2–6 người. Chơi một mình thì bấm 🤖 Thêm bot.';
  function setShare(url, hint) {
    shareUrl = url;
    if ($('#share-link')) $('#share-link').value = url;
    if ($('#share-hint')) $('#share-hint').textContent = `${hint} ${BASE_HINT}`;
  }
  function refreshShare(tries = 0) {
    fetch('/api/share').then((r) => r.json()).then((s) => {
      const lanUrl = s.lan && s.lan.length ? `${location.protocol}//${s.lan[0]}:${s.port || location.port}${location.pathname}` : null;
      const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
      if (s.public) {
        setShare(`${s.public}${location.pathname}`, `🌏 Link này gửi cho bạn ở xa được.${lanUrl ? ` Cùng Wi-Fi thì dùng ${lanUrl} cho nhanh.` : ''}`);
      } else if (s.tunnel === 'starting') {
        if (isLocal && lanUrl) setShare(lanUrl, '⏳ Đang mở link cho bạn ở xa, đợi vài giây... Link dưới đây chỉ dùng được cùng Wi-Fi.');
        if (tries < 30) setTimeout(() => refreshShare(tries + 1), 2000);
      } else if (isLocal && lanUrl) {
        const why = s.tunnel === 'missing' ? 'Chưa cài cloudflared nên chỉ chơi được cùng Wi-Fi.'
          : s.tunnel === 'failed' ? 'Không mở được link cho bạn ở xa (mạng có thể chặn), chỉ chơi được cùng Wi-Fi.'
            : 'Link này dùng cho máy cùng Wi-Fi.';
        setShare(lanUrl, `📶 ${why}`);
      } else if (!isLocal && !/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))\./.test(location.hostname)) {
        // Đang chạy trên mạng (vd Render.com): chính link đang mở là link cố định, ai ở đâu cũng vào được
        setShare(location.href, '🌏 Link này gửi cho bạn ở xa được.');
      }
    }).catch(() => {});
  }
  refreshShare();

  // ---------- Phòng chờ ----------
  function renderLobby() {
    show('lobby');
    $('#lobby-code').textContent = roomId;
    $('#share-link').value = shareUrl;
    const isHost = state.hostId === me;
    $('#lobby-players').innerHTML = state.players.map((p) => `
      <li><span class="pc">${pawnIcon(p.color)}</span><span title="Hình dáng">${shapeIcon(p.shape)}</span>
      <b>${esc(p.name)}</b>${p.isBot ? ' <span class="tag">🤖 máy</span>' : ''}${p.id === me ? ' <span class="tag">bạn</span>' : ''}${p.id === state.hostId ? ' <span class="tag">⭐ chủ phòng</span>' : ''}${p.connected ? '' : ` <span class="tag">${p.autoPlay ? '📴 🤖 máy chơi hộ' : '📴'}</span>`}${p.isBot && isHost ? `<button class="btn ghost bot-rm" data-rmbot="${p.id}" title="Bỏ bot này">✕</button>` : ''}</li>`).join('')
      + (state.players.length < 6 ? '<li class="hint">⏳ Đang chờ thêm người...</li>' : '');
    $('#lobby-actions').innerHTML = (isHost
      ? `<button id="btn-start" class="btn btn-big green" ${state.players.length < 2 ? 'disabled' : ''}>🚀 Bắt đầu (${state.players.length} người)</button>`
        + `<button id="btn-add-bot" class="btn" ${state.players.length >= 6 ? 'disabled' : ''}>🤖 Thêm bot</button>`
      : '<p class="hint">Đợi chủ phòng bấm bắt đầu...</p>')
      + '<button id="btn-rules-lobby" class="btn ghost">📖 Luật chơi</button><button id="btn-leave" class="btn ghost">Rời phòng</button>';
    renderSettings(isHost);
    $('#btn-rules-lobby').onclick = openRules;
    const start = $('#btn-start');
    if (start) start.onclick = () => act({ type: 'start' });
    const addBot = $('#btn-add-bot');
    if (addBot) addBot.onclick = () => act({ type: 'addBot' });
    $('#btn-leave').onclick = () => { act({ type: 'leave' }); store.set(tokenKey, ''); location.href = '/'; };
  }
  $('#lobby-players').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rmbot]');
    if (b) act({ type: 'removeBot', id: b.dataset.rmbot });
  });
  $('#btn-copy').onclick = async () => {
    const link = $('#share-link').value;
    try { await navigator.clipboard.writeText(link); } catch { $('#share-link').select(); document.execCommand('copy'); }
    toast('Đã copy link! Dán vào Zalo cho cả hội nào.');
  };

  // ---------- Bàn cờ ----------
  function gridPos(i) {
    if (i <= 10) return [11, 11 - i];
    if (i <= 20) return [11 - (i - 10), 1];
    if (i <= 30) return [1, 1 + (i - 20)];
    return [1 + (i - 30), 11];
  }

  let boardBuilt = false;
  function buildBoard() {
    const board = $('#board');
    board.innerHTML = '';
    BOARD.forEach((sq, i) => {
      const [r, c] = gridPos(i);
      const el = document.createElement('div');
      const kind = sq.type === 'util' || sq.type === 'rail' ? ` ${sq.type}` : '';
      el.className = `cell${i % 10 === 0 ? ' corner' : ''}${kind}`;
      el.style.gridRow = r;
      el.style.gridColumn = c;
      el.dataset.idx = i;
      // Đất: phủ kín màu pastel của khu, dải mép trong đậm hơn chút (khớp bàn 3D).
      // Điện lực / Nước sạch: dải sọc chung. 4 nhà ga: dải đường ray chung (2 loại này không có biểu tượng).
      // Ô khác: biểu tượng
      if (sq.type === 'prop') el.style.setProperty('--tile-bg', tintColor(GROUPS[sq.group].color, 0.58));
      const strip = sq.type === 'prop' ? `<div class="strip" style="background:${tintColor(GROUPS[sq.group].color, 0.3)}"></div>`
        : kind ? `<div class="strip${kind}-strip"></div>`
          : `<div class="ic">${sq.iconHtml || sq.icon}</div>`;
      el.innerHTML = `${strip}<div class="hs"></div><div class="nm">${esc(shortName(sq.name))}</div>${sq.price ? `<div class="pr">${sq.price}</div>` : ''}<div class="tk"></div>`;
      board.appendChild(el);
    });
    const center = document.createElement('div');
    center.className = 'center';
    center.id = 'center';
    board.appendChild(center);
    board.addEventListener('click', (e) => {
      const cell = e.target.closest('.cell');
      if (cell) tileClicked(Number(cell.dataset.idx));
    });
    boardBuilt = true;
  }

  const playerById = (id) => state.players.find((p) => p.id === id);
  const mePlayer = () => playerById(me);

  function updateCells() {
    // Đang chọn ô để phá: làm mờ ô không phá được (bàn 2D), xong thì trả lại
    const picks = pickTargets();
    $('#board').classList.toggle('picking', !!picks);
    document.querySelectorAll('.cell').forEach((el) => {
      const i = Number(el.dataset.idx);
      el.classList.toggle('pick-ok', !!picks && picks.includes(i));
      const st = state.props[i];
      if (!st) return;
      const owner = st.owner && playerById(st.owner);
      el.classList.toggle('owned', !!owner);
      el.classList.toggle('mortgaged', st.mortgaged);
      el.classList.toggle('blackout', !!st.blackout); // bị thẻ Cắt điện: ô tối, chữ "Mất điện" + số lần đổ còn lại
      if (st.blackout) el.dataset.blackout = `⚡ Mất điện · ${st.blackout.left}`; else delete el.dataset.blackout;
      el.style.setProperty('--own', owner ? owner.color : 'transparent');
      el.querySelector('.hs').textContent = st.houses === 5 ? '🏨' : '🏠'.repeat(st.houses);
      // Có chủ: hiện tiền thuê hiện tại thay cho giá mua
      const pr = el.querySelector('.pr');
      if (pr) {
        const rent = owner && GD.rentInfo ? GD.rentInfo(state.props, i) : null;
        pr.textContent = rent ? rent.label : BOARD[i].price;
        pr.classList.toggle('rent', !!rent);
      }
    });
  }

  function updateTokens() {
    document.querySelectorAll('.tk').forEach((t) => { t.innerHTML = ''; });
    for (const p of state.players) {
      if (p.bankrupt) continue;
      const pos = shownPos[p.id] ?? p.pos;
      const cell = document.querySelector(`.cell[data-idx="${pos}"] .tk`);
      const zzz = p.skipTurns ? '<b class="zzz" title="Mất lượt tiếp theo">ZZZ</b>' : ''; // bị thẻ mất lượt
      if (cell) cell.insertAdjacentHTML('beforeend', `<span class="token${p.id === me ? ' me' : ''}${p.inJail ? ' jailed' : ''}" style="--c:${p.color}" title="${esc(p.name)}">${pawnIcon(p.color)}${zzz}</span>`);
    }
  }

  // Cho quân đi từng ô một cho vui mắt. Có chặng đi của server (moveTrail) thì đi đúng chặng:
  // tới ô Vận may/Cơ hội, dừng một chút, rồi thẻ dời đi tiếp từng ô (kể cả đi gần hết vòng về Xuất phát).
  const moveQueue = {}; // id → [{ to, fly, pause }]
  const trailSeen = {};
  function animateMoves() {
    const trail = state.moveTrail;
    for (const p of state.players) {
      if (shownPos[p.id] === undefined) {
        shownPos[p.id] = p.pos;
        if (trail && trail.id === p.id) trailSeen[p.id] = trail.seq; // mới vào xem thì không diễn lại lượt cũ
        continue;
      }
      const q = moveQueue[p.id] || (moveQueue[p.id] = []);
      const from = q.length ? q[q.length - 1].to : shownPos[p.id];
      let steps = null;
      if (trail && trail.id === p.id && trail.seq !== trailSeen[p.id] && trail.stops.length && GD.trailSteps) {
        trailSeen[p.id] = trail.seq;
        steps = GD.trailSteps(from, trail.stops);
      } else if (from !== p.pos) {
        const dist = (p.pos - from + 40) % 40;
        steps = [];
        if (dist <= 12 && !p.inJail) for (let k = 1; k <= dist; k++) steps.push({ to: (from + k) % 40 });
      }
      if (!steps) continue;
      const end = steps.length ? steps[steps.length - 1].to : from;
      if (end !== p.pos) steps.push({ to: p.pos, fly: true }); // lệch thì nhảy thẳng tới chỗ đúng
      // Quân đang đứng chờ lật thẻ ở ô cuối mà người chơi đã đổ tiếp (vd đổ đôi): bỏ phần chờ còn lại, đi ngay
      if (animTimers[p.id] && cardWait[p.id] && !q.length) {
        clearTimeout(animTimers[p.id]);
        delete animTimers[p.id];
        cardWait[p.id] = false;
        hideCardFlip();
      }
      q.push(...steps);
      if (!animTimers[p.id]) stepMove(p.id);
    }
  }
  const cardWait = {}; // id → quân đang đứng chờ lật thẻ ở bước cuối của đường đi
  function stepMove(id) {
    const q = moveQueue[id];
    const s = q && q.shift();
    if (!s) {
      delete animTimers[id];
      return;
    }
    shownPos[id] = s.to;
    updateTokens();
    if (s.fly || s.pause || !q.length) flash(s.to);
    // Tới ô Vận may / Cơ hội: lật thẻ giữa màn hình cho cả bàn đọc, quân đứng chờ (s.pause) rồi mới làm theo thẻ
    if (s.card) showCardFlip(s.card, id);
    // Đường dài thì đi nhanh hơn (cùng nhịp với bàn 3D); dừng ở ô giữa chừng thêm s.pause giây
    const hop = Math.min(170, Math.max(70, 2600 / (q.filter((x) => !x.fly).length + 1)));
    cardWait[id] = !!s.card && !q.length;
    animTimers[id] = setTimeout(() => stepMove(id), hop + (s.pause ? s.pause * 1000 : 0));
  }
  function hideCardFlip() {
    const el = $('#card-flip');
    if (!el) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
  }
  // Thẻ Vận may / Cơ hội: hiện mặt sau thẻ giữa khung bàn cờ, lật ra nội dung, treo 4 giây rồi tắt
  const CARD_FLIP_MS = 700;
  // Thời gian treo thẻ cho đọc: thẻ ngắn 3 giây, thẻ dài 5 giây (GD.cardReadSec)
  function showCardFlip(card, playerId) {
    const old = $('#card-flip');
    if (old) old.remove();
    const p = playerById(playerId);
    const chance = card.deck === 'chance';
    const deckName = chance ? 'Vận may' : 'Cơ hội';
    const icon = chance ? '🍀' : '🏮';
    const effect = cardEffect(card.a);
    const el = document.createElement('div');
    el.id = 'card-flip';
    el.className = `card-flip ${chance ? 'chance' : 'chest'}`;
    el.innerHTML = `
      <div class="cf-card">
        <div class="cf-face cf-back"><div class="cf-back-ic">${icon}</div><div class="cf-back-name">${deckName.toUpperCase()}</div></div>
        <div class="cf-face cf-front">
          <div class="cf-head">${icon} ${deckName}</div>
          ${p ? `<div class="cf-who">${pawnIcon(p.color, 'sm')} <b style="color:${p.color}">${esc(p.name)}</b> bốc được</div>` : ''}
          <div class="cf-text">${esc(card.text)}</div>
          ${effect ? `<div class="cf-effect">${esc(effect)}</div>` : ''}
        </div>
      </div>`;
    const wrap = document.querySelector('.board-wrap');
    if (wrap) {
      const r = wrap.getBoundingClientRect();
      el.style.left = `${r.left + r.width / 2}px`;
      el.style.top = `${r.top + r.height / 2}px`;
    }
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('flipped'), 350); // để kịp thấy mặt sau rồi mới lật
    const readMs = GD.cardReadSec(card) * 1000;
    setTimeout(() => el.classList.add('out'), 350 + CARD_FLIP_MS + readMs);
    setTimeout(() => el.remove(), 350 + CARD_FLIP_MS + readMs + 400);
  }
  function flash(i) {
    const el = document.querySelector(`.cell[data-idx="${i}"]`);
    if (!el) return;
    el.classList.remove('landing');
    void el.offsetWidth;
    el.classList.add('landing');
  }

  let arriveTimer = null; // chờ quân đi tới ô rồi mới hiện nút
  function renderCenter() {
    const cur = state.players[state.turn];
    const mine = mePlayer();
    const myTurn = cur && cur.id === me && state.phase !== 'over';

    let status = '';
    const btns = [];
    if (state.phase === 'over') {
      const w = playerById(state.winnerId);
      status = `<div class="winner">🏆 ${who(w)} là Tỷ Phú Hà Nội!</div>`;
      if (state.ranking) {
        status += `<ol class="ranking">${state.ranking.map((r) => {
          const p = playerById(r.id);
          return p ? `<li>${who(p)}: ${p.bankrupt ? '💀 phá sản' : `💼 ${money(r.worth)}`}</li>` : '';
        }).join('')}</ol>`;
      }
      if (state.hostId === me) btns.push('<button class="btn btn-big green" data-a="restart">🔄 Chơi ván mới</button>');
    } else if (state.phase === 'auction' && state.auction) {
      status = renderAuction(mine);
    } else if (state.phase === 'rap' && state.rap) {
      // Thẻ Rap: người bốc rap, những người còn lại bấm chấm hay / không hay
      const r = state.rap;
      const rapper = playerById(r.by);
      const voters = state.players.filter((p) => !p.bankrupt && p.id !== r.by);
      const done = voters.filter((p) => p.id in r.votes).length;
      const progress = `<div class="hint">Đã chấm ${done}/${voters.length} · còn <b class="clock" data-deadline="${r.endsAt}"></b></div>`;
      if (r.by === me) {
        status = `🎤 Tới lượt bạn <b>rap</b> cho cả bàn nghe! Mọi người đang chấm điểm.${progress}`;
      } else if (mine && !mine.bankrupt) {
        const voted = me in r.votes;
        status = `🎤 ${who(rapper)} đang rap. Bạn thấy sao?${voted ? `<div class="hint">Bạn đã chấm: ${r.votes[me] ? '🔥 Hay' : '😐 Chưa hay'}</div>` : ''}${progress}`;
        if (!voted) {
          btns.push(`<button class="btn btn-big green" data-rap="1">🔥 Hay (cho ${money(r.good)})</button>`);
          btns.push(`<button class="btn" data-rap="0">😐 Chưa hay (cho ${money(r.bad)})</button>`);
        }
      } else {
        status = `🎤 ${who(rapper)} đang rap cho cả bàn nghe.${progress}`;
      }
    } else if (myTurn && state.phase === 'pickSkip') {
      // Thẻ Mất lượt (chọn người): bấm tên người muốn bắt mất lượt
      status = '🍻 Rủ ai đi nhậu? Người đó say, <b>mất lượt</b> tiếp theo:';
      for (const p of state.players) {
        if (p.bankrupt || p.id === me || p.skipTurns) continue; // đang mất lượt rồi thì không chọn được nữa
        btns.push(`<button class="btn" data-skip="${p.id}" style="border-color:${p.color}">${who(p)}</button>`);
      }
    } else if (myTurn) {
      if (state.phase === 'roll') {
        const freed = cur.inJail && cur.jailTurns >= 3; // ngồi đủ 3 lượt: lượt này được thả, không mất tiền
        status = freed ? '🔓 Ngồi đủ 3 lượt rồi: đổ xúc xắc là được ra tù, không mất tiền'
          : cur.inJail ? `👮 Bạn đang ngồi tù (lần ${cur.jailTurns + 1}/3)` : state.canRollAgain ? '🎉 Đổ đôi! Được đổ tiếp' : '👉 Lượt của bạn!';
        btns.push(`<button class="btn btn-big" data-a="roll" ${mine.money < 0 ? 'disabled' : ''}>🎲 ${cur.inJail && !freed ? 'Đổ cầu đôi' : 'Đổ xúc xắc'}</button>`);
        if (cur.inJail && !freed) {
          btns.push(`<button class="btn" data-a="payJail" ${mine.money < GD.JAIL_FINE ? 'disabled' : ''}>💰 Nộp phạt ${GD.JAIL_FINE}</button>`);
          if (cur.jailCards > 0) btns.push('<button class="btn" data-a="useJailCard">🪪 Dùng thẻ người quen</button>');
        }
      } else if (state.phase === 'buy') {
        const sq = BOARD[state.pendingBuy];
        status = `🏷️ ${esc(sq.name)} chưa có chủ. Mua không?`;
        btns.push(`<button class="btn btn-big green" data-a="buy" ${mine.money < sq.price ? 'disabled' : ''}>🔑 Mua ${money(sq.price)}</button>`);
        btns.push('<button class="btn ghost" data-a="skipBuy">🙅 Thôi, đắt</button>');
        btns.push(`<button class="btn ghost" data-prop="${state.pendingBuy}">ℹ️ Xem</button>`);
      } else if (state.phase === 'buyout' && state.pendingBuyout) {
        // Vừa trả tiền thuê: được mua lại cả ô (kể cả nhà) của chủ đất
        const b = state.pendingBuyout;
        const st = state.props[b.idx];
        const owner = playerById(st.owner);
        const times = (st.buyouts || 0) + 1; // lần mua lại thứ mấy của ô này
        const pct = Math.round(GD.BUYOUT_STEP * times * 100);
        status = b.mortgaged
          // Đất đang cắm sổ: mua ngang giá chuộc sổ, tiền trả ngân hàng
          ? `🏦 ${esc(BOARD[b.idx].name)}${st.houses ? ` cùng ${st.houses} nhà` : ''} của ${owner ? who(owner) : 'chủ đất'} đang cắm sổ ngân hàng. Chuộc ra mua luôn?`
            + `<div class="hint">Giá = giá chuộc sổ (110% giá đất${st.houses ? ' + nhà' : ''}), tiền trả ngân hàng, đất hết cắm sổ</div>`
          : `🤝 Mua lại ${esc(BOARD[b.idx].name)}${st.houses ? ` cùng ${st.houses} nhà` : ''} của ${owner ? who(owner) : 'chủ đất'}?`
            + `<div class="hint">Lần mua lại thứ ${times} của ô này: giá đất +${pct}%${st.houses ? ` + giá xây ${st.houses} nhà +${Math.round(GD.BUYOUT_HOUSE_MARKUP[st.houses] * 100)}%` : ''}, tiền trả thẳng cho chủ đất</div>`;
        status += buyoutGain(b, st);
        btns.push(`<button class="btn btn-big green" data-a="buyout" ${mine.money < b.price ? 'disabled' : ''}>${b.mortgaged ? '🏦 Chuộc ra mua' : '🤝 Mua lại'} ${money(b.price)}</button>`);
        btns.push('<button class="btn ghost" data-a="skipBuyout">🙅 Thôi</button>');
        btns.push(`<button class="btn ghost" data-prop="${b.idx}">ℹ️ Xem</button>`);
      } else if (state.phase === 'xeomAsk') {
        const fare = BOARD[mine.pos].fare || 150;
        status = `🛵 Bác xe ôm mời: trả <b>${money(fare)}</b> tiền xe thì chở tới ô bạn chọn.`
          + '<div class="hint">Không chở tới nhà ga, ô Bị đi tù · qua Xuất phát không nhận lương</div>';
        btns.push(`<button class="btn btn-big green" data-a="xeomRide" ${mine.money < fare ? 'disabled' : ''}>🛵 Trả ${money(fare)}, đi</button>`);
        btns.push('<button class="btn ghost" data-a="xeomSkip">🙅 Thôi, không đi</button>');
      } else if (state.phase === 'pickMove') {
        status = (state.pendingMove === 'xeom' ? '🛵 Xe ôm đây! Đi đâu bác chở?' : '🛺 Xích lô du lịch!') + ' Bấm vào ô <b>bất kỳ</b> trên bàn để tới.'
          + '<div class="hint">Đi theo chiều bàn cờ, qua Xuất phát vẫn nhận lương</div>';
      } else if (state.phase === 'disaster') {
        // Thẻ Thiên tai / Có người chống lưng: chọn 1 ô đất của người khác để phá 1 bậc
        // Chọn bằng cách bấm thẳng vào ô trên bàn: ô không phá được bị làm mờ, ô phá được sáng và nhấp nhô
        status = state.pendingKind === 'blackout'
          ? '🔌 Cắt điện! Bấm vào 1 ô <b>sáng</b> trên bàn để cắt điện.'
            + '<div class="hint">Ô mất điện không thu được tiền thuê cho tới khi chủ đất đổ xúc xắc đủ 5 lần</div>'
          : `${state.pendingDisaster === 'chest' ? '🕴️ Có người chống lưng!' : '🌪️ Thiên tai!'} Bấm vào 1 ô <b>sáng</b> trên bàn để phá.`
            + '<div class="hint">2–4 nhà: bớt 1 nhà · đất trống / 1 nhà: chủ mất luôn đất</div>';
      } else if (state.phase === 'end') {
        btns.push(`<button class="btn btn-big" data-a="endTurn" ${mine.money < 0 ? 'disabled' : ''}>⏭️ Kết thúc lượt</button>`);
      }
    } else if (cur) {
      status = `⏳ Đang chờ ${who(cur)}${state.phase === 'buy' ? ' suy nghĩ có mua đất không' : state.phase === 'buyout' ? ' suy nghĩ có mua lại đất không' : state.phase === 'pickSkip' ? ' chọn người bắt mất lượt' : state.phase === 'xeomAsk' ? ' quyết định có đi xe ôm không' : state.phase === 'pickMove' ? ' chọn ô để tới' : state.phase === 'disaster' ? (state.pendingKind === 'blackout' ? ' chọn đất để cắt điện' : ' chọn đất để phá') : ''}...`;
      if (!cur.connected && !cur.autoPlay && mine && !mine.bankrupt) btns.push('<button class="btn ghost" data-a="skipAfk">⏭️ Bỏ qua lượt (mất kết nối)</button>');
    }

    if (mine && !mine.bankrupt && state.phase !== 'over') {
      if (mine.money < 0) {
        status += `<div style="color:var(--accent)">💸 Bạn đang nợ ${money(-mine.money)}! Bán nhà/cắm sổ (bấm vào ô đất) hoặc phá sản.</div>`;
        btns.push('<button class="btn red" data-a="bankrupt">💀 Phá sản</button>');
      }
      if (state.settings.trade) btns.push('<button class="btn ghost" data-trade="1">🤝 Trao đổi</button>');
    }

    // Đứng ở ô phố của mình mà được xây: gợi ý luôn các mức nhà, kèm chi phí và tiền thuê thu được
    buildChoices = 0;
    if (myTurn && mine && mine.money >= 0 && ['roll', 'end'].includes(state.phase)) status += buildOffer(mine);
    // Hết việc để làm (không xây được gì, không nợ, không có kèo trao đổi chờ trả lời) thì tự kết thúc lượt luôn khi quân đi xong
    scheduleAutoEnd(!!(myTurn && state.phase === 'end' && mine && mine.money >= 0 && !buildChoices
      && !state.trades.some((t) => t.to === me)));

    // Thẻ bài không hiện ở đây nữa: lật thẻ lớn giữa bàn cờ (showCardFlip) khi quân tới ô
    const card = '';

    const meta = [];
    if (state.settings.jackpot) meta.push(`💰 Hũ tiền: <b>${money(state.pot)}</b>`);
    if (state.gameEndsAt && state.phase !== 'over') meta.push(`⏳ Ván còn <b class="clock" data-deadline="${state.gameEndsAt}"></b>`);
    const turnClock = state.turnDeadline && state.phase !== 'over'
      ? `<div class="turn-clock">⏰ ${myTurn ? 'Bạn còn' : 'Lượt còn'} <b class="clock" data-deadline="${state.turnDeadline}"></b></div>` : '';

    // Nút mua / bán / xây / chọn... chỉ hiện khi quân của mình đã đi tới ô (kể cả đứng chờ lật thẻ)
    if (myTurn && state.phase !== 'over' && movesBusy()) {
      status = '🚶 Đang đi tới ô...';
      btns.length = 0;
      if (!arriveTimer) {
        arriveTimer = setInterval(() => {
          if (movesBusy()) return;
          clearInterval(arriveTimer);
          arriveTimer = null;
          if (state) renderCenter();
        }, 150);
      }
    }

    const bidFocused = document.activeElement && document.activeElement.id === 'bid-input';
    $('#center').innerHTML = `
      <div class="logo"><small>CỜ TỶ PHÚ</small>Hà Nội 🐢</div>
      <div class="status">${status}</div>
      ${turnClock}
      <div class="actions">${btns.join('')}</div>
      ${card}
      <div class="meta">${meta.join(' · ')}</div>
      ${!mine ? '<div class="hint">👀 Bạn đang xem</div>' : ''}`;
    if (bidFocused && $('#bid-input')) $('#bid-input').focus();
  }

  // Nghe bấm nút ở cả #game: bảng điều khiển (#center) nằm giữa bàn 2D, hoặc ở cột phải khi xem 3D
  $('#game').addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]');
    if (a) {
      e.stopPropagation();
      if (a.dataset.a === 'bankrupt' && !confirm('Chắc chắn phá sản? Toàn bộ nhà đất sẽ bị bán cho ngân hàng, tiền đưa cho chủ nợ.')) return;
      act({ type: a.dataset.a });
      return;
    }
    const bidBtn = e.target.closest('[data-bid]');
    if (bidBtn) {
      e.stopPropagation();
      const amount = bidBtn.dataset.bid === 'custom' ? Number($('#bid-input').value) : Number(bidBtn.dataset.bid);
      act({ type: 'bid', amount });
      bidDraft = '';
      return;
    }
    const sk = e.target.closest('[data-skip]');
    if (sk) { e.stopPropagation(); act({ type: 'pickSkip', target: sk.dataset.skip }); return; }
    const rp = e.target.closest('[data-rap]');
    if (rp) { e.stopPropagation(); act({ type: 'rapVote', good: rp.dataset.rap === '1' }); return; }
    const bd = e.target.closest('[data-build]');
    if (bd) { e.stopPropagation(); act({ type: 'build', idx: state.landedIdx, to: Number(bd.dataset.build) }); return; }
    const pr = e.target.closest('[data-prop]');
    if (pr) { e.stopPropagation(); openProp(Number(pr.dataset.prop)); return; }
    if (e.target.closest('[data-trade]')) { e.stopPropagation(); openTrade(); }
  }, true);

  // ---------- Lợi ích nếu mua lại ô đất: chỉ báo tiền thuê thu được sau khi mua ----------
  function buyoutGain(b, st) {
    const sq = BOARD[b.idx];
    const others = BOARD.map((x, j) => (x.group === sq.group && j !== b.idx ? j : -1)).filter((j) => j >= 0);
    const fullAfter = others.every((j) => state.props[j].owner === me);
    const rent = st.houses ? sq.rent[st.houses] : sq.rent[0] * (fullAfter ? 2 : 1);
    return `<div class="buyout-gain">💰 Mua xong cho thuê được <b>${money(rent)}</b> mỗi lần có người dừng ở đây</div>`;
  }

  // ---------- Tự kết thúc lượt khi không còn gì để làm ----------
  // Đợi quân đi xong (và không mở bảng chi tiết ô) rồi kết thúc lượt luôn, không đếm ngược.
  let autoEnd = null;
  function scheduleAutoEnd(ok) {
    if (!ok) {
      if (autoEnd) clearInterval(autoEnd.timer);
      autoEnd = null;
      return;
    }
    const last = state.log[state.log.length - 1];
    const key = `${state.turn}|${last ? last.t : ''}|${state.log.length}`;
    if (autoEnd && autoEnd.key === key) return;
    if (autoEnd) clearInterval(autoEnd.timer);
    const job = { key };
    job.timer = setInterval(() => {
      if (movesBusy() || modal) return;
      clearInterval(job.timer);
      act({ type: 'endTurn' });
    }, 150);
    autoEnd = job;
  }

  // ---------- Gợi ý xây nhà ở ô đang đứng ----------
  let buildChoices = 0; // số nút xây đang bấm được (0 thì coi như hết việc trong lượt)
  function buildOffer(mine) {
    const i = state.landedIdx;
    if (i === null || i === undefined || mine.pos !== i || state.landedHouses < 0) return '';
    const sq = BOARD[i];
    const st = state.props[i];
    if (!sq || sq.type !== 'prop' || !st || st.owner !== me || st.houses >= 5) return '';
    const group = BOARD.map((x, j) => (x.group === sq.group ? j : -1)).filter((j) => j >= 0);
    if (group.some((j) => state.props[j].owner !== me || state.props[j].mortgaged)) return '';
    const hc = GROUPS[sq.group].houseCost;
    const rentNow = st.houses ? sq.rent[st.houses] : sq.rent[0] * 2;
    // Nhà 1–4 xây một lèo; khách sạn chỉ khi lúc đứng vào đã đủ 4 nhà
    const targets = st.houses < 4 ? [1, 2, 3, 4].filter((n) => n > st.houses) : state.landedHouses >= 4 ? [5] : [];
    if (!targets.length) {
      return `<div class="build-offer"><div class="hint">🏨 Đủ 4 nhà rồi. Khách sạn phải đợi lần sau đứng vào ô này.</div></div>`;
    }
    const rows = targets.map((n) => {
      const cost = (n - st.houses) * hc;
      const rent = sq.rent[n];
      const why = mine.money < cost ? 'Không đủ tiền' : '';
      if (!why) buildChoices += 1;
      const label = n === 5 ? '🏨 Khách sạn' : `🏠 ${n} nhà`;
      return `<button class="btn build-opt" data-build="${n}" ${why ? `disabled title="${why}"` : ''}>
        <b>${label}</b><span>Tốn ${money(cost)}</span><span class="gain">Thuê ${money(rentNow)} → ${money(rent)} (+${money(rent - rentNow)})</span></button>`;
    }).join('');
    return `<div class="build-offer"><div class="build-title">🏗️ Xây ở ${esc(sq.name)}? <span class="hint">(đang có ${st.houses ? `${st.houses} nhà` : 'đất trống'}, mỗi nhà ${money(hc)})</span></div>
      <div class="build-opts">${rows}</div></div>`;
  }

  // ---------- Đấu giá ----------
  function renderAuction(mine) {
    const a = state.auction;
    const sq = BOARD[a.idx];
    const high = a.highBidder && playerById(a.highBidder);
    let html = `<div class="auction">
      <div class="auction-title">🔨 Đấu giá <b class="link" data-prop="${a.idx}">${esc(sq.name)}</b> <span class="hint">(giá gốc ${money(sq.price)})</span></div>
      <div class="auction-high">${high ? `Cao nhất: <b>${money(a.highBid)}</b> · ${who(high)}` : 'Chưa ai trả giá'}</div>
      <div class="turn-clock">⏰ Chốt sau <b class="clock" data-deadline="${a.endsAt}"></b></div>`;
    if (mine && !mine.bankrupt) {
      if (a.passed.includes(me)) html += '<div class="hint">Bạn đã bỏ, ngồi xem thôi.</div>';
      else if (a.highBidder === me) html += '<div class="hint">🙌 Bạn đang trả cao nhất, đợi người khác...</div>';
      else {
        const steps = [10, 50, 100].map((s) => a.highBid + s).filter((v) => v <= mine.money);
        html += `<div class="actions">${steps.map((v) => `<button class="btn" data-bid="${v}">${money(v)}</button>`).join('')}</div>
          <div class="actions"><span class="bid-custom"><input id="bid-input" type="number" min="${a.highBid + 1}" max="${Math.max(0, mine.money)}" placeholder="Số khác" value="${esc(bidDraft)}"><button class="btn green" data-bid="custom">Trả</button></span>
          <button class="btn ghost" data-a="passAuction">🙅 Bỏ</button></div>`;
      }
    }
    return `${html}</div>`;
  }
  document.addEventListener('input', (e) => { if (e.target.id === 'bid-input') bidDraft = e.target.value; });
  document.addEventListener('keydown', (e) => {
    if (e.target.id === 'bid-input' && e.key === 'Enter') {
      act({ type: 'bid', amount: Number(e.target.value) });
      bidDraft = '';
    }
  });

  // ---------- Tuỳ chọn luật (phòng chờ) ----------
  function optionName(k) {
    const opt = GD.RULE_OPTIONS[k];
    const i = opt.values.findIndex((v) => v === state.settings[k]);
    return i >= 0 ? opt.names[i] : String(state.settings[k]);
  }
  function renderSettings(isHost) {
    const key = JSON.stringify(state.settings) + isHost;
    if (key === lastSettingsKey) return;
    lastSettingsKey = key;
    const rows = Object.entries(GD.RULE_OPTIONS).map(([k, opt]) => {
      const control = isHost
        ? `<select data-setting="${k}">${opt.values.map((v, i) => `<option value="${v}" ${v === state.settings[k] ? 'selected' : ''}>${esc(opt.names[i])}</option>`).join('')}</select>`
        : `<b>${esc(optionName(k))}</b>`;
      return `<div class="set-row"><div class="set-label">${esc(opt.label)}${opt.help ? `<small>${esc(opt.help)}</small>` : ''}</div>${control}</div>`;
    }).join('');
    $('#lobby-settings').innerHTML = `<h3>⚙️ Luật ván này <span class="hint">${isHost ? '(bạn là chủ phòng, chỉnh được)' : '(chủ phòng chọn)'}</span></h3>${rows}`;
  }
  $('#lobby-settings').addEventListener('change', (e) => {
    const s = e.target.closest('[data-setting]');
    if (s) act({ type: 'settings', settings: { [s.dataset.setting]: s.value } });
  });

  // ---------- Bảng luật chơi ----------
  function openRules() {
    modal = { type: 'rules' };
    const s = state.settings;
    $('#modal-box').innerHTML = `
      <div class="modal-head" style="background:#2b4c9a">📖 Luật chơi<button class="modal-close">✕</button></div>
      <div class="modal-body rules">
        <h4>🎯 Mục tiêu</h4>
        <p>Mua đất, xây nhà, thu tiền thuê cho tới khi mọi người khác phá sản${s.timeLimitMin ? `, hoặc là người giàu nhất khi hết ${s.timeLimitMin} phút` : ''}.${s.railWin ? ' <b>Ai gom đủ 4 nhà ga là thắng ngay.</b>' : ''}</p>
        <h4>🎲 Mỗi lượt</h4>
        <ul>
          <li>Đổ 2 xúc xắc rồi đi. Đổ đôi được đổ tiếp, đôi 3 lần liền thì phải <b>Đi tù</b>.</li>
          <li>Qua Xuất phát nhận ${GD.GO_SALARY} củ${s.doubleGo ? ', dừng đúng ô thì nhận gấp đôi' : ''}.</li>
          <li>Dừng ở đất trống: mua theo giá gốc${s.auction ? '. Không mua thì đất được <b>đem ra đấu giá</b> cho cả bàn, kể cả bạn' : ''}.</li>
          <li>Dừng ở đất người khác: trả tiền thuê. Đất đang cắm sổ thì không phải trả.</li>
          <li><b>Mua lại đất:</b> trả tiền thuê xong (ô đang mất điện thì khỏi trả) được mua đứt ô phố đó của chủ (cả nhà trên đất). Giá = giá đất cộng thêm 20% cho mỗi lần ô đó bị mua lại (lần 1 +20%, lần 2 +40%, lần 3 +60%...) + giá xây nhà cộng thêm theo số nhà (1 nhà +40%, 2 nhà +70%, 3 nhà +100%, 4 nhà +150%, phần nhà không tăng theo số lần bị mua lại). Không mua lại được khách sạn, ga, điện nước. Mua về lượt này chưa được xây thêm, trừ khi mua xong là gom đủ khu màu thì xây luôn được (tới 4 nhà).</li>
          <li><b>Đất đang cắm sổ:</b> dừng vào thì không trả thuê, nhưng được mua luôn với giá chuộc sổ (110% giá đất + nhà), tiền trả ngân hàng, đất hết cắm sổ và về tay người mua.</li>
          <li>Thuế và tiền phạt nộp cho ngân hàng${s.jackpot ? ', dồn vào <b>hũ tiền</b>. Ai dừng ở Xe ôm truyền thống thì ẵm cả hũ' : ''}.</li>
          ${s.trade ? '<li>Được trao đổi đất và tiền với người khác bất cứ lúc nào.</li>' : ''}
        </ul>
        <h4>🏠 Nhà và khách sạn</h4>
        <ul>
          <li>Gom đủ cả khu màu thì tiền thuê đất trống ×2 và được xây nhà.</li>
          <li>Chỉ xây được ở <b>ô đất mình đang đứng</b> (vừa dừng chân trong lượt).</li>
          <li>Lần đầu đứng vào ô trống chỉ được <b>mua đất</b>. Lần sau đứng vào ô đó thì xây thoải mái, tối đa <b>4 nhà</b>.</li>
          <li>Riêng <b>ô cuối cùng của khu màu</b>: mua xong (mua đất trống, mua lại hay chuộc ra mua) là gom đủ khu thì được <b>xây luôn</b> trên ô đó trong lượt, tối đa 4 nhà.</li>
          <li><b>Khách sạn</b> phải đợi lần đứng vào sau nữa (lúc đứng vào đã đủ 4 nhà). Không cần xây đều các ô trong khu.</li>
          <li>Thẻ <b>🌪️ Thiên tai</b> (Vận may) và <b>🕴️ Có người chống lưng</b> (Cơ hội): chọn 1 ô đất của người khác để phá 1 bậc nhà. Đất trống hoặc 1 nhà thì bị san phẳng, chủ mất luôn đất. Không phá được khách sạn, ga, điện nước, ô đang cắm sổ.</li>
          <li>Thẻ <b>🔌 Cắt điện</b> (Cơ hội): chọn 1 ô bất kỳ của đối thủ (kể cả khách sạn, ga, điện nước) để cắt điện. Ô mất điện không thu được tiền thuê cho tới khi chủ đất bấm đổ xúc xắc đủ 5 lần (mọi lần đổ đều tính, kể cả đổ đôi và đổ trong tù). Ô đổi chủ thì có điện lại luôn.</li>
          <li>Thẻ <b>🎤 Giờ rap</b> (Cơ hội): người bốc rap cho cả bàn nghe, mỗi người còn lại bấm chấm: hay thì cho 30 củ, chưa hay cho 20 củ. Sau 30 giây ai chưa chấm tính là chưa hay.</li>
          <li>Thẻ <b>💤 Ngủ quên</b> (Cơ hội): bạn mất lượt tiếp theo (đang đổ đôi cũng không được đổ tiếp). Thẻ <b>🍻 Rủ đi nhậu</b> (Cơ hội): chọn 1 người khác, người đó mất lượt tiếp theo.</li>
          <li>Thẻ <b>🛺 Xích lô du lịch</b> (Vận may): bấm 1 ô trên bàn để tới, trừ nhà ga và ô Bị đi tù (đi theo chiều bàn cờ, qua Xuất phát vẫn nhận lương), rồi làm theo ô đó như thường.</li>
          <li>Dừng ở ô <b>🛵 Xe ôm truyền thống</b>: trả 150 củ tiền xe thì được chọn 1 ô để tới như thẻ Xích lô du lịch, nhưng qua Xuất phát không nhận lương (bật hũ tiền thì tiền xe vào hũ). Không đủ tiền hoặc không muốn đi thì thôi.</li>
          <li>Bán nhà lại cho ngân hàng được 80% giá xây.</li>
        </ul>
        <h4>🏦 Cắm sổ đỏ</h4>
        <ul>
          <li>Cắm sổ được 90% giá trị, chuộc lại mất 110% giá trị. Ô có nhà thì cắm cả đất lẫn nhà (giá trị = giá đất + giá xây số nhà đang có); đang cắm sổ thì không thu tiền thuê, không bán nhà được.</li>
          <li>Nhận đất đang cắm sổ qua trao đổi phải nộp ngay 10% số tiền đã vay.</li>
        </ul>
        <h4>👮 Đi tù</h4>
        <ul>
          <li>Phải đi tù khi dừng ô Bị đi tù, bốc phải thẻ, hoặc đổ đôi 3 lần liền.</li>
          <li>Được ra tù khi đổ đôi, nộp ${GD.JAIL_FINE} củ, hoặc dùng thẻ người quen. Đổ 3 lượt không ra đôi thì lượt thứ 4 được thả tự do, không mất tiền, đổ như lượt thường.</li>
          <li>Trong lúc ngồi tù vẫn thu tiền thuê${s.trade ? ' và trao đổi' : ''} bình thường.</li>
        </ul>
        <h4>💀 Phá sản</h4>
        <ul>
          <li>Thiếu tiền thì bán nhà, cắm sổ. Vẫn không đủ thì phá sản.</li>
          <li>Phá sản thì nhà đất bị bán hết cho ngân hàng (nhà 80% giá xây, đất chưa cắm sổ 90% giá đất), đất trả về ngân hàng cho người khác mua. Nợ người chơi thì tiền bán được trả cho người đó, tối đa bằng số còn nợ (nợ 500 mà bán được 400 thì chỉ trả 400).</li>
        </ul>
        <h4>⚙️ Tuỳ chọn ván này</h4>
        <ul>${Object.keys(GD.RULE_OPTIONS).map((k) => `<li>${esc(GD.RULE_OPTIONS[k].label)}: <b>${esc(optionName(k))}</b></li>`).join('')}</ul>
      </div>`;
    $('#modal').classList.remove('hidden');
  }
  $('#btn-rules').onclick = openRules;

  // ---------- Đồng hồ đếm ngược ----------
  function fmtClock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    return m ? `${m}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
  }
  function updateClocks() {
    const now = Date.now() + clockOffset;
    document.querySelectorAll('.clock[data-deadline]').forEach((el) => {
      const left = Number(el.dataset.deadline) - now;
      el.textContent = fmtClock(left);
      el.classList.toggle('urgent', left < 10000);
    });
  }
  setInterval(updateClocks, 500);

  // ---------- Panel ----------
  function renderPlayers() {
    const cur = state.players[state.turn];
    $('#players').innerHTML = state.players.map((p) => {
      const owned = Object.entries(state.props).filter(([, st]) => st.owner === p.id).map(([i, st]) => {
        const sq = BOARD[i];
        const col = sq.group ? GROUPS[sq.group].color : '#555';
        const label = sq.type === 'rail' ? '🚆' : sq.type === 'util' ? sq.icon : (st.houses === 5 ? 'H' : st.houses || '');
        return `<span class="chip${st.mortgaged ? ' mort' : ''}" style="background:${col}" data-prop="${i}" title="${esc(sq.name)}">${label}</span>`;
      }).join('');
      const flags = [
        p.id === state.hostId ? '⭐' : '',
        p.isBot ? '🤖' : '',
        p.inJail ? '<img src="/badge.svg" class="badge-ic sm" alt="đang ở tù" title="Đang ở tù">' : '',
        p.jailCards ? '🪪' : '',
        p.skipTurns ? '<span class="zzz-tag" title="Mất lượt tiếp theo">ZZZ</span>' : '',
        p.connected ? '' : p.autoPlay ? '<span title="Mất kết nối, máy đang chơi hộ">📴🤖</span>' : '<span title="Mất kết nối, quá 30 giây thì máy chơi hộ">📴</span>',
        p.bankrupt ? '💀' : '',
      ].join('');
      return `<div class="pcard${cur && cur.id === p.id && state.phase !== 'over' ? ' turn' : ''}${p.bankrupt ? ' dead' : ''}" style="--c:${p.color}">
        <span class="pc">${pawnIcon(p.color)}</span>
        <span class="pn">${shapeIcon(p.shape)} ${esc(p.name)}${p.id === me ? ' (bạn)' : ''} ${flags}</span>
        <span class="pm${p.money < 0 ? ' neg' : ''}">${money(p.money)}</span>
        <span class="chips">${owned}</span>
        ${p.worth !== null && !p.bankrupt ? `<span class="worth" title="Tổng tài sản: tiền + đất + nhà">💼 ${money(p.worth)}</span>` : ''}
      </div>`;
    }).join('');
  }
  $('#players').addEventListener('click', (e) => {
    const c = e.target.closest('[data-prop]');
    if (c) openProp(Number(c.dataset.prop));
  });

  function describeSide(side) {
    const parts = side.props.map((i) => BOARD[i].name);
    if (side.money) parts.push(money(side.money));
    return parts.length ? parts.join(', ') : 'không gì cả';
  }

  function renderTrades() {
    const mine = state.trades.filter((t) => t.to === me || t.from === me);
    $('#trades').innerHTML = mine.map((t) => {
      const from = playerById(t.from);
      const to = playerById(t.to);
      if (t.to === me) {
        return `<div class="trade-card">🤝 <b>${esc(from.name)}</b> đề nghị:<br>
          Đưa bạn: ${esc(describeSide(t.give))}<br>Đổi lấy: ${esc(describeSide(t.get))}
          <div class="row"><button class="btn green" data-tr="${t.id}" data-acc="1">Chốt</button><button class="btn ghost" data-tr="${t.id}" data-acc="0">Thôi</button></div></div>`;
      }
      return `<div class="trade-card">⏳ Chờ <b>${esc(to.name)}</b> trả lời: bạn đưa ${esc(describeSide(t.give))}, nhận ${esc(describeSide(t.get))}
        <div class="row"><button class="btn ghost" data-trc="${t.id}">Huỷ</button></div></div>`;
    }).join('');
  }
  $('#trades').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tr]');
    if (b) act({ type: 'tradeRespond', tradeId: b.dataset.tr, accept: b.dataset.acc === '1' });
    const c = e.target.closest('[data-trc]');
    if (c) act({ type: 'tradeCancel', tradeId: c.dataset.trc });
  });

  // ---- Nhật ký gọn: chỉ giữ nội dung chính, chia theo lượt, cũ → mới ----
  const firstSentence = (s) => s.split(/(?<=[.!?])\s/)[0].replace(/[.]$/, '');
  // Tác dụng của thẻ Vận may / Cơ hội, viết gọn
  function cardEffect(a) {
    switch (a.t) {
      case 'money': return a.n >= 0 ? `Nhận ${a.n} ${C}` : `Nộp ${-a.n} ${C}`;
      case 'move': return a.to === 0 ? `Về Xuất phát, nhận ${GD.GO_SALARY} ${C}` : `Đi tới ${BOARD[a.to].name}`;
      case 'back': return `Lùi ${a.n} ô`;
      case 'jail': return 'Vào tù';
      case 'jailCard': return 'Được thẻ ra tù';
      case 'nearestRail': return 'Đi tới ga gần nhất';
      case 'nearestUtil': return 'Đi tới Điện lực / Nước sạch gần nhất';
      case 'repairs': return `Sửa nhà: ${a.house} ${C}/nhà, ${a.hotel} ${C}/khách sạn`;
      case 'payEach': return `Trả mỗi người ${a.n} ${C}`;
      case 'collectEach': return `Mỗi người trả ${a.n} ${C}`;
      case 'cyclo': return 'Chọn 1 ô để tới (trừ ga, ô Bị đi tù)';
      case 'skipSelf': return 'Mất lượt tiếp theo';
      case 'skipOther': return 'Chọn 1 người bắt mất lượt tiếp theo';
      case 'rap': return `Rap cho cả bàn: hay thì mỗi người cho ${a.good} ${C}, chưa hay cho ${a.bad} ${C}`;
      case 'disaster': return 'Phá 1 bậc nhà của người khác';
      case 'blackout': return 'Cắt điện 1 ô của đối thủ tới khi chủ đất đổ đủ 5 lần';
      default: return '';
    }
  }
  // Rút gọn 1 dòng nhật ký của server; trả về null nếu dòng không cần hiện
  function condenseLog(text) {
    if (/^😎 /.test(text)) return null; // về thăm đất nhà mình
    let m = text.match(/^🎲 (.+?) đổ được (\d) \+ (\d) = (\d+)( \(đôi!\))?\.$/);
    if (m) return { icon: '🎲', body: `${m[1]} đổ ${m[4]}${m[5] ? ' (đôi)' : ''}`, roller: m[1] };
    m = text.match(/^(🍀 Vận may|🏮 Cơ hội) → (.+?): (.+)$/);
    if (m) {
      // Thẻ bài: chỉ ghi tác dụng của thẻ (lấy từ dữ liệu thẻ), bỏ phần kể chuyện
      const card = [...GD.CHANCE, ...GD.CHEST].find((c) => c.text === m[3]);
      const effect = card ? cardEffect(card.a) : firstSentence(m[3]);
      return { icon: m[1].slice(0, 2).trim(), body: `${m[2]} · ${m[1].slice(2).trim()}: ${effect}` };
    }
    m = text.match(/^⏳ (.+?) vẫn ngồi tù \(lần (\d)\/3\)/);
    if (m) return { icon: '⏳', body: `${m[1]} vẫn ở tù (${m[2]}/3)` };
    // Các dòng mà ý chính nằm sau câu đầu
    m = text.match(/^🎉 Ván bắt đầu! Bốc thăm thứ tự: ([^.]+)\./);
    if (m) return { icon: '🎉', body: `Ván bắt đầu · thứ tự: ${m[1]}` };
    m = text.match(/^🔨 Chốt! (.+?)\.\s/);
    if (m) return { icon: '🔨', body: m[1] };
    m = text.match(/^💀 (.+?) phá sản! (Tài sản về tay [^.]+)\./);
    if (m) return { icon: '💀', body: `${m[1]} phá sản, ${m[2].charAt(0).toLowerCase()}${m[2].slice(1)}` };
    m = text.match(/^👮 (.+?) Bị đưa đi tù\.$/);
    if (m) return { icon: '👮', body: `${firstSentence(m[1]).replace(/!$/, '')} → vào tù` };
    m = text.match(/^(🌪️|🕴️|🔌) (?:Thiên tai|Có người chống lưng|Cắt điện)! (.+)\.$/);
    if (m) return { icon: m[1], body: m[2] };
    m = text.match(/^⏰ HẾT GIỜ! (.+)$/);
    if (m) return { icon: '⏰', body: `Hết giờ ván. ${m[1].replace(/\.$/, '')}` };
    // Còn lại: tách biểu tượng đầu dòng, giữ câu đầu tiên (bỏ câu đùa phía sau)
    m = text.match(/^((?:\p{Extended_Pictographic}|️|‍)+)\s*(.*)$/u);
    return m ? { icon: m[1], body: firstSentence(m[2]) } : { icon: '•', body: firstSentence(text) };
  }
  // Tên người chơi in đậm, gạch chân màu của họ
  function markNames(html) {
    let out = html;
    for (const p of [...state.players].sort((a, b) => b.name.length - a.name.length)) {
      const n = esc(p.name);
      out = out.split(n).join(`<b class="lg-name" style="--c:${p.color}">${n}</b>`);
    }
    return out;
  }
  function renderLog() {
    const last = state.log[state.log.length - 1];
    const key = last ? `${last.t}|${last.text}|${state.log.length}` : '';
    if (key === lastLogLen && $('#tab-log').childElementCount) return;
    lastLogLen = key;
    const box = $('#tab-log');
    const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 20;
    const rows = [];
    let turnKey = null;
    for (const l of state.log) {
      const c = condenseLog(l.text);
      if (!c) continue;
      // Chia lượt theo người đang tới lượt lúc ghi dòng (server gửi kèm l.turn); nhật ký cũ không có thì đoán theo
      // dòng đổ xúc xắc
      const turnPlayer = l.turn ? playerById(l.turn) : null;
      const turnName = turnPlayer ? turnPlayer.name : l.turn === undefined ? c.roller : null;
      const key = l.turn || turnName;
      if (key && turnName && key !== turnKey) {
        turnKey = key;
        rows.push(`<div class="lg-turn">Lượt của ${markNames(esc(turnName))}</div>`);
      }
      rows.push(`<div class="lg"><span class="lg-ic">${esc(c.icon)}</span><span class="lg-tx">${markNames(esc(c.body))}</span></div>`);
    }
    box.innerHTML = rows.join('') || '<div class="hint">Chưa có gì.</div>';
    if (atBottom || activeTab !== 'log') box.scrollTop = box.scrollHeight; // giữ dòng mới nhất trong tầm nhìn
  }

  function renderChat() {
    const list = $('#chat-list');
    const atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 10;
    list.innerHTML = state.chat.map((m) => {
      const p = playerById(m.from);
      return `<div><b style="color:${p ? p.color : '#333'}">${p ? who(p) : '?'}:</b> ${esc(m.text)}</div>`;
    }).join('');
    if (atBottom) list.scrollTop = list.scrollHeight;
    const total = state.chat.length ? state.chat[state.chat.length - 1].t : 0;
    // Chat đang thu gọn mà có người nhắn mới: hiện thoáng tin nhắn ở cuối màn hình
    const newest = state.chat[state.chat.length - 1];
    if (lastChatSeenT !== null && newest && newest.t > lastChatSeenT && newest.from !== me && activeTab !== 'chat') {
      const p = playerById(newest.from);
      toast(`💬 ${p ? p.name : '?'}: ${newest.text}`);
    }
    lastChatSeenT = total;
    if (activeTab === 'chat') seenChat = total;
    const unread = state.chat.filter((m) => m.t > seenChat && m.from !== me).length;
    $('#chat-badge').textContent = unread;
    $('#chat-badge').classList.toggle('hidden', !unread);
  }
  // Nhật ký / Chat thu gọn thành 2 nút: bấm thì mở hộp thoại nổi (hơi trong suốt) như bảng Luật chơi,
  // bấm lại / ✕ / bấm ra ngoài / Esc thì đóng, bấm nút kia thì chuyển sang phần kia
  const SIDE_VIEWS = {
    log: { title: '📜 Nhật ký', color: 'rgba(43, 76, 154, .92)' },
    chat: { title: '💬 Chat', color: 'rgba(200, 16, 46, .9)' },
  };
  function setPanelView(view) {
    activeTab = activeTab === view ? null : view;
    $('#side-dialog').classList.toggle('hidden', !activeTab);
    if (activeTab) {
      $('#side-title').textContent = SIDE_VIEWS[activeTab].title;
      $('#side-head').style.background = SIDE_VIEWS[activeTab].color;
    }
    $('#tab-log').classList.toggle('hidden', activeTab !== 'log');
    $('#tab-chat').classList.toggle('hidden', activeTab !== 'chat');
    $('#btn-log').classList.toggle('on', activeTab === 'log');
    $('#btn-chat').classList.toggle('on', activeTab === 'chat');
    if (state) {
      renderLog();
      renderChat();
    }
    if (activeTab === 'chat') {
      const list = $('#chat-list');
      list.scrollTop = list.scrollHeight;
      $('#chat-input').focus();
    }
    if (activeTab === 'log') $('#tab-log').scrollTop = $('#tab-log').scrollHeight; // mở ra là thấy dòng mới nhất
  }
  $('#btn-log').onclick = () => setPanelView('log');
  $('#btn-chat').onclick = () => setPanelView('chat');
  const closeSide = () => { if (activeTab) setPanelView(activeTab); };
  $('#side-close').onclick = closeSide;
  $('#side-dialog').addEventListener('click', (e) => { if (e.target.id === 'side-dialog') closeSide(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSide(); });
  $('#chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('#chat-input').value.trim();
    if (!text) return;
    act({ type: 'chat', text });
    $('#chat-input').value = '';
  });

  // ---------- Modal ----------
  function closeModal() { modal = null; $('#modal').classList.add('hidden'); }
  $('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal' || e.target.closest('.modal-close')) closeModal();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  function openProp(idx) { modal = { type: 'prop', idx }; renderModal(); }

  // Đang chọn ô để phá (mình vừa bốc thẻ Thiên tai / Có người chống lưng): các ô phá được, không thì null
  function pickTargets() {
    if (!state || !['disaster', 'pickMove'].includes(state.phase) || !state.disasterTargets) return null;
    const cur = state.players[state.turn];
    return cur && cur.id === me ? state.disasterTargets : null;
  }
  // Bấm vào ô (bàn 2D hoặc 3D): lúc đang chọn ô để phá thì bấm ô sáng là phá luôn, ô mờ thì bỏ qua;
  // bình thường thì mở thông tin ô
  function tileClicked(idx) {
    const picks = pickTargets();
    if (!picks) return openProp(idx);
    if (picks.includes(idx)) act({ type: state.phase === 'pickMove' ? 'pickMove' : 'disaster', idx });
    else toast(state.phase === 'pickMove' ? 'Không chọn được ô này (ô đang đứng, nhà ga, ô Bị đi tù).' : 'Ô này không phá được. Bấm vào một ô sáng.');
  }

  function renderModal() {
    if (!modal || modal.type !== 'prop') return;
    const i = modal.idx;
    const sq = BOARD[i];
    const st = state.props[i];
    const head = sq.type === 'prop' ? GROUPS[sq.group].color : '#3b2f25';
    let body = `<p class="desc">${esc(sq.desc || '')}</p>`;
    if (sq.type === 'prop') {
      const labels = ['Đất trống', '1 nhà', '2 nhà', '3 nhà', '4 nhà', 'Khách sạn 🏨'];
      body += `<table>${sq.rent.map((r, k) => `<tr${st.houses === k ? ' style="background:#fff3a0"' : ''}><td>${labels[k]}${k === 0 ? ' (đủ khu: x2)' : ''}</td><td>${money(r)}</td></tr>`).join('')}
        <tr><td>Giá đất</td><td>${money(sq.price)}</td></tr>
        <tr><td>Xây mỗi nhà</td><td>${money(GROUPS[sq.group].houseCost)}</td></tr>
        <tr><td>Cắm sổ được</td><td>${money(GD.mortgageValue(sq))}</td></tr></table>
        <p class="hint">Khu ${esc(GROUPS[sq.group].name)}. Gom đủ cả khu và đứng trên ô này mới được xây nhà.</p>`;
    } else if (sq.type === 'rail') {
      body += `<table><tr><td>Có 1 ga</td><td>${money(25)}</td></tr><tr><td>2 ga</td><td>${money(50)}</td></tr><tr><td>3 ga</td><td>${money(100)}</td></tr><tr><td>4 ga</td><td>${money(200)}</td></tr><tr><td>Giá mua</td><td>${money(sq.price)}</td></tr></table>`;
    } else if (sq.type === 'util') {
      body += `<table><tr><td>Có 1 công ty</td><td>4 × xúc xắc</td></tr><tr><td>Có cả 2</td><td>10 × xúc xắc</td></tr><tr><td>Giá mua</td><td>${money(sq.price)}</td></tr></table>`;
    }
    const btns = [];
    if (st) {
      const owner = st.owner && playerById(st.owner);
      body += `<p><b>Chủ:</b> ${owner ? who(owner) : 'Chưa có ai'}${st.mortgaged ? ' · 🏦 đang cắm sổ' : ''}${st.buyouts ? ` · 🤝 đã bị mua lại ${st.buyouts} lần` : ''}${st.blackout ? ` · ⚡ <b>đang mất điện</b> (không thu tiền thuê), chủ đất còn phải đổ xúc xắc <b>${st.blackout.left ?? 5} lần</b> nữa mới có điện lại` : ''}</p>`;
      if (st.owner === me) {
        if (sq.type === 'prop') {
          // Chỉ xây được ở ô đang đứng (vừa dừng chân trong lượt của mình)
          const cur = state.players[state.turn];
          const here = cur && cur.id === me && cur.pos === i && state.landedIdx === i;
          const why = !here ? 'Phải đứng trên ô này mới được xây'
            : state.landedHouses < 0 ? 'Lần đầu đứng vào chỉ được mua, lần sau mới được xây'
            : st.houses >= 5 ? 'Đã lên khách sạn'
            : st.houses === 4 && state.landedHouses < 4 ? 'Khách sạn phải đợi lần sau đứng vào ô này' : '';
          btns.push(`<button class="btn green" data-pa="build" ${why ? `disabled title="${why}"` : ''}>🏗️ Xây (${GROUPS[sq.group].houseCost})</button>`);
          if (why && st.owner === me && here) body += `<p class="hint">⚠️ ${why}.</p>`;
          if (st.houses > 0 && !st.mortgaged) btns.push(`<button class="btn" data-pa="sell">🔨 Bán nhà (+${GD.houseSellValue(sq.group)})</button>`);
        }
        if (st.mortgaged) btns.push(`<button class="btn" data-pa="unmortgage">📜 Chuộc sổ (${GD.unmortgageCost(sq, st.houses)})</button>`);
        else btns.push(`<button class="btn ghost" data-pa="mortgage">🏦 Cắm sổ${st.houses ? ' cả nhà' : ''} (+${GD.mortgageValue(sq, st.houses)})</button>`);
      }
    }
    $('#modal-box').innerHTML = `
      <div class="modal-head" style="background:${head}">${sq.iconHtml || sq.icon || ''} ${esc(sq.name)}${sq.group ? `<small>${esc(GROUPS[sq.group].name)}</small>` : ''}<button class="modal-close">✕</button></div>
      <div class="modal-body">${body}<div class="row">${btns.join('')}</div></div>`;
    $('#modal').classList.remove('hidden');
    $('#modal-box').querySelectorAll('[data-pa]').forEach((b) => { b.onclick = () => act({ type: b.dataset.pa, idx: i }); });
  }

  function tradable(pid) {
    return Object.entries(state.props).filter(([i, st]) => {
      if (st.owner !== pid) return false;
      const g = BOARD[i].group;
      return !g || !Object.entries(state.props).some(([j, s2]) => BOARD[j].group === g && s2.houses > 0);
    }).map(([i]) => Number(i));
  }

  function openTrade() {
    const others = state.players.filter((p) => p.id !== me && !p.bankrupt);
    if (!others.length) return toast('Không còn ai để trao đổi.');
    modal = { type: 'trade' };
    const propBox = (pid, name) => tradable(pid).map((i) => {
      const sq = BOARD[i];
      const col = sq.group ? GROUPS[sq.group].color : '#555';
      return `<label><input type="checkbox" name="${name}" value="${i}"><span class="dot" style="background:${col}"></span>${esc(sq.name)}</label>`;
    }).join('') || '<span class="hint">Không có đất trao đổi được</span>';
    $('#modal-box').innerHTML = `
      <div class="modal-head" style="background:#c8102e">🤝 Gạ kèo trao đổi<button class="modal-close">✕</button></div>
      <form class="modal-body" id="trade-form">
        <label>Đổi với ai?<select id="tr-to">${others.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
        <div class="trade-cols">
          <div><h4>Bạn đưa</h4>${propBox(me, 'give')}<label class="money">Tiền<input type="number" id="tr-gm" min="0" value="0"></label></div>
          <div><h4>Bạn nhận</h4><div id="tr-their"></div><label class="money">Tiền<input type="number" id="tr-tm" min="0" value="0"></label></div>
        </div>
        <div class="row" style="margin-top:12px"><button class="btn green">📨 Gửi đề nghị</button></div>
      </form>`;
    const fillTheirs = () => { $('#tr-their').innerHTML = propBox($('#tr-to').value, 'get'); };
    fillTheirs();
    $('#tr-to').onchange = fillTheirs;
    $('#trade-form').onsubmit = (e) => {
      e.preventDefault();
      const vals = (n) => [...document.querySelectorAll(`input[name=${n}]:checked`)].map((x) => Number(x.value));
      socket.emit('action', {
        type: 'tradePropose',
        to: $('#tr-to').value,
        give: { props: vals('give'), money: Number($('#tr-gm').value) || 0 },
        get: { props: vals('get'), money: Number($('#tr-tm').value) || 0 },
      }, (res) => {
        if (res && res.error) return toast(res.error);
        toast('Đã gửi đề nghị, chờ người ta trả lời.');
        closeModal();
      });
    };
    $('#modal').classList.remove('hidden');
  }

  // ---------- Thông báo tiền vào / tiền ra ----------
  // So tiền từng người giữa 2 trạng thái liên tiếp. Lý do lấy từ dòng nhật ký mới nhất có tên người đó.
  const POP_MS = 3000; // chỉ 1 thông báo: treo 3 giây
  const POP_STEP_MS = 2000; // nhiều thông báo: cái sau ẩn sau cái trước 2 giây
  let popHideAt = 0; // lúc thông báo cuối cùng đang hiện sẽ ẩn
  function logReason(text) {
    const s = text.replace(/^[^\p{L}\p{N}]+/u, '').split(/(?<=[.!?])\s/)[0].replace(/[.!]$/, '');
    return s.length > 70 ? `${s.slice(0, 68)}…` : s;
  }
  function moneyChanges(prev, next) {
    if (!prev || prev.id !== next.id || prev.phase === 'lobby' || next.phase === 'lobby') return [];
    const last = prev.log[prev.log.length - 1];
    const idx = last ? next.log.findLastIndex((e) => e.t === last.t && e.text === last.text) : -1;
    const fresh = idx >= 0 ? next.log.slice(idx + 1) : next.log.slice(-6);
    const mover = prev.players[prev.turn];
    // Server ghi khoản tiền vào từng dòng nhật ký: thông báo từng khoản riêng, đúng thứ tự
    // (vd qua Xuất phát +200 rồi trả thuê −80 cho B là 2 thông báo, không gộp thành +120)
    if (fresh.some((e) => e.money)) {
      const out = [];
      for (const e of fresh) {
        if (!e.money) continue;
        const list = e.money
          .filter((m) => { const p = next.players.find((x) => x.id === m.id); return p && !p.bankrupt; })
          .map((m) => ({ id: m.id, delta: m.delta, reason: logReason(e.text) }));
        out.push(...popsFor(list, mover));
      }
      return out;
    }
    // Nhật ký kiểu cũ (không có khoản tiền): so tiền trước / sau
    const out = [];
    for (const p of next.players) {
      const q = prev.players.find((x) => x.id === p.id);
      if (!q || q.bankrupt || p.bankrupt) continue; // phá sản thì tiền về 0, không tính
      const delta = p.money - q.money;
      if (!delta) continue;
      const mine = fresh.filter((e) => e.text.includes(p.name));
      const hit = [...mine].reverse().find((e) => e.text.includes(C)) || mine[mine.length - 1];
      out.push({ id: p.id, delta, reason: hit ? logReason(hit.text) : '' });
    }
    return popsFor(out, mover);
  }

  // Tiền chuyển giữa người với người (có người được cộng và có người bị trừ, vd trả thuê, mỗi người cho 50):
  // mỗi bên chỉ thấy thông báo của chính mình (được cộng thấy cộng "← nhận từ ai", bị trừ thấy trừ "→ trả cho ai"),
  // người không dính vào thì không thấy. Tiền với ngân hàng (thẻ thưởng / phạt, lương, thuế, tiền xe...) thì
  // vẫn hiện cho cả bàn như cũ. Người chỉ đứng xem thì thấy kiểu gộp chung.
  function popsFor(list, mover) {
    const transfer = list.some((e) => e.delta > 0) && list.some((e) => e.delta < 0);
    if (!transfer || !mePlayer()) return mergeTransfers(list, mover);
    const mine = list.find((e) => e.id === me);
    if (!mine) return [];
    const others = list.filter((e) => e !== mine && Math.sign(e.delta) === -Math.sign(mine.delta));
    if (others.length) {
      mine.peers = others.map((o) => o.id);
      mine.peerDir = mine.delta < 0 ? 'to' : 'from';
    }
    return [mine];
  }

  // Tiền chuyển giữa người với người (A được cộng vì B bị trừ) chỉ hiện 1 thông báo, ở người vừa đi lượt:
  // vd "B −200 · Thuê nhà → A", "B +100 · Mỗi người trả bạn 50 ← từ Lan, Hùng".
  // Người đi lượt không dính vào (vd giao dịch): gộp về người trả tiền.
  function mergeTransfers(list, mover) {
    const merge = (main, others) => {
      main.peers = others.map((o) => o.id);
      main.peerDir = main.delta < 0 ? 'to' : 'from';
      return list.filter((e) => e === main || !others.includes(e));
    };
    const m = mover && list.find((e) => e.id === mover.id);
    if (m) {
      const others = list.filter((e) => e !== m && Math.sign(e.delta) === -Math.sign(m.delta));
      if (others.length) list = merge(m, others);
    }
    const gains = list.filter((e) => e.delta > 0 && !e.peers);
    const losses = list.filter((e) => e.delta < 0 && !e.peers);
    if (gains.length === 1 && losses.length === 1 && gains[0].delta === -losses[0].delta) list = merge(losses[0], gains);
    return list;
  }

  const activePops = []; // { el }

  // Thông báo tiền đứng yên ở giữa khung bàn cờ, xếp thành 1 cột: cái sớm ở trên, cái muộn ở dưới
  function popStack() {
    let box = $('#money-pops');
    if (!box) {
      box = document.createElement('div');
      box.id = 'money-pops';
      document.body.appendChild(box);
    }
    const wrap = document.querySelector('.board-wrap');
    if (wrap) {
      const r = wrap.getBoundingClientRect();
      box.style.left = `${r.left + r.width / 2}px`;
      box.style.top = `${r.top + r.height / 2}px`;
    }
    return box;
  }

  // Đợi quân cờ đi xong (kể cả bị thẻ bắt lùi / đi tiếp) rồi mới hiện thông báo tiền,
  // không thì thông báo đã tắt trước khi quân tới ô phải trả tiền
  const waitingPops = [];
  let popWaitTimer = null;
  function movesBusy() {
    if (Object.keys(animTimers).length) return true;
    const B = window.Board3D;
    return !!(document.body.classList.contains('mode-3d') && B && B.ok && B.busy && B.busy());
  }
  function showMoneyPops(events) {
    if (events.length) waitingPops.push({ events, at: Date.now() });
    if (popWaitTimer || !waitingPops.length) return;
    const flush = () => {
      popWaitTimer = null;
      // Chờ tối đa 12 giây cho chắc, rồi hiện theo đúng thứ tự
      if (movesBusy() && Date.now() - waitingPops[0].at < 12000) {
        popWaitTimer = setTimeout(flush, 120);
        return;
      }
      while (waitingPops.length) showPopsNow(waitingPops.shift().events);
    };
    flush();
  }
  function showPopsNow(events) {
    if (!events.length || $('#game').classList.contains('hidden')) return;
    const box = popStack();
    for (const ev of events) {
      const p = state.players.find((x) => x.id === ev.id);
      if (!p) continue;
      while (activePops.length >= 6) activePops.shift().el.remove(); // quá nhiều thì bỏ cái cũ nhất
      const el = document.createElement('div');
      el.className = `money-pop ${ev.delta > 0 ? 'gain' : ev.delta < 0 ? 'loss' : 'zero'}`;
      el.style.setProperty('--c', p.color);
      const peers = (ev.peers || []).map((id) => state.players.find((x) => x.id === id)).filter(Boolean);
      const peerLine = peers.length
        ? `<small class="mp-peer">${ev.peerDir === 'to' ? '→ trả cho' : '← nhận từ'} ${peers.map((x) => `<span style="color:${x.color}">${esc(x.name)}</span>`).join(', ')}</small>`
        : '';
      el.innerHTML = `<span class="mp-pc">${pawnIcon(p.color)}</span><div><b>${esc(p.name)} ${ev.delta > 0 ? '+' : ev.delta < 0 ? '−' : '±'}${money(Math.abs(ev.delta))}</b>${ev.reason ? `<small>${esc(ev.reason)}</small>` : ''}${peerLine}</div>`;
      box.appendChild(el); // thêm xuống cuối cột
      const item = { el };
      activePops.push(item);
      // Ẩn lần lượt: chỉ 1 thông báo thì treo 3 giây; nhiều thông báo thì cái đầu treo 2 giây,
      // mỗi cái sau ẩn sau cái trước 2 giây (kể cả thông báo của lần cập nhật trước còn đang hiện)
      const now = Date.now();
      const hideAt = events.length === 1 && popHideAt <= now ? now + POP_MS : Math.max(now, popHideAt) + POP_STEP_MS;
      popHideAt = hideAt;
      setTimeout(() => el.classList.add('out'), hideAt - now);
      setTimeout(() => {
        el.remove();
        const i = activePops.indexOf(item);
        if (i >= 0) activePops.splice(i, 1);
      }, hideAt - now + 350);
    }
  }

  // ---------- Bàn cờ 3D (board3d.js) ----------
  // Bảng điều khiển (#center): bàn 2D thì nằm giữa bàn; xem 3D thì ra ngoài bàn, đầu cột phải
  // (trên điện thoại cột phải nằm ngay dưới bàn), để bàn cờ không bị che.
  function placeControls(on3d) {
    const c = $('#center');
    if (!c) return;
    const target = on3d ? $('.panel') : $('#board');
    if (c.parentElement === target) return;
    if (on3d) target.prepend(c);
    else target.appendChild(c);
  }
  function sync3D() {
    const B = window.Board3D;
    const ready = !!(B && B.ok);
    const on = view3d && ready;
    document.body.classList.toggle('mode-3d', on);
    placeControls(on);
    $('#btn-view').classList.toggle('hidden', !ready);
    $('#btn-view').textContent = view3d ? '🗺️ Xem 2D' : '🧊 Xem 3D';
    if (!ready) return;
    B.setActive(on);
    if (on) {
      B.onTileClick = tileClicked;
      B.update(state, me);
    }
  }
  window.addEventListener('board3d-ready', () => render());
  $('#btn-view').onclick = () => {
    view3d = !view3d;
    store.set('ctp_view', view3d ? '3d' : '2d');
    render();
  };

  // ---------- Vẽ lại ----------
  let lastToastLog = 0;
  function render() {
    if (!state) return;
    const mine = mePlayer();
    if (!mine && !watching) {
      if (me) return; // vừa đăng ký, đợi server gửi trạng thái mới có mình
      return renderProfile();
    }
    if (state.phase === 'lobby') return renderLobby();
    show('game');
    if (!boardBuilt) buildBoard();
    updateCells();
    animateMoves();
    updateTokens();
    renderCenter();
    renderPlayers();
    renderTrades();
    renderLog();
    renderChat();
    renderModal();
    updateClocks();
    sync3D();
    // Báo khi có đề nghị trao đổi mới gửi tới mình
    const incoming = state.trades.filter((t) => t.to === me).length;
    if (incoming > lastToastLog) toast('🤝 Có người gạ kèo trao đổi với bạn!');
    lastToastLog = incoming;
  }
})();
