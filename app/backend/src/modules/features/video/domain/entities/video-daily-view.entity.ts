import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Video } from './video.entity';

@Entity('video_daily_views')
@Unique(['videoId', 'viewDate'])
@Index(['viewDate', 'videoId'])
export class VideoDailyView {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  videoId!: string;

  @ManyToOne(() => Video, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'videoId' })
  video?: Video;

  @Column({ type: 'date' })
  viewDate!: string;

  @Column({ type: 'int', default: 0 })
  views!: number;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
