/* Play Max - Roku — núcleo do preview: identidade, estado, sincronização e telemetria */
(function () {
  "use strict";
  var LS = window.localStorage;
  var P = window.PM_CONFIG;
  var MAC_RE = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;

  function readJSON(key, fallback) {
    try { var v = LS.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function writeJSON(key, val) { try { LS.setItem(key, JSON.stringify(val)); } catch (e) {} }
  function randomHex(n) {
    var out = "";
    var chars = "0123456789abcdef";
    for (var i = 0; i < n; i++) out += chars[Math.floor(Math.random() * 16)];
    return out;
  }
  function isMac(v) { return typeof v === "string" && MAC_RE.test(v.toUpperCase()); }
  function normMac(v) { return String(v || "").trim().toUpperCase(); }

  /* Deriva MAC determinístico (6 bytes, bit locally-administered) a partir do ChannelClientId.
     Espelha a função BrightScript PMDeriveMac. */
  function deriveMac(seed) {
    var a = 5381, b = 52711, c = 131;
    for (var i = 0; i < seed.length; i++) {
      var code = seed.charCodeAt(i);
      a = (a * 33 + code) % 65521;
      b = (b * 37 + code + (i + 1)) % 65519;
      c = (c * 41 + code * ((i % 7) + 1)) % 65501;
    }
    var bytes = [2, a % 256, Math.floor(a / 256), b % 256, (Math.floor(b / 256) + c) % 256, (c * 7 + 13) % 256];
    return bytes.map(function (x) { return ("0" + (x & 255).toString(16).toUpperCase()).slice(-2); }).join(":");
  }

  function ensureIdentity() {
    var clientId = LS.getItem("pm_roku_client_id");
    if (!clientId) { clientId = "roku-" + randomHex(12); LS.setItem("pm_roku_client_id", clientId); }
    var override = normMac(LS.getItem("pm_roku_mac_override") || "");
    var mac = isMac(override) ? override : deriveMac(clientId);
    LS.setItem("pm_roku_mac", mac);
    return { clientId: clientId, mac: mac, macOverride: isMac(override) };
  }

  function makeDevice(identity) {
    var wifi = readJSON("pm_roku_wifi", { type: "WiFi", ssid: "Casa_Ricard_5G", ip: "192.168.0.47", gateway: "192.168.0.1", signal: 88 });
    return {
      channelClientId: identity.clientId,
      mac: identity.mac,
      brand: "Roku",
      model: "Roku DVP-11.0 (3810X)",
      os: "RokuOS 11.0.0",
      display: "FHD 1920x1080",
      locale: "pt_BR",
      country: "BR",
      connection: wifi,
      userAgent: P.userAgent,
      deviceType: P.deviceType,
      osFamily: "RokuOS",
      brandCode: "Roku",
      packageName: P.packageName
    };
  }

  function loadAccount() {
    var base = {
      authenticated: !!window.PM_DATA.account.authenticated,
      username: window.PM_DATA.account.username || "Cliente Play Max",
      status: window.PM_DATA.account.status || "Ativo",
      expires_at: window.PM_DATA.account.expires_at || ""
    };
    var saved = readJSON("pm_roku_account", null);
    if (saved && typeof saved === "object") {
      if (saved.username) base.username = saved.username;
      if (saved.status) base.status = saved.status;
      if (saved.expires_at) base.expires_at = saved.expires_at;
    }
    return base;
  }
  function saveAccount() { writeJSON("pm_roku_account", S.account); }

  function loadActivation() {
    var base = { status: "Aguardando Liberação", is_pending: true, blocked: false, expired: false, message: "" };
    var saved = readJSON("pm_roku_activation", null);
    if (saved && typeof saved === "object") {
      base.status = saved.status || base.status;
      base.is_pending = saved.is_pending !== false;
      base.blocked = !!saved.blocked;
      base.expired = !!saved.expired;
      base.message = saved.message || "";
    }
    return base;
  }
  function saveActivation() { writeJSON("pm_roku_activation", S.activation); }

  /* Perfis de DNS Anti-Bloqueio (0..3) — mesmos do backend/PlayMax v7 */
  var DNS_PROFILES = [
    { id: "0", name: "Cloudflare DoH", desc: "DNS Anti-Bloqueio (padrão)" },
    { id: "1", name: "Google DoH", desc: "DNS Anti-Bloqueio" },
    { id: "2", name: "OpenDNS DoH", desc: "DNS Anti-Bloqueio" },
    { id: "3", name: "Provedor (Sistema)", desc: "DNS padrão da conexão" }
  ];
  function dnsNormalize(v) {
    var x = String(v == null ? "" : v).trim();
    return (x === "0" || x === "1" || x === "2" || x === "3") ? x : "0";
  }
  function dnsProfileName(v) {
    var id = dnsNormalize(v);
    for (var i = 0; i < DNS_PROFILES.length; i++) if (DNS_PROFILES[i].id === id) return DNS_PROFILES[i].name;
    return DNS_PROFILES[0].name;
  }
  function dnsProfileLabel(v) {
    var id = dnsNormalize(v);
    return dnsProfileName(id) + " (perfil " + id + ")";
  }
  function loadPrefs() {
    var base = { grouping: "smart", quality: "auto", failover: "on", dnsProfile: "0" };
    var saved = readJSON("pm_roku_prefs", null);
    if (saved && typeof saved === "object") for (var k in base) if (saved[k] !== undefined) base[k] = saved[k];
    base.dnsProfile = dnsNormalize(base.dnsProfile || LS.getItem("pm_roku_dns_profile") || "0");
    return base;
  }
  function savePrefs() {
    writeJSON("pm_roku_prefs", S.prefs);
    if (S.prefs && S.prefs.dnsProfile !== undefined) LS.setItem("pm_roku_dns_profile", dnsNormalize(S.prefs.dnsProfile));
  }

  var identity = ensureIdentity();
  var S = {
    P: P,
    data: window.PM_DATA,
    identity: identity,
    device: makeDevice(identity),
    account: loadAccount(),
    authenticated: readJSON("pm_roku_authenticated", false) === true,
    screen: "home",
    focusMemory: {},
    selectedCat: { live: "all", vod: "all", series: "all" },
    searchQuery: "",
    favs: readJSON("pm_roku_favs", {}),
    progress: readJSON("pm_roku_progress", {}),
    history: readJSON("pm_roku_history", []),
    lastChannel: readJSON("pm_roku_last_channel", null),
    prefs: loadPrefs(),
    telemetry: readJSON("pm_roku_telemetry", []).slice(0, 40),
    syncLog: [],
    activation: loadActivation(),
    modal: null,
    player: null,
    screenHistory: [],
    realCatalogLoaded: false,
    catalogLoading: false,
    lastCdnBlockAt: 0
  };

  function track(eventName, props) {
    var browserUa = (typeof navigator !== "undefined" && navigator.userAgent) ? navigator.userAgent : P.userAgent;
    var base = {
      "Aplicativo": "Play Max - Roku",
      "Pacote": P.packageName,
      "Versão do Aplicativo": P.version,
      "Versão App": P.version,
      "MAC": S.device.mac,
      "Conexão": S.device.connection.type + " · " + S.device.connection.ssid,
      "Idioma": S.device.locale,
      "País": S.device.country,
      "Usuário": S.account.username
    };
    if (props) for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k)) base[k] = props[k];
    if (!base["Mídia"]) base["Mídia"] = base["Canal"] || base["Filme"] || base["Série"] || "";
    var ev = { event: eventName, props: base, ts: new Date().toISOString() };
    S.telemetry.unshift(ev);
    S.telemetry = S.telemetry.slice(0, 40);
    writeJSON("pm_roku_telemetry", S.telemetry);
    if (typeof window.fetch === "function" && P.backendBase) {
      try {
        fetch(P.backendBase + "/api/telemetry/device", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            device_id: S.device.mac,
            platform: "web-preview",
            app_id: "playmax-roku",
            app_version: P.version,
            user_agent: browserUa,
            media_title: base["Mídia"] || undefined,
            category: base["Categoria"] || undefined,
            event: eventName,
            props: base
          })
        }).catch(function () {});
      } catch (e) {}
    }
  }

  function trackCdnProxyBlock(code, mediaTitle) {
    var now = Date.now();
    if (now - S.lastCdnBlockAt < 60000) return;
    S.lastCdnBlockAt = now;
    var reason = "Bloqueado pelo CDN Proxy (403)";
    if (String(code) === "401") reason = "Assinatura Expirada no Gestor de Clientes";
    else if (String(code) === "404") reason = "Usuário Não Encontrado no Gestor de Clientes";
    else if (String(code) === "451" || String(code) === "423") reason = "Cliente Bloqueado/Inativo no Gestor de Clientes";
    track("Acesso Bloqueado pelo CDN Proxy", {
      "Motivo": reason,
      "Mídia": mediaTitle || "",
      "Código de Resposta": String(code || "403")
    });
  }

  function progressKey(meta) {
    if (!meta) return "";
    if (meta.type === "episode") return "ep:" + String(meta.series_id) + ":" + String(meta.season) + ":" + String(meta.episode_num);
    return meta.type + ":" + String(meta.id);
  }
  function saveProgress(meta, time, dur, forceSave, completed) {
    if (!meta || !isFinite(time) || time < 1) return;
    dur = isFinite(dur) && dur > 0 ? dur : 0;
    var comp = !!completed || (dur > 10 && (time / dur >= 0.92 || time >= dur - 2));
    var key = progressKey(meta);
    S.progress[key] = { time: Math.floor(time), duration: Math.floor(dur), completed: comp, updated: Math.floor(Date.now() / 1000) };
    writeJSON("pm_roku_progress", S.progress);
    if (forceSave) syncProgress(meta, time, dur, comp);
  }
  function numOrStr(v) { var n = Number(v); return isFinite(n) && String(n) === String(v) ? n : v; }
  /* Cabeçalhos aceitos pelo CORS do Painel v2/CDN e do backend Roku.
     Não enviar cabeçalhos customizados (x-*) nem User-Agent: o navegador bloqueia no
     preflight; a identidade do aparelho vai no corpo/query (MAC e versão). */
  function apiHeaders(extra) {
    var h = { "Accept": "application/json" };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }
  function versionCodeOf(cfg) {
    cfg = cfg || P;
    if (cfg && cfg.versionCode) return parseInt(cfg.versionCode, 10) || 0;
    var parts = String((cfg && cfg.version) || "0").split(".");
    return (parseInt(parts[0], 10) || 0) * 10000 + (parseInt(parts[1], 10) || 0) * 100 + (parseInt(parts[2], 10) || 0);
  }
  function pushSyncLog(line) {
    S.syncLog.unshift(line);
    S.syncLog = S.syncLog.slice(0, 12);
  }
  function syncProgress(meta, time, dur, completed) {
    var payload = {
      profile_id: S.account.username,
      mac: S.device.mac,
      stream_id: meta.type === "episode" ? numOrStr(meta.id) : numOrStr(meta.id),
      series_id: meta.series_id ? numOrStr(meta.series_id) : 0,
      stream_type: meta.type === "episode" ? "series" : (meta.type === "vod" ? "movie" : meta.type),
      season_num: meta.season ? (parseInt(meta.season, 10) || 1) : 0,
      episode_num: meta.episode_num ? (parseInt(meta.episode_num, 10) || 1) : 0,
      title: meta.title || "",
      current_time: Math.floor(time),
      duration: Math.floor(dur || 0),
      completed: !!completed,
      device: "Play Max - Roku",
      app_version: P.version,
      platform: "Roku"
    };
    pushSyncLog("POST " + P.apiBase + "/progress · " + payload.stream_type + ":" + payload.stream_id + " · " + payload.current_time + "s");
    if (typeof window.fetch !== "function") return;
    try {
      fetch(P.apiBase + "/progress", {
        method: "POST", headers: apiHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(payload)
      }).catch(function () { /* offline: mantém fila local */ });
    } catch (e) {}
  }

  function parseTimestamp(v) {
    if (v == null || v === "") return 0;
    var n = Number(v);
    if (isFinite(n) && n > 100000000) return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
    var t = Date.parse(String(v));
    return isFinite(t) ? Math.floor(t / 1000) : 0;
  }
  function progressRawUpdated(it) {
    var keys = ["updated_at", "updatedAt", "updated", "last_watched", "lastWatched", "watched_at", "last_updated", "lastUpdated"];
    for (var i = 0; i < keys.length; i++) {
      if (it[keys[i]] != null && String(it[keys[i]]) !== "") return it[keys[i]];
    }
    return 0;
  }
  /* Mescla GET /progress do Painel v2 (inclusive itens assistidos em outro app/aparelho). */
  function mergeServerProgressItems(items, opts) {
    opts = opts || {};
    if (!Array.isArray(items)) return 0;
    var merged = 0;
    for (var i = 0; i < items.length; i++) {
      var it = items[i]; if (!it || typeof it !== "object") continue;
      var tp = String(it.stream_type || it.item_type || "").toLowerCase();
      var t = Number(it.current_time != null ? it.current_time : it.time) || 0;
      var dur = Number(it.duration) || 0;
      if (dur > 100000 || t > 86400) { t = t / 1000; if (dur > 0) dur = dur / 1000; }
      t = Math.floor(t);
      if (t < 1) continue;
      var sid = String(it.series_id != null && it.series_id !== "0" && it.series_id !== 0 ? it.series_id : (it.stream_id != null ? it.stream_id : (it.item_id != null ? it.item_id : "")));
      var season = String(it.season_num != null && it.season_num !== "" ? it.season_num : (it.season != null ? it.season : ""));
      var epnum = String(it.episode_num != null && it.episode_num !== "" ? it.episode_num : (it.episode != null ? it.episode : ""));
      var key = "";
      if (tp === "movie" || tp === "vod") key = "vod:" + String(it.stream_id != null ? it.stream_id : (it.item_id != null ? it.item_id : ""));
      else if (tp === "live" || tp === "channel") continue;
      else if (tp === "series" || tp === "episode") {
        if (season && epnum && season !== "0" && epnum !== "0") key = "ep:" + sid + ":" + season + ":" + epnum;
        else key = "series:" + sid;
      }
      if (!key || key === "vod:" || key === "series:") continue;
      var completed = it.completed === true;
      var srvUpdated = parseTimestamp(progressRawUpdated(it)) || Math.floor(Date.now() / 1000);
      var cur = S.progress[key];
      var take = false;
      if (!cur) take = true;
      else {
        var curUpdated = parseTimestamp(cur.updated) || 0;
        var curTime = Number(cur.time) || 0;
        if (srvUpdated >= curUpdated) take = true;
        else if (curUpdated === 0 && t > curTime) take = true;
        if (completed && cur.completed !== true) take = true;
      }
      if (take) {
        S.progress[key] = { time: t, duration: Math.floor(dur), completed: completed, updated: srvUpdated, remote: !!opts.remote, title: it.title || it.stream_title || "" };
        merged++;
      }
    }
    if (merged) writeJSON("pm_roku_progress", S.progress);
    return merged;
  }
  function fetchProgress(cb) {
    if (typeof window.fetch !== "function") { if (cb) cb(0); return; }
    var url = P.apiBase + "/progress?profile_id=" + encodeURIComponent(S.account.username) + "&mac=" + encodeURIComponent(S.device.mac);
    try {
      fetch(url, { headers: apiHeaders() })
        .then(function (r) { return r.text(); })
        .then(function (txt) {
          var parsed = null;
          try { parsed = JSON.parse(txt); } catch (e) { parsed = null; }
          var items = [];
          if (Array.isArray(parsed)) items = parsed;
          else if (parsed && typeof parsed === "object") {
            if (Array.isArray(parsed.items)) items = parsed.items;
            else if (Array.isArray(parsed.progress)) items = parsed.progress;
            else if (parsed.data && Array.isArray(parsed.data.items)) items = parsed.data.items;
            else if (parsed.data && Array.isArray(parsed.data)) items = parsed.data;
            else if (parsed.data && typeof parsed.data === "object") {
              for (var k in parsed.data) if (parsed.data[k] && typeof parsed.data[k] === "object") { var v = parsed.data[k]; if (!v.key) v.key = k; items.push(v); }
            }
          }
          var n = mergeServerProgressItems(items, { remote: true });
          pushSyncLog("GET " + P.apiBase + "/progress · " + n + " item(ns) mesclado(s)");
          cb && cb(n);
        })
        .catch(function () {
          pushSyncLog("GET " + P.apiBase + "/progress · offline (cache local)");
          cb && cb(0);
        });
    } catch (e) { cb && cb(0); }
  }
  /* Semente de demonstração do preview: itens assistidos em outro aparelho da mesma conta. */
  function seedCrossDeviceDemo() {
    if (!window.PM_DATA || !Array.isArray(window.PM_DATA.cross_device_progress)) return 0;
    if (Object.keys(S.progress).length > 0) return 0;
    return mergeServerProgressItems(window.PM_DATA.cross_device_progress, { remote: true });
  }
  function fetchFavorites(cb) {
    if (typeof window.fetch !== "function") { if (cb) cb(0); return; }
    var url = P.apiBase + "/favorites?profile_id=" + encodeURIComponent(S.account.username) + "&mac=" + encodeURIComponent(S.device.mac);
    try {
      fetch(url, { headers: apiHeaders() }).then(function (r) { return r.json(); }).then(function (parsed) {
        var items = Array.isArray(parsed) ? parsed : (parsed && (parsed.items || (parsed.data && (parsed.data.items || parsed.data)))) || [];
        var n = 0;
        if (Array.isArray(items)) for (var i = 0; i < items.length; i++) {
          var it = items[i]; if (!it || typeof it !== "object") continue;
          var tp = String(it.type || it.stream_type || "").toLowerCase();
          if (tp === "movie") tp = "vod";
          if (tp === "channel" || tp === "tv") tp = "live";
          var id = it.id != null ? String(it.id) : (it.stream_id != null ? String(it.stream_id) : (it.series_id != null ? String(it.series_id) : ""));
          if (!tp || !id) continue;
          var key = tp + ":" + id;
          if (!S.favs[key]) { S.favs[key] = { type: tp, id: id, title: it.title || "", ts: Date.now(), remote: true }; n++; }
        }
        if (n) writeJSON("pm_roku_favs", S.favs);
        pushSyncLog("GET " + P.apiBase + "/favorites · " + n + " favorito(s) mesclado(s)");
        cb && cb(n);
      }).catch(function () { cb && cb(0); });
    } catch (e) { cb && cb(0); }
  }
  function syncAll(cb) {
    fetchProgress(function (n) {
      fetchFavorites(function () { cb && cb(n); });
    });
  }

  function pushHistory(meta, time, dur) {
    if (!meta) return;
    var existing = S.progress[progressKey(meta)];
    S.history = [{ type: meta.type, id: String(meta.id), series_id: meta.series_id ? String(meta.series_id) : "", season: meta.season || "", episode_num: meta.episode_num || "", title: meta.title, ts: Date.now() }]
      .concat(S.history.filter(function (h) { return !(h.type === meta.type && String(h.id) === String(meta.id) && String(h.season || "") === String(meta.season || "") && String(h.episode_num || "") === String(meta.episode_num || "")); })).slice(0, 60);
    writeJSON("pm_roku_history", S.history);
    if (meta.type === "live") return;
    if (!existing || existing.completed) {
      var pos = Math.max(1, Math.floor(time || 1));
      S.progress[progressKey(meta)] = { time: pos, duration: Math.floor(dur || 0), completed: false, updated: Math.floor(Date.now() / 1000) };
      writeJSON("pm_roku_progress", S.progress);
      syncProgress(meta, pos, dur || 0, false);
    }
  }

  function isFav(type, id) { return !!S.favs[type + ":" + String(id)]; }
  function toggleFavorite(type, id, title) {
    var key = type + ":" + String(id);
    var added = !S.favs[key];
    if (added) S.favs[key] = { type: type, id: String(id), title: title || "", ts: Date.now() };
    else delete S.favs[key];
    writeJSON("pm_roku_favs", S.favs);
    pushSyncLog("POST " + P.apiBase + "/favorites · " + type + ":" + id + " · " + (added ? "adicionado" : "removido"));
    if (typeof window.fetch === "function") {
      try {
        fetch(P.apiBase + "/favorites", {
          method: "POST", headers: apiHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ profile_id: S.account.username, mac: S.device.mac, type: type === "vod" ? "movie" : type, stream_type: type === "vod" ? "movie" : type, id: numOrStr(id), stream_id: numOrStr(id), title: title || "", action: added ? "add" : "remove", favorite: added })
        }).catch(function () {});
      } catch (e) {}
    }
    return added;
  }

  function setDnsProfile(profile) {
    var id = dnsNormalize(profile);
    S.prefs.dnsProfile = id;
    savePrefs();
    pushSyncLog("POST " + P.backendBase + "/api/dns/preference · perfil " + id + " (" + dnsProfileName(id) + ")");
    if (typeof window.fetch === "function") {
      try {
        fetch(P.backendBase + "/api/dns/preference", {
          method: "POST",
          headers: apiHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ device_id: S.device.mac, profile: parseInt(id, 10) })
        }).catch(function () {});
      } catch (e) {}
    }
    return id;
  }

  function resetLocalData() {
    S.favs = {}; S.progress = {}; S.history = []; S.lastChannel = null;
    writeJSON("pm_roku_favs", S.favs); writeJSON("pm_roku_progress", S.progress);
    writeJSON("pm_roku_history", S.history); writeJSON("pm_roku_last_channel", S.lastChannel);
  }

  function setAuthenticated(v) {
    S.authenticated = !!v;
    writeJSON("pm_roku_authenticated", S.authenticated);
    if (v) {
      S.activation.status = "Ativo";
      S.activation.is_pending = false;
      S.activation.blocked = false;
      S.activation.expired = false;
      S.activation.message = "";
      S.account.status = "Ativo";
      saveActivation();
      saveAccount();
    }
  }

  function setMac(mac) {
    var m = normMac(mac);
    if (!isMac(m)) return false;
    LS.setItem("pm_roku_mac_override", m);
    S.identity = ensureIdentity();
    S.device = makeDevice(S.identity);
    return true;
  }
  function clearMacOverride() {
    LS.removeItem("pm_roku_mac_override");
    S.identity = ensureIdentity();
    S.device = makeDevice(S.identity);
  }

  function formatDateBR(v) {
    if (!v) return "—";
    var s = String(v).trim();
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[3] + "/" + m[2] + "/" + m[1];
    return s;
  }
  function nowTime() {
    var d = new Date();
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }

  function cleanMessage(v) {
    var s = String(v == null ? "" : v).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    if (s.length > 160) s = s.slice(0, 157).trim() + "…";
    return s;
  }
  function firstProfile(d) {
    if (!d || typeof d !== "object") return null;
    var arrs = [d.urls, d.result, d.profiles];
    for (var a = 0; a < arrs.length; a++) {
      if (Array.isArray(arrs[a]) && arrs[a].length && arrs[a][0] && typeof arrs[a][0] === "object") return arrs[a][0];
    }
    return null;
  }
  function extractUsername(d) {
    if (!d || typeof d !== "object") return "";
    var p = firstProfile(d);
    var candidates = [d.username, d.user_name, d.profile_id, d.profile, d.login,
      p && p.username, p && p.user,
      d.data && d.data.username, d.data && d.data.profile_id,
      d.account && d.account.username, d.user && d.user.username];
    for (var i = 0; i < candidates.length; i++) if (typeof candidates[i] === "string" && candidates[i].trim()) return candidates[i].trim();
    return "";
  }
  function extractExpiry(d) {
    if (!d || typeof d !== "object") return "";
    var p = firstProfile(d);
    var candidates = [d.expires_at, d.expiredDate, d.expire_date, d.exp_date, d.expiration, d.expiry_date, d.valid_until,
      p && p.expire_date, p && p.exp_date,
      d.data && d.data.expires_at, d.data && d.data.expiredDate, d.data && d.data.expire_date,
      d.account && d.account.expires_at, d.account && d.account.expire_date];
    for (var i = 0; i < candidates.length; i++) if (candidates[i]) return String(candidates[i]);
    return "";
  }
  function applyPanelAuth(d) {
    d = d && typeof d === "object" ? d : {};
    var status = String(d.status || "").toLowerCase();
    var blocked = d.blocked === true || status === "blocked" || status === "bloqueado";
    var expired = d.expired === true || d.is_expired === true || status === "expired" || status === "expirado";
    var authenticated = d.authenticated === true || d.success === true && d.authenticated !== false && !d.is_pending && status !== "pending";
    if (status === "update_required") {
      return { authenticated: false, pending: true, blocked: false, expired: false, message: "Atualização necessária para este aparelho." };
    }
    var username = extractUsername(d);
    var expiresAt = extractExpiry(d);
    var message = cleanMessage(d.error || d.message || "");
    if (authenticated) {
      if (username) S.account.username = username.replace(/^@/, "");
      if (expiresAt) S.account.expires_at = expiresAt;
      S.account.status = "Ativo";
      S.activation.status = "Ativo";
      S.activation.is_pending = false;
      S.activation.blocked = false;
      S.activation.expired = false;
      S.activation.message = "";
      saveAccount();
      saveActivation();
      return { authenticated: true, pending: false, blocked: false, expired: false, username: S.account.username, expires_at: S.account.expires_at };
    }
    S.authenticated = false;
    writeJSON("pm_roku_authenticated", false);
    if (blocked) {
      S.activation.status = "Bloqueado";
      S.activation.blocked = true;
      S.activation.expired = false;
      S.activation.is_pending = false;
      S.activation.message = message;
      S.account.status = "Bloqueado";
      saveActivation(); saveAccount();
      return { authenticated: false, pending: false, blocked: true, expired: false, message: message };
    }
    if (expired) {
      S.activation.status = "Expirado";
      S.activation.blocked = false;
      S.activation.expired = true;
      S.activation.is_pending = false;
      S.activation.message = message;
      S.account.status = "Expirado";
      saveActivation(); saveAccount();
      return { authenticated: false, pending: false, blocked: false, expired: true, message: message };
    }
    S.activation.status = "Aguardando Liberação";
    S.activation.blocked = false;
    S.activation.expired = false;
    S.activation.is_pending = true;
    S.activation.message = message;
    saveActivation();
    return { authenticated: false, pending: true, blocked: false, expired: false, message: message };
  }

  /* Consulta real ao Painel v2 usando o MAC informado (CORS simples: só Accept/Content-Type). */
  function checkPanelAuth(mac, cb) {
    if (typeof window.fetch !== "function") { cb({ ok: false, error: "Navegador sem suporte a consulta." }); return; }
    var m = normMac(mac || S.device.mac);
    if (!isMac(m)) { cb({ ok: false, error: "MAC inválido." }); return; }
    var body = {
      mac: m, device_code: m, device_id: m, device_type: "Smart TV",
      device_model: "Roku DVP", device_brand: "Roku", os_family: "RokuOS",
      app_name: "Play Max - Roku", app_version: P.version, version_code: versionCodeOf(P),
      platform: "Roku", package_name: P.packageName
    };
    fetch(P.apiBase + "/auth", {
      method: "POST",
      headers: { "Accept": "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (txt) {
        var trimmed = String(txt || "").trim();
        if (!trimmed || trimmed.charAt(0) === "<") {
          /* HTML de desafio/bloqueio do CDN não é resposta da API */
          return { ok: false, httpStatus: r.status, error: "Resposta indisponível no momento." };
        }
        var data = {};
        try { data = JSON.parse(trimmed); } catch (e) { data = { message: cleanMessage(trimmed) }; }
        return { ok: true, httpStatus: r.status, data: data };
      });
    }).then(function (res) { cb(res); })
      .catch(function (e) {
        cb({ ok: false, error: "Falha de conexão com o servidor (" + String(e && e.message ? e.message : e) + ")." });
      });
  }

  function normalizeSeriesItem(sr) {
    if (!sr || typeof sr !== "object") return sr;
    var eps = Array.isArray(sr.episodes) ? sr.episodes : [];
    var seasons = Array.isArray(sr.seasons) && sr.seasons.length ? sr.seasons : [];
    if (!seasons.length && eps.length) {
      var seen = {};
      for (var i = 0; i < eps.length; i++) {
        var sn = String(eps[i].season || "1");
        if (!seen[sn]) { seen[sn] = true; seasons.push(sn); }
      }
    }
    if (!seasons.length) seasons = ["1"];
    return {
      id: String(sr.id != null ? sr.id : (sr.series_id || "")),
      title: sr.title || sr.name || "Série",
      category_id: String(sr.category_id != null ? sr.category_id : ""),
      quality: sr.quality || "HD",
      year: sr.year || "",
      plot: sr.plot || "",
      cover: sr.cover || sr.stream_icon || "",
      seasons: seasons,
      episodes: eps
    };
  }

  function applyBootstrapPayload(d, isFull) {
    if (!d || typeof d !== "object" || d.authenticated === false) return false;
    if (d.account && typeof d.account === "object") {
      if (d.account.username) S.account.username = String(d.account.username).replace(/^@/, "");
      if (d.account.status) S.account.status = d.account.status;
      if (d.account.expires_at) S.account.expires_at = d.account.expires_at;
      saveAccount();
    }
    if (Array.isArray(d.live_categories) && (isFull || d.live_categories.length)) S.data.live_categories = d.live_categories;
    if (Array.isArray(d.channels) && (isFull || d.channels.length)) S.data.channels = d.channels;
    if (Array.isArray(d.vod_categories) && (isFull || d.vod_categories.length)) S.data.vod_categories = d.vod_categories;
    if (Array.isArray(d.vods) && (isFull || d.vods.length)) S.data.vods = d.vods;
    if (Array.isArray(d.series_categories) && (isFull || d.series_categories.length)) S.data.series_categories = d.series_categories;
    if (Array.isArray(d.series) && (isFull || d.series.length)) S.data.series = d.series.map(normalizeSeriesItem);
    if (Array.isArray(d.games) && (isFull || d.games.length)) S.data.games = d.games;
    S.realCatalogLoaded = true;
    return true;
  }

  function fetchJsonSimple(url, cb) {
    if (typeof window.fetch !== "function") { cb(null); return; }
    fetch(url, { headers: { "Accept": "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { cb(d); })
      .catch(function () { cb(null); });
  }

  function fetchBootstrapAndCatalogs(onUpdate) {
    if (!S.authenticated || !P.backendBase) return;
    S.catalogLoading = true;
    var mac = encodeURIComponent(S.device.mac);
    fetchJsonSimple(P.backendBase + "/api/app/bootstrap?device_id=" + mac, function (boot) {
      S.catalogLoading = false;
      if (!boot) { if (onUpdate) onUpdate("offline"); return; }
      if (boot.authenticated === false) {
        if (boot.activation && (boot.activation.blocked || boot.activation.expired || boot.activation.is_pending)) {
          applyPanelAuth(boot.activation);
          if (onUpdate) onUpdate("auth-changed");
        }
        return;
      }
      applyBootstrapPayload(boot, false);
      pushSyncLog("GET " + P.backendBase + "/api/app/bootstrap · catálogo inicial carregado");
      if (onUpdate) onUpdate("bootstrap");

      syncAll(function () { if (onUpdate) onUpdate("sync"); });

      fetchJsonSimple(P.backendBase + "/api/app/catalog/live?device_id=" + mac, function (d) {
        if (d && Array.isArray(d.channels)) {
          if (Array.isArray(d.live_categories)) S.data.live_categories = d.live_categories;
          S.data.channels = d.channels;
          pushSyncLog("GET /api/app/catalog/live · " + d.channels.length + " canais");
          if (onUpdate) onUpdate("live");
        }
      });
      fetchJsonSimple(P.backendBase + "/api/app/catalog/vod?device_id=" + mac, function (d) {
        if (d && Array.isArray(d.vods)) {
          if (Array.isArray(d.vod_categories)) S.data.vod_categories = d.vod_categories;
          S.data.vods = d.vods;
          pushSyncLog("GET /api/app/catalog/vod · " + d.vods.length + " filmes");
          if (onUpdate) onUpdate("vod");
        }
      });
      fetchJsonSimple(P.backendBase + "/api/app/catalog/series?device_id=" + mac, function (d) {
        if (d && Array.isArray(d.series)) {
          if (Array.isArray(d.series_categories)) S.data.series_categories = d.series_categories;
          S.data.series = d.series.map(normalizeSeriesItem);
          pushSyncLog("GET /api/app/catalog/series · " + d.series.length + " séries");
          if (onUpdate) onUpdate("series");
        }
      });
      fetchJsonSimple(P.backendBase + "/api/app/catalog/sports", function (d) {
        if (d && Array.isArray(d.games)) {
          S.data.games = d.games;
          if (onUpdate) onUpdate("sports");
        }
      });
    });
  }

  function fetchSeriesInfo(seriesId, cb) {
    if (!P.backendBase || !seriesId) { if (cb) cb(null); return; }
    var url = P.backendBase + "/api/app/series-info?id=" + encodeURIComponent(seriesId) + "&device_id=" + encodeURIComponent(S.device.mac);
    fetchJsonSimple(url, function (d) {
      var info = (d && d.detail && typeof d.detail === "object") ? d.detail : d;
      if (info && Array.isArray(info.episodes)) {
        for (var i = 0; i < S.data.series.length; i++) {
          if (String(S.data.series[i].id) === String(seriesId)) {
            S.data.series[i].episodes = info.episodes;
            if (Array.isArray(info.seasons) && info.seasons.length) S.data.series[i].seasons = info.seasons;
            else {
              var seen = {}, sns = [];
              for (var j = 0; j < info.episodes.length; j++) {
                var sn = String(info.episodes[j].season || "1");
                if (!seen[sn]) { seen[sn] = true; sns.push(sn); }
              }
              if (sns.length) S.data.series[i].seasons = sns;
            }
            if (info.plot) S.data.series[i].plot = info.plot;
            if (info.cover) S.data.series[i].cover = info.cover;
            if (info.year) S.data.series[i].year = info.year;
            cb && cb(S.data.series[i]);
            return;
          }
        }
      }
      cb && cb(null);
    });
  }

  function fetchVodInfo(vodId, cb) {
    if (!P.backendBase || !vodId) { if (cb) cb(null); return; }
    var url = P.backendBase + "/api/app/vod-info?id=" + encodeURIComponent(vodId) + "&device_id=" + encodeURIComponent(S.device.mac);
    fetchJsonSimple(url, function (d) {
      var info = (d && d.detail && typeof d.detail === "object") ? d.detail : d;
      if (info && typeof info === "object") {
        for (var i = 0; i < S.data.vods.length; i++) {
          if (String(S.data.vods[i].id) === String(vodId)) {
            if (info.plot) S.data.vods[i].plot = info.plot;
            if (info.duration) S.data.vods[i].duration = info.duration;
            if (info.release_date && (!S.data.vods[i].year || String(S.data.vods[i].year).toLowerCase() === "null")) {
              var ym = String(info.release_date).match(/^(\d{4})/);
              if (ym) S.data.vods[i].year = ym[1];
            }
            if (info.year && String(info.year).toLowerCase() !== "null") S.data.vods[i].year = info.year;
            if (info.poster) S.data.vods[i].poster = info.poster;
            cb && cb(S.data.vods[i]);
            return;
          }
        }
      }
      cb && cb(null);
    });
  }

  function fetchChannelEpg(channelId, cb) {
    if (!P.backendBase || !channelId) { if (cb) cb([]); return; }
    var url = P.backendBase + "/api/app/epg?id=" + encodeURIComponent(channelId) + "&device_id=" + encodeURIComponent(S.device.mac);
    fetchJsonSimple(url, function (d) {
      var items = d && Array.isArray(d.items) ? d.items : [];
      if (items.length) S.data.epg[String(channelId)] = items;
      cb && cb(items);
    });
  }

  window.PM = {
    S: S, P: P, track: track, trackCdnProxyBlock: trackCdnProxyBlock,
    saveProgress: saveProgress, syncProgress: syncProgress, progressKey: progressKey,
    pushHistory: pushHistory, isFav: isFav, toggleFavorite: toggleFavorite,
    resetLocalData: resetLocalData, setAuthenticated: setAuthenticated,
    fetchProgress: fetchProgress, fetchFavorites: fetchFavorites, syncAll: syncAll,
    mergeServerProgressItems: mergeServerProgressItems, seedCrossDeviceDemo: seedCrossDeviceDemo,
    savePrefs: savePrefs, dnsNormalize: dnsNormalize, dnsProfileName: dnsProfileName,
    dnsProfileLabel: dnsProfileLabel, setDnsProfile: setDnsProfile, apiHeaders: apiHeaders,
    writeJSON: writeJSON, readJSON: readJSON, deriveMac: deriveMac, randomHex: randomHex,
    nowTime: nowTime, ensureIdentity: ensureIdentity, makeDevice: makeDevice,
    setMac: setMac, clearMacOverride: clearMacOverride, isMac: isMac, normMac: normMac,
    formatDateBR: formatDateBR, checkPanelAuth: checkPanelAuth, applyPanelAuth: applyPanelAuth,
    fetchBootstrapAndCatalogs: fetchBootstrapAndCatalogs, fetchSeriesInfo: fetchSeriesInfo, fetchVodInfo: fetchVodInfo, fetchChannelEpg: fetchChannelEpg
  };
})();
