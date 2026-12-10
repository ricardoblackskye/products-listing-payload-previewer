import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createWixMockRequestHandler } from "./router.js";
import {
  WixMockStore,
  type WixMockAdminConfigPatch,
  type WixMockStateSnapshot,
  type WixMockStoreOptions,
} from "./store.js";

export interface WixMockServerOptions extends WixMockStoreOptions {
  readonly host?: string;
  readonly port?: number;
}

export interface WixMockServerHandle {
  readonly server: Server;
  readonly store: WixMockStore;
  start(
    port?: number,
    host?: string,
  ): Promise<{ readonly host: string; readonly port: number; readonly baseUrl: string }>;
  stop(): Promise<void>;
  getBaseUrl(): string;
  configure(patch: WixMockAdminConfigPatch): WixMockStateSnapshot;
  getState(): WixMockStateSnapshot;
  reset(): WixMockStateSnapshot;
}

export function createWixMockServer(options: WixMockServerOptions = {}): WixMockServerHandle {
  const defaultHost = options.host ?? "127.0.0.1";
  const defaultPort = options.port ?? 0;
  const store = new WixMockStore(options);
  const handler = createWixMockRequestHandler(store);

  const server = createServer((req, res) => {
    void handler(req, res).catch((error: unknown) => {
      if (!res.headersSent) {
        const message = error instanceof Error ? error.message : String(error);
        const body = JSON.stringify({ code: "INTERNAL_ERROR", message });
        res.writeHead(500, {
          "content-type": "application/json; charset=utf-8",
          "content-length": String(Buffer.byteLength(body)),
        });
        res.end(body);
      } else {
        res.end();
      }
    });
  });

  let boundHost = defaultHost;
  let boundPort: number | null = null;

  return {
    server,
    store,

    start(port = defaultPort, host = defaultHost) {
      return new Promise((resolve, reject) => {
        const onError = (err: Error) => {
          server.off("listening", onListening);
          reject(err);
        };
        const onListening = () => {
          server.off("error", onError);
          const address = server.address() as AddressInfo | null;
          if (!address || typeof address === "string") {
            reject(new Error("Failed to determine listening address for Wix mock server"));
            return;
          }
          boundHost = host;
          boundPort = address.port;
          resolve({
            host: boundHost,
            port: boundPort,
            baseUrl: `http://${boundHost}:${boundPort}`,
          });
        };

        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(port, host);
      });
    },

    stop() {
      return new Promise((resolve, reject) => {
        if (!server.listening) {
          boundPort = null;
          resolve();
          return;
        }
        server.close((err) => {
          boundPort = null;
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
    },

    getBaseUrl() {
      if (boundPort === null) {
        throw new Error("Wix mock server is not listening. Call start() first.");
      }
      return `http://${boundHost}:${boundPort}`;
    },

    configure(patch) {
      return store.configure(patch);
    },

    getState() {
      return store.getState();
    },

    reset() {
      return store.reset();
    },
  };
}
