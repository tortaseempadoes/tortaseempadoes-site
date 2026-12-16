// Envio do aviso de pedido pago para o WhatsApp da loja pela API oficial do WhatsApp (Meta Cloud API).
// Mensagens iniciadas pela empresa precisam de um modelo (template) aprovado pela Meta.
// Variáveis de ambiente: WA_TOKEN, WA_PHONE_NUMBER_ID, WA_DESTINO, WA_TEMPLATE, WA_IDIOMA, WA_API_VERSAO.
import { brl, enderecoTexto, dataTexto } from './pedido.mjs';

// A Meta não aceita quebra de linha, tabulação nem 4+ espaços seguidos dentro das variáveis do modelo.
const limpar = (s, max = 600) => String(s || '-').replace(/[\r\n\t]+/g, ' · ').replace(/ {4,}/g, '   ').trim().slice(0, max) || '-';

export function parametrosModelo(ref, p, metodo) {
  const itens = p.linhas.map((l) => `${l.q}x ${l.nome}${l.detalhe ? ' (' + l.detalhe + ')' : ''}`).join('; ');
  const recebimento = p.modo === 'Entrega' ? `Entrega – ${enderecoTexto(p)} – frete ${brl(p.frete)}` : 'Retirada na loja';
  const pago = p.pagamento === 'sinal'
    ? `${brl(p.cobrar)} (sinal de 50% · total do pedido ${brl(p.total)})`
    : `${brl(p.cobrar)} (valor integral)`;
  return [
    ref,
    `${p.cliente.nome} · WhatsApp ${p.cliente.whatsapp}`,
    itens,
    recebimento,
    dataTexto(p),
    `${pago}${metodo ? ' · ' + metodo : ''}`,
    p.obs || '-',
  ].map((v) => limpar(v));
}

export async function avisarLoja(ref, p, metodo) {
  const { WA_TOKEN, WA_PHONE_NUMBER_ID } = process.env;
  if (!WA_TOKEN || !WA_PHONE_NUMBER_ID) throw new Error('WhatsApp não configurado (WA_TOKEN / WA_PHONE_NUMBER_ID).');
  const destino = (process.env.WA_DESTINO || '5592993166508').replace(/\D/g, '');
  const versao = process.env.WA_API_VERSAO || 'v21.0';
  const corpo = {
    messaging_product: 'whatsapp',
    to: destino,
    type: 'template',
    template: {
      name: process.env.WA_TEMPLATE || 'pedido_pago_site',
      language: { code: process.env.WA_IDIOMA || 'pt_BR' },
      components: [{ type: 'body', parameters: parametrosModelo(ref, p, metodo).map((text) => ({ type: 'text', text })) }],
    },
  };
  const r = await fetch(`${process.env.WA_API_URL || 'https://graph.facebook.com'}/${versao}/${WA_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + WA_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('WhatsApp respondeu ' + r.status); e.detalhe = json; throw e; }
  return json;
}
