import { useState } from 'react'
import { Aviso, Boton, Nota, Tarjeta, TituloSeccion } from '../../ui/componentes'
import { EscanearCodigo } from '../perifericos/EscanearCodigo'
import estilos from './EquiposTicket.module.css'

type Que = 'microfono' | 'camara'

interface Resultado {
  bien: boolean
  texto: string
}

/** Qué dijo la página de este sitio antes de pedir: permitido, bloqueado o sin decidir todavía */
export type EstadoSitio = 'granted' | 'denied' | 'prompt' | 'desconocido'

interface PoliticaCaracteristicas {
  allowsFeature: (caracteristica: string) => boolean
}

interface DocumentoConPolitica {
  permissionsPolicy?: PoliticaCaracteristicas
  featurePolicy?: PoliticaCaracteristicas
}

function politicaDelServidorBloquea(que: Que): boolean {
  if (typeof document === 'undefined') return false
  const doc = document as unknown as DocumentoConPolitica
  const politica = doc.permissionsPolicy ?? doc.featurePolicy
  if (!politica?.allowsFeature) return false
  return !politica.allowsFeature(que === 'microfono' ? 'microphone' : 'camera')
}

/**
 * Lo que responde el navegador, en palabras del operador y con qué hacer.
 * Si el SITIO no estaba bloqueado (`prompt` o `granted`) y aun así el navegador lo niega sin
 * preguntar, el bloqueo es del TELÉFONO: el interruptor de acceso de los ajustes rápidos de
 * Android o el permiso de la app Chrome (owner, 2026-12-12: la cámara pide permiso y el
 * micrófono no).
 */
export function explicarFallo(nombre: string, que: Que, sitio: EstadoSitio = 'desconocido'): string {
  const cosa = que === 'microfono' ? 'el micrófono' : 'la cámara'
  const Aparato = que === 'microfono' ? 'Micrófono' : 'Cámara'
  switch (nombre) {
    case 'NotAllowedError':
      if (sitio === 'denied')
        return `Esta app tiene ${cosa} bloqueado en Chrome. En el teléfono: toca ⋮ (arriba a la derecha) → Configuración → Configuración de sitios → ${Aparato} → busca esta dirección en «Bloqueados» y cámbiala a «Permitir». Luego recarga la página.`
      if (sitio === 'prompt' || sitio === 'granted')
        return `El teléfono no deja a Chrome usar ${cosa}, por eso no aparece la pregunta. Revisa, en este orden: 1) Desliza desde arriba los ajustes rápidos y activa «Acceso al ${que === 'microfono' ? 'micrófono' : 'cámara'}» si está apagado. 2) Ajustes del teléfono → Aplicaciones → Chrome → Permisos → ${Aparato} → «Permitir solo mientras se usa la app». Luego cierra Chrome del todo, ábrelo y vuelve a probar.`
      return `${que === 'microfono' ? 'El micrófono está bloqueado' : 'La cámara está bloqueada'} y no aparece la pregunta. En el teléfono revisa: 1) los ajustes rápidos (desliza desde arriba): «Acceso al ${que === 'microfono' ? 'micrófono' : 'cámara'}» encendido; 2) Ajustes → Aplicaciones → Chrome → Permisos → ${Aparato} → Permitir; 3) en Chrome, ⋮ → Configuración → Configuración de sitios → ${Aparato}: que esta dirección no esté en «Bloqueados». Luego recarga la página.`
    case 'PoliticaServidor':
      return `El servidor de la app tiene bloqueado ${cosa} (Permissions-Policy). Reinicia el servidor con la versión actualizada.`
    case 'NotFoundError':
      return `Este equipo no tiene ${cosa}.`
    case 'NotReadableError':
      return `Otra aplicación está usando ${cosa}. Ciérrala y vuelve a probar.`
    case 'SecurityError':
    case 'SinConexionSegura':
      return `Esta dirección no es segura para el navegador: no deja usar ${cosa}. Hace falta abrir la app con https y un certificado de confianza.`
    default:
      return `No se pudo usar ${cosa} (${nombre || 'sin detalle'}).`
  }
}

