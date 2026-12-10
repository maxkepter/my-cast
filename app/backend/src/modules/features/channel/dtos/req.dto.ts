import {
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { AtLeastNonEmpty } from '../../../../common/validators/at-least-non-empty.validator';

@AtLeastNonEmpty(1, {
  message: 'At least one field must be provided to update the channel',
})
export class UpdateChannelReqDto {
  @IsOptional()
  @IsString({ message: 'Channel name must be a string' })
  @Length(3, 50, {
    message: 'Channel name must be between 3 and 50 characters',
  })
  name?: string;

  @IsOptional()
  @IsString({ message: 'Channel bio must be a string' })
  @MaxLength(1000, {
    message: 'Channel bio must not exceed 1000 characters',
  })
  bio?: string;

  @IsOptional()
  @IsString({ message: 'Avatar URL must be a string' })
  avatarUrl?: string;

  @IsOptional()
  @IsString({ message: 'Banner URL must be a string' })
  bannerUrl?: string;

  @IsOptional()
  @IsObject({ message: 'Social links must be an object' })
  socialLinks?: Record<string, string>;
}

export class FollowChannelReqDto {
  @IsNotEmpty({ message: 'Channel ID is required' })
  @IsString({ message: 'Channel ID must be a string' })
  channelId!: string;
}
