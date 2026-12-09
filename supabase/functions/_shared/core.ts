// Núcleo do portal B2B: política comercial, Vindi (cobrança) e Bling (pedido de venda).
// Segredos vêm só do ambiente da função (painel Supabase → Edge Functions → Secrets).
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

export const LOJA_PDV = 206319214;
const VINDI_BASE = Deno.env.get("VINDI_API_URL") ?? "https://app.vindi.com.br/api/v1";
const BLING_BASE = "https://api.bling.com.br/Api/v3";
// Token do app Bling "Portal B2B Bëlvor" (bling_auth_portal), separado do app do dash (bling_auth, só leitura).
// Dura 6h; o belvor-sync (bling_token.py) renova a cada ~4h. Mais velho que isso, não usa.
const BLING_TABELA_TOKEN = "bling_auth_portal";
const BLING_TOKEN_IDADE_MAX_MS = (5 * 60 + 40) * 60 * 1000;

// Para lojas a Bëlvor vende só caixa master: 4 displays (sabores à escolha da loja)
export const DISPLAYS_POR_MASTER = 4;

// ---------------------------------------------------------------- Política comercial B2B
// Preço por unidade conforme o total de caixas master do pedido (vale para todas as unidades)
export const FAIXAS = [
  { min: 10, unidade: 8.70 }, { min: 7, unidade: 9.00 }, { min: 4, unidade: 9.60 }, { min: 1, unidade: 9.90 },
];
export const precoUnidade = (caixas: number) => (FAIXAS.find((f) => caixas >= f.min) ?? FAIXAS[FAIXAS.length - 1]).unidade;
export const PIX_DESCONTO = 0.03; // Pix antecipado: 3% sobre a mercadoria
export const CARTAO_MAX_PARCELAS = 2;
// Boleto (desde 1 caixa master; bloqueado só com boleto vencido): nº de parcelas pelo valor, vencendo a cada 7 dias
export function parcelasBoleto(total: number) {
  return total <= 1000 ? 1 : total <= 3000 ? 3 : total <= 6000 ? 4 : total <= 9000 ? 5 : 6;
}
// Divide o valor em n parcelas (os centavos que sobram vão na última)
export function dividir(total: number, n: number) {
  const base = Math.floor((total / n) * 100) / 100;
  const v = Array.from({ length: n }, () => base);
  v[n - 1] = Number((total - base * (n - 1)).toFixed(2));
  return v;
}
// Frete CIF (pago pela Bëlvor): SP e PR a partir de 2 caixas; demais estados e DF a partir de 4
export const freteCIF = (uf: string | null, caixas: number) =>
  caixas >= (["SP", "PR"].includes(String(uf ?? "").toUpperCase()) ? 2 : 4);
export const ehBoleto = (plano: string) => String(plano ?? "").startsWith("boleto");

// Envio: Mandaê (transportadora no Bling, serviço Econômico ou Rápido) ou coleta pela transportadora da loja
export const MANDAE_CONTATO_BLING = 18434990363;
export const ENVIOS: Record<string, { nome: string; servico?: string }> = {
  mandae_economico: { nome: "Mandaê Econômico", servico: "Econômico" },
  mandae_rapido: { nome: "Mandaê Rápido", servico: "Rápido" },
  coleta: { nome: "Coleta no CD pela transportadora da loja" },
};
// Como a forma de pagamento aparece na parcela do pedido de venda (mesmo texto dos pedidos do site)
const METODO_PAGAMENTO: Record<string, string> = {
  pix: "Pix - Vindi", cartao: "Cartão de Crédito - Vindi", boleto: "Boleto - Vindi",
  boleto_7: "Boleto - Vindi", boleto_14: "Boleto - Vindi", boleto_30: "Boleto - Vindi",
};

