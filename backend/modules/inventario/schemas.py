"""Esquemas del módulo Inventario. Cantidades con 3 decimales (kg), dinero como string."""

import re
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from .models import CausaIngreso, CausaSalida, MotivoMovimiento, NivelUbicacion, Unidad

Uuid = Annotated[str, StringConstraints(pattern=r"^[0-9a-fA-F-]{36}$")]
Texto = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
CantidadPositiva = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=3)]
CantidadNoNegativa = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=3)]
Precio = Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=2)]


def _validar_foto(valor: str) -> str:
    limpio = valor.strip()
    if not (limpio.startswith("data:image/") or limpio.startswith("https://")):
        raise ValueError("La foto debe ser una imagen válida.")
    return limpio


def _es_codigo_stand(valor: str) -> bool:
    limpio = valor.strip().upper()
    return re.fullmatch(r"MP-UB-\d+|P\d+(?:-E\d+)?", limpio) is not None


def _validar_codigo_barras(valor: str) -> str:
    if _es_codigo_stand(valor):
        raise ValueError("Ese código corresponde a un stand o puesto, no a un producto.")
    return valor


FotoTexto = Annotated[str, StringConstraints(max_length=200_000), AfterValidator(_validar_foto)]
CodigoBarras = Annotated[str, StringConstraints(max_length=32), AfterValidator(_validar_codigo_barras)]


class ProductoEntrada(BaseModel):
    uuid: Uuid
    nombre: Texto
    unidad: Unidad = Unidad.UNIDAD
    precio_venta: Precio | None = None
    stock_minimo: CantidadNoNegativa | None = None
    stock_inicial: CantidadNoNegativa | None = None
    codigo_barras: CodigoBarras | None = None
    tiene_vencimiento: bool = False
    foto: FotoTexto | None = None
    vence_el: date | None = None
    # Dónde está el stock inicial; sin esto, en el puesto principal
    ubicacion_uuid: Uuid | None = None
    ocurrido_en: datetime | None = None


class ProductoCambios(BaseModel):
    nombre: Texto | None = None
    precio_venta: Precio | None = None
    stock_minimo: CantidadNoNegativa | None = None
    codigo_barras: CodigoBarras | None = None
    tiene_vencimiento: bool | None = None
    foto: FotoTexto | None = None
    # Enviar `"vence_el": null` borra la fecha (ya no queda ese lote); omitirlo no la toca
    vence_el: date | None = None


