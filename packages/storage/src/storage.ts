import {
  S3Client,
  HeadBucketCommand,
  CreateBucketCommand,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  S3ServiceException,
} from "@aws-sdk/client-s3";

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface StorageConfig {
  endPoint: string;
  port: number;
  useSSL: boolean;
  accessKey: string;
  secretKey: string;
  bucket: string;
}

export class ObjectStorage {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: StorageConfig) {
    const protocol = config.useSSL ? "https" : "http";

    this.client = new S3Client({
      endpoint: `${protocol}://${config.endPoint}:${config.port}`,
      region: "us-east-1",
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.accessKey,
        secretAccessKey: config.secretKey,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });

    this.bucket = config.bucket;
  }

  async ensureBucket(): Promise<void> {
    try {
      await this.client.send(
        new HeadBucketCommand({
          Bucket: this.bucket,
        }),
      );
    } catch (error) {
      if (!(error instanceof S3ServiceException) || error.$metadata.httpStatusCode !== 404) {
        throw error;
      }

      await this.client.send(
        new CreateBucketCommand({
          Bucket: this.bucket,
        }),
      );
    }
  }

  async upload(objectName: string, data: Buffer, contentType = "application/octet-stream") {
    return this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: objectName,
        Body: data,
        ContentLength: data.length,
        ContentType: contentType,
      }),
    );
  }

  async download(objectName: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: objectName,
      }),
    );

    if (!response.Body) {
      throw new Error("Object body is missing");
    }

    return Buffer.from(await response.Body.transformToByteArray());
  }

  async metadata(objectName: string) {
    const result = await this.client.send(
      new HeadObjectCommand({
        Bucket: this.bucket,
        Key: objectName,
      }),
    );

    return {
      size: result.ContentLength ?? 0,
      etag: result.ETag,
      lastModified: result.LastModified,
      contentType: result.ContentType,
      metadata: result.Metadata,
    };
  }

  async remove(objectName: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: objectName,
      }),
    );
  }

  async signedDownloadUrl(objectName: string, expirySeconds = 900): Promise<string> {
    if (!Number.isInteger(expirySeconds) || expirySeconds < 1 || expirySeconds > 604800) {
      throw new Error("Invalid URL expiry");
    }

    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: objectName,
      }),
      { expiresIn: expirySeconds },
    );
  }
}
