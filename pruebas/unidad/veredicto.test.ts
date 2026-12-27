import { describe, expect, it } from 'vitest';
import { bloqueo, mandos, reabrir, sinInternet, type Evento } from '../../fase0/src/veredicto.ts';

const s = 1000;
const inicio = (t: number): Evento => ({ t, oculto: false, tipo: 'inicio', metodo: 'cambio', pistas: 10 });
const cambia = (t: number, pista: number, oculto = true): Evento => ({ t, oculto, tipo: 'cambia', pista });
const suena = (t: number, pista: number, oculto = true): Evento => ({ t, oculto, tipo: 'suena', pista, duracion: 24 });
const abrir = (t: number, x: Partial<Extract<Evento, { tipo: 'abrir' }>> = {}): Evento => ({ t, oculto: false, tipo: 'abrir', instalada: true, conRed: true, desdeCopia: true, ...x });
const mando = (t: number, accion: string, oculto = true): Evento => ({ t, oculto, tipo: 'mando', accion });
const fin = (t: number, motivo: 'completa' | 'detenida'): Evento => ({ t, oculto: true, tipo: 'fin', motivo });

/** Sesión de n pistas; la primera empieza a la vista, como en la vida real. */
function sesion(n: number, hueco = 600, visibleEn = -1): Evento[] {
  const ev = [inicio(0)];
  for (let i = 0; i < n; i++) {
    const oculto = i > 0 && i !== visibleEn;
    ev.push(cambia(i * 24 * s, i, oculto), suena(i * 24 * s + hueco, i, oculto));
  }
  return ev;
}

describe('pantalla bloqueada', () => {
  it('sin intentos queda pendiente', () => {
    expect(bloqueo([], 'cambio', 0).estado).toBe('pendiente');
    expect(bloqueo(sesion(10), 'continuo', 0).estado).toBe('pendiente');
  });
  it('se supera con 10 pistas seguidas y 9 cambios a oscuras', () => {
    const v = bloqueo([...sesion(10), fin(241 * s, 'completa')], 'cambio', 300 * s);
    expect(v.estado).toBe('superada');
    expect(v.detalle).toContain('0.6 s');
  });
  it('9 pistas no bastan', () => {
    expect(bloqueo([...sesion(9), fin(220 * s, 'completa')], 'cambio', 1e9).estado).toBe('fallida');
  });
  it('no vale si una transición ocurrió con la pantalla encendida', () => {
    expect(bloqueo([...sesion(10, 600, 5), fin(241 * s, 'completa')], 'cambio', 1e9)).toMatchObject({ estado: 'incompleta', detalle: expect.stringContaining('pista 6') });
  });
  it('no vale con más de 3 s de silencio entre pistas', () => {
    expect(bloqueo([...sesion(10, 3000), fin(241 * s, 'completa')], 'cambio', 1e9).estado).toBe('superada');
    expect(bloqueo([...sesion(10, 3001), fin(241 * s, 'completa')], 'cambio', 1e9).estado).toBe('fallida');
  });
  it('detecta que el teléfono lo dejó en silencio', () => {
    const v = bloqueo(sesion(3), 'cambio', 600 * s);
    expect(v).toMatchObject({ estado: 'fallida' });
    expect(v.detalle).toContain('después de la pista 3');
  });
  it('mientras suena, está incompleta', () => {
    expect(bloqueo(sesion(3), 'cambio', 60 * s)).toMatchObject({ estado: 'incompleta', detalle: expect.stringContaining('Sigue sonando') });
  });
  it('en pausa no es un fallo; al reanudar vuelve a contar', () => {
    const p: Evento = { t: 50 * s, oculto: true, tipo: 'pausa', quien: 'usuario' };
    expect(bloqueo([...sesion(3), p], 'cambio', 1e9).detalle).toContain('pausa');
    expect(bloqueo([...sesion(3), p, { t: 51 * s, oculto: true, tipo: 'reanuda' }], 'cambio', 1e9).estado).toBe('fallida');
  });
  it('si el teléfono la para a oscuras, es un fallo aunque luego la detengas', () => {
    const p: Evento = { t: 50 * s, oculto: true, tipo: 'pausa', quien: 'sistema' };
    const v = bloqueo([...sesion(3), p, fin(99 * s, 'detenida')], 'cambio', 1e9);
    expect(v).toMatchObject({ estado: 'fallida', detalle: expect.stringContaining('después de la pista 3') });
    expect(bloqueo([inicio(0), cambia(0, 0), p, suena(60 * s, 0)], 'cambio', 1e9).detalle).toContain('después de la pista 0');
  });
  it('si la detienes, queda incompleta', () => {
    expect(bloqueo([...sesion(4), fin(99 * s, 'detenida')], 'cambio', 1e9).estado).toBe('incompleta');
  });
  it('si nunca suena, falla', () => {
    expect(bloqueo([inicio(0), cambia(0, 0)], 'cambio', 1).detalle).toContain('primera pista');
  });
  it('solo cuenta el último intento, y un reinicio de la app lo corta', () => {
    expect(bloqueo([...sesion(10), fin(1, 'completa'), ...sesion(2)], 'cambio', 1e9).estado).toBe('fallida');
    expect(bloqueo([...sesion(5), abrir(1), ...sesion(10).slice(1)], 'cambio', 1e9).estado).toBe('fallida');
  });
  it('saltar pistas a mano no cuenta como paso automático', () => {
    const ev = [inicio(0), cambia(0, 0, false), suena(1, 0, false)];
    for (let i = 1; i < 10; i++) ev.push(mando(i * 100, 'siguiente'), cambia(i * 100, i), suena(i * 100 + 50, i));
    expect(bloqueo([...ev, fin(5000, 'completa')], 'cambio', 1e9).estado).toBe('fallida');
  });
});

