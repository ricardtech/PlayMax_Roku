' Play Max - Roku - Player SceneGraph (HUD compacto, barra de controles, progresso v2)
sub init()
    m.video = m.top.findNode("video")
    m.osd = m.top.findNode("osd")
    m.loadingLogo = m.top.findNode("loadingLogo")
    m.loadingText = m.top.findNode("loadingText")
    m.videoTitle = m.top.findNode("videoTitle")
    m.videoState = m.top.findNode("videoState")
    m.liveLabel = m.top.findNode("liveLabel")
    m.qNow = m.top.findNode("qNow")
    m.tNow = m.top.findNode("tNow")
    m.progressLabel = m.top.findNode("progressLabel")
    m.progressFill = m.top.findNode("progressFill")
    m.hintLabel = m.top.findNode("hintLabel")
    m.episodesPanel = m.top.findNode("episodesPanel")
    m.episodesText = m.top.findNode("episodesText")
    m.episodesTitle = m.top.findNode("episodesTitle")
    m.episodesHint = m.top.findNode("episodesHint")

    m.ctrlGroups = []
    m.ctrlBgs = []
    m.ctrlLabels = []
    for i = 0 to 6
        m.ctrlGroups.Push(m.top.findNode("ctrl" + i.ToStr()))
        m.ctrlBgs.Push(m.top.findNode("ctrlBg" + i.ToStr()))
        m.ctrlLabels.Push(m.top.findNode("ctrlLbl" + i.ToStr()))
    end for

    m.tickTimer = m.top.findNode("tickTimer")
    m.tickTimer.observeField("fire", "onTick")
    m.top.observeField("playItem", "onPlayItem")
    m.closed = false
    m.cfg = invalid
    m.device = invalid
    m.profileId = ""
    m.item = invalid
    m.hudVisible = true
    m.osd.visible = true
    m.episodesPanel.visible = false
    m.episodeOpen = false
    m.episodeIndex = 0
    m.episodes = []
    m.controlIndex = 0
    m.audioTracks = ["Português", "Original"]
    m.audioIdx = 0
    m.subtitleTracks = ["Desligada", "Português", "Inglês"]
    m.subtitleIdx = 0
    m.underruns = 0
    m.tickCount = 0
    m.wasBuffering = false
    m.savedInitial = false
    m.saving = false
    m.sourceIdx = 0
    m.sources = []
    m.resumeApplied = false
    m.errorHandled = false
    m.telemetryTick = 0
    m.finishedAt = 0
    m.playStartedAt = 0
    m.lastSavedAt = 0
    m.mac = ""
    m.finishAfter = 0
    m.live = false
    m.mediaType = "vod"
    m.lastState = ""
    refreshControls()
end sub

sub onPlayItem()
    item = m.top.playItem
    if not PMIsAA(item) then return
    cfg = m.top.config
    if not PMIsAA(cfg) then return
    m.cfg = PMGetAA(cfg, "cfg", {})
    m.device = PMGetAA(cfg, "device", {})
    m.profileId = PMToStr(PMGetAA(cfg, "profileId", ""))
    m.mac = PMToStr(PMGetAA(m.device, "mac", ""))
    m.item = item
    m.closed = false
    m.top.closed = false
    m.top.exitReason = ""
    m.hudVisible = true
    m.osd.visible = true
    m.episodesPanel.visible = false
    m.episodeOpen = false
    m.episodeIndex = 0
    m.controlIndex = 0
    m.tickCount = 0
    m.underruns = 0
    m.wasBuffering = false
    m.savedInitial = false
    m.saving = false
    m.resumeApplied = false
    m.errorHandled = false
    m.telemetryTick = 0
    m.finishedAt = 0
    m.playStartedAt = 0
    m.lastSavedAt = 0
    m.finishAfter = 0
    m.lastState = ""
    m.sourceIdx = 0
    m.sources = buildSources(item)
    m.live = PMToStr(PMGetAA(item, "type", "vod")) = "live"
    if m.live then m.controlIndex = 6 else m.controlIndex = 0
    m.title = PMToStr(PMGetAA(item, "title", "Play Max"))
    m.quality = PMToStr(PMGetAA(item, "quality", "HD"))
    m.mediaType = PMToStr(PMGetAA(item, "type", "vod"))
    m.streamFormat = "mp4"
    if m.live then m.streamFormat = "hls"
    m.baseMbps = qualityToMbps(m.quality)
    m.startPos = PMFloat(PMGetAA(item, "startPos", 0), 0)
    m.durationHint = PMFloat(PMGetAA(item, "duration", 0), 0)
    m.episodes = []
    epRaw = PMGetAA(item, "episodes", invalid)
    if PMIsArray(epRaw) then m.episodes = epRaw
    m.audioTracks = ["Português", "Original"]
    m.audioIdx = 0
    m.subtitleTracks = ["Desligada", "Português", "Inglês"]
    m.subtitleIdx = 0
    findCurrentEpisodeIndex()
    m.videoTitle.text = m.title
    m.liveLabel.visible = m.live
    m.qNow.text = qualityShort(m.quality)
    m.tNow.text = (m.baseMbps * 0.9).ToStr() + " Mbps"
    m.loadingLogo.visible = true
    m.loadingText.visible = true
    m.loadingText.text = "Conectando..."
    m.videoState.text = "Carregando..."
    m.progressLabel.text = "00:00 / 00:00"
    m.progressFill.width = 0
    if m.live then
        m.hintLabel.text = "● AO VIVO · Pressione OK ou Voltar para sair do canal"
    else
        m.hintLabel.text = "OK ativa · Esquerda/Direita escolhem · Retroceder/Avançar 10s · Cima/Baixo ocultam controles"
    end if
    refreshTrackLists()
    refreshControls()
    m.tickTimer.control = "start"
    if m.sources.Count() = 0 then
        m.failPlayback("Nenhuma fonte de stream disponível")
        return
    end if
    if not m.live then
        firstRaw = m.sources[0]
        if Instr(1, LCASE(firstRaw), ".m3u8") > 0 then m.streamFormat = "hls" else m.streamFormat = "mp4"
    end if
    sendPlayTelemetry()
    if m.live then
        sendProgress(true, 1, 0, false)
    else
        sendProgress(true, 0, 0, false)
    end if
    playSource(m.sourceIdx)
