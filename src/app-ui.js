// Galiart · Interfaz dentro de Claude (MCP Apps): reutiliza la app web y le agrega el enlace con el host.

export const UI_URI = "ui://galiart/sistema";
export const UI_MIME = "text/html;profile=mcp-app";
const SDK_URL = "https://unpkg.com/@modelcontextprotocol/ext-apps@1.7.5/dist/src/app-with-deps.js";

export const UI_CSP = {
  resourceDomains: ["https://unpkg.com", "https://fonts.googleapis.com", "https://fonts.gstatic.com"],
  connectDomains: [],
};

export const MODULOS = ["hoy", "panel", "despachos", "seguimiento", "flujo", "llegadas", "reportes", "referencia"];

const STYLE = `<style id="mcp-ui">
html.mcp{--gh:640px}
html.mcp.full{--gh:100vh}
html.mcp #app{min-height:0;height:var(--gh)}
html.mcp #nav{height:var(--gh)}
html.mcp #main{height:var(--gh);overflow:auto;overscroll-behavior:contain}
@media(max-width:900px){html.mcp #app{grid-template-rows:auto minmax(0,1fr)}html.mcp #nav{height:auto}html.mcp #main{height:auto;min-height:0}}
#mcpbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:8px max(4vw,16px);background:var(--sea);border-bottom:1px solid var(--line);font-size:15px}
#mcpbar .b{display:flex;gap:8px;flex-wrap:wrap}
#mcpbar button{min-height:36px;padding:4px 12px;font-size:14px}
#mcpreal{margin:0;padding:10px max(4vw,16px);background:var(--pan);border-bottom:1px solid var(--line);font-size:15px}
#mcpreal b{font-weight:800}
#mcpreal[hidden],#mcpbar[hidden]{display:none}
</style>`;

function bridge(origin) {
  return `<script type="module">
const $=id=>document.getElementById(id);
const root=document.documentElement;root.classList.add("mcp");
const main=$("main");
const bar=document.createElement("div");bar.id="mcpbar";
bar.innerHTML='<span id="mcpmsg">Galiart dentro de Claude</span><div class="b"><button id="mcpfull" type="button">Pantalla completa</button><button id="mcpweb" type="button">Abrir en el navegador</button></div>';
const real=document.createElement("p");real.id="mcpreal";real.hidden=true;real.setAttribute("role","status");
main.prepend(real);main.prepend(bar);
const ORIGIN=${JSON.stringify(origin)};
let mod=location.hash.slice(1)||"hoy",full=false,app=null;
const ready=()=>window.__galiart?Promise.resolve(window.__galiart):new Promise(r=>addEventListener("galiart:listo",()=>r(window.__galiart),{once:true}));
const fmt=n=>"$"+Number(n||0).toLocaleString("es-EC",{maximumFractionDigits:2});
function setFull(on){full=!!on;root.classList.toggle("full",full);$("mcpfull").textContent=full?"Salir de pantalla completa":"Pantalla completa";}
async function apply(sc){
  if(!sc)return;const g=await ready();
  if(sc.modulo)mod=sc.modulo;
  if(sc.demo&&g.pick(sc.demo))mod="seguimiento";
  g.nav(mod);
  if(mod==="seguimiento")setTimeout(()=>{const c=document.querySelector('[data-mod="seguimiento"] canvas');if(c)c.scrollIntoView({block:"center"})},350);
  const r=sc.real;
  if(r){
    const d=r.dias_libres_restantes;
    const estado=d==null?"sin fecha de arribo":d<0?("excedido "+(-d)+" día(s), costo "+fmt(r.costo_extra)):("quedan "+d+" día(s) libres");
    real.innerHTML="<b>"+r.id+"</b> · "+(r.importador||"")+" · paso actual: <b>"+(r.paso_actual||"sin registrar")+"</b> · "+estado+". El mapa 3D muestra el recorrido de referencia del despacho.";
    real.hidden=false;
  } else real.hidden=true;
  $("mcpmsg").textContent=sc.titulo||"Galiart dentro de Claude";
}
$("mcpweb").onclick=async()=>{const url=ORIGIN+"/#"+(location.hash.slice(1)||mod);try{if(app)await app.openLink({url});else open(url,"_blank")}catch(e){open(url,"_blank")}};
$("mcpfull").onclick=async()=>{const want=full?"inline":"fullscreen";try{const res=app&&await app.requestDisplayMode({mode:want});setFull((res&&res.mode||want)==="fullscreen")}catch(e){setFull(want==="fullscreen")}};
try{
  const { App } = await import(${JSON.stringify(SDK_URL)});
  app=new App({name:"Galiart",version:"1.0.0"},{availableDisplayModes:["inline","fullscreen"]});
  app.ontoolinput=p=>{const a=p&&p.arguments||{};if(a.modulo){mod=a.modulo;ready().then(g=>g.nav(mod))}};
  app.ontoolresult=r=>apply(r&&r.structuredContent);
  app.onhostcontextchanged=c=>{if(c&&c.displayMode)setFull(c.displayMode==="fullscreen")};
  await app.connect();
  const c=app.getHostContext&&app.getHostContext();if(c&&c.displayMode)setFull(c.displayMode==="fullscreen");
}catch(e){console.warn("Galiart: sin conexión con el host",e);$("mcpfull").hidden=true;}
</script>`;
}

export async function buildUiHtml(env, origin) {
  let html = "";
  try {
    if (env.ASSETS) {
      const r = await env.ASSETS.fetch(new Request(origin + "/index.html"));
      if (r.ok) html = await r.text();
    }
  } catch {}
  if (!html) html = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Galiart</title></head><body><div id="app"><main id="main"><p style="padding:20px">No se pudo cargar la interfaz de Galiart.</p></main></div></body></html>';
  html = html.includes("</head>") ? html.replace("</head>", STYLE + "</head>") : STYLE + html;
  const b = bridge(origin);
  html = html.includes("</body>") ? html.replace(/<\/body>(?![\s\S]*<\/body>)/, b + "</body>") : html + b;
  return html;
}

export const uiResource = (origin) => ({
  uri: UI_URI,
  name: "Galiart",
  title: "Galiart",
  description: "Sistema Galiart: panel, despachos, seguimiento 3D, flujo de trabajo, llegadas y reportes",
  mimeType: UI_MIME,
  _meta: { ui: { csp: UI_CSP, prefersBorder: true } },
});
