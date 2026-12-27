' Play Max - Roku - entrypoint do canal
sub Main(args as Dynamic)
    showChannelSGScreen()
end sub

sub showChannelSGScreen()
    screen = CreateObject("roSGScreen")
    m.port = CreateObject("roMessagePort")
    screen.SetMessagePort(m.port)
    scene = screen.CreateScene("MainScene")
    screen.Show()
    scene.setFocus(true)
    while true
        msg = wait(0, m.port)
        msgType = type(msg)
        if msgType = "roSGScreenEvent" then
            if msg.IsScreenClosed() then return
        else if msgType = "roUniversalControlEvent" then
            ' O SceneGraph entrega os eventos de controle via onKeyEvent; este fallback apenas evita loop vazio.
        end if
    end while
end sub
