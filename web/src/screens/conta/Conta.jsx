import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useNav } from '../../nav/nav';
import Stack from '../../nav/Stack';
import { useStore, LIVE } from '../../store';
import * as live from '../../api/live';
import { useRemote, invalidate } from '../../api/remote';
import { subscribePush } from '../../api/push';
import { Cover } from '../../ui/Overlay';
import { Screen, Btn, Tap, Avatar, Row, Toggle, Seg, Stepper, Chip, Empty } from '../../ui/kit';
import PalettePicker from '../../ui/PalettePicker';
import Icon from '../../ui/Icon';
import { paletteById } from '../../lib/palettes';
import { haptics } from '../../lib/haptics';
import { SPRING, springOr } from '../../lib/physics';
import { SCREENS } from '../registry';
import { AppIcon } from '../entrada/Inicio';
import Logo from '../../ui/Logo';
import { isStandalone, notifPermission, askNotifications, platform } from '../../lib/pwa';

const FREE_PROFILES = 2;

// Cover da conta: tem pilha própria (Perfil → Ajustes → …). Arraste a alça para fechar.
export default function ContaCover({ entryKey }) {
  const nav = useNav();
  return (
    <Cover entryKey={entryKey}>
      {({ grab }) => (
        <>
          <div {...grab} style={{ ...grab.style, position: 'absolute', top: 0, left: '25%', right: '25%', height: 'calc(var(--sat) + 1rem)', zIndex: 60 }}><span className="cover-grab" /></div>
          <Stack id="conta" entries={nav.st.stacks.conta} render={(e) => { const C = SCREENS[e.name]; return C ? <C {...e.params} /> : null; }} />
        </>
      )}
    </Cover>
  );
}

// ---------------- Perfil (raiz da conta) ----------------
export function Perfil() {
  const nav = useNav();
  const { s, act, profile, showToast } = useStore();
  const p = paletteById(profile.palette);
  const used = s.profiles.length + (s.family?.length || 0);
  const max = LIVE ? s.maxProfiles : s.premium === 'familia' ? 6 : FREE_PROFILES;
  const addProfile = () => {
    if (used >= max) nav.openCover('paywall', { reason: 'familia' });
    else nav.push('add-profile', { from: 'family' });
  };
  return (
    <Screen title="Perfil" left={null} right={<Tap className="nav-btn" style={{ fontWeight: 650 }} onClick={() => nav.closeCover()}>OK</Tap>}>
      <div className="col center gap-s" style={{ paddingTop: '.5rem' }}>
        <motion.div key={profile.id} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springOr(SPRING.flick)}><Avatar profile={profile} size={88} /></motion.div>
        <h1 className="t-title" style={{ margin: '.25rem 0 0' }}>{profile.name}</h1>
        <span className="t-cap">{profile.level} · {profile.goal}</span>
      </div>

      <div className="section" style={{ marginTop: '1.25rem' }}>
        <div className="section-h"><span className="t-h2">Trocar de perfil</span><span className="t-cap">{used} de {max}</span></div>
        <div className="chips" style={{ gap: '1rem', paddingTop: 6, paddingBottom: 6 }}>
          {s.profiles.map((x) => (
            <Tap key={x.id} className="col center gap-xs" style={{ flex: 'none' }} onClick={() => {
              if (x.id === profile.id) return;
              act.switchProfile(x.id); haptics.snap();
              showToast(`Agora é a vez de ${x.name}`, { icon: 'user' });
            }} aria-pressed={x.id === profile.id} aria-label={`Trocar para ${x.name}`}>
              <Avatar profile={x} size={56} ring={x.id === profile.id} />
              <span className="t-cap" style={{ color: x.id === profile.id ? 'var(--tx)' : undefined, fontWeight: 600 }}>{x.name}</span>
            </Tap>
          ))}
          <Tap className="col center gap-xs" style={{ flex: 'none' }} onClick={addProfile} aria-label="Adicionar perfil">
            <span className="avatar" style={{ width: 56, height: 56, background: 'var(--s2)', color: 'var(--tx2)' }}><Icon name="plus" size={22} /></span>
            <span className="t-cap" style={{ fontWeight: 600 }}>Adicionar</span>
          </Tap>
        </div>
      </div>

      <div className="section">
        {s.premium ? (
          <div className="card row tinted"><Icon name="star" size={22} className="acc-t" /><span className="grow col" style={{ gap: 2 }}><span className="t-h3">Premium {s.premium === 'familia' ? 'Família' : 'Individual'} ativo</span><span className="t-cap">Renova automaticamente · cancele quando quiser</span></span></div>
        ) : (
          <Tap className="card row" soft style={{ width: '100%', textAlign: 'left', boxShadow: 'inset 0 0 0 1.5px var(--acc-line)' }} onClick={() => nav.openCover('paywall')}>
            <span className="ai-badge"><Icon name="star" size={18} /></span>
            <span className="grow col" style={{ gap: 2 }}><span className="t-h3">Treinaê Premium</span><span className="t-cap">7 dias grátis · personal ilimitado e família</span></span>
            <Icon name="fwd" size={18} className="chev dim" />
          </Tap>
        )}
      </div>

      <div className="section">
        <div className="list">
          <Row icon="palette" iconKind="acc" title="Aparência e cores" value={p.name} onClick={() => nav.push('appearance')} />
          {!s.account?.isGuest && <Row icon="users" title="Família" value={`${used} perfis`} onClick={() => nav.push('family')} />}
          <Row icon="bell" title="Notificações" onClick={() => nav.push('notifications')} />
          <Row icon="ruler" title="Unidades e descanso" value={s.settings.units} onClick={() => nav.push('units')} />
          {!isStandalone() && <Row icon="download" title="Instalar na tela inicial" sub="Tela cheia e funciona offline" onClick={() => nav.push('install-app')} />}
        </div>
      </div>
      <div className="section">
        <div className="list">
          <Row icon="download" title="Exportar meus dados" onClick={() => nav.push('data-export')} />
          <Row icon="help" title="Ajuda e contato" onClick={() => nav.push('help')} />
          <Row icon="doc" title="Termos de uso" onClick={() => nav.push('legal', { doc: 'termos' })} />
          <Row icon="shield" title="Política de privacidade" onClick={() => nav.push('legal', { doc: 'privacidade' })} />
          <Row icon="info" title="Sobre o Treinaê" onClick={() => nav.push('about')} />
        </div>
      </div>
      <div className="section">
        <div className="list">
          <Row icon="mail" title="Conta" value={s.account?.email || 'rodrigo@gmail.com'} onClick={() => nav.push('account')} />
          <Row icon="logout" title="Sair" chevron={false} onClick={async () => {
            const ok = await nav.confirm({ title: 'Sair da conta?', message: 'Seus dados continuam salvos na nuvem. É só entrar de novo.', confirm: 'Sair' });
            if (ok) { act.signOut(); nav.goEntrada('welcome'); }
          }} />
        </div>
        <p className="t-cap" style={{ textAlign: 'center', marginTop: '1.25rem' }}>Treinaê 2.0.0</p>
      </div>
    </Screen>
  );
}

