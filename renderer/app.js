// DraftDesk — workflow drafting table
// Single-file app logic. State is held in `state` and persisted to localStorage.

const STORAGE_KEY = 'draftdesk.v1';

// ---------- state ----------
const defaultState = () => ({
  projects: [],
  currentProjectId: null,
});

let state = load() || seed();

function seed() {
  const s = defaultState();
  const p = newProject('Untitled workflow');
  p.description = 'Describe the workflow here. What question are you answering? What sources feed it?';
  // a couple of starter variables, gently placed
  p.variables.push(mkVar({ name: 'raw_data.csv',  type: 'input',     x: 80,  y: 100, desc: 'Source file. Note origin + date pulled.' }));
  p.variables.push(mkVar({ name: 'clean_df',      type: 'transform', x: 360, y: 100, desc: 'Cleaning steps: dedupe, parse dates, drop nulls.' }));
  p.variables.push(mkVar({ name: 'headline_stat', type: 'metric',    x: 640, y: 100, desc: 'The number you will quote.' }));
  // link them
  p.edges.push({ id: uid(), from: p.variables[0].id, to: p.variables[1].id });
  p.edges.push({ id: uid(), from: p.variables[1].id, to: p.variables[2].id });
  s.projects.push(p);
  s.currentProjectId = p.id;
  return s;
}

function newProject(title) {
  return {
    id: uid(),
    title: title || 'Untitled workflow',
    description: '',
    variables: [],
    edges: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function mkVar({ name='variable', type='dataset', x=120, y=120, desc='', parentId=null }) {
  return { id: uid(), name, type, description: desc, x, y, parentId };
}

function uid() { return Math.random().toString(36).slice(2, 10); }

function save() {
  const p = currentProject();
  if (p) p.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s.projects) return null;
    return s;
  } catch { return null; }
}

function currentProject() {
  return state.projects.find(p => p.id === state.currentProjectId) || null;
}

// ---------- DOM refs ----------
const $ = sel => document.querySelector(sel);
const projectList = $('#project-list');
const nodesEl = $('#nodes');
const edgesEl = $('#edges');
const boardEl = $('#board');
const boardWrap = document.querySelector('.board-wrap');
const emptyHint = $('#empty-hint');

const inspectorEmpty = $('#inspector-empty');
const inspectorProject = $('#inspector-project');
const inspectorVar = $('#inspector-var');

const projTitle = $('#proj-title');
const projDesc  = $('#proj-desc');
const varName   = $('#var-name');
const varType   = $('#var-type');
const varParent = $('#var-parent');
const varParentWrap = $('#var-parent-wrap');
const varDesc   = $('#var-desc');

let selection = { kind: 'project', id: null }; // 'project' | 'variable'
let connectMode = false;
let pendingConnectFrom = null; // variable id when user clicked an "out" port
let tempEdge = null; // svg path
let drag = null; // active drag of a node

// ---------- render ----------
function render() {
  renderProjects();
  renderBoard();
  renderInspector();
}

function renderProjects() {
  projectList.innerHTML = '';
  state.projects
    .slice()
    .sort((a,b) => b.updatedAt - a.updatedAt)
    .forEach(p => {
      const li = document.createElement('li');
      li.dataset.id = p.id;
      if (p.id === state.currentProjectId) li.classList.add('active');
      li.innerHTML = `<span>${escapeHTML(p.title)}</span><small>${p.variables.length}v</small>`;
      li.addEventListener('click', () => {
        state.currentProjectId = p.id;
        selection = { kind: 'project', id: p.id };
        save(); render();
      });
      projectList.appendChild(li);
    });
}

