"""
Genera data/cuenca_maipo.geojson con la cuenca del río Maipo y sus subcuencas.

Fuentes, en orden:
1. Capa oficial DGA (Banco Nacional de Aguas) publicada por el Ministerio del
   Medio Ambiente: servicio SIMBIO_DIVISION_CUENCA (capas Cuencas y Subcuencas).
2. Si ese servicio no responde: HydroBASINS (HydroSHEDS, WWF), nivel 6 para
   subcuencas, tomando todas las unidades aguas arriba de la desembocadura
   del Maipo. En este caso las subcuencas no tienen nombre oficial.

Se corre a mano desde GitHub Actions (workflow "Generar cuencas").
"""

import io
import json
import sys
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "data" / "cuenca_maipo.geojson"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

MMA = "https://arcgis.mma.gob.cl/server/rest/services/SIMBIO/SIMBIO_DIVISION_CUENCA/MapServer"
HYBAS = "https://data.hydrosheds.org/file/HydroBASINS/standard/hybas_sa_lev{n:02d}_v1c.zip"
# Punto en el río Maipo cerca de su desembocadura (Llolleo), lon, lat
DESEMBOCADURA = (-71.58, -33.62)
SIMPLIFICAR = 0.0008  # grados, para que el archivo pese poco


def get(url, params=None, timeout=120):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def get_json(url, params):
    d = json.loads(get(url, params))
    if "error" in d:
        raise RuntimeError(d["error"])
    return d


# ---------------------------------------------------------------- fuente DGA/MMA

def atributos(capa):
    d = get_json(f"{MMA}/{capa}/query", {"where": "1=1", "outFields": "*", "returnGeometry": "false", "f": "json"})
    return [f["attributes"] for f in d["features"]]


def geometrias(capa, campo_id, ids):
    lista = ",".join(str(i) for i in ids)
    return get_json(f"{MMA}/{capa}/query", {
        "objectIds": lista, "outFields": "*", "returnGeometry": "true",
        "outSR": "4326", "maxAllowableOffset": SIMPLIFICAR, "f": "geojson"})


def desde_mma():
    cuencas = atributos(0)
    print("Campos de cuencas:", list(cuencas[0].keys()))
    maipo = [a for a in cuencas if any(isinstance(v, str) and "maipo" in v.lower() for v in a.values())]
    if not maipo:
        raise RuntimeError("No se encontró la cuenca del Maipo en la capa de cuencas")
    a_maipo = maipo[0]
    print("Cuenca encontrada:", a_maipo)
    oid = next(k for k in a_maipo if k.lower() in ("objectid", "fid", "oid"))
    codigo = next((str(v) for k, v in a_maipo.items() if "cod" in k.lower() and v not in (None, "")), None)
    print("Código de cuenca:", codigo)

    subs = atributos(1)
    print("Campos de subcuencas:", list(subs[0].keys()))
    elegidas = []
    for a in subs:
        cods = [str(v) for k, v in a.items() if "cod" in k.lower() and v is not None]
        if codigo and any(c == codigo for c in cods):
            elegidas.append(a)
    if not elegidas:
        # algunos datos traen el código de subcuenca que empieza con el de la cuenca
        elegidas = [a for a in subs if codigo and any(
            str(v).startswith(codigo) for k, v in a.items() if "cod" in k.lower() and v is not None)]
    if not elegidas:
        raise RuntimeError("No se encontraron subcuencas con el código " + str(codigo))
    oid_s = next(k for k in elegidas[0] if k.lower() in ("objectid", "fid", "oid"))
    print("Subcuencas encontradas:", len(elegidas))

    g_cuenca = geometrias(0, oid, [a_maipo[oid]])
    g_subs = geometrias(1, oid_s, [a[oid_s] for a in elegidas])
    feats = []
    for f in g_cuenca["features"]:
        p = f["properties"]
        f["properties"] = {"tipo": "cuenca", "nombre": nombre_de(p) or "Río Maipo", "codigo": codigo,
                           "fuente": "DGA, Banco Nacional de Aguas (servicio MMA)"}
        feats.append(f)
    for f in g_subs["features"]:
        p = f["properties"]
        f["properties"] = {"tipo": "subcuenca", "nombre": nombre_de(p), "codigo": codigo_de(p),
                           "fuente": "DGA, Banco Nacional de Aguas (servicio MMA)"}
        feats.append(f)
    return feats


