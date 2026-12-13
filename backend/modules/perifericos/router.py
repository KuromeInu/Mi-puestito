"""Equipos conectados al servidor del puesto: balanza e impresoras (ADR-057, ADR-062).

Módulo opcional: si falta, si no hay equipos o si un equipo no responde, la venta sigue
igual (el peso se escribe a mano, el ticket no sale). Lee Ventas e Inventario sin
depender de ellos: si no están, la parte que los usa responde 503.
"""

from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

import red
from database import obtener_sesion
from fechas import ZONA_PERU
from proyectos import PROYECTOS
from seguridad import Cuenta, cuenta_autenticada, solo_dueno, solo_gestor

from . import balanza, config, escpos, transporte, tspl
from .schemas import (
    EstadoEquipo,
    EstadoPerifericos,
    EtiquetasEntrada,
    ImpresionSalida,
    PesoSalida,
    RenglonSalida,
    TicketEntrada,
    TicketSalida,
)

router = APIRouter(
    prefix="/api/perifericos", tags=["perifericos"], dependencies=[Depends(cuenta_autenticada)]
)

FORMA_DE_PAGO = {"efectivo": "Efectivo", "yape_plin": "Yape / Plin"}


def _sin_equipo(error: Exception) -> HTTPException:
    return HTTPException(status_code=503, detail=str(error))


def impresion_permitida(cuenta: Cuenta = Depends(cuenta_autenticada)) -> Cuenta:
    """En la red del puesto, la práctica no imprime.

    Las cuentas de práctica tienen un PIN público (0000): cualquiera en el Wi-Fi podría
    entrar y gastar el papel de la impresora real. En una sola PC (modo local) sí se
    imprime para practicar.
    """
    negocio = PROYECTOS.get(cuenta.proyecto)
    if red.es_red_del_puesto() and (negocio is None or not negocio.es_real):
        raise HTTPException(
            status_code=403,
            detail=(
                "En la práctica no se imprime en la impresora del puesto. "
                "Entra con tu cuenta del negocio."
            ),
        )
    return cuenta


@router.get("/estado", response_model=EstadoPerifericos)
def estado() -> EstadoPerifericos:
    datos, error = config.cargar()
    return EstadoPerifericos(
        balanza=EstadoEquipo(conectada=datos.balanza.tipo != "ninguna", tipo=datos.balanza.tipo),
        impresora_tickets=EstadoEquipo(
            conectada=datos.impresora_tickets.tipo != "ninguna", tipo=datos.impresora_tickets.tipo
        ),
        impresora_etiquetas=EstadoEquipo(
            conectada=datos.impresora_etiquetas.tipo != "ninguna", tipo=datos.impresora_etiquetas.tipo
        ),
        error_de_configuracion=error,
    )


@router.get("/balanza/peso", response_model=PesoSalida)
def peso() -> PesoSalida:
    """El peso que marca la balanza ahora. Es una sugerencia: la vendedora lo confirma."""
    datos, _ = config.cargar()
    try:
        lectura = balanza.leer(datos.balanza)
    except balanza.SinBalanza as error:
        raise _sin_equipo(error) from error
    return PesoSalida(kilos=lectura.kilos, estable=lectura.estable)


def _datos_del_ticket(sesion: Session, venta_uuid: str, negocio: str) -> escpos.DatosTicket:
    try:
        from modules.ventas.models import EstadoVenta, Venta
    except ImportError as error:  # sin Ventas no hay ticket
        raise HTTPException(status_code=503, detail="Ventas no está disponible.") from error
    venta = sesion.scalar(select(Venta).where(Venta.uuid == venta_uuid))
    if venta is None:
        # Puede estar todavía en la cola del celular: se imprime cuando llegue
        raise HTTPException(
            status_code=404, detail="Esa venta todavía no llegó al puesto. Intenta en un momento."
        )
    if venta.estado == EstadoVenta.ABIERTA:
        raise HTTPException(
            status_code=409, detail="La venta sigue abierta: cóbrala o fíala antes de imprimir."
        )
    lineas = [
        escpos.LineaTicket(
            descripcion=f"{i.nombre_producto} {i.cantidad}".strip() if i.cantidad else i.nombre_producto,
            monto=i.monto,
        )
        for i in venta.items
    ] or [escpos.LineaTicket(descripcion="Venta", monto=venta.monto_total)]
    forma = "Fiado" if venta.estado == EstadoVenta.FIADA else FORMA_DE_PAGO.get(
        venta.metodo_pago.value if venta.metodo_pago else "", "—"
    )
    return escpos.DatosTicket(
        negocio=negocio,
        numero=venta.uuid[:8].upper(),
        momento=(venta.cerrada_en or venta.abierta_en).astimezone(ZONA_PERU),
        lineas=lineas,
        total=Decimal(venta.monto_total),
        forma_de_pago=forma,
        cliente=venta.cliente.nombre if venta.cliente else None,
        puesto=_nombre_del_puesto(sesion, venta.puesto_uuid),
    )


