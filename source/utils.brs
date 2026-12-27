' Helpers comuns do Play Max - Roku
function PMIsAA(v as Dynamic) as Boolean
    if v = invalid then return false
    t = type(v)
    return t = "roAssociativeArray"
end function

function PMIsArray(v as Dynamic) as Boolean
    if v = invalid then return false
    return type(v) = "roArray"
end function

function PMGetAA(obj as Dynamic, key as String, fallback as Dynamic) as Dynamic
    if PMIsAA(obj) then
        if obj.DoesExist(key) then
            v = obj[key]
            if v <> invalid then return v
        end if
    end if
    return fallback
end function

function PMToStr(v as Dynamic) as String
    if v = invalid then return ""
    t = type(v)
    if t = "String" or t = "roString" then return v
    if t = "roInt" or t = "Integer" or t = "LongInteger" or t = "Float" or t = "Double" or t = "roFloat" or t = "roDouble" then
        return Str(v).Trim()
    end if
    if t = "Boolean" or t = "roBoolean" then
        if v then return "true" else return "false"
    end if
    return v.ToStr()
end function

function PMInt(v as Dynamic, fallback as Integer) as Integer
    if v = invalid then return fallback
    t = type(v)
    if t = "Integer" or t = "LongInteger" or t = "Float" or t = "Double" or t = "roInt" or t = "roFloat" or t = "roDouble" then
        return Int(v)
    end if
    s = PMToStr(v).Trim()
    if s = "" then return fallback
    n = 0
    for i = 1 to Len(s)
        c = Asc(Mid(s, i, 1))
        if c >= 48 and c <= 57 then
            n = n * 10 + (c - 48)
        else
            exit for
        end if
    end for
    return n
end function

function PMFloat(v as Dynamic, fallback as Float) as Float
    if v = invalid then return fallback
    t = type(v)
    if t = "Integer" or t = "LongInteger" or t = "Float" or t = "Double" or t = "roInt" or t = "roFloat" or t = "roDouble" then
        return v
    end if
    s = PMToStr(v).Trim()
    if s = "" then return fallback
    return Val(s)
end function

function PMUrlEncode(s as String) as String
    x = CreateObject("roUrlTransfer")
    return x.Escape(s)
end function

function PMBuildUrl(base as String, path as String, params as Object) as String
    url = base
    if Right(url, 1) = "/" and Left(path, 1) = "/" then
        url = Left(url, Len(url) - 1)
    else if Right(url, 1) <> "/" and Left(path, 1) <> "/" then
        url = url + "/"
    end if
    url = url + path
    if PMIsAA(params) then
        sep = "?"
        for each k in params
            v = params[k]
            if v <> invalid then
                url = url + sep + PMUrlEncode(k) + "=" + PMUrlEncode(PMToStr(v))
                sep = "&"
            end if
        end for
    end if
    return url
end function

' Converte "8.0.1" em 80001 (major*10000 + minor*100 + patch) para comparar versoes.
function PMVersionCode(v as Dynamic) as Integer
    s = PMToStr(v).Trim()
    if s = "" then return 0
    if Left(s, 1) = "v" or Left(s, 1) = "V" then s = Mid(s, 2)
    parts = s.Split(".")
    major = 0
    minor = 0
    patch = 0
    if parts.Count() > 0 then major = PMInt(parts[0], 0)
    if parts.Count() > 1 then minor = PMInt(parts[1], 0)
    if parts.Count() > 2 then patch = PMInt(parts[2], 0)
    return major * 10000 + minor * 100 + patch
end function

function PMTwo(n as Integer) as String
    if n < 10 then return "0" + n.ToStr()
    return n.ToStr()
end function

function PMNowLabel() as String
    dt = CreateObject("roDateTime")
    dt.Mark()
    return PMTwo(dt.GetHour()) + ":" + PMTwo(dt.GetMinute())
end function

' Datas sempre no padrao brasileiro DD/MM/AAAA (aceita ISO yyyy-mm-dd ou ja formatada)
function PMFormatDateBR(v as Dynamic) as String
    s = PMToStr(v).Trim()
    if s = "" or s = "--" or s = "Não informado" then return s
    if Len(s) >= 10 and Mid(s, 5, 1) = "-" and Mid(s, 8, 1) = "-" then
        y = Left(s, 4)
        m = Mid(s, 6, 2)
        d = Mid(s, 9, 2)
        return d + "/" + m + "/" + y
    end if
    return s
end function

function PMFormatTime(sec as Float) as String
    s = Int(sec)
    if s < 0 then s = 0
    h = Int(s / 3600)
    m = Int((s - h * 3600) / 60)
    r = s - h * 3600 - m * 60
    if h > 0 then return h.ToStr() + ":" + PMTwo(m) + ":" + PMTwo(r)
    return PMTwo(m) + ":" + PMTwo(r)
end function

function PMClamp(v as Float, lo as Float, hi as Float) as Float
    if v < lo then return lo
    if v > hi then return hi
    return v
end function

function PMContains(haystack as String, needle as String) as Boolean
    if needle = "" then return true
    return Instr(1, LCASE(haystack), LCASE(needle)) > 0
end function

function PMListHas(list as Object, value as String) as Boolean
    if not PMIsArray(list) then return false
    for each it in list
        if PMToStr(it) = value then return true
    end for
    return false
end function

function PMListAddUnique(list as Object, value as String) as Void
    if PMIsArray(list) and not PMListHas(list, value) then list.Push(value)
end function

function PMMakeContentNode() as Object
    return CreateObject("roSGNode", "ContentNode")
end function

sub PMSetListItems(listNode as Object, labels as Object, ids as Object)
    content = CreateObject("roSGNode", "ContentNode")
    if PMIsArray(labels) then
        for i = 0 to labels.Count() - 1
            item = CreateObject("roSGNode", "ContentNode")
            item.title = PMToStr(labels[i])
            if PMIsArray(ids) and i < ids.Count() then item.id = PMToStr(ids[i])
            content.appendChild(item)
        end for
    end if
    listNode.content = content
end sub

function PMMbpsFromStreamInfo(streamInfo as Dynamic, fallback as Float) as Object
    measured = PMFloat(PMGetAA(streamInfo, "measuredBitrate", 0), 0)
    if measured <= 0 then measured = PMFloat(PMGetAA(streamInfo, "measuredBItrate", 0), 0)
    declared = PMFloat(PMGetAA(streamInfo, "streamBitrate", 0), 0)
    if measured <= 0 then measured = declared
    if measured <= 0 then measured = fallback
    return { measured: measured, declared: declared, kbps: measured / 1000.0 }
end function

' Epoch atual em segundos (usado para ordenar/mergear progresso cross-device).
function PMNowEpoch() as Integer
    dt = CreateObject("roDateTime")
    if dt <> invalid then return dt.AsSeconds()
    return 0
end function

' Converte timestamp (epoch numérico ou ISO-8601) para segundos epoch.
function PMParseTimestamp(v as Dynamic) as Integer
    s = PMToStr(v).Trim()
    if s = "" then return 0
    n = PMInt(s, 0)
    if n >= 100000000 then return n
    if InStr(1, s, "-") > 0 or InStr(1, s, "T") > 0 or InStr(1, s, ":") > 0 then
        try
            dt = CreateObject("roDateTime")
            if dt <> invalid and dt.FromISO8601String(s) then return dt.AsSeconds()
        catch e
            return 0
        end try
    end if
    return n
end function
