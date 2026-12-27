' Camada de rede do Play Max - Roku - ApiTask assincrona com TLS e timeout
function PMApiHeaders(cfg as Object, device as Object) as Object
    return {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "User-Agent": device.userAgent,
        "X-Client": "PlayMax-Roku/" + cfg.version,
        "X-App-Version": cfg.version,
        "X-OS-Version": device.osVersion,
        "X-Platform": "Roku",
        "X-Device-Type": "Smart TV",
        "X-Device-Id": device.mac,
        "X-Device-Code": device.mac
    }
end function

function PMQueueApi(owner as Object, callback as String, request as Object) as Object
    task = CreateObject("roSGNode", "ApiTask")
    task.request = request
    owner.appendChild(task)
    task.observeField("response", callback)
    task.control = "RUN"
    return task
end function

function PMApiGet(owner as Object, callback as String, url as String, headers as Object, context as Object) as Object
    return PMQueueApi(owner, callback, {
        method: "GET",
        url: url,
        headers: headers,
        body: "",
        timeout: 25000,
        context: context
    })
end function

function PMApiPost(owner as Object, callback as String, url as String, headers as Object, body as String, context as Object) as Object
    return PMQueueApi(owner, callback, {
        method: "POST",
        url: url,
        headers: headers,
        body: body,
        timeout: 25000,
        context: context
    })
end function

' Nome do evento sempre em portugues, primeira letra maiuscula (evita vazamento de nomes tecnicos).
function PMTelemetryEventName(name as String) as String
    n = PMToStr(name).Trim()
    low = LCase(n)
    if low = "app_open" or low = "abertura do aplicativo" or low = "abriu aplicativo" then return "Abriu Aplicativo"
    if low = "play_channel" or low = "reproduzir canal" then return "Reproduziu Canal"
    if low = "play_movie" or low = "reproduzir filme" then return "Reproduziu Filme"
    if low = "play_series" or low = "reproduzir serie" or low = "reproduzir série" then return "Reproduziu Série"
    if low = "player_quality" or low = "qualidade do streaming" then return "Qualidade de Streaming"
    if low = "buffer_stall" or low = "instabilidade no canal" then return "Instabilidade no Canal"
    if low = "playback_error" or low = "erro de reproducao" or low = "erro de reprodução" then return "Erro de Reprodução"
    if low = "device_blocked" or low = "acesso bloqueado pelo gestor de clientes" then return "Acesso Bloqueado pelo Gestor de Clientes"
    if low = "device_expired" or low = "assinatura expirada no gestor de clientes" then return "Assinatura Expirada no Gestor de Clientes"
    if low = "cdn_proxy_blocked" or low = "acesso bloqueado pelo cdn proxy" then return "Acesso Bloqueado pelo CDN Proxy"
    if low = "speedtest_completed" or low = "teste de velocidade" then return "Teste de Velocidade"
    if low = "profile_select" or low = "selecao de perfil" or low = "seleção de perfil" then return "Seleção de Perfil"
    if low = "login_error" or low = "erro de login" then return "Erro de Login"
    if low = "traffic" or low = "trafego de dados" or low = "tráfego de dados" then return "Tráfego de Dados"
    if n = "" then return "Abriu Aplicativo"
    return UCase(Left(n, 1)) + Mid(n, 2)
end function

' Diagnostico PT-BR de bloqueio pelo CDN Proxy / Cloudflare (mesmo padrao do app PlayMax_v7).
function PMTrackCdnBlock(owner as Object, callback as String, cfg as Object, device as Object, profileId as String, code as String, mediaTitle as String, mediaType as String) as Object
    c = PMToStr(code)
    reason = "Bloqueado pelo CDN Proxy (403)"
    if c = "401" then
        reason = "Assinatura Expirada no Gestor de Clientes"
    else if c = "404" then
        reason = "Usuário Não Encontrado no Gestor de Clientes"
    else if c = "423" or c = "451" then
        reason = "Cliente Bloqueado/Inativo no Gestor de Clientes"
    else if c = "408" or c = "504" then
        reason = "Timeout no CDN Proxy"
    end if
    props = {
        media_title: mediaTitle,
        media_type: mediaType,
        player_state: "blocked",
        error_code: c,
        error_message: reason,
        cdn_reason: reason
    }
    return PMSendTelemetry(owner, callback, cfg, device, invalid, profileId, "Acesso Bloqueado pelo CDN Proxy", props)
