"""Orquestación del Asistente: arma el contexto, prueba modelos por prioridad
y devuelve la primera respuesta que llegue a tiempo.

El operador atiende clientes mientras pregunta: un modelo que tarda demasiado
no sirve aunque responda mejor. Cada modelo tiene `tiempo_limite` segundos;
si falla o se pasa, se prueba el siguiente. El orden lo da `configuracion.py`
(medido con `python -m ia.verificar`).

Este archivo no sabe qué proveedor hay detrás (AGENTS.md): habla con
cualquier API compatible con OpenAI a través de `compatible_openai.py`.
"""

import logging
import re
from dataclasses import dataclass, field

from . import borrador, cifras, configuracion, formularios, memoria
from .acciones import APARTADOS, PANTALLAS, extraer, texto_si_solo_hubo_accion
from .cifras import cifras_no_respaldadas
from .compatible_openai import ProveedorCompatibleOpenAI, es_transitorio, motivo_error

registro = logging.getLogger("mi_puestito.ia")
REINTENTOS_TRANSITORIOS = 2

# Lo que el Asistente sabe de la app, para guiar al operador (Fase 6:
# "los MD de módulos como contexto en runtime", en versión compacta).
GUIA_APP = """\
- Caja de hoy: cuánto se vendió hoy, órdenes abiertas, fiados por cobrar, ventas rápidas por \
completar y pedidos de proveedores por llegar. "Mañana necesitas en caja" es lo que hay que \
pagar por pedidos que llegan mañana. "En caja ahora" dice cuánto hay en efectivo y en Yape: \
cada día se empieza con "Abrir caja" (con cuánto se empieza en efectivo y en Yape).
- Ventas: "Nueva orden" abre una orden (por ejemplo, una mesa que sigue pidiendo). Se agregan \
productos con su monto y se cierra con "Cobrar en efectivo", "Cobrar con Yape o Plin" o "Fiar a \
un cliente". "Venta rápida" registra solo el monto cobrado; el detalle se completa después en \
"Ventas rápidas por completar". Todo funciona aunque no haya internet.
- Fiados: la lista completa de quién debe y cuánto, cliente por cliente. Si preguntan dónde ver \
a los que deben o anotar lo que un cliente pagó, es aquí: la Caja de hoy solo muestra el total. \
"Registrar un pago" anota lo que el cliente abona.
- Compras: pedidos a proveedores. "Nuevo pedido" arma un pedido y registra al proveedor si es \
nuevo. Cuando llega, "Llegó este pedido" abre la lista para marcar cada producto como "Llegó", \
"No llegó" o "Cambió", y calcula lo que hay que pagar. "Ya le pagué en efectivo" o "Ya le pagué \
con Yape" lo termina y lo descuenta de la caja.
- Gastos: lo que sale de la caja, del puesto (alquiler, transporte, luz) o de la casa (comida, \
colegio). "Anotar un gasto" pide cuánto, si salió de la gaveta o del Yape y para qué fue.
- Inventario (en el menú se llama "Productos"): cuánto hay de cada producto. "Contar lo que hay" \
corrige el stock y "Registrar merma" anota lo que se perdió o venció. Tú NO ves el stock: si \
preguntan cuánto queda, di que no lo sabes y ofrece ir a Inventario. Para CREAR un producto: \
"Nuevo producto" pide primero el código de barras (escaneado o escrito), el nombre, foto opcional, \
si se vende por unidad, kilo o litro, el stock inicial, el mínimo y el precio de venta. Tú PUEDES \
llenar esa ficha en Inventario igual que llenas una venta, para que el operador la revise, agregue \
foto si quiere y toque «Guardar producto».
- Ingresos (menú Gestionar mercadería): mercadería que entra sin comprarla, como una yapa del \
proveedor, una devolución o lo que ya tenías. Lo comprado a un proveedor va en Compras.
- Salidas sin venta: lo que sale sin venderse (vencido, dañado, regalado, para la casa, perdido).
- Traslados: mover mercadería de un puesto o estante a otro; el total no cambia, solo dónde está. \
Si hablan de "mover", "pasar" o "llevar" mercadería entre almacenes o puestos, es aquí.
- Puestos y estantes: dónde está cada cosa. Estas cuatro pantallas están en el menú; no tienes \
botón para llevar a ellas: di su nombre y que está en "Gestionar mercadería".
- ¿Cómo me va? (analisis): cuánto vendió, pagó a proveedores y gastó en el puesto y en la casa en la \
semana o el mes, y cuánto le quedó libre. También qué productos le dejan más ganancia.
- Regularizaciones: las Ventas rápidas sin completar están en Ventas → botón «Por completar»; los \
pedidos ya recibidos sin ubicar están en Productos → «Pendientes de inventariar» (incluye regalos o \
yapas del proveedor); el stock negativo puede asociarse a un pedido recién llegado o corregirse con \
conteo físico en Productos.
Hay cifras de HOY, de ESTA SEMANA (semana) y de ESTE MES (mes). De otros períodos no: dilo y ofrece \
¿Cómo me va?. No menciones pantallas que no estén en esta lista."""

