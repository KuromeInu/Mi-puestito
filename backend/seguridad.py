"""Login simple por usuario + PIN.

Nada de contraseñas complejas ni registro: el vendedor no tiene experiencia
técnica (AGENTS.md). Cada usuario queda ligado a un único proyecto — entrar
como "anita" da acceso SOLO a los datos de Anita, nunca a los de demo.

Regla del repo: "No almacenar credenciales en el repo". Por eso:
- La cuenta "demo" tiene un PIN fijo y público (0000): no protege nada real.
- La cuenta del proyecto real se genera sola en el primer arranque (o se
  toma de una variable de entorno) y se guarda con hash, nunca en claro.
"""

import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from dataclasses import dataclass

from fastapi import Depends, Header, HTTPException

from proyectos import PROYECTOS, proyecto_valido
from rutas import ruta_secreto, ruta_usuarios

PIN_DEMO_FIJO = "0000"
DURACION_TOKEN_SEGUNDOS = 12 * 60 * 60  # una jornada de trabajo

# Límite de intentos (D-04): un PIN de 6 dígitos tiene un millón de
# combinaciones. Tras INTENTOS_LIBRES fallos seguidos, el usuario queda en
# espera, y cada nuevo fallo duplica la espera (tope: ESPERA_MAXIMA).
INTENTOS_LIBRES = 5
ESPERA_INICIAL_SEGUNDOS = 30
ESPERA_MAXIMA_SEGUNDOS = 15 * 60

# Roles (ADR-059, ADR-066). Son escalonados: cada uno puede lo del anterior.
# vendedor: zona Vender (ventas, fiados, caja del día, gastos)
# gestor:   + zona Gestionar (productos, ingresos, salidas sin venta, traslados, compras)
# dueno:    + ¿Cómo me va?, usuarios, puestos que venden o almacenan, respaldo, llave de IA
ROLES = ("vendedor", "gestor", "dueno")
NIVEL_ROL = {rol: nivel for nivel, rol in enumerate(ROLES)}
# Las cuentas creadas antes de los roles eran el único operador: quedan como dueño
ROL_POR_DEFECTO = "dueno"
NOMBRE_ROL = {"vendedor": "Vende", "gestor": "Gestiona", "dueno": "Dueño"}

# "local" = escritorio y desarrollo; "production" = servidor en la nube
ENTORNO = os.environ.get("MI_PUESTITO_ENTORNO", "local").strip().lower()


def _hash_pin(pin: str, sal: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), sal.encode(), 100_000).hex()


def _generar_pin() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _cargar_usuarios() -> dict:
    ruta = ruta_usuarios()
    if ruta.exists():
        return json.loads(ruta.read_text())
    return {}


def _guardar_usuarios(usuarios: dict) -> None:
    # Se escribe aparte y se reemplaza de una vez: quien lee en ese momento (cada petición
    # relee el rol) ve el archivo anterior o el nuevo, nunca uno a medias
    ruta = ruta_usuarios()
    temporal = ruta.with_name(ruta.name + ".tmp")
    temporal.write_text(json.dumps(usuarios, indent=2))
    os.replace(temporal, ruta)


def asegurar_usuarios_iniciales() -> None:
    """Crea las cuentas base la primera vez que arranca el programa.

    "demo" siempre con el mismo PIN público. El proyecto real toma su PIN de
    MI_PUESTITO_ANITA_PIN si está definida; si no, genera una al azar y la
    imprime una sola vez para que el dueño del negocio la anote.
    """
    usuarios = _cargar_usuarios()
    cambios = False

    if "demo" not in usuarios:
        sal = secrets.token_hex(16)
        usuarios["demo"] = {
            "proyecto": "demo",
            "sal": sal,
            "pin_hash": _hash_pin(PIN_DEMO_FIJO, sal),
        }
        cambios = True

    # Cuentas de práctica para probar los roles con la demo (mismo PIN público)
    for nombre, rol in (("demo-gestor", "gestor"), ("demo-vende", "vendedor")):
        if nombre not in usuarios:
            sal = secrets.token_hex(16)
            usuarios[nombre] = {
                "proyecto": "demo", "sal": sal, "pin_hash": _hash_pin(PIN_DEMO_FIJO, sal), "rol": rol,
            }
            cambios = True

    if "anita" not in usuarios:
        pin = os.environ.get("MI_PUESTITO_ANITA_PIN")
        if not pin:
            pin = _generar_pin()
            print(
                "\n"
                "==========================================================\n"
                " Se creó el acceso de Anita. PIN de ingreso (guárdalo):\n"
                f"   Usuario: anita   PIN: {pin}\n"
                "==========================================================\n"
            )
        sal = secrets.token_hex(16)
        usuarios["anita"] = {
            "proyecto": "anita",
            "sal": sal,
            "pin_hash": _hash_pin(pin, sal),
        }
        cambios = True

    if cambios:
        _guardar_usuarios(usuarios)


