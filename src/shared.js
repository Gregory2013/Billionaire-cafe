export const STORAGE_KEY = 'billionaire-loyalty-v3';
export const SESSION_KEY = 'billionaire-loyalty-session-v3';
export const STAMPS_REQUIRED = 9;
const environment = import.meta.env || {};
export const ADMIN_API_BASE = environment.VITE_ADMIN_API_BASE || '/api';
export const ADMIN_PAGE_PATH = environment.VITE_ADMIN_PAGE_PATH || './admin.html';

const iconPaths = {
  crown: '<path d="M3 7.5 7.5 11 12 4l4.5 7L21 7.5 18.5 19h-13L3 7.5Z"/><path d="M5.5 15.5h13"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M5 12v9h14v-9M12 8H7.5A2.5 2.5 0 1 1 10 5.5L12 8ZM12 8h4.5A2.5 2.5 0 1 0 14 5.5L12 8Z"/>',
  coffee: '<path d="M4 8h13v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8ZM17 9h1a3 3 0 0 1 0 6h-1M7 3v2M11 2v3M15 3v2"/>',
  restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'
};

function createDefaultState() {
  return {
    users: [],
    members: [
      { id: 'm2', name: 'Rico Santoso', username: 'rico.s', initials: 'RS', points: 6, joined: 'Jan 8, 2026', color: '#cbdccf' },
      { id: 'm3', name: 'Maya Kusuma', username: 'maya.k', initials: 'MK', points: 3, joined: 'Jun 21, 2026', color: '#ddd3e8' },
      { id: 'm4', name: 'Daniel Halim', username: 'daniel.h', initials: 'DH', points: 6, joined: 'Feb 14, 2026', color: '#ecd7ce' },
      { id: 'm5', name: 'Sofia Wijaya', username: 'sofia.w', initials: 'SW', points: 1, joined: 'Sep 3, 2026', color: '#d9e2ea' }
    ],
    selectedMemberId: 'm2'
  };
}

function loadState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const loaded = stored ? { ...createDefaultState(), ...JSON.parse(stored) } : createDefaultState();
    loaded.users = loaded.users.filter(user => user.role === 'customer' && user.id !== 'customer-1' && user.email.toLowerCase() !== 'alex@example.com');
    loaded.members = loaded.members.filter(member => member.id !== 'm1');
    if (!loaded.members.some(member => member.id === loaded.selectedMemberId)) loaded.selectedMemberId = loaded.members[0]?.id || null;
    return loaded;
  } catch {
    return createDefaultState();
  }
}

export let state = loadState();

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.coffee}</svg>`;
}

export function hydrateIcons(root = document) {
  $$('[data-icon]', root).forEach(element => { element.innerHTML = icon(element.dataset.icon); });
}

export function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
}

export function initials(name) {
  return name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

export function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    return;
  }
}

export function memberById(id) {
  return state.members.find(member => member.id === id);
}

export function stampGrid(points) {
  return Array.from({ length: STAMPS_REQUIRED }, (_, index) => `<span class="stamp ${index < Math.min(points, STAMPS_REQUIRED) ? 'filled' : ''}" aria-label="Stempel kopi ${index + 1} ${index < Math.min(points, STAMPS_REQUIRED) ? 'terkumpul' : 'kosong'}">${icon('coffee')}</span>`).join('');
}

export function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `<span class="toast-icon">${icon('check')}</span><span>${escapeHTML(message)}</span>`;
  $('#toastRegion').append(toast);
  window.setTimeout(() => {
    toast.classList.add('removing');
    window.setTimeout(() => toast.remove(), 250);
  }, 3200);
}
