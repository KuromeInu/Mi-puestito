"""Formularios que el Asistente LLENA y el operador confirma: pago de fiado, gasto y merma (D-28).

Igual que la orden de venta (ADR-049, `borrador.py`), pero para un solo registro por respuesta.
El modelo termina con UNA de estas líneas:

    ABONO: Sra. Rosa | 10.00 | efectivo
    GASTO: 5.00 | transporte | efectivo | puesto | pasaje al mercado
    MERMA: 2 x Leche Gloria | vencido

La app abre la pantalla con el formulario ya llenado; nada se guarda hasta que el operador toca
el botón de siempre ("Guardar abono", "Guardar gasto", "Guardar merma").

Reglas que no dependen del modelo (las aplica `validar`):
- Solo si el operador pidió registrar algo (lo decide el router con `pide_ir_o_hacer`).
- Un monto que el operador no dijo se descarta: el campo queda vacío para que lo escriba él.
- Medio, ámbito y categoría solo de listas cerradas; lo que no calce toma el valor por defecto.
"""

import re
from decimal import Decimal, InvalidOperation

from . import borrador
from .cifras import _numeros

MEDIOS = {"efectivo", "yape_plin"}
AMBITOS = {"puesto", "hogar"}
CATEGORIAS = {"alquiler", "servicios", "transporte", "alimentacion", "educacion", "otros"}
MAX_TEXTO = 80
MAX_CANTIDAD = Decimal("9999")
MAX_CODIGO = 32

_FIN = r"[ \t]*\.?[ \t]*$"
_ABONO = re.compile(r"^[ \t]*ABONO[ \t]*:[ \t]*(?P<resto>[^\n]+?)" + _FIN, re.IGNORECASE | re.MULTILINE)
_GASTO = re.compile(r"^[ \t]*GASTO[ \t]*:[ \t]*(?P<resto>[^\n]+?)" + _FIN, re.IGNORECASE | re.MULTILINE)
_MERMA = re.compile(r"^[ \t]*MERMA[ \t]*:[ \t]*(?P<resto>[^\n]+?)" + _FIN, re.IGNORECASE | re.MULTILINE)
_PRODUCTO = re.compile(r"^[ \t]*PRODUCTO[ \t]*:[ \t]*(?P<resto>[^\n]+?)" + _FIN, re.IGNORECASE | re.MULTILINE)
_CANTIDAD_Y_PRODUCTO = re.compile(
    r"^(?P<cantidad>\d+(?:[.,]\d{1,3})?)\s*(?:x|×|\*|de)?\s*(?P<producto>.+)$", re.IGNORECASE
)
_NOMBRE_GENERICO = re.compile(r"^(?:<[^>]*>|nombre|producto|nuevo\s+producto|sin\s+nombre)$", re.IGNORECASE)
_CODIGO_INVALIDO = {"-", "no", "ninguno", "n/a", "na", "codigo", "código", "sin", "ninguna"}
_PALABRAS_NUMERO = {
    "un": Decimal(1), "una": Decimal(1), "uno": Decimal(1), "dos": Decimal(2), "tres": Decimal(3),
    "cuatro": Decimal(4), "cinco": Decimal(5), "seis": Decimal(6), "siete": Decimal(7),
    "ocho": Decimal(8), "nueve": Decimal(9), "diez": Decimal(10), "doce": Decimal(12),
    "quince": Decimal(15), "veinte": Decimal(20), "veinticinco": Decimal(25), "treinta": Decimal(30),
    "cuarenta": Decimal(40), "cincuenta": Decimal(50), "cien": Decimal(100),
}


def _texto(valor: str | None) -> str | None:
    limpio = (valor or "").strip(" .,;:-\"'«»")[:MAX_TEXTO]
    return limpio or None


def _monto(valor: str | None) -> str | None:
    if not valor:
        return None
    try:
        monto = Decimal(valor.strip().replace("S/", "").replace(",", ".").strip())
    except InvalidOperation:
        return None
    return f"{monto.quantize(Decimal('0.01'))}" if Decimal("0") < monto <= Decimal("99999") else None


def _medio(valor: str | None) -> str:
    texto = (valor or "").strip().lower()
    return "yape_plin" if "yape" in texto or "plin" in texto else "efectivo"


def _partes(resto: str) -> list[str]:
    return [p.strip() for p in resto.split("|")]


def _unidad(valor: str | None) -> str:
    texto = (valor or "").strip().lower()
    if re.search(r"\b(?:kg|kilos?|kilogramos?)\b", texto):
        return "kg"
    if re.search(r"\b(?:l|lt|litros?)\b", texto):
        return "litro"
    return "unidad"


