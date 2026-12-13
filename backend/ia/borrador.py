"""Borrador de venta: el Asistente LLENA una orden y el operador la confirma (ADR-049).

Cuando el operador pide registrar una venta y dice qué lleva ("quiero registrar una orden
de 2 fideos Anita, cada uno a 4.80"), el modelo termina su respuesta con una línea por
producto:

    VENTA: 2 x Fideos Anita a 4.80

y, si dijo para quién es, `PARA: Sra. Bertha` (el nombre de la orden). Aquí se convierte
en un borrador que la app muestra en Ventas, ya llenado, con "Guardar orden". El Asistente
nunca guarda: el operador revisa y confirma.

Reglas que no dependen del modelo:
- Solo hay borrador si el operador pidió registrar algo (`acciones.pide_ir_o_hacer`).
- Un precio que el operador no dijo se descarta (queda en blanco y la app propone el precio
  del inventario): el modelo no puede poner precios. Igual que el verificador de cifras.
- Cantidades y precios con topes; nombres cortos; a lo sumo `MAX_ITEMS` productos.
"""

import re
import unicodedata
from decimal import Decimal, InvalidOperation

from .cifras import _numeros

MAX_ITEMS = 10
MAX_NOMBRE = 80
MAX_CANTIDAD = Decimal("9999")
MAX_PRECIO = Decimal("99999")

_LINEA = re.compile(
    # Sin ancla al inicio: algunos modelos la pegan al final de la última frase.
    # "2 x Fideos", "1 kg x Arroz", "1 kilo de Arroz": la unidad escrita se tolera y se ignora
    r"\s*\bVENTA\s*:\s*(?P<cantidad>\d+(?:[.,]\d{1,3})?)\s*"
    r"(?:(?:kg|kilos?|kilogramos?|l|lt|litros?|unid(?:ad(?:es)?)?\.?|u)\s+)?"
    r"(?:x|×|\*|de)\s*(?P<nombre>[^\n]+?)"
    r"(?:\s+a\s+(?:S/\.?\s*)?(?P<precio>\d+(?:[.,]\d{1,2})?)(?:\s*soles)?(?:\s+(?:c/u|cada\s+uno))?)?\s*\.?\s*$",
    re.IGNORECASE | re.MULTILINE,
)
# Un precio de relleno que algunos modelos escriben cuando el operador no lo dijo: "a <precio>", "a ..."
_PRECIO_DE_RELLENO = re.compile(r"\s+a\s+(?:<[^>]*>|\.{2,}|_+|precio|\?+)\s*$", re.IGNORECASE)
# El texto del modelo habla de una orden llenada ("revisa la orden y toca Guardar orden")
HABLA_DE_UNA_ORDEN_LLENADA = re.compile(r"guardar\s+orden|revisa\s+la\s+orden|orden\s+llenada", re.IGNORECASE)
PEDIR_PRODUCTOS = "Dime qué productos lleva y cuántos de cada uno, y te lleno la orden en Ventas."
# El modelo asegura que YA llenó una orden ("te dejé la orden llenada"). Sin líneas VENTA es falso:
# esa respuesta se descarta y responde el siguiente modelo (modelos pequeños copian la frase del ejemplo
# y olvidan los productos). Más estricto que HABLA_DE_UNA_ORDEN_LLENADA: "toca «Guardar orden»" a secas
# es una respuesta válida cuando la orden ya estaba llenada.
DICE_QUE_LLENO_UNA_ORDEN = re.compile(
    r"orden\s+(?:ya\s+)?llenada|dej[eé]\s+(?:lista\s+)?la\s+orden|llen[eé]\s+la\s+orden|revisa\s+la\s+orden"
    # "Te lo dejé llenado", "te la dejé lista", "ya lo llené", "toca «Guardar»" (el botón de los formularios)
    r"|\bllenad[oa]s?\b|\bdej[eé]\s+(?:list[oa]|llenad[oa])|\b(?:te\s+)?(?:lo|la)\s+(?:dej[eé]|llen[eé])\b"
    r"|toca\s+«?\s*guardar\s*»",
    re.IGNORECASE,
)
# Para quién es la orden ("PARA: Sra. Bertha"): será el nombre de la orden
_PARA = re.compile(r"\s*\bPARA\s*:\s*(?P<nombre>[^\n]{1,60}?)\s*\.?\s*$", re.IGNORECASE | re.MULTILINE)


