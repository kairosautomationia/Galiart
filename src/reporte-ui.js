// Galiart · Tarjeta visual de resultados (MCP App). Dibuja con los datos reales que devuelve cada herramienta.
import { FASES, PASO_NOMBRE } from "./formato.js";

import { UI_VERSION } from "./app-ui.js";
export const REPORTE_URI = `ui://galiart/reporte-${UI_VERSION}`;
const SDK_URL = "https://unpkg.com/@modelcontextprotocol/ext-apps@1.7.5/dist/src/app-with-deps.js";
export const REPORTE_CSP = { resourceDomains: ["https://unpkg.com"], connectDomains: [] };

export function reporteHtml() {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Galiart</title>
<style>
:root{color-scheme:light dark;
--bg:var(--color-background-primary,light-dark(#fff,#30302e));--bg2:var(--color-background-secondary,light-dark(#f5f4ed,#262624));
--tx:var(--color-text-primary,light-dark(#141413,#faf9f5));--tx2:var(--color-text-secondary,light-dark(#3d3d3a,#c2c0b6));--tx3:var(--color-text-tertiary,light-dark(#73726c,#9c9a92));
--ln:var(--color-border-tertiary,light-dark(rgba(31,30,29,.15),rgba(222,220,209,.15)));
--ok:var(--color-text-success,light-dark(#265b19,#7ab948));--okb:var(--color-background-success,light-dark(#e9f1dc,#1b4614));
--wa:var(--color-text-warning,light-dark(#5a4815,#d1a041));--wab:var(--color-background-warning,light-dark(#f6eedf,#483a0f));
--da:var(--color-text-danger,light-dark(#7f2c28,#ee8884));--dab:var(--color-background-danger,light-dark(#f7ecec,#602a28));
--ac:light-dark(#1f6f78,#5fb6bf);--acb:light-dark(#dcefef,#173c40);
--r:var(--border-radius-lg,10px);--f:var(--font-sans,system-ui,-apple-system,"Segoe UI",sans-serif)}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:transparent;color:var(--tx);font:14px/1.45 var(--f);-webkit-font-smoothing:antialiased}
#r{padding:16px;display:grid;gap:16px}
header{display:flex;align-items:center;gap:12px}
header svg{width:36px;height:36px;flex:none}
h1{font-size:18px;line-height:1.25;margin:0;font-weight:700}
.sub{color:var(--tx3);font-size:13px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
.kpi{background:var(--bg2);border-radius:var(--r);padding:12px 14px}
.kpi b{display:block;font-size:24px;line-height:1.15;font-weight:700;font-variant-numeric:tabular-nums}
.kpi span{color:var(--tx2);font-size:13px}
.kpi.da b{color:var(--da)}.kpi.wa b{color:var(--wa)}.kpi.ok b{color:var(--ok)}.kpi.ac b{color:var(--ac)}
h2{font-size:14px;font-weight:600;margin:0 0 8px;color:var(--tx2)}
.stack{display:flex;height:14px;border-radius:7px;overflow:hidden;background:var(--bg2)}
.stack i{display:block;height:100%}
.leg{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:8px;font-size:13px;color:var(--tx2)}
.leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.bars{display:grid;gap:7px}
.bar{display:grid;grid-template-columns:minmax(90px,34%) 1fr auto;gap:10px;align-items:center;font-size:13px}
.bar .l{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--tx2)}
.bar .t{height:10px;background:var(--bg2);border-radius:5px;overflow:hidden}
.bar .t i{display:block;height:100%;background:var(--ac);border-radius:5px;transform-origin:left;animation:g .5s cubic-bezier(.23,1,.32,1) both}
.bar .v{font-variant-numeric:tabular-nums;text-align:right;min-width:3.5em}
@keyframes g{from{transform:scaleX(0)}}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;font-weight:600;color:var(--tx3);padding:6px 8px 6px 0;border-bottom:1px solid var(--ln)}
td{padding:8px 8px 8px 0;border-bottom:1px solid var(--ln);vertical-align:top}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
tr:last-child td{border-bottom:0}
.chip{display:inline-block;padding:1px 8px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
.chip.da{background:var(--dab);color:var(--da)}.chip.wa{background:var(--wab);color:var(--wa)}.chip.ok{background:var(--okb);color:var(--ok)}.chip.mu{background:var(--bg2);color:var(--tx3)}
.id{font-weight:600}
.fases{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.fase .t{display:flex;gap:3px;margin-top:6px}
.fase .t i{flex:1;height:8px;border-radius:2px;background:var(--bg2)}
.fase .t i.on{background:var(--ac)}.fase .t i.cur{background:var(--wa)}
.fase b{font-size:13px;font-weight:600}.fase span{display:block;font-size:12px;color:var(--tx3)}
.meter{height:10px;border-radius:5px;background:var(--bg2);overflow:hidden;position:relative}
.meter i{display:block;height:100%;border-radius:5px}
.meter-l{display:flex;justify-content:space-between;font-size:12px;color:var(--tx3);margin-top:5px}
ol.tl{list-style:none;margin:0;padding:0;display:grid;gap:0}
ol.tl li{display:grid;grid-template-columns:auto 14px 1fr;gap:8px;align-items:start;font-size:13px}
ol.tl li .d{color:var(--tx3);white-space:nowrap;font-variant-numeric:tabular-nums;padding-top:1px}
ol.tl li .p{width:10px;height:10px;border-radius:50%;background:var(--ac);margin-top:4px;box-shadow:0 0 0 3px var(--acb)}
ol.tl li .c{padding-bottom:10px}
.empty{background:var(--bg2);border-radius:var(--r);padding:18px;text-align:center;color:var(--tx2)}
.note{background:var(--bg2);border-radius:var(--r);padding:10px 12px;color:var(--tx2);font-size:13px}
.sk{height:120px;border-radius:var(--r);background:linear-gradient(90deg,var(--bg2),var(--bg),var(--bg2));background-size:200% 100%;animation:s 1.2s linear infinite}
@keyframes s{to{background-position:-200% 0}}
@media(max-width:520px){.fases{grid-template-columns:repeat(2,minmax(0,1fr))}.hide-s{display:none}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
</style></head><body><div id="r"><div class="sk"></div></div>
<script type="module">
const FASES=${JSON.stringify(FASES)},PN=${JSON.stringify(PASO_NOMBRE)};
const R=document.getElementById("r");
const e=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const usd=n=>new Intl.NumberFormat("es-EC",{style:"currency",currency:"USD",minimumFractionDigits:0,maximumFractionDigits:2}).format(+n||0);
const paso=p=>p?(PN[p]||p):"Sin registrar";
const LOGO='<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#1f6f78"/><rect x="11" y="12" width="7" height="6" rx="1" fill="#ff6db5"/><rect x="19" y="12" width="7" height="6" rx="1" fill="#fbfbf2"/><rect x="27" y="12" width="7" height="6" rx="1" fill="#f2b84b"/><rect x="15" y="19" width="7" height="6" rx="1" fill="#fbfbf2"/><rect x="23" y="19" width="7" height="6" rx="1" fill="#ff6db5"/><path d="M8 27h32l-4.5 9.5a2 2 0 0 1-1.8 1.1H14.3a2 2 0 0 1-1.8-1.1z" fill="#fbfbf2"/><path d="M6 41c3 0 3-1.6 6-1.6s3 1.6 6 1.6 3-1.6 6-1.6 3 1.6 6 1.6 3-1.6 6-1.6 3 1.6 6 1.6" fill="none" stroke="#a5d8de" stroke-width="2" stroke-linecap="round"/></svg>';
const head=(t,s)=>'<header>'+LOGO+'<div><h1>'+e(t)+'</h1><div class="sub">'+e(s)+'</div></div></header>';
const kpi=(v,l,c="")=>'<div class="kpi '+c+'"><b>'+e(v)+'</b><span>'+e(l)+'</span></div>';
function chip(d){const r=d.dias_libres_restantes;if(r==null)return'<span class="chip mu">Sin arribo</span>';if(r<0)return'<span class="chip da">Excedido '+(-r)+' d</span>';if(r===0)return'<span class="chip wa">Último día</span>';if(r<=2)return'<span class="chip wa">Quedan '+r+' d</span>';return'<span class="chip ok">Quedan '+r+' d</span>'}
function bars(m,key){const it=Object.entries(m).sort((a,b)=>b[1][key]-a[1][key]);if(!it.length)return'';const mx=Math.max(...it.map(x=>x[1][key]),1);
 return'<div class="bars">'+it.map(([k,v],i)=>'<div class="bar"><span class="l" title="'+e(k)+'">'+e(k)+'</span><span class="t"><i style="width:'+(v[key]/mx*100).toFixed(1)+'%;animation-delay:'+(i*40)+'ms"></i></span><span class="v">'+(key==="costo_extra"?usd(v[key]):v[key])+'</span></div>').join("")+'</div>'}
const sec=(t,h)=>h?'<section><h2>'+e(t)+'</h2>'+h+'</section>':'';

function general(g){
 if(!g.total)return head("Resumen general",g.fecha)+'<div class="empty">Aún no hay despachos registrados.</div>';
 const conF=g.excedidos+g.por_vencer+g.dentro_de_plazo,p=x=>conF?(x/conF*100):0;
 const st='<div class="stack" role="img" aria-label="Plazo de los despachos activos"><i style="width:'+p(g.dentro_de_plazo)+'%;background:var(--ok)"></i><i style="width:'+p(g.por_vencer)+'%;background:var(--wa)"></i><i style="width:'+p(g.excedidos)+'%;background:var(--da)"></i></div>'+
  '<div class="leg"><span><i style="background:var(--ok)"></i>Dentro de plazo '+g.dentro_de_plazo+'</span><span><i style="background:var(--wa)"></i>Por vencer '+g.por_vencer+'</span><span><i style="background:var(--da)"></i>Excedidos '+g.excedidos+'</span>'+(g.sin_fecha_arribo?'<span><i style="background:var(--bg2)"></i>Sin arribo '+g.sin_fecha_arribo+'</span>':'')+'</div>';
 const pasos={};for(const[k,v]of Object.entries(g.activos_por_paso||{}))pasos[k==="sin dato"?"Sin registrar":paso(k)]=v;
 const top=(g.mas_costosos||[]).length?'<table><thead><tr><th>Despacho</th><th class="hide-s">Importador</th><th>Paso</th><th class="n">Costo extra</th></tr></thead><tbody>'+g.mas_costosos.map(d=>'<tr><td class="id">'+e(d.id)+'</td><td class="hide-s">'+e(d.importador)+'</td><td>'+e(paso(d.paso_actual))+'</td><td class="n">'+usd(d.costo_extra)+'</td></tr>').join("")+'</tbody></table>':'';
 return head("Resumen general",g.fecha+" · "+g.total+" despachos registrados")+
  '<div class="kpis">'+kpi(g.activos,"Activos","ac")+kpi(g.excedidos,"Excedidos",g.excedidos?"da":"")+kpi(g.por_vencer,"Por vencer",g.por_vencer?"wa":"")+kpi(usd(g.costo_extra_activos),"Costo extra activo",g.costo_extra_activos?"da":"")+'</div>'+
  sec("Plazo de los despachos activos",st)+sec("Activos por paso",bars(pasos,"cantidad"))+sec("Costo extra por naviera",bars(g.activos_por_naviera||{},"costo_extra"))+sec("Despachos con más costo extra",top);
}
function hoy(h){
 if(!h.despachos.length)return head("Qué resolver hoy",h.fecha)+'<div class="empty">Ningún despacho activo está excedido ni por vencer.</div>';
 const mx=Math.max(...h.despachos.map(d=>d.costo_extra_actual),1);
 return head("Qué resolver hoy",h.fecha)+'<div class="kpis">'+kpi(h.en_riesgo,"Requieren atención","wa")+kpi(usd(h.costo_extra_total),"Costo extra acumulado",h.costo_extra_total?"da":"")+kpi(h.despachos.filter(d=>d.dias_libres_restantes<0).length,"Ya excedidos","da")+'</div>'+
  '<table><thead><tr><th>Despacho</th><th>Situación</th><th class="n">Costo extra</th><th class="n hide-s">Por día</th><th class="hide-s">Responsable</th></tr></thead><tbody>'+
  h.despachos.map(d=>'<tr><td><span class="id">'+e(d.id)+'</span><div class="sub">'+e(d.importador)+' · '+e(paso(d.paso_actual))+'</div></td><td>'+chip(d)+'</td><td class="n">'+usd(d.costo_extra_actual)+'</td><td class="n hide-s">'+usd(d.costo_por_dia)+'</td><td class="hide-s">'+e(d.responsable||"—")+'</td></tr>').join("")+'</tbody></table>';
}
function despacho(x){
 const d=x.despacho||{},ev=d.eventos||[],hechos=new Set(ev.map(v=>v.paso));
 const fases='<div class="fases">'+FASES.map(([n,ps])=>{const k=ps.filter(p=>hechos.has(p)).length;return'<div class="fase"><b>'+e(n)+'</b><span>'+k+' de '+ps.length+'</span><div class="t">'+ps.map(p=>'<i class="'+(p===d.paso_actual?"cur":hechos.has(p)?"on":"")+'" title="'+e(PN[p])+'"></i>').join("")+'</div></div>'}).join("")+'</div>';
 let meter="";if(d.dias_transcurridos!=null){const L=+d.dias_libres||0,T=d.dias_transcurridos,mx=Math.max(L,T,1),c=T>L?"var(--da)":L-T<=2?"var(--wa)":"var(--ok)";
  meter='<div class="meter" role="img" aria-label="Días usados de los días libres"><i style="width:'+Math.min(100,T/mx*100)+'%;background:'+c+'"></i></div><div class="meter-l"><span>Arribo '+e(d.fecha_arribo)+'</span><span>'+T+' de '+L+' días libres</span></div>'}
 const rv=ev.slice().reverse(),mas=rv.length-6;const tl=ev.length?'<ol class="tl">'+rv.slice(0,6).map(v=>'<li><span class="d">'+e(v.fecha)+'</span><span class="p"></span><span class="c"><b>'+e(paso(v.paso))+'</b>'+(v.nota?'<div class="sub">'+e(v.nota)+'</div>':'')+'</span></li>').join("")+'</ol>'+(mas>0?'<div class="sub">y '+mas+' paso(s) anteriores</div>':''):'';
 const sub=[d.importador,d.mercancia,d.naviera].filter(Boolean).join(" · ");
 return head("Despacho "+(d.id||"")+(x.accion?" · "+x.accion:""),sub)+
  '<div class="kpis">'+kpi(paso(d.paso_actual),"Paso actual","ac")+kpi(d.dias_libres_restantes==null?"—":(d.dias_libres_restantes<0?"−"+(-d.dias_libres_restantes)+" d":d.dias_libres_restantes+" d"),"Días libres restantes",d.dias_libres_restantes<0?"da":d.dias_libres_restantes<=2?"wa":"ok")+kpi(usd(d.costo_extra),"Costo extra",d.costo_extra?"da":"")+kpi(d.estado==="cerrado"?"Cerrado":"Activo","Estado")+'</div>'+
  sec("Días libres",meter)+sec("Avance por fase",fases)+sec("Historial",tl)+(d.notas?'<div class="note">'+e(d.notas)+'</div>':'');
}
function lista(l){
 if(!l.despachos.length)return head(l.titulo||"Despachos","")+'<div class="empty">No se encontraron despachos.</div>';
 const tot=l.despachos.reduce((s,d)=>s+(d.costo_extra||0),0);
 return head(l.titulo||"Despachos",l.despachos.length+" despacho(s) · costo extra "+usd(tot))+
  '<table><thead><tr><th>Despacho</th><th>Paso</th><th>Plazo</th><th class="n">Costo extra</th></tr></thead><tbody>'+
  l.despachos.map(d=>'<tr><td><span class="id">'+e(d.id)+'</span><div class="sub">'+e([d.importador,d.naviera].filter(Boolean).join(" · "))+'</div></td><td>'+e(paso(d.paso_actual))+'</td><td>'+chip(d)+'</td><td class="n">'+usd(d.costo_extra)+'</td></tr>').join("")+'</tbody></table>';
}
function memoria(m){
 const sub=m.desde+" al "+m.hasta;
 if(!m.despachos_con_movimiento&&!(m.lecciones||[]).length)return head("Memoria operativa · "+m.nombre,sub)+'<div class="empty">No hubo movimiento en este periodo.</div>';
 const vs=(a,b,menos=true)=>{if(!m.anterior||b==null||!b)return"";const v=Math.round((a-b)/b*100);if(!v)return"";const ok=menos?v<0:v>0;return' <span class="chip '+(ok?"ok":"da")+'">'+(v>0?"+":"")+v+'%</span>'};
 const k='<div class="kpis">'+kpi(m.despachos_con_movimiento,"Despachos con movimiento","ac")+kpi(m.cerrados,"Cerrados")+kpi(m.ciclo_promedio==null?"—":m.ciclo_promedio+" d","Ciclo promedio")+kpi(usd(m.costo_extra_cerrados),"Costo extra de cerrados",m.costo_extra_cerrados?"da":"")+kpi(m.observaciones,"Observaciones SENAE",m.observaciones?"wa":"")+kpi((m.lecciones||[]).length,"Lecciones guardadas")+'</div>';
 const cmp=m.anterior?'<div class="note">Frente al periodo anterior ('+e(m.anterior.desde)+' al '+e(m.anterior.hasta)+'): costo extra '+usd(m.anterior.costo_extra_cerrados)+vs(m.costo_extra_cerrados,m.anterior.costo_extra_cerrados)+' · ciclo '+(m.anterior.ciclo_promedio==null?"—":m.anterior.ciclo_promedio+" d")+(m.ciclo_promedio!=null?vs(m.ciclo_promedio,m.anterior.ciclo_promedio):"")+' · observaciones '+m.anterior.observaciones+vs(m.observaciones,m.anterior.observaciones)+'</div>':'';
 const ps=(m.pasos||[]).slice(0,8),mx=Math.max(...ps.map(p=>p.dias_promedio),1);
 const tiempo=ps.length?'<div class="bars">'+ps.map((p,i)=>'<div class="bar"><span class="l" title="'+e(p.nombre)+'">'+(p.mas_lento?"🔴 ":"")+e(p.nombre)+'</span><span class="t"><i style="width:'+(p.dias_promedio/mx*100).toFixed(1)+'%;animation-delay:'+(i*40)+'ms;'+(p.mas_lento?"background:var(--da)":"")+'"></i></span><span class="v">'+p.dias_promedio+' d</span></div>').join("")+'</div><div class="sub" style="margin-top:6px">Días promedio desde cada paso hasta el siguiente'+(ps.some(p=>p.mas_lento)?' · 🔴 más lento que lo habitual':'')+'</div>':'';
 const ca={};for(const c of m.causas||[])ca[c.nombre]={n:c.n};
 const nv=(m.navieras||[]).filter(n=>n.con_exceso||n.observaciones);
 const tnv=nv.length?'<table><thead><tr><th>Naviera</th><th class="n">Con exceso</th><th class="n">Costo extra</th><th class="n hide-s">Observaciones</th></tr></thead><tbody>'+nv.map(n=>'<tr><td class="id">'+e(n.nombre)+'</td><td class="n">'+n.con_exceso+'</td><td class="n">'+usd(n.costo_extra)+'</td><td class="n hide-s">'+n.observaciones+'</td></tr>').join("")+'</tbody></table>':'';
 const lec=(m.lecciones||[]).slice(0,6);
 const tl=lec.length?'<ol class="tl">'+lec.map(l=>'<li><span class="d">'+e(l.fecha)+'</span><span class="p" style="'+(l.tipo==="buena_practica"?"background:var(--ok)":"background:var(--wa)")+'"></span><span class="c"><b>'+e(l.tipo_nombre)+(l.paso_nombre?' · '+e(l.paso_nombre):'')+(l.despacho_id?' · '+e(l.despacho_id):'')+'</b><div class="sub">'+e(l.descripcion)+'</div>'+(l.accion_preventiva?'<div class="sub">→ '+e(l.accion_preventiva)+'</div>':'')+'</span></li>').join("")+'</ol>':'';
 const rec=(m.recomendaciones||[]).length?'<ol class="tl">'+m.recomendaciones.map(r=>'<li><span class="d"></span><span class="p"></span><span class="c">'+e(r).split("**").map((t,i)=>i%2?"<b>"+t+"</b>":t).join("")+'</span></li>').join("")+'</ol>':'';
 return head("Memoria operativa · "+m.nombre,sub)+k+cmp+sec("Dónde se va el tiempo en el flujo",tiempo)+sec("Causas que más se repiten",bars(ca,"n"))+sec("Navieras con problemas",tnv)+sec("Lecciones del periodo",tl)+sec("Recomendaciones",rec);
}
function render(sc){if(!sc||!sc.vista)return;const f={general,hoy,despacho,lista,memoria}[sc.vista];if(f)R.innerHTML=f(sc)}
function theme(c){if(!c)return;const v=c.styles&&c.styles.variables;if(v)for(const[k,val]of Object.entries(v))if(val)document.documentElement.style.setProperty(k.startsWith("--")?k:"--"+k,val);if(c.theme)document.documentElement.style.colorScheme=c.theme}
try{
 const{App}=await import(${JSON.stringify(SDK_URL)});
 const app=new App({name:"Galiart reporte",version:"1.0.0"});
 app.ontoolresult=r=>render(r&&r.structuredContent);
 app.onhostcontextchanged=theme;
 await app.connect();
 theme(app.getHostContext&&app.getHostContext());
}catch(err){R.innerHTML='<div class="empty">No se pudo mostrar la tarjeta. La respuesta en texto tiene la misma información.</div>';window.__galiartRender=render}
window.__galiartRender=render;
</script></body></html>`;
}
