import { Injectable } from '@nestjs/common';
import { InvalidStorageInputException } from '../exceptions/storage-domain.exception';

const MAX_STORAGE_KEY_LENGTH = 500;

@Injectable()
export class StorageKeyValidationPolicy {
  normalize(key: string): string {
    if (
      !key ||
      key.length > MAX_STORAGE_KEY_LENGTH ||
      key.startsWith('/') ||
      key.includes('..') ||
      key.includes('//') ||
      key.includes('\\') ||
      /[\x00-\x1f\x7f]/.test(key)
    ) {
      throw new InvalidStorageInputException('Invalid storage key');
    }

    const segments = key.split('/');
    if (segments.some((segment) => segment === '.' || segment === '..')) {
      throw new InvalidStorageInputException('Invalid storage key');
    }

    return key;
  }

  validateFolderKey(folderKey: string): string {
    const normalized = this.normalize(folderKey);
    const segments = normalized.split('/').filter(Boolean);
    if (!normalized.endsWith('/') || segments.length < 2) {
      throw new InvalidStorageInputException('Invalid folder key');
    }
    return normalized;
  }

  assertKeyInFolder(key: string, folderKey: string): string {
    const normalizedFolder = this.validateFolderKey(folderKey);
    const normalizedKey = this.normalize(key);
    if (
      normalizedKey.endsWith('/') ||
      normalizedKey === normalizedFolder ||
      !normalizedKey.startsWith(normalizedFolder)
    ) {
      throw new InvalidStorageInputException(
        'Storage key must be a file inside the target folder',
      );
    }
    return normalizedKey;
  }

  normalizeRelativeSubPrefix(subPrefix: string): string {
    if (!subPrefix || subPrefix.startsWith('/')) {
      throw new InvalidStorageInputException('Invalid storage sub-prefix');
    }
    const candidate = subPrefix.endsWith('/') ? subPrefix : `${subPrefix}/`;
    const normalized = this.normalize(candidate);
    const segments = normalized.split('/').filter(Boolean);
    if (segments.length < 1) {
      throw new InvalidStorageInputException('Invalid storage sub-prefix');
    }
    return normalized;
  }

  extractCandidateFolderKeys(objectKey: string): string[] {
    const normalized = this.normalize(objectKey);
    const parts = normalized.split('/');
    const folderSegments = parts.slice(0, -1).filter(Boolean);
    if (folderSegments.length < 2) {
      return [];
    }

    const candidates: string[] = [];
    for (let i = folderSegments.length; i >= 2; i--) {
      candidates.push(`${folderSegments.slice(0, i).join('/')}/`);
    }
    return candidates;
  }

  validateDeletePrefix(prefixKey: string): string {
    const normalized = this.normalize(prefixKey);
    const prefix = normalized.endsWith('/') ? normalized : `${normalized}/`;
    const segments = prefix.split('/').filter(Boolean);
    if (prefix === '/' || segments.length < 2) {
      throw new InvalidStorageInputException('Unsafe storage delete prefix');
    }
    return prefix;
  }
}