export function admin(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

// O login do portal fica num projeto Supabase separado do painel (portal-b2b).
// A chave abaixo é a pública daquele projeto: serve só para perguntar "de quem é este token?".
const PORTAL_AUTH_URL = Deno.env.get("PORTAL_AUTH_URL") ?? "https://vwpgrjhcqamcgsiknnme.supabase.co";
const PORTAL_AUTH_KEY = Deno.env.get("PORTAL_AUTH_KEY") ?? "sb_publishable_kYvzE3QahTQdofu9jdBCQg_XaD_yinb";

// Devolve o e-mail (minúsculo) de quem está logado no portal, ou null. Exige e-mail confirmado.
export async function emailDoPortal(token: string): Promise<string | null> {
  if (!token) return null;
  const r = await fetch(`${PORTAL_AUTH_URL}/auth/v1/user`, {
    headers: { apikey: PORTAL_AUTH_KEY, Authorization: `Bearer ${token}` },
  });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  if (!u?.email || !(u.email_confirmed_at || u.confirmed_at)) return null;
  return String(u.email).toLowerCase();
}

export function tokenDe(req: Request) {
  return (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

export function hojeBR(somaDias = 0): string {
  const d = new Date(Date.now() - 3 * 3600 * 1000 + somaDias * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- Vindi
// a chave pode vir colada com espaço ou quebra de linha no fim
const chaveVindi = () => (Deno.env.get("VINDI_API_KEY") ?? "").trim();
export function vindiConfigurada() {
  return !!chaveVindi();
}

async function vindi(metodo: string, caminho: string, corpo?: unknown) {
  const chave = chaveVindi();
  if (!chave) throw new Error("Pagamento ainda não configurado (falta a chave da Vindi).");
  const r = await fetch(VINDI_BASE + caminho, {
    method: metodo,
    headers: { Authorization: "Basic " + btoa(chave + ":"), "Content-Type": "application/json", Accept: "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  let dados: any = {};
  try { dados = txt ? JSON.parse(txt) : {}; } catch { dados = { bruto: txt.slice(0, 300) }; }
  if (!r.ok) {
    const msg = (dados?.errors ?? []).map((e: any) => `${e.parameter ?? ""} ${e.message ?? ""}`.trim()).join("; ");
    throw new Error(`Vindi ${r.status}: ${msg || txt.slice(0, 300)}`);
  }
  return dados;
}

// Endereço do cliente no Bling, no formato da Vindi (o boleto exige endereço)
async function enderecoBling(sb: SupabaseClient, contatoId: number) {
  const token = await blingToken(sb);
  if (!token) return null;
  try {
    const g = (await bling(token, "GET", `/contatos/${contatoId}`))?.data?.endereco?.geral ?? {};
    if (!g.endereco) return null;
    return {
      street: g.endereco, number: g.numero || "S/N", additional_details: g.complemento || undefined,
      zipcode: String(g.cep ?? "").replace(/\D/g, ""), neighborhood: g.bairro || undefined,
      city: g.municipio, state: g.uf, country: "BR",
    };
  } catch { return null; }
}

async function vindiCliente(sb: SupabaseClient, u: any, precisaEndereco: boolean): Promise<number> {
  const codigo = `bling-${u.contato_id}`;
  let id = u.vindi_customer_id;
  let cliente: any = null;
  if (id) cliente = (await vindi("GET", `/customers/${id}`)).customer;
  else {
    const achou = await vindi("GET", `/customers?query=${encodeURIComponent(`code=${codigo}`)}`);
    cliente = achou?.customers?.[0] ?? null;
    id = cliente?.id;
  }
  if (!id) {
    const { data: c } = await sb.from("contatos").select("nome, numero_documento").eq("id", u.contato_id).maybeSingle();
    const doc = (c?.numero_documento ?? "").replace(/\D/g, "");
    const end = await enderecoBling(sb, u.contato_id);
    const novo = await vindi("POST", "/customers", {
      name: c?.nome ?? u.nome ?? u.email,
      email: u.email,
      code: codigo,
      ...(doc.length === 11 || doc.length === 14 ? { registry_code: doc } : {}),
      ...(end ? { address: end } : {}),
    });
    id = novo.customer.id;
  } else if (precisaEndereco && !cliente?.address?.street) {
    const end = await enderecoBling(sb, u.contato_id);
    if (end) await vindi("PUT", `/customers/${id}`, { address: end });
  }
  if (id !== u.vindi_customer_id) await sb.from("portal_usuarios").update({ vindi_customer_id: id }).eq("email", u.email);
  return id;
}

async function vindiProduto(): Promise<number> {
  const codigo = "portal-pdv";
  const achou = await vindi("GET", `/products?query=${encodeURIComponent(`code=${codigo}`)}`);
  if (achou?.products?.[0]?.id) return achou.products[0].id;
  const novo = await vindi("POST", "/products", {
    name: "Pedido B2B PDV (portal)",
    code: codigo,
    status: "active",
    pricing_schema: { price: 0, schema_type: "flat" },
  });
  return novo.product.id;
}

async function vindiMetodo(plano: string): Promise<string> {
  if (plano === "cartao") return "credit_card";
  if (ehBoleto(plano)) return "bank_slip";
  // Pix: o código depende do gateway configurado na conta; procura um método ativo com "pix"
  const m = await vindi("GET", "/payment_methods?per_page=50");
  const pix = (m?.payment_methods ?? []).find((x: any) => /pix/i.test(`${x.code} ${x.public_name} ${x.name}`) && x.status !== "inactive");
  if (!pix) throw new Error("A conta Vindi não tem Pix ativo.");
  return pix.code;
}

// Lê o que interessa da fatura para mostrar ao PDV
export function resumoFatura(bill: any) {
  const ch = bill?.charges?.[0] ?? {};
  const tr = ch.last_transaction ?? {};
  const g = tr.gateway_response_fields ?? {};
  const achar = (re: RegExp, nao?: RegExp) => {
    for (const [k, v] of Object.entries(g)) if (re.test(k) && !(nao && nao.test(k)) && typeof v === "string" && v) return v;
    return null;
  };
  // o código copia-e-cola do Pix sempre começa com "000201"
  const emv = Object.values(g).find((v) => typeof v === "string" && v.startsWith("000201")) as string | undefined;
  return {
    fatura_id: bill?.id ?? null,
    fatura_status: bill?.status ?? null,
    cobranca_status: ch.status ?? null,
    transacao_status: tr.status ?? null,
    transacao_mensagem: tr.gateway_message ?? null,
    url: bill?.url ?? null,
    boleto_url: ch.print_url ?? null,
    vencimento: ch.due_at ?? bill?.due_at ?? null,
    pix_qr_url: achar(/qr.*(path|url|image)/i, /original/i),
    pix_codigo: emv ?? achar(/(copia|emv|qr_?code_?text|brcode)/i),
    pix_expira: achar(/(expir|max_days)/i),
  };
}

export async function vindiFatura(id: number) {
  return (await vindi("GET", `/bills/${id}`)).bill;
}

async function umaFatura(corpo: any) {
  let bill = (await vindi("POST", "/bills", corpo)).bill;
  if (bill.status === "review") {
    await vindi("POST", `/bills/${bill.id}/approve`, {});
    bill = await vindiFatura(bill.id);
  } else if (!bill.charges?.[0]?.last_transaction) {
    bill = await vindiFatura(bill.id);
  }
  return bill;
}

// linhas da fatura com o valor já descontado (Pix), somando exatamente o total do pedido
function linhasFatura(produto: number, pedido: any, itens: any[]) {
  const brutos = itens.map((i) => Number((i.quantidade * i.preco).toFixed(2)));
  const fator = Number(pedido.total) / brutos.reduce((s, v) => s + v, 0);
  const vals = brutos.map((v) => Math.round(v * fator * 100) / 100);
  vals[vals.length - 1] = Number((Number(pedido.total) - vals.slice(0, -1).reduce((s, v) => s + v, 0)).toFixed(2));
  return itens.map((i, k) => ({ product_id: produto, amount: vals[k], description: `${i.quantidade}x ${i.nome}` }));
}

const falhouTransacao = (bill: any) => ["rejected", "failure"].includes(resumoFatura(bill).transacao_status ?? "");

// Cria a cobrança na Vindi. Pix/cartão: uma fatura (cartão com até 2 parcelas, na própria fatura).
// Boleto parcelado: uma fatura por parcela, vencendo a cada 7 dias. Devolve a fatura principal e as parcelas.
export async function criarFatura(sb: SupabaseClient, u: any, pedido: any, itens: any[]) {
  const cliente = await vindiCliente(sb, u, ehBoleto(pedido.plano));
  const produto = await vindiProduto();
  const metodo = await vindiMetodo(pedido.plano);
  const base = {
    customer_id: cliente, payment_method_code: metodo,
    metadata: { portal_pedido: String(pedido.id), contato_bling: String(u.contato_id) },
  };
  if (!ehBoleto(pedido.plano)) {
    const corpo: any = { ...base, code: `portal-${pedido.id}`, bill_items: linhasFatura(produto, pedido, itens) };
    if (pedido.plano === "cartao" && Number(pedido.parcelas) > 1) corpo.installments = Number(pedido.parcelas);
    return { bill: await umaFatura(corpo), parcelas: null };
  }
  const n = Math.max(1, Number(pedido.parcelas) || 1);
  const valores = dividir(Number(pedido.total), n);
  const parcelas: any[] = [];
  const cancelarTodas = async () => {
    for (const p of parcelas) { try { await cancelarFatura(p.bill_id); } catch { /* segue */ } }
  };
  try {
    for (let k = 0; k < n; k++) {
      const venc = hojeBR(7 * (k + 1));
      const bill = await umaFatura({
        ...base, code: n > 1 ? `portal-${pedido.id}-${k + 1}` : `portal-${pedido.id}`, due_at: venc,
        bill_items: [{ product_id: produto, amount: valores[k], description: `Pedido portal #${pedido.id} · parcela ${k + 1}/${n}` }],
      });
      const r = resumoFatura(bill);
      if (falhouTransacao(bill)) {
        // uma parcela não saiu: não deixa as outras soltas na Vindi; devolve a que falhou (vira erro no pedido)
        await cancelarTodas();
        return { bill, parcelas: null };
      }
      parcelas.push({ n: k + 1, vencimento: venc, valor: valores[k], bill_id: bill.id, status: r.fatura_status, boleto_url: r.boleto_url ?? r.url });
    }
  } catch (e) {
    await cancelarTodas();
    throw e;
  }
  return { bill: await vindiFatura(parcelas[0].bill_id), parcelas };
}

// Atualiza a situação de uma parcela de boleto (webhook das parcelas 2..n)
export async function aplicarParcela(sb: SupabaseClient, pedido: any, bill: any) {
  const r = resumoFatura(bill);
  const lista = (pedido.parcelas_detalhe ?? []).map((p: any) =>
    Number(p.bill_id) === Number(bill.id) ? { ...p, status: r.fatura_status, boleto_url: r.boleto_url ?? p.boleto_url } : p);
  const upd: any = { parcelas_detalhe: lista, atualizado_em: new Date().toISOString() };
  if (!pedido.pago_em && lista.every((p: any) => p.status === "paid")) upd.pago_em = new Date().toISOString();
  await sb.from("portal_pedidos").update(upd).eq("id", pedido.id);
}

// Aplica o estado da fatura ao pedido; devolve o pedido atualizado
export async function aplicarFatura(sb: SupabaseClient, pedido: any, bill: any) {
  const r = resumoFatura(bill);
  const pago = r.fatura_status === "paid" || r.cobranca_status === "paid";
  const cancelado = r.fatura_status === "canceled";
  const recusado = ["rejected", "failure"].includes(r.transacao_status ?? "") && !pago;
  const boleto = ehBoleto(pedido.plano);
  // boleto e Pix: transação recusada = a cobrança nem chegou a ser gerada
  const boletoFalhou = (boleto || pedido.plano === "pix") && recusado;
  const upd: any = {
    vindi_bill_id: bill.id,
    vindi_status: r.fatura_status,
    pagamento: { ...(pedido.pagamento ?? {}), ...r },
    atualizado_em: new Date().toISOString(),
  };
  if (r.vencimento) upd.vencimento = String(r.vencimento).slice(0, 10);
  if (Array.isArray(pedido.parcelas_detalhe)) {
    upd.parcelas_detalhe = pedido.parcelas_detalhe.map((p: any) =>
      Number(p.bill_id) === Number(bill.id) ? { ...p, status: r.fatura_status, boleto_url: r.boleto_url ?? p.boleto_url } : p);
  }
  // boleto parcelado: "pago" só quando todas as parcelas estão pagas
  const todasPagas = boleto && Array.isArray(upd.parcelas_detalhe) && upd.parcelas_detalhe.length > 1
    ? upd.parcelas_detalhe.every((p: any) => p.status === "paid") : pago;
  if (todasPagas && !pedido.pago_em) upd.pago_em = new Date().toISOString();
  if ((pago || (boleto && !boletoFalhou)) && !cancelado && pedido.status !== "cancelado") upd.pronto_bling = true;
  if ((cancelado || boletoFalhou) && !pago) upd.pronto_bling = false;
  if (!pedido.bling_pedido_id) {
    if (cancelado) upd.status = "cancelado";
    else if (boletoFalhou) { upd.status = "erro"; upd.erro = `${pedido.plano === "pix" ? "Pix" : "Boleto"} não foi gerado pela Vindi: ${r.transacao_mensagem ?? "sem detalhe"}`; }
    else if (recusado && pedido.plano === "cartao") upd.status = "recusado";
    else if (todasPagas) upd.status = "pago";
    else upd.status = "aguardando_pagamento";
  }
  const { data } = await sb.from("portal_pedidos").update(upd).eq("id", pedido.id).select().single();
  return data;
}

// ---------------------------------------------------------------- Bling
async function blingToken(sb: SupabaseClient): Promise<string | null> {
  const { data } = await sb.from(BLING_TABELA_TOKEN).select("access_token, atualizado_em").eq("id", 1).maybeSingle();
  if (!data?.access_token) return null;
  if (Date.now() - new Date(data.atualizado_em).getTime() > BLING_TOKEN_IDADE_MAX_MS) return null;
  return data.access_token;
}

async function bling(token: string, metodo: string, caminho: string, corpo?: unknown) {
  const r = await fetch(BLING_BASE + caminho, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  let dados: any = {};
  try { dados = txt ? JSON.parse(txt) : {}; } catch { dados = {}; }
  if (!r.ok) {
    const campos = (dados?.error?.fields ?? []).map((f: any) => f.msg).join("; ");
    if (r.status === 403) throw new Error(`Bling 403: o app do Bling não tem permissão para ${metodo} ${caminho.split("?")[0]} (falta escopo no app Portal B2B Bëlvor; reautorizar em "Reautorizar Bling (manual)" com app = portal).`);
    throw new Error(`Bling ${r.status}: ${dados?.error?.description ?? ""} ${campos}`.trim().slice(0, 500));
  }
  return dados;
}

// tipoPagamento do Bling (tabela SEFAZ): 3 cartão de crédito, 15 boleto, 17 Pix
async function formaBling(token: string, plano: string): Promise<number | null> {
  const lista = (await bling(token, "GET", "/formas-pagamentos?limite=100"))?.data ?? [];
  const tipo = plano === "cartao" ? 3 : plano === "pix" ? 17 : 15;
  const doTipo = lista.filter((f: any) => Number(f.tipoPagamento) === tipo && Number(f.situacao ?? 1) === 1);
  const vindi = doTipo.find((f: any) => /vindi/i.test(f.descricao ?? ""));
  return (vindi ?? doTipo[0])?.id ?? null;
}

const NOME_PLANO: Record<string, string> = {
  pix: "Pix antecipado", cartao: "Cartão de crédito", boleto: "Boleto",
  boleto_7: "Boleto 7 dias", boleto_14: "Boleto 14 dias", boleto_30: "Boleto 30 dias",
};
const nomePlano = (p: any) => `${NOME_PLANO[p.plano] ?? p.plano}${Number(p.parcelas) > 1 ? ` em ${p.parcelas}x` : ""}`;

// Cancela a fatura na Vindi (só se não estiver paga)
export async function cancelarFatura(id: number) {
  await vindi("DELETE", `/bills/${id}`);
}

// Muda o pedido de venda do Bling para "Cancelado" (situação 12 = valor 2 nesta conta)
const BLING_SITUACAO_CANCELADO = 12;
export async function cancelarPedidoBling(sb: SupabaseClient, blingId: number) {
  const token = await blingToken(sb);
  if (!token) throw new Error("Token do Bling vencido agora; tente de novo depois da próxima renovação.");
  await bling(token, "PATCH", `/pedidos/vendas/${blingId}/situacoes/${BLING_SITUACAO_CANCELADO}`);
}

// Cria o pedido de venda no Bling (loja PDV). Seguro contra envio duplo.
export async function enviarBling(sb: SupabaseClient, pedidoId: number) {
  const corte = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const { data: travado } = await sb.from("portal_pedidos")
    .update({ bling_enviando_em: new Date().toISOString() })
    .eq("id", pedidoId).eq("pronto_bling", true).is("bling_pedido_id", null).neq("status", "cancelado")
    .or(`bling_enviando_em.is.null,bling_enviando_em.lt.${corte}`)
    .select().maybeSingle();
  if (!travado) return { enviado: false, motivo: "não está pronto, já foi ou está sendo enviado" };
  const p = travado;
  try {
    const token = await blingToken(sb);
    if (!token) {
      await sb.from("portal_pedidos").update({ bling_enviando_em: null, erro: "Na fila do Bling: token renovando, vai na próxima rodada." }).eq("id", p.id);
      return { enviado: false, motivo: "token do Bling velho; fica na fila" };
    }
    const { data: itens } = await sb.from("portal_pedidos_itens").select("*").eq("pedido_id", p.id);
    const forma = await formaBling(token, p.plano);
    const fatura = p.vindi_bill_id ? ` · Vindi fatura ${p.vindi_bill_id}` : "";
    const nCx = p.caixas_master ?? (itens ?? []).reduce((s: number, i: any) => s + Number(i.quantidade), 0) / DISPLAYS_POR_MASTER;
    const comForma = forma ? { formaPagamento: { id: forma } } : {};
    const metodo = `Método de pagamento: ${METODO_PAGAMENTO[p.plano] ?? p.plano}`;
    // boleto parcelado: uma parcela por boleto; Pix/cartão: uma parcela com o total
    const parcelas = Array.isArray(p.parcelas_detalhe) && p.parcelas_detalhe.length
      ? p.parcelas_detalhe.map((x: any) => ({
          dataVencimento: x.vencimento, valor: Number(x.valor),
          observacoes: `${metodo} · boleto ${x.n}/${p.parcelas_detalhe.length} · Vindi fatura ${x.bill_id}`, ...comForma,
        }))
      : [{
          dataVencimento: p.vencimento ?? hojeBR(), valor: Number(p.total),
          observacoes: `${metodo}${Number(p.parcelas) > 1 ? ` em ${p.parcelas}x` : ""}${p.pago_em ? " · pago" : ""}${fatura}`, ...comForma,
        }];
    const desc = Number(p.desconto) > 0 ? ` · desconto Pix R$ ${Number(p.desconto).toFixed(2)}` : "";
    // transporte: frete por conta (0 = CIF, Bëlvor paga; 1 = FOB, loja paga) e, se Mandaê, transportadora + serviço
    const envio = ENVIOS[p.envio ?? ""] ?? null;
    const transporte: any = { fretePorConta: p.frete === "CIF" ? 0 : 1 };
    if (envio?.servico) {
      transporte.contato = { id: MANDAE_CONTATO_BLING };
      transporte.volumes = [{ servico: envio.servico }];
      transporte.quantidadeVolumes = Number(nCx) || 1;
    }
    const resumoVisivel = `Pagamento: ${nomePlano(p)}${desc} · Envio: ${envio?.nome ?? "a combinar"} · ` +
      `Frete por conta: ${p.frete === "CIF" ? "Bëlvor (CIF)" : "loja (FOB)"}`;
    const corpo: any = {
      contato: { id: p.contato_id },
      data: hojeBR(),
      loja: { id: LOJA_PDV },
      numeroLoja: `portal-${p.id}`,
      itens: (itens ?? []).map((i: any) => ({
        produto: { id: i.produto_id }, codigo: i.codigo, quantidade: i.quantidade, valor: Number(i.preco),
      })),
      ...(Number(p.desconto) > 0 ? { desconto: { valor: Number(p.desconto), unidade: "REAL" } } : {}),
      parcelas,
      transporte,
      observacoes: [resumoVisivel, p.observacao ?? ""].filter(Boolean).join("\n"),
      observacoesInternas: `Portal B2B pedido #${p.id} · ${nCx} caixa(s) master` +
        `${p.preco_unidade ? ` a R$ ${Number(p.preco_unidade).toFixed(2)}/un` : ""} · ${nomePlano(p)}${desc}` +
        ` · ${envio?.nome ?? "envio a combinar"} · frete ${p.frete ?? "?"}${fatura} · ${p.email}${p.feito_por ? ` · feito por ${p.feito_por}` : ""}`,
    };
    const criado = await bling(token, "POST", "/pedidos/vendas", corpo);
    const idBling = criado?.data?.id;
    let numero: number | null = null;
    try { numero = (await bling(token, "GET", `/pedidos/vendas/${idBling}`))?.data?.numero ?? null; } catch { /* número vem no próximo sync */ }
    await sb.from("portal_pedidos").update({
      bling_pedido_id: idBling, bling_numero: numero, status: "no_bling", erro: null, bling_enviando_em: null,
      atualizado_em: new Date().toISOString(),
    }).eq("id", p.id);
    return { enviado: true, bling_pedido_id: idBling, numero };
  } catch (e) {
    await sb.from("portal_pedidos").update({ bling_enviando_em: null, erro: String((e as Error).message).slice(0, 500) }).eq("id", p.id);
    return { enviado: false, motivo: String((e as Error).message) };
  }
}
