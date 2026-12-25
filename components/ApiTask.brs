sub init()
    m.top.functionName = "runRequest"
end sub

sub runRequest()
    req = m.top.request
    if not PMIsAA(req) then req = {}
    ctx = PMGetAA(req, "context", {})
    url = PMToStr(PMGetAA(req, "url", ""))
    method = UCase(PMToStr(PMGetAA(req, "method", "GET")))
    body = PMToStr(PMGetAA(req, "body", ""))
    timeoutMs = PMInt(PMGetAA(req, "timeout", 25000), 25000)
    headers = PMGetAA(req, "headers", {})
    result = { ok: false, code: 0, body: "", error: "", parsed: invalid, context: ctx }

    if url = "" then
        result.error = "URL vazia"
        m.top.response = result
        return
    end if

    port = CreateObject("roMessagePort")
    xfer = CreateObject("roUrlTransfer")
    xfer.SetUrl(url)
    if PMIsAA(headers) then
        for each k in headers
            xfer.AddHeader(PMToStr(k), PMToStr(headers[k]))
        end for
    end if
    xfer.SetMessagePort(port)
    xfer.SetCertificatesFile("common:/certs/ca-bundle.crt")
    xfer.InitClientCertificates()
    xfer.EnableHostVerification(true)
    xfer.RetainBodyOnError(true)

    if method = "POST" then
        xfer.SetRequest("POST")
        started = xfer.AsyncPostFromString(body)
    else
        xfer.SetRequest("GET")
        started = xfer.AsyncGetToString()
    end if

    if not started then
        result.error = "Falha ao iniciar requisicao"
        m.top.response = result
        return
    end if

    msg = wait(timeoutMs, port)
    if msg = invalid then
        xfer.AsyncCancel()
        result.error = "Timeout"
        m.top.response = result
        return
    end if
    if type(msg) <> "roUrlEvent" then
        result.error = "Evento inesperado: " + type(msg)
        m.top.response = result
        return
    end if

    code = msg.GetResponseCode()
    text = msg.GetString()
    if text = invalid then text = ""
    result.code = code
    result.body = text
    if code >= 200 and code < 300 then
        result.ok = true
    else
        reason = msg.GetFailureReason()
        if reason = invalid then reason = "" else reason = PMToStr(reason)
        result.error = "HTTP " + code.ToStr() + " " + reason
    end if
    if text <> "" then
        trimmed = text.Trim()
        first = Left(trimmed, 1)
        if first = "{" or first = "[" then
            result.parsed = ParseJson(text)
        end if
    end if
    m.top.response = result
end sub
