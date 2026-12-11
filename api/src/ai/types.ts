export type EligibleExercise = { id: string; name: string; muscle: string; pattern: string; equipment: string };

export type PlanInput = {
  goal: string; level: string; daysPerWeek: number; minutesPerSession: number; place: string;
  conservative: boolean; workouts: number; eligible: EligibleExercise[];
};

export type ChatTurn = { role: 'user' | 'assistant'; text: string };
export type CoachAction =
  | { name: 'bump_remaining_sets'; args: { kg_delta: number } }
  | { name: 'reduce_remaining_sets'; args: { percent: number } }
  | { name: 'drop_set'; args: Record<string, never> }
  | { name: 'suggest_swap'; args: { exercise_id: string } };

export type ChatInput = {
  // contexto mínimo, sem nome nem e-mail
  context: {
    goal: string | null; level: string; limitations: string[];
    screen: string; exercise?: { id: string; name: string; cues: string[]; muscle: string } | null;
    recent?: { date: string; best: string }[];
    week?: { done: number; target: number };
    nutrition?: unknown;
  };
  history: ChatTurn[];
  text: string;
  allowedSwapIds: string[];
};

export type ChatOutput = { text: string; actions: CoachAction[]; tokensIn?: number; tokensOut?: number };

export interface AIProvider {
  name: string;
  model: string | null;
  // null = este provedor não gera plano (usa o template)
  generatePlan(input: PlanInput): Promise<unknown | null>;
  chat(input: ChatInput): Promise<ChatOutput>;
  note(prompt: string): Promise<string | null>;
  // passo a passo de um exercício do catálogo (null = sem IA)
  exerciseGuide(ex: GuideInput): Promise<unknown | null>;
  // foto do prato → alimentos e gramas estimados (null = sem IA)
  mealPhoto(img: MealPhotoInput): Promise<unknown | null>;
}

export type MealPhotoInput = { base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; hint?: string };
export type GuideInput = { name: string; name_en: string | null; muscle: string; equipment: string; category: string };
