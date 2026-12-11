/**
 * Paginas do painel admin — Onda 1' (2026-12-09).
 *
 * Fica em `_lib/` (e nao em `functions/admin/`) para que a rota de login nao
 * precise importar outra rota. Nao exporta `onRequest*`: nao cria rota.
 *
 * Seguranca: nenhum dado do banco e interpolado no HTML pelo servidor. As pecas
 * chegam por `/api/admin/pieces` e sao escritas no DOM com `textContent`, entao
 * um texto de peca com marcação nao vira HTML.
 */

export const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
};

const STYLE = `
  :root {
    color-scheme: dark;
    /* Mesma paleta da vitrine (functions/_lib/site-style.ts): verde musgo, ouro
       e salvia. O painel e parte do mesmo produto. */
    --fundo: #07120a; --superficie: #0f2216; --campo: #0a1a11; --botao: #162a1d;
    --borda: #1b3824; --borda-forte: #2a4a34;
    --texto: #f5f2eb; --texto-suave: #94a599; --texto-fraco: #71836f;
    --ouro: #c99a5b; --ouro-texto: #0b1b11; --erro: #e8b7ac; --ok: #a8d6b5;
    --piso: 50%; --largura: 70rem;
  }
  html[data-tema="claro"] {
    color-scheme: light;
    --fundo: #f2efe7; --superficie: #ffffff; --campo: #ffffff; --botao: #e9e3d6;
    --borda: #ddd5c4; --borda-forte: #c4b9a3;
    --texto: #1d2a20; --texto-suave: #5d6b5e; --texto-fraco: #7d8a7c;
    --ouro: #8a6a28; --ouro-texto: #ffffff; --erro: #a5382a; --ok: #2f7d46;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--fundo); color: var(--texto); font: 15px/1.5 system-ui, sans-serif; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;
           padding: 1rem 1.5rem; border-bottom: 1px solid var(--borda); }
  header .acoes { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  h1 { font-size: 1.05rem; margin: 0; letter-spacing: .08em; text-transform: uppercase; color: var(--ouro); }
  h2 { font-size: .95rem; margin: 0 0 .75rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ouro); }
  main { max-width: var(--largura); margin: 0 auto; padding: 1.5rem; }
  main.painel { display: flex; flex-wrap: wrap; gap: .75rem; align-items: flex-start; }
  section { background: var(--superficie); border: 1px solid var(--borda); border-radius: 12px; padding: 1.25rem; }
  main.painel > section { position: relative; flex: 0 0 auto; width: calc(var(--piso) - .75rem); }
  .borda { position: absolute; top: 0; bottom: 0; right: -.45rem; width: .9rem; cursor: col-resize; z-index: 3; }
  .borda::after { content: ''; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
                  width: 2px; height: 2.4rem; border-radius: 2px; background: var(--borda-forte); opacity: .25; }
  section:hover .borda::after { opacity: .8; }
  .borda:hover::after { background: var(--ouro); opacity: 1; }
  body.arrastando { cursor: col-resize; user-select: none; }
  body.arrastando * { pointer-events: none; }
  body.arrastando .borda { pointer-events: auto; }
  label { display: grid; gap: .3rem; font-size: .8rem; color: var(--texto-suave); margin-bottom: .75rem; }
  input, select, textarea { width: 100%; padding: .5rem .6rem; border-radius: 8px; border: 1px solid var(--borda-forte);
                            background: var(--campo); color: var(--texto); font: inherit; }
  input[type="checkbox"] { width: auto; }
  label.check { display: flex; align-items: center; gap: .45rem; }
  textarea { min-height: 5rem; resize: vertical; }
  button { padding: .55rem .9rem; border-radius: 8px; border: 1px solid var(--borda-forte); background: var(--botao);
           color: var(--texto); font: inherit; cursor: pointer; }
  button.primary { background: var(--ouro); border-color: var(--ouro); color: var(--ouro-texto); font-weight: 600; }
  button.ativo { border-color: var(--ouro); color: var(--ouro); }
  button:disabled { opacity: .5; cursor: progress; }
  .row { display: grid; gap: .75rem; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); }
  .actions { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
  /* Campo curto com o botao ao lado, na mesma linha (bloco Cambio). O label
     fica no tamanho do proprio texto, para nao quebrar em duas linhas. */
  .campo-acao { display: flex; flex-wrap: wrap; gap: .5rem; align-items: flex-end; }
  .campo-acao label { flex: 0 0 auto; margin-bottom: 0; }
  .msg { font-size: .82rem; color: var(--texto-suave); min-height: 1.2rem; margin: .5rem 0 0; }
  .msg.error { color: var(--erro); }
  .msg.ok { color: var(--ok); }
  .erro { color: var(--erro); }
  fieldset { border: 1px solid var(--borda); border-radius: 10px; margin: 0 0 .75rem; padding: .9rem; }
  legend { font-size: .78rem; color: var(--ouro); text-transform: uppercase; letter-spacing: .08em; }
  table { width: 100%; border-collapse: collapse; font-size: .85rem; }
  th, td { text-align: left; padding: .5rem .4rem; border-bottom: 1px solid var(--borda); vertical-align: top; }
  th { color: var(--texto-suave); font-weight: 500; font-size: .75rem; text-transform: uppercase; letter-spacing: .06em; }
  .login { max-width: 22rem; margin: 4rem auto; }
  .muted { color: var(--texto-fraco); font-size: .8rem; }
  a { color: var(--ouro); }
  a.botao-link { padding: .55rem .9rem; border-radius: 8px; border: 1px solid var(--ouro); background: var(--ouro);
                 color: var(--ouro-texto); font-weight: 600; text-decoration: none; }
  .topo-link { font-size: .82rem; text-decoration: none; border: 1px solid var(--borda-forte); border-radius: 8px;
               padding: .45rem .8rem; color: var(--texto); }
  /* Arrastar para reordenar: o titulo do bloco e a alca. */
  section h2 { cursor: grab; user-select: none; }
  section h2:active { cursor: grabbing; }
  section h2::before { content: '\\2807'; color: var(--texto-fraco); margin-right: .5rem; font-weight: 400; }
  section.arrastando-bloco { opacity: .45; }
  section.insere-antes { box-shadow: 0 -3px 0 var(--ouro); }
  section.insere-depois { box-shadow: 0 3px 0 var(--ouro); }
  /* Janela de configuracao */
  dialog { border: 1px solid var(--borda-forte); border-radius: 14px; background: var(--superficie);
           color: var(--texto); padding: 1.4rem; width: min(30rem, 92vw); }
  dialog::backdrop { background: rgba(0, 0, 0, .62); }
  dialog h2 { margin: 0 0 1rem; }
  .config-topo { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: .6rem; }
  .config-topo h2 { margin: 0; }
  .engrenagem { display: inline-flex; align-items: center; justify-content: center; width: 2.1rem; height: 2.1rem;
                 padding: 0; border-radius: 8px; }
  .engrenagem svg { width: 1.05rem; height: 1.05rem; }
  label > span.rotulo-linha { display: block; }
`;

/**
 * Nucleo do painel: guarda as preferencias (tema, disposicao e largura de cada
 * bloco) e aplica tudo na pagina.
 *
 * Fica num script no `<head>` para o tema e a disposicao entrarem **antes da
 * primeira pintura** — sem piscar. O script do rodape (dados do painel) usa a
 * mesma API (`window.PainelLayout`).
 */
