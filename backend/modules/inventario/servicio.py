"""Reglas de Inventario (ADR-031): todo cambio de stock es un movimiento.

Por puestos (ADR-060): cada movimiento lleva su ubicación. El stock de un
puesto se calcula (Σ delta del puesto y sus estantes); `stock_actual` es el
total. Una venta nunca se bloquea por falta de stock en su puesto: se guarda
y se avisa de dónde traer mercadería.

`registrar_movimiento` es la ÚNICA función que toca `stock_actual`, y lo hace
con un incremento atómico en SQL (`stock_actual = stock_actual + :delta`),
nunca leyendo el valor en Python para escribirlo después: así dos ventas
simultáneas no se pisan aunque la base no fuera SQLite con BEGIN IMMEDIATE.
"""

import re
import unicodedata
from datetime import date, timedelta, timezone
from decimal import Decimal

from sqlalchemy import case, func, select, update
from sqlalchemy.orm import Session, selectinload

import eventos
from fechas import ZONA_PERU, ahora_utc, dia_peruano, momento_de_operacion, rango_utc_del_dia

from .models import (
    CausaIngreso,
    CausaSalida,
    ItemTraslado,
    MotivoMovimiento,
    MovimientoInventario,
    NivelUbicacion,
    PendienteInventariar,
    Producto,
    Traslado,
    Ubicacion,
    Unidad,
)
from .schemas import (
    AjusteEntrada,
    CompletarPendienteEntrada,
    IngresoEntrada,
    KardexFilaSalida,
    MermaEntrada,
    PendienteInventariarSalida,
    ProductoCambios,
    ProductoEntrada,
    SugerenciaNegativoSalida,
    TrasladoEntrada,
    UbicacionCambios,
    UbicacionEntrada,
)


class ErrorDeInventario(Exception):
    def __init__(self, mensaje: str, codigo: int = 409):
        super().__init__(mensaje)
        self.mensaje = mensaje
        self.codigo = codigo


UNIDAD_TEXTO = {Unidad.UNIDAD: "unid.", Unidad.KG: "kg", Unidad.LITRO: "L"}


def cantidad_legible(producto: Producto, cantidad: Decimal) -> str:
    return f"{cantidad.normalize():f} {UNIDAD_TEXTO[producto.unidad]}"


def buscar_producto(sesion: Session, uuid: str) -> Producto:
    producto = sesion.scalar(select(Producto).where(Producto.uuid == uuid))
    if producto is None:
        raise ErrorDeInventario("No encontramos ese producto.", 404)
    return producto


def registrar_movimiento(
    sesion: Session,
    producto: Producto,
    delta: Decimal,
    motivo: MotivoMovimiento,
    origen_tipo: str,
    origen_ref: str,
    nota: str | None = None,
    ocurrido_en=None,
    ubicacion: Ubicacion | None = None,
    causa: str | None = None,
    registrado_por: str | None = None,
    vence_el: date | None = None,
) -> tuple[MovimientoInventario, bool]:
    """Inserta el movimiento y ajusta la caché de stock en la misma transacción.

    Idempotente por (origen_tipo, origen_ref): si ya se aplicó, no hace nada.
    Devuelve (movimiento, fue_nuevo).
    """
    existente = sesion.scalar(
        select(MovimientoInventario).where(
            MovimientoInventario.origen_tipo == origen_tipo,
            MovimientoInventario.origen_ref == origen_ref,
        )
    )
    if existente is not None:
        return existente, False

    if ubicacion is None:
        ubicacion = puesto_principal(sesion)
    movimiento = MovimientoInventario(
        producto_id=producto.id,
        delta=delta,
        motivo=motivo,
        origen_tipo=origen_tipo,
        origen_ref=origen_ref,
        nota=nota,
        ubicacion_id=ubicacion.id,
        causa=causa,
        vence_el=vence_el,
        registrado_por=registrado_por,
        creado_en=momento_de_operacion(ocurrido_en),
    )
    sesion.add(movimiento)
    sesion.flush()  # la restricción única salta aquí si hubo carrera en PostgreSQL
    sesion.execute(
        update(Producto)
        .where(Producto.id == producto.id)
        .values(stock_actual=Producto.stock_actual + delta)
        .execution_options(synchronize_session=False)
    )
    sesion.refresh(producto)
    return movimiento, True


def aviso_si_negativo(producto: Producto) -> list[str]:
    if producto.stock_actual < 0:
        return [
            f"Según el sistema, {producto.nombre} quedó en "
            f"{cantidad_legible(producto, producto.stock_actual)}. "
            "La venta se guardó; cuando puedas, cuenta cuánto hay de verdad."
        ]
    return []


# ---------------------------------------------------------------- puestos y estantes

def puesto_principal(sesion: Session) -> Ubicacion:
    """El primer puesto activo que vende. Si el negocio aún no tiene puestos
    (base recién vaciada), crea el "Puesto 1": nada se queda sin ubicación."""
    puesto = sesion.scalar(
        select(Ubicacion)
        .where(Ubicacion.nivel == NivelUbicacion.PUESTO, Ubicacion.activa.is_(True))
        .order_by(Ubicacion.vende.desc(), Ubicacion.id)
        .limit(1)
    )
    if puesto is None:
        puesto = Ubicacion(
            codigo=_siguiente_codigo(sesion), corto=_siguiente_corto_puesto(sesion), nombre="Puesto 1",
            nivel=NivelUbicacion.PUESTO, vende=True, almacena=True, activa=True,
        )
        sesion.add(puesto)
        sesion.flush()
    return puesto


def puesto_de_recepcion(sesion: Session) -> Ubicacion:
    """Adónde entra una compra si no se dice: el primer puesto que almacena."""
    puesto = sesion.scalar(
        select(Ubicacion)
        .where(
            Ubicacion.nivel == NivelUbicacion.PUESTO,
            Ubicacion.activa.is_(True),
            Ubicacion.almacena.is_(True),
        )
        .order_by(Ubicacion.id)
        .limit(1)
    )
    return puesto or puesto_principal(sesion)


def _siguiente_codigo(sesion: Session) -> str:
    # El código va impreso en el QR: nunca se reutiliza, aunque se desactive
    ultimo = sesion.scalar(select(func.max(Ubicacion.id))) or 0
    codigo = f"MP-UB-{ultimo + 1:04d}"
    while sesion.scalar(select(Ubicacion.id).where(Ubicacion.codigo == codigo)):
        ultimo += 1
        codigo = f"MP-UB-{ultimo + 1:04d}"
    return codigo


