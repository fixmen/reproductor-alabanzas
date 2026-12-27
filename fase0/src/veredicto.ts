/** Decide, a partir del registro, si cada prueba se superó. Sin acceso al navegador. */

export type Metodo = 'cambio' | 'anticipado' | 'continuo';

export type Evento =
  | { t: number; oculto: boolean; tipo: 'abrir'; instalada: boolean; conRed: boolean; desdeCopia: boolean }
  | { t: number; oculto: boolean; tipo: 'inicio'; metodo: Metodo; pistas: number }
  | { t: number; oculto: boolean; tipo: 'cambia'; pista: number }
  | { t: number; oculto: boolean; tipo: 'suena'; pista: number; duracion: number }
  | { t: number; oculto: boolean; tipo: 'pausa'; quien?: 'usuario' | 'sistema' }
  | { t: number; oculto: boolean; tipo: 'reanuda' }
  | { t: number; oculto: boolean; tipo: 'nota'; texto: string }
  | { t: number; oculto: boolean; tipo: 'mando'; accion: string }
  | { t: number; oculto: boolean; tipo: 'oculta' }
  | { t: number; oculto: boolean; tipo: 'visible'; sonando: boolean }
  | { t: number; oculto: boolean; tipo: 'fin'; motivo: 'completa' | 'detenida' }
  | { t: number; oculto: boolean; tipo: 'error'; texto: string };

export type Estado = 'pendiente' | 'superada' | 'fallida' | 'incompleta';
export interface Veredicto { estado: Estado; detalle: string }

export const SEGUIDAS = 10;
/** Silencio máximo aceptable entre dos pistas, en milisegundos. */
export const HUECO_MAXIMO = 3000;
const GRACIA = 6000;

const pendiente = (detalle: string): Veredicto => ({ estado: 'pendiente', detalle });

/** Eventos del último intento con ese método. */
function ultimoIntento(ev: readonly Evento[], metodo: Metodo): Evento[] {
  const i = ev.findLastIndex((e) => e.tipo === 'inicio' && e.metodo === metodo);
  if (i === -1) return [];
  const resto = ev.slice(i);
  const f = resto.findIndex((e, k) => k > 0 && (e.tipo === 'inicio' || e.tipo === 'fin' || e.tipo === 'abrir'));
  return f === -1 ? resto : resto.slice(0, resto[f]!.tipo === 'fin' ? f + 1 : f);
}

/** ¿Sonaron 10 pistas seguidas y las 9 transiciones ocurrieron con la pantalla apagada? */
export function bloqueo(ev: readonly Evento[], metodo: Metodo, ahora: number): Veredicto {
  const intento = ultimoIntento(ev, metodo);
  if (intento.length === 0) return pendiente('Sin probar');

  let seguidas = 0;
  let mejor = 0;
  let huecoMayor = 0;
  let hueco = 0;
  let cambio: number | null = null;
  let ultima: Extract<Evento, { tipo: 'suena' }> | null = null;
  let enPausa = false;
  let saltada = false;
  let paradaEn = -1;
  let vistaEn = -1;
  let silencioLargo = false;
  for (const e of intento) {
    // Una pista saltada a mano no demuestra que el paso automático funcione.
    if (e.tipo === 'mando' && (e.accion === 'siguiente' || e.accion === 'anterior')) saltada = true;
    if (e.tipo === 'cambia') cambio = e.t;
    else if (e.tipo === 'pausa') {
      enPausa = true;
      // Nadie pulsó nada y la pantalla estaba apagada: la paró el teléfono.
      if (e.oculto && e.quien !== 'usuario') paradaEn = ultima ? ultima.pista + 1 : 0;
    }
    else if (e.tipo === 'reanuda') enPausa = false;
    else if (e.tipo === 'suena') {
      enPausa = false;
      const silencio: number = cambio === null ? 0 : e.t - cambio;
      cambio = null;
      if (silencio > HUECO_MAXIMO) silencioLargo = true;
      if (ultima && !e.oculto && vistaEn === -1) vistaEn = e.pista;
      const sigue: boolean = ultima !== null && !saltada && e.oculto && e.pista === ultima.pista + 1 && silencio <= HUECO_MAXIMO;
      seguidas = sigue ? seguidas + 1 : 1;
      hueco = sigue ? Math.max(hueco, silencio) : 0;
      if (seguidas > mejor) { mejor = seguidas; huecoMayor = hueco; }
      ultima = e;
      saltada = false;
    }
  }
  if (mejor >= SEGUIDAS) {
    return { estado: 'superada', detalle: `${mejor} pistas seguidas con la pantalla apagada. Silencio máximo entre pistas: ${(huecoMayor / 1000).toFixed(1)} s` };
  }

  const cuenta = `Llegó a ${mejor} de ${SEGUIDAS} pistas seguidas`;
  if (!ultima) return { estado: 'fallida', detalle: 'La primera pista no llegó a sonar' };
  if (paradaEn !== -1) {
    return { estado: 'fallida', detalle: `${cuenta}. El teléfono la detuvo por su cuenta después de la pista ${paradaEn}` };
  }
  const final = intento.at(-1)!;
  if (final.tipo === 'fin') {
    if (final.motivo === 'detenida') return { estado: 'incompleta', detalle: `${cuenta} y la detuviste` };
    if (silencioLargo) return { estado: 'fallida', detalle: `${cuenta}: hubo más de ${HUECO_MAXIMO / 1000} s de silencio entre pistas` };
    return vistaEn !== -1
      ? { estado: 'incompleta', detalle: `${cuenta}. Sonó entera y sin cortes, pero la pantalla se encendió en la pista ${vistaEn + 1}. Repítela sin tocar el teléfono` }
      : { estado: 'fallida', detalle: `${cuenta}: faltaron pistas o se saltaron` };
  }
  if (enPausa) return { estado: 'incompleta', detalle: `${cuenta}. Está en pausa` };
  if (ahora - ultima.t > ultima.duracion * 1000 + GRACIA) {
    return { estado: 'fallida', detalle: `${cuenta}. Se quedó en silencio después de la pista ${ultima.pista + 1}` };
  }
  return { estado: 'incompleta', detalle: `${cuenta}. Sigue sonando` };
}

