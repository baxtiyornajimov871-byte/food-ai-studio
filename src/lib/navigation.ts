const routeStack: string[] = [];
let initialized = false;
let poppingHistory = false;

function normalizeHash(raw: string): string {
  const hash = raw.startsWith('#') ? raw : `#${raw}`;
  return hash === '#' || hash === '' ? '#/' : hash;
}

export function initNavigationHistory(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  routeStack.push(normalizeHash(window.location.hash || '#/'));

  window.addEventListener('hashchange', () => {
    const current = normalizeHash(window.location.hash || '#/');
    if (poppingHistory) {
      poppingHistory = false;
      return;
    }
    const last = routeStack[routeStack.length - 1];
    if (last !== current) {
      routeStack.push(current);
      if (routeStack.length > 50) {
        routeStack.shift();
      }
    }
  });
}

export function canGoBackInApp(): boolean {
  initNavigationHistory();
  return routeStack.length > 1;
}

export function goBack(fallbackHash = '#/'): void {
  initNavigationHistory();
  const current = normalizeHash(window.location.hash || '#/');

  while (routeStack.length > 0 && routeStack[routeStack.length - 1] === current) {
    routeStack.pop();
  }

  const target = routeStack.length > 0 ? routeStack[routeStack.length - 1] : normalizeHash(fallbackHash);
  if (target === current) {
    window.location.hash = normalizeHash(fallbackHash);
    return;
  }

  poppingHistory = true;
  window.location.hash = target;
}
