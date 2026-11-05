import { useState } from 'react';
import { motion } from 'motion/react';
import { useNav } from '../../nav/nav';
import { useStore, LIVE } from '../../store';
import * as live from '../../api/live';
import { Cover } from '../../ui/Overlay';
import { Btn, Tap } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { haptics } from '../../lib/haptics';
import { SPRING, springOr } from '../../lib/physics';
import { AppIcon } from '../entrada/Inicio';

// Preços de exemplo. Num PWA a cobrança é web (ex.: Stripe, Mercado Pago, Pix recorrente).
const PLANS = [
  { id: 'anual', name: 'Anual', price: 'R$ 149,90/ano', per: 'R$ 12,49 por mês', badge: 'Economize 37%', kind: 'individual' },
  { id: 'familia', name: 'Família anual', price: 'R$ 229,90/ano', per: 'Até 6 perfis · R$ 3,19 por pessoa/mês', kind: 'familia' },
  { id: 'mensal', name: 'Mensal', price: 'R$ 19,90/mês', per: 'Cancele quando quiser', kind: 'individual' },
];
const BENEFITS = [
  ['chat', 'Personal sem limite', 'Pergunte e ajuste o treino quantas vezes quiser'],
  ['users', 'Conta Família', 'Até 6 perfis, cada um com plano e cor própria'],
  ['food', 'Alimentação completa', 'Metas de calorias, macros e resumo semanal'],
  ['chart', 'Histórico completo', 'Toda a evolução, recordes e exportação'],
];

export default function PaywallCover({ entryKey, reason }) {
  const nav = useNav();
  const { act, showToast } = useStore();
  const [plan, setPlan] = useState(reason === 'familia' ? 'familia' : 'anual');
  const [busy, setBusy] = useState(false);
  const sel = PLANS.find((p) => p.id === plan);
  const buy = async (close) => {
    setBusy(true);
    if (LIVE) {
      try {
        const r = await live.post('/billing/checkout', { plan_id: plan });
        if (r.url) { location.href = r.url; return; } // checkout do gateway
        await act.reloadAll(); haptics.success(); close(0); showToast('Premium ativado. 7 dias grátis começam hoje.', { icon: 'star' });
      } catch (e) { setBusy(false); showToast(e?.code === 'billing_not_configured' ? 'Assinatura ainda não disponível.' : 'Não deu certo agora. Tente de novo.', { icon: 'alert' }); }
      return;
    }
    setTimeout(() => { act.set({ premium: sel.kind }); haptics.success(); close(0); showToast('Premium ativado. 7 dias grátis começam hoje.', { icon: 'star' }); }, 1100);
  };
  return (
    <Cover entryKey={entryKey}>
      {({ close, grab }) => (
        <div className="screen">
          <div className="glow-bg" />
          <div {...grab} style={{ ...grab.style, position: 'absolute', top: 0, left: 0, right: 0, height: 'calc(var(--sat) + 3rem)', zIndex: 40 }} />
          <Tap className="close-btn" style={{ position: 'absolute', top: 'calc(var(--sat) + .5rem)', right: '1rem', zIndex: 41 }} onClick={() => close(0)} aria-label="Fechar"><Icon name="x" size={16} stroke={2.4} /></Tap>
          <div className="scroll">
            <div style={{ height: 'calc(var(--sat-in) + 2.5rem)' }} />
            <div className="col center gap-m pad">
              <motion.div initial={{ scale: 0.7, rotate: -8, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={springOr({ type: 'spring', bounce: 0.35, duration: 0.6 })}><AppIcon size={76} /></motion.div>
              <h1 className="t-hero" style={{ margin: 0, textAlign: 'center' }}>{reason === 'familia' ? 'Treinem juntos' : 'Treinaê Premium'}</h1>
              <p className="t-sub" style={{ margin: 0, textAlign: 'center' }}>{reason === 'familia' ? 'O plano gratuito tem até 2 perfis. Com o Família, até 6.' : '7 dias grátis. Cancele quando quiser.'}</p>
            </div>
            <div className="section col gap-m" style={{ marginTop: '1.5rem' }}>
              {BENEFITS.map(([i, t, d], k) => (
                <motion.div key={t} className="row" style={{ alignItems: 'flex-start' }} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...springOr(SPRING.default), delay: 0.1 + k * 0.05 }}>
                  <span className="ri" style={{ width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--acc-soft)', color: 'var(--acc-text)', flex: 'none' }}><Icon name={i} size={19} /></span>
                  <span className="col" style={{ gap: 2 }}><span className="t-h3">{t}</span><span className="t-cap">{d}</span></span>
                </motion.div>
              ))}
            </div>
            <div className="section col gap-s" role="radiogroup" aria-label="Planos">
              {PLANS.map((p) => (
                <Tap key={p.id} className={`plan-card ${plan === p.id ? 'on' : ''}`} role="radio" aria-checked={plan === p.id} onClick={() => { haptics.tap(); setPlan(p.id); }}>
                  {p.badge && <span className="plan-badge">{p.badge}</span>}
                  <span className={`check ${plan === p.id ? 'on' : ''}`}>{plan === p.id && <Icon name="check" size={14} stroke={3} />}</span>
                  <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{p.name}</span><span className="t-cap">{p.per}</span></span>
                  <span className="t-h3 tnum" style={{ fontSize: '.9375rem' }}>{p.price}</span>
                </Tap>
              ))}
            </div>
            <div className="section">
              <p className="legal">7 dias grátis, depois {sel.price}. A assinatura renova automaticamente e pode ser cancelada a qualquer momento em Perfil › Assinatura, até 24 horas antes da renovação. <button onClick={() => nav.openCover('legal-doc', { doc: 'termos' })}>Termos</button> · <button onClick={() => nav.openCover('legal-doc', { doc: 'privacidade' })}>Privacidade</button></p>
            </div>
            <div className="footer-space two" />
          </div>
          <div className="footer-bar">
            <Btn full onClick={() => buy(close)} disabled={busy}>{busy ? 'Confirmando…' : 'Começar 7 dias grátis'}</Btn>
            <Tap className="btn btn-ghost sm" style={{ alignSelf: 'center' }} onClick={() => { setBusy(true); setTimeout(() => { setBusy(false); showToast('Nenhuma compra anterior encontrada', { icon: 'info' }); }, 900); }}>Restaurar compras</Tap>
          </div>
        </div>
      )}
    </Cover>
  );
}
