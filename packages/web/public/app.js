const state = { data: null, search: '', owner: '', state: '', sort: 'staleness' };
const $ = (id) => document.getElementById(id);

async function load() {
  const res = await fetch('/api/flags');
  state.data = await res.json();
  $('source').textContent = 'source: ' + state.data.source;
  renderSummary();
  renderOwners();
  renderOwnersTable();
  renderCleanup();
  render();
}

function renderSummary() {
  const s = state.data.summary;
  const cards = [
    ['total', 'Total', ''], ['active', 'Active', 'active'], ['stale', 'Stale', 'stale'],
    ['expired', 'Expired', 'expired'], ['actionable', 'Actionable', 'stale'],
    ['archived', 'Archived', ''], ['removed', 'Removed', ''],
  ];
  $('summary').innerHTML = cards.map(([k, l, c]) =>
    `<div class="stat ${c}"><div class="n">${s[k] ?? 0}</div><div class="l">${l}</div></div>`).join('')
    + `<div class="stat"><div class="n">${s.avgAgeDays}d</div><div class="l">Avg age</div></div>`
    + `<div class="stat"><div class="n">${s.avgDaysToExpiry === null ? '—' : s.avgDaysToExpiry + 'd'}</div><div class="l">Avg to expiry</div></div>`;
}

async function renderCleanup() {
  try {
    const res = await fetch('/api/cleanup');
    const data = await res.json();
    const r = data.report;
    const el = $('cleanup');
    if (!r.actionable.length && !r.archived.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<h2>Cleanup queue</h2><div class="cleanup-grid"><div><h3>Actionable (${r.actionable.length})</h3><ul>${r.actionable.map(i => `<li><strong>${escapeHtml(i.flag.name)}</strong> <span class="badge ${i.state}">${i.state}</span> <span class="muted">${escapeHtml(i.flag.owner)} · ${i.ageDays}d</span></li>`).join('')}</ul></div><div><h3>Archived (${r.archived.length})</h3><ul>${r.archived.map(i => `<li><strong>${escapeHtml(i.flag.name)}</strong> <span class="muted">${escapeHtml(i.flag.owner)} · ${i.ageDays}d</span>${i.reason ? `<div class="reason">${escapeHtml(i.reason)}</div>` : ''}</li>`).join('')}</ul></div></div>`;
  } catch (e) { /* ignore */ }
}

function renderOwnersTable() {
  const owners = state.data.summary.owners || [];
  if (!owners.length) { $('owners').innerHTML = ''; return; }
  $('owners').innerHTML = `<h2>By owner</h2><table class="owners-table"><thead><tr><th>Owner</th><th>Total</th><th>Active</th><th>Stale</th><th>Expired</th><th>Archived</th><th>Removed</th></tr></thead><tbody>`
    + owners.map(o => `<tr><td>${escapeHtml(o.owner)}</td><td>${o.total}</td><td>${o.active}</td><td>${o.stale}</td><td>${o.expired}</td><td>${o.archived}</td><td>${o.removed}</td></tr>`).join('')
    + `</tbody></table>`;
}

function renderOwners() {
  const owners = Object.keys(state.data.summary.byOwner).sort();
  const sel = $('filter-owner');
  const cur = sel.value;
  sel.innerHTML = '<option value="">All owners</option>' + owners.map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)} (${state.data.summary.byOwner[o]})</option>`).join('');
  sel.value = cur;
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function filtered() {
  const q = state.search.toLowerCase();
  let rows = state.data.flags.filter(e => {
    if (state.owner && e.flag.owner !== state.owner) return false;
    if (state.state && e.state !== state.state) return false;
    if (q && !(e.flag.name.toLowerCase().includes(q) || e.flag.owner.toLowerCase().includes(q))) return false;
    return true;
  });
  const rank = { expired: 0, stale: 1, active: 2, archived: 3, removed: 4 };
  rows.sort((a, b) => {
    if (state.sort === 'staleness') return (rank[a.state] - rank[b.state]) || (b.ageDays - a.ageDays);
    if (state.sort === 'age') return b.ageDays - a.ageDays;
    if (state.sort === 'expiry') return (a.daysToExpiry ?? Infinity) - (b.daysToExpiry ?? Infinity);
    if (state.sort === 'name') return a.flag.name.localeCompare(b.flag.name);
    if (state.sort === 'owner') return a.flag.owner.localeCompare(b.flag.owner) || a.flag.name.localeCompare(b.flag.name);
    return 0;
  });
  return rows;
}

function render() {
  const rows = filtered();
  $('empty').hidden = rows.length > 0;
  $('rows').innerHTML = rows.map(e => {
    const f = e.flag;
    const dte = e.daysToExpiry === null ? '—' : (e.daysToExpiry < 0 ? `${-e.daysToExpiry}d overdue` : `${e.daysToExpiry}d`);
    const action = f.status === 'archived' || f.status === 'removed'
      ? `<button class="ghost" data-act="restore" data-name="${escapeHtml(f.name)}">Restore</button>`
      : `<button data-act="archive" data-name="${escapeHtml(f.name)}">Mark for removal</button>`;
    return `<tr>
      <td class="mono">${escapeHtml(f.name)}${f.reason ? `<div class="reason">${escapeHtml(f.reason)}</div>` : ''}</td>
      <td>${escapeHtml(f.owner)}</td>
      <td><span class="badge ${e.state}">${e.state}</span></td>
      <td class="mono">${escapeHtml(f.createdAt)}</td>
      <td class="mono">${escapeHtml(f.expiresAt ?? '—')}</td>
      <td class="mono">${e.ageDays}d</td>
      <td>${action}</td>
    </tr>`;
  }).join('');
}

async function act(name, action) {
  if (action === 'archive') {
    const reason = prompt(`Reason for removing "${name}"?`, 'cleanup');
    if (reason === null) return;
    await fetch(`/api/flags/${encodeURIComponent(name)}/archive`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
  } else {
    await fetch(`/api/flags/${encodeURIComponent(name)}/restore`, { method: 'POST' });
  }
  await load();
}

$('rows').addEventListener('click', (ev) => {
  const btn = ev.target.closest('button[data-act]');
  if (!btn) return;
  act(btn.dataset.name, btn.dataset.act);
});
$('search').addEventListener('input', (e) => { state.search = e.target.value; render(); });
$('filter-owner').addEventListener('change', (e) => { state.owner = e.target.value; render(); });
$('filter-state').addEventListener('change', (e) => { state.state = e.target.value; render(); });
$('sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });

load();
setInterval(load, 30000);
