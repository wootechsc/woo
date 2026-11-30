import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { loadAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';

/**
 * POST /api/ai/generate-agent
 *
 * Gera um agente de IA completo e profissional para qualquer nicho usando IA.
 * Retorna nome, persona, pitch, system prompt para WhatsApp, quebra de objeções
 * e mensagens sugeridas de teste.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');

    const limit = checkRateLimit(`ai-generate-agent:${userId}`, RATE_LIMITS.aiDraft);
    if (!limit.success) return rateLimitResponse(limit);

    const body = await request.json().catch(() => ({}));
    const niche = String(body?.niche || '').trim();
    const businessName = String(body?.businessName || '').trim();
    const tone = String(body?.tone || 'consultive').trim(); // 'consultive' | 'friendly' | 'direct' | 'premium'
    const goal = String(body?.goal || 'schedule').trim(); // 'schedule' | 'qualify' | 'direct_sale' | 'support'
    const customDetails = String(body?.customDetails || '').trim();

    if (!niche || niche.length < 2) {
      return NextResponse.json(
        { error: 'Por favor, informe o nicho ou ramo de atuação da empresa.' },
        { status: 400 },
      );
    }

    const config = await loadAiConfig(supabase, accountId, {
      requireActive: false,
    });

    if (!config) {
      return NextResponse.json(
        { error: 'Nenhum provedor de IA configurado na conta.', code: 'ai_not_configured' },
        { status: 400 },
      );
    }

    const generationPrompt = `Você é o Arquiteto Chefe de Agentes Autônomos de IA para WhatsApp e CRM Comercial da Wootech.
Sua missão é criar uma configuração completa, profissional, altamente persuasiva e pronta para produção para um Agente de IA Comercial.

DADOS DA EMPRESA E NICHO:
- Nicho / Ramo de Atuação: "${niche}"
- Nome da Empresa: "${businessName || 'Empresa Referência no Nicho'}"
- Tom de Voz Desejado: "${tone}"
- Objetivo Principal do Agente: "${goal}" (schedule = agendar reunião/consulta, qualify = qualificar lead BANT, direct_sale = venda direta com link, support = atendimento e retenção)
${customDetails ? `- Detalhes Adicionais / Diferenciais: "${customDetails}"` : ''}

REGRAS DE CONSTRUÇÃO DO AGENTE:
1. "agent_name": Crie um nome humano simpático com cargo ou função adequada (ex: "Dra. Camila - Concierge Odonto", "Lucas - Consultor de Tráfego", "Arthur - Especialista Comercial").
2. "avatar_emoji": Um único emoji perfeito para o nicho (ex: 🦷, ⚖️, 🚗, 📈, 💎, 🏠, 🍔, etc).
3. "company_pitch": Proposta de valor afiada em 1 ou 2 frases que destaque autoridade, diferencial e benefícios reais.
4. "system_prompt": Um System Prompt completo, formatado especificamente para WhatsApp:
   - Identidade e papel claro.
   - Diretrizes de atendimento no WhatsApp: mensagens concisas, parágrafos curtos, empáticas e sem textões cansativos.
   - Condução comercial ativa: nunca deixar a conversa morrer, sempre terminar com uma pergunta-guia ou proposta de próximo passo.
   - Regra anti-alucinação: não inventar preços fechados ou promessas que dependam de avaliação prévia.
   - Condução assertiva para o objetivo ("${goal}").
5. "objection_playbook": Exatamente de 4 a 6 objeções REAIS e frequentes que clientes desse nicho fazem no WhatsApp (ex: preço, medo de dor, falta de tempo, garantia, desconfiança, etc), com respostas elegantes, empáticas e que contornam a dúvida convidando para a ação.
6. "opening_message": Uma mensagem de boas-vindas acolhedora que o agente enviará no primeiro contato para iniciar a conversa com alta resposta.
7. "suggested_questions": 4 perguntas ou mensagens realistas que clientes desse nicho costumam mandar para testar no Playground.

IMPORTANTE: Responda ESTRITAMENTE em formato JSON puro, sem blocos de markdown em volta, exatamente com esta estrutura:
{
  "agent_name": "...",
  "avatar_emoji": "...",
  "niche": "${niche}",
  "category": "custom",
  "company_pitch": "...",
  "system_prompt": "...",
  "objection_playbook": [
    { "objection": "...", "response": "..." },
    { "objection": "...", "response": "..." }
  ],
  "opening_message": "...",
  "suggested_questions": ["...", "...", "...", "..."],
  "primary_goal": "${goal}"
}`;

    const { text } = await generateReply({
      config,
      systemPrompt: 'Você é um gerador de especificações de agentes em formato JSON válido.',
      messages: [{ role: 'user', content: generationPrompt }],
    });

    let parsedResult: unknown = null;
    try {
      const cleanJson = text
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
      parsedResult = JSON.parse(cleanJson);
    } catch {
      // Fallback em caso de formatação
      parsedResult = {
        agent_name: `Consultor ${niche}`,
        avatar_emoji: '🤖',
        niche,
        category: 'custom',
        company_pitch: `Soluções especializadas em ${niche} com atendimento de excelência.`,
        system_prompt: `Você é um consultor especialista em ${niche} no WhatsApp. Atenda os clientes com educação, tire dúvidas objetivamente e conduza para o próximo passo comercial.`,
        objection_playbook: [
          { objection: 'Qual o preço?', response: 'Temos opções personalizadas para cada necessidade. Vamos agendar uma rápida conversa para entender o seu caso?' },
          { objection: 'Como funciona?', response: 'Nosso processo é simples, rápido e acompanhado por especialistas do início ao fim.' },
        ],
        opening_message: `Olá! Sou o especialista em ${niche}. Como posso te ajudar hoje?`,
        suggested_questions: [
          `Olá, gostaria de saber mais sobre ${niche}.`,
          `Quais são os serviços disponíveis?`,
          `Qual o valor aproximado?`,
        ],
        primary_goal: goal,
      };
    }

    return NextResponse.json({
      agent: parsedResult,
      raw_text: text,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
