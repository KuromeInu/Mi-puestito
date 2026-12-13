"""Router del Asistente (AI Companion).

- Solo ve el resumen del proyecto autenticado en el token: nunca mezcla el
  negocio real con los datos de práctica de demo.
- Toda llamada a un modelo pasa por `ia.servicio` (capa agnóstica, AGENTS.md).
- Lo que sale hacia el proveedor va seudonimizado (ADR-034): el modelo ve
  "Cliente 1", el operador lee "Sra. Flora". También el historial.
- Las acciones que propone son botones que el operador decide tocar (ADR-037); si el
  operador pidió ir o hacer algo, la primera se abre sola (ADR-047). Solo navegar.
- Puede LLENAR una orden (`borrador`) que el operador revisa y guarda (ADR-049); nunca la guarda.
- Recuerda lo que el operador le pide recordar (D-26, ADR-052): los recuerdos viajan en el
  contexto, seudonimizados, y el operador los ve y los olvida en `/memoria`.
- No depende del router del Dashboard (D-06): usa su servicio de cálculo y,
  si no está disponible, responde igual pero sin cifras.
"""

import asyncio
import json
import logging
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

import seguridad
from database import obtener_sesion, obtener_sesion_escritura
from fechas import dia_peruano
from ia import borrador, configuracion, formularios, llave_local, memoria, registro, regularizacion, voz
from ia.acciones import (
    accion_por_tema,
    corregir_destino,
    marcar_automatica,
    pide_ir_o_hacer,
    resaltar_ahora,
    solo_las_del_rol,
)
from ia.privacidad import Seudonimos, seudonimizar_resumen
from ia.servicio import (
    MODELO_VERIFICADOR,
    TEXTO_SI_SOLO_HUBO_BORRADOR,
    TEXTO_SI_SOLO_HUBO_PRODUCTO,
    AsistenteNoDisponible,
    armar_mensajes,
    consolidar_recuerdos,
    preguntar,
)
from seguridad import Cuenta, cuenta_autenticada, proyecto_autenticado, solo_dueno

from . import recuerdos
from .schemas import (
    EstadoAsistente,
    HablarEntrada,
    LlaveEntrada,
    PreguntaEntrada,
    RecuerdoAnotado,
    RecuerdoSalida,
    RespuestaSalida,
    ValoracionEntrada,
)

router = APIRouter(prefix="/api/asistente", tags=["asistente"])
registro_de_errores = logging.getLogger("mi_puestito.asistente")

SIN_CIFRAS = {"aviso": "Las cifras de la caja no están disponibles en este momento."}


MAX_DEUDORES = 5


def _clientes_que_deben(sesion: Session) -> list[dict]:
    """Los que más deben, para responder "¿quién me debe más?" sin adivinar.

    El resumen de caja solo trae la deuda de quien tiene una orden abierta.
    """
    from sqlalchemy import select

    from modules.ventas import servicio as ventas
    from modules.ventas.models import Cliente

    deudas = sorted(
        ((cliente_id, deuda) for cliente_id, deuda in ventas.deudas_por_cliente(sesion).items() if deuda > 0),
        key=lambda par: par[1],
        reverse=True,
    )[:MAX_DEUDORES]
    ids = [cliente_id for cliente_id, _ in deudas]
    nombres = dict(sesion.execute(select(Cliente.id, Cliente.nombre).where(Cliente.id.in_(ids))).all())
    return [{"nombre": nombres[cid], "deuda": f"{deuda:.2f}"} for cid, deuda in deudas if cid in nombres]


