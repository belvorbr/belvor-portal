/* Portal PDV Bëlvor.
   Login pelo Supabase Auth; dados só pelas funções portal_* (security definer), que conferem
   quem está logado. Pedido e pagamento pela Edge Function portal-pedido.
   A chave abaixo é a pública: sozinha não lê nada. */
(() => {
  // Login: projeto Supabase só do portal (contas separadas das do painel).
  const LOGIN_URL = 'https://vwpgrjhcqamcgsiknnme.supabase.co';
  const LOGIN_KEY = 'sb_publishable_kYvzE3QahTQdofu9jdBCQg_XaD_yinb';
  // Dados (Bling, pedidos, NFs): projeto principal, só pelas funções portal-api e portal-pedido.
  const DADOS_URL = 'https://osxsaqutxsjorfruwjgn.supabase.co/functions/v1';
  const DADOS_KEY = 'sb_publishable_vpm2pu4wK5xtHt32ZTxSBg_Lp0NnTDx';
  const sb = window.supabase.createClient(LOGIN_URL, LOGIN_KEY, { auth: { storageKey: 'belvor-portal-login' } });

  // chama uma função do projeto principal com o token do login do portal; devolve { data, error } como o supabase-js
  async function funcao(nome, corpo) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return { error: { message: 'Faça login de novo.' } };
    try {
      const r = await fetch(`${DADOS_URL}/${nome}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, apikey: DADOS_KEY },
        body: JSON.stringify(corpo),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return { error: { message: j.erro || `Erro ${r.status}` }, data: j, status: r.status };
      return { data: j };
    } catch (e) { return { error: { message: 'Sem conexão. Tente de novo.' } }; }
  }
  async function api(acao, args) {
    const r = await funcao('portal-api', { acao, args: args || {} });
    return r.error ? { error: r.error } : { data: r.data.dados };
  }
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const data = (d) => d ? new Date(String(d).length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('pt-BR') : '—';

  /* ---------- explicações (ⓘ) ---------- */
  const INFO = {
    preco_display: ['Preço do display', 'Preço de revenda B2B por display fechado, igual para todas as lojas parceiras. É o valor que entra no pedido de venda do Bling.'],
    preco_unidade: ['Preço por unidade', 'Preço do display ÷ unidades do display. Ajuda a calcular sua margem na revenda.'],
    total: ['Total do pedido', 'Caixas master × 4 displays × preço do display (= soma dos displays escolhidos). Sem frete à parte: o valor é o que será cobrado.'],
    master: ['Caixa master', 'A Bëlvor vende para lojas só em caixa master: cada uma leva 4 displays de 12 unidades (48 unidades). Escolha quantas caixas quer e depois monte os sabores. Preço da caixa = 4 × preço do display.'],
    montar: ['Montar as caixas', 'Distribua os displays entre os sabores como quiser, até completar 4 por caixa master. O pedido só pode ser finalizado quando o total de displays bater com as caixas escolhidas.'],
    plano: ['Forma de pagamento', 'Definida pela Bëlvor no cadastro da sua loja. Pix: QR code na hora; o pedido segue para separação quando o Pix cai. Boleto: o boleto sai na hora, com vencimento no prazo combinado, e o pedido já segue. Cartão: cobrado à vista no cartão salvo; aprovado, o pedido segue.'],
    portal: ['Pedidos feitos no portal', 'Cada pedido que você fechou aqui, com a situação do pagamento e o número do pedido no nosso sistema quando ele já foi registrado.'],
    bling: ['Todos os pedidos e notas fiscais', 'Todos os pedidos de venda da sua loja no sistema da Bëlvor (Bling), inclusive os feitos fora do portal, com a nota fiscal quando já emitida. Atualiza 3 vezes por dia.'],
    plano_admin: ['Plano de pagamento', 'Pix: QR na hora, pedido vai pro Bling quando pago. Boleto N dias: boleto Vindi com vencimento hoje + N, pedido vai pro Bling na hora. Cartão: cobra o cartão salvo na Vindi à vista; no 1º pedido a loja cadastra o cartão pela página de pagamento da Vindi.'],
    admin_pedidos: ['Pedidos do portal', 'Últimos 100 pedidos fechados no portal. "Reconsultar" busca de novo a cobrança na Vindi; "Mandar pro Bling" tenta criar o pedido de venda quando ficou na fila ou deu erro; "Cancelar" cancela a fatura na Vindi (se ainda não paga) e o pedido de venda no Bling.'],
    clientes_pdv: ['Lojas que já compram', 'Clientes com pedido de venda no setor PDV, com a mesma regra da base B2B do painel: sem pedidos cancelados, reenvios e bonificações. Receita = soma do total desses pedidos. Clique em "Liberar" para preencher o cadastro de acesso.'],
    situacao_portal: ['Situação', 'Aguardando pagamento: cobrança gerada, ainda não paga. Pago: pagamento confirmado, entrando no Bling. No Bling: pedido de venda criado (para boleto, isso acontece antes do pagamento). Recusado: o cartão não passou. Erro: algo falhou; a Bëlvor vê e resolve.'],
  };
  const pop = $('#pop');
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-info]');
    if (!b) { pop.hidden = true; return; }
    const [t, d] = INFO[b.dataset.info] || ['', ''];
    pop.innerHTML = ''; pop.append(el('b', null, t), document.createTextNode(d));
    pop.hidden = false;
    const r = b.getBoundingClientRect();
    pop.style.top = (window.scrollY + r.bottom + 6) + 'px';
    pop.style.left = Math.max(8, Math.min(window.scrollX + r.left - 10, window.scrollX + document.documentElement.clientWidth - 336)) + 'px';
  });
  const info = (chave) => { const b = el('button', 'info', 'ⓘ'); b.type = 'button'; b.dataset.info = chave; return b; };

  /* ---------- telas e login ---------- */
  const TELAS = ['tela-carregando', 'tela-login', 'tela-cadastro', 'tela-esqueci', 'tela-nova-senha', 'tela-sem-acesso', 'app'];
  const mostra = (id) => TELAS.forEach((t) => { $('#' + t).hidden = t !== id; });
  const msg = (id, texto, tipo) => { const m = $(id); m.textContent = texto; m.className = 'msg ' + (tipo || ''); };
  const AQUI = location.origin + location.pathname;
  const traduz = (e) => {
    const t = (e && e.message) || String(e);
    if (/Invalid login credentials/i.test(t)) return 'E-mail ou senha incorretos.';
    if (/Email not confirmed/i.test(t)) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
    if (/already registered/i.test(t)) return 'Este e-mail já tem acesso. Use "Entrar" ou "Esqueci a senha".';
    if (/rate limit/i.test(t)) return 'Muitos e-mails enviados agora. Tente de novo em alguns minutos.';
    if (/sem permissão/i.test(t)) return 'Seu perfil não tem acesso a esta área.';
    return t;
  };
  $('#form-login').addEventListener('submit', async (ev) => {
    ev.preventDefault(); msg('#login-msg', 'Entrando…');
    const { error } = await sb.auth.signInWithPassword({ email: $('#login-email').value.trim(), password: $('#login-senha').value });
    if (error) msg('#login-msg', traduz(error), 'erro');
  });
  $('#form-cadastro').addEventListener('submit', async (ev) => {
    ev.preventDefault(); msg('#cad-msg', 'Criando…');
    const { error } = await sb.auth.signUp({ email: $('#cad-email').value.trim(), password: $('#cad-senha').value, options: { emailRedirectTo: AQUI } });
    if (error) msg('#cad-msg', traduz(error), 'erro'); else msg('#cad-msg', 'Pronto. Abra o e-mail de confirmação que enviamos e depois entre com sua senha.', 'ok');
  });
  $('#form-esqueci').addEventListener('submit', async (ev) => {
    ev.preventDefault(); msg('#esq-msg', 'Enviando…');
    const { error } = await sb.auth.resetPasswordForEmail($('#esq-email').value.trim(), { redirectTo: AQUI });
    if (error) msg('#esq-msg', traduz(error), 'erro'); else msg('#esq-msg', 'Se o e-mail tiver acesso, o link chega em alguns minutos.', 'ok');
  });
  $('#form-nova').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.auth.updateUser({ password: $('#nova-senha').value });
    if (error) msg('#nova-msg', traduz(error), 'erro'); else { msg('#nova-msg', 'Senha alterada.', 'ok'); recuperando = false; setTimeout(iniciar, 800); }
  });
  $('#ir-cadastro').addEventListener('click', () => mostra('tela-cadastro'));
  $('#ir-esqueci').addEventListener('click', () => mostra('tela-esqueci'));
  document.querySelectorAll('.volta').forEach((b) => b.addEventListener('click', () => mostra('tela-login')));
  document.querySelectorAll('[data-sair]').forEach((b) => b.addEventListener('click', async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); }));

  let recuperando = false, iniciado = false;
  sb.auth.onAuthStateChange((ev) => {
    if (ev === 'PASSWORD_RECOVERY') { recuperando = true; mostra('tela-nova-senha'); return; }
    if (ev === 'SIGNED_IN' && !iniciado) iniciar();
  });

  /* ---------- estado ---------- */
  const PLANOS = { pix: 'Pix na hora', boleto_7: 'Boleto 7 dias', boleto_14: 'Boleto 14 dias', boleto_30: 'Boleto 30 dias', cartao: 'Cartão de crédito' };
  const PLANO_EXPLICA = {
    pix: 'Ao finalizar, aparece o QR code do Pix. Assim que o pagamento cair, seu pedido entra para separação.',
    boleto_7: 'Ao finalizar, o boleto sai na hora com vencimento em 7 dias, e o pedido já entra para separação.',
    boleto_14: 'Ao finalizar, o boleto sai na hora com vencimento em 14 dias, e o pedido já entra para separação.',
    boleto_30: 'Ao finalizar, o boleto sai na hora com vencimento em 30 dias, e o pedido já entra para separação.',
    cartao: 'Cobrado à vista no seu cartão salvo. No primeiro pedido, você cadastra o cartão na página segura de pagamento.',
  };
  // A Bëlvor vende para lojas só em caixa master: 4 displays por caixa, sabores à escolha
  const DISPLAYS_POR_MASTER = 4;
  let eu = null, catalogo = [], qtd = {}, caixas = 1;
  const escolhidos = () => Object.values(qtd).reduce((s, q) => s + (q || 0), 0);
  const alvo = () => caixas * DISPLAYS_POR_MASTER;

  async function iniciar() {
    if (recuperando) return;
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { mostra('tela-login'); return; }
    iniciado = true;
    const r = await api('eu');
    if (r.error) { mostra('tela-login'); msg('#login-msg', traduz(r.error), 'erro'); return; }
    eu = r.data;
    if (!eu.pdv && !eu.admin) { mostra('tela-sem-acesso'); return; }
    $('#quem').hidden = false;
    $('#quem-nome').textContent = eu.pdv ? eu.pdv.nome : eu.email + ' · admin';
    document.querySelector('[data-aba="admin"]').hidden = !eu.admin;
    $('#sem-pdv-aviso').hidden = !!eu.pdv;
    $('#plano-nome').textContent = eu.pdv ? PLANOS[eu.pdv.plano] : '—';
    $('#plano-explica').textContent = eu.pdv ? PLANO_EXPLICA[eu.pdv.plano] : '';
    mostra('app');
    carregarCatalogo();
    if (!eu.pdv && eu.admin) abrirAba('admin');
  }

  /* ---------- abas ---------- */
  function abrirAba(nome) {
    document.querySelectorAll('#abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === nome));
    document.querySelectorAll('.aba').forEach((a) => { a.hidden = a.id !== 'aba-' + nome; });
    if (nome === 'historico') carregarHistorico(histContato);
    if (nome === 'admin') carregarAdmin();
  }
  document.querySelectorAll('#abas button').forEach((b) => b.addEventListener('click', () => { histContato = null; abrirAba(b.dataset.aba); }));

  /* ---------- catálogo e carrinho ---------- */
  async function carregarCatalogo() {
    const r = await api('catalogo');
    const box = $('#produtos'); box.innerHTML = '';
    if (r.error) { box.append(el('p', 'msg erro', traduz(r.error))); return; }
    catalogo = r.data || [];
    for (const p of catalogo) {
      const c = el('article', 'produto');
      const foto = el('div', 'foto');
      if (p.imagem_url) { const img = new Image(); img.onload = () => { foto.style.backgroundImage = `url("${p.imagem_url}")`; }; img.onerror = () => { foto.textContent = 'Bëlvor'; }; img.src = p.imagem_url; }
      else foto.textContent = 'Bëlvor';
      const corpo = el('div', 'corpo');
      corpo.append(el('h3', null, p.nome), el('div', 'desc', p.descricao || `Display com ${p.unidades} unidades`));
      const preco = el('div', 'preco');
      const s1 = el('strong', null, brl(p.preco)); const t1 = el('small', null, '/ display');
      const s2 = el('small', null, `${brl(p.preco_unidade)} por unidade`);
      preco.append(s1, t1, info('preco_display'), s2, info('preco_unidade'));
      const q = el('div', 'qtd');
      const menos = el('button', null, '−'); menos.type = 'button'; menos.setAttribute('aria-label', 'Menos ' + p.nome);
      const mais = el('button', null, '+'); mais.type = 'button'; mais.setAttribute('aria-label', 'Mais ' + p.nome);
      const inp = el('input'); inp.type = 'number'; inp.min = 0; inp.max = 100; inp.value = qtd[p.produto_id] || 0; inp.setAttribute('aria-label', 'Displays de ' + p.nome);
      inp.dataset.produto = p.produto_id;
      const muda = (v) => {
        v = Math.max(0, Math.floor(Number(v) || 0));
        // não deixa passar do total das caixas master escolhidas
        const outros = escolhidos() - (qtd[p.produto_id] || 0);
        if (outros + v > alvo()) {
          v = Math.max(0, alvo() - outros);
          msg('#pedido-msg', `As ${caixas} caixa(s) master já estão completas. Aumente as caixas master para escolher mais displays.`, 'erro');
        } else msg('#pedido-msg', '');
        qtd[p.produto_id] = v; inp.value = v; desenharCarrinho();
      };
      menos.onclick = () => muda((qtd[p.produto_id] || 0) - 1);
      mais.onclick = () => muda((qtd[p.produto_id] || 0) + 1);
      inp.onchange = () => muda(inp.value);
      q.append(menos, inp, mais, el('span', null, 'displays'));
      corpo.append(preco, q);
      c.append(foto, corpo);
      box.append(c);
    }
    desenharCarrinho();
  }

  function desenharCarrinho() {
    const box = $('#carrinho-linhas'); box.innerHTML = '';
    let total = 0, n = 0;
    const cab = el('div', 'cl');
    cab.append(el('strong', null, `${caixas} caixa${caixas > 1 ? 's' : ''} master`), el('span', null, `${alvo()} displays`));
    box.append(cab);
    for (const p of catalogo) {
      const q = qtd[p.produto_id] || 0;
      if (!q) continue;
      n += q; total += q * Number(p.preco);
      const l = el('div', 'cl');
      l.append(el('span', null, `${q}× ${p.nome}`), el('span', null, brl(q * p.preco)));
      box.append(l);
    }
    const falta = alvo() - n;
    if (falta > 0) box.append(el('p', 'nota', `Faltam ${falta} display${falta > 1 ? 's' : ''} para completar a${caixas > 1 ? 's' : ''} caixa${caixas > 1 ? 's' : ''}.`));
    const ct = $('#contador');
    ct.textContent = `${n} de ${alvo()} displays escolhidos`;
    ct.classList.toggle('ok', n === alvo());
    $('#carrinho-total').textContent = brl(total);
    $('#finalizar').disabled = n !== alvo() || !eu || !eu.pdv;
    // preço de uma caixa master (4 × preço do display, quando todos custam igual)
    const precos = [...new Set(catalogo.map((p) => Number(p.preco)))];
    $('#master-preco').textContent = precos.length === 1 ? `${brl(precos[0] * DISPLAYS_POR_MASTER)} por caixa master` : '';
  }

  function mudaCaixas(v) {
    caixas = Math.max(1, Math.min(25, Math.floor(Number(v) || 1)));
    $('#master-n').value = caixas;
    // se diminuiu as caixas, tira displays do fim até caber
    let excesso = escolhidos() - alvo();
    for (const p of [...catalogo].reverse()) {
      if (excesso <= 0) break;
      const tira = Math.min(qtd[p.produto_id] || 0, excesso);
      qtd[p.produto_id] = (qtd[p.produto_id] || 0) - tira; excesso -= tira;
    }
    document.querySelectorAll('#produtos input[data-produto]').forEach((i) => { i.value = qtd[i.dataset.produto] || 0; });
    msg('#pedido-msg', '');
    desenharCarrinho();
  }
  $('#master-menos').addEventListener('click', () => mudaCaixas(caixas - 1));
  $('#master-mais').addEventListener('click', () => mudaCaixas(caixas + 1));
  $('#master-n').addEventListener('change', () => mudaCaixas($('#master-n').value));
  // sugestão: distribui os displays igualmente entre os sabores (1 de cada por caixa com 4 sabores)
  $('#sugestao').addEventListener('click', () => {
    qtd = {};
    catalogo.forEach((p, i) => { qtd[p.produto_id] = Math.floor(alvo() / catalogo.length) + (i < alvo() % catalogo.length ? 1 : 0); });
    document.querySelectorAll('#produtos input[data-produto]').forEach((i) => { i.value = qtd[i.dataset.produto] || 0; });
    msg('#pedido-msg', '');
    desenharCarrinho();
  });

  async function chamar(corpo) {
    const { data, error } = await funcao('portal-pedido', corpo);
    if (error) return { erro: error.message, pedido: data && data.pedido };
    return data;
  }

  $('#finalizar').addEventListener('click', async () => {
    const itens = Object.entries(qtd).filter(([, q]) => q > 0).map(([produto_id, quantidade]) => ({ produto_id: Number(produto_id), quantidade }));
    const total = catalogo.reduce((s, p) => s + (qtd[p.produto_id] || 0) * p.preco, 0);
    if (!confirm(`Confirmar pedido de ${caixas} caixa(s) master — ${brl(total)} (${PLANOS[eu.pdv.plano]})?`)) return;
    $('#finalizar').disabled = true; msg('#pedido-msg', 'Enviando pedido…');
    const r = await chamar({ acao: 'criar', itens, caixas_master: caixas, observacao: $('#obs').value });
    if (r.erro && !r.pedido) { msg('#pedido-msg', r.erro, 'erro'); desenharCarrinho(); return; }
    msg('#pedido-msg', '');
    qtd = {}; caixas = 1; $('#master-n').value = 1; $('#obs').value = '';
    carregarCatalogo();
    mostrarResultado(r.pedido, r.erro);
  });

  function mostrarResultado(p, erro) {
    const box = $('#resultado'); box.innerHTML = ''; box.hidden = false;
    const pg = p.pagamento || {};
    const nCx = (p.total && catalogo[0]) ? Math.round(Number(p.total) / (Number(catalogo[0].preco) * DISPLAYS_POR_MASTER)) : null;
    box.append(el('h2', null, `Pedido #${p.id} recebido · ${nCx ? `${nCx} caixa${nCx > 1 ? 's' : ''} master · ` : ''}${brl(p.total)}`));
    if (erro || p.status === 'erro') {
      box.append(el('p', 'msg erro', erro || p.erro || 'Algo falhou ao gerar a cobrança.'), el('p', 'nota', 'Seu pedido ficou registrado e a Bëlvor já consegue ver. Vamos entrar em contato.'));
    } else if (p.status === 'novo') {
      box.append(el('p', 'nota', p.erro || 'Pedido registrado. A Bëlvor vai confirmar o pagamento com você.'));
    } else if (p.plano === 'pix' && p.status === 'aguardando_pagamento') {
      box.append(el('p', null, 'Pague com o Pix abaixo. Assim que cair, o pedido entra para separação.'));
      const pix = el('div', 'pix');
      if (pg.pix_qr_url) { const img = el('img'); img.src = pg.pix_qr_url; img.alt = 'QR code do Pix'; pix.append(img); }
      const lado = el('div');
      if (pg.pix_codigo) {
        lado.append(el('p', 'nota', 'Pix copia e cola:'), el('div', 'codigo', pg.pix_codigo));
        const b = el('button', 'botao sec', 'Copiar código'); b.type = 'button';
        b.onclick = async () => { await navigator.clipboard.writeText(pg.pix_codigo); b.textContent = 'Copiado'; };
        lado.append(b);
      }
      if (pg.url) { const a = el('a', null, 'Abrir página de pagamento'); a.href = pg.url; a.target = '_blank'; a.rel = 'noopener'; lado.append(el('p'), a); }
      pix.append(lado); box.append(pix);
      const ja = el('button', 'botao sec', 'Já paguei — atualizar'); ja.type = 'button';
      ja.onclick = async () => { ja.disabled = true; const r = await chamar({ acao: 'atualizar', pedido_id: p.id }); ja.disabled = false; if (r.pedido) mostrarResultado(r.pedido); };
      box.append(el('p'), ja);
    } else if (p.plano.startsWith('boleto')) {
      box.append(el('p', null, `Boleto gerado com vencimento em ${data(p.vencimento)}. Seu pedido já entrou para separação.`));
      const link = pg.boleto_url || pg.url;
      if (link) { const a = el('a', 'botao', 'Abrir boleto'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; a.style.width = 'auto'; box.append(a); }
    } else if (p.plano === 'cartao') {
      if (p.status === 'recusado') box.append(el('p', 'msg erro', 'O cartão não foi aprovado' + (pg.transacao_mensagem ? `: ${pg.transacao_mensagem}` : '.') ));
      if (p.status === 'pago' || p.status === 'no_bling') box.append(el('p', 'msg ok', 'Pagamento aprovado no cartão. Seu pedido entrou para separação.'));
      else {
        box.append(el('p', null, 'Finalize o pagamento no cartão na página segura da Vindi. Se for seu primeiro pedido, o cartão fica salvo para os próximos.'));
        if (pg.url) { const a = el('a', 'botao', 'Pagar com cartão'); a.href = pg.url; a.target = '_blank'; a.rel = 'noopener'; a.style.width = 'auto'; box.append(a); }
      }
    } else {
      box.append(el('p', 'nota', 'Pedido registrado.'));
    }
    box.scrollIntoView({ behavior: 'smooth' });
  }

  /* ---------- histórico ---------- */
  let histContato = null;
  const STATUS = {
    novo: ['Recebido', ''], aguardando_pagamento: ['Aguardando pagamento', 'alerta'], pago: ['Pago', 'ok'],
    no_bling: ['Registrado', 'ok'], recusado: ['Recusado', 'ruim'], cancelado: ['Cancelado', 'ruim'], erro: ['Erro', 'ruim'],
  };
  const st = (txt, cls) => el('span', 'st ' + (cls || ''), txt);
  const cab = (tab, cols) => { const tr = el('tr'); cols.forEach(([t, num, inf]) => { const th = el('th', num ? 'num' : '', t); if (inf) th.append(' ', info(inf)); tr.append(th); }); const th = el('thead'); th.append(tr); tab.append(th); };
  const resumoItens = (itens) => (itens || []).map((i) => `${Number(i.quantidade)}× ${i.nome}`).join(' · ');

  async function carregarHistorico(contato) {
    const filtro = $('#hist-admin-filtro');
    const r = await api('historico', contato ? { contato_id: contato.id } : {});
    filtro.hidden = !contato;
    if (contato) filtro.textContent = `Vendo como administrador o histórico de: ${contato.nome}`;
    const tp = $('#tab-portal'), tb = $('#tab-bling'); tp.innerHTML = ''; tb.innerHTML = '';
    if (r.error) { tp.append(el('caption', 'msg erro', traduz(r.error))); return; }
    cab(tp, [['Pedido'], ['Data'], ['Itens'], ['Total', true], ['Pagamento'], ['Situação', false, 'situacao_portal'], ['Nº no Bling'], ['']]);
    let body = el('tbody');
    for (const p of r.data.portal) {
      const tr = el('tr'); const pg = p.pagamento || {};
      const [t, c] = STATUS[p.status] || [p.status, ''];
      const acoes = el('td');
      const link = p.plano.startsWith('boleto') ? (pg.boleto_url || pg.url) : (p.status === 'aguardando_pagamento' ? pg.url : null);
      if (link) { const a = el('a', null, p.plano.startsWith('boleto') ? 'Boleto' : 'Pagar'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; acoes.append(a); }
      let pagTxt = PLANOS[p.plano] || p.plano;
      if (p.plano.startsWith('boleto') && p.vencimento) pagTxt += ` · vence ${data(p.vencimento)}`;
      if (pg.fatura_status === 'paid') pagTxt += ' · pago';
      const nDisp = (p.itens || []).reduce((s, i) => s + Number(i.quantidade), 0);
      const nCx = nDisp / DISPLAYS_POR_MASTER;
      const txtItens = (Number.isInteger(nCx) && nCx > 0 ? `${nCx} caixa${nCx > 1 ? 's' : ''} master: ` : '') + resumoItens(p.itens);
      tr.append(el('td', null, '#' + p.id), el('td', null, data(p.criado_em)), el('td', 'itens', txtItens), el('td', 'num', brl(p.total)),
        el('td', null, pagTxt), (() => { const td = el('td'); td.append(st(t, c)); return td; })(), el('td', null, p.bling_numero || '—'), acoes);
      body.append(tr);
    }
    if (!r.data.portal.length) { const tr = el('tr'); const td = el('td', 'vazio', 'Nenhum pedido feito pelo portal ainda.'); td.colSpan = 8; tr.append(td); body.append(tr); }
    tp.append(body);

    cab(tb, [['Nº pedido'], ['Data'], ['Itens'], ['Total', true], ['Situação'], ['Nota fiscal']]);
    body = el('tbody');
    for (const p of r.data.bling) {
      const tr = el('tr');
      const nf = el('td');
      if (p.nf_numero) {
        nf.append(`NF ${p.nf_numero} · ${data(p.nf_data)} `);
        if (p.nf_danfe) { const a = el('a', null, 'DANFE'); a.href = p.nf_danfe; a.target = '_blank'; a.rel = 'noopener'; nf.append(a); }
      } else nf.textContent = '—';
      const cls = p.situacao === 'Atendido' ? 'ok' : p.situacao === 'Cancelado' ? 'ruim' : 'alerta';
      tr.append(el('td', null, p.numero), el('td', null, data(p.data)), el('td', 'itens', resumoItens(p.itens)), el('td', 'num', brl(p.total)),
        (() => { const td = el('td'); td.append(st(p.situacao, cls)); return td; })(), nf);
      body.append(tr);
    }
    if (!r.data.bling.length) { const tr = el('tr'); const td = el('td', 'vazio', 'Nenhum pedido no Bling para esta loja.'); td.colSpan = 6; tr.append(td); body.append(tr); }
    tb.append(body);
  }

  /* ---------- administração ---------- */
  let buscaT = null;
  $('#acc-busca').addEventListener('input', () => {
    clearTimeout(buscaT); $('#acc-contato').value = '';
    buscaT = setTimeout(async () => {
      const q = $('#acc-busca').value.trim(); const box = $('#acc-sugestoes'); box.innerHTML = '';
      if (q.length < 3) return;
      const r = await api('admin_buscar', { q });
      for (const c of r.data || []) {
        const b = el('button'); b.type = 'button';
        b.append(c.nome + ' ', el('small', null, [c.documento, [c.municipio, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')));
        b.onclick = () => escolherCliente(c.contato_id, c.nome);
        box.append(b);
      }
      if (!(r.data || []).length) box.append(el('button', null, 'Nenhum cliente encontrado no Bling'));
    }, 250);
  });
  function escolherCliente(id, nome) {
    $('#acc-contato').value = id; $('#acc-busca').value = nome; $('#acc-sugestoes').innerHTML = '';
    $('#acc-email').focus();
  }
  $('#form-acesso').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!$('#acc-contato').value) { msg('#acc-msg', 'Escolha o cliente do Bling na lista.', 'erro'); return; }
    const r = await api('admin_salvar', {
      email: $('#acc-email').value, contato_id: Number($('#acc-contato').value), plano: $('#acc-plano').value, ativo: true, nome: $('#acc-nome').value,
    });
    if (r.error) { msg('#acc-msg', traduz(r.error), 'erro'); return; }
    msg('#acc-msg', `Acesso salvo para ${r.data.email}. Avise a loja: abrir o portal → "Primeiro acesso" com este e-mail.`, 'ok');
    $('#form-acesso').reset(); $('#acc-contato').value = '';
    carregarAdmin();
  });

  async function carregarAdmin() {
    const r = await api('admin_dados');
    const tu = $('#tab-usuarios'), tp = $('#tab-admin-pedidos'), tc = $('#tab-clientes');
    tu.innerHTML = ''; tp.innerHTML = ''; tc.innerHTML = '';
    if (r.error) { tu.append(el('caption', 'msg erro', traduz(r.error))); return; }
    const d = r.data;

    cab(tu, [['Loja (Bling)'], ['E-mail'], ['Plano'], ['Já criou senha'], ['Ativo'], ['']]);
    let body = el('tbody');
    for (const u of d.usuarios) {
      const tr = el('tr');
      const sel = el('select'); Object.entries(PLANOS).forEach(([v, t]) => { const o = el('option', null, t); o.value = v; o.selected = v === u.plano; sel.append(o); });
      const salvar = async (plano, ativo) => {
        const x = await api('admin_salvar', { email: u.email, contato_id: u.contato_id, plano, ativo, nome: u.nome });
        if (x.error) alert(traduz(x.error)); else carregarAdmin();
      };
      sel.onchange = () => salvar(sel.value, u.ativo);
      const at = el('input'); at.type = 'checkbox'; at.checked = u.ativo; at.style.width = 'auto'; at.onchange = () => salvar(u.plano, at.checked);
      const ver = el('button', 'botao sec', 'Ver pedidos'); ver.type = 'button';
      ver.onclick = () => { histContato = { id: u.contato_id, nome: u.nome_cliente }; abrirAba('historico'); };
      const td = (x) => { const t = el('td'); t.append(x); return t; };
      tr.append(el('td', null, (u.nome_cliente || '#' + u.contato_id) + (u.documento ? ` · ${u.documento}` : '')), el('td', null, u.email + (u.nome ? ` (${u.nome})` : '')),
        td(sel), td(u.ja_entrou ? st('Sim', 'ok') : st('Ainda não', 'alerta')), td(at), td(ver));
      body.append(tr);
    }
    if (!d.usuarios.length) { const tr = el('tr'); const t = el('td', 'vazio', 'Nenhum acesso cadastrado ainda.'); t.colSpan = 6; tr.append(t); body.append(tr); }
    tu.append(body);

    cab(tp, [['Pedido'], ['Data'], ['Loja'], ['Total', true], ['Plano'], ['Situação', false, 'situacao_portal'], ['Nº Bling'], ['Erro'], ['']]);
    body = el('tbody');
    for (const p of d.pedidos) {
      const tr = el('tr'); const [t, c] = STATUS[p.status] || [p.status, ''];
      const acoes = el('td');
      const rec = el('button', 'botao sec', 'Reconsultar'); rec.type = 'button';
      rec.onclick = async () => { rec.disabled = true; const x = await chamar({ acao: 'atualizar', pedido_id: p.id }); if (x.erro) alert(x.erro); carregarAdmin(); };
      acoes.append(rec);
      if (p.status !== 'cancelado') {
        const can = el('button', 'botao sec', 'Cancelar'); can.type = 'button';
        can.onclick = async () => {
          if (!confirm(`Cancelar o pedido #${p.id}? Cancela a fatura na Vindi (se não paga) e o pedido no Bling.`)) return;
          can.disabled = true; const x = await chamar({ acao: 'cancelar', pedido_id: p.id }); if (x.erro) alert(x.erro); carregarAdmin();
        };
        acoes.append(' ', can);
      }
      if (!p.bling_numero && ['pago', 'erro', 'novo', 'aguardando_pagamento'].includes(p.status) && (p.status === 'pago' || p.plano.startsWith('boleto'))) {
        const env = el('button', 'botao sec', 'Mandar pro Bling'); env.type = 'button';
        env.onclick = async () => { env.disabled = true; const x = await chamar({ acao: 'reenviar', pedido_id: p.id }); if (x.erro) alert(x.erro); else if (x.bling && !x.bling.enviado) alert(x.bling.motivo); carregarAdmin(); };
        acoes.append(' ', env);
      }
      tr.append(el('td', null, '#' + p.id), el('td', null, data(p.criado_em)), el('td', null, p.cliente || p.email), el('td', 'num', brl(p.total)),
        el('td', null, PLANOS[p.plano] || p.plano), (() => { const x = el('td'); x.append(st(t, c)); return x; })(), el('td', null, p.bling_numero || '—'),
        el('td', 'itens', p.erro || ''), acoes);
      body.append(tr);
    }
    if (!d.pedidos.length) { const tr = el('tr'); const t = el('td', 'vazio', 'Nenhum pedido pelo portal ainda.'); t.colSpan = 9; tr.append(t); body.append(tr); }
    tp.append(body);

    const comAcesso = new Set(d.usuarios.map((u) => u.contato_id));
    cab(tc, [['Loja'], ['Documento'], ['Pedidos', true], ['Receita', true, 'clientes_pdv'], ['Último pedido'], ['Acesso']]);
    body = el('tbody');
    for (const c of d.clientes) {
      const tr = el('tr'); const td = el('td');
      if (comAcesso.has(c.contato_id)) td.append(st('Liberado', 'ok'));
      else { const b = el('button', 'botao sec', 'Liberar'); b.type = 'button'; b.onclick = () => { escolherCliente(c.contato_id, c.nome); window.scrollTo({ top: 0, behavior: 'smooth' }); }; td.append(b); }
      tr.append(el('td', null, c.nome), el('td', null, c.documento || '—'), el('td', 'num', c.pedidos), el('td', 'num', brl(c.receita)), el('td', null, data(c.ultimo)), td);
      body.append(tr);
    }
    tc.append(body);
  }

  iniciar();
})();