def _decimal(texto: str | None) -> Decimal | None:
    if not texto:
        return None
    try:
        return Decimal(texto.replace(",", "."))
    except InvalidOperation:
        return None


def separar(texto: str) -> tuple[str, list[dict[str, str | None]]]:
    """Quita las líneas VENTA del texto y devuelve (texto limpio, items en bruto)."""
    items: list[dict[str, str | None]] = []
    for linea in _LINEA.finditer(texto):
        cantidad = _decimal(linea["cantidad"])
        nombre = _PRECIO_DE_RELLENO.sub("", linea["nombre"]).strip(" .,;:-\"'«»")[:MAX_NOMBRE]
        precio = _decimal(linea["precio"])
        if not nombre or cantidad is None or not (Decimal("0") < cantidad <= MAX_CANTIDAD):
            continue
        if precio is not None and not (Decimal("0") <= precio <= MAX_PRECIO):
            precio = None
        items.append({
            "nombre": nombre,
            "cantidad": f"{cantidad.normalize():f}",
            "precio": f"{precio.quantize(Decimal('0.01'))}" if precio is not None else None,
        })
    limpio = re.sub(r"\n{3,}", "\n\n", _LINEA.sub("", texto)).strip()
    return limpio, items[:MAX_ITEMS]


def separar_para(texto: str) -> tuple[str, str | None]:
    """Quita la línea PARA del texto y devuelve (texto limpio, para quién es la orden)."""
    encontrado = _PARA.search(texto)
    para = encontrado["nombre"].strip(" .,;:-\"'«»") if encontrado else None
    limpio = re.sub(r"\n{3,}", "\n\n", _PARA.sub("", texto)).strip()
    return limpio, para or None


def validar(items: list[dict[str, str | None]], dicho_por_el_operador: str) -> list[dict[str, str | None]]:
    """Deja solo los precios que el operador dijo: lo demás lo completa él o el inventario."""
    dichos = _numeros(dicho_por_el_operador)
    return [
        {**item, "precio": item["precio"] if item["precio"] and Decimal(item["precio"]) in dichos else None}
        for item in items
    ]


# ---- Lo que el operador dijo manda sobre lo que escribió el modelo ----

_UNIDAD = r"(?:kilos?|kg|k|litros?|lt|l)"
_ENTEROS = {"un": 1, "una": 1, "uno": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5}
# Fracciones que se dicen al vender a granel: "medio kilo", "kilo y medio", "dos kilos y medio",
# "un cuarto (de kilo)", "tres cuartos", "1/2 kilo". Los enteros con cifras los escribe bien el modelo.
_FRACCION = re.compile(
    rf"\b(?P<entero>\d+|un|una|uno|dos|tres|cuatro|cinco)?\s*{_UNIDAD}\s+y\s+medio\b"
    rf"|\bmedio\s+{_UNIDAD}\b"
    # "medio de arroz" sí; "por medio de Yape" o "en medio de" no ("por medio kilo" sí: va arriba)
    r"|(?<!por )(?<!en )\bmedio\s+de\b"
    r"|\btres\s+cuartos\b"
    rf"|\b(?:un\s+)?cuarto\s+(?:de\s+)?(?:{_UNIDAD}\b|de\b)"
    r"|(?<![\d/])(?P<num>1|3)\s*/\s*(?P<den>2|4)(?![\d/])",
    re.IGNORECASE,
)


