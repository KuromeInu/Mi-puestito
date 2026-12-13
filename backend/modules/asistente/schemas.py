"""Esquemas del Asistente."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints

Texto = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class TurnoPrevio(BaseModel):
    """Un mensaje anterior de la conversación, para que el Asistente tenga memoria."""

    rol: Literal["operador", "asistente"]
    # Se recorta en vez de rechazar: una respuesta larga del Asistente no debe
    # impedir hacer la siguiente pregunta
    texto: Annotated[str, BeforeValidator(lambda valor: str(valor)[:1000])]


class PreguntaEntrada(BaseModel):
    # Una pregunta del puesto cabe de sobra en 500 caracteres; el tope evita
    # enviar textos enormes (y su costo) al proveedor de IA
    mensaje: Texto
    historial: list[TurnoPrevio] = Field(default_factory=list, max_length=12)
    # Qué pantalla tiene abierta el operador: para decirle "toca este botón" donde está (ADR-047)
    # Texto corto y no una lista cerrada: una pantalla nueva en la app no debe romper la pregunta
    # (antes daba «Revisa estos datos: pantalla_actual» en Traslados, Ingresos, Equipos…)
    pantalla_actual: str | None = Field(None, max_length=30, pattern=r"^[a-z_-]+$")
    # Hay una orden que el Asistente llenó y espera «Guardar orden» (Orden 6): "guárdala" no pide productos
    orden_llenada_pendiente: bool = False
    # Hay una ficha de producto que el Asistente llenó en Inventario y espera «Guardar producto»
    producto_llenado_pendiente: bool = False


class LlaveEntrada(BaseModel):
    # Sin restricciones de Pydantic a propósito: un 422 repetiría la llave en su
    # respuesta. El largo se valida en el router, con un mensaje que no la incluye.
    llave: str


class EstadoAsistente(BaseModel):
    """Nunca lleva la llave: solo si hay una y si se puede guardar desde la pantalla."""

    listo: bool
    puede_guardar_llave: bool
    llave_guardada: bool
    voz_local: bool = False


class HablarEntrada(BaseModel):
    """Texto de la respuesta que se convierte a audio con Piper en el servidor del puesto."""

    texto: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class AccionSugerida(BaseModel):
    """Un botón que el Asistente propone. Si `automatica`, el operador pidió ir o hacer algo
    y la app abre esa pantalla sola, con el Asistente a la vista (ADR-047)."""

    tipo: Literal["ir_a", "resaltar"]
    pantalla: str
    etiqueta: str
    automatica: bool = False
    # Solo en "resaltar": el data-ai-id de la parte de la pantalla que se señala
    apartado: str | None = None


class ItemBorrador(BaseModel):
    nombre: str
    # Texto decimal ("2", "1.5"): la app lo lee en la unidad del producto
    cantidad: str
    # Precio de UNA unidad, solo si el operador lo dijo; si no, la app propone el del inventario
    precio: str | None = None


class BorradorVenta(BaseModel):
    """Una orden que el Asistente llenó y el operador revisa y guarda (ADR-049)."""

    items: list[ItemBorrador]
    # Para quién es ("Sra. Bertha"), si el operador lo dijo: será el nombre de la orden
    para: str | None = None


class FormularioLlenado(BaseModel):
    """Un pago, gasto, merma o producto que el Asistente llenó; el operador lo guarda (D-28)."""

    tipo: Literal["abono", "gasto", "merma", "producto"]
    # abono: a quién; merma/producto: qué producto (nombre que dijo el operador o del inventario)
    cliente: str | None = None
    producto: str | None = None
    # Solo si el operador lo dijo; si no, el campo queda para que lo escriba él
    monto: str | None = None
    cantidad: str | None = None
    medio: Literal["efectivo", "yape_plin"] | None = None
    ambito: Literal["puesto", "hogar"] | None = None
    categoria: str | None = None
    nota: str | None = None
    unidad: Literal["unidad", "kg", "litro"] | None = None
    stock_minimo: str | None = None
    codigo_barras: str | None = None
    tiene_vencimiento: bool | None = None


class RespuestaSalida(BaseModel):
    respuesta: str
    acciones: list[AccionSugerida] = []
    borrador: BorradorVenta | None = None
    formulario: FormularioLlenado | None = None
    # Lo que el Asistente anotó con esta respuesta para recordarlo (D-26): la app dice "Lo anoté"
    recordado: list["RecuerdoAnotado"] = []
    # Pidió guardar la orden llenada (Orden 7, enmienda ADR-049): la app muestra "¿Guardo la venta…?"
    # y guarda solo si la persona dice o toca «Sí». Lo pone una regla fija sobre lo que dijo el
    # operador, nunca el modelo.
    pedir_confirmacion: bool = False
    # Para valorar la respuesta ("Me sirvió" / "No me sirvió")
    id_respuesta: str
    modelo: str


class RecuerdoSalida(BaseModel):
    """Una cosa que el Asistente recuerda del negocio (D-26). El operador la ve y la puede olvidar."""

    uuid: str
    texto: str
    creado_en: datetime


class RecuerdoAnotado(BaseModel):
    """Lo que se anotó con una respuesta. `uuid` es None si al repensar la lista quedó unido a otro."""

    uuid: str | None
    texto: str


class ValoracionEntrada(BaseModel):
    id_respuesta: Annotated[str, StringConstraints(pattern=r"^[0-9a-fA-F-]{36}$")]
    util: bool
