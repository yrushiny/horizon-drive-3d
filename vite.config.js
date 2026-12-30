import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const SONGS_DIR = 'd:\\Prajwal\\mine\\songs';

const AUDIO_MIME_TYPES = {
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.opus': 'audio/ogg; codecs=opus',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.aac': 'audio/aac',
};

function attachRadioMiddleware(middlewares) {
  middlewares.use('/api/radio/tracks', (req, res, next) => {
    if (req.method !== 'GET') return next();
    try {
      if (!fs.existsSync(SONGS_DIR)) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ tracks: [] }));
        return;
      }

      const entries = fs.readdirSync(SONGS_DIR, { withFileTypes: true });
      const tracks = [];
      for (const ent of entries) {
        if (!ent.isFile()) continue;
        const ext = path.extname(ent.name).toLowerCase();
        if (!AUDIO_MIME_TYPES[ext]) continue;
        const fullPath = path.join(SONGS_DIR, ent.name);
        const stat = fs.statSync(fullPath);
        tracks.push({
          filename: ent.name,
          ext,
          mime: AUDIO_MIME_TYPES[ext],
          size: stat.size,
          url: `/radio-songs/${encodeURIComponent(ent.name)}`,
        });
      }

      tracks.sort((a, b) => a.filename.localeCompare(b.filename));
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ tracks }));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message, tracks: [] }));
    }
  });

  middlewares.use('/radio-songs/', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const rawName = decodeURIComponent((req.url || '').split('?')[0].replace(/^\/+/, ''));
    const safeName = path.basename(rawName);
    const fullPath = path.resolve(SONGS_DIR, safeName);

    // Ensure path stays strictly inside SONGS_DIR
    if (!fullPath.startsWith(path.resolve(SONGS_DIR)) || !fs.existsSync(fullPath)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }

    const stat = fs.statSync(fullPath);
    if (!stat.isFile() || stat.size === 0) {
      res.statusCode = 404;
      res.end('Empty or invalid audio file');
      return;
    }

    const ext = path.extname(safeName).toLowerCase();
    const contentType = AUDIO_MIME_TYPES[ext] || 'application/octet-stream';
    const total = stat.size;
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${total}`);
        res.end();
        return;
      }
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
      if (start >= total || start > end) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${total}`);
        res.end();
        return;
      }
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', end - start + 1);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Length', total);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(fullPath).pipe(res);
  });
}

function horizonRadioPlugin() {
  return {
    name: 'horizon-radio-local-songs',
    configureServer(server) {
      attachRadioMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachRadioMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [horizonRadioPlugin()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-three', test: /[\\/]node_modules[\\/]three[\\/]/ },
            { name: 'vendor-rapier', test: /[\\/]node_modules[\\/]@dimforge[\\/]/ },
          ],
        },
      },
    },
  },
});
