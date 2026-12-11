import { normalize } from '../lib/text.js';
import type { AIProvider, ChatInput, ChatOutput } from './types.js';

// Provedor sem IA: o plano vem do template e o chat responde com regras simples.
// É o padrão até um provedor ser escolhido (AI_PROVIDER).
export const noneProvider: AIProvider = {
  name: 'none',
  model: null,
  async generatePlan() { return null; },
  async note() { return null; },
  async exerciseGuide() { return null; },
  async mealPhoto() { return null; },
  async chat(input: ChatInput): Promise<ChatOutput> {
    const t = normalize(input.text);
    const ex = input.context.exercise;
    if (/(mais dificil|mais pesado|aumenta|subir carga)/.test(t)) {
      return { text: 'Fechado. Subo 2,5 kg nas séries restantes e mantenho as repetições. Se a última ficar muito pesada, me avisa.', actions: [{ name: 'bump_remaining_sets', args: { kg_delta: 2.5 } }] };
    }
    if (/(mais leve|muito pesado|diminui|baixa a carga|reduz)/.test(t)) {
      return { text: 'Beleza, tiro 10% da carga nas séries que faltam. Foque na execução.', actions: [{ name: 'reduce_remaining_sets', args: { percent: 10 } }] };
    }
    if (/(cansad|tirar uma serie|menos series|uma serie a menos)/.test(t)) {
      return { text: 'Tirei a última série deste exercício. Melhor treinar bem do que treinar cansado.', actions: [{ name: 'drop_set', args: {} }] };
    }
    if (/(facil demais|esta facil|ta facil)/.test(t)) {
      return { text: 'Se você termina com 3 ou mais repetições sobrando, está fácil. Nesse caso eu aumento a carga na próxima série.', actions: [] };
    }
    if (/(como faco|como faz|execucao|tecnica)/.test(t) && ex) {
      return { text: `No ${ex.name.toLowerCase()}: ${ex.cues.slice(0, 2).join('; ').toLowerCase()}.`, actions: [] };
    }
    if (/(ocupad|trocar|substitu|nao tem)/.test(t)) {
      return { text: 'Toque em "Trocar" no exercício: eu mostro as opções mais parecidas com o que tem disponível.', actions: [] };
    }
    return { text: 'Ainda estou aprendendo a responder isso. Posso ajustar a carga, tirar uma série ou explicar a execução do exercício atual.', actions: [] };
  },
};