def _nombre_del_puesto(sesion: Session, puesto_uuid: str | None) -> str | None:
    if not puesto_uuid:
        return None
    try:
        from modules.inventario.models import Ubicacion
    except ImportError:
        return None
    return sesion.scalar(select(Ubicacion.nombre).where(Ubicacion.uuid == puesto_uuid))


@router.post(
    "/tickets/{venta_uuid}", response_model=ImpresionSalida, dependencies=[Depends(impresion_permitida)]
)
def imprimir_ticket(
    venta_uuid: str, sesion: Session = Depends(obtener_sesion), cuenta: Cuenta = Depends(cuenta_autenticada)
) -> ImpresionSalida:
    """Ticket de una venta cobrada o fiada. Volver a llamarlo lo reimprime."""
    datos, _ = config.cargar()
    texto = datos.texto_ticket(cuenta.proyecto)
    venta = _datos_del_ticket(sesion, venta_uuid, texto.nombre)
    venta.mensaje = texto.mensaje or None
    ancho = datos.ancho_ticket(cuenta.proyecto)
    try:
        if datos.impresora_tickets.tipo == "windows":
            renglones = escpos.renglones_ticket(venta, ancho)
            transporte.enviar_ticket_windows(datos.impresora_tickets, renglones, ancho)
        else:
            ticket = escpos.armar_ticket(venta, ancho)
            transporte.enviar(datos.impresora_tickets, ticket, f"ticket-{venta_uuid[:8]}")
    except transporte.SinImpresora as error:
        raise _sin_equipo(error) from error
    return ImpresionSalida(impreso=True, mensaje="Ticket impreso.")


@router.post("/etiquetas", response_model=ImpresionSalida, dependencies=[Depends(impresion_permitida)])
def imprimir_etiquetas(
    entrada: EtiquetasEntrada,
    sesion: Session = Depends(obtener_sesion),
    cuenta: Cuenta = Depends(solo_gestor),
) -> ImpresionSalida:
    """Etiquetas QR de puestos y estantes en la etiquetadora (D-44)."""
    try:
        from modules.inventario.models import Ubicacion
    except ImportError as error:
        raise HTTPException(status_code=503, detail="Inventario no está disponible.") from error
    lugares = sesion.scalars(select(Ubicacion).where(Ubicacion.uuid.in_(entrada.ubicaciones))).all()
    if not lugares:
        raise HTTPException(status_code=404, detail="No encontramos esos puestos o estantes.")
    etiquetas = [
        tspl.DatosEtiqueta(
            codigo=u.codigo,
            corto=u.corto,
            nombre=f"{u.nombre} ({u.padre.nombre})" if u.padre else u.nombre,
        )
        for u in sorted(lugares, key=lambda u: u.codigo)
    ]
    datos, _ = config.cargar()
    impresora = datos.impresora_etiquetas
    try:
        if impresora.tipo == "windows":
            transporte.enviar_etiquetas_windows(impresora, etiquetas, entrada.copias)
        else:
            transporte.enviar(
                impresora,
                tspl.armar_etiquetas(etiquetas, impresora.ancho_mm, impresora.alto_mm, entrada.copias),
                "etiquetas",
            )
    except transporte.SinImpresora as error:
        raise _sin_equipo(error) from error
    cuantas = len(etiquetas) * entrada.copias
    palabra = "etiqueta enviada" if cuantas == 1 else "etiquetas enviadas"
    return ImpresionSalida(impreso=True, mensaje=f"{cuantas} {palabra}.")


