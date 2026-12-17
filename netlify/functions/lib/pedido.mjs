// Regras do pedido: recalcula preços, frete e datas no servidor a partir de dados/catalogo.json.
// Nada que vem do navegador é usado como preço: só ids, tamanhos, opções e quantidades.
import catalogo from './catalogo-dados.mjs';

export const LOJA = catalogo.loja;

export const norm = (s) => String(s || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\bdez\b/g, '10')
  .replace(/\bn(ossa)?\.? ?s(enhora|ra)?\.? /g, 'nossa senhora ')
  .replace(/[^a-z0-9]+/g, ' ').trim();

const FRETE = {};
for (const [valor, lista] of catalogo.frete) for (const b of lista.split('|')) FRETE[norm(b)] = valor;

/** Taxa de entrega em reais, 0 na retirada, ou null quando é "a combinar". */
export function taxaEntrega(modo, bairro, cidade) {
  if (modo === 'Retirada') return 0;
  if (!/manaus/.test(norm(cidade))) return null;
  const v = FRETE[norm(bairro)];
  return v == null ? null : v;
}

export const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const centavos = (v) => Math.round(v * 100);

// Data de hoje em Manaus (UTC-4), no formato AAAA-MM-DD.
export function hojeManaus(agora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
}
const somaDia = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fmtData = (iso) => iso.split('-').reverse().join('/');

class ErroPedido extends Error { constructor(msg) { super(msg); this.publico = true; } }
const exigir = (cond, msg) => { if (!cond) throw new ErroPedido(msg); };
const texto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Valida o pedido enviado pelo site e devolve um pedido "limpo", com valores calculados aqui.
 * entrada: { pagina, itens:[{id,s,o,x,q}], nome, whatsapp, modo, endereco:{cep,rua,num,comp,bairro,cidade}, data, hora, obs, pagamento }
 */
