// Fonte única de preços, opções e frete: dados/catalogo.json.
// Gera: public/dados/catalogo.js (páginas) e netlify/functions/lib/catalogo-dados.mjs (servidor).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const raiz = new URL('../', import.meta.url);
const json = readFileSync(new URL('dados/catalogo.json', raiz), 'utf8');
JSON.parse(json); // falha o deploy se o JSON estiver quebrado
mkdirSync(new URL('public/dados/', raiz), { recursive: true });
writeFileSync(new URL('public/dados/catalogo.js', raiz), `window.TE_CATALOGO=${json.trim()};\nwindow.TE_PAGAMENTO_ONLINE=${process.env.PAGAMENTO_ONLINE === 'sim'};\n`);
writeFileSync(new URL('netlify/functions/lib/catalogo-dados.mjs', raiz), `// Gerado por scripts/gerar-catalogo.mjs a partir de dados/catalogo.json. Não edite aqui.\nexport default ${json.trim()};\n`);
console.log('catálogo gerado para as páginas e para o servidor; pagamento online:', process.env.PAGAMENTO_ONLINE === 'sim' ? 'ligado' : 'desligado');