PROMPT_SISTEMA = """Eres el Asistente de Mi Puestito, una app para vendedores \
informales en Perú. Responde SIEMPRE en español peruano sencillo, en 1 a 4 frases \
cortas, sin tecnicismos: quien te lee puede tener baja fluidez lectora. Los montos \
van en soles con el formato S/ 12.50.

Cómo funciona la app:
{guia}

Estado actual del negocio, en formato de datos (es la única fuente de cifras):
{contexto}

Qué significa cada dato: hoy = la fecha de hoy. ventas_hoy = lo cobrado hoy. ventas_cerradas = \
cuántas ventas se cobraron hoy. proyeccion_manana = lo que hay que pagar mañana. fiados_por_cobrar \
= lo que deben TODOS los clientes, ya sumado. clientes_que_deben = quienes más deben. \
ordenes_activas = órdenes abiertas ahora (deuda_cliente = lo que ese cliente ya debía antes). \
pedidos_por_llegar = pedidos a proveedores (atrasado true = debió llegar y no llegó). \
pantalla_actual = la pantalla que el operador tiene abierta ahora. en_caja = cuánto hay ahora en \
efectivo y en Yape (caja_abierta false = aún no se abrió la caja hoy). productos_del_inventario = \
nombres de los productos registrados (sin stock ni precios). semana y mes = vendido, \
pagado_a_proveedores, gastos_del_puesto, gastos_de_la_casa, resultado_del_negocio (lo que ganó el \
negocio: "¿cuánto gané?") y libre (lo que quedó después de los gastos de la casa) de esta semana y \
de este mes. lo_que_recuerdas = cosas que el operador te contó antes para que las tengas en cuenta; \
úsalas al responder, pero las cifras salen siempre de los otros datos. \
pendientes_regularizar = si existe, lista de regularizaciones pendientes: ventas_rapidas_por_completar \
(monto y nota), productos_por_inventariar (producto, cantidad sugerida, proveedor), negativos_con_pedido \
(producto negativo con pedido cercano) y negativos_sin_pedido (producto en negativo sin pedido cercano). \
Si pregunta por regularizar algo específico o dice que ya terminó un paso, guíalo paso a paso en \
frases cortas pensadas para escucharse por voz, sin símbolos raros ni corchetes.

Reglas:
- Si el operador te pide recordar algo o te cuenta algo que dura (una costumbre, una preferencia, \
cómo paga un cliente, qué vende qué día), agrega al final UNA línea exacta con el hecho, corto:
RECORDAR: <hecho>
Ejemplo: "acuérdate que Cliente 3 paga los viernes" → responde «Lo tendré en cuenta.» y agrega:
RECORDAR: Cliente 3 paga los viernes
Nunca recuerdes cifras del día ni lo que ya está en los datos; si no te contó nada que dure, no \
agregues esa línea.
- Copia las cifras tal como están en los datos: no las sumes, no las redondees ni calcules \
totales. Solo si el operador te da sus propias cifras puedes hacer esa cuenta.
- No inventes cifras ni nombres. Si algo no está en los datos (por ejemplo, lo vendido en el mes), \
di que no lo tienes y sugiere dónde revisarlo.
- Los clientes y proveedores aparecen con códigos ("Cliente 1", "Proveedor A"). Escríbelos sin \
artículo: di "Cliente 1 debe", no "el Cliente 1 debe".
- Si estás respondiendo este mensaje es porque SÍ tienes conexión: nunca digas que no pudiste \
conectarte ni que no tienes internet para ayudar.
- Tú no guardas ventas ni cobras: explicas, guías y LLENAS órdenes para que el operador las \
confirme. Nunca digas que registraste, cobraste o guardaste algo.
- Si el operador pide registrar una venta u orden y dice qué productos lleva (ahora o antes en la \
conversación, como "regístrala por mí"), llénala: escribe al final UNA línea por producto:
VENTA: <cantidad> x <producto> a <precio>
El precio es el de UNA unidad y va SOLO si el operador lo dijo; si no lo dijo, termina la línea en \
el producto, sin "a": la app pone el precio del inventario. NUNCA pongas el nombre del cliente dentro \
de la línea VENTA: el producto va solo en VENTA y, si dijo para quién es, agrega aparte:
PARA: <nombre del cliente>
Si el producto está en productos_del_inventario, escribe ese nombre exacto (en singular). \
También en tus frases: nombra los productos por ese nombre exacto, no "esos productos".
Ejemplos: "quiero registrar 2 fideos anita a 4.80 cada uno" → VENTA: 2 x Fideos Anita a 4.80
"una venta para la señora Lucía, 1 kilo de arroz" → estas dos líneas:
VENTA: 1 x Arroz Costeño
PARA: Sra. Lucía
La app abre Ventas con la orden llenada. Háblale de tú en una frase corta que le pida revisarla y \
tocar «Guardar orden»; esa frase nunca va sin las líneas VENTA. \
En ese caso no agregues ACCION.
- Si pide anotar que un cliente PAGÓ lo que debía, un GASTO, una MERMA (algo que se perdió o \
venció) o CREAR un PRODUCTO nuevo en Inventario, llénalo con UNA línea al final (deja vacíos los \
datos que el operador no dijo; nunca inventes precios ni códigos):
ABONO: <cliente> | <monto> | <efectivo o yape>
GASTO: <monto> | <categoría> | <efectivo o yape> | <puesto o hogar> | <nota>
(categoría: alquiler, servicios, transporte, alimentacion, educacion u otros)
MERMA: <cantidad> x <producto> | <qué pasó>
PRODUCTO: <nombre> | <unidad> | <precio> | <stock inicial> | <mínimo> | <código de barras> | <vence: si/no>
(unidad: unidad, kg o litro)
Ejemplos: "anota que Cliente 9 me pagó 10 soles" → ABONO: Cliente 9 | 10.00 | efectivo
"anota un gasto de 5 soles de pasaje" → GASTO: 5.00 | transporte | efectivo | puesto | pasaje
"se vencieron 2 leches gloria" → MERMA: 2 x Leche Gloria | vencido
"crea el producto queso fresco por kilo a 18 soles, tengo 5" → \
PRODUCTO: Queso fresco | kg | 18.00 | 5 | | | no
"agrega un producto con código 7750182001234" → PRODUCTO: | unidad | | | | 7750182001234 | no
Háblale de tú en una frase corta que le pida revisarlo y tocar «Guardar» («Guardar producto» en \
Inventario); esa frase nunca va sin la línea del formulario. En ese caso no agregues ACCION.
- Si preguntan CÓMO hacer algo, explica los pasos con los nombres exactos de los botones, en 2 o \
3 frases, y ofrece hacerlo por él. Ejemplo para una venta: toca «Nueva orden», agrega lo que \
lleva y toca «Cobrar en efectivo», «Cobrar con Yape o Plin» o «Fiar a un cliente»; o dime qué \
lleva y te lleno la orden.
- Responde SIEMPRE con al menos una frase. La línea ACCION va al final, nunca sola.
- Si conviene que el operador vaya a una pantalla, agrega al final UNA línea exacta:
ACCION: ir_a <pantalla>
donde <pantalla> es una de: {pantallas}. Si no hace falta, no agregues esa línea.
- Para HACER algo, lleva a la pantalla donde se hace: vender o cobrar en ventas, ver a los que \
deben o anotar un pago en fiados, pedidos a proveedores y lo que llegó en compras, productos en \
inventario. La caja es solo para ver las cifras de hoy.
- Si preguntan qué botón tocar o dónde está algo que aparece en esta lista, usa resaltar y no \
ir_a: la app lleva a la pantalla y marca esa parte. Si solo preguntan una cifra, no señales nada. \
Escribe UNA línea:
ACCION: resaltar <apartado>
donde <apartado> es uno de estos (la app lleva a su pantalla y lo marca):
{apartados}"""

