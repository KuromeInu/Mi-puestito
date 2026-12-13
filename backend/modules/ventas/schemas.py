"""Esquemas Pydantic del módulo Ventas.

Contrato de dinero (ADR-033): los montos viajan como string decimal
("485.50"), nunca como float. Identidad pública: `uuid` (ADR-032); el id
entero es interno y no sale de la API.
"""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_serializer, model_validator

from .models import EstadoAnulacionVenta, EstadoVenta, MetodoPago, TipoVenta

Uuid = Annotated[str, StringConstraints(pattern=r"^[0-9a-fA-F-]{36}$")]
Texto = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
MontoPositivo = Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=2)]
MontoNoNegativo = Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=2)]


class _Operacion(BaseModel):
    """Base de toda escritura: la hora en que ocurrió en el dispositivo.

    Sin red la operación se envía después; `ocurrido_en` conserva la hora
    real. El usuario nunca la escribe: la pone la app.
    """

    ocurrido_en: datetime | None = None


# ---- Clientes ----

class ClienteEntrada(_Operacion):
    uuid: Uuid
    nombre: Texto
    telefono: Annotated[str, StringConstraints(max_length=20)] | None = None
    limite_credito: MontoPositivo | None = None


class ClienteCambios(BaseModel):
    nombre: Texto | None = None
    telefono: Annotated[str, StringConstraints(max_length=20)] | None = None
    limite_credito: MontoPositivo | None = None
    quitar_limite: bool = False


class ClienteSalida(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uuid: str
    nombre: str
    telefono: str | None
    limite_credito: Decimal | None
    creado_en: datetime


class ClienteConDeuda(ClienteSalida):
    # Negativo = saldo a favor: el cliente pagó de más y se le descuenta del
    # siguiente fiado (la deuda nunca se guarda, se deriva de ventas − abonos)
    deuda: Decimal
    # Siempre ≥ 0; el signo de la deuda se conserva en `deuda`
    saldo_a_favor: Decimal = Decimal(0)

    @model_validator(mode="after")
    def derivar_saldo(self) -> "ClienteConDeuda":
        self.saldo_a_favor = -self.deuda if self.deuda < 0 else Decimal(0)
        return self

    @field_serializer("saldo_a_favor")
    def _saldo_con_dos_decimales(self, valor: Decimal) -> str:
        return f"{abs(valor):.2f}"


# ---- Ventas ----

class VentaEntrada(_Operacion):
    uuid: Uuid
    tipo: TipoVenta
    cliente_uuid: Uuid | None = None
    nombre_orden: Texto | None = None
    # Solo venta rápida: el monto cobrado y cómo se cobró
    monto: MontoPositivo | None = None
    metodo_pago: MetodoPago | None = None
    # Dónde se vende (D-58): el puesto que el celular tiene elegido. Opcional
    puesto_uuid: Uuid | None = None


class ItemEntrada(_Operacion):
    uuid: Uuid
    nombre_producto: Texto
    cantidad: Annotated[str, StringConstraints(max_length=60)] | None = None
    monto: MontoNoNegativo
    # Opcional: si Inventario está activo, se descuenta cantidad_num del stock
    producto_uuid: Uuid | None = None
    cantidad_num: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=3)] | None = None


class CobroEntrada(_Operacion):
    """Cobro de una orden. Idempotente por `uuid`: reenviar el mismo cobro
    (mismo uuid) devuelve 200 sin duplicar. Un uuid distinto sobre una venta
    ya cobrada → 409."""
    uuid: Uuid
    metodo_pago: MetodoPago = MetodoPago.EFECTIVO
    # El total que el operador vio al cobrar. Si el servidor ya no lo tiene
    # (llegó otro producto), el cobro se rechaza (409) en vez de descuadrar.
    monto_esperado: MontoNoNegativo | None = None


class FiarEntrada(_Operacion):
    # Una orden activa se puede "apuntar" a un cliente al final ("fíamelo")
    cliente_uuid: Uuid | None = None


class AnularCobroEntrada(_Operacion):
    """Anulación de cobro (Orden 11, paso 4). Motivo obligatorio: el Pago no
    se borra, queda ANULADO con hora y autor; el stock vuelve por eventos."""
    uuid: Uuid
    motivo: Texto


class AbonoEntrada(_Operacion):
    uuid: Uuid
    cliente_uuid: Uuid
    monto: MontoPositivo
    metodo_pago: MetodoPago = MetodoPago.EFECTIVO
    # Si true, el abono puede ser mayor que la deuda actual y el exceso
    # queda como saldo a favor del cliente (se descuenta del siguiente fiado)
    a_favor: bool = False


class ItemVentaSalida(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uuid: str
    nombre_producto: str
    cantidad: str | None
    monto: Decimal
    producto_uuid: str | None
    cantidad_num: Decimal | None


class VentaSalida(BaseModel):
    uuid: str
    tipo: TipoVenta
    cliente_uuid: str | None
    cliente_nombre: str | None
    nombre_orden: str | None
    estado: EstadoVenta
    monto_total: Decimal
    metodo_pago: MetodoPago | None
    abierta_en: datetime
    cerrada_en: datetime | None
    puesto_uuid: str | None = None
    # Marca de anulación de cobro (Orden 11, paso 4). NULL = nunca anulada.
    estado_anulacion: EstadoAnulacionVenta | None = None
    items: list[ItemVentaSalida]
    # Solo fiado: cuánto debe el cliente en total (derivado, nunca guardado)
    deuda_cliente: Decimal | None = None


class ResultadoVenta(BaseModel):
    """Respuesta de toda operación de escritura sobre una venta."""

    venta: VentaSalida
    # Avisos en lenguaje simple: límite de crédito, stock que quedó negativo…
    avisos: list[str] = []


class AbonoSalida(BaseModel):
    uuid: str
    cliente_uuid: str
    monto: Decimal
    metodo_pago: MetodoPago
    creado_en: datetime
    deuda_restante: Decimal
    avisos: list[str] = []


class AnularCobroSalida(BaseModel):
    uuid: str
    venta_uuid: str
    monto: Decimal
    metodo_pago: MetodoPago
    creado_en: datetime
    anulado_en: datetime | None
    motivo: str | None
    autor: str | None


class ItemCuentaSalida(BaseModel):
    """Un producto de un fiado en el estado de cuenta. Dinero sin signo."""

    model_config = ConfigDict(from_attributes=True)

    nombre_producto: str
    cantidad: str | None
    monto: Decimal


class MovimientoCuentaSalida(BaseModel):
    """Un movimiento de la cuenta del cliente (Orden 15.4).

    `monto` viaja **sin signo** (siempre ≥ 0): el sentido lo da `tipo`
    (`fiado` suma deuda, `abono` la baja). `saldo_despues` sí lleva signo:
    positivo = el cliente debía eso tras el movimiento; negativo = tenía
    saldo a favor; 0 = sin deuda. `items` solo trae detalle en `fiado`;
    en `abono` es `null`.
    """

    tipo: Literal["fiado", "abono"]
    fecha: datetime
    monto: Decimal
    items: list[ItemCuentaSalida] | None = None
    saldo_despues: Decimal
