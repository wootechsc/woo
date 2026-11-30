import type {
  SchedulingAvailabilitySlot,
  SchedulingBookingRules,
  SchedulingCustomField,
  SchedulingDraftPayload,
  SchedulingResourceItem,
  SchedulingServiceItem,
  SchedulingStaffItem,
  SchedulingTerminology,
} from './types';

export interface NichePreset {
  key: string;
  label: string;
  emoji: string;
  category: 'saude' | 'automotivo' | 'beleza' | 'pet' | 'servicos';
  description: string;
  keywords: string[];
  aiPromptHint: string;
  terminology: SchedulingTerminology;
  booking_rules: SchedulingBookingRules;
  custom_fields: SchedulingCustomField[];
  services: SchedulingServiceItem[];
  staff: SchedulingStaffItem[];
  resources: SchedulingResourceItem[];
  availability: SchedulingAvailabilitySlot[];
}

function makeWeekShifts(
  days: number[],
  shifts: Array<[string, string]>
): SchedulingAvailabilitySlot[] {
  return days.flatMap((weekday) =>
    shifts.map(([start_time, end_time]) => ({
      weekday,
      start_time,
      end_time,
      timezone: 'America/Sao_Paulo',
      is_active: true,
    }))
  );
}

export const SCHEDULING_NICHES: NichePreset[] = [
  {
    key: 'medical_clinic',
    label: 'Clínica Médica',
    emoji: '🩺',
    category: 'saude',
    description: 'Consultas, retornos, exames, médicos especialistas, convênios e salas de consultório.',
    keywords: ['clinica', 'clínica', 'medico', 'médico', 'consulta', 'paciente', 'saude', 'saúde', 'doutor', 'doutora', 'cardiologia', 'dermatologia', 'pediatria'],
    aiPromptHint: 'Ex.: Tenho uma clínica médica com Dra. Ana (Dermatologia) e Dr. Lucas (Clínico Geral), 2 consultórios, atendemos particular e convênio de seg a sex das 8h às 18h.',
    terminology: {
      clientLabel: 'Paciente',
      staffLabel: 'Médico / Especialista',
      resourceLabel: 'Consultório',
      serviceLabel: 'Consulta / Exame',
      appointmentLabel: 'Consulta',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 2,
      max_advance_days: 90,
      auto_confirm: true,
      cancellation_hours: 24,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'convenio', label: 'Convênio ou Particular', type: 'select', required: true, options: ['Particular', 'Unimed', 'Bradesco Saúde', 'SulAmérica', 'Amil', 'Outro'] },
      { key: 'carteirinha', label: 'Número da Carteirinha (se convênio)', type: 'text', required: false, placeholder: 'Ex.: 0000.0000.0000' },
      { key: 'primeira_consulta', label: 'É primeira consulta?', type: 'select', required: true, options: ['Sim', 'Não (Retorno)'] },
      { key: 'queixa', label: 'Motivo / Sintoma principal', type: 'textarea', required: false, placeholder: 'Descreva brevemente o motivo da consulta' },
    ],
    services: [
      { name: 'Consulta Clínica Geral', category: 'Consultas', duration_minutes: 40, buffer_minutes: 10, price: 250, color: '#2563eb', requires_resource: true, description: 'Avaliação médica completa com anamnese e plano terapêutico.' },
      { name: 'Consulta Especializada', category: 'Especialidades', duration_minutes: 50, buffer_minutes: 10, price: 380, color: '#0891b2', requires_resource: true, description: 'Atendimento com especialista e revisão de exames.' },
      { name: 'Retorno Médico', category: 'Retorno', duration_minutes: 25, buffer_minutes: 5, price: 0, color: '#10b981', requires_resource: true, description: 'Avaliação de exames solicitados em até 30 dias.' },
      { name: 'Exame Eletrocardiograma (ECG)', category: 'Exames', duration_minutes: 20, buffer_minutes: 10, price: 140, color: '#8b5cf6', requires_resource: true, preparation_notes: 'Comparecer com roupas confortáveis.' },
    ],
    staff: [
      { name: 'Dr. Ricardo Almeida', role: 'Clínico Geral', specialty: 'Clínica Médica', color: '#2563eb' },
      { name: 'Dra. Camila Nogueira', role: 'Especialista', specialty: 'Cardiologia / Check-up', color: '#0891b2' },
    ],
    resources: [
      { name: 'Consultório 01', resource_type: 'room', capacity: 1, color: '#2563eb' },
      { name: 'Consultório 02', resource_type: 'room', capacity: 1, color: '#0891b2' },
      { name: 'Sala de Exames', resource_type: 'room', capacity: 1, color: '#8b5cf6' },
    ],
    availability: makeWeekShifts([1, 2, 3, 4, 5], [['08:00', '12:00'], ['13:30', '18:00']]),
  },
  {
    key: 'auto_repair',
    label: 'Oficina Mecânica',
    emoji: '🔧',
    category: 'automotivo',
    description: 'Revisões, troca de óleo, freios, scanner, controle por mecânico, box/elevador e dados do veículo.',
    keywords: ['oficina', 'mecanica', 'mecânica', 'mecanico', 'mecânico', 'carro', 'veiculo', 'veículo', 'auto center', 'automotivo', 'revisao', 'revisão', 'oleo', 'óleo', 'elevador', 'box'],
    aiPromptHint: 'Ex.: Tenho uma oficina mecânica com 3 boxes com elevador, mecânicos Carlos e Roberto. Fazemos troca de óleo (45min R$220), revisão completa (120min R$450) e scanner (30min R$150) de seg a sáb.',
    terminology: {
      clientLabel: 'Cliente',
      staffLabel: 'Mecânico / Técnico',
      resourceLabel: 'Box / Elevador',
      serviceLabel: 'Serviço Automotivo',
      appointmentLabel: 'Agendamento de OS',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 1,
      max_advance_days: 45,
      auto_confirm: true,
      cancellation_hours: 6,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'placa', label: 'Placa do Veículo', type: 'text', required: true, placeholder: 'Ex.: ABC-1D23' },
      { key: 'modelo', label: 'Marca e Modelo', type: 'text', required: true, placeholder: 'Ex.: Toyota Corolla XEi' },
      { key: 'ano', label: 'Ano do Veículo', type: 'number', required: false, placeholder: 'Ex.: 2021' },
      { key: 'km', label: 'Quilometragem Atual (km)', type: 'number', required: false, placeholder: 'Ex.: 54000' },
      { key: 'sintoma', label: 'Relato / Sintoma observado', type: 'textarea', required: false, placeholder: 'Barulho ao frear, luz de injeção acesa, etc.' },
    ],
    services: [
      { name: 'Troca de Óleo e Filtros', category: 'Manutenção Rápida', duration_minutes: 45, buffer_minutes: 15, price: 240, color: '#f59e0b', requires_resource: true, description: 'Troca de óleo sintético, filtro de óleo e inspeção de 20 itens.' },
      { name: 'Revisão Preventiva Completa', category: 'Revisão', duration_minutes: 120, buffer_minutes: 15, price: 480, color: '#2563eb', requires_resource: true, description: 'Check-up completo de motor, suspensão, freios, fluidos e bateria.' },
      { name: 'Diagnóstico Eletrônico (Scanner)', category: 'Diagnóstico', duration_minutes: 40, buffer_minutes: 10, price: 160, color: '#7c3aed', requires_resource: false, description: 'Leitura de módulos eletrônicos e laudo técnico de falhas.' },
      { name: 'Alinhamento 3D + Balanceamento', category: 'Rodas e Direção', duration_minutes: 60, buffer_minutes: 10, price: 180, color: '#059669', requires_resource: true },
      { name: 'Revisão de Freios e Suspensão', category: 'Mecânica Geral', duration_minutes: 90, buffer_minutes: 15, price: 320, color: '#dc2626', requires_resource: true },
    ],
    staff: [
      { name: 'Carlos Eduardo', role: 'Mecânico Chefe', specialty: 'Motor & Injeção Eletrônica', color: '#f59e0b' },
      { name: 'Marcos Vinícius', role: 'Técnico Automotivo', specialty: 'Suspensão, Freios & Alinhamento', color: '#2563eb' },
    ],
    resources: [
      { name: 'Box 01 (Elevador 4t)', resource_type: 'box', capacity: 1, color: '#f59e0b' },
      { name: 'Box 02 (Elevador 4t)', resource_type: 'box', capacity: 1, color: '#2563eb' },
      { name: 'Box 03 (Rampa Alinhamento)', resource_type: 'box', capacity: 1, color: '#059669' },
    ],
    availability: [
      ...makeWeekShifts([1, 2, 3, 4, 5], [['08:00', '12:00'], ['13:30', '18:00']]),
      ...makeWeekShifts([6], [['08:00', '12:00']]),
    ],
  },
  {
    key: 'dental_clinic',
    label: 'Clínica Odontológica',
    emoji: '🦷',
    category: 'saude',
    description: 'Avaliações, profilaxia, clareamento, ortodontia, implantes e cadeiras odontológicas.',
    keywords: ['odonto', 'dentista', 'odontologica', 'odontológica', 'dente', 'implante', 'ortodontia', 'clareamento', 'canal'],
    aiPromptHint: 'Ex.: Clínica odontológica com Dra. Juliana (Ortodontia) e Dr. Felipe (Implantes), 2 cadeiras, atendimento de segunda a sábado.',
    terminology: {
      clientLabel: 'Paciente',
      staffLabel: 'Dentista',
      resourceLabel: 'Cadeira / Consultório',
      serviceLabel: 'Procedimento',
      appointmentLabel: 'Consulta Odonto',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 2,
      max_advance_days: 90,
      auto_confirm: true,
      cancellation_hours: 24,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'convenio_odonto', label: 'Plano Odontológico', type: 'select', required: true, options: ['Particular', 'OdontoPrev', 'Amil Dental', 'Bradesco Dental', 'SulAmérica Odonto', 'Outro'] },
      { key: 'dor_urgencia', label: 'Está com dor ou urgência?', type: 'select', required: true, options: ['Não', 'Sim, dor leve', 'Sim, dor forte / urgência'] },
      { key: 'observacoes', label: 'Observações / Alergias', type: 'textarea', required: false, placeholder: 'Informe alergias ou tratamentos recentes' },
    ],
    services: [
      { name: 'Avaliação Odontológica + Orçamento', category: 'Avaliação', duration_minutes: 30, buffer_minutes: 10, price: 120, color: '#06b6d4', requires_resource: true },
      { name: 'Limpeza (Profilaxia + Ultrassom)', category: 'Prevenção', duration_minutes: 45, buffer_minutes: 15, price: 220, color: '#10b981', requires_resource: true },
      { name: 'Manutenção de Aparelho Ortodôntico', category: 'Ortodontia', duration_minutes: 30, buffer_minutes: 5, price: 150, color: '#3b82f6', requires_resource: true },
      { name: 'Clareamento Dental em Consultório', category: 'Estética Dental', duration_minutes: 60, buffer_minutes: 15, price: 590, color: '#8b5cf6', requires_resource: true },
      { name: 'Restauração em Resina', category: 'Restauradora', duration_minutes: 50, buffer_minutes: 10, price: 280, color: '#f59e0b', requires_resource: true },
    ],
    staff: [
      { name: 'Dra. Juliana Martins', role: 'Cirurgiã-Dentista', specialty: 'Ortodontia & Estética', color: '#06b6d4' },
      { name: 'Dr. Felipe Rocha', role: 'Cirurgião-Dentista', specialty: 'Implantodontia & Clínico', color: '#3b82f6' },
    ],
    resources: [
      { name: 'Consultório Odonto 01', resource_type: 'chair', capacity: 1, color: '#06b6d4' },
      { name: 'Consultório Odonto 02', resource_type: 'chair', capacity: 1, color: '#3b82f6' },
    ],
    availability: [
      ...makeWeekShifts([1, 2, 3, 4, 5], [['08:30', '12:00'], ['13:30', '18:30']]),
      ...makeWeekShifts([6], [['08:30', '13:00']]),
    ],
  },
  {
    key: 'beauty_salon',
    label: 'Salão de Beleza',
    emoji: '💇‍♀️',
    category: 'beleza',
    description: 'Cortes, escova, mechas, coloração, manicure, pedicure e gestão por profissional e cadeira.',
    keywords: ['salao', 'salão', 'beleza', 'cabelo', 'cabeleireiro', 'manicure', 'pedicure', 'escova', 'mechas', 'coloracao', 'unha'],
    aiPromptHint: 'Ex.: Salão de beleza com Carla (cabelo) e Bia (unhas), atendendo de terça a sábado das 9h às 19h.',
    terminology: {
      clientLabel: 'Cliente',
      staffLabel: 'Profissional',
      resourceLabel: 'Cadeira / Estação',
      serviceLabel: 'Procedimento',
      appointmentLabel: 'Horário',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 1,
      max_advance_days: 45,
      auto_confirm: true,
      cancellation_hours: 4,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'comprimento', label: 'Comprimento do cabelo (se aplicável)', type: 'select', required: false, options: ['Curto', 'Médio', 'Longo', 'Extra Longo', 'Não se aplica'] },
      { key: 'quimica', label: 'Possui química recente?', type: 'text', required: false, placeholder: 'Ex.: Progressiva há 3 meses, tintura, etc.' },
    ],
    services: [
      { name: 'Corte Feminino + Finalização', category: 'Cabelo', duration_minutes: 60, buffer_minutes: 10, price: 110, color: '#ec4899', requires_resource: true },
      { name: 'Escova + Hidratação Profunda', category: 'Cabelo', duration_minutes: 60, buffer_minutes: 10, price: 130, color: '#f43f5e', requires_resource: true },
      { name: 'Mechas / Morena Iluminada', category: 'Coloração', duration_minutes: 180, buffer_minutes: 15, price: 420, color: '#a855f7', requires_resource: true },
      { name: 'Manicure + Pedicure Completa', category: 'Unhas', duration_minutes: 75, buffer_minutes: 10, price: 85, color: '#f97316', requires_resource: false },
    ],
    staff: [
      { name: 'Carla Souza', role: 'Hair Stylist', specialty: 'Cortes & Mechas', color: '#ec4899' },
      { name: 'Beatriz Lima', role: 'Nail Designer', specialty: 'Manicure, Pedicure & Gel', color: '#f97316' },
    ],
    resources: [
      { name: 'Cadeira Cabelo 01', resource_type: 'chair', capacity: 1, color: '#ec4899' },
      { name: 'Cadeira Cabelo 02', resource_type: 'chair', capacity: 1, color: '#a855f7' },
      { name: 'Estação Manicure', resource_type: 'chair', capacity: 1, color: '#f97316' },
    ],
    availability: makeWeekShifts([2, 3, 4, 5, 6], [['09:00', '19:00']]),
  },
  {
    key: 'barbershop',
    label: 'Barbearia',
    emoji: '💈',
    category: 'beleza',
    description: 'Corte masculino, barba terapia, combos rápidos com slots de 30min e escolha de barbeiro.',
    keywords: ['barbearia', 'barbeiro', 'barba', 'corte masculino', 'degrade', 'degradê', 'navalha'],
    aiPromptHint: 'Ex.: Barbearia com 3 barbeiros (Diego, Rafael e Thiago), corte R$55 (30min), barba R$40 (30min) e combo R$85 (60min), terça a sábado das 9h às 20h.',
    terminology: {
      clientLabel: 'Cliente',
      staffLabel: 'Barbeiro',
      resourceLabel: 'Cadeira',
      serviceLabel: 'Serviço',
      appointmentLabel: 'Horário',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 1,
      max_advance_days: 30,
      auto_confirm: true,
      cancellation_hours: 2,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'estilo', label: 'Preferência de corte / barba', type: 'text', required: false, placeholder: 'Ex.: Degradê navalhado + barba alinhada' },
    ],
    services: [
      { name: 'Corte Masculino (Degradê / Social)', category: 'Cabelo', duration_minutes: 30, buffer_minutes: 5, price: 55, color: '#0f172a', requires_resource: true },
      { name: 'Barba Terapia (Toalha Quente)', category: 'Barba', duration_minutes: 30, buffer_minutes: 5, price: 45, color: '#b45309', requires_resource: true },
      { name: 'Combo Corte + Barba', category: 'Combos', duration_minutes: 60, buffer_minutes: 5, price: 90, color: '#1d4ed8', requires_resource: true },
      { name: 'Sobrancelha na Navalha', category: 'Acabamento', duration_minutes: 15, buffer_minutes: 0, price: 20, color: '#475569', requires_resource: false },
    ],
    staff: [
      { name: 'Diego Ferreira', role: 'Barbeiro Master', specialty: 'Fade & Barba Clássica', color: '#1d4ed8' },
      { name: 'Rafael Costa', role: 'Barbeiro', specialty: 'Tesoura & Visagismo', color: '#b45309' },
    ],
    resources: [
      { name: 'Cadeira 01', resource_type: 'chair', capacity: 1, color: '#1d4ed8' },
      { name: 'Cadeira 02', resource_type: 'chair', capacity: 1, color: '#b45309' },
    ],
    availability: makeWeekShifts([2, 3, 4, 5, 6], [['09:00', '20:00']]),
  },
  {
    key: 'aesthetics',
    label: 'Clínica de Estética',
    emoji: '✨',
    category: 'beleza',
    description: 'Harmonização facial, limpeza de pele, drenagem, laser, biomédicas e cabines de procedimento.',
    keywords: ['estetica', 'estética', 'harmonizacao', 'harmonização', 'botox', 'laser', 'limpeza de pele', 'biomedica', 'biomédica', 'drenagem', 'spa'],
    aiPromptHint: 'Ex.: Clínica de estética com Dra. Marina (Biomédica) e Luana (Esteticista), 2 cabines, limpeza de pele, botox e drenagem.',
    terminology: {
      clientLabel: 'Paciente / Cliente',
      staffLabel: 'Especialista',
      resourceLabel: 'Cabine / Sala',
      serviceLabel: 'Procedimento',
      appointmentLabel: 'Sessão',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 2,
      max_advance_days: 60,
      auto_confirm: true,
      cancellation_hours: 12,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'area_interesse', label: 'Região / Objetivo principal', type: 'text', required: true, placeholder: 'Ex.: Rosto, abdômen, depilação pernas' },
      { key: 'restricoes', label: 'Alergias ou gestação?', type: 'select', required: true, options: ['Nenhuma restrição', 'Possuo alergias (informar nas notas)', 'Gestante / Lactante'] },
    ],
    services: [
      { name: 'Avaliação Estética Personalizada', category: 'Avaliação', duration_minutes: 30, buffer_minutes: 10, price: 80, color: '#d946ef', requires_resource: true },
      { name: 'Limpeza de Pele Profunda + Peeling', category: 'Facial', duration_minutes: 75, buffer_minutes: 15, price: 210, color: '#ec4899', requires_resource: true },
      { name: 'Toxina Botulínica (Botox)', category: 'Harmonização', duration_minutes: 45, buffer_minutes: 15, price: 1150, color: '#8b5cf6', requires_resource: true },
      { name: 'Drenagem Linfática Corporal', category: 'Corporal', duration_minutes: 60, buffer_minutes: 10, price: 160, color: '#14b8a6', requires_resource: true },
    ],
    staff: [
      { name: 'Dra. Marina Vasconcelos', role: 'Biomédica Esteta', specialty: 'Harmonização & Injetáveis', color: '#8b5cf6' },
      { name: 'Luana Ribeiro', role: 'Esteticista', specialty: 'Facial & Corporal', color: '#ec4899' },
    ],
    resources: [
      { name: 'Cabine 01 - Facial', resource_type: 'cabin', capacity: 1, color: '#ec4899' },
      { name: 'Cabine 02 - Procedimentos', resource_type: 'cabin', capacity: 1, color: '#8b5cf6' },
    ],
    availability: makeWeekShifts([1, 2, 3, 4, 5, 6], [['09:00', '19:00']]),
  },
  {
    key: 'vet_clinic',
    label: 'Clínica Veterinária',
    emoji: '🐾',
    category: 'pet',
    description: 'Consultas veterinárias, vacinas, exames, cirurgias e fichas rápidas com dados do pet.',
    keywords: ['veterinaria', 'veterinária', 'veterinario', 'veterinário', 'vet', 'animal', 'cachorro', 'gato', 'vacina pet'],
    aiPromptHint: 'Ex.: Clínica veterinária com Dra. Paula e Dr. André, consultas de 40min, vacinas de 20min e 2 consultórios.',
    terminology: {
      clientLabel: 'Tutor',
      staffLabel: 'Veterinário(a)',
      resourceLabel: 'Consultório Vet',
      serviceLabel: 'Atendimento',
      appointmentLabel: 'Consulta Vet',
    },
    booking_rules: {
      slot_interval_minutes: 20,
      min_advance_hours: 1,
      max_advance_days: 60,
      auto_confirm: true,
      cancellation_hours: 12,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'pet_nome', label: 'Nome do Pet', type: 'text', required: true, placeholder: 'Ex.: Thor / Mia' },
      { key: 'especie', label: 'Espécie', type: 'select', required: true, options: ['Cão', 'Gato', 'Ave / Exótico', 'Outro'] },
      { key: 'raca_peso', label: 'Raça e Peso aproximado', type: 'text', required: false, placeholder: 'Ex.: Golden Retriever, 28kg' },
      { key: 'sintomas', label: 'Sintomas ou motivo', type: 'textarea', required: false, placeholder: 'Vacinação anual, coceira, apatia, etc.' },
    ],
    services: [
      { name: 'Consulta Veterinária Clínica', category: 'Consultas', duration_minutes: 40, buffer_minutes: 10, price: 180, color: '#10b981', requires_resource: true },
      { name: 'Aplicação de Vacina (V10 / Antirrábica)', category: 'Vacinação', duration_minutes: 20, buffer_minutes: 5, price: 110, color: '#0ea5e9', requires_resource: true },
      { name: 'Avaliação Pré-Cirúrgica / Castração', category: 'Cirurgia', duration_minutes: 40, buffer_minutes: 10, price: 160, color: '#f59e0b', requires_resource: true },
      { name: 'Retorno Veterinário', category: 'Retorno', duration_minutes: 20, buffer_minutes: 5, price: 0, color: '#6366f1', requires_resource: true },
    ],
    staff: [
      { name: 'Dra. Paula Mendes', role: 'Médica Veterinária', specialty: 'Clínica de Cães e Gatos', color: '#10b981' },
      { name: 'Dr. André Silveira', role: 'Médico Veterinário', specialty: 'Cirurgia & Diagnóstico', color: '#0ea5e9' },
    ],
    resources: [
      { name: 'Consultório Cães', resource_type: 'room', capacity: 1, color: '#10b981' },
      { name: 'Consultório Felinos (Cat Friendly)', resource_type: 'room', capacity: 1, color: '#0ea5e9' },
    ],
    availability: makeWeekShifts([1, 2, 3, 4, 5, 6], [['08:00', '18:00']]),
  },
  {
    key: 'pet_shop',
    label: 'Pet Shop & Banho e Tosa',
    emoji: '🐶',
    category: 'pet',
    description: 'Banho por porte, tosa higiênica/completa, hidratação, bancadas e opção de táxi dog.',
    keywords: ['pet shop', 'petshop', 'banho e tosa', 'tosa', 'tosador', 'taxi dog'],
    aiPromptHint: 'Ex.: Pet shop banho e tosa com 2 tosadores e 2 bancadas, banho porte P R$65, porte M R$85, tosa completa R$120.',
    terminology: {
      clientLabel: 'Tutor',
      staffLabel: 'Tosador / Banhista',
      resourceLabel: 'Bancada / Banheira',
      serviceLabel: 'Serviço Pet',
      appointmentLabel: 'Agendamento Pet',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 1,
      max_advance_days: 30,
      auto_confirm: true,
      cancellation_hours: 4,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'pet_nome', label: 'Nome do Pet', type: 'text', required: true, placeholder: 'Ex.: Mel' },
      { key: 'porte', label: 'Porte do Pet', type: 'select', required: true, options: ['Pequeno (até 10kg)', 'Médio (10 a 25kg)', 'Grande (acima de 25kg)'] },
      { key: 'raca', label: 'Raça', type: 'text', required: false, placeholder: 'Ex.: Shih-tzu, Poodle, SRD' },
      { key: 'taxi_dog', label: 'Precisa de Busca e Leva (Táxi Dog)?', type: 'select', required: true, options: ['Não, eu levo', 'Sim, busca e leva'] },
    ],
    services: [
      { name: 'Banho Porte Pequeno', category: 'Banho', duration_minutes: 60, buffer_minutes: 10, price: 65, color: '#f97316', requires_resource: true },
      { name: 'Banho Porte Médio / Grande', category: 'Banho', duration_minutes: 90, buffer_minutes: 10, price: 95, color: '#eab308', requires_resource: true },
      { name: 'Banho + Tosa Higiênica', category: 'Tosa', duration_minutes: 75, buffer_minutes: 10, price: 85, color: '#10b981', requires_resource: true },
      { name: 'Banho + Tosa Completa na Tesoura', category: 'Tosa', duration_minutes: 120, buffer_minutes: 15, price: 135, color: '#8b5cf6', requires_resource: true },
    ],
    staff: [
      { name: 'Fernanda Gomes', role: 'Tosadora Master', specialty: 'Tosa na Tesoura & Raças', color: '#f97316' },
      { name: 'João Pedro', role: 'Banhista / Tosador', specialty: 'Banho Terapêutico & Tosa', color: '#10b981' },
    ],
    resources: [
      { name: 'Bancada 01', resource_type: 'box', capacity: 1, color: '#f97316' },
      { name: 'Bancada 02', resource_type: 'box', capacity: 1, color: '#10b981' },
    ],
    availability: makeWeekShifts([1, 2, 3, 4, 5, 6], [['08:30', '17:30']]),
  },
  {
    key: 'psychology',
    label: 'Psicologia & Terapia',
    emoji: '🧠',
    category: 'saude',
    description: 'Sessões individuais, casal, avaliação psicológica presencial ou online com privacidade.',
    keywords: ['psicologia', 'psicologo', 'psicólogo', 'psicologa', 'terapia', 'psicanalise', 'sessao', 'sessão'],
    aiPromptHint: 'Ex.: Consultório de psicologia com sessões de 50min presenciais e online de segunda a sexta.',
    terminology: {
      clientLabel: 'Paciente',
      staffLabel: 'Psicólogo(a)',
      resourceLabel: 'Sala / Online',
      serviceLabel: 'Sessão',
      appointmentLabel: 'Sessão',
    },
    booking_rules: {
      slot_interval_minutes: 60,
      min_advance_hours: 4,
      max_advance_days: 60,
      auto_confirm: true,
      cancellation_hours: 24,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'modalidade', label: 'Modalidade', type: 'select', required: true, options: ['Presencial', 'Online (Vídeo)'] },
      { key: 'faixa_etaria', label: 'Público', type: 'select', required: true, options: ['Adulto', 'Adolescente', 'Infantil', 'Casal'] },
    ],
    services: [
      { name: 'Sessão de Psicoterapia Individual', category: 'Terapia', duration_minutes: 50, buffer_minutes: 10, price: 200, color: '#6366f1', requires_resource: true },
      { name: 'Terapia de Casal', category: 'Casal', duration_minutes: 75, buffer_minutes: 15, price: 320, color: '#8b5cf6', requires_resource: true },
      { name: 'Primeira Sessão / Acolhimento', category: 'Avaliação', duration_minutes: 50, buffer_minutes: 10, price: 180, color: '#14b8a6', requires_resource: true },
    ],
    staff: [
      { name: 'Psi. Helena Duarte', role: 'Psicóloga Clínica', specialty: 'TCC & Ansiedade', color: '#6366f1' },
    ],
    resources: [
      { name: 'Sala Terapêutica 01', resource_type: 'room', capacity: 1, color: '#6366f1' },
      { name: 'Atendimento Online', resource_type: 'room', capacity: 1, color: '#14b8a6' },
    ],
    availability: makeWeekShifts([1, 2, 3, 4, 5], [['08:00', '12:00'], ['14:00', '20:00']]),
  },
  {
    key: 'fitness_studio',
    label: 'Pilates, Fisio & Personal',
    emoji: '🏋️',
    category: 'saude',
    description: 'Sessões de fisioterapia, aulas de pilates em aparelhos, avaliação física e treino personalizado.',
    keywords: ['pilates', 'fisioterapia', 'fisio', 'personal', 'academia', 'studio', 'treino', 'quiropraxia'],
    aiPromptHint: 'Ex.: Studio de Pilates e Fisioterapia com aulas de 50min, avaliação física e atendimento das 7h às 20h.',
    terminology: {
      clientLabel: 'Aluno / Paciente',
      staffLabel: 'Instrutor / Fisio',
      resourceLabel: 'Estúdio / Sala',
      serviceLabel: 'Aula / Sessão',
      appointmentLabel: 'Sessão',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 2,
      max_advance_days: 45,
      auto_confirm: true,
      cancellation_hours: 12,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'objetivo', label: 'Objetivo principal', type: 'select', required: true, options: ['Alívio de dor / Reabilitação', 'Postura e Flexibilidade', 'Condicionamento / Hipertrofia', 'Aula Experimental'] },
      { key: 'lesoes', label: 'Possui alguma lesão ou restrição médica?', type: 'text', required: false, placeholder: 'Ex.: Hérnia lombar, joelho, nenhuma' },
    ],
    services: [
      { name: 'Aula Experimental de Pilates', category: 'Pilates', duration_minutes: 50, buffer_minutes: 10, price: 60, color: '#0ea5e9', requires_resource: true },
      { name: 'Sessão de Pilates Aparelhos', category: 'Pilates', duration_minutes: 50, buffer_minutes: 10, price: 95, color: '#0284c7', requires_resource: true },
      { name: 'Fisioterapia Ortopédica / Liberação', category: 'Fisioterapia', duration_minutes: 50, buffer_minutes: 10, price: 150, color: '#10b981', requires_resource: true },
      { name: 'Avaliação Física e Postural', category: 'Avaliação', duration_minutes: 45, buffer_minutes: 10, price: 120, color: '#f59e0b', requires_resource: true },
    ],
    staff: [
      { name: 'Dra. Renata Campos', role: 'Fisioterapeuta', specialty: 'Pilates Clínico & Coluna', color: '#0ea5e9' },
      { name: 'Bruno Henrique', role: 'Educador Físico', specialty: 'Personal & Reabilitação', color: '#10b981' },
    ],
    resources: [
      { name: 'Estúdio Pilates', resource_type: 'room', capacity: 3, color: '#0ea5e9' },
      { name: 'Sala Fisioterapia', resource_type: 'room', capacity: 1, color: '#10b981' },
    ],
    availability: makeWeekShifts([1, 2, 3, 4, 5], [['07:00', '12:00'], ['14:00', '20:00']]),
  },
  {
    key: 'legal_accounting',
    label: 'Advocacia & Contabilidade',
    emoji: '⚖️',
    category: 'servicos',
    description: 'Consultas jurídicas, reuniões tributárias, abertura de empresas e atendimento presencial ou vídeo.',
    keywords: ['advocacia', 'advogado', 'juridico', 'jurídico', 'contabilidade', 'contador', 'consultoria', 'escritorio', 'escritório'],
    aiPromptHint: 'Ex.: Escritório de advocacia trabalhista e previdenciário com consultas de 45min presenciais e online.',
    terminology: {
      clientLabel: 'Cliente',
      staffLabel: 'Especialista / Sócio',
      resourceLabel: 'Sala de Reunião',
      serviceLabel: 'Consultoria',
      appointmentLabel: 'Reunião',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 4,
      max_advance_days: 60,
      auto_confirm: true,
      cancellation_hours: 12,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'perfil', label: 'Tipo de Cliente', type: 'select', required: true, options: ['Pessoa Física (PF)', 'Pessoa Jurídica (PJ)'] },
      { key: 'modalidade', label: 'Formato da Reunião', type: 'select', required: true, options: ['Online (Google Meet / Zoom)', 'Presencial no Escritório'] },
      { key: 'assunto', label: 'Resumo do Assunto / Demanda', type: 'textarea', required: true, placeholder: 'Descreva brevemente o tema da reunião' },
    ],
    services: [
      { name: 'Consulta Inicial de Diagnóstico', category: 'Consultoria', duration_minutes: 45, buffer_minutes: 15, price: 300, color: '#1e3a8a', requires_resource: true },
      { name: 'Reunião de Planejamento / Contrato', category: 'Estratégico', duration_minutes: 60, buffer_minutes: 15, price: 450, color: '#334155', requires_resource: true },
      { name: 'Atendimento de Acompanhamento', category: 'Clientes', duration_minutes: 30, buffer_minutes: 10, price: 0, color: '#0f766e', requires_resource: false },
    ],
    staff: [
      { name: 'Dr. Gustavo Nery', role: 'Sócio / Especialista', specialty: 'Empresarial & Tributário', color: '#1e3a8a' },
      { name: 'Dra. Patrícia Moura', role: 'Consultora Sênior', specialty: 'Trabalhista & Contratos', color: '#0f766e' },
    ],
    resources: [
      { name: 'Sala de Reunião Principal', resource_type: 'room', capacity: 1, color: '#1e3a8a' },
      { name: 'Sala Virtual (Meet)', resource_type: 'room', capacity: 1, color: '#0f766e' },
    ],
    availability: makeWeekShifts([1, 2, 3, 4, 5], [['09:00', '12:00'], ['13:30', '18:00']]),
  },
  {
    key: 'auto_detailing',
    label: 'Estética Automotiva / Lava-Jato',
    emoji: '🚗',
    category: 'automotivo',
    description: 'Lavagem detalhada, higienização interna, polimento técnico, vitrificação e boxes seco/molhado.',
    keywords: ['estetica automotiva', 'estética automotiva', 'lava jato', 'lava-jato', 'detailing', 'polimento', 'vitrificacao', 'vitrificação', 'lavagem', 'higienizacao'],
    aiPromptHint: 'Ex.: Estética automotiva com box molhado e box seco de polimento, lavagem detalhada R$120 (90min) e higienização R$380 (180min).',
    terminology: {
      clientLabel: 'Cliente',
      staffLabel: 'Especialista Detailing',
      resourceLabel: 'Box',
      serviceLabel: 'Serviço Estético',
      appointmentLabel: 'Agendamento',
    },
    booking_rules: {
      slot_interval_minutes: 30,
      min_advance_hours: 2,
      max_advance_days: 45,
      auto_confirm: true,
      cancellation_hours: 6,
      timezone: 'America/Sao_Paulo',
    },
    custom_fields: [
      { key: 'porte_veiculo', label: 'Porte do Veículo', type: 'select', required: true, options: ['Hatch / Compacto', 'Sedan', 'SUV', 'Picape / Utilitário'] },
      { key: 'modelo_cor', label: 'Modelo e Cor', type: 'text', required: true, placeholder: 'Ex.: Honda Civic Preto' },
      { key: 'placa', label: 'Placa', type: 'text', required: false, placeholder: 'Ex.: XYZ-9A88' },
    ],
    services: [
      { name: 'Lavagem Detalhada Técnica', category: 'Lavagem', duration_minutes: 90, buffer_minutes: 15, price: 130, color: '#0284c7', requires_resource: true },
      { name: 'Higienização Interna Completa', category: 'Interior', duration_minutes: 180, buffer_minutes: 15, price: 390, color: '#059669', requires_resource: true },
      { name: 'Polimento Técnico Comercial', category: 'Pintura', duration_minutes: 240, buffer_minutes: 30, price: 650, color: '#7c3aed', requires_resource: true },
      { name: 'Vitrificação de Pintura (9H)', category: 'Proteção', duration_minutes: 360, buffer_minutes: 30, price: 1490, color: '#dc2626', requires_resource: true },
    ],
    staff: [
      { name: 'Matheus Oliveira', role: 'Detailer Sênior', specialty: 'Polimento & Vitrificação', color: '#7c3aed' },
      { name: 'Lucas Andrade', role: 'Técnico Estética', specialty: 'Lavagem & Higienização', color: '#0284c7' },
    ],
    resources: [
      { name: 'Box Molhado 01', resource_type: 'box', capacity: 1, color: '#0284c7' },
      { name: 'Box Seco / Polimento', resource_type: 'box', capacity: 1, color: '#7c3aed' },
    ],
    availability: makeWeekShifts([1, 2, 3, 4, 5, 6], [['08:00', '18:00']]),
  },
];

