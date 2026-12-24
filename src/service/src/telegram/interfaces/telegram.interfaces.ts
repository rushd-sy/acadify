export type TelegramParseMode = 'HTML' | 'MarkdownV2';

export interface TelegramConfig {
  botToken: string | null;
  botUsername: string | null;
  webhookSecret: string | null;
  webhookUrl: string | null;
  apiBaseUrl: string;
  linkTokenTtlMinutes: number;
  httpTimeoutMs: number;
}

export interface TelegramSendMessageParams {
  chatId: string;
  text: string;
  parseMode?: TelegramParseMode;
  disableWebPagePreview?: boolean;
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

export interface TelegramBotProfile {
  id: string;
  isBot: boolean;
  firstName: string;
  username: string | null;
}
