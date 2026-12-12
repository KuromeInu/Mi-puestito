import { useState } from 'react'
import { useNavegacion } from '../../stores/navegacion'
import { Boton } from '../../ui/componentes'
import { SelectorLetra } from '../selector-letra/SelectorLetra'
import { IndicadorConexion, OperacionesRechazadas } from '../sincronizacion/EstadoSincronizacion'
import { AvisoVersionNueva } from './AccionesBarra'
import { AvisoCertificado } from './AvisoCertificado'
import { useSincronizacion } from '../../sincronizacion/cola'
import estilos from './BarraSuperior.module.css'

/**
 * Barra superior fija de toda la experiencia (Design-System.md, sección 6).
 * Izquierda: "Menú" (en pantalla angosta, o con el menú plegado; en la ancha el menú lateral
 * ya está a la vista) y "Asistente", que abre o cierra la ventana flotante del Asistente sobre la pantalla
 * actual (su apartado completo está en el menú). Derecha: tamaño de letra (`SelectorLetra`,
 * un solo botón con letra grande o ventana angosta: la barra queda en una fila).
 * Debajo, cuando aplica: el aviso de versión nueva, el del certificado del puesto (solo al
 * dueño), el estado de conexión y el contador global de operaciones rechazadas.
 */
export function BarraSuperior() {
  const { pantalla, menuAbierto, menuPlegado, asistenteFlotante, alternarMenu, alternarAsistenteFlotante } =
    useNavegacion()
  const rechazadas = useSincronizacion((estado) => estado.rechazadas.length)
  const [mostrarRechazadas, setMostrarRechazadas] = useState(false)
  const textoRechazadas =
    rechazadas === 1 ? '1 cosa no se guardó · Ver' : `${rechazadas} cosas no se guardaron · Ver`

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
        </div>

        <div className={estilos.derecha}>
          <SelectorLetra aiId="barra" />
          {rechazadas > 0 && (
            <Boton
              aiId="barra.rechazadas"
              variante="peligro"
              onClick={() => setMostrarRechazadas((v) => !v)}
              className={estilos.rechazadasBoton}
            >
              {textoRechazadas}
            </Boton>
          )}
        </div>
      </div>
      <AvisoVersionNueva />
      <AvisoCertificado />
      <IndicadorConexion />
      {mostrarRechazadas && <OperacionesRechazadas alDescartar={() => setMostrarRechazadas(false)} />}
    </header>
  )
}