function renderBoard() {
  const p = currentProject();
  nodesEl.innerHTML = '';
  clearEdges();

  if (!p || p.variables.length === 0) {
    emptyHint.hidden = false;
  } else {
    emptyHint.hidden = true;
  }

  if (!p) return;

  // draw edges first (visually under nodes is fine — svg covers full board)
  p.edges.forEach(e => drawEdge(e));

  // nodes
  p.variables.forEach(v => {
    const el = document.createElement('div');
    el.className = 'node';
    el.dataset.id = v.id;
    el.dataset.type = v.type;
    el.style.left = v.x + 'px';
    el.style.top = v.y + 'px';
    el.style.setProperty('--tilt', (hash(v.id) % 21 - 10) / 10 + 'deg');
    if (selection.kind === 'variable' && selection.id === v.id) el.classList.add('selected');

    const parentName = v.parentId
      ? (p.variables.find(x => x.id === v.parentId)?.name || '')
      : '';
    el.innerHTML = `
      <div class="n-head">
        <span class="n-name">${escapeHTML(v.name)}</span>
        <span class="n-type">${escapeHTML(v.type)}</span>
      </div>
      <div class="n-desc">${escapeHTML(v.description || '')}</div>
      ${parentName ? `<div class="n-parent">↳ ${escapeHTML(parentName)}</div>` : ''}
      <span class="port in"  title="incoming"></span>
      <span class="port out" title="drag to connect"></span>
    `;

    // selection
    el.addEventListener('mousedown', (e) => {
      if (e.target.classList.contains('port')) return;
      selectVariable(v.id);
      startDrag(e, v, el);
    });

    // ports — drag to connect
    el.querySelector('.port.out').addEventListener('mousedown', (e) => {
      e.stopPropagation();
      beginConnect(v.id, e);
    });

    nodesEl.appendChild(el);
  });
}

function drawEdge(e) {
  const p = currentProject();
  const a = p.variables.find(v => v.id === e.from);
  const b = p.variables.find(v => v.id === e.to);
  if (!a || !b) return;

  const x1 = a.x + 200, y1 = a.y + 45;
  const x2 = b.x, y2 = b.y + 45;
  const d = bezier(x1, y1, x2, y2);
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;

  const NS = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', 'edge');

  const wire = document.createElementNS(NS, 'path');
  wire.setAttribute('class', 'wire');
  wire.setAttribute('d', d);
  wire.setAttribute('marker-end', 'url(#arrow)');
  g.appendChild(wire);

  const hit = document.createElementNS(NS, 'path');
  hit.setAttribute('class', 'hit');
  hit.setAttribute('d', d);
  const cut = () => {
    const proj = currentProject();
    proj.edges = proj.edges.filter(x => x.id !== e.id);
    save(); render(); toast('connection cut');
  };
  hit.addEventListener('click', cut);
  g.appendChild(hit);

  // midpoint × button (visible on hover)
  const cutG = document.createElementNS(NS, 'g');
  cutG.setAttribute('class', 'cut-btn');
  cutG.setAttribute('transform', `translate(${mx}, ${my})`);
  const circle = document.createElementNS(NS, 'circle');
  circle.setAttribute('r', '9');
  cutG.appendChild(circle);
  const cross = document.createElementNS(NS, 'text');
  cross.setAttribute('text-anchor', 'middle');
  cross.setAttribute('dominant-baseline', 'central');
  cross.setAttribute('y', '1');
  cross.textContent = '×';
  cutG.appendChild(cross);
  cutG.addEventListener('click', cut);
  g.appendChild(cutG);

  edgesEl.appendChild(g);
}