class ProductoSalida(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uuid: str
    nombre: str
    unidad: Unidad
    precio_venta: Decimal | None
    stock_actual: Decimal
    stock_minimo: Decimal | None
    codigo_barras: str | None
    tiene_vencimiento: bool
    foto: str | None = None
    costo_ultimo: Decimal | None
    vence_el: date | None


class ProductoWebSalida(BaseModel):
    """Resultado de consultar un código de barras en catálogo web público."""

    encontrado: bool
    codigo: str
    nombre: str | None = None
    unidad: Unidad = Unidad.UNIDAD
    foto: str | None = None
    fuente: str | None = None


class StockEnPuesto(BaseModel):
    puesto_uuid: str
    corto: str
    nombre: str
    stock: Decimal


class LoteStock(BaseModel):
    ubicacion_uuid: str
    ubicacion_corto: str
    ubicacion_nombre: str
    vence_el: date | None
    cantidad: Decimal


class ProductoConEstado(ProductoSalida):
    # Se dice con palabras, no solo con color (Design-System §1)
    bajo_minimo: bool
    descuadre: bool
    # Vence en los próximos DIAS_AVISO_VENCE días (o ya venció) y todavía queda stock (D-22)
    vence_pronto: bool
    vencido: bool
    # Cuánto hay en cada puesto (solo los que tienen algo distinto de cero)
    stock_por_puesto: list[StockEnPuesto] = []
    # Lotes activos por stand y fecha de vencimiento (FEFO)
    lotes: list[LoteStock] = []


class AjusteEntrada(BaseModel):
    """Conteo físico: el operador dice cuánto HAY, no cuánto sumar o restar."""

    uuid: Uuid
    producto_uuid: Uuid
    contado: CantidadNoNegativa
    # Qué puesto se contó (un estante cuenta como su puesto); sin esto, el principal
    ubicacion_uuid: Uuid | None = None
    nota: Annotated[str, StringConstraints(max_length=200)] | None = None
    ocurrido_en: datetime | None = None


class MermaEntrada(BaseModel):
    """Salida sin venta (D-64)."""

    uuid: Uuid
    producto_uuid: Uuid
    cantidad: CantidadPositiva
    causa: CausaSalida = CausaSalida.OTRO
    ubicacion_uuid: Uuid | None = None
    vence_el: date | None = None
    nota: Annotated[str, StringConstraints(max_length=200)] | None = None
    ocurrido_en: datetime | None = None


class IngresoEntrada(BaseModel):
    """Entrada sin compra (D-63): bonificación, devolución de un cliente, stock inicial."""

    uuid: Uuid
    producto_uuid: Uuid
    cantidad: CantidadPositiva
    causa: CausaIngreso
    ubicacion_uuid: Uuid | None = None
    vence_el: date | None = None
    nota: Annotated[str, StringConstraints(max_length=200)] | None = None
    ocurrido_en: datetime | None = None


class ItemTrasladoEntrada(BaseModel):
    uuid: Uuid
    producto_uuid: Uuid
    cantidad: CantidadPositiva
    vence_el: date | None = None


class TrasladoEntrada(BaseModel):
    """Mercadería que ya se movió de un puesto (o estante) a otro (D-57)."""

    uuid: Uuid
    origen_uuid: Uuid
    destino_uuid: Uuid
    items: Annotated[list[ItemTrasladoEntrada], Field(min_length=1, max_length=100)]
    nota: Annotated[str, StringConstraints(max_length=200)] | None = None
    ocurrido_en: datetime | None = None

    @model_validator(mode="after")
    def _items_distintos(self) -> "TrasladoEntrada":
        # Cada item es la clave de sus dos movimientos: uno repetido se perdería
        if len({i.uuid for i in self.items}) != len(self.items):
            raise ValueError("Cada producto del traslado necesita su propio uuid.")
        return self


class ItemTrasladoSalida(BaseModel):
    uuid: str
    producto_uuid: str
    nombre_producto: str
    cantidad: Decimal


class TrasladoSalida(BaseModel):
    uuid: str
    origen_uuid: str
    origen: str
    destino_uuid: str
    destino: str
    nota: str | None
    registrado_por: str | None
    creado_en: datetime
    items: list[ItemTrasladoSalida]
    avisos: list[str] = []


# ---- Puestos y estantes (ADR-060) ----

NombreUbicacion = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class UbicacionEntrada(BaseModel):
    """Un puesto (lo crea el dueño) o un estante dentro de un puesto (gestor o dueño).

    Se crea con conexión: el código del QR lo asigna el servidor.
    """

    uuid: Uuid
    nivel: NivelUbicacion
    nombre: NombreUbicacion
    # Solo estantes: el puesto donde están
    padre_uuid: Uuid | None = None
    # Solo puestos
    vende: bool = False
    almacena: bool = True


class UbicacionCambios(BaseModel):
    nombre: NombreUbicacion | None = None
    vende: bool | None = None
    almacena: bool | None = None
    activa: bool | None = None


class UbicacionSalida(BaseModel):
    uuid: str
    codigo: str
    corto: str
    nombre: str
    nivel: NivelUbicacion
    padre_uuid: str | None
    # El puesto al que pertenece (él mismo si es un puesto)
    puesto_uuid: str
    vende: bool
    almacena: bool
    activa: bool


class AjusteSalida(BaseModel):
    producto: ProductoSalida
    diferencia: Decimal


class MovimientoSalida(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    delta: Decimal
    motivo: MotivoMovimiento
    origen_tipo: str
    nota: str | None
    causa: str | None = None
    vence_el: date | None = None
    ubicacion: str | None = None
    registrado_por: str | None = None
    creado_en: datetime


class KardexFilaSalida(BaseModel):
    id: int
    fecha: date
    hora: str
    creado_en: datetime
    tipo: Literal["entrada", "salida"]
    motivo: MotivoMovimiento
    causa: str | None = None
    delta: Decimal
    vence_el: date | None = None
    nota: str | None = None
    usuario: str | None = None
    producto_uuid: str
    producto_nombre: str
    producto_codigo_barras: str | None = None
    unidad: Unidad
    ubicacion_uuid: str | None = None
    ubicacion_codigo: str | None = None
    ubicacion_corto: str | None = None
    ubicacion_nombre: str | None = None
    puesto_nombre: str | None = None


class Descuadre(BaseModel):
    producto: ProductoSalida
    stock_segun_movimientos: Decimal


class PendienteInventariarSalida(BaseModel):
    uuid: str
    orden_uuid: str
    proveedor_nombre: str
    producto_uuid: str | None = None
    nombre_producto: str
    unidad: Unidad | None = None
    codigo_barras: str | None = None
    cantidad_pedida: str | None = None
    cantidad_sugerida: str | None = None
    destino_uuid: str | None = None
    vence_el: date | None = None
    stock_actual: Decimal | None = None
    en_negativo: bool = False
    recibido_en: datetime


class CompletarPendienteEntrada(BaseModel):
    cantidad: CantidadPositiva
    cantidad_regalo: CantidadNoNegativa | None = None
    ubicacion_uuid: Uuid | None = None
    vence_el: date | None = None
    producto_uuid: Uuid | None = None
    nota: Annotated[str, StringConstraints(max_length=200)] | None = None


class SugerenciaNegativoSalida(BaseModel):
    producto_uuid: str
    producto_nombre: str
    unidad: Unidad
    stock_actual: Decimal
    pendiente_uuid: str | None = None
    orden_uuid: str | None = None
    proveedor: str
    cantidad_pedida: str | None = None
    estado_pedido: str
    fecha_pedido: date | None = None
    mensaje: str
