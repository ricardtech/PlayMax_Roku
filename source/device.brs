' Identidade persistente do aparelho e perfil Roku OS
function PMHexByte(n as Integer) as String
    hex = "0123456789ABCDEF"
    v = n mod 256
    if v < 0 then v = v + 256
    return Mid(hex, Int(v / 16) + 1, 1) + Mid(hex, (v mod 16) + 1, 1)
end function

' Deriva MAC deterministico (6 bytes, bit locally-administered 0x02) do ChannelClientId.
function PMDeriveMac(seed as String) as String
    a = 5381
    b = 52711
    c = 131
    if seed = "" then seed = "playmax-roku"
    for i = 1 to Len(seed)
        code = Asc(Mid(seed, i, 1))
        a = (a * 33 + code) mod 65521
        b = (b * 37 + code + i) mod 65519
        c = (c * 41 + code * ((i mod 7) + 1)) mod 65501
    end for
    bytes = [2, a mod 256, Int(a / 256), b mod 256, (Int(b / 256) + c) mod 256, (c * 7 + 13) mod 256]
    out = ""
    for i = 0 to 5
        if i > 0 then out = out + ":"
        out = out + PMHexByte(bytes[i])
    end for
    return out
end function

function PMGetIdentity(cfg as Object) as Object
    reg = CreateObject("roRegistrySection", cfg.registrySection)
    di = CreateObject("roDeviceInfo")
    clientId = ""
    clientId = di.GetChannelClientId()
    if clientId = "" then
        if reg.Exists("fallback_seed") then
            clientId = reg.Read("fallback_seed")
        else
            clientId = di.GetRandomUUID()
            reg.Write("fallback_seed", clientId)
        end if
    end if
    mac = PMDeriveMac(clientId)
    reg.Write("client_id", clientId)
    reg.Write("mac", mac)
    reg.Flush()
    return { mac: mac, clientId: clientId }
end function

function PMGetDeviceProfile(cfg as Object, identity as Object) as Object
    di = CreateObject("roDeviceInfo")
    ver = di.GetVersion()
    major = PMToStr(PMGetAA(ver, "major", "11"))
    minor = PMToStr(PMGetAA(ver, "minor", "0"))
    build = PMToStr(PMGetAA(ver, "build", "0"))
    osVersion = major + "." + minor + "." + build
    model = PMToStr(di.GetModel())
    displayName = model
    modelName = PMGetAA(di.GetModelDisplayName(), "model", invalid)
    if modelName <> invalid then displayName = PMToStr(modelName)
    displayType = PMToStr(di.GetDisplayType())
    locale = "pt_BR"
    locale = di.GetCurrentLocale()
    country = "BR"
    if Instr(1, locale, "_") > 0 then
        sepPos = Instr(1, locale, "_")
        country = Mid(locale, sepPos + 1)
    end if
    conn = di.GetConnectionInfo()
    connType = PMToStr(PMGetAA(conn, "type", "WiFi"))
    ssid = PMToStr(PMGetAA(conn, "ssid", PMGetAA(conn, "name", "")))
    ip = PMToStr(PMGetAA(conn, "ip", ""))
    gateway = PMToStr(PMGetAA(conn, "gateway", ""))
    ua = "Roku/DVP-" + osVersion + " (Play Max - Roku " + cfg.version + ")"
    return {
        mac: identity.mac,
        channelClientId: identity.clientId,
        brand: "Roku",
        model: displayName,
        modelCode: model,
        osName: "RokuOS",
        osVersion: osVersion,
        deviceType: "Smart TV",
        display: displayType,
        locale: locale,
        country: country,
        connectionType: connType,
        ssid: ssid,
        ip: ip,
        gateway: gateway,
        connectionLabel: connType + " · " + ssid,
        userAgent: ua
    }
end function

function PMDeviceSummary(device as Object) as String
    return device.model + " · RokuOS " + device.osVersion + " · " + device.display
end function
