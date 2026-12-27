/* Play Max - Roku Preview — telas, navegação, player com controles e teste de MAC */
(function () {
  "use strict";
  var PM = window.PM, S = PM.S, D = S.data, P = PM.P;
  var appRoot = document.getElementById("appRoot");
  var view = document.getElementById("view");
  var navEl = document.getElementById("nav");
  var activationEl = document.getElementById("activation");
  var playerEl = document.getElementById("player");
  var modalEl = document.getElementById("modal");
  var drawerEl = document.getElementById("playerDrawer");
  var toastTimer = null;

  var PAGE_STEP = 60;
  var pageLimit = { live: PAGE_STEP, vod: PAGE_STEP, series: PAGE_STEP };
  function cleanYear(y) { return (!y || String(y).trim().toLowerCase() === "null") ? "" : String(y).trim(); }
  function thumbImgHtml(url, cls) {
    if (!url || !/^https?:\/\//i.test(url)) return "";
    var src = url;
    if (/^http:\/\//i.test(url) && typeof location !== "undefined" && location.protocol === "https:" && P.backendBase) {
      src = P.backendBase + "/proxy/image?url=" + encodeURIComponent(url);
    }
    return '<img class="' + (cls || "thumb-img") + '" src="' + esc(src) + '" alt="" loading="lazy" onerror="this.remove()">';
  }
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
  function qualityLabel(q) {
    var u = String(q || "HD").toUpperCase();
    if (u.indexOf("4K") >= 0 || u.indexOf("FHD") >= 0 || u.indexOf("1080") >= 0) return "FHD";
    if (u.indexOf("HD") >= 0 || u.indexOf("720") >= 0) return "HD";
    return "SD";
  }
  function durSecOf(dur) {
    if (!dur) return 0;
    if (typeof dur === "number") return dur;
    var m = String(dur).match(/(\d+)/); return m ? parseInt(m[1], 10) * 60 : 0;
  }
  function normChannelName(nm) {
    var x = String(nm == null ? "" : nm).trim().toUpperCase();
    var sufs = [" FHD", " HD", " SD", " 4K", "FHD", "HD", "SD", "4K"];
    for (var i = 0; i < sufs.length; i++) if (x.length > sufs[i].length && x.slice(-sufs[i].length) === sufs[i]) x = x.slice(0, -sufs[i].length).trim();
    return x;
  }
  function findChannelByName(nm) {
    var target = normChannelName(nm);
    if (!target) return null;
    for (var i = 0; i < D.channels.length; i++) {
      var cn = normChannelName(D.channels[i].name);
      if (cn && (cn.indexOf(target) >= 0 || target.indexOf(cn) >= 0)) return D.channels[i];
    }
    return null;
  }
  function gameBroadcasters(g) {
    var out = [];
    var cs = g && g.canais;
    if (Array.isArray(cs)) cs.forEach(function (c) {
      if (c && typeof c === "object") { var nm = String(c.nome || c.name || "").trim(); if (nm) out.push(nm); }
      else if (String(c || "").trim()) out.push(String(c).trim());
    });
    return out;
  }
  function findGameChannel(g) {
    if (!g) return null;
    if (g.channel_id) { var byId = findChannel(g.channel_id); if (byId) return byId; }
    var bcs = gameBroadcasters(g);
    for (var i = 0; i < bcs.length; i++) { var ch = findChannelByName(bcs[i]); if (ch) return ch; }
    var teams = [g.time1 || g.home, g.time2 || g.away];
    for (var j = 0; j < teams.length; j++) { if (teams[j]) { var t = findChannelByName(teams[j]); if (t) return t; } }
    return null;
  }
  function isCollapsibleScreen(screen) { return screen !== "home"; }
  function seriesLatestEpisodeProgress(seriesId) {
    var best = null, bestU = -1;
    Object.keys(S.progress).forEach(function (k) {
      if (k.indexOf("ep:" + seriesId + ":") !== 0) return;
      var e = S.progress[k]; if (!e || !(e.time >= 1)) return;
      var u = Number(e.updated) || 0;
      if (u >= bestU) { bestU = u; best = { key: k, entry: e }; }
    });
    return best;
  }
  S.sidebarExpanded = false;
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
  var TITLES = { home: "Início", live: "TV ao Vivo", vod: "Filmes", series: "Séries", sports: "Esportes", favorites: "Favoritos", history: "Histórico", search: "Buscar", settings: "Configurações" };

  function navigate(screen, opts) {
    opts = opts || {};
    if (S.player) closePlayer("nav");
    if (screen === "live" && S.lastChannel && S.lastChannel.category_id && S.selectedCat.live === "all") {
      var hasCat = D.live_categories.some(function (c) { return String(c.id) === String(S.lastChannel.category_id); });
      if (hasCat) S.selectedCat.live = String(S.lastChannel.category_id);
    }
    if (S.screen !== screen) { S.screenHistory.push(S.screen); if (S.screenHistory.length > 30) S.screenHistory.shift(); }
    S.screen = screen;
    S.sidebarExpanded = false;
    if (opts.homeTop) S.screenHistory = [];
    closeModal();
    renderScreen();
    if (opts.focusFirst !== false) focusFirst();
  }
  function goBack() {
    if (S.player) { closePlayer("back"); return; }
    if (S.modal) { closeModal(); focusFirst(); return; }
    if (S.screen !== "home") { navigate("home", { homeTop: true }); return; }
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
      var st = window.getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden") return false;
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
    if (S.player) {
      if (S.player.live) {
        var backBtn = document.querySelector('[data-player-action="back"]');
        setFocus(backBtn || list[0], true);
        return;
      }
      var playBtn = document.querySelector('[data-player-action="play"]');
      setFocus(playBtn || list[0], true);
      return;
    }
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
  function currentFocus() { return document.querySelector(".focusable.focused"); }
  function moveFocus(dir) {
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
    var collapsed = S.authenticated && isCollapsibleScreen(S.screen) && !S.sidebarExpanded;
    appRoot.classList.toggle("compact", collapsed);
    document.getElementById("sideVer").textContent = "v" + P.version;
    document.getElementById("sideMac").textContent = S.device.mac;
    document.getElementById("topTitle").textContent = TITLES[S.screen] || "Início";
    navEl.innerHTML = NAV.map(function (n) {
      return '<button class="nav-item focusable ' + (S.screen === n.id && S.authenticated ? "active" : "") + '" data-nav="' + n.id + '" data-key="nav-' + n.id + '"><span class="ic">' + n.ic + '</span>' + n.label + '</button>';
    }).join("");
    var clock = document.getElementById("clock");
    if (clock) clock.textContent = PM.nowTime();
  }
  function renderScreen() {
    renderChrome();
    if (!S.authenticated) {
      appRoot.style.display = "none";
      activationEl.style.display = "flex";
      playerEl.classList.remove("on");
      drawerEl.innerHTML = "";
      renderActivation();
      return;
    }
    appRoot.style.display = "flex";
    activationEl.style.display = "none";
    if (S.screen === "home") renderHome();
    else if (S.screen === "live") renderLive();
    else if (S.screen === "vod") renderVod();
    else if (S.screen === "series") renderSeries();
    else if (S.screen === "sports") renderSports();
    else if (S.screen === "favorites") renderFavorites();
    else if (S.screen === "history") renderHistory();
    else if (S.screen === "search") renderSearch();
    else if (S.screen === "settings") renderSettings();
  }

  /* ============================ PRIMEIRO ACESSO / MAC ============================ */
  function activationStatusText(a) {
    if (a.blocked) return "Aparelho bloqueado. Entre em contato com o suporte pelo WhatsApp.";
    if (a.expired) return "Assinatura expirada. Entre em contato com o suporte pelo WhatsApp.";
    if (a.message) return a.message;
    return "Aguardando liberação do teste.";
  }
  function renderActivation() {
    var a = S.activation;
    var statusText = activationStatusText(a);
    activationEl.innerHTML =
      '<div class="act-card clean">' +
        '<img class="act-logo" src="assets/logo.png" alt="Play Max" onerror="this.style.display=\'none\'">' +
        '<h1>Ative seu Play Max</h1>' +
        '<p>Para liberar o teste neste aparelho, entre em contato com o suporte pelo <b>WhatsApp</b> e envie uma <b>foto do MAC</b> exibido abaixo.</p>' +
        '<div class="mac-label">MAC deste aparelho</div>' +
        '<div class="mac-big" id="actMac">' + esc(S.device.mac) + '</div>' +
        '<div class="act-status" id="actStatus">' + esc(statusText) + '</div>' +
        '<button class="act-btn focusable" type="button" id="actCheck" data-key="act-check">Consultar liberação</button>' +
        '<div class="act-check-info" id="actCheckInfo">Verificação automática a cada 8 segundos.</div>' +
        '<div class="act-note">A tela será liberada automaticamente após a confirmação do suporte.</div>' +
      '</div>';
  }
  function setActCheckInfo(msg) {
    var el = document.getElementById("actCheckInfo");
    if (el) el.textContent = msg;
  }
  function updateActivationStatus(out) {
    var st = document.getElementById("actStatus");
    if (st) st.textContent = activationStatusText({
      blocked: !!(out && out.blocked), expired: !!(out && out.expired),
      message: (out && out.message) || ""
    });
  }

  /* ============================ HOME ============================ */
  function mediaMetaFromKey(key) {
    if (!key) return null;
    if (key.indexOf("vod:") === 0) {
      var v = findVod(key.slice(4));
      if (!v) return null;
      return { type: "vod", id: v.id, title: v.title, quality: v.quality, primary_url: v.primary_url || v.stream_url || "", vod: v, category: catName(D.vod_categories, v.category_id), durationSec: durSecOf(v.duration) || 5400 };
    }
    if (key.indexOf("ep:") === 0) {
      var p = key.split(":");
      var s = findSeries(p[1]); if (!s) return null;
      var ep = s.episodes.filter(function (e) { return String(e.season) === String(p[2]) && String(e.episode_num) === String(p[3]); })[0];
      if (!ep) return null;
      return episodeMeta(s, ep);
    }
    return null;
  }
  function normSec(u) {
    if (!u) return 0;
    if (typeof u === "string") { var t = Date.parse(u); return isFinite(t) ? Math.floor(t / 1000) : 0; }
    var n = Number(u) || 0;
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
  }
  function progressEntries() {
    var entries = [];
    var seriesBest = {};
    Object.keys(S.progress).forEach(function (key) {
      var e = S.progress[key]; if (!e || !(Number(e.time) >= 1)) return;
      var upd = normSec(e.updated);
      if (key.indexOf("vod:") === 0) {
        var v = findVod(key.slice(4));
        if (v) entries.push({ kind: "vod", key: key, item: v, meta: mediaMetaFromKey(key), time: e.time, duration: e.duration || 0, completed: !!e.completed, updated: upd });
        else if (e.title) entries.push({ kind: "missing", key: key, title: e.title, time: e.time, duration: e.duration || 0, completed: !!e.completed, updated: upd });
      } else if (key.indexOf("ep:") === 0) {
        var p = key.split(":");
        var sid = p[1];
        var sr = findSeries(sid);
        if (sr) {
          var prev = seriesBest[sid];
          if (!prev || upd >= prev.updated) {
            seriesBest[sid] = { kind: "episode", key: key, item: sr, meta: mediaMetaFromKey(key) || { type: "series", id: sr.id, quality: sr.quality, title: sr.title }, series: sr, series_id: sr.id, season: p[2], episode_num: p[3], time: e.time, duration: e.duration || 0, completed: !!e.completed, updated: upd };
          }
        }
      } else if (key.indexOf("series:") === 0) {
        var sid2 = key.slice(7);
        var s2 = findSeries(sid2);
        if (s2 && !seriesBest[sid2]) {
          seriesBest[sid2] = { kind: "series", key: key, item: s2, meta: { type: "series", id: s2.id, quality: s2.quality, title: s2.title }, series: s2, series_id: s2.id, time: e.time, duration: e.duration || 0, completed: !!e.completed, updated: upd };
        }
      }
    });
    Object.keys(seriesBest).forEach(function (sid) { entries.push(seriesBest[sid]); });
    entries.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    return entries;
  }
  function cardForVod(v, keyPrefix, extraKey) {
    var pr = S.progress["vod:" + v.id];
    var pct = pr && pr.duration ? Math.min(100, Math.round(pr.time / pr.duration * 100)) : 0;
    var meta = (cleanYear(v.year) ? cleanYear(v.year) + " · " : "") + catName(D.vod_categories, v.category_id) + (pr && !pr.completed ? " · " + fmtTime(pr.time) : "");
    return cardHtml({ title: v.title, quality: v.quality, img: v.poster || v.cover || "", progress: pr && !pr.completed ? pr : null }, {
      cls: "poster", attrs: 'data-open-vod="' + esc(v.id) + '" data-info-vod="' + esc(v.id) + '"',
      key: keyPrefix + "-" + v.id, meta: meta
    });
  }
  function cardForSeries(sr, keyPrefix) {
    var lp = seriesLatestEpisodeProgress(sr.id);
    var meta = sr.episodes.length + " episódios" + (lp ? " · T" + lp.key.split(":")[2] + "E" + lp.key.split(":")[3] + " " + fmtTime(lp.entry.time) : "");
    var prog = lp ? lp.entry : null;
    return cardHtml({ title: sr.title, quality: sr.quality, img: sr.cover || sr.poster || "", progress: prog && !prog.completed ? { time: prog.time, duration: prog.duration || 0 } : null }, {
      cls: "poster", attrs: 'data-open-series="' + esc(sr.id) + '" data-info-series="' + esc(sr.id) + '"',
      key: keyPrefix + "-" + sr.id, meta: meta
    });
  }
  function renderHome() {
    var username = S.account.username || "Cliente Play Max";
    var expires = PM.formatDateBR(S.account.expires_at);
    var status = S.account.status || "Ativo";
    var cont = progressEntries().filter(function (e) { return e.meta || e.kind === "missing"; }).slice(0, 8);
    var recentV = D.vods.slice(0, 12);
    var recentS = D.series.slice(0, 12);
    var html = '<div class="welcome compact-welcome">' +
      '<img class="welcome-logo" src="assets/logo.png" alt="Play Max" onerror="this.style.display=\'none\'">' +
      '<div class="welcome-kicker">Bem-vindo ao Play Max</div>' +
      '<h1>Olá, ' + esc(username) + '</h1>' +
      '<p class="welcome-plan">Plano <b>' + esc(status) + '</b> · válido até <b>' + esc(expires) + '</b></p>' +
      '</div>';
    if (cont.length) {
      html += '<div class="sec-head"><h2>Continuar assistindo</h2><span>' + cont.length + ' em andamento · sincronizado entre aparelhos</span></div>' +
        '<div class="row home-row">' + cont.map(function (e, i) {
          if (e.kind === "missing") {
            return '<button class="card poster focusable" data-noop="1" data-key="home-cont-' + i + '">' +
              '<div class="thumb"><span class="init">' + esc(initials(e.title)) + '</span></div>' +
              '<div class="body"><div class="title">' + esc(e.title) + '</div><div class="meta">Disponível em outro aparelho · ' + fmtTime(e.time) + '</div></div></button>';
          }
          var m = e.meta || {};
          var icon = e.kind === "episode" ? e.series.title : (e.item.title || m.title || "Play Max");
          var coverUrl = (e.series && e.series.cover) || (e.item && (e.item.poster || e.item.cover)) || "";
          var sub = e.kind === "episode" ? ("T" + e.season + "E" + e.episode_num + " · " + fmtTime(e.time)) : (e.kind === "series" ? "Série · " + fmtTime(e.time) : "Parou em " + fmtTime(e.time));
          return '<button class="card poster focusable" data-resume-key="' + esc(e.key) + '" data-key="home-cont-' + i + '">' +
            '<div class="thumb">' + thumbImgHtml(coverUrl) + '<span class="init">' + esc(initials(icon)) + '</span>' +
            '<span class="pill ' + qualityClass(m.quality || e.item.quality) + '" style="position:absolute;left:8px;top:8px">' + esc(qualityLabel(m.quality || e.item.quality)) + '</span></div>' +
            '<div class="body"><div class="title">' + esc(icon) + '</div>' +
            '<div class="meta">' + esc(sub) + '</div>' +
            '<div class="progress-track"><div class="progress-fill" style="width:' + (e.duration ? Math.min(100, Math.round(e.time / e.duration * 100)) : 8) + '%"></div></div></div></button>';
        }).join("") + '</div>';
    } else {
      html += '<div class="sec-head"><h2>Continuar assistindo</h2><span>Nada em andamento</span></div>' +
        '<div class="empty">Quando você assistir a um filme ou episódio, ele aparece aqui e continua de onde parou em qualquer aparelho da mesma conta.</div>';
    }
    html += '<div class="sec-head"><h2>Filmes recentes</h2><span>Adicionados ao catálogo</span></div>' +
      '<div class="row home-row">' + recentV.map(function (v) { return cardForVod(v, "home-vod"); }).join("") + '</div>';
    html += '<div class="sec-head"><h2>Séries recentes</h2><span>Temporadas e episódios</span></div>' +
      '<div class="row home-row">' + recentS.map(function (sr) { return cardForSeries(sr, "home-ser"); }).join("") + '</div>';
    if (D.games && D.games.length) {
      html += '<div class="sec-head"><h2>Esportes hoje</h2><span>OK abre direto o canal transmissor</span></div>' +
        '<div class="row home-row">' + D.games.slice(0, 4).map(function (g, i) {
          var ch = findGameChannel(g);
          var bc = gameBroadcasters(g).join(", ");
          return '<button class="card land focusable" data-play-game="' + esc(g.id) + '" data-key="home-game-' + i + '">' +
            '<div class="thumb"><span class="init">' + esc(g.status === "AO VIVO" ? "●" : "⚽") + '</span>' +
            '<span class="pill ' + (g.status === "AO VIVO" ? "danger" : "gold") + '" style="position:absolute;left:8px;top:8px">' + esc(g.status || "HOJE") + '</span></div>' +
            '<div class="body"><div class="title">' + esc((g.time1 || g.home) + " x " + (g.time2 || g.away)) + '</div>' +
            '<div class="meta">' + esc(g.horario || g.time || "") + (ch ? " · " + esc(ch.name) : (bc ? " · " + esc(bc) : "")) + '</div></div></button>';
        }).join("") + '</div>';
    }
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
  function epgFor(ch) { return D.epg[String(ch.id)] || D.epg["101"] || D.epg.default; }
  function renderLive() {
    var cats = S.prefs.grouping === "smart"
      ? [{ id: "all", name: "Todos" }, { id: "jogos", name: "⚽ Jogos do Dia" }, { id: "watched", name: "🕘 Assistidos" }, { id: "favorites", name: "★ Favoritos" }]
      : [{ id: "all", name: "Todos" }];
    cats = cats.concat(D.live_categories.map(function (c) { return { id: c.id, name: c.name }; }));
    var chs = filteredLiveChannels();
    var lastId = S.lastChannel ? String(S.lastChannel.id) : "";
    var html = '<div class="split3">' +
      '<div class="panel" id="liveCats">' + cats.map(function (c) {
        return '<button class="cat-btn focusable ' + (S.selectedCat.live === c.id ? "active" : "") + ' ' + (c.id === "favorites" ? "fav" : "") + '" data-live-cat="' + esc(c.id) + '" data-key="livecat-' + esc(c.id) + '"><span>' + esc(c.name) + '</span></button>';
      }).join("") + '</div>' +
      '<div class="panel"><div class="list-head">' + chs.length + ' canais</div><div class="ch-list">' +
      (chs.length ? chs.slice(0, pageLimit.live).map(function (c, i) {
        var isLast = lastId && (String(c.id) === lastId || (c.variants || []).some(function (v) { return String(v.id) === lastId; }));
        var qLabels = (c.variants && c.variants.length > 1 ? c.variants.map(function (v) { return v.quality; }) : [c.quality]).filter(function (v, idx, a) { return v && a.indexOf(v) === idx; });
        var now = epgFor(c).filter(function (p) { return p.now; })[0] || epgFor(c)[0];
        return '<button class="ch-item focusable ' + (isLast ? "last" : "") + '" data-play-channel="' + esc(c.id) + '" data-info-channel="' + esc(c.id) + '" data-key="ch-' + esc(c.id) + '">' +
          '<span class="logo">' + esc(initials(c.name)) + thumbImgHtml(c.logo, "logo-img") + '</span>' +
          '<span class="ch-main"><span class="nm">' + esc(c.name) + '</span><span class="epgline">' + esc(now ? "Agora: " + now.title : "Programação disponível") + '</span></span>' +
          '<span class="tags">' + (isLast ? '<span class="pill gold">ÚLTIMO</span>' : '') + qLabels.slice(0, 3).map(function (q) { return '<span class="pill ' + qualityClass(q) + '">' + esc(q) + '</span>'; }).join("") + '</span>' +
          '</button>';
      }).join("") + (chs.length > pageLimit.live ? '<button class="btn focusable" data-load-more="live" data-key="more-live" style="margin-top:8px">Carregar mais (+' + Math.min(PAGE_STEP, chs.length - pageLimit.live) + ')</button>' : '') : '<div class="empty">Nenhum canal nesta categoria.</div>') +
      '</div></div>' +
      '<div class="detail-pane" id="chDetail"></div>' +
      '</div>';
    view.className = "view nopad catalog-view"; view.innerHTML = html;
    var firstCh = chs[0]; if (firstCh) renderChannelDetail(firstCh.id); else document.getElementById("chDetail").innerHTML = '<div class="empty">Selecione outro filtro para ver os canais.</div>';
  }
  function renderChannelDetail(chId) {
    var box = document.getElementById("chDetail"); if (!box) return;
    var ch = findChannel(chId); if (!ch) { box.innerHTML = ''; return; }
    var fav = PM.isFav("live", ch.id) || (ch.variants || []).some(function (v) { return PM.isFav("live", v.id); });
    var isLast = S.lastChannel && (String(S.lastChannel.id) === String(ch.id) || (ch.variants || []).some(function (v) { return String(v.id) === String(S.lastChannel.id); }));
    var epg = epgFor(ch);
    var qs = ch.variants && ch.variants.length ? ch.variants.map(function (v) { return v.quality; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(" · ") : ch.quality;
    box.innerHTML =
      '<div class="detail-head"><div class="logo-big">' + esc(initials(ch.name)) + '</div>' +
      '<div><div class="big">' + esc(ch.name) + ' ' + (isLast ? '<span class="pill gold">ÚLTIMO CANAL</span>' : '') + '</div><div class="muted">' + esc(catName(D.live_categories, ch.category_id)) + ' · ' + esc(qs) + '</div></div></div>' +
      '<div class="btn-row">' +
        '<button class="btn primary focusable" data-play-channel="' + esc(ch.id) + '" data-key="play-ch-detail">▶ Assistir agora</button>' +
        '<button class="btn focusable" data-fav-toggle="live|' + esc(ch.id) + '|' + esc(ch.name) + '" data-key="fav-ch-detail">' + (fav ? "★ Remover favorito" : "☆ Favoritar") + '</button>' +
      '</div>' +
      '<div class="detail-section">Programação</div>' +
      '<div class="epg-list">' + epg.map(function (p) {
        return '<div class="epg-item ' + (p.now ? "now" : "") + '"><b>' + (p.now ? "● AGORA · " : "") + esc(p.title) + '</b><span>' + esc(p.time) + '</span></div>';
      }).join("") + '</div>';
  }
  function playChannel(id, opts) {
    var ch = findChannel(id); if (!ch) { toast("Canal não encontrado"); return; }
    S.lastChannel = { id: String(ch.id), category_id: ch.category_id, name: ch.name };
    PM.writeJSON("pm_roku_last_channel", S.lastChannel);
    PM.track("Reproduziu Canal", { "Mídia": ch.name, "Canal": ch.name, "Categoria": catName(D.live_categories, ch.category_id), "Tipo": "Canal ao Vivo" });
    openPlayer({ type: "live", id: ch.id, title: ch.name, quality: ch.quality, category: catName(D.live_categories, ch.category_id), primary_url: ch.primary_url || "", channel: ch }, opts || {});
  }

  /* ============================ FILMES ============================ */
  function renderVod() {
    var cats = [{ id: "all", name: "Todos" }, { id: "history", name: "▶ Continuar assistindo" }, { id: "favorites", name: "★ Favoritos" }].concat(D.vod_categories);
    var list = D.vods.filter(function (v) {
      if (S.selectedCat.vod === "favorites") return PM.isFav("vod", v.id);
      if (S.selectedCat.vod === "history") { var pr = S.progress["vod:" + v.id]; return !!(pr && Number(pr.time) >= 1); }
      if (S.selectedCat.vod !== "all" && v.category_id !== S.selectedCat.vod) return false;
      return true;
    });
    if (S.selectedCat.vod === "history") list.sort(function (a, b) { return ((S.progress["vod:" + b.id] || {}).updated || 0) - ((S.progress["vod:" + a.id] || {}).updated || 0); });
    view.className = "view catalog-view"; view.innerHTML =
      '<div class="split">' +
      '<div class="panel">' + cats.map(function (c) { return '<button class="cat-btn focusable ' + (S.selectedCat.vod === c.id ? "active" : "") + ' ' + (c.id === "favorites" ? "fav" : "") + '" data-vod-cat="' + esc(c.id) + '" data-key="vodcat-' + esc(c.id) + '"><span>' + esc(c.name) + '</span></button>'; }).join("") + '</div>' +
      '<div class="catalog-main"><div class="catalog-head"><h1>Filmes</h1><span class="pill info">' + list.length + ' títulos</span></div>' +
      (list.length ? '<div class="grid">' + list.slice(0, pageLimit.vod).map(function (v) {
        var vp = S.progress["vod:" + v.id];
        return '<button class="card poster focusable" data-open-vod="' + esc(v.id) + '" data-info-vod="' + esc(v.id) + '" data-key="vod-' + esc(v.id) + '">' +
          '<div class="thumb">' + thumbImgHtml(v.poster || v.cover) + '<span class="init">' + esc(initials(v.title)) + '</span><span class="pill ' + qualityClass(v.quality) + '" style="position:absolute;left:8px;top:8px">' + esc(v.quality) + '</span>' +
          (PM.isFav("vod", v.id) ? '<span class="pill gold" style="position:absolute;right:8px;top:8px">★</span>' : '') + '</div>' +
          '<div class="body"><div class="title">' + esc(v.title) + '</div><div class="meta">' + (cleanYear(v.year) ? esc(cleanYear(v.year)) + ' · ' : '') + esc(catName(D.vod_categories, v.category_id)) + (vp && !vp.completed ? ' · ' + fmtTime(vp.time) : '') + '</div>' +
          (vp && !vp.completed ? '<div class="progress-track"><div class="progress-fill" style="width:' + (vp.duration ? Math.min(100, Math.round(vp.time / vp.duration * 100)) : 8) + '%"></div></div>' : '') + '</div></button>';
      }).join("") + '</div>' + (list.length > pageLimit.vod ? '<div class="btn-row" style="margin-top:12px"><button class="btn focusable" data-load-more="vod" data-key="more-vod">Carregar mais (+' + Math.min(PAGE_STEP, list.length - pageLimit.vod) + ')</button></div>' : '') : '<div class="empty">Nenhum filme nesta categoria.</div>') +
      '</div><div class="detail-pane" id="mediaDetail"></div></div>';
    if (list[0]) renderVodDetail(list[0].id);
  }
  function renderVodDetail(id) {
    var box = document.getElementById("mediaDetail"); if (!box) return; var v = findVod(id); if (!v) return;
    var pr = S.progress["vod:" + v.id];
    box.innerHTML = '<div class="detail-kicker">FILME · ' + esc(v.quality) + '</div>' +
      '<div class="big">' + esc(v.title) + '</div><div class="muted">' + (cleanYear(v.year) ? esc(cleanYear(v.year)) + ' · ' : '') + esc(catName(D.vod_categories, v.category_id)) + (v.duration ? ' · ' + esc(v.duration) : '') + '</div>' +
      '<div class="muted plot">' + esc(v.plot) + '</div>' +
      '<div class="btn-row"><button class="btn primary focusable" data-play-vod="' + esc(v.id) + '" data-key="play-vod">' + (pr && !pr.completed ? "▶ Continuar (" + fmtTime(pr.time) + ")" : "▶ Assistir") + '</button>' +
      '<button class="btn focusable" data-fav-toggle="vod|' + esc(v.id) + '|' + esc(v.title) + '" data-key="fav-vod">' + (PM.isFav("vod", v.id) ? "★ Remover" : "☆ Favoritar") + '</button></div>';
  }
  function openVod(id, opts) {
    opts = opts || {};
    var v = findVod(id); if (!v) return;
    if (S.realCatalogLoaded && !v.plot && !opts._fetched) {
      PM.fetchVodInfo(id, function () {
        if (S.modal && S.modal.type === "vod" && String(S.modal.id) === String(id)) openVod(id, { _fetched: true });
      });
    }
    S.modal = { type: "vod", id: id };
    modalEl.classList.add("on");
    modalEl.innerHTML = '<div class="modal-card"><div class="modal-head"><div><h2>' + esc(v.title) + '</h2><div class="muted">' + (cleanYear(v.year) ? esc(cleanYear(v.year)) + ' · ' : '') + esc(catName(D.vod_categories, v.category_id)) + (v.duration ? ' · ' + esc(v.duration) : '') + ' · ' + esc(v.quality) + '</div></div><span class="pill gold">FILME</span></div>' +
      '<p class="plot">' + esc(v.plot) + '</p>' +
      '<div class="btn-row"><button class="btn primary focusable" data-play-vod="' + esc(v.id) + '" data-key="modal-play">' + (S.progress["vod:" + v.id] && !S.progress["vod:" + v.id].completed && S.progress["vod:" + v.id].time > 5 ? "▶ Continuar (" + fmtTime(S.progress["vod:" + v.id].time) + ")" : "▶ Assistir agora") + '</button>' +
      '<button class="btn focusable" data-fav-toggle="vod|' + esc(v.id) + '|' + esc(v.title) + '" data-key="modal-fav">' + (PM.isFav("vod", v.id) ? "★ Remover dos favoritos" : "☆ Adicionar aos favoritos") + '</button>' +
      '<button class="btn ghost focusable" data-modal-close="1" data-key="modal-close">Fechar</button></div></div>';
    focusFirstInModal();
  }
  function focusFirstInModal() { var f = visibleFocusables()[0]; if (f) setFocus(f, true); }
  function closeModal() { if (!S.modal) return; S.modal = null; modalEl.classList.remove("on"); modalEl.innerHTML = ""; }
  function playVod(id, opts) {
    var v = findVod(id); if (!v) return;
    closeModal();
    var meta = { type: "vod", id: v.id, title: v.title, quality: v.quality, primary_url: v.primary_url || v.stream_url || "", vod: v, category: catName(D.vod_categories, v.category_id), durationSec: durSecOf(v.duration) || 5400 };
    PM.track("Reproduziu Filme", { "Mídia": v.title, "Filme": v.title, "Categoria": meta.category, "Tipo": "Filme" });
    openPlayer(meta, opts || {});
  }

  /* ============================ SÉRIES ============================ */
  function renderSeries() {
    var cats = [{ id: "all", name: "Todos" }, { id: "history", name: "▶ Continuar assistindo" }, { id: "favorites", name: "★ Favoritos" }].concat(D.series_categories);
    var list = D.series.filter(function (s) {
      if (S.selectedCat.series === "favorites") return PM.isFav("series", s.id);
      if (S.selectedCat.series === "history") return !!(seriesLatestEpisodeProgress(s.id) || S.progress["series:" + s.id]);
      if (S.selectedCat.series !== "all" && s.category_id !== S.selectedCat.series) return false;
      return true;
    });
    if (S.selectedCat.series === "history") list.sort(function (a, b) {
      var pa = seriesLatestEpisodeProgress(a.id), pb = seriesLatestEpisodeProgress(b.id);
      return ((pb && pb.entry.updated) || 0) - ((pa && pa.entry.updated) || 0);
    });
    view.className = "view catalog-view"; view.innerHTML =
      '<div class="split">' +
      '<div class="panel">' + cats.map(function (c) { return '<button class="cat-btn focusable ' + (S.selectedCat.series === c.id ? "active" : "") + ' ' + (c.id === "favorites" ? "fav" : "") + '" data-series-cat="' + esc(c.id) + '" data-key="sercat-' + esc(c.id) + '"><span>' + esc(c.name) + '</span></button>'; }).join("") + '</div>' +
      '<div class="catalog-main"><div class="catalog-head"><h1>Séries</h1><span class="pill info">' + list.length + ' séries</span></div>' +
      (list.length ? '<div class="grid">' + list.slice(0, pageLimit.series).map(function (s) {
        var lp = seriesLatestEpisodeProgress(s.id);
        var lpParts = lp ? lp.key.split(":") : [];
        return '<button class="card poster focusable" data-open-series="' + esc(s.id) + '" data-info-series="' + esc(s.id) + '" data-key="ser-' + esc(s.id) + '">' +
          '<div class="thumb">' + thumbImgHtml(s.cover || s.poster) + '<span class="init">' + esc(initials(s.title)) + '</span><span class="pill ' + qualityClass(s.quality) + '" style="position:absolute;left:8px;top:8px">' + esc(s.quality) + '</span>' +
          (PM.isFav("series", s.id) ? '<span class="pill gold" style="position:absolute;right:8px;top:8px">★</span>' : '') + '</div>' +
          '<div class="body"><div class="title">' + esc(s.title) + '</div><div class="meta">' + s.episodes.length + ' episódios · ' + esc(catName(D.series_categories, s.category_id)) + (lp ? ' · T' + esc(lpParts[2]) + 'E' + esc(lpParts[3]) + ' ' + fmtTime(lp.entry.time) : '') + '</div>' +
          (lp ? '<div class="progress-track"><div class="progress-fill" style="width:' + (lp.entry.duration ? Math.min(100, Math.round(lp.entry.time / lp.entry.duration * 100)) : 8) + '%"></div></div>' : '') + '</div></button>';
      }).join("") + '</div>' + (list.length > pageLimit.series ? '<div class="btn-row" style="margin-top:12px"><button class="btn focusable" data-load-more="series" data-key="more-series">Carregar mais (+' + Math.min(PAGE_STEP, list.length - pageLimit.series) + ')</button></div>' : '') : '<div class="empty">Nenhuma série nesta categoria.</div>') +
      '</div><div class="detail-pane" id="mediaDetail"></div></div>';
    if (list[0]) renderSeriesDetail(list[0].id);
  }
  function renderSeriesDetail(id) {
    var box = document.getElementById("mediaDetail"); if (!box) return; var s = findSeries(id); if (!s) return;
    var prog = S.progress["series:" + s.id];
    box.innerHTML = '<div class="detail-kicker">SÉRIE · ' + esc(s.quality) + '</div>' +
      '<div class="big">' + esc(s.title) + '</div><div class="muted">' + s.episodes.length + ' episódios · ' + s.seasons.length + ' temporada(s) · ' + esc(catName(D.series_categories, s.category_id)) + '</div>' +
      '<div class="muted plot">' + esc(s.plot) + '</div>' +
      '<div class="btn-row"><button class="btn primary focusable" data-open-series="' + esc(s.id) + '" data-key="series-detail-open">▶ Episódios</button>' +
      '<button class="btn focusable" data-fav-toggle="series|' + esc(s.id) + '|' + esc(s.title) + '" data-key="fav-ser">' + (PM.isFav("series", s.id) ? "★ Remover" : "☆ Favoritar") + '</button></div>' +
      (prog && !prog.completed ? '<div class="muted">Continuar: ' + fmtTime(prog.time) + ' de ' + fmtTime(prog.duration) + '</div>' : '');
  }
  function openSeries(id, opts) {
    opts = opts || {};
    var s = findSeries(id); if (!s) return;
    if (S.realCatalogLoaded && (!s.episodes || !s.episodes.length) && !opts._fetched) {
      toast("Carregando episódios…");
      PM.fetchSeriesInfo(id, function () {
        opts._fetched = true;
        openSeries(id, opts);
      });
      return;
    }
    if (opts.resume) {
      var lp = seriesLatestEpisodeProgress(s.id);
      if (lp) {
        var parts = lp.key.split(":");
        var ep = s.episodes.filter(function (e) { return String(e.season) === String(parts[2]) && String(e.episode_num) === String(parts[3]); })[0];
        if (ep) { playEpisode(s.id, ep.id, { resume: true }); return; }
      }
    }
    S.modal = { type: "series", id: id, season: s.seasons[0] };
    renderSeriesModal();
  }
  function renderSeriesModal() {
    var s = findSeries(S.modal.id); if (!s) return;
    var eps = s.episodes.filter(function (e) { return String(e.season) === String(S.modal.season); });
    modalEl.classList.add("on");
    modalEl.innerHTML = '<div class="modal-card"><div class="modal-head"><div><h2>' + esc(s.title) + '</h2><div class="muted plot-small">' + esc(s.plot) + '</div></div><span class="pill gold">SÉRIE · ' + esc(s.quality) + '</span></div>' +
      '<div class="btn-row modal-actions">' + s.seasons.map(function (sn) {
        return '<button class="btn focusable ' + (String(sn) === String(S.modal.season) ? "primary" : "") + '" data-season="' + esc(sn) + '" data-key="season-' + esc(sn) + '">Temporada ' + esc(sn) + '</button>';
      }).join("") +
      '<button class="btn focusable ' + (PM.isFav("series", s.id) ? "" : "primary") + '" data-fav-toggle="series|' + esc(s.id) + '|' + esc(s.title) + '" data-key="modal-fav-series">' + (PM.isFav("series", s.id) ? "★ Remover favorito" : "☆ Favoritar série") + '</button>' +
      '<button class="btn ghost focusable" data-modal-close="1" data-key="modal-close-series">Fechar</button></div>' +
      '<div class="episode-list">' + eps.map(function (e) {
        var pr = S.progress["ep:" + s.id + ":" + e.season + ":" + e.episode_num];
        var pct = pr && pr.duration ? Math.round(Math.min(100, pr.time / pr.duration * 100)) : 0;
        return '<button class="ch-item focusable" data-play-episode="' + esc(s.id) + '|' + esc(e.id) + '" data-key="ep-' + esc(e.id) + '">' +
          '<span class="logo">' + esc(e.episode_num) + '</span><span class="ch-main"><span class="nm">T' + esc(e.season) + 'E' + esc(e.episode_num) + ' · ' + esc(e.title) + '</span><span class="epgline">' + esc(e.duration || "") + (pr ? ' · ' + fmtTime(pr.time) + (pr.completed ? ' · assistido' : ' · ' + pct + '%') : '') + '</span></span>' +
          '<span class="pill ' + (pr && pr.completed ? "ok" : "gold") + '">' + (pr && pr.completed ? "✓" : "▶") + '</span></button>';
      }).join("") + '</div></div>';
    var f = visibleFocusables()[0]; if (f) setFocus(f, true);
  }
  function episodeMeta(series, ep) {
    return {
      type: "episode", id: ep.id, series_id: series.id, season: ep.season, episode_num: ep.episode_num,
      title: series.title + " · T" + ep.season + "E" + ep.episode_num + " · " + ep.title,
      quality: series.quality, primary_url: ep.primary_url || ep.stream_url || "", episode: ep, series: series, seriestitle: series.title,
      category: catName(D.series_categories, series.category_id),
      durationSec: durSecOf(ep.duration) || 2700
    };
  }
  function playEpisode(seriesId, epId, opts) {
    var fe = findEpisode(seriesId, epId); if (!fe) return;
    closeModal();
    var meta = episodeMeta(fe.series, fe.ep);
    PM.track("Reproduziu Série", { "Mídia": fe.series.title, "Série": fe.series.title, "Episódio": "T" + fe.ep.season + "E" + fe.ep.episode_num + " " + fe.ep.title, "Temporada": fe.ep.season, "Número do Episódio": fe.ep.episode_num, "Categoria": meta.category, "Tipo": "Episódio" });
    openPlayer(meta, opts || {});
  }

  /* ============================ ESPORTES ============================ */
  function renderSports() {
    view.className = "view";
    view.innerHTML = '<h1>Esportes · Jogos do Dia</h1><div class="sub">Selecione um jogo: o canal transmissor abre diretamente.</div>' +
      '<div class="sports-grid">' + D.games.map(function (g) {
        var ch = findGameChannel(g);
        var bcs = gameBroadcasters(g);
        var bcLabel = bcs.join(", ");
        return '<button class="box game-card focusable" data-play-game="' + esc(g.id) + '" data-key="game-' + esc(g.id) + '">' +
          '<div class="game-top"><span class="pill ' + (g.status === "AO VIVO" ? "danger" : "gold") + '">' + (g.status === "AO VIVO" ? "● AO VIVO" : esc(g.status || "HOJE")) + '</span><span class="game-time">' + esc(g.horario || g.time || "") + '</span></div>' +
          '<div class="game-teams">' + esc(g.time1 || g.home) + ' <span>x</span> ' + esc(g.time2 || g.away) + '</div>' +
          '<div class="game-comp">' + esc(g.competicao || g.competition || "") + '</div>' +
          '<div class="game-bc">' + (ch ? "📺 " + esc(ch.name) : (bcLabel ? "📺 " + esc(bcLabel) : "Transmissão não informada")) + '</div></button>';
      }).join("") + '</div>';
  }

  /* ============================ FAVORITOS / HISTÓRICO ============================ */
  function progressItems() {
    var items = [];
    if (S.lastChannel) {
      var ch = findChannel(S.lastChannel.id);
      if (ch) items.push({ type: "live", id: ch.id, title: ch.name, quality: ch.quality, channel: ch, updated: 0 });
    }
    progressEntries().forEach(function (e) {
      if (e.meta) {
        var m = e.meta;
        m.progress = e.completed ? null : { time: e.time, duration: e.duration, completed: false };
        m.entryKey = e.key;
        m.updated = e.updated;
        items.push(m);
      } else if (e.kind === "missing") {
        items.push({ type: "missing", id: e.key, title: e.title, quality: "HD", progress: { time: e.time, duration: e.duration, completed: false }, entryKey: e.key, updated: e.updated });
      }
    });
    return items.slice(0, 24);
  }
  function cardHtml(item, opts) {
    opts = opts || {};
    var icon = opts.icon || initials(item.title);
    var prog = item.progress && item.progress.duration ? Math.min(100, Math.round(item.progress.time / item.progress.duration * 100)) : 0;
    return '<button class="card ' + (opts.cls || "land") + ' focusable" ' + opts.attrs + ' data-key="' + esc(opts.key || "") + '">' +
      '<div class="thumb">' + thumbImgHtml(item.img) + '<span class="init">' + esc(icon) + '</span>' +
        '<span class="pill ' + qualityClass(item.quality) + '">' + esc(item.quality || "HD") + '</span></div>' +
      '<div class="body"><div class="title">' + esc(item.title) + '</div><div class="meta">' + esc(opts.meta || "") + '</div>' +
      (prog ? '<div class="progress-track"><div class="progress-fill" style="width:' + prog + '%"></div></div>' : '') +
      '</div></button>';
  }
  function renderFavorites() {
    var favs = Object.keys(S.favs).map(function (k) { return S.favs[k]; });
    var chs = favs.filter(function (f) { return f.type === "live"; }).map(function (f) { return findChannel(f.id); }).filter(Boolean);
    var vods = favs.filter(function (f) { return f.type === "vod"; }).map(function (f) { return findVod(f.id); }).filter(Boolean);
    var sers = favs.filter(function (f) { return f.type === "series"; }).map(function (f) { return findSeries(f.id); }).filter(Boolean);
    var html = '<h1>Favoritos</h1><div class="sub">Seus canais, filmes e séries favoritos.</div>';
    if (!favs.length) html += '<div class="empty">Você ainda não tem favoritos. Pressione ★ Favoritar em canais, filmes ou séries.</div>';
    if (chs.length) html += '<div class="sec-head"><h2>Canais</h2><span>' + chs.length + ' itens</span></div><div class="row">' + chs.map(function (c, i) {
      return cardHtml({ title: c.name, quality: c.quality, img: c.logo || "" }, { attrs: 'data-play-channel="' + esc(c.id) + '" data-info-channel="' + esc(c.id) + '"', key: "favc-" + i, meta: catName(D.live_categories, c.category_id) });
    }).join("") + '</div>';
    if (vods.length) html += '<div class="sec-head"><h2>Filmes</h2><span>' + vods.length + ' itens</span></div><div class="row">' + vods.map(function (v, i) {
      return cardHtml({ title: v.title, quality: v.quality, img: v.poster || v.cover || "" }, { cls: "poster", attrs: 'data-open-vod="' + esc(v.id) + '" data-info-vod="' + esc(v.id) + '"', key: "favv-" + i, meta: (cleanYear(v.year) ? cleanYear(v.year) + " · " : "") + catName(D.vod_categories, v.category_id) });
    }).join("") + '</div>';
    if (sers.length) html += '<div class="sec-head"><h2>Séries</h2><span>' + sers.length + ' itens</span></div><div class="row">' + sers.map(function (s, i) {
      return cardHtml({ title: s.title, quality: s.quality, img: s.cover || s.poster || "" }, { cls: "poster", attrs: 'data-open-series="' + esc(s.id) + '" data-info-series="' + esc(s.id) + '"', key: "favs-" + i, meta: catName(D.series_categories, s.category_id) });
    }).join("") + '</div>';
    if (favs.length) html += '<div class="sec-head"><h2>Gerenciar</h2><span></span></div><div class="btn-row"><button class="btn danger focusable" data-click="clear-favs" data-key="clear-favs">Remover todos os favoritos</button></div>';
    view.className = "view"; view.innerHTML = html;
  }
  function renderHistory() {
    var items = progressItems();
    var html = '<h1>Histórico e continuar assistindo</h1><div class="sub">Itens assistidos neste e em outros aparelhos da mesma conta · OK continua no ponto salvo.</div>';
    if (!items.length) html += '<div class="empty">Nenhum item reproduzido ainda.</div>';
    else {
      html += '<div class="history-list">' + items.map(function (m, i) {
        var p = m.progress; var pct = p && p.duration ? Math.round(Math.min(100, p.time / p.duration * 100)) : 0;
        var label = m.type === "missing" ? "Título indisponível neste catálogo" : (m.type === "live" ? "Último canal assistido" : (p ? "Parou em " + fmtTime(p.time) + (p.duration ? " de " + fmtTime(p.duration) : "") + " · " + pct + "%" : "Ainda não iniciado"));
        return '<button class="ch-item focusable" data-resume-idx="' + i + '" data-key="hist-' + i + '">' +
          '<span class="logo">' + (m.type === "live" ? "TV" : esc(initials(m.title))) + '</span>' +
          '<span class="ch-main"><span class="nm">' + esc(m.type === "episode" ? (m.seriestitle + " · T" + m.season + "E" + m.episode_num + " " + m.episode.title) : m.title) + '</span>' +
          (m.type !== "live" ? '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>' : '') +
          '<span class="epgline">' + esc(label) + '</span></span>' +
          '<span class="pill ' + (m.type === "live" ? "danger" : (m.type === "missing" ? "info" : "gold")) + '">' + (m.type === "live" ? "AO VIVO" : (m.type === "missing" ? "OUTRO APP" : "▶ Continuar")) + '</span></button>';
      }).join("") + '</div>' +
      '<div class="sec-head"><h2>Gerenciar</h2><span></span></div><div class="btn-row"><button class="btn danger focusable" data-click="clear-history" data-key="clear-history">Limpar histórico e progresso</button>' +
      '<button class="btn focusable" data-click="sync-history" data-key="sync-history">Sincronizar agora</button></div>';
    }
    view.className = "view"; view.innerHTML = html;
  }
  function resumeByIdx(idx) {
    var items = progressItems(); var m = items[idx]; if (!m) return;
    if (m.type === "live") playChannel(m.id);
    else if (m.type === "missing") toast("Este título foi assistido em outro aparelho, mas não está no catálogo atual.");
    else if (m.type === "vod") playVod(m.id, { resume: true });
    else if (m.type === "episode") playEpisode(m.series_id, m.id, { resume: true });
    else if (m.type === "series") openSeries(m.id, { resume: true });
  }
  function resumeByKey(key) {
    if (!key) return;
    if (key.indexOf("vod:") === 0) { var v = findVod(key.slice(4)); if (v) { playVod(v.id, { resume: true }); return; } toast("Este filme não está disponível neste aparelho."); return; }
    if (key.indexOf("ep:") === 0) {
      var parts = key.split(":");
      var sr = findSeries(parts[1]); if (!sr) { toast("Esta série não está disponível neste aparelho."); return; }
      var ep = (sr.episodes || []).filter(function (e) { return String(e.season) === String(parts[2]) && String(e.episode_num) === String(parts[3]); })[0];
      if (ep) { playEpisode(sr.id, ep.id, { resume: true }); return; }
      if (S.realCatalogLoaded) {
        toast("Carregando episódio…");
        PM.fetchSeriesInfo(sr.id, function (loaded) {
          var ep2 = loaded && (loaded.episodes || []).filter(function (e) { return String(e.season) === String(parts[2]) && String(e.episode_num) === String(parts[3]); })[0];
          if (ep2) playEpisode(sr.id, ep2.id, { resume: true });
          else openSeries(sr.id, { _fetched: true });
        });
      }
      return;
    }
    if (key.indexOf("series:") === 0) openSeries(key.slice(7), { resume: true });
  }

  /* ============================ BUSCA ============================ */
  function renderSearch() {
    view.className = "view";
    view.innerHTML = '<h1>Buscar</h1><div class="sub">Busque por canais, filmes e séries.</div>' +
      '<div class="search-box"><span>🔎</span><input id="searchInput" class="focusable" data-key="search-input" type="text" placeholder="Digite o nome do canal, filme ou série…" value="' + esc(S.searchQuery) + '" autocomplete="off" /></div>' +
      '<div id="searchResults"></div>';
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
    if (chs.length) html += '<div class="sec-head"><h2>Canais</h2><span>' + chs.length + ' resultados</span></div><div class="row">' + chs.slice(0, 40).map(function (c, i) {
      return cardHtml({ title: c.name, quality: c.quality, img: c.logo || "" }, { attrs: 'data-play-channel="' + esc(c.id) + '" data-info-channel="' + esc(c.id) + '"', key: "srch-ch-" + i, meta: catName(D.live_categories, c.category_id) });
    }).join("") + '</div>';
    if (vods.length) html += '<div class="sec-head"><h2>Filmes</h2><span>' + vods.length + ' resultados</span></div><div class="row">' + vods.slice(0, 40).map(function (v, i) {
      return cardHtml({ title: v.title, quality: v.quality, img: v.poster || v.cover || "" }, { cls: "poster", attrs: 'data-open-vod="' + esc(v.id) + '" data-info-vod="' + esc(v.id) + '"', key: "srch-v-" + i, meta: (cleanYear(v.year) ? cleanYear(v.year) + " · " : "") + catName(D.vod_categories, v.category_id) });
    }).join("") + '</div>';
    if (sers.length) html += '<div class="sec-head"><h2>Séries</h2><span>' + sers.length + ' resultados</span></div><div class="row">' + sers.slice(0, 40).map(function (s, i) {
      return cardHtml({ title: s.title, quality: s.quality, img: s.cover || s.poster || "" }, { cls: "poster", attrs: 'data-open-series="' + esc(s.id) + '" data-info-series="' + esc(s.id) + '"', key: "srch-s-" + i, meta: catName(D.series_categories, s.category_id) });
    }).join("") + '</div>';
    box.innerHTML = html || '<div class="empty">Nada encontrado para "' + esc(S.searchQuery) + '".</div>';
  }
  function handleSearchEnter() {
    var list = visibleFocusables().filter(function (e) { return e.id !== "searchInput"; });
    if (list.length) setFocus(list[0], true);
  }

  /* ============================ CONFIGURAÇÕES ============================ */
  function renderSettings() {
    var expires = PM.formatDateBR(S.account.expires_at);
    var prefQuality = S.prefs.quality === "auto" ? "Automática" : String(S.prefs.quality).toUpperCase();
    var dnsId = PM.dnsNormalize(S.prefs.dnsProfile);
    var dnsName = PM.dnsProfileName(dnsId);
    view.className = "view";
    view.innerHTML = '<h1>Configurações</h1><div class="sub">Conta, preferências de reprodução, DNS Anti-Bloqueio e informações do aplicativo.</div>' +
      '<div class="settings-grid">' +
        '<div class="settings-col">' +
          '<div class="box"><h3>Conta</h3>' +
            '<div class="kv"><span>Usuário</span><b>' + esc(S.account.username || "Cliente Play Max") + '</b></div>' +
            '<div class="kv"><span>Status</span><b class="ok-text">' + esc(S.account.status || "Ativo") + '</b></div>' +
            '<div class="kv"><span>Válido até</span><b>' + esc(expires) + '</b></div></div>' +
          '<div class="box"><h3>Preferências</h3>' +
            '<div class="kv"><span>Agrupamento de canais</span><b>' + (S.prefs.grouping === "smart" ? "Inteligente" : "Desativado") + '</b></div>' +
            '<div class="kv"><span>Qualidade preferida</span><b>' + esc(prefQuality) + '</b></div>' +
            '<div class="kv"><span>Troca automática de fonte</span><b>' + (S.prefs.failover === "on" ? "Ativada" : "Desativada") + '</b></div>' +
            '<div class="btn-row" style="margin-top:8px">' +
              '<button class="btn focusable" data-click="toggle-grouping" data-key="pref-group">Agrupamento</button>' +
              '<button class="btn focusable" data-click="cycle-quality" data-key="pref-quality">Qualidade</button>' +
              '<button class="btn focusable" data-click="toggle-failover" data-key="pref-fail">Troca automática</button></div></div>' +
        '</div>' +
        '<div class="settings-col">' +
          '<div class="box"><h3>DNS Anti-Bloqueio</h3>' +
            '<div class="kv"><span>Perfil atual</span><b>' + esc(PM.dnsProfileLabel(dnsId)) + '</b></div>' +
            '<div class="kv"><span>Provedor</span><b>' + esc(dnsName) + '</b></div>' +
            '<div class="kv"><span>Resolução</span><b>IPv4 + IPv6 (dual-stack)</b></div>' +
            '<div class="btn-row" style="margin-top:8px"><button class="btn primary focusable" data-click="cycle-dns" data-key="settings-dns">Mudar DNS (' + esc(dnsName) + ')</button></div></div>' +
          '<div class="box"><h3>Aplicativo</h3>' +
            '<div class="kv"><span>Versão</span><b>v' + esc(P.version) + '</b></div>' +
            '<div class="kv"><span>MAC</span><b>' + esc(S.device.mac) + '</b></div>' +
            '<div class="kv"><span>Dispositivo</span><b>Smart TV/Roku · BrightScript</b></div>' +
            '<div class="btn-row" style="margin-top:8px"><button class="btn danger focusable" data-click="clear-all" data-key="settings-clear">Limpar dados locais</button></div></div>' +
        '</div>' +
      '</div>';
  }

  /* ============================ DETALHES ============================ */
  function updateDetailFromFocus(el) {
    if (!el) return;
    var chId = el.getAttribute("data-info-channel");
    if (chId && document.getElementById("chDetail")) renderChannelDetail(chId);
    var vId = el.getAttribute("data-info-vod");
    if (vId && document.getElementById("mediaDetail")) renderVodDetail(vId);
    var sId = el.getAttribute("data-info-series");
    if (sId && document.getElementById("mediaDetail")) renderSeriesDetail(sId);
  }

  /* ============================ PLAYER ============================ */
  var playerTimer = null;
  var osdHideTimer = null;
  function showPlayerOsd() {
    if (!S.player) return;
    playerEl.classList.remove("info-off");
    clearTimeout(osdHideTimer);
    if (S.player.playing && !S.player.drawerOpen && !S.player.ended) {
      osdHideTimer = setTimeout(function () {
        if (S.player && S.player.playing && !S.player.drawerOpen && !S.player.ended) {
          playerEl.classList.add("info-off");
        }
      }, 4000);
    }
  }
  var videoEl = document.getElementById("pVideo");
  var hlsInstance = null;
  function isRealStreamUrl(u) {
    return !!(u && /^https?:\/\//i.test(u) && u.indexOf(".exemplo/") < 0);
  }
  function buildProxyStreamUrl(rawUrl, title) {
    if (!P.backendBase) return rawUrl;
    return P.backendBase + "/proxy/stream?url=" + encodeURIComponent(rawUrl) +
      "&device_id=" + encodeURIComponent(S.device.mac) +
      "&client=roku&app_version=" + encodeURIComponent(P.version) +
      "&os_version=11.0&title=" + encodeURIComponent(title || "");
  }
  function destroyRealVideo() {
    if (hlsInstance) { try { hlsInstance.destroy(); } catch (e) {} hlsInstance = null; }
    if (videoEl) {
      try { videoEl.pause(); videoEl.removeAttribute("src"); videoEl.load(); } catch (e) {}
    }
    playerEl.classList.remove("has-video", "playing-real");
  }
  function attachRealVideo(meta, startPos) {
    destroyRealVideo();
    if (!videoEl || !isRealStreamUrl(meta.primary_url)) return false;
    var directUrl = meta.primary_url;
    if (/^http:\/\//i.test(directUrl) && typeof location !== "undefined" && location.protocol === "https:") {
      directUrl = directUrl.replace(/^http:\/\//i, "https://");
    }
    var proxyFallbackUrl = buildProxyStreamUrl(meta.primary_url, meta.title);
    var streamUrl = directUrl;
    var usedProxyFallback = false;
    var isHls = /\.m3u8(\?|$)/i.test(meta.primary_url) || meta.type === "live";
    playerEl.classList.add("has-video");
    var seekedInitial = false;
    function applyInitialSeek() {
      if (seekedInitial || !startPos || startPos <= 5 || meta.type === "live") return;
      seekedInitial = true;
      try { if (isFinite(videoEl.duration) && videoEl.duration > startPos) videoEl.currentTime = startPos; } catch (e) {}
    }
    videoEl.onloadedmetadata = function () {
      if (S.player && !S.player.live && isFinite(videoEl.duration) && videoEl.duration > 0) {
        S.player.duration = Math.floor(videoEl.duration);
      }
      applyInitialSeek();
    };
    videoEl.onplaying = function () {
      if (videoEl.videoWidth > 0) playerEl.classList.add("playing-real");
      else { playerEl.classList.remove("playing-real"); var st = document.getElementById("pState"); if (st) st.textContent = "Áudio ativo · Vídeo HEVC/MKV não decodificado neste navegador (OK na TV Roku)"; }
      if (S.player) { S.player.stalled = false; S.player.playing = true; if (videoEl.videoWidth > 0) updatePlayerView(); }
    };
    videoEl.onwaiting = function () {
      if (S.player) { S.player.stalled = true; updatePlayerView(); }
    };
    videoEl.ontimeupdate = function () {
      if (!S.player || S.player.live) return;
      if (isFinite(videoEl.currentTime)) S.player.position = Math.floor(videoEl.currentTime);
      if (isFinite(videoEl.duration) && videoEl.duration > 0) S.player.duration = Math.floor(videoEl.duration);
      updatePlayerView();
    };
    videoEl.onended = function () {
      if (S.player && !S.player.live) { S.player.ended = true; S.player.playing = false; onPlayerCompleted(); }
    };
    videoEl.onerror = function () {
      if (!usedProxyFallback && proxyFallbackUrl && streamUrl !== proxyFallbackUrl) {
        usedProxyFallback = true;
        streamUrl = proxyFallbackUrl;
        videoEl.src = streamUrl;
        videoEl.play().catch(function () {});
        return;
      }
      if (S.player) {
        S.player.stalled = false;
        S.player.playing = false;
        S.player.videoError = true;
        var st = document.getElementById("pState");
        if (st) st.textContent = "Formato incompatível com navegador (reproduza na TV Roku)";
      }
    };
    if (isHls && window.Hls && window.Hls.isSupported()) {
      hlsInstance = new window.Hls({ enableWorker: true, lowLatencyMode: meta.type === "live" });
      hlsInstance.loadSource(streamUrl);
      hlsInstance.attachMedia(videoEl);
      hlsInstance.on(window.Hls.Events.ERROR, function (_ev, data) {
        if (data && data.fatal && !usedProxyFallback && proxyFallbackUrl && streamUrl !== proxyFallbackUrl) {
          usedProxyFallback = true;
          streamUrl = proxyFallbackUrl;
          hlsInstance.loadSource(streamUrl);
        }
      });
      hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, function () {
        applyInitialSeek();
        videoEl.play().catch(function () {});
      });
    } else {
      videoEl.src = streamUrl;
      videoEl.play().catch(function () {});
    }
    return true;
  }
  function openPlayer(meta, opts) {
    opts = opts || {};
    closeModal();
    var live = meta.type === "live";
    var dur = live ? 0 : (meta.durationSec || 5400);
    var saved = !live ? S.progress[PM.progressKey(meta)] : null;
    var startPos = 0;
    if (!live && opts.resume && saved && saved.time > 5 && !saved.completed) startPos = Math.min(saved.time, Math.max(0, dur - 8));
    var q = qualityLabel(meta.quality);
    var baseBitrate = q === "FHD" ? 9.5 : (q === "HD" ? 4.8 : 1.9);
    S.player = {
      meta: meta, live: live, playing: true, ended: false, position: startPos, duration: dur, startPos: startPos,
      baseBitrate: baseBitrate, bitrate: baseBitrate, measured: baseBitrate * 0.9, bufferPct: 84, underruns: 0,
      tickCount: 0, openedAt: Date.now(), savedOnce: false, stalled: false,
      audioTracks: ["Português", "Original"], audioIdx: 0,
      subtitleTracks: ["Desligada", "Português", "Inglês"], subtitleIdx: 0,
      drawerOpen: false, drawerSeason: meta.season || null
    };
    playerEl.classList.add("on");
    playerEl.classList.toggle("live-mode", live);
    drawerEl.innerHTML = "";
    playerEl.classList.remove("info-off");
    document.getElementById("pLive").style.display = live ? "flex" : "none";
    document.getElementById("pEpisodesBtn").style.display = (meta.type === "episode" || meta.type === "series") ? "" : "none";
    applyPlayerMeta();
    S.player.realVideo = attachRealVideo(meta, startPos);
    showPlayerOsd();
    // Salva histórico e progresso inicial (~1s)
    PM.pushHistory(meta, startPos || 1, dur);
    setTimeout(function () {
      if (!S.player || S.player.meta !== meta) return;
      var p = S.player; p.savedOnce = true;
      if (!p.live) PM.saveProgress(meta, Math.max(1, p.position || 1), p.duration, true, false);
      else PM.syncProgress(meta, 1, 0, false);
    }, 1000);
    updatePlayerView(true);
    clearInterval(playerTimer);
    playerTimer = setInterval(playerTick, 1000);
    focusFirst();
  }
  function applyPlayerMeta() {
    var p = S.player; if (!p) return;
    var meta = p.meta, live = p.live;
    var q = qualityLabel(meta.quality);
    p.baseBitrate = q === "FHD" ? 9.5 : (q === "HD" ? 4.8 : 1.9);
    p.bitrate = p.baseBitrate;
    p.measured = p.baseBitrate * 0.9;
    document.getElementById("pTitle").textContent = meta.title;
    document.getElementById("pOsdTitle").textContent = meta.title;
    var typeLabel = live ? "Canal ao vivo" : (meta.type === "episode" ? "Série" : (meta.type === "series" ? "Série" : "Filme"));
    document.getElementById("pOsdSub").textContent = typeLabel + (meta.category ? " · " + meta.category : "") + " · " + qualityLabel(meta.quality);
    document.getElementById("pQuality").textContent = qualityLabel(meta.quality);
    document.getElementById("pQuality").className = "q " + qualityClass(meta.quality);
    document.getElementById("pAudioBtn").textContent = "Áudio: " + p.audioTracks[p.audioIdx];
    document.getElementById("pSubtitleBtn").textContent = "Legenda: " + p.subtitleTracks[p.subtitleIdx];
    document.getElementById("pSubtitle").textContent = p.subtitleIdx === 0 ? "" : "— [Legenda em " + p.subtitleTracks[p.subtitleIdx] + "]";
    document.getElementById("pEpisodesBtn").style.display = (meta.type === "episode" || meta.type === "series") ? "" : "none";
  }
  function playerTick() {
    var p = S.player; if (!p) return;
    p.tickCount++;
    if (p.playing && !p.ended && !p.realVideo) {
      if (p.live) p.position += 1;
      else {
        p.position += 1;
        if (p.duration > 0 && p.position >= p.duration) {
          p.position = p.duration; p.ended = true; p.playing = false; onPlayerCompleted();
        }
      }
    }
    var target = p.baseBitrate;
    var wave = Math.sin(p.tickCount / 5) * 0.07 + (Math.random() - 0.5) * 0.12;
    var spike = (Math.random() < 0.02) ? -0.28 : 0;
    p.bitrate = Math.max(0.35, target * (1 + wave + spike));
    p.measured = Math.max(0.3, p.bitrate * (0.9 + Math.random() * 0.14));
    var wasStalled = p.stalled;
    p.stalled = (p.tickCount % 47 === 0) || p.bitrate < target * 0.72;
    if (p.stalled) {
      p.bufferPct = Math.max(18, p.bufferPct - 9 - Math.random() * 5);
      if (!wasStalled) {
        p.underruns++;
        PM.track("Instabilidade no Canal", { "Mídia": p.meta.title, "Bitrate Medido (kbps)": Math.round(p.measured * 1000), "Tipo": "Buffer" });
      }
    } else p.bufferPct = Math.min(98, p.bufferPct + 2 + Math.random() * 2.4);
    if (!p.live && p.tickCount % 15 === 0 && !p.ended) PM.saveProgress(p.meta, p.position, p.duration, true, false);
    if (p.tickCount % 15 === 0) {
      PM.track("Qualidade de Streaming", {
        "Mídia": p.meta.title, "Tipo": p.meta.type === "live" ? "Canal" : (p.meta.type === "vod" ? "Filme" : "Série"),
        "Bitrate (kbps)": Math.round(p.bitrate * 1000), "Bitrate Medido (kbps)": Math.round(p.measured * 1000),
        "Buffer (ms)": Math.round(p.bufferPct * 100), "Estado do Player": p.stalled ? "Bufferizando" : "Reproduzindo",
        "Falhas de Buffer": p.underruns
      });
    }
    updatePlayerView();
  }
  function updatePlayerView(force) {
    var p = S.player; if (!p) return;
    var state = p.ended ? "Encerrado" : (p.playing ? (p.stalled ? "Bufferizando…" : (p.live ? "Ao vivo" : "Reproduzindo")) : "Pausado");
    document.getElementById("pState").textContent = state;
    if (!p.live) document.getElementById("pPlayBtn").textContent = p.playing ? "⏸ Pausar" : "▶ Iniciar";
    document.getElementById("pTraffic").textContent = p.measured.toFixed(1) + " Mbps";
    document.getElementById("pQuality").textContent = qualityLabel(p.meta.quality);
    if (p.live) document.getElementById("pTime").textContent = "AO VIVO";
    else document.getElementById("pTime").textContent = fmtTime(p.position) + " / " + fmtTime(p.duration);
    var pct = p.live ? 100 : (p.duration ? Math.min(100, p.position / p.duration * 100) : 0);
    document.getElementById("pProgress").style.width = pct + "%";
  }
  function togglePlay() {
    var p = S.player; if (!p || p.live) return;
    if (p.ended) { p.ended = false; p.position = 0; p.playing = true; if (p.realVideo && videoEl) { videoEl.currentTime = 0; videoEl.play().catch(function () {}); } }
    else { p.playing = !p.playing; if (p.realVideo && videoEl) { if (p.playing) videoEl.play().catch(function () {}); else videoEl.pause(); } }
    if (!p.playing) {
      if (!p.live) PM.saveProgress(p.meta, p.position, p.duration, true, false);
      else PM.syncProgress(p.meta, Math.max(1, p.position), 0, false);
    }
    updatePlayerView();
  }
  function seekBy(delta) {
    var p = S.player; if (!p) return;
    if (p.live) { toast("Canal ao vivo não permite avançar ou retroceder."); return; }
    p.position = Math.max(0, Math.min(p.duration || 0, p.position + delta));
    if (p.realVideo && videoEl) { try { videoEl.currentTime = p.position; } catch (e) {} }
    if (p.ended && p.position < p.duration) p.ended = false;
    PM.saveProgress(p.meta, p.position, p.duration, true, false);
    updatePlayerView();
  }
  function cycleAudio() {
    var p = S.player; if (!p || p.live) return;
    p.audioIdx = (p.audioIdx + 1) % p.audioTracks.length;
    document.getElementById("pAudioBtn").textContent = "Áudio: " + p.audioTracks[p.audioIdx];
    toast("Áudio: " + p.audioTracks[p.audioIdx]);
  }
  function cycleSubtitle() {
    var p = S.player; if (!p || p.live) return;
    p.subtitleIdx = (p.subtitleIdx + 1) % p.subtitleTracks.length;
    document.getElementById("pSubtitleBtn").textContent = "Legenda: " + p.subtitleTracks[p.subtitleIdx];
    document.getElementById("pSubtitle").textContent = p.subtitleIdx === 0 ? "" : "— [Legenda em " + p.subtitleTracks[p.subtitleIdx] + "]";
    toast("Legenda: " + p.subtitleTracks[p.subtitleIdx]);
  }
  function togglePlayerDrawer() {
    var p = S.player; if (!p || p.live) return;
    if (p.meta.type !== "episode" && p.meta.type !== "series") return;
    p.drawerOpen = !p.drawerOpen;
    if (!p.drawerOpen) { drawerEl.innerHTML = ""; focusFirst(); return; }
    var series = p.meta.series || findSeries(p.meta.series_id || p.meta.id); if (!series) return;
    if (!p.drawerSeason) p.drawerSeason = (series.seasons && series.seasons[0]) || "1";
    renderPlayerDrawer(series);
  }
  function renderPlayerDrawer(series) {
    var p = S.player; if (!p) return;
    var season = String(p.drawerSeason || (series.seasons && series.seasons[0]) || "1");
    var eps = series.episodes.filter(function (e) { return String(e.season) === season; });
    drawerEl.innerHTML = '<div class="drawer-card">' +
      '<div class="drawer-head"><b>Temporadas e episódios</b><button type="button" class="pbtn focusable" data-player-drawer-close="1" data-key="drawer-close">Fechar</button></div>' +
      '<div class="drawer-seasons">' + series.seasons.map(function (sn) {
        return '<button type="button" class="pbtn focusable ' + (String(sn) === season ? "primary" : "") + '" data-player-season="' + esc(sn) + '" data-key="drawer-season-' + esc(sn) + '">Temporada ' + esc(sn) + '</button>';
      }).join("") + '</div>' +
      '<div class="drawer-eps">' + eps.map(function (e) {
        var pr = S.progress["ep:" + series.id + ":" + e.season + ":" + e.episode_num];
        var cur = p.meta.type === "episode" && String(p.meta.id) === String(e.id);
        var pct = pr && pr.duration ? Math.round(Math.min(100, pr.time / pr.duration * 100)) : 0;
        return '<button type="button" class="ep-drawer focusable ' + (cur ? "cur" : "") + '" data-player-episode="' + esc(e.id) + '" data-key="drawer-ep-' + esc(e.id) + '">' +
          '<span class="ep-num">' + esc(e.episode_num) + '</span>' +
          '<span class="ep-info"><b>T' + esc(e.season) + 'E' + esc(e.episode_num) + ' · ' + esc(e.title) + '</b><small>' + esc(e.duration || "") + (pr ? ' · ' + fmtTime(pr.time) + (pr.completed ? ' · assistido' : ' · ' + pct + '%') : '') + '</small></span>' +
          '<span class="pill ' + (cur ? "gold" : "ok") + '">' + (cur ? "●" : "▶") + '</span></button>';
      }).join("") + '</div></div>';
    var first = drawerEl.querySelector(".focusable"); if (first) setFocus(first, true);
  }
  function switchPlayerEpisode(epId) {
    var p = S.player; if (!p) return;
    var series = p.meta.series || findSeries(p.meta.series_id || p.meta.id); if (!series) return;
    var ep = series.episodes.filter(function (e) { return String(e.id) === String(epId); })[0]; if (!ep) return;
    var meta = episodeMeta(series, ep);
    var saved = S.progress[PM.progressKey(meta)];
    p.meta = meta; p.live = false;
    p.duration = meta.durationSec || durSecOf(ep.duration) || 2700;
    p.position = (saved && !saved.completed && saved.time > 5) ? Math.min(saved.time, Math.max(0, p.duration - 8)) : 0;
    p.startPos = p.position; p.ended = false; p.playing = true; p.savedOnce = false; p.tickCount = 0; p.underruns = 0;
    p.drawerOpen = false; p.drawerSeason = ep.season;
    drawerEl.innerHTML = "";
    PM.pushHistory(meta);
    PM.track("Reproduziu Série", { "Série": series.title, "Episódio": "T" + ep.season + "E" + ep.episode_num + " " + ep.title, "Temporada": ep.season, "Número do Episódio": ep.episode_num, "Categoria": meta.category, "Tipo": "Episódio" });
    applyPlayerMeta();
    updatePlayerView(true);
    focusFirst();
    toast("T" + ep.season + "E" + ep.episode_num + " · " + ep.title);
  }
  function closePlayerDrawer() {
    var p = S.player; if (!p) return;
    p.drawerOpen = false; drawerEl.innerHTML = ""; focusFirst();
  }
  function handlePlayerAction(action) {
    showPlayerOsd();
    if (action === "back") closePlayer("back");
    else if (S.player && S.player.live) return;
    else if (action === "play") togglePlay();
    else if (action === "rew") seekBy(-10);
    else if (action === "ff") seekBy(10);
    else if (action === "episodes") togglePlayerDrawer();
    else if (action === "audio") cycleAudio();
    else if (action === "subtitle") cycleSubtitle();
  }
  function onPlayerCompleted() {
    var p = S.player; if (!p) return;
    if (!p.live) PM.saveProgress(p.meta, p.duration, p.duration, true, true);
    document.getElementById("pState").textContent = "Encerrado · voltando…";
    setTimeout(function () { if (S.player === p && p.ended) closePlayer("finished"); }, 1400);
  }
  function closePlayer(reason) {
    var p = S.player; if (!p) return;
    if (!p.live && !p.ended) PM.saveProgress(p.meta, Math.max(1, p.position), p.duration, true, false);
    if (p.ended) PM.saveProgress(p.meta, p.duration, p.duration, true, true);
    clearInterval(playerTimer); playerTimer = null;
    clearTimeout(osdHideTimer); osdHideTimer = null;
    destroyRealVideo();
    S.player = null; playerEl.classList.remove("on"); drawerEl.innerHTML = "";
    if (reason === "home") navigate("home", { homeTop: true });
    else { renderScreen(); focusFirst(); }
  }

  /* ============================ EVENTOS / REMOTE ============================ */
  if (playerEl) playerEl.addEventListener("click", function (ev) {
    if (!S.player) return;
    if (!ev.target.closest("button,.player-drawer")) showPlayerOsd();
  });
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-player-action],[data-player-season],[data-player-episode],[data-player-drawer-close],[data-nav],[data-click],[data-live-cat],[data-vod-cat],[data-series-cat],[data-play-channel],[data-open-vod],[data-open-series],[data-play-vod],[data-play-episode],[data-play-game],[data-fav-toggle],[data-resume-idx],[data-resume-key],[data-season],[data-modal-close],[data-load-more]");
    if (!t) return;
    if (t.hasAttribute("data-player-action")) { handlePlayerAction(t.getAttribute("data-player-action")); return; }
    if (t.hasAttribute("data-player-season")) { var p = S.player; if (p) { p.drawerSeason = t.getAttribute("data-player-season"); var sr = p.meta.series || findSeries(p.meta.series_id || p.meta.id); if (sr) renderPlayerDrawer(sr); } return; }
    if (t.hasAttribute("data-player-episode")) { switchPlayerEpisode(t.getAttribute("data-player-episode")); return; }
    if (t.hasAttribute("data-player-drawer-close")) { closePlayerDrawer(); return; }
    if (t.hasAttribute("data-nav")) {
      var target = t.getAttribute("data-nav");
      navigate(target);
      if (target === "home") S.screenHistory = [];
      return;
    }
    if (t.hasAttribute("data-click")) { handleAction(t.getAttribute("data-click")); return; }
    if (t.hasAttribute("data-live-cat")) { S.selectedCat.live = t.getAttribute("data-live-cat"); pageLimit.live = PAGE_STEP; renderLive(); focusFirst(); return; }
    if (t.hasAttribute("data-vod-cat")) { S.selectedCat.vod = t.getAttribute("data-vod-cat"); pageLimit.vod = PAGE_STEP; renderVod(); focusFirst(); return; }
    if (t.hasAttribute("data-series-cat")) { S.selectedCat.series = t.getAttribute("data-series-cat"); pageLimit.series = PAGE_STEP; renderSeries(); focusFirst(); return; }
    if (t.hasAttribute("data-play-channel")) { playChannel(t.getAttribute("data-play-channel")); return; }
    if (t.hasAttribute("data-open-vod")) { openVod(t.getAttribute("data-open-vod")); return; }
    if (t.hasAttribute("data-open-series")) {
      var sidOpen = t.getAttribute("data-open-series");
      openSeries(sidOpen, { resume: S.screen === "series" && S.selectedCat.series === "history" });
      return;
    }
    if (t.hasAttribute("data-play-vod")) { playVod(t.getAttribute("data-play-vod"), { resume: true }); return; }
    if (t.hasAttribute("data-play-episode")) { var parts = t.getAttribute("data-play-episode").split("|"); playEpisode(parts[0], parts[1], { resume: true }); return; }
    if (t.hasAttribute("data-resume-key")) { resumeByKey(t.getAttribute("data-resume-key")); return; }
    if (t.hasAttribute("data-play-game")) {
      var g = D.games.filter(function (x) { return x.id === t.getAttribute("data-play-game"); })[0];
      var gch = findGameChannel(g);
      if (gch) {
        PM.track("Abriu Jogo", { "Jogo": (g.time1 || g.home) + " x " + (g.time2 || g.away), "Canal": gch.name, "Competicao": g.competicao || g.competition || "" });
        playChannel(gch.id);
      } else toast("Canal transmissor não está na grade atual");
      return;
    }
    if (t.hasAttribute("data-fav-toggle")) {
      var p2 = t.getAttribute("data-fav-toggle").split("|");
      var added = PM.toggleFavorite(p2[0], p2[1], p2[2]);
      toast(added ? "★ Adicionado aos favoritos" : "Removido dos favoritos");
      if (S.modal) {
        checkedFavRender();
      } else renderScreen();
      return;
    }
    if (t.hasAttribute("data-resume-idx")) { resumeByIdx(parseInt(t.getAttribute("data-resume-idx"), 10)); return; }
    if (t.hasAttribute("data-season")) { S.modal.season = t.getAttribute("data-season"); renderSeriesModal(); return; }
    if (t.hasAttribute("data-load-more")) { var kMore = t.getAttribute("data-load-more"); pageLimit[kMore] = (pageLimit[kMore] || PAGE_STEP) + PAGE_STEP; renderScreen(); return; }
    if (t.hasAttribute("data-modal-close")) { closeModal(); focusFirst(); return; }
  });
  function checkedFavRender() {
    if (!S.modal) return;
    if (S.modal.type === "vod") openVod(S.modal.id);
    else if (S.modal.type === "series") renderSeriesModal();
  }
  document.addEventListener("focusin", function (ev) {
    var el = ev.target;
    if (el && el.classList && el.classList.contains("focusable")) updateDetailFromFocus(el);
  });
  document.addEventListener("input", function (ev) {
    if (ev.target && ev.target.id === "searchInput") { S.searchQuery = ev.target.value; renderSearchResults(); }
  });

  function handleAction(a) {
    if (a === "toggle-grouping") { S.prefs.grouping = S.prefs.grouping === "smart" ? "off" : "smart"; PM.savePrefs(); renderSettings(); focusFirst(); return; }
    if (a === "toggle-failover") { S.prefs.failover = S.prefs.failover === "on" ? "off" : "on"; PM.savePrefs(); renderSettings(); focusFirst(); return; }
    if (a === "cycle-quality") {
      var order = ["auto", "HD", "FHD", "SD"];
      var idx = order.indexOf(S.prefs.quality); S.prefs.quality = order[(idx + 1) % order.length];
      PM.savePrefs(); renderSettings(); focusFirst(); return;
    }
    if (a === "cycle-dns") {
      var cur = parseInt(PM.dnsNormalize(S.prefs.dnsProfile), 10) || 0;
      var nxt = String((cur + 1) % 4);
      PM.setDnsProfile(nxt);
      toast("DNS alterado para " + PM.dnsProfileName(nxt));
      renderSettings(); focusFirst(); return;
    }
    if (a === "clear-favs") { S.favs = {}; PM.writeJSON("pm_roku_favs", S.favs); renderFavorites(); focusFirst(); return; }
    if (a === "clear-history") { S.history = []; S.progress = {}; PM.writeJSON("pm_roku_history", []); PM.writeJSON("pm_roku_progress", {}); renderHistory(); focusFirst(); return; }
    if (a === "sync-history") {
      PM.syncAll(function (n) {
        if (Object.keys(S.progress).length === 0) n = PM.seedCrossDeviceDemo();
        toast(n > 0 ? "Sincronizado · " + n + " item(ns) atualizado(s)" : "Histórico já está atualizado");
        if (S.screen === "history") { renderHistory(); focusFirst(); }
      });
      return;
    }
    if (a === "clear-all") { PM.resetLocalData(); toast("Dados locais removidos"); renderScreen(); focusFirst(); return; }
  }

  var Remote = {
    press: function (action) {
      if (!S.authenticated) {
        if (action === "ok") { doPanelCheck(); toast("Verificando liberação…"); }
        else if (action === "back") toast("Aguardando liberação do suporte.");
        return;
      }
      if (S.player) {
        var osdHidden = playerEl.classList.contains("info-off");
        if (S.player.live) {
          if (action === "back") closePlayer("back");
          else if (action === "home") closePlayer("home");
          else if (action === "info") { if (osdHidden) showPlayerOsd(); else playerEl.classList.add("info-off"); }
          else if (action === "ok" || action === "up" || action === "down" || action === "left" || action === "right") {
            if (osdHidden) showPlayerOsd();
            else if (action === "ok") activateFocus();
          }
          return;
        }
        if (osdHidden && (action === "ok" || action === "up" || action === "down" || action === "left" || action === "right" || action === "info")) {
          showPlayerOsd();
          return;
        }
        if (action === "ok") { showPlayerOsd(); activateFocus(); }
        else if (action === "play") { showPlayerOsd(); togglePlay(); }
        else if (action === "back") { if (S.player.drawerOpen) closePlayerDrawer(); else closePlayer("back"); }
        else if (action === "home") closePlayer("home");
        else if (action === "rew") { showPlayerOsd(); seekBy(-10); }
        else if (action === "ff") { showPlayerOsd(); seekBy(10); }
        else if (action === "info") { if (osdHidden) showPlayerOsd(); else playerEl.classList.add("info-off"); }
        else if (action === "left" || action === "right" || action === "up" || action === "down") { showPlayerOsd(); moveFocus(action); }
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
      else if (action === "play") { var fp = currentFocus(); if (fp && (fp.getAttribute("data-play-channel") || fp.getAttribute("data-play-vod"))) fp.click(); }
    },
    power: function () { toast("TV em modo standby"); }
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
    else if (key === " ") { ev.preventDefault(); if (S.player) togglePlay(); }
  });

  /* ============================ SIMULADOR DE TESTE (FORA DA TV) ============================ */
  var simPanel = document.getElementById("simPanel");
  var simStatus = document.getElementById("simStatus");
  var simMac = document.getElementById("simMac");
  var authCheckInFlight = false;
  function setSimStatus(msg) { if (simStatus) simStatus.textContent = msg; }
  function onCatalogUpdate(stage) {
    if (stage === "auth-changed") { renderScreen(); return; }
    if (stage === "offline") {
      PM.syncAll(function (n) {
        if (!S.realCatalogLoaded && Object.keys(S.progress).length === 0) n = PM.seedCrossDeviceDemo();
        if (n > 0 && S.screen !== "player" && !S.player) renderScreen();
      });
      return;
    }
    if (S.screen !== "player" && !S.player && !S.modal) {
      var shouldRender = (stage === "bootstrap" || stage === "sync" || stage === S.screen || (stage === "sports" && S.screen === "home") || S.screen === "search" || S.screen === "favorites" || S.screen === "history");
      if (shouldRender) {
        renderScreen();
        if (stage === "bootstrap") focusFirst();
      }
    }
  }
  function enterHomeAfterAuth() {
    PM.setAuthenticated(true);
    PM.track("Abriu Aplicativo", { "Tela": "Início", "Status": "Ativo" });
    navigate("home", { homeTop: true });
    PM.fetchBootstrapAndCatalogs(onCatalogUpdate);
    setSimStatus("Liberado no Painel · usuário " + S.account.username + (S.account.expires_at ? " · validade " + PM.formatDateBR(S.account.expires_at) : ""));
  }
  function doPanelCheck(opts) {
    opts = opts || {};
    var silent = !!opts.silent;
    if (S.authenticated || authCheckInFlight) return;
    authCheckInFlight = true;
    if (!silent) setSimStatus("Consultando a liberação do MAC " + S.device.mac + "…");
    setActCheckInfo("Consultando o Painel para o MAC " + S.device.mac + "…");
    PM.checkPanelAuth(S.device.mac, function (res) {
      authCheckInFlight = false;
      if (!res || !res.ok) {
        var emsg = (res && res.error) ? res.error : "Verifique a conexão.";
        setActCheckInfo("Não foi possível consultar agora: " + emsg);
        if (!silent) setSimStatus("Não foi possível consultar agora. Verifique a conexão ou use a simulação.");
        return;
      }
      var out = PM.applyPanelAuth(res.data || {});
      if (out.authenticated) {
        enterHomeAfterAuth();
      } else if (out.blocked) {
        PM.track("Acesso Bloqueado pelo Gestor de Clientes", { "Motivo": "Cliente Bloqueado/Inativo no Gestor de Clientes" });
        renderScreen();
        setSimStatus("Aparelho bloqueado no Painel.");
        setActCheckInfo("Aparelho bloqueado no Painel.");
      } else if (out.expired) {
        PM.track("Assinatura Expirada no Gestor de Clientes", { "Motivo": "Assinatura Expirada no Gestor de Clientes" });
        renderScreen();
        setSimStatus("Assinatura expirada no Painel.");
        setActCheckInfo("Assinatura expirada no Painel.");
      } else {
        updateActivationStatus(out);
        setActCheckInfo("Aguardando liberação · última verificação às " + PM.nowTime());
        setSimStatus("Aguardando liberação no Painel" + (out.message ? ": " + out.message : ""));
      }
    });
  }
  /* Liberação automática: consulta inicial + polling a cada 8s + foco/visibilidade.
     Quando o MAC é liberado no Painel, entra sozinho na Home (como no Roku real). */
  function startActivationPolling() {
    if (!S.authenticated) doPanelCheck({ silent: true });
    setInterval(function () {
      if (!S.authenticated && !S.player && !document.hidden) doPanelCheck({ silent: true });
    }, 8000);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && !S.authenticated) doPanelCheck({ silent: true });
    });
    window.addEventListener("focus", function () {
      if (!S.authenticated) doPanelCheck({ silent: true });
    });
  }
  activationEl.addEventListener("click", function (ev) {
    var t = ev.target;
    if (t && (t.id === "actCheck" || (t.closest && t.closest("#actCheck")))) {
      doPanelCheck();
      toast("Verificando liberação…");
    }
  });
  function bindSim() {
    if (!simPanel) return;
    simMac.value = S.device.mac;
    document.getElementById("simToggle").addEventListener("click", function () {
      var open = simPanel.classList.toggle("open");
      simPanel.setAttribute("aria-hidden", open ? "false" : "true");
    });
    document.getElementById("simClose").addEventListener("click", function () {
      simPanel.classList.remove("open"); simPanel.setAttribute("aria-hidden", "true");
    });
    document.getElementById("simApply").addEventListener("click", function () {
      var mac = PM.normMac(simMac.value);
      if (!PM.isMac(mac)) { setSimStatus("Informe um MAC válido no formato AA:BB:CC:DD:EE:FF."); return; }
      if (S.player) closePlayer("nav");
      PM.setMac(mac);
      simMac.value = S.device.mac;
      S.screenHistory = [];
      PM.applyPanelAuth({ authenticated: false, is_pending: true, status: "pending" });
      renderScreen();
      setSimStatus("MAC aplicado. Consultando liberação…");
      doPanelCheck();
    });
    document.getElementById("simCheck").addEventListener("click", doPanelCheck);
    document.getElementById("simApprove").addEventListener("click", function () {
      if (S.player) closePlayer("nav");
      PM.applyPanelAuth({ authenticated: true, username: S.account.username, expires_at: S.account.expires_at });
      enterHomeAfterAuth();
      setSimStatus("Simulado como liberado.");
    });
    document.getElementById("simBlocked").addEventListener("click", function () {
      PM.applyPanelAuth({ authenticated: false, blocked: true, status: "blocked" });
      PM.track("Acesso Bloqueado pelo Gestor de Clientes", { "Motivo": "Cliente Bloqueado/Inativo no Gestor de Clientes" });
      renderScreen();
      setSimStatus("Simulado como bloqueado.");
    });
    document.getElementById("simExpired").addEventListener("click", function () {
      PM.applyPanelAuth({ authenticated: false, expired: true, status: "expired" });
      PM.track("Assinatura Expirada no Gestor de Clientes", { "Motivo": "Assinatura Expirada no Gestor de Clientes" });
      renderScreen();
      setSimStatus("Simulado como expirado.");
    });
    document.getElementById("simClear").addEventListener("click", function () {
      PM.resetLocalData(); renderScreen(); focusFirst();
      setSimStatus("Favoritos, histórico e progresso locais removidos.");
    });
    document.getElementById("simFirst").addEventListener("click", function () {
      if (S.player) closePlayer("nav");
      PM.setAuthenticated(false);
      PM.applyPanelAuth({ authenticated: false, is_pending: true, status: "pending" });
      S.screen = "home"; S.screenHistory = [];
      renderScreen();
      setSimStatus("Primeiro acesso: tela do MAC.");
    });
  }

  // Inicialização
  if (S.authenticated) PM.track("Abriu Aplicativo", { "Tela": "Início", "Status": "Ativo" });
  else PM.track("Abriu Aplicativo", { "Tela": "Primeiro Acesso", "Status": "Aguardando Liberação" });
  PM.track("Preferência de DNS", { "Perfil DNS": PM.dnsNormalize(S.prefs.dnsProfile), "Provedor DNS": PM.dnsProfileName(S.prefs.dnsProfile) });
  bindSim();
  renderScreen();
  setTimeout(focusFirst, 50);
  startActivationPolling();
  if (S.authenticated) {
    PM.fetchBootstrapAndCatalogs(onCatalogUpdate);
  }
  setInterval(function () { var c = document.getElementById("clock"); if (c) c.textContent = PM.nowTime(); }, 30000);
})();