def _resumen_del_proyecto(sesion: Session, ve_resultados: bool = True) -> dict:
    """Lo que el Asistente sabe del negocio. Sin `ve_resultados` (quien no es
    dueño) no lleva la semana ni el mes: el Asistente ve lo mismo que su rol."""
    try:
        from modules.dashboard.servicio import calcular_resumen

        resumen = calcular_resumen(sesion, dia_peruano()).model_dump(mode="json")
    except Exception:  # noqa: BLE001 — sin Dashboard, el Asistente sigue atendiendo
        return dict(SIN_CIFRAS)
    # El modelo no sabe qué día es: sin esto no puede decir qué pedido se atrasó
    hoy = dia_peruano().isoformat()
    resumen["hoy"] = hoy
    for pedido in resumen.get("pedidos_por_llegar", []):
        pedido["atrasado"] = pedido["fecha_estimada"] < hoy
    try:
        resumen["clientes_que_deben"] = _clientes_que_deben(sesion)
    except Exception:  # noqa: BLE001 — sin Ventas, se responde con lo que hay
        sesion.rollback()
    try:
        from modules.caja.servicio import del_dia

        caja = del_dia(sesion, dia_peruano())
        resumen["caja_abierta"] = caja.abierta
        resumen["en_caja"] = caja.en_caja.model_dump(mode="json")
    except Exception:  # noqa: BLE001 — sin Caja, se responde con lo demás
        sesion.rollback()
    try:
        # Los nombres exactos sirven a quien vende: "3 leches" se enlaza a su producto y descuenta stock
        resumen["productos_del_inventario"] = _nombres_de_productos(sesion)
    except Exception:  # noqa: BLE001 — sin Inventario, la orden se llena con el nombre que dijo el operador
        sesion.rollback()
    if not ve_resultados:
        # La semana y el mes son del dueño (ADR-059)
        return resumen
    try:
        # La semana y el mes (Fase 7): "¿cuánto vendí esta semana?" ya tiene respuesta
        from modules.analisis.servicio import del_periodo

        for periodo in ("semana", "mes"):
            datos = del_periodo(sesion, periodo).model_dump(mode="json")
            resumen[periodo] = {
                campo: datos[campo]
                for campo in (
                    "desde",
                    "vendido",
                    "pagado_a_proveedores",
                    "gastos_del_puesto",
                    "gastos_de_la_casa",
                    "resultado_del_negocio",
                    "libre",
                )
            }
    except Exception:  # noqa: BLE001 — sin Análisis, solo las cifras de hoy
        sesion.rollback()
    return resumen


MAX_PRODUCTOS_EN_CONTEXTO = 80


def _nombres_de_productos(sesion: Session) -> list[str]:
    """Solo los nombres (no stock ni precios): para que una orden llenada use el nombre
    exacto del producto ("Leche Gloria", no "leches gloria") y la app lo enlace (ADR-049)."""
    from sqlalchemy import select

    from modules.inventario.models import Producto

    return list(
        sesion.scalars(select(Producto.nombre).order_by(Producto.nombre).limit(MAX_PRODUCTOS_EN_CONTEXTO))
    )


def _conocer_todos_los_nombres(sesion: Session, alias: Seudonimos) -> None:
    """Da alias a TODOS los clientes y proveedores, no solo a los que salen en el resumen.

    Un recuerdo ("la Sra. Rosa paga los viernes") viaja en cada pregunta: sin esto, el nombre de
    un cliente que hoy no debe nada saldría tal cual hacia el proveedor de IA (D-26, ADR-034).
    """
    from sqlalchemy import select

    try:
        from modules.ventas.models import Cliente

        for nombre in sesion.scalars(select(Cliente.nombre).order_by(Cliente.id)):
            alias.cliente(nombre)
    except Exception:  # noqa: BLE001 — sin Ventas, se ocultan los nombres del resumen
        sesion.rollback()
    try:
        from modules.compras.models import Proveedor

        for nombre in sesion.scalars(select(Proveedor.nombre).order_by(Proveedor.id)):
            alias.proveedor(nombre)
    except Exception:  # noqa: BLE001 — sin Compras, igual
        sesion.rollback()


def _lo_que_recuerda(sesion: Session) -> list[str]:
    try:
        return recuerdos.textos(sesion)
    except Exception:  # noqa: BLE001 — sin memoria, el Asistente responde igual
        sesion.rollback()
        return []


