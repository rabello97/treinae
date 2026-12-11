// Alimentos do montador de cardápio: comida do dia a dia brasileiro, todos com valores na TACO.
// role: papel no prato · unit: medida caseira (g por unidade) · step: arredondamento em gramas
// flags: veg (vegetariano) · vegan · lactose · gluten · cost 1 (barato) a 3 (caro) · ready (pronto/prático)
export type DietRole = 'carbo_cafe' | 'proteina_cafe' | 'carbo' | 'leguminosa' | 'proteina' | 'vegetal' | 'fruta' | 'laticinio' | 'bebida' | 'gordura';
export type DietFood = {
  id: string; role: DietRole; unit: { label: string; g: number }; min: number; max: number; step: number;
  veg: boolean; vegan: boolean; lactose: boolean; gluten: boolean; cost: 1 | 2 | 3; ready?: boolean; group: string;
};

const f = (id: string, role: DietRole, unit: [string, number], range: [number, number], step: number, flags: string, cost: 1 | 2 | 3, group: string): DietFood => ({
  id, role, unit: { label: unit[0], g: unit[1] }, min: range[0], max: range[1], step, group, cost,
  veg: flags.includes('v'), vegan: flags.includes('V'), lactose: flags.includes('L'), gluten: flags.includes('G'), ready: flags.includes('r'),
});

