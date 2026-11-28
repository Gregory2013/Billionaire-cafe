import { $, $$, icon, hydrateIcons, escapeHTML, initials, stampGrid, state, saveState, memberById, showToast, SESSION_KEY, ADMIN_API_BASE, ADMIN_PAGE_PATH } from './shared.js';

const ADMIN_EMAIL = 'Evans.siagian67@gmail.com';
const isGitHubPages = window.location.hostname.endsWith('github.io');
let currentUser = loadCurrentUser();
let authRole = 'customer';
let authMode = 'signin';

async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function loadCurrentUser() {
  try {
    const userId = sessionStorage.getItem(SESSION_KEY);
    const user = userId ? state.users.find(item => item.id === userId) || null : null;
    if (userId && !user) sessionStorage.removeItem(SESSION_KEY);
    return user;
  } catch {
    return null;
  }
}

function setSession(user) {
  currentUser = user;
  sessionStorage.setItem(SESSION_KEY, user.id);
}

function clearSession() {
  currentUser = null;
  sessionStorage.removeItem(SESSION_KEY);
}

function currentMember() {
  return currentUser?.memberId ? memberById(currentUser.memberId) : null;
}

function showSurface(name) {
  $('#authApp').hidden = name !== 'auth';
  $('#customerApp').hidden = name !== 'customer';
}

function renderAuth() {
  $$('#authRoleToggle [data-auth-role]').forEach(button => button.classList.toggle('active', button.dataset.authRole === authRole));
  const registering = authMode === 'register' && authRole === 'customer';
  $('#signinForm').hidden = registering;
  $('#registerForm').hidden = !registering;
  $('#signinEmail').readOnly = authRole === 'admin';
  $('#signinEmail').value = authRole === 'admin' ? ADMIN_EMAIL : '';
  $('#authTitle').textContent = registering ? 'Create your account.' : authRole === 'admin' ? 'Welcome back, admin.' : 'Sign in to your account.';
  $('#authSubtitle').textContent = registering ? 'Join the loyalty program and start collecting coffee stamps.' : authRole === 'admin' ? 'Sign in with the private administrator account.' : 'View your loyalty card and keep every coffee counted.';
  $('#authEyebrow').textContent = authRole === 'admin' ? 'BILLIONAIRE CAFÉ OPERATIONS' : registering ? 'JOIN THE BILLIONAIRE COMMUNITY' : 'WELCOME TO BILLIONAIRE CAFÉ';
  $('#authSwitch').hidden = authRole === 'admin';
  $('#authSwitch span').textContent = registering ? 'Already have an account?' : 'New to Billionaire Café?';
  $('#authModeButton').textContent = registering ? 'Sign in instead' : 'Create an account';
  $('#authFootnote').innerHTML = `${icon('shield')}${authRole === 'admin' ? 'Private server-verified administrator access.' : 'Customer accounts are stored locally in this browser.'}`;
  $('#authError').hidden = true;
}

function showAuth(role = 'customer') {
  if (role === 'admin' && isGitHubPages) {
    window.location.assign(ADMIN_PAGE_PATH);
    return;
  }
  authRole = role;
  authMode = 'signin';
  showSurface('auth');
  renderAuth();
  history.replaceState(null, '', '#signin');
  window.scrollTo({ top: 0 });
}

function renderCustomerActions(member) {
  $('#customerActions').innerHTML = `<span class="customer-points-link">${icon('star')}${member.points} ${member.points === 1 ? 'point' : 'points'}</span><div class="customer-account"><span class="avatar" style="background:${member.color}">${escapeHTML(member.initials)}</span><span class="customer-account-copy"><strong>${escapeHTML(currentUser.name.split(' ')[0])}</strong><small>Loyalty member</small></span></div><button class="customer-signout" id="customerSignOutButton">Sign out</button>`;
}

function renderCustomer() {
  if (currentUser?.role !== 'customer') {
    showAuth('customer');
    return;
  }
  const member = currentMember();
  if (!member) {
    signOut();
    return;
  }
  showSurface('customer');
  renderCustomerActions(member);
  $('#customerName').textContent = member.name;
  $('#customerUsername').textContent = member.username;
  $('#customerMemberSince').textContent = member.joined.split(', ').pop();
  $('#customerTier').textContent = member.points >= 6 ? 'REWARD READY' : 'MEMBER';
  $('#customerStampGrid').innerHTML = stampGrid(member.points);
  $('#customerPointsText').textContent = `${Math.min(member.points, 6)} of 6 stamps`;
  $('#customerCardNumber').textContent = `BC-${member.id.toUpperCase()}`;
  const remaining = Math.max(0, 6 - member.points);
  $('#customerRewardTitle').textContent = remaining ? `${remaining} more ${remaining === 1 ? 'coffee' : 'coffees'} to go` : 'Your free coffee is ready';
  $('#customerRewardCopy').textContent = remaining
    ? `Collect ${remaining} more ${remaining === 1 ? 'coffee stamp' : 'coffee stamps'} and redeem your complimentary Billionaire Coffee at the counter.`
    : 'You have completed your card. Show this screen at the counter to enjoy a complimentary Billionaire Coffee.';
  $('#customerProgress').style.width = `${Math.min(100, (member.points / 6) * 100)}%`;
  history.replaceState(null, '', '#card');
  hydrateIcons($('#customerApp'));
}

