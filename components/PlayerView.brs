sub init()
    m.video = m.top.findNode("video")
    m.osd = m.top.findNode("osd")
    m.hud = m.top.findNode("hud")
    m.loadingLogo = m.top.findNode("loadingLogo")
    m.loadingText = m.top.findNode("loadingText")
    m.videoTitle = m.top.findNode("videoTitle")
    m.videoState = m.top.findNode("videoState")
    m.qualityPill = m.top.findNode("qualityPill")
    m.liveLabel = m.top.findNode("liveLabel")
    m.qNow = m.top.findNode("qNow")
    m.tNow = m.top.findNode("tNow")
    m.dBitrate = m.top.findNode("dBitrate")
    m.dBuffer = m.top.findNode("dBuffer")
    m.dUnder = m.top.findNode("dUnder")
    m.dFormat = m.top.findNode("dFormat")
    m.dConn = m.top.findNode("dConn")
    m.progressLabel = m.top.findNode("progressLabel")
    m.progressFill = m.top.findNode("progressFill")
    m.chartQ = m.top.findNode("chartQ")
    m.chartT = m.top.findNode("chartT")
    m.tickTimer = m.top.findNode("tickTimer")
    m.tickTimer.observeField("fire", "onTick")
    m.top.observeField("playItem", "onPlayItem")
    m.closed = false
    m.cfg = invalid
    m.device = invalid
    m.profileId = ""
    m.item = invalid
    m.hudVisible = true
    m.qSamples = []
    m.tSamples = []
    m.barsQ = []
    m.barsT = []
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
    m.buildChartBars(m.chartQ, m.barsQ, "0xe5a00dff")
    m.buildChartBars(m.chartT, m.barsT, "0x4db8ffff")
end sub

sub buildChartBars(group as Object, bars as Object, colorValue as String)
    bars.Clear()
    for i = 0 to 23
        bar = CreateObject("roSGNode", "Rectangle")
        bar.width = 12
        bar.height = 2
        bar.translation = [i * 15.5, 74]
        bar.color = colorValue
        group.appendChild(bar)
        bars.Push(bar)
    end for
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
    m.hud.visible = true
    m.osd.visible = true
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
    m.qSamples.Clear()
    m.tSamples.Clear()
    m.sourceIdx = 0
    m.sources = buildSources(item)
    m.live = PMToStr(PMGetAA(item, "type", "vod")) = "live"
    m.title = PMToStr(PMGetAA(item, "title", "Play Max"))
    m.quality = PMToStr(PMGetAA(item, "quality", "HD"))
    m.mediaType = PMToStr(PMGetAA(item, "type", "vod"))
    m.streamFormat = "mp4"
    if m.live then m.streamFormat = "hls"
    m.baseMbps = qualityToMbps(m.quality)
    m.startPos = PMFloat(PMGetAA(item, "startPos", 0), 0)
    m.durationHint = PMFloat(PMGetAA(item, "duration", 0), 0)
    m.videoTitle.text = m.title
    m.qualityPill.text = m.quality
    m.liveLabel.visible = m.live
    m.loadingLogo.visible = true
    m.loadingText.visible = true
    m.loadingText.text = "Conectando ao Play Max..."
    m.videoState.text = "Carregando..."
    m.progressLabel.text = "00:00 / 00:00"
    m.progressFill.width = 0
    for i = 0 to 23
        m.qSamples.Push(m.baseMbps * 0.92)
        m.tSamples.Push(m.baseMbps * 0.88)
    end for
    m.drawChart(m.chartQ, m.barsQ, m.qSamples)
    m.drawChart(m.chartT, m.barsT, m.tSamples)
    m.qNow.text = m.baseMbps.ToStr() + " Mbps"
    m.tNow.text = (m.baseMbps * 0.9).ToStr() + " Mbps"
    m.dBitrate.text = "Bitrate: " + Int(m.baseMbps * 1000).ToStr() + " kbps"
    m.dBuffer.text = "Buffer: 0%"
    m.dUnder.text = "Underruns: 0"
    m.dConn.text = "Proxy PlayMax · v" + PMToStr(PMGetAA(m.cfg, "version", "1.0.0"))
    if m.live then
        m.dFormat.text = "HLS (.m3u8) · AO VIVO"
    else if m.streamFormat = "hls" then
        m.dFormat.text = "HLS (.m3u8) · VOD"
    else
        m.dFormat.text = "MP4 · VOD"
    end if
    m.telemetryTick = 0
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
    sendProgress(false, 0, 0, false)
    playSource(m.sourceIdx)
