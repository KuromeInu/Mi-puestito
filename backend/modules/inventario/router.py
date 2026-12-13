"""Router del módulo Inventario (Fase 2 del producto, ADR-031).

Permisos (ADR-059, ADR-066): todos los roles CONSULTAN (quien vende necesita
ver cuánto hay); registrar productos, conteos, ingresos, salidas sin venta,
traslados y estantes es de gestor o dueño; crear puestos y decidir si venden o
almacenan es solo del dueño.

Importar este router suscribe Inventario a los eventos de Ventas: desde ese
momento cada item vendido con `producto_uuid` descuenta stock. Si este
módulo no carga, Ventas sigue funcionando igual (sin descontar).
"""

from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

import eventos
from database import obtener_sesion, obtener_sesion_escritura, sesion_escritura_para
from fechas import dia_peruano
from seguridad import Cuenta, cuenta_autenticada, proyecto_autenticado, solo_gestor

from . import catalogo_web, servicio
from .models import MovimientoInventario, NivelUbicacion, Producto, Traslado, Ubicacion
from .schemas import (
    AjusteEntrada,
    AjusteSalida,
    CompletarPendienteEntrada,
    Descuadre,
    IngresoEntrada,
    ItemTrasladoSalida,
    KardexFilaSalida,
    LoteStock,
    MermaEntrada,
    MovimientoSalida,
    PendienteInventariarSalida,
    ProductoCambios,
    ProductoConEstado,
    ProductoEntrada,
    ProductoSalida,
    ProductoWebSalida,
    StockEnPuesto,
    SugerenciaNegativoSalida,
    TrasladoEntrada,
    TrasladoSalida,
    UbicacionCambios,
    UbicacionEntrada,
    UbicacionSalida,
)

router = APIRouter(prefix="/api/inventario", tags=["inventario"])

eventos.suscribir("venta.item_registrado", "inventario.descontar", servicio.al_vender_item)
eventos.suscribir("venta.item_anulado", "inventario.devolver", servicio.al_anular_item)
eventos.suscribir("compra.item_recibido", "inventario.ingresar", servicio.al_recibir_compra)


def _http(error: servicio.ErrorDeInventario) -> HTTPException:
    return HTTPException(status_code=error.codigo, detail=error.mensaje)


# Con cuánta anticipación se avisa que algo vence (D-22): una semana alcanza para venderlo o rematarlo
DIAS_AVISO_VENCE = 7


def _puestos(sesion: Session) -> dict[int, Ubicacion]:
    return {
        u.id: u for u in sesion.scalars(select(Ubicacion).where(Ubicacion.nivel == NivelUbicacion.PUESTO))
    }


def _con_estados(sesion: Session, productos: list[Producto]) -> list[ProductoConEstado]:
    ids = [p.id for p in productos]
    por_producto = servicio.stock_por_puesto(sesion, ids)
    lotes_mapa = servicio.lotes_por_producto(sesion, ids)
    puestos = _puestos(sesion)
    return [
        _con_estado(p, por_producto.get(p.id, {}), puestos, lotes_mapa.get(p.id, []))
        for p in productos
    ]


def _uno(sesion: Session, producto: Producto) -> ProductoConEstado:
    return _con_estados(sesion, [producto])[0]


def _con_estado(
    producto: Producto,
    por_puesto: dict[int, Decimal] | None = None,
    puestos: dict[int, Ubicacion] | None = None,
    lotes: list[dict] | None = None,
) -> ProductoConEstado:
    hoy = dia_peruano()
    queda = producto.stock_actual > 0
    vence = producto.vence_el
    return ProductoConEstado(
        **ProductoSalida.model_validate(producto).model_dump(),
        bajo_minimo=producto.stock_minimo is not None and producto.stock_actual <= producto.stock_minimo,
        descuadre=producto.stock_actual < 0,
        vencido=bool(queda and vence is not None and vence < hoy),
        vence_pronto=bool(queda and vence is not None and vence <= hoy + timedelta(days=DIAS_AVISO_VENCE)),
        stock_por_puesto=[
            StockEnPuesto(
                puesto_uuid=puestos[pid].uuid,
                corto=puestos[pid].corto,
                nombre=puestos[pid].nombre,
                stock=cantidad,
            )
            for pid, cantidad in sorted((por_puesto or {}).items())
            if cantidad and puestos and pid in puestos
        ],
        lotes=[LoteStock(**lote) for lote in (lotes or [])],
    )


