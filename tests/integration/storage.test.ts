import { randomUUID } from "node:crypto";
import { describe, expect, it, beforeAll, afterAll } from "vitest";

import { ObjectStorage } from "../../packages/storage/src/index.js";

const storage = new ObjectStorage({
  endPoint: process.env.STORAGE_TEST_HOST ?? "localhost",
  port: 9000,
  useSSL: false,
  accessKey: "parikshahub",
  secretKey: "local_dev_only",
  bucket: "parikshahub",
});

const objectName = `integration-tests/${randomUUID()}.txt`;

const content = Buffer.from("ParikshaHub storage integration test");

describe("MinIO integration", () => {
  beforeAll(async () => {
    await storage.ensureBucket();
    await storage.upload(objectName, content, "text/plain");
  });

  afterAll(async () => {
    await storage.remove(objectName);
  });

  it("uploads an object", async () => {
    const metadata = await storage.metadata(objectName);

    expect(metadata.size).toBe(content.length);
  });

  it("downloads an object without corruption", async () => {
    const downloaded = await storage.download(objectName);

    expect(downloaded.equals(content)).toBe(true);
  });

  it("generates a working signed download URL", async () => {
    const url = await storage.signedDownloadUrl(objectName, 60);

    const response = await fetch(url);

    expect(response.ok).toBe(true);

    const downloaded = Buffer.from(await response.arrayBuffer());

    expect(downloaded.equals(content)).toBe(true);
  });

  it("rejects invalid URL expiry", async () => {
    await expect(storage.signedDownloadUrl(objectName, -1)).rejects.toThrow();
  });

  it("deletes stored objects", async () => {
    const temporaryObject = `integration-tests/${randomUUID()}.txt`;

    try {
      await storage.upload(temporaryObject, content);

      await storage.remove(temporaryObject);

      await expect(storage.metadata(temporaryObject)).rejects.toThrow();
    } finally {
      await storage.remove(temporaryObject);
    }
  });
});