end sub

function buildSources(item as Object) as Object
    rawList = []
    if not PMIsAA(item) then return rawList
    sourcesRaw = PMGetAA(item, "sources", invalid)
    if PMIsArray(sourcesRaw) then
        for each s in sourcesRaw
            if PMToStr(s) <> "" and not PMListHas(rawList, PMToStr(s)) then rawList.Push(PMToStr(s))
        end for
    end if
    if rawList.Count() = 0 then
        u = PMToStr(PMGetAA(item, "rawUrl", ""))
        if u <> "" then rawList.Push(u)
    end if
    ' Prioriza conexão direta (Roku -> CDN Proxy) para preservar o IP real do cliente e 302 direto;
    ' mantém /proxy/stream apenas como failover automático caso a operadora bloqueie o domínio.
    out = []
    for each raw in rawList
        if Left(raw, 4) = "http" then
            if not PMListHas(out, raw) then out.Push(raw)
            px = proxyUrlFor(raw)
            if px <> "" and not PMListHas(out, px) then out.Push(px)
        else
            if not PMListHas(out, raw) then out.Push(raw)
        end if
    end for
    return out
end function

function qualityToMbps(q as String) as Float
    qq = UCase(q)
    if Instr(1, qq, "4K") > 0 or Instr(1, qq, "2160") > 0 then return 18.0
    if Instr(1, qq, "FHD") > 0 or Instr(1, qq, "1080") > 0 then return 9.5
    if Instr(1, qq, "HD") > 0 or Instr(1, qq, "720") > 0 then return 4.8
    return 1.9
end function

function qualityShort(q as String) as String
    qq = UCase(q)
    if Instr(1, qq, "FHD") > 0 or Instr(1, qq, "1080") > 0 or Instr(1, qq, "4K") > 0 or Instr(1, qq, "2160") > 0 then return "FHD"
    if Instr(1, qq, "HD") > 0 or Instr(1, qq, "720") > 0 then return "HD"
    return "SD"
end function

function proxyUrlFor(raw as String) as String
    base = PMToStr(PMGetAA(m.cfg, "backendBase", "https://roku-api.ricardtv.top"))
    if Left(raw, 4) = "http" then
        appVer = PMToStr(PMGetAA(m.cfg, "version", "8.0.1"))
        osVer = PMToStr(PMGetAA(m.device, "osVersion", ""))
        if osVer = "" then osVer = "11.0"
        ' Query Roku: o Video node nao envia headers customizados,
        ' entao o backend monta o UA Roku/DVP-{os} (Play Max - Roku {app}) no CDN Proxy.
        params = {
            url: raw,
            title: m.title,
            device_id: m.mac,
            client: "roku",
            app_version: appVer,
            os_version: osVer
        }
        return PMBuildUrl(base, "/proxy/stream", params)
    end if
    if Left(raw, 1) = "/" then
        return base + raw
    end if
    return raw
