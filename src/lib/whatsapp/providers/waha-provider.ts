import type {
  DownloadMediaArgs,
  GetMediaUrlArgs,
  MetaSendResult,
  SendInteractiveButtonsArgs,
  SendInteractiveListArgs,
  SendMediaMessageArgs,
  SendReactionMessageArgs,
  SendTextMessageArgs,
  SendTypingIndicatorArgs,
} from '@/lib/whatsapp/meta-api';
import type {
  NormalizedProviderError,
  ProviderCapabilities,
  ProviderErrorCategory,
  WhatsAppProvider,
} from '@/lib/whatsapp/providers/types';

const capabilities: ProviderCapabilities = {
  text: true,
  media: true,
  templates: false,
  qrConnect: true,
  reactions: true,
  typingIndicator: true,
  interactiveButtons: true,
  interactiveLists: true,
  statusCallbacks: true,
  inboundWebhooks: true,
  requiresApprovedTemplates: false,
};

// In the Swarm stack the app reaches WAHA through the internal service name.
// Never fall back to the app itself (localhost:3000), which returns the CRM's
// HTML 404 page and makes the connection appear as an opaque 503 to the UI.
const baseUrl = () =>
  (
    process.env.WAHA_BASE_URL ||
    process.env.WA_AKG_BASE_URL ||
    'http://woocrm-waha:3000'
  ).replace(/\/+$/, '');
const apiKey = () =>
  process.env.WAHA_API_KEY || process.env.WA_AKG_API_KEY || '';