function bezier(x1, y1, x2, y2) {
  const dx = Math.max(40, Math.abs(x2 - x1) * 0.4);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function clearEdges() {
  Array.from(edgesEl.querySelectorAll('path, g.edge, g.cut-btn')).forEach(n => n.remove());
}

// ---------- inspector ----------
function renderInspector() {
  inspectorEmpty.hidden = true;
  inspectorProject.hidden = true;
  inspectorVar.hidden = true;

  const p = currentProject();
  if (!p) { inspectorEmpty.hidden = false; return; }

  if (selection.kind === 'variable') {
    const v = p.variables.find(x => x.id === selection.id);
    if (v) {
      inspectorVar.hidden = false;
      varName.value = v.name;
      varType.value = v.type;
      varDesc.value = v.description || '';
      // populate "Belongs to" dropdown with available dataframes
      varParent.innerHTML = '<option value="">— none —</option>';
      p.variables
        .filter(x => x.type === 'dataframe' && x.id !== v.id)
        .forEach(df => {
          const opt = document.createElement('option');
          opt.value = df.id;
          opt.textContent = df.name;
          if (v.parentId === df.id) opt.selected = true;
          varParent.appendChild(opt);
        });
      // dataframes themselves don't have parents in v1
      varParentWrap.style.display = (v.type === 'dataframe') ? 'none' : '';
      return;
    }
  }
  // default to project
  inspectorProject.hidden = false;
  projTitle.value = p.title;
  projDesc.value = p.description || '';
}

function selectVariable(id) {
  selection = { kind: 'variable', id };
  renderInspector();
  // update selected outlines without full re-render
  document.querySelectorAll('.node').forEach(n => n.classList.toggle('selected', n.dataset.id === id));
}

// ---------- drag nodes ----------
function startDrag(e, v, el) {
  const startX = e.clientX, startY = e.clientY;
  const origX = v.x, origY = v.y;
  // If v is a dataframe, snapshot original positions of its children too
  let children = [];
  if (v.type === 'dataframe') {
    const p = currentProject();
    children = p.variables
      .filter(c => c.parentId === v.id)
      .map(c => ({ v: c, origX: c.x, origY: c.y, el: document.querySelector(`.node[data-id="${c.id}"]`) }));
  }
  drag = { v, el, startX, startY, origX, origY, children };
  document.addEventListener('mousemove', onDrag);
  document.addEventListener('mouseup', endDrag);
  e.preventDefault();
}
function onDrag(e) {
  if (!drag) return;
  const dx = e.clientX - drag.startX;
  const dy = e.clientY - drag.startY;
  drag.v.x = Math.max(0, drag.origX + dx);
  drag.v.y = Math.max(0, drag.origY + dy);
  drag.el.style.left = drag.v.x + 'px';
  drag.el.style.top  = drag.v.y + 'px';
  // move children of a dataframe together
  drag.children.forEach(c => {
    c.v.x = Math.max(0, c.origX + dx);
    c.v.y = Math.max(0, c.origY + dy);
    if (c.el) {
      c.el.style.left = c.v.x + 'px';
      c.el.style.top  = c.v.y + 'px';
    }
  });
  // redraw edges
  clearEdges();
  currentProject().edges.forEach(drawEdge);
}
function endDrag() {
  if (!drag) return;
  drag = null;
  document.removeEventListener('mousemove', onDrag);
  document.removeEventListener('mouseup', endDrag);
  save();
}

// ---------- connect mode (port drag) ----------
function beginConnect(fromId, e) {
  pendingConnectFrom = fromId;
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('class', 'temp');
  edgesEl.appendChild(path);
  tempEdge = path;
  document.addEventListener('mousemove', moveConnect);
  document.addEventListener('mouseup', endConnect);
}
function moveConnect(e) {
  if (!tempEdge) return;
  const p = currentProject();
  const a = p.variables.find(v => v.id === pendingConnectFrom);
  const rect = boardWrap.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  tempEdge.setAttribute('d', bezier(a.x + 200, a.y + 45, mx, my));
}
function endConnect(e) {
  document.removeEventListener('mousemove', moveConnect);
  document.removeEventListener('mouseup', endConnect);
  if (tempEdge) tempEdge.remove();
  tempEdge = null;

  // figure out which node we're over
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const nodeEl = el && el.closest('.node');
  if (nodeEl && nodeEl.dataset.id && nodeEl.dataset.id !== pendingConnectFrom) {
    const p = currentProject();
    const exists = p.edges.some(x => x.from === pendingConnectFrom && x.to === nodeEl.dataset.id);
    if (!exists) {
      p.edges.push({ id: uid(), from: pendingConnectFrom, to: nodeEl.dataset.id });
      save(); render(); toast('connection drawn');
    }
  }
  pendingConnectFrom = null;
}

// ---------- toolbar / shortcuts ----------
$('#btn-add-var').addEventListener('click', () => addVariable());
$('#btn-add-frame').addEventListener('click', () => addVariable({ type: 'dataframe', name: 'new_dataframe' }));
$('#btn-new-project').addEventListener('click', () => {
  const p = newProject('Untitled workflow');
  state.projects.push(p);
  state.currentProjectId = p.id;
  selection = { kind: 'project', id: p.id };
  save(); render();
});
$('#btn-export').addEventListener('click', exportMarkdown);
$('#btn-fit').addEventListener('click', fitView);
$('#btn-connect').addEventListener('click', () => {
  connectMode = !connectMode;
  $('#btn-connect').classList.toggle('active', connectMode);
  boardEl.classList.toggle('connect-mode', connectMode);
  toast(connectMode ? 'connect mode on — drag from one node to another' : 'connect mode off');
});

boardEl.addEventListener('dblclick', (e) => {
  if (e.target.closest('.node')) return;
  const rect = boardEl.getBoundingClientRect();
  addVariable({ x: e.clientX - rect.left - 100, y: e.clientY - rect.top - 30 });
});

// connect-mode shortcut: click two nodes
boardEl.addEventListener('click', (e) => {
  if (!connectMode) return;
  const n = e.target.closest('.node');
  if (!n) return;
  if (!pendingConnectFrom) {
    pendingConnectFrom = n.dataset.id;
    n.classList.add('selected');
    toast('now click the target node');
  } else if (pendingConnectFrom !== n.dataset.id) {
    const p = currentProject();
    if (!p.edges.some(x => x.from === pendingConnectFrom && x.to === n.dataset.id)) {
      p.edges.push({ id: uid(), from: pendingConnectFrom, to: n.dataset.id });
    }
    pendingConnectFrom = null;
    save(); render();
  }
});

document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (e.key === 'n' && !e.shiftKey) { addVariable(); e.preventDefault(); }
  else if (e.key === 'N' && e.shiftKey) { addVariable({ type: 'dataframe', name: 'new_dataframe' }); e.preventDefault(); }
  else if (e.key === 'c') { $('#btn-connect').click(); }
  else if (e.key === 'f') { fitView(); }
  else if ((e.metaKey || e.ctrlKey) && e.key === 'e') { exportMarkdown(); e.preventDefault(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (selection.kind === 'variable') deleteVariable(selection.id);
  }
});

