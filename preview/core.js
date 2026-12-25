/* Play Max Roku Preview — núcleo: identidade fixa, estado, telemetria, favoritos/progresso */
(function () {
  "use strict";
  var LS = window.localStorage;
  var P = window.PM_CONFIG;

  function readJSON(key, fallback) {
    try { var v = LS.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function writeJSON(key, val) { try { LS.setItem(key, JSON.stringify(val)); } catch (e) {} }

  function randomHex(n) {
    var out = ""; var chars = "0123456789abcdef";
    for (var i = 0; i < n; i++) out += chars[Math.floor(Math.random() * 16)];
    return out;
  }

  /* Deriva MAC determinístico (6 bytes, bit locally-administered) a partir do ChannelClientId.
     Espelha a função BrightScript PMDeriveMac (mesma lógica mod 65521/65519/65501). */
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
    var mac = deriveMac(clientId);
    LS.setItem("pm_roku_mac", mac);
    return { clientId: clientId, mac: mac };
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

  var identity = ensureIdentity();
  var S = {
    P: P,
    data: window.PM_DATA,
    identity: identity,
    device: makeDevice(identity),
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
    ticker: "",
    activation: {
      status: "Aguardando Liberação",
      is_pending: true,
      blocked: false,
      expired: false,
      device_key: window.PM_DATA.activation.device_key,
      error: "",
      since: Date.now()
    },
    modal: null,
    player: null,
    screenHistory: []
  };

  function track(eventName, props) {
    var base = {
      "Aplicativo": "PlayMax Roku",
      "Pacote": P.packageName,
      "Versão App": P.version,
      "Código do Dispositivo": S.device.mac,
      "ID de Instalação": S.device.mac,
      "Marca": S.device.brand,
      "Modelo": S.device.model,
      "Sistema": S.device.os,
      "Tipo de Aparelho": S.device.deviceType,
      "Navegador": "BrightScript/SceneGraph",
      "Conexão": S.device.connection.type + " · " + S.device.connection.ssid,
      "Idioma": S.device.locale,
      "País": S.device.country,
      "Usuário": S.data.account.username,
      "Servidor DNS": "dns.ricardtv.top"
    };
    if (props) for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k)) base[k] = props[k];
    var ev = { event: eventName, props: base, ts: new Date().toISOString() };
    S.telemetry.unshift(ev); S.telemetry = S.telemetry.slice(0, 40);
    writeJSON("pm_roku_telemetry", S.telemetry);
    var msg = eventName + " → " + (props && props["Mídia"] ? props["Mídia"] : (props && props["Motivo"] ? props["Motivo"] : "Aptabase/PlayMax_v7"));
    setTicker(msg);
    try { console.log("[Aptabase]", eventName, base); } catch (e) {}
  }

  function setTicker(msg) {
    S.ticker = msg;
    var el = document.getElementById("tickerMsg");
    if (el) el.textContent = msg;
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
  function progressKey(meta) {
    if (!meta) return "";
    if (meta.type === "episode") return "ep:" + String(meta.series_id) + ":" + String(meta.season) + ":" + String(meta.episode_num);
    return meta.type + ":" + String(meta.id);
  }
  function syncProgress(meta, time, dur, completed) {
    var payload = {
      profile_id: S.data.account.username,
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
    S.syncLog.unshift("POST " + P.apiBase + "/api/app/progress?profile_id=" + encodeURIComponent(S.data.account.username) + " · current_time=" + payload.current_time + "s");
    S.syncLog = S.syncLog.slice(0, 8);
    var t = document.getElementById("tickerMsg");
    if (t) setTicker("Progresso salvo (" + Math.floor(time) + "s) → Painel Unificado · perfis + DNS");
  }
  function numOrStr(v) { var n = Number(v); return isFinite(n) && String(n) === String(v) ? n : v; }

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
    if (added) S.favs[key] = { type: type, id: String(id), title: title || "", ts: Date.now() }; else delete S.favs[key];
    writeJSON("pm_roku_favs", S.favs);
    S.syncLog.unshift("POST " + P.apiBase + "/api/app/favorites?profile_id=" + encodeURIComponent(S.data.account.username) + " · " + type + ":" + id + " is_favorite=" + added);
    S.syncLog = S.syncLog.slice(0, 8);
    setTicker((added ? "★ Favorito adicionado" : "☆ Favorito removido") + " · " + (title || id) + " → sincronizado com o Painel");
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
      S.activation.status = "Ativo"; S.activation.is_pending = false; S.activation.blocked = false; S.activation.expired = false;
      track("Abertura do Aplicativo", { "Tela": "Home", "Tipo de Aparelho": "Smart TV", "Status": "Ativo" });
    }
  }

  function nowTime() {
    var d = new Date();
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }

  window.PM = {
    S: S, P: P, track: track, setTicker: setTicker, saveProgress: saveProgress, syncProgress: syncProgress,
    progressKey: progressKey, pushHistory: pushHistory, isFav: isFav, toggleFavorite: toggleFavorite,
    resetLocalData: resetLocalData, setAuthenticated: setAuthenticated, writeJSON: writeJSON, readJSON: readJSON,
    deriveMac: deriveMac, randomHex: randomHex, nowTime: nowTime, ensureIdentity: ensureIdentity, makeDevice: makeDevice
  };
})();