async function signInAdmin(email, password) {
  if (isGitHubPages) {
    window.location.assign(ADMIN_PAGE_PATH);
    return;
  }
  let response;
  try {
    response = await fetch(`${ADMIN_API_BASE}/admin/login`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
  } catch {
    $('#authError').textContent = 'Unable to reach the sign-in server. Please try again.';
    $('#authError').hidden = false;
    return;
  }
  if (!response.ok) {
    $('#authError').textContent = 'The email or password is incorrect. Please try again.';
    $('#authError').hidden = false;
    return;
  }
  window.location.assign(ADMIN_PAGE_PATH);
}

async function signIn(form) {
  const data = new FormData(form);
  const email = String(data.get('email') || '').trim().toLowerCase();
  const password = String(data.get('password') || '');
  if (authRole === 'admin') {
    await signInAdmin(email, password);
    return;
  }
  const user = state.users.find(item => item.email.toLowerCase() === email && item.role === 'customer');
  const valid = user && await hashPassword(password, user.salt) === user.hash;
  if (!valid) {
    $('#authError').textContent = 'The email or password is incorrect. Please try again.';
    $('#authError').hidden = false;
    return;
  }
  setSession(user);
  showToast(`Welcome back, ${user.name.split(' ')[0]}.`);
  renderCustomer();
}

async function registerCustomer(form) {
  const data = new FormData(form);
  const name = String(data.get('name') || '').trim();
  const email = String(data.get('email') || '').trim().toLowerCase();
  const password = String(data.get('password') || '');
  const confirm = String(data.get('confirm') || '');
  if (password !== confirm) {
    $('#authError').textContent = 'Your passwords do not match.';
    $('#authError').hidden = false;
    return;
  }
  if (state.users.some(user => user.email.toLowerCase() === email)) {
    $('#authError').textContent = 'An account with this email already exists.';
    $('#authError').hidden = false;
    return;
  }
  const baseUsername = email.split('@')[0].replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'member';
  let username = baseUsername;
  let suffix = 2;
  while (state.members.some(member => member.username === username)) username = `${baseUsername}.${suffix++}`;
  const salt = crypto.randomUUID();
  const member = {
    id: `m-${Date.now()}`,
    name,
    username,
    initials: initials(name),
    points: 0,
    joined: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    color: '#e5c49d'
  };
  const user = { id: `customer-${Date.now()}`, name, email, role: 'customer', memberId: member.id, salt, hash: await hashPassword(password, salt) };
  state.members.unshift(member);
  state.users.push(user);
  state.selectedMemberId = member.id;
  saveState();
  setSession(user);
  form.reset();
  showToast('Your loyalty account is ready.');
  renderCustomer();
}

function signOut() {
  clearSession();
  showAuth('customer');
  showToast('You have been signed out.');
}

function bindEvents() {
  document.addEventListener('click', event => {
    const roleButton = event.target.closest('[data-auth-role]');
    if (roleButton) {
      authRole = roleButton.dataset.authRole;
      authMode = 'signin';
      renderAuth();
    }
    if (event.target.closest('#customerSignOutButton')) signOut();
  });

  $('#authModeButton').addEventListener('click', () => {
    authMode = authMode === 'signin' ? 'register' : 'signin';
    renderAuth();
  });
  $('#authBackButton').addEventListener('click', () => {
    if (currentUser?.role === 'customer') renderCustomer();
    else showAuth('customer');
  });
  $('#signinForm').addEventListener('submit', event => {
    event.preventDefault();
    signIn(event.target);
  });
  $('#registerForm').addEventListener('submit', event => {
    event.preventDefault();
    registerCustomer(event.target);
  });
  window.addEventListener('hashchange', route);
}

function route() {
  const hash = location.hash.slice(1);
  if (hash.startsWith('admin')) {
    showAuth('admin');
    return;
  }
  if (hash === 'signin') {
    showAuth('customer');
    return;
  }
  if (currentUser?.role === 'customer') renderCustomer();
  else showAuth('customer');
}

function initialize() {
  bindEvents();
  hydrateIcons();
  saveState();
  route();
}

initialize();