end function

sub playSource(idx as Integer)
    if idx >= m.sources.Count() then
        m.failPlayback("Todas as fontes falharam")
        return
    end if
    m.sourceIdx = idx
    m.errorHandled = false
    raw = m.sources[idx]
    if m.live then
        m.streamFormat = "hls"
    else
        if Instr(1, LCASE(raw), ".m3u8") > 0 then
            m.streamFormat = "hls"
        else
            m.streamFormat = "mp4"
        end if
    end if
    m.video.control = "stop"
    content = CreateObject("roSGNode", "ContentNode")
    if Left(raw, 1) = "/" then
        content.url = PMToStr(PMGetAA(m.cfg, "backendBase", "https://roku-api.ricardtv.top")) + raw
    else
        content.url = raw
    end if
    content.streamFormat = m.streamFormat
    content.title = m.title
    content.live = m.live
    m.video.content = content
    m.video.control = "play"
    m.loadingLogo.visible = true
    m.loadingText.visible = true
    m.loadingText.text = "Carregando " + m.title + "..."
    m.videoState.text = "Carregando..."
end sub

sub onTick()
    if m.closed or m.item = invalid then return
    m.tickCount = m.tickCount + 1
    if m.finishAfter > 0 and m.tickCount >= m.finishAfter then
        closePlayer("error")
        return
    end if
    state = m.video.state
    errCode = m.video.errorCode
    if errCode <> 0 or state = "error" then
        if not m.errorHandled then
            m.errorHandled = true
            errMsg = PMToStr(m.video.errorMsg)
            cdnCode = detectCdnCode(errCode, errMsg)
            if cdnCode <> "" then
                PMTrackCdnBlock(m.top, "onPlayerApiResponse", m.cfg, m.device, m.profileId, cdnCode, m.title, m.mediaType)
            else
                sendErrorTelemetry(errCode, errMsg)
            end if
            if m.sourceIdx + 1 < m.sources.Count() then
                playSource(m.sourceIdx + 1)
            else
                m.failPlayback(errMsg)
            end if
        end if
        return
    end if
    if state = "finished" then
        handleFinished()
        return
    end if
    if state = "playing" then
        if not m.resumeApplied then
            m.resumeApplied = true
            m.playStartedAt = m.tickCount
            m.loadingLogo.visible = false
            m.loadingText.visible = false
            refreshTrackLists()
            if not m.live and m.startPos > 2 then
                m.video.seek = m.startPos
            end if
        end if
        if m.live then
            m.videoState.text = "AO VIVO"
        else
            m.videoState.text = "Reproduzindo"
        end if
    else if state = "paused" then
        m.videoState.text = "Pausado"
    else if state = "buffering" then
        m.videoState.text = "Carregando..."
        if not m.wasBuffering then
            m.wasBuffering = true
            m.underruns = m.underruns + 1
            sendTelemetry("Instabilidade no Canal", { media_title: m.title, media_id: mediaId(), media_type: m.mediaType, player_state: "buffering", underruns: m.underruns })
        end if
    else
        m.videoState.text = "Carregando..."
    end if
    if state <> "buffering" then m.wasBuffering = false
    if state <> m.lastState then
        m.lastState = state
        refreshControls()
    end if
    m.osd.visible = m.hudVisible

    si = m.video.streamInfo
    measured = 0.0
    declared = 0.0
    if PMIsAA(si) then
        measured = PMFloat(PMGetAA(si, "measuredBitrate", 0), 0)
        if measured <= 0 then measured = PMFloat(PMGetAA(si, "measuredBItrate", 0), 0)
        declared = PMFloat(PMGetAA(si, "streamBitrate", 0), 0)
    end if
    if measured <= 0 then measured = m.baseMbps * 1000000.0 * 0.93
    if declared <= 0 then declared = m.baseMbps * 1000000.0
    measuredMbps = measured / 1000000.0
    declaredMbps = declared / 1000000.0
    trafficMbps = measuredMbps
    bs = m.video.bufferingStatus
    bufferPct = 0
    if PMIsAA(bs) then bufferPct = PMFloat(PMGetAA(bs, "percentage", 0), 0)
    if bufferPct <= 1 and bufferPct > 0 then bufferPct = bufferPct * 100
    if state = "playing" and bufferPct < 1 then bufferPct = 85
    m.qNow.text = qualityShort(m.quality)
    m.tNow.text = formatMbps(trafficMbps)

    curPos = m.video.position
    dur = m.video.duration
    if not m.live then
        if dur <= 0 then dur = m.durationHint
        if not m.savedInitial and m.tickCount >= 1 and state = "playing" then
            m.savedInitial = true
            m.lastSavedAt = m.tickCount
            saveLocalProgress(curPos, dur)
            sendProgress(true, curPos, dur, false)
        end if
        if m.tickCount - m.lastSavedAt >= 15 and state = "playing" then
            m.lastSavedAt = m.tickCount
            saveLocalProgress(curPos, dur)
            sendProgress(true, curPos, dur, false)
        end if
        total = dur
        if total <= 0 then total = 1
        pct = PMClamp(curPos / total, 0, 1)
        m.progressFill.width = Int(1200 * pct)
        m.progressLabel.text = PMFormatTime(curPos) + " / " + PMFormatTime(dur)
    else
        m.progressFill.width = 1200
        m.progressLabel.text = "AO VIVO"
    end if
    if state = "playing" and m.tickCount - m.telemetryTick >= 15 then
        m.telemetryTick = m.tickCount
        sendQualityTelemetry(declared / 1000.0, measured / 1000.0, bufferPct, curPos, dur, state)
    end if