def _siguiente_corto_puesto(sesion: Session) -> str:
    cuantos = sesion.scalar(select(func.count()).where(Ubicacion.nivel == NivelUbicacion.PUESTO)) or 0
    return f"P{cuantos + 1}"


def buscar_ubicacion(sesion: Session, uuid: str) -> Ubicacion:
    ubicacion = sesion.scalar(select(Ubicacion).where(Ubicacion.uuid == uuid))
    if ubicacion is None:
        raise ErrorDeInventario("No encontramos ese puesto o estante.", 404)
    return ubicacion


def ubicacion_o_principal(sesion: Session, uuid: str | None) -> Ubicacion:
    """El lugar de un movimiento. Uno desactivado se acepta igual: lo que llega de la cola ya
    ocurrió (una salida anotada sin red antes de que el dueño lo desactivara) y no se rechaza.
    También deja contar o trasladar desde ahí lo que quedó, para dejarlo en cero."""
    if uuid is None:
        return puesto_principal(sesion)
    return buscar_ubicacion(sesion, uuid)


def puesto_de(sesion: Session, ubicacion: Ubicacion) -> Ubicacion:
    return ubicacion.padre if ubicacion.nivel == NivelUbicacion.ESTANTE and ubicacion.padre else ubicacion


def uuid_del_puesto(ubicacion: Ubicacion) -> str:
    es_estante = ubicacion.nivel == NivelUbicacion.ESTANTE and ubicacion.padre is not None
    return ubicacion.padre.uuid if es_estante else ubicacion.uuid


def _hay_otro_puesto_que_vende(sesion: Session, sin: Ubicacion) -> bool:
    return bool(sesion.scalar(
        select(Ubicacion.id).where(
            Ubicacion.nivel == NivelUbicacion.PUESTO, Ubicacion.activa.is_(True),
            Ubicacion.vende.is_(True), Ubicacion.id != sin.id,
        )
    ))


def _exigir_nombre_libre(sesion: Session, nombre: str, padre_id: int | None, sin: int | None = None) -> None:
    """Dos puestos (o dos estantes del mismo puesto) con el mismo nombre confunden al elegir."""
    repetido = sesion.scalar(
        select(Ubicacion.id).where(
            func.lower(Ubicacion.nombre) == nombre.lower(),
            Ubicacion.padre_id.is_(None) if padre_id is None else Ubicacion.padre_id == padre_id,
            Ubicacion.activa.is_(True),
            Ubicacion.id != (sin or 0),
        )
    )
    if repetido:
        raise ErrorDeInventario(f"Ya hay uno llamado «{nombre}». Ponle otro nombre.")


def crear_ubicacion(sesion: Session, datos: UbicacionEntrada) -> tuple[Ubicacion, bool]:
    existente = sesion.scalar(select(Ubicacion).where(Ubicacion.uuid == datos.uuid))
    if existente is not None:
        return existente, False
    if datos.nivel == NivelUbicacion.PUESTO:
        if datos.padre_uuid:
            raise ErrorDeInventario("Un puesto no va dentro de otro puesto.", 422)
        if not (datos.vende or datos.almacena):
            raise ErrorDeInventario("Un puesto tiene que vender, almacenar o las dos cosas.", 422)
        puesto_principal(sesion)  # si no había ninguno, el principal se crea primero
        _exigir_nombre_libre(sesion, datos.nombre, None)
        ubicacion = Ubicacion(
            uuid=datos.uuid, codigo=_siguiente_codigo(sesion), corto=_siguiente_corto_puesto(sesion),
            nombre=datos.nombre, nivel=NivelUbicacion.PUESTO, vende=datos.vende, almacena=datos.almacena,
        )
    else:
        if not datos.padre_uuid:
            raise ErrorDeInventario("Di en qué puesto está el estante.", 422)
        padre = buscar_ubicacion(sesion, datos.padre_uuid)
        if padre.nivel != NivelUbicacion.PUESTO:
            raise ErrorDeInventario("Un estante va dentro de un puesto, no de otro estante.", 422)
        if not padre.activa:
            raise ErrorDeInventario(f"«{padre.nombre}» está desactivado.")
        _exigir_nombre_libre(sesion, datos.nombre, padre.id)
        cuantos = sesion.scalar(select(func.count()).where(Ubicacion.padre_id == padre.id)) or 0
        ubicacion = Ubicacion(
            uuid=datos.uuid, codigo=_siguiente_codigo(sesion), corto=f"{padre.corto}-E{cuantos + 1:02d}",
            nombre=datos.nombre, nivel=NivelUbicacion.ESTANTE, padre_id=padre.id,
            vende=padre.vende, almacena=True,
        )
    sesion.add(ubicacion)
    sesion.commit()
    return ubicacion, True


def editar_ubicacion(sesion: Session, uuid: str, cambios: UbicacionCambios) -> Ubicacion:
    ubicacion = buscar_ubicacion(sesion, uuid)
    es_puesto = ubicacion.nivel == NivelUbicacion.PUESTO
    if cambios.nombre is not None:
        _exigir_nombre_libre(sesion, cambios.nombre, ubicacion.padre_id, sin=ubicacion.id)
        ubicacion.nombre = cambios.nombre
    if es_puesto:
        vende = ubicacion.vende if cambios.vende is None else cambios.vende
        almacena = ubicacion.almacena if cambios.almacena is None else cambios.almacena
        activa = ubicacion.activa if cambios.activa is None else cambios.activa
        if activa and not (vende or almacena):
            raise ErrorDeInventario("Un puesto tiene que vender, almacenar o las dos cosas.", 422)
        deja_de_vender = ubicacion.vende and ubicacion.activa and not (vende and activa)
        if deja_de_vender and not _hay_otro_puesto_que_vende(sesion, ubicacion):
            raise ErrorDeInventario("Tiene que quedar al menos un puesto que venda.")
        if ubicacion.activa and not activa:
            _exigir_vacio(sesion, ubicacion)
        ubicacion.vende, ubicacion.almacena, ubicacion.activa = vende, almacena, activa
        # Los estantes venden si su puesto vende
        for estante in sesion.scalars(select(Ubicacion).where(Ubicacion.padre_id == ubicacion.id)):
            estante.vende = vende
    else:
        if cambios.vende is not None or cambios.almacena is not None:
            raise ErrorDeInventario("Si un estante vende lo decide su puesto.", 422)
        if cambios.activa is not None:
            ubicacion.activa = cambios.activa
    sesion.commit()
    return ubicacion


