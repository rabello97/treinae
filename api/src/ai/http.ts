import { config } from '../config.js';
import type { AIProvider, ChatInput, ChatOutput, CoachAction, GuideInput, MealPhotoInput, PlanInput } from './types.js';

const PLAN_SYSTEM = `Você é um personal trainer. Monte um plano semanal em JSON, sem texto fora do JSON.
Regras: use SOMENTE exercise_id da lista "eligible"; crie exatamente "workouts" treinos com code A, B, C, D na ordem;
cada treino entre 3 e 8 exercícios; sets 1–6; rep_min ≤ rep_max entre 1 e 30; rest_seconds entre 30 e 240;
o tempo de cada treino (séries × (40 s + descanso)) não pode passar de minutesPerSession;
se conservative = true, no máximo 3 séries e nada até a falha. Não defina carga em kg.
Formato: {"workouts":[{"code":"A","name":"...","focus":["peito"],"exercises":[{"exercise_id":"...","sets":3,"rep_min":8,"rep_max":12,"rest_seconds":90}]}],"coach_note":"até 200 caracteres"}`;

const CHAT_SYSTEM = `Você é o assistente do app Treinaê: personal trainer e nutricionista. Responda em português do Brasil, em no máximo 4 frases, com tom próximo e direto.
Use o contexto (treino, "nutrition" com meta, o que já comeu hoje, o que falta e o cardápio do dia) para dar respostas concretas, com quantidades em medidas caseiras (colheres, conchas, unidades) e gramas.
Para dieta: siga as restrições da pessoa, prefira comida comum do Brasil, não prescreva dietas extremas, jejum longo, menos de 1.200 kcal ou suplementos além de whey/creatina. Se houver doença, gravidez, remédio ou sinais de transtorno alimentar, oriente a procurar nutricionista ou médico.
Você não é médico: diante de dor, recomende parar o exercício. Use as ferramentas só quando a pessoa pedir para mudar o treino.`;

const GUIDE_SYSTEM = `Você é um personal trainer. Escreva o passo a passo de execução do exercício em português do Brasil, em JSON, sem texto fora do JSON.
Formato: {"cues":["..."],"mistakes":["..."]}. cues: 3 a 5 frases curtas e práticas, na ordem da execução (posição inicial, movimento, respiração/controle).
mistakes: 2 a 3 erros comuns. Cada frase com no máximo 110 caracteres. Não invente cargas nem números de repetições.`;

const PHOTO_SYSTEM = `Você é nutricionista. Olhe a foto do prato e liste o que dá para ver, com o peso estimado em gramas de cada item, em JSON, sem texto fora do JSON.
Use nomes simples em português do Brasil, como numa tabela de alimentos (ex.: "arroz branco cozido", "feijão carioca cozido", "tilápia grelhada", "alface", "batata frita").
Estime pelo tamanho do prato (prato raso ≈ 26 cm), talheres e copos. Inclua molhos e óleo visível. Não invente o que não aparece.
Formato: {"items":[{"name":"...","grams":120,"kcal":150,"protein_g":20,"carbs_g":0,"fat_g":5}],"confidence":"alta|media|baixa","note":"até 120 caracteres"}
Se não for comida, responda {"items":[],"confidence":"baixa","note":"Não encontrei comida na foto."}`;

const TOOLS = [
  { name: 'bump_remaining_sets', description: 'Aumenta a carga das séries restantes do exercício atual', params: { kg_delta: { type: 'number', description: 'kg a somar (entre 1 e 5)' } }, required: ['kg_delta'] },
  { name: 'reduce_remaining_sets', description: 'Reduz a carga das séries restantes em percentual', params: { percent: { type: 'number', description: 'entre 5 e 30' } }, required: ['percent'] },
  { name: 'drop_set', description: 'Remove a última série pendente do exercício atual', params: {}, required: [] },
  { name: 'suggest_swap', description: 'Sugere trocar o exercício atual por outro do catálogo', params: { exercise_id: { type: 'string' } }, required: ['exercise_id'] },
];

function extractJson(text: string) {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('resposta sem JSON');
  return JSON.parse(text.slice(start, end + 1));
}

function contextBlock(input: ChatInput) {
  return `Contexto (JSON): ${JSON.stringify({ ...input.context, trocas_permitidas: input.allowedSwapIds.slice(0, 12) })}`;
}

