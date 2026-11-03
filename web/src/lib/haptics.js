// Pontos de haptics via Vibration API: funciona no Android (Chrome, PWA instalado).
// O Safari do iOS não expõe vibração para a web, então lá fica silencioso — o feedback
// visual de cada ponto continua igual.
//
// Regra: haptic dispara no MESMO frame do evento visual que o causou.
const vib = (p) => { try { navigator.vibrate?.(p); } catch { /* sem suporte */ } };

export const haptics = {
  tap:       () => vib(6),          // seleção leve: chips, toggles, abas
  snap:      () => vib(10),         // sheet encaixando, troca de exercício
  success:   () => vib([12, 40, 18]), // série concluída
  restDone:  () => vib([20, 60, 20]), // fim do descanso
  record:    () => vib([15, 30, 15, 30, 30]), // novo recorde
  warning:   () => vib([30, 50, 30]),
};
