import { storageConfig } from './storage-config';

describe('Upload storage config', () => {
  it('keeps the AWS defaults when no endpoint is set', () => {
    const config = storageConfig({
      AWS_REGION: 'eu-north-1',
      AWS_PRIVATE_UPLOAD_BUCKET: 'old-bucket',
    });
    expect(config.endpoint).toBeUndefined();
    expect(config.bucket).toBe('old-bucket');
    expect(config.conditionalPut).toBe(true);
    expect(config.client).toMatchObject({ region: 'eu-north-1' });
    expect(config.client.endpoint).toBeUndefined();
    expect(config.client.credentials).toBeUndefined();
  });
  it('targets an S3-compatible store with its own keys and path-style URLs', () => {
    const config = storageConfig({
      S3_ENDPOINT: 'https://files.example.test/',
      S3_BUCKET: 'uploads-prod',
      S3_ACCESS_KEY_ID: 'GK123',
      S3_SECRET_ACCESS_KEY: 'secret',
      AWS_ACCESS_KEY_ID: 'ses-key',
      AWS_PRIVATE_UPLOAD_BUCKET: 'old-bucket',
    });
    expect(config.endpoint).toBe('https://files.example.test');
    expect(config.bucket).toBe('uploads-prod');
    expect(config.client).toMatchObject({
      endpoint: 'https://files.example.test',
      forcePathStyle: true,
      region: 'garage',
      credentials: { accessKeyId: 'GK123', secretAccessKey: 'secret' },
    });
  });
  it('lets a store opt out of conditional uploads and path-style URLs', () => {
    const config = storageConfig({
      S3_ENDPOINT: 'https://files.example.test',
      S3_REGION: 'auto',
      S3_CONDITIONAL_PUT: 'false',
      S3_FORCE_PATH_STYLE: 'false',
    });
    expect(config.conditionalPut).toBe(false);
    expect(config.client).toMatchObject({
      region: 'auto',
      forcePathStyle: false,
    });
  });
});