const PAINEL_NUCLEO_JS = `
(function () {
  var CHAVE = 'ashar_admin_prefs';
  var CHAVE_MODELOS = 'ashar_admin_modelos';
  // Larguras padrao por bloco. Quem nao esta aqui usa o piso da linha.
  var PADRAO = { 'pecas': 100, 'pedidos': 100 };
  var estado = { tema: 'escuro', porLinha: 2, largura: 70, ordem: [], blocos: {} };
  var modelos = {};

  function ler() {
    try {
      var bruto = localStorage.getItem(CHAVE);
      if (bruto) {
        var lido = JSON.parse(bruto);
        if (lido && typeof lido === 'object') {
          if (lido.tema === 'claro' || lido.tema === 'escuro') estado.tema = lido.tema;
          if (lido.porLinha === 1 || lido.porLinha === 2 || lido.porLinha === 3) estado.porLinha = lido.porLinha;
          if (typeof lido.largura === 'number' && lido.largura >= 45 && lido.largura <= 160) estado.largura = lido.largura;
          if (Object.prototype.toString.call(lido.ordem) === '[object Array]') estado.ordem = lido.ordem.slice();
          if (lido.blocos && typeof lido.blocos === 'object') {
            Object.keys(lido.blocos).forEach(function (id) {
              var p = Number(lido.blocos[id]);
              if (isFinite(p) && p > 0 && p <= 100) estado.blocos[id] = p;
            });
          }
        }
      }
    } catch (e) {}

    try {
      var brutoModelos = localStorage.getItem(CHAVE_MODELOS);
      if (brutoModelos) {
        var lidos = JSON.parse(brutoModelos);
        if (lidos && typeof lidos === 'object') modelos = lidos;
      }
    } catch (e) {}
  }

  function gravar() {
    try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch (e) {}
  }

  function gravarModelos() {
    try { localStorage.setItem(CHAVE_MODELOS, JSON.stringify(modelos)); } catch (e) {}
  }

  /** Largura minima de um bloco: e o que limita quantos cabem por linha. */
  function piso() { return 100 / estado.porLinha; }

  function aplicar() {
    var html = document.documentElement;
    if (estado.tema === 'claro') html.setAttribute('data-tema', 'claro');
    else html.removeAttribute('data-tema');
    html.style.setProperty('--largura', estado.largura + 'rem');
    html.style.setProperty('--piso', piso() + '%');

    var blocos = document.querySelectorAll('main > section[data-bloco]');
    for (var i = 0; i < blocos.length; i++) {
      var sec = blocos[i];
      var id = sec.getAttribute('data-bloco');
      var p = estado.blocos[id];
      if (typeof p !== 'number' || p < piso()) {
        p = PADRAO[id] != null ? PADRAO[id] : piso();
        if (p < piso()) p = piso();
      }
      if (p > 100) p = 100;
      estado.blocos[id] = p;
      sec.style.width = 'calc(' + p + '% - .75rem)';
    }

    // A ordem dos blocos e a propriedade "order" do flexbox: nao precisa
    // mexer no DOM, so na ordem visual.
    var ids = [];
    for (var j = 0; j < blocos.length; j++) ids.push(blocos[j].getAttribute('data-bloco'));
    var ordem = (estado.ordem || []).filter(function (id) { return ids.indexOf(id) >= 0; });
    for (var k = 0; k < ids.length; k++) { if (ordem.indexOf(ids[k]) < 0) ordem.push(ids[k]); }
    estado.ordem = ordem;
    for (var m = 0; m < ordem.length; m++) {
      var alvo = document.querySelector('main > section[data-bloco="' + ordem[m] + '"]');
      if (alvo) alvo.style.order = String(m);
    }
  }

  /* ---- Modelos de visao (arranjo salvo) ------------------------------- */

  function salvarModelo(nome) {
    modelos[nome] = {
      tema: estado.tema,
      porLinha: estado.porLinha,
      largura: estado.largura,
      ordem: (estado.ordem || []).slice(),
      blocos: JSON.parse(JSON.stringify(estado.blocos))
    };
    gravarModelos();
  }

  function aplicarModelo(nome) {
    var m = modelos[nome];
    if (!m) return false;
    estado.tema = m.tema === 'claro' ? 'claro' : 'escuro';
    estado.porLinha = (m.porLinha === 1 || m.porLinha === 3) ? m.porLinha : 2;
    estado.largura = (typeof m.largura === 'number' && m.largura >= 45 && m.largura <= 160) ? m.largura : 70;
    estado.ordem = (m.ordem || []).slice();
    estado.blocos = JSON.parse(JSON.stringify(m.blocos || {}));
    gravar();
    aplicar();
    return true;
  }

  function apagarModelo(nome) {
    delete modelos[nome];
    gravarModelos();
  }

  function listaModelos() {
    return Object.keys(modelos).sort();
  }

  window.PainelLayout = {
    estado: estado, PADRAO: PADRAO,
    ler: ler, gravar: gravar, piso: piso, aplicar: aplicar,
    salvarModelo: salvarModelo, aplicarModelo: aplicarModelo,
    apagarModelo: apagarModelo, listaModelos: listaModelos
  };

  ler();
  aplicar();
})();
`;

export function loginPage(error?: string, manterMarcado = false): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Painel — Ashar Flutes</title>
<style>${STYLE}</style>
<script>${PAINEL_NUCLEO_JS}</script>
</head>
<body>
<main class="login">
  <section>
    <h2>Painel Ashar Flutes</h2>
    <form method="post" action="/admin/login" autocomplete="off">
      <label>Chave do painel
        <input type="password" name="key" autocomplete="current-password" required autofocus>
      </label>
      <label class="check">
        <input type="checkbox" name="manter" value="1"${manterMarcado ? ' checked' : ''}> Manter conectado por 30 dias
      </label>
      <div class="actions"><button class="primary" type="submit">Receber o código por e-mail</button></div>
      ${error ? `<p class="msg error">${error}</p>` : ''}
      <p class="muted">Dois fatores: a chave e um código de 6 dígitos enviado para o e-mail do ateliê.
        Três tentativas erradas bloqueiam o acesso por 1 hora.</p>
    </form>
  </section>
</main>
</body>
</html>`;
}

/** Passo 2 do login: o código que chegou por e-mail. */
export function otpPage(destino: string, error?: string, manter = false): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Código de acesso — Ashar Flutes</title>
<style>${STYLE}</style>
<script>${PAINEL_NUCLEO_JS}</script>
</head>
<body>
<main class="login">
  <section>
    <h2>Código de acesso</h2>
    <form method="post" action="/admin/otp" autocomplete="off">
      <input type="hidden" name="manter" value="${manter ? '1' : '0'}">
      <label>Código de 6 dígitos
        <input name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required autofocus>
      </label>
      <div class="actions"><button class="primary" type="submit">Entrar no painel</button></div>
      ${error ? `<p class="msg error">${error}</p>` : ''}
      <p class="muted">Enviamos um código para <strong>${destino}</strong>. Ele vale por 10 minutos
        e só pode ser usado uma vez.</p>
      <p class="muted"><a href="/admin/login">← Voltar</a></p>
    </form>
  </section>
</main>
</body>
</html>`;
}

