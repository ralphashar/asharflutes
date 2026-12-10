/**
 * Paleta e tipografia da vitrine — Onda 2.8 (2026-12-10).
 *
 * As paginas avulsas do fluxo (formulario de BRL, status do pedido, acesso a
 * homologacao) tinham a paleta preta do painel admin. Agora seguem a da
 * vitrine: verde musgo profundo, ouro e salvia.
 *
 * As cores sao as mesmas do `tailwind.config` do `index.html`:
 *   fundo #07120a · header #0b1b11 · card #0f2216 · borda #1b3824
 *   ouro #c99a5b (claro #e4b677, escuro #99713b) · salvia #94a599 · claro #f5f2eb
 */

/** Links das fontes, iguais aos da vitrine. */
export const SITE_HEAD = `
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@300;400;500;600&display=swap" rel="stylesheet">
`;

/**
 * Base comum das paginas da vitrine: variaveis de cor, fundo, cartao, marca,
 * titulo e tipografia.
 */
export const SITE_BASE_CSS = `
  :root {
    color-scheme: dark;
    --site-fundo: #07120a;
    --site-header: #0b1b11;
    --site-card: #0f2216;
    --site-borda: #1b3824;
    --site-ouro: #c99a5b;
    --site-ouro-claro: #e4b677;
    --site-ouro-escuro: #99713b;
    --site-salvia: #94a599;
    --site-claro: #f5f2eb;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--site-fundo); color: var(--site-claro);
         font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
         font-weight: 300; }
  .marca { font-size: .72rem; letter-spacing: .3em; text-transform: uppercase; color: var(--site-ouro); }
  h1 { font-family: Cinzel, Georgia, serif; font-weight: 400; letter-spacing: .02em; color: var(--site-claro); }
  a.botao { display: inline-block; margin-top: 1.6rem; padding: .7rem 1.2rem; border-radius: 10px;
            background: var(--site-ouro); color: #0b1b11; text-decoration: none; font-weight: 600; font-size: .8rem;
            letter-spacing: .08em; text-transform: uppercase; }
  a.botao:hover { background: var(--site-ouro-claro); }
  .cabecalho { display: flex; justify-content: center; padding: 2.4rem 1rem 1.6rem; }
  .marca-logo { display: flex; align-items: center; gap: 1rem; text-decoration: none; }
  .marca-logo .colibri { width: 3.4rem; height: 3.4rem; object-fit: contain;
                         filter: drop-shadow(0 2px 10px rgba(223, 176, 116, .35)); }
  .marca-logo .texto { display: flex; flex-direction: column; align-items: flex-start; }
  .marca-logo .nome { font-family: Cinzel, Georgia, serif; font-size: 1.9rem; letter-spacing: .24em;
                      line-height: 1; color: var(--site-claro); }
  .marca-logo .sub { font-size: .62rem; letter-spacing: .32em; text-transform: uppercase;
                     color: var(--site-ouro); margin-top: .35rem; }
`;

/**
 * Cabecalho centralizado com a marca — o mesmo logo e lettering da vitrine,
 * em tamanho de destaque.
 */
export const SITE_HEADER_HTML = `
  <header class="cabecalho">
    <a href="/" class="marca-logo" aria-label="Ashar Flutes">
      <img src="/colibri-gold.png" alt="Colibri Ashar" class="colibri" width="54" height="54">
      <span class="texto">
        <span class="nome">ASHAR</span>
        <span class="sub">Master Flutes</span>
      </span>
    </a>
  </header>
`;
