"""Tela de apps (web/desk/menu.html), no lugar do Iniciar: a lista do menu do Windows, os fixados e o nome."""
import ctypes
import json
import os
import re
import subprocess
from pathlib import Path

CONFIG = Path(__file__).parent.parent / "config" / "apps.json"
LISTA = CONFIG.with_name("apps-lista.json")  # a última leitura: a tela já abre cheia quando o PC liga
LIXO = re.compile(r"uninstall|desinstal|eula|manual|license|release notes|readme|documentation|\.txt|reset|\(create|"
                  r"rewire|show audio|wow\)|^website$|sample|tools for|command prompt|odbc|configura(r|tion) |docs", re.I)


def guardada():
    try:
        return [{"id": str(a["id"]), "nome": str(a["nome"])} for a in json.loads(LISTA.read_text(encoding="utf-8"))]
    except (OSError, ValueError, KeyError, TypeError):
        return []


apps = guardada()  # [{id, nome}]


def _grava(path, texto):
    """Troca de uma vez: queda no meio não corta o arquivo."""
    path.parent.mkdir(exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(texto, encoding="utf-8")
    tmp.replace(path)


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
        lista = filtra(json.loads(saida))
        if lista and lista != apps:
            apps[:] = lista
            _grava(LISTA, json.dumps(lista, ensure_ascii=False))
    except (OSError, ValueError, subprocess.TimeoutExpired) as e:
        print(f"[menu] {e!r}")
    return apps


def conhecido(ident):
    return any(a["id"] == ident for a in apps)


def abrir(ident):
    if conhecido(ident):  # o id vem da página
        os.startfile("shell:AppsFolder\\" + ident)


def alvo(ident):
    """(programa, argumentos) de um item do Iniciar; ("", "") se é da Loja, um site ou não achou."""
    if not conhecido(ident) or "!" in ident or "://" in ident:
        return "", ""
    cmd = ("[Console]::OutputEncoding=[Text.Encoding]::UTF8; $i=(New-Object -Com Shell.Application).NameSpace('shell:AppsFolder').ParseName($env:MESA_APP); "
           "ConvertTo-Json -Compress @(\"$($i.ExtendedProperty('System.Link.TargetParsingPath'))\", \"$($i.ExtendedProperty('System.Link.Arguments'))\")")
    try:
        saida = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, timeout=15,
                               env={**os.environ, "MESA_APP": ident}, creationflags=subprocess.CREATE_NO_WINDOW).stdout
        exe, args = json.loads(saida.decode("utf-8-sig"))
    except (OSError, ValueError, subprocess.TimeoutExpired) as e:
        print(f"[menu] {ident}: {e!r}")
        return "", ""
    return (exe, args) if os.path.isfile(exe) and exe.lower().endswith(".exe") else ("", "")


def opcao(acao, ident):
    """As opções do botão direito num app."""
    if not conhecido(ident):
        return
    if acao == "desinstalar":  # a lista do Windows: lá ele escolhe e confirma
        return os.startfile("ms-settings:appsfeatures")
    exe, args = alvo(ident)
    if not exe:
        print(f"[menu] {ident}: sem .exe pra {acao}")
    elif acao == "admin":
        ctypes.windll.shell32.ShellExecuteW(None, "runas", exe, args, os.path.dirname(exe), 1)
    elif acao == "local":
        subprocess.Popen(f'explorer /select,"{exe}"')


def fixos():
    try:
        return [str(i) for i in json.loads(CONFIG.read_text(encoding="utf-8"))["fixos"]]
    except (OSError, ValueError, KeyError, TypeError):
        return []


def fixar(ident):
    atuais = fixos()
    atuais.remove(ident) if ident in atuais else atuais.append(ident)
    _grava(CONFIG, json.dumps({"fixos": atuais}, ensure_ascii=False, indent=2))


def usuario():
    nome, n = ctypes.create_unicode_buffer(256), ctypes.c_ulong(256)
    ok = ctypes.windll.secur32.GetUserNameExW(3, nome, ctypes.byref(n))
    return (ok and nome.value) or os.environ.get("USERNAME", "")


def foto():
    """Caminho da foto da conta do Windows; None se não tem."""
    import winreg
    raiz = r"SOFTWARE\Microsoft\Windows"
    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, raiz + r" NT\CurrentVersion\ProfileList") as k:
            for n in range(winreg.QueryInfoKey(k)[0]):
                sid = winreg.EnumKey(k, n)
                with winreg.OpenKey(k, sid) as perfil:
                    pasta = os.path.expandvars(winreg.QueryValueEx(perfil, "ProfileImagePath")[0])
                if os.path.normcase(pasta) == os.path.normcase(os.path.expanduser("~")):
                    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, raiz + "\\CurrentVersion\\AccountPicture\\Users\\" + sid) as f:
                        arquivo = winreg.QueryValueEx(f, "Image192")[0]
                    return arquivo if os.path.isfile(arquivo) else None
    except OSError:  # conta sem foto
        pass
    return None