// ---------------- Família ----------------
export function Family() {
  const nav = useNav();
  const { s, act, showToast } = useStore();
  const max = LIVE ? s.maxProfiles : s.premium === 'familia' ? 6 : FREE_PROFILES;
  const used = s.profiles.length + (s.family?.length || 0);
  return (
    <Screen large title="Família" backLabel="Perfil">
      <div className="pad"><p className="t-sub" style={{ margin: 0 }}>Cada pessoa tem plano, histórico, personal e cor próprios. Ninguém vê os dados de saúde dos outros.</p></div>
      <div className="section" style={{ marginTop: '1.25rem' }}>
        <div className="list">
          {s.profiles.map((x) => (
            <Tap key={x.id} className="list-row" onClick={() => nav.push('edit-profile', { id: x.id })}>
              <Avatar profile={x} size={36} />
              <span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: 500 }}>{x.name}{x.owner ? <span className="t-cap"> · você</span> : ''}</span><span className="t-cap">{x.level} · {paletteById(x.palette).name}</span></span>
              <Icon name="fwd" size={18} className="chev" />
            </Tap>
          ))}
          {(s.family || []).map((x) => (
            <div key={x.id} className="list-row">
              <Avatar profile={x} size={36} />
              <span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: 500 }}>{x.name}</span><span className="t-cap">No celular dela · você não vê os dados</span></span>
              <Tap className="nav-btn" style={{ color: 'var(--danger)', fontSize: '.9375rem' }} onClick={async () => {
                const ok = await nav.confirm({ title: `Remover ${x.name}?`, message: 'O perfil e todo o histórico dele serão apagados. Não dá para desfazer.', confirm: 'Remover', destructive: true });
                if (ok) { act.removeProfile(x.id); showToast(`${x.name} removido`, { icon: 'trash' }); }
              }}>Remover</Tap>
            </div>
          ))}
        </div>
        <p className="t-cap" style={{ margin: '.5rem .25rem 0' }}>{used} de {max} perfis{s.premium !== 'familia' ? ' no plano gratuito' : ''}</p>
      </div>
      <div className="section col gap-s">
        <Btn kind="tinted" full icon="plus" onClick={() => (used >= max ? nav.openCover('paywall', { reason: 'familia' }) : nav.push('add-profile', { from: 'family' }))}>Adicionar perfil neste celular</Btn>
        <Btn kind="secondary" full icon="share" onClick={() => nav.push('invite')}>Convidar para outro celular</Btn>
      </div>
    </Screen>
  );
}