end sub

function buildSources(item as Object) as Object
    out = []
    if not PMIsAA(item) then return out
    sourcesRaw = PMGetAA(item, "sources", invalid)
    if PMIsArray(sourcesRaw) then
        for each s in sourcesRaw
            if PMToStr(s) <> "" and not PMListHas(out, PMToStr(s)) then out.Push(PMToStr(s))
        end for
    end if
    if out.Count() = 0 then
        u = PMToStr(PMGetAA(item, "rawUrl", ""))
        if u <> "" then out.Push(u)
    end if
    return out
end function

function qualityToMbps(q as String) as Float
    qq = UCase(q)
    if Instr(1, qq, "4K") > 0 or Instr(1, qq, "2160") > 0 then return 18.0
    if Instr(1, qq, "FHD") > 0 or Instr(1, qq, "1080") > 0 then return 9.5
    if Instr(1, qq, "HD") > 0 or Instr(1, qq, "720") > 0 then return 4.8
    return 1.9
end function

function proxyUrlFor(raw as String) as String
    if Left(raw, 4) = "http" then
        params = { url: raw, title: m.title, device_id: m.mac }
        return PMBuildUrl(PMToStr(PMGetAA(m.cfg, "apiBase", "https://pmtv.top")), "/proxy/stream", params)
    end if
    if Left(raw, 1) = "/" then
        return PMToStr(PMGetAA(m.cfg, "apiBase", "https://pmtv.top")) + raw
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
    content.url = proxyUrlFor(raw)
    content.streamFormat = m.streamFormat
    content.title = m.title
    content.live = m.live
    m.video.content = content
    m.video.control = "play"
    m.loadingLogo.visible = true
    m.loadingText.visible = true
    m.loadingText.text = "Carregando fonte " + (idx + 1).ToStr() + " de " + m.sources.Count().ToStr() + "..."
    m.videoState.text = "Carregando..."
    if m.streamFormat = "hls" then
        if m.live then
            m.dFormat.text = "HLS (.m3u8) · AO VIVO"
        else
            m.dFormat.text = "HLS (.m3u8) · VOD"
        end if
    else
        m.dFormat.text = "MP4 · VOD"
    end if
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
            if errMsg = "" then errMsg = "Erro de reprodução"
            sendErrorTelemetry(errCode, errMsg)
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
            if not m.live and m.startPos > 2 then
                m.video.seek = m.startPos
            end if
        end if
        if m.live then
            m.videoState.text = "AO VIVO · HLS"
        else
            m.videoState.text = "Reproduzindo · " + m.streamFormat.ToUpper()
        end if
    else if state = "paused" then
        m.videoState.text = "Pausado"
    else if state = "buffering" then
        m.videoState.text = "Bufferizando..."
        if not m.wasBuffering then
            m.wasBuffering = true
            m.underruns = m.underruns + 1
            sendTelemetry("buffer_stall", { media_title: m.title, media_id: mediaId(), media_type: m.mediaType, player_state: "buffering", underruns: m.underruns })
        end if
    else
        m.videoState.text = "Carregando..."
    end if
    if state <> "buffering" then m.wasBuffering = false
    m.osd.visible = m.hudVisible
    m.hud.visible = m.hudVisible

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
    m.qSamples.Push(declaredMbps)
    m.tSamples.Push(trafficMbps)
    if m.qSamples.Count() > 24 then m.qSamples.Shift()
    if m.tSamples.Count() > 24 then m.tSamples.Shift()
    m.drawChart(m.chartQ, m.barsQ, m.qSamples)
    m.drawChart(m.chartT, m.barsT, m.tSamples)
    m.qNow.text = declaredMbps.ToStr() + " Mbps"
    m.tNow.text = trafficMbps.ToStr() + " Mbps"
    m.dBitrate.text = "Bitrate: " + Int(declared / 1000).ToStr() + " kbps"
    m.dBuffer.text = "Buffer: " + Int(bufferPct).ToStr() + "%"
    m.dUnder.text = "Underruns: " + m.underruns.ToStr()
    if state = "playing" and m.video.videoFormat <> "" then
        m.dFormat.text = m.streamFormat.ToUpper() + " " + m.liveLabelTextFor(state) + " · " + m.video.videoFormat
    end if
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
        m.progressLabel.text = "AO VIVO · " + PMFormatTime(curPos)
    end if
    if state = "playing" and m.tickCount - m.telemetryTick >= 15 then
        m.telemetryTick = m.tickCount
        sendQualityTelemetry(declared / 1000.0, measured / 1000.0, bufferPct, curPos, dur, state)
    end if
