// Portal B2B — pedidos dos PDVs, seguindo a política comercial B2B.
// Ações (POST JSON):
//   { acao: "criar", itens: [{produto_id, quantidade}], caixas_master, pagamento: "pix"|"cartao"|"boleto", parcelas?,
//     envio?: "mandae_economico"|"mandae_rapido"|"coleta", observacao?, contato_id?, frete?: "CIF"|"FOB" }
//       (contato_id e frete só para admin: pedido em nome daquela loja do Bling; frete negociado)
//   { acao: "atualizar", pedido_id }   → dono do pedido ou admin: reconsulta a Vindi
//   { acao: "reenviar", pedido_id }    → admin: tenta mandar pro Bling de novo
//   { acao: "cancelar", pedido_id, motivo? } → admin: cancela fatura(s) Vindi e pedido no Bling
//   { acao: "fila" }                   → serviço (belvor-sync) ou admin
import {
  aplicarFatura, admin, CARTAO_MAX_PARCELAS, cancelarFatura, cancelarPedidoBling, CORS, criarFatura, DISPLAYS_POR_MASTER,
  ehBoleto, emailDoPortal, enviarBling, ENVIOS, freteCIF, json, parcelasBoleto, PIX_DESCONTO, precoUnidade, tokenDe,
  vindiConfigurada, vindiFatura,
} from "../_shared/core.ts";

const sb = admin();

