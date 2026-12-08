// Biblioteca de exercícios. Os curados (abaixo) têm passo a passo, erros comuns e entram no
// planejador; o catálogo ampliado (catalog-extra.json, ~1.600 exercícios traduzidos de bases
// livres) entra na biblioteca e pode ser adicionado ao treino. `fig` é a ilustração reserva.
// place: 'casa' | 'academia' | 'ambos'
import CATALOG_EXTRA from './catalog-extra.json';
import CURATED_PATTERNS from './curated-patterns.json';

export const EXERCISES = [
  // Peito
  { id: 'supino-reto', name: 'Supino reto com barra', muscle: 'Peito', sec: ['Tríceps', 'Ombro anterior'], equip: 'Barra + banco reto', place: 'academia', level: 'Intermediário', fig: 'bench',
    cues: ['Escápulas juntas e para baixo durante todo o movimento', 'Desça a barra até a linha do mamilo', 'Pés firmes no chão, glúteo no banco', 'Empurre a barra levemente para trás ao subir'],
    mistakes: ['Cotovelos abertos a 90°', 'Quicar a barra no peito', 'Tirar o glúteo do banco'] },
  { id: 'supino-halter', name: 'Supino reto com halteres', muscle: 'Peito', sec: ['Tríceps'], equip: 'Halteres + banco reto', place: 'academia', level: 'Iniciante', fig: 'bench',
    cues: ['Halteres alinhados com o peito', 'Desça até sentir alongar o peitoral', 'Junte os halteres no topo sem bater'], mistakes: ['Descer rápido demais', 'Perder a estabilidade dos punhos'] },
  { id: 'supino-inclinado', name: 'Supino inclinado com halteres', muscle: 'Peito', sec: ['Ombro anterior'], equip: 'Halteres + banco 30°', place: 'academia', level: 'Intermediário', fig: 'incline',
    cues: ['Banco entre 30° e 45°', 'Cotovelos a ~45° do tronco', 'Controle a descida em 2 segundos'], mistakes: ['Banco inclinado demais', 'Arquear a lombar'] },
  { id: 'supino-maquina', name: 'Supino na máquina', muscle: 'Peito', sec: ['Tríceps'], equip: 'Máquina de supino', place: 'academia', level: 'Iniciante', fig: 'machine',
    cues: ['Pegada na altura do peito', 'Costas apoiadas o tempo todo'], mistakes: ['Travar os cotovelos no final'] },
  { id: 'supino-smith', name: 'Supino reto no Smith', muscle: 'Peito', sec: ['Tríceps'], equip: 'Smith + banco reto', place: 'academia', level: 'Iniciante', fig: 'bench',
    cues: ['Barra alinhada com o meio do peito'], mistakes: ['Banco mal posicionado'] },
  { id: 'crucifixo', name: 'Crucifixo na máquina', muscle: 'Peito', sec: [], equip: 'Peck deck', place: 'academia', level: 'Iniciante', fig: 'machine',
    cues: ['Cotovelos levemente flexionados', 'Abraço amplo, sem pressa'], mistakes: ['Usar o embalo'] },
  { id: 'flexao', name: 'Flexão de braço', muscle: 'Peito', sec: ['Tríceps', 'Core'], equip: 'Peso corporal', place: 'ambos', level: 'Iniciante', fig: 'pushup',
    cues: ['Corpo em linha reta da cabeça ao calcanhar', 'Mãos um pouco além da largura dos ombros'], mistakes: ['Quadril caindo', 'Amplitude curta'] },
  { id: 'flexao-inclinada', name: 'Flexão inclinada no banco', muscle: 'Peito', sec: ['Tríceps'], equip: 'Banco ou sofá', place: 'casa', level: 'Iniciante', fig: 'pushup',
    cues: ['Mãos no apoio, corpo reto'], mistakes: ['Cotovelos abertos'] },
  // Tríceps
  { id: 'triceps-polia', name: 'Tríceps na polia', muscle: 'Tríceps', sec: [], equip: 'Polia + barra reta', place: 'academia', level: 'Iniciante', fig: 'cable',
    cues: ['Cotovelos colados ao corpo', 'Estenda totalmente e segure 1 segundo'], mistakes: ['Mexer os ombros'] },
  { id: 'triceps-frances', name: 'Tríceps francês na polia', muscle: 'Tríceps', sec: [], equip: 'Polia baixa + corda', place: 'academia', level: 'Intermediário', fig: 'cable',
    cues: ['Cotovelos apontando para frente', 'Alongue bem atrás da cabeça'], mistakes: ['Abrir os cotovelos'] },
  { id: 'triceps-coice', name: 'Tríceps coice com halter', muscle: 'Tríceps', sec: [], equip: 'Halter', place: 'ambos', level: 'Iniciante', fig: 'dumbbell',
    cues: ['Braço paralelo ao chão', 'Só o antebraço se move'], mistakes: ['Balançar o braço'] },
  { id: 'mergulho-banco', name: 'Mergulho no banco', muscle: 'Tríceps', sec: ['Peito'], equip: 'Peso corporal + banco', place: 'ambos', level: 'Iniciante', fig: 'dip',
    cues: ['Costas perto do banco', 'Desça até 90° no cotovelo'], mistakes: ['Ombros subindo até a orelha'] },
  { id: 'flexao-diamante', name: 'Flexão diamante', muscle: 'Tríceps', sec: ['Peito'], equip: 'Peso corporal', place: 'ambos', level: 'Intermediário', fig: 'pushup',
    cues: ['Mãos formando um losango sob o peito'], mistakes: ['Quadril alto'] },
  // Costas
  { id: 'puxada', name: 'Puxada na frente', muscle: 'Costas', sec: ['Bíceps'], equip: 'Pulley', place: 'academia', level: 'Iniciante', fig: 'cable',
    cues: ['Puxe com os cotovelos, não com as mãos', 'Barra até o alto do peito'], mistakes: ['Jogar o tronco para trás'] },
  { id: 'remada-curvada', name: 'Remada curvada com barra', muscle: 'Costas', sec: ['Bíceps', 'Lombar'], equip: 'Barra', place: 'academia', level: 'Intermediário', fig: 'row',
    cues: ['Tronco a ~45°', 'Barra em direção ao umbigo'], mistakes: ['Arredondar a lombar'] },
  { id: 'remada-halter', name: 'Remada unilateral com halter', muscle: 'Costas', sec: ['Bíceps'], equip: 'Halter + banco', place: 'ambos', level: 'Iniciante', fig: 'row',
    cues: ['Joelho e mão apoiados no banco', 'Cotovelo passa rente ao corpo'], mistakes: ['Girar o tronco'] },
  { id: 'remada-baixa', name: 'Remada baixa sentada', muscle: 'Costas', sec: ['Bíceps'], equip: 'Polia baixa', place: 'academia', level: 'Iniciante', fig: 'cable',
    cues: ['Peito aberto, ombros para trás no final'], mistakes: ['Embalar com o tronco'] },
  // Bíceps
  { id: 'rosca-direta', name: 'Rosca direta com barra', muscle: 'Bíceps', sec: [], equip: 'Barra', place: 'academia', level: 'Iniciante', fig: 'curl',
    cues: ['Cotovelos parados ao lado do corpo'], mistakes: ['Usar o quadril'] },
  { id: 'rosca-martelo', name: 'Rosca martelo', muscle: 'Bíceps', sec: ['Antebraço'], equip: 'Halteres', place: 'ambos', level: 'Iniciante', fig: 'curl',
    cues: ['Pegada neutra, polegar para cima'], mistakes: ['Balançar o corpo'] },
  // Pernas
  { id: 'agachamento', name: 'Agachamento livre', muscle: 'Pernas', sec: ['Glúteos', 'Core'], equip: 'Barra + rack', place: 'academia', level: 'Intermediário', fig: 'squat',
    cues: ['Pés na largura dos ombros', 'Joelhos acompanham a ponta dos pés', 'Desça até a coxa paralela'], mistakes: ['Calcanhar saindo do chão', 'Joelhos para dentro'] },
  { id: 'agachamento-goblet', name: 'Agachamento goblet', muscle: 'Pernas', sec: ['Glúteos'], equip: 'Halter ou kettlebell', place: 'ambos', level: 'Iniciante', fig: 'squat',
    cues: ['Peso junto ao peito', 'Tronco ereto'], mistakes: ['Inclinar demais'] },
  { id: 'leg-press', name: 'Leg press 45°', muscle: 'Pernas', sec: ['Glúteos'], equip: 'Leg press', place: 'academia', level: 'Iniciante', fig: 'machine',
    cues: ['Lombar colada no encosto', 'Não trave os joelhos'], mistakes: ['Descer além do controle'] },
  { id: 'cadeira-extensora', name: 'Cadeira extensora', muscle: 'Pernas', sec: [], equip: 'Extensora', place: 'academia', level: 'Iniciante', fig: 'machine',
    cues: ['Segure 1 segundo no topo'], mistakes: ['Chutar o peso'] },
  { id: 'stiff', name: 'Stiff com halteres', muscle: 'Posterior', sec: ['Glúteos', 'Lombar'], equip: 'Halteres', place: 'ambos', level: 'Intermediário', fig: 'hinge',
    cues: ['Quadril vai para trás', 'Halteres rentes às pernas'], mistakes: ['Arredondar as costas'] },
  { id: 'elevacao-pelvica', name: 'Elevação pélvica', muscle: 'Glúteos', sec: ['Posterior'], equip: 'Barra + banco', place: 'academia', level: 'Intermediário', fig: 'hip',
    cues: ['Queixo para baixo', 'Contraia o glúteo no topo'], mistakes: ['Hiperestender a lombar'] },
  { id: 'afundo', name: 'Afundo alternado', muscle: 'Pernas', sec: ['Glúteos'], equip: 'Peso corporal ou halteres', place: 'ambos', level: 'Iniciante', fig: 'lunge',
    cues: ['Passo largo, tronco ereto'], mistakes: ['Joelho da frente passando muito do pé'] },
  // Ombros e core
  { id: 'desenvolvimento', name: 'Desenvolvimento com halteres', muscle: 'Ombros', sec: ['Tríceps'], equip: 'Halteres + banco', place: 'ambos', level: 'Iniciante', fig: 'press',
    cues: ['Não arqueie a lombar', 'Halteres sobem em leve arco'], mistakes: ['Descer pouco'] },
  { id: 'elevacao-lateral', name: 'Elevação lateral', muscle: 'Ombros', sec: [], equip: 'Halteres', place: 'ambos', level: 'Iniciante', fig: 'raise',
    cues: ['Suba até a linha do ombro', 'Cotovelo levemente flexionado'], mistakes: ['Encolher os ombros'] },
  { id: 'prancha', name: 'Prancha', muscle: 'Core', sec: ['Ombros'], equip: 'Peso corporal', place: 'ambos', level: 'Iniciante', fig: 'plank', timed: true,
    cues: ['Glúteo contraído, quadril alinhado'], mistakes: ['Quadril caído'] },
  { id: 'abdominal-infra', name: 'Abdominal infra', muscle: 'Core', sec: [], equip: 'Peso corporal', place: 'ambos', level: 'Iniciante', fig: 'crunch',
    cues: ['Lombar colada no chão'], mistakes: ['Puxar com o pescoço'] },
  // Calistenia (peso do corpo, em cadeias de progressão: chain/step, 0 = mais fácil)
  { id: "flexao-declinada", name: "Flexão declinada", muscle: "Peito", sec: ["Ombro anterior", "Tríceps"], equip: "Peso corporal + apoio para os pés", place: 'ambos', level: "Intermediário", fig: "pushup", calis: true, chain: "flexao", step: 2,
    cues: ["Pés num banco ou degrau, mãos no chão", "Corpo em linha reta, sem deixar o quadril cair", "Desça até o peito quase tocar o chão"], mistakes: ["Quadril alto demais", "Cotovelos abertos a 90°"] },
  { id: "flexao-pike", name: "Flexão pike", muscle: "Ombros", sec: ["Tríceps"], equip: "Peso corporal", place: 'ambos', level: "Intermediário", fig: "pushup", calis: true, chain: "parada", step: 0,
    cues: ["Quadril bem alto, corpo em V invertido", "Desça a cabeça entre as mãos", "Cotovelos para trás, não para os lados"], mistakes: ["Quadril baixo (vira flexão comum)", "Descer pouco"] },
  { id: "flexao-parada-mao", name: "Flexão em parada de mão", muscle: "Ombros", sec: ["Tríceps", "Core"], equip: "Peso corporal + parede", place: 'ambos', level: "Avançado", fig: "press", calis: true, chain: "parada", step: 1,
    cues: ["Parada de mão de frente para a parede", "Desça controlando até a cabeça quase tocar o chão", "Abdômen firme para não arquear"], mistakes: ["Arquear a lombar", "Descer sem controle"] },
  { id: "mergulho-paralelas", name: "Mergulho nas paralelas", muscle: "Tríceps", sec: ["Peito", "Ombro anterior"], equip: "Barras paralelas", place: 'ambos', level: "Intermediário", fig: "dip", calis: true, chain: "mergulho", step: 1,
    cues: ["Ombros para baixo, longe das orelhas", "Desça até o cotovelo a 90°", "Suba até estender os braços"], mistakes: ["Descer fundo demais e forçar o ombro", "Balançar as pernas"] },
  { id: "mergulho-argolas", name: "Mergulho nas argolas", muscle: "Tríceps", sec: ["Peito", "Core"], equip: "Argolas", place: 'ambos', level: "Avançado", fig: "dip", calis: true, chain: "mergulho", step: 2,
    cues: ["Argolas junto ao corpo o tempo todo", "Gire as argolas para fora no topo", "Desça devagar"], mistakes: ["Deixar as argolas abrirem", "Perder o controle no fundo"] },
  { id: "barra-escapular", name: "Barra escapular", muscle: "Costas", sec: [], equip: "Barra fixa", place: 'ambos', level: "Iniciante", fig: "cable", calis: true, chain: "barra", step: 0,
    cues: ["Pendurado com braços esticados", "Puxe só as escápulas para baixo e para trás", "Segure 1 segundo e solte devagar"], mistakes: ["Dobrar os cotovelos", "Fazer rápido demais"] },
  { id: "barra-supinada", name: "Barra fixa supinada", muscle: "Costas", sec: ["Bíceps"], equip: "Barra fixa", place: 'ambos', level: "Intermediário", fig: "cable", calis: true, chain: "barra", step: 1,
    cues: ["Palmas viradas para você, mãos na largura dos ombros", "Puxe até o queixo passar a barra", "Desça até esticar os braços"], mistakes: ["Meia repetição", "Balançar o corpo"] },
  { id: "barra-fixa", name: "Barra fixa pronada", muscle: "Costas", sec: ["Bíceps"], equip: "Barra fixa", place: 'ambos', level: "Intermediário", fig: "cable", calis: true, chain: "barra", step: 2,
    cues: ["Palmas para frente, um pouco além dos ombros", "Comece puxando as escápulas", "Peito em direção à barra"], mistakes: ["Kipping sem controle", "Não estender no fundo"] },
  { id: "barra-aberta", name: "Barra fixa aberta", muscle: "Costas", sec: ["Bíceps"], equip: "Barra fixa", place: 'ambos', level: "Avançado", fig: "cable", calis: true, chain: "barra", step: 3,
    cues: ["Pegada bem aberta", "Cotovelos para baixo e para fora", "Suba até o queixo passar a barra"], mistakes: ["Encolher os ombros", "Amplitude curta"] },
  { id: "muscle-up", name: "Muscle-up", muscle: "Costas", sec: ["Tríceps", "Peito"], equip: "Barra fixa ou argolas", place: 'ambos', level: "Avançado", fig: "cable", calis: true, chain: "barra", step: 4,
    cues: ["Puxada explosiva até o peito", "Passe os punhos por cima da barra", "Termine com um mergulho"], mistakes: ["Puxar devagar", "Abrir os cotovelos na transição"] },
  { id: "remada-invertida", name: "Remada invertida", muscle: "Costas", sec: ["Bíceps"], equip: "Barra baixa ou mesa firme", place: 'ambos', level: "Iniciante", fig: "row", calis: true, chain: "remada", step: 0,
    cues: ["Corpo reto, calcanhares no chão", "Puxe o peito até a barra", "Quanto mais deitado, mais difícil"], mistakes: ["Quadril caindo", "Puxar com o pescoço"] },
  { id: "agachamento-livre", name: "Agachamento livre (peso do corpo)", muscle: "Pernas", sec: ["Glúteos"], equip: "Peso corporal", place: 'ambos', level: "Iniciante", fig: "squat", calis: true, chain: "pernas", step: 0,
    cues: ["Pés na largura dos ombros", "Braços à frente para equilibrar", "Desça até a coxa paralela ao chão"], mistakes: ["Calcanhar saindo do chão", "Joelhos para dentro"] },
  { id: "agachamento-bulgaro", name: "Agachamento búlgaro", muscle: "Pernas", sec: ["Glúteos"], equip: "Banco ou cadeira", place: 'ambos', level: "Intermediário", fig: "lunge", calis: true, chain: "pernas", step: 2,
    cues: ["Peito do pé de trás apoiado no banco", "Desça o joelho de trás em direção ao chão", "Tronco levemente inclinado à frente"], mistakes: ["Pé da frente perto demais do banco", "Joelho da frente para dentro"] },
  { id: "pistol", name: "Agachamento pistol", muscle: "Pernas", sec: ["Glúteos", "Core"], equip: "Peso corporal", place: 'ambos', level: "Avançado", fig: "squat", calis: true, chain: "pernas", step: 3,
    cues: ["Uma perna esticada à frente", "Desça devagar até o fundo", "Use uma porta ou poste no começo"], mistakes: ["Calcanhar subindo", "Cair no fundo sem controle"] },
  { id: "agachamento-salto", name: "Agachamento com salto", muscle: "Pernas", sec: ["Glúteos"], equip: "Peso corporal", place: 'ambos', level: "Intermediário", fig: "squat", calis: true, chain: null, step: null,
    cues: ["Agache e salte com força", "Aterrisse macio, já descendo para o próximo"], mistakes: ["Aterrissar com joelhos travados"] },
  { id: "ponte-gluteo", name: "Ponte de glúteo", muscle: "Glúteos", sec: ["Posterior"], equip: "Peso corporal", place: 'ambos', level: "Iniciante", fig: "hip", calis: true, chain: "ponte", step: 0,
    cues: ["Deitado, pés perto do glúteo", "Suba o quadril apertando o glúteo", "Segure 1 segundo no topo"], mistakes: ["Empurrar com a lombar"] },
  { id: "ponte-unilateral", name: "Ponte de glúteo unilateral", muscle: "Glúteos", sec: ["Posterior"], equip: "Peso corporal", place: 'ambos', level: "Intermediário", fig: "hip", calis: true, chain: "ponte", step: 1,
    cues: ["Uma perna estendida no ar", "Quadril nivelado, sem girar"], mistakes: ["Quadril torto"] },
  { id: "elevacao-pernas-solo", name: "Elevação de pernas deitado", muscle: "Core", sec: [], equip: "Peso corporal", place: 'ambos', level: "Iniciante", fig: "crunch", calis: true, chain: "core", step: 1,
    cues: ["Lombar colada no chão", "Suba as pernas esticadas até 90°", "Desça devagar sem encostar"], mistakes: ["Lombar descolando", "Usar embalo"] },
  { id: "elevacao-pernas-barra", name: "Elevação de pernas na barra", muscle: "Core", sec: [], equip: "Barra fixa", place: 'ambos', level: "Intermediário", fig: "crunch", calis: true, chain: "core", step: 2,
    cues: ["Pendurado, ombros ativos", "Suba os joelhos ou as pernas sem balançar", "Desça controlando"], mistakes: ["Balançar o corpo"] },
  { id: "l-sit", name: "L-sit", muscle: "Core", sec: ["Tríceps"], equip: "Paralelas ou chão", place: 'ambos', level: "Avançado", fig: "plank", calis: true, timed: true, chain: "core", step: 3,
    cues: ["Braços estendidos, ombros para baixo", "Pernas esticadas e paralelas ao chão", "Comece com joelhos dobrados"], mistakes: ["Ombros encolhidos", "Pernas caindo"] },
  { id: "dead-bug", name: "Dead bug", muscle: "Core", sec: [], equip: "Peso corporal", place: 'ambos', level: "Iniciante", fig: "crunch", calis: true, chain: null, step: null,
    cues: ["Lombar colada no chão", "Estenda braço e perna opostos devagar"], mistakes: ["Lombar arqueando"] },
  { id: "escalador", name: "Escalador", muscle: "Core", sec: ["Ombros", "Pernas"], equip: "Peso corporal", place: 'ambos', level: "Iniciante", fig: "plank", calis: true, chain: null, step: null,
    cues: ["Posição de prancha alta", "Leve os joelhos ao peito alternando"], mistakes: ["Quadril alto"] },
  { id: "superman", name: "Superman", muscle: "Lombar", sec: ["Glúteos"], equip: "Peso corporal", place: 'ambos', level: "Iniciante", fig: "plank", calis: true, chain: null, step: null,
    cues: ["Deitado de bruços", "Suba braços e pernas juntos e segure 2 segundos"], mistakes: ["Jogar a cabeça para trás"] },
];