end sub

function liveLabelTextFor(state as String) as String
    if m.live then return "AO VIVO"
    return "VOD"
end function

sub drawChart(group as Object, bars as Object, samples as Object)
    if not PMIsArray(samples) or samples.Count() = 0 then return
    maxV = 1.0
    for each v in samples
        if v > maxV then maxV = v
    end for
    maxV = maxV * 1.18
    count = samples.Count()
    offset = 24 - count
    for i = 0 to 23
        bar = bars[i]
        if i < offset then
            bar.height = 2
            bar.translation = [i * 15.5, 74]
        else
            v = samples[i - offset]
            h = Int((v / maxV) * 70)
            if h < 2 then h = 2
            if h > 74 then h = 74
            bar.height = h
            bar.translation = [i * 15.5, 76 - h]
        end if
    end for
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
    m.videoState.text = "Erro: " + msg
    m.loadingText.text = "Falha ao reproduzir: " + msg
    m.loadingText.visible = true
    m.loadingLogo.visible = true
    sendTelemetry("playback_error", { media_title: m.title, media_id: mediaId(), media_type: m.mediaType, error_code: "PLAYBACK_FAILED", error_message: msg, player_state: "error" })
    m.finishAfter = m.tickCount + 3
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
    map[key] = { time: Int(curPos), duration: Int(dur), completed: completed }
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
    body = {
        profile_id: m.profileId,
        stream_id: streamIdValue(seriesId),
        series_id: seriesId,
        stream_type: streamType,
        season_num: PMInt(PMGetAA(m.item, "season", 0), 0),
        episode_num: PMInt(PMGetAA(m.item, "episode_num", 0), 0),
        current_time: Int(curPos),
        duration: Int(dur),
        completed: completed,
        device: "Play Max Roku"
    }
    url = PMBuildUrl(PMToStr(PMGetAA(m.cfg, "apiBase", "https://pmtv.top")), "/api/app/progress", { profile_id: m.profileId })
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
    eventName = "play_channel"
    mt = "Canal"
    if m.mediaType = "vod" then
        eventName = "play_movie"
        mt = "Filme"
    else if m.mediaType = "episode" or m.mediaType = "series" then
        eventName = "play_series"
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
        bitrate_label: m.qNow.text,
        category: PMToStr(PMGetAA(m.item, "category", ""))
    }
    sendTelemetry("player_quality", props)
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
    sendTelemetry("playback_error", props)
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
    if key = "back" or key = "home" then
        closePlayer(key)
        return true
    end if
    if key = "ok" or key = "play" or key = "pause" then
        if m.video.state = "playing" then
            m.video.control = "pause"
            saveProgress(true, "pause")
        else if m.video.state = "paused" then
            m.video.control = "play"
        end if
        return true
    end if
    if key = "left" or key = "rewind" then
        seekRelative(-10)
        return true
    end if
    if key = "right" or key = "fastforward" then
        seekRelative(10)
        return true
    end if
    if key = "up" or key = "down" or key = "info" then
        m.hudVisible = not m.hudVisible
        m.hud.visible = m.hudVisible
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
