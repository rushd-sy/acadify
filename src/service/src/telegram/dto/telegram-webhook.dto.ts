import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class TelegramWebhookUserDto {
  @IsInt()
  id!: number;

  @IsOptional()
  @IsBoolean()
  is_bot?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  first_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  last_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  username?: string;
}

export class TelegramWebhookChatDto {
  @IsInt()
  id!: number;

  @IsString()
  @MaxLength(64)
  type!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  username?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  first_name?: string;
}

export class TelegramWebhookMessageDto {
  @IsInt()
  message_id!: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => TelegramWebhookUserDto)
  from?: TelegramWebhookUserDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => TelegramWebhookChatDto)
  chat!: TelegramWebhookChatDto;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  text?: string;
}

export class TelegramWebhookUpdateDto {
  @IsInt()
  update_id!: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => TelegramWebhookMessageDto)
  message?: TelegramWebhookMessageDto;
}
