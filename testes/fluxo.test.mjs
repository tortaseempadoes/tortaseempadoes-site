// Testes do fluxo de pagamento com PagBank, Telegram e WhatsApp simulados (nada real é chamado).
// Rodar: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.TE_ARMAZEM_MEMORIA = '1';
process.env.PAGBANK_TOKEN = 'token-de-teste';
process.env.PAGAMENTO_ONLINE = 'sim';
process.env.PAGBANK_NOTIFICACAO_CHAVE = 'chave-teste';
process.env.WA_TOKEN = 'wa-teste';
process.env.WA_PHONE_NUMBER_ID = '123';
process.env.SITE_PUBLICO = 'https://tortaseempadoes.com.br';
process.env.TELEGRAM_BOT_TOKEN = 'tg-teste';
process.env.TELEGRAM_CHAT_ID = '111, 222';

const checkouts = []; const pedidosPagBank = {}; const mensagens = []; let falharWhatsApp = false;
const telegramas = []; let falharTelegram = false;
let srv;
before(async () => {
  srv = http.createServer(async (req, res) => {
    let corpo = ''; for await (const c of req) corpo += c;
    const j = corpo ? JSON.parse(corpo) : {};
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/checkouts' && req.method === 'POST') {
      assert.equal(req.headers.authorization, 'Bearer token-de-teste');
      checkouts.push(j);
      return res.end(JSON.stringify({ id: 'CHEC_' + checkouts.length, links: [{ rel: 'PAY', href: 'https://pagamento.pagbank.com.br/pagamento?code=X' + checkouts.length, method: 'GET' }] }));
    }
    if (req.url.startsWith('/orders/')) {
      const o = pedidosPagBank[decodeURIComponent(req.url.slice(8))];
      if (!o) { res.statusCode = 404; return res.end('{}'); }
      return res.end(JSON.stringify(o));
    }
    if (req.url.startsWith('/v21.0/123/messages')) {
      if (falharWhatsApp) { res.statusCode = 500; return res.end('{"error":{}}'); }
      mensagens.push(j); return res.end('{"messages":[{"id":"wamid.1"}]}');
    }
    if (req.url === '/bottg-teste/sendMessage') {
      if (falharTelegram) { res.statusCode = 502; return res.end('{"ok":false,"description":"fora do ar"}'); }
      telegramas.push(j); return res.end('{"ok":true,"result":{"message_id":1}}');
    }
    res.statusCode = 404; res.end('{}');
  });
  await new Promise((r) => srv.listen(0, r));
  const url = 'http://127.0.0.1:' + srv.address().port;
  process.env.PAGBANK_API_URL = url; process.env.WA_API_URL = url; process.env.TELEGRAM_API_URL = url;
});
after(() => srv.close());

const criar = async (corpo) => (await import('../netlify/functions/criar-pagamento.mjs')).default(new Request('https://x/api/criar-pagamento', { method: 'POST', body: JSON.stringify(corpo) }));
const notificar = async (corpo, k = 'chave-teste') => (await import('../netlify/functions/pagbank-notificacao.mjs')).default(new Request('https://x/api/pagbank-notificacao?k=' + k, { method: 'POST', body: JSON.stringify(corpo) }));
const status = async (ref) => (await import('../netlify/functions/pedido-status.mjs')).default(new Request('https://x/api/pedido-status?ref=' + ref));

const amanha = (() => { const d = new Date(Date.now() + 2 * 864e5); return d.toISOString().slice(0, 10); })();
const base = {
  pagina: 'principal', nome: 'Maria Teste', whatsapp: '(92) 99999-0000', modo: 'Entrega',
  endereco: { cep: '69037-000', rua: 'Av. Coronel Teixeira', num: '100', comp: '', bairro: 'Ponta Negra', cidade: 'Manaus/AM' },
  data: amanha, hora: '15:00', obs: 'Sem cebola\nobrigada',
  itens: [{ id: 'e1', s: 1, o: [], x: [], q: 2, preco: 0.01 }, { id: 'bc', s: 0, o: [2], x: [true, false, true], q: 1 }],
};

test('recalcula o valor no servidor e ignora preço enviado pelo navegador', async () => {
  const r = await criar(base); const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  // 2x empadão frango grande 139,90 + bolo caseiro pequeno 65 + morangos 15 + calda 15 + frete Ponta Negra 25
  assert.equal(j.total, 2 * 139.9 + 65 + 15 + 15 + 25);
  const c = checkouts.at(-1);
  assert.equal(c.reference_id, j.ref);
  assert.equal(c.items.reduce((a, i) => a + i.unit_amount * i.quantity, 0), Math.round(j.total * 100));
  assert.ok(c.items.some((i) => i.reference_id === 'frete' && i.unit_amount === 2500));
  assert.deepEqual(c.payment_methods.map((m) => m.type), ['PIX', 'CREDIT_CARD']);
  assert.match(c.payment_notification_urls[0], /\/api\/pagbank-notificacao\?k=chave-teste$/);
  assert.match(c.redirect_url, new RegExp('/pedido/obrigado/\\?ref=' + j.ref + '$'));
});