def cantidad_dicha(texto: str) -> Decimal | None:
    """La cantidad a granel que dijo el operador, si dijo exactamente una ("medio kilo" → 0.5)."""
    halladas = set()
    for m in _FRACCION.finditer(texto):
        frase = m.group(0).lower()
        if m["den"]:
            halladas.add(Decimal(m["num"]) / Decimal(m["den"]))
        elif "y medio" in frase:
            entero = m["entero"]
            base = Decimal(_ENTEROS.get(entero.lower(), entero)) if entero else Decimal(1)
            halladas.add(base + Decimal("0.5"))
        elif frase.startswith("tres"):
            halladas.add(Decimal("0.75"))
        elif "cuarto" in frase:
            halladas.add(Decimal("0.25"))
        else:
            halladas.add(Decimal("0.5"))
    return halladas.pop() if len(halladas) == 1 else None


def corregir_cantidad(items: list[dict[str, str | None]], dicho: list[str]) -> list[dict[str, str | None]]:
    """Con un solo producto, la fracción que dijo el operador reemplaza la cantidad del modelo.

    `dicho`: los mensajes del operador, el más reciente primero; manda el primero que tenga una.
    Los modelos pequeños escriben "1 x Arroz" para "medio kilo de arroz".
    """
    if len(items) != 1:
        return items
    for texto in dicho:
        cantidad = cantidad_dicha(texto)
        if cantidad is not None:
            return [{**items[0], "cantidad": f"{cantidad.normalize():f}"}]
    return items


# "PARA: señor" no es un nombre: la orden queda sin nombre antes que con uno falso
_SOLO_TRATAMIENTO = re.compile(
    r"^(?:(?:el|la|al|a\s+la|del|de\s+la)\s+)?"
    r"(?:se[ñn]or(?:a|ita)?|sr|sra|srta|don|do[ñn]a|client[ea]|caserit[oa]|casera?o?|vecin[oa]|joven|amig[oa])\.?$",
    re.IGNORECASE,
)


def nombre_de_orden(para: str | None) -> str | None:
    """El nombre de la orden, o None si el modelo solo puso un tratamiento ("señor", "la clienta")."""
    if not para or _SOLO_TRATAMIENTO.match(para.strip()):
        return None
    return para


# ---- Red de seguridad: ningún modelo trajo los productos, pero el operador sí los dijo ----

