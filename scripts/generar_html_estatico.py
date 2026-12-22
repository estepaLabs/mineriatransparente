"""
Escribe dentro del HTML una versión fija del contenido que las páginas cargan con JavaScript,
para que los buscadores lo lean sin ejecutar código:

  - noticias.html: las noticias más recientes (agrupadas por hecho, como en la página).
  - beta.html: los casos y todas las fuentes del directorio, por región.

El contenido va entre los comentarios <!-- estatico:NOMBRE --> y <!-- /estatico:NOMBRE -->.
Cuando la página carga los datos, el JavaScript lo reemplaza por la versión con filtros,
así que la persona ve lo mismo que antes.

Lo corre el workflow noticias.yml después de recolectar. También se puede correr a mano:
    python scripts/generar_html_estatico.py
"""

import html
import json
import re
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

RAIZ = Path(__file__).resolve().parent.parent
DATA = RAIZ / "data"
CHILE = ZoneInfo("America/Santiago")
MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"]
MAX_NOTICIAS = 100


def esc(s):
    return html.escape(s or "", quote=True)


def leer(nombre):
    with open(DATA / nombre, encoding="utf-8") as f:
        return json.load(f)


def fecha(iso):
    if not iso:
        return ""
    d = datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(CHILE)
    return f"{d.day} {MESES[d.month - 1]} {d.year}"


def reemplazar(pagina, nombre, contenido):
    ruta = RAIZ / pagina
    texto = ruta.read_text(encoding="utf-8")
    patron = re.compile(r"(<!-- estatico:%s -->).*?(<!-- /estatico:%s -->)" % (nombre, nombre), re.S)
    if not patron.search(texto):
        raise SystemExit(f"{pagina}: faltan los comentarios estatico:{nombre}")
    nuevo = patron.sub(lambda m: m.group(1) + "\n" + contenido + "\n" + m.group(2), texto)
    if nuevo != texto:
        ruta.write_text(nuevo, encoding="utf-8")
        return True
    return False


def noticias_html():
    dn, df = leer("noticias.json"), leer("faenas.json")
    faenas = {f["id"]: f for f in df.get("faenas", []) + df.get("generales", [])}
    grupos = {}
    for n in dn.get("noticias", []):
        grupos.setdefault(n.get("grupo") or n["id"], []).append(n)
    lista = [sorted(g, key=lambda n: n.get("fecha") or "", reverse=True) for g in grupos.values()]
    lista.sort(key=lambda g: g[0].get("fecha") or "", reverse=True)

    def nota(n):
        etq = []
        if n.get("tipo") == "comunicado":
            etq.append('<span class="etq comunicado">Comunicado de empresa</span>')
        etq += [f'<span class="etq">{esc(faenas[i]["nombre"])}</span>'
                for i in n.get("faenas", []) if i in faenas and not faenas[i].get("general")]
        etq += [f'<span class="etq">{esc(r)}</span>' for r in n.get("regiones", [])]
        return (f'<a href="{esc(n["enlace"])}" target="_blank" rel="noopener">{esc(n["titulo"])}</a>'
                f'<div class="meta"><span>{esc(n.get("medio"))}</span><span>{fecha(n.get("fecha"))}</span>{"".join(etq)}</div>')

    filas = []
    for g in lista[:MAX_NOTICIAS]:
        extra = ""
        if len(g) > 1:
            k = len(g) - 1
            extra = (f'<details><summary>{k} {"medio más" if k == 1 else "medios más"} con esta noticia</summary>'
                     f'<ul class="otras">{"".join("<li>" + nota(n) + "</li>" for n in g[1:])}</ul></details>')
        filas.append(f"<li>{nota(g[0])}{extra}</li>")
    return "\n".join(filas)


def nombre_region(r):
    if r == "Metropolitana":
        return "Región Metropolitana"
    if r in ("Maule", "Biobío"):
        return "Región del " + r
    return "Región de " + r


def directorio_html():
    d, df, dc = leer("directorio.json"), leer("faenas.json"), leer("casos.json")
    casos = "\n".join(
        f'<div class="caso"><a href="{esc(k["url"])}" style="text-decoration:none;color:inherit;display:block">'
        f'<span class="caso-et">{esc(k.get("etiqueta") or "Caso")}</span>'
        f'<span class="caso-tit">{esc(k["nombre"])}</span>'
        f'<span class="caso-desc">{esc(k.get("descripcion"))}</span>'
        f'<span class="caso-ir">Ver el caso &rarr;</span></a></div>'
        for k in dc.get("casos", []))

    def tarjeta(f):
        marca = ('<span class="marca si">Base de datos descargable</span>' if f.get("descargable")
                 else '<span class="marca no">Consulta</span>')
        desc = f' · <a href="{esc(f["descarga"])}">descargar</a>' if f.get("descarga") else ""
        return (f'<div class="fuente"><div class="fila"><a class="nombre" href="{esc(f["url"])}" target="_blank" rel="noopener">'
                f'{esc(f["nombre"])}</a>{marca}</div><div class="inst">{esc(f.get("institucion"))}</div>'
                f'<p class="desc">{esc(f.get("descripcion"))}</p><div class="formato">{esc(f.get("formato"))}{desc}</div></div>')

    bloques = []
    for r in ["Nacional"] + df.get("regiones", []):
        fs = [f for f in d["fuentes"] if r in (f.get("regiones") or ["Nacional"])]
        fa = [f for f in df.get("faenas", []) if f.get("region") == r]
        if not fs and not fa:
            continue
        titulo = "Nacional (todo el país)" if r == "Nacional" else nombre_region(r)
        lista = ""
        if fa:
            lista = ('<div class="faenas">Faenas: ' + "".join(
                f'<a href="noticias.html?faena={esc(f["id"])}" title="Noticias de {esc(f["nombre"])}">{esc(f["nombre"])}</a>' for f in fa)
                + f' · <a href="noticias.html?region={esc(r)}">Noticias de la región</a></div>')
        cuerpo = "".join(
            f"<h3>{esc(cat)}</h3>" + "".join(tarjeta(f) for f in fs if f["categoria"] == cat)
            for cat in d["categorias"] if any(f["categoria"] == cat for f in fs))
        partes = [f'{len(fa)} {"faena" if len(fa) == 1 else "faenas"}' if fa else "",
                  f'{len(fs)} {"fuente" if len(fs) == 1 else "fuentes"}' if fs else ""]
        cuenta = " · ".join(p for p in partes if p)
        bloques.append(f'<details class="reg"><summary><span class="rt">{esc(titulo)}</span><span class="rc">{cuenta}</span></summary>'
                       f'<div class="cuerpo">{lista}{cuerpo}</div></details>')
    return casos, "\n".join(bloques)


def main():
    cambios = []
    if reemplazar("noticias.html", "noticias", noticias_html()):
        cambios.append("noticias.html")
    casos, lista = directorio_html()
    a = reemplazar("beta.html", "casos", casos)
    b = reemplazar("beta.html", "directorio", lista)
    if a or b:
        cambios.append("beta.html")
    print("Actualizado: " + (", ".join(cambios) if cambios else "sin cambios"))


if __name__ == "__main__":
    main()
