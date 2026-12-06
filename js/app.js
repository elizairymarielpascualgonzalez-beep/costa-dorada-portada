(() => {
'use strict';

/* =====================================================================
   Costa Dorada · Plataforma web de reservas
   Aplicación 100% en el navegador (los datos se guardan en localStorage).
   ===================================================================== */

const KEY = 'costadorada_db_v1';
const $ = (s, e = document) => e.querySelector(s);
const $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dstr(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return dstr(d); };
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const minStr = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const fmtDate = s => { try { return cap1(new Date(s + 'T00:00:00').toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })); } catch { return s; } };
const fmtShort = s => { try { return cap1(new Date(s + 'T00:00:00').toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' })); } catch { return s; } };
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00'));
const isTime = s => /^\d{2}:\d{2}$/.test(s);

const MENU_GROUPS = {
  'Menú General': ['Entradas', 'Sopas y ensaladas', 'Mariscos', 'Parrilla', 'Arroces y pastas', 'Acompañantes', 'Menú infantil', 'Postres'],
  'Carta de Bebidas': ['Sin alcohol', 'Cócteles', 'Cervezas y vinos']
};
const CATS = Object.values(MENU_GROUPS).flat();
const ROLES = { cliente: 'Cliente', personal: 'Personal del restaurante', admin: 'Administrador' };
const STATUS = {
  confirmada: ['Confirmada', 'b-blue'],
  verificada: ['Llegó · verificada', 'b-ok'],
  completada: ['Completada', 'b-gray'],
  cancelada: ['Cancelada', 'b-bad']
};
const BLOCKING = ['confirmada', 'verificada'];

let db = null;
let CUR = '';                                    // ruta actual (#/...)
let rs = null;                                   // estado del formulario de reserva
let menuCat = 'Menú General';                    // pestaña activa de la carta
let menuZoom = 1;
const CAN_PRINT = !window.claude;               // el visor de demostración no permite imprimir
let A = { tab: 'reservas', f: { date: '', status: '', q: '' } };
let S = { date: today(), code: '', found: null, msg: '' };

/* ---------------------------------------------------------------- datos */
async function hash(p) {
  const salt = 'cd|' + p;
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  } catch {
    let h = 5381; for (const c of salt) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
    return 'f' + h;
  }
}

function seedMenu() {
  const M = (name, category, price, description) => ({ id: uid(), name, category, price, description, available: true });
  return [
    M('Ceviche de corvina', 'Entradas', 650, 'Pescado fresco en limón, cebolla morada y cilantro.'),
    M('Aros de calamar', 'Entradas', 520, 'Crujientes, con salsa tártara de la casa.'),
    M('Tostones con camarones', 'Entradas', 590, 'Plátano verde frito con camarones al ajillo.'),
    M('Mazorcas a la parrilla', 'Entradas', 280, 'Asadas a la brasa, con mantequilla y sal.'),
    M('Croquetas de yuca y queso', 'Entradas', 380, 'Doradas, con salsa de ajo y cilantro.'),
    M('Pastelitos de jaiba', 'Entradas', 450, 'Rellenos de cangrejo, con salsa picante suave.'),
    M('Carpaccio de pulpo', 'Entradas', 720, 'Láminas de pulpo, aceite de oliva y limón.'),

    M('Sopa de pescado', 'Sopas y ensaladas', 480, 'Caldo casero con pescado fresco y vegetales.'),
    M('Sopa de mariscos', 'Sopas y ensaladas', 620, 'Camarones, calamar y pescado en caldo de coco.'),
    M('Ensalada Costa', 'Sopas y ensaladas', 420, 'Hojas frescas, aguacate, mango y maracuyá.'),
    M('Ensalada de aguacate y camarón', 'Sopas y ensaladas', 580, 'Camarones salteados sobre aguacate y lechuga.'),
    M('Ensalada César con pollo', 'Sopas y ensaladas', 480, 'Pollo a la parrilla, crutones y queso parmesano.'),

    M('Pescado frito entero', 'Mariscos', 1150, 'Con arroz de coco, tostones y ensalada.'),
    M('Filete de pescado al ajillo', 'Mariscos', 980, 'En salsa de ajo, con arroz blanco y ensalada.'),
    M('Pescado a la plancha', 'Mariscos', 1050, 'Con vegetales salteados y puré de yuca.'),
    M('Camarones a la parrilla', 'Mariscos', 1450, 'Camarones jumbo con pimientos, a la brasa.'),
    M('Langostinos al ajillo', 'Mariscos', 1650, 'Salteados en mantequilla de ajo, con guarnición.'),
    M('Langosta a la mantequilla', 'Mariscos', 2900, 'Langosta fresca, con arroz y vegetales.'),
    M('Pulpo a la parrilla', 'Mariscos', 1350, 'Tierno, con papas rústicas y salsa chimichurri.'),
    M('Mariscada Costa Dorada', 'Mariscos', 2450, 'Surtido de mariscos del día. Para dos personas.'),

    M('Brochetas de res y pollo', 'Parrilla', 980, 'Jugosas, cocinadas frente al mar.'),
    M('Filete de res a la parrilla', 'Parrilla', 1550, 'Corte tierno con papas rústicas.'),
    M('Churrasco', 'Parrilla', 1650, 'Con chimichurri, yuca frita y ensalada.'),
    M('Pollo a la parrilla', 'Parrilla', 780, 'Marinado en hierbas, con arroz y ensalada.'),
    M('Costillas BBQ', 'Parrilla', 1250, 'Glaseadas en salsa BBQ, con papas fritas.'),
    M('Parrillada del chef', 'Parrilla', 1850, 'Res, pollo y camarones con mazorcas. Para compartir.'),

    M('Arroz marinero', 'Arroces y pastas', 1250, 'Arroz caldoso con mariscos del día.'),
    M('Arroz con camarones', 'Arroces y pastas', 1100, 'Sofrito criollo, camarones y pimientos.'),
    M('Pasta de mariscos', 'Arroces y pastas', 1100, 'Fettuccine con salsa cremosa de mariscos.'),
    M('Pasta al pesto con camarones', 'Arroces y pastas', 980, 'Penne, pesto de albahaca y camarones salteados.'),
    M('Fettuccine Alfredo con pollo', 'Arroces y pastas', 780, 'Salsa cremosa de queso y pollo a la plancha.'),

    M('Tostones', 'Acompañantes', 180, 'Plátano verde frito, crujiente.'),
    M('Arroz de coco', 'Acompañantes', 200, 'Cocido en leche de coco.'),
    M('Papas fritas', 'Acompañantes', 180, 'Cortadas en casa.'),
    M('Yuca frita', 'Acompañantes', 190, 'Dorada, con salsa de ajo.'),
    M('Ensalada verde', 'Acompañantes', 220, 'Lechuga, tomate, pepino y zanahoria.'),

    M('Deditos de pollo', 'Menú infantil', 420, 'Con papas fritas y jugo.'),
    M('Pasta con salsa de tomate', 'Menú infantil', 350, 'Con queso rallado y jugo.'),
    M('Mini hamburguesa', 'Menú infantil', 450, 'Con papas fritas y jugo.'),
    M('Pescadito frito', 'Menú infantil', 480, 'Con arroz blanco y jugo.'),

    M('Pie de limón', 'Postres', 380, 'Base crocante y merengue tostado.'),
    M('Mousse de chocolate', 'Postres', 340, 'En vasitos individuales, intenso y suave.'),
    M('Tartaleta de frutas', 'Postres', 360, 'Crema pastelera y frutas frescas.'),
    M('Crema con trufas', 'Postres', 320, 'Vasitos de crema suave con trufas de chocolate.'),
    M('Tres leches de coco', 'Postres', 360, 'Bizcocho húmedo bañado en tres leches y coco.'),
    M('Cheesecake de maracuyá', 'Postres', 390, 'Base de galleta y cobertura de maracuyá.'),
    M('Flan de coco', 'Postres', 300, 'Con caramelo casero.'),
    M('Helado tropical', 'Postres', 280, 'Tres bolas de frutas de temporada.'),

    M('Limonada de coco', 'Sin alcohol', 220, 'Refrescante, con leche de coco.'),
    M('Jugo natural', 'Sin alcohol', 180, 'Fruta de temporada.'),
    M('Batida de frutas', 'Sin alcohol', 240, 'Con leche o agua, a tu gusto.'),
    M('Té frío', 'Sin alcohol', 150, 'De limón o durazno.'),
    M('Refresco', 'Sin alcohol', 120, 'Variedad de sabores.'),
    M('Agua mineral', 'Sin alcohol', 100, 'Con o sin gas.'),
    M('Café', 'Sin alcohol', 120, 'Recién colado.'),

    M('Cóctel Atardecer', 'Cócteles', 420, 'Ron, naranja, maracuyá y un toque de granadina.'),
    M('Piña colada', 'Cócteles', 380, 'Ron, piña y crema de coco.'),
    M('Mojito', 'Cócteles', 360, 'Ron, hierbabuena, limón y soda.'),
    M('Margarita', 'Cócteles', 400, 'Tequila, limón y borde de sal.'),
    M('Daiquirí de fresa', 'Cócteles', 380, 'Ron, fresas y limón, frozen.'),
    M('Mai Tai', 'Cócteles', 420, 'Ron, naranja, almendra y limón.'),

    M('Cerveza nacional', 'Cervezas y vinos', 200, 'Bien fría.'),
    M('Cerveza artesanal', 'Cervezas y vinos', 250, 'Rubia, ámbar o negra.'),
    M('Cerveza importada', 'Cervezas y vinos', 280, 'Pregunta por las opciones del día.'),
    M('Vino tinto (copa)', 'Cervezas y vinos', 420, 'Selección de la casa.'),
    M('Vino blanco (copa)', 'Cervezas y vinos', 420, 'Selección de la casa.'),
    M('Vino rosado (copa)', 'Cervezas y vinos', 400, 'Selección de la casa.'),
    M('Espumante (copa)', 'Cervezas y vinos', 480, 'Brut, servido bien frío.'),
    M('Botella de vino de la casa', 'Cervezas y vinos', 1800, 'Tinto, blanco o rosado.')
  ];
}

async function seed() {
  const T = (id, name, zone, cap) => ({ id, name, zone, cap, active: true });
  return {
    v: 3, session: null,
    settings: {
      address: 'Malecón Costa Dorada, frente al mar', phone: '+00 000 000 0000', whatsapp: '',
      email: 'reservas@costadorada.com', open: '12:00', close: '22:00', duration: 120, currency: 'RD$'
    },
    users: [
      { id: 'u-admin', name: 'Administrador', email: 'admin@costadorada.com', phone: '', role: 'admin', pass: await hash('Admin1234') },
      { id: 'u-staff', name: 'Personal Costa Dorada', email: 'personal@costadorada.com', phone: '', role: 'personal', pass: await hash('Personal1234') }
    ],
    tables: [
      T('t1', 'Terraza 1', 'Terraza frente al mar', 2), T('t2', 'Terraza 2', 'Terraza frente al mar', 2),
      T('t3', 'Terraza 3', 'Terraza frente al mar', 2), T('t4', 'Terraza 4', 'Terraza frente al mar', 4),
      T('t5', 'Terraza 5', 'Terraza frente al mar', 4), T('t6', 'Terraza 6', 'Terraza frente al mar', 4),
      T('t7', 'Salón 1', 'Salón interior', 2), T('t8', 'Salón 2', 'Salón interior', 4),
      T('t9', 'Salón 3', 'Salón interior', 4), T('t10', 'Salón 4', 'Salón interior', 6),
      T('t11', 'Salón 5', 'Salón interior', 6), T('t12', 'Salón 6', 'Salón interior', 8)
    ],
    menu: seedMenu(),
    reservations: []
  };
}

async function init() {
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
  if (!db || !Array.isArray(db.users) || !db.settings || !Array.isArray(db.tables) || !Array.isArray(db.menu) || !Array.isArray(db.reservations)) {
    db = await seed(); save();
  }
  if ((db.v || 1) < 3) { db.menu = seedMenu(); db.settings.currency = 'RD$'; db.v = 3; save(); }
  if (db.session && !db.users.some(u => u.id === db.session)) db.session = null;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* modo privado: se mantiene en memoria */ } }

const user = () => db.users.find(u => u.id === db.session) || null;
const isStaff = u => !!u && (u.role === 'personal' || u.role === 'admin');
const tbl = id => db.tables.find(t => t.id === id);
const money = n => {
  n = Number(n) || 0;
  return `${db.settings.currency}\u00a0${n.toLocaleString('es-DO', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
};

/* -------------------------------------------------------- disponibilidad */
function slots() {
  const out = [], o = toMin(db.settings.open), c = toMin(db.settings.close);
  for (let m = o; m <= c - 60; m += 60) out.push(minStr(m));
  return out;
}
function slotPast(date, time) {
  if (date < today()) return true;
  if (date > today()) return false;
  const n = new Date();
  return toMin(time) < n.getHours() * 60 + n.getMinutes() + 30;
}
const busy = (tid, date, time, ignore) => db.reservations.some(r =>
  r.id !== ignore && r.tableId === tid && r.date === date && BLOCKING.includes(r.status) &&
  Math.abs(toMin(r.time) - toMin(time)) < db.settings.duration);
const freeTables = (date, time, people, zone) => db.tables.filter(t => t.active && (!zone || t.zone === zone) && t.cap >= people && !busy(t.id, date, time));
const zonesList = () => [...new Set(db.tables.filter(t => t.active).map(t => t.zone))];
const maxCap = () => Math.max(2, ...db.tables.filter(t => t.active).map(t => t.cap));
function firstDate() {
  const sl = slots();
  return sl.some(s => !slotPast(today(), s)) ? today() : addDays(today(), 1);
}
function newCode() {
  const A_ = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let c;
  do {
    const r = crypto.getRandomValues(new Uint32Array(6));
    c = 'CD-' + [...r].map(x => A_[x % A_.length]).join('');
  } while (db.reservations.some(x => x.code === c));
  return c;
}
const normCode = s => {
  s = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.startsWith('CD')) s = s.slice(2);
  return s.length ? 'CD-' + s : '';
};
const resStart = r => new Date(`${r.date}T${r.time}:00`);

/* ----------------------------------------------------------------- UI base */
function toast(msg, type = '') {
  const d = document.createElement('div');
  d.className = 'toast ' + type; d.textContent = msg;
  $('#toasts').appendChild(d);
  setTimeout(() => d.remove(), 3800);
}
function modal(html) {
  const d = $('#dlg');
  d.innerHTML = `<div class="dlg-in">${html}</div>`;
  if (!d.open) { try { d.showModal(); } catch { d.setAttribute('open', ''); } }
}
function closeModal() { const d = $('#dlg'); if (d.open) { try { d.close(); } catch { d.removeAttribute('open'); } } }
const go = h => {
  if (h === CUR) return route(true);
  CUR = h;
  try { history.pushState(null, '', h); } catch { /* entorno restringido */ }
  route();
};
function ask(msg, ok = 'Confirmar') {
  return new Promise(res => {
    let done = false;
    modal(`<h3>${esc(msg)}</h3><div class="btns"><button class="btn btn-danger" type="button" id="askYes">${esc(ok)}</button><button class="btn btn-outline" type="button" id="askNo">Volver</button></div>`);
    const fin = v => { if (done) return; done = true; res(v); closeModal(); };
    $('#askYes').onclick = () => fin(true);
    $('#askNo').onclick = () => fin(false);
    $('#dlg').addEventListener('close', () => fin(false), { once: true });
  });
}

const logoSvg = `<svg class="logo-svg" viewBox="0 0 64 44" aria-hidden="true"><g stroke="#f0a23b" stroke-width="3" stroke-linecap="round"><path d="M32 3v6M13 11l4 4M51 11l-4 4M4 26h6M54 26h6"/></g><path d="M16 30a16 16 0 0 1 32 0z" fill="#f0a23b"/><path d="M6 37c6-4 12 4 18 0s12-4 18 0 10 3 16 0" stroke="#7fc0d2" stroke-width="3.5" fill="none" stroke-linecap="round"/></svg>`;

const ICONS = {
  wave: '<path d="M2 14c3-3 5 3 8 0s5-3 8 0 3 2 4 1M2 9c3-3 5 3 8 0s5-3 8 0 3 2 4 1"/>',
  flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z"/>',
  cup: '<path d="M5 9h12v4a6 6 0 0 1-12 0V9zM17 10h2a2 2 0 0 1 0 4h-2M7 3v2M11 3v2M15 3v2"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  ticket: '<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4V7z"/><path d="M9 7v10" stroke-dasharray="2 2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'
};
const ico = n => `<svg class="ico-s" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const icoBox = n => `<span class="ico">${ico(n)}</span>`;

function renderHeader() {
  const u = user(), cur = (CUR.replace(/^#\/?/, '').split(/[/?]/)[0]) || 'inicio';
  const L = (h, t) => `<a class="lnk ${cur === h ? 'on' : ''}" href="#/${h}">${t}</a>`;
  let acc;
  if (u) {
    const panel = u.role === 'admin' ? `<a href="#/admin">⚙️ Panel de administración</a><a href="#/personal">🧾 Verificar reservas</a>`
      : u.role === 'personal' ? `<a href="#/personal">🧾 Verificar reservas</a>` : '';
    acc = `<details class="usermenu"><summary>👤 ${esc(u.name.split(' ')[0])}</summary><div class="pop">
      <a href="#/mis-reservas">📅 Mis reservas</a>${panel}<a href="#/cuenta">🔑 Mi cuenta</a>
      <button type="button" data-a="logout">↩ Cerrar sesión</button></div></details>`;
  } else {
    acc = `<a class="lnk" href="#/acceso">Ingresar</a><a class="btn btn-outline btn-sm" href="#/acceso?mode=registro">Crear cuenta</a>`;
  }
  $('#hdr').innerHTML = `<div class="container bar">
    <a class="brand" href="#/inicio" aria-label="Costa Dorada, inicio"><span class="bdg">${logoSvg}</span><b>COSTA DORADA</b></a>
    <button class="burger" type="button" data-a="nav" aria-label="Abrir menú" aria-expanded="false">☰</button>
    <nav class="nav" id="nav" aria-label="Principal">
      ${L('inicio', 'Inicio')}${L('restaurante', 'Restaurante')}${L('menu', 'Menú')}
      <a class="btn btn-gold btn-sm" href="#/reservar">Reservar mesa</a>${acc}
    </nav></div>`;
}
function renderFooter() {
  const s = db.settings;
  $('#ftr').innerHTML = `<div class="container">
    <div class="cols">
      <div><h4>Costa Dorada</h4><p>Buena comida · Vista al mar · Grandes momentos</p></div>
      <div><h4>Horario</h4><p>Todos los días<br>${esc(s.open)} – ${esc(s.close)}</p></div>
      <div><h4>Contacto</h4><ul><li>📍 ${esc(s.address)}</li><li>📞 ${esc(s.phone)}</li><li>✉️ <a href="mailto:${esc(s.email)}">${esc(s.email)}</a></li></ul></div>
      <div><h4>Enlaces</h4><ul><li><a href="#/menu">Menú</a></li><li><a href="#/reservar">Reservar</a></li><li><a href="#/restaurante">El restaurante</a></li></ul></div>
    </div>
    <div class="copy">© ${new Date().getFullYear()} Costa Dorada · Plataforma Web · Grupo 4</div></div>`;
  const wa = String(s.whatsapp || '').replace(/\D/g, '');
  $('#wa').innerHTML = wa ? `<a class="wa-btn" href="https://wa.me/${wa}" target="_blank" rel="noopener" aria-label="Escribir por WhatsApp">💬</a>` : '';
}

/* -------------------------------------------------------------- componentes */
const dishRow = m => `<div class="drow ${m.available ? '' : 'off'}"><div class="dname"><b>${esc(m.name)}</b>${m.available ? '' : '<span class="badge b-off">Agotado</span>'}<span class="dots"></span><span class="dp">${money(m.price)}</span></div>
  <p>${esc(m.description)}</p></div>`;

const galleryItems = [
  ['muelle-atardecer.jpg', 'Atardecer en el muelle', '30% 92%'], ['parrilla.jpg', 'Parrilla frente al mar', '58% 50%'],
  ['chef.jpg', 'Cocina a la brasa', '45% 40%'], ['terraza-mesas.jpg', 'Terraza con vista al océano', '50% 62%'],
  ['postres.jpg', 'Mesa de postres', '50% 50%'], ['mesas-flores.jpg', 'Mesas decoradas con flores', '50% 60%'],
  ['terraza-noche.jpg', 'La terraza de noche', '50% 50%'], ['muelle-noche.jpg', 'El muelle al anochecer', '50% 62%']
];
const galleryHtml = (n = galleryItems.length) => `<div class="gallery">${galleryItems.slice(0, n).map(g => `<button type="button" class="ph" data-a="zoom" data-v="${g[0]}" data-t="${esc(g[1])}">
  <img src="img/${g[0]}" alt="${esc(g[1])}" loading="lazy" style="object-position:${g[2]}"><span class="cap">${esc(g[1])}</span></button>`).join('')}</div>`;
const banner = (img, pos, eyebrow, title, sub) => `<div class="banner"><img class="bg" src="img/${img}" alt="" style="object-position:${pos}"><div class="shade"></div>
  <div class="container"><span class="eyebrow">${eyebrow}</span><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div></div>`;
const split = (img, pos, eyebrow, title, text, href, label, rev) => `<div class="split ${rev ? 'rev' : ''}">
  <div class="split-img"><img src="img/${img}" alt="${esc(title)}" loading="lazy" style="object-position:${pos}"></div>
  <div><span class="eyebrow">${eyebrow}</span><h2>${title}</h2><p>${text}</p><a class="btn btn-primary" href="${href}">${label}</a></div></div>`;
const ctaImg = (title, text, label) => `<div class="cta"><img class="bg" src="img/mar-atardecer.jpg" alt="" loading="lazy" style="object-position:50% 55%"><div class="shade"></div>
  <div><h2>${title}</h2><p>${text}</p></div><a class="btn btn-gold" href="#/reservar">${label}</a></div>`;

function resRow(r, mode) {
  const [lbl, cls] = STATUS[r.status] || ['?', 'b-gray'];
  const t = tbl(r.tableId), acts = [];
  const B = (to, txt, c) => `<button type="button" class="btn ${c} btn-sm" data-a="res-status" data-id="${esc(r.id)}" data-to="${to}">${txt}</button>`;
  if (mode === 'staff') {
    if (r.status === 'confirmada') acts.push(B('verificada', '✔ Confirmar llegada', 'btn-primary'));
    if (r.status === 'verificada') acts.push(B('completada', 'Finalizar', 'btn-primary'));
    if (BLOCKING.includes(r.status)) acts.push(B('cancelada', 'Cancelar', 'btn-danger'));
  } else {
    if (r.status === 'confirmada' && resStart(r) > new Date()) acts.push(B('cancelada', 'Cancelar reserva', 'btn-danger'));
  }
  return `<article class="res">
    <div class="res-top"><span class="code">${esc(r.code)}</span><span class="badge ${cls}">${lbl}</span></div>
    <div class="res-info"><strong>${esc(r.name)}${r.phone ? ' · ' + esc(r.phone) : ''}</strong>
      <span>📅 ${fmtDate(r.date)} · ${esc(r.time)}</span>
      <span>👥 ${r.people} ${r.people === 1 ? 'persona' : 'personas'} · 🪑 ${esc(t ? t.name + ' (' + t.zone + ')' : 'Mesa eliminada')}</span>
      ${r.notes ? `<em>“${esc(r.notes)}”</em>` : ''}</div>
    ${acts.length ? `<div class="res-acts">${acts.join('')}</div>` : ''}</article>`;
}
const sortRes = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);

/* ------------------------------------------------------------------ vistas */
const V = {};
const TITLES = {
  inicio: 'Costa Dorada · Buena comida, vista al mar', restaurante: 'El restaurante · Costa Dorada', menu: 'Menú · Costa Dorada',
  reservar: 'Reservar mesa · Costa Dorada', 'mis-reservas': 'Mis reservas · Costa Dorada', acceso: 'Ingresar · Costa Dorada',
  confirmacion: 'Reserva confirmada · Costa Dorada', personal: 'Verificar reservas · Costa Dorada', admin: 'Administración · Costa Dorada',
  cuenta: 'Mi cuenta · Costa Dorada'
};

const COLLAGE = ['muelle-atardecer', 'parrilla', 'terraza-noche', 'postres', 'terraza-mesas', 'hero', 'chef', 'mesas-flores', 'muelle-noche', 'mar-atardecer', 'muelle-baranda', 'terraza-noche'];
const SPACE_INFO = {
  'Terraza frente al mar': ['terraza-mesas.jpg', '50% 65%', 'Mesas al aire libre con brisa marina y el océano de frente. Ideal para ver el atardecer.'],
  'Salón interior': ['mesas-flores.jpg', '50% 60%', 'Un ambiente resguardado y cómodo, pensado para grupos y celebraciones.']
};

V.inicio = () => {
  const s = db.settings, act = db.tables.filter(t => t.active), zs = zonesList();
  const teaser = ['Entradas', 'Mariscos', 'Postres'].map(c => `<div class="tz"><h3>${c}</h3>${db.menu.filter(m => m.category === c && m.available).slice(0, 3).map(dishRow).join('')}</div>`).join('');
  const mc = maxCap(), map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.address);
  const wa = String(s.whatsapp || '').replace(/\D/g, '');
  const spaces = zs.map(z => {
    const ts = act.filter(t => t.zone === z), inf = SPACE_INFO[z] || ['muelle-noche.jpg', '50% 60%', 'Un espacio de Costa Dorada para disfrutar con calma.'];
    return `<article class="space"><div class="simg"><img src="img/${inf[0]}" alt="${esc(z)}" loading="lazy" style="object-position:${inf[1]}"></div>
      <div class="bd"><h3>${esc(z)}</h3><p>${inf[2]}</p>
      <div class="meta"><span class="tag">${ts.length} ${ts.length === 1 ? 'mesa' : 'mesas'}</span><span class="tag">hasta ${Math.max(...ts.map(t => t.cap))} personas</span></div>
      <button class="btn btn-outline btn-sm" type="button" data-a="zone-go" data-v="${esc(z)}" style="align-self:flex-start;margin-top:6px">Reservar aquí</button></div></article>`;
  }).join('');
  const why = [
    ['wave', 'Frente al mar', 'Terraza con vista al océano y atardeceres que se quedan en la memoria.'],
    ['flame', 'Cocina a la parrilla', 'Carnes, mariscos y mazorcas preparados a la brasa.'],
    ['cup', 'Postres de la casa', 'Tartas, vasos de chocolate y bocados dulces para cerrar la tarde.'],
    ['cal', 'Reserva en línea', 'Elige día, hora y mesa sin llamar ni esperar respuesta.'],
    ['ticket', 'Código de confirmación', 'Preséntalo al llegar y el personal confirma tu mesa.'],
    ['clock', 'Horario amplio', `Abierto todos los días, de ${esc(s.open)} a ${esc(s.close)}.`]
  ].map(w => `<div>${icoBox(w[0])}<h3>${w[1]}</h3><p>${w[2]}</p></div>`).join('');
  return `
  <section class="hero2">
    <div class="collage" aria-hidden="true">${COLLAGE.map((n, i) => `<img src="img/t-${n}.jpg" alt="" style="--d:${120 + i * 70}ms" decoding="async">`).join('')}</div>
    <div class="container hero2-in">
      <div class="mark">${logoSvg}</div>
      <h1>Costa Dorada</h1>
      <p class="by">Buena comida · Vista al mar · Grandes momentos</p>
      <div class="pills"><span class="pill">${ico('clock')} Todos los días · ${esc(s.open)} – ${esc(s.close)}</span><span class="pill g">${ico('wave')} Terraza frente al mar</span></div>
      <div class="btns"><a class="btn btn-gold" href="#/reservar">Reservar mesa</a><a class="btn btn-ghost-gold" href="#/menu">Ver menú</a><a class="btn btn-glass" href="#/restaurante">Conocer el lugar</a></div>
      <form class="quick" data-form="quick" novalidate aria-label="Reserva rápida">
        <div class="field"><label for="qd">Fecha</label><input id="qd" name="date" type="date" min="${today()}" max="${addDays(today(), 60)}" value="${firstDate()}" required></div>
        <div class="field"><label for="qp">Personas</label><select id="qp" name="people">${Array.from({ length: mc }, (_, i) => `<option value="${i + 1}" ${i === 1 ? 'selected' : ''}>${i + 1} ${i ? 'personas' : 'persona'}</option>`).join('')}</select></div>
        <div class="field"><label for="qz">Espacio</label><select id="qz" name="zone"><option value="">Cualquier espacio</option>${zs.map(z => `<option value="${esc(z)}">${esc(z)}</option>`).join('')}</select></div>
        <button class="btn btn-gold" type="submit">Reservar</button>
      </form>
    </div>
  </section>

  <section class="section"><div class="container">
    <div class="sec-head c"><span class="eyebrow">La experiencia</span><h2>Un lugar pensado para quienes aman el mar</h2></div>
    <p class="lead2 center">Costa Dorada nace de una idea simple: una buena comida se disfruta mejor con el océano de frente. Desde que reservas hasta que te despides, todo está pensado para que fluya sin esfuerzo.</p>
    <p class="lead2 center">Elige tu mesa en la terraza o en el salón, llega a la hora acordada y presenta tu código. Nosotros nos encargamos del resto.</p>
    <div class="stats3">
      <div><b data-count="${zs.length}">${zs.length}</b><span>${zs.length === 1 ? 'Espacio' : 'Espacios'}</span></div>
      <div><b data-count="${act.length}">${act.length}</b><span>Mesas</span></div>
      <div><b>&lt;1&nbsp;min</b><span>Para reservar</span></div>
    </div>
  </div></section>

  <section class="section alt"><div class="container">
    <div class="sec-head c"><span class="eyebrow">Nuestros espacios</span><h2>Elige dónde vivir tu experiencia</h2><p>Cada espacio tiene su propia personalidad. Encuentra el que mejor se adapte a tu momento.</p></div>
    <div class="spaces">${spaces || '<div class="empty">Pronto habrá espacios disponibles.</div>'}</div>
  </div></section>

  <section class="section"><div class="container">
    <div class="sec-head c"><span class="eyebrow">¿Por qué Costa Dorada?</span><h2>Cada visita, una experiencia completa</h2></div>
    <div class="why">${why}</div>
  </div></section>

  <section class="section alt"><div class="container">
    <div class="sec-head c"><span class="eyebrow">Sabores de la casa</span><h2>Una probada de la carta</h2></div>
    <div class="tzs">${teaser}</div>
    <div class="gal-more"><a class="btn btn-outline" href="#/menu">Ver el menú completo</a></div>
  </div></section>

  <section class="section"><div class="container">
    <div class="sec-head c"><span class="eyebrow">Galería</span><h2>Momentos en Costa Dorada</h2><p>Atardeceres, brasas y mesas frente al mar.</p></div>
    ${galleryHtml(6)}
    <div class="gal-more"><a class="btn btn-outline" href="#/restaurante">Ver más fotos</a></div>
  </div></section>

  <section class="section alt"><div class="container where">
    <div><span class="eyebrow">Encuéntranos</span><h2>Te esperamos</h2>
      <p class="muted" style="margin-top:8px">El punto de encuentro para quienes buscan buena mesa y mejor compañía, con el mar como paisaje.</p>
      <div class="info">
        <div class="row">${icoBox('pin')}<div><b>Dirección</b><span>${esc(s.address)}</span></div></div>
        <div class="row">${icoBox('phone')}<div><b>Teléfono</b><span>${esc(s.phone)}</span></div></div>
        <div class="row">${icoBox('clock')}<div><b>Horario</b><span>Todos los días · ${esc(s.open)} – ${esc(s.close)}</span></div></div>
        <div class="row">${icoBox('mail')}<div><b>Correo</b><span>${esc(s.email)}</span></div></div>
      </div>
      <div class="btns"><a class="btn btn-primary" href="${map}" target="_blank" rel="noopener">Cómo llegar</a>${wa ? `<a class="btn btn-outline" href="https://wa.me/${wa}" target="_blank" rel="noopener">Escribir por WhatsApp</a>` : ''}</div></div>
    <div class="img"><img src="img/muelle-noche.jpg" alt="El muelle del restaurante al anochecer" loading="lazy" style="object-position:50% 60%"></div>
  </div></section>

  <section class="band"><img class="bg" src="img/mar-atardecer.jpg" alt="" loading="lazy" style="object-position:50% 55%">
    <div class="container"><span class="eyebrow" style="color:var(--gold)">¿Listo para visitarnos?</span><h2>Tu mesa te espera</h2>
      <p>Reserva en menos de un minuto y recibe tu código de confirmación al instante.</p>
      <a class="btn btn-gold" href="#/reservar">Reservar ahora</a><small>Sin cargos y sin compromisos.</small></div></section>`;
};

V.restaurante = () => {
  const s = db.settings, map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.address);
  return `${banner('muelle-noche.jpg', '50% 58%', 'El restaurante', 'Costa Dorada', 'Buena comida, vista al mar y grandes momentos.')}
  <section class="section"><div class="container">
    <div class="sec-head"><p style="font-size:1.08rem;color:var(--ink)">Un restaurante frente al mar donde la buena comida y los atardeceres se encuentran. Ofrecemos una experiencia relajada, con productos frescos del día, atención cercana y mesas en terraza o en salón interior.</p></div>
    <div class="grid g3">
      <div class="card"><h3>${ico('clock')}Horario</h3><p class="muted" style="margin-top:8px">Todos los días<br><strong style="color:var(--ink)">${esc(s.open)} – ${esc(s.close)}</strong></p></div>
      <div class="card"><h3>${ico('pin')}Ubicación</h3><p class="muted" style="margin-top:8px">${esc(s.address)}</p><p style="margin-top:10px"><a class="btn btn-outline btn-sm" href="${map}" target="_blank" rel="noopener">Cómo llegar</a></p></div>
      <div class="card"><h3>${ico('phone')}Contacto</h3><p class="muted" style="margin-top:8px">${esc(s.phone)}<br><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></p></div>
    </div>
  </div></section>
  <section class="section alt"><div class="container">
    <div class="sec-head"><span class="eyebrow">Galería</span><h2>Conoce el ambiente</h2></div>${galleryHtml()}</div></section>
  <section class="section"><div class="container">${ctaImg('Reserva tu mesa', 'Terraza frente al mar o salón interior.', 'Reservar mesa')}</div></section>`;
};

const MENU_TABS = Object.keys(MENU_GROUPS);
function menuPages() {
  const s = db.settings, bev = menuCat === 'Carta de Bebidas';
  const item = m => `<div class="pi ${m.available ? '' : 'off'}"><div class="pn"><b>${esc(m.name)}</b>${m.available ? '' : '<em>Agotado</em>'}<i></i><span>${money(m.price)}</span></div><p>${esc(m.description)}</p></div>`;
  const sheets = [];
  MENU_GROUPS[menuCat].forEach(c => {
    const items = db.menu.filter(m => m.category === c);
    const n = Math.ceil(items.length / 8), per = Math.ceil(items.length / (n || 1));
    for (let i = 0; i < items.length; i += per) sheets.push({ title: c, more: i > 0, html: items.slice(i, i + per).map(item).join('') });
  });
  if (!sheets.length) sheets.push({ title: bev ? 'Bebidas' : 'Carta', html: '<p class="pempty">Pronto publicaremos esta carta.</p>' });
  const total = sheets.length + 1;
  const cover = `<article class="paper cover" aria-label="Portada">${logoSvg}<div class="cv-name">COSTA DORADA</div><div class="cv-rule"></div>
    <div class="cv-title">${bev ? 'CARTA DE<br>BEBIDAS' : 'MENÚ'}</div>
    <div class="cv-tag">Buena comida · Vista al mar · Grandes momentos</div>
    <div class="cv-foot">${esc(s.address)}<br>Todos los días · ${esc(s.open)} – ${esc(s.close)}</div></article>`;
  return { total, html: cover + sheets.map((p, i) => `<article class="paper" aria-label="Página ${i + 2}">
    <div class="phead"><span>Costa Dorada</span><span>${bev ? 'Bebidas' : 'Menú'}</span></div>
    <div class="ptitle">${esc(p.title)}${p.more ? ' <small>(continuación)</small>' : ''}</div><div class="prule"></div>${p.html}
    <div class="pfoot"><span>Buena comida · Vista al mar</span><span>${i + 2} / ${total}</span><span>Precios en pesos dominicanos (${esc(s.currency)})</span></div></article>`).join('') };
}
V.menu = () => {
  const pg = menuPages();
  return `<section class="mpage"><div class="container">
    <a class="back" href="#/inicio">← Volver al inicio</a>
    <h1>Nuestro Menú</h1>
    <div class="mtabs" role="tablist">${MENU_TABS.map(t => `<button type="button" role="tab" aria-selected="${t === menuCat}" class="${t === menuCat ? 'on' : ''}" data-a="menu-cat" data-v="${t}">${t}</button>`).join('')}</div>
    <div class="filebar"><span>${esc(menuCat)}</span>${CAN_PRINT ? '<button type="button" class="btn btn-soft btn-sm" data-a="m-print">⤓ Descargar PDF</button>' : ''}</div>
    <div class="viewer">
      <div class="vbar" role="toolbar" aria-label="Visor del menú">
        <label class="vpg"><span class="sr">Página</span><input id="vpage" type="number" min="1" max="${pg.total}" value="1" data-a="m-page"> <span>/ ${pg.total}</span></label>
        <span class="sep"></span>
        <button type="button" data-a="m-zoom" data-v="-" aria-label="Alejar">−</button><output id="vz" aria-live="polite">${Math.round(menuZoom * 100)}%</output><button type="button" data-a="m-zoom" data-v="+" aria-label="Acercar">+</button>
        <button type="button" data-a="m-zoom" data-v="0" aria-label="Ajustar al ancho" title="Ajustar al ancho">⤢</button>
        ${CAN_PRINT ? '<span class="sep"></span><button type="button" data-a="m-print" aria-label="Imprimir" title="Imprimir o guardar como PDF">🖨</button>' : ''}
      </div>
      <div class="vscroll" id="vscroll" tabindex="0" aria-label="Páginas del menú"><div class="vpages" style="--z:${menuZoom}">${pg.html}</div></div>
    </div>
    <div class="center" style="margin-top:34px"><a class="btn btn-gold" href="#/reservar">Reservar mesa</a></div>
  </div></section>`;
};
function bindViewer() {
  const sc = $('#vscroll'); if (!sc) return;
  const inp = $('#vpage'), papers = $$('.paper', sc);
  sc.addEventListener('scroll', () => {
    const top = sc.getBoundingClientRect().top; let cur = 0;
    papers.forEach((p, i) => { if (p.getBoundingClientRect().top - top < sc.clientHeight * .4) cur = i; });
    if (inp && document.activeElement !== inp) inp.value = cur + 1;
  }, { passive: true });
}

function ensureRs() {
  const u = user();
  if (!rs) rs = { date: firstDate(), time: '', people: 2, tableId: '', zone: '', phone: (u && u.phone) || '', notes: '' };
  if (rs.zone && !zonesList().includes(rs.zone)) rs.zone = '';
  if (!isDate(rs.date) || rs.date < today()) rs.date = firstDate();
  rs.people = Math.min(Math.max(1, rs.people), maxCap());
  if (rs.time && (!slots().includes(rs.time) || slotPast(rs.date, rs.time))) rs.time = '';
  if (rs.tableId) {
    const t = tbl(rs.tableId);
    if (!rs.time || !t || !t.active || t.cap < rs.people || (rs.zone && t.zone !== rs.zone) || busy(t.id, rs.date, rs.time)) rs.tableId = '';
  }
}

V.reservar = () => {
  ensureRs();
  const max = addDays(today(), 60), sl = slots(), mc = maxCap();
  const slotBtns = sl.map(t => {
    const past = slotPast(rs.date, t), n = past ? 0 : freeTables(rs.date, t, rs.people, rs.zone).length;
    const dis = past || n === 0;
    return `<button type="button" class="slot ${rs.time === t ? 'on' : ''}" data-a="pick-time" data-v="${t}" ${dis ? 'disabled' : ''}>${t}<small>${past ? 'Pasó' : n === 0 ? 'Lleno' : n + (n === 1 ? ' mesa' : ' mesas')}</small></button>`;
  }).join('');

  let step2 = '', step3 = '';
  if (rs.time) {
    const html = zonesList().filter(z => !rs.zone || z === rs.zone).map(z => {
      const ts = db.tables.filter(t => t.active && t.zone === z && t.cap >= rs.people).sort((a, b) => a.cap - b.cap);
      if (!ts.length) return '';
      return `<div class="zone">${esc(z)}</div><div class="tables">${ts.map(t => {
        const b = busy(t.id, rs.date, rs.time);
        return `<button type="button" class="tbl ${b ? '' : 'free'} ${rs.tableId === t.id ? 'on' : ''}" data-a="pick-table" data-v="${t.id}" ${b ? 'disabled' : ''}>
          <b>${esc(t.name)}</b><span>👥 hasta ${t.cap}</span><span>${b ? '⛔ Ocupada' : '✅ Disponible'}</span></button>`;
      }).join('')}</div>`;
    }).join('');
    step2 = `<div class="card" style="margin-top:18px"><div class="steps-h"><span class="n">2</span><h3>Elige tu mesa</h3></div>
      ${html || '<div class="empty">No hay mesas para ese número de personas. Prueba con otro grupo o llámanos.</div>'}</div>`;
  }
  if (rs.tableId) {
    const t = tbl(rs.tableId);
    step3 = `<form class="card" style="margin-top:18px" data-form="reserve" novalidate>
      <div class="steps-h"><span class="n">3</span><h3>Confirma tu reserva</h3></div>
      <div class="summary"><span>📅 <strong>${fmtDate(rs.date)}</strong> · ${esc(rs.time)}</span><span>👥 ${rs.people} ${rs.people === 1 ? 'persona' : 'personas'}</span><span>🪑 ${esc(t.name)} · ${esc(t.zone)}</span></div>
      <div id="formErr"></div>
      <div class="field"><label for="ph">Teléfono de contacto</label><input id="ph" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="24" required value="${esc(rs.phone)}" data-rs="phone"></div>
      <div class="field"><label for="nt">Notas (opcional)</label><textarea id="nt" name="notes" maxlength="200" placeholder="Cumpleaños, alergias, silla para bebé…" data-rs="notes">${esc(rs.notes)}</textarea></div>
      <button class="btn btn-gold btn-block" type="submit">Confirmar reserva</button></form>`;
  }
  return `${banner('muelle-baranda.jpg', '50% 58%', 'Reservas', 'Reservar mesa', 'Elige día, hora y la mesa que más te guste.')}
  <section class="section"><div class="container" style="max-width:820px">
    <div class="card">
      <div class="steps-h"><span class="n">1</span><h3>Día, hora y personas</h3></div>
      <div class="two"><div class="field"><label for="dt">Fecha</label><input id="dt" type="date" min="${today()}" max="${max}" value="${esc(rs.date)}" data-a="pick-date"></div>
        <div class="field"><label for="zn">Espacio</label><select id="zn" data-a="pick-zone"><option value="">Cualquier espacio</option>${zonesList().map(z => `<option value="${esc(z)}" ${rs.zone === z ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></div></div>
      <div class="two"><div class="field"><span class="lbl">Personas</span><div class="stepper"><button type="button" data-a="people" data-v="-1" aria-label="Menos personas" ${rs.people <= 1 ? 'disabled' : ''}>−</button><output aria-live="polite">${rs.people}</output><button type="button" data-a="people" data-v="1" aria-label="Más personas" ${rs.people >= mc ? 'disabled' : ''}>+</button></div></div></div>
      <span class="lbl">Hora</span><div class="slots" style="margin-top:8px">${slotBtns}</div>
      <p class="hint" style="margin-top:10px">Cada reserva dura ${Math.round(db.settings.duration / 60 * 10) / 10} h. Para grupos de más de ${mc} personas, contáctanos.</p>
    </div>${step2}${step3}
  </div></section>`;
};

V.confirmacion = (p) => {
  const u = user(), r = db.reservations.find(x => x.code === p);
  if (!r || !u || (r.userId !== u.id && !isStaff(u))) return `<section class="section"><div class="container"><div class="empty">No encontramos esa reserva. <a href="#/mis-reservas">Ir a mis reservas</a></div></div></section>`;
  const t = tbl(r.tableId), [lbl, cls] = STATUS[r.status];
  return `<section class="section"><div class="container">
    <div class="ticket">
      <div style="font-size:2.4rem" aria-hidden="true">🎉</div>
      <h1 style="font-size:1.9rem">${r.status === 'cancelada' ? 'Reserva cancelada' : '¡Reserva confirmada!'}</h1>
      <p class="muted">Presenta este código al llegar al restaurante.</p>
      <div class="code-big" id="theCode">${esc(r.code)}</div>
      <span class="badge ${cls}">${lbl}</span>
      <dl><dt>A nombre de</dt><dd>${esc(r.name)}</dd><dt>Fecha</dt><dd>${fmtDate(r.date)}</dd><dt>Hora</dt><dd>${esc(r.time)}</dd>
        <dt>Personas</dt><dd>${r.people}</dd><dt>Mesa</dt><dd>${esc(t ? t.name + ' · ' + t.zone : 'Mesa eliminada')}</dd></dl>
      <div class="btns" style="justify-content:center"><button class="btn btn-primary" type="button" data-a="copy-code" data-v="${esc(r.code)}">Copiar código</button>
      <a class="btn btn-outline" href="#/mis-reservas">Mis reservas</a></div>
    </div></div></section>`;
};

V['mis-reservas'] = () => {
  const u = user(), mine = db.reservations.filter(r => r.userId === u.id).sort(sortRes);
  const now = new Date(), up = mine.filter(r => BLOCKING.includes(r.status) && (resStart(r) > now || r.status === 'verificada'));
  const past = mine.filter(r => !up.includes(r)).reverse();
  return `<section class="section"><div class="container" style="max-width:820px">
    <div class="bar-row"><div class="sec-head" style="margin:0"><span class="eyebrow">Mi cuenta</span><h1 style="font-size:clamp(1.9rem,5vw,2.8rem)">Mis reservas</h1></div>
      <a class="btn btn-gold btn-sm" href="#/reservar">Nueva reserva</a></div>
    <h3 style="margin:22px 0 12px">Próximas</h3>
    <div class="list">${up.map(r => resRow(r, 'client')).join('') || '<div class="empty">No tienes reservas próximas.</div>'}</div>
    ${past.length ? `<h3 style="margin:28px 0 12px">Historial</h3><div class="list">${past.map(r => resRow(r, 'client')).join('')}</div>` : ''}
  </div></section>`;
};

V.acceso = (p, q) => {
  const reg = q.get('mode') === 'registro', next = q.get('next') || '';
  return `<section class="section"><div class="container"><div class="auth card">
    <div class="tabs"><a class="${reg ? '' : 'on'}" href="#/acceso${next ? '?next=' + encodeURIComponent(next) : ''}">Ingresar</a>
      <a class="${reg ? 'on' : ''}" href="#/acceso?mode=registro${next ? '&next=' + encodeURIComponent(next) : ''}">Crear cuenta</a></div>
    <form data-form="${reg ? 'register' : 'login'}" data-next="${esc(next)}" novalidate><div id="formErr"></div>
      ${reg ? `<div class="field"><label for="n">Nombre completo</label><input id="n" name="name" autocomplete="name" maxlength="60" required></div>` : ''}
      <div class="field"><label for="e">Correo electrónico</label><input id="e" name="email" type="email" autocomplete="email" maxlength="80" required></div>
      ${reg ? `<div class="field"><label for="t">Teléfono</label><input id="t" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="24"></div>` : ''}
      <div class="field"><label for="p">Contraseña</label><input id="p" name="pass" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" maxlength="64" required>${reg ? '<span class="hint">Mínimo 8 caracteres.</span>' : ''}</div>
      <button class="btn btn-primary btn-block" type="submit">${reg ? 'Crear cuenta' : 'Ingresar'}</button>
    </form></div></div></section>`;
};

V.cuenta = () => {
  const u = user();
  return `<section class="section"><div class="container" style="max-width:560px">
    <div class="sec-head"><span class="eyebrow">${ROLES[u.role]}</span><h1 style="font-size:clamp(1.9rem,5vw,2.8rem)">Mi cuenta</h1></div>
    <form class="card" data-form="profile" novalidate style="margin-bottom:18px"><h3 style="margin-bottom:14px">Datos personales</h3><div id="formErr"></div>
      <div class="field"><label for="n">Nombre</label><input id="n" name="name" maxlength="60" required value="${esc(u.name)}"></div>
      <div class="field"><label for="t">Teléfono</label><input id="t" name="phone" type="tel" maxlength="24" value="${esc(u.phone)}"></div>
      <div class="field"><label>Correo</label><input value="${esc(u.email)}" disabled></div>
      <button class="btn btn-primary" type="submit">Guardar cambios</button></form>
    <form class="card" data-form="password" novalidate><h3 style="margin-bottom:14px">Cambiar contraseña</h3><div id="formErr2"></div>
      <div class="field"><label for="p0">Contraseña actual</label><input id="p0" name="old" type="password" autocomplete="current-password" required></div>
      <div class="field"><label for="p1">Nueva contraseña</label><input id="p1" name="pass" type="password" autocomplete="new-password" maxlength="64" required><span class="hint">Mínimo 8 caracteres.</span></div>
      <button class="btn btn-primary" type="submit">Actualizar contraseña</button></form>
  </div></section>`;
};

V.personal = () => {
  const list = db.reservations.filter(r => r.date === S.date).sort(sortRes);
  let result = '';
  if (S.msg) result = `<div class="err">${esc(S.msg)}</div>`;
  else if (S.found) {
    const r = S.found;
    const warn = r.date !== today() ? `<div class="err">⚠️ Esta reserva es para el ${fmtDate(r.date)}, no para hoy.</div>` : '';
    result = warn + resRow(r, 'staff');
  }
  return `<section class="section"><div class="container" style="max-width:820px">
    <div class="sec-head"><span class="eyebrow">Personal del restaurante</span><h1 style="font-size:clamp(1.9rem,5vw,2.8rem)">Verificar reservas</h1></div>
    <div class="card"><h3 style="margin-bottom:12px">Código del cliente</h3>
      <form class="verify" data-form="verify" novalidate>
        <input name="code" placeholder="CD-XXXXXX" maxlength="12" autocomplete="off" autocapitalize="characters" aria-label="Código de reserva" value="${esc(S.code)}">
        <button class="btn btn-primary" type="submit">Verificar</button></form>
      <div style="margin-top:14px">${result}</div></div>
    <div class="bar-row" style="margin-top:30px"><h3>Reservas del día</h3>
      <div class="date-nav"><button class="btn btn-outline btn-sm" type="button" data-a="day" data-v="-1" aria-label="Día anterior">‹</button>
        <input type="date" value="${S.date}" data-a="staff-date" aria-label="Fecha">
        <button class="btn btn-outline btn-sm" type="button" data-a="day" data-v="1" aria-label="Día siguiente">›</button></div></div>
    <p class="muted" style="margin-bottom:12px">${fmtDate(S.date)} · ${list.filter(r => r.status !== 'cancelada').length} reservas activas</p>
    <div class="list">${list.map(r => resRow(r, 'staff')).join('') || '<div class="empty">No hay reservas para este día.</div>'}</div>
  </div></section>`;
};

/* --- administración --- */
const ADMIN_TABS = [['reservas', '📅 Reservas'], ['mesas', '🪑 Mesas'], ['menu', '🍽️ Menú'], ['usuarios', '👥 Usuarios'], ['ajustes', '⚙️ Ajustes']];

function adminReservas() {
  const f = A.f, q = f.q.trim().toLowerCase();
  let list = db.reservations.filter(r => (!f.date || r.date === f.date) && (!f.status || r.status === f.status) &&
    (!q || r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || (r.phone || '').includes(q))).sort(sortRes);
  if (!f.date && !f.status && !q) list = list.filter(r => r.date >= today() || BLOCKING.includes(r.status));
  return `<form class="filters" data-form="filter" novalidate>
      <div class="field"><label for="fd">Fecha</label><input id="fd" type="date" name="date" value="${esc(f.date)}"></div>
      <div class="field"><label for="fs">Estado</label><select id="fs" name="status"><option value="">Todos</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></div>
      <div class="field"><label for="fq">Buscar</label><input id="fq" name="q" placeholder="Código, nombre o teléfono" value="${esc(f.q)}"></div>
      <div class="btns"><button class="btn btn-primary btn-sm" type="submit">Filtrar</button><button class="btn btn-outline btn-sm" type="button" data-a="filter-clear">Limpiar</button></div></form>
    <p class="muted" style="margin-bottom:12px">${list.length} ${list.length === 1 ? 'reserva' : 'reservas'}${!f.date && !f.status && !q ? ' (próximas y en curso)' : ''}</p>
    <div class="list">${list.map(r => resRow(r, 'staff')).join('') || '<div class="empty">No hay reservas con esos filtros.</div>'}</div>`;
}
function adminMesas() {
  return `<div class="bar-row"><h3>Mesas (${db.tables.length})</h3><button class="btn btn-gold btn-sm" type="button" data-a="table-new">+ Nueva mesa</button></div>
    <div class="list">${db.tables.map(t => `<div class="item-row"><div class="meta"><strong>${esc(t.name)} ${t.active ? '' : '<span class="badge b-off">Desactivada</span>'}</strong><span>${esc(t.zone)} · hasta ${t.cap} personas</span></div>
      <div class="res-acts"><button class="btn btn-outline btn-sm" type="button" data-a="table-edit" data-id="${esc(t.id)}">Editar</button>
      <button class="btn btn-danger btn-sm" type="button" data-a="table-del" data-id="${esc(t.id)}">Eliminar</button></div></div>`).join('') || '<div class="empty">Sin mesas.</div>'}</div>`;
}
function adminMenu() {
  return `<div class="bar-row"><h3>Platos (${db.menu.length})</h3><button class="btn btn-gold btn-sm" type="button" data-a="menu-new">+ Nuevo plato</button></div>
    <div class="list">${db.menu.map(m => `<div class="item-row"><div class="meta"><strong>${esc(m.name)} ${m.available ? '' : '<span class="badge b-off">Agotado</span>'}</strong><span>${esc(m.category)} · ${money(m.price)}</span></div>
      <div class="res-acts"><button class="btn btn-outline btn-sm" type="button" data-a="menu-edit" data-id="${esc(m.id)}">Editar</button>
      <button class="btn btn-danger btn-sm" type="button" data-a="menu-del" data-id="${esc(m.id)}">Eliminar</button></div></div>`).join('') || '<div class="empty">El menú está vacío.</div>'}</div>`;
}
function adminUsuarios() {
  const me = user();
  return `<h3 style="margin-bottom:14px">Usuarios (${db.users.length})</h3><div class="list">${db.users.map(u => `<div class="item-row"><div class="meta"><strong>${esc(u.name)}</strong><span>${esc(u.email)}${u.phone ? ' · ' + esc(u.phone) : ''}</span></div>
    <div class="res-acts">${u.id === me.id ? '<span class="badge b-blue">Tú · ' + ROLES[u.role] + '</span>' :
      `<select data-a="user-role" data-id="${esc(u.id)}" aria-label="Rol de ${esc(u.name)}" style="width:auto;min-height:40px">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <button class="btn btn-danger btn-sm" type="button" data-a="user-del" data-id="${esc(u.id)}">Eliminar</button>`}</div></div>`).join('')}</div>`;
}
function adminAjustes() {
  const s = db.settings;
  return `<form class="card" data-form="settings" novalidate><h3 style="margin-bottom:14px">Datos del restaurante</h3><div id="formErr"></div>
    <div class="field"><label for="s1">Dirección</label><input id="s1" name="address" maxlength="120" value="${esc(s.address)}"></div>
    <div class="two"><div class="field"><label for="s2">Teléfono</label><input id="s2" name="phone" maxlength="30" value="${esc(s.phone)}"></div>
      <div class="field"><label for="s3">Correo</label><input id="s3" name="email" type="email" maxlength="80" value="${esc(s.email)}"></div></div>
    <div class="field"><label for="s4">WhatsApp (con código de país, solo números)</label><input id="s4" name="whatsapp" inputmode="numeric" maxlength="20" value="${esc(s.whatsapp)}" placeholder="Ej: 593987654321"><span class="hint">Si lo dejas vacío, no se muestra el botón de WhatsApp.</span></div>
    <div class="two"><div class="field"><label for="s5">Abre</label><input id="s5" name="open" type="time" value="${esc(s.open)}"></div>
      <div class="field"><label for="s6">Cierra</label><input id="s6" name="close" type="time" value="${esc(s.close)}"></div></div>
    <div class="two"><div class="field"><label for="s7">Duración de cada reserva (min)</label><input id="s7" name="duration" type="number" min="60" max="240" step="30" value="${s.duration}"></div>
      <div class="field"><label for="s8">Símbolo de moneda</label><input id="s8" name="currency" maxlength="4" value="${esc(s.currency)}"></div></div>
    <button class="btn btn-primary" type="submit">Guardar ajustes</button></form>
    <div class="card" style="margin-top:18px"><h3>Restablecer datos</h3><p class="muted" style="margin:6px 0 12px">Borra reservas, usuarios y cambios, y vuelve a los datos iniciales.</p>
      <button class="btn btn-danger btn-sm" type="button" data-a="reset">Restablecer todo</button></div>`;
}
V.admin = () => {
  const body = { reservas: adminReservas, mesas: adminMesas, menu: adminMenu, usuarios: adminUsuarios, ajustes: adminAjustes }[A.tab]();
  return `<section class="section"><div class="container" style="max-width:900px">
    <div class="sec-head"><span class="eyebrow">Administrador</span><h1 style="font-size:clamp(1.9rem,5vw,2.8rem)">Panel de administración</h1></div>
    <div class="panel-tabs">${ADMIN_TABS.map(([k, l]) => `<button type="button" class="chip ${A.tab === k ? 'on' : ''}" data-a="admin-tab" data-v="${k}">${l}</button>`).join('')}</div>
    ${body}</div></section>`;
};

/* -------------------------------------------------------------- animaciones */
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;
const RV_SEL = '.tzs>.tz,.sec-head,.lead2,.stats3>div,.spaces>.space,.why>div,.grid.g2>.dish,.gallery>.ph,.where>div,.band .container>*,.cta,.ticket';
const PAR_SEL = '.banner .bg,.band .bg,.space img,.where .img img';
let io = null, parEls = [], lastY = 0, ticking = false, prog = null;

function countUp(el) {
  const end = parseInt(el.dataset.count, 10); if (!(end > 0)) return;
  const t0 = performance.now();
  const tick = t => { const p = Math.min((t - t0) / 1200, 1); el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
  el.textContent = '0'; requestAnimationFrame(tick);
}
function setupMotion() {
  if (io) io.disconnect();
  io = null; parEls = [];
  if (REDUCE) return;
  parEls = $$(PAR_SEL, $('#app'));
  parEls.forEach(el => el.setAttribute('data-par', ''));
  const hero = $('.hero2');
  if (hero && FINE) {
    const col = $('.collage', hero);
    hero.addEventListener('pointermove', e => {
      const r = hero.getBoundingClientRect();
      col.style.setProperty('--mx', ((e.clientX - r.left) / r.width - .5).toFixed(3));
      col.style.setProperty('--my', ((e.clientY - r.top) / r.height - .5).toFixed(3));
    });
  }
  if (FINE) $$('.space', $('#app')).forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--ry', (((e.clientX - r.left) / r.width - .5) * 6).toFixed(2) + 'deg');
      card.style.setProperty('--rx', (((e.clientY - r.top) / r.height - .5) * -6).toFixed(2) + 'deg');
    });
    card.addEventListener('pointerleave', () => { card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); });
  });
  if (!('IntersectionObserver' in window)) return;
  io = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target; io.unobserve(el);
    el.classList.add('rv-in');
    $$('[data-count]', el).forEach(countUp);
    setTimeout(() => { el.classList.remove('rv', 'rv-in'); el.style.removeProperty('--i'); }, 1500);
  }), { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  $$(RV_SEL, $('#app')).forEach(el => {
    el.style.setProperty('--i', Math.min([...el.parentElement.children].indexOf(el), 5));
    el.classList.add('rv'); io.observe(el);
  });
  onScrollFrame();
}
function onScrollFrame() {
  ticking = false;
  const y = window.scrollY, vh = window.innerHeight, h = $('#hdr');
  const navOpen = $('#nav') && $('#nav').classList.contains('open');
  if (y > 90 && y > lastY + 4 && !navOpen) h.classList.add('hide');
  else if (y < lastY - 4 || y <= 90) h.classList.remove('hide');
  h.classList.toggle('elev', y > 10);
  lastY = y;
  if (prog) { const max = document.documentElement.scrollHeight - vh; prog.style.transform = `scaleX(${max > 0 ? Math.min(y / max, 1) : 0})`; }
  if (REDUCE) return;
  const col = $('.collage'); if (col) col.style.setProperty('--py', (y * .18).toFixed(1) + 'px');
  for (const el of parEls) {
    const r = el.parentElement.getBoundingClientRect();
    if (r.bottom < -120 || r.top > vh + 120) continue;
    el.style.setProperty('--py', ((r.top + r.height / 2 - vh / 2) * -.07).toFixed(1) + 'px');
  }
}
window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScrollFrame); } }, { passive: true });

/* ------------------------------------------------------------------ router */
function route(keep) {
  const raw = CUR.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?'), parts = path.split('/'), name = parts[0] || 'inicio', q = new URLSearchParams(qs || '');
  const u = user();
  const needLogin = ['reservar', 'mis-reservas', 'cuenta', 'confirmacion', 'personal', 'admin'];
  if (needLogin.includes(name) && !u) { go('#/acceso?next=' + encodeURIComponent(raw)); return; }
  if (name === 'personal' && !isStaff(u)) return go('#/inicio');
  if (name === 'admin' && u.role !== 'admin') return go('#/inicio');
  if (name === 'acceso' && u) return go('#/' + (q.get('next') || 'mis-reservas'));
  const view = V[name] || V.inicio;
  renderHeader(); renderFooter();
  $('#app').innerHTML = `<div class="${keep ? '' : 'page-in'}">${view(parts[1] ? decodeURIComponent(parts[1]) : '', q)}</div>`;
  document.title = TITLES[name] || TITLES.inicio;
  if (!keep) { window.scrollTo(0, 0); $('#hdr').classList.remove('hide'); lastY = 0; $('#app').focus({ preventScroll: true }); setupMotion(); }
  bindViewer();
}

/* ------------------------------------------------------------ acciones */
async function setStatus(id, to) {
  const u = user(), r = db.reservations.find(x => x.id === id);
  if (!u || !r || !STATUS[to]) return;
  const staff = isStaff(u);
  if (!staff && !(r.userId === u.id && to === 'cancelada' && r.status === 'confirmada')) return toast('No tienes permiso para hacer esto.', 'bad');
  if (to === 'cancelada' && !(await ask('¿Cancelar esta reserva? La mesa quedará libre.', 'Sí, cancelar'))) return;
  r.status = to; save();
  toast(to === 'verificada' ? 'Llegada confirmada. Mesa asignada.' : to === 'completada' ? 'Reserva finalizada.' : 'Reserva cancelada.', 'ok');
  if (S.found && S.found.id === r.id) S.found = r;
  route(true);
}
const showErr = (f, msg, id = 'formErr') => {
  const box = $('#' + id, f) || $('#formErr', f);
  if (box) box.innerHTML = `<div class="err" role="alert">${esc(msg)}</div>`;
  else toast(msg, 'bad');
};
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

function tableForm(t) {
  const zones = [...new Set(db.tables.map(x => x.zone))];
  modal(`<h3>${t ? 'Editar mesa' : 'Nueva mesa'}</h3><form data-form="table" novalidate><div id="formErr"></div><input type="hidden" name="id" value="${t ? esc(t.id) : ''}">
    <div class="field"><label for="a1">Nombre</label><input id="a1" name="name" maxlength="30" required value="${t ? esc(t.name) : ''}"></div>
    <div class="field"><label for="a2">Zona</label><input id="a2" name="zone" list="zl" maxlength="40" required value="${t ? esc(t.zone) : ''}"><datalist id="zl">${zones.map(z => `<option value="${esc(z)}">`).join('')}</datalist></div>
    <div class="field"><label for="a3">Capacidad</label><input id="a3" name="cap" type="number" min="1" max="20" required value="${t ? t.cap : 4}"></div>
    <label class="check field"><input type="checkbox" name="active" ${!t || t.active ? 'checked' : ''}> Mesa activa (disponible para reservar)</label>
    <div class="btns"><button class="btn btn-primary" type="submit">Guardar</button><button class="btn btn-outline" type="button" data-a="close">Cancelar</button></div></form>`);
}
function menuForm(m) {
  modal(`<h3>${m ? 'Editar plato' : 'Nuevo plato'}</h3><form data-form="dish" novalidate><div id="formErr"></div><input type="hidden" name="id" value="${m ? esc(m.id) : ''}">
    <div class="field"><label for="b1">Nombre</label><input id="b1" name="name" maxlength="60" required value="${m ? esc(m.name) : ''}"></div>
    <div class="two"><div class="field"><label for="b2">Categoría</label><select id="b2" name="category">${CATS.map(c => `<option ${m && m.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <div class="field"><label for="b3">Precio (${esc(db.settings.currency)})</label><input id="b3" name="price" type="number" min="0" step="0.01" inputmode="decimal" required value="${m ? m.price : ''}"></div></div>
    <div class="field"><label for="b5">Descripción</label><textarea id="b5" name="description" maxlength="160">${m ? esc(m.description) : ''}</textarea></div>
    <label class="check field"><input type="checkbox" name="available" ${!m || m.available ? 'checked' : ''}> Disponible</label>
    <div class="btns"><button class="btn btn-primary" type="submit">Guardar</button><button class="btn btn-outline" type="button" data-a="close">Cancelar</button></div></form>`);
}

document.addEventListener('click', async e => {
  const link = e.target.closest('a[href^="#/"]');
  if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); return go(link.getAttribute('href')); }
  const dlg = $('#dlg');
  if (e.target === dlg) return closeModal();
  const el = e.target.closest('[data-a]');
  if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') { if (!e.target.closest('.usermenu')) $$('.usermenu[open]').forEach(d => d.removeAttribute('open')); return; }
  const a = el.dataset.a, v = el.dataset.v, id = el.dataset.id;
  switch (a) {
    case 'nav': { const n = $('#nav'), o = n.classList.toggle('open'); el.setAttribute('aria-expanded', o); el.textContent = o ? '✕' : '☰'; break; }
    case 'close': closeModal(); break;
    case 'm-print': try { window.print(); } catch { toast('Usa la opción Imprimir de tu navegador.'); } break;
    case 'm-zoom': {
      const steps = [.6, .8, 1, 1.25, 1.5, 2, 2.5]; let i = steps.findIndex(z => z >= menuZoom - .001); if (i < 0) i = 2;
      i = v === '0' ? 2 : Math.min(steps.length - 1, Math.max(0, i + (v === '+' ? 1 : -1))); menuZoom = steps[i];
      const vp = $('.vpages'), vz = $('#vz'); if (vp) vp.style.setProperty('--z', menuZoom); if (vz) vz.textContent = Math.round(menuZoom * 100) + '%';
      break;
    }
    case 'zone-go': { rs = null; ensureRs(); rs.zone = v; go('#/reservar'); break; }
    case 'zoom': modal(`<img class="zoom" src="${esc(el.dataset.src || 'img/' + v)}" alt="${esc(el.dataset.t)}"><h3 style="margin:12px 0">${esc(el.dataset.t)}</h3><button class="btn btn-outline" type="button" data-a="close">Cerrar</button>`); break;
    case 'logout': db.session = null; save(); rs = null; S = { date: today(), code: '', found: null, msg: '' }; toast('Sesión cerrada.'); go('#/inicio'); break;
    case 'menu-cat': menuCat = v; route(true); break;
    case 'pick-time': rs.time = v; rs.tableId = ''; route(true); break;
    case 'pick-table': rs.tableId = v; route(true); setTimeout(() => $('form[data-form="reserve"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30); break;
    case 'people': rs.people += Number(v); rs.tableId = ''; route(true); break;
    case 'copy-code':
      try { await navigator.clipboard.writeText(v); toast('Código copiado.', 'ok'); }
      catch { const r = document.createRange(); r.selectNodeContents($('#theCode')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Selecciona y copia el código.'); }
      break;
    case 'res-status': setStatus(id, el.dataset.to); break;
    case 'day': S.date = addDays(S.date, Number(v)); route(true); break;
    case 'admin-tab': A.tab = v; route(true); break;
    case 'filter-clear': A.f = { date: '', status: '', q: '' }; route(true); break;
    case 'table-new': tableForm(null); break;
    case 'table-edit': tableForm(tbl(id)); break;
    case 'table-del': {
      const t = tbl(id); if (!t) break;
      if (db.reservations.some(r => r.tableId === id && BLOCKING.includes(r.status) && r.date >= today())) return toast('Esa mesa tiene reservas activas. Cancélalas o desactiva la mesa.', 'bad');
      if (await ask(`¿Eliminar "${t.name}"?`, 'Eliminar')) { db.tables = db.tables.filter(x => x.id !== id); save(); toast('Mesa eliminada.', 'ok'); route(true); }
      break;
    }
    case 'menu-new': menuForm(null); break;
    case 'menu-edit': menuForm(db.menu.find(m => m.id === id)); break;
    case 'menu-del': { const m = db.menu.find(x => x.id === id); if (m && await ask(`¿Eliminar "${m.name}" del menú?`, 'Eliminar')) { db.menu = db.menu.filter(x => x.id !== id); save(); toast('Plato eliminado.', 'ok'); route(true); } break; }
    case 'user-del': {
      const t = db.users.find(x => x.id === id); if (!t || t.id === user().id) break;
      if (await ask(`¿Eliminar a ${t.name}? Sus reservas activas se cancelarán.`, 'Eliminar')) {
        db.reservations.forEach(r => { if (r.userId === id && BLOCKING.includes(r.status)) r.status = 'cancelada'; });
        db.users = db.users.filter(x => x.id !== id); save(); toast('Usuario eliminado.', 'ok'); route(true);
      }
      break;
    }
    case 'reset':
      if (await ask('Se borrarán TODOS los datos y se restaurarán los iniciales. ¿Continuar?', 'Restablecer')) {
        localStorage.removeItem(KEY); rs = null; db = await seed(); save(); toast('Datos restablecidos. Inicia sesión de nuevo.', 'ok'); go('#/acceso');
      }
      break;
  }
});

document.addEventListener('change', e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  const a = el.dataset.a;
  if (a === 'm-page') {
    const sc = $('#vscroll'), n = Math.max(1, Math.min(parseInt(el.value, 10) || 1, $$('.paper', sc).length)), pg = $$('.paper', sc)[n - 1];
    if (pg) sc.scrollTo({ top: pg.offsetTop - 22, behavior: 'smooth' });
  }
  else if (a === 'pick-zone') { rs.zone = el.value; rs.tableId = ''; route(true); }
  else if (a === 'pick-date') { if (isDate(el.value)) { rs.date = el.value; rs.time = ''; rs.tableId = ''; } route(true); }
  else if (a === 'staff-date') { if (isDate(el.value)) { S.date = el.value; route(true); } }
  else if (a === 'user-role') {
    const t = db.users.find(x => x.id === el.dataset.id);
    if (t && t.id !== user().id && ROLES[el.value]) { t.role = el.value; save(); toast('Rol actualizado.', 'ok'); }
    route(true);
  }
});
document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.rs; if (k && rs) rs[k] = e.target.value; });

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.form; if (!kind) return;
  const d = Object.fromEntries(new FormData(f)), u = user();
  const btn = $('[type=submit]', f); if (btn) btn.disabled = true;
  try {
    switch (kind) {
      case 'login': {
        const em = (d.email || '').trim().toLowerCase(), us = db.users.find(x => x.email.toLowerCase() === em);
        if (!us || us.pass !== await hash(d.pass || '')) return showErr(f, 'Correo o contraseña incorrectos.');
        db.session = us.id; save(); toast(`¡Hola, ${us.name.split(' ')[0]}!`, 'ok');
        go('#/' + (f.dataset.next || (us.role === 'admin' ? 'admin' : us.role === 'personal' ? 'personal' : 'inicio')));
        break;
      }
      case 'register': {
        const name = (d.name || '').trim(), em = (d.email || '').trim().toLowerCase(), pass = d.pass || '';
        if (name.length < 2) return showErr(f, 'Escribe tu nombre completo.');
        if (!validEmail(em)) return showErr(f, 'Escribe un correo válido.');
        if (pass.length < 8) return showErr(f, 'La contraseña debe tener al menos 8 caracteres.');
        if (db.users.some(x => x.email.toLowerCase() === em)) return showErr(f, 'Ya existe una cuenta con ese correo.');
        const us = { id: uid(), name: name.slice(0, 60), email: em, phone: (d.phone || '').trim().slice(0, 24), role: 'cliente', pass: await hash(pass) };
        db.users.push(us); db.session = us.id; save(); toast('¡Cuenta creada!', 'ok'); go('#/' + (f.dataset.next || 'inicio'));
        break;
      }
      case 'profile': {
        const name = (d.name || '').trim(); if (name.length < 2) return showErr(f, 'Escribe tu nombre.');
        u.name = name.slice(0, 60); u.phone = (d.phone || '').trim().slice(0, 24); save(); toast('Datos guardados.', 'ok'); route(true);
        break;
      }
      case 'password': {
        if (u.pass !== await hash(d.old || '')) return showErr(f, 'La contraseña actual no es correcta.', 'formErr2');
        if ((d.pass || '').length < 8) return showErr(f, 'La nueva contraseña debe tener al menos 8 caracteres.', 'formErr2');
        u.pass = await hash(d.pass); save(); f.reset(); toast('Contraseña actualizada.', 'ok');
        break;
      }
      case 'reserve': {
        ensureRs();
        const t = tbl(rs.tableId), phone = (d.phone || '').trim(), notes = (d.notes || '').trim().slice(0, 200);
        if (!rs.time || !t) return showErr(f, 'Elige hora y mesa.');
        if (slotPast(rs.date, rs.time) || rs.date > addDays(today(), 60)) return showErr(f, 'Esa fecha u hora ya no está disponible.');
        if (!t.active || t.cap < rs.people || busy(t.id, rs.date, rs.time)) { rs.tableId = ''; toast('Esa mesa acaba de ocuparse. Elige otra.', 'bad'); return route(true); }
        if (phone.replace(/\D/g, '').length < 6) return showErr(f, 'Escribe un teléfono de contacto válido.');
        if (db.reservations.filter(r => r.userId === u.id && r.status === 'confirmada' && resStart(r) > new Date()).length >= 5)
          return showErr(f, 'Ya tienes 5 reservas próximas. Cancela alguna para hacer otra.');
        const r = { id: uid(), code: newCode(), userId: u.id, name: u.name, phone, date: rs.date, time: rs.time, people: rs.people, tableId: t.id, notes, status: 'confirmada', createdAt: new Date().toISOString() };
        db.reservations.push(r); if (!u.phone) u.phone = phone.slice(0, 24); save();
        rs = null; toast('¡Reserva confirmada!', 'ok'); go('#/confirmacion/' + r.code);
        break;
      }
      case 'verify': {
        S.code = normCode(d.code); S.found = null; S.msg = '';
        if (!S.code) S.msg = 'Escribe el código de la reserva.';
        else { S.found = db.reservations.find(r => r.code === S.code) || null; if (!S.found) S.msg = `No existe ninguna reserva con el código ${S.code}.`; }
        route(true);
        break;
      }
      case 'quick': {
        if (!isDate(d.date) || d.date < today() || d.date > addDays(today(), 60)) return toast('Elige una fecha válida (hasta 60 días).', 'bad');
        rs = null; ensureRs(); rs.date = d.date; rs.people = parseInt(d.people, 10) || 2; rs.zone = d.zone || '';
        go('#/reservar');
        break;
      }
      case 'filter': A.f = { date: d.date || '', status: d.status || '', q: d.q || '' }; route(true); break;
      case 'table': {
        const name = (d.name || '').trim(), zone = (d.zone || '').trim(), cap = parseInt(d.cap, 10);
        if (!name || !zone) return showErr(f, 'Completa nombre y zona.');
        if (!(cap >= 1 && cap <= 20)) return showErr(f, 'La capacidad debe estar entre 1 y 20.');
        if (db.tables.some(x => x.name.toLowerCase() === name.toLowerCase() && x.id !== d.id)) return showErr(f, 'Ya existe una mesa con ese nombre.');
        const active = !!d.active;
        if (d.id) { const t = tbl(d.id); Object.assign(t, { name, zone, cap, active }); }
        else db.tables.push({ id: 't' + uid(), name, zone, cap, active });
        save(); closeModal(); toast('Mesa guardada.', 'ok'); route(true);
        break;
      }
      case 'dish': {
        const name = (d.name || '').trim(), price = parseFloat(d.price);
        if (!name) return showErr(f, 'Escribe el nombre del plato.');
        if (!(price >= 0)) return showErr(f, 'Escribe un precio válido.');
        if (!CATS.includes(d.category)) return showErr(f, 'Categoría no válida.');
        const o = { name, category: d.category, price: Math.round(price * 100) / 100, description: (d.description || '').trim(), available: !!d.available };
        const cur = d.id ? db.menu.find(m => m.id === d.id) : null;
        if (cur) Object.assign(cur, o); else db.menu.push({ id: uid(), ...o });
        save(); closeModal(); toast('Plato guardado.', 'ok'); route(true);
        break;
      }
      case 'settings': {
        const o = toMin(d.open || '00:00'), c = toMin(d.close || '00:00'), dur = parseInt(d.duration, 10);
        if (!isTime(d.open) || !isTime(d.close) || c - o < 120) return showErr(f, 'El horario debe tener al menos 2 horas de apertura.');
        if (!(dur >= 60 && dur <= 240)) return showErr(f, 'La duración debe estar entre 60 y 240 minutos.');
        if (d.email && !validEmail(d.email.trim())) return showErr(f, 'Correo no válido.');
        Object.assign(db.settings, {
          address: (d.address || '').trim(), phone: (d.phone || '').trim(), email: (d.email || '').trim(), whatsapp: (d.whatsapp || '').replace(/\D/g, ''),
          open: d.open, close: d.close, duration: dur, currency: (d.currency || '$').trim() || '$'
        });
        save(); toast('Ajustes guardados.', 'ok'); route(true);
        break;
      }
    }
  } finally { if (btn && document.contains(btn)) btn.disabled = false; }
});

const onNav = () => { CUR = location.hash.startsWith('#/') ? location.hash : ''; route(); };
window.addEventListener('hashchange', onNav);
window.addEventListener('popstate', onNav);
window.addEventListener('storage', ev => { if (ev.key === KEY) { try { db = JSON.parse(ev.newValue) || db; route(true); } catch { /* ignorar */ } } });

prog = document.createElement('div'); prog.id = 'prog'; prog.setAttribute('aria-hidden', 'true'); document.body.appendChild(prog);
CUR = location.hash.startsWith('#/') ? location.hash : '';
init().then(() => route()).catch(err => {
  console.error(err);
  $('#app').innerHTML = '<div class="container section"><div class="empty">Ocurrió un error al iniciar. Recarga la página.</div></div>';
});
})();