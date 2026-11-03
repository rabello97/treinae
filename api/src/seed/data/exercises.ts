import { CALISTENIA, CHAINS_EXISTING } from './calistenia.js';

// Catálogo curado (PT-BR). Os ids são os mesmos usados no front.
// pattern: padrão de movimento · kind: tipo de equipamento · home: itens de casa que permitem fazer (qualquer um)
// stresses: regiões exigidas (bloqueadas por limitação) · base: carga de referência (intermediário, 78 kg, por mão no halter)
export type CuratedExercise = {
  id: string; name: string; en: string; muscle: string; sec: string[]; equip: string; kind: string; home: string[];
  place: 'academia' | 'casa' | 'ambos'; level: string; pattern: string; stresses: string[]; base: number | null;
  timed?: boolean; aliases: string[]; source: string; cues: string[]; mistakes: string[];
  chain?: string | null; step?: number | null;
};

const BASE: CuratedExercise[] = [
  // Peito
  { id: 'supino-reto', name: 'Supino reto com barra', en: 'Barbell bench press', muscle: 'Peito', sec: ['Tríceps', 'Ombro anterior'], equip: 'Barra + banco reto', kind: 'barra', home: [], place: 'academia', level: 'Intermediário', pattern: 'empurrar_horizontal', stresses: ['ombro', 'punho'], base: 60, aliases: ['bench press', 'supino'], source: 'Barbell_Bench_Press_-_Medium_Grip',
    cues: ['Escápulas juntas e para baixo durante todo o movimento', 'Desça a barra até a linha do mamilo', 'Pés firmes no chão, glúteo no banco', 'Empurre a barra levemente para trás ao subir'],
    mistakes: ['Cotovelos abertos a 90°', 'Quicar a barra no peito', 'Tirar o glúteo do banco'] },
  { id: 'supino-halter', name: 'Supino reto com halteres', en: 'Dumbbell bench press', muscle: 'Peito', sec: ['Tríceps'], equip: 'Halteres + banco reto', kind: 'halter', home: ['halteres'], place: 'ambos', level: 'Iniciante', pattern: 'empurrar_horizontal', stresses: ['ombro', 'punho'], base: 24, aliases: ['dumbbell press', 'supino'], source: 'Dumbbell_Bench_Press',
    cues: ['Halteres alinhados com o peito', 'Desça até sentir alongar o peitoral', 'Junte os halteres no topo sem bater'], mistakes: ['Descer rápido demais', 'Perder a estabilidade dos punhos'] },
  { id: 'supino-inclinado', name: 'Supino inclinado com halteres', en: 'Incline dumbbell press', muscle: 'Peito', sec: ['Ombro anterior'], equip: 'Halteres + banco 30°', kind: 'halter', home: [], place: 'academia', level: 'Intermediário', pattern: 'empurrar_inclinado', stresses: ['ombro', 'punho'], base: 22, aliases: ['incline press', 'supino inclinado'], source: 'Incline_Dumbbell_Press',
    cues: ['Banco entre 30° e 45°', 'Cotovelos a ~45° do tronco', 'Controle a descida em 2 segundos'], mistakes: ['Banco inclinado demais', 'Arquear a lombar'] },
  { id: 'supino-maquina', name: 'Supino na máquina', en: 'Machine chest press', muscle: 'Peito', sec: ['Tríceps'], equip: 'Máquina de supino', kind: 'maquina', home: [], place: 'academia', level: 'Iniciante', pattern: 'empurrar_horizontal', stresses: ['ombro'], base: 50, aliases: ['chest press'], source: 'Machine_Bench_Press',
    cues: ['Pegada na altura do peito', 'Costas apoiadas o tempo todo'], mistakes: ['Travar os cotovelos no final'] },
  { id: 'supino-smith', name: 'Supino reto no Smith', en: 'Smith machine bench press', muscle: 'Peito', sec: ['Tríceps'], equip: 'Smith + banco reto', kind: 'smith', home: [], place: 'academia', level: 'Iniciante', pattern: 'empurrar_horizontal', stresses: ['ombro', 'punho'], base: 50, aliases: ['smith'], source: 'Smith_Machine_Bench_Press',
    cues: ['Barra alinhada com o meio do peito'], mistakes: ['Banco mal posicionado'] },
  { id: 'crucifixo', name: 'Crucifixo na máquina', en: 'Pec deck fly', muscle: 'Peito', sec: [], equip: 'Peck deck', kind: 'maquina', home: [], place: 'academia', level: 'Iniciante', pattern: 'aducao_horizontal', stresses: ['ombro'], base: 45, aliases: ['peck deck', 'voador', 'fly'], source: 'Butterfly',
    cues: ['Cotovelos levemente flexionados', 'Abraço amplo, sem pressa'], mistakes: ['Usar o embalo'] },
  { id: 'flexao', name: 'Flexão de braço', en: 'Push-up', muscle: 'Peito', sec: ['Tríceps', 'Core'], equip: 'Peso corporal', kind: 'peso_corporal', home: [], place: 'ambos', level: 'Iniciante', pattern: 'empurrar_horizontal', stresses: ['ombro', 'punho'], base: null, aliases: ['push up', 'pushup', 'apoio'], source: 'Pushups',
    cues: ['Corpo em linha reta da cabeça ao calcanhar', 'Mãos um pouco além da largura dos ombros'], mistakes: ['Quadril caindo', 'Amplitude curta'] },
  { id: 'flexao-inclinada', name: 'Flexão inclinada no banco', en: 'Incline push-up', muscle: 'Peito', sec: ['Tríceps'], equip: 'Banco ou sofá', kind: 'peso_corporal', home: [], place: 'casa', level: 'Iniciante', pattern: 'empurrar_horizontal', stresses: ['punho'], base: null, aliases: ['incline push up'], source: 'Incline_Push-Up',
    cues: ['Mãos no apoio, corpo reto'], mistakes: ['Cotovelos abertos'] },
  // Tríceps
  { id: 'triceps-polia', name: 'Tríceps na polia', en: 'Triceps pushdown', muscle: 'Tríceps', sec: [], equip: 'Polia + barra reta', kind: 'polia', home: [], place: 'academia', level: 'Iniciante', pattern: 'extensao_cotovelo', stresses: ['punho'], base: 25, aliases: ['pushdown', 'triceps pulley'], source: 'Triceps_Pushdown',
    cues: ['Cotovelos colados ao corpo', 'Estenda totalmente e segure 1 segundo'], mistakes: ['Mexer os ombros'] },
  { id: 'triceps-frances', name: 'Tríceps francês na polia', en: 'Cable overhead triceps extension', muscle: 'Tríceps', sec: [], equip: 'Polia baixa + corda', kind: 'polia', home: [], place: 'academia', level: 'Intermediário', pattern: 'extensao_cotovelo', stresses: ['ombro'], base: 18, aliases: ['overhead extension', 'frances'], source: 'Cable_Rope_Overhead_Triceps_Extension',
    cues: ['Cotovelos apontando para frente', 'Alongue bem atrás da cabeça'], mistakes: ['Abrir os cotovelos'] },
  { id: 'triceps-coice', name: 'Tríceps coice com halter', en: 'Dumbbell kickback', muscle: 'Tríceps', sec: [], equip: 'Halter', kind: 'halter', home: ['halteres'], place: 'ambos', level: 'Iniciante', pattern: 'extensao_cotovelo', stresses: [], base: 8, aliases: ['kickback', 'coice'], source: 'Tricep_Dumbbell_Kickback',
    cues: ['Braço paralelo ao chão', 'Só o antebraço se move'], mistakes: ['Balançar o braço'] },
  { id: 'mergulho-banco', name: 'Mergulho no banco', en: 'Bench dip', muscle: 'Tríceps', sec: ['Peito'], equip: 'Peso corporal + banco', kind: 'peso_corporal', home: [], place: 'ambos', level: 'Iniciante', pattern: 'extensao_cotovelo', stresses: ['ombro', 'punho'], base: null, aliases: ['bench dips', 'mergulho'], source: 'Bench_Dips',
    cues: ['Costas perto do banco', 'Desça até 90° no cotovelo'], mistakes: ['Ombros subindo até a orelha'] },
  { id: 'flexao-diamante', name: 'Flexão diamante', en: 'Diamond push-up', muscle: 'Tríceps', sec: ['Peito'], equip: 'Peso corporal', kind: 'peso_corporal', home: [], place: 'ambos', level: 'Intermediário', pattern: 'extensao_cotovelo', stresses: ['punho', 'ombro'], base: null, aliases: ['diamond push up'], source: 'Close-Grip_Push-Up_off_of_a_Dumbbell',
    cues: ['Mãos formando um losango sob o peito'], mistakes: ['Quadril alto'] },
  // Costas
  { id: 'puxada', name: 'Puxada na frente', en: 'Lat pulldown', muscle: 'Costas', sec: ['Bíceps'], equip: 'Pulley', kind: 'polia', home: [], place: 'academia', level: 'Iniciante', pattern: 'puxar_vertical', stresses: ['ombro'], base: 55, aliases: ['pulldown', 'pulley', 'puxada alta'], source: 'Wide-Grip_Lat_Pulldown',
    cues: ['Puxe com os cotovelos, não com as mãos', 'Barra até o alto do peito'], mistakes: ['Jogar o tronco para trás'] },
  { id: 'remada-curvada', name: 'Remada curvada com barra', en: 'Bent-over barbell row', muscle: 'Costas', sec: ['Bíceps', 'Lombar'], equip: 'Barra', kind: 'barra', home: [], place: 'academia', level: 'Intermediário', pattern: 'puxar_horizontal', stresses: ['lombar'], base: 50, aliases: ['barbell row', 'remada'], source: 'Bent_Over_Barbell_Row',
    cues: ['Tronco a ~45°', 'Barra em direção ao umbigo'], mistakes: ['Arredondar a lombar'] },
  { id: 'remada-halter', name: 'Remada unilateral com halter', en: 'One-arm dumbbell row', muscle: 'Costas', sec: ['Bíceps'], equip: 'Halter + banco', kind: 'halter', home: ['halteres'], place: 'ambos', level: 'Iniciante', pattern: 'puxar_horizontal', stresses: [], base: 22, aliases: ['dumbbell row', 'serrote'], source: 'One-Arm_Dumbbell_Row',
    cues: ['Joelho e mão apoiados no banco', 'Cotovelo passa rente ao corpo'], mistakes: ['Girar o tronco'] },
  { id: 'remada-baixa', name: 'Remada baixa sentada', en: 'Seated cable row', muscle: 'Costas', sec: ['Bíceps'], equip: 'Polia baixa', kind: 'polia', home: [], place: 'academia', level: 'Iniciante', pattern: 'puxar_horizontal', stresses: [], base: 45, aliases: ['cable row', 'remada sentada'], source: 'Seated_Cable_Rows',
    cues: ['Peito aberto, ombros para trás no final'], mistakes: ['Embalar com o tronco'] },
  // Bíceps
  { id: 'rosca-direta', name: 'Rosca direta com barra', en: 'Barbell curl', muscle: 'Bíceps', sec: [], equip: 'Barra', kind: 'barra', home: [], place: 'academia', level: 'Iniciante', pattern: 'flexao_cotovelo', stresses: ['punho'], base: 25, aliases: ['barbell curl', 'rosca'], source: 'Barbell_Curl',
    cues: ['Cotovelos parados ao lado do corpo'], mistakes: ['Usar o quadril'] },
  { id: 'rosca-martelo', name: 'Rosca martelo', en: 'Hammer curl', muscle: 'Bíceps', sec: ['Antebraço'], equip: 'Halteres', kind: 'halter', home: ['halteres'], place: 'ambos', level: 'Iniciante', pattern: 'flexao_cotovelo', stresses: [], base: 12, aliases: ['hammer curl', 'rosca'], source: 'Hammer_Curls',
    cues: ['Pegada neutra, polegar para cima'], mistakes: ['Balançar o corpo'] },
  // Pernas
  { id: 'agachamento', name: 'Agachamento livre', en: 'Barbell back squat', muscle: 'Pernas', sec: ['Glúteos', 'Core'], equip: 'Barra + rack', kind: 'barra', home: [], place: 'academia', level: 'Intermediário', pattern: 'agachar', stresses: ['joelho', 'lombar', 'quadril'], base: 70, aliases: ['squat', 'agachamento'], source: 'Barbell_Full_Squat',
    cues: ['Pés na largura dos ombros', 'Joelhos acompanham a ponta dos pés', 'Desça até a coxa paralela'], mistakes: ['Calcanhar saindo do chão', 'Joelhos para dentro'] },
  { id: 'agachamento-goblet', name: 'Agachamento goblet', en: 'Goblet squat', muscle: 'Pernas', sec: ['Glúteos'], equip: 'Halter ou kettlebell', kind: 'halter', home: ['halteres', 'kettlebell'], place: 'ambos', level: 'Iniciante', pattern: 'agachar', stresses: ['joelho'], base: 20, aliases: ['goblet', 'agachamento'], source: 'Goblet_Squat',
    cues: ['Peso junto ao peito', 'Tronco ereto'], mistakes: ['Inclinar demais'] },
  { id: 'leg-press', name: 'Leg press 45°', en: 'Leg press', muscle: 'Pernas', sec: ['Glúteos'], equip: 'Leg press', kind: 'maquina', home: [], place: 'academia', level: 'Iniciante', pattern: 'agachar', stresses: ['joelho'], base: 160, aliases: ['leg press', 'leg'], source: 'Leg_Press',
    cues: ['Lombar colada no encosto', 'Não trave os joelhos'], mistakes: ['Descer além do controle'] },
  { id: 'cadeira-extensora', name: 'Cadeira extensora', en: 'Leg extension', muscle: 'Pernas', sec: [], equip: 'Extensora', kind: 'maquina', home: [], place: 'academia', level: 'Iniciante', pattern: 'extensao_joelho', stresses: ['joelho'], base: 50, aliases: ['leg extension', 'extensora'], source: 'Leg_Extensions',
    cues: ['Segure 1 segundo no topo'], mistakes: ['Chutar o peso'] },
  { id: 'stiff', name: 'Stiff com halteres', en: 'Dumbbell stiff-legged deadlift', muscle: 'Posterior', sec: ['Glúteos', 'Lombar'], equip: 'Halteres', kind: 'halter', home: ['halteres', 'kettlebell'], place: 'ambos', level: 'Intermediário', pattern: 'dobradica', stresses: ['lombar'], base: 20, aliases: ['stiff', 'romanian deadlift', 'rdl'], source: 'Stiff-Legged_Dumbbell_Deadlift',
    cues: ['Quadril vai para trás', 'Halteres rentes às pernas'], mistakes: ['Arredondar as costas'] },
  { id: 'elevacao-pelvica', name: 'Elevação pélvica', en: 'Barbell hip thrust', muscle: 'Glúteos', sec: ['Posterior'], equip: 'Barra + banco', kind: 'barra', home: [], place: 'academia', level: 'Intermediário', pattern: 'ponte', stresses: ['quadril'], base: 60, aliases: ['hip thrust', 'elevacao pelvica'], source: 'Barbell_Hip_Thrust',
    cues: ['Queixo para baixo', 'Contraia o glúteo no topo'], mistakes: ['Hiperestender a lombar'] },
  { id: 'afundo', name: 'Afundo alternado', en: 'Alternating lunge', muscle: 'Pernas', sec: ['Glúteos'], equip: 'Peso corporal ou halteres', kind: 'peso_corporal', home: [], place: 'ambos', level: 'Iniciante', pattern: 'afundo', stresses: ['joelho'], base: null, aliases: ['lunge', 'passada'], source: 'Dumbbell_Lunges',
    cues: ['Passo largo, tronco ereto'], mistakes: ['Joelho da frente passando muito do pé'] },
  // Ombros e core
  { id: 'desenvolvimento', name: 'Desenvolvimento com halteres', en: 'Dumbbell shoulder press', muscle: 'Ombros', sec: ['Tríceps'], equip: 'Halteres + banco', kind: 'halter', home: ['halteres'], place: 'ambos', level: 'Iniciante', pattern: 'empurrar_vertical', stresses: ['ombro'], base: 16, aliases: ['shoulder press', 'desenvolvimento'], source: 'Dumbbell_Shoulder_Press',
    cues: ['Não arqueie a lombar', 'Halteres sobem em leve arco'], mistakes: ['Descer pouco'] },
  { id: 'elevacao-lateral', name: 'Elevação lateral', en: 'Lateral raise', muscle: 'Ombros', sec: [], equip: 'Halteres', kind: 'halter', home: ['halteres', 'elastico'], place: 'ambos', level: 'Iniciante', pattern: 'elevacao_lateral', stresses: ['ombro'], base: 8, aliases: ['lateral raise', 'elevacao'], source: 'Side_Lateral_Raise',
    cues: ['Suba até a linha do ombro', 'Cotovelo levemente flexionado'], mistakes: ['Encolher os ombros'] },
  { id: 'prancha', name: 'Prancha', en: 'Plank', muscle: 'Core', sec: ['Ombros'], equip: 'Peso corporal', kind: 'peso_corporal', home: [], place: 'ambos', level: 'Iniciante', pattern: 'estabilizacao', stresses: [], base: null, timed: true, aliases: ['plank'], source: 'Plank',
    cues: ['Glúteo contraído, quadril alinhado'], mistakes: ['Quadril caído'] },
  { id: 'abdominal-infra', name: 'Abdominal infra', en: 'Reverse crunch', muscle: 'Core', sec: [], equip: 'Peso corporal', kind: 'peso_corporal', home: [], place: 'ambos', level: 'Iniciante', pattern: 'flexao_tronco', stresses: ['lombar'], base: null, aliases: ['reverse crunch', 'abdominal'], source: 'Reverse_Crunch',
    cues: ['Lombar colada no chão'], mistakes: ['Puxar com o pescoço'] },
];