def _pendientes_de_regularizar(sesion: Session, es_gestor: bool) -> dict:
    """Reúne lo pendiente de regularizar (ventas rápidas, recepciones y stock negativo)."""
    from sqlalchemy import select

    resultado: dict = {}
    try:
        from modules.ventas.models import EstadoVenta, Venta

        rapidas = sesion.scalars(
            select(Venta)
            .where(Venta.estado == EstadoVenta.PENDIENTE_FORMALIZAR)
            .order_by(Venta.abierta_en.desc())
            .limit(10)
        ).all()
        if rapidas:
            resultado["ventas_rapidas_por_completar"] = [
                {"monto": str(v.monto_total), "nota": v.nombre_orden} for v in rapidas
            ]
    except Exception:  # noqa: BLE001 — sin Ventas, sigue con Inventario
        sesion.rollback()

    if not es_gestor:
        return resultado

    try:
        from modules.inventario import servicio as inv_servicio
        from modules.inventario.models import Producto

        por_inv = inv_servicio.listar_pendientes_inventariar(sesion)
        if por_inv:
            resultado["productos_por_inventariar"] = [
                {
                    "nombre": p.nombre_producto,
                    "cantidad_sugerida": str(p.cantidad_sugerida) if p.cantidad_sugerida else None,
                    "proveedor": p.proveedor_nombre,
                    "en_negativo": p.en_negativo,
                }
                for p in por_inv[:10]
            ]

        sugerencias = inv_servicio.sugerencias_negativos(sesion)
        if sugerencias:
            resultado["negativos_con_pedido"] = [
                {
                    "producto": s.producto_nombre,
                    "stock": str(s.stock_actual),
                    "proveedor": s.proveedor,
                    "estado_pedido": s.estado_pedido,
                    "cantidad_pedida": str(s.cantidad_pedida) if s.cantidad_pedida else None,
                }
                for s in sugerencias[:10]
            ]

        con_sugerencia = {s.producto_uuid for s in sugerencias}
        negativos = sesion.scalars(
            select(Producto).where(Producto.stock_actual < 0).order_by(Producto.nombre)
        ).all()
        sin_pedido = [
            {"producto": p.nombre, "stock": str(p.stock_actual)}
            for p in negativos
            if p.uuid not in con_sugerencia
        ]
        if sin_pedido:
            resultado["negativos_sin_pedido"] = sin_pedido[:10]
    except Exception:  # noqa: BLE001 — sin Inventario, devuelve solo ventas rápidas
        sesion.rollback()

    return resultado