// flags: v = vegetariano, V = vegano, L = tem lactose, G = tem glúten, r = prático
export const DIET_FOODS: DietFood[] = [
  // café da manhã: carboidrato
  f('pao', 'carbo_cafe', ['pão francês', 50], [25, 200], 25, 'vVGr', 1, 'Pães e cereais'),
  f('taco-52', 'carbo_cafe', ['fatia de pão integral', 25], [25, 125], 25, 'vVGr', 2, 'Pães e cereais'),
  f('taco-533', 'carbo_cafe', ['pedaço de cuscuz', 70], [70, 350], 35, 'vV', 1, 'Pães e cereais'),
  f('taco-551', 'carbo_cafe', ['tapioca', 50], [50, 200], 25, 'vL', 2, 'Pães e cereais'),
  f('aveia', 'carbo_cafe', ['colher de sopa de aveia', 10], [20, 80], 10, 'vVr', 1, 'Pães e cereais'),
  f('taco-13', 'carbo_cafe', ['biscoito cream cracker', 7], [21, 70], 7, 'vGr', 1, 'Pães e cereais'),
  // café/lanche: proteína
  f('ovo', 'proteina_cafe', ['ovo cozido', 50], [50, 150], 50, 'v', 1, 'Ovos e queijos'),
  f('taco-490', 'proteina_cafe', ['ovo mexido/frito', 50], [50, 150], 50, 'v', 1, 'Ovos e queijos'),
  f('queijo', 'proteina_cafe', ['fatia de queijo minas', 30], [30, 90], 30, 'vLr', 2, 'Ovos e queijos'),
  f('taco-463', 'proteina_cafe', ['fatia de mussarela', 20], [20, 60], 20, 'vLr', 2, 'Ovos e queijos'),
  f('whey', 'proteina_cafe', ['scoop de whey', 30], [30, 60], 15, 'vLr', 3, 'Ovos e queijos'),
  f('pasta-amendoim', 'proteina_cafe', ['colher de pasta de amendoim', 15], [15, 30], 15, 'vVr', 2, 'Ovos e queijos'),
  f('taco-584', 'proteina_cafe', ['porção de tofu', 50], [50, 150], 25, 'vV', 3, 'Ovos e queijos'),
  f('taco-486', 'proteina_cafe', ['clara de ovo cozida', 33], [66, 198], 33, 'v', 1, 'Ovos e queijos'),
  f('taco-469', 'proteina_cafe', ['colher de ricota', 30], [30, 90], 30, 'vLr', 2, 'Ovos e queijos'),
  // laticínios / bebidas
  f('iogurte', 'laticinio', ['pote de iogurte natural', 170], [170, 170], 170, 'vLr', 2, 'Leite e iogurte'),
  f('leite', 'laticinio', ['copo de leite', 200], [200, 300], 100, 'vLr', 1, 'Leite e iogurte'),
  f('taco-449', 'laticinio', ['pote de iogurte desnatado', 170], [170, 170], 170, 'vLr', 2, 'Leite e iogurte'),
  f('leite-desnatado', 'laticinio', ['copo de leite desnatado', 200], [200, 300], 100, 'vLr', 1, 'Leite e iogurte'),
  f('bebida-vegetal', 'laticinio', ['copo de bebida de soja', 200], [200, 300], 100, 'vVr', 2, 'Leite e iogurte'),
  f('cafe', 'bebida', ['xícara de café com leite', 200], [200, 200], 200, 'vLr', 1, 'Leite e iogurte'),
  f('cafe-preto', 'bebida', ['xícara de café', 100], [100, 100], 100, 'vVr', 1, 'Leite e iogurte'),
  // almoço/jantar: carboidrato
  f('arroz', 'carbo', ['colher de servir de arroz', 45], [45, 450], 45, 'vV', 1, 'Arroz, massas e raízes'),
  f('taco-1', 'carbo', ['colher de servir de arroz integral', 45], [45, 450], 45, 'vV', 1, 'Arroz, massas e raízes'),
  f('macarrao', 'carbo', ['pegador de macarrão', 110], [55, 440], 55, 'vVG', 1, 'Arroz, massas e raízes'),
  f('batata-doce', 'carbo', ['batata-doce média', 150], [75, 450], 75, 'vV', 1, 'Arroz, massas e raízes'),
  f('taco-91', 'carbo', ['batata inglesa média', 140], [70, 560], 70, 'vV', 1, 'Arroz, massas e raízes'),
  f('taco-129', 'carbo', ['pedaço de mandioca', 100], [50, 400], 50, 'vV', 1, 'Arroz, massas e raízes'),
  // leguminosas
  f('feijao', 'leguminosa', ['concha de feijão', 86], [43, 258], 43, 'vV', 1, 'Feijão e grãos'),
  f('taco-567', 'leguminosa', ['concha de feijão preto', 86], [43, 258], 43, 'vV', 1, 'Feijão e grãos'),
  f('taco-577', 'leguminosa', ['concha de lentilha', 90], [90, 270], 45, 'vV', 2, 'Feijão e grãos'),
  // proteína do almoço/jantar
  f('frango', 'proteina', ['filé de frango', 120], [80, 240], 20, '', 1, 'Carnes, peixes e ovos'),
  f('taco-398', 'proteina', ['coxa de frango sem pele', 70], [70, 210], 35, '', 1, 'Carnes, peixes e ovos'),
  f('carne', 'proteina', ['bife de patinho', 100], [80, 220], 20, '', 2, 'Carnes, peixes e ovos'),
  f('taco-326', 'proteina', ['porção de carne moída', 100], [80, 220], 20, '', 2, 'Carnes, peixes e ovos'),
  f('taco-304', 'proteina', ['filé de peixe', 120], [100, 240], 20, '', 3, 'Carnes, peixes e ovos'),
  f('taco-277', 'proteina', ['lata de atum', 120], [60, 180], 60, 'r', 2, 'Carnes, peixes e ovos'),
  f('taco-319', 'proteina', ['lata de sardinha', 84], [84, 168], 42, 'r', 1, 'Carnes, peixes e ovos'),
  f('taco-490', 'proteina', ['ovo frito', 50], [50, 200], 50, 'v', 1, 'Carnes, peixes e ovos'),
  f('taco-584', 'proteina', ['porção de tofu', 100], [100, 250], 50, 'vV', 3, 'Carnes, peixes e ovos'),
  f('pts', 'proteina', ['porção de proteína de soja (hidratada)', 100], [100, 250], 50, 'vV', 1, 'Carnes, peixes e ovos'),
  f('grao-bico', 'leguminosa', ['concha de grão-de-bico', 60], [60, 180], 30, 'vV', 2, 'Feijão e grãos'),
  // legumes e verduras
  f('salada', 'vegetal', ['prato de salada verde', 80], [80, 80], 80, 'vVr', 1, 'Legumes e verduras'),
  f('taco-157', 'vegetal', ['tomate', 80], [80, 80], 80, 'vVr', 1, 'Legumes e verduras'),
  f('taco-100', 'vegetal', ['porção de brócolis', 60], [60, 60], 60, 'vV', 2, 'Legumes e verduras'),
  f('taco-109', 'vegetal', ['porção de cenoura cozida', 60], [60, 60], 60, 'vV', 1, 'Legumes e verduras'),
  f('taco-70', 'vegetal', ['porção de abobrinha', 70], [70, 70], 70, 'vV', 1, 'Legumes e verduras'),
  f('taco-97', 'vegetal', ['porção de beterraba', 60], [60, 60], 60, 'vV', 1, 'Legumes e verduras'),
  f('taco-112', 'vegetal', ['porção de chuchu', 80], [80, 80], 80, 'vV', 1, 'Legumes e verduras'),
  // frutas
  f('banana', 'fruta', ['banana prata', 70], [70, 210], 70, 'vVr', 1, 'Frutas'),
  f('taco-222', 'fruta', ['maçã', 130], [130, 130], 130, 'vVr', 1, 'Frutas'),
  f('taco-226', 'fruta', ['fatia de mamão', 170], [170, 170], 170, 'vV', 1, 'Frutas'),
  f('taco-214', 'fruta', ['laranja', 140], [140, 140], 140, 'vVr', 1, 'Frutas'),
  f('taco-228', 'fruta', ['manga', 140], [140, 140], 140, 'vV', 2, 'Frutas'),
  f('taco-235', 'fruta', ['fatia de melancia', 200], [200, 200], 200, 'vV', 1, 'Frutas'),
  f('taco-239', 'fruta', ['porção de morango', 120], [120, 120], 120, 'vV', 3, 'Frutas'),
  f('taco-256', 'fruta', ['cacho pequeno de uva', 100], [100, 100], 100, 'vVr', 2, 'Frutas'),
  // gordura
  f('taco-260', 'gordura', ['colher de chá de azeite', 4], [4, 16], 4, 'vVr', 1, 'Azeite'),
];

