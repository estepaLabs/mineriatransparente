"""
Carga los resultados de laboratorio de los reportes diarios que Anglo American entrega a la SMA
por las Medidas Urgentes y Transitorias (Res. Ex. SMA N° 3291/2026), expediente MP-016-2026 del SNIFA.

Cada "Adjunto informe" del expediente es un zip con planillas en el formato estándar de la SMA
(Res. Ex. N° 223/2015 y N° 894/2019):
  - "3.2 Calidad Agua Superficial PLS*.xlsx": PLS que entra a la planta de neutralización y efluente neutralizado.
  - "3.3 Calidad Agua Superficial SF*.xlsx": estero San Francisco, Yerba Loca y Mapocho.
Las muestras las toma y analiza la ETFA Centro de Ecología Aplicada (código 017-01), acreditada por la SMA
y contratada por la empresa.

Uso:
    python scripts/cargar_reportes_sma.py CARPETA_CON_LOS_ZIP_DESCOMPRIMIDOS

Escribe data/los-bronces/sma/monitoreo_mut.csv. Cada fila lleva el enlace al adjunto del SNIFA de donde sale.
Si una misma muestra aparece en más de un reporte, se guarda una sola vez (la del reporte más antiguo).
"""

import csv
import datetime as dt
import glob
import re
import sys
import warnings
from pathlib import Path

from openpyxl import load_workbook

warnings.filterwarnings("ignore")
RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "data" / "los-bronces" / "sma" / "monitoreo_mut.csv"
DOCS = RAIZ / "data" / "los-bronces" / "sma" / "documentos.csv"

NOMBRES = {
    "SF-VTO": "Estero San Francisco en Trampa de Piedra, túnel Ortiga",
    "SF-PMS": "Estero San Francisco en Paso Marchant",
    "SF-AYL": "Estero San Francisco antes del Yerba Loca",
    "YL-ASF": "Estero Yerba Loca antes del San Francisco",
    "RM-LA": "Río Mapocho en Los Almendros",
    "SF-FPN": "Estero San Francisco, sector planta de neutralización",
    "Agua Neutralizada": "Salida de la planta de neutralización (efluente neutralizado)",
    "PLS Afluente Planta Neutralización": "Entrada a la planta de neutralización (PLS)",
}

# La planilla del 3 de diciembre trae solo la fecha. La hora sale de las tablas 5 y 6 del mismo
# reporte (PDF "Reporte diario MUT", páginas 7 y 8), que citan los mismos informes de laboratorio.
HORAS_3_DIC = {
    "PLS Afluente Planta Neutralización": "08:43", "Agua Neutralizada": "09:22", "SF-VTO": "09:46",
    "SF-PMS": "10:19", "SF-AYL": "10:54", "YL-ASF": "11:02", "RM-LA": "11:22",
}


def fecha(v):
    if isinstance(v, dt.datetime):
        return v
    s = str(v).strip()
    for f in ("%d-%m-%Y %H:%M", "%d-%m-%y %H:%M", "%d-%m-%Y", "%d/%m/%Y %H:%M", "%Y-%m-%d %H:%M:%S"):
        try:
            return dt.datetime.strptime(s, f)
        except ValueError:
            pass
    raise ValueError(f"fecha no reconocida: {s}")


def dia_reporte(ruta):
    """Fecha del reporte según el nombre de su carpeta, p. ej. '18. Reporte_19-12-2026'."""
    m = re.search(r"Reporte[^/]*?(\d{2})-(\d{2})-(\d{4})", ruta)
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else ""


def main(carpeta):
    adjuntos = {}
    with open(DOCS, encoding="utf-8") as f:
        for d in csv.DictReader(f):
            if d["tipo"] == "Adjunto del reporte diario" and d["reporte_de"]:
                adjuntos[d["reporte_de"]] = d
    filas, vistos = [], set()
    planillas = sorted(glob.glob(str(Path(carpeta) / "**" / "3.[23]*.xlsx"), recursive=True), key=dia_reporte)
    for ruta in planillas:
        rep = dia_reporte(ruta)
        doc = adjuntos.get(rep)
        if not doc:
            print("sin documento en documentos.csv para el reporte del", rep, "->", ruta)
            continue
        ws = load_workbook(ruta, data_only=True, read_only=True)["DatosMonitoreo"]
        for r in ws.iter_rows(min_row=2, values_only=True):
            if not r[0] or r[5] is None or r[5] == "":
                continue
            fe = fecha(r[7])
            clave = (r[0], fe, r[3], r[8])
            if clave in vistos:
                continue
            vistos.add(clave)
            filas.append({
                "fecha": fe.strftime("%Y-%m-%d"),
                "hora": fe.strftime("%H:%M") if fe.hour or fe.minute else (HORAS_3_DIC.get(r[0], "") if fe.strftime("%Y-%m-%d") == "2026-12-03" else ""),
                "punto": r[0],
                "lugar": NOMBRES.get(r[0], r[0]),
                "parametro": r[3],
                "grupo": r[8],
                "condicion": {"Igual": "", "Menor a": "<", "Mayor a": ">"}.get(r[6], r[6] or ""),
                "valor": r[5],
                "unidad": r[9],
                "informe_laboratorio": r[13],
                "etfa": r[12],
                "reporte_del": rep,
                "documento": doc["documento"],
                "url": doc["url"],
            })
    filas.sort(key=lambda x: (x["fecha"], x["hora"], x["punto"], x["parametro"], x["grupo"]))
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    with open(SALIDA, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(filas[0].keys()), lineterminator="\n")
        w.writeheader()
        w.writerows(filas)
    print(len(filas), "resultados en", SALIDA.relative_to(RAIZ))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
