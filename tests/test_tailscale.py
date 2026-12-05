import tailscale

STATUS = {"BackendState": "Running", "CertDomains": ["pc.rede.ts.net"], "Self": {"DNSName": "pc.rede.ts.net."}}


def serve(proxy):
    return {"Web": {"pc.rede.ts.net:10443": {"Handlers": {"/": {"Proxy": proxy}}}}}


def fake(monkeypatch, status, serve_status):
    monkeypatch.setattr(tailscale, "exe", lambda: "tailscale")
    monkeypatch.setattr(tailscale, "run_json", lambda ts, *a: status if a == ("status",) else serve_status)


def test_url_quando_aponta_pra_mesa(monkeypatch):
    fake(monkeypatch, STATUS, serve("https+insecure://localhost:8443"))
    assert tailscale.url() == "https://pc.rede.ts.net:10443/"


def test_sem_url_se_porta_vai_pra_outra_coisa(monkeypatch):
    fake(monkeypatch, STATUS, serve("http://127.0.0.1:4185"))
    assert tailscale.url() is None


def test_sem_url_sem_https_ou_desconectado(monkeypatch):
    fake(monkeypatch, {**STATUS, "CertDomains": None}, serve("https+insecure://localhost:8443"))
    assert tailscale.url() is None
    fake(monkeypatch, {**STATUS, "BackendState": "Stopped"}, serve("https+insecure://localhost:8443"))
    assert tailscale.url() is None


def test_sem_tailscale_instalado(monkeypatch):
    monkeypatch.setattr(tailscale, "exe", lambda: None)
    assert tailscale.url() is None
