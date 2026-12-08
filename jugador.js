// jugador.js — pantalla del celular de cada invitado
var sala = { estado: 'lobby' }, jug = {}, mia = {}, pidiendo = {}, cerrado = {}, enviando = {}, errorMsg = '', vistaKey = '', juegoActual;
var id = ld('trivia-id', null), nombre = ld('trivia-nombre', '');
if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); sv('trivia-id', id); }

// Avisa al anfitrión que estoy conectado (y que me he ido si cierro la página)
function presencia() {
  if (!R || !nombre) return;
  var ref = R.child('jugadores/' + id);
  ref.onDisconnect().update({ on: false });
  ref.update({ nombre: nombre, on: true });
}
function entrar(n) {
  nombre = n.trim().slice(0, 20); sv('trivia-nombre', nombre);
  presencia(); render();
}
function posicion() {
  var r = ranking(jug);
  for (var i = 0; i < r.length; i++) if (r[i].id === id) return { pos: i + 1, pts: r[i].puntos, total: r.length };
  return { pos: 0, pts: 0, total: r.length };
}
function restante() { return sala.dur - (ahora() - sala.inicio) / 1000; }

// Si ya había contestado esta pregunta (recargué la página), lo recupero del servidor
function buscarMia(q) {
  if (pidiendo[q]) return; pidiendo[q] = 1;
  R.child('respuestas/' + q + '/' + id).once('value').then(function (r) {
    if (r.exists()) mia[q] = r.val().op; else if (mia[q] === undefined) mia[q] = -1;
    if (sala.q === q) { if (sala.estado === 'pregunta') pintarPregunta(); else render(); }
  });
}

function responder(i) {
  var s = sala, q = s.q;
  if (s.estado !== 'pregunta' || enviando[q] || (mia[q] !== undefined && mia[q] >= 0)) return;
  var t = ahora() - s.inicio;
  if (t > s.dur * 1000) { cerrado[q] = true; pintarPregunta(); return; }
  t = Math.max(0, t);
  mia[q] = i; enviando[q] = true; errorMsg = ''; pintarPregunta();   // el botón se hunde al instante
  R.child('respuestas/' + q + '/' + id).transaction(function (actual) {
    return actual === null ? { op: i, t: t } : undefined;            // nunca pisa una respuesta ya enviada
  }, function (err, ok, snap) {
    enviando[q] = false;
    if (err) { mia[q] = -1; errorMsg = 'No se pudo enviar tu respuesta (' + (err.code || err.message) + '). Toca otra vez.'; }
    else if (!ok && snap && snap.exists()) mia[q] = snap.val().op;
    if (sala.q === q && sala.estado === 'pregunta') pintarPregunta();
  });
}

// Solo cambia el aspecto de los botones; NO los vuelve a crear (así no se pierde el toque)
function pintarPregunta() {
  var s = sala, r = mia[s.q], vencido = cerrado[s.q] || restante() <= 0, resp = r !== undefined && r >= 0;
  (s.opciones || []).forEach(function (o, i) {
    var b = $('op' + i); if (!b) return;
    b.className = 'o' + i + (r === i ? ' sel' : resp ? ' dim' : '');
    b.disabled = resp || vencido || !!enviando[s.q];
  });
  var m = $('msg');
  if (m) {
    m.className = errorMsg ? 'err' : 'mut';
    m.textContent = errorMsg || (resp ? '✓ Respuesta enviada. Espera al resto…' : vencido ? '⏰ Se acabó el tiempo' : '');
  }
}

