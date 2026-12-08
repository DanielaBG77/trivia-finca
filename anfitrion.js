// anfitrion.js — tu pantalla: controla el juego, cuenta los puntos, muestra resultados y administra tus preguntas
var GRACIA = 1.5;   // segundos extra de espera para respuestas enviadas justo al final
var sala = { estado: 'lobby' }, jug = {}, resp = {}, refResp = null, cerrando = -1, URLJ = new URL('./', location.href).href;
var PARTIDA = ld('trivia-partida', []);   // preguntas de la partida en curso (con la correcta; solo viven en este navegador)
var segundos = ld('trivia-seg', DURACION), modo = ld('trivia-modo', 'azar'), nAzar = ld('trivia-n', 10), mezclar = ld('trivia-mezclar', true);
var vista = 'juego', usuario = null, banco = null, bancoErr = '', authErr = '', msgLobby = '', editando = null, escuchandoBanco = false;

/* ---------- utilidades ---------- */
function boton(txt, fn, cls) { var b = h('button', cls || null, txt); b.onclick = fn; return b; }
function barajar(arr) {
  var a = arr.slice(), i, j, x;
  for (i = a.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); x = a[i]; a[i] = a[j]; a[j] = x; }
  return a;
}
function barajarOpciones(p) {   // mezcla también el orden de las opciones, para que la correcta no caiga siempre en el mismo lugar
  var idx = barajar([0, 1, 2, 3]);
  return { t: p.t, o: idx.map(function (i) { return p.o[i]; }), c: idx.indexOf(p.c) };
}
function valida(p) { return !!p && typeof p.t === 'string' && p.t && p.o && p.o.length === 4 && p.c >= 0 && p.c <= 3; }
function esAdmin() {
  if (!usuario) return false;
  var m = (typeof ADMIN_EMAIL === 'string' ? ADMIN_EMAIL : '').trim().toLowerCase();
  return !m || (usuario.email || '').toLowerCase() === m;
}

/* ---------- el juego ---------- */
function mostrarPregunta(i, juego) {
  var P = PARTIDA[i];
  R.child('sala').set({ estado: 'pregunta', q: i, texto: P.t, opciones: P.o, dur: segundos, total: PARTIDA.length, juego: juego,
    inicio: firebase.database.ServerValue.TIMESTAMP });
}
function arrancar(lista) {
  PARTIDA = lista; sv('trivia-partida', lista); cerrando = -1;
  var up = { respuestas: null }, juego = Date.now();
  Object.keys(jug).forEach(function (id) { up['jugadores/' + id + '/puntos'] = 0; up['jugadores/' + id + '/ultimo'] = 0; });
  R.update(up).then(function () { mostrarPregunta(0, juego); });
}
function iniciar() {
  msgLobby = ''; if ($('seg')) fijarSegundos($('seg').value);
  if (modo === 'azar') { arrancar(barajar(PREGUNTAS).slice(0, Math.min(nAzar, PREGUNTAS.length)).map(barajarOpciones)); return; }
  if (!esAdmin()) { msgLobby = 'Entra como administrador para jugar con tus preguntas.'; render(); return; }
  BANCO.once('value').then(function (s) {
    var l = []; s.forEach(function (c) { var v = c.val(); if (valida(v)) l.push({ t: v.t, o: v.o, c: v.c }); });
    if (!l.length) { msgLobby = 'Aún no tienes preguntas guardadas. Crea algunas en «Administrar mis preguntas».'; render(); return; }
    arrancar(mezclar ? barajar(l) : l);
  }).catch(function (e) { msgLobby = 'No pude leer tus preguntas: ' + (e.code || e.message); render(); });
}
function cerrar() {
  var s = sala;
  if (s.estado !== 'pregunta' || cerrando === s.q) return;
  var P = PARTIDA[s.q]; if (!P) return;
  cerrando = s.q;
  Promise.all([R.child('respuestas/' + s.q).once('value'), R.child('jugadores').once('value')]).then(function (r) {
    var rs = r[0].val() || {}, js = r[1].val() || {}, up = {}, conteo = [0, 0, 0, 0], dur = s.dur * 1000, id;
    for (id in rs) {
      var o = rs[id];
      if (typeof o.op !== 'number' || o.op < 0 || o.op > 3 || typeof o.t !== 'number' || !js[id]) continue;
      conteo[o.op]++;
      if (o.op === P.c) {
        var pts = Math.round(1000 * (1 - Math.min(Math.max(o.t, 0), dur) / dur / 2));
        up['jugadores/' + id + '/puntos'] = (js[id].puntos || 0) + pts;
        up['jugadores/' + id + '/ultimo'] = pts;
      }
    }
    for (id in js) if (up['jugadores/' + id + '/ultimo'] === undefined) up['jugadores/' + id + '/ultimo'] = 0;
    up['sala/estado'] = 'resultado'; up['sala/correcta'] = P.c; up['sala/conteo'] = conteo;
    return R.update(up);
  }).catch(function () { cerrando = -1; });   // si falla, se puede volver a intentar
}
function siguiente() {
  if (sala.q + 1 < PARTIDA.length) mostrarPregunta(sala.q + 1, sala.juego);
  else R.child('sala').update({ estado: 'fin' });
}
function nuevaPartida() {   // vuelve al inicio SIN sacar a los jugadores conectados; borra a los desconectados
  var up = { sala: null, respuestas: null };
  Object.keys(jug).forEach(function (id) {
    if (jug[id].on === true) { up['jugadores/' + id + '/puntos'] = 0; up['jugadores/' + id + '/ultimo'] = 0; }
    else up['jugadores/' + id] = null;
  });
  PARTIDA = []; sv('trivia-partida', []); cerrando = -1;
  R.update(up);
}
function limpiarDesconectados() {
  var up = {}; Object.keys(jug).forEach(function (id) { if (jug[id].on !== true) up['jugadores/' + id] = null; });
  R.update(up);
}
function revisarTodos() {
  var act = activos(jug);
  if (sala.estado === 'pregunta' && act.length && act.every(function (id) { return resp[id]; })) cerrar();
}
function contarResp() {
  var c = $('rc'); if (!c) return;
  var act = activos(jug);
  c.textContent = 'Respondieron: ' + act.filter(function (id) { return resp[id]; }).length + ' de ' + act.length;
}
function topLista(n) {
  var box = h('div', 'rank'); ranking(jug).slice(0, n).forEach(function (x, i) { box.appendChild(filaRank(i + 1, x.nombre, x.puntos)); });
  return box;
}

