import { UploadsService } from './uploads.service';
import {
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'node:stream';
import { Role } from '../common/enum/role.enum';
import type { PrismaService } from '../prisma/prisma.service';
import { unlink } from 'node:fs/promises';
import type { StorageConfig } from './storage-config';
import {
  privateLocalIdentityFile,
  validateIdentityFile,
} from './identity-upload';
jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn().mockResolvedValue('https://private-upload.test'),
}));

describe('Private tenant files', () => {
  let service: UploadsService;
  let db: ReturnType<typeof mockDatabase>;
  let send: jest.Mock<Promise<unknown>, [unknown]>;
  const asset = {
    id: 'file-one',
    organizationId: 'org-one',
    uploadedBy: 'user-one',
    status: 'PENDING',
    key: 'private-key',
    fileName: 'photo.png',
    contentType: 'image/png',
    size: 42,
  };
  function mockDatabase() {
    const tx = {
      $executeRaw: jest.fn(),
      organization: {
        findFirst: jest.fn().mockResolvedValue({ id: 'org-one' }),
      },
      fileAsset: {
        create: jest
          .fn<
            Promise<{ id: string }>,
            [{ data: Omit<typeof asset, 'id'> & { folder: string } }]
          >()
          .mockResolvedValue(asset),
        findFirst: jest.fn().mockResolvedValue(asset),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    return {
      ...tx,
      $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx),
    };
  }
  const initialEnv = process.env;
  beforeEach(() => {
    process.env = {
      ...initialEnv,
      S3_ENDPOINT: '',
      S3_BUCKET: '',
      S3_CONDITIONAL_PUT: 'true',
      AWS_PRIVATE_UPLOAD_BUCKET: 'test-private-bucket',
    };
    db = mockDatabase();
    service = new UploadsService(db as unknown as PrismaService);
    send = jest.fn<Promise<unknown>, [unknown]>();
    Object.defineProperty(service, 's3', { value: { send } });
    jest
      .spyOn(service, 'storageReadiness')
      .mockResolvedValue({ checked: true, private: true });
  });
  afterEach(() => {
    process.env = initialEnv;
    jest.clearAllMocks();
  });
  it('binds upload signatures to content type and size, and returns a managed reference', async () => {
    const result = await service.generateUploadUrl(
      'photo.png',
      'image/png',
      'images',
      'org-one',
      42,
      'user-one',
    );
    expect(result.fileUrl).toBe('/api/uploads/files/file-one');
    const [, command, options] = jest.mocked(getSignedUrl).mock.calls[0];
    expect((command as PutObjectCommand).input).toMatchObject({
      ContentType: 'image/png',
      ContentLength: 42,
    });
    expect(options?.signableHeaders).toEqual(
      new Set(['content-type', 'content-length', 'if-none-match']),
    );
    expect(db.$executeRaw).toHaveBeenCalled();
  });
  it.each<[string, number]>([
    ['text/html', 42],
    ['image/svg+xml', 42],
    ['image/png', 0],
    ['image/png', 20971521],
  ])('rejects unsafe type/size %s %s', async (type, size) => {
    await expect(
      service.generateUploadUrl(
        'file',
        type,
        'images',
        'org-one',
        size,
        'user-one',
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(db.fileAsset.create).not.toHaveBeenCalled();
  });
  it('refuses to issue uploads into an unverified/public bucket', async () => {
    jest
      .spyOn(service, 'storageReadiness')
      .mockResolvedValue({ private: false, checked: true });
    await expect(
      service.generateUploadUrl(
        'photo.png',
        'image/png',
        'images',
        'org-one',
        42,
        'user-one',
      ),
    ).rejects.toMatchObject({ status: 503 });
  });
  it('never contacts storage for another company file', async () => {
    db.fileAsset.findFirst.mockResolvedValue(null);
    await expect(service.download('file-one', 'org-two')).rejects.toMatchObject(
      { status: 404 },
    );
    expect(db.fileAsset.findFirst).toHaveBeenCalledWith({
      where: { id: 'file-one', organizationId: 'org-two', status: 'READY' },
    });
    expect(send).not.toHaveBeenCalled();
  });
  it('rejects an uploaded object whose size or type differs', async () => {
    send.mockResolvedValue({ ContentLength: 900, ContentType: 'image/png' });
    await expect(
      service.complete('file-one', 'org-one', 'user-one'),
    ).rejects.toMatchObject({ status: 400 });
    expect(send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
    expect(db.fileAsset.update).toHaveBeenCalledWith({
      where: { id: 'file-one' },
      data: { status: 'REJECTED' },
    });
  });
  it('completes a matching upload and streams only an authorized READY file', async () => {
    send.mockResolvedValueOnce({ ContentLength: 42, ContentType: 'image/png' });
    await service.complete('file-one', 'org-one', 'user-one');
    send.mockResolvedValueOnce({ Body: Readable.from('image') });
    const result = await service.download('file-one', 'org-one');
    expect(send.mock.calls[1][0]).toBeInstanceOf(GetObjectCommand);
    expect(result.getHeaders().type).toBe('image/png');
  });
  const setConfig = (patch: Partial<StorageConfig>) => {
    const target = service as unknown as { config: StorageConfig };
    target.config = { ...target.config, ...patch };
  };
  it('drops the conditional header when the store cannot honour it', async () => {
    setConfig({ conditionalPut: false });
    const result = await service.generateUploadUrl(
      'photo.png',
      'image/png',
      'images',
      'org-one',
      42,
      'user-one',
    );
    const [, command, options] = (getSignedUrl as jest.Mock).mock.calls[0] as [
      unknown,
      { input: { IfNoneMatch?: string } },
      { signableHeaders: Set<string> },
    ];
    expect(command.input.IfNoneMatch).toBeUndefined();
    expect(options.signableHeaders).toEqual(
      new Set(['content-type', 'content-length']),
    );
    expect(result.uploadHeaders).toEqual({ 'Content-Type': 'image/png' });
  });
  describe('readiness of an S3-compatible store', () => {
    let fetchMock: jest.SpiedFunction<typeof fetch>;
    beforeEach(() => {
      (service.storageReadiness as jest.Mock).mockRestore();
      setConfig({ endpoint: 'https://files.example.test' });
      fetchMock = jest.spyOn(global, 'fetch');
    });
    afterEach(() => fetchMock.mockRestore());
    it('is private when our keys reach the bucket and strangers are refused', async () => {
      send.mockResolvedValue({});
      fetchMock.mockResolvedValue(new Response(null, { status: 403 }));
      await expect(service.storageReadiness()).resolves.toEqual({
        private: true,
        checked: true,
      });
      expect(send.mock.calls[0][0]).toBeInstanceOf(HeadBucketCommand);
      expect(fetchMock.mock.calls[0][0]).toBe(
        'https://files.example.test/test-private-bucket?list-type=2&max-keys=1',
      );
    });
    it('is not private when anyone can list the bucket', async () => {
      send.mockResolvedValue({});
      fetchMock.mockResolvedValue(new Response('<ListBucketResult/>'));
      await expect(service.storageReadiness()).resolves.toEqual({
        private: false,
        checked: true,
      });
    });
    it('is unchecked when the store cannot be reached', async () => {
      send.mockRejectedValue(new Error('ECONNREFUSED'));
      await expect(service.storageReadiness()).resolves.toEqual({
        private: false,
        checked: false,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('identity correction files', () => {
    const pdf = {
      originalname: 'evidence.pdf',
      mimetype: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\nDummy evidence'),
    };
    const owner = { roleLevel: Role.EMPLOYEE, userId: 'user-one' };
    const hr = { roleLevel: Role.HR, userId: 'hr-user' };
    const colleague = { roleLevel: Role.EMPLOYEE, userId: 'other-user' };
    const managedProof = {
      ...asset,
      folder: 'ems-identity-proof',
      status: 'READY',
      contentType: pdf.mimetype,
      fileName: pdf.originalname,
    };

    it.each(['ems-identity-proof', 'ems-identity-photo'])(
      'keeps %s out of the general presign route',
      async (folder) => {
        await expect(
          service.generateUploadUrl(
            'file.pdf',
            pdf.mimetype,
            folder,
            'org-one',
            42,
            owner.userId,
          ),
        ).rejects.toMatchObject({ status: 400 });
      },
    );

    it('checks role and owner before opening proof or pending photos, including the separate platform-admin route', async () => {
      for (const folder of ['ems-identity-photo', 'ems-identity-proof']) {
        db.fileAsset.findFirst.mockResolvedValue({ ...managedProof, folder });
        for (const viewer of [
          undefined,
          colleague,
          { ...colleague, roleLevel: Role.SUPER_ADMIN },
        ]) {
          await expect(
            service.download(asset.id, 'org-one', viewer),
          ).rejects.toMatchObject({ status: 404 });
        }
      }
      expect(send).not.toHaveBeenCalled();
      for (const viewer of [hr, owner]) {
        send.mockResolvedValueOnce({ Body: Readable.from(pdf.buffer) });
        const file = await service.download(asset.id, 'org-one', viewer);
        expect(file.getHeaders().disposition).toMatch(/^attachment/);
      }
      db.organization.findFirst.mockResolvedValue(null);
      await expect(
        service.download(asset.id, 'org-one', hr),
      ).rejects.toMatchObject({ status: 404 });
    });

    it('uploads validated proof to private S3 and returns only managed file metadata', async () => {
      const result = await service.uploadIdentity(
        'proof',
        pdf,
        'org-one',
        owner.userId,
      );
      expect(result).toEqual({
        id: asset.id,
        fileUrl: '/api/uploads/files/file-one',
      });
      expect(send.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand);
      expect((send.mock.calls[0][0] as PutObjectCommand).input.IfNoneMatch).toBe('*');
      expect(db.fileAsset.create.mock.calls[0][0].data).toMatchObject({
        organizationId: 'org-one',
        uploadedBy: owner.userId,
        folder: 'ems-identity-proof',
        status: 'READY',
      });
    });

    it('uses a Garage bucket for proof in local development and honours its conditional PUT setting', async () => {
      process.env = {
        ...process.env,
        TENANT_BASE_DOMAIN: 'localhost',
        NODE_ENV: 'development',
        AWS_PRIVATE_UPLOAD_BUCKET: '',
        AWS_S3_BUCKET: '',
        AWS_S3_BUCKET_NAME: '',
        S3_ENDPOINT: 'https://files.example.test',
        S3_BUCKET: 'garage-dev',
        S3_CONDITIONAL_PUT: 'false',
      };
      const garage = new UploadsService(db as unknown as PrismaService);
      Object.defineProperty(garage, 's3', { value: { send } });
      jest.spyOn(garage, 'storageReadiness').mockResolvedValue({ private: true, checked: true });
      await garage.uploadIdentity('proof', pdf, 'org-one', owner.userId);
      const [command] = send.mock.calls[0];
      expect(command).toBeInstanceOf(PutObjectCommand);
      const input = (command as PutObjectCommand).input;
      expect(input.Bucket).toBe('garage-dev');
      expect(input.IfNoneMatch).toBeUndefined();
    });

    it('rejects mislabeled contents, oversized files, PDFs as photos and unverified buckets', async () => {
      expect(() =>
        validateIdentityFile('proof', {
          ...pdf,
          buffer: Buffer.from('<html>not PDF</html>'),
        }),
      ).toThrow();
      expect(() => validateIdentityFile('photo', pdf)).toThrow();
      expect(() =>
        validateIdentityFile('proof', {
          ...pdf,
          buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
        }),
      ).toThrow();
      jest
        .spyOn(service, 'storageReadiness')
        .mockResolvedValue({ private: false, checked: true });
      await expect(
        service.uploadIdentity('proof', pdf, 'org-one', owner.userId),
      ).rejects.toMatchObject({ status: 503 });
      expect(send).not.toHaveBeenCalled();
      expect(db.fileAsset.create).not.toHaveBeenCalled();
    });

    it('retains file bytes across local service instances and refuses local files in production', async () => {
      const originalEnv = process.env;
      process.env = {
        ...process.env,
        TENANT_BASE_DOMAIN: 'localhost',
        NODE_ENV: 'development',
        AWS_PRIVATE_UPLOAD_BUCKET: '',
        AWS_S3_BUCKET: '',
        AWS_S3_BUCKET_NAME: '',
        S3_BUCKET: '',
      };
      let savedKey: string | undefined;
      try {
        db.fileAsset.create.mockImplementation(({ data }) => {
          savedKey = data.key;
          db.fileAsset.findFirst.mockResolvedValue({ ...data, id: asset.id });
          return Promise.resolve({ id: asset.id });
        });
        const local = new UploadsService(db as unknown as PrismaService);
        Object.defineProperty(local, 's3', { value: { send } });
        await local.uploadIdentity('proof', pdf, 'org-one', owner.userId);
        expect(savedKey).toMatch(/^local-identity\/[a-f0-9-]{36}$/);
        const fresh = new UploadsService(db as unknown as PrismaService);
        const document = await fresh.download(asset.id, 'org-one', hr);
        const parts: Buffer[] = [];
        for await (const chunk of document.getStream()) {
          if (Buffer.isBuffer(chunk)) parts.push(chunk);
        }
        expect(Buffer.concat(parts)).toEqual(pdf.buffer);
        process.env.NODE_ENV = 'production';
        await expect(
          fresh.download(asset.id, 'org-one', owner),
        ).rejects.toMatchObject({ status: 404 });
        expect(send).not.toHaveBeenCalled();
      } finally {
        process.env = originalEnv;
        if (savedKey) await unlink(privateLocalIdentityFile(savedKey).path);
      }
    });
  });
});
