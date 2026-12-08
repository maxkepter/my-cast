import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

@Entity('channel_followers')
@Unique(['channelId', 'followerId'])
@Index(['followerId'])
export class ChannelFollower {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  channelId!: string;

  @Column({ type: 'uuid' })
  followerId!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  static create(params: {
    id?: string;
    channelId: string;
    followerId: string;
    createdAt?: Date;
  }): ChannelFollower {
    const follower = new ChannelFollower();
    if (params.id) {
      follower.id = params.id;
    }
    follower.channelId = params.channelId;
    follower.followerId = params.followerId;
    follower.createdAt = params.createdAt ?? new Date();
    return follower;
  }
}
