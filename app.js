// Lee data.json y renderiza el mapa como grafo de fuerza dirigida (D3). No contiene
// datos: solo layout, interacción y render. El esquema de data.json (confidence,
// source, source_ref, "not found") no se toca aquí — solo se lee y se muestra.
const TYPE_LABEL={research:'Investigación',policy:'Gobernanza / policy',funding:'Financiación',activism:'Activismo',gov:'Organismo gubernamental',compliance:'Cumplimiento normativo',network:'Red / comunidad',document:'Documento','frontier-lab':'Laboratorio de frontera'};
const TYPE_COLOR={research:'var(--research)',policy:'var(--policy)',funding:'var(--funding)',activism:'var(--activism)',gov:'var(--gov)',compliance:'var(--compliance)',network:'var(--network)',document:'var(--doc)','frontier-lab':'var(--frontier)'};
const EDGE_STYLE={
 funding:{color:'var(--funding)',dash:'2 4',w:1.6},
 authorship:{color:'var(--doc)',dash:'none',w:1.8},
 narrative:{color:'var(--activism)',dash:'3 4',w:1.4},
 split:{color:'var(--split)',dash:'5 4',w:2},
 advocacy:{color:'var(--policy)',dash:'2 4',w:1.4},
 cluster:{color:'var(--policy)',dash:'none',w:1.2},
 weak:{color:'var(--doc)',dash:'2 5',w:1.1},
 network:{color:'var(--gov)',dash:'2 4',w:1.3},
 capacity:{color:'var(--network)',dash:'none',w:1.4},
 eval:{color:'var(--policy)',dash:'1 3',w:1.2},
 protest:{color:'var(--activism)',dash:'3 4',w:1.4},
 litigation:{color:'var(--activism)',dash:'none',w:1.8},
 extraction:{color:'var(--extraction)',dash:'none',w:2},
};

fetch('data.json', {cache: 'no-cache'})
  .then(r=>{ if(!r.ok) throw new Error('No se pudo cargar data.json: HTTP '+r.status); return r.json(); })
  .then(render)
  .catch(err=>{
    document.getElementById('graph-wrap').innerHTML =
      `<p class="placeholder" style="padding:18px;">Error cargando los datos del mapa: ${err.message}</p>`;
    console.error(err);
  });

// ---- helpers de presentación de una ficha (nodo o arista) — comparten la misma
// lógica de verificación que el resto del sitio: badge de confidence, "not found"
// se muestra como tal, nunca se oculta ni se rellena. ----
function confBadge(confidence){
  const cls = confidence==='verified' ? 'verified' : 'unverified';
  const label = confidence==='verified' ? 'verificado' : 'sin verificar';
  return `<span class="badge cbadge ${cls}">${label}</span>`;
}

function foundedLabel(n){
  if(!n.founded) return null;
  if(n.founded_precision==='month'){
    const [y,m]=String(n.founded).split('-');
    const meses=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
    return `${meses[parseInt(m,10)-1]||m} ${y}`;
  }
  return String(n.founded);
}

function nodeDetailHTML(n){
  const summaryHtml = n.summary ? `<p class="popup-summary">${n.summary}</p>` : '';
  const sourceHtml = (n.source && n.source!=='not found')
    ? `<a href="${n.source}" target="_blank" rel="noopener">fuente ↗</a>`
    : `<span class="not-found">fuente: not found</span>`;
  const urlHtml = (n.url && n.url!=='not found')
    ? `<a href="${n.url}" target="_blank" rel="noopener">${n.url.replace(/^https?:\/\//,'')} ↗</a>` : '';
  const founded = foundedLabel(n);
  const foundedHtml = founded ? `<div><span class="meta-k">Fundación:</span> ${founded}</div>` : '';
  const leadershipHtml = (n.leadership && n.leadership.length)
    ? `<div class="popup-leadership"><span class="meta-k">Liderazgo:</span><ul>${n.leadership.map(l=>`<li>${l}</li>`).join('')}</ul></div>` : '';
  const metaHtml = (foundedHtml||leadershipHtml) ? `<div class="popup-meta">${foundedHtml}${leadershipHtml}</div>` : '';
  const lastChecked = n.last_checked ? `<div class="popup-footnote">id: ${n.id} · verificado por última vez: ${n.last_checked}</div>` : '';
  return `<h2>${n.name}</h2>
    <div class="popup-badges">
      <span class="badge" style="--c:${TYPE_COLOR[n.type]}">${TYPE_LABEL[n.type]||n.type}</span>
      <span class="badge">${n.country||''}</span>
      ${confBadge(n.confidence)}
    </div>
    <p>${n.desc||''}</p>${summaryHtml}${metaHtml}
    <div class="popup-links">${urlHtml}${sourceHtml}</div>${lastChecked}`;
}

