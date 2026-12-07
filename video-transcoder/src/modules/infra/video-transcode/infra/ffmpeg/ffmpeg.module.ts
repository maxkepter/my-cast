import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { VIDEO_TRANSCODE_CONTRACT } from '../../contracts/video-transcode.contract';
import { FfmpegService } from './services/ffmpeg.service';

@Module({
  imports: [ConfigModule],
  providers: [
    FfmpegService,
    {
      provide: VIDEO_TRANSCODE_CONTRACT,
      useExisting: FfmpegService,
    },
  ],
  exports: [VIDEO_TRANSCODE_CONTRACT, FfmpegService],
})
export class FfmpegModule {}
