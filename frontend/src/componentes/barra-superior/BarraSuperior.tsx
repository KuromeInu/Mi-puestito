import { useEffect, useState } from 'react'
import { useNavegacion } from '../../stores/navegacion'
import { Boton } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import { SelectorLetra } from '../selector-letra/SelectorLetra'
import { IndicadorConexion, OperacionesRechazadas } from '../sincronizacion/EstadoSincronizacion'
import { AvisoVersionNueva } from './AccionesBarra'
import { AvisoCertificado } from './AvisoCertificado'
import { useSincronizacion } from '../../sincronizacion/cola'
import { useDeshacer } from '../../stores/deshacer'
import { BuscadorGlobal } from './BuscadorGlobal'
import estilos from './BarraSuperior.module.css'

/**
 * Barra superior fija de toda la experiencia (Design-System.md, sección 6).
 * Izquierda: "Menú" (en pantalla angosta, o con el menú plegado; en la ancha el menú lateral
 * ya está a la vista) y "Asistente", que abre o cierra la ventana flotante del Asistente sobre la pantalla
 * actual (su apartado completo está en el menú). Derecha: tamaño de letra (`SelectorLetra`,
 * un solo botón con letra grande o ventana angosta: la barra queda en una fila).
 * Debajo, cuando aplica: el aviso de versión nueva, el del certificado del puesto (solo al
 * dueño), el estado de conexión y, en su propia franja, el aviso de lo que no se guardó.
 */
export function BarraSuperior() {
  const { pantalla, menuAbierto, menuPlegado, asistenteFlotante, alternarMenu, alternarAsistenteFlotante } =
    useNavegacion()
  const rechazadas = useSincronizacion((estado) => estado.rechazadas.length)
  const [mostrarRechazadas, setMostrarRechazadas] = useState(false)
  const [buscarAbiertoMovil, setBuscarAbiertoMovil] = useState(false)
  // Sin rechazos o al navegar (p. ej. "Corregir" desde un rechazo), la ventana se cierra
  useEffect(() => {
    if (rechazadas === 0) setMostrarRechazadas(false)
  }, [rechazadas, pantalla])
  const textoRechazadas = mostrarRechazadas
    ? 'Ocultar lo que no se guardó'
    : `${rechazadas === 1 ? '1 cosa no se guardó' : `${rechazadas} cosas no se guardaron`} · Ver qué pasó`
  const deshacer = useDeshacer((estado) => estado.aviso)

  return (
    <header className={estilos.barra} data-ai-id="barra">
      <div className={estilos.fila}>
        <div className={estilos.izquierda}>
          {/* Con el menú plegado (lo pide el Asistente), «Menú» también hace falta en la pantalla ancha */}
          <span className={menuPlegado ? estilos.siempre : estilos.soloAngosta}>
            <Boton aiId="barra.menu" variante="discreto" presionado={menuAbierto} onClick={alternarMenu}>
              Menú
            </Boton>
          </span>
          <Boton
            aiId="barra.asistente"
            variante="ia"
            presionado={pantalla === 'asistente' || asistenteFlotante}
            // En su apartado ya está a la vista; en cualquier otra pantalla abre o cierra la ventana
            onClick={() => pantalla !== 'asistente' && alternarAsistenteFlotante()}
          >
            Asistente
          </Boton>
          <span className={estilos.soloMovilBuscar}>
            <BuscadorGlobal
              enMovil
              abiertoMovil={buscarAbiertoMovil}
              alAlternarMovil={() => setBuscarAbiertoMovil((v) => !v)}
            />
          </span>
        </div>

        <div className={estilos.centro}>
          <BuscadorGlobal />
        </div>

        <div className={estilos.derecha}>
          <SelectorLetra aiId="barra" />
        </div>
      </div>
      {buscarAbiertoMovil && (
        <div className={estilos.franjaBuscarMovil}>
          <BuscadorGlobal
            abiertoMovil={buscarAbiertoMovil}
            alCerrarMovil={() => setBuscarAbiertoMovil(false)}
          />
        </div>
      )}
      {/* En su propia franja, de lado a lado: en el teléfono no se sale de la pantalla (Auditora O9-R) */}
      {rechazadas > 0 && (
        <div className={estilos.franjaRechazos}>
          <Boton
            aiId="barra.rechazadas"
            variante="peligro"
            presionado={mostrarRechazadas}
            onClick={() => setMostrarRechazadas((v) => !v)}
            className={estilos.rechazadasBoton}
          >
            {textoRechazadas}
          </Boton>
        </div>
      )}
      <AvisoVersionNueva />
      <AvisoCertificado />
      <IndicadorConexion />
      <Modal
        abierto={mostrarRechazadas && rechazadas > 0}
        alCerrar={() => setMostrarRechazadas(false)}
        titulo="Lo que no se guardó"
        aiId="barra.rechazadas-modal"
        tamano="amplio"
      >
        <OperacionesRechazadas />
      </Modal>
      {deshacer && (
        <div className={estilos.deshacerToast} data-ai-id="barra.deshacer">
          <span>{deshacer.texto}</span>
          <Boton
            aiId="barra.deshacer.boton"
            variante="secundario"
            onClick={() => useDeshacer.getState().deshacer()}
          >
            {'Deshacer (' + String(deshacer.segundos) + 's)'}
          </Boton>
        </div>
      )}
    </header>
  )
}
