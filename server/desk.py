"""Mesa nas telas do PC: quem pode abrir a página local e onde cada widget fica."""

LOOPBACK = ("127.0.0.1", "::1")


def is_local(client_host, host):
    """Pedido do próprio PC; o Host conferido barra site de fora apontando pro 127.0.0.1."""
    name = (host or "").rsplit(":", 1)[0]
    return client_host in LOOPBACK and name in ("127.0.0.1", "localhost", "[::1]")
