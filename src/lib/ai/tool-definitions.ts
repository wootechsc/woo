export interface AgentToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: {
      type: 'object'
      properties: Record<string, unknown>
      required?: string[]
    }
  }
}

export const AGENT_TOOLS: AgentToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'classify_conversation',
      description:
        'Classifica a conversa como contato ou oportunidade comercial. Contato inclui follow-up, tentativa de reativação sem resposta positiva, suporte e relacionamento. Oportunidade exige sinal comercial explícito do cliente, como interesse em comprar/contratar, pedido de proposta/preço ou agendamento.',
      parameters: {
        type: 'object',
        properties: {
          classification: {
            type: 'string',
            enum: ['contact', 'opportunity'],
            description: 'contact para relacionamento sem negociação real; opportunity somente com intenção comercial clara.',
          },
          confidence: { type: 'number', description: 'Confiança entre 0 e 1.' },
          commercial_signal: { type: 'boolean', description: 'Verdadeiro apenas se o cliente demonstrou intenção comercial explícita.' },
          reason: { type: 'string', description: 'Motivo curto baseado na conversa.' },
          lifecycle: { type: 'string', enum: ['new', 'reactivation', 'existing_customer', 'support', 'unknown'] },
        },
        required: ['classification', 'confidence', 'commercial_signal', 'reason'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_availability',
      description:
        'Consulta os serviços, profissionais e horários realmente disponíveis na agenda nativa do negócio para uma data (YYYY-MM-DD). Use SEMPRE antes de confirmar um horário com o cliente.',
      parameters: {
        type: 'object',
        properties: {
          date: {
            type: 'string',
            description: "Data desejada no formato YYYY-MM-DD (ex: '2026-12-07')",
          },
          service_name: {
            type: 'string',
            description: 'Nome do serviço ou procedimento desejado (opcional)',
          },
          staff_name: {
            type: 'string',
            description: 'Nome do profissional / médico / mecânico preferido (opcional)',
          },
        },
        required: ['date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'schedule_meeting',
      description:
        'Agenda um atendimento, consulta, serviço ou reunião com o cliente na agenda nativa do CRM, vinculando serviço, profissional, recurso e campos específicos do nicho.',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: "Título do agendamento (ex: 'Troca de Óleo - João' ou 'Consulta Dermatologia - Maria')",
          },
          scheduled_start: {
            type: 'string',
            description:
              "Data e hora de início no formato ISO 8601 (ex: '2026-12-07T14:30:00-03:00')",
          },
          duration_minutes: {
            type: 'number',
            description: 'Duração em minutos (opcional se service_name for informado)',
          },
          service_name: {
            type: 'string',
            description: 'Nome do serviço cadastrado na agenda (opcional)',
          },
          staff_name: {
            type: 'string',
            description: 'Nome do profissional / médico / mecânico (opcional)',
          },
          custom_data: {
            type: 'object',
            description: 'Campos específicos do nicho coletados do cliente (ex: {"placa": "ABC-1234", "modelo": "Corolla"} ou {"convenio": "Unimed"})',
          },
          meeting_url: {
            type: 'string',
            description: 'Link da reunião online, se aplicável',
          },
          notes: {
            type: 'string',
            description: 'Anotações sobre a necessidade, sintomas ou observações do cliente',
          },
        },
        required: ['title', 'scheduled_start'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'qualify_lead',
      description:
        'Registra ou atualiza a qualificação comercial BANT (Orçamento, Decisor, Dor/Necessidade e Prazo) no CRM.',
      parameters: {
        type: 'object',
        properties: {
          budget_status: {
            type: 'string',
            enum: ['unknown', 'identified', 'approved', 'insufficient'],
            description: 'Situação de orçamento do cliente',
          },
          authority_status: {
            type: 'string',
            enum: ['unknown', 'decision_maker', 'influencer', 'gatekeeper'],
            description: 'Poder de decisão do contato',
          },
          need_summary: {
            type: 'string',
            description: 'Resumo da necessidade, problema ou objetivo do cliente',
          },
          timeline_status: {
            type: 'string',
            enum: ['unknown', 'immediate', 'quarter', 'long_term'],
            description: 'Urgência ou prazo para contratação/compra',
          },
        },
        required: ['need_summary'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_crm_stage',
      description:
        'Atualiza o estágio do negócio (deal) no funil comercial do CRM (ex: Qualificado, Reunião Agendada, Negociação).',
      parameters: {
        type: 'object',
        properties: {
          stage_name: {
            type: 'string',
            description: 'Nome do estágio alvo no funil',
          },
          notes: {
            type: 'string',
            description: 'Observação ou motivo da mudança de fase',
          },
        },
        required: ['stage_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'transfer_to_human',
      description:
        'Transfere o atendimento para um atendente humano imediatamente (desativando a IA nesta conversa).',
      parameters: {
        type: 'object',
        properties: {
          reason: {
            type: 'string',
            description: 'Motivo da transferência para o operador humano',
          },
        },
        required: ['reason'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_knowledge_base',
      description:
        'Consulta a base de conhecimento oficial e documentos da empresa para obter respostas precisas sobre produtos, serviços, preços ou regras.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Termo de busca ou dúvida específica',
          },
        },
        required: ['query'],
      },
    },
  },
]

/**
 * Text description of available tools for LLMs that don't support native tool calling
 */
export function formatToolsDescription(): string {
  return [
    'FERRAMENTAS AUTÔNOMAS DISPONÍVEIS:',
    '- Para classificar a conversa: [[ACTION:classify_conversation {"classification":"contact|opportunity", "confidence":0.0, "commercial_signal":false, "reason":"...", "lifecycle":"reactivation"}]]',
    'Você pode executar ações no CRM incluindo no final da sua resposta uma tag de ação com JSON:',
    '- Para consultar horários livres na agenda: [[ACTION:check_availability {"date": "YYYY-MM-DD", "service_name": "opcional"}]]',
    '- Para agendar atendimento/consulta/serviço: [[ACTION:schedule_meeting {"title": "Serviço com Nome", "scheduled_start": "YYYY-MM-DDTHH:MM:SS-03:00", "service_name": "opcional", "staff_name": "opcional", "custom_data": {}}]]',
    '- Para qualificar BANT: [[ACTION:qualify_lead {"need_summary": "...", "budget_status": "identified|approved|unknown", "authority_status": "decision_maker|unknown"}]]',
    '- Para mudar estágio do CRM: [[ACTION:update_crm_stage {"stage_name": "Qualificado|Reunião Agendada"}]]',
    '- Para transferir a humano: [[ACTION:transfer_to_human {"reason": "motivo da transferência"}]]',
    'Apenas use essas ações quando o contexto da conversa justificar claramente.',
  ].join('\n')
}