/* ---------- pantallas del juego ---------- */
function tarjeta(clave, titulo, desc) {
  var b = h('button', 'modo' + (modo === clave ? ' activo' : ''));
  b.appendChild(h('div', 'mt', titulo)); b.appendChild(h('div', 'md', desc));
  b.onclick = function () { modo = clave; sv('trivia-modo', modo); msgLobby = ''; render(); };
  return b;
}
function fijarSegundos(v) {   // entero entre 5 y 600
  v = Math.round(+v); if (!v || v < 5) v = 5; if (v > 600) v = 600;
  segundos = v; sv('trivia-seg', v); var e = $('seg'); if (e) e.value = v;
}
function actualizarLobby() {
  var n = activos(jug).length, e = $('nj'), b = $('ini');
  if (e) e.textContent = '' + n;
  if (b) b.disabled = n === 0;
}
function renderLobby(a) {
  a.appendChild(h('h1', null, '🎉 Trivia en vivo'));
  a.appendChild(h('p', 'mut', 'Que todos abran esta dirección en su celular:'));
  a.appendChild(h('p', 'addr', URLJ));
  var nj = h('div', 'big', ''); nj.id = 'nj'; a.appendChild(nj); a.appendChild(h('p', 'mut', 'jugadores conectados'));
  var caja = h('div', 'modos');
  caja.appendChild(tarjeta('azar', '🎲 Preguntas aleatorias', 'Sorteo del banco de ' + PREGUNTAS.length + ' preguntas'));
  caja.appendChild(tarjeta('propias', '✏️ Mis preguntas', 'Las que yo creé y guardé'));
  a.appendChild(caja);
  var tiempo = h('div', 'tiempo'); tiempo.appendChild(h('span', null, '⏱ Segundos para responder:'));
  var seg = h('input'); seg.id = 'seg'; seg.type = 'number'; seg.min = 5; seg.max = 600; seg.value = segundos;
  seg.onchange = function () { fijarSegundos(seg.value); };
  tiempo.appendChild(boton('−', function () { fijarSegundos(segundos - 5); }, 'sec'));
  tiempo.appendChild(seg);
  tiempo.appendChild(boton('+', function () { fijarSegundos(segundos + 5); }, 'sec'));
  a.appendChild(tiempo);
  var ops = h('div', 'ops');
  if (modo === 'azar') {
    var lab = h('label', null, 'Cantidad de preguntas: '), sel = h('select');
    [5, 10, 15, 20].forEach(function (n) { var o = h('option', null, '' + n); o.value = n; sel.appendChild(o); });
    sel.value = nAzar; if (sel.value !== '' + nAzar) sel.value = 10;
    sel.onchange = function () { nAzar = +sel.value; sv('trivia-n', nAzar); };
    lab.appendChild(sel); ops.appendChild(lab);
  } else if (!esAdmin()) {
    ops.appendChild(h('p', 'mut', 'Para jugar con tus preguntas, primero entra como administrador.'));
    ops.appendChild(boton('🔑 Entrar como administrador', function () { vista = 'admin'; render(); }, 'sec'));
  } else {
    ops.appendChild(h('p', 'mut', banco === null ? 'Cargando tus preguntas…' : banco.length + ' preguntas guardadas'));
    var lab2 = h('label'), cb = h('input'); cb.type = 'checkbox'; cb.checked = mezclar;
    cb.onchange = function () { mezclar = cb.checked; sv('trivia-mezclar', mezclar); };
    lab2.appendChild(cb); lab2.appendChild(document.createTextNode(' Mezclar el orden')); ops.appendChild(lab2);
  }
  a.appendChild(ops);
  if (msgLobby) a.appendChild(h('p', 'err', msgLobby));
  var ini = boton('▶ Iniciar juego', iniciar); ini.id = 'ini'; a.appendChild(ini);
  var fila = h('div', 'fila');
  fila.appendChild(boton('⚙️ Administrar mis preguntas', function () { vista = 'admin'; render(); }, 'sec'));
  fila.appendChild(boton('🧹 Quitar desconectados', limpiarDesconectados, 'sec'));
  a.appendChild(fila);
}
function render() {
  if (vista === 'admin') return renderAdmin();
  var a = $('app'), s = sala; a.textContent = '';
  if (s.estado !== 'lobby' && s.estado !== 'fin' && PARTIDA.length !== s.total) {
    a.appendChild(h('p', 'err', 'Hay una partida en curso que se inició desde otro navegador o dispositivo, y aquí no están sus preguntas.'));
    a.appendChild(boton('Terminar esa partida', nuevaPartida)); return;
  }
  if (s.estado === 'lobby') {
    renderLobby(a); actualizarLobby();
  } else if (s.estado === 'pregunta') {
    a.appendChild(h('div', 'mut', 'Pregunta ' + (s.q + 1) + ' de ' + s.total));
    var t = h('div', 'timer', ''); t.id = 't'; a.appendChild(t);
    a.appendChild(h('div', 'q', s.texto));
    var g = h('div', 'opts'); s.opciones.forEach(function (o, i) { g.appendChild(h('div', 'o' + i, 'ABCD'[i] + ') ' + o)); });
    a.appendChild(g);
    var c = h('p', 'mut', ''); c.id = 'rc'; a.appendChild(c); contarResp();
    a.appendChild(boton('Terminar ya', cerrar));
  } else if (s.estado === 'resultado') {
    a.appendChild(h('div', 'q', s.texto));
    var g2 = h('div', 'opts'); s.opciones.forEach(function (o, i) {
      g2.appendChild(h('div', 'o' + i + (i === s.correcta ? ' bien' : ' mal'), 'ABCD'[i] + ') ' + o + '  —  ' + ((s.conteo || [])[i] || 0)));
    });
    a.appendChild(g2);
    a.appendChild(h('p', 'mut', 'Los 5 primeros'));
    a.appendChild(topLista(5));
    a.appendChild(boton(s.q + 1 < s.total ? 'Siguiente pregunta ▶' : '🏆 Ver ganadores', siguiente));
  } else if (s.estado === 'fin') {
    a.appendChild(h('div', 'big', '🏆 Ganadores'));
    a.appendChild(topLista(10));
    var nb = boton('Nueva partida', function () {
      if (nb.dataset.s !== '1') { nb.dataset.s = '1'; nb.textContent = 'Toca otra vez para confirmar'; setTimeout(function () { nb.dataset.s = ''; nb.textContent = 'Nueva partida'; }, 4000); return; }
      nuevaPartida();
    });
    a.appendChild(nb);
  }
}