def _exigir_vacio(sesion: Session, puesto: Ubicacion) -> None:
    con_stock = [
        nombre for nombre, cantidad in sesion.execute(
            select(Producto.nombre, func.sum(MovimientoInventario.delta))
            .join(MovimientoInventario, MovimientoInventario.producto_id == Producto.id)
            .join(Ubicacion, Ubicacion.id == MovimientoInventario.ubicacion_id)
            .where((Ubicacion.id == puesto.id) | (Ubicacion.padre_id == puesto.id))
            .group_by(Producto.id)
        ).all() if cantidad
    ]
    if con_stock:
        raise ErrorDeInventario(
            f"«{puesto.nombre}» todavía tiene mercadería ({', '.join(con_stock[:3])}…). "
            "Trasládala o cuéntala antes de desactivarlo."
            if len(con_stock) > 3 else
            f"«{puesto.nombre}» todavía tiene mercadería ({', '.join(con_stock)}). "
            "Trasládala o cuéntala antes de desactivarlo."
        )


def stock_por_puesto(sesion: Session, producto_ids: list[int] | None = None) -> dict[int, dict[int, Decimal]]:
    """{producto_id: {puesto_id: cantidad}}. Un estante suma en su puesto."""
    puesto_id = case(
        (Ubicacion.nivel == NivelUbicacion.ESTANTE, Ubicacion.padre_id), else_=Ubicacion.id
    )
    consulta = (
        select(MovimientoInventario.producto_id, puesto_id, func.sum(MovimientoInventario.delta))
        .join(Ubicacion, Ubicacion.id == MovimientoInventario.ubicacion_id)
        .group_by(MovimientoInventario.producto_id, puesto_id)
    )
    if producto_ids is not None:
        if not producto_ids:
            return {}
        consulta = consulta.where(MovimientoInventario.producto_id.in_(producto_ids))
    resultado: dict[int, dict[int, Decimal]] = {}
    for producto_id, pid, total in sesion.execute(consulta).all():
        resultado.setdefault(producto_id, {})[pid] = Decimal(total or 0)
    return resultado


def stock_en(sesion: Session, producto: Producto, puesto: Ubicacion) -> Decimal:
    return stock_por_puesto(sesion, [producto.id]).get(producto.id, {}).get(puesto.id, Decimal("0"))


def lotes_por_producto(sesion: Session, producto_ids: list[int] | None = None) -> dict[int, list[dict]]:
    """Lotes activos por (ubicación, fecha de caducidad) usando salida FEFO (vence antes primero)."""
    ubicaciones = {u.id: u for u in sesion.scalars(select(Ubicacion)).all()}
    puesto_id_de = {
        uid: (u.padre_id if u.nivel == NivelUbicacion.ESTANTE and u.padre_id else uid)
        for uid, u in ubicaciones.items()
    }
    consulta = select(MovimientoInventario).order_by(
        MovimientoInventario.creado_en.asc(), MovimientoInventario.id.asc()
    )
    if producto_ids is not None:
        if not producto_ids:
            return {}
        consulta = consulta.where(MovimientoInventario.producto_id.in_(producto_ids))
    movimientos = sesion.scalars(consulta).all()
    cubetas: dict[int, dict[tuple[int | None, date | None], Decimal]] = {}
    for m in movimientos:
        por_lote = cubetas.setdefault(m.producto_id, {})
        if m.delta > 0:
            clave = (m.ubicacion_id, m.vence_el)
            por_lote[clave] = por_lote.get(clave, Decimal("0")) + m.delta
            continue
        por_sacar = -m.delta
        puesto_mov = puesto_id_de.get(m.ubicacion_id) if m.ubicacion_id is not None else None
        candidatos = sorted(
            (k for k, v in por_lote.items() if v > 0),
            key=lambda k: (
                0 if k[0] == m.ubicacion_id else (1 if puesto_id_de.get(k[0]) == puesto_mov else 2),
                0 if (m.vence_el is not None and k[1] == m.vence_el) else 1,
                k[1] is None,
                k[1] or date.max,
            ),
        )
        for clave in candidatos:
            disponible = por_lote[clave]
            tomado = min(por_sacar, disponible)
            por_lote[clave] = disponible - tomado
            por_sacar -= tomado
            if por_sacar <= 0:
                break
    resultado: dict[int, list[dict]] = {}
    for pid, por_lote in cubetas.items():
        lista = []
        for (uid, vence_el), cantidad in por_lote.items():
            if cantidad <= 0 or uid not in ubicaciones:
                continue
            u = ubicaciones[uid]
            lista.append({
                "ubicacion_uuid": u.uuid,
                "ubicacion_corto": u.corto,
                "ubicacion_nombre": u.nombre,
                "vence_el": vence_el,
                "cantidad": cantidad,
            })
        lista.sort(
            key=lambda item: (
                item["vence_el"] is None,
                item["vence_el"] or date.max,
                item["ubicacion_corto"],
            )
        )
        if lista:
            resultado[pid] = lista
    return resultado


def _sincronizar_vencimiento(sesion: Session, producto: Producto) -> None:
    """Actualiza `producto.vence_el` con el lote activo más próximo (FEFO) si hay lotes con fecha."""
    hubo_fechas = sesion.scalar(
        select(MovimientoInventario.id)
        .where(
            MovimientoInventario.producto_id == producto.id,
            MovimientoInventario.vence_el.is_not(None),
        )
        .limit(1)
    )
    if not hubo_fechas:
        return
    lotes = lotes_por_producto(sesion, [producto.id]).get(producto.id, [])
    fechas = [lote["vence_el"] for lote in lotes if lote["vence_el"] is not None]
    producto.vence_el = min(fechas) if fechas else None


