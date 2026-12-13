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

from decimal import Decimal

from sqlalchemy import case, func, select, update
from sqlalchemy.orm import Session

import eventos
from fechas import dia_peruano, momento_de_operacion

from .models import (
    CausaSalida,
    ItemTraslado,
    MotivoMovimiento,
    MovimientoInventario,
    NivelUbicacion,
    Producto,
    Traslado,
    Ubicacion,
    Unidad,
)
from .schemas import (
    AjusteEntrada,
    IngresoEntrada,
    MermaEntrada,
    ProductoCambios,
    ProductoEntrada,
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


# ---------------------------------------------------------------- productos

def crear_producto(sesion: Session, datos: ProductoEntrada) -> tuple[Producto, bool]:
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
        tiene_vencimiento=datos.tiene_vencimiento,
        foto=datos.foto,
        creado_en=momento_de_operacion(datos.ocurrido_en),
    )
    ubicacion = ubicacion_o_principal(sesion, datos.ubicacion_uuid) if datos.stock_inicial else None
    sesion.add(producto)
    sesion.flush()
    if datos.stock_inicial:
        registrar_movimiento(
            sesion, producto, datos.stock_inicial, MotivoMovimiento.AJUSTE,
            "stock_inicial", producto.uuid, "Stock al registrar el producto", datos.ocurrido_en,
            ubicacion=ubicacion,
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
        registrado_por=registrado_por,
    )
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
    registrar_movimiento(
        sesion, producto, datos.cantidad, MotivoMovimiento.INGRESO, "ingreso", datos.uuid,
        datos.nota, datos.ocurrido_en, ubicacion=ubicacion, causa=datos.causa.value,
        registrado_por=registrado_por,
    )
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
        sesion.add(ItemTraslado(
            uuid=entrada.uuid, traslado_id=traslado.id, producto_id=producto.id, cantidad=entrada.cantidad,
        ))
        for delta, ubicacion, tipo in (
            (-entrada.cantidad, origen, "traslado_salida"), (entrada.cantidad, destino, "traslado_entrada"),
        ):
            registrar_movimiento(
                sesion, producto, delta, MotivoMovimiento.TRASLADO, tipo, entrada.uuid,
                f"{origen.corto} → {destino.corto}", datos.ocurrido_en, ubicacion=ubicacion,
                registrado_por=registrado_por,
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
    )
    if not es_nuevo:
        return []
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


def al_recibir_compra(sesion: Session, datos: dict) -> list[str]:
    """Suscriptor de "compra.item_recibido": suma al stock lo que llegó.

    Compras habla por nombre (el nombre del producto es único en el sistema). Sin
    cantidad no se mueve nada: "2 packs" no dice cuántas unidades son, y no se adivina.
    """
    if not datos.get("cantidad"):
        return []
    producto = sesion.scalar(
        select(Producto).where(func.lower(Producto.nombre) == datos["nombre_producto"].lower())
    )
    if producto is None:
        return [f"«{datos['nombre_producto']}» no está en el inventario: no se sumó al stock."]
    destino = None
    if datos.get("destino_uuid"):
        destino = sesion.scalar(select(Ubicacion).where(Ubicacion.uuid == datos["destino_uuid"]))
    _, es_nuevo = registrar_movimiento(
        sesion, producto, datos["cantidad"], MotivoMovimiento.COMPRA,
        "item_compra", datos["item_uuid"], ocurrido_en=datos.get("ocurrido_en"),
        ubicacion=destino if destino is not None and destino.activa else puesto_de_recepcion(sesion),
    )
    if es_nuevo:
        actualizar_costo_y_vencimiento(producto, datos)
    return []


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
    registrar_movimiento(
        sesion, producto, -vendido.delta, MotivoMovimiento.ANULACION_VENTA,
        "item_venta_anulado", datos["item_uuid"], ubicacion=vendido.ubicacion,
    )
    return []