function render() {
  var a = $('app');
  if (!nombre) {
    if (vistaKey === 'nombre' && $('nom')) return;   // no borrar lo que la persona está escribiendo
    vistaKey = 'nombre'; a.textContent = '';
    a.appendChild(h('h1', null, '🎉 Trivia en vivo'));
    a.appendChild(h('p', 'mut', '¿Cómo te llamas?'));
    var inp = h('input'); inp.id = 'nom'; inp.maxLength = 20; inp.placeholder = 'Tu nombre'; a.appendChild(inp);
    a.appendChild(h('p'));
    var go = function () { if (inp.value.trim()) entrar(inp.value); };
    var b = h('button', null, 'Entrar'); b.onclick = go; a.appendChild(b);
    inp.onkeydown = function (e) { if (e.key === 'Enter') go(); };
    return;
  }
  var s = sala, me = posicion(), key = s.estado + ':' + s.q + ':' + s.juego;
  if (s.estado === 'pregunta' && key === vistaKey && $('opts')) { pintarPregunta(); return; }
  vistaKey = key; a.textContent = '';
  if (s.estado === 'lobby') {
    a.appendChild(h('h1', null, '¡Listo, ' + nombre + '!'));
    a.appendChild(h('p', 'mut', 'Esperando que el anfitrión inicie el juego…'));
    a.appendChild(h('div', 'big', '' + activos(jug).length)); a.appendChild(h('p', 'mut', 'jugadores conectados'));
  } else if (s.estado === 'pregunta') {
    a.appendChild(h('div', 'mut', 'Pregunta ' + (s.q + 1) + ' de ' + s.total));
    var t = h('div', 'timer', ''); t.id = 't'; a.appendChild(t);
    a.appendChild(h('div', 'q', s.texto));
    var g = h('div', 'opts'); g.id = 'opts';
    (s.opciones || []).forEach(function (o, i) {
      var bt = h('button', 'o' + i, 'ABCD'[i] + ') ' + o); bt.id = 'op' + i;
      bt.onclick = function () { responder(i); }; g.appendChild(bt);
    });
    a.appendChild(g);
    var m = h('p', 'mut', ''); m.id = 'msg'; a.appendChild(m);
    pintarPregunta(); buscarMia(s.q);
  } else if (s.estado === 'resultado') {
    var r = mia[s.q];
    if (r === undefined) { a.appendChild(h('p', 'mut', '…')); buscarMia(s.q); return; }
    var ok = r === s.correcta, ult = (jug[id] && jug[id].ultimo) || 0;
    a.appendChild(h('div', 'big', r === -1 ? '⏰' : ok ? '✅' : '❌'));
    a.appendChild(h('div', 'q', r === -1 ? 'No respondiste' : ok ? '¡Correcto! +' + ult + ' puntos' : 'Incorrecta'));
    a.appendChild(h('p', 'mut', 'La respuesta era: ' + 'ABCD'[s.correcta] + ') ' + (s.opciones || [])[s.correcta]));
    a.appendChild(h('p', null, 'Vas en el puesto ' + me.pos + ' de ' + me.total + ' con ' + me.pts + ' puntos'));
  } else if (s.estado === 'fin') {
    a.appendChild(h('div', 'big', '🏆'));
    a.appendChild(h('div', 'q', 'Quedaste en el puesto ' + me.pos + ' de ' + me.total));
    a.appendChild(h('p', null, me.pts + ' puntos'));
  }
}

if (R) {
  R.child('sala').on('value', function (s) {
    sala = s.val() || { estado: 'lobby' };
    if (sala.juego !== juegoActual) {   // empezó una partida nueva: olvido lo de la anterior
      juegoActual = sala.juego; mia = {}; pidiendo = {}; cerrado = {}; enviando = {}; errorMsg = '';
    }
    render();
  });
  R.child('jugadores').on('value', function (s) { jug = s.val() || {}; render(); });
  firebase.database().ref('.info/connected').on('value', function (s) { if (s.val()) presencia(); });
  setInterval(function () {
    if (sala.estado !== 'pregunta' || !sala.inicio) return;
    var r = restante(), t = $('t');
    if (t) t.textContent = Math.ceil(Math.max(r, 0));
    if (r <= 0 && !cerrado[sala.q]) { cerrado[sala.q] = true; pintarPregunta(); }
  }, 250);
}