/**
 * Prueba del micrófono y la cámara (owner, 2026-12-12: «en el teléfono no me pide el permiso»).
 * Dice exactamente qué responde el navegador de este equipo, para saber qué arreglar.
 */
export function ProbarPermisos() {
  const [resultados, setResultados] = useState<Partial<Record<Que, Resultado>>>({})
  const [probando, setProbando] = useState<Que | null>(null)
  const [codigoCalibrado, setCodigoCalibrado] = useState<string | null>(null)
  const seguro = typeof window !== 'undefined' && window.isSecureContext !== false

  const probar = async (que: Que) => {
    setProbando(que)
    let sitio: EstadoSitio = 'desconocido'
    try {
      const estado = await navigator.permissions?.query({
        name: (que === 'microfono' ? 'microphone' : 'camera') as PermissionName,
      })
      if (estado) sitio = estado.state
    } catch {
      // Algunos navegadores no responden esta consulta: se explica sin saberlo
    }
    try {
      if (politicaDelServidorBloquea(que)) {
        throw Object.assign(new Error('Permissions-Policy'), { name: 'PoliticaServidor' })
      }
      const medios = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
      if (!medios?.getUserMedia)
        throw Object.assign(new Error('sin getUserMedia'), { name: 'SinConexionSegura' })
      const flujo = await medios.getUserMedia(que === 'microfono' ? { audio: true } : { video: true })
      flujo.getTracks().forEach((pista) => pista.stop())
      setResultados((antes) => ({
        ...antes,
        [que]: { bien: true, texto: que === 'microfono' ? 'El micrófono funciona.' : 'La cámara funciona.' },
      }))
    } catch (fallo) {
      const nombre = fallo instanceof Error ? fallo.name : ''
      setResultados((antes) => ({
        ...antes,
        [que]: { bien: false, texto: explicarFallo(nombre, que, sitio) },
      }))
    } finally {
      setProbando(null)
    }
  }

  return (
    <Tarjeta aiId="equipos.permisos" className={estilos.permisos}>
      <TituloSeccion>Micrófono y cámara de este equipo</TituloSeccion>
      <Nota>
        Sirven para hablarle al Asistente y para escanear códigos. Toca para probar: si el navegador pregunta,
        permite.
      </Nota>
      <Nota>Conexión segura: {seguro ? 'sí' : 'no (el navegador no deja usarlos)'}</Nota>
      <div className={estilos.acciones}>
        {(['microfono', 'camara'] as const).map((que) => (
          <Boton
            key={que}
            aiId={`equipos.probar-${que}`}
            variante="secundario"
            deshabilitado={probando !== null}
            onClick={() => void probar(que)}
          >
            {probando === que
              ? 'Probando…'
              : que === 'microfono'
                ? 'Probar el micrófono'
                : 'Probar la cámara'}
          </Boton>
        ))}
        <EscanearCodigo
          aiId="equipos.calibrar-escaner"
          etiqueta="Calibrar enfoque con código"
          tipoEsperado="cualquiera"
          mostrarTexto
          alEncontrar={(codigo) => setCodigoCalibrado(codigo)}
        />
      </div>
      {(['microfono', 'camara'] as const).map(
        (que) =>
          resultados[que] && (
            <Aviso
              key={que}
              tipo={resultados[que].bien ? 'info' : 'pendiente'}
              aiId={`equipos.resultado-${que}`}
            >
              {resultados[que].texto}
            </Aviso>
          ),
      )}
      {codigoCalibrado && (
        <Aviso tipo="exito" aiId="equipos.resultado-calibracion">
          {`Código leído correctamente: ${codigoCalibrado}. El enfoque quedó calibrado.`}
        </Aviso>
      )}
    </Tarjeta>
  )
}
