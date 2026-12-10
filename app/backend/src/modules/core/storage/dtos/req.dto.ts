import 'reflect-metadata';
import { Type } from 'class-transformer';
import { Readable } from 'node:stream';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import 'multer';

import { StorageUploadReq } from '../contracts/storage.contract';

export class StorageNodeListQueryReq {
  @IsOptional()
  @IsIn(['healthy', 'unhealthy'])
  status?: 'healthy' | 'unhealthy';
}

export class CreateStorageNodeReq {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  id!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @IsUrl({ require_tld: false })
  endpoint!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  region!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  bucket!: string;

  @IsBoolean()
  forcePathStyle!: boolean;

  @IsString()
  @IsNotEmpty()
  accessKeyId!: string;

  @IsString()
  @IsNotEmpty()
  secretAccessKey!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  quotaBytes!: number;

  @IsBoolean()
  isActive!: boolean;
}

export class UpdateStorageNodeReq {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quotaBytes?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsUrl({ require_tld: false })
  endpoint?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  region?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  bucket?: string;

  @IsOptional()
  @IsBoolean()
  forcePathStyle?: boolean;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  accessKeyId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  secretAccessKey?: string;
}

export class UploadReq implements StorageUploadReq {
  key!: string;
  body!: Buffer | Uint8Array | Readable;
  originalName?: string;
  contentType?: string;
  contentLength?: number;
  cacheControl?: string;
  metadata?: Record<string, string>;

  static toReq(file: Express.Multer.File, key: string): UploadReq {
    return {
      key,
      body: file.buffer,
      originalName: file.originalname,
      contentType: file.mimetype,
      contentLength: file.size,
    };
  }
}

export class BucketProbeConfigReq {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export class BatchPresignItemReq {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  key!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  size!: number;
}

export class BatchPresignUploadReq {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  folderKey!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nodeId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(60)
  @Max(3600)
  expiresInSeconds?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => BatchPresignItemReq)
  items!: BatchPresignItemReq[];
}

export class BatchConfirmUploadReq {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  folderKey!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nodeId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5000)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  keys!: string[];
}

export class DeleteFolderSubPrefixesReq {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  folderKey!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nodeId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(200, { each: true })
  subPrefixes!: string[];
}