def kardex_diario(
    sesion: Session,
    dia: date,
    ubicacion_uuid: str | None = None,
    producto_uuid: str | None = None,
    limite: int = 200,
) -> list[KardexFilaSalida]:
    """Kardex diario cruzando movimientos con las tablas de dimensión productos y ubicaciones."""
    inicio, fin = rango_utc_del_dia(dia)
    consulta = (
        select(MovimientoInventario)
        .options(
            selectinload(MovimientoInventario.producto),
            selectinload(MovimientoInventario.ubicacion).selectinload(Ubicacion.padre),
        )
        .where(MovimientoInventario.creado_en >= inicio, MovimientoInventario.creado_en < fin)
        .order_by(MovimientoInventario.creado_en.desc(), MovimientoInventario.id.desc())
        .limit(limite)
    )
    if ubicacion_uuid:
        ubicacion = buscar_ubicacion(sesion, ubicacion_uuid)
        ids = [ubicacion.id]
        if ubicacion.nivel == NivelUbicacion.PUESTO:
            estantes = sesion.scalars(
                select(Ubicacion.id).where(Ubicacion.padre_id == ubicacion.id)
            ).all()
            ids.extend(estantes)
        consulta = consulta.where(MovimientoInventario.ubicacion_id.in_(ids))
    if producto_uuid:
        producto = buscar_producto(sesion, producto_uuid)
        consulta = consulta.where(MovimientoInventario.producto_id == producto.id)

    filas: list[KardexFilaSalida] = []
    for m in sesion.scalars(consulta).all():
        momento = m.creado_en
        if momento.tzinfo is None:
            momento = momento.replace(tzinfo=timezone.utc)
        local = momento.astimezone(ZONA_PERU)
        u = m.ubicacion
        puesto_nombre = (
            u.padre.nombre
            if u and u.nivel == NivelUbicacion.ESTANTE and u.padre
            else (u.nombre if u else None)
        )
        filas.append(
            KardexFilaSalida(
                id=m.id,
                fecha=local.date(),
                hora=local.strftime("%H:%M:%S"),
                creado_en=m.creado_en,
                tipo="entrada" if m.delta > 0 else "salida",
                motivo=m.motivo,
                causa=m.causa,
                delta=m.delta,
                vence_el=m.vence_el,
                nota=m.nota,
                usuario=m.registrado_por,
                producto_uuid=m.producto.uuid,
                producto_nombre=m.producto.nombre,
                producto_codigo_barras=m.producto.codigo_barras,
                unidad=m.producto.unidad,
                ubicacion_uuid=u.uuid if u else None,
                ubicacion_codigo=u.codigo if u else None,
                ubicacion_corto=u.corto if u else None,
                ubicacion_nombre=u.nombre if u else None,
                puesto_nombre=puesto_nombre,
            )
        )
    return filas


# ---------------------------------------------------------------- productos

def crear_producto(
    sesion: Session, datos: ProductoEntrada, registrado_por: str | None = None
) -> tuple[Producto, bool]:
    existente = sesion.scalar(select(Producto).where(Producto.uuid == datos.uuid))
    if existente is not None:
        return existente, False
    if sesion.scalar(select(Producto.id).where(func.lower(Producto.nombre) == datos.nombre.lower())):
        raise ErrorDeInventario(f"Ya existe un producto llamado «{datos.nombre}».")
    if datos.codigo_barras and sesion.scalar(
        select(Producto.id).where(Producto.codigo_barras == datos.codigo_barras)
    ):
        raise ErrorDeInventario("Ese código de barras ya es de otro producto.")

    producto = Producto(
        uuid=datos.uuid,
        nombre=datos.nombre,
        codigo_barras=datos.codigo_barras,
        unidad=datos.unidad,
        precio_venta=datos.precio_venta,
        stock_minimo=datos.stock_minimo,
        tiene_vencimiento=datos.tiene_vencimiento or datos.vence_el is not None,
        foto=datos.foto,
        vence_el=datos.vence_el,
        creado_en=momento_de_operacion(datos.ocurrido_en),
    )
    ubicacion = ubicacion_o_principal(sesion, datos.ubicacion_uuid) if datos.stock_inicial else None
    sesion.add(producto)
    sesion.flush()
    if datos.stock_inicial:
        registrar_movimiento(
            sesion, producto, datos.stock_inicial, MotivoMovimiento.AJUSTE,
            "stock_inicial", producto.uuid, "Stock al registrar el producto", datos.ocurrido_en,
            ubicacion=ubicacion, registrado_por=registrado_por, vence_el=datos.vence_el,
        )
    sesion.commit()
    return producto, True


def editar_producto(sesion: Session, uuid: str, cambios: ProductoCambios) -> Producto:
    """Datos maestros (precio, mínimo, nombre): gana la última edición.

    El stock NO se edita aquí: se corrige con un ajuste (conteo físico).
    """
    producto = buscar_producto(sesion, uuid)
    for campo in ("nombre", "precio_venta", "stock_minimo", "codigo_barras", "tiene_vencimiento"):
        valor = getattr(cambios, campo)
        if valor is not None:
            setattr(producto, campo, valor)
    # La fecha de vencimiento y la foto sí se pueden borrar: se mira si vino en el pedido, aunque sea null
    if "vence_el" in cambios.model_fields_set:
        producto.vence_el = cambios.vence_el
    if "foto" in cambios.model_fields_set:
        producto.foto = cambios.foto
    sesion.commit()
    return producto


# ---------------------------------------------------------------- ajustes

def ajustar_por_conteo(
    sesion: Session, datos: AjusteEntrada, registrado_por: str | None = None
) -> tuple[Producto, Decimal]:
    """El operador contó lo que hay EN UN PUESTO: el delta se calcula en el
    servidor, con el candado de escritura tomado, contra el stock de ese
    puesto en ESE momento. Un estante cuenta como su puesto (el conteo es por
    puesto: lo que hay en los estantes de un mismo puesto se suma)."""
    producto = buscar_producto(sesion, datos.producto_uuid)
    ya = sesion.scalar(
        select(MovimientoInventario).where(
            MovimientoInventario.origen_tipo == "ajuste",
            MovimientoInventario.origen_ref == datos.uuid,
        )
    )
    if ya is not None:
        return producto, ya.delta

    puesto = puesto_de(sesion, ubicacion_o_principal(sesion, datos.ubicacion_uuid))
    delta = datos.contado - stock_en(sesion, producto, puesto)
    if delta != 0:
        registrar_movimiento(
            sesion, producto, delta, MotivoMovimiento.AJUSTE, "ajuste", datos.uuid,
            datos.nota or "Conteo físico", datos.ocurrido_en,
            ubicacion=puesto, registrado_por=registrado_por,
        )
    sesion.commit()
    return producto, delta


