"""Notas das telas do PC: um texto só, igual em todas."""
import hashlib
import json
import shutil
from pathlib import Path

PATH = Path(__file__).resolve().parent.parent / "config" / "notas.json"
LIMITE = 20_000  # letras

_ultimo = ""


def _le():
    global _ultimo
    try:
        texto = json.loads(PATH.read_text(encoding="utf-8-sig"))["texto"]
        _ultimo = texto.replace("\r\n", "\n").replace("\r", "\n")
    except FileNotFoundError:
        _ultimo = ""
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return _ultimo, False  # ocupado ou estragado: vale o último lido
    return _ultimo, True


def _versao(texto):
    return hashlib.sha1(texto.encode("utf-8", "surrogatepass")).hexdigest()[:12]


def estado():
    """`v` é a versão do texto: quem manda uma mudança diz de qual partiu."""
    texto, _ = _le()
    return {"texto": texto, "v": _versao(texto)}


def grava(texto, v):
    """Grava, se ninguém mudou o texto antes; devolve se valeu. Não valeu: a tela junta os dois e manda de novo."""
    atual, inteiro = _le()
    if not isinstance(texto, str) or v != _versao(atual):
        return False
    if not inteiro and PATH.exists():
        shutil.copyfile(PATH, PATH.with_suffix(".ruim"))  # o que não deu pra ler não some
    PATH.parent.mkdir(exist_ok=True)
    tmp = PATH.with_suffix(".tmp")  # troca de uma vez: queda no meio não corta o arquivo
    tmp.write_text(json.dumps({"texto": texto[:LIMITE]}), encoding="utf-8")
    tmp.replace(PATH)
    return True