/* ---------- administrador: mis preguntas ---------- */
function salirAdmin() { vista = 'juego'; editando = null; render(); }
function entrarGoogle() {
  authErr = '';
  AUTH.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(function (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
    authErr = e.code === 'auth/unauthorized-domain' ? 'Falta autorizar este sitio en Firebase: Authentication > Configuración > Dominios autorizados > agrega ' + location.hostname
      : e.code === 'auth/operation-not-allowed' ? 'Falta activar Google en Firebase: Authentication > Método de acceso > Google.'
      : (e.code || e.message);
    renderAdmin();
  });
}
function escucharBanco() {
  if (escuchandoBanco) { BANCO.off(); escuchandoBanco = false; }
  banco = null; bancoErr = '';
  if (!BANCO || !esAdmin()) return;
  escuchandoBanco = true;
  BANCO.on('value', function (s) {
    var l = []; s.forEach(function (c) { var v = c.val(); if (valida(v)) l.push({ id: c.key, t: v.t, o: v.o, c: v.c }); });
    banco = l; bancoErr = '';
    if (vista === 'admin') pintarLista(); else if (sala.estado === 'lobby' && modo === 'propias') render();
  }, function (e) {
    banco = null; escuchandoBanco = false;
    bancoErr = 'No se pueden leer tus preguntas (' + (e.code || e.message) + '). Revisa las reglas de Firebase (LEEME, paso 4).';
    if (vista === 'admin') pintarLista();
  });
}
function renderAdmin() {
  var a = $('app'); a.textContent = '';
  a.appendChild(h('h1', null, '✏️ Mis preguntas'));
  if (!AUTH) { a.appendChild(h('p', 'err', 'Falta cargar Firebase Authentication en anfitrion.html.')); a.appendChild(boton('← Volver', salirAdmin, 'sec')); return; }
  if (!usuario) {
    a.appendChild(h('p', 'mut', 'Entra con tu cuenta de Google para crear tus preguntas y verlas cuando vuelvas.'));
    if (authErr) a.appendChild(h('p', 'err', authErr));
    var f0 = h('div', 'fila'); f0.appendChild(boton('Entrar con Google', entrarGoogle)); f0.appendChild(boton('← Volver', salirAdmin, 'sec')); a.appendChild(f0);
    return;
  }
  if (!esAdmin()) {
    a.appendChild(h('p', 'err', 'La cuenta ' + usuario.email + ' no es la administradora.'));
    var f1 = h('div', 'fila'); f1.appendChild(boton('Cambiar de cuenta', function () { AUTH.signOut(); }));
    f1.appendChild(boton('← Volver', salirAdmin, 'sec')); a.appendChild(f1); return;
  }
  a.appendChild(h('p', 'mut', 'Sesión: ' + usuario.email));
  var f2 = h('div', 'fila');
  f2.appendChild(boton('➕ Nueva pregunta', function () { editando = 'nueva'; pintarForm(); }));
  f2.appendChild(boton('← Volver al juego', salirAdmin, 'sec'));
  f2.appendChild(boton('Cerrar sesión', function () { AUTH.signOut(); }, 'sec'));
  a.appendChild(f2);
  var form = h('div'); form.id = 'adm-form'; a.appendChild(form);
  var lista = h('div'); lista.id = 'adm-lista'; a.appendChild(lista);
  pintarForm(); pintarLista();
}
function pintarForm() {
  var f = $('adm-form'); if (!f) return; f.textContent = '';
  if (editando === null) return;
  var base = { t: '', o: ['', '', '', ''], c: -1 };
  if (editando !== 'nueva') (banco || []).forEach(function (p) { if (p.id === editando) base = p; });
  var card = h('div', 'card');
  card.appendChild(h('div', 'mt', editando === 'nueva' ? 'Nueva pregunta' : 'Editar pregunta'));
  var t = h('textarea'); t.id = 'f-t'; t.rows = 3; t.placeholder = 'Escribe la pregunta'; t.value = base.t; card.appendChild(t);
  card.appendChild(h('p', 'mut', 'Escribe las 4 opciones y marca con el círculo la correcta:'));
  for (var i = 0; i < 4; i++) {
    var fila = h('label', 'opt'), r = h('input'), inp = h('textarea');
    r.type = 'radio'; r.name = 'f-c'; r.value = i; r.checked = base.c === i;
    inp.id = 'f-o' + i; inp.rows = 2; inp.placeholder = 'Opción ' + 'ABCD'[i]; inp.value = base.o[i];
    fila.appendChild(r); fila.appendChild(inp); card.appendChild(fila);
  }
  var m = h('p', 'err', ''); m.id = 'f-msg'; card.appendChild(m);
  var bf = h('div', 'fila');
  bf.appendChild(boton('💾 Guardar', guardarPregunta));
  bf.appendChild(boton('Cancelar', function () { editando = null; pintarForm(); }, 'sec'));
  card.appendChild(bf); f.appendChild(card);
}
function guardarPregunta() {
  var t = $('f-t').value.trim(), o = [], i, sel = document.querySelector('input[name="f-c"]:checked'), m = $('f-msg');
  for (i = 0; i < 4; i++) o.push($('f-o' + i).value.trim());
  var err = !t ? 'Escribe la pregunta.' : o.some(function (x) { return !x; }) ? 'Llena las 4 opciones.' : !sel ? 'Marca cuál es la respuesta correcta.' : '';
  if (err) { m.textContent = err; return; }
  var ref = editando === 'nueva' ? BANCO.push() : BANCO.child(editando);
  ref.set({ t: t, o: o, c: +sel.value }).then(function () { editando = null; pintarForm(); })
    .catch(function (e) { m.textContent = 'No se pudo guardar (' + (e.code || e.message) + '). Revisa las reglas de Firebase (LEEME, paso 4).'; });
}
function pintarLista() {
  var l = $('adm-lista'); if (!l) return; l.textContent = '';
  if (bancoErr) { l.appendChild(h('p', 'err', bancoErr)); return; }
  if (banco === null) { l.appendChild(h('p', 'mut', 'Cargando…')); return; }
  l.appendChild(h('p', 'mut', banco.length ? banco.length + ' preguntas guardadas' : 'Todavía no has guardado preguntas.'));
  banco.forEach(function (p, n) {
    var c = h('div', 'card'); c.appendChild(h('div', 'mt', (n + 1) + '. ' + p.t));
    p.o.forEach(function (o, i) { c.appendChild(h('div', i === p.c ? 'ok' : 'mut', (i === p.c ? '✓ ' : '') + 'ABCD'[i] + ') ' + o)); });
    var fila = h('div', 'fila');
    fila.appendChild(boton('✏️ Editar', function () { editando = p.id; pintarForm(); window.scrollTo(0, 0); }, 'sec'));
    fila.appendChild(boton('🗑 Borrar', function () { if (confirm('¿Borrar esta pregunta?')) BANCO.child(p.id).remove(); }, 'sec'));
    c.appendChild(fila); l.appendChild(c);
  });
}

