import {
  StoragePresignedDownloadRes,
  StoragePresignedUploadRes,
  StoragePresignedUrlOptionsReq,
  StorageUploadRes,
} from '../contracts/storage.contract';

export class UploadRes implements StorageUploadRes {
  storageId!: string;
  etag!: string;
  originalName?: string;
  key!: string;

  static of(
    storageId: string,
    etag: string,
    originalName?: string,
    key?: string,
  ): UploadRes {
    const res = new UploadRes();
    res.storageId = storageId;
    res.etag = etag;
    res.originalName = originalName;
    res.key = key || originalName || '';
    return res;
  }
}

export class PresignedUrlOptionsRes implements StoragePresignedUrlOptionsReq {
  expiresIn?: number;
  contentType?: string;

  static of(expiresIn?: number, contentType?: string): PresignedUrlOptionsRes {
    const res = new PresignedUrlOptionsRes();
    res.expiresIn = expiresIn;
    res.contentType = contentType;
    return res;
  }
}

export class PresignedDowloadRes implements StoragePresignedDownloadRes {
  storageId!: string;
  url!: string;
  expiresIn?: number;
  key!: string;

  static of(
    storageId: string,
    url: string,
    expiresIn?: number,
    key?: string,
  ): PresignedDowloadRes {
    const res = new PresignedDowloadRes();
    res.storageId = storageId;
    res.url = url;
    res.expiresIn = expiresIn;
    res.key = key || '';
    return res;
  }
}

export class PresignedUploadRes implements StoragePresignedUploadRes {
  storageId!: string;
  url!: string;
  options?: StoragePresignedUrlOptionsReq;
  key!: string;

  static of(
    storageId: string,
    url: string,
    options?: StoragePresignedUrlOptionsReq,
    key?: string,
  ): PresignedUploadRes {
    const res = new PresignedUploadRes();
    res.storageId = storageId;
    res.url = url;
    res.options = options;
    res.key = key || '';
    return res;
  }
}

export class StorageNodeRes {
  nodeId!: string;
  name!: string;
  endpoint!: string;
  region!: string;
  bucket!: string;
  quotaBytes!: number;
  usedBytes!: number;
  isActive!: boolean;
  isHealthy!: boolean;
  createdAt!: Date;

  static of(
    nodeId: string,
    name: string,
    endpoint: string,
    region: string,
    bucket: string,
    quotaBytes: number,
    usedBytes: number,
    isActive: boolean,
    isHealthy: boolean,
    createdAt: Date,
  ): StorageNodeRes {
    const res = new StorageNodeRes();
    res.nodeId = nodeId;
    res.name = name;
    res.endpoint = endpoint;
    res.region = region;
    res.bucket = bucket;
    res.quotaBytes = quotaBytes;
    res.usedBytes = usedBytes;
    res.isActive = isActive;
    res.isHealthy = isHealthy;
    res.createdAt = createdAt;
    return res;
  }
}

export class StorageNodeListRes {
  totalNodes!: number;
  nodes!: StorageNodeRes[];

  static of(totalNodes: number, nodes: StorageNodeRes[]): StorageNodeListRes {
    const res = new StorageNodeListRes();
    res.totalNodes = totalNodes;
    res.nodes = nodes;
    return res;
  }
}

export class StorageNodeHealthRes {
  nodeId!: string;
  isHealthy!: boolean;
  checkedAt!: Date;

  static of(
    nodeId: string,
    isHealthy: boolean,
    checkedAt: Date,
  ): StorageNodeHealthRes {
    const res = new StorageNodeHealthRes();
    res.nodeId = nodeId;
    res.isHealthy = isHealthy;
    res.checkedAt = checkedAt;
    return res;
  }
}

export class BatchPresignUploadRes {
  folderKey!: string;
  nodeId!: string;
  expiresAt!: string;
  urls!: Array<{ key: string; url: string; expiresAt: string }>;

  static of(
    folderKey: string,
    nodeId: string,
    expiresAt: string,
    urls: Array<{ key: string; url: string; expiresAt: string }>,
  ): BatchPresignUploadRes {
    const res = new BatchPresignUploadRes();
    res.folderKey = folderKey;
    res.nodeId = nodeId;
    res.expiresAt = expiresAt;
    res.urls = urls;
    return res;
  }
}

export class BatchConfirmUploadRes {
  folderKey!: string;
  nodeId!: string;
  confirmed!: boolean;
  confirmedCount!: number;
  totalFolderBytes!: number;
  missingKeys!: string[];

  static of(
    folderKey: string,
    nodeId: string,
    confirmed: boolean,
    confirmedCount: number,
    totalFolderBytes: number,
    missingKeys: string[],
  ): BatchConfirmUploadRes {
    const res = new BatchConfirmUploadRes();
    res.folderKey = folderKey;
    res.nodeId = nodeId;
    res.confirmed = confirmed;
    res.confirmedCount = confirmedCount;
    res.totalFolderBytes = totalFolderBytes;
    res.missingKeys = missingKeys;
    return res;
  }
}

export class DeleteFolderSubPrefixesRes {
  folderKey!: string;
  nodeId!: string;
  deletedCount!: number;
  remainingFolderBytes!: number;

  static of(
    folderKey: string,
    nodeId: string,
    deletedCount: number,
    remainingFolderBytes: number,
  ): DeleteFolderSubPrefixesRes {
    const res = new DeleteFolderSubPrefixesRes();
    res.folderKey = folderKey;
    res.nodeId = nodeId;
    res.deletedCount = deletedCount;
    res.remainingFolderBytes = remainingFolderBytes;
    return res;
  }
}