NOMBRE_CAUSA = {
    "vencido": "vencido", "danado": "dañado", "regalado": "regalado", "consumo_casa": "consumo de la casa",
    "perdida": "pérdida", "otro": "otro motivo", "bonificacion": "bonificación del proveedor",
    "devolucion_cliente": "devolución de un cliente", "stock_inicial": "stock inicial",
}


def registrar_merma(sesion: Session, datos: MermaEntrada, registrado_por: str | None = None) -> Producto:
    """Salida sin venta (D-64). Una pérdida (faltante, robo) le llega solo al dueño."""
    producto = buscar_producto(sesion, datos.producto_uuid)
    ubicacion = ubicacion_o_principal(sesion, datos.ubicacion_uuid)
    _, es_nuevo = registrar_movimiento(
        sesion, producto, -datos.cantidad, MotivoMovimiento.MERMA, "merma", datos.uuid,
        datos.nota, datos.ocurrido_en, ubicacion=ubicacion, causa=datos.causa.value,
        registrado_por=registrado_por, vence_el=datos.vence_el,
    )
    if es_nuevo:
        _sincronizar_vencimiento(sesion, producto)
    if es_nuevo and datos.causa == CausaSalida.PERDIDA:
        eventos.publicar(
            sesion, "aviso.nuevo", tipo="perdida", para_rol="dueno", autor=registrado_por,
            puesto_uuid=uuid_del_puesto(ubicacion), origen_ref=f"merma:{datos.uuid}",
            mensaje=(
                f"Se registró una pérdida de {cantidad_legible(producto, datos.cantidad)} de "
                f"{producto.nombre} en {puesto_de(sesion, ubicacion).nombre}"
                + (f" ({datos.nota})." if datos.nota else ".")
            ),
            ocurrido_en=datos.ocurrido_en,
        )
    sesion.commit()
    return producto


def registrar_ingreso(sesion: Session, datos: IngresoEntrada, registrado_por: str | None = None) -> Producto:
    """Entrada sin compra (D-63). Las compras a proveedores entran por Compras."""
    producto = buscar_producto(sesion, datos.producto_uuid)
    ubicacion = ubicacion_o_principal(sesion, datos.ubicacion_uuid)
    _, es_nuevo = registrar_movimiento(
        sesion, producto, datos.cantidad, MotivoMovimiento.INGRESO, "ingreso", datos.uuid,
        datos.nota, datos.ocurrido_en, ubicacion=ubicacion, causa=datos.causa.value,
        registrado_por=registrado_por, vence_el=datos.vence_el,
    )
    if es_nuevo and datos.vence_el is not None:
        producto.tiene_vencimiento = True
    if es_nuevo:
        _sincronizar_vencimiento(sesion, producto)
    sesion.commit()
    return producto


# ---------------------------------------------------------------- traslados

def registrar_traslado(
    sesion: Session, datos: TrasladoEntrada, registrado_por: str | None = None
) -> tuple[Traslado, list[str] | None]:
    """Mercadería que ya pasó de un lugar a otro (D-57). Cada item son dos
    movimientos que suman cero: el total del negocio no cambia.

    Si el origen se queda en negativo no se rechaza (la mercadería ya se movió):
    se avisa para contar.
    """
    existente = sesion.scalar(select(Traslado).where(Traslado.uuid == datos.uuid))
    if existente is not None:
        return existente, None  # None = ya estaba: el router responde 200
    origen = ubicacion_o_principal(sesion, datos.origen_uuid)
    destino = ubicacion_o_principal(sesion, datos.destino_uuid)
    if origen.id == destino.id:
        raise ErrorDeInventario("El origen y el destino son el mismo lugar.", 422)
    productos = {u: buscar_producto(sesion, u) for u in {i.producto_uuid for i in datos.items}}

    traslado = Traslado(
        uuid=datos.uuid, origen_id=origen.id, destino_id=destino.id, nota=datos.nota,
        registrado_por=registrado_por, creado_en=momento_de_operacion(datos.ocurrido_en),
    )
    sesion.add(traslado)
    sesion.flush()
    avisos: list[str] = []
    puesto_origen = puesto_de(sesion, origen)
    for entrada in datos.items:
        producto = productos[entrada.producto_uuid]
        vence_lote = entrada.vence_el
        if vence_lote is None:
            lotes_origen = [
                lote
                for lote in lotes_por_producto(sesion, [producto.id]).get(producto.id, [])
                if lote["ubicacion_uuid"] == origen.uuid and lote["vence_el"] is not None
            ]
            if lotes_origen:
                vence_lote = lotes_origen[0]["vence_el"]
        sesion.add(ItemTraslado(
            uuid=entrada.uuid, traslado_id=traslado.id, producto_id=producto.id, cantidad=entrada.cantidad,
        ))
        for delta, ubicacion, tipo in (
            (-entrada.cantidad, origen, "traslado_salida"), (entrada.cantidad, destino, "traslado_entrada"),
        ):
            registrar_movimiento(
                sesion, producto, delta, MotivoMovimiento.TRASLADO, tipo, entrada.uuid,
                f"{origen.corto} → {destino.corto}", datos.ocurrido_en, ubicacion=ubicacion,
                registrado_por=registrado_por, vence_el=vence_lote,
            )
        queda = stock_en(sesion, producto, puesto_origen)
        if queda < 0:
            avisos.append(
                f"Según el sistema, en {puesto_origen.nombre} quedó {cantidad_legible(producto, queda)} de "
                f"{producto.nombre}. El traslado se guardó; cuando puedas, cuenta cuánto hay de verdad."
            )
    if puesto_origen.id != puesto_de(sesion, destino).id:
        lista = ", ".join(
            f"{cantidad_legible(p, i.cantidad)} de {p.nombre}"
            for i in datos.items[:5]
            for p in (productos[i.producto_uuid],)
        ) + ("…" if len(datos.items) > 5 else "")
        eventos.publicar(
            sesion, "aviso.nuevo", tipo="traslado", para_rol="vendedor", autor=registrado_por,
            puesto_uuid=uuid_del_puesto(destino), origen_ref=f"traslado:{traslado.uuid}",
            mensaje=f"De {puesto_origen.nombre} a {puesto_de(sesion, destino).nombre}: {lista}.",
            ocurrido_en=datos.ocurrido_en,
        )
    sesion.commit()
    return traslado, avisos