_PALABRA_NUMERO = {
    "un": 1, "una": 1, "uno": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5,
    "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10,
}
_ENVASE = r"(?:kilos?|kg|unidades?|bolsas?|paquetes?|latas?|botellas?|sobres?|cajas?)"
_PREGUNTA = re.compile(
    r"\?|^\s*(?:cu[aá]nt[oa]s?|cu[aá]l|qu[eé]|d[oó]nde|c[oó]mo|por\s+qu[eé])\b", re.IGNORECASE
)
_NO_ES_NOMBRE = r"(?!que\b|con\b|el\b|la\b|un\b|una\b|por\b|de\b|para\b|sin\b|del\b|al\b)"
_PALABRA_NOMBRE = rf"{_NO_ES_NOMBRE}[A-ZÁÉÍÓÚÑa-záéíóúñ][a-záéíóúñ]+"
_PALABRAS_NO_CLIENTE = frozenset({
    "adulto", "adultos", "auto", "bano", "bebe", "bebes", "cafe", "carro", "casa", "cocinar",
    "comer", "desayuno", "ensalada", "freir", "gato", "hornear", "lavar", "limpiar", "llevar",
    "manos", "mesa", "moto", "nino", "ninos", "perro", "piso", "platos", "postre", "puesto",
    "ropa", "sopa", "te", "tomar", "vidrios", "cabello",
})
_TRATAMIENTOS = {
    "senor": "Sr.", "señor": "Sr.", "sr": "Sr.",
    "senora": "Sra.", "señora": "Sra.", "sra": "Sra.",
    "senorita": "Srta.", "señorita": "Srta.", "srta": "Srta.",
    "don": "Don", "dona": "Doña", "doña": "Doña",
}
_CLIENTE_CON_TRATAMIENTO = re.compile(
    rf"\b(?:para\s+(?:el\s+|la\s+)?|a\s+nombre\s+de(?:l|\s+la)?\s+)"
    rf"(?P<trat>se[ñn]or(?:a|ita)?|sr\.?|sra\.?|srta\.?|don|do[ñn]a)\s+"
    rf"(?P<nombre>{_PALABRA_NOMBRE}(?:\s+{_PALABRA_NOMBRE})?)",
    re.IGNORECASE,
)
_CLIENTE_PROPIO_PARA = re.compile(
    r"\b(?:para|a\s+nombre\s+de)\s+"
    r"(?P<nombre>[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)?)\b",
)
_PREFIJO_CLIENTE_EN_ITEM = re.compile(
    rf"^(?P<prod>.+?)\s+(?:para\s+(?:el\s+|la\s+)?|a\s+nombre\s+de(?:l|\s+la)?\s+|,?\s*cliente\s+)"
    rf"(?P<trat>se[ñn]or(?:a|ita)?|sr\.?|sra\.?|srta\.?|don|do[ñn]a)\s+"
    rf"(?P<nombre>{_PALABRA_NOMBRE}(?:\s+{_PALABRA_NOMBRE})?)\s*$",
    re.IGNORECASE,
)
_PREFIJO_PROPIO_EN_ITEM = re.compile(
    r"^(?P<prod>.+?)\s+(?:para|a\s+nombre\s+de|,?\s*cliente)\s+"
    r"(?P<nombre>[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)?)\s*$",
)


def _formatear_tratamiento(trat: str, nombre: str) -> str:
    limpio = " ".join(p.capitalize() if not p.isupper() else p for p in nombre.strip().split())
    return f"{trat.strip()} {limpio}".strip()


def _es_nombre_propio_valido(nombre: str) -> bool:
    palabras = _plano(nombre).split()
    return bool(palabras) and all(p not in _PALABRAS_NO_CLIENTE for p in palabras)


def extraer_cliente(texto: str) -> str | None:
    """Extrae el nombre del cliente si el texto dice «para el señor Pepe» o «para Pepe»."""
    if not texto:
        return None
    if m := _CLIENTE_CON_TRATAMIENTO.search(texto):
        return nombre_de_orden(_formatear_tratamiento(m["trat"], m["nombre"]))
    if m := _CLIENTE_PROPIO_PARA.search(texto):
        if _es_nombre_propio_valido(m["nombre"]):
            return nombre_de_orden(m["nombre"])
    return None


def limpiar_cliente_de_items(
    items: list[dict[str, str | None]], para: str | None
) -> tuple[list[dict[str, str | None]], str | None]:
    """Separa el cliente si quedó pegado dentro del nombre del producto (ej. «Arroz para el señor Pepe»)."""
    limpios: list[dict[str, str | None]] = []
    para_final = para
    for item in items:
        nombre = (item.get("nombre") or "").strip()
        nuevo_para = None
        if m := _PREFIJO_CLIENTE_EN_ITEM.match(nombre):
            prod = m["prod"].strip(" .,;:-")
            if prod:
                nombre = prod
                nuevo_para = nombre_de_orden(_formatear_tratamiento(m["trat"], m["nombre"]))
        elif m := _PREFIJO_PROPIO_EN_ITEM.match(nombre):
            if _es_nombre_propio_valido(m["nombre"]):
                prod = m["prod"].strip(" .,;:-")
                if prod:
                    nombre = prod
                    nuevo_para = nombre_de_orden(m["nombre"])
        if nuevo_para and not para_final:
            para_final = nuevo_para
        limpios.append({**item, "nombre": nombre})
    return limpios, para_final


