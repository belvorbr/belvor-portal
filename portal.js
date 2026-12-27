/* Portal PDV Bëlvor.
   Login no projeto Supabase só do portal; dados pelas funções portal-api e portal-pedido do projeto principal.
   Preço, prazo e forma de pagamento seguem a Política Comercial B2B; o servidor confere tudo de novo.
   As chaves abaixo são as públicas: sozinhas não leem nada. */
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
  const r2 = (v) => Math.round(v * 100) / 100;

  /* ---------- Política Comercial B2B (o servidor aplica a mesma regra) ---------- */
  const DISPLAYS_POR_MASTER = 4;
  const FAIXAS = [{ min: 1, max: 3, un: 9.90 }, { min: 4, max: 6, un: 9.60 }, { min: 7, max: 9, un: 9.00 }, { min: 10, max: null, un: 8.70 }];
  const faixaDe = (c) => [...FAIXAS].reverse().find((f) => c >= f.min) || FAIXAS[0];
  const PIX_DESCONTO = 0.03;
  const parcelasBoleto = (t) => t <= 1000 ? 1 : t <= 3000 ? 3 : t <= 6000 ? 4 : t <= 9000 ? 5 : 6;
  const dividir = (t, n) => { const b = Math.floor((t / n) * 100) / 100; const v = Array(n).fill(b); v[n - 1] = r2(t - b * (n - 1)); return v; };
  const minCIF = (uf) => (['SP', 'PR'].includes(String(uf || '').toUpperCase()) ? 2 : 4);
  // Envio: Mandaê (Econômico ou Rápido) ou coleta no CD pela transportadora da loja
  const ENVIOS = {
    mandae_economico: ['Mandaê Econômico', 'Padrão. Envio econômico pela Mandaê, saindo do CD em Barueri/SP.'],
    mandae_rapido: ['Mandaê Rápido', 'Entrega expressa pela Mandaê. A diferença de frete é informada pelo comercial antes da confirmação.'],
    coleta: ['Coleta pela transportadora da loja', 'A loja contrata uma distribuidora ou transportadora para buscar no CD (Cadência Logística, Barueri/SP).'],
  };
  // frete por conta: pela política (mínimo de caixas por UF); coleta é da loja; admin pode forçar CIF/FOB
  const freteEhCIF = (env, cx, uf, forcado) => forcado ? forcado === 'CIF' : (env !== 'coleta' && cx >= minCIF(uf));
  function textoFrete(env, cif, cx, uf, negociado) {
    const ufTxt = uf ? ` para ${uf}` : '';
    if (cif) return `Frete por conta da Bëlvor (CIF)${negociado ? ', negociado' : ufTxt}. Combine a entrega com o comercial da Bëlvor.`;
    if (env === 'coleta') return 'Frete por conta da loja (FOB): contrate uma distribuidora ou transportadora para coletar no CD da Cadência Logística (Barueri/SP) e combine com o comercial da Bëlvor.';
    return `Frete por conta da loja (FOB): enviamos pela Mandaê e o comercial informa o valor do frete.` +
      (negociado ? '' : ` O frete pago pela Bëlvor${ufTxt} começa em ${minCIF(uf)} caixas master.`);
  }
  function desenharEnvios(box, atual, aoMudar) {
    box.innerHTML = '';
    for (const [v, [titulo, det]] of Object.entries(ENVIOS)) {
      const lab = el('label', 'opcao' + (atual === v ? ' on' : ''));
      const r = el('input'); r.type = 'radio'; r.name = box.id + '-envio'; r.value = v; r.checked = atual === v;
      r.onchange = () => aoMudar(v);
      const txt = el('div'); txt.append(el('strong', null, titulo), el('small', null, det));
      lab.append(r, txt); box.append(lab);
    }
  }

  /* ---------- explicações (ⓘ) ---------- */
  const INFO = {
    preco_display: ['Preço do display', 'Preço por unidade da sua faixa de volume × 12 unidades. Muda conforme o total de caixas master do pedido; é o valor que entra no pedido de venda do Bling.'],
    preco_unidade: ['Preço por unidade', 'Preço da faixa de volume em que o pedido está. Vale para todas as unidades do pedido, em qualquer combinação de sabores. Preço sugerido ao consumidor: R$ 16,90.'],
    faixas: ['Faixas de preço', '1 a 3 caixas master: R$ 9,90 por unidade (R$ 475,20 a caixa). 4 a 6: R$ 9,60 (R$ 460,80). 7 a 9: R$ 9,00 (R$ 432,00). 10 ou mais: R$ 8,70 (R$ 417,60). Todas as caixas do pedido contam para a faixa.'],
    total: ['Total do pedido', 'Subtotal = caixas master × 48 unidades × preço por unidade da faixa. No Pix antecipado sai 3% de desconto sobre a mercadoria. Frete não incluído: veja a nota de frete abaixo do total.'],
    master: ['Caixa master', 'A Bëlvor vende para lojas só em caixa master: 4 displays de 12 unidades (48 unidades). Pedido mínimo: 1 caixa. Escolha quantas caixas quer e depois monte os sabores.'],
    montar: ['Montar as caixas', 'Distribua os displays entre os sabores até completar 4 por caixa master. Os sabores não se misturam dentro do mesmo display. No primeiro pedido cada caixa vai com 1 display de cada sabor.'],
    comprar_para: ['Pedido em nome de uma loja', 'Para administradores: escolha o cliente do Bling e monte o pedido como se fosse a loja. Valem as condições dela (faixa de preço, 1º pedido com caixa mista, boleto bloqueado se houver boleto vencido). A cobrança sai no nome da loja e o pedido entra no Bling com "feito por" e o seu e-mail.'],
    plano: ['Forma de pagamento', 'Pix antecipado: 3% de desconto; o pedido segue quando o Pix cai. Cartão de crédito: em 1x ou 2x, pela página segura de pagamento. Boleto: a partir de 1 caixa master, inclusive no 1º pedido; o número de boletos depende do valor (até R$ 1.000: 1 boleto em 7 dias; até R$ 3.000: 3 boletos, 7/14/21 dias; até R$ 6.000: 4; até R$ 9.000: 5; acima: 6, sempre de 7 em 7 dias). Com boleto vencido em aberto, o boleto fica bloqueado até a quitação.'],
    frete: ['Frete', 'Pela política comercial, o frete é pago pela Bëlvor (CIF) a partir de 2 caixas master para SP e PR e de 4 caixas para os demais estados e DF. Abaixo disso é por conta da loja (FOB): enviamos pela Mandaê e o comercial informa o valor, ou a loja manda a própria transportadora buscar no CD. Em pedidos CIF a entrega é combinada com o comercial. O admin pode mudar CIF/FOB quando houver negociação.'],
    orcamento: ['Orçamento', 'Simulação do pedido para mostrar ou mandar ao ponto de venda: preço da faixa, formas de pagamento com parcelas, envio e frete, preço conforme o volume, potencial de revenda e condições gerais. O PDF sai pela janela de impressão (Salvar como PDF). Nada é gravado no Bling nem no portal.'],
    revenda: ['Revenda', 'Preço de venda ao consumidor entre R$ 15,90 e R$ 19,90, conforme o ponto e o público. Ganho por unidade = preço de venda − custo da faixa. Margem bruta = ganho ÷ preço de venda. Markup = ganho ÷ custo. Ganho no pedido = ganho por unidade × unidades do pedido. Sem tributos, frete, perdas e despesas.'],
    envio: ['Envio', 'Mandaê Econômico: padrão. Mandaê Rápido: entrega expressa; a diferença de frete é informada antes da confirmação. Coleta: a loja contrata uma distribuidora ou transportadora para buscar no CD da Cadência Logística, em Barueri/SP (não há retirada no balcão). No pedido de venda do Bling a Mandaê entra como transportadora com o serviço escolhido.'],
    portal: ['Pedidos feitos no portal', 'Cada pedido que você fechou aqui, com a forma de pagamento, a situação e o número do pedido no nosso sistema quando ele já foi registrado.'],
    bling: ['Todos os pedidos e notas fiscais', 'Todos os pedidos de venda da sua loja no sistema da Bëlvor (Bling), inclusive os feitos fora do portal, com a nota fiscal quando já emitida. Atualiza 3 vezes por dia.'],
    contas: ['Contas criadas no portal', 'Todas as pessoas que já criaram login no portal (e-mail e senha próprios, separados do painel). Criada em = dia do cadastro; e-mail confirmado = clicou no link de confirmação; último login = última vez que entrou.'],
    contas_acesso: ['O que a conta pode fazer', 'Admin: e-mail com perfil admin ou comercial no painel; vê tudo e compra em nome de qualquer loja. Loja: e-mail ligado a um cliente do Bling em "Acessos cadastrados"; compra para essa loja. Sem acesso: criou login mas não está ligado a nenhuma loja; use "Ligar a uma loja".'],
    condicao_admin: ['Condição de compra hoje', '1º pedido: ainda não tem pedido de venda (fora bonificações) nem pedido pago no portal, então a caixa vai mista (1 display de cada sabor); o pagamento é livre. Vencido: boleto em aberto com vencimento passado no contas a receber do Bling (sincronizado 3 vezes por dia); boleto bloqueado até quitar. Boleto ok: pode pagar em boleto, com o número de parcelas pelo valor do pedido.'],
    problemas: ['Pedidos que precisam de atenção', 'Entram aqui: cobrança que falhou, cartão recusado e pedido pago ou com boleto gerado que continua fora do Bling 1h30 depois. Pix e cartão esperando a loja pagar não contam. O pedido sai do aviso quando entra no Bling ou é cancelado. Considera os últimos 100 pedidos.'],
    admin_pedidos: ['Pedidos do portal', 'Últimos 100 pedidos fechados no portal. "Reconsultar" busca de novo a cobrança na Vindi; "Mandar pro Bling" tenta criar o pedido de venda quando ficou na fila ou deu erro; "Cancelar" cancela a(s) fatura(s) na Vindi (se ainda não pagas) e o pedido de venda no Bling.'],
    clientes_pdv: ['Lojas que já compram', 'Clientes com pedido de venda no setor PDV, com a mesma regra da base B2B do painel: sem pedidos cancelados, reenvios e bonificações. Receita = soma do total desses pedidos. Clique em "Liberar" para preencher o cadastro de acesso.'],
    situacao_portal: ['Situação', 'Aguardando pagamento: cobrança gerada, ainda não paga. Pago: pagamento confirmado, entrando no Bling. Registrado: pedido de venda criado (no boleto, isso acontece antes do pagamento). Recusado: o cartão não passou. Erro: algo falhou; a Bëlvor vê e resolve.'],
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
    if (/Invalid login credentials/i.test(t)) return 'E-mail ou senha incorretos. Se você nunca entrou no portal, use "Primeiro acesso"; se esqueceu, "Esqueci a senha".';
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
  const NOME_PAG = { pix: 'Pix antecipado (-3%)', cartao: 'Cartão de crédito', boleto: 'Boleto', boleto_7: 'Boleto 7 dias', boleto_14: 'Boleto 14 dias', boleto_30: 'Boleto 30 dias' };
  const nomePag = (p) => (NOME_PAG[p.plano] || p.plano) + (Number(p.parcelas) > 1 ? ` em ${p.parcelas}x` : '');
  const ehBoleto = (pl) => String(pl || '').startsWith('boleto');
  let eu = null, cond = {}, catalogo = [], qtd = {}, caixas = 1, pagamento = 'pix', parcCartao = 1;
  let envio = 'mandae_economico', freteAdmin = '';
  // admin compra em nome de uma loja escolhida (cliente do Bling); conta de loja compra para a própria loja
  let lojaAdmin = null;
  const podeComprar = () => !!(eu && (eu.pdv || lojaAdmin));
  const escolhidos = () => Object.values(qtd).reduce((s, q) => s + (q || 0), 0);
  const alvo = () => caixas * DISPLAYS_POR_MASTER;
  const primeiro = () => !!cond.primeiro_pedido;

  async function iniciar() {
    if (recuperando) return;
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { mostra('tela-login'); return; }
    iniciado = true;
    const r = await api('eu');
    if (r.error) { mostra('tela-login'); msg('#login-msg', traduz(r.error), 'erro'); return; }
    eu = r.data;
    if (!eu.pdv && !eu.admin) { mostra('tela-sem-acesso'); return; }
    cond = (eu.pdv && eu.pdv.condicoes) || {};
    $('#quem').hidden = false;
    $('#quem-nome').textContent = eu.pdv ? eu.pdv.nome : eu.email + ' · admin';
    document.querySelector('[data-aba="admin"]').hidden = !eu.admin;
    document.querySelector('[data-aba="orcamento"]').hidden = !eu.admin;
    $('#comprar-para').hidden = !(eu.admin && !eu.pdv);
    $('#primeiro-aviso').hidden = !primeiro();
    $('#sugestao').hidden = primeiro();
    mostra('app');
    if (eu.admin) checarProblemas();
    carregarCatalogo();
    if (!eu.pdv && eu.admin) $('#cp-escolhida').textContent = 'Escolha a loja para liberar o pedido. Preço, pagamento e regra do 1º pedido seguem as condições dela.';
  }

  function aplicarCond(c) {
    cond = c || {};
    $('#primeiro-aviso').hidden = !primeiro();
    $('#sugestao').hidden = primeiro();
  }

  // admin: escolher a loja (cliente do Bling) para quem é o pedido
  let cpT = null;
  $('#cp-busca').addEventListener('input', () => {
    clearTimeout(cpT);
    cpT = setTimeout(async () => {
      const q = $('#cp-busca').value.trim(); const box = $('#cp-sugestoes'); box.innerHTML = '';
      if (q.length < 3) return;
      const r = await api('admin_buscar', { q });
      for (const c of r.data || []) {
        const b = el('button'); b.type = 'button';
        b.append(c.nome + ' ', el('small', null, [c.documento, [c.municipio, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')));
        b.onclick = () => escolherLoja(c.contato_id);
        box.append(b);
      }
      if (!(r.data || []).length) box.append(el('button', null, 'Nenhum cliente encontrado no Bling'));
    }, 250);
  });
  async function escolherLoja(id) {
    $('#cp-sugestoes').innerHTML = '';
    const r = await api('loja', { contato_id: id });
    if (r.error) { $('#cp-escolhida').textContent = traduz(r.error); return; }
    lojaAdmin = r.data;
    $('#cp-busca').value = lojaAdmin.nome;
    const c = lojaAdmin.condicoes || {};
    const partes = [c.uf ? `UF ${c.uf}` : null, c.primeiro_pedido ? '1º pedido (caixa mista)' : 'reposição',
      c.boleto_ok ? 'boleto liberado' : 'boleto bloqueado: boleto vencido em aberto'].filter(Boolean);
    $('#cp-escolhida').textContent = `Pedido para ${lojaAdmin.nome}${lojaAdmin.documento ? ` · ${lojaAdmin.documento}` : ''} — ${partes.join(' · ')}. Fica registrado como feito por você.`;
    aplicarCond(c);
    qtd = {}; caixas = 1; $('#master-n').value = 1; pagamento = 'pix';
    carregarCatalogo();
  }

  /* ---------- abas ---------- */
  function abrirAba(nome) {
    document.querySelectorAll('#abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === nome));
    document.querySelectorAll('.aba').forEach((a) => { a.hidden = a.id !== 'aba-' + nome; });
    if (nome === 'historico') carregarHistorico(histContato);
    if (nome === 'admin') carregarAdmin();
    if (nome === 'orcamento') orcIniciar();
  }
  document.querySelectorAll('#abas button').forEach((b) => b.addEventListener('click', () => { histContato = null; abrirAba(b.dataset.aba); }));

  /* ---------- catálogo e carrinho ---------- */
  // 1º pedido: cada caixa master leva 1 display de cada sabor
  function preencherMisto() {
    qtd = {};
    catalogo.forEach((p, i) => { qtd[p.produto_id] = Math.floor(alvo() / catalogo.length) + (i < alvo() % catalogo.length ? 1 : 0); });
    document.querySelectorAll('#produtos input[data-produto]').forEach((i) => { i.value = qtd[i.dataset.produto] || 0; });
  }

  async function carregarCatalogo() {
    const r = await api('catalogo');
    const box = $('#produtos'); box.innerHTML = '';
    if (r.error) { box.append(el('p', 'msg erro', traduz(r.error))); return; }
    catalogo = r.data || [];
    const travado = primeiro() && catalogo.length === DISPLAYS_POR_MASTER;
    for (const p of catalogo) {
      const c = el('article', 'produto');
      const foto = el('div', 'foto');
      if (p.imagem_url) { const img = new Image(); img.onload = () => { foto.style.backgroundImage = `url("${p.imagem_url}")`; }; img.onerror = () => { foto.textContent = 'Bëlvor'; }; img.src = p.imagem_url; }
      else foto.textContent = 'Bëlvor';
      const corpo = el('div', 'corpo');
      corpo.append(el('h3', null, p.nome), el('div', 'desc', p.descricao || `Display com ${p.unidades} unidades`));
      const preco = el('div', 'preco');
      const s1 = el('strong'); s1.dataset.precoDisplay = p.unidades || 12;
      const s2 = el('small'); s2.dataset.precoUn = '1';
      preco.append(s1, el('small', null, '/ display'), info('preco_display'), s2, info('preco_unidade'));
      const q = el('div', 'qtd');
      const menos = el('button', null, '−'); menos.type = 'button'; menos.setAttribute('aria-label', 'Menos ' + p.nome);
      const mais = el('button', null, '+'); mais.type = 'button'; mais.setAttribute('aria-label', 'Mais ' + p.nome);
      const inp = el('input'); inp.type = 'number'; inp.min = 0; inp.max = 100; inp.value = qtd[p.produto_id] || 0; inp.setAttribute('aria-label', 'Displays de ' + p.nome);
      inp.dataset.produto = p.produto_id;
      if (travado) { menos.disabled = mais.disabled = inp.disabled = true; }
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
    if (travado) preencherMisto();
    desenharCarrinho();
  }

  // valores do pedido conforme caixas, sabores e forma de pagamento escolhida
  function calcular() {
    const f = faixaDe(caixas);
    const linhas = catalogo.map((p) => ({ p, q: qtd[p.produto_id] || 0, preco: r2(f.un * (p.unidades || 12)) })).filter((l) => l.q > 0);
    const subtotal = r2(linhas.reduce((s, l) => s + l.q * l.preco, 0));
    const cheio = r2(caixas * DISPLAYS_POR_MASTER * f.un * 12);
    const desconto = pagamento === 'pix' ? r2(cheio * PIX_DESCONTO) : 0;
    return { f, linhas, subtotal, cheio, desconto, total: r2(cheio - desconto) };
  }

  function desenharFaixas(f) {
    const box = $('#faixas'); box.innerHTML = '';
    for (const x of FAIXAS) box.append(el('span', x === f ? 'atual' : '', `${x.max ? `${x.min}–${x.max}` : `${x.min}+`} cx · ${brl(x.un)}/un`));
    const prox = FAIXAS.find((x) => x.min > caixas);
    $('#faixa-dica').textContent = prox
      ? `Com ${prox.min} caixas o preço cai para ${brl(prox.un)} por unidade (${brl(prox.un * 48)} a caixa).`
      : 'Você está na melhor faixa de preço.';
  }

  function opcao(valor, titulo, detalhe, valorTxt, ativo, extra) {
    const lab = el('label', 'opcao' + (pagamento === valor ? ' on' : '') + (ativo ? '' : ' off'));
    const r = el('input'); r.type = 'radio'; r.name = 'pagamento'; r.value = valor; r.checked = pagamento === valor; r.disabled = !ativo;
    r.onchange = () => { pagamento = valor; desenharCarrinho(); };
    const txt = el('div'); txt.append(el('strong', null, titulo), el('small', null, detalhe));
    if (extra) txt.append(extra);
    lab.append(r, txt);
    if (valorTxt) lab.append(el('span', 'val', valorTxt));
    return lab;
  }

  function desenharPagamentos(c) {
    const box = $('#pagamentos'); box.innerHTML = '';
    // Pix antecipado: 3% sobre a mercadoria
    const pix = r2(c.cheio - r2(c.cheio * PIX_DESCONTO));
    box.append(opcao('pix', 'Pix antecipado · 3% de desconto', `QR code na hora. O pedido segue quando o Pix cai. Economia de ${brl(c.cheio - pix)}.`, brl(pix), true));
    // Cartão: até 2x
    const parc = el('div', 'parc');
    [1, 2].forEach((n) => {
      const b = el('button', parcCartao === n ? 'on' : '', n === 1 ? `1x ${brl(c.cheio)}` : `2x ${brl(c.cheio / 2)}`); b.type = 'button';
      b.onclick = (ev) => { ev.preventDefault(); parcCartao = n; pagamento = 'cartao'; desenharCarrinho(); };
      parc.append(b);
    });
    box.append(opcao('cartao', 'Cartão de crédito', 'Em até 2x, na página segura de pagamento.', null, true, parc));
    // Boleto: desde 1 caixa master (inclusive 1º pedido), sem vencidos; nº de boletos pelo valor do pedido
    const n = parcelasBoleto(c.cheio);
    const dias = Array.from({ length: n }, (_, k) => 7 * (k + 1)).join(' / ');
    // admin sem loja escolhida: mostra as condições do boleto; a trava (boleto vencido) vale quando escolher a loja
    const semLoja = !podeComprar();
    const ok = semLoja || !!cond.boleto_ok;
    const det = ok
      ? `${n === 1 ? '1 boleto' : `${n} boletos de ${brl(c.cheio / n)}`}, vencendo em ${dias} dias. O pedido segue na hora.` +
        (semLoja ? ' Fica bloqueado só se a loja escolhida tiver boleto vencido.' : '')
      : (cond.boleto_motivo || 'Boleto indisponível no momento.');
    if (!ok && pagamento === 'boleto') pagamento = 'pix';
    box.append(opcao('boleto', `Boleto${ok ? ` · ${n}x` : ''}`, det, ok ? brl(c.cheio) : null, ok));
  }

  function desenharCarrinho() {
    const c = calcular();
    desenharFaixas(c.f);
    // preço por display/unidade da faixa atual nos cartões dos sabores
    document.querySelectorAll('[data-preco-display]').forEach((s) => { s.textContent = brl(c.f.un * Number(s.dataset.precoDisplay)); });
    document.querySelectorAll('[data-preco-un]').forEach((s) => { s.textContent = `${brl(c.f.un)} por unidade`; });
    $('#master-preco').textContent = `${brl(c.f.un * 48)} por caixa master`;

    const box = $('#carrinho-linhas'); box.innerHTML = '';
    let n = 0;
    const cab = el('div', 'cl');
    cab.append(el('strong', null, `${caixas} caixa${caixas > 1 ? 's' : ''} master`), el('span', null, `${alvo()} displays · ${brl(c.f.un)}/un`));
    box.append(cab);
    for (const l of c.linhas) {
      n += l.q;
      const d = el('div', 'cl');
      d.append(el('span', null, `${l.q}× ${l.p.nome}`), el('span', null, brl(l.q * l.preco)));
      box.append(d);
    }
    const falta = alvo() - n;
    if (falta > 0) box.append(el('p', 'nota', `Faltam ${falta} display${falta > 1 ? 's' : ''} para completar a${caixas > 1 ? 's' : ''} caixa${caixas > 1 ? 's' : ''}.`));
    const ct = $('#contador');
    ct.textContent = `${n} de ${alvo()} displays escolhidos`;
    ct.classList.toggle('ok', n === alvo());

    desenharPagamentos(c);
    const c2 = calcular(); // a opção de pagamento pode ter mudado (boleto indisponível)
    const res = $('#resumo'); res.innerHTML = '';
    const linha = (a, b) => { const d = el('div', 'cl'); d.append(el('span', null, a), el('span', null, b)); res.append(d); };
    linha('Subtotal', brl(c2.cheio));
    if (c2.desconto) linha('Desconto Pix (3%)', '− ' + brl(c2.desconto));
    if (pagamento === 'cartao' && parcCartao > 1) linha('No cartão', `2x de ${brl(c2.total / 2)}`);
    if (pagamento === 'boleto') {
      const nb = parcelasBoleto(c2.total);
      dividir(c2.total, nb).forEach((v, k) => linha(`Boleto ${k + 1} · ${7 * (k + 1)} dias`, brl(v)));
    }
    $('#carrinho-total').textContent = brl(c2.total);

    desenharEnvios($('#envios'), envio, (v) => { envio = v; desenharCarrinho(); });
    $('#frete-admin').hidden = !(eu && eu.admin);
    const frete = $('#frete-nota'); frete.innerHTML = '';
    frete.append(textoFrete(envio, freteEhCIF(envio, caixas, cond.uf, freteAdmin), caixas, cond.uf, !!freteAdmin), ' ', info('frete'));

    $('#finalizar').disabled = n !== alvo() || !podeComprar();
  }

  function mudaCaixas(v) {
    caixas = Math.max(1, Math.min(25, Math.floor(Number(v) || 1)));
    $('#master-n').value = caixas;
    if (primeiro() && catalogo.length === DISPLAYS_POR_MASTER) preencherMisto();
    else {
      // se diminuiu as caixas, tira displays do fim até caber
      let excesso = escolhidos() - alvo();
      for (const p of [...catalogo].reverse()) {
        if (excesso <= 0) break;
        const tira = Math.min(qtd[p.produto_id] || 0, excesso);
        qtd[p.produto_id] = (qtd[p.produto_id] || 0) - tira; excesso -= tira;
      }
      document.querySelectorAll('#produtos input[data-produto]').forEach((i) => { i.value = qtd[i.dataset.produto] || 0; });
    }
    msg('#pedido-msg', '');
    desenharCarrinho();
  }
  $('#frete-sel').addEventListener('change', () => { freteAdmin = $('#frete-sel').value; desenharCarrinho(); });
  $('#master-menos').addEventListener('click', () => mudaCaixas(caixas - 1));
  $('#master-mais').addEventListener('click', () => mudaCaixas(caixas + 1));
  $('#master-n').addEventListener('change', () => mudaCaixas($('#master-n').value));
  $('#sugestao').addEventListener('click', () => { preencherMisto(); msg('#pedido-msg', ''); desenharCarrinho(); });

  async function chamar(corpo) {
    const { data, error } = await funcao('portal-pedido', corpo);
    if (error) return { erro: error.message, pedido: data && data.pedido };
    return data;
  }

  $('#finalizar').addEventListener('click', async () => {
    const itens = Object.entries(qtd).filter(([, q]) => q > 0).map(([produto_id, quantidade]) => ({ produto_id: Number(produto_id), quantidade }));
    const c = calcular();
    const pagTxt = pagamento === 'pix' ? 'Pix antecipado (-3%)' : pagamento === 'cartao' ? `cartão em ${parcCartao}x` : `boleto em ${parcelasBoleto(c.total)}x`;
    if (!confirm(`Confirmar pedido${lojaAdmin ? ` para ${lojaAdmin.nome}` : ''} de ${caixas} caixa(s) master — ${brl(c.total)} (${pagTxt}) · envio: ${ENVIOS[envio][0]}?`)) return;
    $('#finalizar').disabled = true; msg('#pedido-msg', 'Enviando pedido…');
    const r = await chamar({ acao: 'criar', itens, caixas_master: caixas, pagamento, parcelas: pagamento === 'cartao' ? parcCartao : undefined, observacao: $('#obs').value, contato_id: lojaAdmin ? lojaAdmin.contato_id : undefined, envio, frete: eu.admin && freteAdmin ? freteAdmin : undefined });
    if (r.erro && !r.pedido) { msg('#pedido-msg', r.erro, 'erro'); desenharCarrinho(); return; }
    msg('#pedido-msg', '');
    qtd = {}; caixas = 1; $('#master-n').value = 1; $('#obs').value = '';
    // depois do 1º pedido a montagem das caixas fica livre
    if (lojaAdmin) { const l = await api('loja', { contato_id: lojaAdmin.contato_id }); if (!l.error) aplicarCond(l.data.condicoes); }
    else { const e = await api('eu'); if (!e.error) { eu = e.data; aplicarCond((eu.pdv && eu.pdv.condicoes) || {}); } }
    carregarCatalogo();
    mostrarResultado(r.pedido, r.erro);
  });

  function linkBotao(txt, href) { const a = el('a', 'botao', txt); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.style.width = 'auto'; return a; }

  function mostrarResultado(p, erro) {
    const box = $('#resultado'); box.innerHTML = ''; box.hidden = false;
    const pg = p.pagamento || {};
    const nCx = p.caixas_master;
    box.append(el('h2', null, `Pedido #${p.id} recebido · ${nCx ? `${nCx} caixa${nCx > 1 ? 's' : ''} master · ` : ''}${brl(p.total)}`));
    if (Number(p.desconto) > 0) box.append(el('p', 'nota', `Subtotal ${brl(p.subtotal)} − desconto Pix ${brl(p.desconto)}.`));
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
    } else if (ehBoleto(p.plano)) {
      const det = Array.isArray(p.parcelas_detalhe) ? p.parcelas_detalhe : [];
      if (det.length > 1) {
        box.append(el('p', null, `${det.length} boletos gerados. Seu pedido já entrou para separação.`));
        const ul = el('ul', 'parcelas-lista');
        for (const x of det) {
          const li = el('li'); li.append(el('span', null, `Boleto ${x.n} · vence ${data(x.vencimento)} · ${brl(x.valor)}`));
          if (x.boleto_url) { const a = el('a', null, 'Abrir'); a.href = x.boleto_url; a.target = '_blank'; a.rel = 'noopener'; li.append(a); }
          ul.append(li);
        }
        box.append(ul);
      } else {
        box.append(el('p', null, `Boleto gerado com vencimento em ${data(p.vencimento)}. Seu pedido já entrou para separação.`));
        const link = pg.boleto_url || pg.url;
        if (link) box.append(linkBotao('Abrir boleto', link));
      }
    } else if (p.plano === 'cartao') {
      if (p.status === 'recusado') box.append(el('p', 'msg erro', 'O cartão não foi aprovado' + (pg.transacao_mensagem ? `: ${pg.transacao_mensagem}` : '.')));
      if (p.status === 'pago' || p.status === 'no_bling') box.append(el('p', 'msg ok', 'Pagamento aprovado no cartão. Seu pedido entrou para separação.'));
      else {
        box.append(el('p', null, `Finalize o pagamento no cartão${Number(p.parcelas) > 1 ? ` em ${p.parcelas}x` : ''} na página segura da Vindi. Aprovado, o pedido entra para separação.`));
        if (pg.url) box.append(linkBotao('Pagar com cartão', pg.url));
      }
    } else {
      box.append(el('p', 'nota', 'Pedido registrado.'));
    }
    if (p.envio || p.frete) box.append(el('p', 'nota', `Envio: ${(ENVIOS[p.envio] || ['a combinar'])[0]}. ${textoFrete(p.envio, p.frete === 'CIF', p.caixas_master, null, true)}`));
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
      const det = Array.isArray(p.parcelas_detalhe) ? p.parcelas_detalhe : [];
      if (det.length > 1) {
        det.forEach((x, k) => { if (x.boleto_url && x.status !== 'paid') { const a = el('a', null, `Boleto ${x.n}`); a.href = x.boleto_url; a.target = '_blank'; a.rel = 'noopener'; acoes.append(k ? ' ' : '', a); } });
      } else {
        const link = ehBoleto(p.plano) ? (pg.boleto_url || pg.url) : (p.status === 'aguardando_pagamento' ? pg.url : null);
        if (link) { const a = el('a', null, ehBoleto(p.plano) ? 'Boleto' : 'Pagar'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; acoes.append(a); }
      }
      let pagTxt = nomePag(p) + (p.envio ? ` · ${ENVIOS[p.envio] ? ENVIOS[p.envio][0] : p.envio}` : '') + (p.frete ? ` · frete ${p.frete}` : '');
      if (det.length > 1) pagTxt += ` · ${det.filter((x) => x.status === 'paid').length} de ${det.length} pagos`;
      else if (ehBoleto(p.plano) && p.vencimento) pagTxt += ` · vence ${data(p.vencimento)}`;
      if (det.length <= 1 && pg.fatura_status === 'paid') pagTxt += ' · pago';
      const nDisp = (p.itens || []).reduce((s, i) => s + Number(i.quantidade), 0);
      const nCx = p.caixas_master || nDisp / DISPLAYS_POR_MASTER;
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
      email: $('#acc-email').value, contato_id: Number($('#acc-contato').value), ativo: true, nome: $('#acc-nome').value,
    });
    if (r.error) { msg('#acc-msg', traduz(r.error), 'erro'); return; }
    msg('#acc-msg', `Acesso salvo para ${r.data.email}. Avise a loja: abrir o portal → "Primeiro acesso" com este e-mail.`, 'ok');
    $('#form-acesso').reset(); $('#acc-contato').value = '';
    carregarAdmin();
  });

  function condicaoTxt(c) {
    if (!c) return st('—');
    if (c.vencidos_qtd > 0) return st(`Vencido: ${c.vencidos_qtd} · ${brl(c.vencidos_valor)}`, 'ruim');
    if (c.primeiro_pedido) return st('Boleto ok · 1º pedido (caixa mista)', 'ok');
    return st('Boleto ok', 'ok');
  }

  /* ---------- aviso para o admin: pedidos que precisam de alguém ---------- */
  const ESPERA_BLING_MIN = 90; // a fila do Bling roda de hora em hora
  function problemaDoPedido(p) {
    const min = (Date.now() - new Date(p.criado_em)) / 60000;
    if (p.status === 'erro') return p.erro || 'Falhou ao gerar a cobrança.';
    if (p.status === 'recusado') return 'Cartão recusado: fale com a loja.';
    if (p.bling_numero || ['cancelado', 'no_bling'].includes(p.status) || min < ESPERA_BLING_MIN) return null;
    if (p.status === 'novo') return p.erro || 'Pedido parado sem cobrança.';
    if (p.status === 'pago') return `Pago e ainda fora do Bling. ${p.erro || ''}`.trim();
    if (ehBoleto(p.plano)) return `Boleto gerado e pedido ainda fora do Bling. ${p.erro || ''}`.trim();
    return null; // Pix ou cartão esperando a loja pagar: normal
  }
  function mostrarProblemas(pedidos) {
    const box = $('#admin-problemas'); box.innerHTML = '';
    const lista = (pedidos || []).map((p) => [p, problemaDoPedido(p)]).filter(([, m]) => m);
    box.hidden = !lista.length;
    const aba = document.querySelector('[data-aba="admin"]');
    aba.textContent = 'Administração' + (lista.length ? ` (${lista.length})` : '');
    if (!lista.length) return;
    const tit = el('strong', null, `${lista.length} pedido${lista.length > 1 ? 's precisam' : ' precisa'} de atenção `);
    box.append(tit, info('problemas'));
    const ul = el('ul', 'problemas');
    for (const [p, m] of lista.slice(0, 5)) ul.append(el('li', null, `#${p.id} · ${p.cliente || p.email} · ${brl(p.total)} · ${data(p.criado_em)}: ${m}`));
    if (lista.length > 5) ul.append(el('li', null, `e mais ${lista.length - 5}`));
    const b = el('button', 'botao sec', 'Ver em Administração'); b.type = 'button';
    b.onclick = () => { abrirAba('admin'); $('#tab-admin-pedidos').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    box.append(ul, b);
  }
  async function checarProblemas() {
    const r = await api('admin_dados');
    if (!r.error) mostrarProblemas(r.data.pedidos);
  }

  async function carregarAdmin() {
    const r = await api('admin_dados');
    const tu = $('#tab-usuarios'), tp = $('#tab-admin-pedidos'), tc = $('#tab-clientes');
    tu.innerHTML = ''; tp.innerHTML = ''; tc.innerHTML = '';
    if (r.error) { tu.append(el('caption', 'msg erro', traduz(r.error))); return; }
    const d = r.data;
    mostrarProblemas(d.pedidos);

    // contas de login criadas no portal (todas), com o que cada uma pode fazer
    const tco = $('#tab-contas'); tco.innerHTML = '';
    if (!Array.isArray(d.contas)) tco.append(el('caption', 'msg erro', (d.contas && d.contas.erro) || 'Lista de contas indisponível.'));
    else {
      cab(tco, [['E-mail'], ['Criada em'], ['E-mail confirmado'], ['Último login'], ['O que pode fazer', false, 'contas_acesso'], ['']]);
      const bc = el('tbody');
      for (const c of d.contas) {
        const tr = el('tr'); const acao = el('td');
        let pode;
        if (c.admin) pode = st('Admin: compra para qualquer loja', 'ok');
        else if (c.contato_id && c.loja_ativa) pode = st(`Loja: ${c.loja || '#' + c.contato_id}`, 'ok');
        else if (c.contato_id) pode = st(`Loja desativada: ${c.loja || '#' + c.contato_id}`, 'ruim');
        else {
          pode = st('Sem acesso', 'alerta');
          const b = el('button', 'botao sec', 'Ligar a uma loja'); b.type = 'button';
          b.onclick = () => { $('#acc-email').value = c.email; $('#acc-busca').focus(); $('#form-acesso').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
          acao.append(b);
        }
        const td = (x) => { const t = el('td'); t.append(x); return t; };
        tr.append(el('td', null, c.email), el('td', null, data(c.criado_em)), td(c.confirmado ? st('Sim', 'ok') : st('Não', 'alerta')),
          el('td', null, c.ultimo_login ? new Date(c.ultimo_login).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'), td(pode), acao);
        bc.append(tr);
      }
      if (!d.contas.length) { const tr = el('tr'); const t = el('td', 'vazio', 'Nenhuma conta criada ainda.'); t.colSpan = 6; tr.append(t); bc.append(tr); }
      tco.append(bc);
    }

    cab(tu, [['Loja (Bling)'], ['E-mail'], ['Condição hoje', false, 'condicao_admin'], ['Já criou senha'], ['Ativo'], ['']]);
    let body = el('tbody');
    for (const u of d.usuarios) {
      const tr = el('tr');
      const salvar = async (ativo) => {
        const x = await api('admin_salvar', { email: u.email, contato_id: u.contato_id, plano: u.plano, ativo, nome: u.nome });
        if (x.error) alert(traduz(x.error)); else carregarAdmin();
      };
      const at = el('input'); at.type = 'checkbox'; at.checked = u.ativo; at.style.width = 'auto'; at.onchange = () => salvar(at.checked);
      const ver = el('button', 'botao sec', 'Ver pedidos'); ver.type = 'button';
      ver.onclick = () => { histContato = { id: u.contato_id, nome: u.nome_cliente }; abrirAba('historico'); };
      const td = (x) => { const t = el('td'); t.append(x); return t; };
      tr.append(el('td', null, (u.nome_cliente || '#' + u.contato_id) + (u.documento ? ` · ${u.documento}` : '')), el('td', null, u.email + (u.nome ? ` (${u.nome})` : '')),
        td(condicaoTxt(u.condicoes)), td(u.ja_entrou ? st('Sim', 'ok') : st('Ainda não', 'alerta')), td(at), td(ver));
      body.append(tr);
    }
    if (!d.usuarios.length) { const tr = el('tr'); const t = el('td', 'vazio', 'Nenhum acesso cadastrado ainda.'); t.colSpan = 6; tr.append(t); body.append(tr); }
    tu.append(body);

    cab(tp, [['Pedido'], ['Data'], ['Loja'], ['Total', true], ['Pagamento'], ['Situação', false, 'situacao_portal'], ['Nº Bling'], ['Erro'], ['']]);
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
          if (!confirm(`Cancelar o pedido #${p.id}? Cancela a(s) fatura(s) na Vindi (se não pagas) e o pedido no Bling.`)) return;
          can.disabled = true; const x = await chamar({ acao: 'cancelar', pedido_id: p.id }); if (x.erro) alert(x.erro); carregarAdmin();
        };
        acoes.append(' ', can);
      }
      if (!p.bling_numero && ['pago', 'novo', 'aguardando_pagamento'].includes(p.status) && (p.status === 'pago' || ehBoleto(p.plano))) {
        const env = el('button', 'botao sec', 'Mandar pro Bling'); env.type = 'button';
        env.onclick = async () => { env.disabled = true; const x = await chamar({ acao: 'reenviar', pedido_id: p.id }); if (x.erro) alert(x.erro); else if (x.bling && !x.bling.enviado) alert(x.bling.motivo); carregarAdmin(); };
        acoes.append(' ', env);
      }
      tr.append(el('td', null, '#' + p.id), el('td', null, data(p.criado_em)), el('td', null, p.cliente || p.email), el('td', 'num', brl(p.total)),
        el('td', null, nomePag(p)), (() => { const x = el('td'); x.append(st(t, c)); return x; })(), el('td', null, p.bling_numero || '—'),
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


  /* ---------- orçamento (admin): simulação do pedido + PDF para o ponto de venda ---------- */
  const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];
  const PRECOS_VENDA = [15.9, 16.9, 17.9, 18.9, 19.9];
  const orc = { iniciado: false, prods: [], qtd: {}, caixas: 1, envio: 'mandae_economico', loja: null };
  const orcAlvo = () => orc.caixas * DISPLAYS_POR_MASTER;
  const orcEscolhidos = () => Object.values(orc.qtd).reduce((s, q) => s + (q || 0), 0);
  const orcUF = () => (orc.loja && orc.loja.condicoes && orc.loja.condicoes.uf) || $('#orc-uf').value || '';
  const orcCond = () => (orc.loja && orc.loja.condicoes) || {};
  const pct = (v) => (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  const dataBR = (d) => d.toLocaleDateString('pt-BR');
  const maisDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };

  async function orcIniciar() {
    if (orc.iniciado) { orcDesenhar(); return; }
    orc.iniciado = true;
    const uf = $('#orc-uf'); uf.append(el('option', null, '—')); uf.firstChild.value = '';
    UFS.forEach((u) => { const o = el('option', null, u); o.value = u; uf.append(o); });
    const r = await api('catalogo');
    orc.prods = r.data || [];
    orcMisto();
    orcDesenhar();
  }

  function orcMisto() {
    orc.qtd = {};
    orc.prods.forEach((p, i) => { orc.qtd[p.produto_id] = Math.floor(orcAlvo() / orc.prods.length) + (i < orcAlvo() % orc.prods.length ? 1 : 0); });
  }

  // tudo o que o orçamento mostra, calculado pela política comercial
  function orcCalcular() {
    const f = faixaDe(orc.caixas);
    const un = f.un, display = r2(un * 12), caixa = r2(un * 48), unidades = orc.caixas * 48;
    const total = r2(orc.caixas * caixa);
    const pix = r2(total - r2(total * PIX_DESCONTO));
    const nb = parcelasBoleto(total);
    const boletos = dividir(total, nb).map((v, k) => ({ n: k + 1, venc: maisDias(7 * (k + 1)), valor: v }));
    const forcado = $('#orc-frete').value;
    const cif = freteEhCIF(orc.envio, orc.caixas, orcUF(), forcado);
    const pv = Number($('#orc-pv').value);
    return { f, un, display, caixa, unidades, total, pix, boletos, cif, forcado, pv };
  }

  function orcDesenhar() {
    $('#orc-caixas').value = orc.caixas;
    const c = orcCalcular();
    // faixas
    const fx = $('#orc-faixas'); fx.innerHTML = '';
    for (const x of FAIXAS) fx.append(el('span', x === c.f ? 'atual' : '', `${x.max ? `${x.min}–${x.max}` : `${x.min}+`} cx · ${brl(x.un)}/un`));
    $('#orc-caixa-preco').textContent = `${brl(c.caixa)} por caixa master · ${brl(c.un)}/un`;
    // sabores
    const box = $('#orc-sabores'); box.innerHTML = '';
    for (const p of orc.prods) {
      const linha = el('div', 'orc-sabor');
      if (p.imagem_url) { const im = el('img'); im.src = p.imagem_url; im.alt = ''; linha.append(im); }
      const inp = el('input'); inp.type = 'number'; inp.min = 0; inp.max = 200; inp.value = orc.qtd[p.produto_id] || 0;
      inp.setAttribute('aria-label', 'Displays de ' + p.nome);
      inp.onchange = () => { orc.qtd[p.produto_id] = Math.max(0, Math.floor(Number(inp.value) || 0)); orcDesenhar(); };
      linha.append(el('span', null, p.nome), inp);
      box.append(linha);
    }
    const n = orcEscolhidos();
    const ct = $('#orc-contador'); ct.textContent = `${n} de ${orcAlvo()} displays`; ct.classList.toggle('ok', n === orcAlvo());
    desenharEnvios($('#orc-envios'), orc.envio, (v) => { orc.envio = v; orcDesenhar(); });
    $('#orc-pv-txt').textContent = `${brl(c.pv)} por unidade · ganho de ${brl(c.pv - c.un)} por unidade · margem bruta ${pct((c.pv - c.un) / c.pv)}`;
    // resumo lateral
    const res = $('#orc-resumo'); res.innerHTML = '';
    const linha = (a, b, cls) => { const d = el('div', 'cl' + (cls ? ' ' + cls : '')); d.append(el('span', null, a), el('span', null, b)); res.append(d); };
    linha(`${orc.caixas} caixa${orc.caixas > 1 ? 's' : ''} master`, `${c.unidades} unidades`);
    linha('Preço por unidade', brl(c.un));
    linha('Total', brl(c.total));
    linha('No Pix (-3%)', brl(c.pix));
    linha('Cartão', `até 2x de ${brl(c.total / 2)}`);
    linha('Boleto', `${c.boletos.length}x de ${brl(c.boletos[0].valor)}`);
    res.append(el('p', 'nota', `Envio: ${ENVIOS[orc.envio][0]}. ${textoFrete(orc.envio, c.cif, orc.caixas, orcUF(), !!c.forcado)}`));
    const cond = orcCond();
    if (cond.vencidos_qtd > 0) res.append(el('p', 'msg erro', `Este cliente tem ${cond.vencidos_qtd} boleto(s) vencido(s): boleto bloqueado até a quitação.`));
    if (cond.primeiro_pedido) res.append(el('p', 'nota', 'Primeiro pedido: cada caixa master vai mista, com 1 display de cada sabor.'));
    $('#orc-msg').textContent = n === orcAlvo() ? '' : `Os sabores somam ${n} displays; ${orc.caixas} caixa(s) levam ${orcAlvo()}.`;
    $('#orc-msg').className = 'msg ' + (n === orcAlvo() ? '' : 'erro');
  }

  function orcMudaCaixas(v) {
    orc.caixas = Math.max(1, Math.min(50, Math.floor(Number(v) || 1)));
    orcMisto();
    orcDesenhar();
  }
  $('#orc-menos').addEventListener('click', () => orcMudaCaixas(orc.caixas - 1));
  $('#orc-mais').addEventListener('click', () => orcMudaCaixas(orc.caixas + 1));
  $('#orc-caixas').addEventListener('change', () => orcMudaCaixas($('#orc-caixas').value));
  $('#orc-misto').addEventListener('click', () => { orcMisto(); orcDesenhar(); });
  ['#orc-frete', '#orc-uf', '#orc-validade'].forEach((s) => $(s).addEventListener('change', orcDesenhar));
  $('#orc-pv').addEventListener('input', orcDesenhar);
  $('#orc-nome').addEventListener('input', () => { if (orc.loja && $('#orc-nome').value !== orc.loja.nome) { orc.loja = null; $('#orc-cliente-info').textContent = ''; orcDesenhar(); } });

  let orcT = null;
  $('#orc-busca').addEventListener('input', () => {
    clearTimeout(orcT);
    orcT = setTimeout(async () => {
      const q = $('#orc-busca').value.trim(); const box = $('#orc-sugestoes'); box.innerHTML = '';
      if (q.length < 3) return;
      const r = await api('admin_buscar', { q });
      for (const c of r.data || []) {
        const b = el('button'); b.type = 'button';
        b.append(c.nome + ' ', el('small', null, [c.documento, [c.municipio, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')));
        b.onclick = async () => {
          box.innerHTML = '';
          const l = await api('loja', { contato_id: c.contato_id });
          if (l.error) { $('#orc-cliente-info').textContent = traduz(l.error); return; }
          orc.loja = { ...l.data, municipio: c.municipio };
          $('#orc-busca').value = l.data.nome; $('#orc-nome').value = l.data.nome;
          if (l.data.condicoes && l.data.condicoes.uf) $('#orc-uf').value = l.data.condicoes.uf;
          const cd = l.data.condicoes || {};
          $('#orc-cliente-info').textContent = `Cliente do Bling${l.data.documento ? ` · ${l.data.documento}` : ''}` +
            `${cd.primeiro_pedido ? ' · 1º pedido' : ' · já compra'}${cd.vencidos_qtd > 0 ? ` · ${cd.vencidos_qtd} boleto(s) vencido(s)` : ''}`;
          if (cd.primeiro_pedido) orcMisto();
          orcDesenhar();
        };
        box.append(b);
      }
      if (!(r.data || []).length) box.append(el('button', null, 'Nenhum cliente encontrado: digite o nome do ponto de venda abaixo'));
    }, 250);
  });

  // monta o documento (preto e branco) e abre a impressão para salvar em PDF
  $('#orc-pdf').addEventListener('click', () => {
    const c = orcCalcular();
    const n = orcEscolhidos();
    if (n !== orcAlvo()) { $('#orc-msg').textContent = `Ajuste os sabores: ${n} de ${orcAlvo()} displays.`; $('#orc-msg').className = 'msg erro'; return; }
    const agora = new Date();
    const p2 = (v) => String(v).padStart(2, '0');
    const numero = `ORC-${agora.getFullYear()}${p2(agora.getMonth() + 1)}${p2(agora.getDate())}-${p2(agora.getHours())}${p2(agora.getMinutes())}`;
    const validade = Math.max(1, Number($('#orc-validade').value) || 7);
    const nome = $('#orc-nome').value.trim() || 'Ponto de venda';
    const uf = orcUF();
    const cond = orcCond();
    const doc = $('#impressao'); doc.innerHTML = '';
    const sec = (titulo) => { const s = el('div', 'bloco'); s.append(el('h2', null, titulo)); doc.append(s); return s; };
    const tabela = (cab, linhas, destaque) => {
      const t = el('table'); const th = el('tr');
      cab.forEach(([txt, num]) => th.append(el('th', num ? 'num' : '', txt)));
      const thead = el('thead'); thead.append(th); t.append(thead);
      const tb = el('tbody');
      linhas.forEach((l, i) => {
        const tr = el('tr', (destaque && destaque(i)) || '');
        l.forEach((v, k) => tr.append(el('td', cab[k] && cab[k][1] ? 'num' : '', v)));
        tb.append(tr);
      });
      t.append(tb); return t;
    };

    // topo
    const topo = el('div', 'doc-topo');
    const esq = el('div'); const logo = el('img'); logo.src = 'logo-branco.svg'; logo.alt = 'Bëlvor';
    esq.append(logo, el('h1', null, 'Orçamento B2B'));
    const dir = el('div', 'doc-num');
    dir.append(el('div', null, numero), el('div', null, `Emitido em ${dataBR(agora)}`), el('div', null, `Válido até ${dataBR(maisDias(validade))}`));
    topo.append(esq, dir); doc.append(topo);

    // cliente
    const sCli = sec('Ponto de venda');
    sCli.append(el('p', null, [nome, orc.loja && orc.loja.documento ? `CNPJ/CPF ${orc.loja.documento}` : null,
      [orc.loja && orc.loja.municipio, uf].filter(Boolean).join(' / ') || null].filter(Boolean).join(' · ')));

    // pedido
    const sPed = sec('Pedido');
    const linhas = orc.prods.filter((p) => (orc.qtd[p.produto_id] || 0) > 0)
      .map((p) => [p.nome, String(orc.qtd[p.produto_id]), String(orc.qtd[p.produto_id] * 12), brl(c.display), brl(orc.qtd[p.produto_id] * c.display)]);
    linhas.push(['Total', String(n), String(c.unidades), '', brl(c.total)]);
    sPed.append(tabela([['Sabor'], ['Displays', 1], ['Unidades', 1], ['Preço do display', 1], ['Subtotal', 1]], linhas, (i) => i === linhas.length - 1 ? 'destaque' : ''));
    sPed.append(el('p', 'nota', `${orc.caixas} caixa${orc.caixas > 1 ? 's' : ''} master de 4 displays (12 unidades por display, 48 por caixa). ` +
      `Faixa de ${c.f.max ? `${c.f.min} a ${c.f.max}` : `${c.f.min} ou mais`} caixas: ${brl(c.un)} por unidade, ${brl(c.caixa)} por caixa master.` +
      (cond.primeiro_pedido ? ' Primeiro pedido: cada caixa vai mista, com 1 display de cada sabor.' : '')));

    // pagamento e envio lado a lado
    const duas = el('div', 'duas bloco'); doc.append(duas);
    const pag = el('div'); pag.append(el('h2', null, 'Formas de pagamento'));
    const lp = [
      ['Pix antecipado (3% de desconto)', brl(c.pix)],
      ['Cartão de crédito à vista', brl(c.total)],
      ['Cartão de crédito em 2x', `2x de ${brl(c.total / 2)}`],
    ];
    if (cond.vencidos_qtd > 0) lp.push(['Boleto', 'bloqueado: há boleto vencido em aberto']);
    else c.boletos.forEach((b) => lp.push([`Boleto ${b.n}/${c.boletos.length} · vence ${dataBR(b.venc)}`, brl(b.valor)]));
    pag.append(tabela([['Forma'], ['Valor', 1]], lp));
    pag.append(el('p', 'nota', 'Boletos com vencimento contado a partir da data do pedido, a cada 7 dias. Desconto do Pix sobre a mercadoria, sem incidir no frete.'));
    const env = el('div'); env.append(el('h2', null, 'Envio e frete'));
    env.append(el('p', null, `${ENVIOS[orc.envio][0]}. ${ENVIOS[orc.envio][1]}`));
    env.append(el('p', null, textoFrete(orc.envio, c.cif, orc.caixas, uf, !!c.forcado)));
    env.append(el('p', 'nota', `Frete pago pela Bëlvor (CIF) a partir de 2 caixas master para SP e PR e de 4 para os demais estados e DF. Envios saem do CD da Cadência Logística, em Barueri/SP.`));
    duas.append(pag, env);

    // próximas faixas
    const sFx = sec('Preço conforme o volume');
    const lf = FAIXAS.map((x) => {
      const cx = Math.max(orc.caixas, x.min);
      return [`${x.max ? `${x.min} a ${x.max}` : `${x.min} ou mais`} caixas`, brl(x.un), brl(x.un * 48), `${cx} cx = ${brl(cx * x.un * 48)}`];
    });
    sFx.append(tabela([['Volume do pedido'], ['Por unidade', 1], ['Caixa master', 1], ['Exemplo', 1]], lf, (i) => FAIXAS[i] === c.f ? 'marcado' : ''));
    const prox = FAIXAS.find((x) => x.min > orc.caixas);
    if (prox) sFx.append(el('p', 'nota', `Com ${prox.min} caixas o preço cai para ${brl(prox.un)} por unidade.`));

    // revenda
    const sRev = sec('Potencial de revenda');
    const lr = PRECOS_VENDA.map((pv) => {
      const g = pv - c.un;
      return [brl(pv), brl(g), pct(g / pv), `${pct(g / c.un)} (${(pv / c.un).toFixed(2).replace('.', ',')}x)`, brl(g * c.unidades)];
    });
    sRev.append(tabela([['Preço de venda'], ['Ganho por unidade', 1], ['Margem bruta', 1], ['Markup', 1], ['Ganho no pedido', 1]], lr,
      (i) => Math.abs(PRECOS_VENDA[i] - c.pv) < 0.001 ? 'marcado' : ''));
    sRev.append(el('p', 'nota', `Preço sugerido ao consumidor: de R$ 15,90 a R$ 19,90 por unidade, conforme o ponto e o público; cada loja define seu preço final. ` +
      `Custo de ${brl(c.un)} por unidade, antes do desconto do Pix. Margem = (venda − custo) ÷ venda; markup = (venda − custo) ÷ custo. ` +
      `Não inclui tributos, frete, perdas e despesas: não é lucro líquido.`));

    // condições gerais
    const sCond = sec('Condições gerais');
    const ul = el('ul');
    [
      'Venda em caixas master fechadas de 48 unidades (4 displays de 12, um sabor por display). Pedido mínimo: 1 caixa master.',
      'Primeiro pedido: caixa mista, com 1 display de cada sabor. Reposições: qualquer combinação de 4 displays completos.',
      'O preço da faixa vale para todas as unidades do pedido. Disponibilidade sujeita ao estoque; substituições de sabor são combinadas antes do faturamento.',
      'Validade de 8 meses a partir da fabricação; todo pedido sai com pelo menos 6 meses de validade restante.',
      'Avarias ou defeitos: avisar a Bëlvor em até 48 horas após a entrega, com fotos e número do lote, e registrar no comprovante de entrega.',
      'Trocas por vencimento não são aceitas, exceto para produtos entregues com menos de 6 meses de validade.',
      'Clientes com boleto vencido ficam sem novas compras a prazo até a quitação.',
      `Orçamento válido por ${validade} dia${validade > 1 ? 's' : ''}; preços e condições conforme a Política Comercial B2B vigente.`,
    ].forEach((t) => ul.append(el('li', null, t)));
    sCond.append(ul);
    const obs = $('#orc-obs').value.trim();
    if (obs) { const so = sec('Observações'); so.append(el('p', null, obs)); }

    const rod = el('div', 'rodape');
    rod.append(el('span', null, 'Bëlvor · Comercial B2B · fale com o comercial da Bëlvor para fechar o pedido'), el('span', null, numero));
    doc.append(rod);

    const tituloAntes = document.title;
    document.title = `${numero} ${nome}`; // vira o nome sugerido do arquivo PDF
    window.print();
    setTimeout(() => { document.title = tituloAntes; }, 1000);
  });

  iniciar();
})();