function edgeDetailHTML(e, byId){
  const s=byId[e.source], t=byId[e.target];
  const style = EDGE_STYLE[e.type]||EDGE_STYLE.weak;
  const sourceHtml = (e.source_ref && e.source_ref!=='not found')
    ? `<div class="popup-links"><a href="${e.source_ref}" target="_blank" rel="noopener">fuente ↗</a></div>`
    : `<div class="popup-links"><span class="not-found">fuente: not found</span></div>`;
  return `<h2>${s?s.name:e.source} → ${t?t.name:e.target}</h2>
    <div class="popup-badges">
      <span class="badge" style="--c:${style.color}">${e.label}</span>
      ${confBadge(e.confidence)}
    </div>
    <p>${e.desc||''}</p>${sourceHtml}`;
}

function render(DATA){
  const {meta, nodes: NODES, edges: EDGES} = DATA;

  if(meta){
    if(meta.title){ document.getElementById('title').textContent = meta.title; document.title = meta.title; }
    if(meta.subtitle) document.getElementById('subtitle').textContent = meta.subtitle;
    if(meta.footer) document.getElementById('footer').textContent = meta.footer;
  }

  const focusId = new URLSearchParams(location.search).get('node');
  buildForceGraph(document.getElementById('graph-wrap'), NODES, EDGES, focusId);
}

