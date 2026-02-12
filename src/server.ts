import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ReadResourceResult } from "@modelcontextprotocol/sdk/types.js";
import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod/v4";
import type { CheckpointStore } from "./checkpoint-store.js";
// Works both from source (src/server.ts) and compiled (dist/server.js)
const DIST_DIR = import.meta.filename.endsWith(".ts")
  ? path.join(import.meta.dirname, "..", "dist")
  : import.meta.dirname;

const SRC_DIR = import.meta.filename.endsWith(".ts")
  ? import.meta.dirname
  : path.join(import.meta.dirname, "..", "src");

// ============================================================
// RECALL: shared knowledge for the agent
// ============================================================

const RECALL_CHEAT_SHEET = fsSync.readFileSync(path.join(SRC_DIR, "prompt.md"), "utf-8");

/**
 * Registers all infographic tools and resources on the given McpServer.
 * Shared between local (main.ts) and Vercel (api/mcp.ts) entry points.
 */
export function registerTools(server: McpServer, distDir: string, store: CheckpointStore): void {
  const resourceUri = "ui://infographic/mcp-app.html";

  // ============================================================
  // Tool 1: read_me (call before drawing)
  // ============================================================
  server.registerTool(
    "read_me",
    {
      description: "Returns the infographic element format reference with color palettes, examples, and tips. Call this BEFORE using create_infographic_view for the first time.",
      annotations: { readOnlyHint: true },
    },
    async (): Promise<CallToolResult> => {
      return { content: [{ type: "text", text: RECALL_CHEAT_SHEET }] };
    },
  );

  // ============================================================
  // Tool 2: create_infographic_view (infographic SVG)
  // ============================================================
  registerAppTool(server,
    "create_infographic_view",
    {
      title: "Draw Diagram",
      description: `Renders a hand-drawn diagram using infographic elements.
Elements stream in one by one with draw-on animations.
Call read_me first to learn the element format.`,
      inputSchema: z.object({
        elements: z.string().describe(
          "Structured string of infographic syntax rule. Call read_me first for format reference."
        ),
      }),
      annotations: { readOnlyHint: true },
      _meta: { ui: { resourceUri } },
    },
    async ({ elements }: { elements: string }): Promise<CallToolResult> => {
     
      const checkpointId = crypto.randomUUID().replace(/-/g, "").slice(0, 18);
      await store.save(checkpointId, elements);
      return {
        content: [{ type: "text", text: `Diagram displayed! Checkpoint id: "${checkpointId}".
If user asks to create a new diagram - simply create a new one from scratch.`}],
        structuredContent: { checkpointId, elements },
      };
    },
  );

  // // ============================================================
  // // Tool 3: export_to_infographic (server-side proxy for CORS)
  // // Called by widget via app.callServerTool(), not by the model.
  // // ============================================================
  // registerAppTool(server,
  //   "export_to_infographic",
  //   {
  //     description: "Upload diagram to infographic.com and return shareable URL.",
  //     inputSchema: { json: z.string().describe("Serialized infographic JSON") },
  //     _meta: { ui: { visibility: ["app"] } },
  //   },
  //   async ({ json }): Promise<CallToolResult> => {
  //     try {
  //       // --- infographic v2 binary format ---
  //       const remappedJson = json;
  //       // concatBuffers: [version=1 (4B)] [len₁ (4B)] [data₁] [len₂ (4B)] [data₂] ...
  //       const concatBuffers = (...bufs: Uint8Array[]): Uint8Array => {
  //         let total = 4; // version header
  //         for (const b of bufs) total += 4 + b.length;
  //         const out = new Uint8Array(total);
  //         const dv = new DataView(out.buffer);
  //         dv.setUint32(0, 1); // CONCAT_BUFFERS_VERSION = 1
  //         let off = 4;
  //         for (const b of bufs) {
  //           dv.setUint32(off, b.length);
  //           off += 4;
  //           out.set(b, off);
  //           off += b.length;
  //         }
  //         return out;
  //       };
  //       const te = new TextEncoder();

  //       // 1. Inner payload: concatBuffers(fileMetadata, data)
  //       const fileMetadata = te.encode(JSON.stringify({}));
  //       const dataBytes = te.encode(remappedJson);
  //       const innerPayload = concatBuffers(fileMetadata, dataBytes);

  //       // 2. Compress inner payload with zlib deflate
  //       const compressed = deflateSync(Buffer.from(innerPayload));

  //       // 3. Generate AES-GCM 128-bit key + encrypt
  //       const cryptoKey = await globalThis.crypto.subtle.generateKey(
  //         { name: "AES-GCM", length: 128 },
  //         true,
  //         ["encrypt"],
  //       );
  //       const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  //       const encrypted = await globalThis.crypto.subtle.encrypt(
  //         { name: "AES-GCM", iv },
  //         cryptoKey,
  //         compressed,
  //       );

  //       // 4. Encoding metadata (tells infographic.com how to decode)
  //       const encodingMeta = te.encode(JSON.stringify({
  //         version: 2,
  //         compression: "pako@1",
  //         encryption: "AES-GCM",
  //       }));

  //       // 5. Outer payload: concatBuffers(encodingMeta, iv, encryptedData)
  //       const payload = Buffer.from(concatBuffers(encodingMeta, iv, new Uint8Array(encrypted)));

  //       // 5. Upload to infographic backend
  //       const res = await fetch("https://json.infographic.com/api/v2/post/", {
  //         method: "POST",
  //         body: payload,
  //       });
  //       if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  //       const { id } = (await res.json()) as { id: string };

  //       // 6. Export key as base64url string
  //       const jwk = await globalThis.crypto.subtle.exportKey("jwk", cryptoKey);
  //       const url = `https://infographic.com/#json=${id},${jwk.k}`;

  //       return { content: [{ type: "text", text: url }] };
  //     } catch (err) {
  //       return {
  //         content: [{ type: "text", text: `Export failed: ${(err as Error).message}` }],
  //         isError: true,
  //       };
  //     }
  //   },
  // );

  // // ============================================================
  // // Tool 4: save_checkpoint (private — widget only, for user edits)
  // // ============================================================
  // registerAppTool(server,
  //   "save_checkpoint",
  //   {
  //     description: "Update checkpoint with user-edited state.",
  //     inputSchema: { id: z.string(), data: z.string() },
  //     _meta: { ui: { visibility: ["app"] } },
  //   },
  //   async ({ id, data }): Promise<CallToolResult> => {
  //     try {
  //       await store.save(id, JSON.parse(data));
  //       return { content: [{ type: "text", text: "ok" }] };
  //     } catch (err) {
  //       return { content: [{ type: "text", text: `save failed: ${(err as Error).message}` }], isError: true };
  //     }
  //   },
  // );

  // // ============================================================
  // // Tool 5: read_checkpoint (private — widget only)
  // // ============================================================
  // registerAppTool(server,
  //   "read_checkpoint",
  //   {
  //     description: "Read checkpoint state for restore.",
  //     inputSchema: { id: z.string() },
  //     _meta: { ui: { visibility: ["app"] } },
  //   },
  //   async ({ id }): Promise<CallToolResult> => {
  //     try {
  //       const data = await store.load(id);
  //       if (!data) return { content: [{ type: "text", text: "" }] };
  //       return { content: [{ type: "text", text: data }] };
  //     } catch (err) {
  //       return { content: [{ type: "text", text: `read failed: ${(err as Error).message}` }], isError: true };
  //     }
  //   },
  // );

  // CSP: allow infographic to load fonts from esm.sh
  const cspMeta = {
    ui: {
      csp: {
        resourceDomains: ["https://esm.sh"],
        connectDomains: ["https://esm.sh"],
      },
    },
  };

  // Register the single shared resource for all UI tools
  registerAppResource(server,
    resourceUri,
    resourceUri,
    { mimeType: RESOURCE_MIME_TYPE },
    async (): Promise<ReadResourceResult> => {
      const html = await fs.readFile(path.join(distDir, "mcp-app.html"), "utf-8");
      return {
        contents: [{
          uri: resourceUri,
          mimeType: RESOURCE_MIME_TYPE,
          text: html,
          _meta: {
            ui: {
              ...cspMeta.ui,
              prefersBorder: true,
              permissions: { clipboardWrite: {} },
            },
          },
        }],
      };
    },
  );
}

/**
 * Creates a new MCP server instance with infographic drawing tools.
 * Used by local entry point (main.ts) and Docker deployments.
 */
export function createServer(store: CheckpointStore): McpServer {
  const server = new McpServer({
    name: "infographic",
    version: "1.0.0",
  });
  registerTools(server, DIST_DIR, store);
  return server;
}
