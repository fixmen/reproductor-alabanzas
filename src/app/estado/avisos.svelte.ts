/** Mensajes breves al pie, para confirmar lo que se acaba de hacer. */
class Avisos {
  texto = $state('');
  #t: ReturnType<typeof setTimeout> | undefined;
  decir(texto: string): void {
    this.texto = texto;
    clearTimeout(this.#t);
    this.#t = setTimeout(() => { this.texto = ''; }, 5000);
  }
}
export const avisos = new Avisos();