@router.get("/productos", response_model=list[ProductoConEstado])
def listar_productos(
    sesion: Session = Depends(obtener_sesion),
    buscar: str | None = Query(None, max_length=60),
    solo_bajo_minimo: bool = False,
    por_vencer: bool = False,
    limite: int = Query(100, ge=1, le=500),
    desde: int = Query(0, ge=0),
    cuenta: Cuenta = Depends(cuenta_autenticada),
):
    consulta = select(Producto).order_by(Producto.nombre).offset(desde).limit(limite)
    if buscar:
        # Por nombre o por código de barras: un lector USB o Bluetooth "escribe" el código (D-22)
        texto = buscar.strip()
        consulta = consulta.where(or_(Producto.nombre.ilike(f"%{texto}%"), Producto.codigo_barras == texto))
    if por_vencer:
        consulta = consulta.where(
            Producto.vence_el.is_not(None),
            Producto.vence_el <= dia_peruano() + timedelta(days=DIAS_AVISO_VENCE),
            Producto.stock_actual > 0,
        )
    if solo_bajo_minimo:
        consulta = consulta.where(
            Producto.stock_minimo.is_not(None), Producto.stock_actual <= Producto.stock_minimo
        )
    productos = _con_estados(sesion, list(sesion.scalars(consulta).all()))
    if not cuenta.puede("gestor"):
        # Quien solo vende ve precio y stock, no el costo: costo y precio juntos dan el margen (ADR-059)
        for producto in productos:
            producto.costo_ultimo = None
    return productos


@router.get("/codigo/{codigo}", response_model=ProductoWebSalida)
def buscar_codigo_web(codigo: str, _cuenta: Cuenta = Depends(cuenta_autenticada)):
    """Sugiere nombre y foto desde catálogo público web; si falla o no hay red, devuelve encontrado=False."""
    return catalogo_web.buscar_por_codigo_web(codigo)


@router.post("/productos", response_model=ProductoConEstado, status_code=status.HTTP_201_CREATED)
def crear_producto(
    datos: ProductoEntrada,
    respuesta: Response,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(solo_gestor),
):
    try:
        producto, creado = servicio.crear_producto(sesion, datos, cuenta.usuario)
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error
    if not creado:
        respuesta.status_code = status.HTTP_200_OK
    return _uno(sesion, producto)


@router.patch("/productos/{uuid}", response_model=ProductoConEstado)
def editar_producto(
    uuid: str,
    cambios: ProductoCambios,
    sesion: Session = Depends(obtener_sesion_escritura),
    _cuenta: Cuenta = Depends(solo_gestor),
):
    try:
        return _uno(sesion, servicio.editar_producto(sesion, uuid, cambios))
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error


@router.get("/productos/{uuid}/movimientos", response_model=list[MovimientoSalida])
def movimientos_de(
    uuid: str,
    sesion: Session = Depends(obtener_sesion),
    limite: int = Query(50, ge=1, le=200),
    desde: int = Query(0, ge=0),
):
    """Por qué cambió el stock: cada venta, compra y ajuste, del más reciente al más antiguo."""
    try:
        producto = servicio.buscar_producto(sesion, uuid)
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error
    movimientos = sesion.scalars(
        select(MovimientoInventario)
        .where(MovimientoInventario.producto_id == producto.id)
        .order_by(MovimientoInventario.creado_en.desc(), MovimientoInventario.id.desc())
        .offset(desde)
        .limit(limite)
    ).all()
    return [
        MovimientoSalida(
            delta=m.delta, motivo=m.motivo, origen_tipo=m.origen_tipo, nota=m.nota, causa=m.causa,
            vence_el=m.vence_el, ubicacion=m.ubicacion.corto if m.ubicacion else None,
            registrado_por=m.registrado_por, creado_en=m.creado_en,
        )
        for m in movimientos
    ]


@router.get("/kardex", response_model=list[KardexFilaSalida])
def kardex_diario(
    sesion: Session = Depends(obtener_sesion),
    dia: date | None = None,
    ubicacion_uuid: str | None = None,
    producto_uuid: str | None = None,
    limite: int = Query(200, ge=1, le=500),
    _cuenta: Cuenta = Depends(cuenta_autenticada),
):
    """Kardex diario con fecha, hora, stand, operario y datos desde tablas de dimensión."""
    try:
        return servicio.kardex_diario(
            sesion,
            dia or dia_peruano(),
            ubicacion_uuid=ubicacion_uuid,
            producto_uuid=producto_uuid,
            limite=limite,
        )
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error


