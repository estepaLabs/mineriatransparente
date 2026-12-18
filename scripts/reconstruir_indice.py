"""
Reconstruye el índice de transparencia del caso Los Bronces para los días
anteriores al primer registro diario (17 de diciembre de 2026).

Para cada día, desde el 25 de noviembre, cuenta solo lo que ya era público:
  - claves.csv: cada cifra desde su columna "publicado" (fecha de la fuente citada).
  - avisos.csv: cada aviso desde su columna "publicado".
  - transparencia.csv: cada dato con su estado actual desde su columna "desde";
    antes de esa fecha cuenta como "No publicado".
Usa las mismas reglas que la página y que scripts/registrar_indice.py.

Es una estimación: una cifra pudo conocerse antes por otra vía que no está
citada en el caso. Las filas se marcan con tipo "reconstruido" y no tocan
las filas "registrado".

Uso:
    python scripts/reconstruir_indice.py
"""

import csv
from datetime import date, timedelta
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CASO = RAIZ / "data" / "los-bronces"
HISTORIAL = CASO / "indice_historial.csv"
CAMPOS = ["fecha", "puntos", "nivel", "tipo", "nota"]
INICIO = date(2026, 11, 25)


def leer(nombre):
    with open(CASO / nombre, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def r1(v):
    return round(v * 10) / 10


def indice(dia, t, c, a):
    d = dia.isoformat()
    estados = [(x["estado"] if x["desde"] and x["desde"] <= d else "No publicado", x["formato"]) for x in t]
    n = len(estados)
    pub = sum(e == "Publicado" for e, _ in estados)
    par = sum(e == "Parcial" for e, _ in estados)
    disp = (2 * pub + par) / (2 * n) if n else 0
    cl = [x for x in c if x["publicado"] and x["publicado"] <= d]
    ver = sum(1 for x in cl if x["origen"] and x["origen"] != "Empresa")
    verif = ver / len(cl) if cl else 0
    av = [x for x in a if x["demora_horas"] != "" and x["publicado"] and x["publicado"] <= d]
    ok = sum(float(x["demora_horas"]) <= float(x["plazo_horas"]) for x in av)
    opor = ok / len(av) if av else 0
    fv = {"Abierto": 1, "Con barrera": 0.5}
    disponibles = [f for e, f in estados if e in ("Publicado", "Parcial")]
    form = sum(fv.get(f, 0) for f in disponibles) / len(disponibles) if disponibles else 0
    puntos = round(r1(disp * 40) + r1(verif * 20) + r1(opor * 20) + r1(form * 20))
    return puntos, min(5, puntos // 20 + 1), len(cl), par + pub, len(av)


def main():
    t, c, a = leer("transparencia.csv"), leer("claves.csv"), leer("avisos.csv")
    filas = []
    if HISTORIAL.exists():
        with open(HISTORIAL, encoding="utf-8", newline="") as f:
            filas = [r for r in csv.DictReader(f) if r.get("tipo", "registrado") != "reconstruido"]
    for r in filas:
        r.setdefault("tipo", "registrado")
    primero = min((date.fromisoformat(r["fecha"]) for r in filas), default=date.today())
    previo, nuevas, dia = None, [], INICIO
    while dia < primero:
        puntos, nivel, ncl, ndat, nav = indice(dia, t, c, a)
        nota = ""
        if previo and (ncl, ndat, nav) != previo:
            partes = []
            k = ncl - previo[0]
            if k > 0:
                partes.append("1 cifra clave nueva" if k == 1 else f"{k} cifras clave nuevas")
            k = ndat - previo[1]
            if k > 0:
                partes.append("1 dato pasa a público en parte" if k == 1 else f"{k} datos pasan a públicos en parte")
            k = nav - previo[2]
            if k > 0:
                partes.append("se conoce 1 aviso a la SMA" if k == 1 else f"se conocen {k} avisos a la SMA")
            txt = "; ".join(partes) + "."
            nota = txt[0].upper() + txt[1:] if partes else ""
        elif previo is None:
            nota = "Inicio del episodio."
        nuevas.append({"fecha": dia.isoformat(), "puntos": str(puntos), "nivel": str(nivel), "tipo": "reconstruido", "nota": nota})
        previo = (ncl, ndat, nav)
        dia += timedelta(days=1)
    todas = sorted(nuevas + filas, key=lambda r: r["fecha"])
    with open(HISTORIAL, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CAMPOS, lineterminator="\n", extrasaction="ignore")
        w.writeheader()
        w.writerows(todas)
    for r in nuevas:
        print(r["fecha"], r["puntos"], r["nota"])


if __name__ == "__main__":
    main()
