"""
Registra el índice de transparencia del caso Los Bronces en el historial.

Calcula el índice con las mismas reglas que la página (casopiloto1mapocho.html,
dash.calc('indice') e 'indice_total') a partir de transparencia.csv, claves.csv
y avisos.csv, y escribe una fila por día (hora de Chile) en
data/los-bronces/indice_historial.csv. Si el día ya está, actualiza el puntaje
y conserva la nota escrita a mano.

Si cambian las reglas del índice en la página, hay que cambiarlas aquí también.

Uso:
    python scripts/registrar_indice.py
"""

import csv
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

RAIZ = Path(__file__).resolve().parent.parent
CASO = RAIZ / "data" / "los-bronces"
HISTORIAL = CASO / "indice_historial.csv"
CAMPOS = ["fecha", "puntos", "nivel", "tipo", "nota"]


def leer(nombre):
    with open(CASO / nombre, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def r1(v):
    return round(v * 10) / 10


def calcular():
    t, c, a = leer("transparencia.csv"), leer("claves.csv"), leer("avisos.csv")
    n = len(t)
    pub = sum(x["estado"] == "Publicado" for x in t)
    par = sum(x["estado"] == "Parcial" for x in t)
    disp = (2 * pub + par) / (2 * n) if n else 0
    ver = sum(1 for x in c if x["origen"] and x["origen"] != "Empresa")
    verif = ver / len(c) if c else 0
    av = [x for x in a if x["demora_horas"] != ""]
    ok = sum(float(x["demora_horas"]) <= float(x["plazo_horas"]) for x in av)
    opor = ok / len(av) if av else 0
    disponibles = [x for x in t if x["estado"] in ("Publicado", "Parcial")]
    fv = {"Abierto": 1, "Con barrera": 0.5}
    form = sum(fv.get(x["formato"], 0) for x in disponibles) / len(disponibles) if disponibles else 0
    puntos = round(r1(disp * 40) + r1(verif * 20) + r1(opor * 20) + r1(form * 20))
    nivel = min(5, puntos // 20 + 1)
    return puntos, nivel


def main():
    puntos, nivel = calcular()
    hoy = datetime.now(ZoneInfo("America/Santiago")).strftime("%Y-%m-%d")
    filas = []
    if HISTORIAL.exists():
        with open(HISTORIAL, encoding="utf-8", newline="") as f:
            filas = list(csv.DictReader(f))
    for f in filas:
        f.setdefault("tipo", "registrado")
    for f in filas:
        if f["fecha"] == hoy:
            f["puntos"], f["nivel"], f["tipo"] = str(puntos), str(nivel), "registrado"
            break
    else:
        filas.append({"fecha": hoy, "puntos": str(puntos), "nivel": str(nivel), "tipo": "registrado", "nota": ""})
    filas.sort(key=lambda f: f["fecha"])
    with open(HISTORIAL, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CAMPOS, lineterminator="\n")
        w.writeheader()
        w.writerows(filas)
    print(f"{hoy}: {puntos} de 100, nivel {nivel}")


if __name__ == "__main__":
    main()