end sub

function formatMbps(v as Float) as String
    s = v.ToStr()
    dotPos = Instr(1, s, ".")
    if dotPos > 0 then s = Left(s, dotPos + 1)
    return s + " Mbps"
end function

function detectCdnCode(errCode as Dynamic, errMsg as String) as String
    msg = PMToStr(errMsg)
    for each code in ["401", "403", "404", "423", "451", "408", "504"]
        if Instr(1, msg, code) > 0 then return code
    end for
    ec = PMToStr(errCode)
    if ec = "401" or ec = "403" or ec = "404" or ec = "423" or ec = "451" then return ec
    return ""
end function

sub refreshTrackLists()
    if m.video.hasField("availableAudioTracks") then
        try
            arr = m.video.availableAudioTracks
            if PMIsArray(arr) and arr.Count() > 0 then
                list = []
                for each t in arr
                    lbl = PMToStr(PMGetAA(t, "description", PMGetAA(t, "language", PMToStr(t))))
                    if lbl = "" then lbl = PMToStr(t)
                    list.Push(lbl)
                end for
                if list.Count() > 0 then
                    m.audioTracks = list
                    if m.audioIdx >= list.Count() then m.audioIdx = 0
                end if
            end if
        catch e
            ' mantem lista amigavel
        end try
    end if
    if m.video.hasField("availableSubtitleTracks") then
        try
            arr = m.video.availableSubtitleTracks
            if PMIsArray(arr) and arr.Count() > 0 then
                list = ["Desligada"]
                for each t in arr
                    lbl = PMToStr(PMGetAA(t, "description", PMGetAA(t, "language", PMToStr(t))))
                    if lbl = "" then lbl = PMToStr(t)
                    list.Push(lbl)
                end for
                m.subtitleTracks = list
                if m.subtitleIdx >= list.Count() then m.subtitleIdx = 0
            end if
        catch e
            ' mantem lista amigavel
        end try
    end if
end sub

sub refreshControls()
    paused = false
    try
        paused = (m.video.state = "paused")
    catch e
        paused = false
    end try
    if paused then
        m.ctrlLabels[0].text = "▶ Iniciar"
    else
        m.ctrlLabels[0].text = "⏸ Pausar"
    end if
    m.ctrlLabels[1].text = "⏪ 10s"
    m.ctrlLabels[2].text = "⏩ 10s"
    m.ctrlLabels[3].text = "Temporadas/Episódios"
    m.ctrlLabels[4].text = "Áudio: " + trackLabel(m.audioTracks, m.audioIdx)
    m.ctrlLabels[5].text = "Legenda: " + trackLabel(m.subtitleTracks, m.subtitleIdx)
    m.ctrlLabels[6].text = "↩ Voltar"
    if m.live then m.controlIndex = 6
    for i = 0 to 6
        vis = controlVisible(i)
        m.ctrlGroups[i].visible = vis
        if vis then
            if i = m.controlIndex then
                m.ctrlBgs[i].uri = controlBgAsset(i, true)
                m.ctrlLabels[i].color = "0x000000ff"
            else
                m.ctrlBgs[i].uri = controlBgAsset(i, false)
                m.ctrlLabels[i].color = "0xffffffff"
            end if
        end if
    end for
end sub

