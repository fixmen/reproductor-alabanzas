import type { Pista } from '../datos/base.ts';

/** El menú de una pista y el cuadro de «añadir a una lista» son únicos: se abren desde cualquier fila. */
class Menu {
  pista = $state.raw<Pista | undefined>();
  lista = $state<string | undefined>();
  /** Pistas que se van a añadir a una lista. */
  paraLista = $state.raw<readonly string[] | undefined>();
  abrir(p: Pista, lista?: string): void { this.pista = p; this.lista = lista; }
  cerrar(): void { this.pista = undefined; }
}
export const menu = new Menu();
