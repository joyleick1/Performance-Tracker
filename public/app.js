/* PIP Tracker — dashboard app */

let currentRole = null;
let allPips = [];
let deleteTargetId = null;

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  const session = await apiFetch('/api/session');
  if (!session.role) {
    window.location.href = '/';
    return;
  }
  currentRole = session.role;

  // Role badge
  const badge = document.getElementById('rolebadge');
  badge.textContent = currentRole === 'editor' ? 'Editor' : 'Viewer';
  badge.className = `role-badge ${currentRole}`;

  // Show editor-only UI
  if (currentRole === 'editor') {
    document.getElementById('addPipBtn').classList.remove('hidden');
    document.getElementById('actionsHeader').classList.remove('hidden');
    document.getElementById('headcountSection').classList.remove('hidden');
    await loadHeadcount();
  }

  await Promise.all([loadStats(), loadPips()]);
  attachListeners();
}

// ── API helpers ────────────────────────────────────────────────────────────────

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  if (res.status === 401) { window.location.href = '/'; return {}; }
  return res.json();
}

// ── Stats ──────────────────────────────────────────────────────────────────────

async function loadStats() {
  const data = await apiFetch('/api/stats');
  document.getElementById('statActive').textContent = data.activePips ?? 0;
  document.getElementById('statTotal').textContent = data.totalHeadcount ?? 0;

  const pct = data.totalHeadcount > 0
    ? ((data.activePips / data.totalHeadcount) * 100).toFixed(1) + '%'
    : '—';
  document.getElementById('statPct').textContent = pct;

  const completed = (data.statusCounts || []).find(s => s.status === 'Completed');
  document.getElementById('statCompleted').textContent = completed ? completed.count : 0;
}

// ── Headcount ──────────────────────────────────────────────────────────────────

async function loadHeadcount() {
  const rows = await apiFetch('/api/headcount');
  const container = document.getElementById('headcountCards');
  container.innerHTML = '';
  rows.forEach(row => {
    const card = document.createElement('div');
    card.className = 'headcount-card';
    card.innerHTML = `
      <label for="hc_${row.bpo}">${row.bpo} Headcount</label>
      <input type="number" id="hc_${row.bpo}" value="${row.total}" min="0" max="9999" />
      <button class="btn btn-primary headcount-save" data-bpo="${row.bpo}">Save</button>
    `;
    container.appendChild(card);
  });

  container.querySelectorAll('[data-bpo]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const bpo = btn.dataset.bpo;
      const input = document.getElementById(`hc_${bpo}`);
      const total = parseInt(input.value, 10);
      btn.disabled = true;
      btn.textContent = 'Saving…';
      await apiFetch(`/api/headcount/${encodeURIComponent(bpo)}`, {
        method: 'PUT',
        body: JSON.stringify({ total })
      });
      btn.textContent = 'Saved!';
      setTimeout(() => { btn.disabled = false; btn.textContent = 'Save'; }, 1500);
      loadStats();
    });
  });
}

// ── PIPs ───────────────────────────────────────────────────────────────────────

async function loadPips() {
  allPips = await apiFetch('/api/pips');
  renderTable();
}

function renderTable() {
  const bpoFilter = document.getElementById('filterBpo').value;
  const statusFilter = document.getElementById('filterStatus').value;
  const searchFilter = document.getElementById('filterSearch').value.toLowerCase().trim();

  const filtered = allPips.filter(p => {
    if (bpoFilter && p.bpo !== bpoFilter) return false;
    if (statusFilter && p.status !== statusFilter) return false;
    if (searchFilter && !p.name.toLowerCase().includes(searchFilter)) return false;
    return true;
  });

  const tbody = document.getElementById('pipBody');
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="table-empty">No PIPs found matching your filters.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(p => `
    <tr data-id="${p.id}">
      <td class="agent-name">${esc(p.name)}</td>
      <td>${esc(p.bpo)}</td>
      <td class="date-cell">${formatDate(p.start_date)}</td>
      <td class="date-cell">${formatDate(p.end_date)}</td>
      <td><span class="badge badge-${esc(p.status)}">${esc(p.status)}</span></td>
      <td class="text-cell">${esc(p.expected_outcome)}</td>
      <td class="text-cell">${esc(p.reason)}</td>
      ${currentRole === 'editor' ? `
      <td>
        <div class="action-cell">
          <button class="btn btn-ghost btn-icon edit-btn" data-id="${p.id}">Edit</button>
          <button class="btn btn-danger btn-icon delete-btn" data-id="${p.id}" data-name="${esc(p.name)}">Delete</button>
        </div>
      </td>` : '<td></td>'}
    </tr>
  `).join('');

  // Attach row action listeners
  tbody.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', () => openEditModal(parseInt(btn.dataset.id)));
  });
  tbody.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', () => openDeleteModal(parseInt(btn.dataset.id), btn.dataset.name));
  });
}