def conciliar(sesion: Session) -> list[tuple[Producto, Decimal]]:
    """Productos cuya caché de stock no coincide con Σ movimientos.

    Debe devolver siempre []. Si no, algo escribió stock sin movimiento.
    """
    sumas = dict(
        sesion.execute(
            select(MovimientoInventario.producto_id, func.sum(MovimientoInventario.delta))
            .group_by(MovimientoInventario.producto_id)
        ).all()
    )
    descuadrados = []
    for producto in sesion.scalars(select(Producto)).all():
        # SUM hereda el tipo Cantidad: ya viene en unidades, no en milésimas
        calculado = Decimal(sumas.get(producto.id) or 0)
        if calculado != producto.stock_actual:
            descuadrados.append((producto, calculado))
    return descuadrados


# ---------------------------------------------------------------- eventos de Ventas

def al_vender_item(sesion: Session, datos: dict) -> list[str]:
    """Suscriptor de "venta.item_registrado": descuenta del stock."""
    if not datos.get("producto_uuid") or not datos.get("cantidad"):
        return []  # venta sin inventario: nada que descontar
    producto = sesion.scalar(select(Producto).where(Producto.uuid == datos["producto_uuid"]))
    if producto is None:
        return [f"«{datos['nombre_producto']}» no está en el inventario: no se descontó stock."]
    puesto = _puesto_de_la_venta(sesion, datos.get("puesto_uuid"))
    _, es_nuevo = registrar_movimiento(
        sesion, producto, -datos["cantidad"], MotivoMovimiento.VENTA,
        "item_venta", datos["item_uuid"], ubicacion=puesto,
        registrado_por=datos.get("registrado_por"),
    )
    if not es_nuevo:
        return []
    _sincronizar_vencimiento(sesion, producto)
    return _aviso_falta_en_puesto(sesion, producto, puesto, datos["item_uuid"])


def _puesto_de_la_venta(sesion: Session, puesto_uuid: str | None) -> Ubicacion:
    """El puesto donde se vendió. Si no se sabe o ya no existe, el principal:
    una venta nunca falla por la ubicación."""
    if puesto_uuid:
        ubicacion = sesion.scalar(select(Ubicacion).where(Ubicacion.uuid == puesto_uuid))
        if ubicacion is not None:
            return puesto_de(sesion, ubicacion)
    return puesto_principal(sesion)


def _aviso_falta_en_puesto(
    sesion: Session, producto: Producto, puesto: Ubicacion, item_uuid: str
) -> list[str]:
    """D-58: si el puesto quedó en negativo, decir dónde hay para traer."""
    por_puesto = stock_por_puesto(sesion, [producto.id]).get(producto.id, {})
    queda = por_puesto.get(puesto.id, Decimal("0"))
    if queda >= 0:
        return []
    otros = [
        (u, cantidad) for u, cantidad in (
            (sesion.get(Ubicacion, pid), cantidad) for pid, cantidad in por_puesto.items() if pid != puesto.id
        ) if cantidad > 0 and u is not None and u.activa
    ]
    if not otros:
        return aviso_si_negativo(producto) or [
            f"Según el sistema, en {puesto.nombre} quedó {cantidad_legible(producto, queda)} de "
            f"{producto.nombre}. La venta se guardó; cuando puedas, cuenta cuánto hay de verdad."
        ]
    donde, hay = max(otros, key=lambda par: par[1])
    texto = (
        f"En {puesto.nombre} ya no hay {producto.nombre} según el sistema "
        f"({cantidad_legible(producto, queda)}). En {donde.nombre} hay {cantidad_legible(producto, hay)}: "
        f"conviene trasladar {cantidad_legible(producto, min(hay, -queda))} o más."
    )
    eventos.publicar(
        sesion, "aviso.nuevo", tipo="traer_de_otro_puesto", para_rol="gestor",
        # Uno por producto, puesto y día: diez ventas de arroz sin stock no son diez avisos iguales
        puesto_uuid=puesto.uuid,
        origen_ref=f"falta:{producto.uuid}:{puesto.uuid}:{dia_peruano().isoformat()}",
        mensaje=texto,
    )
    return [f"La venta se guardó. {texto}"]


def _normalizar_nombre(texto: str) -> str:
    sin_tildes = "".join(
        c for c in unicodedata.normalize("NFKD", texto or "") if not unicodedata.combining(c)
    )
    return " ".join(re.sub(r"[^a-z0-9ñ]+", " ", sin_tildes.lower()).split())


def _cantidad_sugerida_de(texto: str | None) -> str | None:
    if not texto:
        return None
    hallado = re.search(r"(\d+(?:[.,]\d{1,3})?)", texto)
    if not hallado:
        return None
    valor = Decimal(hallado.group(1).replace(",", "."))
    if valor <= 0:
        return None
    return f"{valor.normalize():f}"


def _registrar_pendiente_compra(
    sesion: Session, datos: dict, producto: Producto | None
) -> PendienteInventariar:
    item_uuid = str(datos["item_uuid"])
    existente = sesion.scalar(
        select(PendienteInventariar).where(PendienteInventariar.origen_ref == item_uuid)
    )
    if existente is not None:
        return existente
    proveedor = str(datos.get("proveedor") or "Proveedor")
    orden_uuid = str(datos.get("orden_uuid") or item_uuid)
    nombre = str(datos["nombre_producto"])
    monto_bruto = datos.get("monto")
    pendiente = PendienteInventariar(
        origen_ref=item_uuid,
        orden_uuid=orden_uuid,
        proveedor_nombre=proveedor,
        producto_id=producto.id if producto else None,
        nombre_producto=nombre,
        cantidad_pedida=datos.get("cantidad_pedida"),
        monto=Decimal(str(monto_bruto)) if monto_bruto is not None else None,
        destino_uuid=datos.get("destino_uuid"),
        vence_el=datos.get("vence_el"),
        recibido_en=momento_de_operacion(datos.get("ocurrido_en")),
    )
    sesion.add(pendiente)
    sesion.flush()
    puesto_uuid = None
    if datos.get("destino_uuid"):
        destino = sesion.scalar(select(Ubicacion).where(Ubicacion.uuid == datos["destino_uuid"]))
        if destino is not None:
            puesto_uuid = uuid_del_puesto(destino)
    eventos.publicar(
        sesion,
        "aviso.nuevo",
        tipo="pendiente_inventariar",
        para_rol="gestor",
        autor=datos.get("registrado_por"),
        puesto_uuid=puesto_uuid,
        origen_ref=f"pendiente_inv:{item_uuid}",
        mensaje=f"Llegó pedido de {proveedor}: falta inventariar {nombre} en su stand.",
        ocurrido_en=datos.get("ocurrido_en"),
    )
    return pendiente


