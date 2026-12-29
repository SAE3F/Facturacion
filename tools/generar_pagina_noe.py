#!/usr/bin/env python3
"""Arma apps-script/noe/Pagina.gs (script de la planilla de Noe) a partir de apps-script/Codigo.gs (SAE).

Pagina.gs = apps-script/noe/Pagina_cabecera.gs (encabezado propio de Noe, hasta la marca)
          + Codigo.gs desde la marca "// --- NUEVO · FUNCIÓN AUXILIAR 3"
          con CARPETA_PDF_FACTURAS apuntando a la carpeta "Pagos 2026" de Noe.

Uso (desde la raíz del repo):  python3 tools/generar_pagina_noe.py
Después: node --check apps-script/noe/Pagina.gs  (copiándolo a .js) y pegarlo en el proyecto de Apps Script de Noe.
"""
import re, pathlib
raiz = pathlib.Path(__file__).resolve().parent.parent
MARCA = '// --- NUEVO · FUNCIÓN AUXILIAR 3'
CARPETA_NOE = ''   # Configurar CARPETA_PDF_FACTURAS en Propiedades del script de Noe (no exponer el ID en el repo público)
cab = (raiz / 'apps-script/noe/Pagina_cabecera.gs').read_text(encoding='utf-8')
cod = (raiz / 'apps-script/Codigo.gs').read_text(encoding='utf-8')
assert cod.count(MARCA) == 1, 'No encuentro la marca en Codigo.gs'
out = cab + MARCA + cod.split(MARCA)[1]
if CARPETA_NOE:
    out = re.sub(r"var CARPETA_PDF_FACTURAS = '[^']*';", "var CARPETA_PDF_FACTURAS = '%s';" % CARPETA_NOE, out)
(raiz / 'apps-script/noe/Pagina.gs').write_text(out, encoding='utf-8')
v = re.search(r"var VERSION_SCRIPT = '([^']+)'", out).group(1)
print('Listo: apps-script/noe/Pagina.gs · script', v)