@router.post("/ajustes", response_model=AjusteSalida)
def ajustar(
    datos: AjusteEntrada,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(solo_gestor),
):
    """Conteo físico en un puesto: deja su stock en lo contado y registra la diferencia."""
    try:
        producto, diferencia = servicio.ajustar_por_conteo(sesion, datos, cuenta.usuario)
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error
    return AjusteSalida(producto=producto, diferencia=diferencia)


@router.post("/mermas", response_model=ProductoConEstado)
def registrar_merma(
    datos: MermaEntrada,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(solo_gestor),
):
    """Salida sin venta (D-64): vencido, dañado, regalado, consumo de la casa, pérdida."""
    try:
        return _uno(sesion, servicio.registrar_merma(sesion, datos, cuenta.usuario))
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error


@router.post("/ingresos", response_model=ProductoConEstado)
def registrar_ingreso(
    datos: IngresoEntrada,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(solo_gestor),
):
    """Entrada sin compra (D-63): bonificación, devolución de un cliente, stock inicial."""
    try:
        return _uno(sesion, servicio.registrar_ingreso(sesion, datos, cuenta.usuario))
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error


# ---------------------------------------------------------------- traslados

def _traslado_salida(traslado: Traslado, avisos: list[str] | None = None) -> TrasladoSalida:
    return TrasladoSalida(
        uuid=traslado.uuid,
        origen_uuid=traslado.origen.uuid, origen=traslado.origen.nombre,
        destino_uuid=traslado.destino.uuid, destino=traslado.destino.nombre,
        nota=traslado.nota, registrado_por=traslado.registrado_por, creado_en=traslado.creado_en,
        items=[
            ItemTrasladoSalida(
                uuid=i.uuid,
                producto_uuid=i.producto.uuid,
                nombre_producto=i.producto.nombre,
                cantidad=i.cantidad,
            )
            for i in traslado.items
        ],
        avisos=avisos or [],
    )


@router.post("/traslados", response_model=TrasladoSalida, status_code=status.HTTP_201_CREATED)
def registrar_traslado(
    datos: TrasladoEntrada,
    respuesta: Response,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(solo_gestor),
):
    """Mercadería que ya pasó de un puesto (o estante) a otro (D-57). Reenviar no la duplica (200)."""
    try:
        traslado, avisos = servicio.registrar_traslado(sesion, datos, cuenta.usuario)
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error
    if avisos is None:
        respuesta.status_code = status.HTTP_200_OK
    return _traslado_salida(traslado, avisos)


@router.get("/traslados", response_model=list[TrasladoSalida])
def listar_traslados(
    sesion: Session = Depends(obtener_sesion),
    limite: int = Query(30, ge=1, le=200),
    desde: int = Query(0, ge=0),
):
    consulta = (
        select(Traslado).order_by(Traslado.creado_en.desc(), Traslado.id.desc()).offset(desde).limit(limite)
    )
    return [_traslado_salida(t) for t in sesion.scalars(consulta).all()]


# ---------------------------------------------------------------- puestos y estantes

def _ubicacion_salida(u: Ubicacion) -> UbicacionSalida:
    return UbicacionSalida(
        uuid=u.uuid, codigo=u.codigo, corto=u.corto, nombre=u.nombre, nivel=u.nivel,
        padre_uuid=u.padre.uuid if u.padre else None, puesto_uuid=servicio.uuid_del_puesto(u),
        vende=u.vende, almacena=u.almacena, activa=u.activa,
    )


@router.get("/ubicaciones", response_model=list[UbicacionSalida])
def listar_ubicaciones(
    sesion: Session = Depends(obtener_sesion),
    proyecto: str = Depends(proyecto_autenticado),
    incluir_inactivas: bool = False,
):
    """Puestos y estantes. Si el negocio no tenía ninguno, aparece el "Puesto 1".

    Es una lectura (cada celular la pide al abrir la Caja): solo toma el candado de escritura
    la vez que falta el Puesto 1."""
    if sesion.scalar(select(Ubicacion.id).limit(1)) is None:
        with sesion_escritura_para(proyecto) as escritura:
            servicio.puesto_principal(escritura)
            escritura.commit()
        # La lectura de arriba abrió su transacción (BEGIN) y SQLite le congela lo que veía:
        # sin cerrarla, esta primera respuesta llegaría vacía aunque el Puesto 1 ya exista
        sesion.rollback()
    consulta = select(Ubicacion).order_by(Ubicacion.id)
    if not incluir_inactivas:
        consulta = consulta.where(Ubicacion.activa.is_(True))
    return [_ubicacion_salida(u) for u in sesion.scalars(consulta).all()]