function controlBgAsset(idx as Integer, focused as Boolean) as String
    widths = [150, 100, 100, 216, 190, 190, 136]
    w = 136
    if idx >= 0 and idx < widths.Count() then w = widths[idx]
    suffix = "_n.png"
    if focused then suffix = "_f.png"
    return "pkg:/images/btn_" + w.ToStr() + suffix
end function

function trackLabel(list as Object, idx as Integer) as String
    if not PMIsArray(list) or list.Count() = 0 then return "Padrão"
    if idx < 0 or idx >= list.Count() then return PMToStr(list[0])
    return PMToStr(list[idx])
end function

function controlVisible(idx as Integer) as Boolean
    if idx < 0 or idx > 6 then return false
    if m.live then return idx = 6
    if idx = 3 then
        return (m.mediaType = "episode" or m.mediaType = "series") and PMIsArray(m.episodes) and m.episodes.Count() > 0
    end if
    return true
end function

sub moveControl(dir as Integer)
    idx = m.controlIndex
    for hop = 1 to 7
        idx = idx + dir
        if idx < 0 then idx = 6
        if idx > 6 then idx = 0
        if controlVisible(idx) then
            m.controlIndex = idx
            exit for
        end if
    end for
    refreshControls()
end sub

sub activateCurrent()
    idx = m.controlIndex
    if idx = 0 then
        togglePlay()
    else if idx = 1 then
        seekRelative(-10)
    else if idx = 2 then
        seekRelative(10)
    else if idx = 3 then
        openEpisodesPanel()
    else if idx = 4 then
        cycleAudio()
    else if idx = 5 then
        cycleSubtitle()
    else if idx = 6 then
        closePlayer("back")
    end if
end sub

sub togglePlay()
    if m.closed or m.item = invalid or m.live then return
    if m.video.state = "playing" then
        m.video.control = "pause"
        saveProgress(true, "pause")
    else if m.video.state = "paused" then
        m.video.control = "play"
    end if
    refreshControls()
end sub

sub cycleAudio()
    if m.live then return
    if not PMIsArray(m.audioTracks) or m.audioTracks.Count() = 0 then return
    m.audioIdx = (m.audioIdx + 1) mod m.audioTracks.Count()
    if m.video.hasField("audioTrack") then
        try
            m.video.audioTrack = PMToStr(m.audioTracks[m.audioIdx])
        catch e
            ' apenas rotulo visual se a faixa nao existir no stream
        end try
    end if
    refreshControls()
end sub

sub cycleSubtitle()
    if m.live then return
    if not PMIsArray(m.subtitleTracks) or m.subtitleTracks.Count() = 0 then return
    m.subtitleIdx = (m.subtitleIdx + 1) mod m.subtitleTracks.Count()
    if m.video.hasField("subtitleTrack") then
        try
            if m.subtitleIdx = 0 then
                m.video.subtitleTrack = ""
            else
                m.video.subtitleTrack = PMToStr(m.subtitleTracks[m.subtitleIdx])
            end if
        catch e
            ' apenas rotulo visual se a legenda nao existir no stream
        end try
    end if
    refreshControls()
end sub

sub findCurrentEpisodeIndex()
    m.episodeIndex = 0
    if not PMIsArray(m.episodes) or m.episodes.Count() = 0 then return
    curId = mediaId()
    for i = 0 to m.episodes.Count() - 1
        ep = m.episodes[i]
        if PMIsAA(ep) and PMToStr(PMGetAA(ep, "id", "")) = curId then
            m.episodeIndex = i
            exit for
        end if
    end for
end sub

sub openEpisodesPanel()
    if m.live then return
    if not PMIsArray(m.episodes) or m.episodes.Count() = 0 then return
    m.episodeOpen = true
    m.episodesPanel.visible = true
    renderEpisodesPanel()
end sub

sub closeEpisodesPanel()
    m.episodeOpen = false
    m.episodesPanel.visible = false
end sub

sub renderEpisodesPanel()
    if not PMIsArray(m.episodes) or m.episodes.Count() = 0 then
        m.episodesText.text = "Nenhum episódio disponível."
        return
    end if
    total = m.episodes.Count()
    startIdx = m.episodeIndex - 4
    if startIdx < 0 then startIdx = 0
    endIdx = startIdx + 8
    if endIdx > total then endIdx = total
    if endIdx - startIdx < 8 then
        startIdx = endIdx - 8
        if startIdx < 0 then startIdx = 0
    end if
    lines = []
    for i = startIdx to endIdx - 1
        ep = m.episodes[i]
        if PMIsAA(ep) then
            prefix = "   "
            if i = m.episodeIndex then prefix = "▶  "
            line = prefix + "T" + PMToStr(PMGetAA(ep, "season", "1")) + "E" + PMToStr(PMGetAA(ep, "episode_num", "1")) + " · " + PMToStr(PMGetAA(ep, "title", "Episódio"))
            dur = PMToStr(PMGetAA(ep, "duration", ""))
            if dur <> "" then line = line + " · " + dur
            lines.Push(line)
        end if
    end for
    m.episodesText.text = joinLines(lines, Chr(10))
    m.episodesTitle.text = "Temporadas e episódios · " + (m.episodeIndex + 1).ToStr() + " de " + total.ToStr()