@dataclass
class _Intentos:
    fallos: int = 0
    bloqueado_hasta: float = 0.0


_intentos: dict[str, _Intentos] = {}
_candado_intentos = threading.Lock()


class DemasiadosIntentos(Exception):
    def __init__(self, segundos: int):
        super().__init__(f"espera {segundos} s")
        self.segundos = segundos


def _registrar_fallo(nombre_usuario: str) -> None:
    with _candado_intentos:
        estado = _intentos.setdefault(nombre_usuario, _Intentos())
        estado.fallos += 1
        exceso = estado.fallos - INTENTOS_LIBRES
        if exceso >= 0:
            espera = min(ESPERA_INICIAL_SEGUNDOS * 2**exceso, ESPERA_MAXIMA_SEGUNDOS)
            estado.bloqueado_hasta = time.monotonic() + espera


@dataclass(frozen=True)
class Cuenta:
    """Quién está usando la app: su negocio, su usuario y su rol."""

    proyecto: str
    usuario: str
    rol: str

    def puede(self, rol_minimo: str) -> bool:
        return NIVEL_ROL[self.rol] >= NIVEL_ROL[rol_minimo]


def rol_de(datos_usuario: dict) -> str:
    rol = datos_usuario.get("rol", ROL_POR_DEFECTO)
    return rol if rol in NIVEL_ROL else ROL_POR_DEFECTO


def autenticar(nombre_usuario: str, pin: str) -> Cuenta | None:
    """Como `verificar_credenciales`, pero devuelve la cuenta completa (con su rol)."""
    proyecto = verificar_credenciales(nombre_usuario, pin)
    if proyecto is None:
        return None
    return Cuenta(proyecto, nombre_usuario, rol_de(_cargar_usuarios()[nombre_usuario]))


def verificar_credenciales(nombre_usuario: str, pin: str) -> str | None:
    """Devuelve la clave del proyecto si el PIN es correcto; si no, None.

    Lanza `DemasiadosIntentos` si el usuario está en espera por fallos
    seguidos (el PIN ni se evalúa: no se puede seguir adivinando).
    """
    with _candado_intentos:
        estado = _intentos.get(nombre_usuario)
        if estado is not None and estado.bloqueado_hasta > time.monotonic():
            raise DemasiadosIntentos(int(estado.bloqueado_hasta - time.monotonic()) + 1)

    usuarios = _cargar_usuarios()
    usuario = usuarios.get(nombre_usuario)
    if usuario is None:
        _registrar_fallo(nombre_usuario)
        return None
    calculado = _hash_pin(pin, usuario["sal"])
    if not hmac.compare_digest(calculado, usuario["pin_hash"]):
        _registrar_fallo(nombre_usuario)
        return None
    with _candado_intentos:
        _intentos.pop(nombre_usuario, None)
    return usuario["proyecto"]


def cuentas_registradas() -> list[tuple[str, str]]:
    """(usuario, proyecto) de cada cuenta; demo primero. Sin datos secretos."""
    usuarios = _cargar_usuarios()
    return sorted(
        ((nombre, datos["proyecto"]) for nombre, datos in usuarios.items()),
        key=lambda par: (not par[0].startswith("demo"), par[0]),
    )


# ---- Usuarios del negocio (solo el dueño los administra, ADR-059) ----

PATRON_USUARIO = r"^[a-z0-9][a-z0-9_-]{1,29}$"


class ErrorDeUsuarios(Exception):
    def __init__(self, mensaje: str, codigo: int = 409):
        super().__init__(mensaje)
        self.mensaje = mensaje
        self.codigo = codigo


_candado_usuarios = threading.Lock()
MAX_USUARIOS_POR_NEGOCIO = 20


def _exigir_negocio_real(proyecto: str) -> None:
    """En la práctica el PIN 0000 es público: nadie cambia sus cuentas ni crea otras que
    aparecerían en la pantalla de ingreso de todos (revisión 2026-12-10)."""
    negocio = PROYECTOS.get(proyecto)
    if negocio is None or not negocio.es_real:
        raise ErrorDeUsuarios(
            "En la práctica las cuentas no se cambian. Para probar cada rol, entra como "
            "demo-gestor o demo-vende con el PIN 0000.",
            403,
        )


def usuarios_del_proyecto(proyecto: str) -> list[tuple[str, str]]:
    """(usuario, rol) de las cuentas de un negocio. Nunca PIN, hash ni sal."""
    return sorted(
        (nombre, rol_de(datos))
        for nombre, datos in _cargar_usuarios().items()
        if datos["proyecto"] == proyecto
    )


