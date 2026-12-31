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
  const P = window.BelvorPolitica; // politica.js: o mesmo arquivo que o servidor usa
  const { FAIXAS, faixaDe, minCIF } = P;
  const pctTxt = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  // Envio: Mandaê (Econômico ou Rápido) ou coleta no CD pela transportadora da loja
  const ENVIOS = {
    mandae_economico: ['Mandaê Econômico', 'Padrão. Envio econômico pela Mandaê, saindo do CD em Barueri/SP.'],
    mandae_rapido: ['Mandaê Rápido', 'Entrega expressa pela Mandaê. A diferença de frete é informada pelo comercial antes da confirmação.'],
    coleta: ['Coleta pela transportadora da loja', 'A loja contrata uma distribuidora ou transportadora para buscar no CD (Cadência Logística, Barueri/SP).'],
  };
  // frete por conta: pela política (mínimo de caixas por UF); coleta é da loja; admin pode forçar CIF/FOB
  const freteEhCIF = (env, cx, uf, forcado, cd) => P.freteCIF(env, cx, uf, cd, forcado || null);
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
    preco_unidade: ['Preço por unidade', 'Preço da faixa de volume em que o pedido está. Vale para todas as unidades do pedido, em qualquer combinação de sabores. Preço sugerido ao consumidor: de R$ 16,90 a R$ 23,90.'],
    faixas: ['Faixas de preço', '1 a 3 caixas master: R$ 9,90 por unidade (R$ 475,20 a caixa). 4 a 6: R$ 9,60 (R$ 460,80). 7 a 9: R$ 9,00 (R$ 432,00). 10 ou mais: R$ 8,70 (R$ 417,60). Todas as caixas do pedido contam para a faixa.'],
    total: ['Total do pedido', 'Subtotal = caixas master × 48 unidades × preço por unidade da faixa. No Pix antecipado sai o desconto sobre a mercadoria, que acompanha o prazo do último boleto que a sua loja teria neste pedido: 2% com prazo de até 29 dias, 3% de 30 a 59, 4% de 60 a 89 e 5% com 90 ou mais. Sem boleto liberado, 2%. Frete não incluído: veja a nota de frete abaixo do total.'],
    master: ['Caixa master', 'A Bëlvor vende para lojas só em caixa master: 4 displays de 12 unidades (48 unidades). Pedido mínimo: 1 caixa. Escolha quantas caixas quer e depois monte os sabores.'],
    montar: ['Montar as caixas', 'Distribua os displays entre os sabores até completar 4 por caixa master. Os sabores não se misturam dentro do mesmo display. No primeiro pedido cada caixa vai com 1 display de cada sabor.'],
    cli_compras: ['Compras', 'Soma e quantidade dos pedidos de loja (setor PDV) no Bling, com a mesma regra do painel: sem cancelados, reenvios e bonificações.'],
    cli_formas: ['Pode pagar com', 'O que vale hoje, juntando o que você liberou e a situação financeira. O boleto some enquanto houver boleto vencido em aberto no Bling, se o bloqueio estiver ligado. O contas a receber é sincronizado algumas vezes por dia.'],
    cli_especial: ['Condição especial', 'Só aparece o que foge da política comercial: preço, desconto, prazo, parcelas, frete ou pedido mínimo próprios. "Tabela" = tudo pela política.'],
    cli_acesso: ['Acesso ao portal', 'E-mails que entram no portal por esta loja. Quem cria conta com o mesmo e-mail do cadastro no Bling é ligado sozinho; qualquer outro e-mail vira cadastro pendente ou você libera aqui.'],
    cli_historico: ['O que os pedidos mostram', 'Tirado dos pedidos de loja no Bling. As liberações iniciais vieram daqui: boleto liberado para quem já pagou em boleto; 1º vencimento de 7 dias, ou o prazo do último boleto quando foi de 10 dias ou mais. Prazo = dias entre o pedido e o vencimento.'],
    cond_pagamento: ['Pagamento e prazo', 'Marque o que a loja pode usar. Boleto: o 1º vence no prazo que você definir e os demais de 7 em 7 dias. Prazos fixos: escreva os vencimentos, como 30/60/90, e eles valem para qualquer valor de pedido, no lugar dos outros dois campos. Pix: com o desconto em branco, ele acompanha o último vencimento de boleto do pedido (2% com prazo de até 29 dias, 3% de 30 a 59, 4% de 60 a 89 e 5% com 90 ou mais; sem boleto, 2%). Um número digitado vale para qualquer prazo. "Pelo valor" segue a política: até R$ 1.000, 1 boleto; até R$ 3.000, 3; até R$ 6.000, 4; até R$ 9.000, 5; acima, 6.'],
    cond_preco: ['Preço', 'Sem preço fixo, vale a faixa de volume da política (R$ 9,90 a R$ 8,70 por unidade). Com preço fixo, ele vale em qualquer quantidade. O desconto entra por cima dos dois. Os quadros mostram o valor do pedido antes do desconto do Pix.'],
    cond_pedido: ['Pedido e frete', 'Frete pela política: a Bëlvor paga a partir de 2 caixas para SP e PR e de 4 para os demais. Coleta pela transportadora da loja é sempre por conta dela. No pedido, o admin ainda pode ajustar o frete.'],
    cad_bling: ['Cliente no Bling', 'Comparo o CNPJ/CPF informado com os clientes do Bling. Se já existe, você liga a conta a ele; se não, o cliente é criado no Bling só quando você aprovar.'],
    comprar_para: ['Pedido em nome de uma loja', 'Para administradores: escolha o cliente do Bling e monte o pedido como se fosse a loja. Valem as condições dela (faixa de preço, 1º pedido com caixa mista, boleto bloqueado se houver boleto vencido). A cobrança sai no nome da loja e o pedido entra no Bling com "feito por" e o seu e-mail.'],
    plano: ['Forma de pagamento', 'As formas, os prazos e os descontos são os liberados para a sua loja. Pix: o pedido segue quando o Pix cai. Cartão: pela página segura de pagamento. Boleto: valem os vencimentos mostrados no pedido. Pela política, o número de boletos depende do valor (até R$ 1.000: 1 boleto em 7 dias; até R$ 3.000: 3 boletos, 7/14/21 dias; até R$ 6.000: 4; até R$ 9.000: 5; acima: 6, sempre de 7 em 7 dias). Com boleto vencido em aberto, o boleto fica bloqueado até a quitação.'],
    frete: ['Frete', 'Pela política comercial, o frete é pago pela Bëlvor (CIF) a partir de 2 caixas master para SP e PR e de 4 caixas para os demais estados e DF. Abaixo disso é por conta da loja (FOB): enviamos pela Mandaê e o comercial informa o valor, ou a loja manda a própria transportadora buscar no CD. Em pedidos CIF a entrega é combinada com o comercial. O admin pode mudar CIF/FOB quando houver negociação.'],
    orcamento: ['Orçamento', 'Simulação do pedido para mostrar ou mandar ao ponto de venda. O PDF sai pela janela de impressão (Salvar como PDF). Nada é gravado no Bling nem no portal.'],
    orc_modo: ['Preço e condições', 'Seguir política comercial: preço pela quantidade de caixas, desconto no Pix pelo prazo do último boleto (2% com prazo de até 29 dias, 3% de 30 a 59, 4% de 60 a 89 e 5% com 90 ou mais), cartão em até 2x, boletos pelo valor do pedido e frete pelo mínimo de caixas; se você escolher um cliente do Bling, valem as condições da ficha dele. Dados manuais: você digita o que foi negociado, só para este orçamento. Para o cliente comprar pelo portal nessas condições, salve também na ficha dele, em Clientes.'],
    orc_dif: ['Diferença para a política', 'Total deste orçamento menos o total do mesmo pedido pela política comercial, ou pela ficha do cliente escolhido. Só você vê: não sai no PDF.'],
    revenda: ['Revenda', 'Preço de venda ao consumidor entre R$ 16,90 e R$ 23,90, conforme o ponto e o público. Ganho por unidade = preço de venda − preço de compra. Margem bruta = ganho ÷ preço de venda. Ganho no pedido = ganho por unidade × unidades do pedido. Antes de impostos, frete, perdas e despesas.'],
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
    (b.closest('dialog') || document.body).append(pop); pop.innerHTML = ''; pop.append(el('b', null, t), document.createTextNode(d));
    pop.hidden = false;
    const r = b.getBoundingClientRect();
    const fixo = !!b.closest('dialog'), sx = fixo ? 0 : scrollX, sy = fixo ? 0 : scrollY;
    pop.style.top = (sy + r.bottom + 6) + 'px';
    pop.style.left = Math.max(8, Math.min(sx + r.left - 10, sx + document.documentElement.clientWidth - 336)) + 'px';
  });
  const info = (chave) => { const b = el('button', 'info', 'ⓘ'); b.type = 'button'; b.dataset.info = chave; return b; };

  /* ---------- telas e login ---------- */
  const TELAS = ['tela-carregando', 'tela-login', 'tela-cadastro', 'tela-esqueci', 'tela-nova-senha', 'tela-sem-acesso', 'app'];
  const mostra = (id) => { TELAS.forEach((t) => { $('#' + t).hidden = t !== id; }); $('#porta').hidden = id === 'app'; };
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
  const NOME_PAG = { pix: 'Pix antecipado', cartao: 'Cartão de crédito', boleto: 'Boleto', boleto_7: 'Boleto 7 dias', boleto_14: 'Boleto 14 dias', boleto_30: 'Boleto 30 dias' };
  const nomePag = (p) => (NOME_PAG[p.plano] || p.plano) + (Number(p.parcelas) > 1 ? ` em ${p.parcelas}x` : '');
  const ehBoleto = (pl) => String(pl || '').startsWith('boleto');
  let eu = null, cond = {}, catalogo = [], qtd = {}, caixas = 1, pagamento = 'pix', parcCartao = 1;
  let envio = 'mandae_economico', freteAdmin = '';
  // admin compra em nome de uma loja escolhida (cliente do Bling); conta de loja compra para a própria loja
  let lojaAdmin = null;
  const podeComprar = () => !!(eu && (eu.pdv || lojaAdmin));
  const escolhidos = () => Object.values(qtd).reduce((s, q) => s + (q || 0), 0);
  const alvo = () => caixas * DISPLAYS_POR_MASTER;
  const primeiro = () => !!cond.mista;

  async function iniciar() {
    if (recuperando) return;
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { mostra('tela-login'); return; }
    iniciado = true;
    const r = await api('eu');
    if (r.error) { mostra('tela-login'); msg('#login-msg', traduz(r.error), 'erro'); return; }
    eu = r.data;
    if (!eu.pdv && !eu.admin) {
      // e-mail igual ao do Bling liga a loja na hora; senão, abre o cadastro para aprovação
      const c = await api('cadastro_meu');
      if (c.error) { mostra('tela-login'); msg('#login-msg', traduz(c.error), 'erro'); return; }
      if (!c.data.ligado) { telaCadastro(c.data); return; }
      const r2x = await api('eu'); if (r2x.error || !r2x.data.pdv) { telaCadastro({}); return; }
      eu = r2x.data;
    }
    cond = (eu.pdv && eu.pdv.condicoes) || {};
    $('#quem').hidden = false;
    $('#quem-nome').textContent = eu.pdv ? eu.pdv.nome : eu.email + ' · admin';
    ['admin', 'orcamento', 'clientes', 'cadastros'].forEach((a) => { document.querySelector(`[data-aba="${a}"]`).hidden = !eu.admin; });
    numerarMenu();
    $('#comprar-para').hidden = !(eu.admin && !eu.pdv);
    $('#primeiro-aviso').hidden = !primeiro();
    $('#sugestao').hidden = primeiro();
    mostra('app');
    abrirAba('pedido');
    if (eu.admin) { checarProblemas(); carregarClientes(); }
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
  const CAPITULOS = {
    pedido: ['Reposição', 'Fazer pedido', 'Escolha as caixas, monte os sabores e feche com a condição da sua loja.'],
    historico: ['Histórico', 'Meus pedidos', 'Pedidos do portal, pedidos registrados e notas fiscais.'],
    orcamento: ['Comercial', 'Orçamento', 'Simule o pedido no ponto de venda e gere o PDF.'],
    clientes: ['Condições', 'Clientes', 'Quem compra, como paga, em que prazo e a que preço.'],
    cadastros: ['Aprovação', 'Cadastros', 'Lojas novas que criaram conta e aguardam a sua liberação.'],
    admin: ['Operação', 'Administração', 'Pedidos do portal e contas de acesso.'],
  };
  const numeroAba = {};
  function numerarMenu() {
    [...document.querySelectorAll('#abas button')].filter((b) => !b.hidden).forEach((b, i) => { numeroAba[b.dataset.aba] = String(i + 1).padStart(3, '0'); b.querySelector('i').textContent = numeroAba[b.dataset.aba]; });
  }
  const menuAberto = (v) => { $('#app').classList.toggle('menu-aberto', v); $('#menu').setAttribute('aria-expanded', v); };
  $('#menu').addEventListener('click', () => menuAberto(!$('#app').classList.contains('menu-aberto')));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menuAberto(false); });
  document.querySelector('.palco').addEventListener('click', () => menuAberto(false));
  function abrirAba(nome) {
    menuAberto(false);
    const [olho, tit, txt] = CAPITULOS[nome];
    $('#cap-olho').textContent = olho; $('#cap-num').textContent = numeroAba[nome] || ''; $('#cap-tit').textContent = tit; $('#cap-txt').textContent = txt;
    if (nome === 'clientes' || nome === 'cadastros') carregarClientes();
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

  // cores dos sabores, do manual da marca: só identificam o sabor
  const SABOR = { 'DIS-BSC': '#F4831F', 'DIS-BMG': '#602D8F', 'DIS-CBU': '#D8238E', 'DIS-CCP': '#1099D6' };
  async function carregarCatalogo() {
    const r = await api('catalogo');
    const box = $('#produtos'); box.innerHTML = '';
    if (r.error) { box.append(el('p', 'msg erro', traduz(r.error))); return; }
    catalogo = r.data || [];
    const travado = primeiro() && catalogo.length === DISPLAYS_POR_MASTER;
    for (const p of catalogo) {
      const c = el('article', 'produto');
      const foto = el('div', 'foto moldura'); c.style.setProperty('--sabor', SABOR[p.codigo] || '#000');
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
    const c = P.calcular(caixas, cond, { forma: pagamento, parcelas: parcCartao });
    const linhas = catalogo.map((p) => ({ p, q: qtd[p.produto_id] || 0, preco: c.display })).filter((l) => l.q > 0);
    return { ...c, f: faixaDe(caixas), linhas, cheio: c.subtotal };
  }

  function desenharFaixas(f) {
    const box = $('#faixas'); box.innerHTML = '';
    const dica = $('#faixa-dica');
    if (cond.preco_unidade) { dica.textContent = `Sua loja tem preço negociado: ${brl(P.precoUnidade(caixas, cond))} por unidade, em qualquer quantidade.`; return; }
    for (const x of FAIXAS) box.append(el('span', x === f ? 'atual' : '', `${x.max ? `${x.min}–${x.max}` : `${x.min}+`} cx · ${brl(P.precoUnidade(x.min, cond))}/un`));
    const prox = FAIXAS.find((x) => x.min > caixas);
    dica.textContent = (Number(cond.desconto_pct) ? `Preços já com o seu desconto de ${pctTxt(cond.desconto_pct)}. ` : '') + (prox
      ? `Com ${prox.min} caixas o preço cai para ${brl(P.precoUnidade(prox.min, cond))} por unidade (${brl(P.precoDisplay(prox.min, cond) * 4)} a caixa).`
      : 'Você está na melhor faixa de preço.');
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
    const fs = P.formas(cond), semLoja = !podeComprar();
    if (!fs[pagamento].ok) pagamento = ['pix', 'cartao', 'boleto'].find((x) => fs[x].ok) || 'pix';
    const px = P.calcular(caixas, cond, { forma: 'pix' }), bo = P.calcular(caixas, cond, { forma: 'boleto' });
    box.append(opcao('pix', `Pix antecipado${px.desconto ? ` · ${pctTxt(px.pix_pct)} de desconto` : ''}`, fs.pix.ok ? `QR code na hora. O pedido segue quando o Pix cai.${px.desconto ? ` Economia de ${brl(px.desconto)}.` : ''}` : fs.pix.motivo, fs.pix.ok ? brl(px.total) : null, fs.pix.ok));
    parcCartao = Math.min(parcCartao, fs.cartao.max);
    const parc = el('div', 'parc');
    if (fs.cartao.ok) for (let n = 1; n <= fs.cartao.max; n++) {
      const b = el('button', parcCartao === n ? 'on' : '', `${n}x ${brl(c.cheio / n)}`); b.type = 'button';
      b.onclick = (ev) => { ev.preventDefault(); parcCartao = n; pagamento = 'cartao'; desenharCarrinho(); };
      parc.append(b);
    }
    box.append(opcao('cartao', 'Cartão de crédito', fs.cartao.ok ? `Em até ${fs.cartao.max}x, na página segura de pagamento.` : fs.cartao.motivo, null, fs.cartao.ok, parc));
    const det = fs.boleto.ok
      ? `${bo.parcelas === 1 ? '1 boleto' : `${bo.parcelas} boletos de ${brl(bo.valores[0])}`}, vencendo em ${bo.dias.join(' / ')} dias. O pedido segue na hora.` + (semLoja ? ' Depende das condições da loja escolhida.' : '')
      : fs.boleto.motivo;
    box.append(opcao('boleto', `Boleto${fs.boleto.ok ? ` · ${bo.parcelas}x` : ''}`, det, fs.boleto.ok ? brl(c.cheio) : null, fs.boleto.ok));
  }

  function desenharCarrinho() {
    const c = calcular();
    desenharFaixas(c.f);
    document.querySelectorAll('[data-preco-display]').forEach((s) => { s.textContent = brl(c.display); });
    document.querySelectorAll('[data-preco-un]').forEach((s) => { s.textContent = `${brl(c.un)} por unidade`; });
    $('#master-preco').textContent = `${brl(c.caixa)} por caixa master`;

    const box = $('#carrinho-linhas'); box.innerHTML = '';
    let n = 0;
    const cab = el('div', 'cl');
    cab.append(el('strong', null, `${caixas} caixa${caixas > 1 ? 's' : ''} master`), el('span', null, `${alvo()} displays · ${brl(c.un)}/un`));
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
    if (c2.desconto) linha(`Desconto Pix (${pctTxt(c2.pix_pct)})`, '− ' + brl(c2.desconto));
    if (pagamento === 'cartao' && parcCartao > 1) linha('No cartão', `${parcCartao}x de ${brl(c2.total / parcCartao)}`);
    if (pagamento === 'boleto') c2.valores.forEach((v, k) => linha(`Boleto ${k + 1} · ${c2.dias[k]} dias`, brl(v)));
    $('#carrinho-total').textContent = brl(c2.total);

    desenharEnvios($('#envios'), envio, (v) => { envio = v; desenharCarrinho(); });
    $('#frete-admin').hidden = !(eu && eu.admin);
    const frete = $('#frete-nota'); frete.innerHTML = '';
    frete.append(textoFrete(envio, freteEhCIF(envio, caixas, cond.uf, freteAdmin, cond), caixas, cond.uf, !!freteAdmin), ' ', info('frete'));

    const minimo = Number(cond.minimo_caixas) || 1;
    if (caixas < minimo) box.append(el('p', 'nota', `O pedido mínimo desta loja é de ${minimo} caixas master.`));
    if (cond.situacao === 'bloqueado') box.append(el('p', 'msg erro', 'Os pedidos desta loja estão bloqueados. Fale com o comercial da Bëlvor.'));
    $('#finalizar').disabled = n !== alvo() || !podeComprar() || caixas < minimo || cond.situacao === 'bloqueado';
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
    const pagTxt = pagamento === 'pix' ? 'Pix antecipado' : pagamento === 'cartao' ? `cartão em ${parcCartao}x` : `boleto em ${c.parcelas}x`;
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

  /* ---------- clientes e condições (admin) ---------- */
  const F = $('#ficha');
  let cli = null, cliFiltro = 'todos';
  const CLI_FILTROS = [
    ['todos', 'Todos', () => true], ['revisar', 'Para revisar', (k) => k.situacao === 'revisar'],
    ['sem_boleto', 'Boleto bloqueado', (k) => !k.condicoes.boleto_ok], ['especial', 'Condição especial', (k) => especial(k).length > 0],
    ['sem_acesso', 'Sem acesso criado', (k) => !k.acessos.length], ['sem_email', 'Sem e-mail', (k) => !k.email_bling && !k.acessos.length],
  ];
  const formaTxt = (h) => !h ? 'Sem pedidos' : [h.boletos && `${h.boletos} em boleto`, h.avista && `${h.avista} à vista`, h.cartao && `${h.cartao} em cartão`, h.sem_forma && `${h.sem_forma} sem forma no Bling`].filter(Boolean).join(', ');
  function especial(k) {
    const o = [];
    if (k.preco_unidade) o.push(`${brl(k.preco_unidade)}/un`);
    if (Number(k.desconto_pct)) o.push(`-${pctTxt(k.desconto_pct)}`);
    if (k.pix_desconto != null) o.push(`Pix -${pctTxt(k.pix_desconto)}`);
    if ((k.boleto_dias || []).length) o.push(`Boleto ${k.boleto_dias.join('/')} dias`);
    else if (Number(k.boleto_primeiro_dias) !== 7 || k.boleto_parcelas) o.push(`Boleto ${k.boleto_parcelas ? k.boleto_parcelas + 'x, ' : ''}1º em ${k.boleto_primeiro_dias} dias`);
    if (Number(k.cartao_parcelas) !== 2) o.push(`Cartão ${k.cartao_parcelas}x`);
    if (k.frete !== 'politica') o.push(`Frete ${k.frete}`);
    if (Number(k.minimo_caixas) > 1) o.push(`Mín. ${k.minimo_caixas} caixas`);
    return o;
  }
  const badge = (aba, n) => { document.querySelector(`[data-aba="${aba}"] b`).textContent = n || ''; };
  async function carregarClientes() {
    const r = await api('admin_clientes');
    if (r.error) { $('#tab-cli').innerHTML = ''; $('#tab-cli').append(el('caption', 'msg erro', traduz(r.error))); return; }
    cli = r.data;
    badge('clientes', cli.clientes.filter((k) => k.situacao === 'revisar').length);
    badge('cadastros', cli.cadastros.filter((c) => c.situacao === 'pendente').length);
    desenharClientes(); desenharCadastros();
  }
  const celula = (cls, ...x) => { const t = el('td', cls); t.append(...x.filter((v) => v != null)); return t; };
  function desenharClientes() {
    const bf = $('#cli-filtros'); bf.innerHTML = '';
    for (const [id, nome, f] of CLI_FILTROS) {
      const b = el('button', cliFiltro === id ? 'on' : '', `${nome} (${cli.clientes.filter(f).length})`); b.type = 'button';
      b.onclick = () => { cliFiltro = id; desenharClientes(); }; bf.append(b);
    }
    const q = $('#cli-busca').value.trim().toLowerCase(), f = CLI_FILTROS.find((x) => x[0] === cliFiltro)[2];
    const lista = cli.clientes.filter(f).filter((k) => !q || [k.nome, k.documento, String(k.documento || '').replace(/\D/g, ''), k.municipio].join(' ').toLowerCase().includes(q));
    const t = $('#tab-cli'); t.innerHTML = '';
    cab(t, [['Cliente'], ['Compras', true, 'cli_compras'], ['Último pedido'], ['Pode pagar com', false, 'cli_formas'], ['Condição especial', false, 'cli_especial'], ['Acesso ao portal', false, 'cli_acesso']]);
    const b = el('tbody');
    for (const k of lista) {
      const tr = el('tr', 'abre'), h = k.historico, c = k.condicoes;
      const nome = el('button', 'link', k.nome || '#' + k.contato_id); nome.type = 'button'; nome.style.textAlign = 'left';
      const formas = [k.pix && 'Pix', k.cartao && 'Cartão', c.boleto_ok && 'Boleto'].filter(Boolean).map((x) => st(x, 'ok'));
      if (!c.boleto_ok) formas.push(st(c.vencidos_qtd > 0 && k.boleto ? `Boleto vencido: ${brl(c.vencidos_valor)}` : 'Sem boleto', 'ruim'));
      const ac = k.acessos.length ? k.acessos.map((a) => el('small', null, a.email + (a.ultimo_acesso ? '' : ' (nunca entrou)')))
        : [el('small', null, k.email_bling ? `Reconhecido pelo e-mail ${k.email_bling}` : 'Sem e-mail no Bling')];
      tr.append(celula('', k.situacao === 'ativo' ? null : st(k.situacao === 'revisar' ? 'Revisar' : 'Bloqueado', 'alerta'), nome, el('small', null, [k.documento, [k.municipio, k.uf].filter(Boolean).join('/')].filter(Boolean).join(' · '))),
        celula('num', h ? brl(h.total) : '—', h ? el('small', null, `${h.pedidos} pedido${h.pedidos > 1 ? 's' : ''}`) : null), celula('', h ? data(h.ultimo) : '—'),
        celula('', ...formas), celula('', especial(k).join(' · ') || 'Tabela'), celula('', ...ac));
      tr.onclick = () => abrirFicha(k); b.append(tr);
    }
    if (!lista.length) { const tr = el('tr'), td = el('td', 'vazio', 'Nenhum cliente neste filtro.'); td.colSpan = 6; tr.append(td); b.append(tr); }
    t.append(b);
  }
  $('#cli-busca').addEventListener('input', () => { if (cli) desenharClientes(); });

  let cliT = null;
  $('#cli-novo').addEventListener('input', () => {
    clearTimeout(cliT);
    cliT = setTimeout(async () => {
      const q = $('#cli-novo').value.trim(), box = $('#cli-sugestoes'); box.innerHTML = '';
      if (q.length < 3) return;
      const r = await api('admin_buscar', { q });
      for (const c of r.data || []) {
        const b = el('button'); b.type = 'button';
        b.append(c.nome + ' ', el('small', null, [c.documento, [c.municipio, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')));
        b.onclick = async () => {
          box.innerHTML = ''; $('#cli-novo').value = '';
          let k = cli.clientes.find((x) => x.contato_id === c.contato_id);
          if (!k) { const s = await api('admin_cliente_salvar', { contato_id: c.contato_id }); if (s.error) { alert(traduz(s.error)); return; } await carregarClientes(); k = cli.clientes.find((x) => x.contato_id === c.contato_id); }
          if (k) abrirFicha(k);
        };
        box.append(b);
      }
      if (!(r.data || []).length) box.append(el('button', null, 'Nenhum cliente encontrado no Bling'));
    }, 250);
  });

  function desenharCadastros() {
    const t = $('#tab-cad'); t.innerHTML = '';
    cab(t, [['Loja'], ['Quem compra'], ['Enviado em'], ['No Bling', false, 'cad_bling'], ['Situação']]);
    const b = el('tbody');
    for (const c of cli.cadastros) {
      const tr = el('tr', 'abre'), nome = el('button', 'link', c.fantasia || c.razao); nome.type = 'button';
      tr.append(celula('', nome, el('small', null, `${c.documento} · ${c.municipio}/${c.uf}`)), celula('', c.responsavel, el('small', null, `${c.email} · ${c.telefone}`)), celula('', data(c.criado_em)),
        celula('', c.no_bling ? `Já existe: ${c.no_bling.map((x) => x.nome).join(', ')}` : 'Cliente novo'), celula('', c.situacao === 'pendente' ? st('Aguardando você', 'alerta') : c.situacao === 'aprovado' ? st('Aprovado', 'ok') : st('Recusado', 'ruim')));
      tr.onclick = () => abrirCadastro(c); b.append(tr);
    }
    if (!cli.cadastros.length) { const tr = el('tr'), td = el('td', 'vazio', 'Nenhum cadastro recebido. Quando uma loja nova criar conta, ela aparece aqui para você aprovar.'); td.colSpan = 5; tr.append(td); b.append(tr); }
    t.append(b);
  }

  /* ficha: topo + corpo + pé fixo */
  function montarFicha(olho, titulo, sub) {
    F.innerHTML = '';
    const topo = el('div', 'ficha-topo'), x = el('button', 'link', 'Fechar'); x.type = 'button'; x.onclick = () => F.close();
    const h = el('h2', null, titulo); h.id = 'ficha-nome';
    topo.append(x, el('span', 'olho', olho), h, el('span', 'nota', sub));
    const corpo = el('div', 'ficha-corpo'), pe = el('div', 'ficha-pe'); F.append(topo, corpo, pe);
    if (!F.open) F.showModal(); F.scrollTop = 0;
    return { corpo, pe };
  }
  const h3 = (txt, inf) => { const h = el('h3', null, txt + ' '); if (inf) h.append(info(inf)); return h; };
  const campo = (rot, inp) => { const l = el('label', null, rot); l.append(inp); return l; };
  function entrada(tipo, valor, at) { const i = el('input'); i.type = tipo; if (tipo === 'checkbox') i.checked = !!valor; else i.value = valor ?? ''; Object.assign(i, at || {}); return i; }
  function escolha(valor, ops) { const s = el('select'); ops.forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s.append(o); }); s.value = String(valor ?? ''); return s; }

  // editor de condições: usado na ficha do cliente e na aprovação do cadastro
  function editorCondicoes(corpo, k) {
    const i = {
      pix: entrada('checkbox', k.pix), pix_desconto: entrada('number', k.pix_desconto, { min: 0, max: 30, step: 0.5, placeholder: 'Pelo prazo' }),
      cartao: entrada('checkbox', k.cartao), cartao_parcelas: escolha(k.cartao_parcelas, Array.from({ length: 12 }, (_, n) => [n + 1, `${n + 1}x`])),
      boleto: entrada('checkbox', k.boleto), boleto_primeiro_dias: entrada('number', k.boleto_primeiro_dias, { min: 1, max: 90 }),
      boleto_parcelas: escolha(k.boleto_parcelas, [['', 'Pelo valor'], ...Array.from({ length: 12 }, (_, n) => [n + 1, `${n + 1} boleto${n ? 's' : ''}`])]),
      boleto_dias: entrada('text', (k.boleto_dias || []).join('/'), { placeholder: 'Ex.: 30/60/90', maxLength: 60 }),
      bloquear_vencido: entrada('checkbox', k.bloquear_vencido),
      preco_unidade: entrada('number', k.preco_unidade, { min: 0.01, max: 99, step: 0.01, placeholder: 'Tabela' }), desconto_pct: entrada('number', k.desconto_pct, { min: 0, max: 60, step: 0.5 }),
      frete: escolha(k.frete, [['politica', 'Pela política'], ['CIF', 'Bëlvor paga sempre'], ['FOB', 'Loja paga sempre']]),
      minimo_caixas: entrada('number', k.minimo_caixas, { min: 1, max: 50 }), primeira_mista: entrada('checkbox', k.primeira_mista),
    };
    const regra = (marca, nome, ...det) => {
      const d = el('div', 'regra'), l = el('label'); l.append(marca, nome); const dd = el('div', 'det'); dd.append(...det); d.append(l, dd);
      const pinta = () => d.classList.toggle('off', !marca.checked); marca.addEventListener('change', pinta); pinta(); return d;
    };
    corpo.append(h3('Pagamento e prazo', 'cond_pagamento'),
      regra(i.pix, 'Pix', campo('Desconto fixo (%)', i.pix_desconto)), regra(i.cartao, 'Cartão', campo('Parcelas até', i.cartao_parcelas)),
      regra(i.boleto, 'Boleto', campo('1º vencimento (dias)', i.boleto_primeiro_dias), campo('Nº de boletos', i.boleto_parcelas), campo('Ou prazos fixos (dias)', i.boleto_dias)));
    const venc = el('label', null); venc.style.cssText = 'display:flex;gap:10px;align-items:center;margin-top:14px;color:#000'; venc.append(i.bloquear_vencido, 'Bloquear boleto enquanto houver boleto vencido em aberto');
    corpo.append(venc, h3('Preço', 'cond_preco'));
    const cp = el('div', 'campos'), p1 = campo('Preço fixo por unidade (R$)', i.preco_unidade), p2 = campo('Desconto sobre o preço (%)', i.desconto_pct); p1.className = p2.className = 'c3'; cp.append(p1, p2);
    const previa = el('div', 'previa'); corpo.append(cp, previa, h3('Pedido e frete', 'cond_pedido'));
    const ce = el('div', 'campos'), e1 = campo('Frete por conta', i.frete), e2 = campo('Pedido mínimo (caixas master)', i.minimo_caixas); e1.className = e2.className = 'c3'; ce.append(e1, e2);
    const mi = el('label', null); mi.style.cssText = 'display:flex;gap:10px;align-items:center;color:#000'; mi.append(i.primeira_mista, 'Primeiro pedido com 1 display de cada sabor'); corpo.append(ce, mi);
    const ler = () => Object.fromEntries(Object.entries(i).map(([n, x]) => [n, x.type === 'checkbox' ? x.checked : x.value === '' ? (['preco_unidade', 'boleto_parcelas', 'pix_desconto'].includes(n) ? '' : n === 'boleto_dias' ? [] : undefined) : n === 'boleto_dias' ? P.lerDias(x.value) || [] : ['frete'].includes(n) ? x.value : Number(x.value)]));
    const pintar = () => {
      const v = ler(), cd = { preco_unidade: v.preco_unidade || null, desconto_pct: v.desconto_pct || 0, pix_desconto: v.pix_desconto, boleto_ok: v.boleto, boleto_primeiro_dias: v.boleto_primeiro_dias || 7, boleto_parcelas: v.boleto_parcelas || null, boleto_dias: v.boleto_dias };
      i.boleto_dias.setCustomValidity(P.lerDias(i.boleto_dias.value) ? '' : 'Escreva os dias em ordem crescente, por exemplo 30/60/90.');
      i.boleto_primeiro_dias.disabled = i.boleto_parcelas.disabled = !!i.boleto_dias.value.trim();
      previa.innerHTML = '';
      for (const n of [1, 4, 7, 10]) { const c = P.calcular(n, cd, { forma: 'boleto' }), d = el('div', null, `${n} caixa${n > 1 ? 's' : ''}`); d.append(el('b', null, brl(c.subtotal)), `${brl(c.un)}/un · ${c.parcelas} boleto${c.parcelas > 1 ? 's' : ''}: ${c.dias.join('/')} dias${v.pix ? ` · Pix -${pctTxt(c.pix_pct)}` : ''}`); previa.append(d); }
    };
    Object.values(i).forEach((x) => x.addEventListener('input', pintar)); pintar();
    return { ler, valido: () => { const r = Object.values(i).find((x) => !x.checkValidity()); if (r) r.reportValidity(); return !r; } };
  }
  const listaDados = (pares) => { const dl = el('dl', 'dados'); pares.filter(([, v]) => v).forEach(([a, b]) => { const d = el('div'); d.append(el('dt', null, a), el('dd', null, b)); dl.append(d); }); return dl; };

  function abrirFicha(k) {
    const { corpo, pe } = montarFicha('Cliente', k.nome || '#' + k.contato_id, [k.documento, [k.municipio, k.uf].filter(Boolean).join('/')].filter(Boolean).join(' · '));
    const h = k.historico, c = k.condicoes;
    corpo.append(h3('O que os pedidos mostram', 'cli_historico'), h ? listaDados([
      ['Compras', `${brl(h.total)} em ${h.pedidos} pedido${h.pedidos > 1 ? 's' : ''}`], ['Período', `${data(h.primeiro)} a ${data(h.ultimo)}`], ['Como pagou', formaTxt(h)],
      ['Prazos dos boletos', (h.prazos || []).map((d) => `${d} dias`).join(', ')], ['Preço por unidade', (h.precos_un || []).map(brl).join(', ')], ['Descontos dados', Number(h.descontos) ? brl(h.descontos) : ''],
      ['Boletos vencidos em aberto', c.vencidos_qtd > 0 ? `${c.vencidos_qtd}, somando ${brl(c.vencidos_valor)}` : 'Nenhum']]) : el('p', 'nota', 'Ainda não há pedido de loja deste cliente no Bling.'));
    const sit = escolha(k.situacao, [['ativo', 'Ativo: pode comprar'], ['revisar', 'Em revisão: não é reconhecido sozinho'], ['bloqueado', 'Bloqueado: não faz pedidos']]);
    corpo.append(h3('Situação'), campo('Situação no portal', sit));
    const ed = editorCondicoes(corpo, k);
    const obs = el('textarea'); obs.rows = 2; obs.maxLength = 500; obs.value = k.observacao || ''; corpo.append(h3('Anotação interna'), campo('Só a equipe vê', obs));

    corpo.append(h3('Acessos ao portal', 'cli_acesso'));
    if (k.email_bling) corpo.append(el('p', 'nota', `E-mail no Bling: ${k.email_bling}. Quem criar conta com ele é ligado a esta loja automaticamente.`));
    const recarrega = async () => { await carregarClientes(); const n = cli.clientes.find((x) => x.contato_id === k.contato_id); if (n) abrirFicha(n); };
    for (const a of k.acessos) {
      const l = el('label'); l.style.cssText = 'display:flex;gap:10px;align-items:center;color:#000'; const m = entrada('checkbox', a.ativo);
      m.onchange = async () => { const x = await api('admin_salvar', { email: a.email, contato_id: k.contato_id, ativo: m.checked }); if (x.error) { alert(traduz(x.error)); m.checked = !m.checked; } };
      l.append(m, `${a.email} · ${a.ultimo_acesso ? 'entrou em ' + data(a.ultimo_acesso) : 'nunca entrou'}`); corpo.append(l);
    }
    const em = entrada('email', '', { placeholder: 'pessoa@loja.com.br' }), add = el('button', 'botao sec', 'Liberar e-mail'); add.type = 'button';
    add.onclick = async () => { if (!em.value || !em.checkValidity()) { em.reportValidity(); return; } const x = await api('admin_salvar', { email: em.value, contato_id: k.contato_id, ativo: true }); if (x.error) alert(traduz(x.error)); else recarrega(); };
    corpo.append(campo('Liberar outro e-mail para esta loja', em), add);
    const vp = el('button', 'botao sec', 'Ver pedidos'); vp.type = 'button'; vp.onclick = () => { F.close(); histContato = { id: k.contato_id, nome: k.nome }; abrirAba('historico'); };

    const salvar = el('button', 'botao', 'Salvar condições'), m = el('p', 'msg'); salvar.type = 'button'; m.setAttribute('role', 'status');
    salvar.onclick = async () => {
      if (!ed.valido()) return;
      salvar.disabled = true; m.textContent = 'Salvando…'; m.className = 'msg';
      const r = await api('admin_cliente_salvar', { contato_id: k.contato_id, situacao: sit.value, observacao: obs.value, ...ed.ler() });
      salvar.disabled = false;
      if (r.error) { m.textContent = traduz(r.error); m.className = 'msg erro'; return; }
      m.textContent = 'Condições salvas. Já valem no próximo pedido.'; m.className = 'msg ok'; carregarClientes();
    };
    pe.append(salvar, vp, m);
  }

  const CONDICAO_PADRAO = { pix: true, pix_desconto: null, cartao: true, cartao_parcelas: 2, boleto: false, boleto_primeiro_dias: 7, boleto_parcelas: null, boleto_dias: null, bloquear_vencido: true, preco_unidade: null, desconto_pct: 0, frete: 'politica', minimo_caixas: 1, primeira_mista: true };
  function abrirCadastro(c) {
    const { corpo, pe } = montarFicha('Cadastro recebido', c.fantasia || c.razao, `Enviado em ${data(c.criado_em)}`);
    corpo.append(h3('Dados da loja'), listaDados([['Razão social ou nome', c.razao], ['CNPJ ou CPF', c.documento], ['Inscrição estadual', c.ie || 'Não informada'], ['Quem compra', c.responsavel], ['E-mail da conta', c.email], ['WhatsApp', c.telefone],
      ['Endereço', `${c.endereco}, ${c.numero}${c.complemento ? ' · ' + c.complemento : ''}, ${c.bairro}, ${c.municipio}/${c.uf}, CEP ${c.cep}`], ['Mensagem', c.mensagem]]));
    if (c.situacao !== 'pendente') { corpo.append(el('p', 'aviso', `${c.situacao === 'aprovado' ? 'Aprovado' : 'Recusado'} por ${c.decidido_por} em ${data(c.decidido_em)}${c.motivo ? ': ' + c.motivo : ''}.`)); return; }
    corpo.append(h3('Cliente no Bling', 'cad_bling'));
    const ex = c.no_bling || []; let destino = ex.length ? String(ex[0].contato_id) : '';
    if (ex.length) {
      const s = escolha(destino, ex.map((x) => [x.contato_id, `Ligar a ${x.nome} (${[x.municipio, x.uf].filter(Boolean).join('/')})`])); s.onchange = () => { destino = s.value; };
      corpo.append(el('p', 'nota', `Este CNPJ/CPF já é cliente, mas o e-mail da conta é diferente do cadastro${ex[0].email_bling ? ` (${ex[0].email_bling})` : ''}. Confirme com a loja antes de aprovar.`), campo('Ao aprovar', s));
    } else corpo.append(el('p', 'nota', 'CNPJ/CPF novo. Ao aprovar, o portal cria o cliente no Bling com os dados acima.'));
    const atual = ex.length && cli.clientes.find((x) => String(x.contato_id) === destino);
    const ed = editorCondicoes(corpo, atual || CONDICAO_PADRAO);
    const ok = el('button', 'botao', 'Aprovar e liberar'), nao = el('button', 'botao sec', 'Recusar'), m = el('p', 'msg'); ok.type = nao.type = 'button'; m.setAttribute('role', 'status');
    ok.onclick = async () => {
      if (!ed.valido()) return;
      ok.disabled = nao.disabled = true; m.textContent = destino ? 'Aprovando…' : 'Criando o cliente no Bling…'; m.className = 'msg';
      const r = await api('admin_aprovar', { id: c.id, contato_id: destino ? Number(destino) : undefined, condicoes: ed.ler() });
      ok.disabled = nao.disabled = false;
      if (r.error) { m.textContent = traduz(r.error); m.className = 'msg erro'; return; }
      F.close(); carregarClientes();
    };
    nao.onclick = async () => {
      const motivo = prompt('Motivo da recusa (a loja vê este texto):'); if (motivo === null) return;
      const r = await api('admin_recusar', { id: c.id, motivo }); if (r.error) { m.textContent = traduz(r.error); m.className = 'msg erro'; return; }
      F.close(); carregarClientes();
    };
    pe.append(ok, nao, m);
  }

  /* ---------- cadastro da loja (conta ainda sem liberação) ---------- */
  const FL = $('#form-loja');
  function telaCadastro(c) {
    mostra('tela-sem-acesso');
    const pend = c.situacao === 'pendente';
    $('#sa-pendente').hidden = !pend; FL.hidden = pend;
    if (c.situacao === 'recusado') msg('#fl-msg', `Cadastro não aprovado${c.motivo ? ': ' + c.motivo : ''}. Corrija e envie de novo, ou fale com o comercial da Bëlvor.`, 'erro');
    if (c.dados) for (const i of FL.elements) if (i.name && c.dados[i.name] != null) i.value = c.dados[i.name];
  }
  $('#sa-corrigir').addEventListener('click', () => { $('#sa-pendente').hidden = true; FL.hidden = false; });
  FL.elements.cep.addEventListener('change', async () => {
    const cep = FL.elements.cep.value.replace(/\D/g, ''); if (cep.length !== 8) return;
    try {
      const j = await (await fetch(`https://viacep.com.br/ws/${cep}/json/`)).json(); if (j.erro) return;
      for (const [a, b] of [['endereco', 'logradouro'], ['bairro', 'bairro'], ['municipio', 'localidade'], ['uf', 'uf']]) if (j[b]) FL.elements[a].value = j[b];
      FL.elements.numero.focus();
    } catch (e) { /* sem CEP automático: a pessoa digita */ }
  });
  FL.addEventListener('submit', async (ev) => {
    ev.preventDefault(); msg('#fl-msg', 'Enviando…');
    const r = await api('cadastro_enviar', Object.fromEntries(new FormData(FL)));
    if (r.error) { msg('#fl-msg', traduz(r.error), 'erro'); return; }
    msg('#fl-msg', ''); telaCadastro({ situacao: 'pendente' }); scrollTo(0, 0);
  });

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
    badge('admin', lista.length);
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
    const tp = $('#tab-admin-pedidos'); tp.innerHTML = '';
    if (r.error) { tp.append(el('caption', 'msg erro', traduz(r.error))); return; }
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
          const b = el('button', 'botao sec', 'Abrir clientes'); b.type = 'button';
          b.onclick = () => { abrirAba('clientes'); };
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

    cab(tp, [['Pedido'], ['Data'], ['Loja'], ['Total', true], ['Pagamento'], ['Situação', false, 'situacao_portal'], ['Nº Bling'], ['Erro'], ['']]);
    const body = el('tbody');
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

  }


  /* ---------- orçamento (admin): simulação do pedido + PDF para o ponto de venda ---------- */
  const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];
  const PRECOS_VENDA = [16.9, 17.9, 18.9, 19.9, 20.9, 21.9, 22.9, 23.9];
  const orc = { iniciado: false, modo: 'politica', mexido: false, prods: [], qtd: {}, caixas: 1, envio: 'mandae_economico', loja: null };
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
    Object.entries(ENVIOS).forEach(([v, [nome]]) => { const o = el('option', null, nome); o.value = v; $('#orc-envio').append(o); });
    for (let k = 0; k <= 12; k++) { const o = el('option', null, k === 0 ? 'Sem cartão' : k === 1 ? 'À vista' : `${k}x`); o.value = k; CM.cartao.append(o); }
    const r = await api('catalogo');
    orc.prods = r.data || [];
    orcMisto();
    orcDesenhar();
  }

  function orcMisto() {
    orc.qtd = {};
    orc.prods.forEach((p, i) => { orc.qtd[p.produto_id] = Math.floor(orcAlvo() / orc.prods.length) + (i < orcAlvo() % orc.prods.length ? 1 : 0); });
  }

  // dois modos: 'politica' (política comercial + condições da ficha do cliente) e 'manual' (negociação digitada)
  const FM = $('#orc-manual'), CM = FM.elements;
  const lerDias = P.lerDias;
  function orcErroManual() {
    if (orc.modo !== 'manual') return '';
    if (!CM.un.value || !CM.un.checkValidity()) return 'Informe o preço por unidade.';
    if (!CM.pix.value || !CM.pix.checkValidity()) return 'O desconto do Pix vai de 0 a 60%.';
    if (!lerDias(CM.dias.value)) return 'Escreva os vencimentos em dias, em ordem crescente. Exemplo: 30/60/90.';
    return '';
  }
  function orcMudaModo(modo) {
    if (modo === 'manual' && !orc.mexido) { // começa com os números da política, para só ajustar o que mudou
      const c = orcCalcular();
      CM.un.value = c.un.toFixed(2); CM.pix.value = c.fs.pix.ok ? c.pixPct : 0; CM.cartao.value = c.fs.cartao.ok ? c.fs.cartao.max : 0;
      CM.dias.value = c.boletos.map((b) => b.dias).join('/');
    }
    if (modo === 'manual' && !$('#orc-frete').value) $('#orc-frete').value = orcCalcular().cif ? 'CIF' : 'FOB';
    if (modo === 'politica') $('#orc-frete').value = '';
    $('#orc-frete').options[0].hidden = $('#orc-frete').options[0].disabled = modo === 'manual';
    orc.modo = modo; orcDesenhar();
  }

  function orcCalcular() {
    const manual = orc.modo === 'manual', dias = manual ? lerDias(CM.dias.value) || [] : null;
    const cd = manual ? { preco_unidade: Number(CM.un.value) || null, pix_desconto: Number(CM.pix.value) || 0, cartao_ok: CM.cartao.value !== '0', cartao_parcelas: Number(CM.cartao.value) || 1, boleto_ok: dias.length > 0, frete: 'politica' } : orcCond();
    const fs = P.formas(cd);
    const px = P.calcular(orc.caixas, cd, { forma: 'pix' }), total = px.subtotal;
    const bo = P.calcular(orc.caixas, cd, { forma: 'boleto' });
    const ds = manual ? dias : fs.boleto.ok ? bo.dias : [];
    const boletos = (ds.length ? P.dividir(total, ds.length) : []).map((v, k) => ({ dias: ds[k], valor: v }));
    const cif = freteEhCIF(orc.envio, orc.caixas, orcUF(), $('#orc-frete').value, cd);
    return { un: px.un, display: px.display, caixa: px.caixa, unidades: px.unidades, total, pix: px.total, pixPct: px.pix_pct, fs, boletos, cif, pv: Number($('#orc-pv').value) };
  }
  // "3x de R$ 100,00"; se a última parcela tiver centavos a mais, mostra as duas contas
  function parcelasTxt(vs) {
    const n = vs.length, u = vs[n - 1];
    if (n === 1) return brl(u);
    return vs[0] === u ? `${n}x de ${brl(u)}` : `${n - 1}x de ${brl(vs[0])} + 1x de ${brl(u)}`;
  }
  const boletoRot = (c) => `Boleto em ${c.boletos.map((b) => b.dias).join('/')} dias`;
  const cartaoTxt = (c) => parcelasTxt(P.dividir(c.total, c.fs.cartao.max));

  function orcDesenhar() {
    $('#orc-caixas').value = orc.caixas;
    const c = orcCalcular(), manual = orc.modo === 'manual', cond = orcCond();
    document.querySelectorAll('[data-modo]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.modo === orc.modo));
    FM.hidden = !manual;
    $('#orc-modo-txt').textContent = manual ? 'Digite o que foi negociado. Vale só para este orçamento.'
      : `${brl(c.un)} por unidade. ${orc.loja ? 'Usa as condições da ficha deste cliente.' : 'Preço e prazos pelo tamanho do pedido.'}`;
    // sabores
    const box = $('#orc-sabores'); box.innerHTML = '';
    for (const p of orc.prods) {
      const linha = el('div', 'orc-sabor');
      if (p.imagem_url) { const im = el('img'); im.src = p.imagem_url; im.alt = ''; linha.append(im); }
      const inp = el('input'); inp.type = 'number'; inp.min = 0; inp.max = 2000; inp.value = orc.qtd[p.produto_id] || 0;
      inp.setAttribute('aria-label', 'Displays de ' + p.nome);
      inp.onchange = () => { orc.qtd[p.produto_id] = Math.max(0, Math.floor(Number(inp.value) || 0)); orcDesenhar(); };
      linha.append(el('span', null, p.nome), inp);
      box.append(linha);
    }
    const n = orcEscolhidos();
    const ct = $('#orc-contador'); ct.textContent = `${n} de ${orcAlvo()} displays`; ct.classList.toggle('ok', n === orcAlvo());
    $('#orc-pv-txt').textContent = `${brl(c.pv)} por unidade · ganho de ${brl(c.pv - c.un)} por unidade · margem bruta ${pct((c.pv - c.un) / c.pv)}`;
    // resumo lateral
    const erro = orcErroManual() || (n === orcAlvo() ? '' : `Os sabores somam ${n} displays; ${orc.caixas} caixa(s) levam ${orcAlvo()}.`);
    const res = $('#orc-resumo'); res.innerHTML = '';
    const linha = (a, b) => { const d = el('div', 'cl'); d.append(el('span', null, a), el('span', null, b)); res.append(d); };
    if (!orcErroManual()) {
      linha(`${orc.caixas} caixa${orc.caixas > 1 ? 's' : ''} master`, `${c.unidades} unidades`);
      linha('Preço por unidade', brl(c.un));
      linha('Total', brl(c.total));
      if (c.fs.pix.ok) linha(c.pixPct ? `Pix (-${pctTxt(c.pixPct)})` : 'Pix', brl(c.pix));
      if (c.fs.cartao.ok) linha(c.fs.cartao.max > 1 ? `Cartão em até ${c.fs.cartao.max}x` : 'Cartão à vista', cartaoTxt(c));
      if (c.boletos.length) linha(boletoRot(c), parcelasTxt(c.boletos.map((b) => b.valor)));
      linha('Frete por conta', c.cif ? 'da Bëlvor' : 'da loja');
      if (manual) {
        const pol = P.calcular(orc.caixas, cond, {}), dif = c.total - pol.subtotal;
        const nt = el('p', 'nota', `Pela política: ${brl(pol.un)} por unidade, total de ${brl(pol.subtotal)}. ${Math.abs(dif) < 0.01 ? 'Sem diferença.' : `Este orçamento está ${brl(Math.abs(dif))} ${dif < 0 ? 'abaixo' : 'acima'}.`} `);
        nt.append(info('orc_dif')); res.append(nt);
      }
    }
    if (cond.vencidos_qtd > 0) res.append(el('p', 'msg erro', `Este cliente tem ${cond.vencidos_qtd} boleto(s) vencido(s) no Bling.`));
    $('#orc-msg').textContent = erro; $('#orc-msg').className = 'msg ' + (erro ? 'erro' : '');
  }

  function orcMudaCaixas(v) {
    orc.caixas = Math.max(1, Math.min(500, Math.floor(Number(v) || 1)));
    orcMisto();
    orcDesenhar();
  }
  $('#orc-menos').addEventListener('click', () => orcMudaCaixas(orc.caixas - 1));
  $('#orc-mais').addEventListener('click', () => orcMudaCaixas(orc.caixas + 1));
  $('#orc-caixas').addEventListener('change', () => orcMudaCaixas($('#orc-caixas').value));
  $('#orc-misto').addEventListener('click', () => { orcMisto(); orcDesenhar(); });
  ['#orc-frete', '#orc-uf', '#orc-validade'].forEach((s) => $(s).addEventListener('change', orcDesenhar));
  $('#orc-pv').addEventListener('input', orcDesenhar);
  $('#orc-envio').addEventListener('change', () => { orc.envio = $('#orc-envio').value; orcDesenhar(); });
  document.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.modo !== orc.modo) orcMudaModo(b.dataset.modo); }));
  FM.addEventListener('input', () => { orc.mexido = true; orcDesenhar(); });
  FM.addEventListener('submit', (e) => e.preventDefault());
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
    if (orcErroManual()) { orcDesenhar(); return; }
    if (n !== orcAlvo()) { $('#orc-msg').textContent = `Ajuste os sabores: ${n} de ${orcAlvo()} displays.`; $('#orc-msg').className = 'msg erro'; return; }
    const agora = new Date();
    const p2 = (v) => String(v).padStart(2, '0');
    const numero = `ORC-${agora.getFullYear()}${p2(agora.getMonth() + 1)}${p2(agora.getDate())}-${p2(agora.getHours())}${p2(agora.getMinutes())}`;
    const validade = Math.max(1, Number($('#orc-validade').value) || 7);
    const nome = $('#orc-nome').value.trim() || 'Ponto de venda';
    const uf = orcUF();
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
    esq.append(logo, el('h1', null, 'Orçamento'));
    const dir = el('div', 'doc-num');
    dir.append(el('div', null, numero), el('div', null, `Emitido em ${dataBR(agora)}`), el('div', null, `Válido até ${dataBR(maisDias(validade))}`));
    topo.append(esq, dir); doc.append(topo);

    // cliente
    const quem = [$('#orc-nome').value.trim(), orc.loja && orc.loja.documento ? `CNPJ/CPF ${orc.loja.documento}` : null,
      [orc.loja && orc.loja.municipio, uf].filter(Boolean).join(' / ') || null].filter(Boolean).join(' · ');
    if (quem) sec('Ponto de venda').append(el('p', null, quem));

    // pedido
    const sPed = sec('Pedido');
    const linhas = orc.prods.filter((p) => (orc.qtd[p.produto_id] || 0) > 0)
      .map((p) => [p.nome, String(orc.qtd[p.produto_id]), String(orc.qtd[p.produto_id] * 12), brl(orc.qtd[p.produto_id] * c.display)]);
    linhas.push(['Total', String(n), String(c.unidades), brl(c.total)]);
    sPed.append(tabela([['Sabor'], ['Displays', 1], ['Unidades', 1], ['Valor', 1]], linhas, (i) => i === linhas.length - 1 ? 'destaque' : ''));
    sPed.append(el('p', 'nota', `${orc.caixas} caixa${orc.caixas > 1 ? 's' : ''} master · ${brl(c.un)} por unidade · ${brl(c.display)} por display de 12 unidades`));

    // pagamento e entrega lado a lado
    const duas = el('div', 'duas bloco'); doc.append(duas);
    const pag = el('div'); pag.append(el('h2', null, 'Pagamento'));
    const lp = [];
    if (c.fs.pix.ok) lp.push([c.pixPct ? `Pix antecipado (${pctTxt(c.pixPct)} de desconto)` : 'Pix antecipado', brl(c.pix)]);
    if (c.fs.cartao.ok) lp.push([c.fs.cartao.max > 1 ? `Cartão em até ${c.fs.cartao.max}x` : 'Cartão à vista', cartaoTxt(c)]);
    if (c.boletos.length) lp.push([boletoRot(c), parcelasTxt(c.boletos.map((b) => b.valor))]);
    pag.append(tabela([['Forma'], ['Valor', 1]], lp));
    const env = el('div'); env.append(el('h2', null, 'Entrega'));
    env.append(el('p', null, `${ENVIOS[orc.envio][0]}. Frete por conta ${c.cif ? 'da Bëlvor' : 'da loja'}.`));
    duas.append(pag, env);

    // revenda
    const sRev = sec('Potencial de revenda');
    const pvs = [...new Set([...PRECOS_VENDA, c.pv])].sort((a, b) => a - b);
    sRev.append(tabela([['Preço de venda'], ['Ganho por unidade', 1], ['Margem bruta', 1], ['Ganho no pedido', 1]],
      pvs.map((pv) => [brl(pv), brl(pv - c.un), pct((pv - c.un) / pv), brl((pv - c.un) * c.unidades)]), (i) => pvs[i] === c.pv ? 'marcado' : ''));
    sRev.append(el('p', 'nota', 'Ganho = preço de venda menos preço de compra, antes de impostos, frete e despesas. Cada loja define o seu preço.'));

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
