export type Tema = 'claro' | 'oscuro';

/** Claro siempre por defecto, aunque el teléfono esté en oscuro: se elige a mano. */
class EstadoTema {
  actual = $state<Tema>(document.documentElement.dataset['tema'] === 'oscuro' ? 'oscuro' : 'claro');
  cambiar(t: Tema): void {
    this.actual = t;
    if (t === 'oscuro') document.documentElement.dataset['tema'] = 'oscuro';
    else delete document.documentElement.dataset['tema'];
    try { localStorage.setItem('tema', t); } catch { /* solo dura esta sesión */ }
  }
}
export const tema = new EstadoTema();
