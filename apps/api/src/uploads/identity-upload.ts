import { BadRequestException } from '@nestjs/common';
import { resolve } from 'node:path';
import { SAFE_IMAGE_TYPES } from './upload-policy';

export const MAX_IDENTITY_FILE_BYTES = 5 * 1024 * 1024;
export const IDENTITY_PROOF_FOLDER = 'ems-identity-proof';
export const IDENTITY_PHOTO_FOLDER = 'ems-identity-photo';
export const LOCAL_IDENTITY_KEY = 'local-identity/';

export function privateIdentityFolder(folder: string) {
  return folder === IDENTITY_PROOF_FOLDER || folder === IDENTITY_PHOTO_FOLDER;
}

export type IdentityUploadFile = {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
};

export function validateIdentityFile(kind: string, file?: IdentityUploadFile) {
  if (kind !== 'proof' && kind !== 'photo')
    throw new BadRequestException(
      'Choose a supporting document or profile photo.',
    );
  if (!file?.buffer?.length || file.buffer.length > MAX_IDENTITY_FILE_BYTES)
    throw new BadRequestException('Choose a file of up to 5 MiB.');
  const { mimetype, buffer } = file;
  const image = SAFE_IMAGE_TYPES.has(mimetype);
  if (!image && !(kind === 'proof' && mimetype === 'application/pdf'))
    throw new BadRequestException(
      kind === 'photo'
        ? 'Choose a JPEG, PNG, WebP or GIF photo.'
        : 'Choose a PDF, JPEG, PNG, WebP or GIF.',
    );
  const signatures: Record<string, () => boolean> = {
    'application/pdf': () =>
      buffer.subarray(0, 5).toString('ascii') === '%PDF-',
    'image/jpeg': () => buffer.subarray(0, 3).toString('hex') === 'ffd8ff',
    'image/png': () =>
      buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    'image/gif': () =>
      ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii')),
    'image/webp': () =>
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP',
  };
  if (!signatures[mimetype]?.())
    throw new BadRequestException(
      'The file contents do not match the selected file type.',
    );
  return kind === 'proof' ? IDENTITY_PROOF_FOLDER : IDENTITY_PHOTO_FOLDER;
}

// The development API is also launched as "node dist/main" with NODE_ENV unset.
export function isLocalIdentityDevelopment() {
  return (
    (!process.env.NODE_ENV ||
      ['development', 'test'].includes(process.env.NODE_ENV)) &&
    process.env.TENANT_BASE_DOMAIN?.trim().toLowerCase() === 'localhost'
  );
}

export function privateLocalIdentityFile(key: string) {
  const fileId = key.slice(LOCAL_IDENTITY_KEY.length);
  if (!key.startsWith(LOCAL_IDENTITY_KEY) || !/^[a-f0-9-]{36}$/.test(fileId))
    throw new Error('Invalid private file key');
  const directory = resolve(__dirname, '../../.private-identity-uploads');
  return { directory, path: resolve(directory, fileId) };
}
