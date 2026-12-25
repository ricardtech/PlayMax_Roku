' Camada de rede do Play Max Roku - ApiTask assincrona com TLS e timeout
function PMApiHeaders(cfg as Object, device as Object) as Object
    return {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "User-Agent": device.userAgent,
        "X-Client": "PlayMax-Roku/" + cfg.version,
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

' Telemetria obrigatoria: envia evento + snapshot do aparelho para /api/telemetry/device (Aptabase via backend).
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
        event: eventName,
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
    url = PMBuildUrl(cfg.apiBase, "/api/telemetry/device", invalid)
    return PMApiPost(owner, callback, url, headers, body, { type: "telemetry", event: eventName })
end function