def _cantidad_opcional(valor: str | None) -> str | None:
    if not valor:
        return None
    limpio = re.sub(r"[^0-9.,]", "", valor.strip()).replace(",", ".")
    if not limpio:
        return None
    try:
        cantidad = Decimal(limpio)
    except InvalidOperation:
        return None
    if not (Decimal("0") <= cantidad <= MAX_CANTIDAD):
        return None
    return f"{cantidad.normalize():f}"


def _codigo_barras(valor: str | None) -> str | None:
    limpio = re.sub(r"[^0-9A-Za-z-]+", "", (valor or "").strip())[:MAX_CODIGO]
    if not limpio or len(limpio) < 4 or limpio.lower() in _CODIGO_INVALIDO:
        return None
    return limpio


def _booleano_si(valor: str | None) -> bool:
    return (valor or "").strip().lower() in {"si", "sí", "true", "vence", "1"}


def _numeros_dichos(texto: str) -> set[Decimal]:
    dichos = set(_numeros(texto))
    for palabra, num in _PALABRAS_NUMERO.items():
        if re.search(rf"\b{palabra}\b", texto, re.IGNORECASE):
            dichos.add(num.quantize(Decimal("0.01")))
    fraccion = borrador.cantidad_dicha(texto)
    if fraccion is not None:
        dichos.add(fraccion.quantize(Decimal("0.01")))
    return dichos


def separar(texto: str) -> tuple[str, dict | None]:
    """Quita las líneas ABONO / GASTO / MERMA / PRODUCTO y devuelve (texto limpio, primer formulario)."""
    formulario: dict | None = None
    for patron, tipo in (
        (_ABONO, "abono"),
        (_GASTO, "gasto"),
        (_MERMA, "merma"),
        (_PRODUCTO, "producto"),
    ):
        for linea in patron.finditer(texto):
            if formulario is None:
                formulario = _leer(tipo, _partes(linea["resto"]))
        texto = patron.sub("", texto)
    return re.sub(r"\n{3,}", "\n\n", texto).strip(), formulario


def _leer(tipo: str, partes: list[str]) -> dict | None:
    if tipo == "abono":
        cliente = _texto(partes[0] if partes else None)
        if not cliente:
            return None
        return {
            "tipo": "abono",
            "cliente": cliente,
            "monto": _monto(partes[1] if len(partes) > 1 else None),
            "medio": _medio(partes[2] if len(partes) > 2 else None),
        }
    if tipo == "gasto":
        categoria = (partes[1] if len(partes) > 1 else "").strip().lower()
        ambito = (partes[3] if len(partes) > 3 else "").strip().lower()
        return {
            "tipo": "gasto",
            "monto": _monto(partes[0] if partes else None),
            "categoria": categoria if categoria in CATEGORIAS else "otros",
            "medio": _medio(partes[2] if len(partes) > 2 else None),
            "ambito": ambito if ambito in AMBITOS else "puesto",
            "nota": _texto(partes[4] if len(partes) > 4 else None),
        }
    if tipo == "producto":
        producto = _texto(partes[0] if partes else None)
        if producto and _NOMBRE_GENERICO.match(producto):
            producto = None
        codigo = _codigo_barras(partes[5] if len(partes) > 5 else None)
        if not producto and not codigo:
            return None
        return {
            "tipo": "producto",
            "producto": producto,
            "unidad": _unidad(partes[1] if len(partes) > 1 else None),
            "monto": _monto(partes[2] if len(partes) > 2 else None),
            "cantidad": _cantidad_opcional(partes[3] if len(partes) > 3 else None),
            "stock_minimo": _cantidad_opcional(partes[4] if len(partes) > 4 else None),
            "codigo_barras": codigo,
            "tiene_vencimiento": _booleano_si(partes[6] if len(partes) > 6 else None),
        }
    # merma: "2 x Leche Gloria | vencido"
    encontrado = _CANTIDAD_Y_PRODUCTO.match(partes[0] if partes else "")
    if not encontrado:
        return None
    try:
        cantidad = Decimal(encontrado["cantidad"].replace(",", "."))
    except InvalidOperation:
        return None
    producto = _texto(encontrado["producto"])
    if not producto or not (Decimal("0") < cantidad <= MAX_CANTIDAD):
        return None
    return {
        "tipo": "merma",
        "producto": producto,
        "cantidad": f"{cantidad.normalize():f}",
        "nota": _texto(partes[1] if len(partes) > 1 else None),
    }