// Catálogo curado completo: base + calistenia, com as cadeias de progressão aplicadas.
export const CURATED: CuratedExercise[] = [...BASE, ...CALISTENIA].map((e) => (CHAINS_EXISTING[e.id] ? { ...e, chain: CHAINS_EXISTING[e.id][0], step: CHAINS_EXISTING[e.id][1] } : e));

// Tradução dos músculos do free-exercise-db (para o catálogo completo importado).
export const MUSCLE_PT: Record<string, string> = {
  chest: 'Peito', triceps: 'Tríceps', biceps: 'Bíceps', shoulders: 'Ombros', lats: 'Costas', 'middle back': 'Costas',
  'lower back': 'Lombar', traps: 'Costas', quadriceps: 'Pernas', hamstrings: 'Posterior', glutes: 'Glúteos',
  calves: 'Pernas', abductors: 'Pernas', adductors: 'Pernas', abdominals: 'Core', forearms: 'Antebraço', neck: 'Ombros',
};

export const EQUIP_KIND: Record<string, string> = {
  barbell: 'barra', dumbbell: 'halter', machine: 'maquina', cable: 'polia', 'body only': 'peso_corporal',
  kettlebells: 'kettlebell', bands: 'elastico', 'e-z curl bar': 'barra', 'exercise ball': 'peso_corporal',
  'medicine ball': 'peso_corporal', 'foam roll': 'peso_corporal', other: 'maquina',
};
