// Portal B2B — pedidos dos PDVs.
// Ações (POST JSON):
//   { acao: "criar", itens: [{produto_id, quantidade}], observacao? }   → PDV logado
//   { acao: "atualizar", pedido_id }                                     → dono do pedido ou admin: reconsulta a Vindi
//   { acao: "reenviar", pedido_id }                                      → admin: tenta mandar pro Bling de novo
//   { acao: "cancelar", pedido_id, motivo? }                             → admin: cancela fatura Vindi e pedido no Bling
//   { acao: "fila" }                                                     → serviço (belvor-sync) ou admin
import {
  admin, aplicarFatura, cancelarFatura, cancelarPedidoBling, CORS, criarFatura, DISPLAYS_POR_MASTER, enviarBling, json,
  PRAZO_BOLETO,
  vindiConfigurada, vindiFatura,
} from "../_shared/core.ts";

const sb = admin();

async function quemChama(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  if (token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return { servico: true, email: null, admin: true };
  const { data } = await sb.auth.getUser(token);
  const email = data?.user?.email?.toLowerCase();
  if (!email) return null;
  const { data: pu } = await sb.from("painel_usuarios").select("papeis, ativo").ilike("email", email).maybeSingle();
  const ehAdmin = !!pu && pu.ativo !== false && (pu.papeis ?? []).some((p: string) => p === "admin" || p === "comercial");
  return { servico: false, email, admin: ehAdmin };
}

async function criar(email: string, corpo: any) {
  const { data: u } = await sb.from("portal_usuarios").select("*").eq("email", email).eq("ativo", true).maybeSingle();
  if (!u) return json({ erro: "Seu acesso ao portal não está liberado." }, 403);

  const pedidos = new Map<number, number>();
  for (const i of corpo?.itens ?? []) {
    const q = Math.floor(Number(i?.quantidade));
    const id = Number(i?.produto_id);
    if (!id || !(q > 0)) continue;
    if (q > 100) return json({ erro: "Quantidade acima do permitido (máx. 100 por produto)." }, 400);
    pedidos.set(id, (pedidos.get(id) ?? 0) + q);
  }
  if (!pedidos.size) return json({ erro: "Carrinho vazio." }, 400);
  // só vendemos caixa master: o total de displays tem de fechar caixas de 4
  const nDisplays = [...pedidos.values()].reduce((s, q) => s + q, 0);
  if (nDisplays % DISPLAYS_POR_MASTER !== 0) {
    return json({ erro: `Cada caixa master leva ${DISPLAYS_POR_MASTER} displays. Você escolheu ${nDisplays}: complete a caixa.` }, 400);
  }
  if (corpo?.caixas_master != null && Number(corpo.caixas_master) * DISPLAYS_POR_MASTER !== nDisplays) {
    return json({ erro: "O número de caixas master não bate com os displays escolhidos. Atualize a página." }, 400);
  }

  const { data: prods } = await sb.from("portal_produtos").select("*").in("produto_id", [...pedidos.keys()]).eq("ativo", true);
  if ((prods ?? []).length !== pedidos.size) return json({ erro: "Algum produto não está mais disponível. Atualize a página." }, 400);
  const itens = prods!.map((p: any) => ({
    produto_id: p.produto_id, codigo: p.codigo, nome: p.nome, quantidade: pedidos.get(p.produto_id)!, preco: Number(p.preco),
  }));
  const total = Number(itens.reduce((s, i) => s + i.quantidade * i.preco, 0).toFixed(2));

  const { data: ped, error } = await sb.from("portal_pedidos").insert({
    email, contato_id: u.contato_id, plano: u.plano, total,
    observacao: String(corpo?.observacao ?? "").slice(0, 500) || null,
  }).select().single();
  if (error) return json({ erro: "Não consegui registrar o pedido: " + error.message }, 500);
  await sb.from("portal_pedidos_itens").insert(itens.map((i) => ({ pedido_id: ped.id, ...i })));

  if (!vindiConfigurada()) {
    const { data } = await sb.from("portal_pedidos").update({
      erro: "Pagamento ainda não configurado (chave da Vindi). A equipe Bëlvor vai entrar em contato.",
    }).eq("id", ped.id).select().single();
    return json({ pedido: data });
  }

  let atual = ped;
  try {
    const bill = await criarFatura(sb, u, ped, itens);
    atual = await aplicarFatura(sb, ped, bill);
  } catch (e) {
    const { data } = await sb.from("portal_pedidos").update({ status: "erro", erro: String((e as Error).message).slice(0, 500) })
      .eq("id", ped.id).select().single();
    return json({ pedido: data, erro: "Não consegui gerar a cobrança. A equipe Bëlvor foi avisada pelo portal." }, 502);
  }
  if (atual.pronto_bling) {
    await enviarBling(sb, atual.id);
    const { data } = await sb.from("portal_pedidos").select("*").eq("id", atual.id).single();
    atual = data;
  }
  return json({ pedido: atual });
}

async function atualizar(pedido: any) {
  if (pedido.vindi_bill_id && vindiConfigurada() && !["cancelado"].includes(pedido.status)) {
    const bill = await vindiFatura(pedido.vindi_bill_id);
    pedido = await aplicarFatura(sb, pedido, bill);
  }
  if (pedido.pronto_bling && !pedido.bling_pedido_id) {
    await enviarBling(sb, pedido.id);
    const { data } = await sb.from("portal_pedidos").select("*").eq("id", pedido.id).single();
    pedido = data;
  }
  return pedido;
}

async function fila() {
  const res: any[] = [];
  // 1) pedidos esperando pagamento (pix/cartão) nos últimos 15 dias: reconsulta a Vindi
  const desde = new Date(Date.now() - 15 * 86400 * 1000).toISOString();
  const { data: esperando } = await sb.from("portal_pedidos").select("*")
    .eq("status", "aguardando_pagamento").not("vindi_bill_id", "is", null).gte("criado_em", desde).limit(50);
  for (const p of esperando ?? []) {
    try { await atualizar(p); res.push({ id: p.id, ok: true }); } catch (e) { res.push({ id: p.id, erro: String(e) }); }
  }
  // 2) prontos pro Bling e ainda não enviados
  const { data: prontos } = await sb.from("portal_pedidos").select("id").eq("pronto_bling", true).is("bling_pedido_id", null).limit(50);
  for (const p of prontos ?? []) res.push({ id: p.id, bling: await enviarBling(sb, p.id) });
  return res;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "método não suportado" }, 405);
  try {
    const quem = await quemChama(req);
    if (!quem) return json({ erro: "Faça login de novo." }, 401);
    const corpo = await req.json().catch(() => ({}));
    const acao = corpo?.acao ?? "criar";

    if (acao === "criar") {
      if (!quem.email) return json({ erro: "só PDV logado" }, 403);
      return await criar(quem.email, corpo);
    }
    if (acao === "fila") {
      if (!quem.admin) return json({ erro: "sem permissão" }, 403);
      return json({ fila: await fila() });
    }
    const id = Number(corpo?.pedido_id);
    const { data: ped } = await sb.from("portal_pedidos").select("*").eq("id", id).maybeSingle();
    if (!ped) return json({ erro: "pedido não encontrado" }, 404);
    if (!quem.admin && ped.email !== quem.email) return json({ erro: "sem permissão" }, 403);
    if (acao === "atualizar") return json({ pedido: await atualizar(ped) });
    if (acao === "cancelar") {
      if (!quem.admin) return json({ erro: "sem permissão" }, 403);
      const feito: string[] = [];
      try {
        if (ped.vindi_bill_id && vindiConfigurada()) {
          const bill = await vindiFatura(ped.vindi_bill_id);
          if (bill.status === "paid") return json({ erro: "A fatura já foi paga: estorne na Vindi antes de cancelar." }, 409);
          if (bill.status !== "canceled") { await cancelarFatura(ped.vindi_bill_id); feito.push("fatura Vindi cancelada"); }
        }
        // impede que a fila mande pro Bling depois
        await sb.from("portal_pedidos").update({ pronto_bling: false }).eq("id", id);
        if (ped.bling_pedido_id) { await cancelarPedidoBling(sb, ped.bling_pedido_id); feito.push("pedido do Bling cancelado"); }
      } catch (e) {
        const { data } = await sb.from("portal_pedidos").update({ erro: "Cancelamento incompleto: " + String((e as Error).message).slice(0, 400) })
          .eq("id", id).select().single();
        return json({ pedido: data, erro: String((e as Error).message) }, 502);
      }
      const motivo = String(corpo?.motivo ?? "").slice(0, 200);
      const { data } = await sb.from("portal_pedidos").update({
        status: "cancelado", vindi_status: ped.vindi_bill_id ? "canceled" : ped.vindi_status,
        erro: `Cancelado por ${quem.email ?? "serviço"}${motivo ? ": " + motivo : ""}`, atualizado_em: new Date().toISOString(),
      }).eq("id", id).select().single();
      return json({ pedido: data, feito });
    }
    if (acao === "reenviar") {
      if (!quem.admin) return json({ erro: "sem permissão" }, 403);
      // boleto sempre pode ir; pix/cartão só se pago
      if (!ped.pronto_bling && PRAZO_BOLETO[ped.plano]) await sb.from("portal_pedidos").update({ pronto_bling: true }).eq("id", id);
      const r = await enviarBling(sb, id);
      const { data } = await sb.from("portal_pedidos").select("*").eq("id", id).single();
      return json({ pedido: data, bling: r });
    }
    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) {
    console.error(e);
    return json({ erro: String((e as Error).message ?? e) }, 500);
  }
});