test('bairro fora da tabela não pode pagar online', async () => {
  const r = await criar({ ...base, endereco: { ...base.endereco, bairro: 'Tarumã-Açu' } });
  assert.equal(r.status, 400); assert.match((await r.json()).erro, /combinada/);
});

test('produto inexistente, quantidade inválida e data em cima da hora são recusados', async () => {
  assert.equal((await criar({ ...base, itens: [{ id: 'nao-existe', s: 0, q: 1 }] })).status, 400);
  assert.equal((await criar({ ...base, itens: [{ id: 'e1', s: 9, q: 1 }] })).status, 400);
  assert.equal((await criar({ ...base, itens: [{ id: 'e1', s: 0, q: -3 }] })).status, 400);
  assert.equal((await criar({ ...base, data: new Date().toISOString().slice(0, 10) })).status, 400);
});

test('notificação falsa (chave errada) é recusada e não avisa ninguém', async () => {
  const antes = mensagens.length;
  const r = await notificar({ id: 'ORDE_FALSO' }, 'errada');
  assert.equal(r.status, 401); assert.equal(mensagens.length, antes);
});

test('pedido pago: confirma no PagBank, avisa a loja uma única vez e mostra status pago', async () => {
  const j = await (await criar(base)).json();
  // Primeiro aviso: ainda aguardando o Pix
  pedidosPagBank.ORDE_1 = { id: 'ORDE_1', reference_id: j.ref, charges: [{ status: 'WAITING', amount: { value: Math.round(j.total * 100) }, payment_method: { type: 'PIX' } }] };
  assert.equal(await (await notificar({ id: 'ORDE_1' })).text(), 'ainda não pago');
  assert.equal((await (await status(j.ref)).json()).status, 'aguardando');
  // Agora pago
  pedidosPagBank.ORDE_1.charges[0].status = 'PAID';
  const antes = mensagens.length; const antesTg = telegramas.length;
  assert.equal(await (await notificar({ id: 'ORDE_1', charges: [{ status: 'PAID' }] })).text(), 'avisado');
  assert.equal(mensagens.length, antes + 1);
  assert.equal(telegramas.length, antesTg + 2, 'Telegram para os dois ids');
  assert.deepEqual(telegramas.slice(-2).map((t) => t.chat_id), ['111', '222']);
  const tg = telegramas.at(-1);
  assert.equal(tg.parse_mode, 'HTML');
  assert.match(tg.text, new RegExp(j.ref)); assert.match(tg.text, /PEDIDO PAGO/);
  assert.match(tg.text, /2x Frango Cremoso – Grande/); assert.match(tg.text, /Ponta Negra/); assert.match(tg.text, /wa\.me\/5592999990000/);
  assert.match(tg.text, /Sem cebola obrigada/);
  const m = mensagens.at(-1);
  assert.equal(m.to, '5592993166508'); assert.equal(m.type, 'template');
  const params = m.template.components[0].parameters.map((p) => p.text);
  assert.equal(params[0], j.ref);
  assert.ok(params.every((t) => !/[\n\t]/.test(t)), 'parâmetros sem quebra de linha');
  assert.match(params[5], /valor integral\) · Pix$/);
  // PagBank reenvia o mesmo aviso: não duplica a mensagem
  assert.equal(await (await notificar({ id: 'ORDE_1' })).text(), 'já avisado');
  assert.equal(mensagens.length, antes + 1); assert.equal(telegramas.length, antesTg + 2);
  const st = await (await status(j.ref)).json();
  assert.equal(st.status, 'pago'); assert.equal(st.nome, undefined, 'status não expõe dados pessoais');
});

test('valor pago menor que o pedido não confirma', async () => {
  const j = await (await criar(base)).json();
  pedidosPagBank.ORDE_2 = { id: 'ORDE_2', reference_id: j.ref, charges: [{ status: 'PAID', amount: { value: 100 }, payment_method: { type: 'PIX' } }] };
  assert.equal(await (await notificar({ id: 'ORDE_2' })).text(), 'ainda não pago');
  assert.equal((await (await status(j.ref)).json()).status, 'aguardando');
});

test('se o WhatsApp falhar, responde erro para o PagBank tentar de novo e depois avisa', async () => {
  const j = await (await criar(base)).json();
  pedidosPagBank.ORDE_3 = { id: 'ORDE_3', reference_id: j.ref, charges: [{ status: 'PAID', amount: { value: Math.round(j.total * 100) }, payment_method: { type: 'CREDIT_CARD' } }] };
  falharWhatsApp = true; const antesTg = telegramas.length;
  assert.equal((await notificar({ id: 'ORDE_3' })).status, 500);
  assert.equal(telegramas.length, antesTg + 2, 'Telegram saiu mesmo com o WhatsApp fora');
  falharWhatsApp = false;
  const antes = mensagens.length;
  assert.equal(await (await notificar({ id: 'ORDE_3' })).text(), 'avisado');
  assert.equal(mensagens.length, antes + 1);
  assert.equal(telegramas.length, antesTg + 2, 'nova tentativa não repete o Telegram');
});

