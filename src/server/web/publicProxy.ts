import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { assertPublicUrl, publicLookup } from './guard.js';

export interface PublicProxy {
  url: string;
  close: () => void;
}

/**
 * A proxy for the snapshot browser that only connects to public addresses. The check is
 * made on the connection itself, so redirects and changing DNS answers cannot get around it.
 */
export async function startPublicProxy(): Promise<PublicProxy> {
  const sockets = new Set<net.Socket>();
  const track = <T extends net.Socket>(socket: T): T => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    return socket;
  };

  const server = http.createServer((req, res) => {
    const refuse = () => {
      if (!res.headersSent) res.writeHead(403);
      res.end();
    };
    try {
      const url = assertPublicUrl(req.url ?? '');
      const upstream = http.request(url, { method: req.method, headers: req.headers, lookup: publicLookup }, (reply) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.on('error', () => res.destroy());
        reply.pipe(res);
      });
      upstream.on('error', refuse);
      res.on('close', () => upstream.destroy());
      req.pipe(upstream);
    } catch {
      refuse();
    }
  });
  server.on('connection', track);
  // HTTPS and web sockets ask for a tunnel.
  server.on('connect', (req: http.IncomingMessage, client: net.Socket, head: Buffer) => {
    client.on('error', () => client.destroy());
    try {
      const { hostname, port } = assertPublicUrl(`https://${req.url}`);
      const host = hostname.replace(/^\[|\]$/g, '');
      const upstream = track(net.connect({ host, port: Number(port || 443), lookup: publicLookup }));
      upstream.on('connect', () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(head);
        upstream.pipe(client).pipe(upstream);
      });
      upstream.on('error', () => client.destroy());
      client.on('close', () => upstream.destroy());
    } catch {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}