@router.post("/preguntar", response_model=RespuestaSalida)
async def preguntar_endpoint(
    datos: PreguntaEntrada,
    sesion: Session = Depends(obtener_sesion),
    cuenta: Cuenta = Depends(cuenta_autenticada),
) -> RespuestaSalida:
    proyecto = cuenta.proyecto
    # "Guárdala" con una orden o ficha de producto esperando: regla fija, sin el modelo.
    if (
        datos.producto_llenado_pendiente
        and (datos.pantalla_actual == "inventario" or not datos.orden_llenada_pendiente)
        and borrador.pide_guardar(datos.mensaje)
    ):
        return RespuestaSalida(
            respuesta=borrador.CONFIRMA_PRODUCTO_TU,
            acciones=[resaltar_ahora("inventario.nuevo-guardar")],
            pedir_confirmacion=True,
            id_respuesta=str(uuid4()),
            modelo="regla",
        )
    if datos.orden_llenada_pendiente and borrador.pide_guardar(datos.mensaje):
        return RespuestaSalida(
            respuesta=borrador.CONFIRMA_TU,
            acciones=[resaltar_ahora("ventas.borrador-guardar")],
            pedir_confirmacion=True,
            id_respuesta=str(uuid4()),
            modelo="regla",
        )
    pendientes_reg = _pendientes_de_regularizar(sesion, cuenta.puede("gestor"))
    if regularizacion.pide_regularizar(datos.mensaje):
        texto_reg, acciones_reg = regularizacion.construir_resumen_voz(
            pendientes_reg, cuenta.puede("gestor")
        )
        return RespuestaSalida(
            respuesta=texto_reg,
            acciones=solo_las_del_rol(acciones_reg, cuenta.rol),
            id_respuesta=str(uuid4()),
            modelo="regla",
        )
    # El Asistente responde con el mismo resumen que ve el operador: no inventa cifras
    resumen = _resumen_del_proyecto(sesion, ve_resultados=cuenta.puede("dueno"))
    resumen["rol_del_operador"] = seguridad.NOMBRE_ROL[cuenta.rol]
    if pendientes_reg:
        resumen["pendientes_regularizar"] = pendientes_reg
    if datos.pantalla_actual:
        resumen["pantalla_actual"] = datos.pantalla_actual
    if datos.orden_llenada_pendiente:
        # Para que no pida productos de nuevo: la orden ya está llenada en Ventas, esperando «Guardar orden»
        resumen["orden_llenada_sin_guardar"] = True
    if datos.producto_llenado_pendiente:
        # La ficha del producto ya está llenada en Inventario, esperando «Guardar producto»
        resumen["producto_llenado_sin_guardar"] = True
    anonimo, alias = seudonimizar_resumen(resumen)
    # Recuerdos (D-26, ADR-052): viajan seudonimizados
    _conocer_todos_los_nombres(sesion, alias)
    lo_que_recuerda = _lo_que_recuerda(sesion)
    if lo_que_recuerda:
        anonimo["lo_que_recuerdas"] = [alias.ocultar_en_texto(texto) for texto in lo_que_recuerda]
    contexto = json.dumps(anonimo, ensure_ascii=False)
    pregunta = alias.ocultar_en_texto(datos.mensaje)
    historial = [(turno.rol, alias.ocultar_en_texto(turno.texto)) for turno in datos.historial]

    try:
        respuesta = await preguntar(pregunta, contexto, historial)
    except AsistenteNoDisponible as error:
        raise HTTPException(status_code=503, detail=str(error)) from error

    id_respuesta = str(uuid4())
    # Solo si está activado (ADR-038), y solo con texto seudonimizado
    registro.guardar_intercambio(
        proyecto,
        id_respuesta,
        mensajes_enviados=armar_mensajes(pregunta, contexto, historial),
        respuesta_del_modelo=respuesta.texto,
        modelo=respuesta.modelo,
    )
    # Orden llenada (ADR-049): solo si el operador pidió registrar (ahora, o en su mensaje anterior:
    # "regístrala por mí"), o si acaba de responder a "Dime qué productos lleva…"
    del_operador = [t.texto for t in datos.historial if t.rol == "operador"]
    ultimo_asistente = next(
        (t.texto for t in reversed(datos.historial) if t.rol == "asistente"), ""
    )
    asistente_pidio_productos = bool(
        borrador.ASISTENTE_PIDIO_PRODUCTOS.search(ultimo_asistente)
    ) and not borrador.es_pregunta(datos.mensaje)
    pide_producto = formularios.pide_crear_producto(datos.mensaje) or (
        bool(formularios.ASISTENTE_PIDIO_DATOS_PRODUCTO.search(ultimo_asistente))
        and not borrador.es_pregunta(datos.mensaje)
    )
    lo_pidio = pide_ir_o_hacer(datos.mensaje) or bool(del_operador and pide_ir_o_hacer(del_operador[-1]))
    acepta_borrador = (
        (
            lo_pidio
            or (
                (bool(borrador.LLEVA.search(datos.mensaje)) or asistente_pidio_productos)
                and not borrador.es_pregunta(datos.mensaje)
            )
        )
        and not borrador.no_es_venta(datos.mensaje)
        and not pide_producto
    )
    items = []
    if respuesta.borrador and acepta_borrador:
        dicho = " ".join([datos.mensaje, *del_operador])
        items = [
            {**item, "nombre": alias.reidentificar(item["nombre"])}
            for item in borrador.validar(respuesta.borrador, dicho)
        ]
        # "Medio kilo" que el modelo escribió como 1: manda lo que dijo el operador. Con una orden
        # ya llenada esperando, solo lo de ahora: el "medio kilo" de esa orden no pasa a la nueva
        antes = [] if datos.orden_llenada_pendiente else list(reversed(del_operador))
        items = borrador.corregir_cantidad(items, [datos.mensaje, *antes])
    # Pago de fiado, gasto, merma o producto llenados (D-28): mismas reglas que la orden de venta
    formulario = None
    if respuesta.formulario and (
        lo_pidio or (respuesta.formulario.get("tipo") == "producto" and pide_producto)
    ):
        dicho = " ".join([datos.mensaje, *del_operador])
        formulario = formularios.validar(respuesta.formulario, dicho)
        if formulario.get("cliente"):
            formulario = {**formulario, "cliente": alias.reidentificar(formulario["cliente"])}
    # Recuerdos (D-26): solo si el operador pidió recordar algo o contó algo que dura. Se guardan
    # con los nombres reales; si hay que repensar la lista, el modelo la ve seudonimizada
    recordado: list[RecuerdoAnotado] = []
    if respuesta.recuerdos and memoria.pide_recordar(datos.mensaje):

        async def repensar(lista: list[str]) -> list[str]:
            consolidados = await consolidar_recuerdos([alias.ocultar_en_texto(t) for t in lista])
            return [alias.reidentificar(t) for t in consolidados]

        try:
            anotados = await recuerdos.guardar(
                proyecto, [alias.reidentificar(hecho) for hecho in respuesta.recuerdos], repensar
            )
            recordado = [RecuerdoAnotado(uuid=uuid, texto=texto) for uuid, texto in anotados]
        except Exception:  # noqa: BLE001 — no poder anotar no debe quitarle la respuesta al operador
            registro_de_errores.exception("No se pudo guardar lo que el Asistente debía recordar")
    texto = alias.reidentificar(respuesta.texto)
    para = borrador.nombre_de_orden(alias.reidentificar(respuesta.para or ""))
    if items:
        items, para = borrador.limpiar_cliente_de_items(items, para)
        if not para:
            extraido = borrador.extraer_cliente(datos.mensaje)
            if extraido:
                para = borrador.nombre_de_orden(alias.reidentificar(extraido))
    acciones = respuesta.acciones
    # Red de seguridad: si el modelo (o la salida ya reidentificada) afirmó haber guardado,
    # nunca llega al operador; con orden pendiente, señala «Guardar orden».
    if borrador.afirma_que_guardo(texto) or (
        respuesta.modelo == MODELO_VERIFICADOR and texto == borrador.NO_GUARDO_YO
    ):
        if (
            datos.producto_llenado_pendiente
            and (datos.pantalla_actual == "inventario" or not datos.orden_llenada_pendiente)
            and not formulario
        ):
            texto = borrador.NO_LO_GUARDE_PRODUCTO_PENDIENTE
            acciones = [resaltar_ahora("inventario.nuevo-guardar")]
        elif datos.orden_llenada_pendiente and not items:
            texto = borrador.NO_LA_GUARDE_PENDIENTE
            acciones = [resaltar_ahora("ventas.borrador-guardar")]
        else:
            texto = borrador.NO_GUARDO_YO
    # Red de seguridad: pidió una venta, dijo el producto y ningún modelo lo escribió en VENTA
    if acepta_borrador and not items and not formulario:
        # Con una orden ya llenada esperando, solo cuenta lo de ahora: no se rehace la anterior
        anteriores = [] if datos.orden_llenada_pendiente else list(reversed(del_operador))
        dicho_reciente_primero = [datos.mensaje, *anteriores]
        items, para = borrador.desde_lo_dicho(dicho_reciente_primero, _nombres_de_productos(sesion))
        if items:
            texto = TEXTO_SI_SOLO_HUBO_BORRADOR
    # Red de seguridad: pidió crear un producto y ningún modelo trajo PRODUCTO:
    if pide_producto and not items and not formulario and not borrador.es_pregunta(datos.mensaje):
        candidato = formularios.producto_desde_lo_dicho([datos.mensaje])
        if candidato:
            formulario = candidato
            texto = TEXTO_SI_SOLO_HUBO_PRODUCTO
    # Nunca formato interno a la vista, ni «toca Nueva orden y agrega…» con la orden ya llenada
    texto = borrador.sin_formato_interno(
        texto, con_orden_llenada=bool(items), si_queda_vacio=TEXTO_SI_SOLO_HUBO_BORRADOR if items else texto
    )
    # Nunca "revisa la orden" si no hay orden llenada: el operador la buscaría y no estaría
    sin_orden_a_la_vista = (
        not items
        and not formulario
        and not datos.orden_llenada_pendiente
        and not datos.producto_llenado_pendiente
    )
    if sin_orden_a_la_vista and borrador.HABLA_DE_UNA_ORDEN_LLENADA.search(texto):
        texto = borrador.PEDIR_PRODUCTOS
    return RespuestaSalida(
        respuesta=texto,
        acciones=marcar_automatica(
            datos.mensaje,
            solo_las_del_rol(
                accion_por_tema(datos.mensaje, corregir_destino(datos.mensaje, acciones)), cuenta.rol
            ),
        ),
        borrador=(
            {"items": items, "para": para}
            if items
            else None
        ),
        formulario=formulario,
        recordado=recordado,
        id_respuesta=id_respuesta,
        modelo=respuesta.modelo,
    )


