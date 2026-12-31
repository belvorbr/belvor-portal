/* Política Comercial B2B da Bëlvor + condições liberadas por loja.
   Fonte única: o site carrega com <script> e as Edge Functions importam o mesmo arquivo.
   cond = resultado de portal_condicoes (banco). Sem cond, vale a política padrão. */
(function (g) {
  const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
  const num = (v, p) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? p : Number(v));
  const DISPLAYS_POR_MASTER = 4, UNIDADES_DISPLAY = 12;
  const FAIXAS = [{ min: 1, max: 3, un: 9.90 }, { min: 4, max: 6, un: 9.60 }, { min: 7, max: 9, un: 9.00 }, { min: 10, max: null, un: 8.70 }];
  const faixaDe = (cx) => FAIXAS.slice().reverse().find((f) => cx >= f.min) || FAIXAS[0];

  // preço por unidade: fixo da loja, se houver; senão a faixa de volume. O desconto da loja entra por cima.
  function precoUnidade(cx, cond) {
    const c = cond || {};
    const base = num(c.preco_unidade, null) || faixaDe(cx).un;
    return r2(base * (1 - num(c.desconto_pct, 0) / 100));
  }
  const precoDisplay = (cx, cond, unidades) => r2(precoUnidade(cx, cond) * (unidades || UNIDADES_DISPLAY));

  // nº de boletos: fixo da loja, se houver; senão pelo valor do pedido
  const parcelasPolitica = (t) => (t <= 1000 ? 1 : t <= 3000 ? 3 : t <= 6000 ? 4 : t <= 9000 ? 5 : 6);
  // prazos livres da loja (ex.: 30/60/90) mandam no nº e nos vencimentos dos boletos
  const diasFixos = (cond) => { const d = (cond || {}).boleto_dias; return Array.isArray(d) && d.length ? d.map(Number) : null; };
  const parcelasBoleto = (t, cond) => (diasFixos(cond) || []).length || num((cond || {}).boleto_parcelas, null) || parcelasPolitica(t);
  // vencimentos em dias: o 1º prazo da loja (padrão 7) e depois de 7 em 7
  function diasBoleto(t, cond) {
    const fixos = diasFixos(cond);
    if (fixos) return fixos;
    const ini = num((cond || {}).boleto_primeiro_dias, 7);
    return Array.from({ length: parcelasBoleto(t, cond) }, (_, k) => ini + 7 * k);
  }
  // lê "30/60/90": até 12 prazos, de 1 a 365 dias, em ordem crescente. Vazio = []; inválido = null
  function lerDias(txt) {
    const s = String(txt || '').trim();
    if (!s) return [];
    if (!/^\d+(\s*[\s/,;-]\s*\d+)*$/.test(s)) return null;
    const d = s.split(/\D+/).map(Number);
    return d.length <= 12 && d.every((x, i) => x >= 1 && x <= 365 && (!i || x > d[i - 1])) ? d : null;
  }
  // desconto do Pix: fixo da ficha, se houver; senão acompanha o último vencimento de boleto a que a loja
  // tem direito neste pedido. Loja sem boleto (ou com boleto bloqueado) fica na 1ª faixa.
  const FAIXAS_PIX = [{ dias: 1, pct: 2 }, { dias: 30, pct: 3 }, { dias: 60, pct: 4 }, { dias: 90, pct: 5 }];
  function pixDesconto(t, cond) {
    const c = cond || {}, fixo = num(c.pix_desconto, null);
    if (fixo !== null) return fixo;
    const ultimo = c.boleto_ok === false ? 0 : diasBoleto(t, c).slice(-1)[0];
    return (FAIXAS_PIX.slice().reverse().find((f) => ultimo >= f.dias) || FAIXAS_PIX[0]).pct;
  }
  function dividir(total, n) {
    const base = Math.floor((total / n) * 100 + 1e-6) / 100;
    const v = Array.from({ length: n }, () => base);
    v[n - 1] = r2(total - base * (n - 1));
    return v;
  }
  const minCIF = (uf) => (['SP', 'PR'].includes(String(uf || '').toUpperCase()) ? 2 : 4);
  // frete por conta da Bëlvor? ajuste do admin no pedido > condição da loja > política (coleta é sempre da loja)
  function freteCIF(envio, cx, uf, cond, forcado) {
    const f = forcado || ((cond || {}).frete !== 'politica' ? (cond || {}).frete : null);
    if (forcado) return forcado === 'CIF';
    if (envio === 'coleta') return false;
    return f ? f === 'CIF' : cx >= minCIF(uf);
  }
  function formas(cond) {
    const c = cond || {};
    return {
      pix: { ok: c.pix_ok !== false, motivo: 'Pix não está liberado para a sua loja.' },
      cartao: { ok: c.cartao_ok !== false, motivo: 'Cartão não está liberado para a sua loja.', max: num(c.cartao_parcelas, 2) },
      boleto: { ok: c.boleto_ok !== false, motivo: c.boleto_motivo || 'Boleto não está liberado para a sua loja.' },
    };
  }
  // valores de um pedido. pag = { forma: 'pix'|'cartao'|'boleto', parcelas }
  function calcular(caixas, cond, pag) {
    const un = precoUnidade(caixas, cond), display = precoDisplay(caixas, cond);
    const subtotal = r2(caixas * DISPLAYS_POR_MASTER * display);
    const forma = (pag || {}).forma;
    const pct = pixDesconto(subtotal, cond);
    const desconto = forma === 'pix' ? r2(subtotal * pct / 100) : 0;
    const total = r2(subtotal - desconto);
    const dias = forma === 'boleto' ? diasBoleto(subtotal, cond) : null;
    const parcelas = forma === 'boleto' ? dias.length : forma === 'cartao' ? Math.max(1, Math.floor(num((pag || {}).parcelas, 1))) : 1;
    return { caixas, un, display, caixa: r2(display * DISPLAYS_POR_MASTER), unidades: caixas * 48, subtotal, desconto, total, parcelas, dias, valores: dividir(total, parcelas), pix_pct: pct };
  }
  g.BelvorPolitica = { r2, DISPLAYS_POR_MASTER, UNIDADES_DISPLAY, FAIXAS, faixaDe, precoUnidade, precoDisplay, parcelasBoleto, diasBoleto, lerDias, FAIXAS_PIX, pixDesconto, dividir, minCIF, freteCIF, formas, calcular };
})(globalThis);