function buildForceGraph(container, nodesIn, edgesIn, focusId){
  const nodes = nodesIn.map(n=>Object.assign({},n));
  const links = edgesIn.map(e=>Object.assign({},e));
  const byId = {}; nodes.forEach(n=>byId[n.id]=n);
  // El espacio de simulación crece con el número de nodos (referencia: 1200x760
  // para ~40) para que el grafo tenga sitio para respirar y no se apelotone en
  // el centro; el ajuste de zoom al final del layout encuadra el resultado.
  const scale = Math.sqrt(nodes.length/40);
  const width = Math.round(1200*scale), height = Math.round(760*scale);

  container.innerHTML = `
    <div class="fg-toolbar">
      <input id="fg-search" class="fg-search" placeholder="Buscar por nombre, tipo o país…">
      <div class="fg-zoomctl">
        <button id="fg-zoomin" class="fg-btn" title="Acercar">+</button>
        <button id="fg-zoomout" class="fg-btn" title="Alejar">–</button>
        <button id="fg-reset" class="fg-btn fg-btn-wide" title="Restablecer vista">reset</button>
      </div>
    </div>
    <div id="fg-stage" class="fg-stage">
      <svg id="fg-svg" class="fg-svg" viewBox="0 0 ${width} ${height}"></svg>
      <div id="fg-popup" class="fg-popup" hidden>
        <button id="fg-popup-close" class="fg-popup-close" aria-label="Cerrar">✕</button>
        <div id="fg-popup-body"></div>
      </div>
    </div>`;

  const svg = d3.select(container.querySelector('#fg-svg'));
  const g = svg.append('g');
  const zoom = d3.zoom().scaleExtent([0.35,3]).on('zoom', ev=>g.attr('transform', ev.transform));
  svg.call(zoom);

  // Grado de cada nodo (nº de aristas): los nodos sin ninguna arista no tienen
  // nada que los frene frente a la repulsión y salen despedidos lejos del
  // resto — se anclan a su objetivo con más fuerza que los que sí están
  // conectados, cuya posición ya gobierna la estructura de enlaces.
  const degree = {}; nodes.forEach(n=>degree[n.id]=0);
  links.forEach(l=>{ degree[l.source]=(degree[l.source]||0)+1; degree[l.target]=(degree[l.target]||0)+1; });

  // Disposición en niveles: documentos arriba, laboratorios de frontera en
  // medio, el resto de organizaciones (quién vigila) abajo — hace visible el
  // eje "documento → laboratorio → vigilancia" que es la columna vertebral del
  // mapa. Dentro del nivel de abajo (el más numeroso, ~45 de los 70 nodos), se
  // subagrupa horizontalmente por región geográfica, para que la diversidad
  // fuera del eje EE. UU./Reino Unido que se trabajó esta sesión también sea
  // visible en el layout, no solo en los datos.
  function regionBucket(country){
    if(!country) return null;
    if(country.includes('Reino Unido')) return 'uk';
    if(country.includes('EE. UU.') || country.includes('Internacional')) return 'usa';
    if(country.includes('España') || country.includes('Francia') || country.includes('Países Bajos') || country.includes('Unión Europea')) return 'europe';
    if(country.includes('China')) return 'china';
    if(country.includes('Japón') || country.includes('Corea') || country.includes('Singapur') || country.includes('India') || country.includes('Sudeste Asiático')) return 'asia';
    if(country.includes('Arabia Saudí') || country.includes('Emiratos')) return 'gulf';
    if(country.includes('Brasil') || country.includes('Chile') || country.includes('LatAm')) return 'latam';
    if(country.includes('Sudáfrica') || country.includes('África')) return 'africa';
    return null;
  }
  const REGION_ORDER = ['usa','uk','europe','china','asia','gulf','latam','africa'];
  // El reparto de la banda de abajo (organizaciones) usa posiciones fijas
  // porque están representadas las 8 regiones. Los laboratorios de frontera
  // solo existen en 3-4 de esas 8 (EE. UU./Reino Unido, China, Golfo) — con
  // las mismas fracciones fijas se apelotonarían en el tercio izquierdo del
  // panel en vez de ocupar todo su ancho. Para ellos se recalculan las
  // fracciones solo entre las regiones que de verdad tienen algún nodo de
  // ese nivel, repartidas de punta a punta.
  function regionXFor(kindNodes){
    const present = REGION_ORDER.filter(r=>kindNodes.some(n=>regionBucket(n.country)===r));
    const map = {};
    present.forEach((r,i)=>{ map[r] = present.length>1 ? 0.08 + (i/(present.length-1))*0.84 : 0.5; });
    return map;
  }
  const REGION_X = {usa:0.08, uk:0.20, europe:0.32, china:0.44, asia:0.56, gulf:0.68, latam:0.80, africa:0.92};
  const LAB_REGION_X = regionXFor(nodes.filter(n=>n.type==='frontier-lab'));
  // Anclar documentos y laboratorios todos al mismo width/2 los apelotona en
  // el centro del panel en vez de repartirlos por todo su ancho. Los
  // documentos, que en su mayoría son "Documento vivo"/"Manifiesto" sin país,
  // se reparten por orden de aparición en un espaciado uniforme.
  const docIds = nodes.filter(n=>n.type==='document').map(n=>n.id);
  // Los documentos van en una cuadrícula de varias filas (en una sola fila, con
  // ~20 documentos, los títulos se pisaban): al menos DOC_SPACING px entre
  // columnas, y las filas que hagan falta, repartidas por la altura del panel.
  const DOC_SPACING = 140;
  const DOC_USABLE = width*0.88;
  const docRows = Math.max(1, Math.ceil(docIds.length*DOC_SPACING/DOC_USABLE));
  const docPerRow = Math.ceil(docIds.length/docRows);
  function docSlot(d){
    const i = docIds.indexOf(d.id);
    return {row: Math.floor(i/docPerRow), col: i%docPerRow};
  }
  function targetX(d){
    if(d.type==='document'){
      const {col} = docSlot(d);
      const step = docPerRow>1 ? DOC_USABLE/(docPerRow-1) : 0;
      return width*0.06 + (docPerRow>1 ? col*step : DOC_USABLE/2);
    }
    if(d.type==='frontier-lab'){
      const b = regionBucket(d.country);
      return width*(b && LAB_REGION_X[b]!=null ? LAB_REGION_X[b] : 0.5);
    }
    const b = regionBucket(d.country);
    return b ? width*REGION_X[b] : width/2;
  }
  // Tres paneles fijos (documentos / laboratorios / quién vigila) que además
  // de orientar con una fuerza también "inmovilizan" físicamente cada nodo
  // dentro de su franja — un enlace tirando con fuerza no debe poder sacarlo
  // de su capa, así que además de la fuerza se aplica un clamp duro en cada
  // tick (ver más abajo).
  const BANDS = {
    document: {label:'Documentos', y0:16, y1:height*0.26},
    'frontier-lab': {label:'Laboratorios de frontera (objeto de vigilancia)', y0:height*0.28, y1:height*0.60},
    other: {label:'Quién vigila (investigación, gobernanza, activismo…)', y0:height*0.62, y1:height-16},
  };
  function bandFor(d){ return BANDS[d.type] || BANDS.other; }
  function targetY(d){
    const b = bandFor(d);
    if(d.type==='document' && docRows>1){
      const {row} = docSlot(d);
      const top = b.y0+84, bottom = b.y1-56;
      return top + row*((bottom-top)/(docRows-1));
    }
    return (b.y0+b.y1)/2;
  }
  const bandsG = g.append('g').attr('class','fg-bands');
  Object.values(BANDS).forEach(b=>{
    bandsG.append('rect')
      .attr('x', 8).attr('y', b.y0)
      .attr('width', width-16).attr('height', b.y1-b.y0)
      .attr('fill', 'none')
      .attr('stroke', 'var(--borde)')
      .attr('stroke-width', 1.5)
      .attr('rx', 10);
    bandsG.append('text')
      .attr('x', 20).attr('y', b.y0+24)
      .attr('class', 'fg-band-label')
      .text(b.label);
  });

  // Colisión por rectángulos: cada nodo ocupa el ancho de su etiqueta y la altura
  // de nodo + etiqueta, para que los títulos no se pisen (un círculo no basta:
  // las etiquetas son mucho más anchas que el nodo). Los documentos están fijos.
  nodes.forEach(d=>{
    const lines = wrapLabel(d.name, 20);
    const r = d.type==='frontier-lab'?24:16;
    d.boxW = Math.max(2*r+8, Math.max(...lines.map(l=>l.length))*6.6+10);
    d.boxH = 2*r + 8 + 13*lines.length;
  });
  function rectCollide(){
    let ns = [];
    function force(){
      for(let it=0; it<3; it++){
        for(let i=0;i<ns.length;i++){
          const a = ns[i]; if(a.type==='document') continue;
          for(let j=i+1;j<ns.length;j++){
            const b = ns[j]; if(b.type==='document') continue;
            const dx = b.x-a.x, dy = b.y-a.y;
            const ox = (a.boxW+b.boxW)/2 - Math.abs(dx), oy = (a.boxH+b.boxH)/2 - Math.abs(dy);
            if(ox>0 && oy>0){
              if(ox<oy){ const s = (dx>=0?1:-1)*ox*0.35; a.x-=s; b.x+=s; }
              else { const s = (dy>=0?1:-1)*oy*0.35; a.y-=s; b.y+=s; }
            }
          }
        }
      }
    }
    force.initialize = n => { ns = n; };
    return force;
  }

  const sim = d3.forceSimulation(nodes)
    .force('link', d3.forceLink(links).id(d=>d.id).distance(150).strength(0.4))
    .force('charge', d3.forceManyBody().strength(-480))
    // Documentos y laboratorios llevan un anclaje horizontal fijo (no basado en
    // grado): si no, los labs muy conectados —Anthropic, OpenAI...— se dejan
    // arrastrar por sus aristas hacia el clúster EE. UU./Reino Unido de la
    // banda de abajo, y toda la columna de arriba deriva a la izquierda en vez
    // de quedarse centrada sobre el reparto regional de las organizaciones.
    .force('x', d3.forceX(targetX).strength(d=>d.type==='document' ? 0.9 : d.type==='frontier-lab' ? 0.35 : Math.max(0.02, 0.3/(1+degree[d.id]))))
    .force('y', d3.forceY(targetY).strength(d=>d.type==='document' ? 0.9 : 0.4))
    .force('collide', d3.forceCollide(d=>d.type==='frontier-lab'?30:d.type==='document'?40:20).iterations(2))
    .force('labels', rectCollide());

  // Los documentos se fijan en su casilla de la cuadrícula: los enlaces hacia
  // los laboratorios, que son muchos, los arrastraban y volvían a apelotonarlos.
  nodes.filter(n=>n.type==='document').forEach(d=>{ d.fx = targetX(d); d.fy = targetY(d); d.x = d.fx; d.y = d.fy; });

  const linkGroup = g.append('g').selectAll('g').data(links).join('g');
  const linkHit = linkGroup.append('line')
    .attr('stroke', 'transparent')
    .attr('stroke-width', 14)
    .style('cursor','pointer');
  const linkSel = linkGroup.append('line')
    .attr('stroke', d=>(EDGE_STYLE[d.type]||EDGE_STYLE.weak).color)
    .attr('stroke-width', d=>(EDGE_STYLE[d.type]||EDGE_STYLE.weak).w)
    .attr('stroke-dasharray', d=>{const s=EDGE_STYLE[d.type]||EDGE_STYLE.weak; return s.dash==='none'?null:s.dash;})
    .attr('opacity', 0.5)
    .style('cursor','pointer')
    .style('pointer-events','none');
  linkGroup.on('click',(ev,d)=>{ev.stopPropagation();selectEdge(d,ev);})
    .on('mouseenter',(ev,d)=>highlightEdge(d))
    .on('mouseleave',()=>clearHighlight());

  const nodeSel = g.append('g').selectAll('g').data(nodes).join('g')
    .attr('class','fg-node')
    .call(d3.drag()
      .on('start',(ev,d)=>{if(!ev.active) sim.alphaTarget(0.25).restart(); d.fx=d.x; d.fy=d.y;})
      .on('drag',(ev,d)=>{d.fx=ev.x; d.fy=ev.y;})
      .on('end',(ev,d)=>{if(!ev.active) sim.alphaTarget(0); if(d.type==='document'){ d.fx=targetX(d); d.fy=targetY(d); } else { d.fx=null; d.fy=null; }}));

  function octagonPoints(r){
    const pts=[];
    for(let i=0;i<8;i++){ const a = Math.PI/8 + i*Math.PI/4; pts.push((r*Math.cos(a)).toFixed(2)+','+(r*Math.sin(a)).toFixed(2)); }
    return pts.join(' ');
  }
  nodeSel.each(function(d){
    const sel = d3.select(this);
    if(d.type==='frontier-lab'){
      sel.append('polygon')
        .attr('points', octagonPoints(24))
        .attr('fill', 'var(--node-fill)')
        .attr('stroke', TYPE_COLOR[d.type])
        .attr('stroke-width', 3.5);
    } else if(d.type==='document'){
      // "página con esquina doblada": mismo lenguaje que un icono de documento,
      // con borde sólido (el punteado se leía como placeholder sin renderizar).
      const w=44,h=26,x=-w/2,y=-h/2,fold=9;
      sel.append('path')
        .attr('d', `M${x},${y} H${x+w-fold} L${x+w},${y+fold} V${y+h} H${x} Z`)
        .attr('fill', 'var(--node-fill)')
        .attr('stroke', TYPE_COLOR[d.type])
        .attr('stroke-width', 2)
        .attr('stroke-linejoin', 'round');
      sel.append('path')
        .attr('d', `M${x+w-fold},${y} V${y+fold} H${x+w}`)
        .attr('fill', 'none')
        .attr('stroke', TYPE_COLOR[d.type])
        .attr('stroke-width', 1.4)
        .attr('opacity', 0.7);
    } else {
      sel.append('circle')
        .attr('r', 16)
        .attr('fill', 'var(--node-fill)')
        .attr('stroke', TYPE_COLOR[d.type])
        .attr('stroke-width', 2);
    }
  });

  // Etiqueta en hasta dos líneas (palabras enteras); la segunda se recorta con «…»
  // si aún no cabe. El nombre completo queda como tooltip del nodo.
  function wrapLabel(name, max){
    const words = name.split(/\s+/);
    let lines = [], cur = '';
    words.forEach(w=>{
      if(cur && (cur+' '+w).length>max){ lines.push(cur); cur = w; }
      else cur = cur ? cur+' '+w : w;
    });
    lines.push(cur);
    if(lines.length>2) lines = [lines[0], lines.slice(1).join(' ')];
    return lines.map((l,i)=> l.length>max && (i===1 || lines.length===1) ? l.slice(0,max-1)+'…' : l);
  }
  nodeSel.append('title').text(d=>d.name);
  nodeSel.append('text')
    .attr('text-anchor','middle')
    .attr('class','fg-node-label')
    .each(function(d){
      const y0 = (d.type==='frontier-lab'?24:d.type==='document'?13:16)+13;
      const sel = d3.select(this);
      wrapLabel(d.name, 20).forEach((line,i)=>{
        sel.append('tspan').attr('x',0).attr('y', y0 + i*13).text(line);
      });
    });

  nodeSel.on('click',(ev,d)=>{ev.stopPropagation();selectNode(d,ev);})
    .on('mouseenter',(ev,d)=>highlight(d))
    .on('mouseleave',()=>clearHighlight());
  svg.on('click', ()=>{clearHighlight();hidePopup();});

  sim.on('tick', ()=>{
    // Clamp duro: el nodo nunca puede salir de su panel, por fuerte que tire
    // un enlace hacia una capa distinta — el panel dibujado y el límite real
    // del nodo son la misma frontera.
    nodes.forEach(d=>{
      const b = bandFor(d);
      const r = (d.type==='frontier-lab'?42:d.type==='document'?40:34) + 12;
      d.y = Math.max(b.y0+r, Math.min(b.y1-r, d.y));
      d.x = Math.max(r, Math.min(width-r, d.x));
    });
    linkHit.attr('x1',d=>d.source.x).attr('y1',d=>d.source.y).attr('x2',d=>d.target.x).attr('y2',d=>d.target.y);
    linkSel.attr('x1',d=>d.source.x).attr('y1',d=>d.source.y).attr('x2',d=>d.target.x).attr('y2',d=>d.target.y);
    nodeSel.attr('transform',d=>`translate(${d.x},${d.y})`);
  });

  // Al enfriarse la simulación, encuadra el resultado real (que puede ser más
  // ancho/alto que el viewBox base) en vez de dejar la vista inicial recortada
  // o con espacio vacío — el zoom/pan interactivo sigue disponible después.
  let fitted = false;
  sim.on('end', ()=>{
    if(fitted) return;
    fitted = true;
    const focusNode = focusId ? nodes.find(n=>n.id===focusId) : null;
    if(focusNode){
      const k = 1.4;
      const tx = width/2 - k*focusNode.x, ty = height/2 - k*focusNode.y;
      svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity.translate(tx,ty).scale(k))
        .on('end', ()=>{
          highlight(focusNode);
          const stageRect = stageEl.getBoundingClientRect();
          showPopupAt(stageRect.width/2, stageRect.height/2, nodeDetailHTML(focusNode));
        });
      return;
    }
    const pad = 40;
    const xs = nodes.map(d=>d.x), ys = nodes.map(d=>d.y);
    const x0 = Math.min(...xs)-pad, x1 = Math.max(...xs)+pad;
    const y0 = Math.min(...ys)-pad, y1 = Math.max(...ys)+pad;
    const k = Math.max(0.35, Math.min(3, 0.95*Math.min(width/(x1-x0), height/(y1-y0))));
    const tx = width/2 - k*(x0+x1)/2, ty = height/2 - k*(y0+y1)/2;
    svg.transition().duration(500).call(zoom.transform, d3.zoomIdentity.translate(tx,ty).scale(k));
  });

  // Búsqueda activa: al salir de un hover, clearHighlight debe volver al
  // filtrado de la búsqueda (si lo hay), no siempre a opacidad plena — si no,
  // basta pasar el ratón por un nodo para "reencender" todo el mapa y perder
  // el resultado de la búsqueda.
  let currentQuery = '';
  function highlight(d){
    const connIds = new Set([d.id]);
    links.forEach(l=>{ if(l.source.id===d.id) connIds.add(l.target.id); if(l.target.id===d.id) connIds.add(l.source.id); });
    nodeSel.style('opacity', n=>connIds.has(n.id)?1:0.15);
    linkSel.style('opacity', l=>(l.source.id===d.id||l.target.id===d.id)?1:0.04);
  }
  function clearHighlight(){
    if(currentQuery){ applySearch(currentQuery); return; }
    nodeSel.style('opacity',1); linkSel.style('opacity',0.5);
  }
  function highlightEdge(d){
    nodeSel.style('opacity', n=>(n.id===d.source.id||n.id===d.target.id)?1:0.15);
    linkSel.style('opacity', l=>l===d?1:0.04);
  }

  const stageEl = container.querySelector('#fg-stage');
  const popupEl = container.querySelector('#fg-popup');
  const popupBody = container.querySelector('#fg-popup-body');
  container.querySelector('#fg-popup-close').addEventListener('click', (ev)=>{ev.stopPropagation();hidePopup();});
  function hidePopup(){ popupEl.hidden = true; }
  function showPopupAt(x,y,html){
    popupBody.innerHTML = html;
    popupEl.hidden = false;
    const stageRect = stageEl.getBoundingClientRect();
    const pw = 380, margin=12;
    let left = x, top = y + 14;
    if(left + pw + margin > stageRect.width) left = stageRect.width - pw - margin;
    if(left < margin) left = margin;
    if(top + 320 > stageRect.height) top = Math.max(margin, y - 320);
    popupEl.style.left = left+'px';
    popupEl.style.top = top+'px';
  }
  function selectNode(n, ev){
    const [x,y] = d3.pointer(ev, stageEl);
    showPopupAt(x,y,nodeDetailHTML(n));
  }
  function selectEdge(e, ev){
    const [x,y] = d3.pointer(ev, stageEl);
    const norm = Object.assign({}, e, {source: e.source.id||e.source, target: e.target.id||e.target});
    showPopupAt(x,y,edgeDetailHTML(norm, byId));
  }

  function matchesQuery(d,q){
    return d.name.toLowerCase().includes(q)
      || (d.country||'').toLowerCase().includes(q)
      || (TYPE_LABEL[d.type]||d.type).toLowerCase().includes(q);
  }
  function applySearch(q){
    currentQuery = q;
    if(!q){ nodeSel.style('opacity',1); linkSel.style('opacity',0.5); return; }
    nodeSel.style('opacity', d=>matchesQuery(d,q)?1:0.1);
    linkSel.style('opacity', 0.04);
  }
  container.querySelector('#fg-search').addEventListener('input', ev=>{
    applySearch(ev.target.value.trim().toLowerCase());
  });
  container.querySelector('#fg-zoomin').addEventListener('click', ()=>svg.transition().duration(200).call(zoom.scaleBy,1.3));
  container.querySelector('#fg-zoomout').addEventListener('click', ()=>svg.transition().duration(200).call(zoom.scaleBy,0.75));
  container.querySelector('#fg-reset').addEventListener('click', ()=>svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity));
}
