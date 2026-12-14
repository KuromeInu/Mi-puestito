"""Consulta opcional por código de barras en catálogos web públicos.

Consulta primero Open Food Facts (alimentos) y, si no aparece ahí, amplía la búsqueda
a Open Beauty Facts, Open Products Facts, Open Pet Food Facts y UPCitemdb. Si no hay
internet, si los servicios fallan o si el código no existe (o es un código interno/stand),
devuelve `encontrado=False` sin lanzar error: crear productos sigue funcionando 100% offline.
"""

import re
from concurrent.futures import ThreadPoolExecutor

import httpx

from .models import Unidad
from .schemas import ProductoWebSalida

_CATALOGOS_OPEN_FACTS: tuple[tuple[str, str], ...] = (
    ("Open Food Facts", "https://world.openfoodfacts.org/api/v2/product/{codigo}.json"),
    ("Open Beauty Facts", "https://world.openbeautyfacts.org/api/v2/product/{codigo}.json"),
    ("Open Products Facts", "https://world.openproductsfacts.org/api/v2/product/{codigo}.json"),
    ("Open Pet Food Facts", "https://world.openpetfoodfacts.org/api/v2/product/{codigo}.json"),
)
_URL_UPCITEMDB = "https://api.upcitemdb.com/prod/trial/lookup"
_CAMPOS = (
    "product_name,product_name_es,product_name_en,generic_name_es,generic_name,"
    "abbreviated_product_name,brands,quantity,image_front_small_url,image_front_url,image_url"
)
_USER_AGENT = "MiPuestito/1.0 (+https://github.com/KuromeInu/Mi-puestito)"
_TIMEOUT_SEG = 3.5
_PATRON_STAND = re.compile(r"^(?:MP-UB-\d+|P\d+(?:-E\d+)?)$", re.IGNORECASE)


def _foto_segura(cruda: object) -> str | None:
    texto = str(cruda or "").strip()
    return texto if texto.startswith("https://") and len(texto) <= 200_000 else None


def _armar_nombre(producto: dict) -> str | None:
    base = ""
    for clave in (
        "product_name_es",
        "product_name",
        "generic_name_es",
        "generic_name",
        "product_name_en",
        "abbreviated_product_name",
    ):
        candidato = str(producto.get(clave) or "").strip()
        if candidato:
            base = candidato
            break
    if not base:
        return None
    marca = str(producto.get("brands") or "").split(",")[0].strip()
    if marca and marca.lower() not in base.lower():
        base = f"{base} {marca}"
    cantidad = str(producto.get("quantity") or "").strip()
    if cantidad and cantidad.lower() not in base.lower() and len(base) + len(cantidad) + 1 <= 120:
        base = f"{base} {cantidad}"
    return base[:120].strip()


def _variantes_codigo(codigo: str) -> list[str]:
    variantes = [codigo]
    if codigo.isdigit() and len(codigo) == 12:
        variantes.append(f"0{codigo}")
    elif codigo.isdigit() and len(codigo) == 13 and codigo.startswith("0"):
        variantes.append(codigo[1:])
    return variantes


def _consultar_open_facts(
    fuente: str, plantilla_url: str, codigo_consulta: str, codigo_original: str
) -> tuple[ProductoWebSalida | None, bool]:
    """Devuelve `(resultado, sin_red)` donde `sin_red=True` indica falla de conexión."""
    try:
        respuesta = httpx.get(
            plantilla_url.format(codigo=codigo_consulta),
            params={"fields": _CAMPOS},
            headers={"User-Agent": _USER_AGENT},
            timeout=_TIMEOUT_SEG,
        )
        if respuesta.status_code != 200:
            return None, False
        cuerpo = respuesta.json()
    except (httpx.ConnectError, httpx.ConnectTimeout):
        return None, True
    except (httpx.HTTPError, ValueError):
        return None, False

    if (
        not isinstance(cuerpo, dict)
        or cuerpo.get("status") != 1
        or not isinstance(cuerpo.get("product"), dict)
    ):
        return None, False

    datos = cuerpo["product"]
    nombre = _armar_nombre(datos)
    if not nombre:
        return None, False

    cruda = (
        datos.get("image_front_small_url")
        or datos.get("image_front_url")
        or datos.get("image_url")
    )
    foto = _foto_segura(cruda)
    return (
        ProductoWebSalida(
            encontrado=True,
            codigo=codigo_original,
            nombre=nombre,
            unidad=Unidad.UNIDAD,
            foto=foto,
            fuente=fuente,
        ),
        False,
    )


