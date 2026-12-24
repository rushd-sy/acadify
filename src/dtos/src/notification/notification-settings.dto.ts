export class NotificationSettingsDto {
  telegramConnected!: boolean;
  telegramEnabled!: boolean;
  telegramUsername!: string | null;
  connectedAt!: Date | null;
}
