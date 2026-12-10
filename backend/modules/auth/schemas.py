"""Esquemas del login y de los usuarios del negocio (ADR-059)."""

from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, StringConstraints

from seguridad import PATRON_USUARIO

Rol = Literal["vendedor", "gestor", "dueno"]
# "Rosa " y "rosa" son la misma cuenta: se guarda en minúsculas, sin espacios
NombreUsuario = Annotated[
    str,
    BeforeValidator(lambda v: v.strip().lower() if isinstance(v, str) else v),
    StringConstraints(pattern=PATRON_USUARIO),
]
Pin = Annotated[str, StringConstraints(pattern=r"^\d{4,6}$")]


class IngresoEntrada(BaseModel):
    nombre_usuario: str
    pin: str


class CuentaVisible(BaseModel):
    """Lo que la pantalla de ingreso necesita para mostrar un botón por cuenta."""

    nombre_usuario: str
    nombre_proyecto: str
    es_real: bool
    rol: Rol = "dueno"


class IngresoSalida(BaseModel):
    token: str
    proyecto: str
    nombre_proyecto: str
    es_real: bool
    usuario: str
    rol: Rol


class CuentaActual(BaseModel):
    usuario: str
    rol: Rol


class UsuarioSalida(BaseModel):
    nombre_usuario: str
    rol: Rol


class UsuarioEntrada(BaseModel):
    nombre_usuario: NombreUsuario
    rol: Rol
    pin: Pin


class UsuarioCambios(BaseModel):
    rol: Rol | None = None
    pin: Pin | None = None
