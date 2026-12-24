"""
Recolector de noticias de Minería Transparente.

Lee data/faenas.json, busca noticias en Google News (RSS, con Bing News
como respaldo) para cada faena y para las búsquedas generales de minería
(nacional y por región), filtra las que no mencionan la faena o el tema en
el título, quita duplicados y guarda el resultado en data/noticias.json.

Frecuencia: el workflow corre cada 15 minutos. Las faenas con
"cada_15_min": true (casos excepcionales, como Los Bronces) se buscan en
todas las rondas; el resto, solo en la primera ronda de cada hora
(si pasaron 55 minutos o más desde la última ronda completa) o con --todas.

Fecha de inicio: solo se guardan notas publicadas desde "desde" de
faenas.json (1 de diciembre de 2026). Una faena puede tener su propio
"desde" (Los Bronces: 25 de noviembre de 2026, inicio del episodio).

Relleno: con --relleno se busca cada consulta por semanas, desde "desde"
hasta hoy (operadores after: y before: de Google News), para traer notas
antiguas que ya no aparecen en la búsqueda normal. Se corre una sola vez.

Búsquedas internacionales: una faena puede tener "busquedas_internacionales"
(consultas y filtros propios, con "alternativas" si hace falta), que se buscan en inglés
en Google News y Bing News de Estados Unidos. Esas notas llevan "idioma": "en".

Solo se guarda título, medio, fecha, enlace y etiquetas. No se copia el
texto de los artículos.

Uso:
    python scripts/recolectar_noticias.py
    python scripts/recolectar_noticias.py --todas                       (busca todo, sin importar la hora)
    python scripts/recolectar_noticias.py --relleno                     (busca por semanas desde la fecha de inicio)
    python scripts/recolectar_noticias.py --relleno --solo-internacional (relleno solo de las búsquedas en inglés)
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
from datetime import datetime, timedelta, timezone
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
FUENTES_RSS_EN = [
    ("google", "https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en"),
    ("bing", "https://www.bing.com/news/search?q={q}&format=rss&setlang=en&cc=US"),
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


def buscar(busqueda, fuentes=None):
    """Prueba cada fuente RSS en orden y devuelve los items de la primera que responda."""
    errores = []
    for nombre, plantilla in (fuentes or FUENTES_RSS):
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
    Si el filtro tiene "alternativas", basta con que cumpla una de ellas.
    Se descartan los títulos con palabras de la lista global "excluir"."""
    if any(x in titulo_n for x in EXCLUIR):
        return False
    if faena.get("alternativas"):
        return any(pasa_filtros(a, titulo_n) for a in faena["alternativas"])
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
    ap.add_argument("--todas", action="store_true", help="buscar todas las faenas, no solo las de cada 15 minutos")
    ap.add_argument("--relleno", action="store_true", help="buscar por semanas desde la fecha de inicio")
    ap.add_argument("--solo-internacional", action="store_true", help="buscar solo las búsquedas internacionales (en inglés)")
    args = ap.parse_args()

    config = json.loads(FAENAS.read_text(encoding="utf-8"))
    EXCLUIR[:] = [normalizar(x) for x in config.get("excluir", [])]
    fuentes_empresa = [normalizar(f) for f in config.get("fuentes_empresa", [])]

    objetivos = config["faenas"] + config.get("generales", [])
    por_id = {f["id"]: f for f in objetivos}
    # La ronda completa se decide por el tiempo desde la última, no por el minuto en que corre,
    # porque GitHub puede atrasar las ejecuciones programadas.
    ultima = None
    if SALIDA.exists():
        try:
            ultima = datetime.fromisoformat(json.loads(SALIDA.read_text(encoding="utf-8")).get("ultima_ronda_completa") or "")
        except ValueError:
            ultima = None
    desde = config.get("desde", "")

    def inicio(objetivo):
        return objetivo.get("desde") or desde

    def vigente(n):
        """Una nota se conserva si es posterior a la fecha de inicio de alguna de sus faenas."""
        f = (n.get("fecha") or "")[:10]
        return any(f >= inicio(por_id[x]) for x in n["faenas"])
    ronda_completa = bool(args.todas or args.relleno or args.rss_local or args.solo_internacional or ultima is None
                          or (datetime.now(timezone.utc) - ultima).total_seconds() >= 55 * 60)
    a_buscar = objetivos if ronda_completa else [f for f in objetivos if f.get("cada_15_min")]
    frecuentes = {f["id"] for f in objetivos if f.get("cada_15_min")}

    # Tipo de evento: clasificación automática y aproximada por palabras del título.
    tipos_evento = [(t["id"], [normalizar(w) for w in t["palabras"]])
                    for t in config.get("tipos_evento", {}).get("tipos", [])]

    def etiquetar(n):
        titulo_t = " " + normalizar(n["titulo"]) + " "
        n["tipos"] = [tid for tid, ws in tipos_evento if any(w in titulo_t for w in ws)]
        n["subcuencas"] = sorted({por_id[f]["subcuenca"] for f in n["faenas"] if por_id[f].get("subcuenca")})
        regiones = {por_id[f]["region"] for f in n["faenas"] if por_id[f].get("region")}
        if len(regiones) > 1:
            regiones.discard("Nacional")  # si la nota ya tiene región, no se marca además como nacional
        n["regiones"] = sorted(regiones)

    previas = {}
    if SALIDA.exists():
        for n in json.loads(SALIDA.read_text(encoding="utf-8")).get("noticias", []):
            # Se vuelven a aplicar los filtros por si cambiaron en faenas.json
            titulo_n = normalizar(n["titulo"])
            def filtro_de(f):
                if n.get("idioma") == "en" and por_id[f].get("busquedas_internacionales"):
                    return por_id[f]["busquedas_internacionales"]
                return por_id[f]
            n["faenas"] = [f for f in n["faenas"] if f in por_id and pasa_filtros(filtro_de(f), titulo_n)]
            if n["faenas"] and vigente(n):
                etiquetar(n)
                previas[n["id"]] = n

    ahora = datetime.now(timezone.utc).isoformat()
    nuevas = 0
    errores = []
    usadas = {}

    consultas = []
    for faena in a_buscar:
        # Cada consulta lleva su filtro (None = el de la faena) y su idioma.
        grupos = [] if args.solo_internacional else [(faena["busquedas"], None, "es")]
        intl = faena.get("busquedas_internacionales")
        if intl:
            grupos.append((intl["consultas"], intl, "en"))
        for lista, filtro, idioma in grupos:
            for busqueda in lista:
                if args.relleno and desde:
                    ini = datetime.fromisoformat(inicio(faena)).date()
                    hoy = datetime.now(timezone.utc).date()
                    while ini <= hoy:
                        fin = min(ini + timedelta(days=7), hoy + timedelta(days=1))
                        consultas.append((faena, f"{busqueda} after:{ini - timedelta(days=1)} before:{fin}", filtro, idioma))
                        ini = fin
                else:
                    consultas.append((faena, busqueda, filtro, idioma))
    for faena, busqueda, filtro, idioma in consultas:
        try:
            if args.rss_local:
                fuente, items = "local", leer_rss(Path(args.rss_local).read_bytes())
            else:
                fuente, items = buscar(busqueda, FUENTES_RSS_EN if idioma == "en" else FUENTES_RSS)
                time.sleep(1)  # no saturar el servicio
            usadas[fuente] = usadas.get(fuente, 0) + 1
        except Exception as e:
            errores.append(f"{faena['id']} / {busqueda}: {e}")
            continue

        for it in items:
            if not it["titulo"] or not it["enlace"]:
                continue
            if (it.get("fecha") or "")[:10] < inicio(faena):
                continue  # anterior a la fecha de inicio
            titulo_n = normalizar(it["titulo"])
            if not pasa_filtros(filtro or faena, titulo_n):
                continue  # el título no menciona la faena o el tema
            it["id"] = clave(it)
            if it["id"] in previas:
                n = previas[it["id"]]
                if faena["id"] not in n["faenas"]:
                    n["faenas"].append(faena["id"])
                    etiquetar(n)
                continue
            medio_n = normalizar(it["medio"])
            it["tipo"] = "comunicado" if any(f and f in medio_n for f in fuentes_empresa) else "prensa"
            it["faenas"] = [faena["id"]]
            if idioma != "es":
                it["idioma"] = idioma
            etiquetar(it)
            it["recolectada"] = ahora
            previas[it["id"]] = it
            nuevas += 1

    # Las notas de los casos excepcionales (cada_15_min) se guardan todas, porque las usan
    # las páginas de cada caso; el resto se limita a las MAX_NOTICIAS más recientes.
    ordenadas = sorted(previas.values(), key=lambda n: n.get("fecha") or "", reverse=True)
    de_caso = [n for n in ordenadas if frecuentes & set(n["faenas"])]
    otras = [n for n in ordenadas if not frecuentes & set(n["faenas"])][:MAX_NOTICIAS]
    noticias = sorted(de_caso + otras, key=lambda n: n.get("fecha") or "", reverse=True)
    con_grupo = agrupar(noticias)
    salida = {
        "actualizado": ahora,
        "ultima_ronda_completa": ahora if ronda_completa else (ultima.isoformat() if ultima else None),
        "total": len(noticias),
        "fuente": "Google News y Bing News (RSS). Se guardan solo título, medio, fecha y enlace.",
        "noticias": noticias,
    }
    SALIDA.write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"Ronda {'completa' if ronda_completa else 'solo casos excepcionales'}. Noticias nuevas: {nuevas}. Total: {len(noticias)}. Grupos con varias notas: {con_grupo}. Fuentes usadas: {usadas}")
    for e in errores:
        print("Error:", e, file=sys.stderr)
    # Solo falla si no funcionó ninguna búsqueda
    total_busquedas = len(consultas)
    if errores and len(errores) == total_busquedas:
        sys.exit(1)


if __name__ == "__main__":
    main()