@router.get("/ubicaciones/codigo/{codigo}", response_model=UbicacionSalida)
def ubicacion_por_codigo(codigo: str, sesion: Session = Depends(obtener_sesion)):
    """Lo que dice un QR de estante o de puesto ("MP-UB-0003")."""
    ubicacion = sesion.scalar(select(Ubicacion).where(Ubicacion.codigo == codigo.strip().upper()))
    if ubicacion is None:
        raise HTTPException(status_code=404, detail="Ese código no es de ningún puesto ni estante.")
    return _ubicacion_salida(ubicacion)


@router.post("/ubicaciones", response_model=UbicacionSalida, status_code=status.HTTP_201_CREATED)
def crear_ubicacion(
    datos: UbicacionEntrada,
    respuesta: Response,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(solo_gestor),
):
    if datos.nivel == NivelUbicacion.PUESTO and not cuenta.puede("dueno"):
        raise HTTPException(status_code=403, detail="Solo el dueño puede abrir un puesto nuevo.")
    try:
        ubicacion, creada = servicio.crear_ubicacion(sesion, datos)
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error
    if not creada:
        respuesta.status_code = status.HTTP_200_OK
    return _ubicacion_salida(ubicacion)


@router.patch("/ubicaciones/{uuid}", response_model=UbicacionSalida)
def editar_ubicacion(
    uuid: str,
    cambios: UbicacionCambios,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(solo_gestor),
):
    try:
        ubicacion = servicio.buscar_ubicacion(sesion, uuid)
        if ubicacion.nivel == NivelUbicacion.PUESTO and not cuenta.puede("dueno") and (
            cambios.vende is not None or cambios.almacena is not None or cambios.activa is not None
        ):
            raise HTTPException(status_code=403, detail="Solo el dueño decide qué hace cada puesto.")
        return _ubicacion_salida(servicio.editar_ubicacion(sesion, uuid, cambios))
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error


@router.get("/descuadres", response_model=list[ProductoConEstado])
def descuadres(sesion: Session = Depends(obtener_sesion)):
    """Productos con stock negativo: se vendió más de lo registrado. Toca contar."""
    consulta = select(Producto).where(Producto.stock_actual < 0).order_by(Producto.nombre)
    return _con_estados(sesion, list(sesion.scalars(consulta).all()))


@router.get("/pendientes", response_model=list[PendienteInventariarSalida])
def listar_pendientes(
    sesion: Session = Depends(obtener_sesion),
    _cuenta: Cuenta = Depends(cuenta_autenticada),
):
    """Mercadería recibida en Compras que falta ubicar o inventariar en un stand."""
    return servicio.listar_pendientes_inventariar(sesion)


@router.post("/pendientes/{uuid}/completar", response_model=ProductoConEstado)
def completar_pendiente(
    uuid: str,
    datos: CompletarPendienteEntrada,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(solo_gestor),
):
    """Regulariza un pendiente de inventariar, sumando cantidad + regalo opcional al stand."""
    try:
        return _uno(
            sesion, servicio.completar_pendiente_inventariar(sesion, uuid, datos, cuenta.usuario)
        )
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error


@router.post("/pendientes/{uuid}/descartar", status_code=status.HTTP_204_NO_CONTENT)
def descartar_pendiente(
    uuid: str,
    sesion: Session = Depends(obtener_sesion_escritura),
    _cuenta: Cuenta = Depends(solo_gestor),
):
    """Descarta un pendiente si no se va a controlar su stock en inventario."""
    try:
        servicio.descartar_pendiente_inventariar(sesion, uuid)
    except servicio.ErrorDeInventario as error:
        raise _http(error) from error


@router.get("/sugerencias-negativos", response_model=list[SugerenciaNegativoSalida])
def sugerencias_negativos(
    sesion: Session = Depends(obtener_sesion),
    _cuenta: Cuenta = Depends(cuenta_autenticada),
):
    """Sugiere asociar productos en negativo con recepciones o pedidos cercanos del proveedor."""
    return servicio.sugerencias_negativos(sesion)


@router.get("/conciliacion", response_model=list[Descuadre])
def conciliacion(sesion: Session = Depends(obtener_sesion)):
    """Control interno: debe estar SIEMPRE vacío (stock = Σ movimientos)."""
    return [
        Descuadre(producto=p, stock_segun_movimientos=calculado)
        for p, calculado in servicio.conciliar(sesion)
    ]
