const Grading = {
    async ask(route, params) {
        const res = await fetch(route + '?' + new URLSearchParams(params));
        return parseFloat(await res.text());
    },
    gradeFromPercent: p => Grading.ask('/grade', { percent: p }),
    weightedPercent: (score, total, weight) => Grading.ask('/weighted-percent', {
        score: score.join(','), total: total.join(','), weight: weight.join(',')
    }),
    combine: (lec, lab, lu, bu) => Grading.ask('/combine', { lec, lab, lu, bu }),
    gwa: (g, u) => Grading.ask('/gwa', { grade: g.join(','), units: u.join(',') })
};

/* ---------- page switching (URL hash) ---------- */
const views = document.querySelectorAll('.view');
const navMap = { start: 'home' };
function show() {
  const id = (location.hash || '#home').slice(1);
  const target = document.getElementById(id) ? id : 'home';
  views.forEach(v => v.classList.toggle('active', v.id === target));
  const navId = navMap[target] || target;
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('current', a.dataset.nav === navId));
  document.querySelector('.nav-links').classList.remove('open');
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', show);
show();

const $ = id => document.getElementById(id);
const num = el => { const v = parseFloat(el.value); return isNaN(v) ? NaN : v; };

/* ---------- localStorage helpers (safe if storage is blocked/full) ---------- */
const KEY_HISTORY = 'iskorrect.history.v1';
const KEY_GWA = 'iskorrect.gwa.v1';
const MAX_HISTORY = 30;
const store = {
  get(k, fallback) {
    try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
};

/* ---------- Grade Calculator ---------- */
const lectureTable = $('lecture-table'), labTable = $('lab-table');
const tableInputs = t => [...t.querySelectorAll('tbody input')];

async function readTable(table, warnings) {
  const base = [];
  [...table.tBodies[0].rows].forEach(tr => {
    const [s, t] = tr.querySelectorAll('input[type=number]');
    const sc = num(s), tot = num(t);
    if (sc > tot) warnings.push(`Score is higher than total in "${tr.cells[0].textContent.trim()}" (counted as 100%).`);
    base.push({ s: isNaN(sc) ? 0 : sc, t: isNaN(tot) ? 0 : tot, w: +tr.dataset.w });
  });
  return Grading.weightedPercent(base.map(o => o.s), base.map(o => o.t), base.map(o => o.w));
}

const snapshot = () => ({
  name: $('subject-name').value, lu: $('lec-units').value, bu: $('lab-units').value,
  lec: tableInputs(lectureTable).map(i => i.value), lab: tableInputs(labTable).map(i => i.value)
});
function restore(d) {
  $('subject-name').value = d.name || '';
  $('lec-units').value = d.lu; $('lab-units').value = d.bu;
  tableInputs(lectureTable).forEach((i, k) => i.value = d.lec[k] ?? '');
  tableInputs(labTable).forEach((i, k) => i.value = d.lab[k] ?? '');
}

async function computeGrade(save) {
    const warn = [];
    const lec = await readTable(lectureTable, warn), lab = await readTable(labTable, warn);
    const lu = num($('lec-units')) || 0, bu = num($('lab-units')) || 0;
    const status = $('status-card');
    const subj = $('subject-name').value.trim();
    $('grade-heading').textContent = subj ? `Your Results – ${subj}` : 'Your Results';
    const fmt = async pct => pct < 0 ? '--' : (await Grading.gradeFromPercent(pct)).toFixed(2);
    const set = async (id, pct) => {
        $(id).textContent = await fmt(pct);
        $(id + '-pct').textContent = pct < 0 ? '' : pct.toFixed(2) + '%';
    };
    await set('lec-grade', lec); await set('lab-grade', lab);
    if (lec < 0 && lab < 0) {
        await set('final-grade', -1);
        status.className = 'result-card status';
        $('status-text').textContent = 'Enter at least one score & total.';
        return;
    }
    const useLu = lab < 0 ? 1 : (lu || 1), useBu = lec < 0 ? 1 : (bu || 1);
    const fin = await Grading.combine(lec, lab, useLu, useBu);
    await set('final-grade', fin);
    const finGrade = await Grading.gradeFromPercent(fin);
    const pass = finGrade <= 3.0;
    status.className = 'result-card status ' + (pass ? 'pass' : 'fail');
    $('status-text').textContent = (pass ? 'PASSED' : 'FAILED') + (warn.length ? ' ⚠ ' + warn[0] : '');
    if (save) addToGwa(subj || 'Untitled subject', finGrade, (lec < 0 ? 0 : lu) + (lab < 0 ? 0 : bu));
    if (save) saveHistory({
        name: subj || 'Untitled subject', lec: await fmt(lec), lab: await fmt(lab), final: await fmt(fin),
        pct: +fin.toFixed(2), pass, date: new Date().toISOString(), inputs: snapshot()
    });
}
$('compute-grade').addEventListener('click', () => computeGrade(true));

/* ---------- Previous subjects (localStorage) ---------- */
function saveHistory(entry) {
  let list = store.get(KEY_HISTORY, []);
  // same subject name -> update it instead of duplicating
  list = list.filter(h => h.name.toLowerCase() !== entry.name.toLowerCase());
  list.unshift(entry);
  store.set(KEY_HISTORY, list.slice(0, MAX_HISTORY));
  renderHistory();
}
function renderHistory() {
  const list = store.get(KEY_HISTORY, []);
  const ul = $('history-list');
  ul.replaceChildren();
  $('history-empty').hidden = list.length > 0;
  $('clear-history').hidden = list.length === 0;
  list.forEach(h => {
    const li = document.createElement('li');
    li.className = 'history-item';
    const info = document.createElement('div');
    info.className = 'history-info';
    const name = document.createElement('strong'); name.textContent = h.name;
    const meta = document.createElement('small');
    meta.textContent = `Lecture ${h.lec} · Lab ${h.lab} · Final ${h.final} · ${h.pass ? 'Passed' : 'Failed'} · ${new Date(h.date).toLocaleDateString()}`;
    info.append(name, meta);

    const load = document.createElement('button');
    load.type = 'button'; load.className = 'history-btn'; load.textContent = 'Load';
    load.addEventListener('click', () => { restore(h.inputs); computeGrade(false); $('grade').scrollIntoView({ behavior: 'smooth' }); });

    const del = document.createElement('button');
    del.type = 'button'; del.className = 'history-del'; del.innerHTML = '&times;';
    del.setAttribute('aria-label', 'Delete ' + h.name);
    del.addEventListener('click', () => {
      store.set(KEY_HISTORY, store.get(KEY_HISTORY, []).filter(x => x.date !== h.date));
      renderHistory();
    });
    li.append(info, load, del);
    ul.appendChild(li);
  });
}
$('clear-history').addEventListener('click', () => {
  if (confirm('Delete all saved subjects?')) { store.set(KEY_HISTORY, []); renderHistory(); }
});
renderHistory();

/* ---------- GWA Calculator ---------- */
const rows = $('gwa-rows');
function blankRow(row) {
  row.querySelector('input').value = '';
  row.querySelectorAll('select').forEach(s => s.selectedIndex = 0);
}
function addRow() {
  const row = rows.firstElementChild.cloneNode(true);
  blankRow(row);
  rows.appendChild(row);
  return row;
}
function saveGwaRows() {
  store.set(KEY_GWA, [...rows.children].map(r => {
    const [g, u] = r.querySelectorAll('select');
    return { name: r.querySelector('input').value, grade: g.value, units: u.value };
  }));
}
function restoreGwaRows() {
  const saved = store.get(KEY_GWA, null);
  if (!Array.isArray(saved) || !saved.length) return;
  while (rows.children.length < saved.length) addRow();
  while (rows.children.length > saved.length) rows.lastElementChild.remove();
  [...rows.children].forEach((r, i) => {
    const [g, u] = r.querySelectorAll('select');
    r.querySelector('input').value = saved[i].name || '';
    g.value = saved[i].grade; u.value = saved[i].units;
  });
}
$('add-subject').addEventListener('click', () => { addRow(); saveGwaRows(); });
rows.addEventListener('click', e => {
  if (!e.target.classList.contains('remove')) return;
  const row = e.target.parentElement;
  if (rows.children.length > 1) row.remove(); else blankRow(row);
  saveGwaRows();
});
rows.addEventListener('input', saveGwaRows);
rows.addEventListener('change', saveGwaRows);
restoreGwaRows();

$('compute-gwa').addEventListener('click', async () => {
  const g = [], u = [];
  let incomplete = false;
  [...rows.children].forEach(r => {
    const [gs, us] = r.querySelectorAll('select');
    if (!gs.value && !us.value) return;
    if (!gs.value || !us.value) { incomplete = true; return; }
    g.push(parseFloat(gs.value)); u.push(parseFloat(us.value));
  });
  if (!g.length) {
    $('gwa-value').textContent = '--';
    $('gwa-note').textContent = 'Select a grade and units for at least one subject.';
    return;
  }
  $('gwa-value').textContent = (await Grading.gwa(g, u)).toFixed(2);
  $('gwa-note').textContent = incomplete ? 'Rows missing a grade or units were skipped.' : '';
});

function addToGwa(name, gradeValue, units) {
    const rowName = r => r.querySelector('input').value.trim().toLowerCase();
    // 1) a row with the same subject name, 2) an empty row, 3) a new row
    let row = [...rows.children].find(r => rowName(r) === name.toLowerCase());
    if (!row) row = [...rows.children].find(r => {
        const [g, u] = r.querySelectorAll('select');
        return !rowName(r) && !g.value && !u.value;
    });
    if (!row) row = addRow();

    const [g, u] = row.querySelectorAll('select');
    row.querySelector('input').value = name;
    g.value = gradeValue.toFixed(2);
    u.value = String(units);
    saveGwaRows();
}