"""Tela de apps (web/desk/menu.html), no lugar do Iniciar: a lista do menu do Windows, os fixados e o nome."""
import ctypes
import json
import os
import re
import subprocess
from pathlib import Path

CONFIG = Path(__file__).parent.parent / "config" / "apps.json"
LIXO = re.compile(r"uninstall|desinstal|eula|manual|license|release notes|readme|documentation|\.txt|reset|\(create|"
                  r"rewire|show audio|wow\)|^website$|sample|tools for|command prompt|odbc|configura(r|tion) |docs", re.I)
apps = []  # [{id, nome}] da última leitura


def filtra(brutos):
    bons = [{"id": a["AppID"], "nome": a["Name"]} for a in brutos
            if not LIXO.search(a["Name"]) and not a["AppID"].startswith("http")]
    return sorted(bons, key=lambda a: a["nome"].casefold())


def ler():
    """A mesma lista do menu Iniciar (demora ~1 s: chamar numa thread)."""
    cmd = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; ConvertTo-Json -Compress -InputObject @(Get-StartApps)"
    try:
        saida = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, timeout=30,
                               creationflags=subprocess.CREATE_NO_WINDOW).stdout.decode("utf-8-sig")
        apps[:] = filtra(json.loads(saida))
    except (OSError, ValueError, subprocess.TimeoutExpired) as e:
        print(f"[menu] {e!r}")
    return apps


def conhecido(ident):
    return any(a["id"] == ident for a in apps)


def abrir(ident):
    if conhecido(ident):  # o id vem da página
        os.startfile("shell:AppsFolder\\" + ident)


def fixos():
    try:
        return [str(i) for i in json.loads(CONFIG.read_text(encoding="utf-8"))["fixos"]]
    except (OSError, ValueError, KeyError, TypeError):
        return []


def fixar(ident):
    atuais = fixos()
    atuais.remove(ident) if ident in atuais else atuais.append(ident)
    CONFIG.parent.mkdir(exist_ok=True)
    CONFIG.write_text(json.dumps({"fixos": atuais}, ensure_ascii=False, indent=2), encoding="utf-8")


def usuario():
    nome, n = ctypes.create_unicode_buffer(256), ctypes.c_ulong(256)
    ok = ctypes.windll.secur32.GetUserNameExW(3, nome, ctypes.byref(n))
    return (ok and nome.value) or os.environ.get("USERNAME", "")
