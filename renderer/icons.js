// Icons from Lucide (https://lucide.dev), ISC license.
// Fills every [data-icon] element and swaps key symbols inside <kbd> for icons.
(() => {
  const ICONS = {
    'search': '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
    'sliders-horizontal': '<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>',
    'ellipsis': '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    'x': '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'play': '<path fill="currentColor" d="M7 4v16l13-8z"/>',
    'pause': '<path stroke-width="4" d="M8 5v14"/><path stroke-width="4" d="M16 5v14"/>',
    'plus': '<path d="M5 12h14"/><path d="M12 5v14"/>',
    'command': '<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3"/>',
    'option': '<path d="M3 3h6l6 18h6"/><path d="M14 3h7"/>',
    'arrow-big-up': '',
    'chevron-up': '<path d="m18 15-6-6-6 6"/>',
    'corner-down-left': '<path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/>',
    'arrow-up': '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    'arrow-down': '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  };
  const KEYS = {
    '⌘': 'command', '⌃': 'chevron-up', '⌥': 'option', '⇧': 'arrow-big-up',
    '↵': 'corner-down-left', '↑': 'arrow-up', '↓': 'arrow-down'
  };
  const svg = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = svg(el.dataset.icon); });
  document.querySelectorAll('kbd').forEach(el => {
    if (![...el.textContent].some(char => KEYS[char])) return;
    el.innerHTML = [...el.textContent].map(char => KEYS[char] ? svg(KEYS[char]) : char).join('');
  });
})();