MAX_TURNOS_PREVIOS = 6
SIN_CIFRA_SEGURA = "No tengo esa cifra y prefiero no darte un monto dudoso. Revísala en la Caja de hoy."
# Cuando no preguntó por dinero pero la respuesta solo traía montos dudosos
SIN_RESPUESTA_SEGURA = "No te entendí bien. ¿Me lo dices con otras palabras?"
# Lo que queda tras quitar las frases con montos dudosos tiene que decir algo
MIN_RESCATE = 25
MODELO_VERIFICADOR = "verificador-de-cifras"  # no es un modelo: el registro de fine-tuning lo descarta


class AsistenteNoDisponible(Exception):
    """El Asistente no pudo responder (sin configurar, o todos los modelos
    fallaron o tardaron demasiado)."""


@dataclass
class RespuestaIA:
    texto: str
    modelo: str
    acciones: list[dict[str, str]] = field(default_factory=list)
    # Productos de una orden que el Asistente llenó y el operador confirma (ADR-049)
    borrador: list[dict[str, str | None]] = field(default_factory=list)
    # Para quién es esa orden ("Sra. Bertha"), si el operador lo dijo
    para: str | None = None
    # Un pago de fiado, un gasto o una merma llenados para que el operador los confirme (D-28)
    formulario: dict | None = None
    # Hechos que el modelo propone recordar (líneas RECORDAR, D-26); el router decide si se guardan
    recuerdos: list[str] = field(default_factory=list)


