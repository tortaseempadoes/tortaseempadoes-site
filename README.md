# Site Tortas & Empadões

Site de encomendas de **tortaseempadoes.com.br**, com cardápio, carrinho, frete por bairro, pagamento pelo **PagBank** (Pix e cartão) e aviso automático do pedido pago no **WhatsApp da loja** (API oficial da Meta).

## Como funciona o pagamento

1. O cliente monta o carrinho e toca em **Pagar agora**.
2. `/api/criar-pagamento` recalcula preços e frete a partir de `dados/catalogo.json` (o navegador nunca define valores), guarda o pedido e cria um Checkout PagBank.
3. O cliente paga na página do PagBank e volta para `/pedido/obrigado/`, que acompanha a confirmação.
4. O PagBank chama `/api/pagbank-notificacao`. O site **consulta o pedido de novo na API do PagBank** e só com o valor pago e a referência corretos marca o pedido como pago e envia o aviso ao WhatsApp da loja (uma única vez).

O envio pelo WhatsApp sem pagamento continua disponível no carrinho.

## Onde mudar preços, produtos e frete

Tudo fica em **`dados/catalogo.json`**: produtos do site principal (`principal`), do Menu de Natal (`natal`, com os prazos em `regras`) e a tabela de frete por bairro (`frete`). Ao publicar, `scripts/gerar-catalogo.mjs` gera os arquivos usados pelas páginas e pelo servidor.

## Aviso de recesso

A data fica em **`public/recesso.js`** (`RECESSO_ATE` e `RECESSO_TXT`). Até o fim desse dia, no horário de Manaus, o site mostra o aviso e não aceita pedidos; no dia seguinte volta ao normal sozinho.

## Variáveis de ambiente (Netlify → Site configuration → Environment variables)

| Variável | Para quê | Exemplo |
| --- | --- | --- |
| `PAGBANK_TOKEN` | Token da API do PagBank (secreto) | gerado na conta PagBank |
| `PAGAMENTO_ONLINE` | `sim` mostra o botão "Pagar agora" no site; sem ela, o site só envia pelo WhatsApp. Ligue só depois de configurar o PagBank e o WhatsApp (e publique de novo) | (desligado) |
| `PAGBANK_AMBIENTE` | `sandbox` para testes, `producao` para valer | `producao` |
| `PAGBANK_METODOS` | Formas aceitas | `PIX,CREDIT_CARD` (acrescente `DEBIT_CARD` após aprovação do PagBank) |
| `PAGBANK_PARCELAS_MAX` | Limite de parcelas no crédito (opcional) | `3` |
| `PAGBANK_NOTIFICACAO_CHAVE` | Texto aleatório que protege o endereço de notificação | qualquer texto longo |
| `TELEGRAM_BOT_TOKEN` | Token do bot criado no @BotFather (secreto) | `123456:ABC...` |
| `TELEGRAM_CHAT_ID` | Quem recebe o aviso; vários separados por vírgula. Cada pessoa aperta "Iniciar" no bot antes | `123456789` |
| `WA_TOKEN` | Token permanente do WhatsApp Cloud API (secreto) | gerado na Meta |
| `WA_PHONE_NUMBER_ID` | ID do número remetente no WhatsApp Cloud API | número da Meta |
| `WA_DESTINO` | WhatsApp da loja que recebe os avisos | `5592993166508` |
| `WA_TEMPLATE` | Nome do modelo aprovado na Meta | `pedido_pago_site` |
| `WA_IDIOMA` | Idioma do modelo | `pt_BR` |
| `SITE_PUBLICO` | Endereço do site | `https://tortaseempadoes.com.br` |

## Aviso pelo Telegram (sem Facebook)

1. No Telegram, abra o **@BotFather**, envie `/newbot`, escolha um nome (ex.: "Pedidos Tortas & Empadões") e um usuário terminado em `bot`. Ele devolve o token: cole no Netlify como segredo `TELEGRAM_BOT_TOKEN`.
2. Abra o bot criado e aperte **Iniciar** (cada pessoa que vai receber os avisos faz isso).
3. Descubra o seu id numérico com o **@userinfobot** (envie qualquer mensagem; ele responde o "Id"). Coloque em `TELEGRAM_CHAT_ID` (vários ids separados por vírgula).

Com Telegram e WhatsApp configurados, a loja recebe pelos dois; basta um deles para funcionar. Se o pagamento for confirmado e nenhum aviso sair, o pedido fica registrado como pago e o PagBank tenta de novo.

Depois do pagamento, a página de confirmação também oferece ao cliente o botão "Enviar meu pedido pago no WhatsApp", com o resumo do pedido.

## Modelo de mensagem para criar na Meta (categoria Utilidade, português do Brasil)

Nome: `pedido_pago_site`

```
✅ Novo pedido PAGO pelo site

Pedido: {{1}}
Cliente: {{2}}
Itens: {{3}}
Recebimento: {{4}}
Data: {{5}}
Pagamento: {{6}}
Observações: {{7}}
```

## Testes

```
npm install
npm test
```

Os testes simulam o PagBank e o WhatsApp: valor adulterado no navegador, bairro fora da tabela, notificação falsa, pagamento parcial, aviso duplicado, falha do WhatsApp e sinal de 50% do Menu de Natal.
