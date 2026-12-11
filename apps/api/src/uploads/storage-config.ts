import type { S3ClientConfig } from '@aws-sdk/client-s3';

/**
 * Where private uploads live. With no S3_ENDPOINT the client talks to AWS S3
 * (the original setup). With S3_ENDPOINT set it talks to any S3-compatible
 * store, such as Garage on our VPS or Cloudflare R2.
 *
 * S3_ENDPOINT must be the public HTTPS address of the store: browsers upload
 * straight to the presigned URL, and the signature covers the host.
 */
export interface StorageConfig {
  endpoint?: string;
  bucket?: string;
  conditionalPut: boolean;
  client: S3ClientConfig;
}

function flag(value: string | undefined, fallback: boolean) {
  if (value === undefined || value.trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(value.trim().toLowerCase());
}

export function storageConfig(
  env: NodeJS.ProcessEnv = process.env,
): StorageConfig {
  const endpoint = env.S3_ENDPOINT?.trim().replace(/\/+$/, '') || undefined;
  const accessKeyId = env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.S3_SECRET_ACCESS_KEY?.trim();
  const client: S3ClientConfig = {
    region:
      env.S3_REGION || env.AWS_REGION || (endpoint ? 'garage' : undefined),
    requestChecksumCalculation: 'WHEN_REQUIRED',
    maxAttempts: 1,
    requestHandler: { connectionTimeout: 3000, requestTimeout: 20000 },
  };
  if (endpoint) {
    client.endpoint = endpoint;
    client.forcePathStyle = flag(env.S3_FORCE_PATH_STYLE, true);
  }
  // Dedicated keys, so storage never borrows the AWS keys the email service reads.
  if (accessKeyId && secretAccessKey)
    client.credentials = { accessKeyId, secretAccessKey };
  return {
    endpoint,
    bucket:
      env.S3_BUCKET ||
      env.AWS_PRIVATE_UPLOAD_BUCKET ||
      env.AWS_S3_BUCKET_NAME ||
      env.AWS_S3_BUCKET ||
      undefined,
    // Sends If-None-Match: * on uploads so an object can never be overwritten.
    // AWS and R2 enforce it; Garage v2.6.0 accepts it but ignores it.
    // Switch off with S3_CONDITIONAL_PUT=false if a store rejects the header.
    conditionalPut: flag(env.S3_CONDITIONAL_PUT, true),
    client,
  };
}