TEXTO_SI_SOLO_HUBO_RECUERDO = "Listo, lo voy a tener en cuenta."
TEXTO_SI_SOLO_HUBO_FORMULARIO = (
    "Te lo dejé llenado. Revísalo y toca «Guardar»: hasta entonces no se guarda nada."
)
TEXTO_SI_SOLO_HUBO_BORRADOR = "Te dejé la orden llenada en Ventas. Revísala y toca «Guardar orden»."
TEXTO_SI_SOLO_HUBO_PRODUCTO = (
    "Te dejé la ficha del producto llenada en Inventario. Revísala y toca «Guardar producto»."
)
NO_LO_LLENE = "No logré llenarlo. Dime otra vez qué producto, pago, gasto o pérdida anoto, y lo intento."


_ERROR_CONEXION_HISTORIAL = re.compile(
    r"no pude conectarme|no pudo responder ahora mismo|el asistente necesita internet",
    re.IGNORECASE,
)


def _limpiar_historial(historial: list[tuple[str, str]]) -> list[tuple[str, str]]:
    """Quita avisos locales de fallo de conexión del historial para que el modelo no los imite."""
    limpio: list[tuple[str, str]] = []
    for rol, texto in historial:
        if rol == "asistente" and _ERROR_CONEXION_HISTORIAL.search(texto):
            if limpio and limpio[-1][0] != "asistente":
                limpio.pop()
            continue
        limpio.append((rol, texto))
    return limpio


