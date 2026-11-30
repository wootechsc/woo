export type AppointmentStatus =
  | 'scheduled'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type AppointmentSource =
  | 'manual'
  | 'public_booking'
  | 'ai_agent'
  | 'whatsapp'
  | 'google_calendar';

export interface SchedulingTerminology {
  clientLabel: string;
  staffLabel: string;
  resourceLabel: string;
  serviceLabel: string;
  appointmentLabel: string;
}

export interface SchedulingCustomField {
  key: string;
  label: string;
  type: 'text' | 'select' | 'number' | 'textarea' | 'boolean';
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

export interface SchedulingBookingRules {
  slot_interval_minutes: number;
  min_advance_hours: number;
  max_advance_days: number;
  auto_confirm: boolean;
  cancellation_hours: number;
  timezone: string;
}

export interface SchedulingSettings {
  niche_key: string;
  niche_label: string;
  terminology: SchedulingTerminology;
  custom_fields: SchedulingCustomField[];
  booking_rules: SchedulingBookingRules;
}

export interface SchedulingServiceItem {
  id?: string;
  name: string;
  description?: string | null;
  category?: string | null;
  duration_minutes: number;
  price: number | null;
  buffer_minutes: number;
  color: string;
  requires_resource?: boolean;
  preparation_notes?: string | null;
  deposit_amount?: number | null;
  is_active?: boolean;
}

export interface SchedulingStaffItem {
  id?: string;
  name: string;
  role?: string | null;
  specialty?: string | null;
  color: string;
  email?: string | null;
  phone?: string | null;
  bio?: string | null;
  is_active?: boolean;
  service_ids?: string[];
  /** Used in AI drafts / presets before DB IDs exist */
  service_names?: string[];
}

export interface SchedulingResourceItem {
  id?: string;
  name: string;
  resource_type: 'room' | 'box' | 'chair' | 'cabin' | 'equipment' | string;
  capacity: number;
  color: string;
  notes?: string | null;
  is_active?: boolean;
}

export interface SchedulingAvailabilitySlot {
  id?: string;
  weekday: number; // 0 = Sunday .. 6 = Saturday
  start_time: string; // HH:mm or HH:mm:ss
  end_time: string;
  staff_id?: string | null;
  timezone?: string;
  is_active?: boolean;
}

export interface SchedulingBookingPageConfig {
  id?: string;
  token: string;
  title: string;
  subtitle?: string | null;
  welcome_message?: string | null;
  primary_color: string;
  show_prices: boolean;
  show_staff_picker: boolean;
  is_active: boolean;
}

export interface SchedulingAppointment {
  id: string;
  account_id: string;
  title: string;
  scheduled_start: string;
  scheduled_end: string;
  status: AppointmentStatus;
  source?: AppointmentSource | string;
  notes?: string | null;
  price?: number | null;
  meeting_url?: string | null;
  contact_id?: string | null;
  service_id?: string | null;
  staff_id?: string | null;
  resource_id?: string | null;
  client_name?: string | null;
  client_phone?: string | null;
  custom_data?: Record<string, unknown>;
  contacts?: { id?: string; name?: string | null; phone?: string | null; email?: string | null } | null;
  scheduling_services?: { id: string; name: string; color?: string; duration_minutes?: number; price?: number | null } | null;
  scheduling_staff?: { id: string; name: string; color?: string; role?: string | null } | null;
  scheduling_resources?: { id: string; name: string; color?: string; resource_type?: string } | null;
}

export interface SchedulingDraftPayload {
  settings: SchedulingSettings;
  services: SchedulingServiceItem[];
  staff: SchedulingStaffItem[];
  resources: SchedulingResourceItem[];
  availability: SchedulingAvailabilitySlot[];
  explanation?: string;
  source?: 'ai' | 'smart_template' | 'preset';
}

export const DEFAULT_TERMINOLOGY: SchedulingTerminology = {
  clientLabel: 'Cliente',
  staffLabel: 'Profissional',
  resourceLabel: 'Sala / Recurso',
  serviceLabel: 'Serviço',
  appointmentLabel: 'Agendamento',
};

export const DEFAULT_BOOKING_RULES: SchedulingBookingRules = {
  slot_interval_minutes: 30,
  min_advance_hours: 1,
  max_advance_days: 60,
  auto_confirm: true,
  cancellation_hours: 12,
  timezone: 'America/Sao_Paulo',
};

export const DEFAULT_SETTINGS: SchedulingSettings = {
  niche_key: 'general',
  niche_label: 'Negócio Local',
  terminology: DEFAULT_TERMINOLOGY,
  custom_fields: [],
  booking_rules: DEFAULT_BOOKING_RULES,
};
