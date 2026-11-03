// Paletas pré-definidas. Cada perfil da família escolhe a sua e ela é aplicada
// assim que a pessoa troca de perfil.
//
// accent     → cor de ação principal e progresso (fundo de botão, anéis, barras)
// ink        → texto/ícone sobre o accent (contraste garantido)
// textDark   → accent usado como TEXTO no modo escuro
// textLight  → accent usado como TEXTO no modo claro (mais escuro, para passar contraste AA)
// glow       → brilho de fundo sutil nas telas de destaque
export const PALETTES = [
  { id: 'lima',     name: 'Lima',     accent: '#C8F031', ink: '#0B0D02', textDark: '#D4F55A', textLight: '#4F6B00', glow: 'rgba(200,240,49,.16)' },
  { id: 'brasa',    name: 'Brasa',    accent: '#FF7A2F', ink: '#1A0800', textDark: '#FF9459', textLight: '#B3420A', glow: 'rgba(255,122,47,.16)' },
  { id: 'oceano',   name: 'Oceano',   accent: '#4CC4FF', ink: '#001826', textDark: '#7AD3FF', textLight: '#0268A3', glow: 'rgba(76,196,255,.15)' },
  { id: 'menta',    name: 'Menta',    accent: '#3DE6AE', ink: '#00170F', textDark: '#6CEDC2', textLight: '#05785A', glow: 'rgba(61,230,174,.14)' },
  { id: 'orquidea', name: 'Orquídea', accent: '#FF6FB5', ink: '#24000F', textDark: '#FF94C7', textLight: '#B2165F', glow: 'rgba(255,111,181,.15)' },
  { id: 'ametista', name: 'Ametista', accent: '#A98BFF', ink: '#0F0430', textDark: '#BEA8FF', textLight: '#5B34D6', glow: 'rgba(169,139,255,.16)' },
  { id: 'sol',      name: 'Sol',      accent: '#FFCB3D', ink: '#1C1300', textDark: '#FFD666', textLight: '#8A5F00', glow: 'rgba(255,203,61,.15)' },
];

export const paletteById = (id) => PALETTES.find((p) => p.id === id) || PALETTES[0];

// Aplica a paleta e o modo como variáveis CSS no <html>.
// A troca é animada pelo CSS (transição curta de cor), sem saltos de brilho.
export function applyTheme({ paletteId, mode }) {
  const p = paletteById(paletteId);
  const root = document.documentElement;
  const resolved =
    mode === 'auto'
      ? (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
      : mode;
  root.dataset.mode = resolved;
  root.style.setProperty('--acc', p.accent);
  root.style.setProperty('--acc-ink', p.ink);
  root.style.setProperty('--acc-text', resolved === 'light' ? p.textLight : p.textDark);
  root.style.setProperty('--acc-glow', p.glow);
  root.style.setProperty('--acc-soft', hexA(p.accent, resolved === 'light' ? 0.16 : 0.14));
  root.style.setProperty('--acc-line', hexA(p.accent, 0.38));
  root.style.setProperty('--acc-faint', hexA(p.accent, resolved === 'light' ? 0.10 : 0.07));
  root.style.setProperty('--acc-shadow', hexA(p.accent, resolved === 'light' ? 0.30 : 0.22));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'light' ? '#F1F2F4' : '#0A0C0D');
}

export function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
