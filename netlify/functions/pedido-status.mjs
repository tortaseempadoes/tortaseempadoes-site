// GET /api/pedido-status?ref=TE-...
// Usado pela página de confirmação. Devolve só o status e os valores, sem dados pessoais.
import { lerPedido } from './lib/armazem.mjs';

export default async (req) => {
  const ref = new URL(req.url).searchParams.get('ref') || '';
  const cab = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (!/^TE-\d{8}-[A-Z0-9]{4,8}$/.test(ref)) return new Response(JSON.stringify({ erro: 'referência inválida' }), { status: 400, headers: cab });
  const p = await lerPedido(ref);
  if (!p) return new Response(JSON.stringify({ status: 'desconhecido' }), { status: 404, headers: cab });
  return new Response(JSON.stringify({ ref, status: p.status, pagamento: p.pagamento, cobrar: p.cobrar, total: p.total, pagina: p.pagina }), { status: 200, headers: cab });
};

export const config = { path: '/api/pedido-status' };
