// Versão atual dos documentos. Mudou o texto? Crie uma versão nova: quem aceitou a anterior
// precisa aceitar de novo (o app pede no próximo login).
export const TERMS_VERSION = '2026-11-03';
export const PRIVACY_VERSION = '2026-11-03';
export const HEALTH_CONSENT_VERSION = '2026-11-03';

export const LEGAL = [
  { slug: 'termos', version: TERMS_VERSION, title: 'Termos de uso', sections: [
    { title: '1. O serviço', body: 'O Treinaê oferece planos de treino e orientações geradas por regras e por inteligência artificial, além de registro de treinos e alimentação.' },
    { title: '2. Não é aconselhamento médico', body: 'As recomendações do app não substituem avaliação de médico, fisioterapeuta, nutricionista ou profissional de educação física. Você é responsável por respeitar seus limites e interromper qualquer exercício que cause dor.' },
    { title: '3. Conta e Conta Família', body: 'O titular da conta responde pelos perfis criados nela. Cada pessoa aceita o uso dos próprios dados de saúde. Nesta versão o app é destinado apenas a maiores de 18 anos.' },
    { title: '4. Assinatura', body: 'Planos pagos renovam automaticamente até serem cancelados em Perfil › Assinatura, com pelo menos 24 horas de antecedência do fim do período.' },
    { title: '5. Cancelamento e exclusão', body: 'Você pode excluir sua conta a qualquer momento pelo app, em Perfil › Conta › Excluir conta.' },
  ] },
  { slug: 'privacidade', version: PRIVACY_VERSION, title: 'Política de privacidade', sections: [
    { title: 'Quais dados coletamos', body: 'Dados de cadastro (nome, e-mail), respostas da anamnese (data de nascimento, sexo, medidas, limitações, prontidão para atividade física), dores relatadas, treinos e refeições registrados.' },
    { title: 'Para que usamos', body: 'Só para montar, ajustar e mostrar seus treinos e sua evolução. Dados de saúde são dados pessoais sensíveis, tratados com base no seu consentimento (LGPD, art. 11), dado por cada pessoa para o próprio perfil.' },
    { title: 'Com quem compartilhamos', body: 'Com provedores de infraestrutura e de IA estritamente necessários para o funcionamento do app, sob contrato e sem uso dos dados para treinar modelos. Para a IA enviamos só o mínimo necessário, sem nome nem e-mail. Não vendemos seus dados.' },
    { title: 'Como protegemos', body: 'Conexão criptografada, respostas da anamnese e exportações criptografadas no banco, e acesso a cada perfil restrito às contas autorizadas.' },
    { title: 'Seus direitos', body: 'Acessar, corrigir, exportar e excluir seus dados, e revogar consentimentos, direto no app ou pelo e-mail rodrigo.azevedo.rabello@gmail.com.' },
    { title: 'Retenção', body: 'Mantemos seus dados enquanto a conta existir. Ao excluir a conta, o acesso é bloqueado na hora e apagamos tudo em até 30 dias, exceto o que a lei exigir guardar.' },
  ] },
];
