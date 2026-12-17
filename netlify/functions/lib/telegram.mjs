// Aviso de pedido pago pelo Telegram (Bot API oficial, gratuita).
// Variáveis de ambiente: TELEGRAM_BOT_TOKEN (do @BotFather, secreto) e TELEGRAM_CHAT_ID
// (um ou mais ids separados por vírgula; cada pessoa precisa ter apertado "Iniciar" no bot antes).
import { brl, enderecoTexto, dataTexto } from './pedido.mjs';

const h = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export function textoPedido(ref, p, metodo) {
  const fone = String(p.cliente.whatsapp || '').replace(/\D/g, '');
  const foneLink = fone ? `<a href="https://wa.me/${fone.length <= 11 ? '55' + fone : fone}">${h(p.cliente.whatsapp)}</a>` : '-';
  const pago = p.pagamento === 'sinal'
    ? `${brl(p.cobrar)} (sinal de 50% · total ${brl(p.total)} · falta ${brl(p.total - p.cobrar)})`
    : `${brl(p.cobrar)} (valor integral)`;
  const L = [
    `✅ <b>PEDIDO PAGO PELO SITE</b>${p.pagina === 'natal' ? ' · Menu de Natal' : ''}`,
    `<b>${h(ref)}</b>`,
    '',
    `💰 <b>${h(pago)}</b>${metodo ? ' · ' + h(metodo) : ''}`,
    '',
    `👤 ${h(p.cliente.nome)}`,
    `📱 ${foneLink}`,
    '',
    '📦 <b>Itens</b>',
    ...p.linhas.map((l) => `• ${l.q}x ${h(l.nome)}${l.detalhe ? ' – ' + h(l.detalhe) : ''} — ${brl(l.total)}${l.descontoPct ? ` (${l.descontoPct}% de desconto)` : ''}`),
    ...(p.desconto > 0 ? [`🏷️ Desconto aplicado: − ${brl(p.desconto)}`] : []),
    '',
    p.modo === 'Entrega'
      ? `🚚 <b>Entrega</b> (frete ${brl(p.frete)})\n${h(enderecoTexto(p))}`
      : '🏪 <b>Retirada na loja</b>',
    `📅 ${h(dataTexto(p))}`,
  ];
  if (p.obs) L.push('', `📝 ${h(p.obs)}`);
  return L.join('\n').slice(0, 4000);
}

export const telegramConfigurado = () => !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);

export async function avisarTelegram(ref, p, metodo) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const ids = String(process.env.TELEGRAM_CHAT_ID || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!token || !ids.length) throw new Error('Telegram não configurado (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID).');
  const base = process.env.TELEGRAM_API_URL || 'https://api.telegram.org';
  const text = textoPedido(ref, p, metodo);
  let enviados = 0; const erros = [];
  for (const chat_id of ids) {
    const r = await fetch(`${base}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    }).catch((e) => ({ ok: false, status: 0, json: async () => ({ description: e.message }) }));
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok !== false) enviados++; else erros.push(`${chat_id}: ${r.status} ${j.description || ''}`.trim());
  }
  if (!enviados) { const e = new Error('Telegram falhou'); e.detalhe = erros; throw e; }
  if (erros.length) console.warn('Telegram: alguns destinos falharam', erros);
  return { enviados };
}