end sub

function joinLines(lines as Object, sep as String) as String
    out = ""
    if PMIsArray(lines) then
        for each l in lines
            if out <> "" then out = out + sep
            out = out + PMToStr(l)
        end for
    end if
    return out
end function

sub moveEpisode(dir as Integer)
    if not PMIsArray(m.episodes) or m.episodes.Count() = 0 then return
    m.episodeIndex = m.episodeIndex + dir
    if m.episodeIndex < 0 then m.episodeIndex = 0
    if m.episodeIndex >= m.episodes.Count() then m.episodeIndex = m.episodes.Count() - 1
    renderEpisodesPanel()
end sub

sub selectEpisode()
    if not PMIsArray(m.episodes) or m.episodeIndex < 0 or m.episodeIndex >= m.episodes.Count() then return
    ep = m.episodes[m.episodeIndex]
    if not PMIsAA(ep) then return
    saveProgress(true, "episode_switch")
    closeEpisodesPanel()
    sid = PMToStr(PMGetAA(m.item, "series_id", PMGetAA(m.item, "id", "")))
    stitle = PMToStr(PMGetAA(m.item, "series_title", m.title))
    season = PMToStr(PMGetAA(ep, "season", "1"))
    epnum = PMToStr(PMGetAA(ep, "episode_num", "1"))
    eptitle = PMToStr(PMGetAA(ep, "title", "Episódio"))
    sources = []
    addSource(sources, PMGetAA(ep, "stream_url", ""))
    backs = PMGetAA(ep, "backup_urls", invalid)
    if PMIsArray(backs) then
        for each b in backs
            addSource(sources, b)
        end for
    end if
    newItem = {
        type: "episode",
        id: PMToStr(PMGetAA(ep, "id", "")),
        series_id: sid,
        series_title: stitle,
        season: season,
        episode_num: epnum,
        title: stitle + " · T" + season + "E" + epnum + " · " + eptitle,
        quality: PMToStr(PMGetAA(m.item, "quality", "HD")),
        category: "Série",
        sources: sources,
        rawUrl: PMToStr(PMGetAA(ep, "stream_url", "")),
        startPos: 0,
        duration: 0,
        episodes: m.episodes
    }
    m.item = newItem
    m.title = newItem.title
    m.mediaType = "episode"
    m.live = false
    m.sources = sources
    m.sourceIdx = 0
    m.startPos = 0
    m.durationHint = 0
    m.resumeApplied = false
    m.errorHandled = false
    m.savedInitial = false
    m.tickCount = 0
    m.underruns = 0
    m.finishedAt = 0
    m.videoTitle.text = m.title
    m.loadingLogo.visible = true
    m.loadingText.visible = true
    m.loadingText.text = "Carregando " + m.title + "..."
    m.videoState.text = "Carregando..."
    sendPlayTelemetry()
    sendProgress(true, 0, 0, false)
    playSource(0)
    refreshControls()
end sub

sub addSource(list as Object, url as Dynamic)
    u = PMToStr(url)
    if u <> "" and not PMListHas(list, u) then list.Push(u)
end sub

sub handleFinished()
    if m.finishedAt = 0 then
        m.finishedAt = m.tickCount
        curPos = m.video.duration
        if curPos <= 0 then curPos = m.durationHint
        saveLocalProgress(curPos, curPos)
        sendProgress(true, curPos, curPos, true)
        m.videoState.text = "Encerrado"
    end if
    if m.tickCount - m.finishedAt >= 1 then closePlayer("finished")
end sub

sub failPlayback(msg as String)
    m.videoState.text = "Não foi possível reproduzir"
    m.loadingText.text = "Não foi possível reproduzir agora. Tente novamente em instantes."
    m.loadingText.visible = true
    m.loadingLogo.visible = true
    sendTelemetry("Erro de Reprodução", { media_title: m.title, media_id: mediaId(), media_type: m.mediaType, error_code: "PLAYBACK_FAILED", error_message: msg, player_state: "error" })
    m.finishAfter = m.tickCount + 4
    m.failMessage = msg