function addVariable(opts = {}) {
  const p = currentProject();
  if (!p) return;
  // If the user has a variable inside a dataframe selected, the new one inherits that parent
  let inheritedParent = null;
  if (selection.kind === 'variable') {
    const sel = p.variables.find(x => x.id === selection.id);
    if (sel && sel.type === 'dataframe') inheritedParent = sel.id;
    else if (sel && sel.parentId) inheritedParent = sel.parentId;
  }
  const v = mkVar({
    name: opts.name ?? 'new_variable',
    type: opts.type ?? 'dataset',
    x: opts.x ?? 200 + Math.random()*200,
    y: opts.y ?? 200 + Math.random()*120,
    parentId: opts.type === 'dataframe' ? null : inheritedParent,
  });
  p.variables.push(v);
  selection = { kind: 'variable', id: v.id };
  save(); render();
  setTimeout(() => varName.focus(), 0);
}

function deleteVariable(id) {
  const p = currentProject();
  if (!p) return;
  // orphan children of a deleted dataframe
  p.variables.forEach(v => { if (v.parentId === id) v.parentId = null; });
  p.variables = p.variables.filter(v => v.id !== id);
  p.edges = p.edges.filter(e => e.from !== id && e.to !== id);
  selection = { kind: 'project', id: p.id };
  save(); render(); toast('variable removed');
}

// ---------- inspector inputs ----------
projTitle.addEventListener('input', () => {
  const p = currentProject(); if (!p) return;
  p.title = projTitle.value; save(); renderProjects();
});
projDesc.addEventListener('input', () => {
  const p = currentProject(); if (!p) return;
  p.description = projDesc.value; save();
});

varName.addEventListener('input', () => {
  const v = currentVariable(); if (!v) return;
  v.name = varName.value; save();
  const el = document.querySelector(`.node[data-id="${v.id}"] .n-name`);
  if (el) el.textContent = v.name;
});
varType.addEventListener('change', () => {
  const v = currentVariable(); if (!v) return;
  v.type = varType.value;
  // when becoming a dataframe, clear its own parent (frames can't nest in v1)
  if (v.type === 'dataframe') v.parentId = null;
  save(); render();
});
varParent.addEventListener('change', () => {
  const v = currentVariable(); if (!v) return;
  v.parentId = varParent.value || null;
  save(); render();
});
varDesc.addEventListener('input', () => {
  const v = currentVariable(); if (!v) return;
  v.description = varDesc.value; save();
  const el = document.querySelector(`.node[data-id="${v.id}"] .n-desc`);
  if (el) el.textContent = v.description;
});

