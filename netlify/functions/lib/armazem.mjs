// Guarda os pedidos entre a criação do pagamento e a confirmação do PagBank (Netlify Blobs).
// Em testes locais (TE_ARMAZEM_MEMORIA=1) usa a memória.
import { getStore } from '@netlify/blobs';

const memoria = new Map();
const loja = () => getStore({ name: 'pedidos', consistency: 'strong' });

export async function salvarPedido(ref, dados) {
  if (process.env.TE_ARMAZEM_MEMORIA) { memoria.set(ref, structuredClone(dados)); return; }
  await loja().setJSON(ref, dados);
}

export async function lerPedido(ref) {
  if (process.env.TE_ARMAZEM_MEMORIA) return memoria.has(ref) ? structuredClone(memoria.get(ref)) : null;
  return (await loja().get(ref, { type: 'json' })) || null;
}