end sub

sub closePlayer(reason as String)
    if m.closed then return
    m.closed = true
    m.tickTimer.control = "stop"
    if not m.live and m.item <> invalid then
        curPos = m.video.position
        dur = m.video.duration
        if dur <= 0 then dur = m.durationHint
        if curPos >= 1 then
            saveLocalProgress(curPos, dur)
            sendProgress(true, curPos, dur, false)
        end if
    end if
    m.video.control = "stop"
    m.video.content = invalid
    m.top.exitReason = reason
    m.top.closed = true
    m.top.visible = false
end sub

function progressKey() as String
    tp = PMToStr(PMGetAA(m.item, "type", "vod"))
    if tp = "episode" then
        return "ep:" + PMToStr(PMGetAA(m.item, "series_id", "")) + ":" + PMToStr(PMGetAA(m.item, "season", "1")) + ":" + PMToStr(PMGetAA(m.item, "episode_num", "1"))
    end if
    return tp + ":" + PMToStr(PMGetAA(m.item, "id", ""))
end function

function mediaId() as String
    if m.item = invalid then return ""
    return PMToStr(PMGetAA(m.item, "id", ""))
end function

sub saveLocalProgress(curPos as Float, dur as Float)
    if m.cfg = invalid then return
    reg = CreateObject("roRegistrySection", PMToStr(PMGetAA(m.cfg, "registrySection", "PlayMaxRoku")))
    map = {}
    if reg.Exists("progress") then
        raw = reg.Read("progress")
        if raw <> "" then
            parsed = ParseJson(raw)
            if PMIsAA(parsed) then map = parsed
        end if
    end if
    completed = (dur > 10 and (curPos / dur >= 0.92 or curPos >= dur - 2))
    key = progressKey()
    map[key] = { time: Int(curPos), duration: Int(dur), completed: completed, updated: PMNowEpoch() }
    if map.Count() > 24 then
        keys = []
        for each k in map
            keys.Push(k)
        end for
        for i = 0 to keys.Count() - 25
            map.Delete(keys[i])
        end for
    end if
    reg.Write("progress", FormatJson(map))
    reg.Flush()
end sub

sub sendProgress(force as Boolean, curPos as Float, dur as Float, completed as Boolean)
    if not force or m.profileId = "" or m.cfg = invalid then return
    tp = PMToStr(PMGetAA(m.item, "type", "vod"))
    streamType = tp
    if tp = "vod" then streamType = "movie"
    if tp = "episode" then streamType = "series"
    seriesId = 0
    if tp = "episode" then seriesId = PMInt(PMGetAA(m.item, "series_id", 0), 0)
    streamId = streamIdValue(seriesId)
    if tp = "vod" or tp = "live" then streamId = streamIdValue(PMGetAA(m.item, "id", ""))
    curMs = Int(curPos * 1000)
    durMs = Int(dur * 1000)
    if tp = "live" then
        curMs = 1
        durMs = 0
    end if
    body = {
        profile_id: m.profileId,
        stream_id: streamId,
        series_id: seriesId,
        stream_type: streamType,
        season_num: PMInt(PMGetAA(m.item, "season", 0), 0),
        episode_num: PMInt(PMGetAA(m.item, "episode_num", 0), 0),
        current_time: curMs,
        duration: durMs,
        completed: completed,
        device: "Play Max - Roku"
    }
    url = PMBuildUrl(PMToStr(PMGetAA(m.cfg, "apiBase", "https://painel.ricardtv.top/api/v2")), "/progress", { profile_id: m.profileId })
    headers = PMApiHeaders(m.cfg, m.device)
    m.saving = true
    PMApiPost(m.top, "onPlayerApiResponse", url, headers, FormatJson(body), { type: "progress" })
end sub

function streamIdValue(v as Dynamic) as Dynamic
    s = PMToStr(v)
    n = PMInt(s, -1)
    if n >= 0 and n.ToStr() = s then return n
    return s
end function

sub sendPlayTelemetry()
    eventName = "Reproduziu Canal"
    mt = "Canal"
    if m.mediaType = "vod" then
        eventName = "Reproduziu Filme"
        mt = "Filme"
    else if m.mediaType = "episode" or m.mediaType = "series" then
        eventName = "Reproduziu Série"
        mt = "Série"
    end if
    props = {
        media_title: m.title,
        media_id: mediaId(),
        media_type: mt,
        category: PMToStr(PMGetAA(m.item, "category", "")),
        stream_format: m.streamFormat,
        player_state: "loading",
        bitrate_kbps: Int(m.baseMbps * 1000),
        underruns: 0
    }
    if m.mediaType = "episode" then
        props["series_name"] = PMToStr(PMGetAA(m.item, "series_title", m.title))
        props["episode_name"] = "T" + PMToStr(PMGetAA(m.item, "season", "1")) + "E" + PMToStr(PMGetAA(m.item, "episode_num", "1"))
    end if
    sendTelemetry(eventName, props)
