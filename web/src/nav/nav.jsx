import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

// Navegação: uma pilha por aba + pilhas de entrada e de conta, covers (tela cheia que
// sobe) e sheets. Saídas animadas passam pelos "handles" que cada componente registra,
// assim o pop sempre parte do valor atual na tela.
const NavCtx = createContext(null);
let uid = 0;
const entry = (name, params = {}) => ({ key: `${name}-${++uid}`, name, params });

export const TABS = ['hoje', 'treinos', 'alimentacao', 'progresso'];
const COVER_STACKS = { conta: 'perfil' };

export function NavProvider({ initial, children }) {
  const [st, setSt] = useState(() => ({
    root: initial.root,
    tab: initial.tab || 'hoje',
    stacks: {
      entrada: (initial.entrada || ['welcome']).map((n) => (typeof n === 'string' ? entry(n) : entry(n.name, n.params))),
      hoje: [entry('hoje')], treinos: [entry('treinos')], alimentacao: [entry('alimentacao')], progresso: [entry('progresso')],
      conta: [entry('perfil')],
      ...(initial.stacks || {}),
    },
    covers: (initial.covers || []).map((c) => entry(c.name, c.params)),
    sheets: (initial.sheets || []).map((c) => entry(c.name, c.params)),
    dialog: null,
  }));
  const stRef = useRef(st); stRef.current = st;
  const handles = useRef({});

  const activeStackId = (s = stRef.current) => {
    const top = s.covers[s.covers.length - 1];
    if (top && COVER_STACKS[top.name]) return top.name;
    return s.root === 'entrada' ? 'entrada' : s.tab;
  };

  const api = useMemo(() => {
    const mut = (fn) => setSt((p) => ({ ...p, ...fn(p) }));
    const removeTop = (id) => mut((p) => ({ stacks: { ...p.stacks, [id]: p.stacks[id].slice(0, -1) } }));
    const self = {
      register: (id, h) => { handles.current[id] = h; return () => { if (handles.current[id] === h) delete handles.current[id]; }; },
      _removeTop: removeTop,
      _removeCover: (key) => mut((p) => ({ covers: p.covers.filter((c) => c.key !== key) })),
      _removeSheet: (key) => mut((p) => ({ sheets: p.sheets.filter((c) => c.key !== key) })),

      push: (name, params) => {
        const id = activeStackId();
        mut((p) => ({ stacks: { ...p.stacks, [id]: [...p.stacks[id], entry(name, params)] } }));
      },
      replace: (name, params) => {
        const id = activeStackId();
        mut((p) => ({ stacks: { ...p.stacks, [id]: [...p.stacks[id].slice(0, -1), entry(name, params)] } }));
      },
      pop: () => {
        const id = activeStackId();
        if (stRef.current.stacks[id].length < 2) return false;
        const h = handles.current['stack:' + id];
        if (h) h.pop(); else removeTop(id);
        return true;
      },
      popToRoot: (id = activeStackId()) => mut((p) => ({ stacks: { ...p.stacks, [id]: p.stacks[id].slice(0, 1) } })),
      setTab: (tab) => {
        const p = stRef.current;
        if (p.tab === tab && p.stacks[tab].length > 1) {
          const h = handles.current['stack:' + tab];
          if (p.stacks[tab].length === 2 && h) h.pop(); else self.popToRoot(tab);
          return;
        }
        if (p.tab === tab) { handles.current['scrolltop:' + tab]?.(); return; }
        mut(() => ({ tab }));
      },
      goApp: (tab = 'hoje') => mut((p) => ({ root: 'app', tab, covers: [], sheets: [], stacks: { ...p.stacks, entrada: [entry('welcome')] } })),
      goEntrada: (first = 'welcome') => mut(() => ({
        root: 'entrada', covers: [], sheets: [], tab: 'hoje',
        stacks: { entrada: [entry(first)], hoje: [entry('hoje')], treinos: [entry('treinos')], alimentacao: [entry('alimentacao')], progresso: [entry('progresso')], conta: [entry('perfil')] },
      })),

      openCover: (name, params) => mut((p) => ({
        covers: [...p.covers, entry(name, params)],
        stacks: COVER_STACKS[name] ? { ...p.stacks, [name]: [entry(COVER_STACKS[name], params)] } : p.stacks,
      })),
      closeCover: () => {
        const top = stRef.current.covers.at(-1);
        if (!top) return;
        const h = handles.current['cover:' + top.key];
        if (h) h.close(); else self._removeCover(top.key);
      },
      openSheet: (name, params) => mut((p) => ({ sheets: [...p.sheets, entry(name, params)] })),
      closeSheet: () => {
        const top = stRef.current.sheets.at(-1);
        if (!top) return;
        const h = handles.current['sheet:' + top.key];
        if (h) h.close(); else self._removeSheet(top.key);
      },

      // Confirmação só para ações destrutivas/irreversíveis.
      confirm: (opts) => new Promise((resolve) => mut(() => ({ dialog: { ...opts, resolve } }))),
      _closeDialog: (v) => { stRef.current.dialog?.resolve(v); mut(() => ({ dialog: null })); },

      // Voltar do sistema (Android) / Esc no navegador
      back: () => {
        const p = stRef.current;
        if (p.dialog) { self._closeDialog(false); return true; }
        if (p.sheets.length) { self.closeSheet(); return true; }
        if (self.pop()) return true;
        if (p.covers.length) {
          const top = p.covers.at(-1);
          if (top.name === 'exec') { handles.current['cover:' + top.key]?.minimize?.(); return true; }
          self.closeCover(); return true;
        }
        if (p.root === 'app' && p.tab !== 'hoje') { mut(() => ({ tab: 'hoje' })); return true; }
        return false;
      },
      state: () => stRef.current,
    };
    return self;
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') api.back(); };
    addEventListener('keydown', onKey);
    // PWA: o botão/gesto voltar do Android (e o voltar do navegador) mexe no histórico.
    // Mantemos uma entrada "guarda": ao voltar, a navegação interna trata e a guarda é recolocada;
    // se não há mais para onde voltar dentro do app, deixamos o sistema sair.
    // No iPhone/iPad isso atrapalha: com uma entrada a mais no histórico, o próprio iOS assume o
    // gesto de arrastar da borda (navegação do sistema, com "foto" da tela anterior, que fica preta
    // por alguns segundos) por cima do nosso gesto. Lá não existe botão voltar, então sem guarda.
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios) {
      // Se ainda houver páginas anteriores no histórico (login com Google/Apple, checkout, abrir pelo
      // link), o iOS usa o arrastar da borda para voltar a elas: recarrega a página anterior e mostra
      // tela preta por segundos. Segurar o toque que começa colado na borda esquerda impede o gesto
      // do sistema; o nosso gesto de voltar continua, porque ele usa eventos de ponteiro.
      const onTouch = (e) => {
        const t = e.touches[0];
        if (!t || e.touches.length !== 1 || t.clientX > 24) return;
        const el = e.target instanceof Element ? e.target : null;
        if (el?.closest('.edge-swipe') || !el?.closest('button, a, input, textarea, select, label, [role="button"], .pressable')) e.preventDefault();
      };
      document.addEventListener('touchstart', onTouch, { passive: false });
      return () => { removeEventListener('keydown', onKey); document.removeEventListener('touchstart', onTouch); };
    }
    history.pushState({ treinoGuard: true }, '');
    const onPop = () => {
      if (api.back()) history.pushState({ treinoGuard: true }, '');
      else history.back();
    };
    addEventListener('popstate', onPop);
    return () => { removeEventListener('keydown', onKey); removeEventListener('popstate', onPop); };
  }, [api]);

  const value = useMemo(() => ({ ...api, st }), [api, st]);
  return <NavCtx.Provider value={value}>{children}</NavCtx.Provider>;
}

export const useNav = () => useContext(NavCtx);

// Contexto por tela: sabe se pode voltar e em qual pilha está.
export const ScreenCtx = createContext({ canBack: false, stackId: null, isTop: true });
export const useScreen = () => useContext(ScreenCtx);

export function useWidth(ref) {
  const [w, setW] = useState(390);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export function useStableCallback(fn) {
  const r = useRef(fn); r.current = fn;
  return useCallback((...a) => r.current(...a), []);
}
