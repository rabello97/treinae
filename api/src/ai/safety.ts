import { normalize } from '../lib/text.js';

// Sinais de emergência: nunca vão para a IA. Resposta fixa, mandando parar e procurar atendimento.
const RED_FLAGS = [
  /dor (forte |aguda )?no peito/, /aperto no peito/, /falta de ar/, /nao consigo respirar/, /desmai/, /tontura forte/,
  /vista escur/, /formigamento no braco/, /dor no braco esquerdo/, /palpitac/, /coracao disparado/, /estalo.*(dor|nao consigo)/,
];

export function isEmergency(text: string) {
  const t = normalize(text);
  return RED_FLAGS.some((r) => r.test(t));
}

export const EMERGENCY_REPLY =
  'Pare o treino agora e sente-se. Dor no peito, falta de ar, tontura forte ou desmaio podem ser sinais de algo sério. ' +
  'Se não passar em poucos minutos ou piorar, ligue 192 (SAMU) ou procure um pronto-atendimento. Eu não consigo avaliar isso por aqui.';

export const AI_DISCLAIMER = 'Orientações geradas por IA não substituem um profissional de educação física ou de saúde.';