export function montarPedido(entrada, agora = new Date()) {
  exigir(entrada && typeof entrada === 'object', 'Pedido inválido.');
  const pagina = entrada.pagina === 'natal' ? 'natal' : 'principal';
  const cat = catalogo[pagina];
  const porId = Object.fromEntries(cat.P.map((p) => [p.id, p]));

  const itens = Array.isArray(entrada.itens) ? entrada.itens.slice(0, 60) : [];
  exigir(itens.length > 0, 'Adicione pelo menos um produto ao carrinho.');
  const linhas = itens.map((it) => {
    const p = porId[it && it.id];
    exigir(p, 'Um dos produtos não está mais no cardápio. Atualize a página.');
    const s = Number(it.s);
    exigir(Number.isInteger(s) && s >= 0 && s < p.s.length, 'Tamanho inválido em ' + p.n + '.');
    const q = Number(it.q);
    exigir(Number.isInteger(q) && q >= 1 && q <= 200, 'Quantidade inválida em ' + p.n + '.');
    const ops = (p.o || []).map((o, k) => {
      const idx = Number((it.o || [])[k] ?? 0);
      exigir(Number.isInteger(idx) && idx >= 0 && idx < o[1].length, 'Opção inválida em ' + p.n + '.');
      return o[0] + ': ' + o[1][idx];
    });
    const adicionais = (p.x || []).filter((x, k) => (it.x || [])[k] === true);
    const unit = p.s[s].p + adicionais.reduce((a, x) => a + x[1], 0);
    const partes = [];
    if (p.s.length > 1 || p.cat === 'centos') partes.push(p.s[s].l);
    partes.push(...ops);
    if (adicionais.length) partes.push('Adicional: ' + adicionais.map((x) => x[0]).join(', '));
    return { id: p.id, nome: p.n, detalhe: partes.join(' · '), q, unit, total: Math.round(unit * q * 100) / 100 };
  });

  // Desconto por quantidade (campo "promo" no catálogo): vale sobre o produto, nunca sobre a entrega.
  const qtdPorId = {};
  linhas.forEach((l) => { qtdPorId[l.id] = (qtdPorId[l.id] || 0) + l.q; });
  let desconto = 0;
  linhas.forEach((l) => {
    const pr = porId[l.id].promo;
    if (!pr || qtdPorId[l.id] < pr.min) return;
    const cheio = l.total;
    l.unitCheio = l.unit;
    l.unit = Math.round(l.unit * (100 - pr.pct)) / 100;
    l.total = Math.round(l.unit * l.q * 100) / 100;
    l.descontoPct = pr.pct;
    desconto += cheio - l.total;
  });
  desconto = Math.round(desconto * 100) / 100;

  const nome = texto(entrada.nome, 80);
  exigir(nome.length >= 2, 'Informe seu nome.');
  const whatsapp = String(entrada.whatsapp || '').replace(/\D/g, '');
  exigir(whatsapp.length >= 10 && whatsapp.length <= 13, 'Informe um WhatsApp com DDD para contato.');

  const modo = entrada.modo === 'Retirada' ? 'Retirada' : 'Entrega';
  const e = entrada.endereco || {};
  const endereco = { cep: texto(e.cep, 9), rua: texto(e.rua, 120), num: texto(e.num, 20), comp: texto(e.comp, 80), bairro: texto(e.bairro, 60), cidade: texto(e.cidade, 60) };
  if (modo === 'Entrega') {
    exigir(endereco.cep.replace(/\D/g, '').length === 8, 'Informe o CEP de entrega.');
    exigir(endereco.rua && endereco.bairro, 'Informe a rua e o bairro.');
    exigir(endereco.num, 'Informe o número da casa.');
  }
  const frete = taxaEntrega(modo, endereco.bairro, endereco.cidade);
  exigir(frete != null, 'A taxa de entrega para o seu bairro é combinada pelo WhatsApp. Use "Enviar pelo WhatsApp" para fazer este pedido.');

  const data = String(entrada.data || '');
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(data), 'Escolha a data da encomenda.');
  const hoje = hojeManaus(agora);
  exigir(data >= somaDia(hoje, 1), 'Encomendas precisam de no mínimo 24h de antecedência.');
  let hora = /^\d{2}:\d{2}$/.test(entrada.hora || '') ? entrada.hora : '';
  let faixa = '';
  if (pagina === 'natal') {
    const r = cat.regras;
    if (data >= r.janela_natal[0] && data <= r.janela_natal[1]) exigir(hoje <= r.prazo_natal, 'As encomendas de Natal foram até ' + fmtData(r.prazo_natal) + '.');
    if (data >= r.janela_reveillon[0] && data <= r.janela_reveillon[1]) exigir(hoje <= r.prazo_reveillon, 'As encomendas de Réveillon foram até ' + fmtData(r.prazo_reveillon) + '.');
    if (r.dias_especiais.includes(data)) { hora = ''; faixa = 'das 13h às 17h'; }
  }

  const subtotal = Math.round(linhas.reduce((a, l) => a + l.total, 0) * 100) / 100;
  const total = Math.round((subtotal + frete) * 100) / 100;
  const pagamento = pagina === 'natal' && entrada.pagamento === 'sinal' ? 'sinal' : 'integral';
  const cobrar = pagamento === 'sinal' ? Math.round(total * 50) / 100 : total;

  return {
    pagina, linhas, subtotal, desconto, frete, total, pagamento, cobrar,
    cliente: { nome, whatsapp }, modo, endereco, data, hora, faixa,
    obs: texto(entrada.obs, 300),
  };
}

export function enderecoTexto(p) {
  const e = p.endereco;
  return `${e.rua}, nº ${e.num}${e.comp ? ' – ' + e.comp : ''} – ${e.bairro}${e.cidade ? ', ' + e.cidade : ''} – CEP ${e.cep}`;
}

export function dataTexto(p) {
  return fmtData(p.data) + (p.faixa ? ` (${p.faixa})` : p.hora ? ` às ${p.hora}` : '');
}

export function novaReferencia(agora = new Date()) {
  const d = hojeManaus(agora).replace(/-/g, '');
  const r = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6).toUpperCase();
  return `TE-${d}-${r}`;
}

export { ErroPedido };