def _quedaria_sin_dueno(usuarios: dict, proyecto: str, sin: str) -> bool:
    return not any(
        nombre != sin and datos["proyecto"] == proyecto and rol_de(datos) == "dueno"
        for nombre, datos in usuarios.items()
    )


def crear_usuario(proyecto: str, nombre_usuario: str, rol: str, pin: str) -> None:
    if rol not in NIVEL_ROL:
        raise ErrorDeUsuarios("Ese rol no existe.", 422)
    _exigir_negocio_real(proyecto)
    with _candado_usuarios:
        usuarios = _cargar_usuarios()
        if nombre_usuario in usuarios:
            raise ErrorDeUsuarios(f"Ya existe un usuario llamado «{nombre_usuario}».")
        if sum(d["proyecto"] == proyecto for d in usuarios.values()) >= MAX_USUARIOS_POR_NEGOCIO:
            raise ErrorDeUsuarios(f"Un negocio puede tener hasta {MAX_USUARIOS_POR_NEGOCIO} personas.")
        sal = secrets.token_hex(16)
        usuarios[nombre_usuario] = {
            "proyecto": proyecto, "sal": sal, "pin_hash": _hash_pin(pin, sal), "rol": rol,
        }
        _guardar_usuarios(usuarios)


def cambiar_usuario(proyecto: str, nombre_usuario: str, rol: str | None, pin: str | None) -> None:
    _exigir_negocio_real(proyecto)
    with _candado_usuarios:
        usuarios = _cargar_usuarios()
        datos = usuarios.get(nombre_usuario)
        if datos is None or datos["proyecto"] != proyecto:
            raise ErrorDeUsuarios("No encontramos ese usuario.", 404)
        if rol is not None:
            if rol not in NIVEL_ROL:
                raise ErrorDeUsuarios("Ese rol no existe.", 422)
            if rol != "dueno" and _quedaria_sin_dueno(usuarios, proyecto, nombre_usuario):
                raise ErrorDeUsuarios("El negocio necesita al menos un dueño.")
            datos["rol"] = rol
        if pin is not None:
            datos["sal"] = secrets.token_hex(16)
            datos["pin_hash"] = _hash_pin(pin, datos["sal"])
        _guardar_usuarios(usuarios)


def quitar_usuario(proyecto: str, nombre_usuario: str) -> None:
    _exigir_negocio_real(proyecto)
    with _candado_usuarios:
        usuarios = _cargar_usuarios()
        datos = usuarios.get(nombre_usuario)
        if datos is None or datos["proyecto"] != proyecto:
            return  # quitar dos veces no falla
        if _quedaria_sin_dueno(usuarios, proyecto, nombre_usuario):
            raise ErrorDeUsuarios("El negocio necesita al menos un dueño.")
        del usuarios[nombre_usuario]
        _guardar_usuarios(usuarios)


# ---- Token de sesión ----
# Firmado con HMAC (sin librerías externas): suficiente para una app de
# escritorio de un solo dispositivo, que solo escucha en 127.0.0.1.

LARGO_MINIMO_SECRETO = 32


class ConfiguracionInsegura(RuntimeError):
    """Producción sin un secreto de firma propio: no se arranca."""


def _secreto_de_firma() -> bytes:
    """Llave HMAC de los tokens.

    `or` y no el default de `get`: una variable definida pero vacía (como
    en config/.env.example) devolvería "" y los tokens se firmarían con una
    llave vacía, falsificables por cualquiera.

    En "production" (servidor en la nube, D-09) el secreto es obligatorio: uno
    al azar cerraría todas las sesiones en cada reinicio o despliegue, y uno
    corto se adivina. En "local" (escritorio) se genera una vez y se guarda en la
    carpeta de datos: reiniciar el programa no cierra la sesión del operador (D-13).
    """
    configurado = os.environ.get("MI_PUESTITO_SECRETO") or ""
    if ENTORNO == "production" and len(configurado) < LARGO_MINIMO_SECRETO:
        raise ConfiguracionInsegura(
            f"En producción MI_PUESTITO_SECRETO debe tener al menos {LARGO_MINIMO_SECRETO} "
            'caracteres. Genera uno con: python -c "import secrets; print(secrets.token_hex(32))"'
        )
    return (configurado or _secreto_local()).encode()


def _secreto_local() -> str:
    """El secreto guardado de esta instalación; lo crea la primera vez."""
    ruta = ruta_secreto()
    try:
        guardado = ruta.read_text(encoding="utf-8").strip()
        if len(guardado) >= LARGO_MINIMO_SECRETO:
            return guardado
    except OSError:
        pass
    nuevo = secrets.token_hex(32)
    try:
        ruta.write_text(nuevo, encoding="utf-8")
    except OSError:
        pass  # sin permiso de escritura la app funciona igual: la sesión dura hasta reiniciar
    return nuevo


