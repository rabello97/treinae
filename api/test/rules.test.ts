import { describe, expect, it } from 'vitest';
import {
  bestSet, defaultWeekdays, est1rm, kcalGoal, levelFromExperience, levelProgress, mergeLevel, muscleMap, nextTarget,
  similarity, startingLoad, streak, roundLoad, conversionFactor,
} from '../src/domain/rules.js';
import { ageFrom, isoWeekToMonday, weekStart } from '../src/lib/time.js';

describe('regras', () => {
  it('nível pela experiência e só sobe na anamnese', () => {
    expect(levelFromExperience('nunca')).toBe('iniciante');
    expect(levelFromExperience('6m_2a')).toBe('intermediario');
    expect(levelFromExperience('gt_2a')).toBe('avancado');
    expect(mergeLevel('avancado', 'iniciante', false)).toBe('avancado');
    expect(mergeLevel('iniciante', 'intermediario', false)).toBe('intermediario');
    expect(mergeLevel('avancado', 'iniciante', true)).toBe('iniciante');
  });

  it('progresso de nível exige aderência', () => {
    expect(levelProgress('iniciante', 24, 0.8).canPromote).toBe(true);
    expect(levelProgress('iniciante', 24, 0.5).canPromote).toBe(false);
    expect(levelProgress('iniciante', 18, 1).workoutsToNext).toBe(6);
    expect(levelProgress('avancado', 100, 1).canPromote).toBe(false);
  });

  it('sequência: descanso não quebra, dia planejado perdido quebra, hoje não quebra', () => {
    const planned = [1, 3, 5]; // seg, qua, sex
    // 2026-11-02 é segunda
    const dates = new Set(['2026-10-30', '2026-11-02']); // sex e seg; sáb/dom descanso
    expect(streak(dates, planned, '2026-11-03')).toBe(2); // terça (descanso) hoje
    expect(streak(new Set(['2026-10-28', '2026-11-02']), planned, '2026-11-03')).toBe(1); // perdeu sexta 30/10
    expect(streak(new Set(['2026-10-31', '2026-11-02']), planned, '2026-11-03')).toBe(2); // sábado extra conta; a sexta perdida quebra antes dele
    expect(streak(new Set(), planned, '2026-11-03')).toBe(0);
  });

  it('melhor série e 1RM', () => {
    expect(bestSet([{ kg: 60, reps: 10 }, { kg: 62.5, reps: 6 }, { kg: 62.5, reps: 8 }], 8)).toEqual({ kg: 62.5, reps: 8 });
    expect(bestSet([{ kg: 0, reps: 12 }, { kg: 0, reps: 15 }])).toEqual({ kg: 0, reps: 15 });
    expect(est1rm(100, 10)).toBe(133.3);
  });

  it('progressão de carga', () => {
    const top = { sets: [{ kg: 60, reps: 10 }, { kg: 60, reps: 10 }] };
    expect(nextTarget(60, [top, top], 8, 10, 'barra').kg).toBe(62.5);
    expect(nextTarget(60, [top], 8, 10, 'barra').kg).toBe(60); // só uma sessão no topo
    expect(nextTarget(60, [{ ...top, feel: 'facil' }], 8, 10, 'barra').kg).toBe(62.5); // fácil antecipa
    expect(nextTarget(20, [top, top], 8, 10, 'halter').kg).toBe(22);
    expect(nextTarget(60, [{ ...top, feel: 'pesado' }, top], 8, 10, 'barra').kg).toBe(60);
    const low = { sets: [{ kg: 60, reps: 6 }] };
    expect(nextTarget(60, [low, low], 8, 10, 'barra').kg).toBe(57.5);
    expect(nextTarget(0, [top, top], 8, 10, 'peso_corporal').kg).toBe(0);
  });

  it('carga inicial conservadora e arredondada', () => {
    expect(startingLoad(60, { level: 'iniciante', sex: 'M', weightKg: 78, equipmentKind: 'barra' })).toBe(32.5);
    expect(startingLoad(60, { level: 'intermediario', sex: 'F', weightKg: 60, equipmentKind: 'barra' }) % 2.5).toBe(0);
    expect(startingLoad(null, { level: 'avancado', equipmentKind: 'peso_corporal' })).toBe(0);
    expect(roundLoad(23, 'halter')).toBe(24);
    expect(conversionFactor('barra', 'halter')).toBe(0.4);
  });

  it('similaridade segue a especificação', () => {
    const base = { place: 'academia', requiresHome: [], stresses: [] };
    const supino = { id: 'a', muscle: 'Peito', secondary: ['Tríceps'], pattern: 'empurrar_horizontal', equipmentKind: 'barra', ...base };
    expect(similarity(supino, { ...supino, id: 'b', equipmentKind: 'halter' })).toBe(92);
    expect(similarity(supino, { ...supino, id: 'c' })).toBe(96); // teto
    expect(similarity(supino, { id: 'd', muscle: 'Tríceps', secondary: [], pattern: 'extensao_cotovelo', equipmentKind: 'polia', ...base })).toBe(45);
    expect(similarity(supino, { id: 'e', muscle: 'Pernas', secondary: [], pattern: 'agachar', equipmentKind: 'barra', ...base })).toBe(0);
  });

  it('meta calórica (Mifflin-St Jeor)', () => {
    const g = kcalGoal({ sex: 'M', weightKg: 78, heightCm: 175, birthDate: '1994-05-10', daysPerWeek: 4, goal: 'hipertrofia' }, '2026-11-03');
    // TMB = 780 + 1093.75 − 160 + 5 = 1718.75 × 1,42 × 1,1 = 2680
    expect(g.kcal).toBe(2680);
    expect(g.proteinG).toBe(153); // 2 g/kg do peso de referência (IMC 25 = 76,6 kg)
    const n = kcalGoal({ sex: 'nao_informado', weightKg: 70, heightCm: 170, birthDate: null, daysPerWeek: 2, goal: 'emagrecimento' }, '2026-11-03');
    expect(n.kcal).toBeGreaterThan(1300);
  });

  it('mapa muscular: top 2 = hi', () => {
    const m = muscleMap([{ muscle: 'Peito', secondary: ['Tríceps'] }, { muscle: 'Peito', secondary: [] }, { muscle: 'Tríceps', secondary: [] }, { muscle: 'Core', secondary: [] }]);
    expect(m.map).toEqual({ peito: 'hi', triceps: 'hi', core: 'mid' });
  });

  it('datas', () => {
    expect(ageFrom('2008-11-04', '2026-11-03')).toBe(17);
    expect(ageFrom('2008-11-03', '2026-11-03')).toBe(18);
    expect(weekStart('2026-11-08')).toBe('2026-11-02');
    expect(isoWeekToMonday('2026-W45')).toBe('2026-11-02');
    expect(defaultWeekdays(4)).toHaveLength(4);
  });
});