async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs = 45000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!r.ok) throw new Error(`IA respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return await r.json() as any;
  } finally { clearTimeout(t); }
}

export function anthropicProvider(): AIProvider {
  const model = config.AI_MODEL || 'claude-haiku-5-5';
  const headers = { 'x-api-key': config.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' };
  const call = (body: unknown) => post('https://api.anthropic.com/v1/messages', headers, { model, max_tokens: 2000, ...(body as object) });
  return {
    name: 'anthropic', model,
    async generatePlan(input: PlanInput) {
      const r = await call({ system: PLAN_SYSTEM, messages: [{ role: 'user', content: JSON.stringify(input) }] });
      return extractJson(r.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join(''));
    },
    async exerciseGuide(ex: GuideInput) {
      const r = await call({ max_tokens: 600, system: GUIDE_SYSTEM, messages: [{ role: 'user', content: JSON.stringify(ex) }] });
      return extractJson(r.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join(''));
    },
    async mealPhoto(img: MealPhotoInput) {
      const r = await call({ max_tokens: 900, system: PHOTO_SYSTEM, messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.base64 } },
        { type: 'text', text: img.hint ? `Observação de quem comeu: ${img.hint}` : 'Liste os alimentos do prato.' },
      ] }] });
      return extractJson(r.content?.find((c: { type: string }) => c.type === 'text')?.text ?? '');
    },
    async note(prompt: string) {
      const r = await call({ max_tokens: 200, system: CHAT_SYSTEM, messages: [{ role: 'user', content: prompt }] });
      return r.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('').trim() || null;
    },
    async chat(input: ChatInput): Promise<ChatOutput> {
      const r = await call({
        max_tokens: 400,
        system: `${CHAT_SYSTEM}\n${contextBlock(input)}`,
        tools: TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: { type: 'object', properties: t.params, required: t.required } })),
        messages: [...input.history.map((h) => ({ role: h.role, content: h.text })), { role: 'user', content: input.text }],
      });
      const text = r.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('').trim();
      const actions = r.content.filter((c: any) => c.type === 'tool_use').map((c: any) => ({ name: c.name, args: c.input })) as CoachAction[];
      return { text: text || 'Feito.', actions, tokensIn: r.usage?.input_tokens, tokensOut: r.usage?.output_tokens };
    },
  };
}

export function openaiProvider(): AIProvider {
  const model = config.AI_MODEL || 'gpt-4.1-mini';
  const headers = { Authorization: `Bearer ${config.OPENAI_API_KEY}` };
  const call = (body: unknown) => post('https://api.openai.com/v1/chat/completions', headers, { model, ...(body as object) });
  return {
    name: 'openai', model,
    async generatePlan(input: PlanInput) {
      const r = await call({ response_format: { type: 'json_object' }, messages: [{ role: 'system', content: PLAN_SYSTEM }, { role: 'user', content: JSON.stringify(input) }] });
      return extractJson(r.choices[0].message.content);
    },
    async exerciseGuide(ex: GuideInput) {
      const r = await call({ max_tokens: 600, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: GUIDE_SYSTEM }, { role: 'user', content: JSON.stringify(ex) }] });
      return extractJson(r.choices[0].message.content);
    },
    async mealPhoto(img: MealPhotoInput) {
      const r = await call({ max_tokens: 900, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: PHOTO_SYSTEM }, { role: 'user', content: [
        { type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${img.base64}` } },
        { type: 'text', text: img.hint ? `Observação de quem comeu: ${img.hint}` : 'Liste os alimentos do prato.' },
      ] }] });
      return extractJson(r.choices?.[0]?.message?.content ?? '');
    },
    async note(prompt: string) {
      const r = await call({ max_tokens: 200, messages: [{ role: 'system', content: CHAT_SYSTEM }, { role: 'user', content: prompt }] });
      return r.choices[0].message.content?.trim() || null;
    },
    async chat(input: ChatInput): Promise<ChatOutput> {
      const r = await call({
        max_tokens: 400,
        tools: TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: { type: 'object', properties: t.params, required: t.required } } })),
        messages: [
          { role: 'system', content: `${CHAT_SYSTEM}\n${contextBlock(input)}` },
          ...input.history.map((h) => ({ role: h.role, content: h.text })),
          { role: 'user', content: input.text },
        ],
      });
      const m = r.choices[0].message;
      const actions = (m.tool_calls ?? []).map((c: any) => ({ name: c.function.name, args: JSON.parse(c.function.arguments || '{}') })) as CoachAction[];
      return { text: (m.content ?? '').trim() || 'Feito.', actions, tokensIn: r.usage?.prompt_tokens, tokensOut: r.usage?.completion_tokens };
    },
  };
}
