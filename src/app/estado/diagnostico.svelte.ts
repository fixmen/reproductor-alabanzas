import { taller } from '../datos/taller.ts';
import { biblioteca } from './biblioteca.svelte.ts';
import { cuantas } from './decidir.ts';
import { descargas } from './descargas.svelte.ts';

class Diagnostico {
  avance = $state<{ hechas: number; total: number } | undefined>();
  resultado = $state('');

  /** Recalcula el hash de cada pista. Las del catálogo que fallen se bajan de nuevo: solo el trozo malo. */
  async verificarTodo(): Promise<void> {
    if (this.avance) return;
    const todas = [...biblioteca.guardadas.values()];
    this.avance = { hechas: 0, total: todas.length };
    const danadas = [];
    for (const [i, g] of todas.entries()) {
      const malos = await taller.pedir<number>({ tipo: 'verificar', ficha: g.pista.ficha }).catch(() => 1);
      if (malos > 0) danadas.push(g.pista);
      this.avance = { hechas: i + 1, total: todas.length };
    }
    this.avance = undefined;
    const propias = danadas.filter((p) => p.origen === 'propia');
    const otras = danadas.filter((p) => p.origen === 'catalogo');
    for (const p of otras) await biblioteca.marcarDanada(p.id);
    await descargas.pedir(otras.map((p) => biblioteca.pistas.get(p.id)).filter((p) => !!p));
    this.resultado = danadas.length === 0
      ? `Todo está bien: ${cuantas(todas.length, 'pista intacta', 'pistas intactas')}.`
      : [
          otras.length > 0 ? `${cuantas(otras.length, 'alabanza dañada', 'alabanzas dañadas')}: se están reparando.` : '',
          propias.length > 0 ? `Añade otra vez ${propias.map((p) => `«${p.titulo}»`).slice(0, 5).join(', ')}: el archivo se dañó.` : '',
        ].filter(Boolean).join(' ');
  }
}
export const diagnostico = new Diagnostico();