export function Invite() {
  const nav = useNav();
  const { showToast } = useStore();
  const [inv, setInv] = useState(LIVE ? null : { code: 'TREINO-4F7K', url: 'https://treinae.app/#convite-TREINO-4F7K' });
  const pending = useRemote(LIVE ? '/invites?status=pending' : null, null);
  useEffect(() => {
    if (!LIVE) return;
    live.post('/invites', {}).then((x) => { setInv(x); pending.reload(); }).catch((e) => {
      if (e?.code === 'plan_limit') { nav.pop(); setTimeout(() => nav.openCover('paywall', { reason: 'familia' }), 250); }
      else showToast('Sem conexão para criar o convite.', { icon: 'alert' });
    });
  }, []);
  const code = inv?.code || '…';
  const link = inv?.url || '';
  const share = async () => {
    try { if (navigator.share) { await navigator.share({ title: 'Treinaê', text: 'Entra na nossa Conta Família do Treinaê:', url: link }); return; } } catch { return; }
    copy();
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); } catch { /* sem permissão */ } haptics.success(); showToast('Link copiado'); };
  return (
    <Screen large title="Convidar" backLabel="Família">
      <div className="pad"><p className="t-sub" style={{ margin: 0 }}>A pessoa instala o app no celular dela, abre o link e entra na sua Conta Família com o próprio login.</p></div>
      <div className="section">
        <div className="card col center gap-s" style={{ padding: '1.5rem 1rem' }}>
          <span className="t-over">Código do convite</span>
          <span className="num-lg" style={{ letterSpacing: '.04em' }}>{code}</span>
          <span className="t-cap">Vale por 7 dias · uso único</span>
        </div>
      </div>
      <div className="section col gap-s">
        <Btn full icon="share" onClick={share}>Compartilhar convite</Btn>
        <Btn kind="secondary" full icon="copy" onClick={copy}>Copiar link</Btn>
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Convites pendentes</span></div>
        <div className="list">
          {(LIVE ? pending.data?.items || [] : [{ id: 'x', code: 'TREINO-9QZ2', expires_at: new Date(Date.now() + 6 * 864e5).toISOString() }]).map((x) => (
            <div key={x.id} className="list-row"><span className="ri"><Icon name="clock" size={16} /></span>
              <span className="grow col" style={{ gap: 2 }}><span className="t-body tnum">{x.code}</span><span className="t-cap">Expira em {Math.max(1, Math.ceil((new Date(x.expires_at) - Date.now()) / 864e5))} dias</span></span>
              <Tap className="nav-btn" style={{ color: 'var(--danger)', fontSize: '.9375rem' }} onClick={async () => { if (LIVE) { await live.del(`/invites/${x.id}`).catch(() => {}); pending.reload(); } showToast('Convite cancelado'); }}>Cancelar</Tap>
            </div>
          ))}
        </div>
      </div>
    </Screen>
  );
}

export function EditProfile({ id }) {
  const nav = useNav();
  const { s, act, showToast } = useStore();
  const x = s.profiles.find((p) => p.id === id) || s.profiles[0];
  const [name, setName] = useState(x.name);
  return (
    <Screen title={x.name} backLabel="Família">
      <div className="col center" style={{ paddingTop: '.5rem' }}><Avatar profile={{ ...x, name }} size={84} /></div>
      <div className="section">
        <div className="field"><label htmlFor="en">Nome</label><input id="en" className="input" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim().length < 2 || name.trim() === x.name) return; act.updateProfile(x.id, { name: name.trim() }); if (LIVE) live.patch(`/profiles/${x.id}`, { name: name.trim() }).catch(() => {}); }} /></div>
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Cor de {x.name}</span></div>
        <PalettePicker value={x.palette} onChange={(pid) => act.setPalette(x.id, pid)} taken={s.profiles.filter((p) => p.id !== x.id)} />
      </div>
      {!x.owner && (
        <div className="section">
          <div className="list">
            <Row icon="trash" iconKind="danger" danger title={`Remover ${x.name}`} chevron={false} onClick={async () => {
              const ok = await nav.confirm({ title: `Remover ${x.name}?`, message: 'O plano e o histórico desse perfil serão apagados. Não dá para desfazer.', confirm: 'Remover', destructive: true });
              if (ok) { act.removeProfile(x.id); nav.pop(); showToast(`${x.name} removido`, { icon: 'trash' }); }
            }} />
          </div>
        </div>
      )}
    </Screen>
  );
}