/* ---------- conexión ---------- */
if (R) {
  R.child('sala').on('value', function (s) {
    var antes = sala; sala = s.val() || { estado: 'lobby' };
    if (sala.estado === 'pregunta' && (antes.q !== sala.q || antes.juego !== sala.juego || !refResp)) {
      if (refResp) refResp.off();
      resp = {}; refResp = R.child('respuestas/' + sala.q);
      refResp.on('value', function (r) { resp = r.val() || {}; contarResp(); revisarTodos(); });
    }
    if (vista !== 'admin') render();
  });
  R.child('jugadores').on('value', function (s) {
    jug = s.val() || {};
    if (vista === 'admin') return;
    if (sala.estado === 'lobby' && $('nj')) actualizarLobby();
    else if (sala.estado === 'pregunta') { contarResp(); revisarTodos(); }
    else render();
  });
  if (AUTH) AUTH.onAuthStateChanged(function (u) {
    usuario = u; authErr = ''; escucharBanco();
    if (vista === 'admin') renderAdmin(); else if (sala.estado === 'lobby') render();
  });
  setInterval(function () {
    if (sala.estado !== 'pregunta' || !sala.inicio) return;
    var r = sala.dur - (ahora() - sala.inicio) / 1000, t = $('t');
    if (t) t.textContent = Math.ceil(Math.max(r, 0));
    if (r <= -GRACIA) cerrar();
  }, 250);
}