export function getNichePresetByKey(key: string): NichePreset | undefined {
  return SCHEDULING_NICHES.find((n) => n.key === key);
}

export function detectNicheFromText(text: string): NichePreset | undefined {
  const normalized = text.toLowerCase();
  let best: { preset: NichePreset; score: number } | null = null;
  for (const preset of SCHEDULING_NICHES) {
    let score = 0;
    for (const kw of preset.keywords) {
      if (normalized.includes(kw)) {
        score += kw.length > 6 ? 3 : 2;
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { preset, score };
    }
  }
  return best?.preset;
}

export function presetToDraft(preset: NichePreset): SchedulingDraftPayload {
  return {
    settings: {
      niche_key: preset.key,
      niche_label: preset.label,
      terminology: { ...preset.terminology },
      custom_fields: preset.custom_fields.map((f) => ({ ...f })),
      booking_rules: { ...preset.booking_rules },
    },
    services: preset.services.map((s) => ({ ...s })),
    staff: preset.staff.map((st) => ({ ...st })),
    resources: preset.resources.map((r) => ({ ...r })),
    availability: preset.availability.map((a) => ({ ...a })),
    explanation: `Modelo profissional "${preset.label}" carregado com terminologia, serviços, equipe, recursos físicos, turnos e campos personalizados prontos para uso.`,
    source: 'preset',
  };
}
