// Dados de exemplo. Tudo aqui é substituído pela API quando houver backend.

export const DEFAULT_PROFILES = [
  { id: 'rodrigo', name: 'Rodrigo', sex: 'M', weightKg: 78.4, palette: 'lima', level: 'Intermediário', goal: 'Ganhar massa muscular', days: 4, weekdays: [1, 2, 4, 6], minutes: 60, place: 'academia', streak: 5, owner: true },
  { id: 'bruna', name: 'Bruna', sex: 'F', weightKg: 61, palette: 'orquidea', level: 'Iniciante', goal: 'Condicionamento geral', days: 3, weekdays: [1, 3, 5], minutes: 45, place: 'casa', streak: 2 },
];

const set = (kg, reps, n) => Array.from({ length: n }, () => ({ kg, reps, done: false }));

// Plano semanal de 4 treinos. `last` = última vez feito; `target` = meta de hoje.
export const PLAN = [
  { id: 'A', name: 'Peito e Tríceps', focus: 'Peitoral · Tríceps', minutes: 50, day: 'Hoje', exercises: [
    { ex: 'supino-reto', last: '60 kg × 10', target: '4 × 8–10', sets: set(62.5, 10, 4), rest: 120 },
    { ex: 'supino-inclinado', last: '22 kg × 10', target: '3 × 10', sets: set(24, 10, 3), rest: 90 },
    { ex: 'crucifixo', last: '45 kg × 12', target: '3 × 12', sets: set(50, 12, 3), rest: 75 },
    { ex: 'triceps-polia', last: '25 kg × 12', target: '3 × 12', sets: set(27.5, 12, 3), rest: 60 },
    { ex: 'triceps-frances', last: '18 kg × 10', target: '3 × 10', sets: set(18, 10, 3), rest: 60 },
    { ex: 'flexao', last: '15 reps', target: '3 × máx', sets: set(0, 15, 3), rest: 60 },
  ] },
  { id: 'B', name: 'Costas e Bíceps', focus: 'Costas · Bíceps', minutes: 55, day: 'Feito', exercises: [
    { ex: 'puxada', last: '55 kg × 10', target: '4 × 10', sets: set(57.5, 10, 4), rest: 90 },
    { ex: 'remada-curvada', last: '50 kg × 8', target: '4 × 8', sets: set(52.5, 8, 4), rest: 120 },
    { ex: 'remada-baixa', last: '45 kg × 12', target: '3 × 12', sets: set(45, 12, 3), rest: 75 },
    { ex: 'rosca-direta', last: '25 kg × 10', target: '3 × 10', sets: set(25, 10, 3), rest: 60 },
    { ex: 'rosca-martelo', last: '12 kg × 12', target: '3 × 12', sets: set(12, 12, 3), rest: 60 },
  ] },
  { id: 'C', name: 'Pernas e Glúteos', focus: 'Pernas · Glúteos', minutes: 60, day: 'Qui', exercises: [
    { ex: 'agachamento', last: '70 kg × 8', target: '4 × 8', sets: set(72.5, 8, 4), rest: 150 },
    { ex: 'leg-press', last: '160 kg × 12', target: '4 × 12', sets: set(170, 12, 4), rest: 120 },
    { ex: 'stiff', last: '20 kg × 10', target: '3 × 10', sets: set(22, 10, 3), rest: 90 },
    { ex: 'elevacao-pelvica', last: '60 kg × 10', target: '3 × 10', sets: set(65, 10, 3), rest: 90 },
    { ex: 'cadeira-extensora', last: '50 kg × 12', target: '3 × 12', sets: set(52.5, 12, 3), rest: 60 },
    { ex: 'afundo', last: '10 kg × 10', target: '3 × 10', sets: set(10, 10, 3), rest: 60 },
    { ex: 'prancha', last: '45 s', target: '3 × 45 s', sets: set(0, 45, 3), rest: 45 },
  ] },
  { id: 'D', name: 'Ombros e Core', focus: 'Ombros · Core', minutes: 45, day: 'Sáb', exercises: [
    { ex: 'desenvolvimento', last: '16 kg × 10', target: '4 × 10', sets: set(18, 10, 4), rest: 90 },
    { ex: 'elevacao-lateral', last: '8 kg × 12', target: '4 × 12', sets: set(8, 12, 4), rest: 60 },
    { ex: 'prancha', last: '45 s', target: '3 × 45 s', sets: set(0, 45, 3), rest: 45 },
    { ex: 'abdominal-infra', last: '15 reps', target: '3 × 15', sets: set(0, 15, 3), rest: 45 },
  ] },
];

