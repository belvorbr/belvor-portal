// Núcleo do portal B2B: Vindi (cobrança) e Bling (pedido de venda).
// Segredos vêm só do ambiente da função (painel Supabase → Edge Functions → Secrets).
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

export const LOJA_PDV = 206319214;
const VINDI_BASE = Deno.env.get("VINDI_API_URL") ?? "https://app.vindi.com.br/api/v1";
const BLING_BASE = "https://api.bling.com.br/Api/v3";
// token do Bling dura 6h; o belvor-sync renova a cada ~4h. Mais velho que isso, não usa.
const BLING_TOKEN_IDADE_MAX_MS = (5 * 60 + 40) * 60 * 1000;

export const PRAZO_BOLETO: Record<string, number> = { boleto_7: 7, boleto_14: 14, boleto_30: 30 };
// Para lojas a Bëlvor vende só caixa master: 4 displays (sabores à escolha da loja)
export const DISPLAYS_POR_MASTER = 4;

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
  if (plano.startsWith("boleto")) return "bank_slip";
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

export async function criarFatura(sb: SupabaseClient, u: any, pedido: any, itens: any[]) {
  const cliente = await vindiCliente(sb, u, !!PRAZO_BOLETO[pedido.plano]);
  const produto = await vindiProduto();
  const metodo = await vindiMetodo(pedido.plano);
  const corpo: any = {
    customer_id: cliente,
    payment_method_code: metodo,
    code: `portal-${pedido.id}`,
    bill_items: itens.map((i) => ({
      product_id: produto,
      amount: Number((i.quantidade * i.preco).toFixed(2)),
      description: `${i.quantidade}x ${i.nome}`,
    })),
    metadata: { portal_pedido: String(pedido.id), contato_bling: String(u.contato_id) },
  };
  if (PRAZO_BOLETO[pedido.plano]) corpo.due_at = hojeBR(PRAZO_BOLETO[pedido.plano]);
  let bill = (await vindi("POST", "/bills", corpo)).bill;
  if (bill.status === "review") {
    await vindi("POST", `/bills/${bill.id}/approve`, {});
    bill = await vindiFatura(bill.id);
  } else if (!bill.charges?.[0]?.last_transaction) {
    bill = await vindiFatura(bill.id);
  }
  return bill;
}

// Aplica o estado da fatura ao pedido; devolve o pedido atualizado
export async function aplicarFatura(sb: SupabaseClient, pedido: any, bill: any) {
  const r = resumoFatura(bill);
  const pago = r.fatura_status === "paid" || r.cobranca_status === "paid";
  const cancelado = r.fatura_status === "canceled";
  const recusado = ["rejected", "failure"].includes(r.transacao_status ?? "") && !pago;
  // boleto e Pix: transação recusada = a cobrança nem chegou a ser gerada
  const boletoFalhou = (!!PRAZO_BOLETO[pedido.plano] || pedido.plano === "pix") && recusado;
  const upd: any = {
    vindi_bill_id: bill.id,
    vindi_status: r.fatura_status,
    pagamento: { ...(pedido.pagamento ?? {}), ...r },
    atualizado_em: new Date().toISOString(),
  };
  if (r.vencimento) upd.vencimento = String(r.vencimento).slice(0, 10);
  const boleto = !!PRAZO_BOLETO[pedido.plano];
  if (pago && !pedido.pago_em) upd.pago_em = new Date().toISOString();
  if ((pago || (boleto && !boletoFalhou)) && !cancelado && pedido.status !== "cancelado") upd.pronto_bling = true;
  if ((cancelado || boletoFalhou) && !pago) upd.pronto_bling = false;
  if (!pedido.bling_pedido_id) {
    if (cancelado) upd.status = "cancelado";
    else if (boletoFalhou) { upd.status = "erro"; upd.erro = `${pedido.plano === "pix" ? "Pix" : "Boleto"} não foi gerado pela Vindi: ${r.transacao_mensagem ?? "sem detalhe"}`; }
    else if (recusado && pedido.plano === "cartao") upd.status = "recusado";
    else if (pago) upd.status = "pago";
    else upd.status = "aguardando_pagamento";
  }
  const { data } = await sb.from("portal_pedidos").update(upd).eq("id", pedido.id).select().single();
  return data;
}

// ---------------------------------------------------------------- Bling
async function blingToken(sb: SupabaseClient): Promise<string | null> {
  const { data } = await sb.from("bling_auth").select("access_token, atualizado_em").eq("id", 1).maybeSingle();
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
    if (r.status === 403) throw new Error(`Bling 403: o app do Bling não tem permissão para ${metodo} ${caminho.split("?")[0]} (falta escopo; reautorizar com o escopo de pedidos de venda).`);
    throw new Error(`Bling ${r.status}: ${dados?.error?.description ?? ""} ${campos}`.trim().slice(0, 500));
  }
  return dados;
}

// tipoPagamento do Bling (tabela SEFAZ): 3 cartão de crédito, 15 boleto, 17 Pix
const TIPO_BLING: Record<string, number> = { cartao: 3, pix: 17, boleto_7: 15, boleto_14: 15, boleto_30: 15 };
async function formaBling(token: string, plano: string): Promise<number | null> {
  const lista = (await bling(token, "GET", "/formas-pagamentos?limite=100"))?.data ?? [];
  const tipo = TIPO_BLING[plano];
  const doTipo = lista.filter((f: any) => Number(f.tipoPagamento) === tipo && Number(f.situacao ?? 1) === 1);
  const vindi = doTipo.find((f: any) => /vindi/i.test(f.descricao ?? ""));
  return (vindi ?? doTipo[0])?.id ?? null;
}

const NOME_PLANO: Record<string, string> = {
  pix: "Pix", cartao: "Cartão de crédito", boleto_7: "Boleto 7 dias", boleto_14: "Boleto 14 dias", boleto_30: "Boleto 30 dias",
};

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
    const venc = p.vencimento ?? hojeBR();
    const fatura = p.vindi_bill_id ? ` · Vindi fatura ${p.vindi_bill_id}` : "";
    const nCx = (itens ?? []).reduce((s: number, i: any) => s + Number(i.quantidade), 0) / DISPLAYS_POR_MASTER;
    const corpo: any = {
      contato: { id: p.contato_id },
      data: hojeBR(),
      loja: { id: LOJA_PDV },
      numeroLoja: `portal-${p.id}`,
      itens: (itens ?? []).map((i: any) => ({
        produto: { id: i.produto_id }, codigo: i.codigo, quantidade: i.quantidade, valor: Number(i.preco),
      })),
      parcelas: [{
        dataVencimento: venc,
        valor: Number(p.total),
        observacoes: `${NOME_PLANO[p.plano] ?? p.plano}${p.pago_em ? " · pago" : ""}${fatura}`,
        ...(forma ? { formaPagamento: { id: forma } } : {}),
      }],
      observacoes: p.observacao ?? "",
      observacoesInternas: `Portal B2B pedido #${p.id} · ${nCx} caixa(s) master · ${NOME_PLANO[p.plano] ?? p.plano}${fatura} · ${p.email}`,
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
