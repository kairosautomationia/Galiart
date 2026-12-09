// Galiart · Interfaz dentro de Claude (MCP Apps): reutiliza la app web y le agrega el enlace con el host.
// Dos vistas: "sistema" (la app completa) y "mapa" (solo el mapa 3D de seguimiento).

// La versión va en la dirección: al cambiarla, Claude carga la vista nueva en vez de una copia guardada.
export const UI_VERSION = "v8";
export const UI_URI = `ui://galiart/sistema-${UI_VERSION}`;
export const MAPA_URI = `ui://galiart/mapa3d-${UI_VERSION}`;
export const UI_MIME = "text/html;profile=mcp-app";
const SDK_URL = "https://unpkg.com/@modelcontextprotocol/ext-apps@1.7.5/dist/src/app-with-deps.js";

export const UI_CSP = {
  resourceDomains: ["https://unpkg.com", "https://fonts.googleapis.com", "https://fonts.gstatic.com"],
  connectDomains: [],
};

export const MODULOS = ["hoy", "panel", "despachos", "seguimiento", "flujo", "llegadas", "reportes", "referencia"];
export const DESTINOS = ["chat", "pantalla_completa", "panel_claude", "navegador"];

const STYLE = `<style id="mcp-ui">
html.mcp{--gh:640px;--mh:520px}
html.mcp.full{--gh:100vh;--mh:calc(100vh - 56px)}
html.mcp #app{min-height:0;height:var(--gh)}
html.mcp #nav{height:var(--gh)}
html.mcp #main{height:var(--gh);overflow:auto;overscroll-behavior:contain}
@media(max-width:900px){html.mcp #app{grid-template-rows:auto minmax(0,1fr)}html.mcp #nav{height:auto}html.mcp #main{height:auto;min-height:0}}
#mcpbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:8px max(4vw,16px);background:var(--sea);border-bottom:1px solid var(--line);font-size:15px}
#mcpbar .b{display:flex;gap:8px;flex-wrap:wrap}
#mcpbar button{min-height:36px;padding:4px 12px;font-size:14px}
#mcpmsg{font-weight:700}
#mcpreal{margin:0;padding:10px max(4vw,16px);background:var(--pan);border-bottom:1px solid var(--line);font-size:15px}
#mcpreal b{font-weight:800}
#mcpreal[hidden],#mcpbar[hidden],#mcpcard[hidden]{display:none!important}
html.mapa #app{display:block;height:auto}
html.mapa #nav,html.mapa #hb,html.mapa #main>section:not(#tr){display:none!important}
html.mapa #main{height:auto;overflow:visible}
html.mapa #tr{padding:0!important;display:block!important}
html.mapa #tr>:not(#st){display:none!important}
html.mapa #st{display:block;margin:0}
html.mapa #st>:not(:first-child),html.mapa #st>div>.row{display:none!important}
html.mapa #ask .row{display:flex!important}
html.mapa{--mh:440px}
html.mapa.full{--mh:calc(100vh - 56px)}
html.mapa #ask{position:absolute;top:12px;left:12px;right:84px;width:auto;max-width:470px;z-index:20}
#mcpplay{min-width:118px}
html.real #ov,html.real #fol,html.real #mcpplay,html.real #ask{display:none!important}
html:not(.real) #mcpanim{display:none!important}
#mcpanim{min-width:118px}
#mcpdet{position:absolute;top:12px;left:12px;width:min(340px,calc(100% - 96px));background:var(--pan);border:1px solid var(--line);border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.2);padding:12px 14px;font-size:14px;z-index:21}
#mcpdet[hidden]{display:none}
#mcpdet b{font-weight:800}#mcpdet>b{font-size:17px}
#mcpdet .s{color:var(--soft);font-size:13px;margin-top:2px}
#mcpdet .r{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px;align-items:center}
#mcpdet ul{margin:8px 0 0;padding-left:18px}
#mcprec{min-height:36px;padding:4px 12px;font-size:14px}
#mcpdx{position:absolute;top:6px;right:6px;min-height:32px;width:32px;padding:0;border:0;background:none;font-size:20px}
.chipr{border-radius:999px;padding:1px 9px;font-weight:700;font-size:13px;color:#fff}
.chipr.ok{background:#1e8e3e}.chipr.wa{background:#e37400}.chipr.da{background:#d93025}.chipr.mu{background:#80868b}
#mcppend{background:var(--hot);color:#fff;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:700;margin-left:8px}
#mcppend[hidden]{display:none}
html.mapa #mp{height:var(--mh);border-radius:0;margin:0}
html.mapa #mcpbar{padding:8px 12px}
html.mapa #mcpreal{padding:8px 12px;font-size:14px}
html.compacto #app{display:none}
#mcpcard{display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:16px;font:15px/1.45 Overpass,system-ui,sans-serif}
#mcpcard svg{width:44px;height:44px;flex:none}
#mcpcard .t{flex:1;min-width:200px}
#mcpcard b{display:block;font-size:17px}
#mcpcard small{color:var(--soft);word-break:break-all}
#mcpcard .b{display:flex;gap:8px;flex-wrap:wrap}
#mcpcard button{min-height:40px;padding:6px 14px}
</style>`;

const LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#1f6f78"/><rect x="11" y="12" width="7" height="6" rx="1" fill="#ff6db5"/><rect x="19" y="12" width="7" height="6" rx="1" fill="#fbfbf2"/><rect x="27" y="12" width="7" height="6" rx="1" fill="#f2b84b"/><rect x="15" y="19" width="7" height="6" rx="1" fill="#fbfbf2"/><rect x="23" y="19" width="7" height="6" rx="1" fill="#ff6db5"/><path d="M8 27h32l-4.5 9.5a2 2 0 0 1-1.8 1.1H14.3a2 2 0 0 1-1.8-1.1z" fill="#fbfbf2"/><path d="M6 41c3 0 3-1.6 6-1.6s3 1.6 6 1.6 3-1.6 6-1.6 3 1.6 6 1.6 3-1.6 6-1.6 3 1.6 6 1.6" fill="none" stroke="#a5d8de" stroke-width="2" stroke-linecap="round"/></svg>';

function bridge(origin, vista) {
  return `<script type="module">
const $=id=>document.getElementById(id);
const VISTA=${JSON.stringify(vista)},ORIGIN=${JSON.stringify(origin)};
const root=document.documentElement;root.classList.add("mcp");if(VISTA==="mapa")root.classList.add("mapa");
const main=$("main");
const bar=document.createElement("div");bar.id="mcpbar";
bar.innerHTML='<span><span id="mcpmsg">'+(VISTA==="mapa"?"Seguimiento 3D":"Galiart")+'</span><span id="mcppend" hidden></span></span><div class="b">'+(VISTA==="mapa"?'<button id="mcpplay" class="go" type="button">Pausar</button><button id="mcpanim" class="go" type="button">▶ Animar</button>':'')+'<button id="mcpfull" type="button">Pantalla completa</button><button id="mcpweb" type="button">Abrir en el navegador</button></div>';
const real=document.createElement("p");real.id="mcpreal";real.hidden=true;real.setAttribute("role","status");
const card=document.createElement("div");card.id="mcpcard";card.hidden=true;
card.innerHTML=${JSON.stringify(LOGO)}+'<div class="t"><b id="mcpct">Abrir Galiart</b><small id="mcpcu"></small></div><div class="b"><button id="mcpgo" class="go" type="button">Abrir en el navegador</button><button id="mcphere" type="button">Ver aquí en el chat</button></div>';
if(VISTA==="mapa"){const tr=$("tr");tr.parentNode.insertBefore(bar,tr);tr.parentNode.insertBefore(real,tr)}else{main.prepend(real);main.prepend(bar)}
document.body.prepend(card);
let mod=VISTA==="mapa"?"seguimiento":(location.hash.slice(1)||"hoy"),full=false,app=null,url=ORIGIN+"/#"+mod,abierto=false;
const ready=()=>window.__galiart?Promise.resolve(window.__galiart):new Promise(r=>addEventListener("galiart:listo",()=>r(window.__galiart),{once:true}));
const fmt=n=>"$"+Number(n||0).toLocaleString("es-EC",{maximumFractionDigits:2});
const relayout=()=>{dispatchEvent(new Event("resize"));setTimeout(()=>dispatchEvent(new Event("resize")),250)};
function setFull(on){full=!!on;root.classList.toggle("full",full);$("mcpfull").textContent=full?"Salir de pantalla completa":"Pantalla completa";relayout()}
async function abrirWeb(){try{if(app){await app.openLink({url});return true}}catch(e){}try{open(url,"_blank");return true}catch(e){return false}}
async function pedirModo(m){try{const r=app&&await app.requestDisplayMode({mode:m});setFull(((r&&r.mode)||m)==="fullscreen")}catch(e){setFull(m==="fullscreen")}}
function compacto(on,titulo){root.classList.toggle("compacto",on);card.hidden=!on;if(titulo)$("mcpct").textContent=titulo;$("mcpcu").textContent=url;if(!on)relayout()}
async function apply(sc){
  if(!sc)return;const g=await ready();
  if(sc.modo==="real"){
    window.__RM=true;root.classList.add("real");if(g.run)g.run(false);REAL=sc.despachos||[];selR=sc.foco?REAL.find(d=>d.id===sc.foco)||null:null;
    g.nav("seguimiento");g.map.center(640,380,1.45);
    $("mcpmsg").textContent=resumenReal(REAL);real.hidden=true;window.__RMsim=false;window.__RMtag=null;detalle(selR);g.map.redraw();relayout();
    const ab=$("mcpanim");if(ab)ab.onclick=()=>{if(SIM)finAnim();else animar(selR||masCritico())};
    if(!CALMO&&REAL.length)setTimeout(()=>animar(selR||masCritico()),600);
    return;
  }
  if(SIM)finAnim();window.__RM=false;window.__RMsim=false;window.__RMrun=false;window.__RMtag=null;root.classList.remove("real");
  if(sc.modulo&&VISTA!=="mapa")mod=sc.modulo;
  if(sc.url)url=sc.url;
  if(sc.demo&&g.pick(sc.demo)&&VISTA!=="mapa")mod="seguimiento";
  g.nav(mod);
  $("mcpmsg").textContent=sc.titulo||(VISTA==="mapa"?"Seguimiento 3D":"Galiart");
  const r=sc.real;
  if(r){const d=r.dias_libres_restantes;const estado=d==null?"sin fecha de arribo":d<0?("excedido "+(-d)+" día(s), costo "+fmt(r.costo_extra)):("quedan "+d+" día(s) libres");
    real.innerHTML="<b>"+esc(r.id)+"</b> · "+esc(r.importador||"")+" · paso actual: <b>"+esc(r.paso_actual||"sin registrar")+"</b> · "+esc(estado);real.hidden=false}
  else real.hidden=true;
  const dest=sc.destino||"chat";
  if(dest==="navegador"||dest==="panel_claude"){
    compacto(true,dest==="navegador"?"Galiart se abre en tu navegador":"Galiart se abre en el panel de Claude");
    if(dest==="navegador"&&!abierto){abierto=true;await abrirWeb()}
  } else {compacto(false);if(dest==="pantalla_completa")await pedirModo("fullscreen")}
  relayout();
}
$("mcpweb").onclick=abrirWeb;$("mcpgo").onclick=abrirWeb;
$("mcphere").onclick=()=>compacto(false);
$("mcpfull").onclick=()=>pedirModo(full?"inline":"fullscreen");
if(VISTA==="mapa"){
  ready().then(g=>{g.nav("seguimiento");relayout()});
  const ask=$("ask"),mp=$("mp"),play=$("play"),bp=$("mcpplay");
  if(ask&&mp)mp.appendChild(ask);
  const det=document.createElement("div");det.id="mcpdet";det.hidden=true;det.setAttribute("role","dialog");if(mp)mp.appendChild(det);
  const cvs=$("cv");if(cvs)cvs.addEventListener("click",ev=>{if(!window.__RM)return;const rc=cvs.getBoundingClientRect(),x=ev.clientX-rc.left,y=ev.clientY-rc.top;let best=null,bd=1e9;for(const h of hits){const dd=Math.hypot(h.x-x,h.y-y);if(dd<h.r&&dd<bd){bd=dd;best=h}}if(best){selR=best.d;detalle(best.d);window.__galiart.map.redraw()}});
  const sync=()=>{const esperando=ask&&!ask.hidden&&document.getElementById("no");bp.textContent=esperando?"Continuar":(play?play.textContent:"Pausar")};
  bp.onclick=()=>{const no=document.getElementById("no");if(ask&&!ask.hidden&&no)no.click();else if(play)play.click();setTimeout(sync,50)};
  const mo=new MutationObserver(sync);if(play)mo.observe(play,{childList:true,characterData:true,subtree:true});if(ask)mo.observe(ask,{attributes:true,childList:true});sync();
}
const pend=[];addEventListener("galiart:revisar",ev=>{pend.push(ev.detail);const n=$("mcppend");n.hidden=false;n.textContent=pend.length===1?"1 alerta para revisar en Hoy":pend.length+" alertas para revisar en Hoy";n.title=pend.map(p=>p.code+": "+p.txt).join(" · ");url=ORIGIN+"/#hoy"});
const LUGAR={documentos:"A",clasificacion:"A",control_previo:"E",manifiesto:"N",dai_transmitida:"S",liquidacion:"S",tributos_pagados:"I",canal_asignado:"S",arribo:"Q",ingreso_deposito:"D",carta_salida:"N",posicionamiento:"F",aforo:"F",observacion:"S",salida_autorizada:"S",turno_retiro:"D",retiro:"T",transporte:"T",entrega:"B",devolucion_vacio:"V"};
const COLR={ok:"#1e8e3e",wa:"#e37400",da:"#d93025",mu:"#80868b"};
let REAL=[],hits=[],selR=null,REC=null,lastPN=null;window.__galVis=true;
const CALMO=matchMedia("(prefers-reduced-motion: reduce)").matches;
const lugarXY=(k,PN)=>k==="Q"?[300,400]:PN[k];
const easeIO=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
function arco(P,a,b,h){const pts=[];for(let i=0;i<=24;i++){const t=i/24;pts.push(P(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,Math.sin(Math.PI*t)*h))}return pts}
function enArco(P,a,b,h,t){return P(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,Math.sin(Math.PI*t)*h)}
function previo(d){const ruta=d.ruta||[],cur=LUGAR[d.paso_actual]||"A";for(let i=ruta.length-1;i>=0;i--){const k=LUGAR[ruta[i].paso]||"A";if(k!==cur)return k}return null}
const estadoR=d=>{const r=d.dias_libres_restantes;if(r==null)return["mu","Sin fecha de arribo"];if(r<0)return["da","Excedido "+(-r)+" d"];if(r===0)return["wa","Último día libre"];if(r<=2)return["wa","Quedan "+r+" d"];return["ok","Quedan "+r+" d"]};
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[ch]);
window.__galiartOverlay=({g,P,PN,c,pill})=>{
  if(!window.__RM)return;hits=[];const grupos={};
  for(const d of REAL){const k=LUGAR[d.paso_actual]||"A";(grupos[k]=grupos[k]||[]).push(d)}
  const items=[];
  for(const k of Object.keys(grupos)){const ds=grupos[k],base=k==="Q"?[300,400]:PN[k];if(!base)continue;const n=ds.length,rad=n>1?24+Math.min(n,10)*3:0;
    ds.forEach((d,i)=>{const a=i/n*Math.PI*2-Math.PI/2;items.push({d,x:base[0]+Math.cos(a)*rad,y:base[1]+Math.sin(a)*rad})})}
  items.forEach(it=>{it.g0=P(it.x,it.y,0);it.p=P(it.x,it.y,48)});items.sort((a,b)=>a.p[1]-b.p[1]);
  lastPN=PN;const tnow=performance.now()/1000;let animar=false;
  if(!REC&&!SIM)items.forEach((it,i)=>{const pk=previo(it.d);if(!pk)return;const from=lugarXY(pk,PN);if(!from)return;const to=[it.x,it.y],col=COLR[estadoR(it.d)[0]],pts=arco(P,from,to,70);
    g.save();g.setLineDash([5,6]);g.lineWidth=2.5;g.strokeStyle=col;g.globalAlpha=.55;g.beginPath();pts.forEach((q,j)=>j?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.stroke();g.restore();
    if(!CALMO){const ph=((tnow*.38+i*.29)%1),q=enArco(P,from,to,70,easeIO(ph));g.beginPath();g.arc(q[0],q[1],5.5,0,7);g.fillStyle=col;g.fill();g.lineWidth=2;g.strokeStyle="#fff";g.stroke();animar=true}});
  if(REC){const segs=REC.pts.length-1,dur=1.4,el=tnow-REC.t0,si=Math.min(segs-1,Math.floor(el/dur)),f=Math.min(1,(el-si*dur)/dur);
    g.save();g.lineWidth=3;g.strokeStyle="#c40f72";for(let k=0;k<=si;k++){const a=REC.pts[k],b=REC.pts[k+1];const ps=arco(P,a,b,70);const upto=k<si?24:Math.round(24*easeIO(f));g.beginPath();for(let j=0;j<=upto;j++){const q=ps[j];j?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1])}g.stroke()}g.restore();
    REC.pts.forEach((q,k)=>{if(k>si+1)return;const pp=P(q[0],q[1],0);g.beginPath();g.arc(pp[0],pp[1],4,0,7);g.fillStyle="#c40f72";g.fill()});
    const tok=enArco(P,REC.pts[si],REC.pts[si+1],70,easeIO(f));g.beginPath();g.arc(tok[0],tok[1],8,0,7);g.fillStyle="#c40f72";g.fill();g.lineWidth=3;g.strokeStyle="#fff";g.stroke();
    const st=REC.steps[Math.min(REC.steps.length-1,f>=1?si+1:si)];$("mcpmsg").textContent="Recorrido "+REC.d.id+" · "+(Math.min(REC.steps.length,(f>=1?si+2:si+1)))+"/"+REC.steps.length+": "+st.nombre+" · "+st.fecha;
    if(el>segs*dur+1.8){REC=null;$("mcpmsg").textContent=resumenReal(REAL)}animar=true}
  for(const it of items){const d=it.d,e=estadoR(d)[0],col=COLR[e],sel=selR&&selR.id===d.id,r=sel?15:12;
    g.lineWidth=2;g.strokeStyle=col;g.beginPath();g.moveTo(it.g0[0],it.g0[1]);g.lineTo(it.p[0],it.p[1]);g.stroke();
    g.beginPath();g.ellipse(it.g0[0],it.g0[1],7,3.5,0,0,7);g.fillStyle=col;g.globalAlpha=.35;g.fill();g.globalAlpha=1;
    if(e==="da"){const pu=CALMO?0:(Math.sin(tnow*4)+1)/2;g.beginPath();g.arc(it.p[0],it.p[1],r+6+pu*6,0,7);g.strokeStyle=col;g.globalAlpha=.45-pu*.3;g.lineWidth=4;g.stroke();g.globalAlpha=1;if(!CALMO)animar=true}
    g.beginPath();g.arc(it.p[0],it.p[1],r,0,7);g.fillStyle=col;g.fill();g.lineWidth=3;g.strokeStyle="#fff";g.stroke();
    g.fillStyle="#fff";g.font="800 14px Overpass,sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText((d.incidencias&&d.incidencias.length)?"!":"",it.p[0],it.p[1]+1);
    hits.push({x:it.p[0],y:it.p[1],r:r+6,d})}
  const pri=it=>(selR&&selR.id===it.d.id?0:{da:1,wa:2,mu:3,ok:4}[estadoR(it.d)[0]]),used=[];
  g.font="700 13px Overpass,sans-serif";
  for(const it of items.slice().sort((a,b)=>pri(a)-pri(b))){const sel=pri(it)===0,t=it.d.id,w=g.measureText(t).width+16,y=it.p[1]-(sel?30:27)-12,x=it.p[0]-w/2,box=[x-2,y-2,w+4,28];
    if(!sel&&used.some(u=>box[0]<u[0]+u[2]&&box[0]+box[2]>u[0]&&box[1]<u[1]+u[3]&&box[1]+box[3]>u[1]))continue;used.push(box);pill([it.p[0],it.p[1]-(sel?30:27)],t,sel?"#c40f72":c.ink,c.bg)}
  if(animar&&window.__galVis&&window.__galiart)window.__galiart.map.redraw();
};
const PN_NOMBRE={documentos:"Documentos recibidos",clasificacion:"Clasificación",control_previo:"Control previo",manifiesto:"Manifiesto",dai_transmitida:"DAI transmitida",liquidacion:"Liquidación",tributos_pagados:"Tributos pagados",canal_asignado:"Canal asignado",arribo:"Arribo",ingreso_deposito:"Ingreso al depósito",carta_salida:"Carta de salida",posicionamiento:"Posicionamiento",aforo:"Aforo",observacion:"Observación",salida_autorizada:"Salida autorizada",turno_retiro:"Turno de retiro",retiro:"Retiro",transporte:"Transporte",entrega:"Entrega",devolucion_vacio:"Devolución del vacío"};
const PASO_K={documentos:"a",clasificacion:"b",control_previo:"c",manifiesto:"m",dai_transmitida:"e",liquidacion:"f",tributos_pagados:"g",canal_asignado:"h",arribo:"d",ingreso_deposito:"i",carta_salida:"l",posicionamiento:"j1",aforo:"j",observacion:"j2",salida_autorizada:"k",turno_retiro:"n",retiro:"o",transporte:"p",entrega:"q",devolucion_vacio:"r"};
let SIM=null,simTimer=null;
function finAnim(){window.__RMrun=false;const g=window.__galiart;if(simTimer){clearInterval(simTimer);simTimer=null}const sp=$("spd");if(sp)sp.value="1";if(g&&g.sim){g.sim.stop();g.sim.follow(false);g.map.center(640,380,1.45)}const d=SIM&&SIM.d;SIM=null;$("mcpanim").textContent="▶ Animar";$("mcpmsg").textContent=resumenReal(REAL);if(d){selR=d;detalle(d)}if(g)g.map.redraw()}
function animar(d){const g=window.__galiart;if(!g||!g.sim||!d)return;if(SIM)finAnim();REC=null;
  const target=PASO_K[d.paso_actual]||"a",i=(d.canal==="fisico"||target==="j1")?1:(target==="j2"?4:5);
  window.__RMsim=true;window.__RMrun=true;window.__RMtag=d.id;selR=d;$("mcpdet").hidden=true;g.sim.follow(true);
  const sp=$("spd");if(sp)sp.value="2";const ti=g.sim.start(i,target);SIM={d,ti};$("mcpanim").textContent="■ Detener";
  $("mcpmsg").textContent="Recorrido animado de "+d.id+" hasta: "+(d.paso_nombre||"inicio");
  simTimer=setInterval(()=>{if(!SIM)return;if(g.sim.cur()>=SIM.ti){finAnim()}},200)}
function masCritico(){const o=REAL.slice().sort((a,b)=>(b.costo_extra||0)-(a.costo_extra||0)||((a.dias_libres_restantes??99)-(b.dias_libres_restantes??99)));return o[0]}
function recorrido(d){if(!lastPN||!d.ruta||d.ruta.length<2)return;const pts=[],steps=[];
  for(const e of d.ruta){const k=LUGAR[e.paso]||"A",xy=lugarXY(k,lastPN);if(!xy)continue;const prev=pts[pts.length-1];if(prev&&prev[0]===xy[0]&&prev[1]===xy[1]){steps[steps.length-1]={nombre:PN_NOMBRE[e.paso]||e.paso,fecha:e.fecha};continue}pts.push(xy);steps.push({nombre:PN_NOMBRE[e.paso]||e.paso,fecha:e.fecha})}
  if(pts.length<2){pts.push(pts[0]);steps.push(steps[0])}
  REC={d,pts,steps,t0:performance.now()/1000};$("mcpdet").hidden=true;window.__galiart.map.redraw()}
function detalle(d){const box=$("mcpdet");if(!d){box.hidden=true;return}const e=estadoR(d);
  box.innerHTML='<button type="button" id="mcpdx" aria-label="Cerrar">×</button><b>'+esc(d.id)+'</b><div class="s">'+esc([d.importador,d.naviera].filter(Boolean).join(" · "))+'</div>'+
  '<div class="r"><span class="chipr '+e[0]+'">'+esc(e[1])+'</span><span>Paso: <b>'+esc(d.paso_nombre||d.paso_actual||"Sin registrar")+'</b></span></div>'+
  '<div class="r"><span>Costo extra: <b>'+fmt(d.costo_extra)+'</b></span>'+(d.responsable?'<span>Responsable: <b>'+esc(d.responsable)+'</b></span>':'')+'</div>'+
  ((d.incidencias&&d.incidencias.length)?'<ul>'+d.incidencias.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul>':'')+
  (d.ultima_nota?'<div class="s">Último reporte ('+esc(d.ultima_fecha||"")+'): '+esc(d.ultima_nota)+'</div>':'')+
  ((d.ruta&&d.ruta.length)?'<div class="r"><button type="button" class="go" id="mcprec">▶ Ver recorrido animado</button></div>':'');
  box.hidden=false;if($("mcprec"))$("mcprec").onclick=()=>animar(d);$("mcpdx").onclick=()=>{selR=null;box.hidden=true;window.__galiart&&window.__galiart.map.redraw()}}
function resumenReal(ds){const ex=ds.filter(d=>d.dias_libres_restantes!=null&&d.dias_libres_restantes<0).length,pv=ds.filter(d=>d.dias_libres_restantes!=null&&d.dias_libres_restantes>=0&&d.dias_libres_restantes<=2).length,cost=ds.reduce((s,d)=>s+(+d.costo_extra||0),0);
  return "Operación real · "+ds.length+" activo(s)"+(ex?" · "+ex+" excedido(s)":"")+(pv?" · "+pv+" por vencer":"")+(cost?" · "+fmt(cost):"")}

window.__galiartApply=apply;
// Rendimiento: pausa la simulación cuando la vista no está en pantalla y la retoma al volver
let pausadoPorVista=false;
const vis=new IntersectionObserver(es=>{const v=es.some(e=>e.isIntersecting);window.__galVis=v;const g=window.__galiart;if(v&&g&&window.__RM)g.map.redraw();if(!g||!g.run||window.__RM)return;
  if(!v&&g.run()){g.run(false);pausadoPorVista=true}else if(v&&pausadoPorVista){g.run(true);pausadoPorVista=false}});
ready().then(()=>vis.observe(document.body));
document.addEventListener("visibilitychange",()=>{const g=window.__galiart;if(!g||!g.run||window.__RM)return;if(document.hidden&&g.run()){g.run(false);pausadoPorVista=true}else if(!document.hidden&&pausadoPorVista){g.run(true);pausadoPorVista=false}});
try{
  const { App } = await import(${JSON.stringify(SDK_URL)});
  app=new App({name:"Galiart",version:"1.0.0"},{availableDisplayModes:["inline","fullscreen"]});
  app.ontoolinput=p=>{const a=p&&p.arguments||{};if(a.modulo&&VISTA!=="mapa"){mod=a.modulo;ready().then(g=>g.nav(mod))}};
  app.ontoolresult=r=>apply(r&&r.structuredContent);
  app.onhostcontextchanged=c=>{if(c&&c.displayMode)setFull(c.displayMode==="fullscreen")};
  await app.connect();
  const c=app.getHostContext&&app.getHostContext();if(c&&c.displayMode)setFull(c.displayMode==="fullscreen");
}catch(e){console.warn("Galiart: sin conexión con el host",e);$("mcpfull").hidden=true}
</script>`;
}