// Evolução de carga (kg) nas últimas 8 semanas, por exercício.
export const LOAD_HISTORY = {
  'supino-reto': [50, 52.5, 52.5, 55, 55, 57.5, 60, 60],
  'agachamento': [55, 57.5, 60, 62.5, 62.5, 65, 67.5, 70],
  'puxada': [45, 47.5, 47.5, 50, 52.5, 52.5, 55, 55],
  'desenvolvimento': [12, 12, 14, 14, 14, 16, 16, 16],
};

export const RECORDS = [
  { ex: 'agachamento', value: '70 kg × 8', when: 'há 3 dias' },
  { ex: 'supino-reto', value: '60 kg × 10', when: 'semana passada' },
  { ex: 'leg-press', value: '160 kg × 12', when: 'semana passada' },
  { ex: 'puxada', value: '55 kg × 10', when: 'há 2 semanas' },
];

// Histórico: dias do mês atual com treino feito → id do treino.
export const HISTORY_DAYS = { 3: 'A', 5: 'B', 7: 'C', 10: 'A', 12: 'B', 14: 'D', 17: 'A', 19: 'C', 21: 'B', 24: 'D', 26: 'A', 28: 'C', 31: 'B' };

export const SESSIONS = [
  { id: 's1', plan: 'B', date: 'Sexta, 31 out', duration: '52:10', volume: 6120, sets: '17/17', records: 1, feel: 'Ok', kcal: 190, energy: { kcal: 190, low: 140, high: 240, work_minutes: 10, rest_minutes: 38, body_kg: 78.4, body_kg_assumed: false } },
  { id: 's2', plan: 'C', date: 'Terça, 28 out', duration: '61:40', volume: 9840, sets: '24/24', records: 2, feel: 'Pesado', kcal: 230, energy: { kcal: 230, low: 170, high: 290, work_minutes: 12, rest_minutes: 46, body_kg: 78.4, body_kg_assumed: false } },
  { id: 's3', plan: 'A', date: 'Domingo, 26 out', duration: '48:12', volume: 5991, sets: '19/19', records: 3, feel: 'Ok', kcal: 180, energy: { kcal: 180, low: 135, high: 225, work_minutes: 10, rest_minutes: 36, body_kg: 78.4, body_kg_assumed: false } },
  { id: 's4', plan: 'D', date: 'Sexta, 24 out', duration: '41:05', volume: 2880, sets: '14/14', records: 0, feel: 'Fácil', kcal: 145, energy: { kcal: 145, low: 110, high: 180, work_minutes: 8, rest_minutes: 29, body_kg: 78.4, body_kg_assumed: false } },
];

