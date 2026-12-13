"""Modo red local con HTTPS (ADR-058, ADR-067).

Los certificados de prueba se generan en cada corrida (autofirmados, con `cryptography`):
nunca se guarda una llave en el repo.
"""

import os
import socket
import ssl
import sys
import threading
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
import uvicorn
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID
from fastapi import FastAPI
from fastapi.testclient import TestClient

import red
import servidor_puesto

NOMBRE = "puesto.ejemplo.pe"
AHORA = datetime(2026, 12, 11, 12, 0, tzinfo=UTC)


def crear_certificado(
    carpeta: Path,
    nombres: list[str],
    vence: datetime | None = None,
    desde: datetime | None = None,
) -> tuple[Path, Path]:
    """Certificado autofirmado + llave con permisos 600, como los deja el script del puesto."""
    llave = ec.generate_private_key(ec.SECP256R1())
    sujeto = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, nombres[0] if nombres else "sin-nombre")])
    inicio = desde or datetime.now(UTC) - timedelta(days=1)
    constructor = (
        x509.CertificateBuilder()
        .subject_name(sujeto)
        .issuer_name(sujeto)
        .public_key(llave.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(inicio)
        .not_valid_after(vence or datetime.now(UTC) + timedelta(days=90))
    )
    if nombres:
        constructor = constructor.add_extension(
            x509.SubjectAlternativeName([x509.DNSName(n) for n in nombres]), critical=False
        )
    certificado = constructor.sign(llave, hashes.SHA256())
    carpeta.mkdir(parents=True, exist_ok=True)
    ruta_cert = carpeta / "puesto.crt"
    ruta_llave = carpeta / "puesto.key"
    ruta_cert.write_bytes(certificado.public_bytes(serialization.Encoding.PEM))
    ruta_llave.write_bytes(
        llave.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    )
    os.chmod(ruta_llave, 0o600)
    return ruta_cert, ruta_llave


def config_lan(carpeta: Path, nombre: str = NOMBRE, **cambios) -> red.ConfigRed:
    entorno = {
        "MI_PUESTITO_RED": "lan",
        "MI_PUESTITO_NOMBRE": nombre,
        "MI_PUESTITO_CERTIFICADO": str(carpeta / "puesto.crt"),
        "MI_PUESTITO_LLAVE": str(carpeta / "puesto.key"),
        **cambios,
    }
    return red.leer_config(entorno)


# ---- Configuración ----


def test_por_defecto_es_una_sola_pc():
    config = red.leer_config({})
    assert config.modo == "local"
    assert not config.es_lan
    assert red.validar(config) is None


def test_el_modo_se_escribe_como_sea_pero_uno_desconocido_no_arranca():
    assert red.leer_config({"MI_PUESTITO_RED": " LAN "}).es_lan
    with pytest.raises(red.ConfiguracionDeRed, match="no existe"):
        red.leer_config({"MI_PUESTITO_RED": "nube"})


@pytest.mark.parametrize("puerto", ["abc", "0", "70000"])
def test_puerto_invalido(puerto):
    with pytest.raises(red.ConfiguracionDeRed):
        red.leer_config({"MI_PUESTITO_PUERTO": puerto})


def test_lan_usa_443_y_la_carpeta_tls_de_los_datos_por_defecto():
    config = red.leer_config({"MI_PUESTITO_RED": "lan", "MI_PUESTITO_NOMBRE": "Puesto.Ejemplo.PE."})
    assert config.puerto == 443
    assert config.escucha == "0.0.0.0"
    assert config.nombre == "puesto.ejemplo.pe"
    assert config.certificado.parent.name == "tls"
    assert config.llave.name == "puesto.key"


# ---- Validación antes de abrir el puerto ----


def test_sin_nombre_no_arranca(tmp_path):
    crear_certificado(tmp_path, [NOMBRE])
    with pytest.raises(red.ConfiguracionDeRed, match="MI_PUESTITO_NOMBRE"):
        red.validar(config_lan(tmp_path, nombre=""))


def test_una_ip_no_sirve_de_nombre(tmp_path):
    crear_certificado(tmp_path, [NOMBRE])
    with pytest.raises(red.ConfiguracionDeRed, match="no una IP"):
        red.validar(config_lan(tmp_path, nombre="192.168.1.10"))


def test_sin_certificado_no_arranca_y_dice_como_pedirlo(tmp_path):
    with pytest.raises(red.ConfiguracionDeRed, match="certificado.sh pedir"):
        red.validar(config_lan(tmp_path))


@pytest.mark.skipif(sys.platform == "win32", reason="permisos POSIX")
def test_llave_legible_por_otros_no_arranca(tmp_path):
    _, llave = crear_certificado(tmp_path, [NOMBRE])
    os.chmod(llave, 0o644)
    with pytest.raises(red.ConfiguracionDeRed, match="chmod 600"):
        red.validar(config_lan(tmp_path))


def test_certificado_de_otro_nombre_no_arranca(tmp_path):
    crear_certificado(tmp_path, ["otro.ejemplo.pe"])
    with pytest.raises(red.ConfiguracionDeRed, match="otro.ejemplo.pe"):
        red.validar(config_lan(tmp_path))


def test_certificado_vencido_no_arranca(tmp_path):
    crear_certificado(
        tmp_path,
        [NOMBRE],
        desde=datetime.now(UTC) - timedelta(days=100),
        vence=datetime.now(UTC) - timedelta(days=1),
    )
    with pytest.raises(red.ConfiguracionDeRed, match="venció"):
        red.validar(config_lan(tmp_path))


def test_archivo_que_no_es_certificado(tmp_path):
    crear_certificado(tmp_path, [NOMBRE])
    (tmp_path / "puesto.crt").write_text("no soy un certificado")
    with pytest.raises(red.ConfiguracionDeRed, match="no se puede leer"):
        red.validar(config_lan(tmp_path))


def test_certificado_valido_dice_cuanto_le_queda(tmp_path):
    crear_certificado(tmp_path, [NOMBRE], vence=AHORA + timedelta(days=60, hours=1))
    info = red.validar(config_lan(tmp_path), ahora=AHORA)
    assert info is not None
    assert info.dias_para_vencer(AHORA) == 60


@pytest.mark.parametrize(
    ("nombre", "cubierto"),
    [
        ("puesto.ejemplo.pe", True),
        ("PUESTO.ejemplo.pe", True),
        ("caja.ejemplo.pe", True),  # comodín
        ("ejemplo.pe", False),  # el comodín no cubre el dominio pelado
        ("a.b.ejemplo.pe", False),  # ni dos niveles
        ("puesto.ejemplo.pe.evil.com", False),
    ],
)
def test_nombres_cubiertos_por_el_certificado(nombre, cubierto):
    assert red.nombre_cubierto(nombre, ("*.ejemplo.pe", "puesto.ejemplo.pe")) is cubierto


# ---- Lo que ve el dueño en /api/salud ----


def test_salud_en_una_sola_pc_no_habla_de_certificado():
    from main import app

    respuesta = TestClient(app).get("/api/salud")
    assert respuesta.status_code == 200
    assert respuesta.json()["red"] == {
        "modo": "local",
        "nombre": None,
        "certificado_vence_en_dias": None,
        "certificado_por_vencer": False,
    }


def test_estado_avisa_desde_10_dias(tmp_path):
    crear_certificado(tmp_path, [NOMBRE], vence=AHORA + timedelta(days=10, hours=1))
    estado = red.estado(config_lan(tmp_path), ahora=AHORA)
    assert estado == {
        "modo": "lan",
        "nombre": NOMBRE,
        "certificado_vence_en_dias": 10,
        "certificado_por_vencer": True,
    }
    crear_certificado(tmp_path, [NOMBRE], vence=AHORA + timedelta(days=11, hours=1))
    assert red.estado(config_lan(tmp_path), ahora=AHORA)["certificado_por_vencer"] is False


def test_estado_sin_certificado_tambien_avisa(tmp_path):
    estado = red.estado(config_lan(tmp_path))
    assert estado["certificado_vence_en_dias"] is None
    assert estado["certificado_por_vencer"] is True


# ---- Solo el nombre del puesto y cabeceras de seguridad ----


def _app_de_prueba(config: red.ConfigRed) -> FastAPI:
    app = FastAPI()
    red.aplicar_modo(app, config)

    @app.get("/hola")
    def hola():
        return {"ok": True}

    return app


def test_lan_rechaza_otros_nombres_contra_dns_rebinding(tmp_path):
    cliente = TestClient(_app_de_prueba(config_lan(tmp_path)), base_url="https://atacante.com")
    assert cliente.get("/hola").status_code == 400


def test_lan_atiende_al_nombre_del_puesto_con_cabeceras_de_seguridad(tmp_path):
    cliente = TestClient(_app_de_prueba(config_lan(tmp_path)), base_url=f"https://{NOMBRE}")
    respuesta = cliente.get("/hola")
    assert respuesta.status_code == 200
    assert respuesta.headers["strict-transport-security"] == "max-age=31536000"
    assert respuesta.headers["x-content-type-options"] == "nosniff"
    assert respuesta.headers["x-frame-options"] == "DENY"
    assert "camera=(self)" in respuesta.headers["permissions-policy"]
    assert "microphone=(self)" in respuesta.headers["permissions-policy"]
    assert "microphone=()" not in respuesta.headers["permissions-policy"]


def test_lan_atiende_a_la_propia_laptop(tmp_path):
    cliente = TestClient(_app_de_prueba(config_lan(tmp_path)), base_url="https://127.0.0.1")
    assert cliente.get("/hola").status_code == 200


def test_local_no_cambia_nada():
    cliente = TestClient(_app_de_prueba(red.leer_config({})), base_url="http://cualquiera")
    respuesta = cliente.get("/hola")
    assert respuesta.status_code == 200
    assert "strict-transport-security" not in respuesta.headers


# ---- Arranque del servidor del puesto ----


def test_servidor_del_puesto_no_arranca_en_modo_local(monkeypatch, capsys):
    monkeypatch.delenv("MI_PUESTITO_RED", raising=False)
    assert servidor_puesto.main() == servidor_puesto.SALIDA_CONFIGURACION
    assert "MI_PUESTITO_RED=lan" in capsys.readouterr().err


def test_servidor_del_puesto_no_arranca_sin_certificado(monkeypatch, tmp_path, capsys):
    monkeypatch.setenv("MI_PUESTITO_RED", "lan")
    monkeypatch.setenv("MI_PUESTITO_NOMBRE", NOMBRE)
    monkeypatch.setenv("MI_PUESTITO_CERTIFICADO", str(tmp_path / "no-existe.crt"))
    monkeypatch.setenv("MI_PUESTITO_LLAVE", str(tmp_path / "no-existe.key"))
    assert servidor_puesto.main() == servidor_puesto.SALIDA_CONFIGURACION
    assert "no arrancó" in capsys.readouterr().err


def _puerto_libre() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_https_de_verdad_con_el_nombre_del_puesto(tmp_path):
    """Un servidor TLS real: el cliente verifica el certificado contra el nombre del puesto."""
    cert, llave = crear_certificado(tmp_path, [NOMBRE])
    config = config_lan(tmp_path)
    red.validar(config)
    servidor = uvicorn.Server(
        uvicorn.Config(
            _app_de_prueba(config),
            host="127.0.0.1",
            port=(puerto := _puerto_libre()),
            ssl_certfile=str(cert),
            ssl_keyfile=str(llave),
            log_level="error",
        )
    )
    hilo = threading.Thread(target=servidor.run, daemon=True)
    hilo.start()
    try:
        for _ in range(100):
            if servidor.started:
                break
            time.sleep(0.05)
        contexto = ssl.create_default_context(cafile=str(cert))
        with socket.create_connection(("127.0.0.1", puerto), timeout=5) as crudo:
            with contexto.wrap_socket(crudo, server_hostname=NOMBRE) as tls:
                assert tls.version() in ("TLSv1.2", "TLSv1.3")
                tls.sendall(f"GET /hola HTTP/1.1\r\nHost: {NOMBRE}\r\nConnection: close\r\n\r\n".encode())
                respuesta = b""
                while bloque := tls.recv(4096):
                    respuesta += bloque
        assert respuesta.startswith(b"HTTP/1.1 200")
        assert b"strict-transport-security" in respuesta.lower()

        # Un nombre que no está en el certificado: el propio TLS lo rechaza
        with socket.create_connection(("127.0.0.1", puerto), timeout=5) as crudo:
            with pytest.raises(ssl.SSLCertVerificationError):
                contexto.wrap_socket(crudo, server_hostname="otro.ejemplo.pe")
    finally:
        servidor.should_exit = True
        hilo.join(timeout=5)


def test_lan_no_atiende_sin_cifrar_aunque_alguien_levante_main_a_mano(tmp_path):
    """uvicorn main:app sin TLS con la configuración del puesto: nada sale en claro."""
    cliente = TestClient(_app_de_prueba(config_lan(tmp_path)), base_url=f"http://{NOMBRE}")
    respuesta = cliente.get("/hola")
    assert respuesta.status_code == 421
    assert "HTTPS" in respuesta.text


def test_llave_que_no_es_del_certificado_no_arranca(tmp_path):
    crear_certificado(tmp_path, [NOMBRE])
    otra = tmp_path / "otra"
    _, llave_ajena = crear_certificado(otra, [NOMBRE])
    os.replace(llave_ajena, tmp_path / "puesto.key")
    with pytest.raises(red.ConfiguracionDeRed, match="no corresponde"):
        red.validar(config_lan(tmp_path))


def test_main_no_se_importa_en_lan_sin_certificado(tmp_path):
    """Cierra por defecto: con la configuración del puesto y sin certificado, main:app no existe."""
    import subprocess

    entorno = {
        **os.environ,
        "MI_PUESTITO_RED": "lan",
        "MI_PUESTITO_NOMBRE": NOMBRE,
        "MI_PUESTITO_DATOS": str(tmp_path),
    }
    resultado = subprocess.run(
        [sys.executable, "-c", "import main"],
        cwd=Path(__file__).resolve().parent.parent,
        env=entorno,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert resultado.returncode != 0
    assert "ConfiguracionDeRed" in resultado.stderr
