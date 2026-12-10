import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const VIDEO_LEAKAGE_PATTERN =
  /\b(video|videos|videoId|hls|storyboard|preview|previews|thumbnail|thumbnails)\b|master\.m3u8/i;

function collectRelativeFiles(rootDir: string, currentDir = rootDir): string[] {
  if (!existsSync(currentDir)) {
    return [];
  }

  const entries = readdirSync(currentDir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectRelativeFiles(rootDir, fullPath));
    } else if (entry.isFile() || statSync(fullPath).isFile()) {
      const rel = path.relative(rootDir, fullPath).split(path.sep).join('/');
      files.push(rel);
    }
  }

  return files.sort();
}

function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function collectProductionTsFiles(rootDir: string): string[] {
  return collectRelativeFiles(rootDir).filter(
    (rel) =>
      rel.endsWith('.ts') &&
      !rel.endsWith('.spec.ts') &&
      !rel.endsWith('.d.ts'),
  );
}

describe('Core Architecture Invariants', () => {
  it('enforces 100% SHA-256 byte-for-byte parity for core/internal-com between backend and video-transcoder', () => {
    const backendDir = path.join(
      REPO_ROOT,
      'backend/src/modules/core/internal-com',
    );
    const transcoderDir = path.join(
      REPO_ROOT,
      'video-transcoder/src/modules/core/internal-com',
    );

    const backendFiles = collectRelativeFiles(backendDir);
    const transcoderFiles = collectRelativeFiles(transcoderDir);

    expect(backendFiles.length).toBeGreaterThan(0);
    expect(transcoderFiles).toEqual(backendFiles);

    const mismatched: string[] = [];
    for (const rel of backendFiles) {
      const backendHash = sha256File(path.join(backendDir, rel));
      const transcoderHash = sha256File(path.join(transcoderDir, rel));
      if (backendHash !== transcoderHash) {
        mismatched.push(rel);
      }
    }

    expect(mismatched).toEqual([]);
  });

  it('enforces 100% SHA-256 byte-for-byte parity for core/messaging between backend and video-transcoder', () => {
    const backendDir = path.join(
      REPO_ROOT,
      'backend/src/modules/core/messaging',
    );
    const transcoderDir = path.join(
      REPO_ROOT,
      'video-transcoder/src/modules/core/messaging',
    );

    const backendFiles = collectRelativeFiles(backendDir);
    const transcoderFiles = collectRelativeFiles(transcoderDir);

    expect(backendFiles.length).toBeGreaterThan(0);
    expect(transcoderFiles).toEqual(backendFiles);

    const mismatched: string[] = [];
    for (const rel of backendFiles) {
      const backendHash = sha256File(path.join(backendDir, rel));
      const transcoderHash = sha256File(path.join(transcoderDir, rel));
      if (backendHash !== transcoderHash) {
        mismatched.push(rel);
      }
    }

    expect(mismatched).toEqual([]);
  });

  it('enforces Zero Video Leakage in production .ts files of backend and video-transcoder core/storage', () => {
    const storageDirs = [
      path.join(REPO_ROOT, 'backend/src/modules/core/storage'),
      path.join(REPO_ROOT, 'video-transcoder/src/modules/core/storage'),
    ];

    const violations: Array<{ file: string; match: string }> = [];

    for (const dir of storageDirs) {
      const prodFiles = collectProductionTsFiles(dir);
      expect(prodFiles.length).toBeGreaterThan(0);

      for (const rel of prodFiles) {
        const fullPath = path.join(dir, rel);
        const content = readFileSync(fullPath, 'utf-8');
        const match = VIDEO_LEAKAGE_PATTERN.exec(content);
        if (match) {
          violations.push({
            file: path.relative(REPO_ROOT, fullPath).split(path.sep).join('/'),
            match: match[0],
          });
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('verifies legacy infra/client is removed, ClientModule has 0 references, and core/storage has 0 axios references', () => {
    const legacyClientDir = path.join(
      REPO_ROOT,
      'video-transcoder/src/modules/infra/client',
    );
    expect(existsSync(legacyClientDir)).toBe(false);

    const transcoderSrcDir = path.join(REPO_ROOT, 'video-transcoder/src');
    const transcoderProdFiles = collectProductionTsFiles(transcoderSrcDir);
    expect(transcoderProdFiles.length).toBeGreaterThan(0);

    const clientModuleRefs: string[] = [];
    for (const rel of transcoderProdFiles) {
      const content = readFileSync(path.join(transcoderSrcDir, rel), 'utf-8');
      if (/\bClientModule\b/.test(content)) {
        clientModuleRefs.push(rel);
      }
    }
    expect(clientModuleRefs).toEqual([]);

    const storageDir = path.join(
      REPO_ROOT,
      'video-transcoder/src/modules/core/storage',
    );
    const storageProdFiles = collectProductionTsFiles(storageDir);
    expect(storageProdFiles.length).toBeGreaterThan(0);

    const axiosRefsInStorage: string[] = [];
    for (const rel of storageProdFiles) {
      const content = readFileSync(path.join(storageDir, rel), 'utf-8');
      if (/\baxios\b/i.test(content)) {
        axiosRefsInStorage.push(rel);
      }
    }
    expect(axiosRefsInStorage).toEqual([]);
  });
});