// Alimentos (por porção padrão).
export const FOODS = [
  { id: 'arroz', name: 'Arroz branco cozido', portion: '4 col. sopa (100 g)', kcal: 128, p: 2.5, c: 28, g: 0.2 },
  { id: 'feijao', name: 'Feijão carioca', portion: '1 concha (86 g)', kcal: 65, p: 4.1, c: 11.7, g: 0.5 },
  { id: 'frango', name: 'Peito de frango grelhado', portion: '1 filé (120 g)', kcal: 190, p: 38, c: 0, g: 3.8 },
  { id: 'ovo', name: 'Ovo cozido', portion: '1 unidade (50 g)', kcal: 72, p: 6.3, c: 0.4, g: 4.8 },
  { id: 'pao', name: 'Pão francês', portion: '1 unidade (50 g)', kcal: 150, p: 4, c: 29, g: 1.6 },
  { id: 'banana', name: 'Banana prata', portion: '1 média (70 g)', kcal: 69, p: 0.9, c: 18, g: 0.1 },
  { id: 'whey', name: 'Whey protein', portion: '1 scoop (30 g)', kcal: 120, p: 24, c: 3, g: 1.5 },
  { id: 'aveia', name: 'Aveia em flocos', portion: '3 col. sopa (30 g)', kcal: 117, p: 4.3, c: 20, g: 2.2 },
  { id: 'iogurte', name: 'Iogurte natural', portion: '1 pote (170 g)', kcal: 105, p: 7, c: 9, g: 5 },
  { id: 'batata-doce', name: 'Batata-doce cozida', portion: '1 média (150 g)', kcal: 116, p: 1.4, c: 27, g: 0.1 },
  { id: 'carne', name: 'Patinho moído', portion: '100 g', kcal: 219, p: 35.9, c: 0, g: 7.3 },
  { id: 'salada', name: 'Salada verde', portion: '1 prato (80 g)', kcal: 15, p: 1, c: 2.5, g: 0.2 },
  { id: 'cafe', name: 'Café com leite', portion: '1 xícara (200 ml)', kcal: 98, p: 6, c: 9.6, g: 4 },
  { id: 'queijo', name: 'Queijo minas frescal', portion: '1 fatia (30 g)', kcal: 79, p: 5.2, c: 1, g: 6 },
];

export const MEAL_SLOTS = ['Café da manhã', 'Almoço', 'Lanche', 'Jantar'];

export const DEFAULT_MEALS = {
  'Café da manhã': [{ food: 'cafe', qty: 1 }, { food: 'pao', qty: 1 }, { food: 'ovo', qty: 2 }],
  'Almoço': [{ food: 'arroz', qty: 1.5 }, { food: 'feijao', qty: 1 }, { food: 'frango', qty: 1 }, { food: 'salada', qty: 1 }],
  'Lanche': [{ food: 'whey', qty: 1 }, { food: 'banana', qty: 1 }],
  'Jantar': [],
};

export const WEEK_KCAL = [2180, 2420, 1980, 2310, 2240, 2650, 1588];
export const KCAL_GOAL = 2400;

export const COACH_REPLIES = {
  'Como faço?': (ex) => ex.cues.length
    ? `No ${ex.name.toLowerCase()}: ${ex.cues.slice(0, 2).join('; ').toLowerCase()}. Se quiser, abro o passo a passo completo.`
    : `No ${ex.name.toLowerCase()}, comece leve, controle a descida em 2 segundos e pare se perder a postura. Com a IA ligada eu te passo o passo a passo completo.`,
  'Quero mais difícil': () => 'Fechado. Subo 2,5 kg nas séries restantes e mantenho as repetições. Se a última ficar muito pesada, me avisa.',
  'Está fácil demais?': () => 'Se você termina com 3 ou mais repetições sobrando, sim. Nesse caso eu aumento a carga na próxima série.',
};

// Medidas corporais de exemplo (últimos 2 meses).
export const MEASUREMENTS = [
  { id: 'm5', date: '2026-11-02', weight_kg: 78.4, body_fat_pct: 17.2, waist_cm: 84.5, hip_cm: 98, chest_cm: 103, arm_cm: 36.5, thigh_cm: 58, calf_cm: 38, neck_cm: 39 },
  { id: 'm4', date: '2026-10-19', weight_kg: 78.9, body_fat_pct: 17.8, waist_cm: 85.5, hip_cm: 98.5, arm_cm: 36 },
  { id: 'm3', date: '2026-10-05', weight_kg: 79.6, body_fat_pct: 18.3, waist_cm: 86.5, hip_cm: 99, chest_cm: 102, arm_cm: 35.5, thigh_cm: 57.5 },
  { id: 'm2', date: '2026-09-21', weight_kg: 80.1, waist_cm: 87.5, hip_cm: 99.5 },
  { id: 'm1', date: '2026-09-07', weight_kg: 81.0, body_fat_pct: 19.4, waist_cm: 88.5, hip_cm: 100, chest_cm: 101.5, arm_cm: 35, thigh_cm: 57, calf_cm: 37.5, neck_cm: 39.5 },
];
