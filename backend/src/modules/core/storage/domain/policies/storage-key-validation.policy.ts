import { Injectable } from '@nestjs/common';
import { InvalidStorageInputException } from '../exceptions/storage-domain.exception';

@Injectable()
export class StorageKeyValidationPolicy {
  normalize(key: string): string {
    if (
      !key ||
      key.startsWith('/') ||
      key.includes('..') ||
      key.includes('//') ||
      key.includes('\\') ||
      /[\x00-\x1f\x7f]/.test(key)
    )
      throw new InvalidStorageInputException('Invalid storage key');
    return key;
  }

  videoFolder(key: string): string {
    this.normalize(key);
    const match =
      /^(videos\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/)/i.exec(
        key,
      );
    if (!match)
      throw new InvalidStorageInputException(
        'Storage key must belong to a video folder',
      );
    return match[1];
  }

  validateDeletePrefix(key: string): string {
    this.normalize(key);
    const prefix = key.endsWith('/') ? key : `${key}/`;
    const segments = prefix.split('/').filter(Boolean);
    if (
      prefix === '/' ||
      segments.length < 2 ||
      (segments[0] === 'videos' &&
        (segments.length !== 2 ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            segments[1],
          )))
    ) {
      throw new InvalidStorageInputException('Unsafe storage delete prefix');
    }
    return prefix;
  }
}
