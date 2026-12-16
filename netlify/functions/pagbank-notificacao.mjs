// POST /api/pagbank-notificacao
// O PagBank avisa aqui quando o pagamento muda de status. Este aviso NÃO é tomado como verdade:
// o pedido é consultado de novo na API do PagBank com o token da loja, e só se estiver PAGO
// (no valor esperado e com a mesma referência) o pedido é marcado como pago e enviado ao WhatsApp da loja.
import { consultarPedido, totalPago, metodoPago } from './lib/pagbank.mjs';
import { lerPedido, salvarPedido } from './lib/armazem.mjs';
import { avisarLoja } from './lib/whatsapp.mjs';
import { centavos } from './lib/pedido.mjs';

const ok = (msg = 'ok') => new Response(msg, { status: 200 });

export default async (req) => {
  if (req.method !== 'POST') return new Response('Use POST.', { status: 405 });
  const chave = process.env.PAGBANK_NOTIFICACAO_CHAVE;
  if (chave && new URL(req.url).searchParams.get('k') !== chave) return new Response('chave inválida', { status: 401 });

  let corpo;
  try { corpo = await req.json(); } catch { return new Response('corpo inválido', { status: 400 }); }
  const orderId = String(corpo.id || '');
  if (!/^ORDE_/.test(orderId)) return ok('ignorado'); // só tratamos notificações de pedido (ORDE_...)

  let order;
  try { order = await consultarPedido(orderId); } catch (e) {
    console.error('consultarPedido', e.message, JSON.stringify(e.detalhe || {}));
    return new Response('falha ao consultar o PagBank', { status: 502 }); // o PagBank tenta de novo
  }

  const ref = String(order.reference_id || '');
  const pedido = ref && (await lerPedido(ref));
  if (!pedido) { console.warn('pedido desconhecido', ref, orderId); return ok('pedido desconhecido'); }

  const pago = totalPago(order);
  if (pago < centavos(pedido.cobrar)) {
    await salvarPedido(ref, { ...pedido, ultimoStatusPagBank: (order.charges || []).map((c) => c.status).join(',') || 'sem cobrança', orderId });
    return ok('ainda não pago');
  }

  const metodo = metodoPago(order);
  const atualizado = { ...pedido, status: 'pago', pagoEm: pedido.pagoEm || new Date().toISOString(), orderId, metodo, valorPagoCentavos: pago };
  if (pedido.lojaAvisada) { await salvarPedido(ref, atualizado); return ok('já avisado'); }
  await salvarPedido(ref, atualizado);

  try {
    await avisarLoja(ref, atualizado, metodo);
  } catch (e) {
    console.error('avisarLoja', e.message, JSON.stringify(e.detalhe || {}));
    await salvarPedido(ref, { ...atualizado, erroAviso: e.message });
    return new Response('pago, mas o aviso no WhatsApp falhou', { status: 500 }); // nova tentativa do PagBank reenvia o aviso
  }
  await salvarPedido(ref, { ...atualizado, lojaAvisada: true, avisadaEm: new Date().toISOString(), erroAviso: undefined });
  return ok('avisado');
};

export const config = { path: '/api/pagbank-notificacao' };
