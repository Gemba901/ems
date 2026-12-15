import { tenantTransaction } from '../prisma/tenant-transaction';
import { companyUploadKey } from './upload-key';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  StreamableFile,
} from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  GetPublicAccessBlockCommand,
  GetBucketPolicyStatusCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { PrismaService } from '../prisma/prisma.service';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { SAFE_IMAGE_TYPES, validateUpload } from './upload-policy';
import { storageConfig } from './storage-config';
import { Role } from '../common/enum/role.enum';
import {
  type IdentityUploadFile,
  isLocalIdentityDevelopment,
  LOCAL_IDENTITY_KEY,
  privateIdentityFolder,
  privateLocalIdentityFile,
  validateIdentityFile,
} from './identity-upload';

interface DownloadViewer {
  userId: string;
  roleLevel: Role;
}

@Injectable()
export class UploadsService {
  private readonly config = storageConfig();
  private readonly s3 = new S3Client(this.config.client);
  constructor(private readonly db: PrismaService) {}
  private bucket() {
    const name = this.config.bucket;
    if (!name) throw new Error('Configure the private upload bucket');
    return name;
  }
  async generateUploadUrl(
    fileName: string,
    fileType: string,
    folder: string,
    organizationId: string,
    size: number,
    uploadedBy: string,
  ) {
    if (privateIdentityFolder(folder))
      throw new BadRequestException('Use the identity document upload form.');
    validateUpload(fileType, size);
    if (!(await this.storageReadiness()).private)
      throw new ServiceUnavailableException(
        'Private upload storage is not ready',
      );
    const key = companyUploadKey(organizationId, folder, fileName);
    const conditional = this.config.conditionalPut;
    const uploadUrl = await getSignedUrl(
      this.s3,
      new PutObjectCommand({
        Bucket: this.bucket(),
        Key: key,
        ContentType: fileType,
        ContentLength: size,
        ...(conditional ? { IfNoneMatch: '*' } : {}),
      }),
      {
        expiresIn: 60,
        signableHeaders: new Set([
          'content-type',
          'content-length',
          ...(conditional ? ['if-none-match'] : []),
        ]),
      },
    );
    const asset = await tenantTransaction(this.db, organizationId, (tx) =>
      tx.fileAsset.create({
        data: {
          organizationId,
          uploadedBy,
          key,
          fileName,
          contentType: fileType,
          size,
          folder,
        },
      }),
    );
    return {
      id: asset.id,
      uploadHeaders: {
        'Content-Type': fileType,
        ...(conditional ? { 'If-None-Match': '*' } : {}),
      },
      uploadUrl,
      fileUrl: `/api/uploads/files/${asset.id}`,
      key,
    };
  }
  async uploadIdentity(
    kind: string,
    file: IdentityUploadFile,
    organizationId: string,
    uploadedBy: string,
  ) {
    const folder = validateIdentityFile(kind, file);
    const objectKey = companyUploadKey(
      organizationId,
      folder,
      file.originalname,
    );
    const local = !this.config.bucket && !this.config.endpoint && isLocalIdentityDevelopment();
    const key = local ? LOCAL_IDENTITY_KEY + randomUUID() : objectKey;
    if (local) {
      const location = privateLocalIdentityFile(key);
      await mkdir(location.directory, { recursive: true, mode: 0o700 });
      await writeFile(location.path, file.buffer, { flag: 'wx', mode: 0o600 });
    } else {
      if (!(await this.storageReadiness()).private)
        throw new ServiceUnavailableException(
          'Private upload storage is not ready.',
        );
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket(),
          Key: key,
          ContentType: file.mimetype,
          ContentLength: file.buffer.length,
          Body: file.buffer,
          ...(this.config.conditionalPut ? { IfNoneMatch: '*' } : {}),
        }),
      );
    }
    try {
      const asset = await tenantTransaction(this.db, organizationId, (tx) =>
        tx.fileAsset.create({
          data: {
            organizationId,
            uploadedBy,
            key,
            fileName: file.originalname,
            contentType: file.mimetype,
            size: file.buffer.length,
            folder,
            status: 'READY',
          },
          select: { id: true },
        }),
      );
      return { id: asset.id, fileUrl: `/api/uploads/files/${asset.id}` };
    } catch (error) {
      if (local)
        await unlink(privateLocalIdentityFile(key).path).catch(() => undefined);
      else
        await this.s3
          .send(new DeleteObjectCommand({ Bucket: this.bucket(), Key: key }))
          .catch(() => undefined);
      throw error;
    }
  }
  async complete(id: string, organizationId: string, uploadedBy: string) {
    const asset = await tenantTransaction(this.db, organizationId, (tx) =>
      tx.fileAsset.findFirst({ where: { id, organizationId, uploadedBy } }),
    );
    if (!asset) throw new NotFoundException('File not found');
    if (asset.status === 'READY')
      return { fileUrl: `/api/uploads/files/${id}` };
    if (asset.status !== 'PENDING')
      throw new BadRequestException('Upload rejected');
    const object = await this.s3.send(
      new HeadObjectCommand({ Bucket: this.bucket(), Key: asset.key }),
    );
    if (
      object.ContentLength !== asset.size ||
      object.ContentType !== asset.contentType
    ) {
      await tenantTransaction(this.db, organizationId, (tx) =>
        tx.fileAsset.update({ where: { id }, data: { status: 'REJECTED' } }),
      );
      throw new BadRequestException(
        'Uploaded file does not match its declaration',
      );
    }
    await tenantTransaction(this.db, organizationId, (tx) =>
      tx.fileAsset.updateMany({
        where: { id, organizationId, status: 'PENDING' },
        data: { status: 'READY' },
      }),
    );
    return { fileUrl: `/api/uploads/files/${id}` };
  }
  async download(id: string, organizationId: string, viewer?: DownloadViewer) {
    const asset = await tenantTransaction(
      this.db,
      organizationId,
      async (tx) => {
        const file = await tx.fileAsset.findFirst({
          where: { id, organizationId, status: 'READY' },
        });
        if (!file || !privateIdentityFolder(file.folder)) return file;
        if (
          !viewer ||
          (viewer.roleLevel !== Role.HR && viewer.userId !== file.uploadedBy)
        )
          return null;
        const workspace = await tx.organization.findFirst({
          where: {
            id: organizationId,
            OR: [{ modules: { has: 'EMS' } }, { isAdminOrg: true }],
          },
          select: { id: true },
        });
        return workspace ? file : null;
      },
    );
    if (!asset) throw new NotFoundException('File not found');
    const filename = asset.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const options = {
      type: asset.contentType,
      disposition: `${SAFE_IMAGE_TYPES.has(asset.contentType) ? 'inline' : 'attachment'}; filename="${filename}"`,
    };
    if (asset.key.startsWith(LOCAL_IDENTITY_KEY)) {
      if (!isLocalIdentityDevelopment())
        throw new NotFoundException('File not found');
      try {
        return new StreamableFile(
          await readFile(privateLocalIdentityFile(asset.key).path),
          options,
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT')
          throw new NotFoundException('File not found');
        throw error;
      }
    }
    const object = await this.s3.send(
      new GetObjectCommand({ Bucket: this.bucket(), Key: asset.key }),
    );
    if (!object.Body) throw new NotFoundException('File not found');
    return new StreamableFile(object.Body as Readable, options);
  }
  async storageReadiness() {
    if (this.config.endpoint) return this.compatibleStorageReadiness();
    try {
      const [block, policy] = await Promise.all([
        this.s3.send(
          new GetPublicAccessBlockCommand({ Bucket: this.bucket() }),
        ),
        this.s3
          .send(new GetBucketPolicyStatusCommand({ Bucket: this.bucket() }))
          .catch((error: unknown) => {
            if (error instanceof Error && error.name === 'NoSuchBucketPolicy')
              return { PolicyStatus: { IsPublic: false } };
            throw error;
          }),
      ]);
      const settings = block.PublicAccessBlockConfiguration;
      return {
        private: !!(
          settings?.BlockPublicAcls &&
          settings.IgnorePublicAcls &&
          settings.BlockPublicPolicy &&
          settings.RestrictPublicBuckets &&
          policy.PolicyStatus?.IsPublic === false
        ),
        checked: true,
      };
    } catch {
      return { private: false, checked: false };
    }
  }
  /**
   * S3-compatible stores (Garage, R2) lack AWS's public-access-block APIs, so
   * we check privacy directly: our keys must reach the bucket, and an
   * anonymous request for its listing must be refused.
   */
  private async compatibleStorageReadiness() {
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket() }));
      const anonymous = await fetch(
        `${this.config.endpoint}/${encodeURIComponent(this.bucket())}?list-type=2&max-keys=1`,
        { signal: AbortSignal.timeout(3000), redirect: 'manual' },
      );
      return {
        private: anonymous.status === 401 || anonymous.status === 403,
        checked: true,
      };
    } catch {
      return { private: false, checked: false };
    }
  }
}
