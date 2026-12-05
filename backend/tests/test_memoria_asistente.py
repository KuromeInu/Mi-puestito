"""Lo que el Asistente recuerda (D-26, ADR-052).

Corre el servicio de verdad (separar líneas, verificador de cifras) con un proveedor de IA
simulado: así se prueba que la línea RECORDAR nunca llega al operador y qué ve el proveedor.
"""

import json

import pytest
from fastapi.testclient import TestClient

from ia import memoria
from ia.compatible_openai import ProveedorCompatibleOpenAI
from main import app


@pytest.fixture()
def cliente():
    with TestClient(app) as cliente_http:
        yield cliente_http


@pytest.fixture()
def proveedor(monkeypatch):
    """Proveedor falso. `responder(ultimo_mensaje)` decide la respuesta; guarda lo que recibe."""
    estado: dict = {"enviado": [], "responder": lambda _m: "Hola.", "consolidar": None}

    async def responder(self, mensajes, modelo, tiempo_limite, extra=None):
        estado["enviado"].append(mensajes)
        ultimo = mensajes[-1]["content"]
        if "Reescribe la lista" in ultimo:
            if estado["consolidar"] is None:
                raise TimeoutError
            return estado["consolidar"](ultimo)
        return estado["responder"](ultimo)

    monkeypatch.setattr(ProveedorCompatibleOpenAI, "responder", responder)
    monkeypatch.setenv("NVIDIA_API_KEY", "llave-de-prueba")
    monkeypatch.setenv("MI_PUESTITO_IA_MODELOS", "modelo-de-prueba")
    return estado


def preguntar(cliente, cabeceras, mensaje):
    respuesta = cliente.post("/api/asistente/preguntar", json={"mensaje": mensaje}, headers=cabeceras)
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()


def recuerdos(cliente, cabeceras):
    respuesta = cliente.get("/api/asistente/memoria", headers=cabeceras)
    assert respuesta.status_code == 200
    return respuesta.json()


def nueva_clienta_sin_deuda(nombre="Sra. Rosa"):
    """Una clienta que no aparece en el resumen (no debe nada ni tiene orden abierta)."""
    from database import sesion_escritura_para
    from modules.ventas.models import Cliente

    with sesion_escritura_para("demo") as sesion:
        sesion.add(Cliente(nombre=nombre))
        sesion.commit()



def test_exige_sesion_iniciada(cliente):
    assert cliente.get("/api/asistente/memoria").status_code == 401
    assert cliente.delete("/api/asistente/memoria").status_code == 401


def test_recuerda_lo_que_le_piden_y_la_linea_no_llega_al_operador(cliente, cabeceras_demo, proveedor):
    proveedor["responder"] = lambda _m: "Lo tendré en cuenta.\nRECORDAR: Los sábados vendo menú"
    datos = preguntar(cliente, cabeceras_demo, "Acuérdate que los sábados vendo menú")

    assert datos["respuesta"] == "Lo tendré en cuenta."
    guardado = recuerdos(cliente, cabeceras_demo)
    assert [r["texto"] for r in guardado] == ["Los sábados vendo menú"]
    # Con su uuid, para que "Olvidar esto" borre justo ese
    assert datos["recordado"] == [{"uuid": guardado[0]["uuid"], "texto": "Los sábados vendo menú"}]


def test_sin_pedido_de_recordar_no_se_guarda_nada(cliente, cabeceras_demo, proveedor):
    # El modelo propone recordar algo por su cuenta en una pregunta de cifras: no se guarda
    proveedor["responder"] = lambda _m: "Hoy vas bien.\nRECORDAR: El operador vendió bien hoy"
    datos = preguntar(cliente, cabeceras_demo, "¿Cómo me va hoy?")

    assert datos["respuesta"] == "Hoy vas bien."
    assert datos["recordado"] == []
    assert recuerdos(cliente, cabeceras_demo) == []


def test_si_solo_escribe_la_linea_el_operador_lee_una_frase(cliente, cabeceras_demo, proveedor):
    proveedor["responder"] = lambda _m: "RECORDAR: Prefiero que me hables de usted"
    datos = preguntar(cliente, cabeceras_demo, "Prefiero que me hables de usted")
    assert datos["respuesta"] == "Listo, lo voy a tener en cuenta."
    assert [r["texto"] for r in datos["recordado"]] == ["Prefiero que me hables de usted"]