@router.post("/valoracion", status_code=status.HTTP_204_NO_CONTENT)
def valorar(datos: ValoracionEntrada, proyecto: str = Depends(proyecto_autenticado)) -> None:
    """ "Me sirvió" / "No me sirvió". Señal para elegir ejemplos de fine-tuning."""
    registro.valorar(proyecto, datos.id_respuesta, datos.util)


# ---------------------------------------------------------------- memoria (D-26, ADR-052)


@router.get("/memoria", response_model=list[RecuerdoSalida])
def lo_que_recuerda(sesion: Session = Depends(obtener_sesion)) -> list[RecuerdoSalida]:
    """Lo que el Asistente recuerda de este negocio, del más nuevo al más viejo."""
    return [
        RecuerdoSalida(uuid=r.uuid, texto=r.texto, creado_en=r.creado_en)
        for r in reversed(recuerdos.todos(sesion))
    ]


@router.delete("/memoria/{uuid}", status_code=status.HTTP_204_NO_CONTENT)
def olvidar(uuid: str, sesion: Session = Depends(obtener_sesion_escritura)) -> None:
    """Olvida un recuerdo (idempotente: olvidarlo dos veces no da error)."""
    recuerdos.olvidar(sesion, uuid)


@router.delete("/memoria", status_code=status.HTTP_204_NO_CONTENT)
def olvidar_todo(sesion: Session = Depends(obtener_sesion_escritura)) -> None:
    """Olvida todo lo que el Asistente recuerda de este negocio."""
    recuerdos.olvidar_todo(sesion)


