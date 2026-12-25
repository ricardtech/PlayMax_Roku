/* Play Max Roku Preview — telas, navegação por controle remoto e player com gráficos em tempo real */
(function () {
  "use strict";
  var PM = window.PM, S = PM.S, D = S.data, P = PM.P;
  var appRoot = document.getElementById("appRoot");
  var view = document.getElementById("view");
  var navEl = document.getElementById("nav");
  var activationEl = document.getElementById("activation");
  var playerEl = document.getElementById("player");
  var modalEl = document.getElementById("modal");
  var toastTimer = null;

  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function initials(name) {
    var parts = String(name || "?").replace(/[^A-Za-zÀ-ÿ0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "PM";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  function findChannel(id) { return D.channels.filter(function (c) { return String(c.id) === String(id) || (c.variants || []).some(function (v) { return String(v.id) === String(id); }); })[0] || null; }
  function findVod(id) { return D.vods.filter(function (v) { return String(v.id) === String(id); })[0] || null; }
  function findSeries(id) { return D.series.filter(function (s) { return String(s.id) === String(id); })[0] || null; }
  function findEpisode(seriesId, epId) {
    var s = findSeries(seriesId); if (!s) return null;
    for (var i = 0; i < s.episodes.length; i++) if (String(s.episodes[i].id) === String(epId)) return { series: s, ep: s.episodes[i] };
    return null;
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    function p(n) { return ("0" + n).slice(-2); }
    return h > 0 ? (h + ":" + p(m) + ":" + p(s)) : (p(m) + ":" + p(s));
  }
  function catName(list, id) { for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i].name; return "Geral"; }
  function qualityClass(q) { q = String(q || "").toUpperCase(); if (q.indexOf("4K") >= 0 || q.indexOf("FHD") >= 0 || q.indexOf("1080") >= 0) return "gold"; if (q.indexOf("HD") >= 0 || q.indexOf("720") >= 0) return "info"; return ""; }
  function durSecOf(dur) {
    if (!dur) return 0;
    if (typeof dur === "number") return dur;
    var m = String(dur).match(/(\d+)/); return m ? parseInt(m[1], 10) * 60 : 0;
  }

  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg; el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2400);
  }

  /* ============================ NAVEGAÇÃO / FOCO ============================ */
  var NAV = [
    { id: "home", ic: "⌂", label: "Início" }, { id: "live", ic: "▶", label: "TV ao Vivo" }, { id: "vod", ic: "🎬", label: "Filmes" },
    { id: "series", ic: "📺", label: "Séries" }, { id: "sports", ic: "⚽", label: "Esportes" }, { id: "favorites", ic: "★", label: "Favoritos" },
    { id: "history", ic: "🕘", label: "Histórico" }, { id: "search", ic: "🔎", label: "Buscar" }, { id: "settings", ic: "⚙", label: "Configurações" }
  ];

  function navigate(screen, opts) {
    opts = opts || {};
    if (S.screen !== screen) { S.screenHistory.push(S.screen); if (S.screenHistory.length > 30) S.screenHistory.shift(); }
    S.screen = screen;
    if (opts.homeTop) { S.screenHistory = []; }
    closeModal();
    renderScreen();
    if (opts.focusFirst !== false) focusFirst();
  }
  function goBack() {
    if (S.player) { closePlayer("back"); return; }
    if (S.modal) { closeModal(); focusFirst(); return; }
    if (S.screenHistory.length) { S.screen = S.screenHistory.pop(); renderScreen(); focusFirst(); return; }
    if (S.screen !== "home") { navigate("home"); return; }
    toast("Você está no início do Play Max");
  }

  function visibleFocusables() {
    var scope = appRoot;
    if (S.modal) scope = modalEl;
    else if (!S.authenticated) scope = activationEl;
    else if (S.player) scope = playerEl;
    var list = Array.prototype.slice.call(scope.querySelectorAll(".focusable"));
    return list.filter(function (el) {
      var r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      if (el.disabled) return false;
      return true;
    });
  }
  function setFocus(el, scroll) {
    if (!el) return;
    var all = document.querySelectorAll(".focusable.focused");
    for (var i = 0; i < all.length; i++) all[i].classList.remove("focused");
    el.classList.add("focused");
    S.focusMemory[S.screen] = el.getAttribute("data-key") || el.getAttribute("data-nav") || el.getAttribute("data-focusid") || "";
    if (scroll !== false) { try { el.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (e) {} }
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
    updateDetailFromFocus(el);
  }
  function focusFirst() {
    var list = visibleFocusables();
    if (!list.length) return;
    var mem = S.focusMemory[S.screen] || "";
    if (mem) {
      for (var i = 0; i < list.length; i++) {
        var k = list[i].getAttribute("data-key") || list[i].getAttribute("data-nav") || list[i].getAttribute("data-focusid") || "";
        if (k === mem) { setFocus(list[i], true); return; }
      }
    }
    var activeNav = list.filter(function (e) { return e.getAttribute("data-nav") === S.screen; })[0];
    setFocus(activeNav || list[0], true);
  }
  function currentFocus() {
    var el = document.querySelector(".focusable.focused");
    if (el) return el;
    return null;
  }
  function moveFocus(dir) {
    if ((S.modal || !S.authenticated || S.player) && (dir === "left" || dir === "right")) {
      if (document.activeElement && document.activeElement.tagName === "INPUT") return;
    }
    var list = visibleFocusables();
    if (!list.length) return;
    var cur = currentFocus();
    if (!cur) { setFocus(list[0], true); return; }
    var cr = cur.getBoundingClientRect();
    var cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    var best = null, bestScore = Infinity;
    for (var i = 0; i < list.length; i++) {
      var el = list[i]; if (el === cur) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      var x = r.left + r.width / 2, y = r.top + r.height / 2;
      var dx = x - cx, dy = y - cy, primary = 0, secondary = 0;
      if (dir === "left" && dx < -2) { primary = -dx; secondary = Math.abs(dy); }
      else if (dir === "right" && dx > 2) { primary = dx; secondary = Math.abs(dy); }
      else if (dir === "up" && dy < -2) { primary = -dy; secondary = Math.abs(dx); }
      else if (dir === "down" && dy > 2) { primary = dy; secondary = Math.abs(dx); }
      else continue;
      var overlap = (dir === "left" || dir === "right")
        ? Math.max(0, Math.min(cr.bottom, r.bottom) - Math.max(cr.top, r.top))
        : Math.max(0, Math.min(cr.right, r.right) - Math.max(cr.left, r.left));
      var score = primary + secondary * (overlap > 2 ? 0.9 : 2.4);
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) setFocus(best, true);
  }
  function activateFocus() {
    var el = currentFocus();
    if (!el) return;
    if (el.tagName === "INPUT") { handleSearchEnter(); return; }
    el.click();
  }

  /* ============================ RENDER BASE ============================ */
  function renderChrome() {
    var userId = D.account.username;
    document.getElementById("sideMac").textContent = S.device.mac;
    document.getElementById("topDeviceId").textContent = S.device.mac;
    document.getElementById("topUser").textContent = "@" + userId;
    document.getElementById("topApi").textContent = P.apiBase;
    document.getElementById("pillRede").textContent = S.device.connection.type + " · " + S.device.connection.ssid;
    navEl.innerHTML = NAV.map(function (n) {
      return '<button class="nav-item focusable ' + (S.screen === n.id && S.authenticated ? "active" : "") + '" data-nav="' + n.id + '" data-key="nav-' + n.id + '"><span class="ic">' + n.ic + '</span>' + n.label + '</button>';
    }).join("");
    var clock = document.getElementById("clock");
    if (clock) clock.textContent = PM.nowTime();
  }
  function renderScreen() {
    renderChrome();
    if (!S.authenticated) { appRoot.style.display = "none"; activationEl.style.display = "flex"; renderActivation(); return; }
    appRoot.style.display = "flex"; activationEl.style.display = "none";
    if (S.screen === "home") renderHome();
    else if (S.screen === "live") renderLive();
    else if (S.screen === "vod") renderVod();
    else if (S.screen === "series") renderSeries();
    else if (S.screen === "sports") renderSports();
    else if (S.screen === "favorites") renderFavorites();
    else if (S.screen === "history") renderHistory();
    else if (S.screen === "search") renderSearch();
    else if (S.screen === "settings") renderSettings();
    renderTicker();
  }
  function renderTicker() { var m = document.getElementById("tickerMsg"); if (m) m.textContent = S.ticker || "Aguardando eventos…"; }

  /* ============================ ATIVAÇÃO ============================ */
  function drawQr(canvas, seed) {
    if (!canvas) return;
    var ctx = canvas.getContext("2d"); var n = 25, size = canvas.width / n;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    var h = 2166136261;
    for (var i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = (h * 16777619) >>> 0; }
    function rnd() { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; }
    ctx.fillStyle = "#000";
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      var finder = (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
      var on = finder ? ((x % 6 === 0 || y % 6 === 0 || (x > 1 && x < 5 && y > 1 && y < 5)) && !((x === 1 || x === 5) && (y === 1 || y === 5)) && !((x === 1 || x === 5) && (y > 1 && y < 5) && false)) : rnd() > 0.52;
      if (finder) {
        var lx = x >= n - 7 ? x - (n - 7) : x, ly = y >= n - 7 ? y - (n - 7) : y;
        var border = lx === 0 || lx === 6 || ly === 0 || ly === 6;
        var center = lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
        on = border || center;
      }
      if (on) ctx.fillRect(x * size, y * size, Math.ceil(size), Math.ceil(size));
    }
  }
  function renderActivation() {
    var a = S.activation;
    var statusColor = a.blocked || a.expired ? "danger" : (a.status === "Ativo" ? "ok" : "gold");
    activationEl.innerHTML =
      '<div class="act-card">' +
        '<div>' +
          '<div style="display:flex;align-items:center;gap:10px;margin-bottom:6px"><img src="assets/logo.png" style="height:44px;object-fit:contain" onerror="this.style.display=\'none\'"><span class="pill gold">ROKU · ROKU OS 9.4+</span></div>' +
          '<h1>Ative seu Play Max</h1>' +
          '<p>Este aparelho Roku ainda não está liberado no <b>Painel Unificado</b>. O MAC abaixo é fixo e derivado do <b>GetChannelClientId()</b> — ele não muda ao trocar de Wi-Fi nem ao reinstalar o canal.</p>' +
          '<div class="mac-big" id="actMac">' + esc(S.device.mac) + '</div>' +
          '<div class="act-code" id="actKey">CÓDIGO: ' + esc(a.device_key || "—") + '</div>' +
          '<p style="margin-top:2px"><span class="pill ' + statusColor + '" id="actStatus">' + esc(a.status) + '</span> ' +
            (a.error ? '<span style="color:#ff8a8a;font-size:.72em">' + esc(a.error) + '</span>' : '<span style="font-size:.7em">Enviando telemetria como <b>PlayMax_v7 / Roku</b>…</span>') + '</p>' +
          '<ol class="act-steps">' +
            '<li>Escaneie o QR Code ou acesse <b>' + esc(P.painelUrl) + '</b>.</li>' +
            '<li>Informe o MAC <b>' + esc(S.device.mac) + '</b> ou o código <b>' + esc(a.device_key || "—") + '</b>.</li>' +
            '<li>O Play Max verifica automaticamente a liberação a cada 10 segundos.</li>' +
            '<li>Suporte WhatsApp: <b>+55 81 97061-9430</b> · link de renovação no QR.</li>' +
          '</ol>' +
          '<div class="btn-row">' +
            '<button class="btn primary focusable" data-click="act-approve" data-key="act-approve">✓ Simular liberação no Painel</button>' +
            '<button class="btn focusable" data-click="act-blocked" data-key="act-blocked">Simular bloqueado</button>' +
            '<button class="btn focusable" data-click="act-expired" data-key="act-expired">Simular expirado</button>' +
          '</div>' +
        '</div>' +
        '<div class="act-qr">' +
          '<canvas id="actQr" width="300" height="300"></canvas>' +
          '<span class="pill gold" style="font-size:.66em">PAINEL UNIFICADO · API v2</span>' +
          '<small>device_id = ' + esc(S.device.mac) + '<br>enviado em bootstrap, catálogos, favoritos, progresso e telemetria.<br>device_type = Smart TV · os_family = RokuOS</small>' +
          '<div style="font-size:.6em;color:#777;text-align:center;margin-top:2px">' + esc(P.apiBase) + '<br>' + esc(P.painelUrl) + '</div>' +
        '</div>' +
      '</div>';
    drawQr(document.getElementById("actQr"), S.device.mac + "|" + (a.device_key || ""));
  }
  function activationAction(action) {
    if (action === "act-approve") {
      PM.setAuthenticated(true);
      toast("Dispositivo liberado! MAC " + S.device.mac + " salvo no Painel");
      navigate("home", { homeTop: true });
    } else if (action === "act-blocked") {
      S.activation.blocked = true; S.activation.expired = false; S.activation.is_pending = false; S.activation.status = "Bloqueado";
      S.activation.error = "Cliente bloqueado/inativo no Gestor de Clientes";
      PM.track("Acesso Bloqueado pelo Gestor de Clientes", { "Motivo": "Cliente Bloqueado/Inativo no Omni Gestor", "Status": "Bloqueado" });
      renderActivation();
    } else if (action === "act-expired") {
      S.activation.expired = true; S.activation.blocked = false; S.activation.is_pending = false; S.activation.status = "Vencido";
      S.activation.error = "Assinatura expirada no Gestor de Clientes";
      PM.track("Assinatura Expirada no Gestor de Clientes", { "Motivo": "Teste Expirado / Bloqueado no Omni Gestor", "Status": "Expirado" });
      renderActivation();
    }
  }

  /* ============================ HOME ============================ */
  function progressItems() {
    var items = [];
    S.history.forEach(function (h) {
      var meta = null;
      if (h.type === "live") { var ch = findChannel(h.id); if (ch) meta = { type: "live", id: ch.id, title: ch.name, quality: ch.quality, channel: ch }; }
      else if (h.type === "vod") { var v = findVod(h.id); if (v) meta = { type: "vod", id: v.id, title: v.title, quality: v.quality, vod: v }; }
      else if (h.type === "series" || h.type === "episode") {
        var fe = findEpisode(h.series_id || h.id, h.id);
        if (fe) meta = { type: "episode", id: fe.ep.id, series_id: fe.series.id, season: fe.ep.season, episode_num: fe.ep.episode_num, title: fe.series.title + " · T" + fe.ep.season + "E" + fe.ep.episode_num + " " + fe.ep.title, quality: fe.series.quality, episode: fe.ep, series: fe.series };
        else { var s = findSeries(h.id); if (s) meta = { type: "series", id: s.id, title: s.title, quality: s.quality, series: s }; }
      }
      if (meta) {
        var pr = S.progress[PM.progressKey(meta)];
        meta.progress = pr && !pr.completed ? pr : null;
        items.push(meta);
      }
    });
    return items.slice(0, 12);
  }
  function cardHtml(item, opts) {
    opts = opts || {};
    var icon = opts.icon || initials(item.title);
    var prog = item.progress && item.progress.duration ? Math.min(100, Math.round(item.progress.time / item.progress.duration * 100)) : 0;
    return '<button class="card ' + (opts.cls || "land") + ' focusable" ' + opts.attrs + ' data-key="' + esc(opts.key || (opts.attrs || "")) + '">' +
      '<div class="thumb"><span class="init">' + esc(icon) + '</span>' +
        '<span class="pill ' + qualityClass(item.quality) + '">' + esc(item.quality || "HD") + '</span></div>' +
      '<div class="body"><div class="title">' + esc(item.title) + '</div><div class="meta">' + esc(opts.meta || "") + '</div>' +
      (prog ? '<div class="progress-track"><div class="progress-fill" style="width:' + prog + '%"></div></div>' : '') +
      '</div></button>';
  }
  function renderHome() {
    var cont = progressItems();
    var favChannels = D.channels.filter(function (c) { return PM.isFav("live", c.id) || (c.variants || []).some(function (v) { return PM.isFav("live", v.id); }); });
    var totalCh = D.channels.length; var favCount = Object.keys(S.favs).length;
    var html = '<div class="hero">' +
      '<div class="kicker">Bem-vindo ao Play Max Roku</div>' +
      '<h1>Olá, @' + esc(D.account.username) + ' 👋</h1>' +
      '<p>Seu plano está <b style="color:#39d98a">' + esc(D.account.status) + '</b> até ' + esc(D.account.expires_at) + '. Navegue pelos canais, filmes e séries com o controle remoto — tudo via HLS e com sincronização de favoritos e histórico por usuário + DNS.</p>' +
      '<div class="chips"><span class="pill gold">MAC ' + esc(S.device.mac) + '</span><span class="pill ok">SceneGraph nativo</span><span class="pill info">Roku OS 9.4+</span><span class="pill">HLS .m3u8</span></div>' +
      '<img class="hero-logo" src="assets/logo.png" alt="Play Max" onerror="this.style.display=\'none\'">' +
      '</div>' +
      '<div class="cards">' +
        '<div class="stat"><b class="gold">' + totalCh + '</b><span>Canais ao vivo agrupados</span></div>' +
        '<div class="stat"><b>' + D.vods.length + '</b><span>Filmes no catálogo</span></div>' +
        '<div class="stat"><b>' + D.series.length + '</b><span>Séries com temporadas</span></div>' +
        '<div class="stat"><b>' + favCount + '</b><span>Favoritos sincronizados</span></div>' +
      '</div>' +
      '<div class="sec-head"><h2>▶ Continuar assistindo</h2><span>' + (cont.length ? "salvo automaticamente ao abrir (1s) e a cada 15s" : "abra um filme ou série para começar") + '</span></div>';
    if (cont.length) {
      html += '<div class="row">' + cont.map(function (m, i) {
        return cardHtml({ title: m.title, quality: m.quality, progress: m.progress }, { attrs: 'data-resume-idx="' + i + '"', key: "resume-" + i, meta: m.type === "live" ? "AO VIVO · continuar" : (m.progress ? "Continuar de " + fmtTime(m.progress.time) : "Iniciar"), icon: m.type === "live" ? "TV" : initials(m.title) });
      }).join("") + '</div>';
    } else {
      html += '<div class="empty">Nenhum item no histórico ainda. Escolha um canal, filme ou série para iniciar.</div>';
    }
    html += '<div class="sec-head"><h2>★ Canais favoritos</h2><span>sincronizados por usuário + DNS</span></div>';
    html += favChannels.length ? '<div class="row">' + favChannels.slice(0, 8).map(function (c, i) {
      return cardHtml({ title: c.name, quality: c.quality }, { attrs: 'data-play-channel="' + esc(c.id) + '"', key: "favch-" + i, meta: catName(D.live_categories, c.category_id), icon: initials(c.name) });
    }).join("") + '</div>' : '<div class="empty">Nenhum canal favorito ainda. Entre em TV ao Vivo e toque em ★ Favoritar no painel do canal.</div>';
    html += '<div class="sec-head"><h2>🎬 Filmes em destaque</h2><span>' + D.vods.length + ' títulos</span></div>';
    html += '<div class="row">' + D.vods.slice(0, 7).map(function (v, i) {
      return cardHtml({ title: v.title, quality: v.quality }, { cls: "poster", attrs: 'data-open-vod="' + esc(v.id) + '"', key: "home-vod-" + i, meta: v.year + " · " + catName(D.vod_categories, v.category_id) });
    }).join("") + '</div>';
    html += '<div class="sec-head"><h2>📺 Séries em alta</h2><span>temporadas e episódios</span></div>';
    html += '<div class="row">' + D.series.slice(0, 6).map(function (s, i) {
      return cardHtml({ title: s.title, quality: s.quality }, { cls: "poster", attrs: 'data-open-series="' + esc(s.id) + '"', key: "home-ser-" + i, meta: s.episodes.length + " episódios · " + catName(D.series_categories, s.category_id) });
    }).join("") + '</div>';
    view.className = "view"; view.innerHTML = html;
  }

  /* ============================ TV AO VIVO ============================ */
  function filteredLiveChannels() {
    var cat = S.selectedCat.live; var list = D.channels.slice();
    if (cat === "favorites") list = list.filter(function (c) { return PM.isFav("live", c.id) || (c.variants || []).some(function (v) { return PM.isFav("live", v.id); }); });
    else if (cat === "watched") list = list.filter(function (c) { return S.history.some(function (h) { return h.type === "live" && (h.id === c.id || (c.variants || []).some(function (v) { return String(v.id) === String(h.id); })); }); });
    else if (cat === "jogos") list = list.filter(function (c) { var n = c.name.toUpperCase(); return /SPORT|ESPORT|ESPN|PREMIERE|CAZÉ|CAZE|JOGO/.test(n); });
    else if (cat !== "all") list = list.filter(function (c) { return c.category_id === cat; });
    if (S.lastChannel && S.prefs.grouping === "smart") {
      var lastId = String(S.lastChannel.id);
      var idx = -1;
      for (var i = 0; i < list.length; i++) if (String(list[i].id) === lastId || (list[i].variants || []).some(function (v) { return String(v.id) === lastId; })) { idx = i; break; }
      if (idx > 0) { var moved = list.splice(idx, 1)[0]; list.unshift(moved); }
    }
    return list;
  }
  function epgFor(ch) {
    var e = D.epg[String(ch.id)] || D.epg["101"] || D.epg.default;
    return e;
  }
  function renderLive() {
    var cats = S.prefs.grouping === "smart"
      ? [{ id: "all", name: "Todos" }, { id: "jogos", name: "⚽ Jogos do Dia" }, { id: "watched", name: "🕘 Assistidos" }, { id: "favorites", name: "★ Favoritos" }]
      : [{ id: "all", name: "Todos" }];
    cats = cats.concat(D.live_categories.map(function (c) { return { id: c.id, name: c.name }; }));
    var chs = filteredLiveChannels();
    var lastId = S.lastChannel ? String(S.lastChannel.id) : "";
    var html = '<div class="split3" style="grid-template-columns:140px 305px 1fr">' +
      '<div class="panel" id="liveCats">' + cats.map(function (c) {
        return '<button class="cat-btn focusable ' + (S.selectedCat.live === c.id ? "active" : "") + ' ' + (c.id === "favorites" ? "fav" : "") + '" data-live-cat="' + esc(c.id) + '" data-key="livecat-' + esc(c.id) + '"><span>' + esc(c.name) + '</span></button>';
      }).join("") + '</div>' +
      '<div class="panel"><div style="font-size:.72em;color:#888;padding:2px 4px 8px">' + chs.length + ' canais · OK abre com 1 clique</div><div class="ch-list">' +
      (chs.length ? chs.map(function (c, i) {
        var isLast = lastId && (String(c.id) === lastId || (c.variants || []).some(function (v) { return String(v.id) === lastId; }));
        var qLabels = (c.variants && c.variants.length > 1 ? c.variants.map(function (v) { return v.quality; }) : [c.quality]).filter(function (v, idx, a) { return v && a.indexOf(v) === idx; });
        var now = epgFor(c).filter(function (p) { return p.now; })[0] || epgFor(c)[0];
        return '<button class="ch-item focusable ' + (isLast ? "last" : "") + '" data-play-channel="' + esc(c.id) + '" data-info-channel="' + esc(c.id) + '" data-key="ch-' + esc(c.id) + '">' +
          '<span class="logo">' + esc(initials(c.name)) + '</span>' +
          '<span style="flex:1;min-width:0"><span class="nm">' + esc(c.name) + '</span><span class="epgline">' + esc(now ? "Agora: " + now.title : "Programação disponível") + '</span></span>' +
          '<span class="tags">' + (isLast ? '<span class="pill gold">ÚLTIMO</span>' : '') + qLabels.slice(0, 3).map(function (q) { return '<span class="pill ' + qualityClass(q) + '">' + esc(q) + '</span>'; }).join("") + '</span>' +
          '</button>';
      }).join("") : '<div class="empty">Nenhum canal nesta categoria.</div>') +
      '</div></div>' +
      '<div class="detail-pane" id="chDetail"></div>' +
      '</div>';
    view.className = "view nopad"; view.innerHTML = html;
    // view padding via child; keep inner padding
    view.firstChild.style.padding = "1.2% 1.6%";
    view.firstChild.style.height = "100%";
    var firstCh = chs[0]; if (firstCh) renderChannelDetail(firstCh.id);
  }
  function renderChannelDetail(chId) {
    var box = document.getElementById("chDetail"); if (!box) return;
    var ch = findChannel(chId); if (!ch) { box.innerHTML = ''; return; }
    var fav = PM.isFav("live", ch.id) || (ch.variants || []).some(function (v) { return PM.isFav("live", v.id); });
    var isLast = S.lastChannel && (String(S.lastChannel.id) === String(ch.id) || (ch.variants || []).some(function (v) { return String(v.id) === String(S.lastChannel.id); }));
    var epg = epgFor(ch);
    var qs = ch.variants && ch.variants.length ? ch.variants.map(function (v) { return v.quality; }).join(" · ") : ch.quality;
    box.innerHTML =
      '<div style="display:flex;align-items:center;gap:10px"><div class="logo" style="width:46px;height:46px;border-radius:10px;background:linear-gradient(135deg,#2a2a2a,#151515);display:grid;place-items:center;color:var(--gold);font-weight:900;border:1px solid #2e2e2e">' + esc(initials(ch.name)) + '</div>' +
      '<div><div class="big">' + esc(ch.name) + ' ' + (isLast ? '<span class="pill gold">ÚLTIMO CANAL</span>' : '') + '</div><div class="muted">' + esc(catName(D.live_categories, ch.category_id)) + ' · ' + esc(qs) + ' · HLS .m3u8</div></div></div>' +
      '<div class="btn-row">' +
        '<button class="btn primary focusable" data-play-channel="' + esc(ch.id) + '" data-key="play-ch-detail">▶ Assistir agora</button>' +
        '<button class="btn focusable" data-fav-toggle="live|' + esc(ch.id) + '|' + esc(ch.name) + '" data-key="fav-ch-detail">' + (fav ? "★ Remover favorito" : "☆ Favoritar") + '</button>' +
      '</div>' +
      '<div class="muted" style="font-size:.68em">Stream via proxy seguro: ' + esc(P.apiBase + P.proxyPath + "?url=…&device_id=" + S.device.mac) + ' · Failover automático entre variantes/backups.</div>' +
      '<div style="font-size:.8em;font-weight:700;margin-top:4px">Programação (EPG)</div>' +
      '<div style="display:flex;flex-direction:column;gap:6px">' + epg.map(function (p) {
        return '<div class="epg-item ' + (p.now ? "now" : "") + '"><b>' + (p.now ? "● AGORA · " : "") + esc(p.title) + '</b><span>' + esc(p.time) + '</span></div>';
      }).join("") + '</div>' +
      '<div class="muted" style="font-size:.65em;margin-top:auto">Agrupamento ' + (S.prefs.grouping === "smart" ? "inteligente ativo" : "desativado") + ' · Último canal marcado e movido para o topo.</div>';
  }
  function playChannel(id, opts) {
    var ch = findChannel(id); if (!ch) { toast("Canal não encontrado"); return; }
    S.lastChannel = { id: String(ch.id), category_id: ch.category_id, name: ch.name };
    PM.writeJSON("pm_roku_last_channel", S.lastChannel);
    if (S.screen === "live" && !S.player) renderLive();
    PM.track("Reproduzir Canal", { "Canal": ch.name, "Categoria": catName(D.live_categories, ch.category_id), "Tipo": "Canal Ao Vivo", "Stream URL": ch.primary_url, "Formato": "HLS" });
    openPlayer({ type: "live", id: ch.id, title: ch.name, quality: ch.quality, channel: ch, category: catName(D.live_categories, ch.category_id) }, opts || {});
  }

  /* ============================ FILMES ============================ */
  function renderVod() {
    var cats = [{ id: "all", name: "Todos" }, { id: "favorites", name: "★ Favoritos" }].concat(D.vod_categories);
    var list = D.vods.filter(function (v) {
      if (S.selectedCat.vod === "favorites") return PM.isFav("vod", v.id);
      if (S.selectedCat.vod !== "all" && v.category_id !== S.selectedCat.vod) return false;
      return true;
    });
    view.className = "view"; view.innerHTML =
      '<div class="split" style="grid-template-columns:150px 1fr 250px"><div class="panel">' +
      cats.map(function (c) { return '<button class="cat-btn focusable ' + (S.selectedCat.vod === c.id ? "active" : "") + ' ' + (c.id === "favorites" ? "fav" : "") + '" data-vod-cat="' + esc(c.id) + '" data-key="vodcat-' + esc(c.id) + '"><span>' + esc(c.name) + '</span></button>'; }).join("") +
      '</div><div style="overflow:auto;padding:2px 4px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px"><h1 style="margin:0">Filmes</h1><span class="pill info">' + list.length + ' títulos · MP4/HLS</span></div>' +
      (list.length ? '<div class="grid">' + list.map(function (v, i) {
        return '<div class="card poster focusable" data-open-vod="' + esc(v.id) + '" data-info-vod="' + esc(v.id) + '" data-key="vod-' + esc(v.id) + '" style="width:auto">' +
          '<div class="thumb"><span class="init">' + esc(initials(v.title)) + '</span><span class="pill ' + qualityClass(v.quality) + '" style="position:absolute;left:8px;top:8px">' + esc(v.quality) + '</span>' +
          (PM.isFav("vod", v.id) ? '<span class="pill gold" style="position:absolute;right:8px;top:8px">★</span>' : '') + '</div>' +
          '<div class="body"><div class="title">' + esc(v.title) + '</div><div class="meta">' + esc(v.year || "—") + ' · ' + esc(catName(D.vod_categories, v.category_id)) + '</div></div></div>';
      }).join("") + '</div>' : '<div class="empty">Nenhum filme nesta categoria.</div>') +
      '</div><div class="detail-pane" id="mediaDetail"></div></div>';
    if (list[0]) renderVodDetail(list[0].id);
  }
  function renderVodDetail(id) {
    var box = document.getElementById("mediaDetail"); if (!box) return; var v = findVod(id); if (!v) return;
    var pr = S.progress["vod:" + v.id];
    box.innerHTML = '<div style="font-size:.68em;color:var(--gold);letter-spacing:1px;font-weight:800">FILME · ' + esc(v.quality) + '</div>' +
      '<div class="big">' + esc(v.title) + '</div><div class="muted">' + esc(v.year) + ' · ' + esc(catName(D.vod_categories, v.category_id)) + ' · ' + (v.stream_url.indexOf(".m3u8") >= 0 ? "HLS" : "MP4") + '</div>' +
      '<div class="muted">' + esc(v.plot) + '</div>' +
      '<div class="btn-row"><button class="btn primary focusable" data-play-vod="' + esc(v.id) + '" data-key="play-vod">' + (pr && !pr.completed ? "▶ Continuar (" + fmtTime(pr.time) + ")" : "▶ Assistir") + '</button>' +
      '<button class="btn focusable" data-fav-toggle="vod|' + esc(v.id) + '|' + esc(v.title) + '" data-key="fav-vod">' + (PM.isFav("vod", v.id) ? "★ Remover" : "☆ Favoritar") + '</button></div>' +
      '<div class="muted" style="font-size:.65em;margin-top:auto">Fontes: primária + ' + (v.backup_urls || []).length + ' backup(s) · failover automático via /proxy/stream · progresso salvo em 1s, a cada 15s, ao pausar e ao sair.</div>';
  }
  function openVod(id) {
    var v = findVod(id); if (!v) return;
    S.modal = { type: "vod", id: id };
    modalEl.classList.add("on");
    modalEl.innerHTML = '<div class="modal-card"><div style="display:flex;justify-content:space-between;gap:10px"><div><h2>' + esc(v.title) + '</h2><div class="muted" style="font-size:.75em;color:#aaa">' + esc(v.year || "—") + ' · ' + esc(catName(D.vod_categories, v.category_id)) + ' · ' + esc(v.quality) + '</div></div><span class="pill gold">FILME</span></div>' +
      '<p style="color:#c9c9c9;font-size:.82em;line-height:1.6">' + esc(v.plot) + '</p>' +
      '<div class="btn-row"><button class="btn primary focusable" data-play-vod="' + esc(v.id) + '" data-key="modal-play">▶ Assistir agora</button>' +
      '<button class="btn focusable" data-fav-toggle="vod|' + esc(v.id) + '|' + esc(v.title) + '" data-key="modal-fav">' + (PM.isFav("vod", v.id) ? "★ Remover dos favoritos" : "☆ Adicionar aos favoritos") + '</button>' +
      '<button class="btn ghost focusable" data-modal-close="1" data-key="modal-close">Fechar</button></div></div>';
    focusFirstInModal();
  }
  function focusFirstInModal() { var f = visibleFocusables()[0]; if (f) setFocus(f, true); }
  function closeModal() { if (!S.modal) return; S.modal = null; modalEl.classList.remove("on"); modalEl.innerHTML = ""; }
  function playVod(id, opts) {
    var v = findVod(id); if (!v) return;
    closeModal();
    var meta = { type: "vod", id: v.id, title: v.title, quality: v.quality, vod: v, category: catName(D.vod_categories, v.category_id), durationSec: 5400 };
    PM.track("Reproduzir Filme", { "Filme": v.title, "Categoria": meta.category, "Tipo": "Filme", "Formato": v.stream_url.indexOf(".m3u8") >= 0 ? "HLS" : "MP4", "Stream URL": v.stream_url });
    openPlayer(meta, opts || {});
  }

  /* ============================ SÉRIES ============================ */
  function renderSeries() {
    var cats = [{ id: "all", name: "Todos" }, { id: "favorites", name: "★ Favoritos" }].concat(D.series_categories);
    var list = D.series.filter(function (s) {
      if (S.selectedCat.series === "favorites") return PM.isFav("series", s.id);
      if (S.selectedCat.series !== "all" && s.category_id !== S.selectedCat.series) return false;
      return true;
    });
    view.className = "view"; view.innerHTML =
      '<div class="split" style="grid-template-columns:150px 1fr 250px"><div class="panel">' +
      cats.map(function (c) { return '<button class="cat-btn focusable ' + (S.selectedCat.series === c.id ? "active" : "") + ' ' + (c.id === "favorites" ? "fav" : "") + '" data-series-cat="' + esc(c.id) + '" data-key="sercat-' + esc(c.id) + '"><span>' + esc(c.name) + '</span></button>'; }).join("") +
      '</div><div style="overflow:auto;padding:2px 4px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px"><h1 style="margin:0">Séries</h1><span class="pill info">' + list.length + ' séries · temporadas + episódios</span></div>' +
      (list.length ? '<div class="grid">' + list.map(function (s) {
        return '<div class="card poster focusable" data-open-series="' + esc(s.id) + '" data-info-series="' + esc(s.id) + '" data-key="ser-' + esc(s.id) + '" style="width:auto">' +
          '<div class="thumb"><span class="init">' + esc(initials(s.title)) + '</span><span class="pill ' + qualityClass(s.quality) + '" style="position:absolute;left:8px;top:8px">' + esc(s.quality) + '</span>' +
          (PM.isFav("series", s.id) ? '<span class="pill gold" style="position:absolute;right:8px;top:8px">★</span>' : '') + '</div>' +
          '<div class="body"><div class="title">' + esc(s.title) + '</div><div class="meta">' + s.episodes.length + ' eps · ' + esc(catName(D.series_categories, s.category_id)) + '</div></div></div>';
      }).join("") + '</div>' : '<div class="empty">Nenhuma série nesta categoria.</div>') +
      '</div><div class="detail-pane" id="mediaDetail"></div></div>';
    if (list[0]) renderSeriesDetail(list[0].id);
  }
  function renderSeriesDetail(id) {
    var box = document.getElementById("mediaDetail"); if (!box) return; var s = findSeries(id); if (!s) return;
    var prog = S.progress["series:" + s.id];
    box.innerHTML = '<div style="font-size:.68em;color:var(--gold);letter-spacing:1px;font-weight:800">SÉRIE · ' + esc(s.quality) + '</div>' +
      '<div class="big">' + esc(s.title) + '</div><div class="muted">' + s.episodes.length + ' episódios · ' + s.seasons.length + ' temporada(s) · ' + esc(catName(D.series_categories, s.category_id)) + '</div>' +
      '<div class="muted">' + esc(s.plot) + '</div>' +
      '<div class="btn-row"><button class="btn primary focusable" data-open-series="' + esc(s.id) + '" data-key="series-detail-open">▶ Episódios</button>' +
      '<button class="btn focusable" data-fav-toggle="series|' + esc(s.id) + '|' + esc(s.title) + '" data-key="fav-ser">' + (PM.isFav("series", s.id) ? "★ Remover" : "☆ Favoritar") + '</button></div>' +
      (prog && !prog.completed ? '<div class="muted" style="font-size:.68em">Continuar: ' + fmtTime(prog.time) + ' de ' + fmtTime(prog.duration) + '</div>' : '') +
      '<div class="muted" style="font-size:.65em;margin-top:auto">Episódios em HLS/MP4 via proxy · progresso por episódio (série/temporada/episódio).</div>';
  }
  function openSeries(id) {
    var s = findSeries(id); if (!s) return;
    S.modal = { type: "series", id: id, season: s.seasons[0] };
    renderSeriesModal();
  }
  function renderSeriesModal() {
    var s = findSeries(S.modal.id); if (!s) return;
    var eps = s.episodes.filter(function (e) { return String(e.season) === String(S.modal.season); });
    modalEl.classList.add("on");
    modalEl.innerHTML = '<div class="modal-card"><div style="display:flex;justify-content:space-between;gap:10px"><div><h2>' + esc(s.title) + '</h2><div style="font-size:.75em;color:#aaa">' + esc(s.plot) + '</div></div><span class="pill gold">SÉRIE · ' + esc(s.quality) + '</span></div>' +
      '<div class="btn-row" style="margin:10px 0 8px">' + s.seasons.map(function (sn) {
        return '<button class="btn focusable ' + (String(sn) === String(S.modal.season) ? "primary" : "") + '" data-season="' + esc(sn) + '" data-key="season-' + esc(sn) + '">Temporada ' + esc(sn) + '</button>';
      }).join("") +
      '<button class="btn focusable ' + (PM.isFav("series", s.id) ? "" : "primary") + '" data-fav-toggle="series|' + esc(s.id) + '|' + esc(s.title) + '" data-key="modal-fav-series">' + (PM.isFav("series", s.id) ? "★ Remover favorito" : "☆ Favoritar série") + '</button>' +
      '<button class="btn ghost focusable" data-modal-close="1" data-key="modal-close-series">Fechar</button></div>' +
      '<div style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow:auto">' + eps.map(function (e) {
        var pr = S.progress["ep:" + s.id + ":" + e.season + ":" + e.episode_num];
        var pct = pr && pr.duration ? Math.round(Math.min(100, pr.time / pr.duration * 100)) : 0;
        return '<button class="ch-item focusable" data-play-episode="' + esc(s.id) + '|' + esc(e.id) + '" data-key="ep-' + esc(e.id) + '" style="width:100%">' +
          '<span class="logo">' + esc(e.episode_num) + '</span><span style="flex:1;min-width:0"><span class="nm">T' + esc(e.season) + 'E' + esc(e.episode_num) + ' · ' + esc(e.title) + '</span><span class="epgline">' + esc(e.duration || "") + (pr ? ' · ' + fmtTime(pr.time) + (pr.completed ? ' · assistido' : ' · ' + pct + '%') : '') + '</span></span>' +
          '<span class="pill ' + (pr && pr.completed ? "ok" : "gold") + '">' + (pr && pr.completed ? "✓" : "▶") + '</span></button>';
      }).join("") + '</div></div>';
    var f = visibleFocusables()[0]; if (f) setFocus(f, true);
  }
  function playEpisode(seriesId, epId, opts) {
    var fe = findEpisode(seriesId, epId); if (!fe) return;
    closeModal();
    var s = fe.series, e = fe.ep;
    var meta = { type: "episode", id: e.id, series_id: s.id, season: e.season, episode_num: e.episode_num, title: s.title + " · T" + e.season + "E" + e.episode_num + " · " + e.title, quality: s.quality, episode: e, series: s, category: catName(D.series_categories, s.category_id), durationSec: durSecOf(e.duration) || 2700 };
    PM.track("Reproduzir Série", { "Série": s.title, "Episódio": "T" + e.season + "E" + e.episode_num + " " + e.title, "Temporada": e.season, "Número do Episódio": e.episode_num, "Categoria": meta.category, "Tipo": "Episódio", "Formato": e.stream_url.indexOf(".m3u8") >= 0 ? "HLS" : "MP4", "Stream URL": e.stream_url });
    openPlayer(meta, opts || {});
  }

  /* ============================ ESPORTES ============================ */
  function renderSports() {
    view.className = "view"; view.innerHTML = '<h1>Esportes · Jogos do Dia</h1><div class="sub">APIFut integrado · selecionar um jogo abre o canal correspondente em 1 clique</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' + D.games.map(function (g, i) {
        var ch = g.channel_id ? findChannel(g.channel_id) : null;
        return '<button class="box focusable" data-play-game="' + esc(g.id) + '" data-key="game-' + i + '" style="text-align:left;cursor:pointer;color:#fff">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><span class="pill ' + (g.status === "AO VIVO" ? "danger" : "gold") + '">' + (g.status === "AO VIVO" ? "● AO VIVO" : esc(g.status)) + '</span><span style="font-size:.72em;color:#aaa">' + esc(g.time) + '</span></div>' +
          '<div style="font-size:1.05em;font-weight:800">' + esc(g.home) + ' <span style="color:var(--gold)">x</span> ' + esc(g.away) + '</div>' +
          '<div style="font-size:.7em;color:#aaa;margin-top:3px">' + esc(g.competition) + ' · ' + (ch ? 'Canal: ' + esc(ch.name) : 'Sem canal vinculado') + '</div></button>';
      }).join("") + '</div>';
  }

  /* ============================ FAVORITOS / HISTÓRICO ============================ */
  function renderFavorites() {
    var favs = Object.keys(S.favs).map(function (k) { return S.favs[k]; });
    var chs = favs.filter(function (f) { return f.type === "live"; }).map(function (f) { return findChannel(f.id); }).filter(Boolean);
    var vods = favs.filter(function (f) { return f.type === "vod"; }).map(function (f) { return findVod(f.id); }).filter(Boolean);
    var sers = favs.filter(function (f) { return f.type === "series"; }).map(function (f) { return findSeries(f.id); }).filter(Boolean);
    var html = '<h1>Favoritos</h1><div class="sub">Sincronizado por <b>usuário + DNS</b> via <code>/api/app/favorites</code> → Painel Unificado <code>/api/v2/favorites</code></div>';
    if (!favs.length) html += '<div class="empty">Você ainda não tem favoritos. Pressione ★ Favoritar em canais, filmes ou séries.</div>';
    if (chs.length) html += '<div class="sec-head"><h2>Canais</h2><span>' + chs.length + ' itens</span></div><div class="row">' + chs.map(function (c, i) {
      return cardHtml({ title: c.name, quality: c.quality }, { attrs: 'data-play-channel="' + esc(c.id) + '"', key: "favc-" + i, meta: catName(D.live_categories, c.category_id) });
    }).join("") + '</div>';
    if (vods.length) html += '<div class="sec-head"><h2>Filmes</h2><span>' + vods.length + ' itens</span></div><div class="row">' + vods.map(function (v, i) {
      return cardHtml({ title: v.title, quality: v.quality }, { cls: "poster", attrs: 'data-open-vod="' + esc(v.id) + '"', key: "favv-" + i, meta: v.year + " · " + catName(D.vod_categories, v.category_id) });
    }).join("") + '</div>';
    if (sers.length) html += '<div class="sec-head"><h2>Séries</h2><span>' + sers.length + ' itens</span></div><div class="row">' + sers.map(function (s, i) {
      return cardHtml({ title: s.title, quality: s.quality }, { cls: "poster", attrs: 'data-open-series="' + esc(s.id) + '"', key: "favs-" + i, meta: s.episodes.length + " episódios" });
    }).join("") + '</div>';
    if (favs.length) html += '<div class="sec-head"><h2>Gerenciar</h2><span></span></div><div class="btn-row"><button class="btn danger focusable" data-click="clear-favs" data-key="clear-favs">Remover todos os favoritos</button></div>';
    view.className = "view"; view.innerHTML = html;
  }
  function renderHistory() {
    var items = progressItems();
    var html = '<h1>Histórico & Continuar assistindo</h1><div class="sub">Histórico local + progresso salvo no Painel Unificado (1s após abrir, a cada 15s, ao pausar e ao sair)</div>';
    if (!items.length) html += '<div class="empty">Nenhum item reproduzido ainda.</div>';
    else {
      html += '<div style="display:flex;flex-direction:column;gap:6px">' + items.map(function (m, i) {
        var p = m.progress; var pct = p && p.duration ? Math.round(Math.min(100, p.time / p.duration * 100)) : 0;
        return '<button class="ch-item focusable" data-resume-idx="' + i + '" data-key="hist-' + i + '" style="width:100%">' +
          '<span class="logo">' + (m.type === "live" ? "TV" : esc(initials(m.title))) + '</span>' +
          '<span style="flex:1;min-width:0"><span class="nm">' + esc(m.title) + '</span>' +
          '<div class="progress-track" style="max-width:420px"><div class="progress-fill" style="width:' + (m.type === "live" ? 100 : pct) + '%"></div></div>' +
          '<span class="epgline">' + (m.type === "live" ? "Canal ao vivo" : (p ? "Parou em " + fmtTime(p.time) + (p.duration ? " de " + fmtTime(p.duration) : "") + " · " + pct + "%" : "Ainda não iniciado")) + '</span></span>' +
          '<span class="pill ' + (m.type === "live" ? "danger" : "gold") + '">' + (m.type === "live" ? "AO VIVO" : "▶ Continuar") + '</span></button>';
      }).join("") + '</div>' +
      '<div class="sec-head"><h2>Gerenciar</h2><span></span></div><div class="btn-row"><button class="btn danger focusable" data-click="clear-history" data-key="clear-history">Limpar histórico e progresso local</button>' +
      '<button class="btn focusable" data-click="sync-history" data-key="sync-history">Sincronizar com Painel (simulado)</button></div>';
    }
    view.className = "view"; view.innerHTML = html;
  }
  function resumeByIdx(idx) {
    var items = progressItems(); var m = items[idx]; if (!m) return;
    if (m.type === "live") playChannel(m.id);
    else if (m.type === "vod") playVod(m.id, { resume: true });
    else if (m.type === "episode") playEpisode(m.series_id, m.id, { resume: true });
    else if (m.type === "series") openSeries(m.id);
  }

  /* ============================ BUSCA ============================ */
  function renderSearch() {
    view.className = "view"; view.innerHTML = '<h1>Buscar</h1><div class="sub">Busca local em canais, filmes e séries carregados do backend</div>' +
      '<div class="search-box"><span>🔎</span><input id="searchInput" class="focusable" data-key="search-input" type="text" placeholder="Digite o nome do canal, filme ou série…" value="' + esc(S.searchQuery) + '" autocomplete="off" /></div>' +
      '<div id="searchResults"></div>';
    var inp = document.getElementById("searchInput");
    inp.addEventListener("input", function () { S.searchQuery = inp.value; renderSearchResults(); });
    renderSearchResults();
  }
  function renderSearchResults() {
    var box = document.getElementById("searchResults"); if (!box) return;
    var q = S.searchQuery.trim().toLowerCase();
    if (!q) { box.innerHTML = '<div class="empty">Digite para buscar. Ex.: "globo", "ação", "família".</div>'; return; }
    var chs = D.channels.filter(function (c) { return c.name.toLowerCase().indexOf(q) >= 0; });
    var vods = D.vods.filter(function (v) { return v.title.toLowerCase().indexOf(q) >= 0 || (v.plot || "").toLowerCase().indexOf(q) >= 0; });
    var sers = D.series.filter(function (s) { return s.title.toLowerCase().indexOf(q) >= 0 || (s.plot || "").toLowerCase().indexOf(q) >= 0; });
    var html = '';
    if (chs.length) html += '<div class="sec-head"><h2>Canais</h2><span>' + chs.length + ' resultados</span></div><div class="ch-list">' + chs.map(function (c, i) {
      return '<button class="ch-item focusable" data-play-channel="' + esc(c.id) + '" data-key="srch-ch-' + i + '"><span class="logo">' + esc(initials(c.name)) + '</span><span class="nm">' + esc(c.name) + '</span><span class="pill ' + qualityClass(c.quality) + '">' + esc(c.quality) + '</span></button>';
    }).join("") + '</div>';
    if (vods.length) html += '<div class="sec-head"><h2>Filmes</h2><span>' + vods.length + ' resultados</span></div><div class="row">' + vods.map(function (v, i) {
      return cardHtml({ title: v.title, quality: v.quality }, { cls: "poster", attrs: 'data-open-vod="' + esc(v.id) + '"', key: "srch-v-" + i, meta: v.year + " · " + catName(D.vod_categories, v.category_id) });
    }).join("") + '</div>';
    if (sers.length) html += '<div class="sec-head"><h2>Séries</h2><span>' + sers.length + ' resultados</span></div><div class="row">' + sers.map(function (s, i) {
      return cardHtml({ title: s.title, quality: s.quality }, { cls: "poster", attrs: 'data-open-series="' + esc(s.id) + '"', key: "srch-s-" + i, meta: s.episodes.length + " episódios" });
    }).join("") + '</div>';
    box.innerHTML = html || '<div class="empty">Nada encontrado para "' + esc(S.searchQuery) + '".</div>';
  }
  function handleSearchEnter() {
    var list = visibleFocusables().filter(function (e) { return e.id !== "searchInput"; });
    if (list.length) setFocus(list[0], true);
  }

  /* ============================ CONFIGURAÇÕES ============================ */
  function renderSettings() {
    var tel = S.telemetry.slice(0, 7).map(function (e) { return '<div class="kv"><span>' + esc(e.event) + '</span><b style="color:#9a9a9a;font-weight:500">' + esc(e.ts.slice(11, 19)) + '</b></div>'; }).join("") || '<div class="kv"><span>Nenhum evento ainda</span><b>—</b></div>';
    var syncs = S.syncLog.slice(0, 5).map(function (s) { return '<div class="kv"><span style="font-size:.9em;color:#9a9a9a">' + esc(s) + '</span></div>'; }).join("") || '<div class="kv"><span style="color:#9a9a9a">Nenhuma sincronização ainda</span></div>';
    view.className = "view"; view.innerHTML = '<h1>Configurações & Diagnóstico</h1><div class="sub">Identidade persistente do aparelho, backend, preferências de reprodução e telemetria Aptabase</div>' +
      '<div class="settings-grid">' +
        '<div style="display:flex;flex-direction:column;gap:10px">' +
          '<div class="box"><h3>Identidade do aparelho (MAC fixo)</h3><div class="mac-big" id="setMac">' + esc(S.device.mac) + '</div>' +
            '<div class="kv"><span>Fonte</span><b>GetChannelClientId() → hash determinístico</b></div>' +
            '<div class="kv"><span>Channel Client ID</span><b>' + esc(S.device.channelClientId) + '</b></div>' +
            '<div class="kv"><span>Bit locally-administered</span><b>0x02 (unicast local)</b></div>' +
            '<div class="kv"><span>Persistência</span><b>Não muda ao trocar Wi-Fi nem reinstalar o canal</b></div>' +
            '<div class="btn-row" style="margin-top:8px"><button class="btn focusable" data-click="switch-wifi" data-key="set-wifi">📶 Trocar Wi-Fi (mantém MAC)</button>' +
            '<button class="btn focusable" data-click="reinstall-app" data-key="set-reinstall">📦 Simular reinstalação (mantém MAC)</button>' +
            '<button class="btn focusable" data-click="new-device" data-key="set-new">📺 Simular novo aparelho (novo MAC)</button></div></div>' +
          '<div class="box"><h3>Conta & Backend</h3>' +
            '<div class="kv"><span>Usuário</span><b>@' + esc(D.account.username) + '</b></div>' +
            '<div class="kv"><span>Status no Gestor</span><b style="color:#39d98a">' + esc(D.account.status) + '</b></div>' +
            '<div class="kv"><span>Validade</span><b>' + esc(D.account.expires_at) + '</b></div>' +
            '<div class="kv"><span>API do app</span><b>' + esc(P.apiBase) + '</b></div>' +
            '<div class="kv"><span>Painel Unificado</span><b>' + esc(P.painelUrl) + '</b></div>' +
            '<div class="kv"><span>Pacote / Versão</span><b>' + esc(P.packageName) + ' · v' + esc(P.version) + ' (build ' + P.build + ')</b></div>' +
            '<div class="kv"><span>User-Agent enviado</span><b>' + esc(P.userAgent) + '</b></div>' +
            '<div class="btn-row" style="margin-top:8px"><button class="btn focusable" data-click="go-activation" data-key="set-act">Ver tela de ativação</button>' +
            '<button class="btn focusable" data-click="reload" data-key="set-reload">↻ Recarregar dados</button>' +
            '<button class="btn danger focusable" data-click="clear-all" data-key="set-clear">Limpar dados locais</button></div></div>' +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:10px">' +
          '<div class="box"><h3>Aparelho e conexão</h3>' +
            '<div class="kv"><span>Modelo</span><b>' + esc(S.device.model) + '</b></div>' +
            '<div class="kv"><span>Sistema</span><b>' + esc(S.device.os) + '</b></div>' +
            '<div class="kv"><span>Tela</span><b>' + esc(S.device.display) + '</b></div>' +
            '<div class="kv"><span>Conexão</span><b>' + esc(S.device.connection.type) + ' · ' + esc(S.device.connection.ssid) + '</b></div>' +
            '<div class="kv"><span>IP / Gateway</span><b>' + esc(S.device.connection.ip) + ' / ' + esc(S.device.connection.gateway) + '</b></div>' +
            '<div class="kv"><span>Locale / País</span><b>' + esc(S.device.locale) + ' / ' + esc(S.device.country) + '</b></div></div>' +
          '<div class="box"><h3>Preferências</h3>' +
            '<div class="kv"><span>Agrupamento de canais</span><b>' + (S.prefs.grouping === "smart" ? "Inteligente (ativo)" : "Desativado") + '</b></div>' +
            '<div class="kv"><span>Qualidade preferida</span><b>' + esc(S.prefs.quality === "auto" ? "Automática" : S.prefs.quality) + '</b></div>' +
            '<div class="kv"><span>Failover automático</span><b>' + (S.prefs.failover === "on" ? "Ativo" : "Desativado") + '</b></div>' +
            '<div class="btn-row" style="margin-top:8px"><button class="btn focusable" data-click="toggle-grouping" data-key="pref-group">Alternar agrupamento</button>' +
            '<button class="btn focusable" data-click="toggle-failover" data-key="pref-fail">Alternar failover</button></div></div>' +
          '<div class="box"><h3>Telemetria Aptabase · ' + esc(P.aptabaseApp) + '</h3>' +
            '<div class="kv"><span>Endpoint</span><b>' + esc(P.aptabaseEndpoint) + '</b></div>' + tel +
            '<div style="font-size:.62em;color:#777;margin-top:6px">Eventos enviados via <code>POST /api/telemetry/device</code> com modelo, SO, conexão, MAC, usuário/DNS e status bloqueado/expirado.</div></div>' +
          '<div class="box"><h3>Sincronização Favoritos/Progresso</h3>' + syncs + '</div>' +
        '</div>' +
      '</div>';
  }

  /* ============================ MODAL / DETALHES ============================ */
  function updateDetailFromFocus(el) {
    if (!el) return;
    var chId = el.getAttribute("data-info-channel"); if (chId) renderChannelDetail(chId);
    var vId = el.getAttribute("data-info-vod"); if (vId) renderVodDetail(vId);
    var sId = el.getAttribute("data-info-series"); if (sId) renderSeriesDetail(sId);
  }

  /* ============================ PLAYER ============================ */
  var playerTimer = null;
  function openPlayer(meta, opts) {
    opts = opts || {};
    closeModal();
    var live = meta.type === "live";
    var dur = live ? 0 : (meta.durationSec || 5400);
    var saved = !live ? S.progress[PM.progressKey(meta)] : null;
    var startPos = 0;
    if (!live) {
      if (opts.resume && saved && saved.time > 5 && !saved.completed) startPos = Math.min(saved.time, Math.max(0, dur - 8));
      else startPos = 0;
      if (opts.resume && saved && saved.completed) startPos = 0;
    }
    var baseQ = String(meta.quality || "HD").toUpperCase();
    var baseBitrate = (baseQ.indexOf("4K") >= 0) ? 18 : (baseQ.indexOf("FHD") >= 0 || baseQ.indexOf("1080") >= 0) ? 9.5 : (baseQ.indexOf("HD") >= 0 || baseQ.indexOf("720") >= 0) ? 4.8 : 1.9;
    S.player = {
      meta: meta, live: live, playing: true, ended: false, position: startPos, duration: dur, startPos: startPos,
      baseBitrate: baseBitrate, bitrate: baseBitrate, measured: baseBitrate * 0.94, bufferPct: 82, underruns: 0,
      samplesQ: [], samplesT: [], tickCount: 0, openedAt: Date.now(), savedOnce: false, stalled: false, textHidden: false,
      rawUrl: (meta.channel && meta.channel.primary_url) || (meta.vod && meta.vod.stream_url) || (meta.episode && meta.episode.stream_url) || "",
      streamFormat: live ? "HLS" : (((meta.vod && meta.vod.stream_url) || (meta.episode && meta.episode.stream_url) || "").indexOf(".m3u8") >= 0 ? "HLS" : "MP4")
    };
    playerEl.classList.add("on");
    document.getElementById("pLive").style.display = live ? "flex" : "none";
    document.getElementById("pTitle").textContent = meta.title;
    document.getElementById("pOsdTitle").textContent = meta.title;
    document.getElementById("pOsdSub").textContent = (live ? "Canal ao vivo · " : (meta.type === "episode" ? "Série · " : "Filme · ")) + (meta.category || "") + " · " + (S.player.streamFormat === "HLS" ? "HLS (.m3u8)" : "MP4") + " via /proxy/stream";
    document.getElementById("pQualityPill").textContent = meta.quality || "AUTO";
    document.getElementById("pMode").textContent = S.player.streamFormat === "HLS" ? "HLS · .m3u8" : "MP4 · VOD";
    document.getElementById("pConn").textContent = "Proxy PlayMax";
    document.getElementById("sRes").textContent = (baseQ.indexOf("FHD") >= 0 ? "1920×1080" : baseQ.indexOf("4K") >= 0 ? "3840×2160" : baseQ.indexOf("HD") >= 0 ? "1280×720" : "854×480");
    document.getElementById("sCodec").textContent = "H.264 / AAC";
    // 1s: histórico + salvamento inicial do progresso (regra: salvar ao abrir em 1s)
    PM.pushHistory(meta);
    setTimeout(function () {
      if (!S.player || S.player.meta !== meta) return;
      var p = S.player; p.savedOnce = true;
      if (!p.live) { PM.saveProgress(meta, Math.max(1, p.position || 1), p.duration, true, false); }
      else PM.syncProgress(meta, 1, 0, false);
    }, 1000);
    if (live) PM.saveTicker && 0; // noop
    // amostras iniciais para o gráfico não nascer vazio
    for (var i = 0; i < 24; i++) {
      S.player.samplesQ.push(baseBitrate * (0.9 + Math.random() * 0.15));
      S.player.samplesT.push(baseBitrate * (0.86 + Math.random() * 0.16));
    }
    updatePlayerHud();
    clearInterval(playerTimer);
    playerTimer = setInterval(playerTick, 1000);
    renderTicker();
  }
  function playerTick() {
    var p = S.player; if (!p) return;
    p.tickCount++;
    if (p.playing && !p.ended) {
      if (p.live) p.position += 1; else { p.position += 1; if (p.duration > 0 && p.position >= p.duration) { p.position = p.duration; p.ended = true; p.playing = false; onPlayerCompleted(); } }
    }
    // Simulação realista de bitrate/tráfego/buffer com base no streamInfo do Video node (streamBitrate/measuredBitrate/isUnderrun)
    var target = p.baseBitrate;
    var wave = Math.sin(p.tickCount / 5) * 0.07 + (Math.random() - 0.5) * 0.12;
    var spike = (Math.random() < 0.02) ? -0.28 : 0;
    p.bitrate = Math.max(0.35, target * (1 + wave + spike));
    p.measured = Math.max(0.3, p.bitrate * (0.9 + Math.random() * 0.14));
    var wasStalled = p.stalled;
    p.stalled = (p.tickCount % 47 === 0) || p.bitrate < target * 0.72;
    if (p.stalled) { p.bufferPct = Math.max(18, p.bufferPct - 9 - Math.random() * 5); if (!wasStalled) { p.underruns++; PM.track("Instabilidade no Canal", { "Mídia": p.meta.title, "Bitrate Medido (kbps)": Math.round(p.measured * 1000), "Tipo": "Buffer/Underrun" }); } }
    else p.bufferPct = Math.min(98, p.bufferPct + 2 + Math.random() * 2.4);
    p.samplesQ.push(p.bitrate); p.samplesT.push(p.measured);
    if (p.samplesQ.length > 32) p.samplesQ.shift();
    if (p.samplesT.length > 32) p.samplesT.shift();
    // Salva progresso a cada 15s (e ao pausar/sair)
    if (!p.live && p.tickCount % 15 === 0 && !p.ended) PM.saveProgress(p.meta, p.position, p.duration, true, false);
    if (p.tickCount % 15 === 0) {
      PM.track("Qualidade de Streaming", {
        "Mídia": p.meta.title, "Tipo": p.meta.type === "live" ? "Canal" : (p.meta.type === "vod" ? "Filme" : "Série"),
        "Bitrate (kbps)": Math.round(p.bitrate * 1000), "Bitrate Medido (kbps)": Math.round(p.measured * 1000),
        "Buffer (ms)": Math.round(p.bufferPct * 100), "Estado do Player": p.stalled ? "buffering" : "playing",
        "Formato": p.streamFormat, "Underruns": p.underruns
      });
    }
    updatePlayerHud();
  }
  function updatePlayerHud() {
    var p = S.player; if (!p) return;
    var state = p.ended ? "Encerrado" : (p.playing ? (p.stalled ? "Bufferizando…" : (p.live ? "AO VIVO" : "Reproduzindo")) : "Pausado");
    document.getElementById("pState").textContent = state + (p.streamFormat === "HLS" ? " · HLS" : " · MP4");
    document.getElementById("pStateChip").textContent = state;
    document.getElementById("qNow").textContent = p.bitrate.toFixed(1) + " Mbps";
    document.getElementById("tNow").textContent = p.measured.toFixed(1) + " Mbps";
    document.getElementById("sBitrate").textContent = Math.round(p.bitrate * 1000) + " kbps";
    document.getElementById("sBuffer").textContent = Math.round(p.bufferPct) + "%";
    document.getElementById("sUnder").textContent = String(p.underruns);
    document.getElementById("sLatency").textContent = (p.live ? (2.1 + Math.random() * 0.7).toFixed(1) + "s" : "—");
    if (p.live) document.getElementById("pTime").textContent = "AO VIVO · " + fmtTime(p.position);
    else document.getElementById("pTime").textContent = fmtTime(p.position) + " / " + fmtTime(p.duration);
    var pct = p.live ? 100 : (p.duration ? Math.min(100, p.position / p.duration * 100) : 0);
    document.getElementById("pProgress").style.width = pct + "%";
    drawChart("chartQuality", p.samplesQ, "#e5a00d", "#c48800");
    drawChart("chartTraffic", p.samplesT, "#4db8ff", "#1c6fa8");
  }
  function drawChart(canvasId, data, colorA, colorB) {
    var c = document.getElementById(canvasId); if (!c) return;
    var ctx = c.getContext("2d"); var W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255,255,255,.08)"; ctx.lineWidth = 1;
    for (var g = 1; g <= 3; g++) { var gy = H * g / 4; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
    if (!data.length) return;
    var max = Math.max.apply(null, data.concat([1])); max = max * 1.15;
    var n = data.length; var step = W / Math.max(1, n - 1);
    function px(i) { return i * step; } function py(v) { return H - (v / max) * (H - 8) - 2; }
    ctx.beginPath(); ctx.moveTo(0, H);
    for (var i = 0; i < n; i++) ctx.lineTo(px(i), py(data[i]));
    ctx.lineTo(px(n - 1), H); ctx.closePath();
    var grad = ctx.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, colorA + "66"); grad.addColorStop(1, colorA + "05");
    ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath();
    for (var j = 0; j < n; j++) { if (j === 0) ctx.moveTo(px(j), py(data[j])); else ctx.lineTo(px(j), py(data[j])); }
    ctx.strokeStyle = colorA; ctx.lineWidth = 2.4; ctx.lineJoin = "round"; ctx.stroke();
    var lx = px(n - 1), ly = py(data[n - 1]);
    ctx.beginPath(); ctx.arc(lx, ly, 4, 0, Math.PI * 2); ctx.fillStyle = colorB; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
    // rótulo de escala
    ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.font = "16px Segoe UI, Arial"; ctx.fillText(max.toFixed(1), 4, 16);
  }
  function onPlayerCompleted() {
    var p = S.player; if (!p) return;
    if (!p.live) { PM.saveProgress(p.meta, p.duration, p.duration, true, true); }
    document.getElementById("pState").textContent = "Encerrado · voltando…";
    setTimeout(function () { if (S.player && S.player.ended) closePlayer("finished"); }, 1400);
  }
  function togglePlay() {
    var p = S.player; if (!p) return;
    if (p.ended) { p.ended = false; p.position = 0; p.playing = true; }
    else p.playing = !p.playing;
    if (!p.playing) { if (!p.live) PM.saveProgress(p.meta, p.position, p.duration, true, false); else PM.syncProgress(p.meta, Math.max(1, p.position), 0, false); PM.setTicker("Pausado · progresso salvo em " + fmtTime(p.position)); }
    updatePlayerHud();
  }
  function seekBy(delta) {
    var p = S.player; if (!p || p.live) { toast(p && p.live ? "Canal ao vivo não permite seek" : "Nenhum player ativo"); return; }
    p.position = Math.max(0, Math.min(p.duration || 0, p.position + delta));
    if (p.ended && p.position < p.duration) p.ended = false;
    PM.saveProgress(p.meta, p.position, p.duration, true, false);
    updatePlayerHud();
  }
  function closePlayer(reason) {
    var p = S.player; if (!p) return;
    if (!p.live && !p.ended) PM.saveProgress(p.meta, Math.max(1, p.position), p.duration, true, false);
    if (p.ended) PM.saveProgress(p.meta, p.duration, p.duration, true, true);
    clearInterval(playerTimer); playerTimer = null;
    S.player = null; playerEl.classList.remove("on");
    if (reason === "home") navigate("home", { homeTop: true });
    else {
      renderScreen();
      if (S.screen === "live") { var f = document.querySelector('[data-info-channel].focusable'); }
      focusFirst();
    }
  }

  /* ============================ EVENTOS / REMOTE ============================ */
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-nav],[data-click],[data-live-cat],[data-vod-cat],[data-series-cat],[data-play-channel],[data-open-vod],[data-open-series],[data-play-vod],[data-play-episode],[data-play-game],[data-fav-toggle],[data-resume-idx],[data-season],[data-modal-close],[data-play-media]");
    if (!t) return;
    if (t.hasAttribute("data-nav")) { navigate(t.getAttribute("data-nav")); if (t.getAttribute("data-nav") === "home") S.screenHistory = []; return; }
    if (t.hasAttribute("data-click")) { handleAction(t.getAttribute("data-click")); return; }
    if (t.hasAttribute("data-live-cat")) { S.selectedCat.live = t.getAttribute("data-live-cat"); renderLive(); focusFirst(); return; }
    if (t.hasAttribute("data-vod-cat")) { S.selectedCat.vod = t.getAttribute("data-vod-cat"); renderVod(); focusFirst(); return; }
    if (t.hasAttribute("data-series-cat")) { S.selectedCat.series = t.getAttribute("data-series-cat"); renderSeries(); focusFirst(); return; }
    if (t.hasAttribute("data-play-channel")) { playChannel(t.getAttribute("data-play-channel")); return; }
    if (t.hasAttribute("data-open-vod")) { openVod(t.getAttribute("data-open-vod")); return; }
    if (t.hasAttribute("data-open-series")) { openSeries(t.getAttribute("data-open-series")); return; }
    if (t.hasAttribute("data-play-vod")) { playVod(t.getAttribute("data-play-vod"), { resume: false }); return; }
    if (t.hasAttribute("data-play-episode")) { var parts = t.getAttribute("data-play-episode").split("|"); playEpisode(parts[0], parts[1], { resume: false }); return; }
    if (t.hasAttribute("data-play-game")) { var g = D.games.filter(function (x) { return x.id === t.getAttribute("data-play-game"); })[0]; if (g && g.channel_id) playChannel(g.channel_id); else toast("Jogo sem canal vinculado"); return; }
    if (t.hasAttribute("data-fav-toggle")) { var p = t.getAttribute("data-fav-toggle").split("|"); var added = PM.toggleFavorite(p[0], p[1], p[2]); toast(added ? "★ Adicionado aos favoritos" : "Removido dos favoritos"); renderScreen(); if (S.modal) { if (S.modal.type === "vod") openVod(S.modal.id); else if (S.modal.type === "series") { S.modal = { type: "series", id: S.modal.id, season: S.modal.season }; renderSeriesModal(); } } return; }
    if (t.hasAttribute("data-resume-idx")) { resumeByIdx(parseInt(t.getAttribute("data-resume-idx"), 10)); return; }
    if (t.hasAttribute("data-season")) { S.modal.season = t.getAttribute("data-season"); renderSeriesModal(); return; }
    if (t.hasAttribute("data-modal-close")) { closeModal(); focusFirst(); return; }
  });
  document.addEventListener("focusin", function (ev) { var el = ev.target; if (el && el.classList && el.classList.contains("focusable")) updateDetailFromFocus(el); });
  document.addEventListener("input", function (ev) { if (ev.target && ev.target.id === "searchInput") { S.searchQuery = ev.target.value; renderSearchResults(); } });

  function handleAction(a) {
    if (a === "act-approve" || a === "act-blocked" || a === "act-expired") { activationAction(a); return; }
    if (a === "switch-wifi") {
      var types = ["WiFi", "Wired", "WiFi 5GHz", "WiFi 2.4GHz"];
      var ssids = ["Casa_Ricard_5G", "Casa_Ricard_2.4G", "Roteador_Sala", "Vizinho_Visitante", "Hotspot_Celular"];
      var w = S.device.connection;
      w.type = types[Math.floor(Math.random() * types.length)];
      w.ssid = ssids[Math.floor(Math.random() * ssids.length)];
      w.ip = "192.168." + (Math.floor(Math.random() * 5)) + "." + (20 + Math.floor(Math.random() * 180));
      S.device.connection = w;
      PM.writeJSON("pm_roku_wifi", w);
      toast("Wi-Fi alterado para " + w.ssid + " · MAC continua " + S.device.mac);
      renderChrome(); renderSettings(); focusFirst();
      PM.track("Abertura do Aplicativo", { "Conexão": w.type + " · " + w.ssid, "Evento": "Troca de Wi-Fi", "MAC preservado": S.device.mac });
      return;
    }
    if (a === "reinstall-app") {
      PM.resetLocalData();
      toast("Canal reinstalado · MAC " + S.device.mac + " permaneceu o mesmo");
      renderSettings(); focusFirst();
      PM.track("Abertura do Aplicativo", { "Evento": "Reinstalação do canal", "MAC preservado": S.device.mac });
      return;
    }
    if (a === "new-device") {
      var newId = "roku-" + PM.randomHex(12);
      localStorage.setItem("pm_roku_client_id", newId);
      var ident = PM.ensureIdentity();
      S.identity = ident; S.device = PM.makeDevice(ident);
      S.authenticated = false; PM.writeJSON("pm_roku_authenticated", false);
      toast("Novo aparelho simulado · novo MAC " + S.device.mac);
      renderScreen(); focusFirst();
      return;
    }
    if (a === "go-activation") { S.authenticated = false; PM.writeJSON("pm_roku_authenticated", false); renderScreen(); focusFirst(); return; }
    if (a === "reload") { toast("Dados e catálogos recarregados de " + P.apiBase); PM.track("Abertura do Aplicativo", { "Evento": "Recarregar dados" }); renderScreen(); focusFirst(); return; }
    if (a === "clear-all") { PM.resetLocalData(); toast("Favoritos, histórico e progresso local removidos"); renderScreen(); focusFirst(); return; }
    if (a === "toggle-grouping") { S.prefs.grouping = S.prefs.grouping === "smart" ? "off" : "smart"; PM.writeJSON("pm_roku_prefs", S.prefs); renderSettings(); focusFirst(); return; }
    if (a === "toggle-failover") { S.prefs.failover = S.prefs.failover === "on" ? "off" : "on"; PM.writeJSON("pm_roku_prefs", S.prefs); renderSettings(); focusFirst(); return; }
    if (a === "clear-favs") { S.favs = {}; PM.writeJSON("pm_roku_favs", S.favs); renderFavorites(); focusFirst(); return; }
    if (a === "clear-history") { S.history = []; S.progress = {}; PM.writeJSON("pm_roku_history", []); PM.writeJSON("pm_roku_progress", {}); renderHistory(); focusFirst(); return; }
    if (a === "sync-history") { PM.setTicker("GET /api/app/favorites e /api/app/progress → Painel Unificado (simulado)"); toast("Favoritos e histórico sincronizados com o Painel"); return; }
  }

  var Remote = {
    press: function (action) {
      if (!S.authenticated) {
        if (action === "down" || action === "up" || action === "left" || action === "right") moveFocus(action);
        else if (action === "ok") activateFocus();
        else if (action === "back") toast("Aguardando liberação no Painel Unificado");
        return;
      }
      if (S.player) {
        var p = S.player;
        if (action === "ok" || action === "play") togglePlay();
        else if (action === "back") closePlayer("back");
        else if (action === "home") closePlayer("home");
        else if (action === "left" || action === "rew") seekBy(-10);
        else if (action === "right" || action === "ff") seekBy(10);
        else if (action === "info" || action === "up" || action === "down") { p.textHidden = !p.textHidden; document.querySelector(".hud").style.opacity = p.textHidden ? "0" : "1"; document.querySelector(".controls").style.opacity = p.textHidden ? "0" : "1"; }
        return;
      }
      if (S.modal) {
        if (action === "back") { closeModal(); focusFirst(); return; }
        if (action === "ok") { activateFocus(); return; }
        if (action === "left" || action === "right" || action === "up" || action === "down") { moveFocus(action); return; }
        return;
      }
      if (action === "up" || action === "down" || action === "left" || action === "right") moveFocus(action);
      else if (action === "ok") activateFocus();
      else if (action === "back") goBack();
      else if (action === "home") { navigate("home", { homeTop: true }); focusFirst(); }
      else if (action === "info") navigate("settings");
    },
    power: function () { toast("TV em modo standby (simulado)"); }
  };
  window.Remote = Remote;

  document.querySelectorAll("[data-remote]").forEach(function (btn) {
    btn.addEventListener("click", function () { Remote.press(btn.getAttribute("data-remote")); });
  });

  document.addEventListener("keydown", function (ev) {
    var tag = (ev.target && ev.target.tagName) || "";
    if (tag === "INPUT") {
      if (ev.key === "Enter") { ev.preventDefault(); handleSearchEnter(); }
      if (ev.key === "Escape") { ev.preventDefault(); ev.target.blur(); focusFirst(); }
      return;
    }
    var key = ev.key;
    if (key === "ArrowLeft") { ev.preventDefault(); Remote.press("left"); }
    else if (key === "ArrowRight") { ev.preventDefault(); Remote.press("right"); }
    else if (key === "ArrowUp") { ev.preventDefault(); Remote.press("up"); }
    else if (key === "ArrowDown") { ev.preventDefault(); Remote.press("down"); }
    else if (key === "Enter") { ev.preventDefault(); Remote.press("ok"); }
    else if (key === "Backspace" || key === "Escape") { ev.preventDefault(); Remote.press("back"); }
    else if (key === " ") { ev.preventDefault(); if (S.player) Remote.press("play"); }
  });

  // Inicialização
  if (S.authenticated) {
    PM.track("Abertura do Aplicativo", { "Tela": "Home", "Tipo de Aparelho": "Smart TV", "Status": "Ativo" });
  } else {
    PM.track("Abertura do Aplicativo", { "Tela": "Ativação", "Tipo de Aparelho": "Smart TV", "Status": "Aguardando Liberação" });
  }
  S.activatedPrev = S.authenticated;
  renderScreen();
  setTimeout(focusFirst, 50);
  setInterval(function () { var c = document.getElementById("clock"); if (c) c.textContent = PM.nowTime(); }, 30000);
})();
