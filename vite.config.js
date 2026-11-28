import { defineConfig } from 'vite';
import path from 'node:path';

function protectDevelopmentAdmin() {
  return {
    name: 'protect-development-admin',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const pathname = request.url?.split('?')[0];
        const protectedPage = pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html';
        const protectedModule = pathname === '/src/admin.js' || pathname === '/assets/admin.js';
        if (!protectedPage && !protectedModule) return next();

        try {
          const session = await fetch('http://127.0.0.1:8787/api/admin/session', {
            headers: { Cookie: request.headers.cookie || '' }
          });
          if (!session.ok) {
            response.statusCode = protectedPage ? 303 : 403;
            if (protectedPage) response.setHeader('Location', '/#admin');
            response.end();
            return;
          }
          next();
        } catch {
          response.statusCode = 503;
          response.end('Admin authentication server is unavailable.');
        }
      });
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [protectDevelopmentAdmin()],
  build: {
    rollupOptions: {
      input: {
        index: path.resolve('index.html'),
        admin: path.resolve('admin.html')
      },
      output: {
        entryFileNames(chunk) {
          return chunk.name === 'admin' ? 'assets/admin.js' : 'assets/[name]-[hash].js';
        }
      }
    }
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787'
      }
    }
  }
});