const PANEL_SCRIPT = `
(function () {
  var HEADERS = { 'x-admin-request': '1', 'content-type': 'application/json' };
  var LANGS = ['en', 'fr', 'es', 'it'];

  function $(id) { return document.getElementById(id); }

  function say(id, text, kind) {
    var node = $(id);
    node.textContent = text || '';
    node.className = 'msg' + (kind ? ' ' + kind : '');
  }

  async function api(path, method, body) {
    var res = await fetch(path, {
      method: method,
      headers: HEADERS,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
    var data = {};
    try { data = await res.json(); } catch (e) { data = {}; }
    return { ok: res.ok, status: res.status, data: data };
  }

  function cell(row, text) {
    var td = document.createElement('td');
    td.textContent = text == null ? '' : String(text);
    row.appendChild(td);
    return td;
  }

  var pieces = [];
  var orders = [];

  // ---- Aparencia: tema, disposicao e largura de cada bloco -------------------
  // O nucleo (PAINEL_NUCLEO_JS, no <head>) guarda o estado em
  // localStorage e aplica tema e larguras; aqui ficam os controles e o arraste.
  function blocoAtual() {
    return window.PainelLayout;
  }

  function sincronizarControles() {
    var estado = blocoAtual().estado;
    var botaoTema = $('tema');
    if (botaoTema) botaoTema.textContent = estado.tema === 'claro' ? 'Tema escuro' : 'Tema claro';
    var selTema = $('pref-tema');
    if (selTema) selTema.value = estado.tema;
    var sel = $('pref-linha');
    if (sel) sel.value = String(estado.porLinha);
    var larg = $('pref-largura');
    if (larg) {
      larg.value = String(estado.largura);
      var saida = $('pref-largura-valor');
      if (saida) saida.textContent = estado.largura + 'rem';
    }
  }

  function alternarTema() {
    var layout = blocoAtual();
    layout.estado.tema = layout.estado.tema === 'claro' ? 'escuro' : 'claro';
    layout.gravar();
    layout.aplicar();
    sincronizarControles();
  }

  /**
   * Arraste da borda: o bloco cresce e o vizinho da mesma linha encolhe
   * (a soma da linha continua em 100%). O piso — 100 / blocos por linha — e o
   * que garante que caiba no maximo N blocos por linha.
   */
  function iniciarArraste(ev) {
    ev.preventDefault();
    var layout = blocoAtual();
    var estado = layout.estado;
    var handle = ev.currentTarget;
    var bloco = handle.parentNode;
    var id = bloco.getAttribute('data-bloco');
    var area = document.querySelector('main');
    if (!area || !id) return;
    var larguraArea = area.getBoundingClientRect().width;
    if (!larguraArea) return;

    // O proximo bloco na MESMA linha (mesmo offsetTop) e o que encolhe.
    var todas = Array.prototype.slice.call(document.querySelectorAll('main > section[data-bloco]'));
    var indice = todas.indexOf(bloco);
    var vizinho = null;
    for (var i = indice + 1; i < todas.length; i++) {
      if (todas[i].offsetTop === bloco.offsetTop) { vizinho = todas[i]; break; }
    }
    var vizId = vizinho ? vizinho.getAttribute('data-bloco') : null;

    var inicio = {
      x: ev.clientX,
      p: estado.blocos[id] || layout.piso(),
      vizP: vizId ? (estado.blocos[vizId] || layout.piso()) : 0
    };

    document.body.classList.add('arrastando');

    function mover(e) {
      var delta = ((e.clientX - inicio.x) / larguraArea) * 100;
      var p0 = layout.piso();
      var max = vizId ? 100 - p0 : 100;
      var novo = Math.min(max, Math.max(p0, inicio.p + delta));
      estado.blocos[id] = novo;
      if (vizId) {
        var novoV = Math.min(100, Math.max(p0, inicio.vizP - (novo - inicio.p)));
        estado.blocos[vizId] = novoV;
      }
      layout.aplicar();
    }

    function soltar() {
      document.removeEventListener('pointermove', mover);
      document.removeEventListener('pointerup', soltar);
      document.body.classList.remove('arrastando');
      layout.gravar();
    }

    document.addEventListener('pointermove', mover);
    document.addEventListener('pointerup', soltar);
  }

  function restaurarLayout() {
    var layout = blocoAtual();
    layout.estado.blocos = {};
    layout.estado.ordem = [];
    layout.estado.porLinha = 2;
    layout.estado.largura = 70;
    layout.gravar();
    layout.aplicar();
    sincronizarControles();
    say('pref-msg', 'Layout restaurado.', 'ok');
  }

  /* ---- Configuracao (engrenagem) ------------------------------------- */

  function abrirConfig() {
    sincronizarControles();
    atualizarListaModelos();
    var dlg = $('config-dialog');
    if (!dlg) { console.error('[painel] janela de configuracao nao encontrada'); return; }
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', 'open');
  }

  function atualizarListaModelos() {
    var layout = blocoAtual();
    var sel = $('pref-modelo');
    if (!sel) return;
    var atual = sel.value;
    sel.textContent = '';
    var vazio = document.createElement('option');
    vazio.value = '';
    vazio.textContent = '— escolher —';
    sel.appendChild(vazio);
    layout.listaModelos().forEach(function (nome) {
      var opt = document.createElement('option');
      opt.value = nome;
      opt.textContent = nome;
      sel.appendChild(opt);
    });
    sel.value = atual;
  }

  function salvarModelo() {
    var nome = (prompt('Nome do modelo de visao (ex.: "Visao de venda"):') || '').trim();
    if (!nome) { say('pref-modelo-msg', 'Informe um nome para o modelo.', 'error'); return; }
    var layout = blocoAtual();
    layout.salvarModelo(nome);
    atualizarListaModelos();
    $('pref-modelo').value = nome;
    say('pref-modelo-msg', 'Modelo "' + nome + '" salvo.', 'ok');
  }

  function aplicarModelo() {
    var nome = $('pref-modelo').value;
    if (!nome) { say('pref-modelo-msg', 'Escolha um modelo.', 'error'); return; }
    var layout = blocoAtual();
    if (!layout.aplicarModelo(nome)) { say('pref-modelo-msg', 'Modelo nao encontrado.', 'error'); return; }
    sincronizarControles();
    say('pref-modelo-msg', 'Modelo "' + nome + '" aplicado.', 'ok');
  }

  function apagarModelo() {
    var nome = $('pref-modelo').value;
    if (!nome) { say('pref-modelo-msg', 'Escolha um modelo.', 'error'); return; }
    if (!confirm('Apagar o modelo "' + nome + '"?')) return;
    var layout = blocoAtual();
    layout.apagarModelo(nome);
    atualizarListaModelos();
    say('pref-modelo-msg', 'Modelo apagado.', 'ok');
  }

  /* ---- Arrastar blocos para reordenar -------------------------------- */

  var blocoArrastado = null;

  function iniciarArrasto(evento) {
    var alvo = evento.target.closest ? evento.target.closest('section[data-bloco]') : null;
    if (!alvo) return;
    blocoArrastado = alvo;
    evento.dataTransfer.effectAllowed = 'move';
    try { evento.dataTransfer.setData('text/plain', alvo.getAttribute('data-bloco')); } catch (e) {}
    alvo.classList.add('arrastando-bloco');
  }

  function limparMarcadores() {
    Array.prototype.forEach.call(document.querySelectorAll('.insere-antes, .insere-depois'), function (n) {
      n.classList.remove('insere-antes', 'insere-depois');
    });
  }

  function sobreArrasto(evento) {
    if (!blocoArrastado) return;
    evento.preventDefault();
    var alvo = evento.target.closest ? evento.target.closest('section[data-bloco]') : null;
    if (!alvo || alvo === blocoArrastado) return;
    var caixa = alvo.getBoundingClientRect();
    var depois = evento.clientY > caixa.top + caixa.height / 2;
    limparMarcadores();
    alvo.classList.add(depois ? 'insere-depois' : 'insere-antes');
  }

  function soltar(evento) {
    if (!blocoArrastado) return;
    evento.preventDefault();
    var alvo = evento.target.closest ? evento.target.closest('section[data-bloco]') : null;
    var origem = blocoArrastado;
    blocoArrastado = null;
    limparMarcadores();
    origem.classList.remove('arrastando-bloco');
    if (!alvo || alvo === origem) return;

    var caixa = alvo.getBoundingClientRect();
    var depois = evento.clientY > caixa.top + caixa.height / 2;

    var layout = blocoAtual();
    var ordem = (layout.estado.ordem || []).slice();
    var id = origem.getAttribute('data-bloco');
    var de = ordem.indexOf(id);
    if (de < 0) return;
    ordem.splice(de, 1);
    var para = ordem.indexOf(alvo.getAttribute('data-bloco'));
    ordem.splice(depois ? para + 1 : para, 0, id);
    layout.estado.ordem = ordem;
    layout.gravar();
    layout.aplicar();
    say('pref-msg', 'Ordem dos blocos atualizada.', 'ok');
  }

  function terminarArrasto() {
    if (blocoArrastado) blocoArrastado.classList.remove('arrastando-bloco');
    blocoArrastado = null;
    limparMarcadores();
  }

  var STATUS_PT = {
    pending: 'pagamento em andamento',
    paid: 'pago',
    paid_pending_review: 'pago — fora da reserva',
    expired: 'expirado',
    refunded: 'estornado'
  };

  var LANG_PT = {
    pt: 'português',
    en: 'inglês',
    fr: 'francês',
    es: 'espanhol',
    it: 'italiano'
  };

  function rotuloStatus(status) {
    return STATUS_PT[status] || status;
  }

  function dataHora(ms) {
    if (!ms) return '—';
    var d = new Date(Number(ms));
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function moeda(amount, currency) {
    var valor = Number(amount) / 100;
    var simbolo = currency === 'brl' ? 'R$ ' : (currency === 'eur' ? '€' : '$');
    return simbolo + valor.toFixed(2) + ' ' + String(currency || '').toUpperCase();
  }

  function renderOrders() {
    var body = $('orders-body');
    body.textContent = '';
    if (!orders.length) {
      var empty = document.createElement('tr');
      var td = cell(empty, 'Nenhum pedido ainda.');
      td.colSpan = 7;
      td.className = 'muted';
      body.appendChild(empty);
      return;
    }
    orders.forEach(function (o) {
      var row = document.createElement('tr');

      var pedido = document.createElement('td');
      pedido.textContent = o.id;
      if (o.gateway_ref) {
        var ref = document.createElement('div');
        ref.className = 'muted';
        ref.textContent = o.gateway + ' · ' + o.gateway_ref.slice(0, 12) + '…';
        pedido.appendChild(ref);
      }
      var quando = document.createElement('div');
      quando.className = 'muted';
      quando.textContent = dataHora(o.created_at);
      pedido.appendChild(quando);
      row.appendChild(pedido);

      var peca = document.createElement('td');
      peca.textContent = '#' + o.piece_id + (o.piece_title ? ' · ' + o.piece_title : '');
      if (o.piece_status) {
        var st = document.createElement('div');
        st.className = 'muted';
        st.textContent = 'peça: ' + o.piece_status;
        peca.appendChild(st);
      }
      row.appendChild(peca);

      var comprador = document.createElement('td');
      comprador.textContent = o.customer_name || '—';
      if (o.customer_email) {
        var mail = document.createElement('div');
        mail.className = 'muted';
        mail.textContent = o.customer_email;
        comprador.appendChild(mail);
      }
      if (o.customer_phone) {
        var fone = document.createElement('div');
        fone.className = 'muted';
        fone.textContent = o.customer_phone;
        comprador.appendChild(fone);
      }
      if (o.lang) {
        var idioma = document.createElement('div');
        idioma.className = 'muted';
        idioma.textContent = 'e-mail: ' + (LANG_PT[o.lang] || o.lang);
        comprador.appendChild(idioma);
      }
      row.appendChild(comprador);

      cell(row, moeda(o.amount, o.currency));

      var status = document.createElement('td');
      status.textContent = rotuloStatus(o.status);
      row.appendChild(status);

      var entrega = document.createElement('td');
      if (o.shipping_address && o.shipping_address.length) {
        o.shipping_address.forEach(function (linha) {
          var div = document.createElement('div');
          div.textContent = linha;
          entrega.appendChild(div);
        });
      } else {
        entrega.textContent = '—';
        entrega.className = 'muted';
      }
      if (o.checkout_link) {
        var tela = document.createElement('a');
        tela.href = o.checkout_link;
        tela.textContent = 'tela de pagamento';
        tela.target = '_blank';
        tela.rel = 'noopener';
        entrega.appendChild(document.createElement('br'));
        entrega.appendChild(tela);
      }
      row.appendChild(entrega);

      var aviso = document.createElement('td');
      if (o.notified_at) {
        aviso.textContent = 'ateliê: enviado ' + dataHora(o.notified_at);
      } else if (o.notified_error) {
        aviso.textContent = 'ateliê: falhou — ' + o.notified_error;
        aviso.className = 'erro';
      } else {
        aviso.textContent = 'ateliê: —';
        aviso.className = 'muted';
      }
      if (o.buyer_notified_at) {
        var okComprador = document.createElement('div');
        okComprador.className = 'muted';
        okComprador.textContent = 'comprador: enviado ' + dataHora(o.buyer_notified_at);
        aviso.appendChild(okComprador);
      } else if (o.buyer_notified_error) {
        var erroComprador = document.createElement('div');
        erroComprador.className = 'erro';
        erroComprador.textContent = 'comprador: falhou — ' + o.buyer_notified_error;
        aviso.appendChild(erroComprador);
      }
      // Rastreio: campo (prompt), link e o aviso de envio ao comprador.
      if (o.status === 'paid') {
        var rastro = document.createElement('div');
        rastro.style.marginTop = '.35rem';
        if (o.tracking_url) {
          var verRastro = document.createElement('a');
          verRastro.href = o.tracking_url;
          verRastro.target = '_blank';
          verRastro.rel = 'noopener';
          verRastro.textContent = 'ver rastreio';
          rastro.appendChild(verRastro);
        }
        var btnRastro = document.createElement('button');
        btnRastro.type = 'button';
        btnRastro.textContent = o.tracking_url ? 'Editar rastreio' : 'Rastreio';
        btnRastro.style.marginLeft = '.4rem';
        btnRastro.addEventListener('click', function () { salvarRastreio(o); });
        rastro.appendChild(btnRastro);

        var btnEnvio = document.createElement('button');
        btnEnvio.type = 'button';
        btnEnvio.textContent = 'Avisar envio';
        btnEnvio.style.marginLeft = '.4rem';
        btnEnvio.disabled = !o.tracking_url;
        btnEnvio.addEventListener('click', function () { avisarEnvio(o); });
        rastro.appendChild(btnEnvio);

        if (o.shipped_notified_at) {
          var okEnvio = document.createElement('div');
          okEnvio.className = 'muted';
          okEnvio.textContent = 'envio: avisado ' + dataHora(o.shipped_notified_at);
          rastro.appendChild(okEnvio);
        } else if (o.shipped_notified_error) {
          var erroEnvio = document.createElement('div');
          erroEnvio.className = 'erro';
          erroEnvio.textContent = 'envio: falhou — ' + o.shipped_notified_error;
          rastro.appendChild(erroEnvio);
        }
        aviso.appendChild(rastro);
      }
      row.appendChild(aviso);

      var actions = document.createElement('td');
      if (o.status === 'paid' && !o.bling_order_id) {
        var enviar = document.createElement('button');
        enviar.type = 'button';
        enviar.className = 'primary';
        enviar.textContent = 'Enviar ao Bling';
        enviar.addEventListener('click', function () { exportarBling(o); });
        actions.appendChild(enviar);
      }
      if (o.bling_order_id) {
        var noBling = document.createElement('div');
        noBling.className = 'muted';
        noBling.textContent = 'Bling: pedido #' + o.bling_order_id;
        actions.appendChild(noBling);
      } else if (o.bling_export_error) {
        var erroBling = document.createElement('div');
        erroBling.className = 'erro';
        erroBling.textContent = 'Bling: ' + o.bling_export_error;
        actions.appendChild(erroBling);
      }
      if (o.status === 'paid' || o.status === 'paid_pending_review') {
        var back = document.createElement('button');
        back.type = 'button';
        back.textContent = 'Estornar';
        back.style.marginLeft = '.4rem';
        back.addEventListener('click', function () { refundOrder(o); });
        actions.appendChild(back);
      }
      if (o.status === 'paid' && o.customer_email) {
        var reenviar = document.createElement('button');
        reenviar.type = 'button';
        reenviar.textContent = 'Reenviar confirmação';
        reenviar.style.marginLeft = '.4rem';
        reenviar.addEventListener('click', function () { resendBuyerEmail(o); });
        actions.appendChild(reenviar);
      }
      row.appendChild(actions);

      body.appendChild(row);
    });
  }

  async function salvarRastreio(o) {
    var valor = window.prompt('Link de rastreio (https://…) ou o código do objeto:', o.tracking_url || '');
    if (valor === null) return;
    var res = await api('/api/admin/orders/tracking', 'POST', { order_id: o.id, tracking: valor });
    if (!res.ok) { say('orders-msg', res.data.error || 'Falha ao salvar o rastreio.', 'error'); return; }
    say('orders-msg', res.data.tracking_url ? 'Rastreio salvo.' : 'Rastreio removido.', 'ok');
    await loadOrders();
  }

  async function avisarEnvio(o) {
    if (!o.tracking_url) { say('orders-msg', 'Salve o link de rastreio antes de avisar.', 'error'); return; }
    if (!window.confirm('Marcar ' + o.id + ' como enviado e avisar ' + (o.customer_email || 'o comprador') + '?')) return;
    say('orders-msg', 'Enviando o aviso de envio…');
    var res = await api('/api/admin/orders/shipped', 'POST', { order_id: o.id });
    if (!res.ok) {
      say('orders-msg', res.data.erro || res.data.error || 'Falha ao avisar o comprador.', 'error');
      await loadOrders();
      return;
    }
    say('orders-msg', 'Aviso de envio enviado para ' + res.data.para + '.', 'ok');
    await loadOrders();
  }

  async function exportarBling(o) {
    if (!confirm('Enviar o pedido ' + o.id + ' para o Bling? Isso cria o contato e o pedido de venda na sua conta (a nota fiscal continua sendo emitida por você).')) return;
    say('orders-msg', 'Enviando ao Bling…');
    var res = await api('/api/admin/bling/exportar', 'POST', { order_id: o.id });
    if (!res.ok) {
      say('orders-msg', res.data.erro || res.data.error || 'Falha ao enviar ao Bling.', 'error');
      await loadOrders();
      return;
    }
    if (res.data.jaExportado) {
      say('orders-msg', 'Este pedido já estava no Bling (#' + res.data.blingPedidoId + ').', 'ok');
    } else {
      say('orders-msg', 'Pedido enviado ao Bling (#' + res.data.blingPedidoId + ').', 'ok');
    }
    await loadOrders();
  }

  async function refundOrder(o) {
    if (!confirm('Estornar o pagamento do pedido ' + o.id + '? A devolução é definitiva.')) return;
    say('orders-msg', 'Estornando…');
    var res = await api('/api/admin/refund', 'POST', { order_id: o.id });
    if (!res.ok) { say('orders-msg', res.data.error || 'Falha ao estornar.', 'error'); return; }
    var extra = res.data.piece_released ? ' A peça #' + o.piece_id + ' voltou para a vitrine.' : '';
    say('orders-msg', 'Pagamento estornado.' + extra, 'ok');
    await loadOrders();
    await loadPieces();
  }

  async function resendBuyerEmail(o) {
    if (!confirm('Reenviar a confirmação para ' + o.customer_email + '?')) return;
    say('orders-msg', 'Reenviando a confirmação ao comprador…');
    var res = await api('/api/admin/buyer-email', 'POST', { order_id: o.id });
    if (!res.ok) { say('orders-msg', res.data.error || 'Falha ao reenviar.', 'error'); return; }
    var idioma = res.data.lang ? (LANG_PT[res.data.lang] || res.data.lang) : '—';
    say('orders-msg', 'Confirmação reenviada para ' + res.data.para + ' (' + idioma + ').', 'ok');
    await loadOrders();
  }

  async function loadOrders() {
    var res = await api('/api/admin/orders', 'GET');
    if (!res.ok) { say('orders-msg', 'Não foi possível carregar os pedidos.', 'error'); return; }
    orders = res.data.orders || [];
    renderOrders();
  }

  function renderList() {
    var body = $('pieces-body');
    body.textContent = '';
    if (!pieces.length) {
      var empty = document.createElement('tr');
      var td = cell(empty, 'Nenhuma peça cadastrada.');
      td.colSpan = 7;
      td.className = 'muted';
      body.appendChild(empty);
      return;
    }
    pieces.forEach(function (p) {
      var row = document.createElement('tr');
      cell(row, p.id);
      cell(row, p.type_label);
      cell(row, p.title_pt);
      cell(row, 'R$ ' + Number(p.price_brl_reais).toFixed(2));
      cell(row, p.status);
      var pedido = document.createElement('td');
      if (p.pedido) {
        pedido.textContent = p.pedido.customer_name || p.pedido.customer_email || p.pedido.id;
        if (p.pedido.checkout_link) {
          var tela = document.createElement('a');
          tela.href = p.pedido.checkout_link;
          tela.textContent = 'tela de pagamento';
          tela.target = '_blank';
          tela.rel = 'noopener';
          pedido.appendChild(document.createElement('br'));
          pedido.appendChild(tela);
        }
        if (p.pedido.retorno === 'sem') {
          var aviso = document.createElement('div');
          aviso.className = 'muted';
          aviso.textContent = 'sem retorno automático (domínio não cadastrado)';
          pedido.appendChild(aviso);
        }
      } else {
        pedido.textContent = '—';
      }
      row.appendChild(pedido);
      var video = document.createElement('td');
      if (p.video_key) {
        var link = document.createElement('a');
        link.href = '/api/media/' + p.video_key;
        link.textContent = 'ver';
        link.target = '_blank';
        link.rel = 'noopener';
        video.appendChild(link);
      } else {
        video.textContent = '—';
      }
      row.appendChild(video);
      var actions = document.createElement('td');
      var edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'Editar';
      edit.addEventListener('click', function () { fillForm(p); });
      actions.appendChild(edit);
      if (p.status === 'reserved' && p.order_id) {
        var fix = document.createElement('button');
        fix.type = 'button';
        fix.textContent = 'Reconciliar';
        fix.style.marginLeft = '.4rem';
        fix.addEventListener('click', function () { reconcile(p); });
        actions.appendChild(fix);
        if (p.pedido && (p.pedido.status === 'paid' || p.pedido.status === 'paid_pending_review')) {
          var back = document.createElement('button');
          back.type = 'button';
          back.textContent = 'Estornar';
          back.style.marginLeft = '.4rem';
          back.addEventListener('click', function () { refund(p); });
          actions.appendChild(back);
        }
      }
      row.appendChild(actions);
      body.appendChild(row);
    });
  }

  async function reconcile(p) {
    say('list-msg', 'Conferindo o pagamento na Stripe…');
    var res = await api('/api/admin/reconcile', 'POST', { order_id: p.order_id });
    if (!res.ok) { say('list-msg', res.data.error || 'Falha ao reconciliar.', 'error'); return; }
    if (res.data.sold) {
      say('list-msg', 'Peça #' + p.id + ' marcada como vendida (pagamento confirmado).', 'ok');
    } else {
      say('list-msg', 'Pagamento de #' + p.id + ' recebido, mas a peça não está mais reservada por este pedido: decida se vende ou estorna.', 'error');
    }
    await loadPieces();
  }

  async function refund(p) {
    if (!confirm('Estornar o pagamento do pedido ' + p.order_id + '? A devolução é definitiva.')) return;
    say('list-msg', 'Estornando…');
    var res = await api('/api/admin/refund', 'POST', { order_id: p.order_id });
    if (!res.ok) { say('list-msg', res.data.error || 'Falha ao estornar.', 'error'); return; }
    say('list-msg', 'Pagamento estornado.', 'ok');
    await loadPieces();
  }

  async function loadPieces() {
    var res = await api('/api/admin/pieces', 'GET');
    if (!res.ok) { say('list-msg', 'Não foi possível carregar as peças.', 'error'); return; }
    pieces = res.data.pieces || [];
    renderList();
  }

  async function loadSpread() {
    var res = await api('/api/admin/settings', 'GET');
    if (!res.ok) return;
    $('spread').value = (Number(res.data.fx_spread) * 100).toFixed(2);
  }

  function fillForm(p) {
    $('editing').value = p.id;
    $('f-id').value = p.id;
    $('f-id').readOnly = true;
    $('f-type').value = p.type;
    $('f-type-label').value = p.type_label;
    $('f-price').value = Number(p.price_brl_reais).toFixed(2);
    $('f-length').value = p.length || '';
    $('f-tuning').value = p.tuning || '';
    $('f-sku').value = p.sku || '';
    $('f-title-pt').value = p.title_pt || '';
    $('f-desc-pt').value = p.desc_pt || '';
    LANGS.forEach(function (lang) {
      $('f-title-' + lang).value = p['title_' + lang] || '';
      $('f-desc-' + lang).value = p['desc_' + lang] || '';
    });
    $('f-video-key').value = p.video_key || '';
    $('f-poster-key').value = p.poster_key || '';
    $('f-photo-key').value = p.photo_key || '';
    mostrarMidiaAtual(p);
    $('f-status').value = ['available', 'sold', 'hidden'].indexOf(p.status) >= 0 ? p.status : '';
    $('form-title').textContent = 'Editar peça #' + p.id;
    $('f-status').disabled = false;
    say('form-msg', p.status === 'reserved'
      ? 'Peça reservada por um pedido em andamento. Marque como vendida (pagamento confirmado) ou devolva ao acervo (o cliente cancelou).'
      : '', 'error');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetForm() {
    $('editing').value = '';
    $('f-id').readOnly = false;
    ['f-id', 'f-type-label', 'f-price', 'f-length', 'f-tuning', 'f-sku', 'f-title-pt', 'f-desc-pt', 'f-video-key', 'f-poster-key', 'f-photo-key'].forEach(function (id) {
      $(id).value = '';
    });
    LANGS.forEach(function (lang) {
      $('f-title-' + lang).value = '';
      $('f-desc-' + lang).value = '';
    });
    $('f-video').value = '';
    $('f-status').value = 'available';
    $('f-status').disabled = false;
    $('form-title').textContent = 'Nova peça';
    mostrarMidiaAtual(null);
    say('form-msg', '');
    say('upload-msg', '');
    say('translate-msg', '');
  }

  function readForm() {
    var title = { pt: $('f-title-pt').value };
    var desc = { pt: $('f-desc-pt').value };
    LANGS.forEach(function (lang) {
      title[lang] = $('f-title-' + lang).value;
      desc[lang] = $('f-desc-' + lang).value;
    });
    return {
      id: $('f-id').value.trim(),
      type: $('f-type').value,
      type_label: $('f-type-label').value.trim(),
      price_brl: Number($('f-price').value),
      title: title,
      desc: desc,
      length: $('f-length').value.trim(),
      tuning: $('f-tuning').value.trim(),
      sku: $('f-sku').value.trim(),
      video_key: $('f-video-key').value.trim(),
      poster_key: $('f-poster-key').value.trim(),
      photo_key: $('f-photo-key').value.trim(),
      status: $('f-status').value
    };
  }

  async function save() {
    var editing = $('editing').value;
    var payload = readForm();
    say('form-msg', 'Salvando…');
    var res = await api('/api/admin/pieces', editing ? 'PATCH' : 'POST', payload);
    if (!res.ok) { say('form-msg', res.data.error || 'Falha ao salvar.', 'error'); return; }
    say('form-msg', 'Peça #' + payload.id + ' salva.', 'ok');
    resetForm();
    await loadPieces();
  }

  async function translateOne(text, prefix) {
    var res = await api('/api/admin/translate', 'POST', { text: text });
    if (!res.ok) return res.data.error || 'falha na tradução';
    var out = res.data.translations || {};
    LANGS.forEach(function (lang) {
      if (out[lang]) $(prefix + '-' + lang).value = out[lang];
    });
    var errors = res.data.errors;
    return errors ? 'falhou em: ' + Object.keys(errors).join(', ') : null;
  }

  async function translate() {
    var title = $('f-title-pt').value.trim();
    var desc = $('f-desc-pt').value.trim();
    if (!title && !desc) { say('translate-msg', 'Preencha o título e/ou a descrição em PT-BR primeiro.', 'error'); return; }
    $('translate').disabled = true;
    say('translate-msg', 'Traduzindo…');
    var problems = [];
    if (title) { var t = await translateOne(title, 'f-title'); if (t) problems.push('título (' + t + ')'); }
    if (desc) { var d = await translateOne(desc, 'f-desc'); if (d) problems.push('descrição (' + d + ')'); }
    $('translate').disabled = false;
    if (problems.length) say('translate-msg', 'Tradução parcial: ' + problems.join('; '), 'error');
    else say('translate-msg', 'Campos traduzidos. Revise antes de salvar.', 'ok');
  }

  /**
   * Extrai um frame do video como JPEG (a capa da peca).
   *
   * Tudo acontece no navegador: o video local vira um <video> temporario, o
   * primeiro quadro e desenhado num canvas e sai como blob. E assim que a capa
   * e' sempre um frame do video de verdade — sem ffmpeg no servidor.
   */
  function extrairCapa(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var video = document.createElement('video');
      video.preload = 'auto';
      video.muted = true;
      video.playsInline = true;
      video.src = url;

      function limpar() { URL.revokeObjectURL(url); }

      function desenhar() {
        try {
          var canvas = document.createElement('canvas');
          var largura = Math.min(1280, video.videoWidth || 1280);
          var altura = Math.round(largura * ((video.videoHeight || 720) / (video.videoWidth || 1280)));
          canvas.width = largura;
          canvas.height = altura;
          canvas.getContext('2d').drawImage(video, 0, 0, largura, altura);
          canvas.toBlob(function (blob) {
            limpar();
            if (blob) resolve(blob); else reject(new Error('nao foi possivel gerar a capa'));
          }, 'image/jpeg', 0.86);
        } catch (erro) {
          limpar();
          reject(erro);
        }
      }

      video.addEventListener('loadeddata', function () {
        // O primeiro quadro: e onde o atelie enquadra a flauta.
        try { video.currentTime = 0.05; } catch (e) { desenhar(); }
      });
      video.addEventListener('seeked', desenhar);
      video.addEventListener('error', function () {
        limpar();
        reject(new Error('o navegador nao conseguiu ler este video'));
      });
      video.load();
    });
  }

  /** Envia um arquivo para o R2 (URL pre-assinada) e devolve a chave. */
  async function enviarParaR2(pieceId, file, kind) {
    var res = await api('/api/admin/upload-url', 'POST', {
      piece_id: pieceId,
      content_type: file.type || 'application/octet-stream',
      size: file.size,
      kind: kind
    });
    if (!res.ok) throw new Error(res.data.error || 'Falha ao preparar o envio.');

    var put = await fetch(res.data.putUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file
    });
    if (!put.ok) throw new Error('O bucket recusou o envio (HTTP ' + put.status + ').');
    return res.data.key;
  }

  /** Mostra o que esta vinculado hoje na peca aberta no formulario. */
  function mostrarMidiaAtual(p) {
    var alvo = $('video-atual');
    if (!alvo) return;
    if (!p) { alvo.textContent = 'Nenhum vídeo vinculado.'; return; }
    var partes = [];
    if (p.video_key) partes.push('vídeo: ' + p.video_key);
    if (p.poster_key) partes.push('capa: ' + p.poster_key);
    if (p.photo_key) partes.push('foto: ' + p.photo_key);
    alvo.textContent = partes.length ? 'Vinculado agora — ' + partes.join(' · ') : 'Nenhum vídeo vinculado.';
  }

  function removerVideo() {
    var chave = $('f-video-key').value.trim();
    if (!chave) { say('upload-msg', 'Esta peça não tem vídeo vinculado.', 'error'); return; }
    $('f-video-key').value = '';
    $('f-poster-key').value = '';
    $('f-video').value = '';
    say('upload-msg', 'Vídeo e capa marcados para remoção. Clique em "Salvar peça" — o arquivo será apagado do armazenamento.', 'ok');
  }

  function removerFoto() {
    var chave = $('f-photo-key').value.trim();
    if (!chave) { say('foto-msg', 'Esta peça não tem foto vinculada.', 'error'); return; }
    $('f-photo-key').value = '';
    $('f-foto').value = '';
    say('foto-msg', 'Foto marcada para remoção. Clique em "Salvar peça" — o arquivo será apagado do armazenamento.', 'ok');
  }

  async function upload() {
    var file = $('f-video').files[0];
    if (!file) { say('upload-msg', 'Escolha um arquivo de vídeo.', 'error'); return; }
    var pieceId = $('f-id').value.trim();
    if (!pieceId) { say('upload-msg', 'Informe o nº da peça antes de enviar o vídeo.', 'error'); return; }
    $('upload').disabled = true;
    say('upload-msg', 'Enviando ' + Math.round(file.size / 1024 / 1024) + ' MB para o bucket…');
    try {
      var chave = await enviarParaR2(pieceId, file, 'video');
      $('f-video-key').value = chave;

      // A capa: um frame do proprio video, extraido aqui no navegador.
      try {
        say('upload-msg', 'Vídeo enviado. Extraindo a capa…');
        var blob = await extrairCapa(file);
        var chaveCapa = await enviarParaR2(pieceId, blob, 'poster');
        $('f-poster-key').value = chaveCapa;
        say('upload-msg', 'Vídeo enviado (' + chave + ') e capa gerada (' + chaveCapa + '). Salve a peça para vincular.', 'ok');
      } catch (erroCapa) {
        say('upload-msg', 'Vídeo enviado (' + chave + '), mas a capa não pôde ser gerada: ' + erroCapa.message + '. Salve a peça e envie a capa depois.', 'error');
      }
    } catch (erro) {
      say('upload-msg', 'Falha no envio: ' + erro.message, 'error');
    }
    $('upload').disabled = false;
  }

  /** Foto para o feed do Google Merchant (nao aparece na pagina). */
  async function uploadFoto() {
    var file = $('f-foto').files[0];
    if (!file) { say('foto-msg', 'Escolha um arquivo de imagem.', 'error'); return; }
    var pieceId = $('f-id').value.trim();
    if (!pieceId) { say('foto-msg', 'Informe o nº da peça antes de enviar a foto.', 'error'); return; }
    $('foto').disabled = true;
    say('foto-msg', 'Enviando a foto…');
    try {
      var chave = await enviarParaR2(pieceId, file, 'photo');
      $('f-photo-key').value = chave;
      say('foto-msg', 'Foto enviada (' + chave + '). Salve a peça para vincular.', 'ok');
    } catch (erro) {
      say('foto-msg', 'Falha no envio: ' + erro.message, 'error');
    }
    $('foto').disabled = false;
  }

  async function saveSpread() {
    var percent = Number($('spread').value);
    if (!isFinite(percent) || percent < 0 || percent > 50) { say('spread-msg', 'Use um valor entre 0 e 50.', 'error'); return; }
    var res = await api('/api/admin/settings', 'PUT', { fx_spread: percent / 100 });
    if (!res.ok) { say('spread-msg', res.data.error || 'Falha ao salvar.', 'error'); return; }
    say('spread-msg', 'Spread salvo: ' + percent.toFixed(2) + '% sobre o câmbio.', 'ok');
  }

  /* ---- Bling (Onda 4.1) ---------------------------------------------- */

  function dataCurta(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  async function loadBling() {
    var estado = $('bling-estado');
    var res = await api('/api/admin/bling/status', 'GET');
    if (!res.ok) {
      if (estado) estado.textContent = 'Não foi possível ler o estado do Bling.';
      return;
    }
    var d = res.data || {};
    if (estado) {
      if (!d.configurado) {
        estado.textContent = 'Falta configurar o aplicativo: BLING_CLIENT_ID e BLING_CLIENT_SECRET nos secrets.';
      } else if (d.conectado) {
        estado.textContent = 'Conectado. Credencial atual até ' + dataCurta(d.expira_em) + '.';
      } else {
        estado.textContent = 'Ainda não conectado.';
      }
    }
    var destino = d.destino || {};
    if ($('bling-loja')) $('bling-loja').value = destino.lojaId || '';
    if ($('bling-stripe')) $('bling-stripe').value = destino.stripeCartao || '';
    if ($('bling-pix')) $('bling-pix').value = destino.asaasPix || '';
    if ($('bling-cartao')) $('bling-cartao').value = destino.asaasCartao || '';
    if ($('bling-redirect') && d.redirect_uri) {
      $('bling-redirect').textContent = 'No Bling, a URL de redirecionamento deve ser: ' + d.redirect_uri;
    }
    if ($('bling-conectar')) $('bling-conectar').textContent = d.conectado ? 'Reconectar ao Bling' : 'Conectar ao Bling';
    if ($('bling-auto')) $('bling-auto').checked = Boolean(d.auto_export);
  }

  function preencherOpcoes(idLista, itens, rotulo) {
    var lista = $(idLista);
    if (!lista) return;
    while (lista.firstChild) lista.removeChild(lista.firstChild);
    (itens || []).forEach(function (item) {
      var op = document.createElement('option');
      op.value = String(item.id);
      op.label = rotulo(item);
      lista.appendChild(op);
    });
  }

  async function carregarListasBling() {
    say('bling-msg', 'Consultando o Bling…');
    var formas = await api('/api/admin/bling/formas-pagamento', 'GET');
    if (formas.ok) {
      preencherOpcoes('bling-formas', (formas.data || {}).formas, function (f) {
        return f.descricao + (f.tipoPagamento ? ' (tipo ' + f.tipoPagamento + ')' : '') + (f.ativa ? '' : ' — inativa');
      });
    }
    var canais = await api('/api/admin/bling/canais-venda', 'GET');
    if (canais.ok) {
      preencherOpcoes('bling-lojas', (canais.data || {}).canais, function (c) {
        return c.descricao + (c.habilitado ? '' : ' — desabilitado');
      });
    }
    var totalFormas = formas.ok ? ((formas.data || {}).formas || []).length : 0;
    if (!formas.ok && !canais.ok) {
      say('bling-msg', 'Não foi possível consultar o Bling agora. Tente de novo.', 'error');
      return;
    }
    var texto = totalFormas + ' forma(s) de pagamento carregadas.';
    if (!canais.ok) {
      texto += ' O aplicativo não tem o escopo de canais de venda — deixe a loja em branco (o campo não é obrigatório no pedido).';
    } else {
      texto += ' ' + ((canais.data || {}).canais || []).length + ' canal(is) de venda carregados.';
    }
    say('bling-msg', texto, canais.ok ? 'ok' : 'error');
  }

  async function saveBling() {
    var corpo = {
      loja_id: $('bling-loja') ? $('bling-loja').value : '',
      stripe_cartao: $('bling-stripe') ? $('bling-stripe').value : '',
      asaas_pix: $('bling-pix') ? $('bling-pix').value : '',
      asaas_cartao: $('bling-cartao') ? $('bling-cartao').value : '',
      auto_export: $('bling-auto') ? $('bling-auto').checked : false
    };
    var res = await api('/api/admin/bling/config', 'POST', corpo);
    if (!res.ok) { say('bling-msg', res.data.error || 'Falha ao salvar os ids.', 'error'); return; }
    say('bling-msg', 'Ids salvos.', 'ok');
  }

  async function desconectarBling() {
    if (!window.confirm('Desconectar o Bling? O site deixa de criar pedidos na sua conta até você conectar de novo.')) return;
    var res = await api('/api/admin/bling/disconnect', 'POST', {});
    if (!res.ok) { say('bling-msg', 'Falha ao desconectar.', 'error'); return; }
    say('bling-msg', 'Desconectado.', 'ok');
    loadBling();
  }

  /**
   * Tipos de flauta (Onda 5.1): a lista vive no D1 e alimenta tanto o seletor
   * desta peca quanto os botoes de filtro da vitrine. Sem ela o seletor fica
   * vazio — por isso e' carregada antes de qualquer edicao de peca.
   */
  async function carregarTipos(mensagem) {
    var res = await api('/api/admin/types', 'GET');
    var select = $('f-type');
    var lista = $('t-list');
    if (!res.ok) {
      say('t-msg', (res.data && res.data.error) || 'Falha ao carregar os tipos.', 'error');
      return;
    }

    var tipos = (res.data && res.data.types) || [];
    var atual = select.value;
    select.innerHTML = '';
    if (!tipos.length) {
      var vazio = document.createElement('option');
      vazio.value = '';
      vazio.textContent = '(nenhum tipo cadastrado)';
      select.appendChild(vazio);
    }
    tipos.forEach(function (t) {
      var opt = document.createElement('option');
      opt.value = t.code;
      opt.textContent = t.code + ' — ' + t.label;
      select.appendChild(opt);
    });
    if (atual) select.value = atual;

    if (lista) {
      lista.innerHTML = '';
      tipos.forEach(function (t) {
        var li = document.createElement('li');
        var texto = document.createElement('span');
        var n = Number(t.pieces || 0);
        texto.textContent = t.code + ' — ' + t.label + ' (' + n + (n === 1 ? ' peça' : ' peças') + ')';
        li.appendChild(texto);
        var botao = document.createElement('button');
        botao.type = 'button';
        botao.textContent = 'excluir';
        botao.style.marginLeft = '0.5rem';
        botao.addEventListener('click', function () { excluirTipo(t.code); });
        li.appendChild(botao);
        lista.appendChild(li);
      });
    }

    if (mensagem) say('t-msg', mensagem, 'ok');
  }

  async function adicionarTipo() {
    var code = (($('t-code').value || '')).trim().toLowerCase();
    var label = (($('t-label').value || '')).trim();
    if (!code || !label) { say('t-msg', 'Informe o código e o rótulo do tipo.', 'error'); return; }

    var res = await api('/api/admin/types', 'POST', { code: code, label: label });
    if (!res.ok) { say('t-msg', (res.data && res.data.error) || 'Falha ao criar o tipo.', 'error'); return; }

    $('t-code').value = '';
    $('t-label').value = '';
    say('t-msg', 'Tipo "' + res.data.code + '" criado.', 'ok');
    await carregarTipos();
    $('f-type').value = res.data.code;
  }

  async function excluirTipo(code) {
    if (!window.confirm('Excluir o tipo "' + code + '"? Só é possível se nenhuma peça usar.')) return;

    var res = await api('/api/admin/types?code=' + encodeURIComponent(code), 'DELETE');
    if (!res.ok) { say('t-msg', (res.data && res.data.error) || 'Falha ao excluir o tipo.', 'error'); return; }

    say('t-msg', 'Tipo "' + code + '" excluído.', 'ok');
    await carregarTipos();
  }

  async function testEmail() {
    say('email-msg', 'Enviando e-mail de teste…');
    var res = await api('/api/admin/email-test', 'POST', {});
    if (!res.ok) { say('email-msg', res.data.error || 'Falha no envio do e-mail.', 'error'); return; }
    say('email-msg', 'E-mail de teste enviado (id ' + (res.data.message_id || '—') + '). Confira a caixa de entrada.', 'ok');
  }

  $('save').addEventListener('click', save);
  $('reset').addEventListener('click', resetForm);
  $('translate').addEventListener('click', translate);
  aoEvento('upload', 'click', upload);
  aoEvento('remover-video', 'click', removerVideo);
  aoEvento('remover-foto', 'click', removerFoto);
  aoEvento('foto', 'click', uploadFoto);
  aoEvento('bling-carregar', 'click', carregarListasBling);
  aoEvento('bling-salvar', 'click', saveBling);
  aoEvento('bling-desconectar', 'click', desconectarBling);
  $('save-spread').addEventListener('click', saveSpread);
  aoEvento('t-add', 'click', adicionarTipo);
  $('email-test').addEventListener('click', testEmail);
  // Cada elemento e procurado com guarda: um id faltando nao pode derrubar
  // o painel inteiro.
  function aoEvento(id, evento, funcao) {
    var el = $(id);
    if (el) el.addEventListener(evento, funcao);
  }

  aoEvento('tema', 'click', alternarTema);
  aoEvento('config', 'click', abrirConfig);
  aoEvento('config-fechar', 'click', function () {
    var dlg = $('config-dialog');
    if (!dlg) return;
    if (typeof dlg.close === 'function') dlg.close();
    else dlg.removeAttribute('open');
  });
  aoEvento('pref-tema', 'change', function () {
    var layout = blocoAtual();
    layout.estado.tema = $('pref-tema').value === 'claro' ? 'claro' : 'escuro';
    layout.gravar();
    layout.aplicar();
    sincronizarControles();
  });
  aoEvento('pref-linha', 'change', function () {
    var layout = blocoAtual();
    var n = Number($('pref-linha').value);
    layout.estado.porLinha = (n === 1 || n === 3) ? n : 2;
    layout.gravar();
    layout.aplicar();
    sincronizarControles();
  });
  aoEvento('pref-largura', 'input', function () {
    var layout = blocoAtual();
    var v = Number($('pref-largura').value);
    if (v >= 45 && v <= 160) layout.estado.largura = v;
    layout.gravar();
    layout.aplicar();
    sincronizarControles();
  });
  aoEvento('pref-restaurar', 'click', restaurarLayout);
  aoEvento('pref-modelo-salvar', 'click', salvarModelo);
  aoEvento('pref-modelo-aplicar', 'click', aplicarModelo);
  aoEvento('pref-modelo-apagar', 'click', apagarModelo);

  // Arrastar os blocos: o titulo e a alca.
  Array.prototype.forEach.call(document.querySelectorAll('main > section[data-bloco]'), function (sec) {
    var titulo = sec.querySelector('h2');
    if (!titulo) return;
    titulo.setAttribute('draggable', 'true');
    titulo.addEventListener('dragstart', iniciarArrasto);
    sec.addEventListener('dragover', sobreArrasto);
    sec.addEventListener('drop', soltar);
    sec.addEventListener('dragend', terminarArrasto);
  });

  // As bordas de arraste de cada bloco.
  Array.prototype.forEach.call(document.querySelectorAll('.borda'), function (borda) {
    borda.addEventListener('pointerdown', iniciarArraste);
  });

  blocoAtual().ler();
  blocoAtual().aplicar();
  sincronizarControles();
  loadSpread();
  // A lista de tipos precisa estar carregada antes de abrir uma peca para
  // editar: o seletor e' o que leva o type da peca para o formulario. Se ela
  // falhar, a lista de pecas carrega do mesmo jeito (o painel nao pode ficar
  // inutilizavel por causa do seletor).
  carregarTipos()
    .catch(function () { say('t-msg', 'Falha ao carregar os tipos.', 'error'); })
    .then(function () { loadPieces(); });
  loadOrders();
  loadBling();

  // Retorno do OAuth do Bling: o callback manda ?bling=conectado|recusado.
  (function avisoDoBling() {
    var marca = '';
    try { marca = new URLSearchParams(window.location.search).get('bling') || ''; } catch (e) { marca = ''; }
    if (marca === 'conectado') say('bling-msg', 'Bling conectado.', 'ok');
    else if (marca === 'recusado') say('bling-msg', 'Autorização recusada no Bling.', 'error');
  })();
})();
`;

