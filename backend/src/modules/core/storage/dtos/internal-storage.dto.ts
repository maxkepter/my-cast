import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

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

export class BatchPresignUploadRes {
  folderKey!: string;
  nodeId!: string;
  expiresAt!: string;
  urls!: Array<{ key: string; url: string; expiresAt: string }>;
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

export class BatchConfirmUploadRes {
  folderKey!: string;
  nodeId!: string;
  confirmed!: boolean;
  confirmedCount!: number;
  totalFolderBytes!: number;
  missingKeys!: string[];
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

export class DeleteFolderSubPrefixesRes {
  folderKey!: string;
  nodeId!: string;
  deletedCount!: number;
  remainingFolderBytes!: number;
}