def nombre_de(p):
    for k, v in p.items():
        if k.lower().startswith("nom") and isinstance(v, str) and v.strip():
            return v.strip().title()
    return None


def codigo_de(p):
    for k in sorted(p, key=len, reverse=True):
        if "cod" in k.lower() and p[k] not in (None, ""):
            return str(p[k])
    return None


# ---------------------------------------------------------------- fuente HydroBASINS

def desde_hydrobasins(nivel=6):
    import shapefile
    from shapely.geometry import Point, shape, mapping
    from shapely.ops import unary_union

    print("Descargando HydroBASINS nivel", nivel)
    z = zipfile.ZipFile(io.BytesIO(get(HYBAS.format(n=nivel), timeout=600)))
    base = next(n[:-4] for n in z.namelist() if n.endswith(".shp"))
    sf = shapefile.Reader(shp=io.BytesIO(z.read(base + ".shp")), dbf=io.BytesIO(z.read(base + ".dbf")),
                          shx=io.BytesIO(z.read(base + ".shx")))
    campos = [f[0] for f in sf.fields[1:]]
    # solo la zona central de Chile para no cargar todo Sudamérica
    regs = []
    for sr in sf.iterShapeRecords():
        x0, y0, x1, y1 = sr.shape.bbox
        if x1 < -72.5 or x0 > -69.0 or y1 < -35.0 or y0 > -32.0:
            continue
        regs.append((dict(zip(campos, sr.record)), shape(sr.shape.__geo_interface__)))
    por_id = {r["HYBAS_ID"]: (r, g) for r, g in regs}
    punto = Point(*DESEMBOCADURA)
    salida = next((i for i, (r, g) in por_id.items() if g.contains(punto)), None)
    if salida is None:
        raise RuntimeError("No se encontró la unidad que contiene la desembocadura")
    hijos = {}
    for i, (r, g) in por_id.items():
        hijos.setdefault(r["NEXT_DOWN"], []).append(i)
    cuenca, pila = [], [salida]
    while pila:
        i = pila.pop()
        cuenca.append(i)
        pila.extend(hijos.get(i, []))
    print("Unidades aguas arriba:", len(cuenca))
    feats = []
    contorno = unary_union([por_id[i][1] for i in cuenca]).simplify(SIMPLIFICAR)
    feats.append({"type": "Feature", "geometry": mapping(contorno),
                  "properties": {"tipo": "cuenca", "nombre": "Río Maipo", "codigo": None,
                                 "fuente": "HydroBASINS (HydroSHEDS)"}})
    for n, i in enumerate(sorted(cuenca), 1):
        r, g = por_id[i]
        feats.append({"type": "Feature", "geometry": mapping(g.simplify(SIMPLIFICAR)),
                      "properties": {"tipo": "subcuenca", "nombre": None, "codigo": str(i),
                                     "area_km2": round(r.get("SUB_AREA", 0)),
                                     "fuente": "HydroBASINS (HydroSHEDS) nivel %d" % nivel}})
    return feats


def main():
    feats = None
    try:
        feats = desde_mma()
    except Exception as e:
        print("Fuente DGA/MMA no disponible:", e)
    if not feats:
        feats = desde_hydrobasins()
    SALIDA.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False),
                      encoding="utf-8")
    print("Guardado", SALIDA, "con", len(feats), "polígonos;", round(SALIDA.stat().st_size / 1024), "KB")


if __name__ == "__main__":
    sys.exit(main())
