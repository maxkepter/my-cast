import { IsUUID } from 'class-validator';

export class WatchRecommendationParamReq {
  @IsUUID(undefined, { message: 'videoId must be a valid UUID' })
  videoId!: string;
}
