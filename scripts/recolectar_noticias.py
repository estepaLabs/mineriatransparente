"""
Recolector de noticias de Minería Transparente.

Lee data/faenas.json, busca noticias en Google News (RSS) para cada faena,
filtra las que no mencionan la faena en el título, quita duplicados y
guarda el resultado en data/noticias.json.

Solo se guarda título, medio, fecha, enlace y etiquetas. No se copia el
texto de los artículos.

Uso:
    python scripts/recolectar_noticias.py
    python scripts/recolectar_noticias.py --rss-local test/ejemplo.xml   (prueba sin internet)
"""

import argparse
import hashlib
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
FAENAS = RAIZ / "data" / "faenas.json"
SALIDA = RAIZ / "data" / "noticias.json"
MAX_NOTICIAS = 2000
RSS_URL = "https://news.google.com/rss/search?q={q}&hl=es-419&gl=CL&ceid=CL:es-419"


def normalizar(texto):
    """Minúsculas, sin tildes y sin signos, para comparar textos."""
    texto = unicodedata.normalize("NFKD", texto or "")
    texto = "".join(c for c in texto if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9 ]+", " ", texto).strip()


def descargar(url):
    req = urllib.request.Request(url, headers={"User-Agent": "mineriatransparente.cl recolector"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def leer_rss(xml_bytes):
    """Devuelve una lista de dicts con titulo, enlace, fecha y medio."""
    items = []
    raiz = ET.fromstring(xml_bytes)
    for it in raiz.iter("item"):
        titulo = (it.findtext("title") or "").strip()
        medio_el = it.find("source")
        medio = medio_el.text.strip() if medio_el is not None and medio_el.text else ""
        # Google News agrega " - Medio" al final del título
        if medio and titulo.endswith(" - " + medio):
            titulo = titulo[: -len(" - " + medio)].strip()
        fecha = it.findtext("pubDate")
        try:
            fecha_iso = parsedate_to_datetime(fecha).astimezone(timezone.utc).isoformat()
        except Exception:
            fecha_iso = None
        items.append({
            "titulo": titulo,
            "enlace": (it.findtext("link") or "").strip(),
            "fecha": fecha_iso,
            "medio": medio,
        })
    return items


def clave(noticia):
    """Identificador para quitar duplicados: el mismo título en el mismo medio."""
    base = normalizar(noticia["titulo"]) + "|" + normalizar(noticia["medio"])
    return hashlib.sha1(base.encode()).hexdigest()[:16]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rss-local", help="archivo RSS local para probar sin internet")
    args = ap.parse_args()

    config = json.loads(FAENAS.read_text(encoding="utf-8"))
    fuentes_empresa = [normalizar(f) for f in config.get("fuentes_empresa", [])]

    previas = {}
    if SALIDA.exists():
        for n in json.loads(SALIDA.read_text(encoding="utf-8")).get("noticias", []):
            previas[n["id"]] = n

    ahora = datetime.now(timezone.utc).isoformat()
    nuevas = 0
    errores = []

    for faena in config["faenas"]:
        filtros = [normalizar(f) for f in faena.get("debe_contener", [])]
        for busqueda in faena["busquedas"]:
            try:
                if args.rss_local:
                    xml = Path(args.rss_local).read_bytes()
                else:
                    xml = descargar(RSS_URL.format(q=urllib.parse.quote(busqueda)))
                    time.sleep(1)  # no saturar el servicio
                items = leer_rss(xml)
            except Exception as e:
                errores.append(f"{faena['id']} / {busqueda}: {e}")
                continue

            for it in items:
                if not it["titulo"] or not it["enlace"]:
                    continue
                titulo_n = normalizar(it["titulo"])
                if filtros and not any(f in titulo_n for f in filtros):
                    continue  # el título no menciona la faena
                it["id"] = clave(it)
                if it["id"] in previas:
                    n = previas[it["id"]]
                    if faena["id"] not in n["faenas"]:
                        n["faenas"].append(faena["id"])
                        if faena["subcuenca"] not in n["subcuencas"]:
                            n["subcuencas"].append(faena["subcuenca"])
                    continue
                medio_n = normalizar(it["medio"])
                it["tipo"] = "comunicado" if any(f and f in medio_n for f in fuentes_empresa) else "prensa"
                it["faenas"] = [faena["id"]]
                it["subcuencas"] = [faena["subcuenca"]]
                it["recolectada"] = ahora
                previas[it["id"]] = it
                nuevas += 1

    noticias = sorted(previas.values(), key=lambda n: n.get("fecha") or "", reverse=True)[:MAX_NOTICIAS]
    salida = {
        "actualizado": ahora,
        "total": len(noticias),
        "fuente": "Google News (RSS). Se guardan solo título, medio, fecha y enlace.",
        "noticias": noticias,
    }
    SALIDA.write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"Noticias nuevas: {nuevas}. Total: {len(noticias)}.")
    for e in errores:
        print("Error:", e, file=sys.stderr)
    # Solo falla si no funcionó ninguna búsqueda
    total_busquedas = sum(len(f["busquedas"]) for f in config["faenas"])
    if errores and len(errores) == total_busquedas:
        sys.exit(1)


if __name__ == "__main__":
    main()
