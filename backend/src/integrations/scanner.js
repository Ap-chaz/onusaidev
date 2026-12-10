import net from "node:net";

import { containsEicarSignature, inspectPdfBuffer } from "../utils/pdf.js";

const CLAMAV_TIMEOUT_MS = 10_000;
const CHUNK_SIZE = 32 * 1024;

/**
 * Stream a buffer to ClamAV using the INSTREAM protocol.
 *
 * @param {{ host: string, port: number, buffer: Buffer }} input
 * @returns {Promise<{ status: "CLEAN" | "INFECTED" | "FAILED", detail: string }>}
 */
function scanWithClamav({ host, port, buffer }) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    let reply = "";

    const finish = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(CLAMAV_TIMEOUT_MS, () => {
      finish({ status: "FAILED", detail: "Malware scanner timed out." });
    });

    socket.on("error", (error) => {
      finish({ status: "FAILED", detail: `Malware scanner unavailable: ${error.message}` });
    });

    socket.on("data", (chunk) => {
      reply += chunk.toString("utf8");
    });

    socket.on("end", () => {
      const text = reply.replace(/\0/g, "").trim();
      if (text.endsWith("OK")) {
        finish({ status: "CLEAN", detail: "ClamAV scan passed." });
        return;
      }
      if (text.includes("FOUND")) {
        finish({ status: "INFECTED", detail: text });
        return;
      }
      finish({ status: "FAILED", detail: text || "Unexpected malware scanner response." });
    });

    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let offset = 0; offset < buffer.length; offset += CHUNK_SIZE) {
        const slice = buffer.subarray(offset, offset + CHUNK_SIZE);
        const header = Buffer.alloc(4);
        header.writeUInt32BE(slice.length, 0);
        socket.write(header);
        socket.write(slice);
      }
      socket.write(Buffer.alloc(4));
    });
  });
}

/**
 * Malware scanner abstraction.
 * - Uses ClamAV TCP (`CLAMAV_HOST` / `CLAMAV_PORT`) when configured.
 * - Fails closed in production when no scanner is configured.
 * - Performs structural PDF checks + EICAR signature check in development/test.
 *
 * @param {{ config: import("../config/env.js").AppConfig, logger: import("pino").Logger }} deps
 */
export function createMalwareScanner({ config, logger }) {
  return {
    /**
     * @param {{ buffer: Buffer, filename: string }} input
     * @returns {Promise<{ status: "CLEAN" | "INFECTED" | "FAILED", detail: string }>}
     */
    async scanBuffer({ buffer, filename }) {
      if (containsEicarSignature(buffer)) {
        logger.warn({ filename }, "EICAR test signature blocked");
        return { status: "INFECTED", detail: "Malware signature detected (EICAR)." };
      }

      if (config.clamavHost) {
        const result = await scanWithClamav({
          host: config.clamavHost,
          port: config.clamavPort,
          buffer,
        });
        if (result.status !== "CLEAN") {
          logger.warn({ filename, status: result.status, detail: result.detail }, "Scan failed");
        }
        return result;
      }

      if (config.isProduction && !config.allowStructuralPdfScanOnly) {
        return {
          status: "FAILED",
          detail: "Production malware scanner is not configured.",
        };
      }

      const structure = inspectPdfBuffer(buffer);
      if (!structure.valid) {
        return { status: "FAILED", detail: structure.reason ?? "Invalid PDF structure." };
      }

      return {
        status: "CLEAN",
        detail: config.isProduction
          ? "Structural PDF verification passed (ClamAV fallback)."
          : "Structural PDF verification passed (development).",
      };
    },
  };
}
