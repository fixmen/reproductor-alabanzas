// Va aparte y antes que la app para que el tema oscuro no parpadee en claro al abrir.
try { if (localStorage.getItem('tema') === 'oscuro') document.documentElement.dataset.tema = 'oscuro'; } catch { /* tema claro */ }