# ---------------------------------------------------------------- llave (D-14)

EQUIPO_LOCAL = {"127.0.0.1", "::1"}
_SOLO_DESDE_EL_EQUIPO = "La llave solo se cambia desde la computadora del programa."


def _estado(request: Request) -> EstadoAsistente:
    ajustes = configuracion.leer()
    return EstadoAsistente(
        listo=ajustes.lista,
        puede_guardar_llave=_se_puede_guardar(ajustes.proveedor, request),
        llave_guardada=llave_local.guardada(),
        voz_local=voz.disponible(),
    )


@router.post("/hablar", response_class=Response)
async def hablar(
    datos: HablarEntrada,
    _: Cuenta = Depends(cuenta_autenticada),
) -> Response:
    """Devuelve audio WAV con Piper (proceso aparte) si está configurado en el puesto."""
    try:
        audio = await asyncio.to_thread(voz.sintetizar, datos.texto)
    except voz.VozNoDisponible as error:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)) from error
    return Response(content=audio, media_type="audio/wav")


def _se_puede_guardar(proveedor: str, request: Request) -> bool:
    """Solo la app de escritorio, desde la misma computadora.

    En la nube la llave es configuración del servidor, y el PIN de demo es público:
    nadie debe poder reemplazarla desde otro dispositivo de la red.
    """
    origen = request.client.host if request.client else ""
    return (
        seguridad.ENTORNO == "local"
        and proveedor == "nvidia"
        and llave_local.disponible()
        and origen in EQUIPO_LOCAL
    )


@router.get("/estado", response_model=EstadoAsistente)
def estado_del_asistente(
    request: Request, _proyecto: str = Depends(proyecto_autenticado)
) -> EstadoAsistente:
    """Si el Asistente puede responder, para saber si hay que pedir la llave."""
    return _estado(request)


@router.post("/llave", response_model=EstadoAsistente, dependencies=[Depends(solo_dueno)])
async def guardar_llave(
    datos: LlaveEntrada, request: Request, _proyecto: str = Depends(proyecto_autenticado)
) -> EstadoAsistente:
    """Guarda la llave cifrada en este dispositivo. No queda en ninguna respuesta ni registro."""
    ajustes = configuracion.leer()
    if not _se_puede_guardar(ajustes.proveedor, request):
        raise HTTPException(status_code=403, detail=_SOLO_DESDE_EL_EQUIPO)
    llave = datos.llave.strip()
    largo_valido = llave_local.LARGO_MINIMO <= len(llave) <= llave_local.LARGO_MAXIMO
    if not largo_valido or any(c.isspace() for c in llave):
        raise HTTPException(status_code=400, detail="No parece una llave. Cópiala completa, sin espacios.")
    modelo = ajustes.modelos[0] if ajustes.modelos else ""
    if await llave_local.rechazada_por_el_proveedor(llave, ajustes.url_base, modelo):
        raise HTTPException(status_code=400, detail="NVIDIA no aceptó esa llave. Revisa que esté completa.")
    llave_local.guardar(llave)
    return _estado(request)


@router.delete("/llave", response_model=EstadoAsistente, dependencies=[Depends(solo_dueno)])
def quitar_llave(request: Request, _proyecto: str = Depends(proyecto_autenticado)) -> EstadoAsistente:
    """Olvida la llave guardada en este dispositivo."""
    if not _se_puede_guardar(configuracion.leer().proveedor, request):
        raise HTTPException(status_code=403, detail=_SOLO_DESDE_EL_EQUIPO)
    llave_local.borrar()
    return _estado(request)