// ---------------- Aparência ----------------
export function Appearance() {
  const { s, act, profile } = useStore();
  return (
    <Screen large title="Aparência" backLabel="Perfil">
      <div className="section" style={{ marginTop: '.5rem' }}>
        <ThemePreview />
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Sua paleta</span><span className="t-cap">só no perfil de {profile.name}</span></div>
        <PalettePicker value={profile.palette} onChange={(pid) => act.setPalette(profile.id, pid)} taken={s.profiles.filter((p) => p.id !== profile.id)} />
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Modo</span></div>
        <Seg options={[{ value: 'dark', label: 'Escuro' }, { value: 'light', label: 'Claro' }, { value: 'auto', label: 'Automático' }]} value={s.settings.mode} onChange={(v) => act.settings({ mode: v })} label="Modo de cor" />
      </div>
      <div className="section">
        <div className="list">
          <Row title="Reduzir animações" sub="Troca deslizes por transições suaves" chevron={false} right={<Toggle on={s.settings.reduceMotion} onChange={(v) => act.settings({ reduceMotion: v })} label="Reduzir animações" />} />
          <Row title="Reduzir transparência" sub="Barras e painéis ficam sólidos" chevron={false} right={<Toggle on={s.settings.reduceTransparency} onChange={(v) => act.settings({ reduceTransparency: v })} label="Reduzir transparência" />} />
        </div>
        <p className="t-cap" style={{ margin: '.5rem .25rem 0' }}>Também seguimos as opções de acessibilidade do seu celular.</p>
      </div>
    </Screen>
  );
}
function ThemePreview() {
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <div className="glow-bg" style={{ inset: '-60% -30% auto auto', width: '90%', height: '160%' }} />
      <div className="row" style={{ gap: '1rem', position: 'relative' }}>
        <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden><circle cx="32" cy="32" r="26" fill="none" className="ring-track" strokeWidth="8" /><circle cx="32" cy="32" r="26" fill="none" className="ring-val" strokeWidth="8" strokeDasharray="163" strokeDashoffset="50" transform="rotate(-90 32 32)" style={{ transition: 'stroke 220ms' }} /></svg>
        <div className="col grow gap-xs"><span className="t-over acc-t">Treino de hoje · A</span><span className="t-h2">Peito e Tríceps</span><div className="row gap-xs"><span className="chip sm tint">Peitoral</span><span className="chip sm">~50 min</span></div></div>
      </div>
      <div className="btn btn-primary full mt-m" style={{ transition: 'background-color 220ms' }} aria-hidden>Começar</div>
    </div>
  );
}

