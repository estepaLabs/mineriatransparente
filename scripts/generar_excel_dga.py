"""
Genera el Excel con todos los datos de la DGA del caso Los Bronces.

Lee data/los-bronces/mapocho.csv (la fuente que usa el sitio) y escribe
data/los-bronces/dga/datos_dga_mapocho.xlsx con dos hojas:
  - Mediciones: todas las mediciones, una fila cada 30 minutos.
  - Acerca de: fuente, estación, período, advertencias y cómo se actualiza.

El workflow .github/workflows/excel-dga.yml lo corre solo cada vez que
cambia mapocho.csv, así que el Excel siempre coincide con el sitio.

Uso:
    python scripts/generar_excel_dga.py
"""

import csv
import io
import re
import zipfile
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

RAIZ = Path(__file__).resolve().parent.parent
ENTRADA = RAIZ / "data" / "los-bronces" / "mapocho.csv"
SALIDA = RAIZ / "data" / "los-bronces" / "dga" / "datos_dga_mapocho.xlsx"

# campo del CSV -> (encabezado en el Excel, formato de número)
COLUMNAS = [
    ("temp", "Temperatura del agua (°C)", "0.0"),
    ("Q", "Caudal (m³/s)", "0.000"),
    ("pp", "Precipitación instantánea (mm)", "0.0"),
    ("ce", "Conductividad específica a 25 °C (µS/cm)", "0.0"),
    ("ph", "pH", "0.00"),
    ("turb", "Turbiedad (NTU)", "0.0"),
]

FUENTE = Font(name="Arial", size=10)
TITULO = Font(name="Arial", size=10, color="FFFFFF")
RELLENO_TITULO = PatternFill("solid", fgColor="7A4A26")
LINEA = Border(bottom=Side(style="thin", color="BFBFBF"))


def numero(texto):
    texto = (texto or "").strip()
    if not texto:
        return None
    try:
        return float(texto)
    except ValueError:
        return None


def main():
    with open(ENTRADA, encoding="utf-8") as f:
        filas = list(csv.DictReader(f))
    filas.sort(key=lambda r: r["fecha"])

    wb = Workbook()

    # Hoja 1: mediciones
    ws = wb.active
    ws.title = "Mediciones"
    encabezados = ["Fecha y hora (hora de Chile)"] + [c[1] for c in COLUMNAS]
    ws.append(encabezados)
    for celda in ws[1]:
        celda.font = TITULO
        celda.fill = RELLENO_TITULO
        celda.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 42

    for r in filas:
        fecha = datetime.strptime(r["fecha"], "%Y-%m-%d %H:%M:%S")
        ws.append([fecha] + [numero(r.get(campo)) for campo, _, _ in COLUMNAS])

    for fila in ws.iter_rows(min_row=2, max_row=ws.max_row):
        fila[0].number_format = "dd-mm-yyyy hh:mm"
        for celda, (_, _, formato) in zip(fila[1:], COLUMNAS):
            celda.number_format = formato
        for celda in fila:
            celda.font = FUENTE

    ws.column_dimensions["A"].width = 20
    for i in range(2, len(encabezados) + 1):
        ws.column_dimensions[get_column_letter(i)].width = 18
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(encabezados))}{ws.max_row}"

    # Hoja 2: acerca de los datos
    info = wb.create_sheet("Acerca de")
    primera = datetime.strptime(filas[0]["fecha"], "%Y-%m-%d %H:%M:%S")
    ultima = datetime.strptime(filas[-1]["fecha"], "%Y-%m-%d %H:%M:%S")
    datos = [
        ("Datos de la DGA, caso Los Bronces y el río Mapocho", ""),
        ("", ""),
        ("Fuente", "Dirección General de Aguas (DGA), Ministerio de Obras Públicas. Sistema Hidrométrico en Línea."),
        ("Enlace", "https://snia.mop.gob.cl/dgasat/pages/dgasat_main/dgasat_main.htm"),
        ("Estación", "Río Mapocho en Los Almendros, Lo Barnechea (código BNA 05722002-3)"),
        ("Frecuencia", "Una medición cada 30 minutos"),
        ("Hora", "Hora local de Chile, tal como la publica la DGA"),
        ("Primera medición", primera.strftime("%d-%m-%Y %H:%M")),
        ("Última medición", ultima.strftime("%d-%m-%Y %H:%M")),
        ("Cantidad de mediciones", len(filas)),
        ("", ""),
        ("Advertencia", "La DGA indica que sus datos en línea son preliminares hasta que los valida, así que algún valor puntual podría corregirse."),
        ("Celdas vacías", "La estación no informó ese parámetro en esa medición. No se rellenan ni se estiman valores."),
        ("Cómo se actualiza", "Los datos se descargan manualmente desde la DGA una vez al día, en la mañana. Este archivo se regenera automáticamente cada vez que se agregan datos."),
        ("Sitio", "https://mineriatransparente.cl/casopiloto1mapocho.html"),
        ("Licencia", "Creative Commons Atribución 4.0 Internacional (CC BY 4.0): https://creativecommons.org/licenses/by/4.0/deed.es. Se puede usar, copiar y adaptar, incluso con fines comerciales, citando la fuente."),
        ("Cómo citar", "Minería Transparente, con datos de la Dirección General de Aguas (DGA)."),
        ("Datos originales", "Las mediciones son de la DGA y mantienen sus propias condiciones de uso. La licencia cubre esta recopilación: el archivo ordenado y sus correcciones."),
    ]
    for fila in datos:
        info.append(list(fila))
    for fila in info.iter_rows():
        for celda in fila:
            celda.font = FUENTE
            celda.alignment = Alignment(vertical="top", wrap_text=True)
        fila[0].border = LINEA
        fila[1].border = LINEA
    info["A1"].font = Font(name="Arial", size=12)
    info["A1"].border = Border()
    info["B1"].border = Border()
    info["A2"].border = Border()
    info["B2"].border = Border()
    info.column_dimensions["A"].width = 24
    info.column_dimensions["B"].width = 90

    # Fechas internas fijas (la última medición), para que el archivo sea idéntico
    # si los datos no cambian y no se generen commits innecesarios.
    wb.properties.creator = "Minería Transparente"
    wb.properties.lastModifiedBy = "Minería Transparente"
    wb.properties.created = ultima
    wb.properties.modified = ultima

    buffer = io.BytesIO()
    wb.save(buffer)
    fecha_zip = (ultima.year, ultima.month, ultima.day, ultima.hour, ultima.minute, 0)
    salida = io.BytesIO()
    with zipfile.ZipFile(buffer) as origen, zipfile.ZipFile(salida, "w", zipfile.ZIP_DEFLATED) as destino:
        for item in origen.infolist():
            nuevo = zipfile.ZipInfo(item.filename, date_time=fecha_zip)
            nuevo.compress_type = zipfile.ZIP_DEFLATED
            nuevo.external_attr = 0o644 << 16
            contenido = origen.read(item.filename)
            if item.filename == "docProps/core.xml":
                # openpyxl pone la hora actual como fecha de modificación al guardar.
                fija = ultima.strftime("%Y-%m-%dT%H:%M:%SZ").encode()
                contenido = re.sub(rb"(<dcterms:modified[^>]*>)[^<]*(</dcterms:modified>)", rb"\g<1>" + fija + rb"\g<2>", contenido)
            destino.writestr(nuevo, contenido)

    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_bytes(salida.getvalue())
    print(f"{len(filas)} mediciones guardadas en {SALIDA.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
