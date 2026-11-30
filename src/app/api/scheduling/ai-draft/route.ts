import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { loadAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';
import {
  detectNicheFromText,
  getNichePresetByKey,
  presetToDraft,
} from '@/lib/scheduling/niches';
import {
  DEFAULT_BOOKING_RULES,
  DEFAULT_TERMINOLOGY,
  type SchedulingDraftPayload,
} from '@/lib/scheduling/types';

function buildFallbackDraft(
  text: string,
  nicheHint?: string
): SchedulingDraftPayload {
  const matched =
    (nicheHint ? getNichePresetByKey(nicheHint) : undefined) ||
    detectNicheFromText(text);

  if (matched) {
    const base = presetToDraft(matched);
    // Extract explicit time range if user mentioned it
    const startMatch = text.match(/(?:das|de)\s*(\d{1,2})(?::(\d{2}))?/i);
    const endMatch = text.match(/(?:às|as|até)\s*(\d{1,2})(?::(\d{2}))?/i);
    if (startMatch && endMatch) {
      const startTime = `${String(startMatch[1]).padStart(2, '0')}:${startMatch[2] || '00'}`;
      const endTime = `${String(endMatch[1]).padStart(2, '0')}:${endMatch[2] || '00'}`;
      const days = /s[áa]bado/i.test(text)
        ? [1, 2, 3, 4, 5, 6]
        : [1, 2, 3, 4, 5];
      base.availability = days.map((weekday) => ({
        weekday,
        start_time: startTime,
        end_time: endTime,
        timezone: 'America/Sao_Paulo',
        is_active: true,
      }));
    }
    return {
      ...base,
      source: 'smart_template',
      explanation: `Agenda estruturada automaticamente para o nicho "${matched.label}" com base na sua descrição. Revise serviços, equipe, recursos e horários antes de salvar.`,
    };
  }

  const money = text
    .match(/(?:r\$|R\$)\s?([\d.,]+)/)?.[1]
    ?.replace('.', '')
    .replace(',', '.');
  const duration = text.match(/(\d+)\s*(?:min|minuto|minutos)/i)?.[1];
  const start = text.match(/(?:das|de)\s*(\d{1,2})(?::(\d{2}))?/i);
  const end = text.match(/(?:às|as|até)\s*(\d{1,2})(?::(\d{2}))?/i);
  const weekdays = /s[áa]bado/i.test(text)
    ? [1, 2, 3, 4, 5, 6]
    : [1, 2, 3, 4, 5];

  return {
    settings: {
      niche_key: 'custom',
      niche_label: 'Negócio Local Personalizado',
      terminology: { ...DEFAULT_TERMINOLOGY },
      custom_fields: [
        {
          key: 'observacao_cliente',
          label: 'Detalhes do atendimento',
          type: 'textarea',
          required: false,
          placeholder: 'Informe detalhes importantes antes do atendimento',
        },
      ],
      booking_rules: { ...DEFAULT_BOOKING_RULES },
    },
    services: [
      {
        name: 'Atendimento Padrão',
        category: 'Principal',
        duration_minutes: Number(duration || 60),
        buffer_minutes: 10,
        price: money ? Number(money) : null,
        color: '#2563eb',
        requires_resource: true,
      },
    ],
    staff: [
      {
        name: 'Profissional Principal',
        role: 'Atendimento',
        specialty: 'Geral',
        color: '#10b981',
      },
    ],
    resources: [
      {
        name: 'Sala / Posto 01',
        resource_type: 'room',
        capacity: 1,
        color: '#6366f1',
      },
    ],
    availability: weekdays.map((weekday) => ({
      weekday,
      start_time: `${String(start?.[1] || 8).padStart(2, '0')}:${start?.[2] || '00'}`,
      end_time: `${String(end?.[1] || 18).padStart(2, '0')}:${end?.[2] || '00'}`,
      timezone: 'America/Sao_Paulo',
      is_active: true,
    })),
    source: 'smart_template',
    explanation:
      'Rascunho base gerado a partir da sua descrição (nenhum provedor de IA ativo na conta). Configure um provedor em Agentes de IA para geração avançada ou personalize abaixo.',
  };
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const body = await request.json().catch(() => ({}));
    const text = String(body?.prompt ?? '').trim();
    const nicheHint = body?.nicheHint ? String(body.nicheHint).trim() : undefined;
    const businessName = body?.businessName
      ? String(body.businessName).trim()
      : undefined;

    if (text.length < 10) {
      return NextResponse.json(
        {
          error:
            'Descreva seu negócio, serviços, equipe e horários (mínimo 10 caracteres).',
        },
        { status: 400 }
      );
    }

    const aiConfig = await loadAiConfig(ctx.supabase, ctx.accountId, {
      requireActive: false,
    }).catch(() => null);

    if (!aiConfig) {
      return NextResponse.json({
        draft: buildFallbackDraft(text, nicheHint),
      });
    }

    const systemPrompt = `Você é o Arquiteto Especialista em Operações e Agendamento para Negócios Locais (Clínicas Médicas, Oficinas Mecânicas, Clínicas Odontológicas, Salões, Barbearias, Clínicas Veterinárias, Estética, Estúdios, Escritórios, etc.).
Sua tarefa é transformar a descrição em linguagem natural do usuário em uma arquitetura COMPLETA, PROFISSIONAL e PRONTA PARA PRODUÇÃO de agenda multi-nicho em JSON puro.

REGRAS ESTRITAS:
1. Responda EXCLUSIVAMENTE com um objeto JSON válido, sem markdown (\`\`\`), sem comentários.
2. Adapte a terminologia ("terminology") perfeitamente ao nicho (ex.: Oficina Mecânica -> clientLabel: "Cliente", staffLabel: "Mecânico / Técnico", resourceLabel: "Box / Elevador", serviceLabel: "Serviço Automotivo", appointmentLabel: "Ordem de Serviço"; Clínica Médica -> clientLabel: "Paciente", staffLabel: "Médico", resourceLabel: "Consultório", serviceLabel: "Consulta / Exame", appointmentLabel: "Consulta").
3. Crie de 3 a 8 serviços realistas (ou todos os mencionados pelo usuário) com duração, buffer, preço (ou null se sob consulta), categoria e cor hexadecimal vibrante.
4. Extraia os nomes exatos dos profissionais mencionados pelo usuário (ou sugira 2 nomes realistas se não informados), com cargo/especialidade, cor e "service_names" indicando quais serviços cada um realiza.
5. Crie os recursos físicos adequados ao nicho ("resources": consultórios, boxes/elevadores, cadeiras, cabines, salas).
6. Gere turnos semanais ("availability") respeitando os dias (0=Domingo, 1=Segunda, ..., 6=Sábado) e horários informados (pode incluir intervalo de almoço em 2 turnos no mesmo dia, ex: 08:00-12:00 e 13:30-18:00).
7. Crie de 2 a 5 campos personalizados de triagem ("custom_fields") essenciais para o nicho (ex.: Placa/Modelo/Ano para oficina; Convênio/Carteirinha/Queixa para clínica; Nome do Pet/Espécie para veterinária).

FORMATO EXATO DO JSON:
{
  "settings": {
    "niche_key": "medical_clinic|auto_repair|dental_clinic|beauty_salon|barbershop|aesthetics|vet_clinic|pet_shop|psychology|fitness_studio|legal_accounting|auto_detailing|custom",
    "niche_label": "Nome do Nicho",
    "terminology": {
      "clientLabel": "...",
      "staffLabel": "...",
      "resourceLabel": "...",
      "serviceLabel": "...",
      "appointmentLabel": "..."
    },
    "custom_fields": [
      { "key": "snake_case", "label": "Rótulo", "type": "text|select|number|textarea", "required": true, "placeholder": "...", "options": ["..."] }
    ],
    "booking_rules": {
      "slot_interval_minutes": 30,
      "min_advance_hours": 1,
      "max_advance_days": 60,
      "auto_confirm": true,
      "cancellation_hours": 12,
      "timezone": "America/Sao_Paulo"
    }
  },
  "services": [
    { "name": "...", "category": "...", "description": "...", "duration_minutes": 60, "buffer_minutes": 10, "price": 180, "color": "#2563eb", "requires_resource": true }
  ],
  "staff": [
    { "name": "...", "role": "...", "specialty": "...", "color": "#10b981", "service_names": ["..."] }
  ],
  "resources": [
    { "name": "...", "resource_type": "room|box|chair|cabin|equipment", "capacity": 1, "color": "#6366f1" }
  ],
  "availability": [
    { "weekday": 1, "start_time": "08:00", "end_time": "12:00", "timezone": "America/Sao_Paulo" }
  ],
  "explanation": "Resumo em 2 frases explicando o que foi arquitetado para este negócio."
}`;

    const userPrompt = [
      businessName ? `Nome do negócio: ${businessName}` : null,
      nicheHint ? `Nicho sugerido: ${nicheHint}` : null,
      `Descrição da operação informada pelo cliente:\n"${text}"`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const { text: raw } = await generateReply({
        config: aiConfig,
        systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      });

      const cleanJson = raw
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
      const jsonMatch = cleanJson.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleanJson);

      const draft: SchedulingDraftPayload = {
        settings: {
          niche_key: String(parsed?.settings?.niche_key || nicheHint || 'custom'),
          niche_label: String(
            parsed?.settings?.niche_label || 'Negócio Local'
          ),
          terminology: {
            ...DEFAULT_TERMINOLOGY,
            ...(parsed?.settings?.terminology || {}),
          },
          custom_fields: Array.isArray(parsed?.settings?.custom_fields)
            ? parsed.settings.custom_fields
            : [],
          booking_rules: {
            ...DEFAULT_BOOKING_RULES,
            ...(parsed?.settings?.booking_rules || {}),
          },
        },
        services: Array.isArray(parsed?.services) ? parsed.services : [],
        staff: Array.isArray(parsed?.staff) ? parsed.staff : [],
        resources: Array.isArray(parsed?.resources) ? parsed.resources : [],
        availability: Array.isArray(parsed?.availability)
          ? parsed.availability
          : [],
        explanation:
          String(parsed?.explanation || '').trim() ||
          'Agenda arquitetada com inteligência artificial. Revise e clique em salvar.',
        source: 'ai',
      };

      if (!draft.services.length || !draft.availability.length) {
        return NextResponse.json({
          draft: buildFallbackDraft(text, nicheHint),
        });
      }

      return NextResponse.json({ draft });
    } catch (aiErr) {
      console.warn('[Scheduling AI Draft] Fallback triggered:', aiErr);
      return NextResponse.json({
        draft: buildFallbackDraft(text, nicheHint),
      });
    }
  } catch (error) {
    return toErrorResponse(error);
  }
}
