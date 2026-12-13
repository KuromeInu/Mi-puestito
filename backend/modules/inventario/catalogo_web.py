"""Consulta opcional por código de barras en Open Food Facts.

Si no hay internet, si el servicio externo falla o si el código no existe, devuelve
`encontrado=False` sin lanzar error: crear productos sigue funcionando 100% offline.
"""

import httpx

from .models import Unidad
from .schemas import ProductoWebSalida

_URL_OPEN_FOOD_FACTS = "https://world.openfoodfacts.org/api/v2/product/{codigo}.json"
_CAMPOS = "product_name,product_name_es,brands,quantity,image_front_small_url,image_url"
_USER_AGENT = "MiPuestito/1.0 (+https://github.com/KuromeInu/Mi-puestito)"


def _armar_nombre(producto: dict) -> str | None:
    base = str(producto.get("product_name_es") or producto.get("product_name") or "").strip()
    if not base:
        return None
    marca = str(producto.get("brands") or "").split(",")[0].strip()
    if marca and marca.lower() not in base.lower():
        base = f"{base} {marca}"
    cantidad = str(producto.get("quantity") or "").strip()
    if cantidad and cantidad.lower() not in base.lower() and len(base) + len(cantidad) + 1 <= 120:
        base = f"{base} {cantidad}"
    return base[:120].strip()


def buscar_por_codigo_web(codigo: str) -> ProductoWebSalida:
    limpio = codigo.strip()
    if not limpio or not limpio.replace("-", "").isalnum() or len(limpio) > 32:
        return ProductoWebSalida(encontrado=False, codigo=limpio[:32])
    es_interno = (
        len(limpio) == 13 and limpio.isdigit() and limpio.startswith("20")
    ) or limpio.upper().startswith("MP-")
    if es_interno:
        return ProductoWebSalida(encontrado=False, codigo=limpio)
    try:
        respuesta = httpx.get(
            _URL_OPEN_FOOD_FACTS.format(codigo=limpio),
            params={"fields": _CAMPOS},
            headers={"User-Agent": _USER_AGENT},
            timeout=4.0,
        )
        if respuesta.status_code != 200:
            return ProductoWebSalida(encontrado=False, codigo=limpio)
        cuerpo = respuesta.json()
    except (httpx.HTTPError, ValueError):
        return ProductoWebSalida(encontrado=False, codigo=limpio)

    if cuerpo.get("status") != 1 or not isinstance(cuerpo.get("product"), dict):
        return ProductoWebSalida(encontrado=False, codigo=limpio)

    datos = cuerpo["product"]
    nombre = _armar_nombre(datos)
    if not nombre:
        return ProductoWebSalida(encontrado=False, codigo=limpio)

    cruda = str(datos.get("image_front_small_url") or datos.get("image_url") or "").strip()
    foto = cruda if cruda.startswith("https://") and len(cruda) <= 200_000 else None
    return ProductoWebSalida(
        encontrado=True,
        codigo=limpio,
        nombre=nombre,
        unidad=Unidad.UNIDAD,
        foto=foto,
        fuente="Open Food Facts",
    )
