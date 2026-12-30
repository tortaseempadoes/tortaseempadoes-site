// Recesso da loja: enquanto a data de Manaus for até RECESSO_ATE (inclusive), o site mostra
// o aviso e não aceita pedidos. No dia seguinte tudo volta ao normal sozinho.
// Para um novo recesso, mude as duas linhas abaixo. Para encerrar antes, use uma data passada.
{
const RECESSO_ATE='2027-01-04';
const RECESSO_TXT='4 de janeiro';
const hoje=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Manaus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const ativo=hoje<=RECESSO_ATE;
const abrir=()=>{const d=document.getElementById('recesso');if(d&&!d.open)d.showModal()};
window.TE_RECESSO={ativo,abrir,msg:`Estamos em recesso até ${RECESSO_TXT}. Não estamos recebendo novos pedidos neste período.`};
if(ativo){
 document.documentElement.classList.add('recesso');
 const st=document.createElement('style');
 st.textContent=`
.rfaixa{background:#A82A42;color:#fff;text-align:center;padding:26px 20px 28px;font-family:Montserrat,system-ui,sans-serif}
.rfaixa strong{display:block;text-wrap:balance;font:400 clamp(34px,7vw,64px)/1.05 'DM Serif Display',Georgia,serif}
.rfaixa span{display:block;margin-top:10px;font-size:clamp(17px,2.4vw,22px);font-weight:600;line-height:1.35}
#recesso{width:min(680px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;border:0;border-radius:28px;padding:clamp(32px,7vw,60px) clamp(22px,6vw,52px);background:#fff;color:#22201E;text-align:center;font-family:Montserrat,system-ui,sans-serif;box-shadow:0 24px 70px rgba(0,0,0,.4)}
#recesso::backdrop{background:rgba(0,50,60,.82)}
#recesso h2{font:400 clamp(44px,11vw,82px)/1 'DM Serif Display',Georgia,serif;color:#A82A42;margin:0}
#recesso .ate{font-size:clamp(24px,6vw,38px);font-weight:700;line-height:1.15;margin:18px 0 0;color:#00596A}
#recesso .n{font-size:clamp(17px,4vw,20px);line-height:1.45;margin:20px 0 28px}
#recesso button{min-height:54px;padding:0 32px;border:0;border-radius:999px;background:#00708A;color:#fff;font:700 17px Montserrat,system-ui,sans-serif;cursor:pointer}
html.recesso .go,html.recesso .go:hover{background:#5F5A56!important;color:#fff!important}
html.recesso .bar,html.recesso .wafl{display:none!important}`;
 document.head.append(st);
 addEventListener('DOMContentLoaded',()=>{
  document.body.insertAdjacentHTML('afterbegin',`<div class="rfaixa" role="region" aria-label="Aviso de recesso"><strong>Estamos em recesso até ${RECESSO_TXT}</strong><span>Não estamos recebendo novos pedidos neste período.</span></div>
<dialog id="recesso" aria-labelledby="recT"><h2 id="recT">Estamos em recesso</h2><p class="ate">até ${RECESSO_TXT}</p><p class="n">Não estamos recebendo novos pedidos neste período.</p><button type="button" autofocus>Ver o cardápio</button></dialog>`);
  const d=document.getElementById('recesso');
  d.addEventListener('click',e=>{if(e.target===d||e.target.closest('button'))d.close()});
  // Atalhos de WhatsApp da página também mostram o aviso
  document.addEventListener('click',e=>{if(e.target.closest('a[href*="wa.me/"]')){e.preventDefault();e.stopPropagation();abrir()}},true);
  abrir();
 });
}
}