# ---- Equipos y ticket (pantalla del dueño): qué dice el ticket, con vista previa ----


def _venta_de_ejemplo(nombre: str, mensaje: str) -> escpos.DatosTicket:
    """Una venta inventada, solo para ver cómo sale el ticket. No se guarda en ningún lado."""
    return escpos.DatosTicket(
        negocio=nombre,
        numero="EJEMPLO",
        momento=datetime.now(ZONA_PERU),
        lineas=[
            escpos.LineaTicket("Arroz Costeño 0.5 kg", Decimal("2.10")),
            escpos.LineaTicket("Fideos Anita 2", Decimal("9.60")),
        ],
        total=Decimal("11.70"),
        forma_de_pago="Efectivo",
        mensaje=mensaje or None,
    )


def _ticket(nombre: str, mensaje: str, ancho: int, impresora: str) -> TicketSalida:
    return TicketSalida(
        nombre=nombre,
        mensaje=mensaje,
        ancho_mm=ancho,
        columnas=escpos.columnas(ancho),
        impresora=impresora,
        vista_previa=[
            RenglonSalida(texto=r.texto, estilo=r.estilo)
            for r in escpos.renglones_ticket(_venta_de_ejemplo(nombre, mensaje), ancho)
        ],
    )


def _ticket_guardado(datos: config.ConfigPerifericos, proyecto: str) -> TicketSalida:
    texto = datos.texto_ticket(proyecto)
    return _ticket(texto.nombre, texto.mensaje, datos.ancho_ticket(proyecto), datos.impresora_tickets.tipo)


@router.get("/ticket", response_model=TicketSalida)
def ver_ticket(cuenta: Cuenta = Depends(solo_dueno)) -> TicketSalida:
    datos, _ = config.cargar()
    return _ticket_guardado(datos, cuenta.proyecto)


@router.post("/ticket/vista", response_model=TicketSalida, dependencies=[Depends(solo_dueno)])
def ver_sin_guardar(entrada: TicketEntrada) -> TicketSalida:
    """La vista previa mientras escribe: no guarda nada."""
    datos, _ = config.cargar()
    return _ticket(entrada.nombre, entrada.mensaje, entrada.ancho_mm, datos.impresora_tickets.tipo)


@router.patch("/ticket", response_model=TicketSalida, dependencies=[Depends(impresion_permitida)])
def guardar_ticket(entrada: TicketEntrada, cuenta: Cuenta = Depends(solo_dueno)) -> TicketSalida:
    """El texto es de cada negocio; el ancho es de la impresora. En el puesto, la práctica no lo cambia."""
    negocio = PROYECTOS.get(cuenta.proyecto)
    datos = config.guardar_ticket(
        cuenta.proyecto,
        entrada.nombre,
        entrada.mensaje,
        entrada.ancho_mm,
        es_real=negocio is not None and negocio.es_real,
    )
    return _ticket_guardado(datos, cuenta.proyecto)


@router.post(
    "/ticket/prueba",
    response_model=ImpresionSalida,
    dependencies=[Depends(impresion_permitida)],
)
def imprimir_prueba(cuenta: Cuenta = Depends(solo_dueno)) -> ImpresionSalida:
    """El ticket de ejemplo en la impresora: para probarla cuando llega."""
    datos, _ = config.cargar()
    texto = datos.texto_ticket(cuenta.proyecto)
    ejemplo = _venta_de_ejemplo(texto.nombre, texto.mensaje)
    ancho = datos.ancho_ticket(cuenta.proyecto)
    try:
        if datos.impresora_tickets.tipo == "windows":
            renglones = escpos.renglones_ticket(ejemplo, ancho)
            transporte.enviar_ticket_windows(datos.impresora_tickets, renglones, ancho)
        else:
            ticket = escpos.armar_ticket(ejemplo, ancho)
            transporte.enviar(datos.impresora_tickets, ticket, "ticket-prueba")
    except transporte.SinImpresora as error:
        raise _sin_equipo(error) from error
    return ImpresionSalida(impreso=True, mensaje="Ticket de prueba impreso.")