export function panelPage(): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Painel — Ashar Flutes</title>
<style>${STYLE}</style>
<script>${PAINEL_NUCLEO_JS}</script>
</head>
<body>
<header>
  <h1>Ashar Flutes · painel</h1>
  <div class="acoes">
    <a class="topo-link" href="/" target="_blank" rel="noopener">Ver a vitrine ↗</a>
    <button id="tema" type="button">Tema claro</button>
    <button id="config" class="engrenagem" type="button" title="Configurar o painel">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <circle cx="12" cy="12" r="3.2"></circle>
        <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.6 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.6a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1Z"></path>
      </svg>
    </button>
    <form method="post" action="/admin/logout"><button type="submit">Sair</button></form>
  </div>
</header>
<main class="painel">
  <section data-bloco="cambio">
    <div class="borda" title="Arraste a borda para ajustar a largura"></div>
    <h2>Câmbio</h2>
    <div class="campo-acao">
      <label>Spread sobre o câmbio (%)
        <input id="spread" type="number" step="0.01" min="0" max="50">
      </label>
      <button id="save-spread" type="button">Salvar spread</button>
    </div>
    <p class="msg" id="spread-msg"></p>
    <p class="muted">O câmbio é fixado uma vez por dia (UTC) e vale para a vitrine e para o checkout.
      O spread entra sobre o valor em BRL na conversão para USD e EUR.</p>
  </section>

  <section data-bloco="bling">
    <div class="borda" title="Arraste a borda para ajustar a largura"></div>
    <h2>Bling (pedidos)</h2>
    <p class="muted" id="bling-estado">Verificando a conexão…</p>
    <p class="muted">Conectar autoriza este site a criar <strong>contato</strong> e <strong>pedido de venda</strong>
      na sua conta do Bling. A nota fiscal continua sendo emitida por você, no painel do Bling.</p>
    <div class="actions">
      <a id="bling-conectar" class="botao-link" href="/api/admin/bling/oauth-start">Conectar ao Bling</a>
      <button id="bling-desconectar" type="button">Desconectar</button>
    </div>
    <p class="muted" id="bling-redirect"></p>
    <div class="actions"><button id="bling-carregar" type="button">Carregar do Bling</button></div>
    <div class="row">
      <label>Loja/canal
        <input id="bling-loja" type="number" min="1" step="1" list="bling-lojas" placeholder="id no Bling">
      </label>
      <label>Cartão — Stripe
        <input id="bling-stripe" type="number" min="1" step="1" list="bling-formas" placeholder="id no Bling">
      </label>
      <label>PIX — Asaas
        <input id="bling-pix" type="number" min="1" step="1" list="bling-formas" placeholder="id no Bling">
      </label>
      <label>Cartão — Asaas
        <input id="bling-cartao" type="number" min="1" step="1" list="bling-formas" placeholder="id no Bling">
      </label>
    </div>
    <datalist id="bling-lojas"></datalist>
    <datalist id="bling-formas"></datalist>
    <label style="display:flex;align-items:center;gap:.5rem;margin:.6rem 0">
      <input id="bling-auto" type="checkbox" style="width:auto">
      <span>Enviar o pedido ao Bling automaticamente quando o pagamento for confirmado</span>
    </label>
    <p class="muted">Ligado: o pedido entra no Bling em "Em aberto" assim que o pagamento cai — você confere e
      fatura lá. Desligado: o envio é o botão "Enviar ao Bling" na lista de pedidos.</p>
    <div class="actions"><button id="bling-salvar" type="button">Salvar ids</button></div>
    <p class="msg" id="bling-msg"></p>
    <p class="muted">Os ids vêm do painel do Bling (loja/canal de venda e formas de pagamento). Sem eles o pedido
      não é exportado — melhor ficar pendente do que gravar um valor financeiro errado.</p>
  </section>

  <section data-bloco="email">
    <div class="borda" title="Arraste a borda para ajustar a largura"></div>
    <h2>Aviso de venda por e-mail</h2>
    <p class="muted">Cada pagamento confirmado dispara um e-mail para o ateliê com o pedido, a peça, o valor e o
      endereço de entrega. O envio usa o Cloudflare Email Sending (REST API); o destino é configurado no
      <code>EMAIL_TO</code> e o remetente no <code>EMAIL_FROM</code>.</p>
    <div class="actions"><button id="email-test" type="button">Enviar e-mail de teste</button></div>
    <p class="msg" id="email-msg"></p>
  </section>

  <section data-bloco="feed">
    <div class="borda" title="Arraste a borda para ajustar a largura"></div>
    <h2>Feed para o Google Shopping</h2>
    <p class="muted">O feed sai direto do catálogo do painel: preço, foto, vídeo, disponibilidade e o link da peça.
      No Merchant Center, cadastre um dos endereços abaixo em “feeds RSS”.</p>
    <p class="muted">RSS: <code>/feed.xml</code> · CSV: <code>/feed.csv</code> — com <code>?lang=</code>
      (pt, en, fr, es, it) e <code>?moeda=</code> (brl, usd, eur).</p>
    <p class="muted">Entram no feed só as peças disponíveis. A imagem do anúncio é a foto da peça; sem foto, usa a
      capa (o frame do vídeo).</p>
  </section>

  <section data-bloco="nova-peca">
    <div class="borda" title="Arraste a borda para ajustar a largura"></div>
    <h2 id="form-title">Nova peça</h2>
    <input type="hidden" id="editing" value="">
    <div class="row">
      <label>Nº da peça
        <input id="f-id" maxlength="4" inputmode="numeric" placeholder="042">
      </label>
      <label>Tipo
        <select id="f-type">
          <!-- Preenchido por carregarTipos(): a lista vem de /api/admin/types. -->
        </select>
      </label>
      <label>Rótulo do tipo
        <input id="f-type-label" placeholder="NAF Style">
      </label>
      <label>Valor (R$)
        <input id="f-price" type="number" step="0.01" min="0" placeholder="2185.00">
      </label>
      <label>Comprimento
        <input id="f-length" placeholder="57 cm">
      </label>
      <label>Afinação
        <input id="f-tuning" placeholder="Concert A=432Hz">
      </label>
      <label>SKU no Bling
        <input id="f-sku" placeholder="mesmo código do produto no Bling">
      </label>
      <label>Status
        <select id="f-status">
          <option value="">(reservada — aguardando pagamento)</option>
          <option value="available">available</option>
          <option value="sold">sold</option>
          <option value="hidden">hidden</option>
        </select>
      </label>
    </div>

    <fieldset>
      <legend>Tipos de flauta (filtros da vitrine)</legend>
      <p class="muted">O código abaixo é o que fica gravado na peça; o rótulo é o texto do botão de
        filtro no site. Um tipo em uso por alguma peça não pode ser excluído.</p>
      <div class="row">
        <label>Código do novo tipo
          <input id="t-code" maxlength="20" placeholder="bansuri-alto">
        </label>
        <label>Rótulo do novo tipo
          <input id="t-label" maxlength="40" placeholder="Bansuri Alto">
        </label>
      </div>
      <div class="actions">
        <button id="t-add" type="button">Adicionar tipo</button>
      </div>
      <p class="msg" id="t-msg"></p>
      <ul id="t-list" class="muted"></ul>
    </fieldset>

    <label>Título (PT-BR)
      <input id="f-title-pt">
    </label>
    <label>Descrição (PT-BR)
      <textarea id="f-desc-pt"></textarea>
    </label>
    <div class="actions">
      <button id="translate" type="button">Traduzir do PT-BR</button>
    </div>
    <p class="msg" id="translate-msg"></p>

    <fieldset>
      <legend>Outros idiomas (opcionais)</legend>
      <div class="row">
        <label>Título EN <input id="f-title-en"></label>
        <label>Título FR <input id="f-title-fr"></label>
        <label>Título ES <input id="f-title-es"></label>
        <label>Título IT <input id="f-title-it"></label>
      </div>
      <label>Descrição EN <textarea id="f-desc-en"></textarea></label>
      <label>Descrição FR <textarea id="f-desc-fr"></textarea></label>
      <label>Descrição ES <textarea id="f-desc-es"></textarea></label>
      <label>Descrição IT <textarea id="f-desc-it"></textarea></label>
    </fieldset>

    <label>Vídeo (mp4, webm ou mov)
      <input id="f-video" type="file" accept="video/mp4,video/webm,video/quicktime">
    </label>
    <input type="hidden" id="f-video-key" value="">
    <div class="actions">
      <button id="upload" type="button">Enviar vídeo</button>
      <button id="remover-video" type="button">Remover vídeo</button>
    </div>
    <p class="msg" id="upload-msg"></p>
    <p class="muted" id="video-atual">Nenhum vídeo vinculado.</p>
    <p class="muted">Ao enviar um vídeo novo e salvar, o <strong>anterior é apagado</strong> do armazenamento — não
      fica arquivo órfão. A capa também é substituída, extraída do primeiro quadro do novo vídeo. Enquadre a flauta
      no começo da gravação.</p>

    <label>Foto para o Google Merchant (opcional, não aparece na página)
      <input id="f-foto" type="file" accept="image/jpeg,image/png,image/webp">
    </label>
    <input type="hidden" id="f-photo-key" value="">
    <div class="actions">
      <button id="foto" type="button">Enviar foto</button>
      <button id="remover-foto" type="button">Remover foto</button>
    </div>
    <p class="msg" id="foto-msg"></p>
    <input type="hidden" id="f-poster-key" value="">

    <div class="actions">
      <button id="save" class="primary" type="button">Salvar peça</button>
      <button id="reset" type="button">Limpar</button>
    </div>
    <p class="msg" id="form-msg"></p>
  </section>

  <section data-bloco="pecas">
    <div class="borda" title="Arraste a borda para ajustar a largura"></div>
    <h2>Peças</h2>
    <table>
      <thead>
        <tr><th>Nº</th><th>Tipo</th><th>Título</th><th>Valor</th><th>Status</th><th>Pedido</th><th>Vídeo</th><th></th></tr>
      </thead>
      <tbody id="pieces-body"></tbody>
    </table>
    <p class="msg" id="list-msg"></p>
    <p class="muted">O painel não apaga peças. Para tirar da vitrine use o status <strong>hidden</strong>;
      para registrar venda manual, <strong>sold</strong>.</p>
  </section>

  <section data-bloco="pedidos">
    <div class="borda" title="Arraste a borda para ajustar a largura"></div>
    <h2>Pedidos</h2>
    <table>
      <thead>
        <tr><th>Pedido</th><th>Peça</th><th>Comprador</th><th>Valor</th><th>Status</th><th>Entrega</th><th>Aviso</th><th></th></tr>
      </thead>
      <tbody id="orders-body"></tbody>
    </table>
    <p class="msg" id="orders-msg"></p>
    <p class="muted">Todo pedido fica listado aqui, mesmo depois da venda fechar — é aqui que estão o nome e o
      endereço do comprador. O estorno é manual: devolve o dinheiro e, se a venda tinha sido fechada por este
      pedido, a peça volta para a vitrine.</p>
  </section>