// exercícios do catálogo base que também fazem parte das cadeias
const CHAIN_OF = { 'flexao-inclinada': ['flexao', 0], flexao: ['flexao', 1], 'flexao-diamante': ['flexao', 3], 'mergulho-banco': ['mergulho', 0], afundo: ['pernas', 1], prancha: ['core', 0] };
for (const e of EXERCISES) if (CHAIN_OF[e.id]) [e.chain, e.step] = CHAIN_OF[e.id];
EXERCISES.forEach((e) => { if (e.equip.startsWith('Peso corporal') || e.calis) e.bodyweight = true; e.type = 'forca'; e.curated = true; e.pattern = CURATED_PATTERNS[e.id] || 'outro'; });

// ---------- Catálogo ampliado ----------
const FX_MEDIA = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
const WG_MEDIA = 'https://cdn.jsdelivr.net/npm/@bryllim/workout-guide@1.0.0/assets/';
export const SOURCE_CREDIT = {
  fx: { label: 'free-exercise-db', license: 'domínio público', url: 'https://github.com/yuhonas/free-exercise-db' },
  wg: { label: 'Workout Guide (Bryl Lim, a partir de Everkinetic)', license: 'CC BY-SA 4.0', url: 'https://github.com/bryllim/workout-guide' },
  hx: { label: 'exercises-dataset (Hasan Eyildirim)', license: 'dados MIT', url: 'https://github.com/hasaneyldrm/exercises-dataset' },
};
// ilustração reserva pelo nome/músculo, para quem não tem foto
const FIG_BY_NAME = [
  [/supino|crucifixo|voador|crossover/i, 'bench'], [/flex[aã]o|prancha|escalador/i, 'pushup'], [/remada/i, 'row'],
  [/rosca/i, 'curl'], [/agachamento|leg press|hack/i, 'squat'], [/terra|stiff|bom dia|good/i, 'hinge'],
  [/afundo|passada|subida|step/i, 'lunge'], [/desenvolvimento|press/i, 'press'], [/eleva[cç][aã]o lateral|eleva[cç][aã]o frontal/i, 'raise'],
  [/abdominal|canivete|crunch/i, 'crunch'], [/ponte|p[eé]lvica|quadril/i, 'hip'], [/polia|puxada|pulldown/i, 'cable'], [/mergulho/i, 'dip'],
];
const FIG_BY_MUSCLE = { Peito: 'bench', Costas: 'row', Pernas: 'squat', Glúteos: 'hip', Posterior: 'hinge', Ombros: 'press', Bíceps: 'curl', Tríceps: 'cable', Core: 'crunch', Lombar: 'plank' };
const figFor = (name, muscle) => FIG_BY_NAME.find(([re]) => re.test(name))?.[1] || FIG_BY_MUSCLE[muscle] || 'dumbbell';
const imgOf = (x) => {
  if (!x.i) return null;
  if (x.id.startsWith('fx-')) return x.i.map((p) => FX_MEDIA + p);
  if (x.id.startsWith('wg-')) { const slug = x.id.slice(3); return [1, 2, 3].map((n) => `${WG_MEDIA}${slug}/frame-${n}.png`); }
  return null;
};
// curados sem foto livre: usam a ilustração do Workout Guide do mesmo movimento
const CURATED_ART = { 'flexao-pike': 'pike-push-up', pistol: 'pistol-squat', 'l-sit': 'l-sit-hold' };
for (const e of EXERCISES) if (CURATED_ART[e.id]) { e.img = [1, 2, 3].map((n) => `${WG_MEDIA}${CURATED_ART[e.id]}/frame-${n}.png`); e.source = 'wg'; }
export const EXTRA = CATALOG_EXTRA.map((x) => ({
  id: x.id, name: x.n, en: x.en, muscle: x.m, sec: x.s, equip: x.eq, place: x.pl, level: x.lv, type: x.t, pattern: x.p || 'outro',
  timed: !!x.tm, home: x.h || [], img: imgOf(x), source: x.id.slice(0, 2), fig: figFor(x.n, x.m),
  cues: [], mistakes: [], chain: null, step: null, extra: true, bodyweight: x.k === 'peso_corporal',
}));
const BY_ID = new Map([...EXERCISES, ...EXTRA].map((e) => [e.id, e]));
// todos os exercícios: curados primeiro, depois os com imagem, depois o resto
export const ALL_EXERCISES = [...EXERCISES, ...EXTRA];
export const TYPES = [
  { value: 'forca', label: 'Força' }, { value: 'alongamento', label: 'Alongamento' }, { value: 'mobilidade', label: 'Mobilidade' },
  { value: 'cardio', label: 'Cardio' }, { value: 'pliometria', label: 'Pliometria' }, { value: 'olimpico', label: 'Olímpico' }, { value: 'strongman', label: 'Strongman' },
];

