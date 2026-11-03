import { createRoot } from 'react-dom/client';
import './styles.css';
import { StoreProvider, QS } from './store';
import { NavProvider } from './nav/nav';
import { load } from './lib/storage';
import App from './App';

// ?tela= abre qualquer tela direto (revisão de design). Sem ele, o app decide pelo estado salvo.
const ENTRADA = ['splash', 'welcome', 'auth', 'auth-email', 'forgot', 'consent', 'who', 'new-profile', 'anamnese', 'install', 'perm-notif', 'generating', 'plan-ready'];
const PUSHED = {
  workout: ['treinos', [{ name: 'workout', params: { id: 'A' } }]],
  'edit-workout': ['treinos', [{ name: 'workout', params: { id: 'A' } }, { name: 'edit-workout', params: { id: 'A' } }]],
  'edit-plan': ['treinos', [{ name: 'edit-plan' }]],
  library: ['treinos', [{ name: 'library' }]],
  exercise: ['treinos', [{ name: 'library' }, { name: 'exercise', params: { id: 'supino-reto' } }]],
  history: ['progresso', [{ name: 'history' }]],
  session: ['progresso', [{ name: 'history' }, { name: 'session', params: { id: 's3' } }]],
  records: ['progresso', [{ name: 'records' }]],
  'meal-add': ['alimentacao', [{ name: 'meal-add', params: { slot: 'Jantar' } }]],
  'meal-week': ['alimentacao', [{ name: 'meal-week' }]],
};
const CONTA = ['perfil', 'family', 'invite', 'edit-profile', 'appearance', 'notifications', 'units', 'install-app', 'data-export', 'help', 'legal', 'about', 'account', 'delete-account', 'add-profile'];
const SHEET_OVER_EXEC = ['swap', 'rest', 'coach', 'pain'];

let e = 0;
const mk = (name, params = {}) => ({ key: `qs-${name}-${++e}`, name, params });

function initialNav() {
  const t = QS.tela;
  const saved = load();
  if (!t) return saved?.onboarded ? { root: 'app' } : { root: 'entrada', entrada: ['splash'] };
  if (ENTRADA.includes(t)) return { root: 'entrada', entrada: t === 'anamnese' ? [{ name: 'anamnese', params: { step: +(new URLSearchParams(location.search).get('passo') || 0) } }] : [t] };
  if (['hoje', 'treinos', 'alimentacao', 'progresso'].includes(t)) return { root: 'app', tab: t };
  if (PUSHED[t]) {
    const [tab, rest] = PUSHED[t];
    return { root: 'app', tab, stacks: { [tab]: [mk(tab), ...rest.map((r) => mk(r.name, r.params))] } };
  }
  if (CONTA.includes(t)) {
    const params = t === 'edit-profile' ? { id: 'bruna' } : t === 'legal' ? { doc: 'termos' } : {};
    return { root: 'app', covers: [{ name: 'conta' }], stacks: { conta: t === 'perfil' ? [mk('perfil')] : [mk('perfil'), mk(t, params)] } };
  }
  if (t === 'exec') return { root: 'app', covers: [{ name: 'exec' }] };
  if (t === 'finish') return { root: 'app', covers: [{ name: 'finish' }] };
  if (t === 'paywall') return { root: 'app', covers: [{ name: 'paywall' }] };
  if (SHEET_OVER_EXEC.includes(t)) return { root: 'app', covers: [{ name: 'exec' }], sheets: [{ name: t }] };
  return { root: 'app' };
}

// trocar o #tela recarrega na tela pedida (prévia compartilhável)
addEventListener('hashchange', () => location.reload());

createRoot(document.getElementById('root')).render(
  <StoreProvider>
    <NavProvider initial={initialNav()}>
      <App />
    </NavProvider>
  </StoreProvider>
);

// Tira o atraso do :active no iOS Safari
document.addEventListener('touchstart', () => {}, { passive: true });