// ── Modal: Add/Edit ────────────────────────────────────────────────────────────

function openAddModal() {
  document.getElementById('modalTitle').textContent = 'Add PIP';
  document.getElementById('pipForm').reset();
  document.getElementById('pipId').value = '';
  document.getElementById('formError').classList.add('hidden');
  document.getElementById('pipModal').classList.remove('hidden');
  document.getElementById('pipName').focus();
}

function openEditModal(id) {
  const pip = allPips.find(p => p.id === id);
  if (!pip) return;
  document.getElementById('modalTitle').textContent = 'Edit PIP';
  document.getElementById('pipId').value = pip.id;
  document.getElementById('pipName').value = pip.name;
  document.getElementById('pipBpo').value = pip.bpo;
  document.getElementById('pipStart').value = pip.start_date;
  document.getElementById('pipEnd').value = pip.end_date;
  document.getElementById('pipStatus').value = pip.status;
  document.getElementById('pipOutcome').value = pip.expected_outcome;
  document.getElementById('pipReason').value = pip.reason;
  document.getElementById('formError').classList.add('hidden');
  document.getElementById('pipModal').classList.remove('hidden');
  document.getElementById('pipName').focus();
}

function closeModal() {
  document.getElementById('pipModal').classList.add('hidden');
}

async function savePip(e) {
  e.preventDefault();
  const id = document.getElementById('pipId').value;
  const errEl = document.getElementById('formError');
  errEl.classList.add('hidden');

  const payload = {
    name: document.getElementById('pipName').value.trim(),
    bpo: document.getElementById('pipBpo').value,
    start_date: document.getElementById('pipStart').value,
    end_date: document.getElementById('pipEnd').value,
    status: document.getElementById('pipStatus').value,
    expected_outcome: document.getElementById('pipOutcome').value.trim(),
    reason: document.getElementById('pipReason').value.trim()
  };

  const saveBtn = document.getElementById('saveBtn');
  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving…';

  const res = await fetch(id ? `/api/pips/${id}` : '/api/pips', {
    method: id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  saveBtn.disabled = false;
  saveBtn.textContent = 'Save PIP';

  if (!res.ok) {
    errEl.textContent = data.error || 'Failed to save PIP.';
    errEl.classList.remove('hidden');
    return;
  }

  closeModal();
  await Promise.all([loadPips(), loadStats()]);
}

// ── Modal: Delete ──────────────────────────────────────────────────────────────

function openDeleteModal(id, name) {
  deleteTargetId = id;
  document.getElementById('deleteName').textContent = name;
  document.getElementById('deleteModal').classList.remove('hidden');
}

function closeDeleteModal() {
  deleteTargetId = null;
  document.getElementById('deleteModal').classList.add('hidden');
}

async function confirmDelete() {
  if (!deleteTargetId) return;
  const btn = document.getElementById('deleteConfirmBtn');
  btn.disabled = true;
  btn.textContent = 'Deleting…';

  await apiFetch(`/api/pips/${deleteTargetId}`, { method: 'DELETE' });

  btn.disabled = false;
  btn.textContent = 'Delete';
  closeDeleteModal();
  await Promise.all([loadPips(), loadStats()]);
}

// ── Listeners ──────────────────────────────────────────────────────────────────

function attachListeners() {
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await apiFetch('/api/logout', { method: 'POST' });
    window.location.href = '/';
  });

  document.getElementById('addPipBtn').addEventListener('click', openAddModal);
  document.getElementById('modalClose').addEventListener('click', closeModal);
  document.getElementById('cancelBtn').addEventListener('click', closeModal);
  document.getElementById('pipForm').addEventListener('submit', savePip);

  document.getElementById('deleteClose').addEventListener('click', closeDeleteModal);
  document.getElementById('deleteCancelBtn').addEventListener('click', closeDeleteModal);
  document.getElementById('deleteConfirmBtn').addEventListener('click', confirmDelete);

  // Close modals on overlay click
  document.getElementById('pipModal').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.getElementById('deleteModal').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeDeleteModal();
  });

  // Filters
  ['filterBpo', 'filterStatus', 'filterSearch'].forEach(id => {
    document.getElementById(id).addEventListener('input', renderTable);
    document.getElementById(id).addEventListener('change', renderTable);
  });
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[parseInt(m,10)-1]} ${parseInt(d,10)}, ${y}`;
}

// ── Start ─────────────────────────────────────────────────────────────────────
init();
