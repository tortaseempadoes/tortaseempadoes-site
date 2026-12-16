// POST /api/criar-pagamento
// Recebe o carrinho do site, recalcula tudo, guarda o pedido e cria o Checkout PagBank (Pix, crédito e, se liberado, débito).
// Responde { ref, url } com o link da página de pagamento do PagBank.
import { montarPedido, novaReferencia, centavos, LOJA } from './lib/pedido.mjs';
import { criarCheckout, linkPagamento, ambiente } from './lib/pagbank.mjs';
import { salvarPedido } from './lib/armazem.mjs';

const json = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const nomeItem = (s) => s.replace(/\s+/g, ' ').trim().slice(0, 64);

export default async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'Use POST.' });
  let entrada;
  if (process.env.PAGAMENTO_ONLINE !== 'sim') return json(503, { erro: 'Pagamento online ainda não está ativo. Envie o pedido pelo WhatsApp.' });
  try { entrada = await req.json(); } catch { return json(400, { erro: 'Pedido inválido.' }); }

  let pedido;
  try { pedido = montarPedido(entrada); } catch (e) {
    if (e.publico) return json(400, { erro: e.message });
    console.error('montarPedido', e); return json(500, { erro: 'Não foi possível montar o pedido.' });
  }

  const site = (process.env.SITE_PUBLICO || process.env.URL || 'https://tortaseempadoes.com.br').replace(/\/$/, '');
  const ref = novaReferencia();
  const chave = process.env.PAGBANK_NOTIFICACAO_CHAVE || '';

  // Itens enviados ao PagBank. No sinal de 50%, vai um item único com o valor do sinal.
  const items = pedido.pagamento === 'sinal'
    ? [{ reference_id: 'sinal', name: nomeItem(`Sinal 50% – pedido ${ref}`), quantity: 1, unit_amount: centavos(pedido.cobrar) }]
    : [
        ...pedido.linhas.map((l, i) => ({ reference_id: `${l.id}-${i}`, name: nomeItem(l.nome + (l.detalhe ? ' – ' + l.detalhe : '')), quantity: l.q, unit_amount: centavos(l.unit) })),
        ...(pedido.frete > 0 ? [{ reference_id: 'frete', name: nomeItem('Taxa de entrega – ' + pedido.endereco.bairro), quantity: 1, unit_amount: centavos(pedido.frete) }] : []),
      ];
  const somaItens = items.reduce((a, it) => a + it.unit_amount * it.quantity, 0);
  if (somaItens !== centavos(pedido.cobrar)) { console.error('soma divergente', somaItens, pedido.cobrar); return json(500, { erro: 'Erro ao calcular o valor. Tente novamente.' }); }

  const metodos = (process.env.PAGBANK_METODOS || 'PIX,CREDIT_CARD').split(',').map((m) => m.trim().toUpperCase()).filter(Boolean);
  const parcelas = process.env.PAGBANK_PARCELAS_MAX;
  const corpo = {
    reference_id: ref,
    customer_modifiable: true,
    items,
    payment_methods: metodos.map((type) => ({ type })),
    ...(parcelas && metodos.includes('CREDIT_CARD') ? { payment_methods_configs: [{ type: 'CREDIT_CARD', config_options: [{ option: 'INSTALLMENTS_LIMIT', value: String(parcelas) }] }] } : {}),
    soft_descriptor: (process.env.PAGBANK_DESCRICAO_FATURA || 'TORTASEMPADOES').slice(0, 17),
    redirect_url: `${site}/pedido/obrigado/?ref=${ref}`,
    payment_notification_urls: [`${site}/api/pagbank-notificacao${chave ? '?k=' + encodeURIComponent(chave) : ''}`],
  };

  await salvarPedido(ref, { ref, criadoEm: new Date().toISOString(), status: 'aguardando', ambiente: ambiente(), ...pedido });

  let checkout;
  try { checkout = await criarCheckout(corpo); } catch (e) {
    console.error('criarCheckout', e.message, JSON.stringify(e.detalhe || {}));
    return json(502, { erro: 'O PagBank não respondeu agora. Tente de novo ou envie o pedido pelo WhatsApp.' });
  }
  const url = linkPagamento(checkout);
  if (!url) { console.error('sem link PAY', JSON.stringify(checkout)); return json(502, { erro: 'O PagBank não devolveu o link de pagamento.' }); }

  await salvarPedido(ref, { ref, criadoEm: new Date().toISOString(), status: 'aguardando', ambiente: ambiente(), checkoutId: checkout.id, ...pedido });
  return json(200, { ref, url, cobrar: pedido.cobrar, total: pedido.total, loja: LOJA.whatsapp });
};

export const config = { path: '/api/criar-pagamento' };
