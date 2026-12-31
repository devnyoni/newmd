import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { botManager } from './server/botManager.ts';
import { runCoreCommand } from './server/commands.ts';
import { autoUpdater } from './server/autoUpdater.ts';
import { pluginLoader } from './server/pluginLoader.ts';
import { gcSecurity } from './server/gcSecurity.ts';
import { groupSchedule } from './server/groupSchedule.ts';
import { BOT_CONFIG, COMMAND_CATEGORIES, DEFAULT_SESSION_SETTINGS } from './shared/botData.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Auto-detect public app URL on first request (essential when HEROKU_APP_NAME is not set)
  const runtimeUrlFile = path.resolve(process.cwd(), 'data', 'runtime-url.txt');
  let detectedPublicUrl =
    process.env.KEEP_ALIVE_URL ||
    (process.env.HEROKU_APP_NAME
      ? `https://${process.env.HEROKU_APP_NAME}.herokuapp.com`
      : '') ||
    process.env.APP_URL ||
    '';
  if (!detectedPublicUrl && fs.existsSync(runtimeUrlFile)) {
    try {
      detectedPublicUrl = fs.readFileSync(runtimeUrlFile, 'utf-8').trim();
    } catch {
      // ignore read failure
    }
  }
  detectedPublicUrl = detectedPublicUrl.replace(/\/+$/, '');

  app.use((req, _res, next) => {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (
      rawHost &&
      !/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?$/i.test(rawHost)
    ) {
      const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
      const candidate = `${rawProto === 'http' && !rawHost.includes('herokuapp.com') ? 'http' : 'https'}://${rawHost}`;
      if (candidate !== detectedPublicUrl) {
        detectedPublicUrl = candidate;
        try {
          fs.mkdirSync(path.dirname(runtimeUrlFile), { recursive: true });
          fs.writeFileSync(runtimeUrlFile, candidate, 'utf-8');
        } catch {
          // ignore write failure
        }
      }
    }
    next();
  });

  // Health check for Heroku & UptimeRobot keep-alive
  app.get('/health', (_req, res) => {
    const summary = botManager.getSummary();
    res.json({
      status: 'ok',
      uptime: summary.serverRuntime,
      onlineBots: summary.onlineBots,
      totalSessions: summary.totalSessions,
      storage: summary.storage,
      mongoConnected: summary.mongoConnected,
    });
  });

  // Health & Config Overview
  app.get('/api/status', (_req, res) => {
    res.json({
      summary: botManager.getSummary(),
      sessions: botManager.getPublicSessions(),
      logs: botManager.getLogs(),
    });
  });

  // Multi-server cluster endpoints (scale past 1,000+ users via BOT_SERVERS env var)
  app.get('/active', (_req, res) => {
    res.json({
      ok: true,
      count: botManager.getActiveCount(),
      online: botManager.getOnlineCount(),
      limit: botManager.getMaxSessions(),
      uptime: botManager.getSummary().serverRuntime,
    });
  });

  app.get('/servers', async (_req, res) => {
    try {
      const overview = await botManager.getClusterStatus(detectedPublicUrl);
      res.json({ ok: true, ...overview });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load server list.' });
    }
  });

  app.get('/code', async (req, res) => {
    try {
      const number = String(req.query.number || '').replace(/\D/g, '');
      if (number.length < 8 || number.length > 15) {
        res.status(400).json({ error: 'Provide a valid phone number without + (e.g. ?number=255712345678).' });
        return;
      }
      const pooled = await botManager.getPairingCodeFromPool(number);
      if (pooled.error && !pooled.code && pooled.status !== 'online') {
        res.status(pooled.serverName === 'Cluster Full' ? 503 : 500).json({ error: pooled.error });
        return;
      }
      res.json({
        ok: true,
        phone: number,
        code: pooled.code,
        status: pooled.status,
        server: pooled.serverName,
        sessionId: pooled.sessionId,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not generate pairing code.' });
    }
  });

  app.get('/react', async (req, res) => {
    try {
      const postUrl = String(req.query.url || '').trim();
      const rawEmojis = String(req.query.emojis || '❤️,👍,🔥');
      const emojis = rawEmojis
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean);
      const result = await botManager.sendChannelReactions(postUrl, emojis);
      res.json({ ok: true, ...result });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not send channel reactions.' });
    }
  });

  // Real-time Server-Sent Events stream for instant auto-deploy status updates
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendPayload = () => {
      const payload = JSON.stringify({
        summary: botManager.getSummary(),
        sessions: botManager.getPublicSessions(),
        logs: botManager.getLogs(),
      });
      res.write(`data: ${payload}\n\n`);
    };

    sendPayload();
    const unsubscribe = botManager.subscribe(sendPayload);
    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // Generate pairing code or QR & auto-deploy on link
  app.post('/api/pair', async (req, res) => {
    try {
      const { phone, method } = req.body as {
        phone?: string;
        method?: 'pairing' | 'qr';
      };
      if (!phone || typeof phone !== 'string') {
        res.status(400).json({ error: 'Phone number is required (e.g. 255610209120).' });
        return;
      }
      const session = await botManager.startSession(
        phone,
        method === 'qr' ? 'qr' : 'pairing'
      );
      res.json({ session });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to initialize pairing.';
      res.status(400).json({ error: message });
    }
  });

  // Import XERO-SESSION~ string
  app.post('/api/sessions/import', async (req, res) => {
    try {
      const { sessionId } = req.body as { sessionId?: string };
      if (!sessionId) {
        res.status(400).json({ error: 'sessionId is required.' });
        return;
      }
      const session = await botManager.importSessionString(sessionId);
      res.json({ session });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to import session.';
      res.status(400).json({ error: message });
    }
  });

  // Export XERO-SESSION~ string for Heroku config vars
  app.get('/api/sessions/:phone/export', (req, res) => {
    const str = botManager.exportSessionString(req.params.phone);
    if (!str) {
      res.status(404).json({ error: 'No saved credentials found for this number yet.' });
      return;
    }
    res.json({ sessionId: str });
  });

  // Update per-bot live settings
  app.patch('/api/sessions/:phone/settings', (req, res) => {
    const updated = botManager.updateSessionSettings(req.params.phone, req.body ?? {});
    if (!updated) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    res.json({ settings: updated });
  });

  // Reconnect a disconnected bot
  app.post('/api/sessions/:phone/reconnect', async (req, res) => {
    try {
      const session = await botManager.startSession(req.params.phone, 'pairing');
      res.json({ session });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to reconnect.';
      res.status(400).json({ error: message });
    }
  });

  // Stop or delete a deployed bot session
  app.delete('/api/sessions/:phone', async (req, res) => {
    const purge = req.query.purge === 'true';
    await botManager.stopSession(req.params.phone, purge);
    res.json({ ok: true });
  });

  // Short-lived menu2 reply-by-number state for the web simulator
  const simMenu2Active = new Map<string, number>();

  // Interactive Command Simulator endpoint
  app.post('/api/simulate', async (req, res) => {
    try {
      const { input, phone } = req.body as { input?: string; phone?: string };
      const raw = (input || '.menu').trim();
      const targetSession = phone ? botManager.getSession(phone) : null;
      const settings = targetSession?.settings ?? DEFAULT_SESSION_SETTINGS;
      const prefix = settings.prefix || '.';
      const simKey = phone || 'default';

      let cmd: string;
      let args: string[];
      let rawArgs: string;

      if (
        !raw.startsWith(prefix) &&
        /^\d{1,2}$/.test(raw) &&
        (simMenu2Active.get(simKey) ?? 0) > Date.now()
      ) {
        cmd = 'menu2';
        args = [raw];
        rawArgs = raw;
        simMenu2Active.set(simKey, Date.now() + 5 * 60_000);
      } else {
        const cleaned = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
        const parts = cleaned.trim().split(/\s+/);
        cmd = (parts[0] || 'menu').toLowerCase();
        args = parts.slice(1);
        rawArgs = args.join(' ');
        if (cmd === 'menu2') {
          simMenu2Active.set(simKey, Date.now() + 5 * 60_000);
        }
      }

      const reply = await runCoreCommand({
        cmd,
        args,
        rawArgs,
        settings,
        runtimeMs: botManager.getServerUptimeMs(),
        senderNumber: settings.ownerNumber,
        sessionPhone: targetSession?.phone,
        updateSettings: targetSession
          ? (patch) =>
              botManager.updateSessionSettings(targetSession.phone, patch) ?? settings
          : undefined,
        getActiveSessions: () => botManager.getActiveSessionsList(),
      });

      const serializedReply = reply.imageBuffer
        ? {
            ...reply,
            imageUrl: reply.imageUrl || `data:image/jpeg;base64,${reply.imageBuffer.toString('base64')}`,
            imageBuffer: undefined,
          }
        : reply;

      res.json({ command: `${prefix}${cmd}`, reply: serializedReply });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Command simulation error.';
      res.status(500).json({ error: message });
    }
  });

  // Live Auto-Update status endpoint
  app.get('/api/auto-update', (_req, res) => {
    res.json({
      status: autoUpdater.getStatus(),
      commands: autoUpdater.listCommands(),
    });
  });

  // Trigger live GitHub update without restarting server or dropping sessions
  app.post('/api/auto-update', async (req, res) => {
    try {
      const target = typeof req.body?.repo === 'string' ? req.body.repo : undefined;
      const status = await autoUpdater.runUpdate(target);
      res.json({ ok: status.sync?.ok !== false, status, commands: autoUpdater.listCommands() });
    } catch (err: unknown) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Standalone command plugins endpoint (/plugins/*.mjs)
  app.get('/api/plugins', (_req, res) => {
    res.json({
      plugins: pluginLoader.listPlugins(),
      categoryPacks: pluginLoader.listCategoryPacks(),
      totalCommands: BOT_CONFIG.totalCommands,
      lastError: pluginLoader.getLastError(),
    });
  });

  // Live Menu Categories endpoint (automatically reflects plugins/*.mjs by category)
  app.get('/api/menu', (_req, res) => {
    res.json({
      totalCommands: BOT_CONFIG.totalCommands,
      categories: COMMAND_CATEGORIES,
    });
  });

  // Defensive Group Security status & moderation logs endpoint
  app.get('/api/gc-security', (_req, res) => {
    res.json(gcSecurity.getOverview());
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`XERO-MD server running on http://0.0.0.0:${PORT}`);
    botManager.addLog(`XERO-MD server started on port ${PORT}`);
    autoUpdater.start((msg) => botManager.addLog(msg));
    pluginLoader.start((msg) => botManager.addLog(msg));
    groupSchedule.start(
      (phone) => botManager.getOnlineSocket(phone),
      (msg) => botManager.addLog(msg)
    );
    botManager.restoreAllSessions().catch(() => {});

    // Built-in self-ping keep-alive every 10 min (prevents Heroku Eco dyno sleeping after 30 min)
    const keepAliveTimer = setInterval(() => {
      const target = detectedPublicUrl.replace(/\/+$/, '');
      if (/^https?:\/\//i.test(target) && !target.includes('MY_APP_URL')) {
        fetch(`${target}/health`, { signal: AbortSignal.timeout(8000) }).catch(() => {});
      }
    }, 10 * 60 * 1000);
    keepAliveTimer.unref?.();
  });

  // Graceful Heroku dyno restart handling
  const shutdown = async (signal: string) => {
    botManager.addLog(`Received ${signal}; flushing sessions safely...`);
    autoUpdater.stop();
    pluginLoader.stop();
    groupSchedule.stop();
    await botManager.flushAll();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref?.();
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

// Prevent unexpected network/Baileys errors from killing the whole process
process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  console.error('[unhandledRejection]', msg);
  botManager.addLog(`Recovered rejection: ${msg.slice(0, 120)}`);
});

process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err.message);
  botManager.addLog(`Recovered exception: ${err.message.slice(0, 120)}`);
});

startServer();