def test_no_guarda_repetidos(cliente, cabeceras_demo, proveedor):
    proveedor["responder"] = lambda _m: "Anotado.\nRECORDAR: Los sábados vendo menú"
    preguntar(cliente, cabeceras_demo, "Acuérdate que los sábados vendo menú")
    datos = preguntar(cliente, cabeceras_demo, "Recuerda: los sábados vendo menú.")
    assert datos["recordado"] == []
    assert len(recuerdos(cliente, cabeceras_demo)) == 1


def test_el_nombre_se_guarda_real_y_viaja_seudonimizado(cliente, cabeceras_demo, proveedor):
    nueva_clienta_sin_deuda("Sra. Rosa")

    def responder(ultimo):
        # El proveedor nunca ve el nombre: recibe un alias y con él escribe el hecho
        assert "rosa" not in ultimo.lower()
        alias = ultimo.split("que ")[1].split(" paga")[0]
        return f"Lo tendré en cuenta.\nRECORDAR: {alias} paga los viernes por Yape"

    proveedor["responder"] = responder
    datos = preguntar(cliente, cabeceras_demo, "Acuérdate que la Sra. Rosa paga los viernes por Yape")
    assert [r["texto"] for r in datos["recordado"]] == ["Sra. Rosa paga los viernes por Yape"]

    # En la pregunta siguiente el recuerdo viaja en el contexto, también seudonimizado
    proveedor["responder"] = lambda _m: "Paga los viernes."
    preguntar(cliente, cabeceras_demo, "¿Qué día paga?")
    sistema = proveedor["enviado"][-1][0]["content"]
    assert '"lo_que_recuerdas"' in sistema
    assert "paga los viernes por Yape" in sistema
    assert "rosa" not in json.dumps(proveedor["enviado"], ensure_ascii=False).lower()


def test_los_nombres_de_todos_los_clientes_se_ocultan_en_la_pregunta(cliente, cabeceras_demo, proveedor):
    nueva_clienta_sin_deuda("Doña Juana Pérez")
    preguntar(cliente, cabeceras_demo, "¿Cuánto me debe doña Juana Pérez?")
    assert "juana" not in proveedor["enviado"][-1][-1]["content"].lower()


def test_al_pasar_el_limite_se_repiensa_la_lista(cliente, cabeceras_demo, proveedor):
    nueva_clienta_sin_deuda("Sra. Rosa")
    for i in range(memoria.MAX_RECUERDOS):
        proveedor["responder"] = lambda _m, i=i: f"Anotado.\nRECORDAR: Costumbre número {i}"
        preguntar(cliente, cabeceras_demo, f"Acuérdate de la costumbre {i}")
    assert len(recuerdos(cliente, cabeceras_demo)) == memoria.MAX_RECUERDOS

    vistos = {}

    def consolidar(prompt):
        vistos["prompt"] = prompt
        alias = next(linea for linea in prompt.splitlines() if "paga los viernes" in linea)
        return "Costumbres del 0 al 19 del puesto\n" + alias.lstrip("- ")

    proveedor["consolidar"] = consolidar

    def responder(ultimo):
        alias = ultimo.split("que ")[1].split(" paga")[0]
        return f"Anotado.\nRECORDAR: {alias} paga los viernes"

    proveedor["responder"] = responder
    datos = preguntar(cliente, cabeceras_demo, "Acuérdate que la Sra. Rosa paga los viernes")

    assert "rosa" not in vistos["prompt"].lower()
    # El hecho nuevo sobrevivió tal cual a la consolidación: conserva su uuid
    assert datos["recordado"][0]["uuid"] is not None
    textos = [r["texto"] for r in recuerdos(cliente, cabeceras_demo)]
    assert sorted(textos) == ["Costumbres del 0 al 19 del puesto", "Sra. Rosa paga los viernes"]


