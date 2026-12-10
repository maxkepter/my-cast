import { Module } from '@nestjs/common';
import { FfmpegModule } from './infra/ffmpeg/ffmpeg.module';

@Module({
  imports: [FfmpegModule],
  controllers: [],
  providers: [],
  exports: [FfmpegModule],
})
export class VideoTranscodeModule {}