describe('mandos', () => {
  const pausa = (t: number): Evento => ({ t, oculto: true, tipo: 'pausa' });
  const reanuda = (t: number): Evento => ({ t, oculto: true, tipo: 'reanuda' });
  const todo = [mando(0, 'siguiente'), cambia(1, 1), suena(700, 1), mando(5 * s, 'pausar'), pausa(5 * s), mando(20 * s, 'reproducir'), reanuda(20 * s + 100)];
  it('se supera con siguiente y pausa larga', () => expect(mandos(todo).estado).toBe('superada'));
  it('sin usar o usados con la pantalla encendida, pendiente', () => {
    expect(mandos([]).estado).toBe('pendiente');
    expect(mandos([mando(0, 'siguiente', false), suena(1, 1)]).estado).toBe('pendiente');
  });
  it('una pausa corta no demuestra nada', () => {
    const v = mandos([...todo.slice(0, 5), mando(8 * s, 'reproducir'), reanuda(8 * s + 1)]);
    expect(v.estado).toBe('incompleta');
    expect(v.detalle).toContain('reanudar');
    expect(v.detalle).not.toContain('siguiente');
  });
  it('si el mando no tiene efecto, no cuenta', () => {
    expect(mandos([mando(0, 'siguiente')]).detalle).toContain('siguiente');
    expect(mandos([mando(0, 'siguiente'), suena(9 * s, 1)]).estado).toBe('incompleta');
    expect(mandos([mando(0, 'siguiente'), abrir(1), suena(2, 0)]).estado).toBe('incompleta');
    expect(mandos([mando(20 * s, 'reproducir'), reanuda(20 * s + 1)]).estado).toBe('incompleta');
  });
});

describe('sin internet', () => {
  it('exige abrir sin red, desde la copia, y que suene', () => {
    expect(sinInternet([abrir(0), suena(1, 0)]).estado).toBe('pendiente');
    expect(sinInternet([abrir(0, { conRed: false })]).estado).toBe('incompleta');
    expect(sinInternet([abrir(0, { conRed: false }), abrir(5), suena(6, 0)]).estado).toBe('incompleta');
    expect(sinInternet([abrir(0, { conRed: false, desdeCopia: false }), suena(1, 0)]).estado).toBe('incompleta');
    expect(sinInternet([abrir(0, { conRed: false }), suena(1, 0, false)]).estado).toBe('superada');
  });
});

