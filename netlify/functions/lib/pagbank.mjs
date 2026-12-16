// Chamadas à API do PagBank. O token fica só na variável de ambiente PAGBANK_TOKEN (configurada no Netlify).
const BASES = { producao: 'https://api.pagseguro.com', sandbox: 'https://sandbox.api.pagseguro.com' };

export const ambiente = () => (process.env.PAGBANK_AMBIENTE === 'producao' ? 'producao' : 'sandbox');
const base = () => process.env.PAGBANK_API_URL || BASES[ambiente()];

async function chamar(metodo, caminho, corpo) {
  const token = process.env.PAGBANK_TOKEN;
  if (!token) throw new Error('PAGBANK_TOKEN não configurado no Netlify.');
  const r = await fetch(base() + caminho, {
    method: metodo,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  let json; try { json = txt ? JSON.parse(txt) : {}; } catch { json = { bruto: txt }; }
  if (!r.ok) { const e = new Error(`PagBank ${metodo} ${caminho} respondeu ${r.status}`); e.detalhe = json; throw e; }
  return json;
}

export const criarCheckout = (corpo) => chamar('POST', '/checkouts', corpo);
export const consultarPedido = (id) => chamar('GET', '/orders/' + encodeURIComponent(id));

export function linkPagamento(checkout) {
  const l = (checkout.links || []).find((x) => String(x.rel).toUpperCase() === 'PAY');
  return l && l.href;
}

/** Soma, em centavos, das cobranças pagas de um pedido do PagBank. */
export function totalPago(order) {
  return (order.charges || [])
    .filter((c) => String(c.status).toUpperCase() === 'PAID')
    .reduce((a, c) => a + Number((c.amount && (c.amount.summary?.paid ?? c.amount.value)) || 0), 0);
}

export function metodoPago(order) {
  const c = (order.charges || []).find((x) => String(x.status).toUpperCase() === 'PAID');
  const t = c && c.payment_method && String(c.payment_method.type).toUpperCase();
  return { PIX: 'Pix', CREDIT_CARD: 'Cartão de crédito', DEBIT_CARD: 'Cartão de débito', BOLETO: 'Boleto' }[t] || t || '';
}
