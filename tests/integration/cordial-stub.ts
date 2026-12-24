import { createServer, type IncomingHttpHeaders, type OutgoingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

/** A request the stub received, recorded before it replies. */
export interface RecordedRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

/** How the stub answers. Each test chooses one with `replyWith`. */
export type StubReply =
  | { kind: "respond"; status: number; headers?: OutgoingHttpHeaders; body?: string | Buffer }
  /** Closes the connection without sending anything. */
  | { kind: "drop" }
  /** Sends the headers and part of the body, then closes the connection. */
  | { kind: "dropMidBody" }
  /** Sends the headers and part of the body, then never finishes. */
  | { kind: "stall" };

export interface CordialStub {
  /** Base URL, e.g. `http://127.0.0.1:51234`. */
  url: string;
  /** Every request received so far, oldest first. */
  requests: RecordedRequest[];
  /** Sets the reply for all later requests. */
  replyWith(reply: StubReply): void;
  /** Stops the server and closes any open connections. */
  close(): Promise<void>;
}

/**
 * Starts a local HTTP server that stands in for Cordial (002 NFR-001, NFR-002). It listens only on
 * 127.0.0.1, on a free port, and replies 200 with an empty JSON object until told otherwise.
 */
export async function startCordialStub(): Promise<CordialStub> {
  const requests: RecordedRequest[] = [];
  let reply: StubReply = {
    kind: "respond",
    status: 200,
    headers: { "content-type": "application/json" },
    body: "{}",
  };

  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      requests.push({
        method: request.method ?? "",
        url: request.url ?? "",
        headers: request.headers,
        body: Buffer.concat(chunks),
      });

      const current = reply;
      if (current.kind === "respond") {
        response.writeHead(current.status, current.headers);
        response.end(current.body);
        return;
      }
      if (current.kind === "drop") {
        request.socket.destroy();
        return;
      }
      // The declared length is never reached, so the client knows the body is incomplete.
      response.writeHead(200, { "content-type": "text/plain", "content-length": 100 });
      response.write("partial", () => {
        if (current.kind === "dropMidBody") request.socket.destroy();
      });
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    replyWith(next) {
      reply = next;
    },
    close() {
      return new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
    },
  };
}