// ---------------- Notificações ----------------
export function Notifications() {
  const nav = useNav();
  const { s, act, profile } = useStore();
  const n = s.settings.notif;
  const remote = useRemote(LIVE ? `/profiles/${profile.id}/notification-settings` : null, null).data;
  // modo real: os ajustes ficam no servidor (é ele quem manda o lembrete no horário certo)
  useEffect(() => { if (remote) act.settings({ notif: { treino: remote.workout_reminder, descanso: remote.rest_end, resumo: remote.weekly_summary, hora: remote.time, dias: remote.weekdays, proteina: remote.protein_reminder, horaProteina: remote.protein_time, peso: remote.weigh_reminder, diaPeso: remote.weigh_weekday, horaPeso: remote.weigh_time, fds: remote.weekend_reminder } }); }, [remote]);
  const set = (patch) => {
    const next = { ...n, ...patch };
    act.settings({ notif: next });
    if (LIVE) live.put(`/profiles/${profile.id}/notification-settings`, { workout_reminder: next.treino, rest_end: next.descanso, weekly_summary: next.resumo, time: next.hora, weekdays: next.dias, tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      protein_reminder: next.proteina ?? true, protein_time: next.horaProteina ?? '16:00', weigh_reminder: next.peso ?? true, weigh_weekday: next.diaPeso ?? 1, weigh_time: next.horaPeso ?? '07:30', weekend_reminder: next.fds ?? true }).catch(() => {});
  };
  const [perm, setPerm] = useState(notifPermission());
  useEffect(() => { if (LIVE && perm === 'granted') subscribePush(profile.id); }, [perm, profile.id]);
  const ios = platform() === 'ios';
  return (
    <Screen large title="Notificações" backLabel="Perfil">
      {perm !== 'granted' && (
        <div className="section" style={{ marginTop: '.5rem' }}>
          <div className="card row" style={{ background: 'rgba(255,176,32,.12)', alignItems: 'flex-start' }}>
            <Icon name="alert" size={20} className="warn-t" />
            <span className="grow col gap-s">
              <span className="t-sub">
                {perm === 'unsupported'
                  ? (ios ? 'No iPhone, as notificações só funcionam com o app instalado na Tela de Início.' : 'Este navegador não suporta notificações.')
                  : perm === 'denied'
                    ? 'As notificações foram bloqueadas. Libere nas permissões do site, no navegador.'
                    : 'As notificações ainda não foram ativadas.'}
              </span>
              {perm === 'default' && <Btn kind="tinted" size="sm" style={{ alignSelf: 'flex-start' }} onClick={async () => { const r = await askNotifications(); setPerm(r); act.settings({ permNotif: r }); }}>Ativar agora</Btn>}
              {perm === 'unsupported' && ios && <Btn kind="tinted" size="sm" style={{ alignSelf: 'flex-start' }} onClick={() => nav.push('install-app')}>Como instalar</Btn>}
            </span>
          </div>
        </div>
      )}
      <div className="section" style={{ marginTop: '.5rem' }}>
        <div className="list">
          <Row title="Lembrete de treino" sub="No horário que você escolher" chevron={false} right={<Toggle on={n.treino} onChange={(v) => set({ treino: v })} label="Lembrete de treino" />} />
          <Row title="Fim do descanso" sub="Com o app em segundo plano" chevron={false} right={<Toggle on={n.descanso} onChange={(v) => set({ descanso: v })} label="Fim do descanso" />} />
          <Row title="Resumo semanal" sub="Domingo à noite" chevron={false} right={<Toggle on={n.resumo} onChange={(v) => set({ resumo: v })} label="Resumo semanal" />} />
        </div>
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Hábitos</span></div>
        <div className="list">
          <Row title="Proteína do dia" sub={`Às ${n.horaProteina ?? '16:00'}, só se estiver abaixo da meta`} chevron={false} right={<Toggle on={n.proteina ?? true} onChange={(v) => set({ proteina: v })} label="Lembrete de proteína" />} />
          <Row title="Pesagem da semana" sub={`${['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][n.diaPeso ?? 1]}, às ${n.horaPeso ?? '07:30'}`} chevron={false} right={<Toggle on={n.peso ?? true} onChange={(v) => set({ peso: v })} label="Lembrete de pesagem" />} />
          <Row title="Planejar o fim de semana" sub="Sexta às 18h" chevron={false} right={<Toggle on={n.fds ?? true} onChange={(v) => set({ fds: v })} label="Lembrete do fim de semana" />} />
        </div>
        {(n.proteina ?? true) && (
          <>
            <div className="section-h mt-l"><span className="t-h2">Horário da proteína</span></div>
            <div className="chips wrap" style={{ padding: 0, margin: 0 }}>{['14:00', '15:00', '16:00', '17:00', '18:00'].map((h) => <Chip key={h} on={(n.horaProteina ?? '16:00') === h} onClick={() => set({ horaProteina: h })}>{h}</Chip>)}</div>
          </>
        )}
        {(n.peso ?? true) && (
          <>
            <div className="section-h mt-l"><span className="t-h2">Dia da pesagem</span></div>
            <div className="row gap-xs">{['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => {
              const on = (n.diaPeso ?? 1) === i;
              return <Tap key={i} className={`grow chip ${on ? 'on' : ''}`} style={{ justifyContent: 'center', height: '2.5rem', borderRadius: '.75rem' }} aria-pressed={on} onClick={() => { haptics.tap(); set({ diaPeso: i }); }}>{d}</Tap>;
            })}</div>
            <div className="chips wrap mt-s" style={{ padding: 0, margin: 0 }}>{['06:30', '07:00', '07:30', '08:00', '09:00'].map((h) => <Chip key={h} on={(n.horaPeso ?? '07:30') === h} onClick={() => set({ horaPeso: h })}>{h}</Chip>)}</div>
          </>
        )}
      </div>
      {n.treino && (
        <motion.div className="section" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <div className="section-h"><span className="t-h2">Horário do lembrete</span></div>
          <div className="chips wrap" style={{ padding: 0, margin: 0 }}>{['06:00', '07:00', '12:00', '18:00', '19:30', '21:00'].map((h) => <Chip key={h} on={n.hora === h} onClick={() => set({ hora: h })}>{h}</Chip>)}</div>
          <div className="section-h mt-l"><span className="t-h2">Dias</span></div>
          <div className="row gap-xs">{['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => {
            const on = n.dias.includes(i);
            return <Tap key={i} className={`grow chip ${on ? 'on' : ''}`} style={{ justifyContent: 'center', height: '2.5rem', borderRadius: '.75rem' }} aria-pressed={on} onClick={() => { haptics.tap(); set({ dias: on ? n.dias.filter((x) => x !== i) : [...n.dias, i] }); }}>{d}</Tap>;
          })}</div>
        </motion.div>
      )}
    </Screen>
  );
}

export function Units() {
  const { s, act: a0, profile } = useStore();
  const act = { settings: (patch) => {
    a0.settings(patch);
    if (LIVE) live.patch(`/profiles/${profile.id}`, { ...(patch.units ? { units: patch.units } : {}), ...(patch.rest ? { default_rest_seconds: patch.rest } : {}) }).catch(() => {});
  } };
  return (
    <Screen large title="Unidades e descanso" backLabel="Perfil">
      <div className="section col gap-l" style={{ marginTop: '.5rem' }}>
        <div className="field"><label>Unidade de carga</label><Seg options={[{ value: 'kg', label: 'Quilos (kg)' }, { value: 'lb', label: 'Libras (lb)' }]} value={s.settings.units} onChange={(v) => act.settings({ units: v })} label="Unidade" /></div>
        <div className="field"><label>Descanso padrão entre séries</label><Stepper value={s.settings.rest} min={30} max={300} step={15} onChange={(v) => act.settings({ rest: v })} format={(v) => `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`} label="Descanso padrão" />
          <span className="hint">O personal pode usar tempos diferentes em exercícios pesados.</span></div>
      </div>
    </Screen>
  );
}

