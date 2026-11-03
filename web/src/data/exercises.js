// Biblioteca de exercícios (mock). `fig` escolhe a ilustração placeholder até os GIFs reais.
// place: 'casa' | 'academia' | 'ambos'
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
  { id: 'prancha', name: 'Prancha', muscle: 'Core', sec: ['Ombros'], equip: 'Peso corporal', place: 'ambos', level: 'Iniciante', fig: 'plank',
    cues: ['Glúteo contraído, quadril alinhado'], mistakes: ['Quadril caído'] },
  { id: 'abdominal-infra', name: 'Abdominal infra', muscle: 'Core', sec: [], equip: 'Peso corporal', place: 'ambos', level: 'Iniciante', fig: 'crunch',
    cues: ['Lombar colada no chão'], mistakes: ['Puxar com o pescoço'] },
];

export const exById = (id) => EXERCISES.find((e) => e.id === id);
export const MUSCLES = ['Peito', 'Costas', 'Pernas', 'Glúteos', 'Posterior', 'Ombros', 'Bíceps', 'Tríceps', 'Core'];

// Substitutos ordenados por similaridade: mesmo músculo primeiro, depois mesmo padrão.
export function substitutes(id, place) {
  const ex = exById(id);
  return EXERCISES.filter((e) => e.id !== id && (e.muscle === ex.muscle || e.sec.includes(ex.muscle)))
    .filter((e) => !place || place === 'academia' || e.place !== 'academia')
    .map((e) => {
      let score = e.muscle === ex.muscle ? 70 : 45;
      if (e.fig === ex.fig) score += 22;
      if (e.equip.split(' ')[0] === ex.equip.split(' ')[0]) score += 4;
      return { ...e, score: Math.min(score, 96), tag: e.fig === ex.fig ? 'mesmo padrão' : e.muscle === ex.muscle ? 'mesmo músculo' : 'músculo próximo' };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}