end function

' Telemetria obrigatoria: envia evento + snapshot do aparelho para o backend (/api/telemetry/device).
function PMTelemetryProps(device as Object, cfg as Object, eventName as String, eventProps as Object, profileId as String) as Object
    props = {}
    if PMIsAA(eventProps) then
        for each k in eventProps
            props[k] = eventProps[k]
        end for
    end if
    payload = {
        device_id: device.mac,
        platform: "Roku",
        user_agent: device.userAgent,
        app_version: cfg.version,
        app_id: "playmax-roku",
        event: PMTelemetryEventName(eventName),
        username: profileId,
        device_model: device.model,
        device_brand: "Roku",
        os_name: "RokuOS",
        os_version: device.osVersion,
        device_type: "Smart TV",
        locale: device.locale,
        country: device.country,
        device_key: PMToStr(PMGetAA(props, "device_key", "")),
        connection_type: device.connectionLabel,
        current_channel: PMToStr(PMGetAA(props, "media_title", PMGetAA(props, "current_channel", ""))),
        media_type: PMToStr(PMGetAA(props, "media_type", "")),
        category: PMToStr(PMGetAA(props, "category", "")),
        series_name: PMToStr(PMGetAA(props, "series_name", "")),
        episode_name: PMToStr(PMGetAA(props, "episode_name", "")),
        media_id: PMToStr(PMGetAA(props, "media_id", "")),
        media_title: PMToStr(PMGetAA(props, "media_title", "")),
        stream_format: PMToStr(PMGetAA(props, "stream_format", "")),
        player_state: PMToStr(PMGetAA(props, "player_state", "")),
        bitrate_kbps: PMFloat(PMGetAA(props, "bitrate_kbps", 0), 0),
        measured_bitrate_kbps: PMFloat(PMGetAA(props, "measured_bitrate_kbps", 0), 0),
        buffer_ms: PMInt(PMGetAA(props, "buffer_ms", 0), 0),
        playback_ms: PMInt(PMGetAA(props, "playback_ms", 0), 0),
        duration_ms: PMInt(PMGetAA(props, "duration_ms", 0), 0),
        error_code: PMToStr(PMGetAA(props, "error_code", "")),
        error_message: PMToStr(PMGetAA(props, "error_message", "")),
        extra: {
            "Tela": PMToStr(PMGetAA(props, "screen", "")),
            "Bitrate": PMToStr(PMGetAA(props, "bitrate_label", "")),
            "Underruns": PMInt(PMGetAA(props, "underruns", 0), 0),
            "SSID": device.ssid,
            "IP": device.ip,
            "Versão do App": cfg.version,
            "Modelo do Aparelho": device.model,
            "Sistema": "RokuOS " + device.osVersion,
            "Pacote": cfg.packageName
        }
    }
    return payload
end function

function PMSendTelemetry(owner as Object, callback as String, cfg as Object, device as Object, identity as Object, profileId as String, eventName as String, eventProps as Object) as Object
    headers = PMApiHeaders(cfg, device)
    body = FormatJson(PMTelemetryProps(device, cfg, eventName, eventProps, profileId))
    url = PMBuildUrl(PMToStr(PMGetAA(cfg, "backendBase", PMGetAA(cfg, "apiBase", ""))), "/api/telemetry/device", invalid)
    return PMApiPost(owner, callback, url, headers, body, { type: "telemetry", event: eventName })
end function
