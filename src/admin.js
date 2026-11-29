import { $, icon, hydrateIcons, escapeHTML, initials, stampGrid, state, saveState, memberById, showToast, ADMIN_API_BASE, STAMPS_REQUIRED } from './shared.js';

const isGitHubPages = window.location.hostname.endsWith('github.io');
let currentUser = null;

function renderMemberList() {
  const query = $('#memberSearch').value.trim().toLowerCase();
  const members = state.members.filter(member => `${member.name} ${member.username}`.toLowerCase().includes(query));
  $('#memberCount').textContent = `${state.members.length} ${state.members.length === 1 ? 'customer' : 'customers'}`;
  if (!members.length) {
    $('#memberList').innerHTML = '<div class="search-empty">No customers match your search.</div>';
    return;
  }
  $('#memberList').innerHTML = members.map(member => `<button class="member-list-item ${member.id === state.selectedMemberId ? 'active' : ''}" data-select-member="${member.id}"><span class="avatar" style="background:${member.color}">${escapeHTML(member.initials)}</span><span class="member-list-info"><strong>${escapeHTML(member.name)}</strong><small>@${escapeHTML(member.username)}</small></span><span class="member-points-pill">${icon('star')}${member.points}</span></button>`).join('');
}

function renderMemberDetail() {
  const member = memberById(state.selectedMemberId) || state.members[0];
  if (!member) {
    $('#memberDetail').innerHTML = '<article class="card empty-detail">No customer accounts yet.</article>';
    return;
  }
  const remaining = Math.max(0, STAMPS_REQUIRED - member.points);
  $('#memberDetail').innerHTML = `<article class="card member-detail"><div class="member-detail-header"><span class="member-large-avatar" style="background:${member.color}">${escapeHTML(member.initials)}</span><div class="member-identity"><h2>${escapeHTML(member.name)}</h2><p>@${escapeHTML(member.username)} · Joined ${escapeHTML(member.joined)}</p></div><span class="${member.points >= STAMPS_REQUIRED ? 'reward-ready-badge' : 'tier-badge'}">${icon(member.points >= STAMPS_REQUIRED ? 'gift' : 'star')}${member.points >= STAMPS_REQUIRED ? 'REWARD READY' : 'LOYALTY MEMBER'}</span></div><div class="member-detail-body"><div class="points-overview"><div class="points-copy"><p class="eyebrow">CURRENT LOYALTY BALANCE</p><h3>${remaining ? `${remaining} ${remaining === 1 ? 'stamp' : 'stamps'} until a free coffee.` : 'A complimentary coffee is ready.'}</h3><p>${remaining ? `Add one point for each Billionaire Coffee purchased. ${STAMPS_REQUIRED} stamps complete the card.` : `This customer has completed the ${STAMPS_REQUIRED}-stamp loyalty card.`}</p></div><div class="points-number"><strong>${member.points}</strong><span>${member.points === 1 ? 'POINT' : 'POINTS'}</span></div></div><div class="admin-stamp-grid" aria-label="Customer coffee stamps">${stampGrid(member.points)}</div><div class="member-meta"><div class="meta-item"><span>Username</span><strong>@${escapeHTML(member.username)}</strong></div><div class="meta-item"><span>Member since</span><strong>${escapeHTML(member.joined)}</strong></div><div class="meta-item"><span>Card number</span><strong>BC-${escapeHTML(member.id.toUpperCase())}</strong></div></div><div class="add-point-panel"><div class="add-point-copy"><strong>Manage loyalty card</strong><span>Add a coffee stamp or restart this card from zero.</span></div><div class="loyalty-actions"><button class="button button-primary" data-add-point="${member.id}">${icon('plus')}Add 1 point</button><button class="button button-danger" data-restart-card="${member.id}" ${member.points === 0 ? 'disabled' : ''}>${icon('restart')}Restart card</button></div></div></div></article>`;
}

function renderAdmin() {
  renderMemberList();
  renderMemberDetail();
  hydrateIcons($('#adminApp'));
}

function addPoint(memberId) {
  const member = memberById(memberId);
  if (!member) return;
  member.points += 1;
  state.selectedMemberId = member.id;
  saveState();
  renderAdmin();
  showToast(`${member.name} now has ${member.points} ${member.points === 1 ? 'point' : 'points'}.`);
}

function restartCard(memberId) {
  const member = memberById(memberId);
  if (!member || member.points === 0) return;
  if (!window.confirm(`Restart ${member.name}’s loyalty card? This will reset all ${member.points} ${member.points === 1 ? 'point' : 'points'} to zero.`)) return;
  member.points = 0;
  state.selectedMemberId = member.id;
  saveState();
  renderAdmin();
  showToast(`${member.name}’s loyalty card has been restarted.`);
}

async function signOut() {
  if (isGitHubPages) {
    window.location.assign('./#card');
    return;
  }
  try {
    await fetch(`${ADMIN_API_BASE}/admin/logout`, { method: 'POST', credentials: 'same-origin' });
  } finally {
    window.location.assign('/#admin');
  }
}

function bindEvents() {
  document.addEventListener('click', event => {
    const memberButton = event.target.closest('[data-select-member]');
    if (memberButton) {
      state.selectedMemberId = memberButton.dataset.selectMember;
      saveState();
      renderAdmin();
    }
    const addPointButton = event.target.closest('[data-add-point]');
    if (addPointButton) addPoint(addPointButton.dataset.addPoint);
    const restartButton = event.target.closest('[data-restart-card]');
    if (restartButton) restartCard(restartButton.dataset.restartCard);
  });
  $('#adminSignOutButton').addEventListener('click', signOut);
  $('#memberSearch').addEventListener('input', renderMemberList);
}

async function initialize() {
  if (isGitHubPages) {
    currentUser = { name: 'Local Administrator' };
    $('#adminName').textContent = currentUser.name;
    $('#adminAvatar').textContent = 'LA';
    $('#localAdminNotice').hidden = false;
    $('#adminSignOutButton span:last-child').textContent = 'Back to site';
    $('#adminSignOutButton').setAttribute('aria-label', 'Back to site');
  } else {
    let response;
    try {
      response = await fetch(`${ADMIN_API_BASE}/admin/session`, { credentials: 'same-origin', cache: 'no-store' });
    } catch {
      window.location.replace('/#admin');
      return;
    }
    if (!response.ok) {
      window.location.replace('/#admin');
      return;
    }
    const data = await response.json();
    currentUser = data.user;
    $('#adminName').textContent = currentUser.name;
    $('#adminAvatar').textContent = initials(currentUser.name);
  }
  bindEvents();
  hydrateIcons();
  saveState();
  renderAdmin();
  $('#adminApp').hidden = false;
}

initialize();