</main>

<dialog id="config-dialog">
  <div class="config-topo">
    <h2>Configurar o painel</h2>
    <button id="config-fechar" type="button">Fechar</button>
  </div>

  <label><span class="rotulo-linha">Tema</span>
    <select id="pref-tema">
      <option value="escuro">Escuro</option>
      <option value="claro">Claro</option>
    </select>
  </label>

  <label><span class="rotulo-linha">Blocos por linha</span>
    <select id="pref-linha">
      <option value="1">1 — empilhado</option>
      <option value="2">2 — lado a lado</option>
      <option value="3">3 — lado a lado</option>
    </select>
  </label>

  <label><span class="rotulo-linha">Largura da área (<span id="pref-largura-valor">70rem</span>)</span>
    <input id="pref-largura" type="range" min="45" max="160" step="5">
  </label>

  <fieldset>
    <legend>Modelos de visão</legend>
    <label><span class="rotulo-linha">Modelo</span>
      <select id="pref-modelo"><option value="">— escolher —</option></select>
    </label>
    <div class="actions">
      <button id="pref-modelo-salvar" type="button">Salvar o arranjo atual</button>
      <button id="pref-modelo-aplicar" type="button">Aplicar</button>
      <button id="pref-modelo-apagar" type="button">Apagar</button>
    </div>
    <p class="msg" id="pref-modelo-msg"></p>
    <p class="muted">Um modelo guarda a ordem dos blocos, a largura de cada um, o tema e o número de blocos
      por linha. Serve para alternar entre visões sem refazer tudo.</p>
  </fieldset>

  <div class="actions">
    <button id="pref-restaurar" type="button">Restaurar layout</button>
  </div>
  <p class="msg" id="pref-msg"></p>
  <p class="muted">Arraste o título de um bloco para mudar a ordem; arraste a borda direita dele para ajustar a
    largura. Tudo fica salvo neste navegador.</p>
</dialog>
<script>${PANEL_SCRIPT}</script>
</body>
</html>`;
}