def al_recibir_compra(sesion: Session, datos: dict) -> list[str]:
    """Suscriptor de "compra.item_recibido": suma al stock lo que llegó o deja pendiente de ubicar."""
    producto = sesion.scalar(
        select(Producto).where(func.lower(Producto.nombre) == datos["nombre_producto"].lower())
    )
    if not datos.get("cantidad"):
        _registrar_pendiente_compra(sesion, datos, producto)
        return []
    if producto is None:
        _registrar_pendiente_compra(sesion, datos, None)
        return [
            f"«{datos['nombre_producto']}» no está en el inventario: "
            "quedó en pendientes de inventariar para crearlo y ubicarlo."
        ]
    destino = None
    if datos.get("destino_uuid"):
        destino = sesion.scalar(select(Ubicacion).where(Ubicacion.uuid == datos["destino_uuid"]))
    _, es_nuevo = registrar_movimiento(
        sesion, producto, datos["cantidad"], MotivoMovimiento.COMPRA,
        "item_compra", datos["item_uuid"], ocurrido_en=datos.get("ocurrido_en"),
        ubicacion=destino if destino is not None and destino.activa else puesto_de_recepcion(sesion),
        registrado_por=datos.get("registrado_por"), vence_el=datos.get("vence_el"),
    )
    if es_nuevo:
        actualizar_costo_y_vencimiento(producto, datos)
        _sincronizar_vencimiento(sesion, producto)
    return []


def listar_pendientes_inventariar(sesion: Session) -> list[PendienteInventariarSalida]:
    """Mercadería ya recibida en Compras que falta ubicar en un stand."""
    pendientes = sesion.scalars(
        select(PendienteInventariar)
        .options(selectinload(PendienteInventariar.producto))
        .where(
            PendienteInventariar.completado_en.is_(None),
            PendienteInventariar.descartado.is_(False),
        )
        .order_by(PendienteInventariar.recibido_en.desc(), PendienteInventariar.id.desc())
    ).all()
    productos = list(sesion.scalars(select(Producto)).all())
    por_nombre = {_normalizar_nombre(p.nombre): p for p in productos}
    salida: list[PendienteInventariarSalida] = []
    for item in pendientes:
        prod = item.producto or por_nombre.get(_normalizar_nombre(item.nombre_producto))
        salida.append(
            PendienteInventariarSalida(
                uuid=item.uuid,
                orden_uuid=item.orden_uuid,
                proveedor_nombre=item.proveedor_nombre,
                producto_uuid=prod.uuid if prod else None,
                nombre_producto=item.nombre_producto,
                unidad=prod.unidad if prod else None,
                codigo_barras=prod.codigo_barras if prod else None,
                cantidad_pedida=item.cantidad_pedida,
                cantidad_sugerida=_cantidad_sugerida_de(item.cantidad_pedida),
                destino_uuid=item.destino_uuid,
                vence_el=item.vence_el,
                stock_actual=prod.stock_actual if prod else None,
                en_negativo=bool(prod and prod.stock_actual < 0),
                recibido_en=item.recibido_en,
            )
        )
    return salida


def completar_pendiente_inventariar(
    sesion: Session,
    uuid: str,
    datos: CompletarPendienteEntrada,
    registrado_por: str | None = None,
) -> Producto:
    """Regulariza un pendiente de compra: ubica cantidad + regalo opcional en su stand."""
    pendiente = sesion.scalar(select(PendienteInventariar).where(PendienteInventariar.uuid == uuid))
    if pendiente is None:
        raise ErrorDeInventario("No encontramos ese pendiente de inventariar.", 404)
    producto = None
    if datos.producto_uuid:
        producto = buscar_producto(sesion, datos.producto_uuid)
    elif pendiente.producto_id:
        producto = sesion.get(Producto, pendiente.producto_id)
    if producto is None:
        producto = sesion.scalar(
            select(Producto).where(func.lower(Producto.nombre) == pendiente.nombre_producto.lower())
        )
    if producto is None:
        raise ErrorDeInventario(
            f"Crea primero «{pendiente.nombre_producto}» en Productos antes de ubicarlo.", 409
        )
    if pendiente.completado_en is not None:
        return producto

    ubicacion = ubicacion_o_principal(sesion, datos.ubicacion_uuid or pendiente.destino_uuid)
    vence = datos.vence_el or pendiente.vence_el
    nota = datos.nota or f"Pedido de {pendiente.proveedor_nombre}"
    _, es_nuevo = registrar_movimiento(
        sesion,
        producto,
        datos.cantidad,
        MotivoMovimiento.COMPRA,
        "pendiente_compra",
        pendiente.uuid,
        nota,
        ubicacion=ubicacion,
        registrado_por=registrado_por,
        vence_el=vence,
    )
    if es_nuevo and pendiente.monto is not None and datos.cantidad > 0:
        producto.costo_ultimo = (pendiente.monto / datos.cantidad).quantize(Decimal("0.01"))
    if datos.cantidad_regalo and datos.cantidad_regalo > 0:
        registrar_movimiento(
            sesion,
            producto,
            datos.cantidad_regalo,
            MotivoMovimiento.INGRESO,
            "pendiente_regalo",
            pendiente.uuid,
            f"Regalo / yapa de {pendiente.proveedor_nombre}",
            ubicacion=ubicacion,
            causa=CausaIngreso.BONIFICACION.value,
            registrado_por=registrado_por,
            vence_el=vence,
        )
    if vence is not None:
        producto.tiene_vencimiento = True
    _sincronizar_vencimiento(sesion, producto)
    pendiente.producto_id = producto.id
    pendiente.completado_en = ahora_utc()
    sesion.commit()
    return producto