test('Menu de Natal: sinal de 50% e dia 24/12 sem horário', async () => {
  const r = await criar({ ...base, pagina: 'natal', itens: [{ id: 'n5', s: 0, o: [], q: 1 }], modo: 'Retirada', data: '2026-12-24', pagamento: 'sinal' }, );
  const j = await r.json();
  if (r.status === 400) { assert.match(j.erro, /Natal foram até|24h/); return; } // depois do prazo, recusa corretamente
  assert.equal(j.total, 135); assert.equal(j.cobrar, 67.5);
  const c = checkouts.at(-1);
  assert.equal(c.items.length, 1); assert.equal(c.items[0].unit_amount, 6750); assert.match(c.items[0].name, /Sinal 50%/);
});

test('só com Telegram (sem WhatsApp oficial) a loja é avisada; sem nenhum canal, o PagBank tenta de novo', async () => {
  const wa = [process.env.WA_TOKEN, process.env.WA_PHONE_NUMBER_ID];
  delete process.env.WA_TOKEN; delete process.env.WA_PHONE_NUMBER_ID;
  try {
    const j = await (await criar({ ...base, modo: 'Retirada', obs: '' })).json();
    pedidosPagBank.ORDE_4 = { id: 'ORDE_4', reference_id: j.ref, charges: [{ status: 'PAID', amount: { value: Math.round(j.total * 100) }, payment_method: { type: 'PIX' } }] };
    const antes = mensagens.length; const antesTg = telegramas.length;
    assert.equal(await (await notificar({ id: 'ORDE_4' })).text(), 'avisado');
    assert.equal(mensagens.length, antes); assert.equal(telegramas.length, antesTg + 2);
    assert.match(telegramas.at(-1).text, /Retirada na loja/);

    const tgId = process.env.TELEGRAM_CHAT_ID; delete process.env.TELEGRAM_CHAT_ID;
    const j2 = await (await criar(base)).json();
    pedidosPagBank.ORDE_5 = { id: 'ORDE_5', reference_id: j2.ref, charges: [{ status: 'PAID', amount: { value: Math.round(j2.total * 100) }, payment_method: { type: 'PIX' } }] };
    assert.equal((await notificar({ id: 'ORDE_5' })).status, 500);
    assert.equal((await (await status(j2.ref)).json()).status, 'pago', 'o pagamento fica registrado mesmo sem aviso');
    process.env.TELEGRAM_CHAT_ID = tgId;
    assert.equal(await (await notificar({ id: 'ORDE_5' })).text(), 'avisado');
  } finally { [process.env.WA_TOKEN, process.env.WA_PHONE_NUMBER_ID] = wa; }
});

test('texto do Telegram escapa caracteres especiais do cliente', async () => {
  const { textoPedido } = await import('../netlify/functions/lib/telegram.mjs');
  const t = textoPedido('TE-1', { pagina: 'principal', pagamento: 'integral', cobrar: 10, total: 10, frete: 0, modo: 'Retirada',
    cliente: { nome: '<b>Zé & Cia</b>', whatsapp: '92 99999-0000' }, linhas: [{ q: 1, nome: 'Bolo', detalhe: '', total: 10 }], data: '2026-12-30', obs: 'a<b' }, 'Pix');
  assert.match(t, /&lt;b&gt;Zé &amp; Cia&lt;\/b&gt;/); assert.match(t, /a&lt;b/);
});

test('Natal: 5% de desconto acima de 10 unidades de mini chocotone/mini guirlanda, sem mexer na entrega', async () => {
  const natal = { ...base, pagina: 'natal', data: '2026-12-30', hora: '' };
  // 11 mini chocotones (6 na caixinha de brigadeiro + 5 no saquinho de ninho) + 3 mini guirlandas (sem desconto: só 3)
  const r = await criar({ ...natal, itens: [{ id: 'n1', s: 0, o: [0], q: 6 }, { id: 'n1', s: 1, o: [1], q: 5 }, { id: 'n2', s: 0, o: [], q: 3 }] });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  // (6x25 + 5x18) com 5% = 142,50 + 85,50 = 228; guirlandas 3x28 = 84; entrega Ponta Negra 25 sem desconto
  assert.equal(j.total, 228 + 84 + 25);
  const c = checkouts.at(-1);
  assert.equal(c.items.find((i) => i.reference_id === 'frete').unit_amount, 2500);
  assert.equal(c.items.find((i) => i.reference_id === 'n1-0').unit_amount, 2375);
  assert.equal(c.items.find((i) => i.reference_id === 'n2-2').unit_amount, 2800);
  // exatamente 10 unidades: sem desconto
  const j10 = await (await criar({ ...natal, itens: [{ id: 'n2', s: 0, o: [], q: 10 }] })).json();
  assert.equal(j10.total, 10 * 28 + 25);
  const j11 = await (await criar({ ...natal, itens: [{ id: 'n2', s: 0, o: [], q: 11 }] })).json();
  assert.equal(j11.total, Math.round((11 * 26.6 + 25) * 100) / 100);
});
