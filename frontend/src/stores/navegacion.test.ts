import { beforeEach, describe, expect, it } from 'vitest'
import { useNavegacion } from './navegacion'

describe('navegación entre pantallas', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '#caja')
    useNavegacion.setState({ pantalla: 'caja', menuAbierto: false, abrirVentaRapida: false })
  })

  it('cada pantalla deja una entrada en el historial: Atrás vuelve a la anterior', () => {
    const antes = window.history.length
    useNavegacion.getState().irA('fiados')
    expect(window.location.hash).toBe('#fiados')
    expect(window.history.length).toBe(antes + 1)
  })

  it('ir a la pantalla actual no ensucia el historial', () => {
    const antes = window.history.length
    useNavegacion.getState().irA('caja')
    expect(window.history.length).toBe(antes)
  })

  it('la pantalla sigue al hash (Atrás, Adelante o un enlace)', () => {
    window.history.replaceState(null, '', '#ventas')
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(useNavegacion.getState().pantalla).toBe('ventas')
  })

  it('un hash desconocido lleva a la Caja de hoy', () => {
    useNavegacion.setState({ pantalla: 'ventas' })
    window.history.replaceState(null, '', '#no-existe')
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(useNavegacion.getState().pantalla).toBe('caja')
  })

  it('ir a otra pantalla cierra el menú', () => {
    useNavegacion.setState({ menuAbierto: true })
    useNavegacion.getState().irA('ventas')
    expect(useNavegacion.getState().menuAbierto).toBe(false)
  })

  it('el Asistente es un apartado propio: tiene su pantalla y su enlace', () => {
    useNavegacion.getState().irA('asistente')
    expect(useNavegacion.getState().pantalla).toBe('asistente')
    expect(window.location.hash).toBe('#asistente')
  })

  it('la ventana del Asistente sigue abierta al cambiar de pantalla', () => {
    useNavegacion.setState({ asistenteFlotante: true })
    useNavegacion.getState().irA('ventas')
    expect(useNavegacion.getState().asistenteFlotante).toBe(true)
  })

  it('del apartado a la ventana se vuelve a la pantalla de trabajo', () => {
    useNavegacion.getState().irA('fiados')
    useNavegacion.getState().irA('asistente')
    expect(useNavegacion.getState().asistenteFlotante).toBe(false)
    useNavegacion.getState().asistenteAVentana()
    expect(useNavegacion.getState().pantalla).toBe('fiados')
    expect(useNavegacion.getState().asistenteFlotante).toBe(true)
  })

  it('el Asistente lleva a una pantalla sin perder la conversación, aunque esté en su apartado', () => {
    useNavegacion.getState().irA('asistente')
    useNavegacion.setState({ asistenteAchicado: true })
    useNavegacion.getState().llevarConAsistente('compras')
    const estado = useNavegacion.getState()
    expect(estado.pantalla).toBe('compras')
    expect(window.location.hash).toBe('#compras')
    // Queda en ventana, abierta y grande: se sigue hablando mientras se llenan los datos
    expect(estado.asistenteFlotante).toBe(true)
    expect(estado.asistenteAchicado).toBe(false)
  })

  it('si la ventana ya estaba achicada, llevarConAsistente navega sin volver a tapar la pantalla', () => {
    useNavegacion.getState().irA('caja')
    useNavegacion.setState({ asistenteFlotante: true, asistenteAchicado: true })
    useNavegacion.getState().llevarConAsistente('ventas')
    const estado = useNavegacion.getState()
    expect(estado.pantalla).toBe('ventas')
    expect(estado.asistenteFlotante).toBe(true)
    expect(estado.asistenteAchicado).toBe(true)
  })

  it('la ventana se achica a su barra y se vuelve a agrandar', () => {
    useNavegacion.setState({ asistenteFlotante: true, asistenteAchicado: false })
    useNavegacion.getState().alternarAchicado()
    expect(useNavegacion.getState().asistenteAchicado).toBe(true)
    useNavegacion.getState().alternarAchicado()
    expect(useNavegacion.getState().asistenteAchicado).toBe(false)
  })
  it('plegarMenu() deja el lugar del menú fijo a la pantalla; al cerrar el Asistente vuelve (ADR-072)', () => {
    useNavegacion.setState({ asistenteFlotante: true, menuPlegado: false, menuAbierto: true })
    useNavegacion.getState().plegarMenu()
    expect(useNavegacion.getState().menuPlegado).toBe(true)
    expect(useNavegacion.getState().menuAbierto).toBe(false)
    useNavegacion.getState().alternarAsistenteFlotante()
    expect(useNavegacion.getState().menuPlegado).toBe(false)

    useNavegacion.getState().plegarMenu()
    useNavegacion.getState().cerrarAsistenteFlotante()
    expect(useNavegacion.getState().menuPlegado).toBe(false)
  })
})

describe('pantallas por rol (ADR-059, ADR-066)', () => {
  it('quien vende solo ve la zona Vender y la ayuda', async () => {
    const { PANTALLAS } = await import('./navegacion')
    const { rolAlcanza } = await import('./sesion')
    const visibles = PANTALLAS.filter((p) => rolAlcanza('vendedor', p.rol)).map((p) => p.clave)
    expect(visibles).toEqual(['caja', 'ventas', 'fiados', 'gastos', 'avisos', 'asistente'])
  })

  it('el gestor suma Gestionar, pero no lo del dueño', async () => {
    const { PANTALLAS } = await import('./navegacion')
    const { rolAlcanza } = await import('./sesion')
    const zonas = new Set(PANTALLAS.filter((p) => rolAlcanza('gestor', p.rol)).map((p) => p.zona))
    expect([...zonas].sort()).toEqual(['asistente', 'gestionar', 'vender'])
  })

  it('el dueño ve todo y sin rol no se ve nada', async () => {
    const { PANTALLAS } = await import('./navegacion')
    const { rolAlcanza } = await import('./sesion')
    expect(PANTALLAS.every((p) => rolAlcanza('dueno', p.rol))).toBe(true)
    expect(PANTALLAS.some((p) => rolAlcanza(null, p.rol))).toBe(false)
  })
})
