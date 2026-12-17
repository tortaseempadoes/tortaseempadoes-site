// POST /api/pagbank-notificacao
// O PagBank avisa aqui quando o pagamento muda de status. Este aviso NÃO é tomado como verdade:
// o pedido é consultado de novo na API do PagBank com o token da loja, e só se estiver PAGO
// (no valor esperado e com a mesma referência) o pedido é marcado como pago e a loja é avisada (Telegram e/ou WhatsApp oficial, conforme configurado).
import { consultarPedido, totalPago, metodoPago } from './lib/pagbank.mjs';
import { lerPedido, salvarPedido } from './lib/armazem.mjs';
import { avisarLoja as avisarWhatsApp } from './lib/whatsapp.mjs';
import { avisarTelegram, telegramConfigurado } from './lib/telegram.mjs';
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

  // Canais de aviso configurados; cada um é enviado uma vez só (fica marcado no pedido).
  const canais = [];
  if (telegramConfigurado()) canais.push(['telegram', avisarTelegram]);
  if (process.env.WA_TOKEN && process.env.WA_PHONE_NUMBER_ID) canais.push(['whatsapp', avisarWhatsApp]);
  if (!canais.length) {
    console.error('Nenhum canal de aviso configurado (Telegram ou WhatsApp). Pedido pago:', ref);
    await salvarPedido(ref, { ...atualizado, erroAviso: 'nenhum canal configurado' });
    return new Response('pago, mas nenhum canal de aviso está configurado', { status: 500 });
  }
  const avisos = { ...(pedido.avisos || {}) }; const falhas = [];
  for (const [nome, enviar] of canais) {
    if (avisos[nome]) continue;
    try { await enviar(ref, atualizado, metodo); avisos[nome] = new Date().toISOString(); }
    catch (e) { console.error('aviso ' + nome, e.message, JSON.stringify(e.detalhe || {})); falhas.push(nome + ': ' + e.message); }
  }
  if (falhas.length) {
    await salvarPedido(ref, { ...atualizado, avisos, erroAviso: falhas.join(' | ') });
    return new Response('pago, mas o aviso falhou: ' + falhas.join(' | '), { status: 500 }); // nova tentativa do PagBank reenvia só o que falhou
  }
  await salvarPedido(ref, { ...atualizado, avisos, lojaAvisada: true, avisadaEm: new Date().toISOString(), erroAviso: undefined });
  return ok('avisado');
};

export const config = { path: '/api/pagbank-notificacao' };