# Habla de dar de alta o mover mercadería, no de vender (Auditora O10-6b: «vamos a probar con la
# creación de queso» llenaba una VENTA de queso). Crear/creación/registrar/agregar/ingresar un
# producto, nuevo producto, inventario, stock, traslado, mover, ficha, código de barras, foto.
_NO_ES_VENTA = re.compile(
    r"\b(?:cre(?:a|ar|o|e|ación|acion|ando)\b|nuev[oa]s?\s+productos?|"
    r"(?:registr|agreg|a[ñn]ad|ingres|d(?:ar|e)\s+de\s+alta)\w*\s+(?:(?:un|el|la|los|las|este|ese)\s+)?"
    r"(?:nuevo\s+)?productos?|inventario|stock|traslad\w*|mov(?:er|imiento)\w*|mu[eé]v\w*|ficha|"
    r"c[oó]digo\s+de\s+barras|foto)",
    re.IGNORECASE,
)


# Formato interno que nunca debe ver el operador (Auditora O11-6c: «avísame y agrego "PARA: <nombre>"»)
_FORMATO_INTERNO = re.compile(
    r"\b(?:VENTA|PARA|ABONO|GASTO|MERMA|PRODUCTO|ACCION|RECORDAR)\s*:|<[a-z ]+>", re.IGNORECASE
)
# Con la orden ya llenada, instrucciones para llenarla a mano confunden: «toca "Nueva orden" y agrega…»
_LLENALA_A_MANO = re.compile(
    r"\bnueva\s+orden\b|\bagr[eé]g(?:a|o)(?:lo|la|los|las)?\b|\bbusca\s+el\s+producto\b", re.IGNORECASE
)


def sin_formato_interno(texto: str, con_orden_llenada: bool, si_queda_vacio: str) -> str:
    """Quita las frases con el formato interno (VENTA:, PARA:, <nombre>) y las que quedaron colgando
    en «:» porque se les quitó la línea de abajo. Con la orden ya llenada, quita también las
    instrucciones para llenarla a mano. Si no queda nada útil, devuelve `si_queda_vacio`."""
    frases = re.split(r"(?<=[.!?])\s+|\n+", texto)
    quedan = []
    for frase in frases:
        limpia = frase.strip()
        # Vacía, con formato interno, colgando en «:» o con comillas sin cerrar (se le quitó un trozo)
        comillas_abiertas = limpia.count('"') % 2 == 1 or limpia.count("«") != limpia.count("»")
        if not limpia or _FORMATO_INTERNO.search(limpia) or limpia.endswith(":") or comillas_abiertas:
            continue
        if con_orden_llenada and _LLENALA_A_MANO.search(limpia):
            continue
        quedan.append(limpia)
    resultado = " ".join(quedan).strip()
    if con_orden_llenada and "Guardar orden" not in resultado:
        # La frase de siempre: dónde está la orden y qué tocar
        return si_queda_vacio
    return resultado if len(resultado) >= 12 else si_queda_vacio


def no_es_venta(texto: str) -> bool:
    """True si el operador habla de crear o mover mercadería: nunca se le llena una orden de venta."""
    return bool(_NO_ES_VENTA.search(texto))


def es_pregunta(texto: str) -> bool:
    """True si el operador está preguntando algo (no dictando productos para llenar)."""
    return bool(_PREGUNTA.search(texto))


def _plano(texto: str) -> str:
    """Minúsculas, sin tildes ni signos: "Azúcar Rubia" → "azucar rubia"."""
    sin_tildes = "".join(c for c in unicodedata.normalize("NFKD", texto) if not unicodedata.combining(c))
    return " ".join(re.sub(r"[^a-z0-9ñ]+", " ", sin_tildes.lower()).split())


def _menciona(texto_plano: str, palabra: str) -> bool:
    return re.search(rf"\b{re.escape(palabra)}(?:e?s)?\b", texto_plano) is not None


