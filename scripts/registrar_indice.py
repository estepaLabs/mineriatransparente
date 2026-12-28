"""
Registra el índice de transparencia del caso Los Bronces en el historial.

Calcula el índice con las mismas reglas que la página (casopiloto1mapocho.html,
dash.calc('indice') e 'indice_total') a partir de transparencia.csv y
avisos.csv y cifras.csv, y escribe una fila por día (hora de Chile) en
data/los-bronces/indice_historial.csv. Si el día ya está, actualiza el puntaje
y conserva la nota escrita a mano.

Con --reconstruir recalcula todos los días desde el 25 de noviembre de 2026,
contando cada dato desde su fecha en publico_desde y verificado_desde
(transparencia.csv) y cada aviso y cada cifra desde conocido_desde (avisos.csv
y cifras.csv).

Si cambian las reglas del índice en la página, hay que cambiarlas aquí también.

Uso:
    python scripts/registrar_indice.py
    python scripts/registrar_indice.py --reconstruir
"""

import csv
import math
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

RAIZ = Path(__file__).resolve().parent.parent
CASO = RAIZ / "data" / "los-bronces"
HISTORIAL = CASO / "indice_historial.csv"
CAMPOS = ["fecha", "puntos", "nivel", "nota"]
INICIO = "2026-11-25"


def leer(nombre):
    with open(CASO / nombre, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def r1(v):
    # Igual que Math.round en la página: redondea 0,5 hacia arriba (round() de Python redondea al par).
    return math.floor(v * 10 + 0.5) / 10


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def calcular(dia=None):
    """Metodología v0.4 (ver metodologia-indice.html).

    Sin dia, usa todo lo que hay hoy (igual que la página). Con dia
    (AAAA-MM-DD), cuenta solo lo que ya era público ese día.
    """
    t, a, c = leer("transparencia.csv"), leer("avisos.csv"), leer("cifras.csv")
    n = len(t)

    def ya(fecha):
        return dia is None or (fecha != "" and fecha <= dia)

    publico = [x for x in t if x["estado"] in ("Publicado", "Parcial") and ya(x.get("publico_desde", ""))]
    niv = {"A": 1, "B": 0.7, "C": 0.3, "D": 0.1}
    disp = sum(niv.get(x.get("nivel_fuente", ""), 0) for x in publico) / n if n else 0
    # Verificabilidad (desde v0.3): sobre los datos esenciales (1, 0,5 o 0 cada uno), no sobre las cifras conocidas.
    verif = sum(num(x.get("verificado")) for x in t if ya(x.get("verificado_desde", ""))) / n if n else 0
    av = [x for x in a if x["demora_horas"] != "" and ya(x.get("conocido_desde", ""))]
    ok = sum(float(x["demora_horas"]) <= float(x["plazo_horas"]) for x in av)
    p_av = ok / len(av) if av else 0
    # Cifras iniciales comparadas con una constatación posterior (cifras.csv): promedio con los avisos;
    # si no hay ninguna comparable, solo cuentan los avisos.
    cf = [x for x in c if x["coincide"] != "" and ya(x.get("conocido_desde", ""))]
    c_ok = sum(num(x["coincide"]) == 1 for x in cf)
    opor = (p_av + c_ok / len(cf)) / 2 if cf else p_av
    fv = {"Abierto": 1, "Con barrera": 0.5, "PDF con texto": 0.2}
    form = sum(fv.get(x["formato"], 0) for x in publico) / n if n else 0
    # Igual que Math.round en la página (redondea 0,5 hacia arriba).
    puntos = int(r1(disp * 35) + r1(verif * 25) + r1(opor * 25) + r1(form * 15) + 0.5 + 1e-9)
    nivel = min(5, puntos // 20 + 1)
    return puntos, nivel


def leer_historial():
    if not HISTORIAL.exists():
        return []
    with open(HISTORIAL, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def guardar(filas):
    filas.sort(key=lambda f: f["fecha"])
    with open(HISTORIAL, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CAMPOS, lineterminator="\n")
        w.writeheader()
        w.writerows(filas)


def poner(filas, dia, puntos, nivel):
    for f in filas:
        if f["fecha"] == dia:
            f["puntos"], f["nivel"] = str(puntos), str(nivel)
            return
    filas.append({"fecha": dia, "puntos": str(puntos), "nivel": str(nivel), "nota": ""})


def main():
    hoy = datetime.now(ZoneInfo("America/Santiago")).strftime("%Y-%m-%d")
    filas = leer_historial()
    if "--reconstruir" in sys.argv[1:]:
        d, fin = date.fromisoformat(INICIO), date.fromisoformat(hoy)
        while d <= fin:
            dia = d.isoformat()
            puntos, nivel = calcular(dia if dia < hoy else None)
            poner(filas, dia, puntos, nivel)
            print(f"{dia}: {puntos} de 100, nivel {nivel}")
            d += timedelta(days=1)
    else:
        puntos, nivel = calcular()
        poner(filas, hoy, puntos, nivel)
        print(f"{hoy}: {puntos} de 100, nivel {nivel}")
    guardar(filas)


if __name__ == "__main__":
    main()