// Quem chama: o belvor-sync (chave de serviço deste projeto) ou alguém logado no portal (login do projeto portal-b2b)
async function quemChama(req: Request) {
  const token = tokenDe(req);
  if (!token) return null;
  if (token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return { servico: true, email: null, admin: true };
  const email = await emailDoPortal(token);
  if (!email) return null;
  const { data: ehAdmin } = await sb.rpc("portal_admin_email", { p_email: email });
  return { servico: false, email, admin: !!ehAdmin };
}

const r2 = (v: number) => Math.round(v * 100) / 100;

// De quem é a compra: admin escolhe a loja (contato_id do Bling); conta de loja compra para a própria loja
async function compradorDe(email: string, ehAdmin: boolean, corpo: any) {
  const contato = Number(corpo?.contato_id) || null;
  if (ehAdmin && contato) {
    const { data: c } = await sb.from("contatos").select("id, nome").eq("id", contato).maybeSingle();
    if (!c) return null;
    // reaproveita o cadastro Vindi da loja, se ela já tiver acesso ao portal
    const { data: dono } = await sb.from("portal_usuarios").select("*").eq("contato_id", contato).eq("ativo", true)
      .order("criado_em").limit(1).maybeSingle();
    return { email: dono?.email ?? email, contato_id: contato, nome: c.nome, vindi_customer_id: dono?.vindi_customer_id ?? null, feito_por: email };
  }
  const { data: u } = await sb.from("portal_usuarios").select("*").eq("email", email).eq("ativo", true).maybeSingle();
  return u ? { ...u, feito_por: null } : null;
}

async function criar(email: string, ehAdmin: boolean, corpo: any) {
  const u = await compradorDe(email, ehAdmin, corpo);
  if (!u) return json({ erro: ehAdmin ? "Escolha a loja (cliente do Bling) para quem é o pedido." : "Seu acesso ao portal não está liberado." }, 403);
  const { data: cond } = await sb.rpc("portal_condicoes", { p_contato: u.contato_id });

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
  const caixas = nDisplays / DISPLAYS_POR_MASTER;
  if (corpo?.caixas_master != null && Number(corpo.caixas_master) !== caixas) {
    return json({ erro: "O número de caixas master não bate com os displays escolhidos. Atualize a página." }, 400);
  }

  const { data: ativos } = await sb.from("portal_produtos").select("*").eq("ativo", true);
  const prods = (ativos ?? []).filter((p: any) => pedidos.has(p.produto_id));
  if (prods.length !== pedidos.size) return json({ erro: "Algum produto não está mais disponível. Atualize a página." }, 400);

  // 1º pedido: caixa master mista, 1 display de cada sabor por caixa
  if (cond?.primeiro_pedido && (ativos ?? []).some((p: any) => (pedidos.get(p.produto_id) ?? 0) !== caixas)) {
    return json({ erro: "No primeiro pedido cada caixa master vai mista, com 1 display de cada sabor." }, 400);
  }

  // preço da faixa de volume, igual para todas as unidades do pedido
  const un = precoUnidade(caixas);
  const itens = prods.map((p: any) => ({
    produto_id: p.produto_id, codigo: p.codigo, nome: p.nome, quantidade: pedidos.get(p.produto_id)!,
    preco: r2(un * Number(p.unidades || 12)),
  }));
  const subtotal = r2(itens.reduce((s, i) => s + i.quantidade * i.preco, 0));

  const pagamento = String(corpo?.pagamento ?? "");
  let parcelas = 1, desconto = 0;
  if (pagamento === "pix") desconto = r2(subtotal * PIX_DESCONTO);
  else if (pagamento === "cartao") {
    parcelas = Math.floor(Number(corpo?.parcelas) || 1);
    if (parcelas < 1 || parcelas > CARTAO_MAX_PARCELAS) return json({ erro: `Cartão: até ${CARTAO_MAX_PARCELAS} parcelas.` }, 400);
  } else if (pagamento === "boleto") {
    if (!cond?.boleto_ok) return json({ erro: cond?.boleto_motivo ?? "Boleto não disponível para sua loja." }, 400);
    parcelas = parcelasBoleto(subtotal);
  } else return json({ erro: "Escolha a forma de pagamento." }, 400);
  const total = r2(subtotal - desconto);

  // envio: Mandaê Econômico (padrão), Mandaê Rápido ou coleta pela transportadora da loja
  const envio = ENVIOS[String(corpo?.envio ?? "")] ? String(corpo.envio) : "mandae_economico";
  // frete por conta: pela política (mínimo de caixas por UF); coleta é sempre da loja; admin pode mudar (negociação)
  let cif = envio !== "coleta" && freteCIF(cond?.uf ?? null, caixas);
  if (ehAdmin && (corpo?.frete === "CIF" || corpo?.frete === "FOB")) cif = corpo.frete === "CIF";

  const { data: ped, error } = await sb.from("portal_pedidos").insert({
    email: u.email, feito_por: u.feito_por, contato_id: u.contato_id, plano: pagamento, parcelas, total, subtotal, desconto,
    caixas_master: caixas, preco_unidade: un, envio, frete: cif ? "CIF" : "FOB",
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
    const { bill, parcelas: det } = await criarFatura(sb, u, ped, itens);
    if (det) {
      await sb.from("portal_pedidos").update({ parcelas_detalhe: det }).eq("id", ped.id);
      ped.parcelas_detalhe = det;
    }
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
    // boleto parcelado: reconsulta cada parcela e aplica a 1ª por último (ela decide a situação do pedido)
    const det = Array.isArray(pedido.parcelas_detalhe) ? pedido.parcelas_detalhe : [];
    if (det.length > 1) {
      const lista = [];
      for (const p of det) {
        const b = await vindiFatura(p.bill_id);
        lista.push({ ...p, status: b.status, boleto_url: b?.charges?.[0]?.print_url ?? p.boleto_url });
      }
      pedido.parcelas_detalhe = lista;
    }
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
      return await criar(quem.email, quem.admin, corpo);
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
          const ids = Array.isArray(ped.parcelas_detalhe) && ped.parcelas_detalhe.length
            ? ped.parcelas_detalhe.map((p: any) => Number(p.bill_id)) : [Number(ped.vindi_bill_id)];
          for (const b of ids) {
            const bill = await vindiFatura(b);
            if (bill.status === "paid") return json({ erro: `A fatura ${b} já foi paga: estorne na Vindi antes de cancelar.` }, 409);
          }
          for (const b of ids) {
            const bill = await vindiFatura(b);
            if (bill.status !== "canceled") { await cancelarFatura(b); feito.push(`fatura Vindi ${b} cancelada`); }
          }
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
      if (!ped.pronto_bling && ehBoleto(ped.plano) && ped.status !== "erro") {
        await sb.from("portal_pedidos").update({ pronto_bling: true }).eq("id", id);
      }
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
