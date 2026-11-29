import type { SegmentDefinition } from '@/lib/segments/types';

// Stage colours line up with the app's default palette (001 pipeline
// seeds use #3b82f6). Won is green, Lost is red/gray.
const BLUE = '#3b82f6';
const INDIGO = '#6366f1';
const VIOLET = '#8b5cf6';
const AMBER = '#f59e0b';
const ORANGE = '#f97316';
const TEAL = '#14b8a6';
const GREEN = '#22c55e';
const RED = '#ef4444';

/**
 * Imobiliárias — 8 stages matching the Woodesk commercial funnel,
 * with the fields a corretor actually records on a lead.
 */
export const imobiliarias: SegmentDefinition = {
  id: 'imobiliarias',
  name: 'Imobiliária e Corretores',
  shortDescription: 'Funil de imóveis, visitas agendadas, IA corretora e módulo ImobIA.',
  category: 'local_business',
  iconName: 'Building2',
  defaultModules: [
    'crm',
    'inbox',
    'tasks',
    'ai_agents',
    'automations',
    'broadcasts',
    'real_estate',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  verticalModule: 'real_estate',
  recommendedAgentTemplateIds: ['local_real_estate'],
  pipelineName: 'Funil imobiliário',
  stages: [
    { key: 'novo_lead', name: 'Novo lead', color: BLUE },
    { key: 'em_atendimento', name: 'Em atendimento', color: INDIGO },
    { key: 'qualificado', name: 'Qualificado', color: VIOLET },
    { key: 'visita_agendada', name: 'Visita agendada', color: AMBER },
    { key: 'proposta', name: 'Proposta', color: ORANGE },
    { key: 'negociacao', name: 'Negociação', color: TEAL },
    { key: 'ganho', name: 'Ganho', color: GREEN, isWon: true },
    { key: 'perdido', name: 'Perdido', color: RED, isLost: true },
  ],
  fields: [
    {
      key: 'compra_ou_locacao',
      name: 'Compra ou locação',
      type: 'select',
      options: ['Compra', 'Locação'],
    },
    { key: 'tipo_imovel', name: 'Tipo de imóvel', type: 'text' },
    { key: 'regiao_interesse', name: 'Região de interesse', type: 'text' },
    { key: 'faixa_investimento', name: 'Faixa de investimento', type: 'currency' },
    { key: 'prazo', name: 'Prazo', type: 'text' },
    {
      key: 'interesse_financiamento',
      name: 'Interesse em financiamento',
      type: 'select',
      options: ['Sim', 'Não', 'A avaliar'],
    },
    { key: 'imovel_interesse', name: 'Imóvel de interesse', type: 'text' },
    { key: 'corretor_responsavel', name: 'Corretor responsável', type: 'user' },
    { key: 'origem', name: 'Origem', type: 'select' },
    { key: 'data_visita', name: 'Data da visita', type: 'date' },
    { key: 'proxima_acao', name: 'Próxima ação', type: 'text' },
    { key: 'motivo_perda', name: 'Motivo de perda', type: 'select' },
  ],
  lossReasons: [
    'Preço acima do orçamento',
    'Sem retorno',
    'Comprou com concorrente',
    'Financiamento reprovado',
    'Perfil não atende',
    'Imóvel indisponível',
    'Desistiu',
    'Outro',
  ],
  origins: [
    'WhatsApp',
    'Instagram',
    'Facebook',
    'Site',
    'Portal imobiliário',
    'Indicação',
    'Meta Ads',
    'Google',
    'Outro',
  ],
};

/** Clínicas e consultórios — captação, agendamento e retorno. */
export const clinicas: SegmentDefinition = {
  id: 'clinicas',
  name: 'Clínicas, Odonto e Estética',
  shortDescription: 'Triagem de pacientes, agendamentos, campanhas de retorno e ClínicaIA.',
  category: 'local_business',
  iconName: 'HeartPulse',
  defaultModules: [
    'crm',
    'inbox',
    'tasks',
    'ai_agents',
    'automations',
    'broadcasts',
    'medical_clinic',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  verticalModule: 'medical_clinic',
  recommendedAgentTemplateIds: ['local_dental_clinic', 'local_aesthetic_clinic'],
  pipelineName: 'Funil de pacientes',
  stages: [
    { key: 'novo_lead', name: 'Novo contato', color: BLUE },
    { key: 'triagem', name: 'Triagem', color: INDIGO },
    { key: 'agendamento', name: 'Agendamento', color: VIOLET },
    { key: 'confirmado', name: 'Consulta confirmada', color: AMBER },
    { key: 'realizado', name: 'Atendimento realizado', color: TEAL },
    { key: 'recorrente', name: 'Retorno/recorrência', color: GREEN, isWon: true },
    { key: 'perdido', name: 'Sem agendamento', color: RED, isLost: true },
  ],
  fields: [
    { key: 'especialidade', name: 'Especialidade', type: 'text' },
    { key: 'procedimento_interesse', name: 'Procedimento de interesse', type: 'text' },
    { key: 'profissional', name: 'Profissional', type: 'user' },
    { key: 'data_agendamento', name: 'Data do agendamento', type: 'date' },
    { key: 'origem', name: 'Origem', type: 'select' },
    { key: 'proxima_acao', name: 'Próxima ação', type: 'text' },
  ],
  lossReasons: ['Preço', 'Sem agenda', 'Sem retorno', 'Desistiu', 'Outro'],
  origins: ['WhatsApp', 'Google', 'Instagram', 'Indicação', 'Site', 'Outro'],
};

/** Escritórios de advocacia — triagem, consulta e contratação. */
export const advocacia: SegmentDefinition = {
  id: 'advocacia',
  name: 'Advocacia e Jurídico',
  shortDescription: 'Triagem de casos, agendamento de consultas, tarefas e AdvogadoIA.',
  category: 'local_business',
  iconName: 'Gavel',
  defaultModules: [
    'crm',
    'inbox',
    'tasks',
    'ai_agents',
    'automations',
    'legal_services',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  verticalModule: 'legal_services',
  recommendedAgentTemplateIds: ['local_law_firm'],
  pipelineName: 'Funil jurídico',
  stages: [
    { key: 'novo_contato', name: 'Novo contato', color: BLUE },
    { key: 'triagem', name: 'Triagem', color: INDIGO },
    { key: 'consulta_agendada', name: 'Consulta agendada', color: VIOLET },
    { key: 'proposta', name: 'Proposta enviada', color: AMBER },
    { key: 'contratado', name: 'Contratado', color: GREEN, isWon: true },
    { key: 'perdido', name: 'Não contratado', color: RED, isLost: true },
  ],
  fields: [
    {
      key: 'area_juridica',
      name: 'Área jurídica',
      type: 'select',
      options: [
        'Cível',
        'Trabalhista',
        'Família',
        'Empresarial',
        'Previdenciária',
        'Criminal',
        'Outra',
      ],
    },
    { key: 'tipo_demanda', name: 'Tipo de demanda', type: 'text' },
    { key: 'urgencia', name: 'Urgência', type: 'select', options: ['Baixa', 'Média', 'Alta'] },
    { key: 'consulta_agendada_em', name: 'Consulta agendada em', type: 'date' },
    { key: 'advogado_responsavel', name: 'Advogado responsável', type: 'user' },
    { key: 'proxima_acao', name: 'Próxima ação', type: 'text' },
  ],
  lossReasons: ['Sem urgência', 'Honorários', 'Sem retorno', 'Fora da área', 'Outro'],
  origins: ['WhatsApp', 'Google', 'Indicação', 'Site', 'Instagram', 'Outro'],
};

/** Oficinas e serviços automotivos — orçamento, aprovação e revisão. */
export const automotivo: SegmentDefinition = {
  id: 'automotivo',
  name: 'Automotivo e Oficinas',
  shortDescription: 'Orçamentos por placa/veículo, lembretes de revisão e AutoIA.',
  category: 'local_business',
  iconName: 'Car',
  defaultModules: [
    'crm',
    'inbox',
    'tasks',
    'automations',
    'broadcasts',
    'automotive',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  verticalModule: 'automotive',
  recommendedAgentTemplateIds: ['local_auto_repair'],
  pipelineName: 'Funil automotivo',
  stages: [
    { key: 'novo_contato', name: 'Novo contato', color: BLUE },
    { key: 'diagnostico', name: 'Diagnóstico', color: INDIGO },
    { key: 'orcamento', name: 'Orçamento enviado', color: AMBER },
    { key: 'aprovado', name: 'Serviço aprovado', color: VIOLET },
    { key: 'em_execucao', name: 'Em execução', color: TEAL },
    { key: 'concluido', name: 'Concluído', color: GREEN, isWon: true },
    { key: 'perdido', name: 'Não aprovado', color: RED, isLost: true },
  ],
  fields: [
    { key: 'placa', name: 'Placa', type: 'text' },
    { key: 'veiculo', name: 'Veículo', type: 'text' },
    { key: 'servico', name: 'Serviço solicitado', type: 'text' },
    { key: 'valor_orcamento', name: 'Valor do orçamento', type: 'currency' },
    { key: 'data_entrega', name: 'Data prevista de entrega', type: 'date' },
    { key: 'proxima_acao', name: 'Próxima ação', type: 'text' },
  ],
  lossReasons: ['Preço', 'Sem retorno', 'Prazo', 'Fez em outro local', 'Outro'],
  origins: ['WhatsApp', 'Google', 'Indicação', 'Instagram', 'Site', 'Outro'],
};

/** Barbearias, salões e estética rápida. */
export const barbearia: SegmentDefinition = {
  id: 'barbearia',
  name: 'Barbearia, Salão e Beleza',
  shortDescription: 'Agendamento automático pelo WhatsApp, reativação e BarbeariaIA.',
  category: 'local_business',
  iconName: 'Scissors',
  defaultModules: [
    'crm',
    'inbox',
    'ai_agents',
    'automations',
    'broadcasts',
    'barbershop',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  verticalModule: 'barbershop',
  recommendedAgentTemplateIds: ['local_barber_salon'],
  pipelineName: 'Funil de agendamentos',
  stages: [
    { key: 'novo_contato', name: 'Novo contato', color: BLUE },
    { key: 'escolhendo_horario', name: 'Escolhendo horário', color: INDIGO },
    { key: 'agendado', name: 'Horário agendado', color: VIOLET },
    { key: 'atendido', name: 'Atendimento concluído', color: GREEN, isWon: true },
    { key: 'faltou', name: 'Não compareceu', color: RED, isLost: true },
  ],
  fields: [
    { key: 'servico', name: 'Serviço', type: 'text' },
    { key: 'profissional', name: 'Profissional', type: 'user' },
    { key: 'frequencia', name: 'Frequência', type: 'select', options: ['Semanal', 'Quinzenal', 'Mensal', 'Avulso'] },
    { key: 'origem', name: 'Origem', type: 'select' },
  ],
  lossReasons: ['Sem horário compatível', 'Preço', 'Desistiu', 'Não compareceu', 'Outro'],
  origins: ['WhatsApp', 'Instagram', 'Google', 'Indicação', 'Passante', 'Outro'],
};

/** Home Care — atendimento domiciliar recorrente. */
export const homeCare: SegmentDefinition = {
  id: 'home_care',
  name: 'Home Care e Saúde Domiciliar',
  shortDescription: 'Avaliação de demanda familiar, propostas recorrentes e lembretes.',
  category: 'local_business',
  iconName: 'HeartHandshake',
  defaultModules: [
    'crm',
    'inbox',
    'tasks',
    'ai_agents',
    'automations',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  pipelineName: 'Funil Home Care',
  stages: [
    { key: 'novo_lead', name: 'Novo lead', color: BLUE },
    { key: 'em_atendimento', name: 'Em atendimento', color: INDIGO },
    { key: 'orcamento', name: 'Orçamento enviado', color: AMBER },
    { key: 'contratado', name: 'Contratado', color: GREEN, isWon: true },
    { key: 'perdido', name: 'Perdido', color: RED, isLost: true },
  ],
  fields: [
    { key: 'tipo_servico', name: 'Tipo de serviço', type: 'text' },
    {
      key: 'periodicidade',
      name: 'Periodicidade',
      type: 'select',
      options: ['Avulso', 'Semanal', 'Quinzenal', 'Mensal'],
    },
    { key: 'endereco', name: 'Endereço', type: 'text' },
    { key: 'valor_mensal', name: 'Valor mensal', type: 'currency' },
    { key: 'proxima_acao', name: 'Próxima ação', type: 'text' },
  ],
  lossReasons: ['Preço', 'Sem retorno', 'Fora da área', 'Contratou concorrente', 'Outro'],
  origins: ['WhatsApp', 'Indicação', 'Site', 'Meta Ads', 'Google', 'Outro'],
};

/** Vendas B2B, agências e consultorias outbound. */
export const vendasB2b: SegmentDefinition = {
  id: 'vendas_b2b',
  name: 'Vendas B2B e Consultorias',
  shortDescription: 'Prospecção B2B, Radar CNPJ, cadências, chamadas, funis e IA SDR.',
  category: 'b2b',
  iconName: 'Compass',
  defaultModules: [
    'crm',
    'inbox',
    'tasks',
    'prospecting',
    'cadences',
    'radar_cnpj',
    'ai_agents',
    'automations',
    'flows',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  pipelineName: 'Funil comercial B2B',
  stages: [
    { key: 'prospeccao', name: 'Prospecção', color: BLUE },
    { key: 'conectado', name: 'Conectado', color: INDIGO },
    { key: 'diagnostico', name: 'Diagnóstico / Reunião', color: VIOLET },
    { key: 'proposta', name: 'Proposta enviada', color: AMBER },
    { key: 'negociacao', name: 'Negociação', color: ORANGE },
    { key: 'ganho', name: 'Contrato fechado', color: GREEN, isWon: true },
    { key: 'perdido', name: 'Perdido', color: RED, isLost: true },
  ],
  fields: [
    { key: 'empresa', name: 'Empresa / Razão social', type: 'text' },
    { key: 'cnpj', name: 'CNPJ', type: 'text' },
    { key: 'cargo_decisor', name: 'Cargo do decisor', type: 'text' },
    { key: 'ticket_estimado', name: 'Ticket estimado', type: 'currency' },
    { key: 'proxima_acao', name: 'Próxima ação', type: 'text' },
  ],
  lossReasons: ['Sem orçamento', 'Timing', 'Concorrente', 'Sem fit (ICP)', 'Sem retorno', 'Outro'],
  origins: ['Prospecção ativa', 'Radar CNPJ', 'LinkedIn', 'Indicação', 'Site', 'WhatsApp', 'Outro'],
};

/** Prestadores de serviços gerais. */
export const servicos: SegmentDefinition = {
  id: 'servicos',
  name: 'Prestadores de Serviços',
  shortDescription: 'Orçamentos, acompanhamento de execução, tarefas e campanhas.',
  category: 'local_business',
  iconName: 'Briefcase',
  defaultModules: [
    'crm',
    'inbox',
    'tasks',
    'ai_agents',
    'automations',
    'broadcasts',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  pipelineName: 'Funil de serviços',
  stages: [
    { key: 'novo_lead', name: 'Novo lead', color: BLUE },
    { key: 'em_atendimento', name: 'Em atendimento', color: INDIGO },
    { key: 'orcamento', name: 'Orçamento', color: AMBER },
    { key: 'execucao', name: 'Em execução', color: TEAL },
    { key: 'ganho', name: 'Ganho', color: GREEN, isWon: true },
    { key: 'perdido', name: 'Perdido', color: RED, isLost: true },
  ],
  fields: [
    { key: 'servico', name: 'Serviço', type: 'text' },
    { key: 'valor_estimado', name: 'Valor estimado', type: 'currency' },
    { key: 'prazo', name: 'Prazo', type: 'text' },
    { key: 'proxima_acao', name: 'Próxima ação', type: 'text' },
  ],
  lossReasons: ['Preço', 'Sem retorno', 'Prazo', 'Contratou concorrente', 'Outro'],
  origins: ['WhatsApp', 'Indicação', 'Site', 'Meta Ads', 'Google', 'Outro'],
};

/** Infoprodutos, mentorias e lançamentos digitais. */
export const infoprodutos: SegmentDefinition = {
  id: 'infoprodutos',
  name: 'Infoprodutos e Lançamentos',
  shortDescription: 'Funis visuais, disparos em massa, automações e recuperação de checkout.',
  category: 'digital',
  iconName: 'Rocket',
  defaultModules: [
    'crm',
    'inbox',
    'flows',
    'broadcasts',
    'automations',
    'ai_agents',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  pipelineName: 'Funil de conversão digital',
  stages: [
    { key: 'lead_capturado', name: 'Lead capturado', color: BLUE },
    { key: 'engajado', name: 'Engajado no funil', color: INDIGO },
    { key: 'checkout', name: 'Iniciou checkout', color: AMBER },
    { key: 'comprador', name: 'Compra confirmada', color: GREEN, isWon: true },
    { key: 'perdido', name: 'Não converteu', color: RED, isLost: true },
  ],
  fields: [
    { key: 'produto', name: 'Produto / Oferta', type: 'text' },
    { key: 'utm_source', name: 'Canal de aquisição', type: 'text' },
    { key: 'valor_oferta', name: 'Valor da oferta', type: 'currency' },
    { key: 'status_pagamento', name: 'Status de pagamento', type: 'select', options: ['Novo', 'Pix pendente', 'Boleto pendente', 'Recusado', 'Pago'] },
  ],
  lossReasons: ['Preço', 'Cartão recusado', 'Sem tempo agora', 'Objeção de confiança', 'Outro'],
  origins: ['Meta Ads', 'YouTube', 'Instagram', 'Tráfego Orgânico', 'Afiliado', 'WhatsApp', 'Outro'],
};

/** Comércio local, lojas, varejo e delivery. */
export const comercioLocal: SegmentDefinition = {
  id: 'comercio_local',
  name: 'Comércio Local e Lojas',
  shortDescription: 'Atendimento rápido no WhatsApp, catálogo de ofertas, IA e campanhas.',
  category: 'local_business',
  iconName: 'Store',
  defaultModules: [
    'crm',
    'inbox',
    'ai_agents',
    'automations',
    'broadcasts',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  recommendedAgentTemplateIds: ['local_restaurant_delivery'],
  pipelineName: 'Funil de pedidos e vendas',
  stages: [
    { key: 'novo_cliente', name: 'Novo cliente', color: BLUE },
    { key: 'orcamento', name: 'Pedido / Orçamento', color: INDIGO },
    { key: 'pagamento', name: 'Aguardando pagamento', color: AMBER },
    { key: 'entregue', name: 'Venda concluída', color: GREEN, isWon: true },
    { key: 'cancelado', name: 'Não finalizado', color: RED, isLost: true },
  ],
  fields: [
    { key: 'itens', name: 'Produtos de interesse', type: 'text' },
    { key: 'entrega_ou_retirada', name: 'Entrega ou retirada', type: 'select', options: ['Entrega', 'Retirada na loja'] },
    { key: 'bairro', name: 'Bairro', type: 'text' },
    { key: 'valor_pedido', name: 'Valor do pedido', type: 'currency' },
  ],
  lossReasons: ['Frete / distância', 'Sem estoque', 'Preço', 'Desistiu', 'Outro'],
  origins: ['WhatsApp', 'Instagram', 'Google Maps', 'iFood / App', 'Loja física', 'Outro'],
};

/** Generic — the neutral fallback for any business. */
export const generico: SegmentDefinition = {
  id: 'generico',
  name: 'Outro / Comercial Padrão',
  shortDescription: 'Estrutura essencial com Inbox, CRM, Tarefas, Automações e IA.',
  category: 'general',
  iconName: 'Layers',
  defaultModules: [
    'crm',
    'inbox',
    'tasks',
    'ai_agents',
    'automations',
    'whatsapp_meta',
    'whatsapp_qr',
  ],
  pipelineName: 'Funil comercial',
  stages: [
    { key: 'novo_lead', name: 'Novo lead', color: BLUE },
    { key: 'em_atendimento', name: 'Em atendimento', color: INDIGO },
    { key: 'qualificado', name: 'Qualificado', color: VIOLET },
    { key: 'proposta', name: 'Proposta', color: AMBER },
    { key: 'ganho', name: 'Ganho', color: GREEN, isWon: true },
    { key: 'perdido', name: 'Perdido', color: RED, isLost: true },
  ],
  fields: [
    { key: 'origem', name: 'Origem', type: 'select' },
    { key: 'proxima_acao', name: 'Próxima ação', type: 'text' },
  ],
  lossReasons: ['Preço', 'Sem retorno', 'Comprou concorrente', 'Outro'],
  origins: ['WhatsApp', 'Indicação', 'Site', 'Meta Ads', 'Google', 'Outro'],
};

export const SEGMENT_DEFINITIONS: Record<SegmentDefinition['id'], SegmentDefinition> = {
  imobiliarias,
  clinicas,
  advocacia,
  automotivo,
  barbearia,
  home_care: homeCare,
  vendas_b2b: vendasB2b,
  servicos,
  infoprodutos,
  comercio_local: comercioLocal,
  generico,
};