export const chainOf = (id) => {
  const ex = EXERCISES.find((e) => e.id === id);
  if (!ex?.chain) return [];
  return EXERCISES.filter((e) => e.chain === ex.chain).sort((a, b) => a.step - b.step);
};

// id que não está mais no catálogo (ex.: exercício removido que ficou num plano antigo): não quebra a tela
const missing = (id) => ({ id, name: 'Exercício', en: '', muscle: 'Core', sec: [], equip: '—', place: 'ambos', level: 'Intermediário', type: 'forca', pattern: 'outro', fig: 'dumbbell', cues: [], mistakes: [], extra: true });
export const exById = (id) => BY_ID.get(id) || (id ? missing(id) : undefined);
export const MUSCLES = ['Peito', 'Costas', 'Pernas', 'Glúteos', 'Posterior', 'Ombros', 'Bíceps', 'Tríceps', 'Core', 'Lombar', 'Panturrilha', 'Antebraço', 'Pescoço', 'Corpo todo'];

export const placeLabel = (p) => ({ casa: 'Em casa', calistenia: 'Calistenia', ambos: 'Casa e academia' }[p] || 'Academia');

// Variações ordenadas por semelhança: mesmo músculo, mesmo padrão de movimento e mesmo equipamento.
// Entram os curados e os exercícios de força do catálogo ampliado com padrão conhecido;
// no empate, curado (tem passo a passo) e com imagem vêm primeiro.
const SWAP_POOL = ALL_EXERCISES.filter((e) => e.curated || ((e.type === 'forca' || e.type === 'pliometria') && e.pattern !== 'outro'));
export function substitutes(id, place, limit = 12) {
  const ex = exById(id);
  if (!ex) return [];
  return SWAP_POOL.filter((e) => e.id !== id && (e.muscle === ex.muscle || e.sec.includes(ex.muscle) || ex.sec.includes(e.muscle)))
    .filter((e) => !place || place === 'academia' || (place === 'calistenia' ? e.bodyweight : e.place !== 'academia'))
    .map((e) => {
      const samePattern = e.pattern !== 'outro' && e.pattern === ex.pattern;
      let score = e.muscle === ex.muscle ? 70 : 45;
      if (samePattern) score += 22;
      if (e.equip.split(' ')[0] === ex.equip.split(' ')[0]) score += 4;
      return { ...e, score: Math.min(score, 96), tag: samePattern ? 'mesmo padrão' : e.muscle === ex.muscle ? 'mesmo músculo' : 'músculo próximo' };
    })
    .sort((a, b) => b.score - a.score || Number(!!b.curated) - Number(!!a.curated) || Number(!!b.img) - Number(!!a.img))
    .slice(0, limit);
}

// Textos curtos para chips e tabelas
const SMALL = new Set(['com', 'na', 'no', 'de', 'do', 'da', 'em', 'a', 'o']);
export const shortName = (name) => name.replace(/\(.*?\)/g, '').split(' ').filter((w) => w && !SMALL.has(w.toLowerCase())).slice(0, 2).join(' ');
export const compactLast = (last) => (!last || last === '—' ? '—' : last.replace(/ kg × /, '×').replace(/ reps$/, ''));
export const fmtRest = (sec) => (sec < 60 ? `${sec} s` : sec % 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec / 60} min`);
export const goalShort = (goal) => ({ 'Ganhar massa muscular': 'Hipertrofia', 'Ficar mais forte': 'Força', 'Perder gordura': 'Emagrecimento', 'Condicionamento geral': 'Condicionamento' }[goal] || goal || 'Hipertrofia');
