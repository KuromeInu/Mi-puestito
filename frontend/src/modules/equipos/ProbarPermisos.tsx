import { useState } from 'react'
import { Aviso, Boton, Nota, Tarjeta, TituloSeccion } from '../../ui/componentes'

type Que = 'microfono' | 'camara'

interface Resultado {
  bien: boolean
  texto: string
}

/** Lo que responde el navegador, en palabras del operador y con qué hacer */
export function explicarFallo(nombre: string, que: Que): string {
  const cosa = que === 'microfono' ? 'el micrófono' : 'la cámara'
  switch (nombre) {
    case 'NotAllowedError':
      // Si la cámara funciona y el micrófono no, no es el certificado: está bloqueado para el sitio o para Chrome
      return `${que === 'microfono' ? 'El micrófono está bloqueado' : 'La cámara está bloqueada'} y el navegador ya no pregunta. Para permitirlo: 1) toca el ícono a la izquierda de la dirección → Permisos → ${que === 'microfono' ? 'Micrófono' : 'Cámara'} → Permitir. 2) Si ya está permitido ahí, en los Ajustes del teléfono → Aplicaciones → Chrome → Permisos → ${que === 'microfono' ? 'Micrófono' : 'Cámara'} → «Permitir solo mientras se usa». Luego recarga la página y vuelve a probar.`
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
  const seguro = typeof window !== 'undefined' && window.isSecureContext !== false

  const probar = async (que: Que) => {
    setProbando(que)
    try {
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
      setResultados((antes) => ({ ...antes, [que]: { bien: false, texto: explicarFallo(nombre, que) } }))
    } finally {
      setProbando(null)
    }
  }

  return (
    <Tarjeta aiId="equipos.permisos">
      <TituloSeccion>Micrófono y cámara de este equipo</TituloSeccion>
      <Nota>
        Sirven para hablarle al Asistente y para escanear códigos. Toca para probar: si el navegador pregunta,
        permite.
      </Nota>
      <Nota>Conexión segura: {seguro ? 'sí' : 'no (el navegador no deja usarlos)'}</Nota>
      {(['microfono', 'camara'] as const).map((que) => (
        <div key={que}>
          <Boton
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
          {resultados[que] && (
            <Aviso tipo={resultados[que].bien ? 'info' : 'pendiente'} aiId={`equipos.resultado-${que}`}>
              {resultados[que].texto}
            </Aviso>
          )}
        </div>
      ))}
    </Tarjeta>
  )
}
