"""Login y usuarios del negocio.

Login simple: usuario + PIN → token ligado a un único proyecto y con el rol de la
cuenta (ADR-059). Las cuentas base (demo y la del negocio real) se crean solas en
`seguridad.asegurar_usuarios_iniciales()`; las demás las crea el dueño aquí.
"""

from fastapi import APIRouter, Depends, HTTPException, Response, status

from proyectos import PROYECTOS
from seguridad import (
    Cuenta,
    DemasiadosIntentos,
    ErrorDeUsuarios,
    autenticar,
    cambiar_usuario,
    crear_token,
    crear_usuario,
    cuenta_autenticada,
    cuentas_registradas,
    quitar_usuario,
    rol_de,
    solo_dueno,
    usuarios_del_proyecto,
)
from seguridad import _cargar_usuarios as _usuarios_guardados

from .schemas import (
    CuentaActual,
    CuentaVisible,
    IngresoEntrada,
    IngresoSalida,
    UsuarioCambios,
    UsuarioEntrada,
    UsuarioSalida,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _http(error: ErrorDeUsuarios) -> HTTPException:
    return HTTPException(status_code=error.codigo, detail=error.mensaje)


@router.post("/ingresar", response_model=IngresoSalida)
def ingresar(datos: IngresoEntrada) -> IngresoSalida:
    try:
        cuenta = autenticar(datos.nombre_usuario, datos.pin)
    except DemasiadosIntentos as espera:
        raise HTTPException(
            status_code=429,
            detail=f"Demasiados intentos con PIN incorrecto. Espera {espera.segundos} segundos.",
            headers={"Retry-After": str(espera.segundos)},
        ) from espera
    if cuenta is None:
        raise HTTPException(status_code=401, detail="Usuario o PIN incorrecto")

    proyecto = PROYECTOS[cuenta.proyecto]
    return IngresoSalida(
        token=crear_token(proyecto.clave, cuenta.usuario, cuenta.rol),
        proyecto=proyecto.clave,
        nombre_proyecto=proyecto.nombre,
        es_real=proyecto.es_real,
        usuario=cuenta.usuario,
        rol=cuenta.rol,
    )


@router.get("/cuentas", response_model=list[CuentaVisible])
def cuentas() -> list[CuentaVisible]:
    """Cuentas que pueden ingresar, para la pantalla de ingreso.

    Así el frontend no tiene escrito en su código el nombre de ningún negocio
    real (repo público). Nunca incluye PIN, hash ni sal.
    """
    guardados = _usuarios_guardados()
    return [
        CuentaVisible(
            nombre_usuario=usuario,
            nombre_proyecto=PROYECTOS[proyecto].nombre,
            es_real=PROYECTOS[proyecto].es_real,
            rol=rol_de(guardados.get(usuario, {})),
        )
        for usuario, proyecto in cuentas_registradas()
        if proyecto in PROYECTOS
    ]


@router.get("/yo", response_model=CuentaActual)
def yo(cuenta: Cuenta = Depends(cuenta_autenticada)) -> CuentaActual:
    """Quién soy y qué rol tengo ahora (si el dueño lo cambió, se ve aquí)."""
    return CuentaActual(usuario=cuenta.usuario, rol=cuenta.rol)


# ---- Usuarios del negocio: solo el dueño ----

@router.get("/usuarios", response_model=list[UsuarioSalida])
def listar_usuarios(cuenta: Cuenta = Depends(solo_dueno)) -> list[UsuarioSalida]:
    return [UsuarioSalida(nombre_usuario=n, rol=r) for n, r in usuarios_del_proyecto(cuenta.proyecto)]


@router.post("/usuarios", response_model=UsuarioSalida, status_code=status.HTTP_201_CREATED)
def nuevo_usuario(datos: UsuarioEntrada, cuenta: Cuenta = Depends(solo_dueno)) -> UsuarioSalida:
    try:
        crear_usuario(cuenta.proyecto, datos.nombre_usuario, datos.rol, datos.pin)
    except ErrorDeUsuarios as error:
        raise _http(error) from error
    return UsuarioSalida(nombre_usuario=datos.nombre_usuario, rol=datos.rol)


@router.patch("/usuarios/{nombre_usuario}", response_model=UsuarioSalida)
def editar_usuario(
    nombre_usuario: str, cambios: UsuarioCambios, cuenta: Cuenta = Depends(solo_dueno)
) -> UsuarioSalida:
    try:
        cambiar_usuario(cuenta.proyecto, nombre_usuario, cambios.rol, cambios.pin)
    except ErrorDeUsuarios as error:
        raise _http(error) from error
    rol = dict(usuarios_del_proyecto(cuenta.proyecto))[nombre_usuario]
    return UsuarioSalida(nombre_usuario=nombre_usuario, rol=rol)


@router.delete("/usuarios/{nombre_usuario}", status_code=status.HTTP_204_NO_CONTENT)
def borrar_usuario(nombre_usuario: str, cuenta: Cuenta = Depends(solo_dueno)) -> Response:
    if nombre_usuario == cuenta.usuario:
        raise HTTPException(status_code=409, detail="No puedes quitarte a ti mismo.")
    try:
        quitar_usuario(cuenta.proyecto, nombre_usuario)
    except ErrorDeUsuarios as error:
        raise _http(error) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