def _cantidad_antes(texto_plano: str, palabra: str) -> Decimal | None:
    numero = r"(?P<n>\d+(?:[.,]\d+)?|" + "|".join(_PALABRA_NUMERO) + r")"
    m = re.search(rf"\b{numero}\s+(?:{_ENVASE}\s+)?(?:de\s+)?{re.escape(palabra)}", texto_plano)
    if not m:
        return None
    valor = m["n"]
    return Decimal(_PALABRA_NUMERO[valor]) if valor in _PALABRA_NUMERO else _decimal(valor)


def desde_lo_dicho(dicho: list[str], productos: list[str]) -> tuple[list[dict[str, str | None]], str | None]:
    """La orden a partir de lo que dijo el operador, si nombró UN producto del inventario sin dudas.

    `dicho`: mensajes del operador, el más reciente primero. El producto tiene que estar en el
    mensaje de AHORA: de los anteriores solo se toma para quién es. Si no, "hola, ¿me escuchas?"
    volvía a llenar la orden del mensaje anterior y el Asistente parecía responder con retraso.
    Un producto se reconoce por su nombre completo o por su primera palabra si ningún otro producto
    la comparte ("arroz" con un solo arroz). Con dos candidatos, una pregunta o nada reconocible, no
    se llena nada: se le piden los productos.
    """
    if not dicho or _PREGUNTA.search(dicho[0]):
        return [], None
    claves = []
    for producto in productos:
        palabras = [w for w in _plano(producto).split() if len(w) >= 3]
        if palabras:
            claves.append((producto, palabras))
    for texto in dicho[:1]:
        plano = _plano(texto)
        completos = [p for p, palabras in claves if all(_menciona(plano, w) for w in palabras)]
        candidatos = completos or [p for p, palabras in claves if _menciona(plano, palabras[0])]
        if len(candidatos) > 1:
            return [], None
        if len(candidatos) == 1:
            producto = candidatos[0]
            primera = next(palabras for p, palabras in claves if p == producto)[0]
            cantidad = cantidad_dicha(texto) or _cantidad_antes(plano, primera) or Decimal(1)
            if not (Decimal("0") < cantidad <= MAX_CANTIDAD):
                return [], None
            item = {"nombre": producto, "cantidad": f"{cantidad.normalize():f}", "precio": None}
            para = next((cli for t in dicho if (cli := extraer_cliente(t))), None)
            return [item], para
    return [], None


# ---- "Guárdala" con una orden llenada esperando (Orden 6) ----

# Guardar, grabar, confirmar, asentar; "regístrala" / "registra la orden"; "dale", "ya está".
# No "registra 2 fideos": eso es otra orden (lo resuelve el modelo con líneas VENTA).
PIDE_GUARDAR = re.compile(
    r"\b(?:gu[aá]rd|gr[aá]b|conf[ií]rm|as[ie]nt)\w*"
    r"|\breg[ií]str(?:al[ao]|a\s+(?:la|esa|esta|el|ese|este)\s+(?:orden|venta|producto|ficha))\b"
    r"|^\s*(?:s[ií],?\s+)?(?:dale|listo|ya\s+est[aá])\b",
    re.IGNORECASE,
)
# "No la guardes", "todavía no", "aún no", "espera": no es un pedido de guardar
_NEGACION = re.compile(r"\b(?:no|todav[ií]a|a[uú]n|espera\w*|nunca|mejor\s+no)\b", re.IGNORECASE)


def pide_guardar(mensaje: str) -> bool:
    """El operador pide guardar la orden llenada, sin negarlo."""
    return bool(PIDE_GUARDAR.search(mensaje)) and not _NEGACION.search(mensaje)


CONFIRMA_TU = "Te muestro la orden: si está bien, dime «sí» o toca «Sí, guardar». Yo solo no la guardo."
CONFIRMA_PRODUCTO_TU = (
    "Te muestro la ficha del producto: si está bien, dime «sí» o toca «Sí, guardar». Yo solo no lo guardo."
)