_SECRETO = _secreto_de_firma()


def crear_token(proyecto: str, usuario: str | None = None, rol: str = ROL_POR_DEFECTO) -> str:
    """Token `proyecto:usuario:rol:vence:firma` (ADR-059).

    Sin usuario, es la cuenta principal del proyecto (la que se llama como él).
    El rol viaja en el token, pero al verificarlo manda el de `usuarios.json`:
    si el dueño cambia o quita a alguien, vale desde la siguiente petición.
    """
    vence = int(time.time()) + DURACION_TOKEN_SEGUNDOS
    usuario = usuario or proyecto
    cuerpo = f"{proyecto}:{usuario}:{rol}:{vence}"
    return f"{cuerpo}:{_firmar(cuerpo, _sal_vigente(_cargar_usuarios(), proyecto, usuario))}"


def _sal_vigente(usuarios: dict, proyecto: str, usuario: str) -> str:
    """La sal del PIN actual de esa persona ("" si no hay usuarios guardados).

    Cambiar el PIN genera otra sal: la firma de los tokens anteriores deja de cuadrar y esas
    sesiones se cierran en su siguiente petición (D-68), sin guardar una lista de sesiones.
    """
    datos = usuarios.get(usuario)
    if datos is None or datos.get("proyecto") != proyecto:
        return ""
    return datos.get("sal", "")


def _firmar(cuerpo: str, sal: str) -> str:
    return hmac.new(_SECRETO, f"{cuerpo}:{sal}".encode(), hashlib.sha256).hexdigest()


@dataclass
class SesionInvalida(Exception):
    motivo: str


def _verificar_token(token: str) -> Cuenta:
    try:
        proyecto, usuario, rol, vence, firma = token.split(":")
    except ValueError:
        # Un token de antes de los roles (`proyecto:vence:firma`) cae aquí: se vuelve a ingresar una vez
        raise SesionInvalida("la sesión cambió de formato, vuelve a ingresar") from None

    cuerpo = f"{proyecto}:{usuario}:{rol}:{vence}"
    usuarios = _cargar_usuarios()
    if not hmac.compare_digest(firma, _firmar(cuerpo, _sal_vigente(usuarios, proyecto, usuario))):
        # Token falsificado, o de antes de un cambio de PIN de esa persona: las dos se resuelven igual
        raise SesionInvalida("la sesión ya no es válida, vuelve a ingresar")
    if int(vence) < time.time():
        raise SesionInvalida("la sesión venció, vuelve a ingresar")
    if not proyecto_valido(proyecto):
        raise SesionInvalida("proyecto desconocido")
    if usuarios:
        # Manda lo guardado: un usuario quitado o con otro rol no sigue con el de su token
        datos = usuarios.get(usuario)
        if datos is None or datos["proyecto"] != proyecto:
            raise SesionInvalida("ese usuario ya no existe, vuelve a ingresar")
        rol = rol_de(datos)
    elif rol not in NIVEL_ROL:
        raise SesionInvalida("rol desconocido")
    return Cuenta(proyecto, usuario, rol)


def cuenta_autenticada(authorization: str | None = Header(default=None)) -> Cuenta:
    """Dependencia de FastAPI: exige `Authorization: Bearer <token>` válido
    y devuelve la cuenta (negocio, usuario y rol)."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Falta iniciar sesión")
    token = authorization.removeprefix("Bearer ").strip()
    try:
        return _verificar_token(token)
    except SesionInvalida as error:
        raise HTTPException(status_code=401, detail=error.motivo) from error


def proyecto_autenticado(cuenta: Cuenta = Depends(cuenta_autenticada)) -> str:
    """Dependencia de FastAPI: la clave del proyecto (demo / anita) al que da acceso el token."""
    return cuenta.proyecto


def exigir_rol(rol_minimo: str):
    """Dependencia: solo deja pasar a ese rol o a uno mayor (ADR-059).

    La pantalla esconde lo que el rol no ve, pero quien decide es el servidor.
    """
    if rol_minimo not in NIVEL_ROL:
        raise ValueError(rol_minimo)

    def _dependencia(cuenta: Cuenta = Depends(cuenta_autenticada)) -> Cuenta:
        if not cuenta.puede(rol_minimo):
            raise HTTPException(
                status_code=403,
                detail=(
                    "Tu usuario no tiene permiso para esto. "
                    f"Pídeselo a alguien con el rol «{NOMBRE_ROL[rol_minimo]}»."
                ),
            )
        return cuenta

    return _dependencia


solo_gestor = exigir_rol("gestor")
solo_dueno = exigir_rol("dueno")
