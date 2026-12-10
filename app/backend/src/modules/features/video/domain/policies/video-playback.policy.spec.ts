import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { Video } from '../entities/video.entity';
import { VideoStatus } from '../enums/video-status.enum';
import { VideoVisibility } from '../enums/video-visibility.enum';
import { VideoConfig } from '../value-objects/video-config.vo';
import { VideoPlaybackPolicy } from './video-playback.policy';

describe('VideoPlaybackPolicy', () => {
  const policy = new VideoPlaybackPolicy();
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const viewerId = '22222222-2222-4222-8222-222222222222';
  const now = new Date('2026-12-09T12:00:00.000Z');

  const makeVideo = (
    visibility: VideoVisibility,
    status: VideoStatus,
    scheduledAt?: Date,
  ): Video =>
    Video.create(
      '33333333-3333-4333-8333-333333333333',
      ownerId,
      'desc',
      'title',
      'thumb.jpg',
      'video.mp4',
      0,
      VideoConfig.create(visibility, true, scheduledAt),
      0,
      0,
      status,
    );

  describe('assertCanWatch', () => {
    it('throws NotFoundException when video is null or undefined', () => {
      expect(() => policy.assertCanWatch(null, viewerId, now)).toThrow(
        NotFoundException,
      );
      expect(() => policy.assertCanWatch(undefined, null, now)).toThrow(
        NotFoundException,
      );
    });

    it('throws ForbiddenException for PRIVATE video before checking non-PROCESSED status', () => {
      const video = makeVideo(VideoVisibility.PRIVATE, VideoStatus.PROCESSING);
      expect(() => policy.assertCanWatch(video, viewerId, now)).toThrow(
        ForbiddenException,
      );
      expect(() => policy.assertCanWatch(video, null, now)).toThrow(
        ForbiddenException,
      );
    });

    it('allows owner to watch PRIVATE PROCESSED video', () => {
      const video = makeVideo(VideoVisibility.PRIVATE, VideoStatus.PROCESSED);
      expect(policy.assertCanWatch(video, ownerId, now)).toBe(video);
    });

    it('throws ForbiddenException for unpublished SCHEDULED video for non-owner', () => {
      const future = new Date('2026-12-10T00:00:00.000Z');
      const video = makeVideo(
        VideoVisibility.SCHEDULED,
        VideoStatus.PROCESSING,
        future,
      );
      expect(() => policy.assertCanWatch(video, viewerId, now)).toThrow(
        ForbiddenException,
      );
    });

    it('allows guest to watch SCHEDULED PROCESSED video after scheduledAt', () => {
      const past = new Date('2026-12-09T11:00:00.000Z');
      const video = makeVideo(
        VideoVisibility.SCHEDULED,
        VideoStatus.PROCESSED,
        past,
      );
      expect(policy.assertCanWatch(video, null, now)).toBe(video);
    });

    it('allows owner to watch unpublished SCHEDULED PROCESSED video', () => {
      const future = new Date('2026-12-10T00:00:00.000Z');
      const video = makeVideo(
        VideoVisibility.SCHEDULED,
        VideoStatus.PROCESSED,
        future,
      );
      expect(policy.assertCanWatch(video, ownerId, now)).toBe(video);
    });

    it.each([
      VideoStatus.UPLOADING,
      VideoStatus.UPLOADED,
      VideoStatus.PROCESSING,
      VideoStatus.FAILED,
    ])('throws ConflictException when videoStatus is %s', (status) => {
      const video = makeVideo(VideoVisibility.PUBLIC, status);
      expect(() => policy.assertCanWatch(video, ownerId, now)).toThrow(
        ConflictException,
      );
    });

    it('allows guest to watch PUBLIC and UNLISTED PROCESSED videos', () => {
      const pub = makeVideo(VideoVisibility.PUBLIC, VideoStatus.PROCESSED);
      const unlisted = makeVideo(
        VideoVisibility.UNLISTED,
        VideoStatus.PROCESSED,
      );
      expect(policy.assertCanWatch(pub, null, now)).toBe(pub);
      expect(policy.assertCanWatch(unlisted, null, now)).toBe(unlisted);
    });
  });

  describe('canIncludeInPlaylistView', () => {
    it('excludes null, other-author PRIVATE, unpublished SCHEDULED, and non-PROCESSED for non-owners', () => {
      const future = new Date('2026-12-10T00:00:00.000Z');
      expect(policy.canIncludeInPlaylistView(null, viewerId, now)).toBe(false);
      expect(
        policy.canIncludeInPlaylistView(
          makeVideo(VideoVisibility.PRIVATE, VideoStatus.PROCESSED),
          viewerId,
          now,
        ),
      ).toBe(false);
      expect(
        policy.canIncludeInPlaylistView(
          makeVideo(VideoVisibility.SCHEDULED, VideoStatus.PROCESSED, future),
          viewerId,
          now,
        ),
      ).toBe(false);
      expect(
        policy.canIncludeInPlaylistView(
          makeVideo(VideoVisibility.PUBLIC, VideoStatus.PROCESSING),
          viewerId,
          now,
        ),
      ).toBe(false);
    });

    it('includes PRIVATE or non-PROCESSED video when viewer is owner', () => {
      expect(
        policy.canIncludeInPlaylistView(
          makeVideo(VideoVisibility.PRIVATE, VideoStatus.PROCESSING),
          ownerId,
          now,
        ),
      ).toBe(true);
    });
  });
});
