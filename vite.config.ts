import http from 'node:http';
import os from 'node:os';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

function isPrivateLanIp(host: string): boolean {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)
  );
}

function getLanIps(): string[] {
  const ifaces = os.networkInterfaces();
  const preferred: string[] = [];
  const other: string[] = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    const isVirtual = /virtual|vbox|vmware|hyper-v|wsl|loopback|docker/i.test(name);
    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      if (isVirtual || info.address.startsWith('192.168.56.')) {
        other.push(info.address);
      } else {
        preferred.push(info.address);
      }
    }
  }
  return [...preferred, ...other];
}

function phoneRelayPlugin(): Plugin {
  const clients = new Set<http.ServerResponse>();
  let phoneConnected = false;

  const broadcast = (event: string, data: unknown) => {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) {
      try {
        res.write(payload);
      } catch {
        clients.delete(res);
      }
    }
  };

  return {
    name: 'temple-run-phone-relay',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '';
        if (!rawUrl.startsWith('/api/')) return next();

        const urlObj = new URL(rawUrl, 'http://localhost');

        // 1. Network info for QR code
        if (urlObj.pathname === '/api/info') {
          const lanIps = getLanIps();
          const addr = server.httpServer?.address();
          const port = typeof addr === 'object' && addr ? addr.port : 5173;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              lanIps,
              port,
              phoneUrl: lanIps[0] ? `http://${lanIps[0]}:${port}/?phone=1` : `http://localhost:${port}/?phone=1`,
              phoneConnected,
              clients: clients.size,
            }),
          );
          return;
        }

        // 2. SSE stream for PC browser receiving live Phone Remote actions
        if (urlObj.pathname === '/api/events') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
            'Access-Control-Allow-Origin': '*',
          });
          res.write(`event: status\ndata: ${JSON.stringify({ phoneConnected })}\n\n`);
          clients.add(res);
          const ping = setInterval(() => {
            try {
              res.write(': ping\n\n');
            } catch {
              clearInterval(ping);
              clients.delete(res);
            }
          }, 15000);
          req.on('close', () => {
            clearInterval(ping);
            clients.delete(res);
          });
          return;
        }

        // 3. Phone action POST endpoint
        if (urlObj.pathname === '/api/action' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => {
            body += chunk.toString();
            if (body.length > 4096) req.destroy();
          });
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body || '{}');
              phoneConnected = true;
              broadcast('action', parsed);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: true }));
            } catch {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false }));
            }
          });
          return;
        }

        // 5. Proxy local Python OpenCV + MediaPipe 33-point live pose server (127.0.0.1:8765)
        if (urlObj.pathname.startsWith('/api/pycam/')) {
          const subPath = urlObj.pathname.slice('/api/pycam'.length) + urlObj.search;
          const headers: Record<string, string> = {};
          if (req.method === 'POST' && req.headers['content-type']) {
            headers['content-type'] = String(req.headers['content-type']);
          }
          if (req.method === 'POST' && req.headers['content-length']) {
            headers['content-length'] = String(req.headers['content-length']);
          }
          const proxyReq = http.request(
            {
              hostname: '127.0.0.1',
              port: 8765,
              path: subPath,
              method: req.method,
              headers,
            },
            (proxyRes) => {
              res.writeHead(proxyRes.statusCode ?? 200, {
                'Content-Type': proxyRes.headers['content-type'] ?? 'application/octet-stream',
                'Cache-Control': 'no-cache, no-store',
                'Access-Control-Allow-Origin': '*',
              });
              proxyRes.pipe(res);
            },
          );
          proxyReq.on('error', (err) => {
            if (!res.headersSent) {
              res.statusCode = 502;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: false, error: err.message }));
            }
          });
          res.on('close', () => {
            if (!res.writableEnded) proxyReq.destroy();
          });
          if (req.method === 'POST' || req.method === 'PUT') {
            req.pipe(proxyReq);
          } else {
            proxyReq.end();
          }
          return;
        }

        // 4. Local-LAN CORS proxy for Android IP Webcam MJPEG streams
        if (urlObj.pathname === '/api/ipcam') {
          const target = urlObj.searchParams.get('url');
          if (!target) {
            res.statusCode = 400;
            res.end('Missing url param');
            return;
          }
          try {
            const targetUrl = new URL(target);
            if (targetUrl.protocol !== 'http:' || !isPrivateLanIp(targetUrl.hostname)) {
              res.statusCode = 403;
              res.end('Only private LAN HTTP IP cameras are allowed');
              return;
            }
            const proxyReq = http.get(targetUrl, (proxyRes) => {
              res.writeHead(proxyRes.statusCode ?? 200, {
                'Content-Type': proxyRes.headers['content-type'] ?? 'multipart/x-mixed-replace',
                'Access-Control-Allow-Origin': '*',
                'Cache-Control': 'no-cache',
              });
              proxyRes.pipe(res);
            });
            proxyReq.on('error', () => {
              if (!res.headersSent) res.statusCode = 502;
              res.end('Unable to reach IP camera on LAN');
            });
            res.on('close', () => {
            if (!res.writableEnded) proxyReq.destroy();
          });
          } catch {
            res.statusCode = 400;
            res.end('Invalid IP camera URL');
          }
          return;
        }

        next();
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), phoneRelayPlugin()],
  server: {
    host: true,
    port: 5173,
  },
});