def descartar_pendiente_inventariar(sesion: Session, uuid: str) -> None:
    pendiente = sesion.scalar(select(PendienteInventariar).where(PendienteInventariar.uuid == uuid))
    if pendiente is None:
        raise ErrorDeInventario("No encontramos ese pendiente de inventariar.", 404)
    if not pendiente.descartado:
        pendiente.descartado = True
        sesion.commit()


def sugerencias_negativos(sesion: Session) -> list[SugerenciaNegativoSalida]:
    """Cruza productos con stock negativo contra recepciones pendientes y pedidos cercanos."""
    negativos = list(
        sesion.scalars(select(Producto).where(Producto.stock_actual < 0).order_by(Producto.nombre)).all()
    )
    if not negativos:
        return []

    pendientes = listar_pendientes_inventariar(sesion)
    ordenes_cercanas = []
    try:
        from modules.compras.models import EstadoOrdenCompra, OrdenCompra

        hoy = dia_peruano()
        desde_dia = hoy - timedelta(days=3)
        hasta_dia = hoy + timedelta(days=1)
        ordenes_cercanas = list(
            sesion.scalars(
                select(OrdenCompra)
                .options(selectinload(OrdenCompra.proveedor), selectinload(OrdenCompra.items))
                .where(
                    OrdenCompra.estado.in_([
                        EstadoOrdenCompra.PENDIENTE,
                        EstadoOrdenCompra.EN_CAMINO,
                        EstadoOrdenCompra.RECIBIDA,
                    ]),
                    (
                        OrdenCompra.fecha_estimada_llegada.between(desde_dia, hasta_dia)
                        | OrdenCompra.fecha_estimada_llegada.is_(None)
                    ),
                )
                .order_by(OrdenCompra.creado_en.desc())
            ).all()
        )
    except Exception:  # noqa: BLE001 — sin Compras, igual sugiere desde pendientes
        ordenes_cercanas = []

    sugerencias: list[SugerenciaNegativoSalida] = []
    for prod in negativos:
        clave = _normalizar_nombre(prod.nombre)
        pend = next(
            (
                p
                for p in pendientes
                if p.producto_uuid == prod.uuid
                or _normalizar_nombre(p.nombre_producto) == clave
                or clave in _normalizar_nombre(p.nombre_producto)
                or _normalizar_nombre(p.nombre_producto) in clave
            ),
            None,
        )
        if pend is not None:
            pedido_txt = f" ({pend.cantidad_pedida})" if pend.cantidad_pedida else ""
            sugerencias.append(
                SugerenciaNegativoSalida(
                    producto_uuid=prod.uuid,
                    producto_nombre=prod.nombre,
                    unidad=prod.unidad,
                    stock_actual=prod.stock_actual,
                    pendiente_uuid=pend.uuid,
                    orden_uuid=pend.orden_uuid,
                    proveedor=pend.proveedor_nombre,
                    cantidad_pedida=pend.cantidad_pedida,
                    estado_pedido="pendiente_inventariar",
                    fecha_pedido=pend.recibido_en.date(),
                    mensaje=(
                        f"Hay stock negativo ({cantidad_legible(prod, prod.stock_actual)}) y llegó un "
                        f"pedido de {pend.proveedor_nombre}{pedido_txt} pendiente de ubicar. "
                        "Asócialo aquí (y anota si vino regalo o yapa)."
                    ),
                )
            )
            continue

        coincidencia = None
        for orden in ordenes_cercanas:
            for item in orden.items:
                nombre_it = _normalizar_nombre(item.nombre_producto)
                if nombre_it == clave or clave in nombre_it or nombre_it in clave:
                    coincidencia = (orden, item)
                    break
            if coincidencia is not None:
                break
        if coincidencia is not None:
            orden, item = coincidencia
            pedido_txt = f" ({item.cantidad})" if item.cantidad else ""
            sugerencias.append(
                SugerenciaNegativoSalida(
                    producto_uuid=prod.uuid,
                    producto_nombre=prod.nombre,
                    unidad=prod.unidad,
                    stock_actual=prod.stock_actual,
                    orden_uuid=orden.uuid,
                    proveedor=orden.proveedor.nombre,
                    cantidad_pedida=item.cantidad,
                    estado_pedido=orden.estado.value,
                    fecha_pedido=orden.fecha_estimada_llegada,
                    mensaje=(
                        f"¿Llegó este pedido de {orden.proveedor.nombre}{pedido_txt}? "
                        "Recíbelo en Compras para cubrir el negativo (y agrega si trajo regalo)."
                    ),
                )
            )
    return sugerencias


def actualizar_costo_y_vencimiento(producto: Producto, datos: dict) -> None:
    """D-22. Costo: lo que salió UNA unidad en esta compra (monto ÷ cantidad), redondeado al céntimo.
    Vencimiento: se guarda la fecha del lote que vence primero y aún no venció; si la fecha guardada
    ya pasó (ese lote se vendió o se botó), manda la del lote nuevo."""
    monto, cantidad = datos.get("monto"), datos.get("cantidad")
    if monto is not None and cantidad and Decimal(cantidad) > 0:
        producto.costo_ultimo = (Decimal(monto) / Decimal(cantidad)).quantize(Decimal("0.01"))
    nueva = datos.get("vence_el")
    if nueva is not None:
        actual = producto.vence_el
        if actual is None or actual < dia_peruano() or nueva < actual:
            producto.vence_el = nueva


def al_anular_item(sesion: Session, datos: dict) -> list[str]:
    """Suscriptor de "venta.item_anulado": devuelve al stock lo descontado."""
    if not datos.get("producto_uuid") or not datos.get("cantidad"):
        return []
    producto = sesion.scalar(select(Producto).where(Producto.uuid == datos["producto_uuid"]))
    vendido = sesion.scalar(
        select(MovimientoInventario).where(
            MovimientoInventario.origen_tipo == "item_venta",
            MovimientoInventario.origen_ref == datos["item_uuid"],
        )
    )
    if producto is None or vendido is None:
        return []  # nunca se descontó: nada que devolver
    # Vuelve al mismo lugar de donde salió
    _, es_nuevo = registrar_movimiento(
        sesion, producto, -vendido.delta, MotivoMovimiento.ANULACION_VENTA,
        "item_venta_anulado", datos["item_uuid"], ubicacion=vendido.ubicacion,
        registrado_por=datos.get("registrado_por"), vence_el=vendido.vence_el,
    )
    if es_nuevo:
        _sincronizar_vencimiento(sesion, producto)
    return []