// Porção máxima que alguém come de verdade numa refeição (g). Legumes e frutas podem ir a 2 porções.
const REAL_MAX: Record<string, number> = {
  pao: 100, 'taco-52': 100, 'taco-533': 210, 'taco-551': 100, aveia: 60, 'taco-13': 42,
  arroz: 270, 'taco-1': 270, macarrao: 330, 'batata-doce': 300, 'taco-91': 280, 'taco-129': 250,
  feijao: 172, 'taco-567': 172, 'taco-577': 180,
  frango: 200, 'taco-398': 210, carne: 180, 'taco-326': 180, 'taco-304': 200, 'taco-277': 120, 'taco-319': 126,
  ovo: 150, 'taco-490': 150, queijo: 60, 'taco-463': 60, whey: 45, 'taco-584': 250, 'taco-260': 16,
};
for (const f of DIET_FOODS) {
  if (REAL_MAX[f.id] != null) f.max = Math.max(f.min, Math.min(f.max, REAL_MAX[f.id]));
  if (f.role === 'vegetal' || f.role === 'fruta') f.max = Math.max(f.max, f.unit.g * 2);
}

export const ROLE_LABEL: Record<DietRole, string> = {
  carbo_cafe: 'Pão ou cereal', proteina_cafe: 'Proteína', carbo: 'Carboidrato', leguminosa: 'Feijão ou grão', proteina: 'Proteína',
  vegetal: 'Legumes e verduras', fruta: 'Fruta', laticinio: 'Leite ou iogurte', bebida: 'Bebida', gordura: 'Azeite',
};

// Nome de prato, não de tabela: "Tomate", não "Tomate, com semente, cru".
export const DIET_NAME: Record<string, string> = {
  'taco-52': 'Pão integral', 'taco-533': 'Cuscuz', 'taco-551': 'Tapioca', 'taco-13': 'Biscoito cream cracker',
  'taco-490': 'Ovo mexido ou frito', 'taco-463': 'Mussarela', 'taco-584': 'Tofu',
  'taco-1': 'Arroz integral', 'taco-91': 'Batata inglesa', 'taco-129': 'Mandioca',
  'taco-567': 'Feijão preto', 'taco-577': 'Lentilha',
  'taco-398': 'Coxa de frango', 'taco-326': 'Carne moída', 'taco-304': 'Peixe (pescada)', 'taco-277': 'Atum em lata', 'taco-319': 'Sardinha em lata',
  'taco-157': 'Tomate', 'taco-100': 'Brócolis', 'taco-109': 'Cenoura', 'taco-70': 'Abobrinha', 'taco-97': 'Beterraba', 'taco-112': 'Chuchu',
  'taco-222': 'Maçã', 'taco-226': 'Mamão', 'taco-214': 'Laranja', 'taco-228': 'Manga', 'taco-235': 'Melancia', 'taco-239': 'Morango', 'taco-256': 'Uva',
  'taco-260': 'Azeite de oliva', 'taco-486': 'Clara de ovo', 'taco-469': 'Ricota', 'taco-449': 'Iogurte desnatado', pts: 'Proteína de soja (PTS)', 'grao-bico': 'Grão-de-bico',
};
export const dietName = (id: string, fallback: string) => DIET_NAME[id] ?? fallback;

// Fibra alimentar (g por 100 g), valores aproximados da Tabela TACO (4ª ed.) para os alimentos do
// cardápio. Usada para a meta de fibra (≥ 14 g a cada 1.000 kcal) na montagem e na auditoria.
export const FIBER100: Record<string, number> = {
  pao: 2.3, 'taco-52': 6.9, 'taco-533': 2.1, 'taco-551': 0, aveia: 9.1, 'taco-13': 3.1,
  ovo: 0, 'taco-490': 0, queijo: 0, 'taco-463': 0, whey: 0, 'pasta-amendoim': 8, 'taco-584': 0.8,
  iogurte: 0, leite: 0, 'leite-desnatado': 0, 'bebida-vegetal': 0.4, cafe: 0, 'cafe-preto': 0,
  arroz: 1.6, 'taco-1': 2.7, macarrao: 1.5, 'batata-doce': 2.2, 'taco-91': 1.3, 'taco-129': 1.6,
  feijao: 8.5, 'taco-567': 8.4, 'taco-577': 7.9,
  frango: 0, 'taco-398': 0, carne: 0, 'taco-326': 0, 'taco-304': 0, 'taco-277': 0, 'taco-319': 0,
  salada: 2.0, 'taco-157': 1.2, 'taco-100': 3.4, 'taco-109': 2.6, 'taco-70': 1.6, 'taco-97': 1.9, 'taco-112': 1.0,
  banana: 2.0, 'taco-222': 1.3, 'taco-226': 1.0, 'taco-214': 0.8, 'taco-228': 1.6, 'taco-235': 0.1, 'taco-239': 1.7, 'taco-256': 0.9,
  'taco-260': 0, 'taco-486': 0, 'taco-469': 0, 'taco-449': 0, pts: 5, 'grao-bico': 7.6,
};