# Palabras que dicen la categoría de un gasto sin dudas. Solo corrigen un "otros" del modelo: si
# eligió una categoría, se respeta (el operador la ve y la puede cambiar)
_PALABRAS_DE_CATEGORIA = {
    "transporte": r"pasaje\w*|mototaxi\w*|combi\w*|taxi\w*|transporte|flete\w*|carrera",
    "alquiler": r"alquiler|renta",
    "servicios": r"luz|agua|internet|celular|recarga|gas",
    "educacion": r"colegio|útiles|utiles|pensión|pension|matrícula|matricula",
    "alimentacion": r"almuerzo|desayuno|cena|comida|mercado",
}
_CATEGORIA_POR_PALABRA = [
    (re.compile(rf"\b(?:{palabras})\b", re.IGNORECASE), categoria)
    for categoria, palabras in _PALABRAS_DE_CATEGORIA.items()
]


def validar(formulario: dict, dicho_por_el_operador: str) -> dict:
    """Deja el monto/stock/código solo si el operador los dijo y corrige la categoría o unidad."""
    dichos = _numeros_dichos(dicho_por_el_operador)
    if formulario.get("monto") and Decimal(formulario["monto"]).quantize(Decimal("0.01")) not in dichos:
        formulario = {**formulario, "monto": None}
    if formulario.get("tipo") == "gasto" and formulario.get("categoria") == "otros":
        categorias = {cat for patron, cat in _CATEGORIA_POR_PALABRA if patron.search(dicho_por_el_operador)}
        if len(categorias) == 1:
            formulario = {**formulario, "categoria": categorias.pop()}
    if formulario.get("tipo") == "producto":
        actual = dict(formulario)
        for campo in ("cantidad", "stock_minimo"):
            if actual.get(campo) and Decimal(actual[campo]).quantize(Decimal("0.01")) not in dichos:
                actual[campo] = None
        codigo = actual.get("codigo_barras")
        if codigo:
            c_limpio = re.sub(r"[\s-]+", "", codigo).lower()
            d_limpio = re.sub(r"[\s-]+", "", dicho_por_el_operador).lower()
            if c_limpio not in d_limpio:
                actual["codigo_barras"] = None
        if (actual.get("unidad") or "unidad") == "unidad":
            es_kg = bool(
                re.search(r"\b(?:por\s+kilos?|el\s+kilo|en\s+kilos?|kg)\b", dicho_por_el_operador, re.I)
            )
            es_lt = bool(
                re.search(r"\b(?:por\s+litros?|el\s+litro|en\s+litros?|lt)\b", dicho_por_el_operador, re.I)
            )
            if es_kg and not es_lt:
                actual["unidad"] = "kg"
            elif es_lt and not es_kg:
                actual["unidad"] = "litro"
        vence_dicho = bool(
            re.search(r"(?<!no\s)\b(?:vence|vencimiento|caduca|perecible)\b", dicho_por_el_operador, re.I)
        )
        actual["tiene_vencimiento"] = bool(actual.get("tiene_vencimiento")) and vence_dicho
        if not actual.get("producto") and not actual.get("codigo_barras"):
            actual["producto"] = None
        return actual
    return formulario


PIDE_CREAR_PRODUCTO = re.compile(
    r"\b(?:cre(?:a|ar|e|ame)\s+(?:el\s+|un\s+)?(?:nuevo\s+)?producto|"
    r"(?:registr|agreg|a[ñn]ad|ingres)\w*\s+(?:un\s+|el\s+)?(?:nuevo\s+)?producto|"
    r"nuev[oa]\s+producto|creaci[oó]n\s+de\s+|dar\s+de\s+alta\s+(?:un\s+|el\s+)?(?:nuevo\s+)?producto)\b",
    re.IGNORECASE,
)
ASISTENTE_PIDIO_DATOS_PRODUCTO = re.compile(r"nombre\s+del\s+producto|lleno\s+la\s+ficha", re.IGNORECASE)


def pide_crear_producto(texto: str) -> bool:
    return bool(PIDE_CREAR_PRODUCTO.search(texto))


def _numero_de_texto(valor: str) -> Decimal | None:
    limpio = valor.strip().lower()
    if limpio in _PALABRAS_NUMERO:
        return _PALABRAS_NUMERO[limpio]
    try:
        return Decimal(limpio.replace(",", "."))
    except InvalidOperation:
        return None


