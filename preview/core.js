/* Play Max Roku — núcleo do preview: identidade, estado, sincronização e telemetria */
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
      deviceType: P.deviceType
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
    prefs: readJSON("pm_roku_prefs", { grouping: "smart", quality: "auto", failover: "on" }),
    telemetry: readJSON("pm_roku_telemetry", []).slice(0, 40),
    syncLog: [],
    activation: loadActivation(),
    modal: null,
    player: null,
    screenHistory: [],
    lastCdnBlockAt: 0
  };

  function track(eventName, props) {
    var base = {
      "Aplicativo": "PlayMax Roku",
      "Pacote": P.packageName,
      "Versão do Aplicativo": P.version,
      "MAC": S.device.mac,
      "Marca": S.device.brand,
      "Modelo": S.device.model,
      "Sistema": S.device.os,
      "Tipo de Aparelho": S.device.deviceType,
      "Conexão": S.device.connection.type + " · " + S.device.connection.ssid,
      "Idioma": S.device.locale,
      "País": S.device.country,
      "Usuário": S.account.username
    };
    if (props) for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k)) base[k] = props[k];
    var ev = { event: eventName, props: base, ts: new Date().toISOString() };
    S.telemetry.unshift(ev);
    S.telemetry = S.telemetry.slice(0, 40);
    writeJSON("pm_roku_telemetry", S.telemetry);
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
    S.progress[key] = { time: Math.floor(time), duration: Math.floor(dur), completed: comp, updated: Date.now() };
    writeJSON("pm_roku_progress", S.progress);
    if (forceSave) syncProgress(meta, time, dur, comp);
  }
  function numOrStr(v) { var n = Number(v); return isFinite(n) && String(n) === String(v) ? n : v; }
  function syncProgress(meta, time, dur, completed) {
    var payload = {
      profile_id: S.account.username,
      stream_id: meta.type === "episode" ? numOrStr(meta.series_id) : numOrStr(meta.id),
      series_id: meta.series_id ? numOrStr(meta.series_id) : 0,
      stream_type: meta.type === "episode" ? "series" : (meta.type === "vod" ? "movie" : meta.type),
      season_num: meta.season ? (parseInt(meta.season, 10) || 1) : 0,
      episode_num: meta.episode_num ? (parseInt(meta.episode_num, 10) || 1) : 0,
      current_time: Math.floor(time),
      duration: Math.floor(dur || 0),
      completed: !!completed,
      device: "Play Max Roku"
    };
    S.syncLog.unshift("POST " + P.apiBase + "/progress · " + payload.stream_type + ":" + payload.stream_id + " · " + payload.current_time + "s");
    S.syncLog = S.syncLog.slice(0, 8);
  }

  function pushHistory(meta) {
    if (!meta) return;
    S.history = [{ type: meta.type, id: String(meta.id), series_id: meta.series_id ? String(meta.series_id) : "", season: meta.season || "", episode_num: meta.episode_num || "", title: meta.title, ts: Date.now() }]
      .concat(S.history.filter(function (h) { return !(h.type === meta.type && String(h.id) === String(meta.id) && String(h.season || "") === String(meta.season || "") && String(h.episode_num || "") === String(meta.episode_num || "")); })).slice(0, 60);
    writeJSON("pm_roku_history", S.history);
    syncProgress(meta, 1, 0, false);
  }

  function isFav(type, id) { return !!S.favs[type + ":" + String(id)]; }
  function toggleFavorite(type, id, title) {
    var key = type + ":" + String(id);
    var added = !S.favs[key];
    if (added) S.favs[key] = { type: type, id: String(id), title: title || "", ts: Date.now() };
    else delete S.favs[key];
    writeJSON("pm_roku_favs", S.favs);
    S.syncLog.unshift("POST " + P.apiBase + "/favorites · " + type + ":" + id + " · " + (added ? "adicionado" : "removido"));
    S.syncLog = S.syncLog.slice(0, 8);
    return added;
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

  /* Consulta real ao Painel v2 usando o MAC informado. */
  function checkPanelAuth(mac, cb) {
    if (typeof window.fetch !== "function") { cb({ ok: false, error: "Navegador sem suporte a consulta." }); return; }
    var m = normMac(mac || S.device.mac);
    if (!isMac(m)) { cb({ ok: false, error: "MAC inválido." }); return; }
    fetch(P.apiBase + "/version?app_id=playmax", { headers: { "Accept": "application/json" } })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .catch(function () { return {}; })
      .then(function (ver) {
        var appVersion = (ver && typeof ver.version === "string" && ver.version) || (ver && typeof ver.app_version === "string" && ver.app_version) || "7.3.1";
        var versionCode = parseInt((ver && (ver.version_code || ver.versionCode)) || 70301, 10) || 70301;
        var body = {
          mac: m, device_code: m, device_id: m, device_type: "Smart TV",
          device_model: "Roku DVP", device_brand: "Roku", os_family: "RokuOS",
          app_name: "Play Max", app_version: appVersion, version_code: versionCode,
          platform: "Roku", package_name: P.packageName
        };
        return fetch(P.apiBase + "/auth", {
          method: "POST",
          headers: {
            "Accept": "application/json", "Content-Type": "application/json",
            "x-device-code": m, "x-device-type": "Smart TV", "x-platform": "Roku",
            "x-os-family": "RokuOS"
          },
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
        });
      })
      .then(function (res) { cb(res); })
      .catch(function (e) { cb({ ok: false, error: String(e && e.message ? e.message : e) }); });
  }

  window.PM = {
    S: S, P: P, track: track, trackCdnProxyBlock: trackCdnProxyBlock,
    saveProgress: saveProgress, syncProgress: syncProgress, progressKey: progressKey,
    pushHistory: pushHistory, isFav: isFav, toggleFavorite: toggleFavorite,
    resetLocalData: resetLocalData, setAuthenticated: setAuthenticated,
    writeJSON: writeJSON, readJSON: readJSON, deriveMac: deriveMac, randomHex: randomHex,
    nowTime: nowTime, ensureIdentity: ensureIdentity, makeDevice: makeDevice,
    setMac: setMac, clearMacOverride: clearMacOverride, isMac: isMac, normMac: normMac,
    formatDateBR: formatDateBR, checkPanelAuth: checkPanelAuth, applyPanelAuth: applyPanelAuth
  };
})();