end sub

sub sendQualityTelemetry(declaredKbps as Float, measuredKbps as Float, bufferPct as Float, curPos as Float, dur as Float, state as String)
    props = {
        media_title: m.title,
        media_id: mediaId(),
        media_type: m.mediaType,
        stream_format: m.streamFormat,
        player_state: state,
        bitrate_kbps: Int(declaredKbps),
        measured_bitrate_kbps: Int(measuredKbps),
        buffer_ms: Int(bufferPct * 10),
        playback_ms: Int(curPos * 1000),
        duration_ms: Int(dur * 1000),
        underruns: m.underruns,
        bitrate_label: m.qNow.text + " " + m.tNow.text,
        category: PMToStr(PMGetAA(m.item, "category", ""))
    }
    sendTelemetry("Qualidade de Streaming", props)
end sub

sub sendErrorTelemetry(code as Dynamic, msg as String)
    props = {
        media_title: m.title,
        media_id: mediaId(),
        media_type: m.mediaType,
        stream_format: m.streamFormat,
        player_state: "error",
        error_code: PMToStr(code),
        error_message: msg
    }
    sendTelemetry("Erro de Reprodução", props)
end sub

sub sendTelemetry(eventName as String, props as Object)
    if m.cfg = invalid then return
    PMSendTelemetry(m.top, "onPlayerApiResponse", m.cfg, m.device, invalid, m.profileId, eventName, props)
end sub

sub onPlayerApiResponse(ev as Object)
    task = ev.GetRoSGNode()
    if task <> invalid then
        req = task.request
        ctx = PMGetAA(req, "context", {})
        if PMToStr(PMGetAA(ctx, "type", "")) = "progress" then m.saving = false
        m.top.removeChild(task)
    end if
end sub

function handleKey(key as String) as Boolean
    if m.closed then return false
    if m.episodeOpen then
        if key = "up" then
            moveEpisode(-1)
            return true
        else if key = "down" then
            moveEpisode(1)
            return true
        else if key = "ok" then
            selectEpisode()
            return true
        else if key = "back" or key = "home" then
            closeEpisodesPanel()
            return true
        end if
        return true
    end if
    if key = "back" or key = "home" then
        closePlayer(key)
        return true
    end if
    if m.live then
        ' Em canal ao vivo somente sair e ocultar/exibir HUD são permitidos.
        if key = "ok" then
            closePlayer("back")
            return true
        end if
        if key = "up" or key = "down" or key = "info" then
            m.hudVisible = not m.hudVisible
            m.osd.visible = m.hudVisible
            return true
        end if
        if key = "play" or key = "pause" or key = "left" or key = "right" or key = "rewind" or key = "fastforward" then
            return true
        end if
        return false
    end if
    if key = "ok" then
        activateCurrent()
        return true
    end if
    if key = "play" or key = "pause" then
        togglePlay()
        return true
    end if
    if key = "left" then
        moveControl(-1)
        return true
    end if
    if key = "right" then
        moveControl(1)
        return true
    end if
    if key = "rewind" then
        seekRelative(-10)
        return true
    end if
    if key = "fastforward" then
        seekRelative(10)
        return true
    end if
    if key = "up" or key = "down" or key = "info" then
        m.hudVisible = not m.hudVisible
        m.osd.visible = m.hudVisible
        return true
    end if
    return false
end function

sub seekRelative(delta as Float)
    if m.live then return
    curPos = m.video.position + delta
    dur = m.video.duration
    if dur <= 0 then dur = m.durationHint
    if curPos < 0 then curPos = 0
    if dur > 0 and curPos > dur - 1 then curPos = dur - 1
    m.video.seek = curPos
    saveLocalProgress(curPos, dur)
    sendProgress(true, curPos, dur, false)
end sub

sub saveProgress(force as Boolean, reason as String)
    if m.item = invalid or m.live then return
    curPos = m.video.position
    dur = m.video.duration
    if dur <= 0 then dur = m.durationHint
    if curPos >= 1 then
        saveLocalProgress(curPos, dur)
        sendProgress(true, curPos, dur, false)
    end if
end sub