describe('reabrir', () => {
  const error: Evento = { t: 9, oculto: false, tipo: 'error', texto: 'play() NotAllowedError' };
  it('exige haber sonado antes, reabrir instalada y volver a sonar', () => {
    expect(reabrir([]).estado).toBe('pendiente');
    expect(reabrir([abrir(0), suena(1, 0), suena(2, 1)]).estado).toBe('pendiente');
    expect(reabrir([abrir(0), suena(1, 0), abrir(5)]).detalle).toContain('Falta');
    expect(reabrir([abrir(0), suena(1, 0), abrir(5, { instalada: false }), suena(6, 0)]).estado).toBe('pendiente');
    expect(reabrir([abrir(0), suena(1, 0), abrir(5), suena(6, 0)])).toMatchObject({ estado: 'superada', detalle: expect.stringContaining('1 vez') });
    expect(reabrir([abrir(0), suena(1, 0), abrir(5), suena(6, 0), abrir(8), suena(9, 0)]).detalle).toContain('2 veces');
  });
  it('si da error al reabrir, falla, aunque otra vez funcionara', () => {
    expect(reabrir([abrir(0), suena(1, 0), abrir(5), error]).estado).toBe('fallida');
    expect(reabrir([abrir(0), suena(1, 0), abrir(5), suena(6, 0), abrir(8), error]).estado).toBe('fallida');
    expect(reabrir([abrir(0), suena(1, 0), abrir(5), error, suena(12, 0)]).estado).toBe('superada');
  });
});

describe('informe real de un Android, 27 de diciembre de 2026', () => {
  const REGISTRO = `7:07:58 visible inicio anticipado
7:07:58 visible cambia 0|7:07:59 visible suena 0|7:08:03 apagada oculta|7:08:22 apagada cambia 1|7:08:23 apagada suena 1
7:08:46 apagada cambia 2|7:08:46 apagada pausa|7:09:24 visible visible|7:09:26 visible suena 2|7:09:29 visible fin detenida
7:09:30 visible inicio continuo
7:09:30 visible cambia 0|7:09:31 visible suena 0|7:09:35 apagada oculta|7:09:55 apagada cambia 1|7:09:55 apagada suena 1
7:10:19 apagada cambia 2|7:10:19 apagada suena 2|7:10:43 apagada cambia 3|7:10:43 apagada suena 3|7:11:07 apagada cambia 4
7:11:07 apagada suena 4|7:11:31 apagada cambia 5|7:11:31 apagada suena 5|7:11:55 apagada cambia 6|7:11:55 apagada suena 6
7:12:16 visible visible|7:12:19 visible cambia 7|7:12:19 visible suena 7|7:12:33 apagada oculta|7:12:43 apagada cambia 8
7:12:43 apagada suena 8|7:13:07 apagada cambia 9|7:13:08 apagada suena 9|7:13:31 apagada fin completa`;
  const ev = REGISTRO.split(/[|\n]/).map((l) => {
    const [h, luz, tipo, x] = l.split(' ');
    const [a, b, c] = h!.split(':').map(Number);
    const base = { t: ((a! * 60 + b!) * 60 + c!) * s, oculto: luz === 'apagada', tipo };
    const extra = tipo === 'inicio' ? { metodo: x, pistas: 10 } : tipo === 'fin' ? { motivo: x } : tipo === 'suena' ? { pista: Number(x), duracion: 24.03 } : tipo === 'cambia' ? { pista: Number(x) } : { sonando: true };
    return { ...base, ...extra } as Evento;
  });
  it('método 2: el teléfono lo paró, no el usuario', () => {
    expect(bloqueo(ev, 'anticipado', 1e9)).toMatchObject({ estado: 'fallida', detalle: expect.stringContaining('por su cuenta después de la pista 2') });
  });
  it('método 3: sonó sin cortes, solo falta repetirlo sin encender la pantalla', () => {
    expect(bloqueo(ev, 'continuo', 1e9)).toMatchObject({ estado: 'incompleta', detalle: expect.stringContaining('sin cortes') });
  });
});
