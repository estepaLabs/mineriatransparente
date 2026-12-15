"""
Recolector de noticias de Minería Transparente.

Lee data/faenas.json, busca noticias en Google News (RSS, con Bing News
como respaldo) para cada faena,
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
FUENTES_RSS = [
    ("google", "https://news.google.com/rss/search?q={q}&hl=es-419&gl=CL&ceid=CL:es-419"),
    ("bing", "https://www.bing.com/news/search?q={q}&format=rss&setlang=es&cc=CL"),
]
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")


def normalizar(texto):
    """Minúsculas, sin tildes y sin signos, para comparar textos."""
    texto = unicodedata.normalize("NFKD", texto or "")
    texto = "".join(c for c in texto if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9 ]+", " ", texto).strip()


def descargar(url, intentos=3):
    ultimo = None
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "es-CL,es;q=0.9"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except Exception as e:
            ultimo = e
            time.sleep(3 * (i + 1))
    raise ultimo


def buscar(busqueda):
    """Prueba cada fuente RSS en orden y devuelve los items de la primera que responda."""
    errores = []
    for nombre, plantilla in FUENTES_RSS:
        try:
            items = leer_rss(descargar(plantilla.format(q=urllib.parse.quote(busqueda))))
            return nombre, items
        except Exception as e:
            errores.append(f"{nombre}: {e}")
    raise RuntimeError("; ".join(errores))


def enlace_real(url):
    """Bing entrega enlaces de redirección; se extrae la dirección original."""
    if "bing.com/news/apiclick" in url:
        q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
        if q.get("url"):
            return q["url"][0]
    return url


def leer_rss(xml_bytes):
    """Devuelve una lista de dicts con titulo, enlace, fecha y medio."""
    items = []
    raiz = ET.fromstring(xml_bytes)
    for it in raiz.iter("item"):
        titulo = (it.findtext("title") or "").strip()
        medio = ""
        for hijo in it:
            if hijo.tag.split("}")[-1].lower() == "source" and hijo.text:
                medio = hijo.text.strip()
                break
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
            "enlace": enlace_real((it.findtext("link") or "").strip()),
            "fecha": fecha_iso,
            "medio": medio,
        })
    return items


EXCLUIR = []  # se llena desde faenas.json ("excluir"): temas que no son minería


def pasa_filtros(faena, titulo_n):
    """El título debe tener alguna palabra de debe_contener y, si existe, alguna de tambien_contiene.
    Se descartan los títulos con palabras de la lista global "excluir"."""
    if any(x in titulo_n for x in EXCLUIR):
        return False
    debe = [normalizar(x) for x in faena.get("debe_contener", [])]
    tambien = [normalizar(x) for x in faena.get("tambien_contiene", [])]
    if debe and not any(x in titulo_n for x in debe):
        return False
    if tambien and not any(x in titulo_n for x in tambien):
        return False
    return True


PALABRAS_VACIAS = set(
    "para como sobre desde entre tras ante bajo pero porque esta este estos estas ellos dice "
    "tiene hace hacia hasta segun sera fueron puede cuando donde chile santiago nueva nuevo "
    "nuevas nuevos".split())
UMBRAL_GRUPO = 0.25      # similitud promedio mínima con las notas del grupo
VENTANA_GRUPO = 2.5      # días máximos desde la primera nota del grupo


def agrupar(noticias):
    """Junta las notas que cuentan el mismo hecho.

    Compara las palabras de los títulos (sin las muy comunes, como el nombre
    de la faena) entre notas de la misma faena publicadas con pocos días de
    diferencia. Cada grupo queda identificado por la id de su primera nota.
    """
    palabras = [{w for w in normalizar(n["titulo"]).split() if len(w) > 3 and w not in PALABRAS_VACIAS}
                for n in noticias]
    frecuencia = {}
    for s in palabras:
        for w in s:
            frecuencia[w] = frecuencia.get(w, 0) + 1
    limite = max(3, 0.08 * len(noticias))
    palabras = [{w for w in s if frecuencia[w] <= limite} for s in palabras]
    fechas = [datetime.fromisoformat(n["fecha"]) if n.get("fecha") else None for n in noticias]

    def similitud(a, b):
        union = palabras[a] | palabras[b]
        return len(palabras[a] & palabras[b]) / len(union) if union else 0

    orden = sorted(range(len(noticias)), key=lambda i: fechas[i] or datetime.min.replace(tzinfo=timezone.utc))
    grupos = []
    for i in orden:
        mejor, puntaje = None, 0
        for g in grupos:
            lider = g[0]
            if fechas[i] is None or fechas[lider] is None:
                continue
            if abs((fechas[i] - fechas[lider]).total_seconds()) > VENTANA_GRUPO * 86400:
                continue
            if not set(noticias[i]["faenas"]) & set(noticias[lider]["faenas"]):
                continue
            p = sum(similitud(i, j) for j in g) / len(g)
            if p > puntaje:
                mejor, puntaje = g, p
        if mejor is not None and puntaje >= UMBRAL_GRUPO:
            mejor.append(i)
        else:
            grupos.append([i])
    for g in grupos:
        for i in g:
            noticias[i]["grupo"] = noticias[g[0]]["id"]
    return sum(1 for g in grupos if len(g) > 1)


def clave(noticia):
    """Identificador para quitar duplicados: el mismo título en el mismo medio."""
    base = normalizar(noticia["titulo"]) + "|" + normalizar(noticia["medio"])
    return hashlib.sha1(base.encode()).hexdigest()[:16]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rss-local", help="archivo RSS local para probar sin internet")
    args = ap.parse_args()

    config = json.loads(FAENAS.read_text(encoding="utf-8"))
    EXCLUIR[:] = [normalizar(x) for x in config.get("excluir", [])]
    fuentes_empresa = [normalizar(f) for f in config.get("fuentes_empresa", [])]

    por_id = {f["id"]: f for f in config["faenas"]}
    previas = {}
    if SALIDA.exists():
        for n in json.loads(SALIDA.read_text(encoding="utf-8")).get("noticias", []):
            # Se vuelven a aplicar los filtros por si cambiaron en faenas.json
            titulo_n = normalizar(n["titulo"])
            n["faenas"] = [f for f in n["faenas"] if f in por_id and pasa_filtros(por_id[f], titulo_n)]
            if n["faenas"]:
                n["subcuencas"] = sorted({por_id[f]["subcuenca"] for f in n["faenas"]})
                previas[n["id"]] = n

    ahora = datetime.now(timezone.utc).isoformat()
    nuevas = 0
    errores = []
    usadas = {}

    for faena in config["faenas"]:
        for busqueda in faena["busquedas"]:
            try:
                if args.rss_local:
                    fuente, items = "local", leer_rss(Path(args.rss_local).read_bytes())
                else:
                    fuente, items = buscar(busqueda)
                    time.sleep(1)  # no saturar el servicio
                usadas[fuente] = usadas.get(fuente, 0) + 1
            except Exception as e:
                errores.append(f"{faena['id']} / {busqueda}: {e}")
                continue

            for it in items:
                if not it["titulo"] or not it["enlace"]:
                    continue
                titulo_n = normalizar(it["titulo"])
                if not pasa_filtros(faena, titulo_n):
                    continue  # el título no menciona la faena o el tema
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
    con_grupo = agrupar(noticias)
    salida = {
        "actualizado": ahora,
        "total": len(noticias),
        "fuente": "Google News y Bing News (RSS). Se guardan solo título, medio, fecha y enlace.",
        "noticias": noticias,
    }
    SALIDA.write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"Noticias nuevas: {nuevas}. Total: {len(noticias)}. Grupos con varias notas: {con_grupo}. Fuentes usadas: {usadas}")
    for e in errores:
        print("Error:", e, file=sys.stderr)
    # Solo falla si no funcionó ninguna búsqueda
    total_busquedas = sum(len(f["busquedas"]) for f in config["faenas"])
    if errores and len(errores) == total_busquedas:
        sys.exit(1)


if __name__ == "__main__":
    main()