export function DataExport() {
  const { s } = useStore();
  const [state, setState] = useState('idle');
  const { showToast } = useStore();
  const runLive = async () => {
    setState('busy');
    try {
      const { export_id } = await live.post('/me/exports', {});
      for (let i = 0; i < 60; i++) {
        const x = await live.get(`/me/exports/${export_id}`);
        if (x.status === 'done' && x.download_url) { location.href = x.download_url; haptics.success(); setState('done'); return; }
        if (x.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
      }
      throw new Error('timeout');
    } catch (e) { setState('idle'); showToast(e?.code === 'too_many_attempts' ? 'Você já pediu várias exportações. Tente em 1 hora.' : 'Não deu para gerar agora. Tente de novo.', { icon: 'alert' }); }
  };
  const run = () => {
    if (LIVE) return runLive();
    setState('busy');
    setTimeout(() => {
      // Gera um .json e baixa pelo navegador (no PWA instalado, abre a folha de compartilhar/salvar do sistema).
      try {
        const { workout, ...data } = s;
        const blob = new Blob([JSON.stringify({ exportadoEm: new Date().toISOString(), ...data }, null, 2)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'treinae-meus-dados.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      } catch { /* sem suporte */ }
      haptics.success(); setState('done');
    }, 1400);
  };
  return (
    <Screen large title="Exportar meus dados" backLabel="Perfil" footer={state === 'done' ? <Btn kind="secondary" full onClick={run}>Gerar de novo</Btn> : <Btn full onClick={run} disabled={state === 'busy'}>{state === 'busy' ? 'Gerando arquivo…' : 'Gerar arquivo'}</Btn>}>
      {state === 'done' ? (
        <Empty icon="check" title="Arquivo pronto" text={LIVE ? 'O download começou e também mandamos um aviso por e-mail. O link vale por 24 horas.' : 'Baixamos um arquivo com todos os seus dados: perfis, planos, treinos, refeições e ajustes.'} />
      ) : (
        <div className="section" style={{ marginTop: '.5rem' }}>
          <p className="t-sub" style={{ margin: '0 0 1rem' }}>Pela LGPD, você pode levar seus dados quando quiser. O arquivo inclui:</p>
          <div className="list">{['Perfis e respostas da anamnese', 'Planos e todos os treinos feitos', 'Cargas, recordes e histórico', 'Refeições registradas', 'Ajustes e consentimentos'].map((t) => <div key={t} className="list-row"><span className="ri"><Icon name="check" size={15} /></span><span className="t-body">{t}</span></div>)}</div>
        </div>
      )}
    </Screen>
  );
}

const FAQ = [
  ['O personal é uma pessoa?', 'Não. É uma IA treinada para montar e ajustar treinos. Ela não substitui médico, fisioterapeuta ou educador físico.'],
  ['Como a carga é ajustada?', 'Se você fecha todas as repetições com folga, a carga sobe. Se fica pesado ou você relata dor, ela desce ou o exercício é trocado.'],
  ['Funciona sem internet?', 'Sim, depois de aberto uma vez. O treino, o timer e o registro das séries funcionam offline. O chat com o personal e a geração de plano precisam de conexão.'],
  ['Como instalo no celular?', 'No Android, toque em Instalar quando o app sugerir (ou menu ⋮ › Instalar app). No iPhone, abra no Safari, toque em Compartilhar e em Adicionar à Tela de Início.'],
  ['Como cancelo a assinatura?', 'Em Perfil › Assinatura, a qualquer momento. O cancelamento vale no fim do período já pago.'],
  ['Outra pessoa da família vê meus dados?', 'Não. Cada perfil é separado. Só quem é dono da conta pode remover perfis.'],
];
export function Help() {
  const [open, setOpen] = useState(0);
  return (
    <Screen large title="Ajuda" backLabel="Perfil">
      <div className="section" style={{ marginTop: '.5rem' }}>
        <div className="list">
          {FAQ.map(([q, a], i) => (
            <div key={q} style={{ borderTop: i ? '1px solid var(--line)' : 'none' }}>
              <button className="faq-q" onClick={() => { haptics.tap(); setOpen(open === i ? -1 : i); }} aria-expanded={open === i}>
                <span className="grow">{q}</span>
                <motion.span animate={{ rotate: open === i ? 180 : 0 }} transition={springOr(SPRING.snappy)}><Icon name="down" size={18} className="dim" /></motion.span>
              </button>
              <motion.div initial={false} animate={{ height: open === i ? 'auto' : 0, opacity: open === i ? 1 : 0 }} transition={springOr(SPRING.default)} style={{ overflow: 'hidden' }}>
                <div className="faq-a">{a}</div>
              </motion.div>
            </div>
          ))}
        </div>
      </div>
      <div className="section">
        <div className="list">
          <Row icon="mail" iconKind="acc" title="Falar com o suporte" sub="Respondemos em até 1 dia útil" onClick={() => { location.href = 'mailto:rodrigo.azevedo.rabello@gmail.com'; }} />
          <Row icon="alert" title="Reportar um problema" sub="Anexamos as informações do aparelho" onClick={() => { location.href = 'mailto:rodrigo.azevedo.rabello@gmail.com?subject=Problema%20no%20app'; }} />
        </div>
      </div>
    </Screen>
  );
}

const DOCS = {
  termos: { title: 'Termos de uso', updated: 'Atualizado em novembro de 2026', sections: [
    ['1. O serviço', 'O Treinaê oferece planos de treino e orientações geradas por inteligência artificial, além de registro de treinos e alimentação.'],
    ['2. Não é aconselhamento médico', 'As recomendações do app não substituem avaliação de médico, fisioterapeuta, nutricionista ou profissional de educação física. Você é responsável por respeitar seus limites e interromper qualquer exercício que cause dor.'],
    ['3. Conta e Conta Família', 'O titular da conta responde pelos perfis criados nela. Menores de 18 anos devem usar o app com autorização e acompanhamento de um responsável. O app não é destinado a menores de 13 anos.'],
    ['4. Assinatura', 'Planos pagos renovam automaticamente até serem cancelados em Perfil › Assinatura, com pelo menos 24 horas de antecedência do fim do período.'],
    ['5. Cancelamento e exclusão', 'Você pode excluir sua conta a qualquer momento pelo app, em Perfil › Conta › Excluir conta.'],
  ] },
  privacidade: { title: 'Política de privacidade', updated: 'Atualizado em novembro de 2026', sections: [
    ['Quais dados coletamos', 'Dados de cadastro (nome, e-mail), respostas da anamnese (idade, sexo, medidas, limitações, prontidão para atividade física), treinos e refeições registrados.'],
    ['Para que usamos', 'Só para montar, ajustar e mostrar seus treinos e sua evolução. Dados de saúde são tratados como dados pessoais sensíveis, com base no seu consentimento (LGPD, art. 11).'],
    ['Com quem compartilhamos', 'Com provedores de infraestrutura e de IA estritamente necessários para o funcionamento do app, sob contrato. Não vendemos seus dados.'],
    ['Seus direitos', 'Acessar, corrigir, exportar e excluir seus dados, e revogar consentimentos, direto no app ou pelo e-mail rodrigo.azevedo.rabello@gmail.com.'],
    ['Retenção', 'Mantemos seus dados enquanto a conta existir. Ao excluir a conta, apagamos tudo em até 30 dias, exceto o que a lei exigir guardar.'],
  ] },
};
export function Legal({ doc = 'termos' }) {
  const d = DOCS[doc];
  return (
    <Screen large title={d.title}>
      <div className="pad doc">
        <p className="t-cap" style={{ margin: 0 }}>{d.updated}</p>

        {d.sections.map(([h, p]) => <div key={h}><h3>{h}</h3><p>{p}</p></div>)}
      </div>
    </Screen>
  );
}

export function LegalCover({ entryKey, doc }) {
  const nav = useNav();
  return (
    <Cover entryKey={entryKey}>
      {({ grab }) => (
        <>
          <div {...grab} style={{ ...grab.style, position: 'absolute', top: 0, left: '25%', right: '25%', height: 'calc(var(--sat) + 1rem)', zIndex: 60 }}><span className="cover-grab" /></div>
          <LegalStandalone doc={doc} onClose={() => nav.closeCover()} />
        </>
      )}
    </Cover>
  );
}
function LegalStandalone({ doc, onClose }) {
  const d = DOCS[doc];
  return (
    <Screen title={d.title} left={null} right={<Tap className="nav-btn" style={{ fontWeight: 650 }} onClick={onClose}>OK</Tap>}>
      <div className="pad doc">
        <p className="t-cap" style={{ margin: 0 }}>{d.updated}</p>
        {d.sections.map(([h, p]) => <div key={h}><h3>{h}</h3><p>{p}</p></div>)}
      </div>
    </Screen>
  );
}

export function About() {
  return (
    <Screen title="Sobre" backLabel="Perfil">
      <div className="col center gap-s" style={{ padding: '1.5rem 1rem' }}>
        <Logo height={52} style={{ color: 'var(--tx)' }} />
        <span className="t-cap tnum">Versão 2.0.0 · build {__BUILD__}</span>
      </div>
      <div className="section" style={{ marginTop: 0 }}>
        <div className="list">
          <Row icon="star" title="Avaliar o app" onClick={() => {}} />
          <Row icon="doc" title="Licenças de código aberto" onClick={() => {}} />
          <Row icon="info" title="Site" value="treinae.app" onClick={() => {}} />
        </div>
        <p className="t-cap" style={{ textAlign: 'center', marginTop: '1.25rem' }}>Feito em Curitiba · Base nutricional: Tabela TACO (Unicamp) · Exercícios: free-exercise-db (domínio público), Workout Guide de Bryl Lim e Everkinetic (CC BY-SA 4.0) e exercises-dataset (dados MIT) · Desenho anatômico: react-muscle-highlighter (MIT)</p>
      </div>
    </Screen>
  );
}

export function Account() {
  const nav = useNav();
  const { s } = useStore();
  const prov = s.account?.providers ? (s.account.providers.includes('email') ? 'email' : s.account.providers[0]) : s.account?.provider || 'google';
  return (
    <Screen large title="Conta" backLabel="Perfil">
      <div className="section" style={{ marginTop: '.5rem' }}>
        <div className="list">
          <Row title="E-mail" value={s.account?.email || 'rodrigo@gmail.com'} chevron={false} />
          <Row title="Entrou com" value={prov === 'apple' ? 'Apple' : prov === 'google' ? 'Google' : 'E-mail e senha'} chevron={false} />
          {prov === 'email' && <Row title="Trocar senha" onClick={() => nav.push('forgot', {})} />}
        </div>
      </div>
      <div className="section">
        <div className="list"><Row icon="trash" iconKind="danger" danger title="Excluir conta" onClick={() => nav.push('delete-account')} /></div>
        <p className="t-cap" style={{ margin: '.5rem .25rem 0' }}>Apaga a conta e todos os perfis da família ligados a ela.</p>
      </div>
    </Screen>
  );
}

export function DeleteAccount() {
  const nav = useNav();
  const { s, act, showToast } = useStore();
  const [txt, setTxt] = useState('');
  const [pw, setPw] = useState('');
  const [needPw, setNeedPw] = useState(false);
  const ok = txt.trim().toUpperCase() === 'EXCLUIR' && (!needPw || pw.length > 0);
  const del = async () => {
    const yes = await nav.confirm({ title: 'Excluir conta de vez?', message: 'Todos os perfis, treinos e dados serão apagados. Isso não pode ser desfeito.', confirm: 'Excluir', destructive: true });
    if (!yes) return;
    if (LIVE) {
      try { await live.del('/me', needPw ? { password: pw } : {}); }
      catch (e) {
        if (e?.code === 'reauth_required') {
          // por segurança a exclusão pede login recente: com senha, pede aqui; com Google/Apple, entra de novo
          if (s.account?.providers?.includes('email')) { setNeedPw(true); showToast('Confirme sua senha para excluir.', { icon: 'alert' }); }
          else { act.signOut(); nav.goEntrada('auth', { mode: 'login' }); showToast('Entre de novo e repita a exclusão.', { icon: 'alert' }); }
        } else showToast('Sem conexão. Tente de novo.', { icon: 'alert' });
        return;
      }
    }
    act.deleteAccount(); nav.goEntrada('welcome');
    setTimeout(() => showToast('Conta excluída. Sentiremos sua falta.', { icon: 'check' }), 300);
  };
  return (
    <Screen large title="Excluir conta" backLabel="Conta" footer={<Btn kind="danger-solid" full disabled={!ok} onClick={del}>Excluir minha conta</Btn>}>
      <div className="section" style={{ marginTop: '.5rem' }}>
        <p className="t-sub" style={{ margin: '0 0 1rem' }}>Isto apaga, de forma permanente:</p>
        <div className="list">{[`${s.profiles.length} perfis da família e seus planos`, 'Todo o histórico de treinos e recordes', 'Refeições registradas', 'Respostas da anamnese e dados de saúde'].map((t) => <div key={t} className="list-row"><span className="ri danger"><Icon name="x" size={14} stroke={2.4} /></span><span className="t-body">{t}</span></div>)}</div>
      </div>
      <div className="section">
        <div className="card row" style={{ alignItems: 'flex-start' }}><Icon name="info" size={20} className="acc-t" /><span className="t-sub">Se você tem assinatura, ela é cancelada junto com a conta e não haverá novas cobranças.</span></div>
      </div>
      <div className="section">
        <div className="field"><label htmlFor="cf">Para confirmar, digite EXCLUIR</label><input id="cf" className="input" value={txt} onChange={(e) => setTxt(e.target.value)} autoCapitalize="characters" autoComplete="off" /></div>
        {needPw && <div className="field mt-m"><label htmlFor="cpw">Sua senha</label><input id="cpw" className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>}
      </div>
    </Screen>
  );
}