def producto_desde_lo_dicho(dicho: list[str]) -> dict | None:
    """Respaldo determinístico si el operador pidió crear un producto y ningún modelo trajo PRODUCTO:."""
    if not dicho:
        return None
    texto = dicho[0].strip()
    if not texto or borrador.es_pregunta(texto):
        return None

    codigo = None
    m_cod = re.search(r"\bc[oó]digo(?:\s+de\s+barras)?\s*(?:es|:)?\s*([0-9A-Za-z-]{4,32})\b", texto, re.I)
    if m_cod:
        codigo = _codigo_barras(m_cod.group(1))
    else:
        m_ean = re.search(r"\b(\d{8,32})\b", texto)
        if m_ean:
            codigo = _codigo_barras(m_ean.group(1))

    unidad = "unidad"
    es_kg = bool(re.search(r"\b(?:por\s+kilos?|el\s+kilo|en\s+kilos?|kg)\b", texto, re.I))
    es_lt = bool(re.search(r"\b(?:por\s+litros?|el\s+litro|en\s+litros?|lt)\b", texto, re.I))
    if es_kg and not es_lt:
        unidad = "kg"
    elif es_lt and not es_kg:
        unidad = "litro"

    monto = None
    m_precio = re.search(
        r"(?:\ba\s+(?:S/\.?\s*)?(?P<p1>\d+(?:[.,]\d{1,2})?)(?:\s*soles)?|"
        r"\bprecio(?:\s+de\s+venta)?\s*(?:de|es|:)?\s*(?:S/\.?\s*)?(?P<p2>\d+(?:[.,]\d{1,2})?)(?:\s*soles)?)",
        texto,
        re.I,
    )
    if m_precio:
        monto = _monto(m_precio.group("p1") or m_precio.group("p2"))

    num_re = r"(\d+(?:[.,]\d{1,3})?|" + "|".join(_PALABRAS_NUMERO) + r")"
    cantidad = None
    m_stock = re.search(
        rf"\b(?:con\s+stock(?:\s+inicial)?|stock(?:\s+inicial)?|tengo|hay)\s+(?:de\s+)?{num_re}\b",
        texto,
        re.I,
    )
    if m_stock:
        num = _numero_de_texto(m_stock.group(1))
        if num is not None and Decimal("0") <= num <= MAX_CANTIDAD:
            cantidad = f"{num.normalize():f}"

    minimo = None
    m_min = re.search(rf"\b(?:m[ií]nimo|av[ií]same\s+cuando\s+queden)\s+(?:de\s+)?{num_re}\b", texto, re.I)
    if m_min:
        num = _numero_de_texto(m_min.group(1))
        if num is not None and Decimal("0") <= num <= MAX_CANTIDAD:
            minimo = f"{num.normalize():f}"

    vence = bool(re.search(r"(?<!no\s)\b(?:vence|vencimiento|caduca|perecible)\b", texto, re.I))

    limpio = re.sub(
        r"^(?:quiero|quisiera|ay[uú]dame\s+a|por\s+favor|puedes|p[oó]n(?:me)?|necesito)?\s*"
        r"(?:(?:cre(?:a|ar|e|ame)|registr\w*|agreg\w*|a[ñn]ad\w*|ingres\w*|dar\s+de\s+alta)\s+)?"
        r"(?:(?:el|un|una)\s+)?(?:(?:nuev[oa]\s+)?producto|creaci[oó]n\s+de)\s*(?:llamado|con\s+nombre)?\s*",
        "",
        texto,
        flags=re.I,
    )
    limpio = re.sub(
        r"\bcon\s+c[oó]digo(?:\s+de\s+barras)?\s*(?:es|:)?\s*[0-9A-Za-z-]{4,32}\b.*$", "", limpio, flags=re.I
    )
    limpio = re.sub(
        r"\bc[oó]digo(?:\s+de\s+barras)?\s*(?:es|:)?\s*[0-9A-Za-z-]{4,32}\b.*$", "", limpio, flags=re.I
    )
    limpio = re.sub(
        r"\b(?:por\s+(?:unidad|kilo|kilos|litro|litros)|en\s+(?:kilos|litros)|el\s+(?:kilo|litro))\b.*$",
        "",
        limpio,
        flags=re.I,
    )
    limpio = re.sub(r"\ba\s+(?:S/\.?\s*)?\d+(?:[.,]\d{1,2})?(?:\s*soles)?\b.*$", "", limpio, flags=re.I)
    limpio = re.sub(
        r"\b(?:precio|con\s+stock|stock|tengo|hay|m[ií]nimo|av[ií]same|que\s+vence|vence|no\s+vence)\b.*$",
        "",
        limpio,
        flags=re.I,
    )
    nombre = _texto(limpio)
    if nombre and (_NOMBRE_GENERICO.match(nombre) or len(nombre) < 2):
        nombre = None
    if not nombre and not codigo:
        return None
    return validar(
        {
            "tipo": "producto",
            "producto": nombre,
            "unidad": unidad,
            "monto": monto,
            "cantidad": cantidad,
            "stock_minimo": minimo,
            "codigo_barras": codigo,
            "tiene_vencimiento": vence,
        },
        texto,
    )