def _consultar_upcitemdb(codigo_consulta: str, codigo_original: str) -> ProductoWebSalida | None:
    if not (codigo_consulta.isdigit() and 8 <= len(codigo_consulta) <= 14):
        return None
    try:
        respuesta = httpx.get(
            _URL_UPCITEMDB,
            params={"upc": codigo_consulta},
            headers={"User-Agent": _USER_AGENT},
            timeout=_TIMEOUT_SEG,
        )
        if respuesta.status_code != 200:
            return None
        cuerpo = respuesta.json()
    except (httpx.HTTPError, ValueError):
        return None

    if not isinstance(cuerpo, dict):
        return None
    items = cuerpo.get("items")
    if not isinstance(items, list) or not items:
        return None
    for item in items:
        if not isinstance(item, dict):
            continue
        titulo = str(item.get("title") or "").strip()
        if not titulo:
            continue
        marca = str(item.get("brand") or "").strip()
        nombre = f"{titulo} {marca}" if marca and marca.lower() not in titulo.lower() else titulo
        imagenes = item.get("images")
        foto = _foto_segura(imagenes[0]) if isinstance(imagenes, list) and imagenes else None
        return ProductoWebSalida(
            encontrado=True,
            codigo=codigo_original,
            nombre=nombre[:120].strip(),
            unidad=Unidad.UNIDAD,
            foto=foto,
            fuente="UPCitemdb",
        )
    return None


def buscar_por_codigo_web(codigo: str) -> ProductoWebSalida:
    limpio = codigo.strip()
    if not limpio or not limpio.replace("-", "").isalnum() or len(limpio) > 32:
        return ProductoWebSalida(encontrado=False, codigo=limpio[:32])
    es_interno = (
        len(limpio) == 13 and limpio.isdigit() and limpio.startswith("20")
    ) or limpio.upper().startswith("MP-")
    if es_interno or _PATRON_STAND.match(limpio):
        return ProductoWebSalida(encontrado=False, codigo=limpio)

    variantes = _variantes_codigo(limpio)
    fuente_food, url_food = _CATALOGOS_OPEN_FACTS[0]

    # Primer intento rápido en Open Food Facts con el código leído; corta de inmediato si no hay red
    hallado, sin_red = _consultar_open_facts(fuente_food, url_food, limpio, limpio)
    if hallado is not None:
        return hallado
    if sin_red:
        return ProductoWebSalida(encontrado=False, codigo=limpio)

    tareas = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for variante in variantes[1:]:
            tareas.append(
                pool.submit(lambda v=variante: _consultar_open_facts(fuente_food, url_food, v, limpio)[0])
            )
        for fuente, plantilla in _CATALOGOS_OPEN_FACTS[1:]:
            for variante in variantes:
                tareas.append(
                    pool.submit(
                        lambda f=fuente, u=plantilla, v=variante: _consultar_open_facts(f, u, v, limpio)[0]
                    )
                )
        for variante in variantes:
            tareas.append(pool.submit(_consultar_upcitemdb, variante, limpio))

        for futuro in tareas:
            try:
                resultado = futuro.result()
            except Exception:
                resultado = None
            if resultado is not None and resultado.encontrado:
                return resultado

    return ProductoWebSalida(encontrado=False, codigo=limpio)
