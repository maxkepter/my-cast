import { VideoUploadedEvent } from '../../domain/events/video-uploaded.event';

export type VideoProcessStage = 'TRANSCODE' | 'UPLOAD';

export interface VideoProcessAttemptContext {
  readonly eventId: string;
  readonly consumer: string;
  readonly attemptId: string;
  readonly isRetry: boolean;
  readonly retryCount: number;
}

export interface VideoProcessResult {
  readonly masterPlaylistKey: string;
  readonly renditions: string[];
}

export interface ProcessVideoUseCase {
  processAttempt(
    event: VideoUploadedEvent,
    context: VideoProcessAttemptContext,
  ): Promise<VideoProcessResult>;
}