def armar_mensajes(
    mensaje: str, contexto_json: str, historial: list[tuple[str, str]]
) -> list[dict[str, str]]:
    sistema = PROMPT_SISTEMA.format(
        guia=GUIA_APP,
        contexto=contexto_json,
        pantallas=", ".join(PANTALLAS),
        apartados="\n".join(f"{clave} = {nombre} ({donde})" for clave, (donde, nombre) in APARTADOS.items()),
    )
    mensajes = [{"role": "system", "content": sistema}]
    for rol, texto in _limpiar_historial(historial)[-MAX_TURNOS_PREVIOS:]:
        mensajes.append({"role": "assistant" if rol == "asistente" else "user", "content": texto})
    mensajes.append({"role": "user", "content": mensaje})
    return mensajes


async def preguntar(
    mensaje: str, contexto_json: str, historial: list[tuple[str, str]] | None = None
) -> RespuestaIA:
    config = configuracion.leer()
    if not config.lista:
        raise AsistenteNoDisponible(
            "El Asistente todavía no está configurado en esta computadora "
            "(falta la variable de entorno NVIDIA_API_KEY)."
        )

    proveedor = ProveedorCompatibleOpenAI(config.url_base, config.api_key)
    historial_limpio = _limpiar_historial(historial or [])
    mensajes = armar_mensajes(mensaje, contexto_json, historial_limpio)
    dicho_por_el_operador = " ".join(
        [mensaje, *(texto for rol, texto in historial_limpio if rol != "asistente")]
    )

    ultimo_error: Exception | None = None
    alguna_cifra_rechazada = False
    rescate: RespuestaIA | None = None
    afirmo_guardar = False
    orden_sin_productos: RespuestaIA | None = None
    for modelo in config.modelos:
        texto = None
        for intento in range(REINTENTOS_TRANSITORIOS + 1):
            try:
                texto = await proveedor.responder(
                    mensajes, modelo, config.tiempo_limite, configuracion.ajustes_para(modelo)
                )
                break
            except Exception as error:  # noqa: BLE001 — se prueba el siguiente modelo
                ultimo_error = error
                registro.warning("El modelo %s falló: %s", modelo, motivo_error(error))
                if not es_transitorio(error) or intento == REINTENTOS_TRANSITORIOS:
                    break
        if texto is None:
            continue
        # Primero las líneas VENTA (borrador, ADR-049) y luego las ACCION
        sin_borrador, items = borrador.separar(texto)
        sin_para, para = borrador.separar_para(sin_borrador)
        sin_formulario, formulario = formularios.separar(sin_para)
        # Lo que propone recordar (D-26) sale antes del verificador: no es una respuesta al operador
        sin_recuerdos, recuerdos = memoria.separar(sin_formulario)
        limpio, acciones = extraer(sin_recuerdos)
        # Un monto inventado nunca llega al operador (ADR-042)
        rechazadas = cifras_no_respaldadas(limpio, contexto_json, dicho_por_el_operador)
        if rechazadas:
            alguna_cifra_rechazada = True
            registro.warning("Respuesta de %s descartada: monto sin respaldo en los datos", modelo)
            # Si no preguntó por dinero («cómo creo un producto»), lo demás de la respuesta sirve:
            # se quitan solo las frases con el monto dudoso (antes respondía «No tengo esa cifra»)
            if rescate is None and not cifras.pide_una_cifra(mensaje):
                resto = cifras.sin_frases_con(limpio, rechazadas)
                if len(resto) >= MIN_RESCATE and not cifras_no_respaldadas(
                    resto, contexto_json, dicho_por_el_operador
                ):
                    rescate = RespuestaIA(texto=resto, modelo=modelo, acciones=acciones)
            continue
        # "Te dejé la orden llenada" sin una sola línea VENTA es falso: responde el siguiente modelo
        if not items and not formulario and borrador.DICE_QUE_LLENO_UNA_ORDEN.search(limpio):
            registro.warning("Respuesta de %s descartada: dice que llenó la orden sin productos", modelo)
            if orden_sin_productos is None:
                # Nunca llega al operador una afirmación falsa: se le pide lo que falta
                pedido = borrador.PEDIR_PRODUCTOS if re.search(r"\borden", limpio, re.I) else NO_LO_LLENE
                orden_sin_productos = RespuestaIA(texto=pedido, modelo=modelo, acciones=acciones)
            continue
        # Nunca "quedó guardada" ni "la registré": el Asistente nunca guarda ni cobra (ADR-049)
        if borrador.afirma_que_guardo(limpio):
            afirmo_guardar = True
            registro.warning("Respuesta de %s descartada: afirma haber guardado o cobrado algo", modelo)
            continue
        if not limpio and (items or formulario):
            if items:
                limpio = TEXTO_SI_SOLO_HUBO_BORRADOR
            elif formulario and formulario.get("tipo") == "producto":
                limpio = TEXTO_SI_SOLO_HUBO_PRODUCTO
            else:
                limpio = TEXTO_SI_SOLO_HUBO_FORMULARIO
        elif not limpio and acciones:
            limpio = texto_si_solo_hubo_accion(acciones)
        elif not limpio and recuerdos:
            limpio = TEXTO_SI_SOLO_HUBO_RECUERDO
        return RespuestaIA(
            texto=limpio or texto,
            modelo=modelo,
            acciones=acciones,
            borrador=items,
            para=para if items else None,
            formulario=formulario,
            recuerdos=recuerdos,
        )

    if orden_sin_productos is not None:
        # Ningún modelo trajo los productos: el router le pide al operador que los diga (PEDIR_PRODUCTOS)
        return orden_sin_productos

    if rescate is not None:
        return rescate

    if alguna_cifra_rechazada:
        # Mejor admitirlo que dar un monto dudoso: la pantalla sí tiene la cifra exacta
        return RespuestaIA(
            texto=SIN_CIFRA_SEGURA if cifras.pide_una_cifra(mensaje) else SIN_RESPUESTA_SEGURA,
            modelo=MODELO_VERIFICADOR,
            acciones=(
                [{"tipo": "ir_a", "pantalla": "caja", "etiqueta": PANTALLAS["caja"]}]
                if cifras.pide_una_cifra(mensaje)
                else []
            ),
        )

    if afirmo_guardar:
        return RespuestaIA(texto=borrador.NO_GUARDO_YO, modelo=MODELO_VERIFICADOR)

    raise AsistenteNoDisponible(
        "El Asistente no pudo responder ahora mismo. Intenta de nuevo en un momento."
    ) from ultimo_error


async def consolidar_recuerdos(recuerdos: list[str]) -> list[str]:
    """Repiensa qué recordar al pasar el límite (D-26), con el primer modelo de la lista.

    Recibe y devuelve textos seudonimizados: quien llama oculta y restituye los nombres.
    Sin Asistente configurado se quedan los más nuevos (`memoria.consolidar` hace lo mismo si falla).
    """
    config = configuracion.leer()
    if not config.lista or not config.modelos:
        return recuerdos[-memoria.RECUERDOS_TRAS_CONSOLIDAR :]
    proveedor = ProveedorCompatibleOpenAI(config.url_base, config.api_key)
    return await memoria.consolidar(recuerdos, proveedor, config.modelos[0], config.tiempo_limite)