def test_un_hecho_unido_a_otro_al_repensar_queda_sin_uuid(cliente, cabeceras_demo, proveedor):
    for i in range(memoria.MAX_RECUERDOS):
        proveedor["responder"] = lambda _m, i=i: f"Anotado.\nRECORDAR: Costumbre número {i}"
        preguntar(cliente, cabeceras_demo, f"Acuérdate de la costumbre {i}")
    proveedor["consolidar"] = lambda _p: "Tiene 21 costumbres del puesto"
    proveedor["responder"] = lambda _m: "Anotado.\nRECORDAR: Costumbre número 20"
    datos = preguntar(cliente, cabeceras_demo, "Acuérdate de la costumbre 20")

    assert datos["recordado"] == [{"uuid": None, "texto": "Costumbre número 20"}]
    assert [r["texto"] for r in recuerdos(cliente, cabeceras_demo)] == ["Tiene 21 costumbres del puesto"]


def test_si_no_puede_repensar_se_quedan_los_mas_nuevos(cliente, cabeceras_demo, proveedor):
    for i in range(memoria.MAX_RECUERDOS + 1):
        proveedor["responder"] = lambda _m, i=i: f"Anotado.\nRECORDAR: Costumbre número {i}"
        preguntar(cliente, cabeceras_demo, f"Acuérdate de la costumbre {i}")

    textos = [r["texto"] for r in recuerdos(cliente, cabeceras_demo)]
    assert len(textos) == memoria.RECUERDOS_TRAS_CONSOLIDAR
    assert textos[0] == f"Costumbre número {memoria.MAX_RECUERDOS}"  # el más nuevo primero
    assert "Costumbre número 0" not in textos


def test_olvidar_uno_y_olvidar_todo(cliente, cabeceras_demo, proveedor):
    for hecho in ("Los sábados vendo menú", "Prefiero que me hables de usted"):
        proveedor["responder"] = lambda _m, hecho=hecho: f"Anotado.\nRECORDAR: {hecho}"
        preguntar(cliente, cabeceras_demo, f"Acuérdate: {hecho}")
    lista = recuerdos(cliente, cabeceras_demo)
    assert [r["texto"] for r in lista] == ["Prefiero que me hables de usted", "Los sábados vendo menú"]

    uuid = lista[0]["uuid"]
    assert cliente.delete(f"/api/asistente/memoria/{uuid}", headers=cabeceras_demo).status_code == 204
    # Olvidar dos veces no es un error (la app puede reintentar)
    assert cliente.delete(f"/api/asistente/memoria/{uuid}", headers=cabeceras_demo).status_code == 204
    assert [r["texto"] for r in recuerdos(cliente, cabeceras_demo)] == ["Los sábados vendo menú"]

    assert cliente.delete("/api/asistente/memoria", headers=cabeceras_demo).status_code == 204
    assert recuerdos(cliente, cabeceras_demo) == []
    # Ya no viaja en el contexto
    preguntar(cliente, cabeceras_demo, "hola")
    assert '"lo_que_recuerdas"' not in proveedor["enviado"][-1][0]["content"]


def test_cada_negocio_recuerda_lo_suyo(cliente, cabeceras_demo, cabeceras_anita, proveedor):
    proveedor["responder"] = lambda _m: "Anotado.\nRECORDAR: Los sábados vendo menú"
    preguntar(cliente, cabeceras_demo, "Acuérdate que los sábados vendo menú")

    assert recuerdos(cliente, cabeceras_anita) == []
    uuid = recuerdos(cliente, cabeceras_demo)[0]["uuid"]
    # Anita no puede olvidar lo que recuerda la demo
    cliente.delete(f"/api/asistente/memoria/{uuid}", headers=cabeceras_anita)
    cliente.delete("/api/asistente/memoria", headers=cabeceras_anita)
    assert len(recuerdos(cliente, cabeceras_demo)) == 1


def test_reiniciar_la_demo_borra_lo_que_recuerda(cliente, cabeceras_demo, proveedor):
    proveedor["responder"] = lambda _m: "Anotado.\nRECORDAR: Los sábados vendo menú"
    preguntar(cliente, cabeceras_demo, "Acuérdate que los sábados vendo menú")
    assert cliente.post("/api/dashboard/demo/reiniciar", headers=cabeceras_demo).status_code == 204
    assert recuerdos(cliente, cabeceras_demo) == []


def test_la_linea_recordar_mal_escrita_tampoco_llega_al_operador():
    from ia.acciones import extraer

    assert extraer("Hola.\nRECORDAR:")[0] == "Hola."
