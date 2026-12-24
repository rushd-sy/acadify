export interface TelegramConfig {
  botToken: string | null;
  botUsername: string | null;
  webhookSecret: string | null;
  webhookUrl: string | null;
  linkTokenTtlMinutes: number;
  httpTimeoutMs: number;
}

export interface TelegramSendMessageParams {
  chatId: string;
  text: string;
}

export interface TelegramSentMessage {
  messageId: number;
  chatId: string;
  date: number;
}

export interface TelegramSetWebhookParams {
  url: string;
  secretToken?: string;
  allowedUpdates?: readonly string[];
  dropPendingUpdates?: boolean;
}