class WahaApiError extends Error {
  status: number;
  body: string;
  code?: string | number;
  constructor(
    message: string,
    status: number,
    body = message,
    code?: string | number
  ) {
    super(message);
    this.name = 'WahaApiError';
    this.status = status;
    this.body = body;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json, image/png;q=0.9, */*;q=0.8');
  }
  if (apiKey()) headers.set('X-Api-Key', apiKey());
  const response = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers,
    signal: init.signal || AbortSignal.timeout(25000),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new WahaApiError(
      body || `WooChat API error: ${response.status}`,
      response.status,
      body
    );
  }
  if (response.status === 204) return undefined as T;
  const contentType = response.headers?.get?.('content-type') || '';
  if (contentType.startsWith('image/')) {
    const buffer = Buffer.from(await response.arrayBuffer());
    const mimetype = contentType.split(';')[0].trim() || 'image/png';
    return {
      mimetype,
      data: `data:${mimetype};base64,${buffer.toString('base64')}`,
    } as unknown as T;
  }
  return (await response.json()) as T;
}

const session = (value: string) => encodeURIComponent(value || 'default');
const webhookUrl = () => {
  const raw =
    process.env.WAHA_WEBHOOK_URL ||
    `${(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '')}/api/whatsapp/webhooks/waha`;
  const url = new URL(raw);
  url.searchParams.delete('secret');
  return url.toString();
};
const webhookEvents = () => {
  const configured = process.env.WAHA_WEBHOOK_EVENTS;
  if (!configured) {
    return ['session.status', 'message', 'message.any', 'group.v2.update'];
  }
  try {
    const parsed: unknown = JSON.parse(configured);
    if (
      Array.isArray(parsed) &&
      parsed.every((event) => typeof event === 'string')
    ) {
      return parsed;
    }
  } catch {
    // Accept the common comma-separated environment format as a compatibility fallback.
  }
  return configured
    .split(',')
    .map((event) => event.trim())
    .filter(Boolean);
};

const sessionConfig = () => ({
  noweb: {
    store: {
      enabled: true,
      fullSync: false,
    },
  },
  ignore: {
    status: true,
    groups: false,
    channels: true,
    broadcast: true,
  },
  webhooks: [
    {
      url: webhookUrl(),
      customHeaders: [
        ...(process.env.WAHA_WEBHOOK_SECRET || process.env.WA_AKG_WEBHOOK_SECRET
          ? [{ name: 'X-Waha-Webhook-Secret', value: process.env.WAHA_WEBHOOK_SECRET || process.env.WA_AKG_WEBHOOK_SECRET }]
          : []),
      ],
      events: webhookEvents(),
    },
  ],
});

export const chatId = (to: string) => {
  const trimmed = String(to || '').trim();
  if (trimmed.includes('@')) {
    // Normalize @s.whatsapp.net to @c.us for WAHA HTTP API endpoints
    return trimmed.replace(/@s\.whatsapp\.net$/i, '@c.us');
  }
  return `${trimmed.replace(/\D/g, '')}@c.us`;
};

function unsupported<T>(): Promise<T> {
  return Promise.reject(
    new WahaApiError(
      'WooChat API não suporta este tipo de mensagem no adaptador atual.',
      422
    )
  );
}

function interactiveFallbackText(args: SendInteractiveButtonsArgs | SendInteractiveListArgs) {
  if ('buttons' in args) {
    return [
      args.headerText,
      args.bodyText,
      args.footerText,
      args.buttons.map((button, index) => `${index + 1}. ${button.title}`).join('\n'),
    ].filter(Boolean).join('\n\n');
  }

  const rows = args.sections.flatMap((section) => [
    section.title ? `*${section.title}*` : '',
    ...section.rows.map((row, index) => `${index + 1}. ${row.title}${row.description ? ` — ${row.description}` : ''}`),
  ]);
  return [args.headerText, args.bodyText, args.footerText, args.buttonLabel ? `Opções (${args.buttonLabel}):` : '', ...rows]
    .filter(Boolean)
    .join('\n\n');
}

async function sendInteractiveWithFallback(
  args: SendInteractiveButtonsArgs | SendInteractiveListArgs,
  sendInteractive: () => Promise<MetaSendResult>,
): Promise<MetaSendResult> {
  try {
    return await sendInteractive();
  } catch (error) {
    const status = error instanceof WahaApiError ? error.status : undefined;
    const message = error instanceof Error ? error.message : String(error);
    const unsupportedByAdapter = /does not support this message type/i.test(message);
    if (!unsupportedByAdapter && status !== 404 && status !== 405 && status !== 422) throw error;
    const result = await request<{ id?: string; messageId?: string }>('/api/sendText', {
      method: 'POST',
      body: JSON.stringify({
        session: args.phoneNumberId || 'default',
        chatId: chatId(args.to),
        text: interactiveFallbackText(args),
      }),
    });
    return { messageId: result.id || result.messageId || crypto.randomUUID() };
  }
}

export const wahaProvider: WhatsAppProvider = {
  id: 'waha',
  label: 'WooChat API (WhatsApp)',
  available: true,
  capabilities,

  async sendText(args: SendTextMessageArgs): Promise<MetaSendResult> {
    const sessionName = args.phoneNumberId || 'default';
    const targetChatId = chatId(args.to);
    try {
      const result = await request<{ id?: string; messageId?: string }>(
        '/api/sendText',
        {
          method: 'POST',
          body: JSON.stringify({
            session: sessionName,
            chatId: targetChatId,
            text: args.text,
          }),
        }
      );
      return {
        messageId: result.id || result.messageId || crypto.randomUUID(),
      };
    } catch (firstErr) {
      // Fallback: ask WAHA to resolve canonical chatId (handles BR 8/9 digit JIDs and @lid mappings)
      if (!args.to.includes('@')) {
        const checked = await wahaSessions
          .checkExists(sessionName, args.to.replace(/\D/g, ''))
          .catch(() => null);
        if (checked?.chatId && checked.chatId !== targetChatId) {
          const retryResult = await request<{
            id?: string;
            messageId?: string;
          }>('/api/sendText', {
            method: 'POST',
            body: JSON.stringify({
              session: sessionName,
              chatId: chatId(checked.chatId),
              text: args.text,
            }),
          });
          return {
            messageId:
              retryResult.id || retryResult.messageId || crypto.randomUUID(),
          };
        }
      }
      throw firstErr;
    }
  },

  async sendMedia(args: SendMediaMessageArgs): Promise<MetaSendResult> {
    const sessionName = args.phoneNumberId || 'default';
    const targetChatId = chatId(args.to);

    // When sending audio, WAHA provides /api/sendVoice which renders as a native
    // WhatsApp voice note (PTT with waveform and microphone icon) instead of a file download.
    if (args.kind === 'audio') {
      try {
        const voiceResult = await request<{ id?: string; messageId?: string }>(
          '/api/sendVoice',
          {
            method: 'POST',
            body: JSON.stringify({
              session: sessionName,
              chatId: targetChatId,
              file: { url: args.link },
              convert: true,
            }),
          }
        );
        return { messageId: voiceResult.id || voiceResult.messageId || crypto.randomUUID() };
      } catch {
        // Fallback to /api/sendFile if /api/sendVoice is unavailable on the engine
      }
    }

    const result = await request<{ id?: string; messageId?: string }>(
      '/api/sendFile',
      {
        method: 'POST',
        body: JSON.stringify({
          session: sessionName,
          chatId: targetChatId,
          file: { url: args.link },
          caption: args.caption,
          filename: args.filename,
        }),
      }
    );
    return { messageId: result.id || result.messageId || crypto.randomUUID() };
  },

  sendTemplate: () => unsupported(),

  async sendInteractiveButtons(args: SendInteractiveButtonsArgs): Promise<MetaSendResult> {
    return sendInteractiveWithFallback(args, async () => {
      const result = await request<{ id?: string; messageId?: string }>('/api/sendButtons', {
        method: 'POST',
        body: JSON.stringify({
          session: args.phoneNumberId || 'default',
          chatId: chatId(args.to),
          header: args.headerText,
          body: args.bodyText,
          footer: args.footerText,
          buttons: args.buttons.map((button) => ({
            type: 'reply',
            text: button.title,
            id: button.id,
          })),
        }),
      });
      return { messageId: result.id || result.messageId || crypto.randomUUID() };
    });
  },

  async sendInteractiveList(args: SendInteractiveListArgs): Promise<MetaSendResult> {
    return sendInteractiveWithFallback(args, async () => {
      const result = await request<{ id?: string; messageId?: string }>('/api/sendList', {
        method: 'POST',
        body: JSON.stringify({
          session: args.phoneNumberId || 'default',
          chatId: chatId(args.to),
          reply_to: args.contextMessageId || null,
          message: {
            title: args.headerText || undefined,
            description: args.bodyText,
            footer: args.footerText || undefined,
            button: args.buttonLabel,
            sections: args.sections.map((section) => ({
              title: section.title || '',
              rows: section.rows.map((row) => ({
                title: row.title,
                rowId: row.id,
                description: row.description || null,
              })),
            })),
          },
        }),
      });
      return { messageId: result.id || result.messageId || crypto.randomUUID() };
    });
  },

  async sendReaction(args: SendReactionMessageArgs): Promise<void> {
    await request('/api/reaction', {
      method: 'POST',
      body: JSON.stringify({
        session: args.phoneNumberId || 'default',
        chatId: chatId(args.to),
        messageId: args.targetMessageId,
        reaction: args.emoji,
      }),
    });
  },

  async sendTypingIndicator(args: SendTypingIndicatorArgs): Promise<void> {
    const sessionName = session(args.phoneNumberId || 'default');
    const target = args.to || (args.messageId && args.messageId.includes('@') ? args.messageId : undefined);
    if (!target) return;
    try {
      await request('/api/startTyping', {
        method: 'POST',
        body: JSON.stringify({
          session: sessionName,
          chatId: chatId(target),
        }),
      });
    } catch {
      // Best-effort typing indicator
    }
  },

  async stopTyping(sessionName: string, recipient: string): Promise<void> {
    if (!recipient) return;
    try {
      await request('/api/stopTyping', {
        method: 'POST',
        body: JSON.stringify({
          session: session(sessionName || 'default'),
          chatId: chatId(recipient),
        }),
      });
    } catch {
      // Best-effort stop typing
    }
  },

  getMediaUrl: async (_args: GetMediaUrlArgs) => unsupported(),
  downloadMedia: async (_args: DownloadMediaArgs) => unsupported(),

  normalizeError(err: unknown): NormalizedProviderError {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      err instanceof WahaApiError
        ? err.status
        : err &&
            typeof err === 'object' &&
            typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : undefined;
    const category: ProviderErrorCategory =
      status === 401 || status === 403
        ? 'auth'
        : status === 429
          ? 'rate_limit'
          : status && status >= 500
            ? 'server'
            : status && status >= 400
              ? 'payload'
              : /timeout|fetch failed|network/i.test(message)
                ? 'network'
                : 'unknown';
    return {
      provider: 'waha',
      category,
      retryable:
        category === 'network' ||
        category === 'rate_limit' ||
        category === 'server',
      status,
      message,
      raw: err,
    };
  },
};

export interface WahaSessionStatus {
  name: string;
  status: string;
  me?: { id?: string; lid?: string; pushName?: string };
  config?: {
    ignore?: {
      groups?: boolean;
    };
    webhooks?: Array<{
      url?: string;
      events?: string[];
    }>;
  };
}

export const wahaSessions = {
  create: (name: string) =>
    request('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        name,
        config: sessionConfig(),
      }),
    }),
  // Existing WAHA sessions keep their original webhook configuration. Reapply
  // the current callback and events before starting/synchronizing them so a
  // connected session cannot silently stop delivering inbound messages.
  update: (name: string) =>
    request(`/api/sessions/${session(name)}`, {
      method: 'PUT',
      body: JSON.stringify({ name, config: sessionConfig() }),
    }),
  start: (name: string) =>
    request(`/api/sessions/${session(name)}/start`, {
      method: 'POST',
      body: '{}',
    }),
  stop: (name: string) =>
    request(`/api/sessions/${session(name)}/stop`, {
      method: 'POST',
      body: '{}',
    }),
  logout: (name: string) =>
    request(`/api/sessions/${session(name)}/logout`, {
      method: 'POST',
      body: '{}',
    }),
  delete: (name: string) =>
    request(`/api/sessions/${session(name)}`, {
      method: 'DELETE',
    }),
  status: (name: string) =>
    request<WahaSessionStatus>(`/api/sessions/${session(name)}`),
  qr: async (name: string) => {
    try {
      return await request<{ mimetype?: string; data?: string }>(
        `/api/${session(name)}/auth/qr`
      );
    } catch {
      return request<{ mimetype?: string; data?: string }>(
        `/api/screenshot?session=${session(name)}`
      );
    }
  },
  screenshot: (name: string) =>
    request<{ mimetype?: string; data?: string }>(
      `/api/screenshot?session=${session(name)}`
    ),
  resolveLid: (name: string, lid: string) =>
    request<{ lid?: string; pn?: string }>(
      `/api/${session(name)}/lids/${encodeURIComponent(lid)}`
    ),
  getLids: (name: string, limit = 1000) =>
    request<Array<{ lid?: string; pn?: string }>>(
      `/api/${session(name)}/lids?limit=${limit}`
    ).catch(() => []),
  checkExists: (name: string, phone: string) =>
    request<{ numberExists?: boolean; chatId?: string }>(
      `/api/contacts/check-exists?phone=${encodeURIComponent(phone)}&session=${session(name)}`
    ),
  getProfilePicture: (name: string, contactId: string) =>
    request<{ profilePictureURL?: string }>(
      `/api/contacts/profile-picture?contactId=${encodeURIComponent(contactId)}&session=${session(name)}`
    ).catch(() => null),
  getContacts: (name: string) =>
    request<
      Array<{
        id: string;
        name?: string;
        pushname?: string;
        pushName?: string;
        shortName?: string;
        number?: string;
      }>
    >(`/api/contacts/all?session=${session(name)}`).catch(() => []),
  getContact: (name: string, contactId: string) =>
    request<{
      id?: string;
      name?: string;
      pushname?: string;
      pushName?: string;
      shortName?: string;
      number?: string;
    }>(
      `/api/contacts?contactId=${encodeURIComponent(contactId)}&session=${session(name)}`
    ).catch(() => null),
  getChats: (name: string) =>
    request<
      Array<{
        id: string;
        name?: string;
        picture?: string;
        isGroup?: boolean;
        unreadCount?: number;
        pushName?: string;
        pushname?: string;
      }>
    >(`/api/${session(name)}/chats`),
  getChatsOverview: (name: string, limit = 100) =>
    request<
      Array<{
        id: string;
        name?: string;
        picture?: string;
        lastMessage?: {
          id?: string;
          body?: string;
          timestamp?: number;
          fromMe?: boolean;
          hasMedia?: boolean;
          type?: string;
          notifyName?: string;
          pushName?: string;
          _data?: {
            pushName?: string;
            notifyName?: string;
            key?: {
              remoteJid?: string;
              remoteJidAlt?: string;
              senderPn?: string;
              recipientPn?: string;
            };
          };
        };
      }>
    >(`/api/${session(name)}/chats/overview?limit=${limit}`).catch(() => []),
  getChatMessages: (name: string, targetChatId: string, limit = 20) =>
    request<
      Array<{
        id?: string;
        body?: string;
        timestamp?: number;
        fromMe?: boolean;
        hasMedia?: boolean;
        mediaUrl?: string;
        media_url?: string;
        mimetype?: string;
        filename?: string;
        type?: string;
        notifyName?: string;
        pushName?: string;
        _data?: {
          pushName?: string;
          notifyName?: string;
        };
      }>
    >(
      `/api/${session(name)}/chats/${encodeURIComponent(targetChatId)}/messages?limit=${limit}&downloadMedia=false`
    ),
  getGroups: (name: string) =>
    request<
      Array<{
        id: string;
        subject?: string;
        name?: string;
        picture?: string;
      }>
    >(`/api/${session(name)}/groups`).catch(() => []),
  getChat: (name: string, chatId: string) =>
    request<{
      id: string;
      name?: string;
      subject?: string;
      picture?: string;
    }>(`/api/${session(name)}/chats/${encodeURIComponent(chatId)}`).catch(
      () => null
    ),
  downloadFile: async (
    filePathOrUrl: string
  ): Promise<{ buffer: Buffer; contentType: string }> => {
    let relativePath = filePathOrUrl;
    const match = filePathOrUrl.match(/\/api\/files\/(.+)$/);
    if (match) {
      relativePath = match[1];
    } else {
      relativePath = relativePath.replace(/^\/+/, '');
    }
    const headers = new Headers();
    if (apiKey()) headers.set('X-Api-Key', apiKey());
    const response = await fetch(`${baseUrl()}/api/files/${relativePath}`, {
      headers,
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      throw new WahaApiError(
        `Failed to download WAHA file: ${response.status}`,
        response.status
      );
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    const contentType =
      response.headers?.get?.('content-type') || 'application/octet-stream';
    return { buffer, contentType };
  },
};