export async function buildUiHtml(env, origin, vista = "sistema") {
  let html = "";
  try {
    if (env.ASSETS) {
      const r = await env.ASSETS.fetch(new Request(origin + "/index.html"));
      if (r.ok) html = await r.text();
    }
  } catch {}
  if (!html) html = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Galiart</title></head><body><div id="app"><main id="main"><section id="tr"><div id="st"><div><p style="padding:20px">No se pudo cargar la interfaz de Galiart.</p></div></div></section></main></div></body></html>';
  html = html.includes("</head>") ? html.replace("</head>", STYLE + "</head>") : STYLE + html;
  const b = bridge(origin, vista);
  html = html.includes("</body>") ? html.replace(/<\/body>(?![\s\S]*<\/body>)/, b + "</body>") : html + b;
  return html;
}

export const uiResource = () => ({
  uri: UI_URI,
  name: "Galiart",
  title: "Galiart",
  description: "Sistema Galiart: panel, despachos, seguimiento 3D, flujo de trabajo, llegadas y reportes",
  mimeType: UI_MIME,
  _meta: { ui: { csp: UI_CSP, prefersBorder: true } },
});

export const mapaResource = () => ({
  uri: MAPA_URI,
  name: "Galiart mapa 3D",
  title: "Galiart · Seguimiento 3D",
  description: "Solo el mapa 3D del recorrido de un despacho",
  mimeType: UI_MIME,
  _meta: { ui: { csp: UI_CSP, prefersBorder: true } },
});