# El Asistente nunca guarda, registra ni cobra por su cuenta (ADR-049/ADR-070): si un modelo
# lo afirma igual (ej. dictado mal oído "sí puerta la orden"), su respuesta se descarta.
_DICE_QUE_GUARDO = re.compile(
    r"\b(?:qued[oó]|ya\s+est[aá]|est[aá])\s+(?:bien\s+)?"
    r"(?:guardad[oa]|registrad[oa]|anotad[oa]|cobrad[oa]|grabad[oa]|confirmad[oa]|cread[oa])\b"
    r"|\b(?:ya\s+)?se\s+(?:guard[oó]|registr[oó]|anot[oó]|grab[oó]|confirm[oó]|cre[oó])\b"
    r"|\bya\s+se\s+cobr[oó]\b"
    r"|\bse\s+cobr[oó]\s+(?:la|el|tu|esa|esta)\s+(?:orden|venta|cuenta|fiado)\b"
    r"|\b(?:la|lo|te\s+l[oa]|se\s+l[oa]|ya\s+l[oa])\s+"
    r"(?:guard[eé]|registr[eé]|anot[eé]|cobr[eé]|grab[eé]|confirm[eé]|cre[eé])\b"
    r"|\b(?:guard[eé]|registr[eé]|anot[eé]|cobr[eé]|grab[eé]|confirm[eé]|cre[eé])\s+"
    r"(?:la|el|tu|esa|esta)\s+(?:orden|venta|pago|abono|gasto|merma|fiado|compra|producto|ficha)\b"
    r"|\b(?:he|acabo\s+de)\s+"
    r"(?:guardado|registrado|anotado|cobrado|grabado|confirmado|creado|guardar|registrar|anotar|cobrar|crear)\b"
    r"|\b(?:la\s+|el\s+)?(?:orden|venta|pago|abono|gasto|merma|producto|ficha)\s+"
    r"(?:guardad[oa]|registrad[oa]|anotad[oa]|cobrad[oa]|cread[oa])\b",
    re.IGNORECASE,
)
_NEGACION_ANTES = re.compile(
    r"\b(?:no|nunca|jam[aá]s|sin|a[uú]n\s+no|todav[ií]a\s+no|tampoco)\b",
    re.IGNORECASE,
)

NO_LA_GUARDE_PENDIENTE = (
    "Aún no se guardó: yo solo no guardo órdenes. "
    "Revísala arriba en Ventas y toca «Guardar orden», o dime «guárdala»."
)
NO_LO_GUARDE_PRODUCTO_PENDIENTE = (
    "Aún no se guardó: yo solo no guardo productos. "
    "Revísalo en Inventario y toca «Guardar producto», o dime «guárdalo»."
)
NO_GUARDO_YO = (
    "Yo solo no guardo ventas ni cobros. Dime qué productos lleva para llenarte la orden, o hazlo en Ventas."
)


def afirma_que_guardo(texto: str) -> bool:
    """True si el modelo asegura haber guardado, registrado o cobrado algo por su cuenta."""
    for m in _DICE_QUE_GUARDO.finditer(texto):
        clausula = re.split(r"[.!?\n,;:]", texto[: m.start()])[-1]
        if not _NEGACION_ANTES.search(clausula):
            return True
    return False


# El Asistente pidió explícitamente los productos en el turno anterior ("Dime qué productos lleva…")
ASISTENTE_PIDIO_PRODUCTOS = re.compile(
    r"qu[eé]\s+productos?\s+lleva|cu[aá]ntos?\s+de\s+cada\s+uno",
    re.IGNORECASE,
)

# "Va a llevar medio kilo de arroz", "se lleva 2 leches", "orden para la señora Carmen": describe una venta
LLEVA = re.compile(
    r"\b(?:va\s+a\s+llevar|se\s+lleva|lleva|llevar[aá]|me\s+compra|quiere)\b"
    r"|\b(?:orden|venta|pedido)\s+(?:de|para)\b",
    re.IGNORECASE,
)