/** ¿Funcionan los mandos de la pantalla bloqueada, también tras una pausa larga? */
export function mandos(ev: readonly Evento[]): Veredicto {
  let siguiente = false;
  let pausaLarga = false;
  let usados = false;
  ev.forEach((e, i) => {
    if (e.tipo !== 'mando' || !e.oculto) return;
    usados = true;
    const despues = ev.slice(i + 1).find((x) => x.tipo === 'suena' || x.tipo === 'reanuda' || x.tipo === 'abrir' || x.tipo === 'mando');
    const respondio = !!despues && (despues.tipo === 'suena' || despues.tipo === 'reanuda') && despues.t - e.t <= HUECO_MAXIMO;
    if (e.accion === 'siguiente' && respondio) siguiente = true;
    if (e.accion === 'reproducir' && respondio) {
      const pausa = ev.slice(0, i).findLast((x) => x.tipo === 'pausa');
      if (pausa && e.t - pausa.t >= 10_000) pausaLarga = true;
    }
  });
  if (siguiente && pausaLarga) return { estado: 'superada', detalle: 'Siguiente y reanudar tras 10 s responden con la pantalla bloqueada' };
  if (!usados) return pendiente('Sin probar');
  const falta = [siguiente ? '' : '«siguiente»', pausaLarga ? '' : 'reanudar tras 10 s en pausa'].filter(Boolean).join(' y ');
  return { estado: 'incompleta', detalle: `Aún no consta que funcione: ${falta}` };
}

/** ¿Se abrió sin red, desde la copia guardada, y sonó algo? */
export function sinInternet(ev: readonly Evento[]): Veredicto {
  const aperturas = ev.flatMap((e, i) => (e.tipo === 'abrir' && !e.conRed ? [{ e, i }] : []));
  if (aperturas.length === 0) return pendiente('Sin probar');
  for (const { e, i } of aperturas) {
    const fin = ev.findIndex((x, k) => k > i && x.tipo === 'abrir');
    const sesion = ev.slice(i + 1, fin === -1 ? undefined : fin);
    if (e.desdeCopia && sesion.some((x) => x.tipo === 'suena')) {
      return { estado: 'superada', detalle: 'Abrió y sonó sin internet' };
    }
  }
  return { estado: 'incompleta', detalle: 'Abrió sin internet. Falta reproducir una pista' };
}

/** ¿Vuelve a sonar tras cerrar del todo la app instalada? (fallo 295518 de WebKit) */
export function reabrir(ev: readonly Evento[]): Veredicto {
  let sonoAntes = false;
  let sesiones = 0;
  let actual = false;
  let abiertaDeNuevo = false;
  let error = '';
  for (const e of ev) {
    if (e.tipo === 'abrir') {
      sonoAntes ||= actual;
      actual = false;
      abiertaDeNuevo = sonoAntes && e.instalada;
      error = '';
    } else if (e.tipo === 'suena' && !actual) {
      actual = true;
      if (abiertaDeNuevo) sesiones++;
    } else if (e.tipo === 'error') error = e.texto;
  }
  if (sesiones >= 1 && !(abiertaDeNuevo && !actual && error)) {
    return { estado: 'superada', detalle: `Volvió a sonar tras reabrir (${sesiones} ${sesiones === 1 ? 'vez' : 'veces'})` };
  }
  if (abiertaDeNuevo && error) return { estado: 'fallida', detalle: `Al reabrir no sonó: ${error}` };
  return pendiente(abiertaDeNuevo ? 'App reabierta. Falta reproducir una pista' : 'Sin probar');
}
