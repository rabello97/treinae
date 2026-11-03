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
  f('pao', 'carbo_cafe', ['pão francês', 50], [50, 200], 25, 'vVGr', 1, 'Pães e cereais'),
  f('taco-52', 'carbo_cafe', ['fatia de pão integral', 25], [50, 125], 25, 'vVGr', 2, 'Pães e cereais'),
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
  // laticínios / bebidas
  f('iogurte', 'laticinio', ['pote de iogurte natural', 170], [170, 170], 170, 'vLr', 2, 'Leite e iogurte'),
  f('leite', 'laticinio', ['copo de leite', 200], [200, 300], 100, 'vLr', 1, 'Leite e iogurte'),
  f('leite-desnatado', 'laticinio', ['copo de leite desnatado', 200], [200, 300], 100, 'vLr', 1, 'Leite e iogurte'),
  f('bebida-vegetal', 'laticinio', ['copo de bebida de soja', 200], [200, 300], 100, 'vVr', 2, 'Leite e iogurte'),
  f('cafe', 'bebida', ['xícara de café com leite', 200], [200, 200], 200, 'vLr', 1, 'Leite e iogurte'),
  f('cafe-preto', 'bebida', ['xícara de café', 100], [100, 100], 100, 'vVr', 1, 'Leite e iogurte'),
  // almoço/jantar: carboidrato
  f('arroz', 'carbo', ['colher de servir de arroz', 45], [90, 450], 45, 'vV', 1, 'Arroz, massas e raízes'),
  f('taco-1', 'carbo', ['colher de servir de arroz integral', 45], [90, 450], 45, 'vV', 1, 'Arroz, massas e raízes'),
  f('macarrao', 'carbo', ['pegador de macarrão', 110], [110, 440], 55, 'vVG', 1, 'Arroz, massas e raízes'),
  f('batata-doce', 'carbo', ['batata-doce média', 150], [75, 450], 75, 'vV', 1, 'Arroz, massas e raízes'),
  f('taco-91', 'carbo', ['batata inglesa média', 140], [140, 560], 70, 'vV', 1, 'Arroz, massas e raízes'),
  f('taco-129', 'carbo', ['pedaço de mandioca', 100], [100, 400], 50, 'vV', 1, 'Arroz, massas e raízes'),
  // leguminosas
  f('feijao', 'leguminosa', ['concha de feijão', 86], [86, 258], 43, 'vV', 1, 'Feijão e grãos'),
  f('taco-567', 'leguminosa', ['concha de feijão preto', 86], [86, 258], 43, 'vV', 1, 'Feijão e grãos'),
  f('taco-577', 'leguminosa', ['concha de lentilha', 90], [90, 270], 45, 'vV', 2, 'Feijão e grãos'),
  // proteína do almoço/jantar
  f('frango', 'proteina', ['filé de frango', 120], [80, 240], 20, '', 1, 'Carnes, peixes e ovos'),
  f('taco-398', 'proteina', ['coxa de frango sem pele', 70], [70, 210], 35, '', 1, 'Carnes, peixes e ovos'),
  f('carne', 'proteina', ['bife de patinho', 100], [80, 220], 20, '', 2, 'Carnes, peixes e ovos'),
  f('taco-326', 'proteina', ['porção de carne moída', 100], [80, 220], 20, '', 2, 'Carnes, peixes e ovos'),
  f('taco-304', 'proteina', ['filé de peixe', 120], [100, 240], 20, '', 3, 'Carnes, peixes e ovos'),
  f('taco-277', 'proteina', ['lata de atum', 120], [60, 180], 60, 'r', 2, 'Carnes, peixes e ovos'),
  f('taco-319', 'proteina', ['lata de sardinha', 84], [84, 168], 42, 'r', 1, 'Carnes, peixes e ovos'),
  f('taco-490', 'proteina', ['ovo frito', 50], [100, 200], 50, 'v', 1, 'Carnes, peixes e ovos'),
  f('taco-584', 'proteina', ['porção de tofu', 100], [100, 250], 50, 'vV', 3, 'Carnes, peixes e ovos'),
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
  f('taco-260', 'gordura', ['colher de chá de azeite', 4], [4, 16], 4, 'vVr', 2, 'Azeite'),
];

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
  'taco-260': 'Azeite de oliva',
};
export const dietName = (id: string, fallback: string) => DIET_NAME[id] ?? fallback;
