import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ContentReport } from '../../domain/entities/content-report.entity';
import { Comment } from '../../domain/entities/comment.entity';
import { ReportTargetType } from '../../domain/enums/report.enum';
import { ContentReportedEvent } from '../../domain/events/content-reported.event';
import { CreateReportReqDto } from '../../dtos/req.dto';
import { ReportSubmissionResDto } from '../../dtos/res.dto';
import { CreateReportUseCase } from '../usecases/create-report.usecase';
import { VideoService } from '../../../video/application/services/video.service';
import {
  EVENT_STREAM_SERVICE,
  EventStreamServiceContract,
} from '../../../../core/messaging';
import {
  CACHE_SERVICE,
  CacheService,
} from '../../../../core/cache/application/interface/cache-service.interface';

const REPORT_RATELIMIT_TTL_SECONDS = 86400;

@Injectable()
export class ContentReportService implements CreateReportUseCase {
  constructor(
    @InjectRepository(ContentReport)
    private readonly reportRepo: Repository<ContentReport>,
    @InjectRepository(Comment)
    private readonly commentRepo: Repository<Comment>,
    @Inject(EVENT_STREAM_SERVICE)
    private readonly eventStreamService: EventStreamServiceContract,
    private readonly videoService: VideoService,
    @Inject(CACHE_SERVICE)
    private readonly cacheService: CacheService,
  ) {}

  async execute(
    reporterId: string | null,
    dto: CreateReportReqDto,
    reporterIp?: string | null,
  ): Promise<ReportSubmissionResDto> {
    return this.createReport(reporterId, dto, reporterIp);
  }

  async createReport(
    reporterId: string | null,
    dto: CreateReportReqDto,
    reporterIp?: string | null,
  ): Promise<ReportSubmissionResDto> {
    if (dto.targetType === ReportTargetType.VIDEO) {
      const video = await this.videoService.getVideoBasicInfo(dto.targetId);
      if (!video) {
        throw new NotFoundException('Reported video does not exist');
      }
    } else if (dto.targetType === ReportTargetType.COMMENT) {
      const comment = await this.commentRepo.findOne({
        where: { commentId: dto.targetId },
      });
      if (!comment) {
        throw new NotFoundException('Reported comment does not exist');
      }
    }

    const actorKey = reporterId
      ? `user:${reporterId}`
      : `ip:${reporterIp || 'unknown'}`;
    const rateLimitKey = `report:ratelimit:${dto.targetType}:${dto.targetId}:${actorKey}`;
    const alreadyReported = await this.cacheService.exists(rateLimitKey);
    if (alreadyReported) {
      throw new HttpException(
        'You have already reported this content recently',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const report = ContentReport.create(
      undefined,
      reporterId,
      dto.targetType,
      dto.targetId,
      dto.reason,
      dto.description,
    );

    const saved = await this.reportRepo.save(report);

    await this.eventStreamService.publish(
      new ContentReportedEvent(
        saved.reportId,
        saved.targetType,
        saved.targetId,
        saved.reporterId,
        saved.reason,
      ),
    );

    await this.cacheService.set(
      rateLimitKey,
      '1',
      REPORT_RATELIMIT_TTL_SECONDS,
    );

    return ReportSubmissionResDto.of(
      saved.reportId,
      saved.status,
      saved.createdAt ?? new Date(),
    );
  }
}
