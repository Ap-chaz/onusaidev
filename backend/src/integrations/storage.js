import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { sanitizePdfFilename, signStorageToken, verifyStorageToken } from "../utils/pdf.js";

/**
 * Resolve a storage key inside the private local directory without allowing directory traversal.
 *
 * @param {string} baseDir
 * @param {string} key
 * @returns {string}
 */
function resolveSafeLocalPath(baseDir, key) {
  const root = path.resolve(baseDir);
  const resolved = path.resolve(root, key);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error("Invalid storage key.");
  }
  return resolved;
}

/**
 * Private document storage abstraction supporting Cloudflare R2 (production) and a private
 * non-public local directory (development/test).
 *
 * @param {{ config: import("../config/env.js").AppConfig, logger: import("pino").Logger }} deps
 */
export function createStorageClient({ config, logger }) {
  const isR2 = config.storageDriver === "r2";
  const s3 = isR2
    ? new S3Client({
        region: "auto",
        endpoint: `https://${config.r2AccountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: config.r2AccessKeyId ?? "",
          secretAccessKey: config.r2SecretAccessKey ?? "",
        },
      })
    : null;

  return {
    driver: config.storageDriver,

    /**
     * Store a verified PDF object under an opaque random storage key.
     *
     * @param {{ key: string, buffer: Buffer, mimeType?: string }} input
     */
    async putPdf({ key, buffer, mimeType = "application/pdf" }) {
      if (isR2 && s3) {
        await s3.send(
          new PutObjectCommand({
            Bucket: config.r2Bucket,
            Key: key,
            Body: buffer,
            ContentType: mimeType,
          }),
        );
        return;
      }

      const target = resolveSafeLocalPath(config.privateStorageDir, key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, buffer);
    },

    /**
     * Read a stored object's bytes (used to index existing PDFs). Returns null if missing.
     *
     * @param {string} key
     * @returns {Promise<Buffer | null>}
     */
    async readObject(key) {
      try {
        if (isR2 && s3) {
          const res = await s3.send(new GetObjectCommand({ Bucket: config.r2Bucket, Key: key }));
          return Buffer.from(await res.Body.transformToByteArray());
        }
        return await readFile(resolveSafeLocalPath(config.privateStorageDir, key));
      } catch {
        return null;
      }
    },

    /**
     * Delete a stored object when cleaning up superseded or deleted files.
     *
     * @param {string} key
     */
    async deleteObject(key) {
      if (isR2 && s3) {
        await s3.send(new DeleteObjectCommand({ Bucket: config.r2Bucket, Key: key }));
        return;
      }
      try {
        const target = resolveSafeLocalPath(config.privateStorageDir, key);
        await rm(target, { force: true });
      } catch (error) {
        logger.warn({ err: error, key }, "Local storage cleanup failed");
      }
    },

    /**
     * Issue a short-lived authorised URL for preview (`inline`) or download (`attachment`).
     *
     * @param {{ key: string, filename: string, disposition: "inline" | "attachment" }} input
     * @returns {Promise<{ url: string, expiresAt: string }>}
     */
    async createSignedUrl({ key, filename, disposition, materialId = null }) {
      const safeName = sanitizePdfFilename(filename);
      const ttl = config.signedUrlTtlSeconds;
      const expiresAt = new Date(Date.now() + ttl * 1000);

      if (isR2 && s3) {
        const command = new GetObjectCommand({
          Bucket: config.r2Bucket,
          Key: key,
          ResponseContentType: "application/pdf",
          ResponseContentDisposition: `${disposition}; filename="${safeName}"`,
        });
        const url = await getSignedUrl(s3, command, { expiresIn: ttl });
        return { url, expiresAt: expiresAt.toISOString() };
      }

      const token = signStorageToken(
        { key, filename: safeName, disposition, materialId, exp: expiresAt.getTime() },
        config.sessionSecret,
      );
      return {
        url: `/api/library/files/signed/${encodeURIComponent(token)}/${encodeURIComponent(safeName)}`,
        expiresAt: expiresAt.toISOString(),
      };
    },

    /**
     * Read a private local file after validating a signed token.
     *
     * @param {string} token
     * @returns {Promise<{ buffer: Buffer, filename: string, disposition: "inline" | "attachment" } | null>}
     */
    async readSignedLocalFile(token) {
      if (isR2) return null;
      const payload = verifyStorageToken(token, config.sessionSecret);
      if (!payload) return null;
      try {
        const target = resolveSafeLocalPath(config.privateStorageDir, payload.key);
        const buffer = await readFile(target);
        return {
          buffer,
          filename: payload.filename,
          disposition: payload.disposition,
          materialId: payload.materialId ?? null,
        };
      } catch {
        return null;
      }
    },
  };
}
