// Webhook da Vindi. Não confia no conteúdo recebido: pega só o id da fatura,
// consulta a fatura direto na API da Vindi e aplica ao pedido do portal.
// Eventos cadastrados na Vindi: bill_paid, bill_canceled, charge_rejected → .../functions/v1/vindi-webhook
import { admin, aplicarFatura, aplicarParcela, enviarBling, vindiConfigurada, vindiFatura } from "../_shared/core.ts";

const sb = admin();

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const corpo = await req.json().catch(() => ({}));
  const d = corpo?.event?.data ?? {};
  const billId = Number(d?.bill?.id ?? d?.charge?.bill?.id ?? 0);
  if (!billId || !vindiConfigurada()) return new Response("ignorado", { status: 200 });

  // fatura principal do pedido, ou uma das parcelas 2..n de um boleto parcelado
  let { data: ped } = await sb.from("portal_pedidos").select("*").eq("vindi_bill_id", billId).maybeSingle();
  let parcela = false;
  if (!ped) {
    const { data } = await sb.from("portal_pedidos").select("*")
      .contains("parcelas_detalhe", [{ bill_id: billId }]).maybeSingle();
    ped = data; parcela = !!data;
  }
  if (!ped) return new Response("não é do portal", { status: 200 });
  try {
    const bill = await vindiFatura(billId);
    if (parcela) { await aplicarParcela(sb, ped, bill); return new Response("ok", { status: 200 }); }
    const atual = await aplicarFatura(sb, ped, bill);
    if (atual?.pronto_bling && !atual.bling_pedido_id) await enviarBling(sb, atual.id);
    return new Response("ok", { status: 200 });
  } catch (e) {
    console.error("vindi-webhook", billId, e);
    return new Response("erro", { status: 500 }); // a Vindi tenta de novo
  }
});
