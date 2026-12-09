// Galiart · Interfaz dentro de Claude (MCP Apps): reutiliza la app web y le agrega el enlace con el host.
// Dos vistas: "sistema" (la app completa) y "mapa" (solo el mapa 3D de seguimiento).

// La versión va en la dirección: al cambiarla, Claude carga la vista nueva en vez de una copia guardada.
export const UI_VERSION = "v4";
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
bar.innerHTML='<span><span id="mcpmsg">'+(VISTA==="mapa"?"Seguimiento 3D":"Galiart")+'</span><span id="mcppend" hidden></span></span><div class="b">'+(VISTA==="mapa"?'<button id="mcpplay" class="go" type="button">Pausar</button>':'')+'<button id="mcpfull" type="button">Pantalla completa</button><button id="mcpweb" type="button">Abrir en el navegador</button></div>';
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
  if(sc.modulo&&VISTA!=="mapa")mod=sc.modulo;
  if(sc.url)url=sc.url;
  if(sc.demo&&g.pick(sc.demo)&&VISTA!=="mapa")mod="seguimiento";
  g.nav(mod);
  $("mcpmsg").textContent=sc.titulo||(VISTA==="mapa"?"Seguimiento 3D":"Galiart");
  const r=sc.real;
  if(r){const d=r.dias_libres_restantes;const estado=d==null?"sin fecha de arribo":d<0?("excedido "+(-d)+" día(s), costo "+fmt(r.costo_extra)):("quedan "+d+" día(s) libres");
    real.innerHTML="<b>"+r.id+"</b> · "+(r.importador||"")+" · paso actual: <b>"+(r.paso_actual||"sin registrar")+"</b> · "+estado;real.hidden=false}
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
  const sync=()=>{const esperando=ask&&!ask.hidden&&document.getElementById("no");bp.textContent=esperando?"Continuar":(play?play.textContent:"Pausar")};
  bp.onclick=()=>{const no=document.getElementById("no");if(ask&&!ask.hidden&&no)no.click();else if(play)play.click();setTimeout(sync,50)};
  const mo=new MutationObserver(sync);if(play)mo.observe(play,{childList:true,characterData:true,subtree:true});if(ask)mo.observe(ask,{attributes:true,childList:true});sync();
}
const pend=[];addEventListener("galiart:revisar",ev=>{pend.push(ev.detail);const n=$("mcppend");n.hidden=false;n.textContent=pend.length===1?"1 alerta para revisar en Hoy":pend.length+" alertas para revisar en Hoy";n.title=pend.map(p=>p.code+": "+p.txt).join(" · ");url=ORIGIN+"/#hoy"});
window.__galiartApply=apply;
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
