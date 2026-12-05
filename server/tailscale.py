"""Endereço da Mesa pelo Tailscale: https://<pc>.<tailnet>.ts.net:10443.

Só por ele o Chrome do Android instala a Mesa como app de verdade (tela cheia), porque o certificado
do Tailscale é confiável pra todo mundo. Pelo IP, com o certificado próprio da Mesa, o Chrome só cria
um atalho. Usado pelo servidor (página de configuração, aviso no tablet) e pelo instalar.py.
"""
import json
import os
import shutil
import subprocess
from pathlib import Path

PORT = 10443  # porta do Tailscale que aponta pra Mesa
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)  # pythonw: sem piscar console


def exe():
    found = shutil.which("tailscale")
    if found:
        return found
    for base in (os.environ.get("ProgramFiles", r"C:\Program Files"), os.environ.get("ProgramFiles(x86)", "")):
        p = Path(base) / "Tailscale" / "tailscale.exe"
        if base and p.exists():
            return str(p)
    return None


def run_json(ts, *args):
    try:
        r = subprocess.run([ts, *args, "--json"], capture_output=True, text=True, encoding="utf-8",
                           timeout=8, creationflags=NO_WINDOW)
        return json.loads(r.stdout) if r.returncode == 0 and r.stdout.strip() else {}
    except (OSError, ValueError, subprocess.SubprocessError):
        return {}


def proxy(ts, host):
    """Pra onde a porta 10443 do Tailscale manda ("" se não está configurada)."""
    web = (run_json(ts, "serve", "status").get("Web") or {}).get(f"{host}:{PORT}") or {}
    return ((web.get("Handlers") or {}).get("/") or {}).get("Proxy", "")


def points_to_mesa(target):
    return "localhost:8443" in target or "127.0.0.1:8443" in target


def url():
    """Endereço pelo Tailscale se ele está ligado, com HTTPS e a porta 10443 indo pra Mesa; senão None."""
    ts = exe()
    if not ts:
        return None
    st = run_json(ts, "status")
    if st.get("BackendState") != "Running" or not st.get("CertDomains"):
        return None
    host = ((st.get("Self") or {}).get("DNSName") or "").rstrip(".")
    if not host or not points_to_mesa(proxy(ts, host)):
        return None
    return f"https://{host}:{PORT}/"