$('#btn-delete-var').addEventListener('click', () => {
  if (selection.kind === 'variable') deleteVariable(selection.id);
});
$('#btn-delete-project').addEventListener('click', () => {
  const p = currentProject(); if (!p) return;
  if (!confirm(`Delete project "${p.title}"? This cannot be undone.`)) return;
  state.projects = state.projects.filter(x => x.id !== p.id);
  state.currentProjectId = state.projects[0]?.id || null;
  if (!state.currentProjectId) {
    const np = newProject('Untitled workflow');
    state.projects.push(np); state.currentProjectId = np.id;
  }
  selection = { kind: 'project', id: state.currentProjectId };
  save(); render();
});

function currentVariable() {
  const p = currentProject();
  if (!p || selection.kind !== 'variable') return null;
  return p.variables.find(v => v.id === selection.id) || null;
}

// ---------- view utilities ----------
function fitView() {
  const p = currentProject();
  if (!p || !p.variables.length) return;
  const minX = Math.min(...p.variables.map(v => v.x));
  const minY = Math.min(...p.variables.map(v => v.y));
  const offX = Math.max(0, 40 - minX);
  const offY = Math.max(0, 40 - minY);
  if (offX || offY) {
    p.variables.forEach(v => { v.x += offX; v.y += offY; });
    save(); render(); toast('fit to view');
  }
}

// ---------- markdown export ----------
function exportMarkdown() {
  const p = currentProject();
  if (!p) return;
  const md = projectToMarkdown(p);
  const suggested = (p.title || 'project').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() + '.md';
  if (window.dd && window.dd.saveMarkdown) {
    window.dd.saveMarkdown({ suggestedName: suggested, content: md })
      .then(r => { if (r && r.ok) toast('saved → ' + r.filePath); });
  } else {
    // browser fallback
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = suggested; a.click();
    URL.revokeObjectURL(url);
    toast('downloaded ' + suggested);
  }
}
if (window.dd && window.dd.onExportMd) window.dd.onExportMd(() => exportMarkdown());

function projectToMarkdown(p) {
  const date = new Date(p.updatedAt || Date.now()).toISOString().slice(0,10);
  const lines = [];
  lines.push(`# ${p.title}`);
  lines.push('');
  lines.push(`*updated ${date}*`);
  lines.push('');
  if (p.description) {
    lines.push('## Description');
    lines.push('');
    lines.push(p.description.trim());
    lines.push('');
  }
  if (p.variables.length) {
    lines.push('## Variables');
    lines.push('');
    const frames = p.variables.filter(v => v.type === 'dataframe')
      .sort((a,b) => a.y - b.y || a.x - b.x);
    const loose = p.variables.filter(v => v.type !== 'dataframe' && !v.parentId)
      .sort((a,b) => a.y - b.y || a.x - b.x);

    frames.forEach(df => {
      lines.push(`### \`${df.name}\` *(dataframe)*`);
      lines.push('');
      if (df.description) { lines.push(df.description.trim()); lines.push(''); }
      const kids = p.variables
        .filter(v => v.parentId === df.id)
        .sort((a,b) => a.y - b.y || a.x - b.x);
      if (kids.length) {
        kids.forEach(v => {
          const desc = v.description ? ' — ' + v.description.trim().replace(/\s*\n+\s*/g, ' ') : '';
          lines.push(`- **\`${v.name}\`** *(${v.type})*${desc}`);
        });
        lines.push('');
      }
    });

    if (loose.length) {
      if (frames.length) { lines.push('### (ungrouped)'); lines.push(''); }
      loose.forEach(v => {
        lines.push(`${frames.length ? '#### ' : '### '}\`${v.name}\` *(${v.type})*`);
        lines.push('');
        if (v.description) { lines.push(v.description.trim()); lines.push(''); }
      });
    }
  }
  if (p.edges.length) {
    lines.push('## Workflow');
    lines.push('');
    p.edges.forEach(e => {
      const a = p.variables.find(v => v.id === e.from);
      const b = p.variables.find(v => v.id === e.to);
      if (a && b) lines.push(`- \`${a.name}\` → \`${b.name}\``);
    });
    lines.push('');
  }
  lines.push('---');
  lines.push('*drafted in DraftDesk*');
  return lines.join('\n');
}

// ---------- helpers ----------
function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}
function hash(s) { let h = 0; for (const c of s) h = (h*31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

let toastTimer = null;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 1800);
}

// ---------- boot ----------
selection = { kind: 'project', id: state.currentProjectId };
render();
