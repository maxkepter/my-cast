import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { STORAGE_CONTRACT, StorageContract } from '../../../../core/storage';
import { WatchHistory } from '../../domain/entities/watch-history.entity';
import { WatchVideoRes } from '../../dtos/res.dto';
import { Page, PageReq } from '../../../../../common/dtos/page.dto';
import { ViewWatchHistoryUseCase } from '../usecases/view-watch-history.usecase';

@Injectable()
export class WatchHistoryService implements ViewWatchHistoryUseCase {
  private readonly logger = new Logger(WatchHistoryService.name);

  constructor(
    @InjectRepository(WatchHistory)
    private readonly watchHistoryRepo: Repository<WatchHistory>,
    @Optional()
    @Inject(STORAGE_CONTRACT)
    private readonly storage?: StorageContract,
  ) {}

  async recordWatch(userId: string, videoId: string): Promise<void> {
    if (!userId || !videoId) {
      return;
    }

    try {
      const existing = await this.watchHistoryRepo.findOne({
        where: { userId, videoId },
      });

      if (existing) {
        existing.watchedAt = new Date();
        await this.watchHistoryRepo.save(existing);
        return;
      }

      const created = WatchHistory.create('', userId, videoId, 0, new Date());
      await this.watchHistoryRepo.save(created);
    } catch (error) {
      this.logger.warn(
        `Failed to record watch history for userId=${userId}, videoId=${videoId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  viewWatchHistory(userId: string): Promise<WatchVideoRes[]>;
  viewWatchHistory(
    userId: string,
    pageReq: PageReq,
  ): Promise<Page<WatchVideoRes>>;
  async viewWatchHistory(
    userId: string,
    pageReq?: PageReq,
  ): Promise<WatchVideoRes[] | Page<WatchVideoRes>> {
    if (pageReq) {
      const skip = (pageReq.page - 1) * pageReq.size;
      const [histories, total] = await this.watchHistoryRepo.findAndCount({
        where: { userId },
        relations: { video: true },
        order: { watchedAt: 'DESC' },
        skip,
        take: pageReq.size,
      });

      const data = await Promise.all(
        histories
          .filter((h) => !!h.video)
          .map(async (h) => {
            const v = h.video!;
            const thumbnail = await this.presignThumbnail(
              v.thumbnail || v.processingMetadata?.thumbnailKey,
            );
            return WatchVideoRes.of(
              v.videoId,
              v.authorId,
              v.description,
              v.title,
              thumbnail,
              v.videoFile,
              v.views,
              v.likesCount,
              v.sharesCount,
            );
          }),
      );

      return Page.of(data, total, pageReq);
    }

    const histories = await this.watchHistoryRepo.find({
      where: { userId },
      relations: { video: true },
      order: { watchedAt: 'DESC' },
    });

    return Promise.all(
      histories
        .filter((h) => !!h.video)
        .map(async (h) => {
          const v = h.video!;
          const thumbnail = await this.presignThumbnail(
            v.thumbnail || v.processingMetadata?.thumbnailKey,
          );
          return WatchVideoRes.of(
            v.videoId,
            v.authorId,
            v.description,
            v.title,
            thumbnail,
            v.videoFile,
            v.views,
            v.likesCount,
            v.sharesCount,
          );
        }),
    );
  }

  private async presignThumbnail(keyOrUrl?: string | null): Promise<string> {
    if (!keyOrUrl) {
      return '';
    }
    if (/^https?:\/\//i.test(keyOrUrl) || !this.storage) {
      return keyOrUrl;
    }
    try {
      const presigned = await this.storage.getPresignedDownloadUrl(keyOrUrl);
      return presigned.url;
    } catch (error) {
      this.logger.warn(
        `Failed to presign watch history thumbnail key=${keyOrUrl}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return '';
    }
  }

  async removeFromWatchHistory(userId: string, videoId: string): Promise<void> {
    if (!userId || !videoId) {
      return;
    }
    await this.watchHistoryRepo.delete({ userId, videoId });
  }

  async clearWatchHistory(userId: string): Promise<void> {
    if (!userId) {
      return;
    }
    await this.watchHistoryRepo.delete({ userId });
  }
}
