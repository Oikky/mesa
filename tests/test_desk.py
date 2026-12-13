import desk


def test_so_o_proprio_pc():
    assert desk.is_local("127.0.0.1", "127.0.0.1:8070")
    assert desk.is_local("::1", "localhost:8070")
    assert not desk.is_local("192.168.0.9", "127.0.0.1:8070")
    assert not desk.is_local("127.0.0.1", "site-de-fora.com:8070")  # DNS rebinding
    assert not desk.is_local(None, None)

