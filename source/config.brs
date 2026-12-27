' Play Max - Roku - configuracao central do canal
function PMConfig() as Object
    cfg = {
        appName: "Play Max",
        version: "8.0.2",
        versionCode: 80002,
        build: 0,
        apiBase: "https://painel.ricardtv.top/api/v2",
        painelUrl: "https://painel.ricardtv.top",
        backendBase: "https://roku-api.ricardtv.top",
        packageName: "top.ricardtv.roku",
        registrySection: "PlayMaxRoku",
        proxyPath: "/proxy/stream",
        dnsProfile: "0"
    }
    reg = CreateObject("roRegistrySection", cfg.registrySection)
    if reg.Exists("api_base") then
        saved = reg.Read("api_base")
        if saved <> "" then cfg.apiBase = saved
    end if
    if reg.Exists("backend_base") then
        saved = reg.Read("backend_base")
        if saved <> "" then cfg.backendBase = saved
    end if
    if reg.Exists("dns_profile") then
        saved = reg.Read("dns_profile")
        if saved <> "" then cfg.dnsProfile = PMDnsNormalize(saved)
    end if
    return cfg
end function

' Perfis de DNS Anti-Bloqueio (mesma numeracao do backend/PlayMax v7)
function PMDnsProfiles() as Object
    return [
        { id: "0", name: "Cloudflare DoH", desc: "DNS Anti-Bloqueio (padrão)" },
        { id: "1", name: "Google DoH", desc: "DNS Anti-Bloqueio" },
        { id: "2", name: "OpenDNS DoH", desc: "DNS Anti-Bloqueio" },
        { id: "3", name: "Provedor (Sistema)", desc: "DNS padrão da conexão" }
    ]
end function

function PMDnsNormalize(v as Dynamic) as String
    s = PMToStr(v).Trim()
    if s = "0" or s = "1" or s = "2" or s = "3" then return s
    return "0"
end function

function PMDnsProfileName(id as Dynamic) as String
    pid = PMDnsNormalize(id)
    profiles = PMDnsProfiles()
    for each p in profiles
        if PMToStr(p.id) = pid then return PMToStr(p.name)
    end for
    return "Cloudflare DoH"
end function

function PMDnsProfileLabel(id as Dynamic) as String
    pid = PMDnsNormalize(id)
    return PMDnsProfileName(pid) + " (perfil " + pid + ")"
end function
